import type {Anchor,Location,Locations,Vec3} from '../catalog.ts';
import type {Movement} from './activity.ts';
import type {Plan} from './path.ts';
import {local,move,type Frame} from './geography.ts';

// Physical coordinates of the furniture. This is the observer's survey,
// independent of the paper map (doorways), walker's lattice and game clock.
type XZ=[x:number,z:number];
type Seat=[...XZ,yaw:number];
type Aim=[dx:number,height:number,dz:number];
const pi=Math.PI;
const at=(x:number,z:number,floor:number):Vec3=>[x,floor,z];
const sum=([x,y,z]:Vec3,[a,b,c]:Vec3):Vec3=>[x+a,y+b,z+c];
// A workshop mark is in the building's local coordinate system, including
// its yaw. The same rigid transform is used for the Blender instance, its
// seats, both actors in a conversation and the observer's camera.
const workshop=new WeakMap<Location,Location>();
export const authored=(place:Location)=>workshop.get(place)??place;
export function onSite(frame:Frame,m:Movement):Movement {
 const at=(p:Vec3)=>move(frame,p);
 return {...m,point:at(m.point),yaw:m.yaw+frame[2],
   ...(m.mount?{mount:at(m.mount)}:{}),
   ...(m.frame?{frame:{camera:at(m.frame.camera),target:at(m.frame.target),fov:m.frame.fov}}:{})};
}
function locate(place:Location,frame:Frame):Location{
 const point=(p:Vec3)=>move(frame,p),angle=frame[2];
 function copy(a:Anchor):Anchor{
  return {...a,position:point(a.position),yaw:a.yaw+angle,camera:point(a.camera),target:point(a.target),
   ...(a.peer?{peer:point(a.peer)}:{}),
   ...(a.peerYaw!==undefined?{peerYaw:a.peerYaw+angle}:{}),
   ...(a.together?{together:copy(a.together)}:{}),...(a.path?{path:a.path.map(point)}:{})};
 }
 const contacts=(list:Record<string,Anchor>)=>Object.fromEntries(Object.entries(list).map(([key,a])=>[key,copy(a)]));
 const model:Location={...place,anchors:contacts(place.anchors)};
 if(place.peers)model.peers=place.peers.map(point);
 if(place.seating)model.seating=contacts(place.seating);
 if(place.lamps)model.lamps=place.lamps.map(point);
 if(place.kettle)model.kettle=point(place.kettle);
 if(place.attendant)model.attendant=point(place.attendant);
 if(place.attendantYaw!==undefined)model.attendantYaw=place.attendantYaw+angle;
 if(place.peerSeats)model.peerSeats=place.peerSeats.map(s=>({position:point(s.position),yaw:s.yaw+angle}));
 workshop.set(model,place);
 return model;
}
export function homePoint(plan:Plan,position:Vec3):Vec3{
 const [x,h,z]=plan.homes.room!;
 return move([x,z,plan.frames.room![2]],[position[0],h+position[1],position[2]]);
}
export function inApartment(plan:Plan,[x,y,z]:Vec3):Vec3 {
 const [a,b,c]=plan.homes.room!;
 const [u,v]=local([a,c,plan.frames.room![2]],x,z);
 return [u,y-b,v];
}

