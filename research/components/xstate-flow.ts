import {createActor,createMachine} from "xstate";
import {type Factory} from "./wire.ts";
export const xstate:Factory=(d,g,saved)=>{
  // Model payload never goes into createMachine directly; build from trusted structural mapping.
  const waiting=d.branches.map(b=>({target:b.end,guard:({event}:any)=>event.step.time>=d.notBefore&&g(b.when,event.step.world)}));
  waiting.push({target:d.fallback,guard:({event}:any)=>event.step.time>=d.deadline});
  const states:any=Object.fromEntries([...d.branches.map(b=>b.end),d.fallback].map(s=>[s,{type:"final"}]));
  states.waiting={on:{TICK:waiting}};
  const machine=createMachine({initial:"waiting",states});
  const a=createActor(machine,saved===undefined?{}:{snapshot:saved});a.start();
  return {tick(step){if(a.getSnapshot().status==="done")return null;a.send({type:"TICK",step});const snap=a.getSnapshot();return snap.status==="done"?snap.value as ReturnType<ReturnType<Factory>["tick"]>:null;},save:()=>a.getPersistedSnapshot(),stop:()=>a.stop()};
};
