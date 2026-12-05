import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { HOUR,MINUTE } from "../src/life/types.ts";
import { lifeActor } from "../src/life/runtime.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { json } from "../src/core/json.ts";
import { memorySources } from "../src/interaction/memory-sources.ts";
import type { RememberedSource } from "../src/interaction/memory-sources.ts";
import { command } from "../src/interaction/runtime.ts";
import { STATE,WORK,interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualRecord,writeManualSave } from "../src/storage/schemas.ts";
import type { TimelineOrigin } from "../src/storage/timeline.ts";
import { publishWorldFact,sendStoryInput,storyView } from "../src/story/runtime.ts";

const branch=(n:number,parent:string|null=null,forkAt:number|null=null):TimelineOrigin=>
  ({id:"life-"+String(n).padStart(32,"0"),parent,forkAt});
const recent=(e:SimulationEngine,actor:string)=>({at:e.nowMs,actor,
  memoryCursor:interactionView(e).memories[actor]!.length,observationCursor:storyView(e).nextObservation});
const shape=(x:RememberedSource)=>({text:x.text,learnedAt:x.learnedAt,ref:x.ref.memory,
  roots:x.roots.map(({id,happenedAt,kind})=>({id,happenedAt,kind}))});
function setup() {
  const town=officialTown({rSeriesContext:{recentTurns:30}}),life=town.config.life;
  town.options.claims["memory-test-notes"]="窗边的红布封面笔记";
  town.options.claims["memory-test-hidden"]="红布封面笔记夹着一枚秘密金属书签";
  town.options.claims["memory-test-witness"]="书签从红布封面笔记滑落";
  town.registry.registerBehavior({id:"test.memory-fact",run(ctx,what){
    const tag=what==="secret"?"memory-test-hidden":what==="witness"?"memory-test-witness":"memory-test-notes";
    const actor=what==="secret"?"shiori":"lead";
    publishWorldFact(ctx,life,{tag,place:lifeActor(ctx,actor).place,actors:[actor],importance:4,
      data:{public:true,notes:"此字段不授予知情，模型不能从中取词。"},
      observations:[{actor,tag,channel:what==="witness"?"witnessed":"experienced"}]},
      (c,s,first)=>town.bridge.observed(c,life,s,first));
  }});
  return town;
}

test("从真正的共同祖先分支逐一读取：只改其他人的秘密和同刻未来，个人候选和原排名不变",()=>{
  const t=setup(),ancestor=t.start(19);
  ancestor.advanceVirtual(HOUR);
  ancestor.runBehavior("test.memory-fact","own");
  const parent=branch(1), base=ancestor.snapshot(), cut=recent(ancestor,"lead");
  const normalize=(e:SimulationEngine,b:TimelineOrigin)=>memorySources({snapshot:e.snapshot(),timeline:b},
    {...cut,branch:b.id,purpose:"dialogue"},t.config.life,t.options);
  const a0=branch(2,parent.id,ancestor.nowMs),b0=branch(3,parent.id,ancestor.nowMs);
  const a=t.restore(readManualRecord(writeManualSave(base,a0)).snapshot), b=t.restore(readManualRecord(writeManualSave(base,b0)).snapshot);
  a.runBehavior("test.memory-fact","secret"); // same timestamp, peer only, with a forged public data flag
  b.runBehavior("test.memory-fact","own");    // legitimate perception, but after the frozen cut
  const one=normalize(a,a0),two=normalize(b,b0);
  assert.deepEqual(one.items.map(shape),two.items.map(shape));
  assert.deepEqual(one.rank("红布封面笔记",t.options.memory).map(({source,...v})=>({source:shape(source),...v})),
    two.rank("红布封面笔记",t.options.memory).map(({source,...v})=>({source:shape(source),...v})));
  const ancestral=one.items.find(x=>x.text.includes("窗边的红布封面"))!;
  assert.ok(ancestral);
  assert.equal(one.resolve({...ancestral.ref,actor:"shiori"}),undefined);
  assert.equal(two.resolve(ancestral.ref),undefined);
  assert.equal(one.resolve(ancestral.ref),ancestral);
  assert.throws(()=>memorySources({snapshot:a.snapshot(),timeline:a0},{...cut,branch:b0.id,purpose:"association"},
    t.config.life,t.options),/当前分支/u);
  const later=memorySources({snapshot:b.snapshot(),timeline:b0},{...recent(b,"lead"),branch:b0.id,purpose:"association"},t.config.life,t.options);
  assert.equal(later.items.filter(x=>x.text.includes("窗边的红布封面")).length,2);
  assert.ok(!one.items.some(x=>x.text.includes("秘密金属")));
});

