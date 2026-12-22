import * as T from 'three';
import {shift} from './geography.ts';
import {ordinary} from '../../content/town/map.ts';
import {shiftLocation} from '../../life/places.ts';
import type {Point, Plan} from './path.ts';
import {dressWalker} from './stroll-pose.ts';

// Each worker has a single mesh, even a teacher with two stations. Use
// the game's shifts for occupancy, both inside a shop and outside its glass.
export function staff(scene:T.Scene,plan:Plan,shapes:Map<string,T.BufferGeometry>,cloth:T.Material,extras:T.Object3D[],wall:T.Material){
 const baker=plan.work.find(([id])=>id==="baker")!;
 const shutter=new T.Mesh(shapes.get("bakeryShutter")!,wall);
 // The panel fits under the lintel, just behind the ledge.
 const [sx,sz]=shift([baker[3],baker[5],baker[6]],-.137,1.063);
 shutter.position.set(sx,.971,sz);shutter.rotation.y=baker[6];
 shutter.name="bakeryShutter";shutter.visible=false;scene.add(shutter);
 const roster=[...new Set(plan.work.map(([id])=>id))].map((id,index)=>{
   const posts=plan.work.filter(p=>p[0]===id);
   const [,,model,,,,,scale]=posts[0]!;
   const walker=dressWalker(shapes.get(model)!,cloth,scale,(index*.217+.28)%1);
   const m=walker.mesh;
   m.visible=false;m.name=model;m.layers.enable(2);
   extras.push(m);scene.add(m);
   return {posts,id,walker,seed:3.61*index};
 });
 return ([x,y,z]:Point,others:readonly T.Object3D[],weekday:number,hour:number,time:number,dt:number,cut:boolean)=>{
   for(const {posts,id,walker,seed} of roster){
     const place=shiftLocation(ordinary[id],weekday,Math.round(hour*36e5));
     if(id==="baker")shutter.visible=!place&&(baker[3]-x)**2+(baker[5]-z)**2<42**2;
     const post=posts.find(p=>p[1]===place);
     const m=walker.mesh,was=m.visible;
     m.visible=false;
     if(!post)continue;
     const [,,,X,Y,Z,yaw]=post;
     if(Math.abs(Y-y)>3.47||(X-x)**2+(Z-z)**2>32**2)continue;
     m.visible=true;m.position.set(X,Y,Z);
     const t=time+seed;
     let attention=.127*Math.sin(t*.563),range=id==="teacher"?5.8:2.96;
     const see=(u:number,h:number,v:number)=>{
       const d=Math.hypot(u-X,v-Z);
       if(d>=range||Math.abs(h-Y)>1.57)return;
       const a=Math.atan2(u-X,v-Z)-yaw;
       if(Math.cos(a)<.037)return;
       attention=.58*Math.sin(a);range=d;
     };
     see(x,y,z);
     for(const o of others)if(o.visible)see(o.position.x,o.position.y,o.position.z);
     m.rotation.y=yaw+.31*attention+.062*Math.sin(t*.427);
     // A hand rises over the counter intermittently, not a continuous wave.
     const reach=clamp(.5+.46*Math.sin(t*.975)+.295*Math.cos(t*.636));
     walker.pose(time,dt,0,0,attention,cut||!was,reach*(range<2.37?1:.59));
   }
 };
}
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
