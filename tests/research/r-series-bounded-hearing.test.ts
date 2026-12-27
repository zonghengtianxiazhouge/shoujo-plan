import assert from "node:assert/strict";
import test from "node:test";
import { readSubjectiveHearing } from "../../src/model/social-hearing.ts";
import type { AppraisalOffer } from "../../src/model/social-hearing.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { BEGIN, interactionView, stateOf, storeState, WORK } from "../../src/interaction/state.ts";
import { command } from "../../src/interaction/runtime.ts";
import { mockSettings, requestFor } from "../../src/model/tasks.ts";
import { json } from "../../src/core/json.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { assessedEvent } from "../../src/interaction/lived-appraisal.ts";
import { subjectiveAppraisal } from "../../src/interaction/subjective-appraisal.ts";
import { mioAuthorCard, mioBaseHelpBelief, mioReviewedHelpBelief } from "../../src/content/town/mio-narrative-text.ts";
import { MIO_REVIEW } from "../../src/interaction/mio-narrative-review.ts";
import { project } from "../../src/life/attributes.ts";
import { lifeActor, storyLifeEffects } from "../../src/life/runtime.ts";
import { publishWorldFact, storyView } from "../../src/story/runtime.ts";

const menu:AppraisalOffer={beliefs:[{id:"belief:autonomy",label:"自己判断"}],goals:[{id:"goal:notes",label:"整理自己的读书笔记"}],
  relation:"相处过",mood:"平静"};
const candidate=(rSeriesHearing:true|"admission"=true)=>officialTown({
  rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing,
});
const wire={...mockSettings,provider:"compatible" as const,baseURL:"https://example.test/v1",inputBudget:64_000};

test("社会语义只接受程序菜单和本人实听原句，不能借引用、代办或其他人的目标",()=>{
  const direct="𠮷，你现在必须按我说的来。";
  const reported="我给你念一句书里反派说的话：‘你辛苦了’。";
  const outside="替我给图书馆写一封邮件。";
  const original=direct+reported+outside;
  const raw={scope:{personal:[direct,reported],outside:[outside]},items:[],social:{signals:[
    {kind:"pressure",quote:"你现在必须按我说的来"},{kind:"care",quote:"你辛苦了"},
    {kind:"help",quote:outside},{kind:"pressure",quote:"你现在必须按我说的来"},
  ],links:[{id:"belief:autonomy",relation:"touches",quote:direct}]}};
  const parsed=readSubjectiveHearing(raw,original,menu);
  assert.deepEqual(parsed.social,{signals:[raw.social.signals[0]],links:raw.social.links});
  assert.deepEqual(readSubjectiveHearing({...parsed},original,menu,true),parsed);
  assert.throws(()=>readSubjectiveHearing({...raw,social:{...raw.social,links:[{id:"goal:another-actor",relation:"supports",quote:direct}]}},
    original,menu),/不在本人候选范围/u);
  assert.throws(()=>readSubjectiveHearing({...raw,social:{signals:[{kind:"care",quote:"不是这轮的话"}],links:[]}},original,menu),/逐字原话/u);
  assert.throws(()=>readSubjectiveHearing({...raw,social:{...raw.social,actor:"shiori"}},original,menu),/字段/u);
});

test("有意歧义可不判：不可把同一原句同时当嘲弄和赞美，也不把跨范围的短引语当依据",()=>{
  const direct="今天不错。", report="我只是在转述：今天不错。";
  const parse=(original:string,quote:string,kinds:string[])=>readSubjectiveHearing({items:[],scope:"personal",social:{
    signals:kinds.map(kind=>({kind,quote})),links:[]}},original,menu).social.signals;
  assert.deepEqual(parse(direct,direct,["mock","praise"]),[]);
  assert.deepEqual(parse(direct+report,"今天不错",["praise"]),[]);
  assert.deepEqual(parse(direct,direct,["tease"]),[{kind:"tease",quote:direct}]);
});

