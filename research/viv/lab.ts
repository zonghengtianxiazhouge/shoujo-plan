import {
  attemptAction, constructTreeDiagram, EntityType, initializeVivRuntime, queuePlan, runSiftingPattern, selectAction, tickPlanner,
} from "@siftystudio/viv-runtime";
import baseBundle from "./campus.json" with {type:"json"};
import {start,minute,cadence,config} from "./fixture.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { SimulationEngine } from "../../src/core/engine.ts";
import { createLifeRegistry, lifeView, sendLifeInput, startLifeWorld } from "../../src/life/runtime.ts";
import { writeManualSave, readManualSave } from "../../src/storage/schemas.ts";

const roles = {lead:["lead"],peer:["peer"]};
const clone = structuredClone;
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const newState = () => ({
  nextID:0, internal:null as any, entities:{} as Record<string,any>,
  actions:[] as string[], outcomes:{} as Record<string,number>,
  plans:{} as Record<string,string>, injected:null as null | Injection,
  rngCalls:0, paused:false, readyGate:0,
});
type State=ReturnType<typeof newState>;
type Injection={ id: "exhibition"; template:"conditional-display"; delayDays:number };
const payload = { id:"exhibition", template:"conditional-display", delayDays:3 };
function validateInject(value: unknown): Injection {
  if (!value || typeof value!=="object" ||
      Object.keys(value).sort().join()!=="delayDays,id,template") throw new Error("Unexpected keys");
  const x=value as Injection;
  if (x.id!=="exhibition" || x.template!=="conditional-display" ||
      !Number.isInteger(x.delayDays) || x.delayDays<1 || x.delayDays>3) throw new Error("Invalid injection field");
  return x;
}
function content(injection: Injection|null) {
  const b: any=clone(baseBundle);
  if (injection) {
    // Map a tiny allowlisted wire format into the pinned compiled grammar, not arbitrary Viv AST.
    const definition=clone(b.plans.room);
    definition.name=injection.id;
    const tape=definition.phases.wait.tape;
    tape[0].timeout.amount=injection.delayDays;
    tape.find((x:any)=>x.type==="jumpIfFalse").condition.value.path[0].name="displayReady";
    const events=tape.filter((x:any)=>x.type==="reactionQueue");
    for (const [i,event] of events.entries()) {
      // Same one-role binding shape as the original room fallback.
      event.reaction.value.bindings=clone(events[1].reaction.value.bindings);
      event.reaction.value.targetName=i===0?"display":"archive";
    }
    b.plans[injection.id]=definition;
  }
  return b;
}
function registry(c:ReturnType<typeof config>) {
  const r=createLifeRegistry(c);
  r.registerAttribute({id:"research.rng",initial:0,accepts:v=>typeof v==="number"});
  r.registerBehavior({id:"research.draw",run(ctx){ctx.setAttribute("research.rng",ctx.random());}});
  // The existing synchronous P2 scheduler owns checkpoints; the async Viv work drains immediately afterward.
  r.registerEvent({id:"research.checkpoint",handle(ctx,p){ctx.note("research.checkpoint",p);}});
  return r;
}
function bridge(c:ReturnType<typeof config>, getEngine:()=>SimulationEngine, getState:()=>State):any {
  const view=(id:string)=>{
    const e=getEngine(),s=getState(),world=lifeView(e,c);
    if (s.entities[id]) return clone(s.entities[id]);
    const p=id==="peer"? world.people.find(x=>x.id!=="lead") : world.people.find(x=>x.id===id);
    if (p) {
      const day=(e.nowMs-start)/DAY_MS;
      const known=Number(p.attributes.knowledge??0);
      return {entityType:EntityType.Character,id,name:id==="lead"?"小葵":"同学遥",
        location:p.location??"street",memories:clone(s.entities["memory-"+id]??{}),
        knowledge:known, active:p.active.map(a=>a.id),
        rebook: world.environment.closed.includes("school"),
        formReady: day>=3 && !world.environment.closed.includes("school") && known>s.readyGate && Boolean(s.outcomes.rebook||s.outcomes.meet),
        fundingReady: !s.outcomes.rebook && Boolean(s.outcomes.submit),
        cancelled: day>=4 && Boolean(s.outcomes.rebook),
        displayReady: Boolean(s.outcomes.submit && (s.outcomes.rebook || s.outcomes.grant)),
      };
    }
    if (Object.hasOwn(c.places,id)) return {entityType:EntityType.Location,id,name:id};
    throw new Error("Unknown entity: "+id);
  };
  return {
    provisionActionID:()=> "action-"+ ++getState().nextID,
    updateEntityProperty:(id:string,path:(string|number)[],value:any)=>{const s=getState(); assert(Boolean(s.entities[id])&&path.length===1&&["caused","descendants","report","gloss"].includes(String(path[0])),"unsupported write: "+id+" "+JSON.stringify(path)); s.entities[id][path[0]!]=clone(value);},
    getEntityView:view, getEntityLabel:(id:string)=>view(id).name,
    getCurrentTimestamp:()=> (getEngine().nowMs-start)/minute,
    getEntityIDs:(type:EntityType,location?:string)=>{
      if(type===EntityType.Character)return Object.keys(roles).filter(id=>!location||view(id).location===location);
      if(type===EntityType.Location)return Object.keys(c.places);
      if(type===EntityType.Action)return [...getState().actions];
      return [];
    },
    getVivInternalState:()=>clone(getState().internal),
    saveVivInternalState:(x:any)=>{getState().internal=clone(x);},
    saveActionData:(id:string,x:any)=>{const s=getState(); if(!s.entities[id]) s.actions.push(id);s.entities[id]=clone(x);},
    saveCharacterMemory:(id:string,a:string,x:any)=>{const s=getState(); (s.entities["memory-"+id]??={})[a]=clone(x);},
    saveItemInscriptions:()=>{throw new Error("No items in fixture");},
    rng:()=>{getState().rngCalls++;const e=getEngine();e.runBehavior("research.draw",null);return e.attribute("research.rng");},
    functions:{outcome:(name:string)=>{const s=getState(); assert(!Object.hasOwn(s.outcomes,name),"duplicate "+name); s.outcomes[name]=(getEngine().nowMs-start)/minute; if(name==="submit")sendLifeInput(getEngine(),{type:"opportunity",id:"club-confirmation",actor:"lead"});return true;}},
    debug:{validateAPICalls:true},
  };
}

