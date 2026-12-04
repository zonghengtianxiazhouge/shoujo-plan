import test from "node:test";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { experimentalAppraisal } from "../src/interaction/appraisal.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN,STATE,WORK,interactionView } from "../src/interaction/state.ts";
import { packet } from "../src/interaction/work.ts";
import { shareTopic } from "../src/interaction/relationship.ts";
import { project } from "../src/life/attributes.ts";
import type { Person } from "../src/life/types.ts";
import { naturalVoice } from "../src/model/natural-voice.ts";
import { decodeTurnExpression } from "../src/model/persona-expression.ts";
import { fitRequest,mockSettings } from "../src/model/tasks.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import type { Json } from "../src/core/json.ts";

const model={defaults:mockSettings};
function heard(offset:number,input:string,scope:Json, seed=20261206) {
  const town=officialTown({appraisalRules:experimentalAppraisal,languageRules:"intent",languageTrial:"r21-d"});
  const engine=town.start(seed,true);engine.advanceVirtual(offset*60_000);
  return heardIn(town,engine,input,scope);
}
function heardIn(town:ReturnType<typeof officialTown>,engine:SimulationEngine,input:string,scope:Json) {
  command(engine,BEGIN,{id:"r21-test",actor:"lead",input});
  const before=interactionView(engine), u=before.jobs["u-r21-test"]!;
  assert.equal(u.status,"ready","test contact should occur while the actor is available");
  const stamp={id:u.id,task:"understand",timeline:before.timeline};
  command(engine,WORK,{...stamp,op:"claim",attempt:0,refs:[]});
  command(engine,WORK,{...stamp,op:"result",attempt:1,mode:"mock",value:{items:[],scope}});
  const state=interactionView(engine), job=state.jobs["v-r21-test"]!;
  return {town,engine,state,job,input:packet(state,town.options,job,engine)};
}
test("understanding's mistaken past label does not turn current novel preferences into a memory denial",()=>{
  const f=heard(1561,"话说你平时都看啥小说啊","past");
  const old=fitRequest(model,f.input);
  assert.equal(old.data.unconfirmedPast,true);
  const denied=decodeTurnExpression(old,'{"impression":"推理小说吧"}',[]);
  assert.ok("text" in denied && denied.text==="我没印象。");
  const out=naturalVoice("C")(f.input,{...f,model});
  assert.equal(out.data.unconfirmedPast,undefined);
  assert.equal(out.data.input,"话说你平时都看啥小说啊");
  const v=decodeTurnExpression(out,'{"say":"推理小说吧"}',[]);
  assert.ok("text" in v && v.text==="推理小说吧");
  assert.match(out.system,/JSON/i);
  assert.equal(f.state.turns["r21-test"]!.receipt!.scope,"past");
  const risk=heard(1561,"你记得去年有没有读完那本小说吗","past");
  risk.input.data.evidence=[];
  const blocked=naturalVoice("C")(risk.input,{...risk,model});
  assert.equal(blocked.data.unconfirmedPast,true);
});
test("ordinary meal and sleep answers use the actor's completed actions, not world-wide or unrelated stories",()=>{
  const sleep=heard(742,"早啊，昨晚睡得咋样",{personal:["早啊"],past:["昨晚睡得咋样"]});
  const rest=naturalVoice("E")(sleep.input,{...sleep,model});
  assert.equal(rest.data.input,"早啊\n昨晚睡得咋样");
  assert.deepEqual(rest.data.recentLife,[{when:"今天 06:10",event:"结束了一段睡眠"}]);
  assert.ok(rest.system.includes("没有录下的睡眠感受"));
  const meal=heard(1386,"吃饭了没","personal");
  const dinner=naturalVoice("C")(meal.input,{...meal,model});
  assert.deepEqual(dinner.data.recentLife,[{when:"今天 16:57",event:"吃了自己做的饭"}]);
  assert.equal(dinner.data.mealUnconfirmed,undefined);
  const earlier=heard(62,"吃饭了没","personal");
  assert.equal(naturalVoice("D")(earlier.input,{...earlier,model}).data.recentLife,undefined);
  const speculative=heard(1386,"你昨晚吃饭时遇见了谁","past");
  assert.equal(naturalVoice("C")(speculative.input,{...speculative,model}).data.recentLife,undefined);
});

