import * as T from 'three';
import {dressWalker} from './stroll-pose.ts';
import type {makeGround} from './ground.ts';
import type {Point,TownPath,Promenade} from './path.ts';

const clamp=T.MathUtils.clamp;
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));

// Ambient walkers are rendered only on their own surveyed pavement.
// They yield to the player, never move the player, and are not witnesses,
// cast members, conversation partners or a source of simulation events.
function passerby(scene:T.Scene,nav:TownPath,shape:T.BufferGeometry,material:T.Material,trip:Promenade,seed:number,surface:ReturnType<typeof makeGround>){
 const {path,hours,speed}=trip;
 const {mesh,pose}=dressWalker(shape,material,trip.scale,seed);
 mesh.name=trip.model;
 scene.add(mesh);
 const last=path.length-1;
 const loop=Math.hypot(path[0]![0]-path[last]![0],path[0]![2]-path[last]![2])<.005;
 let index=0,dir=1,u=trip.start,idle=0,shift=0,side=0,v=speed,arrival=false;
 let x=0,y=0,z=0,dx=0,dz=0,length=0;
 function sample(){
  const a=path[index]!,b=path[index+dir]!;
  dx=b[0]-a[0];dz=b[2]-a[2];length=Math.hypot(dx,dz);
  x=a[0]+u*dx;z=a[2]+u*dz;y=a[1]+u*(b[1]-a[1]);
  dx/=length;dz/=length;
 }
 sample();
 mesh.visible=false;
 // Offset in metres measured normal to the current leg. Keep feet off
 // the roadway even when a runner passes on the inside of the path.
 function clear(value:number,ahead=0){
  const X=x+dz*value+dx*ahead,Z=z-dx*value+dz*ahead;
  if(!Number.isFinite(nav.elevation(X,Z,y,.366)))return false;
  return !nav.blocked(X,Z,y,y+1.76,.366);
 }
 // Resolve the available lane before entering it. A lamp post half a metre
 // ahead used to send a walker back to the centre in just one frame.
 function space(value:number){
  const end=Math.min((1-u)*length,1.73*speed);
  for(let t=0;t<=end+.001;t+=.153)if(!clear(value,t))return false;
  return clear(value,end);
 }
 function step(p:Point,dt:number,time:number,hour:number,rain:boolean,cut:boolean,others:readonly T.Object3D[]){
  const open=(!rain||trip.sheltered)&&hours.some((h,j)=>!(j%2)&&hour>=h&&hour<hours[j+1]!);
  if(!open){mesh.visible=false;return;}
  const near=(p[0]-x)**2+(p[2]-z)**2<69**2;
  const reset=cut||!mesh.visible;
  let want=0,nearest=13,watch=0,brake=1;
  function yieldTo(X:number,Y:number,Z:number){
   if(Math.abs(Y-y)>1.62)return;
   const a=X-x,b=Z-z,r=a*a+b*b;
   if(r>nearest)return;
   nearest=r;
   const along=dx*a+dz*b,across=dz*a-dx*b;
   watch=along>0?clamp(Math.atan2(across-shift,along),-.42,.42):0;
   if(Math.abs(across)>.996||along< -2.397)return;
   const limit=.788;
   if(!side||reset){
    side=across>0?-1:1;
    if(Math.abs(across)<.246&&!space(limit*side)&&space(-limit*side))side=-side;
   }
   want=limit*side;
   // Commit to the chosen side until past the player. Changing sides
   // halfway through a pass would cut straight through the oncoming runner.
   while(Math.abs(want)>.11&&!clear(want,.128))want-=side*.103;
   if(Math.abs(across-shift)<.751&&along>=-.1&&along<1.13)brake=clamp((along-.72)*2.94,0,1);
  }
  if(near){
   yieldTo(...p);
   for(const o of others)if(o.visible)yieldTo(o.position.x,o.position.y,o.position.z);
  }
  if(!want)side=0;
  const prev=shift;
  // A half-second sidestep leaves headroom for the 48 mm rise at the kerb.
  shift=reset?want:shift+clamp(want-shift,-1.44*dt,1.44*dt);

  const b=path[index+dir]!;
  const remaining=(1-u)*length;
  if(idle>0)idle=Math.max(0,idle-dt);
  const avoid=shift!==0&&(!clear(shift,Math.min(dt*speed,remaining))
      ||!clear(shift,Math.min(.21,remaining)));
  const pace=idle>0||avoid?0:speed*Math.min(brake,b[3]?Math.sqrt(remaining/.514):1);
  v+=clamp(pace-v,-4.69*dt,2.22*dt);
  const step=avoid?0:Math.min(remaining,v*dt);
  u+=step/length;
  if(u>=1-1e-6){
   index+=dir;u=0;idle=b[3];arrival=idle>0;
   if(loop&&index===last)index=0;
   else if(!index||index===last){dir=-dir;shift=-shift;side=-side;}
   if(idle>0)v=0;
  }
  sample();
  if(!near){mesh.visible=false;return;}
  const swivel=Math.atan2(dx,dz);
  const aim=idle?.109*Math.sin(.851*time+seed*3):watch;
  const goal=idle>.72?path[index]![4]:swivel;
  mesh.rotation.y=reset?goal:mesh.rotation.y+clamp(angle(goal-mesh.rotation.y),-dt*2.9,dt*2.9);
  const sx=x+dz*shift,sz=z-dx*shift;
  const lateral=reset||arrival?0:Math.abs(shift-prev);
  if(idle<=0)arrival=false;
  const distance=Math.hypot(step,lateral);
  pose(time,dt,distance,Math.min(1,(v+lateral/Math.max(dt,.001))/speed),aim,reset);
  const board=surface(sx,sz,Math.round(y/3.6)*3.6);
  mesh.position.set(sx,board-.003,sz);mesh.visible=true;
 }
 return {step,mesh};
}

export function footTraffic(scene:T.Scene,nav:TownPath,shapes:Map<string,T.BufferGeometry>,material:T.Material,surface:ReturnType<typeof makeGround>,extras:T.Object3D[]){
 const actors=nav.plan.promenades.map((walk,i)=>{
  const shape=shapes.get(walk.model);
  if(!shape)throw Error('缺少路人模型 '+walk.model);
  return passerby(scene,nav,shape,material,walk,((i*17+4)%31)/31,surface);
 });
 for(const {mesh} of actors)extras.push(mesh);
 const visible:T.Object3D[]=[];
 return (p:Point,dt:number,time:number,hour:number,rain:boolean,cut:boolean,others:readonly T.Object3D[])=>{
  visible.length=0;
  for(const {mesh,step} of actors){
   step(p,dt,time,hour,rain,cut,others);
   if(mesh.visible)visible.push(mesh);
  }
  for(const o of others)if(o.visible)visible.push(o);
  return visible;
 };
}