export async function simulate({restore=false, intervention=true, inject=true, prepared=true}={}) {
  const c=config();
  let e=startLifeWorld(registry(c),{startMs:start,seed:20261201});
  let s=newState();
  s.readyGate=prepared?c.actors.lead!.attributes.knowledge!:100;
  const adapter=bridge(c,()=>e,()=>s);
  const init=()=>initializeVivRuntime({contentBundle:content(s.injected),adapter});
  init();
  // Viv is deliberately not allowed to drive P2's own character/action selection.
  for(const name of ["room","form","funding"]) s.plans[name]=await queuePlan({planName:name,precastBindings:roles});
  for(let t=0;t<=7*1440;t+=cadence)e.scheduleAt(start+t*minute,"research.checkpoint",t);
  const metrics={peakActive:0, observedPaused:false, saveBytes:0, beforeLookupRejected:false, invalidRejected:false, wrongVersionRejected:false, danglingAccepted:false};
  const action=(name:string)=>s.actions.find(id=>s.entities[id].name===name);
  for(let t=0;t<=7*1440;t+=cadence) {
    e.advanceVirtual(start+t*minute-e.nowMs);
    if(t===1440&&intervention){
      sendLifeInput(e,{type:"environment",place:"school",closed:true});
      await attemptAction({actionName:"closure",initiatorID:"lead",precastBindings:{lead:["lead"]}});
    }
    if(t===3*1440&&intervention)sendLifeInput(e,{type:"environment",place:"school",closed:false});
    if(t===1800)s.paused=true;
    if(t===2160)s.paused=false;
    if(t===2*1440+720&&inject){
      try{await queuePlan({planName:"exhibition",precastBindings:roles});}catch{metrics.beforeLookupRejected=true;}
      try{validateInject({...payload, arbitraryCode:"no"});}catch{metrics.invalidRejected=true;}
      s.injected=validateInject(JSON.parse(JSON.stringify(payload)));
      init(); // Narrow append-only probe. Viv's documented contract does not support live replacement.
      const causes=[action("closure"),action("rebook")??action("meet")].filter((id):id is string=>!!id);
      s.plans.exhibition=await queuePlan({planName:"exhibition",precastBindings:roles,causes});
    }
    if(t===3*1440+360) {
      const serialized=JSON.stringify({p2:writeManualSave(e.snapshot()),narrative:s});
      metrics.saveBytes=new TextEncoder().encode(serialized).length;
      assert(Object.keys(s.internal.activePlans).length>0,"checkpoint has no pending plans");
      if(restore){
        const saved=JSON.parse(serialized);
        e=new SimulationEngine(registry(c),readManualSave(saved.p2));
        s=saved.narrative;
        init(); // Same content revision, restored by the host; tested, not upstream guaranteed.
      }
    }
    if(!s.paused) {
      await tickPlanner();
      await selectAction({initiatorID:"lead"});
    } else {
      metrics.observedPaused ||= Object.keys(s.internal.activePlans).length>0;
    }
    metrics.peakActive=Math.max(metrics.peakActive,Object.keys(s.internal.activePlans).length);
  }
  const repaired=action("rebook");
  const causalAnchor=action("display");
  const memoryChecks=repaired?{lead:Boolean(s.entities["memory-lead"]?.[repaired]),peer:Boolean(s.entities["memory-peer"]?.[repaired]),
    peerKnowsClosure:Boolean(s.entities["memory-peer"]?.[action("closure")!])}:null;
  const sift=await runSiftingPattern({patternName:"repaired-day",precastBindings:{protagonist:["peer"]}});
  const causal=causalAnchor?await constructTreeDiagram({actionID:causalAnchor,ansi:false}):null;
  if(inject){
    assert(metrics.beforeLookupRejected&&metrics.invalidRejected,"injection guard not observed");
    const wrong=content(s.injected);wrong.metadata.schemaVersion="0.0.1";
    try{initializeVivRuntime({contentBundle:wrong,adapter});}catch{metrics.wrongVersionRejected=true;}
    const dangling=content(s.injected);
    dangling.plans.exhibition.phases.wait.tape.find((x:any)=>x.type==="reactionQueue").reaction.value.targetName="missing-action";
    try{initializeVivRuntime({contentBundle:dangling,adapter});metrics.danglingAccepted=true;}catch{}
    init();
  }
  return {p2:e.snapshot(),narrative:s,metrics,memoryChecks,sift,causal};
}

