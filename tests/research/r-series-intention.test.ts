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
import { DELIVER_INTENTION, screenedIntention } from "../../src/interaction/intention.ts";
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

type Scenario=ReturnType<typeof fixture>;
const read=(f:Scenario)=>interactionView(f.opened()).turns["library-chat"]!;
function unchanged(f:Scenario){
  assert.deepEqual([f.writes(),f.store.read()],[0,f.saved]);
  assert.equal(interactionView(f.e).turns["library-chat"]!.reply,null);
  assert.equal(storyView(f.e).active["offer-library-chat"],undefined);
}
async function reserve(){
  const f=fixture(),original=interactionView(f.e).turns["library-chat"]!.receipt;
  assert.deepEqual([original?.chain,f.bound.heard],[null,input]);
  assert.deepEqual(f.bound.offers.map(o=>[o.ref,o.actor,o.action]),[["read","lead","library-read"]]);
  assert.throws(()=>command(f.e,WORK,{op:"result",...f.v,mode:"model",value:{text:acceptance,refs:[]}}),/耐久交付/);
  const attempt=f.preview(draft(acceptance,"accept")),check=verdict(acceptance,"accept");
  unchanged(f);
  const result=await f.attempt(attempt,check);
  assert.ok(result.status==="committed"&&attempt.terms);
  const terms=attempt.terms;
  const {reply,receipt,intentDelivery}=read(f);
  assert.deepEqual([reply?.text,receipt,intentDelivery?.terms],[acceptance,original,terms]);
  const live=f.opened(),slot=storyView(live).active[terms.chain]?.slot;
  assert.deepEqual([terms.place,slot?.actors,slot?.commitment],["library",["lead"],terms.fact]);
  assert.equal(interactionView(f.e).turns["library-chat"]!.reply,null);
  assert.deepEqual(await f.attempt(attempt,check),{status:"replayed",receipt:result.receipt});
  assert.equal(f.writes(),1);
  return {f,terms,live};
}

test("原话、收据、预约同批落盘：只有当事人看见承诺，亲历还要等实际完成",async()=>{
  const {f,terms,live:persisted}=await reserve();
  for(const actor of ["lead","shiori"]) {
    const id="follow-up-"+actor,timeline=interactionView(persisted).timeline;
    command(persisted,BEGIN,{id,actor,input:"你接下来有安排吗？",choice:null});
    const ticket={id:"u-"+id,task:"understand",timeline};
    command(persisted,WORK,{op:"claim",...ticket,attempt:0,refs:[]});
    command(persisted,WORK,{op:"result",...ticket,attempt:1,mode:"model",value:{items:[],scope:"personal",social:{signals:[],links:[]}}});
    const commitments=interactionView(persisted).turns[id]!.frame?.dossier?.commitments;
    assert.deepEqual(commitments?.map(c=>c.start),actor==="lead"?[terms.start]:[]);
  }
  persisted.advanceVirtual(terms.end-persisted.nowMs+1);
  const {archive,facts}=storyView(persisted);
  assert.equal(archive[terms.chain]?.status,"completed");
  const milestones=["appointment-started","read-with-player-done"];
  assert.deepEqual(facts.filter(row=>row.chain===terms.chain&&milestones.includes(row.tag)).map(row=>row.tag),milestones);
  assert.ok(interactionView(persisted).memories.lead?.some(m=>m.source==="activity"&&m.text.includes("在图书馆读书并记几句")));
  assert.deepEqual(f.town.restore(readManualSave(writeManualSave(persisted.snapshot()))).snapshot(),persisted.snapshot());
});

test("交付和收据必须同持当前许可；两边一起缺失也不能绕过",async()=>{
  const {f,live}=await reserve();
  const original=readManualSave(writeManualSave(live.snapshot()));
  assert.throws(()=>f.town.restore({...original,journal:original.journal.filter(h=>h.id!==RECEIPT)}),/耐久收据不一致/);
  for(const invalid of [undefined,"invalid"]){
    const edited=structuredClone(original);
    for(const h of edited.journal){
      if(![DELIVER_INTENTION,RECEIPT,"r-series.commit"].includes(h.id))continue;
      const data=h.payload as {command?:{admission?:string};admission?:string};
      const record=data.command??data;
      if(invalid)record.admission=invalid;
      else delete record.admission;
    }
    assert.throws(()=>f.town.restore(edited),/耐久收据不一致/);
  }
});

test("窗口只读；场地关闭、本人不愿或申请人错误绝不占位",()=>{
  for(const [params,reason] of [[{},null],[{closed:true},/infeasible/],[{unwilling:true},/unwilling/],[{actor:"shiori"},/本轮许可/]] as const){
    const f=fixture(params),before=f.e.snapshot();
    const windows=previewOfferWindows(f.town.restore,f.bound);
    const preview=()=>f.preview(draft(acceptance,"accept"));
    if(reason){
      assert.deepEqual(windows,[]);
      assert.throws(preview,reason);
    }else{
      const {start,end}=preview().terms!;
      assert.deepEqual(windows,[{ref:"read",start,end}]);
    }
    assert.deepEqual(f.e.snapshot(),before);
    unchanged(f);
  }
});

