import assert from "node:assert/strict";
import test from "node:test";
import { bindIntention, commitIntention, previewIntention, previewOfferWindows } from "../../src/adapters/r-series-intention.ts";
import { RECEIPT } from "../../src/adapters/r-series-commit.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, interactionView, WORK } from "../../src/interaction/state.ts";
import { json, sameJson } from "../../src/core/json.ts";
import type { Json } from "../../src/core/json.ts";
import type { IntentionDecision } from "../../src/interaction/intention.ts";
import { screenedIntention } from "../../src/interaction/intention.ts";
import { sendLifeInput } from "../../src/life/runtime.ts";
import { readManualSave,readRuntimeCache,writeManualSave,writeRuntimeCache } from "../../src/storage/schemas.ts";
import { storyView } from "../../src/story/runtime.ts";

const branch="life-00000000000000000000000000000001";
const input="有空要不要去学校图书馆看会儿书？你想待多久就待多久。";
const acceptance="行，这回我自己去学校图书馆看会儿书。就这么说定了。";
const negative="今天先不约，我想留点空给自己。";
const draft=(say:string,decision:IntentionDecision,offerRef:string|null=decision==="none"?null:"read")=>({say,refs:[],intention:{decision,offerRef}});
const verdict=(quote:string,decision:IntentionDecision,offerRef:string|null=decision==="none"?null:"read")=>({verdict:"match",quote,decision,offerRef});

function fixture({actor="lead",original=input,closed=false,unwilling=false,scope="personal"}={}) {
  const town=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesIntents:true});
  if(unwilling) {
    // Isolate the engine's veto: even a checked positive draft cannot make
    // an otherwise valid slot override the program's choice threshold.
    const raw=town.options.offers.read as {entry:string;nodes:Record<string,{score:{base:number}}>};
    raw.nodes[raw.entry]!.score.base=-80;
  }
  const e=town.start(19);e.advanceVirtual(60*60_000);
  if(closed) sendLifeInput(e,{type:"environment",place:"library",closed:true});
  const ticket={timeline:interactionView(e).timeline,attempt:1};
  command(e,BEGIN,{id:"library-chat",actor,input:original,choice:null});
  const u={id:"u-library-chat",task:"understand",timeline:ticket.timeline}, v={...ticket,id:"v-library-chat",task:"express"};
  command(e,WORK,{op:"claim",...u,attempt:0,refs:[]});
  command(e,WORK,{op:"result",...u,attempt:1,value:{items:[{kind:"arrange",quote:original}],scope,
    social:{signals:[],links:[]}},mode:"model"});
  command(e,WORK,{op:"claim",...v,attempt:0,refs:[]});
  const saved=writeRuntimeCache({snapshot:e.snapshot(),timeline:{id:branch,parent:null,forkAt:null},checkpointWallMs:0});
  let source=saved,writes=0,failure:"none"|"before"|"after"="none";
  const store={read:()=>source,readAuthority:async()=>source,async compareAndWrite(expected:string|null,next:string){
    assert.equal(source,expected);
    if(failure==="before") throw Error("fixture: disk quota");
    source=next;writes++;
    if(failure==="after") throw Error("fixture: after commit before render");
  }};
  const bind=()=>bindIntention(store,e,town.config.life,town.options,"library-chat",1);
  const bound=bind();
  const preview=(reply:ReturnType<typeof draft>)=>previewIntention(town.restore,bound,reply);
  const attempt=(p:ReturnType<typeof preview>,checked:Json)=>
    commitIntention(store,town.restore,bound,p,checked,"model",10);
  const opened=()=>town.restore(readRuntimeCache(store.read()).snapshot);
  return {town,e,v,bind,bound,store,saved,preview,attempt,opened,writes:()=>writes,
    failure:(next:typeof failure)=>{failure=next;}};
}

