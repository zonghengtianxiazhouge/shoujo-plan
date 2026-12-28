import {ObservedFrame} from "../../src/life3d/observed-frame.ts";
import type {Observation} from "../../src/observation/types.ts";

/** A controllable GPU fence, not a stub returning "visible". A draw is only
 * observed on a later pulse, with the same ordering as the player HUD. */
export function display(){
  const syncs=new Set<object>();
  let status=2,lost=false;
  const frame=new ObservedFrame({
    TIMEOUT_EXPIRED:1,CONDITION_SATISFIED:2,ALREADY_SIGNALED:3,
    fenceSync(){const s={};syncs.add(s);return s;},
    clientWaitSync:()=>status,flush(){},isContextLost:()=>lost,
    deleteSync(sync:object){if(!syncs.delete(sync))throw Error("fence released twice");},
  } as unknown as WebGL2RenderingContext);
  let last:Observation|undefined;
  return {frame,syncs,
    delay(hold:boolean){status=hold?1:2;},
    lose(){lost=true;},
    pulse(view:Observation,visible=true){
      const projection=!!last&&visible&&frame.visibility(last,view);
      frame.update(view);
      last=view;
      if(visible){frame.submit(view,()=>true);frame.poll(view,()=>true);}
      else frame.clear();
      return projection;
    }};
}