test("正文交叉核对：拒绝冲突、未知与越权字段",()=>{
  const f=fixture();
  for(const [text,decision,check,reason] of [
    [negative,"accept",verdict(negative,"decline"),/semantic_conflict/],
    [acceptance,"none",verdict(acceptance,"accept"),/semantic_conflict/],
    [acceptance,"none",{...verdict(acceptance,"none"),verdict:"unknown"},/semantic_unknown/]
  ] as const){
    const preview=f.preview(draft(text,decision));
    assert.throws(()=>f.attempt(preview,check),reason);
  }
  assert.throws(()=>f.preview(draft(acceptance,"accept","shop")),/本轮许可/);
  const bad={...draft(acceptance,"accept"),intention:{decision:"accept",offerRef:"read",actor:"shiori"} as const};
  assert.throws(()=>f.preview(bad),/字段/);
  unchanged(f);
});

test("拒绝、待定、没有表态：可以说话，但不改排程",async()=>{
  for(const [words,decision] of [[negative,"decline"],["听着不错，可是我还没定。手头这页要先看完。","undecided"],
    ["那边窗户透进来的光倒是挺舒服的。","none"]] as const){
    const f=fixture(),line=draft(words,decision);
    const result=await f.attempt(f.preview(line),verdict(words,decision));
    assert.equal(result.status,"committed");
    const {reply,intentDelivery}=read(f);
    assert.deepEqual([reply?.text,intentDelivery],[words,{intention:line.intention,terms:null}]);
    assert.ok(sameJson(json(storyView(f.opened())),json(storyView(f.e))));
  }
});

test("即使把整句误标为邀约，也需要玩家自己的活动提议",async()=>{
  const unrelated=[
    "你能不能把手头那本书先合上歇一下眼睛？",
    "去学校图书馆把窗户关上吧。",
    "不要去学校图书馆看会儿书。",
    "不用为了我到学校图书馆读一会儿书。",
    "有人说你要去学校图书馆看会儿书。",
  ];
  for(const params of [{scope:"outside"},{actor:"shiori"},{original:"我来转述：你要去学校图书馆看会儿书。"},
    ...unrelated.map(original=>({original}))]){
    const f=fixture(params);
    assert.deepEqual(f.bound.offers,[]);
    assert.throws(()=>f.preview(draft(acceptance,"accept")),/本轮许可/);
    unchanged(f);
  }
  for(const original of ["有空去学校图书馆读一会儿书吗？","你想去图书馆坐坐的话，时间你自己挑。"]){
    assert.deepEqual(fixture({original}).bound.offers.map(o=>o.ref),["read"],original);
  }
  const f=fixture({original:"先歇歇眼睛吧。"}), words="眼睛有点酸。";
  const result=await f.attempt(f.preview(draft(words,"none")),screenedIntention);
  assert.equal(result.status,"committed");
  assert.equal(interactionView(f.opened()).turns["library-chat"]!.reply?.text,words);
});

test("写之前中断和写后未显示：重开以唯一已登记交易为准",async()=>{
  const f=fixture(),preview=f.preview(draft(acceptance,"accept"));
  const send=()=>f.attempt(preview,verdict(acceptance,"accept"));
  for(const stage of ["before","after"] as const){
    f.failure(stage);await assert.rejects(send(),stage==="before"?/disk quota/:/after commit before render/);
    if(stage==="before")unchanged(f);
    else assert.equal(interactionView(f.e).turns["library-chat"]?.reply,null);
  }
  const slot=storyView(f.opened()).active[preview.terms!.chain]?.slot;
  assert.deepEqual([slot?.commitment,read(f).reply?.text], [preview.terms!.fact,acceptance]);
  assert.deepEqual([(await send()).status,f.writes()],["replayed",1]);
});

test("预约之后闭馆：没有完成记录，旧话依然存在",async()=>{
  const {f,live,terms}=await reserve(),chain=storyView(live).active[terms.chain]!;
  sendLifeInput(live,{type:"environment",place:"library",closed:true});
  live.advanceVirtual(chain.deadline-live.nowMs+1);
  const {archive,facts}=storyView(live);
  assert.equal(archive[chain.id]?.status,"failed");
  const tags=facts.filter(row=>row.chain===chain.id).map(row=>row.tag);
  assert.ok(tags.includes("read-with-player-missed")&&!tags.includes("read-with-player-done"));
  const actions=live.historyBetween(chain.origin,live.nowMs,new Set(["life.action"]));
  assert.ok(actions.every(h=>{
    const action=h.payload as {origin?:string;phase?:string}|null;
    return action?.origin!==chain.id||action.phase!=="complete";
  }));
  const manual=f.town.restore(readManualSave(writeManualSave(live.snapshot())));
  assert.equal(interactionView(manual).turns["library-chat"]!.reply?.text,acceptance);
});