test("自由答应、原故事排程、实送和持久收据同批入账，并实际开始、完成及读回",async()=>{
  const f=fixture(), turn=()=>interactionView(f.e).turns["library-chat"]!;
  const original=turn().receipt;
  assert.equal(original?.chain,null);
  assert.equal(f.bound.heard,input);
  assert.deepEqual(f.bound.offers.map(o=>[o.ref,o.actor,o.action]),[["read","lead","library-read"]]);
  assert.throws(()=>command(f.e,WORK,{op:"result",...f.v,mode:"model",value:{text:acceptance,refs:[]}}),/耐久交付/u);
  const attempt=f.preview(draft(acceptance,"accept")), checked=verdict(acceptance,"accept");
  assert.equal(attempt.terms?.place,"library");
  assert.equal(turn().reply,null);
  assert.equal(storyView(f.e).active["offer-library-chat"],undefined);
  assert.equal(f.store.read(),f.saved);
  const result=await f.attempt(attempt,checked);
  assert.equal(result.status,"committed");
  if(result.status!=="committed") assert.fail();
  const persisted=f.opened(), t=interactionView(persisted).turns["library-chat"]!;
  assert.equal(t.reply?.text,acceptance);
  assert.deepEqual(t.receipt,original);
  assert.deepEqual(t.intentDelivery?.terms,attempt.terms);
  const accepted=storyView(persisted).active[attempt.terms!.chain]!;
  assert.deepEqual(accepted.slot?.actors,["lead"]);
  assert.equal(accepted.slot?.commitment,attempt.terms?.fact);
  assert.equal(turn().reply,null);
  assert.deepEqual(await f.attempt(attempt,checked),{status:"replayed",receipt:result.receipt});
  assert.equal(f.writes(),1);
  for(const actor of ["lead","shiori"]) {
    const id="follow-up-"+actor,timeline=interactionView(persisted).timeline;
    command(persisted,BEGIN,{id,actor,input:"你接下来有安排吗？",choice:null});
    const ticket={id:"u-"+id,task:"understand",timeline};
    command(persisted,WORK,{op:"claim",...ticket,attempt:0,refs:[]});
    command(persisted,WORK,{op:"result",...ticket,attempt:1,mode:"model",value:{items:[],scope:"personal",social:{signals:[],links:[]}}});
    const commitments=interactionView(persisted).turns[id]!.frame?.dossier?.commitments;
    assert.deepEqual(commitments?.map(c=>c.start),actor==="lead"?[attempt.terms!.start]:[]);
  }
  persisted.advanceVirtual(attempt.terms!.end-persisted.nowMs+1);
  const story=storyView(persisted), c=story.archive[attempt.terms!.chain];
  assert.equal(c?.status,"completed");
  assert.deepEqual(story.facts.filter(fact=>fact.chain===c?.id && ["appointment-started","read-with-player-done"].includes(fact.tag))
    .map(fact=>fact.tag),["appointment-started","read-with-player-done"]);
  assert.ok(interactionView(persisted).memories.lead?.some(m=>m.source==="activity" && m.text.includes("在图书馆读书并记几句")));
  const historical=readManualSave(writeManualSave(persisted.snapshot()));
  assert.deepEqual(f.town.restore(historical).snapshot(),persisted.snapshot());
  assert.throws(()=>f.town.restore({...historical,journal:historical.journal.filter(h=>h.id!==RECEIPT)}),/耐久收据不一致/u);
});

test("只读空档使用原排程，闭馆或本人否决不冒充时段，预览不写历史",()=>{
  const f=fixture(), before=f.e.snapshot();
  const expected=f.preview(draft(acceptance,"accept")).terms!;
  assert.deepEqual(previewOfferWindows(f.town.restore,f.bound),[{ref:"read",start:expected.start,end:expected.end}]);
  assert.deepEqual(f.e.snapshot(),before);
  assert.equal(f.store.read(),f.saved);
  assert.equal(f.writes(),0);
  for(const control of [fixture({closed:true}),fixture({unwilling:true}),fixture({actor:"shiori"})]){
    assert.deepEqual(previewOfferWindows(control.town.restore,control.bound),[]);
    assert.equal(control.store.read(),control.saved);
  }
});

test("正文和独立核对不符，接受侧车或 none 侧车都不能送达；越权能力不入预检",()=>{
  const f=fixture();
  const contradictory=f.preview(draft(negative,"accept"));
  assert.throws(()=>f.attempt(contradictory,verdict(negative,"decline")),/semantic_conflict/u);
  const omitted=f.preview(draft(acceptance,"none"));
  assert.throws(()=>f.attempt(omitted,verdict(acceptance,"accept")),/semantic_conflict/u);
  assert.throws(()=>f.attempt(omitted,{...verdict(acceptance,"none"),verdict:"unknown"}),/semantic_unknown/u);
  assert.throws(()=>f.preview(draft(acceptance,"accept","shop")),/本轮许可/u);
  assert.throws(()=>f.preview({...draft(acceptance,"accept"),intention:{decision:"accept",offerRef:"read",actor:"shiori"} as never}),/字段/u);
  assert.equal(f.writes(),0);
  assert.equal(f.store.read(),f.saved);
  assert.equal(interactionView(f.e).turns["library-chat"]!.reply,null);
});

for(const [words,decision] of [[negative,"decline"],["听着不错，可是我还没定。手头这页要先看完。","undecided"],
  ["那边窗户透进来的光倒是挺舒服的。","none"]] as const) test(`自由${decision}能送达但不占用`,async()=>{
  const f=fixture(),p=f.preview(draft(words,decision));
  const result=await f.attempt(p,verdict(words,decision));
  assert.equal(result.status,"committed");
  const world=f.opened(),t=interactionView(world).turns["library-chat"]!;
  assert.equal(t.reply?.text,words);
  assert.deepEqual(t.intentDelivery,{intention:draft(words,decision).intention,terms:null});
  assert.ok(sameJson(json(storyView(world)),json(storyView(f.e))));
});