export async function verify() {
  const now=()=>performance.now();
  const t=now();const direct=await simulate();const directMs=now()-t;
  const t2=now();const restore=await simulate({restore:true});const restoredMs=now()-t2;
  assert(JSON.stringify(direct)===JSON.stringify(restore),"reload diverged");
  const control=await simulate({intervention:false});
  const missed=await simulate({prepared:false});
  const o=direct.narrative.outcomes, c=control.narrative.outcomes;
  assert(o.rebook===2880&&o.submit===4320&&o["cancel-grant"]===5760&&o.display===7920,"wrong intervention outcomes "+JSON.stringify(o));
  assert(c.meet===2880&&c.submit===4320&&c.grant===4680&&c.display===7920,"wrong control outcomes "+JSON.stringify(c));
  assert(missed.narrative.outcomes["miss-form"]===5760&&missed.narrative.outcomes.archive===7920,"unprepared branch not observed");
  const confirmations=direct.p2.journal.filter(x=>x.id==="life.external" && (x.payload as any).id==="club-confirmation").length;
  assert(confirmations===1&&direct.narrative.rngCalls>0,"P2 input or hosted RNG not observed");
  assert(direct.metrics.peakActive>=3&&direct.metrics.observedPaused,"no concurrency/pause");
  assert(direct.memoryChecks?.lead&&direct.memoryChecks.peer&&!direct.memoryChecks.peerKnowsClosure,"witness test failed");
  assert(direct.sift&&direct.causal?.includes("closure")&&direct.causal?.includes("display"),"causality/sift missing");
  assert(direct.metrics.wrongVersionRejected,"wrong schema accepted");
  return {pass:true, minutes:10080, cadence, directMs, restoredMs, metrics:direct.metrics,
    outcomes:o, control:c, unprepared:missed.narrative.outcomes, confirmations, memory:direct.memoryChecks, sift:direct.sift, causal:direct.causal,
    rngCalls:direct.narrative.rngCalls, factCount:direct.p2.journal.length, p2Rng:direct.p2.world.random, finalNarrativeStatus:direct.narrative.internal.queuedConstructStatuses};
}
