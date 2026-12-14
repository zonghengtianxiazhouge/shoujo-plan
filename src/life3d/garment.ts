import { Matrix3, Matrix4, Vector3, type SkinnedMesh } from "three";
import { Sheet, type Pin, type Region } from "./fabric-motion.ts";
import { Supports } from "./cloth-contact.ts";

const tau=Math.PI*2;
const mid=.00335;
const sat=(v:number)=>Math.min(1,Math.max(0,v));
const smooth=(t:number)=>{const s=sat(t);return s*s*(3-2*s);};
const wrap=(t:number)=>t-Math.floor(t);
const fall=(_:number,t:number)=>smooth(t*1.24)*(.59+.41*t);

// Angles of the seventeen ridges in the y=.646 m cross-section, measured
// on Mio's uniform. Put a column in every valley as well as every ridge.
const crest=[6,24,44,64,83,107,130,151,169,187,208,228,250,276,302,325,345,366];
function pleat(u:number){
  let a=u*360;
  if(a<crest[0]!)a+=360;
  for(let i=1;i<crest.length;i++)if(a<=crest[i]!){
    const prev=crest[i-1]!;
    return (i-1+(a-prev)/(crest[i]!-prev))/(crest.length-1);
  }
  return 0;
}

class Anchor {
  readonly bind=new Vector3();
  readonly outward=new Vector3();
  readonly delta=new Vector3();
  private joints:{matrix:Matrix4;weight:number}[]=[];
  private skin=new Matrix4();
  private inverse=new Matrix3();
  readonly pin:Pin;
  constructor(pin:Pin){
    this.pin=pin;}
  // Collapse the local support of each grid point to one skinned anchor.
  // No per-frame nearest-vertex search and no dependency on a UV seam.
  fit(mesh:SkinnedMesh,matrices:Matrix4[],data:Mapping[],columns:number,rows:number,loop:boolean){
    const a=mesh.geometry.attributes;
    const weights=new Map<number,number>(),point=new Vector3();
    const p=this.pin;
    let min=Infinity,near:Mapping|undefined,total=0;
    const add=(m:Mapping,w:number)=>{
      this.bind.addScaledVector(point.fromBufferAttribute(a.position!,m.id),w);
      this.outward.addScaledVector(m.outward,w);
      total+=w;
      for(let i=0;i<4;i++){
        const k=a.skinIndex!.getComponent(m.id,i),v=a.skinWeight!.getComponent(m.id,i);
        if(v)weights.set(k,(weights.get(k)??0)+v*w);
      }
    };
    for(const m of data){
      const du=Math.abs(m.u-p.u);
      const d=((loop?Math.min(du,1-du):du)*columns)**2+((m.v-p.v)*rows)**2;
      if(d<min){near=m;min=d;}
      if(d<1.9)add(m,(1-d/1.9)**2);
    }
    if(!total)add(near!,1);
    this.bind.divideScalar(total);this.outward.normalize();
    for(const [i,w] of weights)this.joints.push({matrix:matrices[i]!,weight:w/total});
  }
  pose(){
    const e=this.skin.elements;e.fill(0);
    for(const {weight,matrix} of this.joints)for(let k=0;k<16;k++)e[k]=e[k]!+matrix.elements[k]!*weight;
    this.pin.base.copy(this.bind).applyMatrix4(this.skin);
    this.pin.normal.copy(this.outward).transformDirection(this.skin);
    this.inverse.setFromMatrix4(this.skin).invert();
  }
  unpose(){this.delta.copy(this.pin.offset).applyMatrix3(this.inverse);}
}

