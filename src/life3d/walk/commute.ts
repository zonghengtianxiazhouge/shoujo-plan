import type {Journey} from '../../observation/town.ts';
import type {Anchor,Vec3} from '../catalog.ts';

import {itinerary} from './itinerary.ts';

// Archives that predate measured journeys store only a time budget per
// street. Frame those walks at their original stride, but take every shot
// on a verified flat stretch of the *current* pavement, not the old grid.
// Each cut is [start, end] in lane seconds, followed by lens offsets (m).
type Cut=[from:number,to:number,dx:number,dz:number,inside?:boolean];
const cuts:[string,string,...Cut[]][]=[
 ["room","street",[23.6815,41.9372,2.548,1.209],[51.7052,64.819,1.276,2.515]],
 ["chinatsu-home","street",[12.7912,24.0231,2.567,-1.168],[108.3188,123.5013,2.56,-1.182]],
 ["rina-home","street",[28.6163,35.8079,2.686,-0.86],[73.2725,91.5282,2.548,1.209],[101.2962,114.41,1.276,2.515]],
 ["shiori-home","street",[21.0706,34.1844,1.276,2.515],[46.0439,58.7347,1.652,2.286]],
 ["street","convenience",[41.1119,50.7743,-2.267,1.677],[84.8353,104.4217,-2.664,0.924],[134.6205,148.3298,-1.387,2.455]],
 ["street","supermarket",[41.1119,50.7743,-2.267,1.677],[84.8353,104.4217,-2.664,0.924],[186.569,207.9614,0.821,2.698]],
 ["street","school",[6.6311,23.2545,2.459,-1.381],[108.5936,119.3675,2.637,1],[188.522,200.3835,2.65,-0.964]],
 ["school","classroom",[0,35.4962,-1.152,-2.574],[76.1786,99.0793,-2.574,1.152,true]],
 ["school","canteen",[0,35.4962,-1.152,-2.574],[40.038,57.5952,-2.788,0.421,true]],
 ["school","library",[0,35.4962,-1.152,-2.574],[76.1786,114.3465,-2.574,1.152,true]],
 ["school","field",[0,35.4962,-1.152,-2.574],[74.4472,106.5136,-2.699,0.817]],
 ["classroom","rooftop",[2.6964,25.5971,2.433,1.426,true],[50.1765,65.4437,-2.574,1.152]],
 ["school","commerce",[76.2558,96.6744,2.234,-1.721],[195.286,214.3207,-2.788,0.422],[302.0693,332.2465,-2.519,1.267]],
 ["school","river",[76.2558,96.6744,2.234,-1.721],[235.858,249.6861,-2.677,0.887],[348.9931,374.3177,-0.764,2.714]],
 ["commerce","leisure",[33.4388,42.6723,1.579,2.337],[65.1212,90.4458,-0.764,2.714],[105.7542,124.8985,-0.678,2.737]],
 ["convenience","commerce",[9.1989,18.9239,2.668,-0.912],[31.7116,41.0872,2.543,1.218]],
 ["supermarket","commerce",[38.1678,48.8384,2.48,-1.343],[75.8636,83.681,2.544,-1.217],[83.681,120.9106,2.554,-1.196]],
 ["commerce","bookstore",[8.7385,11.511,-2.782,0.464],[14.2117,49.4818,-2.457,-1.384]],
 ["commerce","cafe",[14.2117,22.0495,-2.457,-1.384]],
 ["leisure","cinema",[9.3968,23.0298,1.608,2.316],[67.7398,75.3733,-0.823,-2.697]],
 ["leisure","park",[27.8724,33.4392,2.693,-0.837]],
 ["leisure","river",[0.9858,12.3713,2.814,0.177],[64.9939,88.3631,-0.823,-2.697],[120.729,124.6455,2.71,-0.78]],
 ["park","river",[20.0873,35.431,-0.825,-2.697],[45.9909,69.3601,-0.823,-2.697]],
];
export type Passage={anchor:Anchor;length:number;indoors:boolean};
export const passages:[string,string,number,...Passage[]][]=cuts.map(([a,b,...takes])=>{
 const line=itinerary(a,b);
 const shots=takes.map(([begin,end,dx,dz,indoors=false]):Passage=>{
  const position=line.place(begin),last=line.place(end);
  const [x,y,z]=position;
  const camera:Vec3=[x+dx,y+1.301,z+dz];
  return {length:Math.hypot(last[0]-x,last[2]-z),indoors,
   anchor:{position,path:[position,last],yaw:Math.atan2(last[0]-x,last[2]-z),fov:41,camera,target:[x,y+1.065,z]}};
 });
 return [a,b,Math.floor(shots.length/2),...shots];
});

type Reel={shots:Passage[];reverse:boolean;primary:Passage};
const directed=new Map<string,Reel>();
for(const [a,b,index,...shots] of passages){
 const primary=shots[index]!;
 directed.set(a+'>'+b,{shots,primary,reverse:false});
 directed.set(b+'>'+a,{shots:[...shots].reverse(),primary,reverse:true});
}

// Select windows by the observed leg. The engine owns the minutes; within
// one window the gait owns the metres, regardless of the simulation rate.
// A changed speed cannot slide the actor or move a paused inspection frame.
export function travelCamera(){
 let key='',segment=-1,sequence:Passage[]=[];
 let start=0,meters=0,budget=0,previous=0,reverse=false;
 return (j:Journey,serial:number,rate:number,elapsed:number,stride:number)=>{
  const edge=j.nodes[j.leg]+'>'+j.nodes[j.leg+1];
  const current=serial+':'+j.leg+':'+edge;
  if(current!==key||elapsed<previous){
   const reel=directed.get(edge);
   if(!reel)throw Error('缺少路段镜头：'+edge);
   budget=j.legMs*.001/Math.max(rate,1);
   sequence=budget<7?[reel.primary]:budget<11&&reel.shots.length>2?[reel.shots[0]!,reel.shots.at(-1)!]:reel.shots;
   reverse=reel.reverse;segment=-1;key=current;
  }
  previous=elapsed;
  const now=Math.max(0,Math.min(.999999,j.legProgress))*sequence.length;
  const index=Math.floor(now),shot=sequence[index]!;
  if(index!==segment){
   start=elapsed;segment=index;
   const span=budget*stride/sequence.length;
   meters=Math.max(0,shot.length-span)*.48+span*(now-index)%shot.length;
  }
  return {anchor:shot.anchor,indoors:shot.indoors,distance:meters+stride*(elapsed-start),reverse};
 };
}
