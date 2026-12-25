import * as T from 'three';
import type {Plan,Point} from './path.ts';

// Quiet, decorative motion only. One real ground contact and one landing
// contact on the surveyed object, neither a simulation actor nor a collider.
export function sparrows(scene:T.Scene,spots:Plan['sparrows'],body:T.BufferGeometry,feathers:T.BufferGeometry,material:T.Material){
 const flock=spots.map(([x,y,z,yaw,X,Y,Z],i)=>{
  const bird=new T.Mesh(body,material);
  bird.name='sparrow';bird.rotation.order='YXZ';
  bird.castShadow=bird.receiveShadow=true;
  const wings=[-1,1].map(sign=>{
   const wing=new T.Mesh(feathers,material);
   wing.position.set(sign*.019,.067,.014);
   wing.scale.x=sign;
   wing.visible=false;
   wing.castShadow=true;
   bird.add(wing);
   return wing;
  });
  bird.visible=false;
  scene.add(bird);
  const from=new T.Vector3(x,y,z),to=new T.Vector3(X,Y,Z);
  const duration=Math.max(.62,from.distanceTo(to)/5.64)+.038*(i%3);
  const phase=i*2.39996;
  const jump=2.61+.29*Math.sin(phase);
  const out=Math.atan2(X-x,Z-z);
  const arc=1.282+.294*(Y-y);
  let t=0,away=false,calm=0;
  return (p:Point,dt:number,time:number,active:boolean,walkers:readonly T.Object3D[])=>{
   let d=(x-p[0])**2+(z-p[2])**2+(y-p[1])**2;
   if(!active||d>36**2){
    bird.visible=false;return;
   }
   for(const walker of walkers)d=Math.min(d,from.distanceToSquared(walker.position));
   if(!bird.visible){
    // Entering a saved scene can put the observer directly on the apron.
    bird.visible=true;away=d<jump*jump;t=away?1:0;calm=0;bird.rotation.y=away?out+Math.PI:yaw;
   }
   if(d<jump*jump){away=true;calm=0;}
   else if(d>6.6**2){
    calm+=dt;
    if(calm>3.42+.51*Math.cos(phase))away=false;
   }else calm=0;
   t=T.MathUtils.clamp(t+(away?dt:-dt)/duration,0,1);
   const flying=t>0&&t<1;
   const facing=flying?out+(away?0:Math.PI):t>0?out+Math.PI:yaw;
   const beat=time*2.13+phase;
   const turn=flying?0:.289*Math.tanh(Math.sin(beat*.81)*3.2);
   const diff=facing+turn-bird.rotation.y;
   bird.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*(flying?1:1-Math.exp(-14*dt));
   bird.position.lerpVectors(from,to,t);
   if(flying){
    const lift=Math.sin(Math.PI*t);
    const flap=Math.sin(60.4*time+phase);
    bird.position.y+=lift*(arc+.034*flap);
    bird.rotation.x=(away?-.31:.31)*(1-2*t)-.081;
    wings.forEach((wing,k)=>{wing.visible=true;wing.rotation.z=(k?1:-1)*(.121+flap*.977)});
   }else{
    const hop=Math.max(0,Math.cos(beat*1.247)-.91)/.09;
    bird.position.y+=t===0?.043*hop:0;
    bird.rotation.x=t===0?.776*Math.pow(Math.max(0,Math.sin(beat)),19):.067*Math.sin(beat);
    for(const wing of wings)wing.visible=false;
   }
  };
 });
 return (p:Point,dt:number,time:number,hour:number,rain:boolean,walkers:readonly T.Object3D[]=[])=>{
  const active=!rain&&hour>5&&hour<18.947;
  for(const step of flock)step(p,dt,time,active,walkers);
 };
}