type Mapping={id:number;u:number;v:number;mask:number;outward:Vector3};
class Patch extends Sheet {
  readonly anchors=this.points.map(p=>new Anchor(p));
  readonly data:Mapping[]=[];
  map(id:number,u:number,v:number,normal:Vector3,mask=1){
    this.data.push({id,u:this.loop?wrap(u):sat(u),v:sat(v),outward:normal,mask});
  }
  bind(m:SkinnedMesh,matrices:Matrix4[],points:Vertex[]){
    const cols=this.columns,rows=this.rows,cu=this.loop?cols:cols-1;
    for(const a of this.anchors)a.fit(m,matrices,this.data,cu,rows-1,this.loop);
    for(const {id,u,v,mask} of this.data){
      if(!mask)continue;
      const x=u*cu,y=v*(rows-1),i=Math.min(cu-1,Math.floor(x)),j=Math.min(rows-2,Math.floor(y));
      const fx=x-i,fy=y-j;
      const node=(x:number,y:number)=>this.anchors[y*cols+x%cols]!.delta;
      const vert=new Vertex(id,m);
      vert.nodes=[node(i,j),node(i+1,j),node(i,j+1),node(i+1,j+1)];
      vert.weights=[(1-fx)*(1-fy)*mask,fx*(1-fy)*mask,fy*(1-fx)*mask,fx*fy*mask];
      points[id]=vert;
    }
    this.data.length=0;
  }
}

class Vertex {
  readonly bind=new Vector3();
  readonly n=new Vector3();
  readonly p=new Vector3();
  readonly dn=new Vector3();
  area=0;
  nodes:Vector3[]=[];
  weights:number[]=[];
  readonly id:number;
  constructor(id:number,m:SkinnedMesh){
    this.id=id;
    this.bind.fromBufferAttribute(m.geometry.attributes.position!,id);
    this.n.fromBufferAttribute(m.geometry.attributes.normal!,id);
    this.p.copy(this.bind);
  }
  move(){
    this.p.copy(this.bind);
    for(let j=0;j<4;j++)this.p.addScaledVector(this.nodes[j]!,this.weights[j]!);
    this.dn.setScalar(0);
  }
}

