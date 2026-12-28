import {scene} from "./dialogue-session.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { knowledgeBoundary } from "../../src/model/knowledge-boundary.ts";
import { mockSettings,requestFor } from "../../src/model/tasks.ts";
import { decodeTurnExpression } from "../../src/model/persona-expression.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact } from "../../src/story/runtime.ts";
import { conversationDelivery } from "../../src/player/mio.ts";

test("有本人范围的认知回答才可采用，不把听说和回避包装成证据",()=>{
  const held="那张旧纸页，你看过吗？你还记得上头是谁写的吗？", cue="m-1";
  const valid=[
    {boundary:"unseen",say:"啊？我没看过。",refs:[]},
    {boundary:"unseen",say:"没见过呀，不知道。",refs:[]},
    {boundary:"unseen",say:"那张旧纸页我没看过。",refs:[]},
    {boundary:"forgotten",say:"我记不清了。",refs:[]},
    {boundary:"forgotten",say:"这会儿想不起来。",refs:[]},
    {boundary:"forgotten",say:"我记不清是谁写的了。",refs:[]},
  ];
  const twoThings="路灯边那只纸燕，和旗子下夹着的布条，你亲眼见过吗？";
  const allowed=["这我还真不知道。","我不清楚你说的是哪只纸燕。","哪面旗子？我不知道你说的是哪张布条。"];
  for(const [question,refs,examples] of [[held,[cue],valid],
    [twoThings,[],allowed.map(say=>({boundary:"forgotten",say,refs:[]}))]] as const){
    const replies=examples.map(line=>knowledgeBoundary(line,question,[...refs]));
    assert.deepEqual(replies,examples.map(({say})=>({text:say,refs:[]})));
  }
  for(const say of ["哪扇彩门？我不清楚。","不知道。她早就拿了。","哪面旗子？"])
    assert.throws(()=>knowledgeBoundary({boundary:"forgotten",say,refs:[]},twoThings,[]));
  const forbidden=[
    {boundary:"unseen",say:"谁都没看过。",refs:[]},
    {boundary:"unseen",say:"我没看过那张地铁图。",refs:[]},
    {boundary:"forgotten",say:"我记不清了。那天莉奈把它拿走了。",refs:[]},
    {boundary:"private",say:"这次我不说。里面写了蓝灯。",refs:[cue]},
    {boundary:"private",say:"这个我不想讲。",refs:[cue]},
    {boundary:"private",say:"这我不想提。",refs:[]},
    {boundary:"private",say:"这我不想提。",refs:["m-2"]},
  ];
  for(const entry of forbidden)assert.throws(()=>knowledgeBoundary(entry,held,[cue]),entry.say);
});

test("询问过去、询问私事和一般闲聊，按问题决定是否要本人依据",()=>{
  const settings={defaults:mockSettings};
  const data={input:"戏楼后那张新挂的木牌，你自己看过吗？",profile:["人物投影 v1","本人"],
    naturalBoundary:1,naturalPastOnly:true,evidence:[{ref:"m-7",text:"上次说在窗边晒了太阳。"}]};
  const ask=(options:Partial<typeof data>&{withheldTopic?:boolean})=>requestFor(settings,{task:"express",data:{...data,...options}});
  const past=ask({}),kept=ask({withheldTopic:true}),plain=ask({naturalPastOnly:false});
  assert.match(past.system,/直接相关的本人依据.*无关旧话不作证.*不能确认以前接触过.*只说现在不知道/);
  assert.match(past.prompt,/上次说在窗边晒了太阳/);
  const answer=(say:string)=>decodeTurnExpression(past,JSON.stringify({say,refs:[]}),["m-7"]);
  assert.deepEqual(answer("这我不清楚。"),{text:"这我不清楚。",refs:[]});
  assert.throws(()=>answer("我不记得那天有没有亲眼看见那张木牌。"));
  assert.match(kept.system,/是否聊由你决定/);
  for(const other of [kept,plain])assert.doesNotMatch(other.system,/无关旧话不作证/);
});

test("闲聊和外部代办分流：代办只有程序通知、不留回话记忆",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesNaturalBoundary:true});
  const {engine:e,say}=scene(t),call:string[]=[];
  const ask=(id:string,input:string)=>say(id,input,async request=>{
    call.push(request.task);
    if(request.task==="understand"){
      assert.match(request.system,/问小镇生活里.*也是在跟本人闲聊/u);
      return {text:JSON.stringify({items:[],scope:String(request.data.original).includes("合同")?"outside":"past",social:{signals:[],links:[]}})};
    }
    return {text:'{"say":"这我还真不知道。","refs":[]}'};
  });
  const local=await ask("everyday-paper","巷口茶摊的旧水壶现在是谁带来的？");
  const {turn,job,memories}=await ask("external-task","替我拟一份厂房租赁合同。");
  assert.equal(local.turn.reply?.text,"这我还真不知道。");
  assert.deepEqual(call,["understand","express","understand"]);
  assert.deepEqual(conversationDelivery(turn,[job!]),{text:"这条没有进入角色对话。",retry:false});
  assert.deepEqual([turn.reply,turn.silence],[null,undefined]);
  assert.ok(!memories.some(m=>m.original===turn.id&&m.source==="reply"));
  assert.deepEqual(t.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

test("同一段经历里保留本人沉默、明说不知道、拒绝透露和技术失败的区别",async()=>{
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
  const {engine:e,say}=scene(t);
  e.runBehavior("test.boundary-knowledge",null);
  for(const c of lines){
    const prompts:string[]=[];
    const {turn,job,memories}=await say(c.id,c.query,async r=>{
      if(r.task==="understand")return {text:JSON.stringify({scope:c.scope,items:[],social:{signals:[],links:[]}})};
      prompts.push(r.system);
      assert.doesNotMatch(JSON.stringify([r.system,r.prompt,r.history]),/水柳四六|羽灯七八/u);
      assert.equal(r.data.withheldTopic,c.id.startsWith("kept")?true:undefined);
      if(c.draft===null)throw Error("transport fixture");
      return {text:JSON.stringify(c.draft)};
    });
    assert.equal(prompts.length,1,c.id);
    assert.match(prompts[0]!,/自己给得出话就用 say 说原话/);
    if(c.expected!==null){
      assert.ok(turn.reply,c.id);
      assert.deepEqual(turn.reply.refs,[]);
      if(c.expected==="unknown")assert.equal(turn.reply.programVoice?.kind,"unknown");
      else assert.deepEqual([turn.reply.text,turn.reply.programVoice],[c.expected,undefined]);
    }else{
      assert.equal(turn.reply,null,c.id);
      if(c.silence)assert.ok(turn.silence);
      else{
        assert.deepEqual([job?.error,turn.silence],[c.draft===null?"unavailable":"invalid",undefined]);
        assert.ok(!memories.some(m=>m.source==="reply"&&m.original===c.id));
      }
    }
  }
  assert.ok(interactionView(e).turns["no-sight"]?.reply);
  const save=readManualSave(writeManualSave(e.snapshot()));
  assert.deepEqual(officialTown().options.rSeriesNaturalBoundary,undefined);
  assert.deepEqual(t.restore(save).snapshot(),e.snapshot());
});
