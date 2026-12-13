import { Float32BufferAttribute, MathUtils, Mesh, Vector3, Vector4, type MeshToonMaterial, type Object3D } from "three";
import type { Anchor } from "./catalog.ts";
import type { Mio } from "./mio.ts";

type Shader=Parameters<MeshToonMaterial["onBeforeCompile"]>[0];

/** The four sofas share a support height, not a tessellation. Some tops are
 * just two triangles. Bisect long edges in the seat only, once before upload.
 * Each edge makes its own decision, so adjacent faces agree at the boundary. */
export function refineSeat(root:Object3D,anchor:Anchor|undefined){
  if(!anchor)return;
  const fabric=root.getObjectByName("Fabric");
  if(!(fabric instanceof Mesh))return;
  const g=fabric.geometry,index=g.getIndex();
  if(!index)return;
  const pos=g.getAttribute("position");
  const centre=fabric.worldToLocal(new Vector3().fromArray(anchor.position));
  centre.y+=.42;
  const points:Vector3[]=[],cuts:[number,number][]=[],faces:number[]=[];
  for(let i=0;i<pos.count;i++)points.push(new Vector3().fromBufferAttribute(pos,i));
  const middle=new Map<string,number>();
  const p=new Vector3(),edge=new Vector3();
  function length(i:number,j:number){
    const a=points[i]!,b=points[j]!;
    const d=a.distanceToSquared(b);
    if(d<.036**2)return 0;
    edge.subVectors(b,a);
    const t=MathUtils.clamp(p.subVectors(centre,a).dot(edge)/d,0,1);
    p.addScaledVector(edge,-t);
    return Math.abs(p.y)<.065 && p.lengthSq()<.495**2?d:0;
  }
  function split(i:number,j:number,k:number){
    const a=length(i,j),b=length(j,k),c=length(k,i);
    if(!a&&!b&&!c){faces.push(i,j,k);return;}
    if(b>a && b>=c)[i,j,k]=[j,k,i];
    else if(c>a && c>b)[i,j,k]=[k,i,j];
    const key=i<j?i+":"+j:j+":"+i;
    let m=middle.get(key);
    if(m===undefined){
      m=points.length;
      points.push(points[i]!.clone().lerp(points[j]!,.5));
      cuts.push([i,j]);middle.set(key,m);
    }
    split(i,m,k);split(m,j,k);
  }
  for(let i=0;i<index.count;i+=3)split(index.getX(i),index.getX(i+1),index.getX(i+2));
  if(!cuts.length)return;
  for(const name of Object.keys(g.attributes)){
    const attr=g.getAttribute(name),n=attr.itemSize;
    const buf=new Float32Array(points.length*n);
    for(let i=0;i<attr.count;i++)
      for(let k=0;k<n;k++)buf[i*n+k]=attr.getComponent(i,k);
    let m=attr.count*n;
    for(const [i,j] of cuts)
      for(let k=0;k<n;k++)buf[m++]=(buf[i*n+k]!+buf[j*n+k]!)*.5;
    g.setAttribute(name,new Float32BufferAttribute(buf,n));
  }
  g.setIndex(faces);
}

// xyz = projected contact point in world metres; w = load. Only release has
// memory: a hand may come up faster than a cushion can recover its shape.
export function press(p:Vector4,v:Vector3,y:number,load:number,dt:number,snap:boolean){
  const remaining=snap?0:p.w*Math.exp(-dt*12);
  if(remaining<=load)p.set(v.x,y,v.z,load);
  else p.w=remaining<.001?0:remaining;
}

const fields=`
uniform vec4 weightPoint, palmL, palmR, elbowL, elbowR;
uniform int supportType;
float patchWeight(vec3 q,vec4 contact,float radius){
  vec2 d=(q.xz-contact.xz)/radius;
  return contact.w*exp(-dot(d,d));
}
float resting(vec3 q){
  if(supportType==2)return .008*patchWeight(q,weightPoint,.116);
  float hands=patchWeight(q,palmL,.057)+patchWeight(q,palmR,.057);
  return .017*patchWeight(q,weightPoint,.169)+.005*hands;
}
`;
const tabletop=`
  if(supportType==3 && abs(surfacePoint.y-weightPoint.y)<.022){
    float occlusion=patchWeight(surfacePoint,palmL,.061)+patchWeight(surfacePoint,palmR,.061)
       +patchWeight(surfacePoint,elbowL,.071)+patchWeight(surfacePoint,elbowR,.071);
    outgoingLight*=1.-vec3(.32,.33,.30)*min(1.,occlusion);
  }
`;