test("他人、引述和代办没有许可；不能用肯定草稿冒充本人愿意或排程可行",()=>{
  assert.deepEqual(fixture({actor:"shiori"}).bound.offers,[]);
  assert.deepEqual(fixture({original:"我来转述：你要去学校图书馆看会儿书。"}).bound.offers,[]);
  assert.deepEqual(fixture({scope:"outside"}).bound.offers,[]);
  const closed=fixture({closed:true});
  assert.throws(()=>closed.preview(draft(acceptance,"accept")),/infeasible/u);
  assert.equal(closed.store.read(),closed.saved);
  assert.equal(interactionView(closed.e).turns["library-chat"]!.reply,null);
  const hesitant=fixture({unwilling:true});
  assert.throws(()=>hesitant.preview(draft(acceptance,"accept")),/unwilling/u);
  assert.equal(hesitant.store.read(),hesitant.saved);
});

test("许可随本轮请求的动作，图书馆只是地点或附近提及时不能预约读书",async()=>{
  const unrelated=[
    "你能不能把手头那本书先合上歇一下眼睛？",
    "去学校图书馆把窗户关上吧。",
    "不要去学校图书馆看会儿书。",
    "不用为了我到学校图书馆读一会儿书。",
    "有人说你要去学校图书馆看会儿书。",
  ];
  for(const original of unrelated){
    // Even if understanding mislabeled this whole line as an arrangement,
    // neither the prompt menu nor the current transaction may license reading.
    const f=fixture({original});
    assert.deepEqual(f.bound.offers,[],original);
    assert.throws(()=>f.preview(draft(acceptance,"accept","read")),/本轮许可/u,original);
    assert.equal(f.store.read(),f.saved);
  }
  for(const original of ["有空去学校图书馆读一会儿书吗？","你想去图书馆坐坐的话，时间你自己挑。"]){
    assert.deepEqual(fixture({original}).bound.offers.map(o=>o.ref),["read"],original);
  }
  const f=fixture({original:"先歇歇眼睛吧。"}), words="眼睛有点酸。";
  const result=await f.attempt(f.preview(draft(words,"none")),screenedIntention);
  assert.equal(result.status,"committed");
  assert.equal(interactionView(f.opened()).turns["library-chat"]!.reply?.text,words);
});

test("写不进就不送；写进但界面尚未来得及显示，重新打开只有原话和一个真实约定",async()=>{
  const f=fixture(), p=f.preview(draft(acceptance,"accept")),check=verdict(acceptance,"accept");
  f.failure("before");
  await assert.rejects(f.attempt(p,check),/disk quota/u);
  assert.equal(f.store.read(),f.saved);
  assert.equal(storyView(f.e).active[p.terms!.chain],undefined);
  f.failure("after");
  await assert.rejects(f.attempt(p,check),/after commit before render/u);
  assert.equal(interactionView(f.e).turns["library-chat"]?.reply,null);
  const opened=f.opened();
  assert.equal(interactionView(opened).turns["library-chat"]!.reply?.text,acceptance);
  assert.equal(storyView(opened).active[p.terms!.chain]?.slot?.commitment,p.terms!.fact);
  assert.equal((await f.attempt(p,check)).status,"replayed");
  assert.equal(f.writes(),1);
});

test("约定后闭馆：保留以前真的说过的话，实际失败不能变成完成",async()=>{
  const f=fixture(),p=f.preview(draft(acceptance,"accept"));
  assert.equal((await f.attempt(p,verdict(acceptance,"accept"))).status,"committed");
  const live=f.opened(),chain=storyView(live).active[p.terms!.chain]!;
  sendLifeInput(live,{type:"environment",place:"library",closed:true});
  live.advanceVirtual(chain.deadline-live.nowMs+1);
  const story=storyView(live),history=live.historyBetween(chain.origin,live.nowMs,new Set(["life.action"]));
  assert.equal(story.archive[chain.id]?.status,"failed");
  assert.ok(story.facts.some(fact=>fact.chain===chain.id && fact.tag==="read-with-player-missed"));
  assert.ok(!story.facts.some(fact=>fact.chain===chain.id && fact.tag==="read-with-player-done"));
  assert.ok(!history.some(h=>h.payload && typeof h.payload==="object" && !Array.isArray(h.payload) && h.payload.origin===chain.id && h.payload.phase==="complete"));
  const recovered=f.town.restore(readManualSave(writeManualSave(live.snapshot())));
  assert.equal(interactionView(recovered).turns["library-chat"]!.reply?.text,acceptance);
});
