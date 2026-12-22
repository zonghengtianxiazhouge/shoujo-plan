import * as T from 'three';
import type {Waymarks} from './waymarks.ts';

// A four-point glint like the one on the wind clock. Both the feathered
// edge and the centre are geometry, so a dozen markers share one draw.
function spark(){
 const geo=new T.BufferGeometry(),xyz:number[]=[],rgba:number[]=[],indices:number[]=[];
 const point=(x:number,y:number,c:number,a:number)=>{
  xyz.push(x,y,0);
  const {r,g,b}=new T.Color(c);
  rgba.push(r,g,b,a);
 };
 point(0,0,0xfff7de,1);
 for(let i=0;i<16;i++){
  const a=i*Math.PI/8,x=Math.cos(a),y=Math.sin(a);
  const k=i%4===0?1:i%2===0?.29:.384;
  point(x*k,y*k*1.38,0xffebaf,.95);
  point(x*k*1.21,y*k*1.58,0xffc16a,.38);
  point(x*2.15,y*2.15,0xffb447,0);
  const j=1+3*i,n=1+3*((i+1)%16);
  indices.push(0,j,n,j,j+1,n,n,j+1,n+1,j+1,j+2,n+1,n+1,j+2,n+2);
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
 geo.setIndex(indices);return geo;
}

export function trail(scene:T.Scene,surface:(x:number,z:number,y:number)=>number){
 const lights=new T.InstancedMesh(spark(),new T.MeshBasicMaterial({
  vertexColors:true,transparent:true,depthWrite:false,toneMapped:false
 }),12);
 lights.frustumCulled=false;lights.visible=false;scene.add(lights);
 const matrix=new T.Matrix4(),scale=new T.Vector3(),position=new T.Vector3();
 return ({route:path,offset}:Waymarks,cam:T.Camera,time:number,show:boolean)=>{
  lights.visible=show&&path.length>0;
  if(!lights.visible)return;
  // Anchor intervals in world metres, not to the moving player.
  const spacing=1.22;
  let [x,y,z]=path[0]!,step=spacing-offset%spacing;
  if(step<.48)step+=spacing;
  lights.count=0;
  function put(end:boolean){
   const phase=time*3-(x+z)*.78;
   position.set(x,surface(x,z,y)+.123+.016*Math.sin(phase),z);
   const r=(end?.089:.049)*(1+.18*Math.sin(phase))*Math.min(1,position.distanceTo(cam.position)*.32);
   matrix.compose(position,cam.quaternion,scale.setScalar(r));
   lights.setMatrixAt(lights.count++,matrix);
  }
  for(let i=1;i<path.length&&lights.count<12;i++){
   const [X,Y,Z]=path[i]!;
   let d=Math.hypot(X-x,Y-y,Z-z);
   while(d>=step&&lights.count<12){
    const f=step/d;
    x+=(X-x)*f;y+=(Y-y)*f;z+=(Z-z)*f;
    put(false);
    d-=step;step=spacing;
   }
   x=X;y=Y;z=Z;step-=d;
  }
  if(lights.count<12&&(step<.8||!lights.count))put(true);
  lights.instanceMatrix.needsUpdate=true;
 };
}
