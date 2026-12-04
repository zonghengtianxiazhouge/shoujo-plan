import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { excluded, scenes, seed } from "./fixtures.mjs";
import { actorRequest, buildKnowledge, checkPair, hash } from "./knowledge.mjs";

export const pin="41af5dff9558e315ccf82d450450a642a427abba";
export const model="gpt-6-luna", effort="xhigh";
export async function baseline(root) {
  const git=(...args)=>execFileSync("git",["-c","safe.directory="+resolve(root).replaceAll("\\","/"),"-C",root,...args],{encoding:"utf8"}).trim();
  assert.equal(git("rev-parse","HEAD"),pin,"R2.4 源码版本不匹配");
  assert.equal(git("status","--porcelain","--untracked-files=no"),"","R2.4 检出有未提交的改动");
  const load=name=>import(pathToFileURL(resolve(root,name)).href);
  const [{personaTown},{command},{STATE,BEGIN,WORK,interactionView},{packet},
    {mockSettings},{readManualSave,writeManualSave},{decodeTurnExpression},{revisedHearing},{storyView},
    {effectiveCard,PERSONA_STATE},{requestForApi},{kinds},{project}] = await Promise.all([
      "src/app/persona-v2-town.ts","src/interaction/runtime.ts","src/interaction/state.ts","src/interaction/work.ts",
      "src/model/tasks.ts","src/storage/schemas.ts","src/model/persona-expression.ts","src/model/speech-scope.ts","src/story/runtime.ts",
      "src/content/persona-v2/evolution.ts","research/r23/api.mjs","src/model/language.ts","src/life/attributes.ts"
    ].map(load));
  const town=personaTown("V2",true,{});
  const settings={defaults:{...mockSettings,provider:"compatible",baseURL:"https://api.openai.com/v1",
    model,timeoutMs:118000,inputBudget:64000,maxOutput:4096}};
  const request=req=>requestForApi(req,kinds);
  const snapshot=(e)=>writeManualSave(e.snapshot());
  const receiptRows=(story,t,j)=>{
    const r=t.receipt, c=t.choice, actor=t.actor;
    const chain=story.active[r.chain]??story.archive[r.chain];
    if(r.chain && chain?.slot?.commitment){
      const fact=story.facts.find(f=>f.id===chain.slot.commitment && f.chain===r.chain && f.kind==="accept" &&
        f.at<=j.created && chain.slot.actors.includes(actor));
      assert.ok(fact,"软约定没有对应的接受回执");
      return [{id:fact.id,kind:"offer",actor,target:c?.key??r.chain,status:"accepted",at:fact.at,turnId:t.id,text:r.disposition}];
    }
    if(c?.type==="relay"){
      const passed=r.disposition==="这条消息已经转述给对方。";
      const delivered=passed&&story.observations.find(o=>o.observer===c.to && o.from===actor && o.channel==="told" && o.at===r.at);
      assert.ok(!passed||delivered,"成功转述没有对应的接收记录");
      return [{id:delivered?.id??("receipt-"+t.id),kind:"relay",actor,target:c.to,status:passed?"completed":"not_completed",
        at:r.at,turnId:t.id,text:r.disposition}];
    }
    return [];
  };
  const pastWitness=(story,e,s,t,j)=>{
    const rows=story.observations.filter(o=>o.observer===t.actor && o.at<=j.created);
    return Object.fromEntries(e.map(({ref})=>{
      const m=s.memories[t.actor].find(m=>m.ref===ref);
      if(m.source==="claim"){
        const o=rows[Number(m.original.slice(2))], fact=o?.fact&&story.facts.find(f=>f.id===o.fact);
        return [ref,{at:fact?.at??null,reported:o?.channel==="told",from:o?.from??null,channel:o?.channel??null}];
      }
      return [ref,{at:m.source==="activity"?m.at:null}];
    }));
  };
  function settle(e,id,text,value,choice) {
    command(e,BEGIN,{id,actor:"lead",input:text,...(choice?{choice}:{})});
    let s=interactionView(e), u=s.jobs["u-"+id];
    if(u.status==="waiting"){
      e.advanceVirtual(Math.min(u.until-e.nowMs,town.options.deferMin*60_000));
      s=interactionView(e);u=s.jobs["u-"+id];
    }
    assert.equal(u.status,"ready",id);
    const ticket={id:u.id,task:u.task,timeline:s.timeline};
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    const heard=revisedHearing(value,text);
    command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:heard});
    return heard;
  }
  function make(scene,{paired=true}={}) {
    let e=town.start(seed,true,"r25-"+scene.id);
    const at=e.nowMs+scene.offset*60_000;
    if(scene.prior){
      const [input,reply,scope="personal"]=scene.prior;
      e.advanceVirtual((scene.offset>1440?67:scene.offset-3)*60_000);
      settle(e,"pre",input,{items:[],scope});
      const s=interactionView(e),ticket={id:"v-pre",task:"express",timeline:s.timeline};
      command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
      command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{text:reply,refs:[]}});
      assert.equal(interactionView(e).turns.pre.reply.text,reply);
    }
    e.advanceVirtual(at-e.nowMs);
    const condition=e.snapshot(), person=condition.world.attributes["life.person.lead"];
    const subject=project(town.config.life,person,e.nowMs);
    person.lastMs=e.nowMs;person.attributes=subject.attributes;person.mood.immediate={...subject.immediate,ease:scene.ease};
    condition.world.attributes[STATE].trust.lead=scene.trust;
    e=town.restore(condition);
    const start=snapshot(e);
    const id="current", hearingInput=scene.hearing??{items:[],scope:"personal"};
    const hearing=settle(e,id,scene.text,hearingInput,scene.choice);
    const s=interactionView(e),job=s.jobs["v-"+id],t=s.turns[id];
    assert.ok(t.receipt && !t.reply && !t.silence && job.status==="ready");
    const req=town.trial.compile(packet(s,town.options,job,e),{engine:e,state:s,job,model:settings});
    const card=effectiveCard(town.bundle.card,e.attribute(PERSONA_STATE),job.created);
    const story=storyView(e);
    const receipts=receiptRows(story,t,job);
    const p=buildKnowledge({req,state:s,job,version:card.card_id+"@"+card.revision,receipts,
      memoryBasis:pastWitness(story,req.data.evidence,s,t,job)});
    const end=snapshot(e);
    assert.equal(snapshot(town.restore(readManualSave(end))),end,"冻结存档往返不一致");
    const match=paired?checkPair(req,p):null;
    return {id:scene.id,scene,hearingInput,hearing,gameReceipt:t.receipt,packet:p,match,
      snapshotHash:hash(end),receiptVersion:hash([t.receipt,receipts]),before:start,settled:end,legacyData:req.data,
      legacyRequest:request(req),newRequest:request(actorRequest(p))};
  }
  function oldGate(legacyData,candidateRaw){
    return decodeTurnExpression({task:"express",data:legacyData},candidateRaw,legacyData.evidence.map(e=>e.ref));
  }
  return {make,oldGate,request,fixtures:()=>scenes.map(s=>make(s)),
    projection:()=>make(excluded,{paired:false})};
}
