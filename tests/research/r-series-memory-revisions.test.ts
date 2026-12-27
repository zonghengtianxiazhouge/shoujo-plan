import assert from "node:assert/strict";
import test from "node:test";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { MINUTE } from "../../src/life/types.ts";
import { json } from "../../src/core/json.ts";
import { bindIntention, commitIntention, previewIntention } from "../../src/adapters/r-series-intention.ts";
import type { MemoryScope } from "../../src/interaction/memory-sources.ts";
import { assessedEvent } from "../../src/interaction/lived-appraisal.ts";
import { memorySources } from "../../src/interaction/memory-sources.ts";
import { memoryRevisionNote } from "../../src/interaction/memory-revisions.ts";
import type { MemoryRevision } from "../../src/interaction/memory-revisions.ts";
import { bindRecollectionBranch, readRecallEpisodes, recallNote } from "../../src/interaction/recollection.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../../src/interaction/state.ts";
import { packet } from "../../src/interaction/work.ts";
import { fitRequest, mockSettings } from "../../src/model/tasks.ts";
import { socialTags } from "../../src/r3/local-social.ts";
import { readManualSave, writeManualSave, writeRuntimeCache } from "../../src/storage/schemas.ts";
import { sendStoryInput, storyView } from "../../src/story/runtime.ts";
import { parkScene, townFixture } from "../fixtures/r3-social-scene.ts";

const parent="life-00000000000000000000000000000061", child="life-00000000000000000000000000000062";
const origin=(id=parent,at=0)=>({id,parent:id===parent?null:parent,forkAt:id===parent?null:at});
type Town=ReturnType<typeof townFixture>;
const notes=(e:SimulationEngine)=>e.historyBetween(0,e.nowMs,new Set([memoryRevisionNote])).map(r=>r.payload as MemoryRevision);
const booked=(e:SimulationEngine)=>storyView(e).facts.find(f=>f.tag===socialTags.arranged)!;
const scope=(e:SimulationEngine,actor:string,branch=parent):MemoryScope=>({branch,actor,at:e.nowMs,
  observationCursor:storyView(e).nextObservation,memoryCursor:interactionView(e).memories[actor]!.length,purpose:"dialogue"});
const view=(t:Town,e:SimulationEngine,query:MemoryScope)=>memorySources({snapshot:e.snapshot(),timeline:origin(query.branch,query.at)},
  query,t.config.life,t.options);
const change=(e:SimulationEngine,kind:"accept-river"|"decline"|"busy")=>{
  e.runBehavior("test.new-run-after-booking",kind);e.advanceVirtual(0);
};
function ask(e:SimulationEngine,t:Town,actor:string,id:string,input:string) {
  command(e,BEGIN,{id,actor,input,choice:null});
  const timeline=interactionView(e).timeline, job={id:"u-"+id,timeline,task:"understand"};
  command(e,WORK,{...job,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...job,op:"result",attempt:1,mode:"mock",
    value:{scope:"personal",items:[{kind:"ask",quote:input}],social:{signals:[],links:[]}}});
  const s=interactionView(e);
  return packet(s,t.options,s.jobs["v-"+id]!,e);
}
const episode=(e:SimulationEngine,id:string)=>readRecallEpisodes(e.historyBetween(0,e.nowMs,new Set([recallNote])))
  .find(row=>row.kind==="conversation"&&row.key===id)!;
async function deliver(e:SimulationEngine,t:Town,id:string,say:string) {
  const timeline=interactionView(e).timeline;
  command(e,WORK,{id:"v-"+id,task:"express",timeline,op:"claim",attempt:0,refs:[]});
  const before=e.snapshot();
  let checkpoint=writeRuntimeCache({snapshot:before,timeline:origin(),checkpointWallMs:0});
  const store={read:()=>checkpoint,readAuthority:async()=>checkpoint,async compareAndWrite(expected:string|null,next:string){
    assert.equal(checkpoint,expected);checkpoint=next;
  }};
  const bound=bindIntention(store,e,t.config.life,t.options,id,1);
  const p=previewIntention(t.restore,bound,{say,refs:[],intention:{decision:"none",offerRef:null}});
  const result=await commitIntention(store,t.restore,bound,p,{verdict:"match",decision:"none",offerRef:null,quote:null,reason:null},"mock",0);
  assert.equal(result.status,"committed");
  if(result.status==="committed")e.installPersistedContinuation(before,result.engine);
}