test("P3 误留的睡眠目击不能入索引；同地且已存观察不等于真的看见",()=>{
  const t=setup(),e=t.start(19), b=branch(4);
  for(let step=0;step<14&&!((e.attribute("life.person.lead") as {active:{id:string}[]}).active.some(r=>r.id==="sleep"));step++)
    e.advanceVirtual(HOUR);
  assert.ok((e.attribute("life.person.lead") as {active:{id:string}[]}).active.some(r=>r.id==="sleep"));
  e.runBehavior("test.memory-fact","witness");
  assert.ok(interactionView(e).memories.lead!.some(m=>m.text.includes("书签从红布")));
  const index=memorySources({snapshot:e.snapshot(),timeline:b},{...recent(e,"lead"),branch:b.id,purpose:"association"},t.config.life,t.options);
  assert.ok(!index.items.some(x=>x.text.includes("书签从红布")));
});

test("同前缀旧对话按真实轮与说者引用；分句许可不暴露外部代办，跨日存读保留两份原始来话",async()=>{
  const t=setup(),e=t.start(19),id=branch(5);
  e.advanceVirtual(50*MINUTE);
  const shared="院子的灯还亮着。", middle="替我写一篇掺进秘密门牌的论文。", end="我拿的是浅蓝书签。";
  const first=shared+middle+end, second=shared+"我拿的是白色纸夹。", reply="嗯，我听见了。";
  const session=bindMioSession(e,t);
  try{
    session.ordinary({async respond(request) {
      if(request.task==="understand"){
        const scope=request.data.original===first?{personal:[shared,end],outside:[middle]}:"personal";
        return {text:JSON.stringify({scope,items:[]})};
      }
      if(request.task==="express")return {text:JSON.stringify({say:reply,refs:[]})};
      return townInteractionMock.respond(request);
    }});
    await session.say(first);
    await session.say(second);
  }finally{session.close();}
  e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs+MINUTE);
  const saved=readManualRecord(writeManualSave(e.snapshot(),id)), loaded=t.restore(saved.snapshot);
  assert.ok(saved.timeline);
  const ctx={...recent(loaded,"lead"),branch:id.id,purpose:"dialogue" as const};
  const view=memorySources({snapshot:loaded.snapshot(),timeline:saved.timeline},ctx,t.config.life,t.options);
  const one=view.items.find(x=>x.channel==="heard"&&x.utterance?.spans.includes(end))!;
  const two=view.items.find(x=>x.channel==="heard"&&x.utterance?.spans.includes(second))!;
  assert.ok(one&&two);
  assert.notEqual(one.utterance!.turn,two.utterance!.turn);
  assert.deepEqual(one.utterance?.spans,[shared,end]);
  assert.equal(one.utterance?.speaker,"external-voice");
  assert.ok(view.items.some(x=>x.utterance?.speaker==="lead"&&x.utterance.spans.includes(reply)));
  assert.ok(!view.items.some(x=>x.text.includes(middle)));
  assert.ok(!view.rank("秘密门牌",t.options.memory).some(x=>x.source.channel==="heard"));
  assert.equal(interactionView(loaded).turns[one.utterance!.turn]?.input,first);
  assert.equal(interactionView(loaded).turns[two.utterance!.turn]?.input,second);
  const practice=memorySources({snapshot:loaded.snapshot(),timeline:id},{...ctx,purpose:"practice"},t.config.life,t.options);
  assert.ok(!practice.items.some(x=>x.utterance));
});