function homes(plan:Plan,old:Locations):Locations{
 const out:Locations={};
 for(const [id,origin] of Object.entries(plan.homes)){
  const source=old[id]!;
  // Preserve rig contact marks and the finite indoor approach coordinates.
  // Cameras, like the furniture, are relative to the finished floor centre.
  const point=(p:Vec3)=>sum(p,[0,origin[1],0]);
  const copy=(a:Anchor):Anchor=>({
   ...a,position:point(a.position),camera:point(a.camera),target:point(a.target),
   ...(a.peer?{peer:point(a.peer)}:{}),
  });
  const anchors:Location['anchors']=Object.fromEntries(Object.entries(source.anchors).map(([key,a])=>[key,copy(a)]));
  // All four verandas are one 22 mm threshold below the finished room.
  for(const tag of ['balcony','laundry'])anchors[tag]!.position[1]=origin[1]-.022;
  const place:Location={file:'town.glb',anchors,indoors:true};
  if(source.peers)place.peers=source.peers.map(point);
  if(source.lamps)place.lamps=source.lamps.map(point);
  if(source.kettle)place.kettle=point(source.kettle);
  function set(key:string,eye:Vec3,target:Vec3,fov:number){
   const a=anchors[key]!;
   a.camera=point(eye);a.target=point(target);a.fov=fov;
  }
  if(id==='room'){
   place.kettle=point([2.246,1.14,.624]);
   set('desk',[-2.203,1.184,-.281],[-1.699,.929,-1.618],37);
   set('default',[.798,1.261,1.201],[-.42,1.05,-1.079],39);
   set('bed',[-.877,1.597,-.266],[1.458,.702,-1.559],34);
   set('bedding',[.087,1.469,.612],[1.075,.807,-1.522],42);
   set('table',[-.517,1.173,1.829],[.784,.857,.482],33);
   set('kitchen',[1.27,1.438,-1.025],[1.915,1.011,.567],45);
   set('sink',[1.325,1.489,-.183],[1.927,1.041,1.435],39);
   set('prep',[1.521,1.439,1.961],[1.953,1.044,.941],58);
   set('privacy',[-.466,1.388,-1.205],[-1.646,1.243,1.151],48);
   set('living-room',[-.352,1.074,.596],[-1.958,.847,-.286],34);
   set('window',[1.014,1.386,-1.213],[-.783,1.164,-2.644],34);
   set('balcony',[-1.307,1.515,-3.428],[.513,1.158,-3.996],39);
   set('laundry',[1.293,1.578,-3.446],[-.749,1.131,-3.721],38);
   set('cabinet',[-.343,1.278,-.915],[-1.724,.996,.397],42);
   set('tidy',[-.721,1.555,.661],[-1.781,.995,-1.35],38);
  }else{
   const z=source.anchors.bed!.position[2],x=source.anchors.bed!.position[0];
   anchors.window!.position=point([.092,0,z-.241]);
   const doorX=.136-x;
   anchors.privacy!.position=point([doorX,0,1.026]);
   set('window',[1.819,1.385,z+.361],[-.223,1.179,z-.531],33);
   set('bed',[x-1.308,1.48,z+1.473],[x+.312,.698,z-.051],36);
   set('desk',[.308,1.192,z-.898],[source.anchors.desk!.position[0],.946,z-.177],44);
   set('living-room',[.493,1.226,2.979],[1.562,.833,1.148],34);
   set('table',[-.36,1.239,-.338],[-1.83,.826,-1.275],37);
   const [px,,pz]=source.anchors.default!.position;
   if(id==='shiori-home')set('default',[-1.034,1.236,1.384],[px,1.101,pz],37);
   else if(id==='rina-home'){
    anchors.default!.position=point([2.207,0,-1.341]);
    anchors.default!.yaw=-.462;
    set('default',[.922,1.275,.226],[2.113,1.126,-1.352],36);
   }else{
    anchors.default!.yaw=-.678;
    set('default',[.759,1.233,.548],[px,1.104,pz],37);
   }
   set('privacy',[doorX+.074,1.334,-.503],[doorX,1.182,1.696],40);
   if(id==='rina-home')set('vanity',[1.809,1.261,-1.863],[.541,1.172,-1.305],41);
   place.peers=[point([-.307,0,-.551]),point([-.51,0,1.692]),point([.047,0,-2.728])];
  }
  anchors.bath={...anchors.sink!};
  out[id]=locate(place,[origin[0],origin[2],plan.frames[id]![2]]);
 }
 return out;
}