test("同毫秒追加更正不回写旧请求，新通知只以一条有出处的记忆进新对白",async()=>{
  const {t,start}=parkScene(true,"same_wake"), e=start("accept");
  bindRecollectionBranch(e,parent);
  e.advanceVirtual(1);
  const first=booked(e), who="chinatsu";
  const question="你和莉奈在小镇公园约好闲聊，后来是改到河岸步道了吗？";
  const request=ask(e,t,who,"before-change",question);
  const earlier=scope(e,who);
  const oldM=view(t,e,earlier).items.find(item=>item.appointment==="arranged"&&item.roots[0]?.id===first.id)!;
  const untouched=interactionView(e).memories[who]!.find(m=>m.ref===oldM.ref.memory)!;
  const spoken="我记得当时约在小镇公园。";
  assert.match(oldM.text,/小镇公园.*不是已完成的事/u);
  assert.ok(!(request.data.evidence as {text:string}[]).some(row=>row.text.includes("河岸步道")));
  await deliver(e,t,"before-change",spoken);

  change(e,"accept-river");
  assert.equal(e.nowMs,earlier.at,"新通知和旧请求特意在同一个虚拟毫秒");
  const receipts=notes(e);
  assert.deepEqual(receipts.map(n=>n.actor).sort(),["chinatsu","rina"]);
  assert.ok(receipts.every(r=>r.root===first.id&&r.branch===parent&&r.change==="replacement"));
  const history=view(t,e,earlier);
  assert.deepEqual(history.resolve(oldM.ref),oldM);
  assert.equal(history.retired(oldM.ref.memory),false);
  const now=view(t,e,scope(e,who)), corrected=now.items.find(x=>x.appointment==="replacement")!;
  assert.ok(now.items.some(x=>x.ref.memory===oldM.ref.memory));
  assert.equal(now.retired(oldM.ref.memory),true);
  assert.match(corrected.text,/小镇公园.*后来本人收到通知.*河岸步道.*原约不再有效/u);
  assert.deepEqual(corrected.roots,oldM.roots);
  assert.deepEqual(now.rank(question,t.options.memory).filter(x=>x.source.roots.some(r=>r.id===first.id))
    .map(x=>x.source.ref.memory),[corrected.ref.memory]);
  assert.deepEqual(interactionView(e).memories[who]!.find(m=>m.ref===oldM.ref.memory),untouched);
  const late=ask(e,t,who,"after-change",question+"我想听你怎么记得的。");
  const trials=episode(e,"after-change");
  assert.ok(trials.candidates.some(c=>c.ref===corrected.ref.memory));
  assert.equal(trials.candidates.filter(c=>c.roots.includes("world/"+first.id)).length,1);
  const wire=fitRequest({defaults:{...mockSettings,inputBudget:64000}},late);
  assert.ok((wire.data.evidence as {text:string}[]).some(x=>x.text.includes("原约不再有效")),JSON.stringify(trials));
  const s=interactionView(e);
  assert.equal(s.turns["before-change"]?.reply?.text,spoken);
  assert.deepEqual(packet(s,t.options,s.jobs["v-before-change"]!,e),request);
  assert.match(wire.system,/把旧安排和后来获知的变化分开/u);
  const future=t.restore(readManualSave(writeManualSave(e.snapshot(),origin())));
  assert.deepEqual(episode(future,"after-change"),trials);
  assert.deepEqual(notes(future),receipts);
});

test("未收到撤回的人不补记；分叉、转述、拒绝和读档不能生成另一份更正",()=>{
  const {t,start}=parkScene(true,"same_wake"), e=start("accept");
  bindRecollectionBranch(e,parent);
  e.advanceVirtual(1);
  const before=e.snapshot();
  const refuses=t.restore(before), moved=t.restore(before);
  bindRecollectionBranch(refuses,child);
  change(refuses,"decline");
  assert.equal(notes(refuses).length,0);
  assert.ok(view(t,refuses,scope(refuses,"rina",child)).items.some(x=>x.appointment==="arranged"));
  change(moved,"accept-river");
  const corrected=storyView(moved).observations.find(o=>o.observer==="chinatsu"&&o.tag===socialTags.revised)!;
  const local=storyView(moved).observations.filter(o=>o.observer==="chinatsu").findIndex(o=>o.id===corrected.id);
  for(let i=0;i<2;i++)sendStoryInput(moved,{op:"tell",request:"recount-"+i,actor:"chinatsu",to:"shiori",observation:"k-"+local});
  assert.equal(notes(moved).length,2);
  const other=view(t,moved,scope(moved,"shiori"));
  assert.equal(other.items.filter(row=>row.concepts.tag===socialTags.revised).length,1);
  const relayed=other.items.find(row=>row.concepts.tag===socialTags.revised)!;
  assert.equal(relayed.channel,"told");
  assert.ok(!relayed.appointment&&!relayed.text.includes("河岸步道"));
  assert.ok(!view(t,moved,{...scope(moved,"chinatsu"),purpose:"practice"}).items.some(x=>x.roots[0]?.id===booked(moved).id));

  e.runBehavior("test.leave-before-meeting",null);
  e.advanceVirtual(0);
  assert.deepEqual(notes(e).map(x=>[x.actor,x.change]),[["rina","withdrawal"]]);
  assert.ok(view(t,e,scope(e,"rina")).items.some(x=>x.appointment==="withdrawal"&&x.text.includes("已撤回，原约不再有效")));
  const host=view(t,e,scope(e,"chinatsu"));
  assert.ok(host.items.some(x=>x.appointment==="arranged")&&!host.items.some(x=>x.appointment==="withdrawal"));
  const snap=e.snapshot(), without={...snap,journal:snap.journal.filter(h=>h.id!==memoryRevisionNote)};
  assert.throws(()=>t.restore(without),/记忆更正缺少对应的本人通知/u);
  const forged={...snap,journal:snap.journal.map(h=>h.id===memoryRevisionNote?
    {...h,payload:json({...h.payload as object,actor:"chinatsu"})}:h)};
  assert.throws(()=>t.restore(forged),/记忆更正缺少对应的本人通知/u);
  bindRecollectionBranch(e,child);
  const reloaded=t.restore(e.snapshot());
  assert.equal(notes(reloaded)[0]?.branch,parent);
  assert.equal(view(t,reloaded,scope(reloaded,"rina",child)).items.find(x=>x.appointment==="withdrawal")?.ref.branch,child);
  assert.deepEqual(t.restore(refuses.snapshot()).snapshot(),refuses.snapshot());
});

