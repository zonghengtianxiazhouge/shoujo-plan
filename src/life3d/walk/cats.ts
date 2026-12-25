import * as T from 'three';
import type {Plan,Point} from './path.ts';

// Body, face, eyes and two ears are rigid islands. The tail alone uses
// fractional weights: distance along its curved centreline, not height.
function rig(shape:T.BufferGeometry,cloth:T.Material){
 if(!shape.hasAttribute('skinWeight')){
  const tags=shape.getAttribute('_surface');
  const ids=new Uint16Array(tags.count*4),weight=new Float32Array(tags.count*4);
  for(let i=0;i<tags.count;i++){
   const tag=tags.getX(i),k=4*i;
   if(tag<45){
    ids[k]=tag-40;weight[k]=1;
   }else{
    const u=Math.min(2,Math.floor(tag-45)),v=tag-45-u;
    ids[k]=u===0?0:u+4;ids[k+1]=u+5;
    weight[k]=1-v;weight[k+1]=v;
   }
  }
  shape.setAttribute('skinIndex',new T.BufferAttribute(ids,4));
  shape.setAttribute('skinWeight',new T.BufferAttribute(weight,4));
 }
 const mesh=new T.SkinnedMesh(shape,cloth);
 const bones:T.Bone[]=[];
 function joint(parent:T.Object3D,x:number,y:number,z:number){
  const b=new T.Bone();bones.push(b);parent.add(b);b.position.set(x,y,z);return b;
 }
 const root=joint(mesh,0,0,0),head=joint(root,0,.226,.043);
 const eyes=joint(head,0,.054,.111);
 const left=joint(head,-.067,.096,-.002),right=joint(head,.067,.096,-.002);
 const tail=joint(root,.129,.029,-.119),curl=joint(tail,.009,.002,.149),tip=joint(curl,-.022,.008,.111);
 mesh.castShadow=mesh.receiveShadow=true;
 mesh.bind(new T.Skeleton(bones));
 mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.188,0),.321);
 return {mesh,head,eyes,left,right,tail,curl,tip};
}

export function benchCats(scene:T.Scene,perches:Plan['cats'],shapes:Map<string,T.BufferGeometry>,cloth:T.Material){
 const {smoothstep:smooth,damp,clamp}=T.MathUtils;
 const cats=perches.map(([name,x,y,z,a],i)=>{
  const {mesh,head,eyes,left,right,tail,curl,tip}=rig(shapes.get(name)!,cloth);
  mesh.name=name;mesh.position.set(x,y,z);mesh.rotation.y=a;scene.add(mesh);
  let gaze=0,awake=0;
  const c=Math.cos(a),s=Math.sin(a);
  return (point:Point,clock:number,dt:number,cut:boolean,hour:number,rain:boolean)=>{
   const dx=point[0]-x,dz=point[2]-z,r=Math.hypot(dx,dz);
   const snap=cut||!mesh.visible;
   mesh.visible=r<25&&hour>=5.5&&hour<19.5&&(!rain||i===2);
   if(!mesh.visible)return;
   const t=clock+5.119*i;
   const across=dx*c-dz*s,ahead=dx*s+dz*c;
   const interest=(1-smooth(r,1.48,3.37))*smooth(ahead,0,.42);
   const angle=clamp(Math.atan2(across,ahead),-.672,.672);
   gaze=snap?interest*angle:damp(gaze,angle*interest,6.3,dt);
   awake=snap?interest:damp(awake,interest,5.2,dt);
   // Relaxed cats snooze for a few beats unless someone walks up.
   const nap=(1-awake)*smooth(Math.cos(t*.307),.43,.64);
   const blink=1-smooth(Math.abs(t%4.391-2.284),.023,.162);
   eyes.scale.y=1-.959*Math.max(blink,nap);
   head.rotation.set(.112*nap-.246*awake+.027*Math.sin(1.837*t),
    gaze+.209*Math.sin(.951*t)*(1-awake)*(1-nap),.043*Math.cos(1.247*t)+.111*awake*Math.sin(t*.937),'YXZ');
   const twitch=Math.sin(29*t)*Math.pow(.5+.5*Math.sin(t*1.471),39);
   left.rotation.z=.223*twitch;right.rotation.z=.067*Math.cos(3*t+.123)-.049*twitch;
   const motion=.5+.5*Math.cos(t*2.4);
   tail.rotation.x=-.048*motion;
   curl.rotation.x=-.077*motion;
   curl.rotation.y=.124*Math.sin(2.4*t);
   tip.rotation.z=-.041-.449*motion*motion;
   tip.rotation.y=.298*Math.sin(2.4*t+.691);
   if(ahead>.31&&r<2.819)return mesh.position;
  };
 });
 return (point:Point,clock:number,dt:number,cut:boolean,hour:number,rain:boolean)=>{
  let nearby:T.Vector3|undefined;
  for(const cat of cats)nearby=cat(point,clock,dt,cut,hour,rain)??nearby;
  return nearby;
 };
}
