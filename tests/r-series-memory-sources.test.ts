import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { HOUR } from "../src/life/types.ts";
import { lifeActor } from "../src/life/runtime.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { json } from "../src/core/json.ts";
import { memorySources } from "../src/interaction/memory-sources.ts";
import type { RememberedSource } from "../src/interaction/memory-sources.ts";
import { command } from "../src/interaction/runtime.ts";
import { STATE,WORK,interactionView } from "../src/interaction/state.ts";
import { readManualRecord,writeManualSave } from "../src/storage/schemas.ts";
import type { TimelineOrigin } from "../src/storage/timeline.ts";
import { publishWorldFact,storyView } from "../src/story/runtime.ts";

const branch=(n:number,parent:string|null=null,forkAt:number|null=null):TimelineOrigin=>
  ({id:"life-"+String(n).padStart(32,"0"),parent,forkAt});
const recent=(e:SimulationEngine,actor:string)=>({at:e.nowMs,actor,
  memoryCursor:interactionView(e).memories[actor]!.length,observationCursor:storyView(e).nextObservation});
const shape=(x:RememberedSource)=>({text:x.text,learnedAt:x.learnedAt,ref:x.ref.memory,
  roots:x.roots.map(({id,happenedAt,kind})=>({id,happenedAt,kind}))});
function setup() {
  const town=officialTown(),life=town.config.life;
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



function sources(t:ReturnType<typeof setup>,e:SimulationEngine,b:TimelineOrigin,actor:string,
  purpose:"association"|"practice"|"diary"|"dialogue",cut=recent(e,actor)){
  const saved=readManualRecord(writeManualSave(e.snapshot(),b));
  assert.deepEqual(saved.timeline,b);
  return memorySources({snapshot:saved.snapshot,timeline:b},{...cut,branch:b.id,purpose},t.config.life,t.options);
}

test("同一个祖先分开的两条时间线：本人游标之前的候选与排序相同，只有本人能解析原引用",()=>{
  const t=setup(),ancestor=t.start(19);
  ancestor.advanceVirtual(HOUR);
  ancestor.runBehavior("test.memory-fact","own");
  const cut=recent(ancestor,"lead"),parent=branch(1);
  function fork(n:number,who:string){
    const b=branch(n,parent.id,ancestor.nowMs);
    const world=t.restore(readManualRecord(writeManualSave(ancestor.snapshot(),b)).snapshot);
    world.runBehavior("test.memory-fact",who);
    const history=sources(t,world,b,"lead","dialogue",cut);
    return {b,world,history,items:history.items.map(shape),rank:history.rank("红布封面笔记",t.options.memory)
      .map(({source,...v})=>({source:shape(source),...v}))};
  }
  const left=fork(2,"secret"),right=fork(3,"own");
  assert.deepEqual(left.items,right.items);
  assert.deepEqual(left.rank,right.rank);
  assert.doesNotMatch(JSON.stringify(left.items),/秘密金属|不授予知情/);
  const note=left.history.items.find(x=>x.text.includes("窗边的红布封面"))!;
  assert.ok(note);
  assert.equal(left.history.resolve(note.ref),note);
  assert.equal(left.history.resolve({...note.ref,actor:"shiori"}),undefined);
  assert.equal(right.history.resolve(note.ref),undefined);
  assert.throws(()=>memorySources({snapshot:left.world.snapshot(),timeline:left.b},
    {...cut,branch:right.b.id,purpose:"association"},t.config.life,t.options),/当前分支/u);
  const latest=sources(t,right.world,right.b,"lead","association");
  assert.equal(latest.items.filter(x=>x.text.includes("窗边的红布封面")).length,2);
});

test("同地睡眠时写入的目击，即使存在于世界也不能进入联想",()=>{
  const t=setup(),e=t.start(19);
  const asleep=()=>(e.attribute("life.person.lead") as {active:{id:string}[]}).active.some(r=>r.id==="sleep");
  for(let hours=0;hours<14&&!asleep();hours++)e.advanceVirtual(HOUR);
  assert.ok(asleep());
  e.runBehavior("test.memory-fact","witness");
  const clue="书签从红布";
  assert.ok(interactionView(e).memories.lead!.some(row=>row.text.includes(clue)));
  const visible=sources(t,e,branch(4),"lead","association");
  assert.ok(visible.items.every(row=>!row.text.includes(clue)));
});

test("正式日记禁止研究用工作队列代写关系和经历",()=>{
  const t=setup(),e=t.start(19);
  e.advanceVirtual(HOUR);
  e.runBehavior("test.memory-fact","own");
  e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs);
  const state=interactionView(e);
  const id=Object.keys(state.pages).find(id=>state.pages[id]!.actor==="lead")!;
  const task={id,task:"daily",timeline:state.timeline};
  command(e,WORK,{...task,op:"claim",attempt:0,refs:[]});
  const before=interactionView(e);
  assert.throws(()=>command(e,WORK,{...task,op:"result",attempt:1,mode:"model",
    value:{diary:"假装今天造了一艘船。",refs:[],summaries:[]}}),/正式角色决定/);
  assert.deepEqual(interactionView(e),before);
});

test("虚构的完成记录不能变成实践，真实行动仍可查询",()=>{
  const t=setup(),e=t.start(19),b=branch(7);
  e.advanceVirtual(8*HOUR);
  const actor="shiori",before=sources(t,e,b,actor,"practice");
  assert.ok(before.items.some(x=>x.channel==="acted"));
  const snapshot=e.snapshot(),s=interactionView(e),rows=s.memories[actor]!;
  assert.ok(rows.some(m=>m.source==="activity"));
  const fake={ref:"m-"+rows.length,actor,timeline:s.timeline,at:e.nowMs,source:"activity" as const,original:"a-1000000",
    text:"亲历：完成了虚构读书挑战",importance:.9,strength:.9,lastRecall:null};
  rows.push(fake); snapshot.world.attributes[STATE]=json(s);
  const view=memorySources({snapshot,timeline:b},{...recent(e,actor),memoryCursor:rows.length,branch:b.id,purpose:"practice"},
    t.config.life,t.options);
  assert.deepEqual(view.items.map(shape),before.items.map(shape));
  assert.equal(view.resolve({branch:b.id,actor,memory:fake.ref}),undefined);
  assert.ok(view.rank("虚构读书挑战",t.options.memory).every(x=>!x.source.text.includes("虚构")));
});