test("日记与反思使用本人收到的同一条新安排，不把原约写成今天履约",()=>{
  const {t,start}=parkScene(true,"same_wake"), e=start("accept");
  bindRecollectionBranch(e,parent);
  e.advanceVirtual(1);
  change(e,"accept-river");
  const day=Math.floor(e.nowMs/DAY_MS);
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  const snapshots=()=>interactionView(e);
  const requests=["chinatsu","rina","lead","shiori"].map(actor=>{
    const s=snapshots(), job=s.jobs[`d-${actor}-${day}`]!, req=packet(s,t.options,job,e);
    const text=(req.data.evidence as {text:string}[]).map(row=>row.text).join("\n");
    assert.equal(text.includes("原约不再有效"),actor==="chinatsu"||actor==="rina");
    assert.ok(req.data.rSeriesReflection);
    return req;
  });
  const print="我记得改约的消息。那件事还要分清是约过，还是大家已经做到。";
  const key=`d-rina-${day}`, job={timeline:snapshots().timeline,id:key,task:"daily"};
  const refForDiary=snapshots().pages[key]!.frame.memoryRevisionRefs?.[0]!;
  command(e,WORK,{...job,op:"claim",attempt:0,refs:[refForDiary]});
  const summary={text:"这两次通知说的是同一个约定。",refs:[refForDiary]};
  command(e,WORK,{...job,op:"result",attempt:1,value:{diary:print,refs:[refForDiary],summaries:[summary]},mode:"mock"});
  const copy=t.restore(readManualSave(writeManualSave(e.snapshot(),origin())));
  copy.advanceVirtual(DAY_MS);
  const s=interactionView(copy);
  assert.equal(s.pages[key]?.result?.diary,print);
  assert.deepEqual(s.pages[key]?.result?.summaries,[summary]);
  const root=booked(copy).id;
  const replay=view(t,copy,scope(copy,"rina"));
  assert.equal(replay.rank("小镇公园河岸步道约定闲聊",t.options.memory).filter(p=>p.source.roots.some(r=>r.id===root)).length,1);
  assert.ok(!replay.items.some(p=>p.channel==="derived"&&p.roots.some(r=>r.id===root)));
  assert.deepEqual(["chinatsu","rina","lead","shiori"].map(actor=>
    packet(s,t.options,s.jobs[`d-${actor}-${day}`]!,copy)),requests);
  const tampered=copy.snapshot(), state=interactionView(copy);
  const cut=state.pages[key]!.frame;
  const ref=cut.memoryRevisionRefs?.[0]!;
  cut.evidence.find(row=>row.ref===ref)!.text="我在旧地点履约了。";
  tampered.world.attributes[STATE]=json(state);
  assert.throws(()=>t.restore(tampered),/证据跨日、跨角色或被替换/u);
});

test("同一次唤醒只更新本人所知，不重演评估、世界行动或额外消耗随机数",()=>{
  const old=parkScene(true,"same_wake",false), revised=parkScene(true,"same_wake");
  const a=old.start("accept"), b=revised.start("accept");
  for(const e of [a,b]){
    bindRecollectionBranch(e,parent);
    e.advanceVirtual(1);
    change(e,"accept-river");
    e.advanceVirtual(70*MINUTE);
  }
  const effects=new Set(["life.wake","life.decide","life.action","life.decision","story.fact",assessedEvent]);
  assert.deepEqual(a.historyBetween(0,a.nowMs,effects),b.historyBetween(0,b.nowMs,effects));
  assert.deepEqual(a.snapshot().world.random,b.snapshot().world.random);
  assert.deepEqual(storyView(a),storyView(b));
  assert.equal(notes(a).length,0);
  assert.equal(notes(b).length,2);
});