type Face={a:Vertex;b:Vertex;c:Vertex;area:Vector3};
export class Garment {
  readonly patches:Patch[];
  readonly vertices:Vertex[];
  private faces:Face[]=[];
  private u=new Vector3();
  private v=new Vector3();
  private n=new Vector3();
  readonly mesh:SkinnedMesh;
  constructor(mesh:SkinnedMesh,matrices:Matrix4[],sleepwear:boolean){
    this.mesh=mesh;
    const skirt=new Patch("skirt",34,6,true,fall);
    const hem=new Patch("knit",20,6,true,fall);
    const pair=(name:Region,cols:number,rows:number,loop=false)=>
      [0,1].map(()=>new Patch(name,cols,rows,loop,name==="sleeve"?(_,v)=>smooth(v*4)*smooth((1-v)*6):fall));
    const wings=pair("wing",3,6),tails=pair("tail",3,7),sleeves=pair("sleeve",8,10,true);
    this.patches=sleepwear?[hem,...sleeves]:[hem,...sleeves,skirt,...wings,...tails];
    const a=mesh.geometry.attributes,pos=a.position!,index=mesh.geometry.index!;
    const vertices:Vertex[]=[];
    const ribbon=mesh.skeleton.bones.map(b=>/^ribbon[LR]$/.test(b.name));
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i)-mid,y=pos.getY(i),z=pos.getZ(i),side=x>0?1:0,sign=side?1:-1;
      const panel=a._mio_panel!.getX(i),ax=Math.abs(x);
      if(panel===4&&!sleepwear){
        const alpha=Math.atan2(x/.169,(z-.006)/.124);
        skirt.map(i,pleat(wrap(alpha/tau)),(.739-y)/.125,
          new Vector3(.79*Math.sin(alpha),.09,Math.cos(alpha)),smooth((.739-y)/.044));
      }else if(panel===3&&!sleepwear){
        let tail=y<1.040;
        for(let j=0;j<4;j++)if(a.skinWeight!.getComponent(i,j)>0&&ribbon[a.skinIndex!.getComponent(i,j)!])tail=true;
        if(tail){
          const t=sat((1.065-y)/.079),u=(ax-.017-.024*t)/.038+.5;
          tails[side]!.map(i,side?u:1-u,t,new Vector3(sign*.22,-.06,1),smooth((1.061-y)/.025));
        }else{
          const u=(y-1.041)/.056;
          wings[side]!.map(i,side?u:1-u,(ax-.013)/.05,new Vector3(.26*sign,(u-.5)*.67,1),smooth((ax-.013)/.018));
        }
      }else if((panel===1||panel===2&&ax<.164&&y<.822)&&y<.971){
        const a=Math.atan2(x/.15,(z-.012)/.112);
        // The placket and its separate buttons stay together. The lower
        // side seams share this mapping even where labelled "sleeve".
        const keep=z>.04?smooth((ax-.018)/.052):1;
        hem.map(i,a/tau,(.955-y)/.237,new Vector3(Math.sin(a),0,Math.cos(a)),keep*smooth((.952-y)/.067));
      }else if(panel===2){
        const s=.54*(ax-.219)+.842*(.943-y);
        const radial=.842*(ax-.219)+.54*(y-.943)-.006*s;
        const a=Math.atan2(radial,z+.002);
        const pin=smooth((ax-.149)/.037)*smooth((.218-s)/.046);
        sleeves[side]!.map(i,a/tau,(s+.172)/.388,
          new Vector3(sign*.842*Math.sin(a),.54*Math.sin(a),Math.cos(a)),pin);
      }
    }
    for(const patch of this.patches)patch.bind(mesh,matrices,vertices);
    this.vertices=vertices.filter(Boolean);
    const get=(id:number)=>vertices[id]??=new Vertex(id,mesh);
    for(let i=0;i<index.count;i+=3){
      const x=index.getX(i),y=index.getX(i+1),z=index.getX(i+2);
      if(!(vertices[x]?.nodes.length||vertices[y]?.nodes.length||vertices[z]?.nodes.length))continue;
      const a=get(x),b=get(y),c=get(z);
      const area=new Vector3().crossVectors(this.u.subVectors(b.bind,a.bind),this.v.subVectors(c.bind,a.bind));
      const length=area.length();
      a.area+=length;b.area+=length;c.area+=length;
      this.faces.push({a,b,c,area});
    }
  }
  draw(){
    // Carry the change in area-weighted normal, preserving the authored
    // hard edges of every pleat and the shading of the knit at rest.
    const {position,normal}=this.mesh.geometry.attributes;
    for(const v of this.vertices)v.move();
    for(const {a,b,c,area} of this.faces){
      const n=this.n.crossVectors(this.u.subVectors(b.p,a.p),this.v.subVectors(c.p,a.p)).sub(area);
      if(a.nodes.length)a.dn.add(n);
      if(b.nodes.length)b.dn.add(n);
      if(c.nodes.length)c.dn.add(n);
    }
    for(const v of this.vertices){
      const p=v.p,n=this.n.copy(v.n).addScaledVector(v.dn,1/Math.max(v.area,1e-9)).normalize();
      position!.setXYZ(v.id,p.x,p.y,p.z);
      normal!.setXYZ(v.id,n.x,n.y,n.z);
    }
    position!.needsUpdate=normal!.needsUpdate=true;
  }
  reset(){
    const {position,normal}=this.mesh.geometry.attributes;
    for(const v of this.vertices){
      position!.setXYZ(v.id,v.bind.x,v.bind.y,v.bind.z);
      normal!.setXYZ(v.id,v.n.x,v.n.y,v.n.z);
    }
    position!.needsUpdate=normal!.needsUpdate=true;
    for(const p of this.patches)p.reset();
  }
  step(dt:number,time:number,wind:Vector3,seated:boolean,supports:Supports,weight:number){
    for(const piece of this.patches){
      for(const anchor of piece.anchors){
        anchor.pose();supports.apply(anchor.pin,seated);
      }
      piece.advance(dt,time,wind,seated);
      for(const a of piece.anchors){a.unpose();a.delta.multiplyScalar(weight);}
    }
    this.draw();
  }
}