export class Pressure {
  private type={value:0};
  private point={value:new Vector4(0,0,0,0)};
  private palms=[new Vector4(),new Vector4()];
  private elbows=[new Vector4(),new Vector4()];
  private v=new Vector3();
  private pelvis?:Object3D;
  private pads?:Object3D[];

  update(mio:Mio,anchor:string,dt:number,snap:boolean){
    const type=anchor==="living-room"?1:anchor==="bed"?2:
      anchor==="desk"||anchor==="table"?3:0;
    snap ||= this.type.value!==type;
    this.type.value=type;
    if(!type)return;
    const y=mio.root.position.y+(type===1?.42:type===2?.49:.72);
    const contact=this.point.value,v=this.v;
    if(type===2){
      // Sample the underside of the head, not the base of the neck.
      mio.head.localToWorld(v.set(0,.084,0));
      press(contact,v,y,1-MathUtils.smoothstep(v.y-y,.147,.195),dt,snap);
      return;
    }
    if(type===1){
      this.pelvis??=mio.root.getObjectByName("hips")!;
      this.pelvis.getWorldPosition(v);
      press(contact,v,y,1-MathUtils.smoothstep(v.y-y,.12,.171),dt,snap);
    }else contact.set(0,y,0,0);
    this.pads??=["middle03L","middle03R"].map(n=>mio.root.getObjectByName(n)!);
    for(let i=0;i<2;i++){
      this.pads[i]!.getWorldPosition(v);
      const w=1-MathUtils.smoothstep(v.y-y,type===1?.01:.026,type===1?.04:.093);
      press(this.palms[i]!,v,y,w,dt,snap||type===3);
      if(type===3){
        mio.hands[i]!.parent!.getWorldPosition(v);
        this.elbows[i]!.set(v.x,y,v.z,1-MathUtils.smoothstep(v.y-y,.043,.112));
      }
    }
  }

  paint(shader:Shader,kind:"furniture"|"page"|"clothes"){
    Object.assign(shader.uniforms,{supportType:this.type,weightPoint:this.point,
      palmL:{value:this.palms[0]},palmR:{value:this.palms[1]},
      elbowL:{value:this.elbows[0]},elbowR:{value:this.elbows[1]}});
    // Use the same displacement field on either side of the contact. Keep
    // free edges and the top of each thigh outside the affected layer.
    const cloth=kind==="clothes",page=kind==="page";
    const vertex=page?`
      surfacePoint=(modelMatrix*vec4(transformed,1.)).xyz;
    `:`
      if((supportType==1||supportType==2) ${cloth?"":"&& surface==4"}){
        vec3 q=(modelMatrix*vec4(transformed,1.)).xyz;
        float height=q.y-weightPoint.y;
        float amount=resting(q);
        ${cloth?`
          float mask=smoothstep(-.067,-.036,height)*(1.-smoothstep(.005,.106,height));
          float recover=supportType==1?max(0.,-.003-height)*smoothstep(.001,.008,amount):0.;
          transformed.y+=mask*(recover-amount);
        `:`
          float mask=1.-smoothstep(.015,.062,abs(height));
          transformed+=inverse(mat3(modelMatrix))*vec3(0.,-mask*amount,0.);
        `}
      }
    `;
    const vary=page?"varying vec3 surfacePoint;\n":"";
    shader.vertexShader=vary+fields+shader.vertexShader.replace("#include <project_vertex>",vertex+"\n#include <project_vertex>");
    if(cloth)return;
    const fragment=page?tabletop:`
      if(surface==4 && (supportType==1||supportType==2)){
        float d=abs(site.y-weightPoint.y);
        float top=1.-smoothstep(.014,.063,d);
        // A shallow rim catches light above the compressed filling. The
        // broader contact shadow is visible beyond the head or skirt.
        float roll=patchWeight(site,weightPoint,supportType==1?.219:.160);
        float dip=resting(site)*(supportType==1?58.82:125.);
        float hands=supportType==1?patchWeight(site,palmL,.067)+patchWeight(site,palmR,.067):0.;
        float border=max(0.,roll-dip);
        vec2 edge=site.xz-weightPoint.xz;
        float glancing=border*clamp(dot(edge,vec2(3.,-4.)),-1.,1.);
        outgoingLight*=1.+top*(.35*glancing-min(.52,.32*roll+.23*dip+.21*hands));
      }
      if((surface>=0&&surface<=2)||surface==4||surface==18){
        vec3 surfacePoint=site;
        ${tabletop}
      }`;
    shader.fragmentShader=vary+fields+shader.fragmentShader.replace("#include <opaque_fragment>",fragment+"\n#include <opaque_fragment>");
  }
}
