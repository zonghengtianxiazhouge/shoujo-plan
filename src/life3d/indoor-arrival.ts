import type { RoomArrivalCursor } from "../storage/schemas.ts";
import type { Clips, Locations, Shot, Vec3 } from "./catalog.ts";
import type { PivotCue } from "./pivot-feet.ts";
import type { Frame } from "./playback.ts";
import { doorOutside, indoorAnchor, roomRoute } from "./indoor-route.ts";
import { indoorPace, legacyIndoorTime, sampleIndoorPace, type IndoorPace } from "./indoor-pace.ts";

export type ArrivalPose = Readonly<{position:Vec3;yaw:number;phase:"release"|"turn"|"walk"|"align";target:string;metres:number;length:number;pivot?:PivotCue}>;
type Contact={place:string;anchor:string;position:Vec3;yaw:number;clip:string};
type Active={key:string; target:Shot; from:Vec3; yaw:number; source:string; exit:"rise"|"get_up"|null;
  plan:IndoorPace; elapsed:number; first:boolean; exitMs:number; observed:number; observedElapsed:number};
function withShot(s:Shot,sequence:readonly string[],anchor=indoorAnchor):Shot {
  return {...s,anchor,sequence,reverse:false,leg:-1,private:false,layered:false};
}
const paceTag=":indoor-pace-1";
function identity(v:Frame) {
  const a=v.town.action;
  return [v.town.id,a?.id??"",a?.serial??-1,a?.started??0,v.shot.anchor].join(":");
}
/** Player-facing physical arrival, driven by elapsed virtual time. It never
 * writes the simulation or advances its clock. A retarget uses the last
 * displayed foot point, even when the previous activity never reached a fixture. */
export class IndoorArrival {
  private contact:Contact|undefined;
  private active:Active|undefined;
  private previous:Frame|undefined;
  private done:string|undefined;
  private places:Locations;
  private clips:Clips;
  constructor(places:Locations,clips:Clips){this.places=places;this.clips=clips;}
  reset(){this.contact=undefined;this.active=undefined;this.previous=undefined;this.done=undefined;}
  get shot(){return this.active?withShot(this.active.target,["walk"]):undefined;}
  rendered(s:Shot,p:Vec3,yaw:number,clip:string){
    this.contact={place:s.place,anchor:s.anchor,position:[...p],yaw,clip};
  }
  private target(s:Shot){return s.private?doorOutside:this.places.room?.anchors[s.anchor]?.position;}
  private begin(v:Frame,from:Vec3,yaw:number,source:string,exit:Active["exit"],elapsed=0,legacy=false) {
    const to=this.target(v.shot), walk=this.clips.walk, route=to&&roomRoute(from,to);
    if(!route || !walk?.stride || route.length<.075)return false;
    if(exit!==null&&!this.clips[exit])exit=null;
    if(!this.places.room?.anchors[source])exit=null;
    const exitMs=exit?1000*this.clips[exit]!.seconds:0, speed=walk.stride/walk.seconds;
    if(!Number.isFinite(speed)||speed<=0)return false;
    const plan=indoorPace(route,yaw,this.places.room!.anchors[v.shot.anchor]!.yaw,speed);
    const progress=Math.min(exitMs+plan.duration,legacy&&elapsed>=exitMs
      ?exitMs+legacyIndoorTime(plan,elapsed-exitMs,speed):elapsed);
    this.active={key:identity(v),target:v.shot,from:[...from],yaw,source,exit,plan,
      elapsed:progress,first:true,exitMs,observed:v.time,observedElapsed:progress};
    return true;
  }
  update(v:Frame):boolean {
    const prev=this.previous;this.previous=v;
    const key=identity(v);
    const eligible=!!v.memory&&v.shot.place==="room"&&!v.town.journey&&!!this.places.room?.anchors[indoorAnchor];
    const discontinuity=prev&&(v.time<prev.time||v.time-prev.time>Math.max(1,prev.rate,v.rate)*2200);
    if(!eligible||discontinuity){
      this.active=undefined;this.contact=undefined;this.done=undefined;
      if(v.memory)delete v.memory.arrival;
      return false;
    }
    if(this.active?.target.anchor===v.shot.anchor){
      this.active.target=v.shot;this.active.key=key;
      return true;
    }
    const c=this.contact;
    this.active=undefined;
    if(!prev){
      const saved=v.memory?.arrival;
      if(saved&&(saved.key===key||saved.key===key+paceTag)&&saved.target===v.shot.anchor&&saved.at<=v.time&&
        this.begin(v,saved.from,saved.yaw,saved.source,saved.exit,saved.elapsed,saved.key===key))return true;
      if(v.memory)delete v.memory.arrival;
      return false; // An old save never reconstructs an unobserved private approach.
    }
    if(!c || c.place!=="room" || prev.shot.place!=="room" || prev.town.journey ||
      (c.anchor===v.shot.anchor && c.anchor!==indoorAnchor) || this.done===key) {
      if(v.memory)delete v.memory.arrival;
      return false;
    }
    const pose=this.clips[c.clip]?.posture;
    const exit=pose==="sit"?"rise":pose==="lie"?"get_up":null;
    if(!this.begin(v,c.position,c.yaw,c.anchor,exit)){
      if(v.memory)delete v.memory.arrival;
      return false;
    }
    return true;
  }
  frame(v:Frame,wallSeconds:number):{pose:ArrivalPose;shot:Shot;clip:string;seconds:number}|null|undefined {
    const m=this.active;
    if(!m)return;
    const limit=m.exitMs+m.plan.duration, held=v.paused||v.presentationHeld;
    if(m.first)m.first=false;
    else if(!held&&m.elapsed>=limit){
      this.active=undefined;this.done=m.key;
      if(v.memory)delete v.memory.arrival;
      return null;
    }else if(!held){
      m.elapsed=Math.min(limit,Math.max(m.elapsed+1000*Math.max(0,wallSeconds)*v.rate,
        m.observedElapsed+Math.max(0,v.time-m.observed)));
    }
    const p=sampleIndoorPace(m.plan,Math.max(0,m.elapsed-m.exitMs),m.yaw);
    const leaving=m.exit!==null&&m.elapsed<m.exitMs;
    const clip=leaving?m.exit!:p.phase==="walk"?"walk":"breathe";
    const pose:ArrivalPose={position:leaving?m.from:p.position,yaw:leaving?m.yaw:p.yaw,phase:leaving?"release":p.phase,
      target:m.target.anchor,metres:p.metres,length:m.plan.route.length,...(!leaving&&p.pivot?{pivot:p.pivot}:{})};
    if(v.memory){
      const cursor:RoomArrivalCursor={key:m.key+paceTag,target:m.target.anchor,source:m.source,from:[...m.from],yaw:m.yaw,
        exit:m.exit,at:v.time,elapsed:m.elapsed};
      v.memory.arrival=cursor;
    }
    return {pose,clip,shot:withShot(m.target,[clip],leaving?m.source:indoorAnchor),
      seconds:leaving?m.elapsed/1000:p.phase==="walk"?(p.metres/this.clips.walk!.stride%1)*this.clips.walk!.seconds:0};
  }
}
