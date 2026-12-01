import {lifeLab} from "../../src/content/life-lab.ts";
import {SimulationEngine} from "../../src/core/engine.ts";
import {createLifeRegistry,lifeView,sendLifeInput,startLifeWorld} from "../../src/life/runtime.ts";
import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";
import {accept,gate,type Gate,type Factory,type Def,type Outcome,initial,injected,simple,shape} from "./wire.ts";
const start=Date.UTC(2026,11,7,7), minute=60000, span=10080, cadence=360;
export const cases={intervene:{close:true,prepared:true},control:{close:false,prepared:true},unprepared:{close:true,prepared:false}};
const ref={intervene:{rebook:2880,submit:4320,"cancel-grant":5760,display:7920},control:{meet:2880,submit:4320,grant:4680,display:7920},unprepared:{rebook:2880,"miss-form":5760,"cancel-grant":6120,archive:7920}};
export function run({factory=simple,guard=gate,check=shape,restore=false,close=true,prepared=true}:{
   factory?:Factory;guard?:Gate;check?:(x:any)=>boolean;restore?:boolean;close?:boolean;prepared?:boolean}={}){
  const config=structuredClone(lifeLab);
  config.opportunities["club-confirmation"]={label:"社团确认收到报名",bonus:0,mood:{ease:4}};
  const registry=()=>{const r=createLifeRegistry(config);
    r.registerEvent({id:"narrative.check",handle(ctx,value){ctx.note("narrative.check",value);}});return r;};
  let e=startLifeWorld(registry(),{startMs:start,seed:20261201});
  let state={defs:structuredClone(initial),outcomes:{} as Partial<Record<Outcome,number>>,trace:[] as {id:string;time:number;cause:string[]}[]};
  let actors=new Map(state.defs.map(d=>[d.id,factory(d,guard)]));
  const done=(name:Outcome)=>state.outcomes[name]!==undefined;
  let saveBytes=0, peak=actors.size, rejected=0;
  for(let t=0;t<=span;t+=cadence)e.scheduleAt(start+t*minute,"narrative.check",t);
  for(let t=0;t<=span;t+=cadence){
    e.advanceVirtual(start+t*minute-e.nowMs);
    if(t===1440&&close){sendLifeInput(e,{type:"environment",place:"school",closed:true}); state.trace.push({id:"closure",time:t,cause:[]});}
    if(t===4320&&close)sendLifeInput(e,{type:"environment",place:"school",closed:false});
    if(t===3600){
      const exists=(id:string)=>actors.has(id);
      const raw=JSON.parse(injected);
      for(const bad of [{...raw,deadline:1},{...raw,sideEffect:"unknown"},{...raw,fallback:"grant"},
        {...raw,branches:[{when:{all:["arbitrary"]},end:"display"}]}]){
        try{accept(JSON.stringify(bad),t,exists,check);}catch{rejected++;}
      }
      try{accept(injected+" ".repeat(4096),t,exists,check);}catch{rejected++;}
      const d=accept(injected,t,exists,check);
      state.defs.push(d);actors.set(d.id,factory(d,guard));
      try{accept(injected,t,exists,check);}catch{rejected++;}
    }
    if(t===4680){
      const blob=JSON.stringify({p2:writeManualSave(e.snapshot()),state,flows:Object.fromEntries([...actors].map(([k,v])=>[k,v.save()]))});
      saveBytes=new TextEncoder().encode(blob).length;
      if(restore){
        const next=JSON.parse(blob);
        e=new SimulationEngine(registry(),readManualSave(next.p2));state=next.state;
        for(const a of actors.values())a.stop();
        actors=new Map(state.defs.map((d:Def)=>[d.id,factory(d,guard,next.flows[d.id])]));
      }
    }
    if(t===1800)continue;
    const v=lifeView(e,config), knowledge=v.people.find(p=>p.id==="lead")!.attributes.knowledge!;
    const world={schoolClosed:v.environment.closed.includes("school"),clubReady:knowledge>(prepared?config.actors.lead!.attributes.knowledge!:100)&&(done("rebook")||done("meet")),
      rebooked:done("rebook"),submitted:done("submit"),funded:done("grant"),cancelled:t>=5760&&done("rebook"),settle:true};
    peak=Math.max(peak,actors.size);
    for(const d of state.defs){
      const outcome=actors.get(d.id)!.tick({time:t,world});
      if(!outcome)continue;
      if(done(outcome))throw Error("double effect");
      state.outcomes[outcome]=t;
      const cause=({rebook:["closure"],submit:["rebook","meet"],grant:["submit"],"cancel-grant":["rebook"],display:["rebook","grant","submit"],archive:["miss-form"]} as Partial<Record<Outcome,string[]>>)[outcome]??[];
      state.trace.push({id:outcome,time:t,cause:cause.filter(k=>state.trace.some(f=>f.id===k))});
      if(outcome==="submit")sendLifeInput(e,{type:"opportunity",id:"club-confirmation",actor:"lead"});
      break;
    }
  }
  const flows=Object.fromEntries([...actors].map(([k,v])=>[k,v.save()]));
  for(const a of actors.values())a.stop();
  return {p2:e.snapshot(),state,flows,peak,rejected,saveBytes};
}
export function trial(factory:Factory,guard:Gate,check=shape){
  const out:any={};
  for(const [name,value] of Object.entries(cases)){
    const orig=run({factory,guard,check,...value}),restored=run({factory,guard,check,...value,restore:true});
    const same=JSON.stringify(orig)===JSON.stringify(restored);
    if(!same||orig.rejected!==6||orig.peak!==4||JSON.stringify(orig.state.outcomes)!==JSON.stringify(ref[name as keyof typeof ref]))throw Error("scenario "+name+" "+JSON.stringify({same,rejected:orig.rejected,outcome:orig.state.outcomes}));
    const confirmations=orig.p2.journal.filter(x=>x.id==="life.external"&&(x.payload as any).id==="club-confirmation").length;
    if(confirmations!==(name==="unprepared"?0:1))throw Error("confirmation effect");
    out[name]={outcomes:orig.state.outcomes,causalTrace:orig.state.trace,saveBytes:orig.saveBytes,identicalAfterRestore:same,invalidRejected:orig.rejected,confirmations,peakChains:orig.peak};
  }
  return out;
}
