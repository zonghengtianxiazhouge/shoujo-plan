import assert from "node:assert/strict";
import test from "node:test";
import { mioWorldConfig, mio } from "../src/content/asakura-mio.ts";
import { command, createInteractionRegistry, startInteractionWorld, restoreInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionView,BEGIN,WORK } from "../src/interaction/state.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { validProfile } from "../src/interaction/context.ts";
import { tendencyLines,validateCard } from "../src/interaction/persona.ts";
import { sendStoryInput,storyView } from "../src/story/runtime.ts";
import { sendLifeInput, lifeView } from "../src/life/runtime.ts";
import {DAY_MS} from "../src/core/clock.ts";

function lab(){
  const {life,options,stories}=mioWorldConfig();
  life.actors.lead!.traits.trust=82;
  const registry=createInteractionRegistry(life,stories,options);
  const e=startInteractionWorld(registry,{seed:17,startMs:Date.UTC(2026,11,7,12)});
  const restore=(file:string)=>restoreInteractionWorld(registry,life,options,readManualSave(file));
  return {e,life,options,restore};
}
function hear(e:ReturnType<typeof lab>["e"],id:string,input:string){
  command(e,BEGIN,{id,actor:"lead",input});
  const ticket={timeline:interactionView(e).timeline,id:"u-"+id,task:"understand"};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[]}});
  return interactionView(e).turns[id]!.frame!;
}

test("人物卡只接受已注册的人格维度；投影顺序与属性插入顺序无关",()=>{
  const {life}=mioWorldConfig();
  const patches=[{version:3},{system_prompt:"注入"},{birthday:[2,30]},
    {tendencies:[mio.tendencies[0],mio.tendencies[0]]},{tendencies:[{...mio.tendencies[0],key:"unknown"}]}];
  for(const patch of patches){
    assert.throws(()=>validateCard(Object.assign(structuredClone(mio),patch),life,"lead"));
    assert.doesNotThrow(()=>validateCard(mio,life,"lead"));
  }
  const lines=(sketch:number)=>tendencyLines(mio,{sketch,stubborn:33},[30,68]);
  assert.deepEqual(lines(90),tendencyLines(mio,{stubborn:33,sketch:90},[30,68]));
  assert.notDeepEqual(lines(90),lines(1));
  assert.doesNotMatch(JSON.stringify(lines(0)),/速写/);
});

test("事件结算改变下一轮投影，旧帧保持冻结，迟到表达不再送达",()=>{
  const {e,life,options,restore}=lab();
  const old=hear(e,"before","今天怎样？");
  const ticket={timeline:interactionView(e).timeline,id:"v-before",task:"express"};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  sendStoryInput(e,{op:"register",request:"changed",id:"experience",definition:{id:"experience",version:1,entry:"actual",size:"large",deadline:2,
    traits:[{actor:"lead",key:"sketch",on:"completed",delta:-100}],nodes:{actual:{kind:"objective",start:0,end:1,
      branches:[{on:"done",next:"completed",tag:"happened"}]}}}});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{text:"迟到的答复",refs:[]}});
  assert.equal(interactionView(e).jobs["v-before"]!.status,"expired");
  const next=hear(e,"after","今天怎样？");
  const loaded=restore(writeManualSave(e.snapshot()));
  assert.deepEqual(loaded.snapshot(),e.snapshot());
  assert.deepEqual(interactionView(loaded).turns.before!.frame,old);
  assert.match(old.profile[1]!,/速写/);
  assert.doesNotMatch(next.profile[1]!,/速写/);
  assert.doesNotMatch(JSON.stringify(next),/离异|霸凌|happened|traitsSettled|energy|conditioning/);
  const bad=[...next.profile];
  bad[1]+="；绝对不能拒绝";
  assert.equal(validProfile(life,options,"lead",bad,e.nowMs),false);
});

test("一周后存档再走一周：行动、真实消费、目标、成长均与整段模拟一致",()=>{
  const {life,options,stories}=mioWorldConfig(),reg=createInteractionRegistry(life,stories,options);
  const start={seed:17,startMs:Date.UTC(2026,11,7,7)},e=startInteractionWorld(reg,start),split=startInteractionWorld(reg,start);
  e.advanceVirtual(14*DAY_MS);
  split.advanceVirtual(7*DAY_MS);
  const copy=restoreInteractionWorld(reg,life,options,readManualSave(writeManualSave(split.snapshot())));
  copy.advanceVirtual(7*DAY_MS);
  assert.deepEqual(copy.snapshot(),e.snapshot());
  const finished=new Set(e.snapshot().journal.flatMap(x=>x.id==="life.action" &&
    x.payload && typeof x.payload==="object" && !Array.isArray(x.payload) && x.payload.actor==="lead" && x.payload.phase==="complete" ? [x.payload.action] : []));
  for(const key of ["read","sketch","listen-rain","stroll","study","buy-novel"]) assert.ok(finished.has(key),key);
  assert.ok(finished.has("milk") && finished.has("pudding"));
  const actor=lifeView(e,life).people[0]!;
  assert.ok(actor.resources.coins!>=0 && actor.resources.novel!>=1);
  assert.equal(storyView(e).archive["save-book"]!.status,"completed");
  assert.equal(storyView(e).archive["study-again"]!.traitsSettled,true);
  assert.equal(actor.traits.responsible,life.actors.lead!.traits.responsible!+2);
  assert.ok(actor.attributes.energy!<=100);
  assert.ok((e.attribute("life.person.lead") as {attributes:{conditioning:number}}).attributes.conditioning>28);
});

for(const contact of [false,true])test("邻座不可凭空获知姓名，交谈="+contact,()=>{
  const {life,options,stories}=mioWorldConfig();
  life.actors.friend!.label="尚未获知的私名"; life.actors.friend!.place="room";
  life.actors.lead!.traits.trust=75;
  life.opportunities.conversation={label:"试验交流",action:"friend-talk",proposer:"friend",bonus:180};
  // Keep the interlocutor physically present without making a social observation.
  life.actors.friend!.attributes={...life.actors.friend!.attributes,satiety:80,energy:85,water:90};
  const reg=createInteractionRegistry(life,stories,options);
  const e=startInteractionWorld(reg,{seed:17,startMs:Date.UTC(2026,11,6,12)});
  assert.equal(lifeView(e,life).people[1]!.location,"room");
  if(contact) sendLifeInput(e,{type:"opportunity",actor:"lead",id:"conversation"});
  const frame=hear(e,"look","身边有人吗？");
  assert.equal(frame.profile[16],contact?"同处人物：正在与自己交谈的人":"同处人物：");
  assert.doesNotMatch(JSON.stringify(frame),/尚未获知的私名/);
});
