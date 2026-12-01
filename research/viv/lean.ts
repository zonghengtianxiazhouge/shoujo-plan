import {start,minute,cadence,config} from "./fixture.ts";
import { SimulationEngine } from "../../src/core/engine.ts";
import { createLifeRegistry, lifeView, sendLifeInput, startLifeWorld } from "../../src/life/runtime.ts";
import { writeManualSave, readManualSave } from "../../src/storage/schemas.ts";

const phases=["room","form","funding","exhibition"] as const;
type Chain=typeof phases[number];
type Trace={id:string;time:number;kind:string;causes:string[];seenBy:string[]};
type Rules={start:number;deadline:number;test:(t:number,known:number,closed:boolean, outcomes:Record<string,number>)=>string|undefined};
const rules:Record<Chain,Rules>={
  room:{start:0,deadline:2880,test:(t,_,closed)=>t>=2880?(closed?"rebook":"meet"):undefined},
  form:{start:0,deadline:5760,test:(t,k,closed,o)=>t>=4320&&k>0&&!closed&&(o.rebook||o.meet)?"submit":t>=5760?"miss-form":undefined},
  funding:{start:0,deadline:7200,test:(t,_,closed,o)=>t>=5760&&o.rebook?"cancel-grant":!o.rebook&&o.submit!==undefined&&o.submit<t?"grant":t>=7200?"cancel-grant":undefined},
  exhibition:{start:3600,deadline:7920,test:(t,_,closed,o)=>t>=7920?(o.submit&&(o.rebook||o.grant)?"display":"archive"):undefined},
};
export function lean({restore=false,intervention=true,enableStory=true,prepared=true}={}){
  const c=config();
  const r=()=>createLifeRegistry(c);
  let e=startLifeWorld(r(),{startMs:start,seed:20261201});
  let s={active:(enableStory?["room","form","funding"]:[]) as Chain[],outcomes:{} as Record<string,number>,history:[] as Trace[],injected:false};
  let maxActive=s.active.length,saveBytes=0;
  const add=(kind:string,time:number,causes:string[]=[],seenBy=["lead"])=>s.history.push({id:kind,time,kind,causes,seenBy});
  for(let t=0;t<=10080;t+=cadence){
    e.advanceVirtual(start+t*minute-e.nowMs);
    if(t===1440&&intervention){sendLifeInput(e,{type:"environment",place:"school",closed:true});if(enableStory)add("closure",t);}
    if(t===4320&&intervention)sendLifeInput(e,{type:"environment",place:"school",closed:false});
    if(t===3600&&enableStory){
      const injection=JSON.parse('{"id":"exhibition","template":"conditional-display","delayDays":3}');
      if(injection.id!=="exhibition"||injection.template!=="conditional-display"||injection.delayDays!==3||s.injected)throw Error("invalid fixture");
      s.injected=true;s.active.push("exhibition");
    }
    if(t===4680){
      const raw=JSON.stringify({p2:writeManualSave(e.snapshot()),s});saveBytes=new TextEncoder().encode(raw).length;
      if(restore){const saved=JSON.parse(raw);e=new SimulationEngine(r(),readManualSave(saved.p2));s=saved.s;}
    }
    if(t===1800 || !enableStory)continue; // research clock advances while the story handler is paused
    maxActive=Math.max(maxActive,s.active.length);
    const world=lifeView(e,c),known=world.people.find(x=>x.id==="lead")?.attributes.knowledge??0;
    for(const name of [...s.active]){
      const outcome=rules[name].test(t,known-(prepared?c.actors.lead!.attributes.knowledge!:100),world.environment.closed.includes("school"),s.outcomes);if(!outcome)continue;
      if(outcome==="submit")sendLifeInput(e,{type:"opportunity",id:"club-confirmation",actor:"lead"});
      s.outcomes[outcome]=t;s.active=s.active.filter(q=>q!==name);
      const refs:Record<string,string[]>={rebook:["closure"],submit:["rebook","meet"],grant:["submit"],"cancel-grant":["rebook"],display:["submit","rebook","grant"],archive:["miss-form"]};
      add(outcome,t,(refs[outcome]??[]).filter(x=>s.history.some(y=>y.id===x)),(["rebook","submit"].includes(outcome)?["lead","peer"]:["lead"]));
      break; // same one-outcome budget per host checkpoint as the Viv experiment
    }
  }
  return {p2:e.snapshot(),s,maxActive,saveBytes};
}
export function leanVerified(){
  const a=lean(),b=lean({restore:true}),c=lean({intervention:false});
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error("lean reload diverged");
  const peer=candidate(a.s.history);
  if(!peer||a.s.history.find(x=>x.kind==="closure")?.seenBy.includes("peer"))throw Error("lean perception wrong");
  return {outcomes:a.s.outcomes,control:c.s.outcomes,unprepared:lean({prepared:false}).s.outcomes,saveBytes:a.saveBytes,history:a.s.history,peer,maxActive:a.maxActive};
}
function candidate(history:Trace[]){return history.find(x=>x.kind==="rebook"&&x.seenBy.includes("peer"))?.id;}
