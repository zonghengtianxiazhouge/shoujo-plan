import assert from "node:assert/strict";
import test from "node:test";
import { readSubjectiveHearing } from "../../src/model/social-hearing.ts";
import type { AppraisalOffer } from "../../src/model/social-hearing.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { BEGIN, interactionView, stateOf, storeState, WORK } from "../../src/interaction/state.ts";
import { command } from "../../src/interaction/runtime.ts";
import { mockSettings } from "../../src/model/tasks.ts";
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
import type {TaskPort} from "../../src/model/tasks.ts";
const trial={rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true};
const candidate=()=>officialTown(trial);
const wire={...mockSettings,provider:"compatible" as const,baseURL:"https://example.test/v1",inputBudget:64_000};
type Town=ReturnType<typeof candidate>;
async function dispatch(town:Town,e:ReturnType<Town["start"]>,id:string,respond:TaskPort["respond"]){
  const tasks:string[]=[];
  const runner=new InteractionRunner(e,town.options,{defaults:wire},{compatible:{respond:r=>{
    tasks.push(r.task);
    return respond(r);
  }}},1,{contact:false,accepts:j=>j.owner===id});
  try{await runner.run();}finally{runner.close();}
  return {turn:interactionView(e).turns[id]!,tasks};
}
test("本人菜单是硬边界：过滤复述、外部代办、重复与歧义，拒绝虚构依据",()=>{
  const direct="𠮷，你现在必须按我说的来。";
  const reported="我给你念一句书里反派说的话：‘你辛苦了’。";
  const outside="替我给图书馆写一封邮件。";
  const original=direct+reported+outside;
  const raw={scope:{personal:[direct,reported],outside:[outside]},items:[],social:{signals:[
    {kind:"pressure",quote:"你现在必须按我说的来"},{kind:"care",quote:"你辛苦了"},
    {kind:"help",quote:outside},{kind:"pressure",quote:"你现在必须按我说的来"},
  ],links:[{id:"belief:autonomy",relation:"touches",quote:direct}]}};
  const heard=readSubjectiveHearing(raw,original,menu);
  assert.deepEqual(heard.social,{signals:[raw.social.signals[0]],links:raw.social.links});
  assert.deepEqual(readSubjectiveHearing(heard,original,menu,true),heard);
  for(const [patch,error] of [
    [{links:[{id:"goal:another-actor",relation:"supports",quote:direct}]},/不在本人候选范围/],
    [{signals:[{kind:"care",quote:"不是这轮的话"}],links:[]},/逐字原话/],
    [{actor:"shiori"},/字段/]
  ] as const)assert.throws(()=>readSubjectiveHearing(json({...raw,social:{...raw.social,...patch}}),original,menu),error);
  const line="今天不错。";
  for(const [quote,input,kinds,kept] of [
    [line,line,["mock","praise"],false],
    ["今天不错",line+"我只是在转述：今天不错。",["praise"],false],
    [line,line,["tease"],true]
  ] as const){
    const social={signals:kinds.map(kind=>({kind,quote})),links:[]};
    const result=readSubjectiveHearing({items:[],scope:"personal",social},input,menu);
    assert.deepEqual(result.social.signals,kept?social.signals:[]);
  }
});

