import type { Observation } from "../observation/types.ts";
import { shotFor } from "./catalog.ts";

// Matching a location alone would admit a previous person, an interrupted run
// or an earlier stop on the same journey. A held, paused frame may be reused.
export function samePublicScene(rendered:Observation,view:Observation){
  const a=rendered.town,b=view.town;
  if(!a||!b||rendered.station!==view.station||a.id!==b.id||a.location!==b.location)return false;
  const old=a.action,now=b.action;
  if(old?.id!==now?.id||old?.serial!==now?.serial||old?.started!==now?.started||
    old?.segmentStart!==now?.segmentStart||old?.seat!==now?.seat)return false;
  const from=a.journey,to=b.journey;
  if(from||to){
    if(!from||!to||from.leg!==to.leg||from.nodes[from.leg]!==to.nodes[to.leg]||
      from.nodes[from.leg+1]!==to.nodes[to.leg+1])return false;
  }
  if(old?.partners.join()!==now?.partners.join()||a.present.length!==b.present.length||
    a.present.some((p,i)=>p.id!==b.present[i]?.id))return false;
  const left=shotFor(a),right=shotFor(b);
  return !left.private&&!right.private&&left.place===right.place&&left.anchor===right.anchor&&
    left.sequence.join()===right.sequence.join();
}

// One non-blocking completion check per new public projection, independent
// of the optional profiling events. Never certify an occluded or stale draw.
export class ObservedFrame {
  private gl:WebGL2RenderingContext;
  private pending:{sync:WebGLSync;view:Observation}|undefined;
  private painted:Observation|undefined;
  private completedAt:number|undefined;
  constructor(gl:WebGL2RenderingContext){this.gl=gl;}
  clear(){
    if(this.pending)this.gl.deleteSync(this.pending.sync);
    this.pending=undefined;this.painted=undefined;this.completedAt=undefined;
  }
  update(view:Observation){
    const previous=this.pending?.view??this.painted;
    if(previous&&!samePublicScene(previous,view))this.clear();
  }
  submit(view:Observation,visible:()=>boolean){
    if(this.pending||this.completedAt===view.time)return;
    if(!visible()){this.clear();return;}
    const gl=this.gl,sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(sync){this.pending={sync,view};gl.flush();}
  }
  poll(last:Observation,visible:()=>boolean){
    if(!this.pending)return;
    const {sync,view}=this.pending,gl=this.gl,status=gl.clientWaitSync(sync,0,0);
    if(status===gl.TIMEOUT_EXPIRED)return;
    gl.deleteSync(sync);this.pending=undefined;
    if((status!==gl.CONDITION_SATISFIED&&status!==gl.ALREADY_SIGNALED)||gl.isContextLost()||
      !visible()||!samePublicScene(view,last)){this.clear();return;}
    this.painted=view;this.completedAt=last.time;
  }
  matches(last:Observation,current:Observation){
    // 'current' is the next simulation pulse. The previous one must have
    // reached the screen; a stalled canvas cannot keep earning new sightings.
    return !!this.painted&&this.completedAt===last.time&&!this.gl.isContextLost()&&samePublicScene(this.painted,current);
  }
  visibility(last:Observation,current:Observation){
    if(this.matches(last,current))return true;
    // The next action hasn't been submitted yet. Hold just this interval,
    // never a missing draw, a move, a privacy cut, or a different subject.
    const a=last.town,b=current.town;
    if(a&&b&&a.id===b.id&&last.station===current.station&&a.location&&a.location===b.location&&
       !a.journey&&!b.journey&&!shotFor(b).private&&
       (a.action?.serial!==b.action?.serial||a.action?.id!==b.action?.id)&&this.matches(last,last))
      return "transition" as const;
    return false;
  }
}