function schoolTrack({oval}:Plan){
 // Lane 1: two straights and semicircles, 300 mm from the inner kerb.
 const radius=oval.inside+.3,length=oval.straight;
 const r:XZ[]=[];
 for(const sign of [-1,1])for(let j=0;j<=60;j++){
  const a=j*pi/60+(sign===1?0:pi);
  r.push([oval.x+radius*Math.cos(a),oval.z+sign*length/2+radius*Math.sin(a)]);
 }
 r.push(r[0]!);
 return r;
}

export function survey(plan:Plan,old:Locations):Locations{
 const out=homes(plan,old);
 // The single-location bakery is exported at town coordinates.
 const bread=old.bakery!.anchors.bench!;
 const next:Anchor={...bread,position:[-56.934,.022,-15.938],
   camera:[-59.192,1.174,-17.464],target:[-57.036,.874,-16.113]};
 const both:Anchor={...bread,camera:[-58.185,1.195,-18.198],target:[-56.58,.94,-15.961],fov:39};
 out.bakery={...old.bakery!,file:"town.glb",seating:{
   'bread-east':{...bread,peer:next.position,together:both},
   'bread-west':{...next,peer:bread.position,together:{...both,position:next.position}}
 }};
 function floor(id:string,y:number,peers:XZ[],staff?:Seat,seats?:Seat[]){
  const anchors:Location['anchors']={};
  const to=([x,z]:XZ)=>at(x,z,y);
  const place:Location={file:'town.glb',indoors:old[id]!.indoors,anchors,peers:peers.map(to)};
  if(staff){place.attendant=at(staff[0],staff[1],y);place.attendantYaw=staff[2];}
  if(seats)place.peerSeats=seats.map(([x,z,yaw])=>({position:at(x,z,y),yaw}));
  out[id]=place;
  function shot(key:string,x:number,z:number,yaw:number,eye:Aim,target:Aim=[0,1.047,0],fov=37,peer?:Seat|XZ){
   const position=at(x,z,y);
   const a:Anchor={position,yaw,camera:sum(position,eye),target:sum(position,target),fov};
   if(peer){
    a.peer=at(peer[0],peer[1],y);
    if(peer.length===3)a.peerYaw=peer[2];
   }
   if(key)anchors[key]=a;
   return a;
  }
  function walk(key:string,points:XZ[],offset:Aim,fov=42){
   const [x,z]=points[0]!,[nextX,nextZ]=points[1]!;
   const a=shot(key,x,z,Math.atan2(nextX-x,nextZ-z),offset,[0,.995,0],fov);
   a.path=points.map(to);
  }
  return {shot,walk,anchors};
 }
 // The same measured ribbons carry stationary, strolling and passing casts.
 for(const key of ['residential','street','commerce','leisure','river'] as const){
  const path=key==='river'?plan.trails.quay:plan.trails[key];
  const [x,z]=path[0]!,[u,v]=path[1]!;
  const yaw=key==='river'?plan.trails.benches[4]![2]:Math.atan2(u-x,v-z);
  const {shot,walk}=floor(key,.011,[path[2]!,path[4]!,path[6]!]);
  const eye:Aim=[3.02*Math.sin(yaw+.42),1.238,3.02*Math.cos(yaw+.42)];
  shot('default',x,z,yaw,eye);
  if(key==='river')shot('lookout',x,z,yaw,[2.667,1.27,.969],[0,1.159,-.107]);
  walk('walkway',path,eye);
 }
 {
  const {shot,walk}=floor('school',.055,[[55.43,-65],[57.72,-62.6],[54.506,-60.34]]);
  shot('default',56.62,-61.71,2.615,[1.746,1.32,-2.527]);
  shot('water',55.086,-62.013,-2.142,[-1.806,1.325,-1.062],[0,1.182,0],36);
  shot('notice-board',49.436,-35.286,pi+.098,[1.332,1.514,2.305],[-.251,1.248,-.649],38);
  walk('walkway',[[56,-36],[56,-80]],[1.54,1.279,-2.965]);
 }
 {
  const {shot,walk}=floor('field',.05,[[132.708,-125],[135.727,-121.217],[134.619,-130.131]]);
  shot('default',133.972,-126.74,-1.727,[-2.836,1.191,-.762]);
  shot('water',127.629,-120.416,1.128,[1.812,1.287,-1.262],[.012,1.174,0],32);
  walk('track',schoolTrack(plan),[-.983,1.067,-3.537]);
 }
 {
  const {shot}=floor('rooftop',7.243,[[56.718,-90.256],[57.615,-90.824],[58.721,-90.161]]);
  shot('default',60.41,-91.026,.27,[1.213,1.239,2.464]);
  shot('lookout',61.439,-85.051,-.28,[2.155,1.448,-.093],[0,1.215,.248]);
  shot('water',58.631,-89.709,.471,[-1.159,1.208,1.817],[0,1.198,0]);
  const bench=(x:number,side:number,key='')=>shot(key,x,-88.237,0,[1.476*side,1.124,1.748],
    [-.137*side,.927,.226],36,[x-.768*side,-88.237,0]);
  out.rooftop!.seating={'shade-left':bench(56.653,-1,'bench'),'shade-right':bench(57.421,1),
    'sun-left':bench(64.669,-1),'sun-right':bench(65.437,1)};
 }
 {
  const [x,,z]=plan.sites.park!;
  const {shot,walk}=floor('park',.014,[[x+1.11,z-1.853],[x-1.074,z-2.02],[x-2.21,z-.434]]);
  shot('default',x,z,.531,[1.478,1.226,2.372]);
  shot('bench',x+6.742,z+9.511,-2.7489,[-1.708,1.039,-1.474],[-.116,.877,.003],34,[x+6.063,z+9.79,-2.7489]);
  shot('lookout',x+.56,z-1.8,-2.785,[2.51,1.239,-.647],[0,1.073,-.11]);
  walk('track',plan.trails.loop,[2.924,1.202,.875]);
  walk('walkway',plan.trails.entry,[1.996,1.233,.742]);
 }
 {
  // Class A faces east. The desk-centred seats in the second and third
  // rows are composed with the same clearance as the shared writing clip.
  const row=(r:number,k:number):Seat=>[45.3333+1.987-1.287*r-.513,-92.702+(k-2.5)*1.368,pi/2];
  const other=row(2,3);
  const {shot}=floor('classroom',3.655,[[47.832,-96.42],[47.846,-95.04],[41.347,-91.36],[48.387,-90.182]],
    [49.641,-94.6,-pi/2],[other,row(3,2),row(3,3),row(1,2)]);
  shot('window',47.982,-97.107,-2.755,[-2.064,1.365,.745],[-.115,1.139,-.049],37);
  shot('default',47.821,-92.078,-.56,[-1.329,1.254,1.741]);
  const [x,z,a]=row(2,2);
  const lead=shot('desk',x,z,a,[1.698,1.202,1.086],[.218,.93,.043],31,other);
  const desk=(p:Seat)=>shot('',...p,[1.48,1.214,.7],[.185,.93,.04],35);
  out.classroom!.seating={lead,shiori:desk(other),rina:desk(row(3,3)),chinatsu:desk(row(3,2))};
  shot('notice-board',41.616,-92.752,-pi/2,[.389,1.39,-1.964],[-.371,1.19,0],39);
  shot('water',47.991,-95.871,1.092,[1.458,1.367,.994],[0,1.173,0],34);
 }
 {
  const peer:Seat=[32.323,-92.543,pi];
  const {shot}=floor('library',3.682,[[28.39,-90.81],[27.72,-92.831],[29.264,-96.56],[28.887,-89.312]],
   [31.196,-87.813,pi],[peer,[30.997,-92.543,pi],[36.925,-94.121,0],[35.599,-92.543,pi]]);
  shot('default',29.258,-94.468,1.964,[1.54,1.29,-1.633]);
  ["lead","rina","chinatsu","shiori"].forEach((id,i)=>
    shot("shelves:"+id,24.024-i*1.721,-92.527,pi,[i===3?2.04:-2.04,1.368,.841],[0,1.088,-.178],36));
  shot('shelves',26.104,-91.383,pi,[2.39,1.273,.627],[0,1.068,-.231]);
  const study=(x:number,z:number,key='')=>{
   // Each lamp stands between the two readers. Shoot from the outer aisle.
   const side=x>36?1:-1;
   return shot(key,x,z,0,[1.627*side,1.132,1.114],[.151*side,.956,.238],33);
  };
  out.library!.seating={lead:study(36.925,-96.749,'desk'),shiori:study(35.599,-96.749),rina:study(36.925,-94.121),chinatsu:study(35.599,-94.121)};
  shot('table',32.323,-94.121,0,[1.996,1.208,.842],[-.021,.866,.389],37,peer);
  shot('water',29.787,-90.544,-.863,[-1.253,1.36,1.188],[0,1.213,0]);
 }
 {
  const {shot}=floor('canteen',.062,[[26.984,-94.152],[24.08,-94.462],[29.283,-94.026],[31.439,-93.928]],
   [27.822,-96.722,0],[[29.553,-91.574,pi],[25.654,-93.162,0],[25.654,-91.574,pi]]);
  shot('default',28.089,-92.268,-.598,[-1.611,1.332,1.747]);
  const table=(x:number,hall:boolean,key='')=>{
   const d=hall?-1:1,side=key?d:x>28?1:-1;
   const a=shot(key,x,hall?-91.574:-93.162,hall?pi:0,
    [1.83*side,1.286,1.239*d],[.027*d,.933,.432*d],37,[x,hall?-93.162:-91.574,hall?0:pi]);
   a.together={...a,camera:[x+(x>28?2.364:-2.364),1.296,-92.368+.358*d],
    target:[x-.015,1.003,-92.368-.052*d],fov:36};
   return a;
  };
  // Meet-ups have their own pair of chairs and never displace diners.
  const pair=table(36.66,false,'table');
  pair.together!.camera=[39.323,1.433,-92.763];
  // Take the aisle ends. The centre chairs cannot be entered from the
  // side with a tray without walking through the adjacent chair backs.
  out.canteen!.seating={'east-window':table(31.025,false),'east-hall':table(31.025,true),
    'west-window':table(24.918,false),'west-hall':table(24.918,true)};
  shot('counter',27.989,-94.533,pi,[-2.044,1.476,.745],[.052,1.117,-.376],37,[28.014,-96.678,0]);
  shot('water',38.526,-95.204,pi/2,[.223,1.291,1.977],[.149,1.166,0],37);
 }
 {
  const {shot}=floor('cafe',.142,[[-24.988,49.439],[-23.523,48.17],[-25.714,47.42]],
   [-24.361,52.417,pi]);
  shot('default',-25.249,47.262,.682,[1.539,1.161,1.734]);
  shot('counter',-24.669,50.361,0,[1.692,1.412,-.541],[0,1.173,.24],43,[-24.063,52.199]);
  shot('table',-27.794,46.538,0,[1.844,1.348,1.061],[-.021,.902,.298],33,[-27.767,47.816,pi-.126]);
  const booths:Record<string,Anchor>={};
  for(const [name,X,Z] of [['daisy',-22.206,46.538],['shelf',-21.684,48.595],
      ['blue',-28.316,48.595],['port',-27.794,46.538]] as const){
    const side=X<-25?1:-1;
    for(const hall of [false,true]){
      const x=hall?X+.027:X,z=hall?Z+1.278:Z;
      const d=hall?-1:1,peer:Seat=hall?[X,Z,0]:[X+.027,Z+1.278,pi-.126];
      const view:Aim=name==='daisy'&&!hall?[1.171,1.33,1.866]:[side*1.914,1.29,1.139*d];
      const a=shot('',x,z,hall?pi-.126:0,view,[0,.917,.219*d],35,peer);
      a.together={...a,camera:[X+side*2.37,1.434,Z+.69+.259*d],
       target:[X,1.062,Z+.64],fov:36};
      booths[name+(hall?'-hall':'-window')]=a;
    }
  }
  out.cafe!.seating=booths;
  shot('water',-25.394,47.618,1.768,[1.879,1.328,-.802],[.051,1.231,0],32);
 }
 {
  const {shot}=floor('cinema',.116,[[91.284,153.331],[92.973,153.94],[88.942,154.068]],
    [86.869,155.442,pi]);
  shot('default',91.784,154.134,2.646,[1.68,1.285,-1.681]);
  shot('counter',86.936,153.731,0,[2.314,1.485,.555],[.011,1.127,.78],37,[86.381,155.339]);
  shot('screen',92.399,161.212,0,[-1.232,1.097,1.121],[.02,.876,.132],41,[93.19,161.212,0]);
  shot('screen-view',92.399,161.212,0,[-1.391,1.804,-2.518],[-.692,1.979,1.69],48,[93.19,161.212,0]);
 }
 {
  const {shot}=floor('bookstore',.141,[[-53.217,47.429],[-52.326,48.568],[-54.381,49.676]],
   [-53.28,52.174,pi]);
  shot('default',-53.051,47.057,.431,[1.551,1.263,1.542]);
  shot('counter',-53.149,50.464,.048,[-1.636,1.499,.203],[.089,1.138,.803],46,[-53.212,52.121]);
  shot('shelves',-55.953,47.561,.052,[1.691,1.202,-.417],[0,1.085,.339],45);
  shot('reading-chair',-55.751,46.589,pi/2,[1.593,1.142,1.089],[.141,.899,.022],37);
 }
 {
  const {shot}=floor('convenience',.12,[[-52.247,19.927],[-51.268,18.255],[-52.29,15.262]],
    [-54.783,19.329,0]);
  shot('default',-51.797,18.71,.042,[.944,1.226,2.336]);
  shot('counter',-55.086,20.983,pi,[2.389,1.597,-.564],[.14,1.139,-.781],37,[-55.039,19.35]);
  shot('table',-47.61,15.318,pi/2,[.718,1.187,1.556],[.19,.841,.056],37);
  shot('water',-51.981,14.842,-.011,[.271,1.24,1.927],[.067,1.16,0],31);
  shot('shelves',-54.114,17.338,pi,[1.741,1.199,.047],[0,1.144,-.273],39);
  shot('drinks',-53.088,14.613,pi,[-1.91,1.234,.394],[0,1.147,-.346],41);
 }
 {
  const {shot}=floor('supermarket',.123,[[-81.574,15.228],[-81.337,17.347],[-76.393,16.241]],
    [-82.956,19.651,0]);
  shot('default',-81.617,18.721,.834,[1.363,1.273,2.162]);
  shot('counter',-83.391,21.381,pi,[2.458,1.593,-.38],[.19,1.125,-.852],37,[-83.222,19.657]);
  shot('shelves',-84.046,17.364,pi,[-1.872,1.251,.422],[0,1.111,-.32],39);
  shot('sundries',-74.584,15.177,pi,[-1.869,1.348,.198],[0,1.126,-.231],39);
  shot('produce',-86.33,17.436,-pi/2,[.292,1.367,1.94],[-.358,1.024,.103],42);
 }
 for(const id of ['bakery','cafe','bookstore','cinema','convenience','supermarket'])
  out[id]=locate(out[id]!,plan.frames[id]!);
 return out;
}
