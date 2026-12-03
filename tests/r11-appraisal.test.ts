import test from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {evaluateHeard, heardImpact} from "../src/interaction/appraisal.ts";
import type {HeardEvent} from "../src/interaction/appraisal.ts";
import {subjectiveAppraisal} from "../src/interaction/subjective-appraisal.ts";
import type {SubjectiveSubject} from "../src/interaction/subjective-appraisal.ts";
import {mioDossierV1} from "../src/content/town/mio-language.ts";
import {InteractionRunner} from "../src/adapters/interaction-runner.ts";
import {command} from "../src/interaction/runtime.ts";
import {BEGIN, WORK, interactionView} from "../src/interaction/state.ts";
import {STORY_INPUT,storyView} from "../src/story/runtime.ts";
import {mockSettings, requestFor} from "../src/model/tasks.ts";
import type {TaskPort,TaskRequest} from "../src/model/tasks.ts";
import {interactionMock} from "../src/model/interaction-mock.ts";
import type {SocialHearing} from "../src/model/social-hearing.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import type {Json} from "../src/core/json.ts";

const recipient:SubjectiveSubject={ease:24,trust:20,temperament:42,autonomy:66,goals:["save-book"],beliefs:[...mioDossierV1.appraisalBeliefs]};
const read=(original:string,social:SocialHearing,subject:SubjectiveSubject=recipient,scope:HeardEvent["scope"]="personal")=>
  evaluateHeard({event:"talk",timeline:"test-line",actor:"lead",at:60,source:"model",original,social,items:[],scope},subject,subjectiveAppraisal);
const picked=(signals:SocialHearing["signals"],links:SocialHearing["links"]=[])=>({signals,links});

test("individual beliefs can change which feeling dominates the very same hearing",()=>{
  const care="你好像很累", pity="只有你一个人，不就挺惨的么";
  const social=picked([{kind:"care",quote:care},{kind:"pity",quote:pity}],
    [{id:"belief:not-a-weakling",relation:"touches",quote:pity}]);
  const first=read(care+"，"+pity,social), neutral=read(care+"，"+pity,social,{...recipient,beliefs:[]});
  assert.equal(first.rules,subjectiveAppraisal); assert.equal(neutral.rules,subjectiveAppraisal);
  if(first.rules!==subjectiveAppraisal || neutral.rules!==subjectiveAppraisal) return;
  assert.ok(first.feelings.unease>0 && first.feelings.warmth>0 && first.dimensions.conflicting);
  assert.ok(first.desirability<0 && neutral.desirability>0);
  assert.deepEqual(first.evidence.links,social.links);
});

test("teasing is interpreted by both relationship and current state; ordinary criticism isn't a universal insult",()=>{
  const quote="嘿，你又搞反啦";
  const s=picked([{kind:"tease",quote}]);
  const friend=read(quote,s,{...recipient,trust:77,ease:80}), worn=read(quote,s,{...recipient,trust:77,ease:14});
  const stranger=read(quote,s,{...recipient,ease:80});
  assert.ok(friend.desirability>0 && stranger.desirability<0 && worn.desirability<friend.desirability);
  const advice=read(quote,picked([{kind:"advice",quote}]));
  assert.equal(advice.desirability,0);
});

test("goal links need active IDs and unambiguous firsthand quotes; mixed goal motives remain separate",()=>{
  const q1="先把余额花掉",q2="下个月再留一部分", original=q1+"，"+q2;
  const s=picked([],[
    {id:"goal:save-book",quote:q1,relation:"conflicts"},{id:"goal:save-book",quote:q2,relation:"supports"},
    {id:"goal:other-actor",quote:q1,relation:"conflicts"},{id:"belief:decide-for-myself",quote:"不在原话",relation:"touches"}
  ]);
  const a=read(original,s);
  assert.equal(a.rules,subjectiveAppraisal);
  if(a.rules!==subjectiveAppraisal) return;
  assert.equal(a.evidence.links.length,2);
  assert.ok(a.dimensions.goalSupport>0 && a.dimensions.goalConflict>0);
  assert.equal(heardImpact(a,recipient,{moodScale:2,relationScale:1}).trust,0);
  assert.equal(read(original,s,{...recipient,goals:[]}).desirability,0);
  const reported="我给你念一句书里的话：「"+q1+"。」";
  assert.equal(read(reported,s).desirability,0);
  assert.ok(read(original,s,recipient,{personal:[q2],past:[q1]}).desirability>0);
});

const input="现在就关掉窗子，不用想了。";
function world() {
  const town=officialTown({appraisalRules:subjectiveAppraisal,languageRules:"intent"}), e=town.start(20261206,true);
  e.advanceVirtual(60*60_000);
  command(e,BEGIN,{id:"talk",actor:"lead",input});
  return {town,e};
}
function runner({e,town}:ReturnType<typeof world>,port?:TaskPort) {
  return new InteractionRunner(e,town.options,{defaults:port ? {...mockSettings,provider:"compatible",baseURL:"https://example.test/v1",timeoutMs:10_000} : mockSettings},
    port ? {compatible:port} : {mock:interactionMock},1,{contact:false,accepts:j=>j.owner==="talk"});
}
function answer(signal:SocialHearing["signals"][number], id="belief:decide-for-myself") {
  return {scope:"personal",items:[{kind:"request",quote:input}],
    social:{signals:[signal],links:[{id,relation:"touches",quote:signal.quote}]}};
}
const signal={kind:"order",quote:"现在就关掉窗子"} as const;

