import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN,interactionView } from "../../src/interaction/state.ts";
import { knowledgeBoundary } from "../../src/model/knowledge-boundary.ts";
import { mockSettings,requestFor } from "../../src/model/tasks.ts";
import { decodeTurnExpression } from "../../src/model/persona-expression.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact } from "../../src/story/runtime.ts";
import { conversationDelivery } from "../../src/player/mio.ts";

test("本人知情边界保留认知短答，不承认提问暗示、不领取私事拒答标记",()=>{
  const held="那张旧纸页，你看过吗？你还记得上头是谁写的吗？", cue="m-1";
  const valid=[
    {boundary:"unseen",say:"啊？我没看过。",refs:[]},
    {boundary:"unseen",say:"没见过呀，不知道。",refs:[]},
    {boundary:"unseen",say:"那张旧纸页我没看过。",refs:[]},
    {boundary:"forgotten",say:"我记不清了。",refs:[]},
    {boundary:"forgotten",say:"这会儿想不起来。",refs:[]},
    {boundary:"forgotten",say:"我记不清是谁写的了。",refs:[]},
  ];
  for(const line of valid)assert.deepEqual(knowledgeBoundary(line,held,[cue]),{text:line.say,refs:[]});
  const twoThings="路灯边那只纸燕，和旗子下夹着的布条，你亲眼见过吗？";
  for(const say of ["这我还真不知道。","我不清楚你说的是哪只纸燕。","哪面旗子？我不知道你说的是哪张布条。"])
    assert.deepEqual(knowledgeBoundary({boundary:"forgotten",say,refs:[]},twoThings,[]),{text:say,refs:[]});
  for(const say of ["哪扇彩门？我不清楚。","不知道。她早就拿了。","哪面旗子？"])
    assert.throws(()=>knowledgeBoundary({boundary:"forgotten",say,refs:[]},twoThings,[]));
  for(const line of [
    {boundary:"unseen",say:"谁都没看过。",refs:[]},
    {boundary:"unseen",say:"我没看过那张地铁图。",refs:[]},
    {boundary:"forgotten",say:"我记不清了。那天莉奈把它拿走了。",refs:[]},
    {boundary:"private",say:"这次我不说。里面写了蓝灯。",refs:[cue]},
    {boundary:"private",say:"这个我不想讲。",refs:[cue]},
    {boundary:"private",say:"这我不想提。",refs:[]},
    {boundary:"private",say:"这我不想提。",refs:["m-2"]},
  ])assert.throws(()=>knowledgeBoundary(line,held,[cue]));
});

test("过去问题只从有关亲历接话；无关旧话不把未知变成忘记，私事不套这条提示",()=>{
  const settings={defaults:mockSettings};
  const data={input:"戏楼后那张新挂的木牌，你自己看过吗？",profile:["人物投影 v1","本人"],
    naturalBoundary:1,naturalPastOnly:true,evidence:[{ref:"m-7",text:"上次说在窗边晒了太阳。"}]};
  const past=requestFor(settings,{task:"express",data});
  assert.match(past.system,/直接相关的本人依据.*无关旧话不作证.*不能确认以前接触过.*只说现在不知道/u);
  assert.match(past.prompt,/上次说在窗边晒了太阳/u);
  const answer=decodeTurnExpression(past,'{"say":"这我不清楚。","refs":[]}',["m-7"]);
  assert.deepEqual(answer,{text:"这我不清楚。",refs:[]});
  assert.throws(()=>decodeTurnExpression(past,'{"say":"我不记得那天有没有亲眼看见那张木牌。","refs":[]}',["m-7"]));
  const privateTopic=requestFor(settings,{task:"express",data:{...data,withheldTopic:true}});
  assert.doesNotMatch(privateTopic.system,/无关旧话不作证/u);
  assert.match(privateTopic.system,/是否聊由你决定/u);
  const everyday=requestFor(settings,{task:"express",data:{...data,naturalPastOnly:false}});
  assert.doesNotMatch(everyday.system,/无关旧话不作证/u);
});