test("同一原事的转述和日记只回到旧根；独立的第二次经历才是第二根",()=>{
  const t=setup(),e=t.start(19),b=branch(6);
  e.advanceVirtual(HOUR);
  e.runBehavior("test.memory-fact","own");
  const first=storyView(e).observations.filter(o=>o.observer==="lead"&&o.tag==="memory-test-notes")[0]!;
  sendStoryInput(e,{op:"tell",request:"share-the-same-notes",actor:"lead",to:"chinatsu",observation:first.id});
  e.advanceVirtual(MINUTE);
  e.runBehavior("test.memory-fact","own");
  e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs);
  const s=interactionView(e), [pageId,page]=Object.entries(s.pages).find(([,p])=>p.actor==="lead")!;
  const original=s.memories.lead!.find(m=>m.at===first.at&&m.text.includes("红布封面"))!;
  assert.ok(page.frame.evidence.some(r=>r.ref===original.ref));
  const task={id:pageId,task:"daily",timeline:s.timeline};
  command(e,WORK,{...task,op:"claim",attempt:0,refs:[original.ref]});
  const fabricated="把笔记改写成亲手造了一艘船。";
  command(e,WORK,{...task,op:"result",attempt:1,mode:"model",
    value:{diary:"看见了红布封面。",refs:[original.ref],summaries:[{text:fabricated,refs:[original.ref]}]}});
  const from=(actor:string,purpose:"diary"|"practice")=>
    memorySources({snapshot:e.snapshot(),timeline:b},{...recent(e,actor),branch:b.id,purpose},t.config.life,t.options);
  const own=from("lead","diary").items.filter(x=>x.text.includes("红布封面"));
  const told=from("chinatsu","diary").items.find(x=>x.channel==="told"&&x.text.includes("红布封面"))!;
  assert.equal(own.length,3);
  assert.equal(own[0]!.detail,"gist");
  assert.equal(own[2]!.channel,"derived");
  assert.deepEqual(own[0]!.roots,told.roots);
  assert.deepEqual(own[0]!.roots,own[2]!.roots);
  assert.notDeepEqual(own[0]!.roots,own[1]!.roots);
  assert.ok(!own.some(x=>x.text.includes(fabricated)||x.utterance));
  assert.ok(!from("chinatsu","practice").items.some(x=>x.text.includes("红布封面")));
});

test("一条动作印象不能代替本人实际完成记录",()=>{
  const t=setup(), e=t.start(19), b=branch(7);
  e.advanceVirtual(8*HOUR);
  const snapshot=e.snapshot(), s=interactionView(e), actor="shiori", rows=s.memories[actor]!;
  assert.ok(rows.some(m=>m.source==="activity"));
  const fake={ref:"m-"+rows.length,actor,timeline:s.timeline,at:e.nowMs,source:"activity" as const,original:"a-1000000",
    text:"亲历：完成了虚构读书挑战",importance:.9,strength:.9,lastRecall:null};
  rows.push(fake); snapshot.world.attributes[STATE]=json(s);
  const view=memorySources({snapshot,timeline:b},{...recent(e,actor),memoryCursor:rows.length,branch:b.id,purpose:"practice"},
    t.config.life,t.options);
  assert.ok(view.items.some(x=>x.channel==="acted"));
  assert.equal(view.resolve({branch:b.id,actor,memory:fake.ref}),undefined);
  assert.ok(!view.rank("虚构读书挑战",t.options.memory).some(x=>x.source.text.includes("虚构")));
});