test("来话语义可裁剪，真正用于表达的句子必须完整",async()=>{
  const town=candidate(),e=town.start(19);
  e.advanceVirtual(60*60_000);
  const id="many-clauses",original="说件事。我翻到一本旧本子，拿起来抖了抖，夹着一页纸。你要看吗？不用勉强。我只是想问问。";
  const compact={items:[{kind:"share",quote:"我翻到一本旧本子，拿起来抖了抖，夹着一页纸"},
    {kind:"arrange",quote:"你要看吗"},{kind:"care",quote:"不用勉强"}],scope:"personal",social:{signals:[],links:[]}};
  const expanded={...compact,items:[...compact.items,
    {kind:"chat",quote:"说件事"},{kind:"share",quote:"拿起来抖了抖"},{kind:"share",quote:"夹着一页纸"},{kind:"inform",quote:"我只是想问问"}]};
  assert.throws(()=>readSubjectiveHearing(expanded,original,menu),/列表不存在或超出预算/u);
  command(e,BEGIN,{id,actor:"lead",input:original,choice:null});
  const {tasks,turn}=await dispatch(town,e,id,async r=>{
    if(r.task==="understand"){
      assert.match(r.system,/输出前数清不超过六项.*scope 独立判断/);
      return {text:JSON.stringify(compact)};
    }
    assert.equal(r.data.input,original);
    return {text:'{"say":"嗯，我想看看。","refs":[]}'};
  });
  assert.deepEqual([tasks,turn.receipt?.meanings,turn.reply?.text],[["understand","express"],compact.items,"嗯，我想看看。"]);
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

for(const forged of [false,true])test("应答按来话时菜单校验，他人目标："+forged,async()=>{
  const town=candidate();
  const e=town.start(19);e.advanceVirtual(60*60_000);
  const input="你好，要是不会做，可以问老师。";
  command(e,BEGIN,{id:"hearing-fixture",actor:"lead",input,choice:null});
  const bound=interactionView(e).turns["hearing-fixture"]!.hearing!;
  const recorded={signals:[{kind:"help",quote:"可以问老师"}],links:[{id:"belief:help",relation:"touches",quote:"可以问老师"}]};
  assert.deepEqual([bound.actor,bound.author,bound.belief],["lead","mio-author.v1","mio-help.base.v1"]);
  const {tasks,turn}=await dispatch(town,e,"hearing-fixture",async r=>{
      if(r.task==="understand") {
        assert.equal(r.data.original,input);
        assert.deepEqual(r.data.socialContext,bound.offer);
        assert.match(r.system,/只关联 socialContext 菜单/u);
        return {text:JSON.stringify({items:[],scope:"personal",social:forged?{...recorded,links:[
          {id:"goal:another-actor",relation:"supports",quote:"可以问老师"},
        ]}:recorded})};
      }
      return {text:'{"say":"嗯，真不懂再说。","refs":[]}'};
  });
  const receipt=turn.receipt!;
  if(forged){
    assert.deepEqual(tasks,["understand"]);
    assert.deepEqual([turn.reply,receipt.social,receipt.appraisal?.source,receipt.moodChange,receipt.trustChange],
      [null,undefined,"invalid",0,0]);
  }else{
    assert.deepEqual(tasks,["understand","express"]);
    assert.deepEqual([receipt.social,receipt.chain],[recorded,null]);
  }
  const saved=readManualSave(writeManualSave(e.snapshot()));
  assert.deepEqual(town.restore(saved).snapshot(),e.snapshot());
  const frames=(saved.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>).turns;
  frames["hearing-fixture"]!.hearing!.belief="mio-help.approved.v1";
  assert.throws(()=>town.restore(saved),/不是本人当时的冻结记录/);
});

test("理解发生在表达之前：同句打趣因关系相反，即使表达失败也只结算一次",async()=>{
  const town=candidate(),life=town.config.life;
  town.registry.registerBehavior({id:"test.appraisal-subject",run(ctx,familiar){
    // A paired fixture, not a claim that play naturally reached these states.
    const s=stateOf(ctx);s.trust.lead=familiar?80:25;storeState(ctx,s);
    const before=project(life,lifeActor(ctx,"lead"),ctx.nowMs).immediate.ease!;
    storyLifeEffects(life,ctx,"lead","test-subject",{mood:{ease:(familiar?82:22)-before}});
  }});
  const input="你呀，又跟书较上劲了。";
  const meaning={items:[],scope:"personal",social:{signals:[{kind:"tease",quote:input}],links:[]}};
  for(const familiar of [false,true]){
    const e=town.start(19);e.advanceVirtual(60*60_000);e.runBehavior("test.appraisal-subject",familiar);
    const other=e.attribute("life.person.shiori"), story=storyView(e);
    command(e,BEGIN,{id:"tease",actor:"lead",input,choice:null});
    const frozen=interactionView(e).turns.tease!.hearing!.subject!;
    let prompt="";
    const {tasks,turn}=await dispatch(town,e,"tease",async r=>{
      if(r.task==="understand")return {text:JSON.stringify(meaning)};
      prompt=r.prompt;throw Error("表达未送达");
    });
    const s=interactionView(e),r=turn.receipt!,a=r.appraisal;
    assert.ok(a?.rules===subjectiveAppraisal);
    assert.deepEqual([tasks,a.subject,a.evidence,turn.reply,r.chain],[["understand","express"],frozen,meaning.social,null,null]);
    assert.match(prompt,familiar?/想接这个玩笑/:/听着有点不舒服/);
    assert.equal(a.subject.beliefs.some(b=>b.lens==="guard"),!familiar);
    assert.ok((familiar?a.feelings.amusement:a.feelings.unease)>0);
    for(const delta of [r.moodChange,r.trustChange])assert.equal(Math.sign(delta),familiar?1:-1);
    assert.deepEqual(e.attribute("life.person.shiori"),other);
    assert.deepEqual(storyView(e),story);
    command(e,WORK,{op:"result",id:"u-tease",task:"understand",attempt:1,timeline:s.timeline,mode:"model",value:meaning});
    assert.deepEqual(interactionView(e),s);
    assert.equal(e.historyBetween(0,e.nowMs,new Set([assessedEvent])).length,1);
    const snapshot=readManualSave(writeManualSave(e.snapshot()));
    assert.deepEqual(town.restore(snapshot).snapshot(),e.snapshot());
  }
});

test("问候使用程序理解；好意和施压并存时才需要一次额外的理解",async()=>{
  const town=candidate(),e=town.start(19);e.advanceVirtual(60*60_000);
  const run=(id:string,input:string)=>{
    command(e,BEGIN,{id,actor:"lead",input,choice:null});
    return dispatch(town,e,id,async r=>{
    if(r.task==="understand") return {text:JSON.stringify({items:[],scope:"personal",social:{signals:[
      {kind:"care",quote:"你辛苦了"},{kind:"pressure",quote:"你必须听我的"},
    ],links:[{id:"belief:autonomy",relation:"touches",quote:"你必须听我的"}]}})};
      if(id==="mixed")assert.match(r.prompt,/听进了一点好意；不太喜欢别人替自己决定/);
      return {text:'{"say":"嗯，我会自己想想。","refs":[]}'};
    });
  };
  const first=await run("greeting","早安！");
  assert.deepEqual([first.tasks,first.turn.receipt?.appraisal?.source,first.turn.receipt?.meanings[0]?.quote],
    [["express"],"program","早安！"]);
  const mixed=await run("mixed","你辛苦了，不过你必须听我的。");
  assert.deepEqual([mixed.tasks,mixed.turn.reply?.text,mixed.turn.receipt?.appraisal?.dimensions.conflicting],
    [["understand","express"],"嗯，我会自己想想。",true]);
});

test("两条本人证据获批后改变下一次求助菜单，不追溯改旧菜单也不影响诗织",()=>{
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
  const belief=(frame:typeof before)=>frame.offer.beliefs.find(b=>b.id==="belief:help")?.label;
  assert.equal(belief(before),mioBaseHelpBelief);
  for(const {id,label} of before.offer.beliefs)if(id!=="belief:help")assert.ok(mioAuthorCard.includes(label),id);
  const time=interactionView(e).timeline;
  for (const [id,task,value] of [["u-before-change","understand",{items:[],scope:"personal",social:{signals:[],links:[]}}],
    ["v-before-change","express",{text:"我也再想一下。",refs:[]}]] as const) {
    command(e,WORK,{op:"claim",timeline:time,id,task,attempt:0,refs:[]});
    command(e,WORK,{op:"result",timeline:time,id,task,attempt:1,mode:"mock",value:json(value)});
  }
  const tags=["study-help","study-tutor-return"];
  for(const tag of tags)e.runBehavior("test.appraisal-evidence",tag);
  const evidence=storyView(e).observations.filter(o=>o.observer==="lead"&&tags.includes(o.tag)).map(o=>o.id);
  command(e,MIO_REVIEW,{evidence,reason:"本人的两个独立经历"});
  assert.deepEqual([belief(begin("after-change")),belief(before)],[mioReviewedHelpBelief,mioBaseHelpBelief]);
  assert.deepEqual(interactionView(e).turns["before-change"]!.hearing,before);
  assert.deepEqual(begin("peer","shiori").offer.beliefs,[]);
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

test("只允许现行理解规则；自由来话与明确玩家操作不能相互冒领授权",()=>{
  // @ts-expect-error Malformed options must fail at the JS boundary too.
  assert.throws(()=>officialTown({...trial,rSeriesHearing:"not-a-boolean"}),/仅支持现行本人理解规则/);
  const input="我邀请你"+candidate().options.offerCues.read![0]!;
  const raw={items:[{kind:"arrange",quote:input}],scope:"personal",social:{signals:[],links:[]}};
  for(const explicit of [false,true]){
    const town=candidate(),e=town.start(19);e.advanceVirtual(60*60_000);
    command(e,BEGIN,{id:"arrange",actor:"lead",input,choice:explicit?{type:"offer",key:"read"}:null});
    const ticket={timeline:interactionView(e).timeline,id:"u-arrange",task:"understand"};
    command(e,WORK,{op:"claim",...ticket,attempt:0,refs:[]});
    command(e,WORK,{op:"result",...ticket,attempt:1,value:explicit?{items:raw.items,scope:raw.scope}:raw,mode:"model"});
    const t=interactionView(e).turns.arrange!;
    assert.equal(t.receipt?.chain,explicit?"offer-arrange":null);
    assert.equal(!!t.hearing?.subject,!explicit);
    const saved=readManualSave(writeManualSave(e.snapshot()));
    assert.deepEqual(town.restore(saved).snapshot(),e.snapshot());
  }
});