test("same understand call, actor-only menu, replay and saved mixed prompts; no world authorizations",async()=>{
  const w=world(), {town,e}=w;
  const seed=e.snapshot(), story=storyView(e), seen:TaskRequest[]=[];
  const work=runner(w,{async respond(req) {
    seen.push(req);
    return {text:JSON.stringify(req.task==="understand" ? answer(signal) : {say:"我自己决定。",refs:[]})};
  }});
  try { await work.run(); } finally { work.close(); }
  assert.deepEqual(seen.map(r=>r.task),["understand","express"]);
  const offer=interactionView(e).turns.talk!.appraisalOffer!;
  assert.ok(offer.goals.some(g=>g.id==="goal:save-book"));
  assert.ok(offer.goals.every(g=>!g.id.startsWith("goal:shi-")));
  assert.equal(Object.hasOwn(seen[0]!.data,"evidence"),false);
  const expr=seen[1]!.data;
  assert.equal(Object.hasOwn(expr,"socialContext"),false);
  assert.match(String(expr.appraisalCue),/自己决定/);
  const t=interactionView(e).turns.talk!;
  assert.ok(t.receipt!.moodChange<0);
  assert.equal(t.receipt!.chain,null);
  assert.deepEqual(storyView(e).active,story.active);
  assert.deepEqual(storyView(e).facts,story.facts);
  const snap=e.snapshot(), replay=town.restore(seed);
  for (const h of snap.journal.slice(seed.journal.length))
    if(h.id===WORK && h.kind==="behavior") command(replay,WORK,h.payload);
  assert.deepEqual(replay.snapshot(),snap);
  assert.deepEqual(town.restore(readManualSave(writeManualSave(snap))).snapshot(),snap);
  const result=snap.journal.find(h=>h.id===WORK && h.kind==="behavior" && (h.payload as Record<string,Json>).op==="result")!;
  command(e,WORK,result.payload);
  assert.deepEqual(interactionView(e).turns.talk,t);
  assert.throws(()=>officialTown({languageRules:"intent"}).restore(snap));
});

test("forged associations cannot settle; model failure stays neutral and program mode runs",async()=>{
  for (const bad of [answer(signal,"belief:invented"),answer({kind:"order",quote:"没有说的话"})]) {
    const w=world(); let calls=0;
    const work=runner(w,{async respond(){calls++;return {text:JSON.stringify(bad)};}});
    try { await work.run(); } finally { work.close(); }
    const t=interactionView(w.e).turns.talk!;
    assert.equal(calls,1);
    assert.equal(t.receipt!.appraisal!.source,"invalid");
    assert.equal(t.receipt!.moodChange,0);
    assert.deepEqual(t.receipt!.appraisal!.evidence,{signals:[],links:[]});
    assert.deepEqual(w.town.restore(w.e.snapshot()).snapshot(),w.e.snapshot());
  }
  const w=world(), work=runner(w);
  try { await work.run(); } finally { work.close(); }
  assert.equal(interactionView(w.e).turns.talk!.receipt!.appraisal!.source,"program");

  const direct=world(), ticket={id:"u-talk",task:"understand",timeline:interactionView(direct.e).timeline};
  command(direct.e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  const before=direct.e.snapshot();
  assert.throws(()=>command(direct.e,WORK,{...ticket,op:"result",attempt:1,value:answer(signal,"goal:somebody-elses"),mode:"model"}));
  assert.deepEqual(direct.e.snapshot(),before);
});

test("a goal canceled during understanding no longer participates when the result arrives",()=>{
  const {town,e}=world(), ticket={id:"u-talk",task:"understand",timeline:interactionView(e).timeline};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  assert.ok(interactionView(e).turns.talk!.appraisalOffer!.goals.some(g=>g.id==="goal:save-book"));
  const pending=e.snapshot();
  assert.deepEqual(town.restore(pending).snapshot(),pending);
  command(e,STORY_INPUT,{op:"cancel",request:"retire-goal",id:"save-book"});
  const value={scope:"personal",items:[],social:{signals:[],links:[{id:"goal:save-book",relation:"conflicts",quote:input}]}};
  command(e,WORK,{...ticket,op:"result",attempt:1,value,mode:"model"});
  const t=interactionView(e).turns.talk!;
  assert.deepEqual(t.receipt!.appraisal!.evidence,{signals:[],links:[]});
  assert.equal(t.receipt!.moodChange,0);
  assert.deepEqual(town.restore(e.snapshot()).snapshot(),e.snapshot());
});

test("program mode can still evaluate known firsthand praise and explicit pressure",()=>{
  for (const [quote,kind,sign] of [
    ["辛苦了","care",1],["你必须听我的","request",-1]
  ] as const) {
    const a=evaluateHeard({event:"s",timeline:"l",actor:"lead",at:0,source:"program",original:quote,
      items:[{kind,quote}],scope:"personal"},recipient,subjectiveAppraisal);
    assert.equal(Math.sign(a.desirability),sign);
  }
});

test("the social protocol is opt-in; ordinary understanding does not receive the new instructions",()=>{
  const p=requestFor({defaults:mockSettings},{task:"understand",data:{original:input,scopeVersion:1}});
  assert.ok(!p.system.includes("socialContext"));
});