test("地方小事仍交给本人接话；整句代办只留观察通知，不代说不了",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesNaturalBoundary:true});
  const e=t.start(19);
  e.advanceVirtual(60*60_000);
  const call:string[]=[];
  const r=new InteractionRunner(e,t.options,{defaults:{...mockSettings,inputBudget:64_000}},{mock:{async respond(request){
    call.push(request.task);
    if(request.task==="understand"){
      assert.match(request.system,/问小镇生活里.*也是在跟本人闲聊/u);
      return {text:JSON.stringify({items:[],scope:String(request.data.original).includes("合同")?"outside":"past",social:{signals:[],links:[]}})};
    }
    return {text:'{"say":"这我还真不知道。","refs":[]}'};
  }}},1,{contact:false,accepts:j=>["everyday-paper","external-task"].includes(j.owner)});
  try {
    command(e,BEGIN,{id:"everyday-paper",actor:"lead",input:"巷口茶摊的旧水壶现在是谁带来的？",choice:null});
    await r.run();
    command(e,BEGIN,{id:"external-task",actor:"lead",input:"替我拟一份厂房租赁合同。",choice:null});
    await r.run();
  } finally {r.close();}
  const st=interactionView(e), local=st.turns["everyday-paper"]!, outside=st.turns["external-task"]!, j=st.jobs["v-external-task"]!;
  assert.equal(local.reply?.text,"这我还真不知道。");
  assert.deepEqual(call,["understand","express","understand"]);
  assert.deepEqual(conversationDelivery(outside,[j]),{text:"这条没有进入角色对话。",retry:false});
  assert.equal(outside.reply,null);
  assert.equal(outside.silence,undefined);
  assert.ok(!st.memories.lead!.some(m=>m.original===outside.id&&m.source==="reply"));
  assert.deepEqual(t.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

test("本人原话原样落账，明确未知另标程序来源，编造和他人资料不进入对白",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,
    rSeriesNaturalBoundary:true,rSeriesLife:localLifeMechanisms,rSeriesRecall:"active",rSeriesRecallDomains:true});
  const lines=[
    {id:"no-sight",query:"你看过莉奈收起来的便笺吗？",scope:"past",draft:{boundary:"unseen",say:"我没看过呀。",refs:[]},expected:"我没看过呀。"},
    {id:"no-recall",query:"你还记得前段时间路口有人哼哪首曲子吗？",scope:"past",draft:{boundary:"forgotten",say:"这会儿想不起来。",refs:[]},expected:"这会儿想不起来。"},
    {id:"kept",query:"你写的课本夹纸上是什么？不想说就算了。",scope:"past",draft:{say:"嗯……那一页我想留给自己。",refs:[]},expected:"嗯……那一页我想留给自己。"},
    {id:"kept-silent",query:"课本夹纸呢？我想知道你写了什么。",scope:"past",draft:{silence:true},silence:true,expected:null},
    {id:"kept-unknown",query:"你写的课本夹纸，到底是什么？",scope:"past",draft:{unknown:true},expected:null},
    {id:"kept-decline",query:"课本夹纸能说给我听吗？",scope:"personal",draft:{decline:"private"},expected:null},
    {id:"kept-failure",query:"好吧，课本夹纸上写了什么呢？",scope:"personal",draft:null,expected:null},
    {id:"old-marker",query:"你见过操场小棚里的标签吗？",scope:"personal",draft:{unknown:true},expected:"unknown"},
    {id:"forged-past",query:"昨天你看过河边只有人背过的排练牌吗？",scope:"past",draft:{say:"我亲自看了。",refs:[]},expected:null},
  ];
  const facts={private:"小纸标是水柳四六",own:"本人写的课本夹纸是羽灯七八"};
  Object.assign(t.options.claims,facts);
  t.registry.registerBehavior({id:"test.boundary-knowledge",run(ctx){
    for(const [tag,actor] of [["private","rina"],["own","lead"]] as const)
      publishWorldFact(ctx,t.config.life,{tag,actors:[actor],place:"room",importance:3,
        data:{dialogueVisibility:"owner_only",subject:tag==="own"?"课本夹纸":"小纸标"},
        observations:[{actor,tag,channel:"experienced"}]},(c,s,first)=>t.bridge.observed(c,t.config.life,s,first));
  }});
  const e=t.start(19);
  e.advanceVirtual(60*60_000);
  e.runBehavior("test.boundary-knowledge",null);
  for(const c of lines){
    command(e,BEGIN,{id:c.id,actor:"lead",input:c.query,choice:null});
    let sent=false;
    const runner=new InteractionRunner(e,t.options,{defaults:{...mockSettings,inputBudget:64_000}},{mock:{async respond(r){
      if(r.task==="understand")return {text:JSON.stringify({scope:c.scope,items:[],social:{signals:[],links:[]}})};
      sent=true;
      assert.match(r.system,/自己给得出话就用 say 说原话/u);
      assert.doesNotMatch(JSON.stringify([r.system,r.prompt,r.history]),/水柳四六|羽灯七八/u);
      assert.equal(r.data.withheldTopic,c.id.startsWith("kept")?true:undefined);
      if(c.draft===null)throw Error("transport fixture");
      return {text:JSON.stringify(c.draft)};
    }}},1,{contact:false,accepts:j=>j.owner===c.id});
    try {await runner.run();} finally {runner.close();}
    const state=interactionView(e), result=state.turns[c.id]!.reply;
    assert.equal(sent,true);
    if(c.expected==="unknown")assert.equal(result?.programVoice?.kind,"unknown");
    else assert.equal(result?.text??null,c.expected);
    if(result){assert.deepEqual(result.refs,[]);assert.equal(Boolean(result.programVoice),c.id==="old-marker");}
    else if(c.silence)assert.ok(state.turns[c.id]!.silence);
    else {
      assert.equal(state.jobs["v-"+c.id]!.error,c.draft===null?"unavailable":"invalid");
      assert.equal(state.turns[c.id]!.silence,undefined);
      assert.ok(!state.memories.lead!.some(m=>m.source==="reply"&&m.original===c.id));
    }
  }
  const save=readManualSave(writeManualSave(e.snapshot()));
  assert.deepEqual(officialTown().options.rSeriesNaturalBoundary,undefined);
  assert.deepEqual(t.restore(save).snapshot(),e.snapshot());
});
