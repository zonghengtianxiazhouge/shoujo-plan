import {PivotFeet} from '../pivot-feet.ts';
import type {Footwork} from './seat-track.ts';
import type {Group} from 'three';
import type {CastId} from '../cast-actor.ts';
import type {makeGround} from './ground.ts';
import {StairPose} from './stair-pose.ts';
import type {Crossing} from './stairs.ts';

// Metres, from each GLB's standing shoe, ankle-to-toe vector and the
// supporting phase of its authored walk. The four rigs differ in scale.
const shoes={
 mio:{stride:.94,ankleHeight:.084,heel:.058,reach:.108,drop:.053},
 chinatsu:{stride:.963,ankleHeight:.0914,heel:.0585,reach:.1168,drop:.0573},
 rina:{stride:1.023,ankleHeight:.0988,heel:.0478,reach:.1002,drop:.062},
 new_friend:{stride:.992,ankleHeight:.0932,heel:.0519,reach:.1128,drop:.0584},
};

export class CastPace{
 private pivots:PivotFeet|undefined;
 private steps:StairPose|undefined;
 private crossing:Crossing|undefined;
 private readonly shoe;
 private root:Group;
 cycle:number|undefined;
 constructor(root:Group,id:CastId){
  this.root=root;this.shoe=shoes[id];
 }
 travel(distance:number,stairs:Crossing|undefined,surface:ReturnType<typeof makeGround>,cut:boolean){
  this.crossing=stairs;
  if(!stairs||cut)this.steps?.clear();
  if(stairs){
   this.steps??=new StairPose(this.root,surface,this.shoe);
   this.cycle=this.steps.phase(stairs,this.root.rotation.y);
  }else this.cycle=distance/this.shoe.stride%1;
 }
 restore(){this.steps?.restore();this.pivots?.restore();}
 place(dt:number,feet?:Footwork,clip?:string){
  if(feet)(this.pivots??=new PivotFeet(this.root)).plant(feet,this.root.rotation.y,clip);
  if(this.crossing)this.steps!.fit(this.crossing,true,dt);
  this.cycle=undefined;this.crossing=undefined;
 }
}