test("named meals match the authored action, not the latest completion or time of day",()=>{
  const town=officialTown({appraisalRules:experimentalAppraisal,languageRules:"intent",languageTrial:"r21-d"});
  const world=town.start(20261206,true);
  world.advanceVirtual(14353*60_000);
  const fixture=world.snapshot();
  // Controlled hunger branch after an autonomous school lunch. The journal is
  // untouched; the real planner must choose, cook and finish its later meal.
  (fixture.world.attributes["life.person.lead"] as unknown as Person).attributes.satiety=14;
  const evening=town.restore(readManualSave(writeManualSave(fixture)));
  evening.advanceVirtual(115*60_000);
  const day=86_400_000, midnight=Math.floor(evening.nowMs/day)*day;
  const completed=evening.historyBetween(midnight,evening.nowMs,new Set(["life.action"])).flatMap(n=>{
    const f=n.payload as {actor:string;action:string;phase:string};
    return f.actor==="lead"&&f.phase==="complete"&&["eat-lunch","eat-home"].includes(f.action)?
      [[f.action,new Date(n.atMs).toISOString().slice(11,16)]]:[];
  });
  assert.deepEqual(completed,[["eat-lunch","13:12"],["eat-home","18:09"]]);
  const saved=readManualSave(writeManualSave(evening.snapshot()));
  const query=(text:string,scope:Json="personal",advance=0)=>{
    const engine=town.restore(saved);
    if(advance)engine.advanceVirtual(advance);
    return heardIn(town,engine,text,scope);
  };
  const compile=(f:ReturnType<typeof query>)=>naturalVoice("C")(f.input,{...f,model});
  const lunch=compile(query("午饭吃了没？"));
  assert.deepEqual(lunch.data.recentLife,[{when:"今天 13:12",event:"在食堂吃了午餐"}]);
  assert.equal(lunch.data.mealUnconfirmed,undefined);
  assert.deepEqual(compile(query("午餐吃了吗？")).data.recentLife,lunch.data.recentLife);
  for(const [ask,meal] of [["早饭吃了没？","今天早饭"],["晚饭吃了没？","今天晚饭"]]){
    const missing=compile(query(ask!));
    assert.equal(missing.data.recentLife,undefined);
    assert.deepEqual(missing.data.mealUnconfirmed,[meal]);
    assert.match(missing.system,/只能说不确定，不能断定没吃/);
  }
  const recent=compile(query("吃饭了没"));
  assert.deepEqual(recent.data.recentLife,[{when:"今天 18:09",event:"吃了自己做的饭"}]);
  assert.equal(recent.data.mealUnconfirmed,undefined);

  const past=query("昨天午饭吃了没？","past",12*60*60_000);
  past.input.data.evidence=[];
  const noRecall=compile(past);
  assert.equal(noRecall.data.unconfirmedPast,true);
  assert.equal(noRecall.data.recentLife,undefined);
  assert.deepEqual(noRecall.data.mealUnconfirmed,["昨天午饭"]);
});
test("last night's sleep uses the completed night span, not a later daytime sleep",()=>{
  const question="昨晚睡得怎么样？";
  const both=heard(8998,question,"past",4);
  const day=86_400_000;
  const facts=both.engine.historyBetween(both.engine.nowMs-day,both.engine.nowMs,new Set(["life.action"]))
    .flatMap(n=>{
      const f=n.payload as {actor:string;action:string;phase:string;serial:number};
      return f.actor==="lead"&&f.action==="sleep"&&f.phase==="complete"?[f.serial]:[];
    });
  assert.deepEqual(facts,[167,203]);
  const night=naturalVoice("C")(both.input,{...both,model});
  assert.deepEqual(night.data.recentLife,[{when:"今天 00:25",event:"结束了一段睡眠"}]);
  assert.equal(night.data.unconfirmedPast,undefined);

  const nap=heard(9470,question,"personal",4);
  const missing=naturalVoice("C")(nap.input,{...nap,model});
  assert.equal(missing.data.recentLife,undefined);
  assert.equal(missing.data.nightSleepUnknown,true);
  assert.match(missing.system,/不能用白天补觉/);
  const past=heard(9470,question,"past",4);
  past.input.data.evidence=[];
  assert.equal(naturalVoice("C")(past.input,{...past,model}).data.unconfirmedPast,true);
});

