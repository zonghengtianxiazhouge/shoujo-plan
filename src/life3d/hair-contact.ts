import { Vector3, type SkinnedMesh } from "three";

const clamp=(t:number,a=0,b=1)=>Math.min(b,Math.max(a,t));
function smooth(t:number){const u=clamp(t);return u*u*(3-2*u);}
const mix=(a:number,b:number,f:number)=>a+(b-a)*f;
// A height field over the actual skinned cardigan, collar and shoulders.
// Local x goes across the shoulders; h runs from the neck down the spine.
// Project in the direction of the back, not along global Z or the camera.
const cols=19,rows=25,cell=.022;
export class Back {
  readonly o=new Vector3();
  readonly x=new Vector3();
  readonly up=new Vector3();
  readonly back=new Vector3();
  private depth=new Float32Array(cols*rows);
  private chest=new Float32Array(cols*rows);
  private arms=[["upper_armL","forearmL","handL"],["upper_armR","forearmR","handR"]]
    .map(chain=>chain.map(name=>({name,p:new Vector3()})));
  private axis=new Vector3();
  private shoulder=new Float32Array(cols*rows);
  private p=new Vector3();
  begin(m:SkinnedMesh){
    const point=(p:Vector3,name:string)=>p.setFromMatrixPosition(m.skeleton.getBoneByName(name)!.matrixWorld);
    point(this.o,"neck");
    this.up.subVectors(this.o,point(this.p,"hips")).normalize();
    point(this.x,"upper_armL").sub(point(this.p,"upper_armR"));
    this.back.crossVectors(this.up,this.x).normalize();
    this.x.crossVectors(this.back,this.up);
    this.depth.fill(-.08);this.shoulder.fill(-.12);this.chest.fill(-.08);
    for(const arm of this.arms)for(const joint of arm)point(joint.p,joint.name);
  }
  add(v:Vector3){
    const p=this.p.subVectors(v,this.o),u=p.dot(this.x)/cell+9,h=p.dot(this.up),d=p.dot(this.back);
    if(h>-.098&&Math.abs(d)<.155&&Math.abs(u-9)>2){
      this.splat(this.shoulder,u,7-(h*.6-d*.8)/cell,h*.8+d*.6);
    }
    if(d>=-.025)this.splat(this.depth,u,5-h/cell,d);
  }
  addFront(v:Vector3){
    const p=this.p.subVectors(v,this.o);
    this.splat(this.chest,p.dot(this.x)/cell+9,5-p.dot(this.up)/cell,-p.dot(this.back));
  }
  blouse(x:number,h:number){return this.lookup(this.chest,x,5-h/cell);}
  // A loose side lock slides along the actual cardigan and sleeve.
  // Limit added motion, preserving any existing hand/face contacts.
  forelock(v:Vector3,d:Vector3){
    const p=this.p.subVectors(v,this.o),z=p.dot(this.back);
    const gap=Math.max(0,-z-this.blouse(p.dot(this.x),p.dot(this.up))-.003);
    const inward=d.dot(this.back);
    if(inward>gap)d.addScaledVector(this.back,gap-inward);
    for(const arm of this.arms)for(let j=1;j<arm.length;j++){
      const a=arm[j-1]!.p,ab=this.axis.subVectors(arm[j]!.p,a);
      p.subVectors(v,a);
      p.addScaledVector(ab,-clamp(p.dot(ab)/ab.lengthSq()));
      const length=p.length();
      if(!length||length>.11)continue;
      const remaining=Math.max(0,length-.067);
      const dot=d.dot(p.divideScalar(length));
      if(dot< -remaining)d.addScaledVector(p,-remaining-dot);
    }
  }
  private splat(field:Float32Array,u:number,t:number,d:number){
    for(let row=Math.max(0,Math.ceil(t-2.5));row<=Math.min(rows-1,t+2.5);row++){
      for(let col=Math.max(0,Math.ceil(u-2.5));col<=Math.min(cols-1,u+2.5);col++){
        const i=row*cols+col;
        const z=d-.008*((row-t)**2+(col-u)**2);
        if(field[i]!<z)field[i]=z;
      }
    }
  }
  private buffer=new Float32Array(cols*rows);
  // A hanging tress bridges the hollow below a shoulder rather than
  // tracing every seam and skin fold. Keep the measured cloth as a floor.
  bridge(){
    const d=this.depth,w=this.buffer;
    w.set(d);
    for(let k=0;k<28;k++){
      for(let r=1;r<rows-1;r++)for(let j=1;j<cols-1;j++){
        const i=r*cols+j;
        const h=(d[i-cols]!+d[i+cols]!)*.5;
        const x=(d[i-1]!+d[i+1]!)*.5;
        d[i]=Math.max(w[i]!,h*.87+x*.13-.00034);
      }
    }
    for(let r=1;r<rows-1;r++)for(let j=1;j<cols-1;j++){
      const i=r*cols+j;
      w[i]=.25*(d[i-cols]!+d[i+cols]!)+.125*(d[i-1]!+d[i+1]!)+.25*d[i]!;
    }
    for(let r=1;r<rows-1;r++)for(let j=1;j<cols-1;j++){
      const i=r*cols+j;
      d[i]=Math.max(w[i]!,d[i]!-.004);
    }
  }
  surface(x:number,h:number){
    return this.lookup(this.depth,x,5-h/cell);
  }
  // A second projection faces the collar diagonally. Hair crossing the
  // shoulder must move up and back before it can fall down the other side.
  collar(v:Vector3,radius:number,weight:number){
    const p=this.p.subVectors(v,this.o),x=p.dot(this.x),h=p.dot(this.up),d=p.dot(this.back);
    if(h<-.085||h>.109||Math.abs(x)<.065||d>.145||d<-.125)return;
    const z=this.lookup(this.shoulder,x,7-(h*.6-d*.8)/cell);
    const gap=z+radius-(h*.8+d*.6);
    if(gap>0){
      const k=gap*weight*smooth((Math.abs(x)-.065)/.032)*smooth((h+.085)/.041);
      v.addScaledVector(this.up,k*.8).addScaledVector(this.back,k*.6);
    }
  }
  private lookup(d:Float32Array,x:number,t:number){
    const a=clamp(x/cell+9,0,cols-1.001),b=clamp(t,0,rows-1.001);
    const i=Math.floor(a),j=Math.floor(b),k=j*cols+i;
    return mix(mix(d[k]!,d[k+1]!,a-i),mix(d[k+cols]!,d[k+cols+1]!,a-i),b-j);
  }
}