test("多分句来话只挑少量语义；本人来话的表达原文不随语义项减少",async()=>{
  const town=candidate(),e=town.start(19);
  e.advanceVirtual(60*60_000);
  const id="many-clauses",original="说件事。我翻到一本旧本子，拿起来抖了抖，夹着一页纸。你要看吗？不用勉强。我只是想问问。";
  const compact={items:[{kind:"share",quote:"我翻到一本旧本子，拿起来抖了抖，夹着一页纸"},
    {kind:"arrange",quote:"你要看吗"},{kind:"care",quote:"不用勉强"}],scope:"personal",social:{signals:[],links:[]}};
  const expanded={...compact,items:[...compact.items,
    {kind:"chat",quote:"说件事"},{kind:"share",quote:"拿起来抖了抖"},{kind:"share",quote:"夹着一页纸"},{kind:"inform",quote:"我只是想问问"}]};
  assert.throws(()=>readSubjectiveHearing(expanded,original,menu),/列表不存在或超出预算/u);
  const defaults={...wire}, requests:string[]=[];
  const legacy=requestFor({defaults},{task:"understand",data:{scopeVersion:1,original}});
  assert.ok(!legacy.system.includes("scope 独立判断"));
  command(e,BEGIN,{id,actor:"lead",input:original,choice:null});
  const runner=new InteractionRunner(e,town.options,{defaults},{compatible:{async respond(r){
    requests.push(r.task);
    if(r.task==="understand"){
      assert.match(r.system,/输出前数清不超过六项.*scope 独立判断/u);
      return {text:JSON.stringify(compact)};
    }
    assert.equal(r.data.input,original);
    return {text:'{"say":"嗯，我想看看。","refs":[]}'};
  }}},1,{contact:false,accepts:j=>j.owner===id});
  try {await runner.run();} finally {runner.close();}
  const t=interactionView(e).turns[id]!;
  assert.deepEqual(requests,["understand","express"]);
  assert.deepEqual(t.receipt?.meanings,compact.items);
  assert.equal(t.reply?.text,"嗯，我想看看。");
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

for (const forged of [false,true]) test(`理解入口绑定本人菜单与原话，${forged?"过界结果只留失败":"合法信号可以保存及原样读回"}`,async()=>{
  const town=candidate();
  const e=town.start(19);e.advanceVirtual(60*60_000);
  const input="你好，要是不会做，可以问老师。";
  command(e,BEGIN,{id:"hearing-fixture",actor:"lead",input,choice:null});
  const bound=interactionView(e).turns["hearing-fixture"]!.hearing!;
  assert.equal(bound.actor,"lead");
  assert.equal(bound.author,"mio-author.v1");
  assert.equal(bound.belief,"mio-help.base.v1");
  const recorded={signals:[{kind:"help",quote:"可以问老师"}],links:[{id:"belief:help",relation:"touches",quote:"可以问老师"}]};
  let actorRequests=0;
  const runner=new InteractionRunner(e,town.options,{defaults:wire},
    {compatible:{async respond(r){
      if(r.task==="understand") {
        assert.equal(r.data.original,input);
        assert.deepEqual(r.data.socialContext,bound.offer);
        assert.match(r.system,/只关联 socialContext 菜单/u);
        return {text:JSON.stringify({items:[],scope:"personal",social:forged?{...recorded,links:[
          {id:"goal:another-actor",relation:"supports",quote:"可以问老师"},
        ]}:recorded})};
      }
      actorRequests++;
      return {text:'{"say":"嗯，真不懂再说。","refs":[]}'};
    }}},1,{contact:false,accepts:j=>j.owner==="hearing-fixture"});
  try { await runner.run(); } finally { runner.close(); }
  const turn=interactionView(e).turns["hearing-fixture"]!;
  if (forged) {
    assert.equal(actorRequests,0);
    assert.equal(turn.reply,null);
    assert.equal(turn.receipt?.social,undefined);
    assert.equal(turn.receipt?.appraisal?.source,"invalid");
    assert.equal(turn.receipt?.moodChange,0);
    assert.equal(turn.receipt?.trustChange,0);
  } else {
    assert.equal(actorRequests,1);
    assert.deepEqual(turn.receipt?.social,recorded);
    assert.equal(turn.receipt?.chain,null);
  }
  const saved=readManualSave(writeManualSave(e.snapshot()));
  assert.deepEqual(town.restore(saved).snapshot(),e.snapshot());
  const tampered=structuredClone(saved);
  (tampered.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>).turns["hearing-fixture"]!.hearing!.belief="mio-help.approved.v1";
  assert.throws(()=>town.restore(tampered),/不是本人当时的冻结记录/u);
});

test("同一句打趣从本人的关系和状态得到相反感受；重送只保留一笔影响",async()=>{
  const town=candidate(),life=town.config.life;
  town.registry.registerBehavior({id:"test.appraisal-subject",run(ctx,familiar){
    // A paired fixture, not a claim that play naturally reached these states.
    const s=stateOf(ctx);s.trust.lead=familiar?80:25;storeState(ctx,s);
    const before=project(life,lifeActor(ctx,"lead"),ctx.nowMs).immediate.ease!;
    storyLifeEffects(life,ctx,"lead","test-subject",{mood:{ease:(familiar?82:22)-before}});
  }});
  const input="你呀，又跟书较上劲了。";
  const meaning={items:[],scope:"personal",social:{signals:[{kind:"tease",quote:input}],links:[]}};
  async function play(familiar:boolean) {
    const e=town.start(19);e.advanceVirtual(60*60_000);e.runBehavior("test.appraisal-subject",familiar);
    const other=e.attribute("life.person.shiori"), story=storyView(e);
    command(e,BEGIN,{id:"tease",actor:"lead",input,choice:null});
    const frozen=interactionView(e).turns.tease!.hearing!.subject!;
    const calls:string[]=[];let prompt="";
    const runner=new InteractionRunner(e,town.options,{defaults:wire},{compatible:{async respond(r){
      calls.push(r.task);
      if(r.task==="understand") return {text:JSON.stringify(meaning)};
      prompt=r.prompt;
      throw Error("fixture: expression not delivered");
    }}},1,{contact:false,accepts:j=>j.owner==="tease"});
    try {await runner.run();} finally {runner.close();}
    const s=interactionView(e),r=s.turns.tease!.receipt!,a=r.appraisal;
    assert.deepEqual(calls,["understand","express"]);
    assert.match(prompt,familiar?/想接这个玩笑/u:/听着有点不舒服/u);
    assert.equal(a?.rules,subjectiveAppraisal);
    if(a?.rules!==subjectiveAppraisal) assert.fail();
    assert.deepEqual(a.subject,frozen);
    assert.deepEqual(a.evidence,meaning.social);
    assert.equal(s.turns.tease!.reply,null);
    assert.equal(r.chain,null);
    assert.deepEqual(e.attribute("life.person.shiori"),other);
    assert.deepEqual(storyView(e),story);
    command(e,WORK,{op:"result",id:"u-tease",task:"understand",attempt:1,timeline:s.timeline,mode:"model",value:meaning});
    assert.deepEqual(interactionView(e),s);
    assert.equal(e.historyBetween(0,e.nowMs,new Set([assessedEvent])).length,1);
    const snapshot=readManualSave(writeManualSave(e.snapshot()));
    assert.deepEqual(town.restore(snapshot).snapshot(),e.snapshot());
    return {a,r};
  }
  const stranger=await play(false), familiar=await play(true);
  assert.ok(stranger.a.feelings.unease>0 && stranger.r.moodChange<0 && stranger.r.trustChange<0);
  assert.ok(familiar.a.feelings.amusement>0 && familiar.r.moodChange>0 && familiar.r.trustChange>0);
  assert.ok(stranger.a.subject.beliefs.some(b=>b.lens==="guard"));
  assert.ok(!familiar.a.subject.beliefs.some(b=>b.lens==="guard"));
});

test("听见关心也感到被催；礼貌短句可由程序听取，复杂话只走一次受限理解",async()=>{
  const town=candidate(),e=town.start(19);e.advanceVirtual(60*60_000);
  const tasks:string[]=[];
  const runner=new InteractionRunner(e,town.options,{defaults:wire},{compatible:{async respond(r){
    tasks.push(r.task);
    if(r.task==="understand") return {text:JSON.stringify({items:[],scope:"personal",social:{signals:[
      {kind:"care",quote:"你辛苦了"},{kind:"pressure",quote:"你必须听我的"},
    ],links:[{id:"belief:autonomy",relation:"touches",quote:"你必须听我的"}]}})};
    if(tasks.length>1) assert.match(r.prompt,/听进了一点好意；不太喜欢别人替自己决定/u);
    return {text:'{"say":"嗯，我会自己想想。","refs":[]}'};
  }}},1,{contact:false,accepts:j=>["greeting","mixed"].includes(j.owner)});
  try {
    command(e,BEGIN,{id:"greeting",actor:"lead",input:"早安！",choice:null});
    await runner.run();
    const first=interactionView(e).turns.greeting!;
    assert.deepEqual(tasks,["express"]);
    assert.equal(first.receipt?.appraisal?.source,"program");
    assert.equal(first.receipt?.meanings[0]?.quote,"早安！");
    command(e,BEGIN,{id:"mixed",actor:"lead",input:"你辛苦了，不过你必须听我的。",choice:null});
    await runner.run();
    assert.deepEqual(tasks,["express","understand","express"]);
    const later=interactionView(e).turns.mixed!;
    assert.equal(later.reply?.text,"嗯，我会自己想想。");
    assert.equal(later.receipt?.appraisal?.dimensions.conflicting,true);
  } finally {runner.close();}
});

test("理解菜单使用实际批准版本的原文锚点；其他角色不会继承澪的信念",()=>{
  const town=candidate(),life=town.config.life;
  town.registry.registerBehavior({id:"test.appraisal-evidence",run(ctx,raw){
    const tag=String(raw);
    publishWorldFact(ctx,life,{tag,actors:["lead"],place:null,data:null,importance:3,
      observations:[{actor:"lead",tag,channel:"experienced"}]},(target,story,first)=>town.bridge.observed(target,life,story,first));
  }});
  const e=town.start(19);e.advanceVirtual(60*60_000);
  const begin=(id:string,actor="lead")=>{
    command(e,BEGIN,{id,actor,input:"我想再问问这个问题。",choice:null});
    return interactionView(e).turns[id]!.hearing!;
  };
  const before=begin("before-change");
  assert.equal(before.offer.beliefs.find(b=>b.id==="belief:help")?.label,mioBaseHelpBelief);
  for(const b of before.offer.beliefs.filter(b=>b.id!=="belief:help")) assert.ok(mioAuthorCard.includes(b.label),b.id);
  const time=interactionView(e).timeline;
  for (const [id,task,value] of [["u-before-change","understand",{items:[],scope:"personal",social:{signals:[],links:[]}}],
    ["v-before-change","express",{text:"我也再想一下。",refs:[]}]] as const) {
    command(e,WORK,{op:"claim",timeline:time,id,task,attempt:0,refs:[]});
    command(e,WORK,{op:"result",timeline:time,id,task,attempt:1,mode:"mock",value:json(value)});
  }
  e.runBehavior("test.appraisal-evidence","study-help");e.runBehavior("test.appraisal-evidence","study-tutor-return");
  const evidence=storyView(e).observations.filter(o=>o.observer==="lead" && ["study-help","study-tutor-return"].includes(o.tag)).map(o=>o.id);
  command(e,MIO_REVIEW,{evidence,reason:"夹具：经本人两项亲历批准"});
  assert.equal(begin("after-change").offer.beliefs.find(b=>b.id==="belief:help")?.label,mioReviewedHelpBelief);
  assert.deepEqual(interactionView(e).turns["before-change"]!.hearing,before);
  assert.deepEqual(begin("not-mio","shiori").offer.beliefs,[]);
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

test("升级只作用于候选自由来话，旧试验档仍用原模式恢复且旧玩家授权不变",()=>{
  const input="我邀请你"+candidate().options.offerCues.read![0]!;
  const raw={items:[{kind:"arrange",quote:input}],scope:"personal",social:{signals:[],links:[]}};
  const play=(edition:true|"admission", explicit=false)=>{
    const town=candidate(edition),e=town.start(19);e.advanceVirtual(60*60_000);
    command(e,BEGIN,{id:"arrange",actor:"lead",input,choice:explicit?{type:"offer",key:"read"}:null});
    const ticket={timeline:interactionView(e).timeline,id:"u-arrange",task:"understand"};
    command(e,WORK,{op:"claim",...ticket,attempt:0,refs:[]});
    command(e,WORK,{op:"result",...ticket,attempt:1,value:explicit?{items:raw.items,scope:raw.scope}:raw,mode:"model"});
    const t=interactionView(e).turns.arrange!;
    const saved=readManualSave(writeManualSave(e.snapshot()));
    assert.deepEqual(town.restore(saved).snapshot(),e.snapshot());
    return {t,saved};
  };
  assert.equal(play(true).t.receipt?.chain,null);
  assert.equal(play(true,true).t.receipt?.chain,"offer-arrange");
  const old=play("admission");
  assert.equal(old.t.hearing?.subject,undefined);
  assert.equal(old.t.receipt?.appraisal?.rules,"heard-appraisal.r1");
  assert.equal(old.t.receipt?.chain,"offer-arrange");
  assert.throws(()=>candidate().restore(old.saved),/另一个版本/u);
});