test("a prior-day meal in the world journal cannot substitute for the speaker's admitted recollection",()=>{
  const f=heard(2245,"昨天吃饭了吗？","past");
  const midnight=Math.floor(f.engine.nowMs/86_400_000)*86_400_000;
  assert.ok(f.engine.historyBetween(midnight-86_400_000,midnight-1,new Set(["life.action"])).some(n=>{
    const v=n.payload as {actor:string;action:string;phase:string};
    return v.actor==="lead"&&v.action==="eat-home"&&v.phase==="complete";
  }));
  f.input.data.evidence=[];
  const out=naturalVoice("C")(f.input,{...f,model});
  assert.equal(out.data.recentLife,undefined);
  assert.equal(out.data.unconfirmedPast,true);
});
test("recent quotes carry committed time; ambiguous undated quotes do not acquire a date",()=>{
  const first=heard(62,"我跟你说个事，我把围巾落在食堂了。","personal");
  const stamp={id:first.job.id,task:"express",timeline:first.state.timeline};
  command(first.engine,WORK,{...stamp,op:"claim",attempt:0,refs:[]});
  command(first.engine,WORK,{...stamp,op:"result",attempt:1,mode:"mock",value:{text:"嗯，我知道了。",refs:[]}});
  first.engine.advanceVirtual((1500-62)*60_000);
  command(first.engine,BEGIN,{id:"r21-tomorrow",actor:"lead",input:"你还记得我昨天跟你说的事吗"});
  const ticket={id:"u-r21-tomorrow",task:"understand",timeline:first.state.timeline};
  command(first.engine,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(first.engine,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[],scope:"personal"}});
  const state=interactionView(first.engine), job=state.jobs["v-r21-tomorrow"]!;
  const input=packet(state,first.town.options,job,first.engine);
  const compiled=naturalVoice("D")(input,{engine:first.engine,state,job,model});
  assert.equal((compiled.data.recent as {when:string}[])[0]?.when,"昨天");
  assert.equal((input.data.recent as {when?:string}[])[0]?.when,undefined);
});
test("an experimental static card cannot take an initiative trigger as remembered content",()=>{
  const town=officialTown({appraisalRules:experimentalAppraisal,languageRules:"profile",languageTrial:"r21-e"});
  const source=town.start(20261206,true);source.advanceVirtual(1440*60_000);
  const initial=source.snapshot(), attrs=initial.world.attributes;
  const person=attrs["life.person.lead"] as unknown as Person;
  const meter=project(town.config.life,person,source.nowMs);
  attrs["life.person.lead"]={...attrs["life.person.lead"] as object,lastMs:source.nowMs,
    attributes:meter.attributes,mood:{...person.mood,immediate:{...meter.immediate,ease:74}}};
  attrs[STATE]={...attrs[STATE] as object,trust:{lead:82},intents:{lead:{at:source.nowMs,topic:shareTopic}}};
  const engine=town.restore(initial);
  command(engine,WORK,{op:"contact",actor:"lead",timeline:interactionView(engine).timeline});
  const state=interactionView(engine), job=state.jobs[`v-initiative-lead-${engine.nowMs}`]!;
  const input=packet(state,town.options,job,engine);
  assert.ok(input.data.topic);
  const outgoing=naturalVoice("E")(input,{engine,state,job,model});
  assert.equal(outgoing.data.topic,undefined);
  assert.equal(outgoing.data.initiativeBasis,null);
  assert.deepEqual(outgoing.data.evidence,[]);
});
test("natural voice is an opt-in render on the original expression job with no extra model task",async()=>{
  const f=heard(60,"你听得见吗","personal");
  const initial=f.engine.snapshot();
  const base=officialTown({appraisalRules:experimentalAppraisal,languageRules:"intent"});
  assert.throws(()=>base.restore(initial));
  let actual=0;
  const runner=new InteractionRunner(f.engine,f.town.options,model,{mock:{async respond(request) {
    actual++;assert.equal(request.task,"express");
    assert.match(request.system,/JSON/i);return {text:'{"say":"听得见。"}'};
  }}},1,{contact:false,accepts:j=>j.id===f.job.id,expression:naturalVoice("D")});
  await runner.run();runner.close();
  assert.equal(actual,1);
  assert.equal(interactionView(f.engine).turns["r21-test"]!.reply!.text,"听得见。");
  const final=f.engine.snapshot();
  assert.deepEqual(f.town.restore(readManualSave(writeManualSave(final))).snapshot(),final);
});
