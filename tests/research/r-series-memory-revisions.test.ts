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
import {knownBy} from "../../src/story/ledger.ts";

function appointment(revise=true){
  const {t,start}=parkScene(true,"same_wake",revise),e=start("accept");
  bindRecollectionBranch(e,parent);e.advanceVirtual(1);
  return {e,t};
}
test("同一毫秒更改地点：旧请求与本人原话不可变，新请求只引用一条更正",async()=>{
  const {e,t}=appointment();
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
  assert.equal(e.nowMs,earlier.at);
  const receipts=notes(e);
  assert.deepEqual(receipts.map(r=>r.actor).sort(),["chinatsu","rina"]);
  for(const r of receipts)assert.deepEqual([r.root,r.branch,r.change],[first.id,parent,"replacement"]);
  const history=view(t,e,earlier),now=view(t,e,scope(e,who));
  assert.deepEqual(history.resolve(oldM.ref),oldM);
  assert.deepEqual([history.retired(oldM.ref.memory),now.retired(oldM.ref.memory)],[false,true]);
  assert.ok(now.items.some(item=>item.ref.memory===oldM.ref.memory));
  const corrected=now.items.find(item=>item.appointment==="replacement")!;
  assert.match(corrected.text,/小镇公园.*后来本人收到通知.*河岸步道.*原约不再有效/);
  assert.deepEqual(corrected.roots,oldM.roots);
  const hits=now.rank(question,t.options.memory).filter(r=>r.source.roots.some(v=>v.id===first.id));
  assert.deepEqual(hits.map(h=>h.source.ref.memory),[corrected.ref.memory]);
  const late=ask(e,t,who,"after-change",question+"我想听你怎么记得的。");
  const trials=episode(e,"after-change");
  assert.deepEqual(trials.candidates.filter(c=>c.roots.includes("world/"+first.id)).map(c=>c.ref),[corrected.ref.memory]);
  const wire=fitRequest({defaults:{...mockSettings,inputBudget:64000}},late);
  assert.ok((wire.data.evidence as {text:string}[]).some(r=>r.text.includes("原约不再有效")));
  assert.match(wire.system,/把旧安排和后来获知的变化分开/);
  const s=interactionView(e);
  assert.deepEqual(s.memories[who]!.find(m=>m.ref===oldM.ref.memory),untouched);
  assert.equal(s.turns["before-change"]?.reply?.text,spoken);
  assert.deepEqual(packet(s,t.options,s.jobs["v-before-change"]!,e),request);
  const copy=t.restore(readManualSave(writeManualSave(e.snapshot(),origin())));
  assert.deepEqual([episode(copy,"after-change"),notes(copy)],[trials,receipts]);
});

test("本人拒绝不改旧约；收到改期后转述两次不等于给第三人改约",()=>{
  const {e,t}=appointment(),refuses=t.restore(e.snapshot());
  bindRecollectionBranch(refuses,child);change(refuses,"decline");
  assert.deepEqual(notes(refuses),[]);
  assert.ok(view(t,refuses,scope(refuses,"rina",child)).items.some(item=>item.appointment==="arranged"));
  change(e,"accept-river");
  const message=knownBy(storyView(e),"chinatsu",e.nowMs).find(o=>o.tag===socialTags.revised)!;
  for(const request of ["first","repeat"])sendStoryInput(e,{op:"tell",request,actor:"chinatsu",to:"shiori",observation:message.id});
  assert.equal(notes(e).length,2);
  const heard=view(t,e,scope(e,"shiori")).items.filter(row=>row.concepts.tag===socialTags.revised);
  assert.deepEqual(heard.map(item=>item.channel),["told"]);
  assert.ok(!heard[0]!.appointment&&!heard[0]!.text.includes("河岸步道"));
  const practice=view(t,e,{...scope(e,"chinatsu"),purpose:"practice"});
  assert.ok(!practice.items.some(x=>x.roots[0]?.id===booked(e).id));
  assert.deepEqual(t.restore(refuses.snapshot()).snapshot(),refuses.snapshot());
});

test("只有莉奈知道撤回：漏记或借用另一人通知均拒绝重开",()=>{
  const {e,t}=appointment();
  e.runBehavior("test.leave-before-meeting",null);
  e.advanceVirtual(0);
  assert.deepEqual(notes(e).map(x=>[x.actor,x.change]),[["rina","withdrawal"]]);
  assert.ok(view(t,e,scope(e,"rina")).items.some(x=>x.appointment==="withdrawal"&&x.text.includes("已撤回，原约不再有效")));
  const host=view(t,e,scope(e,"chinatsu"));
  assert.ok(host.items.some(x=>x.appointment==="arranged")&&!host.items.some(x=>x.appointment==="withdrawal"));
  const snap=e.snapshot();
  for(const mode of ["missing","wrong-actor"]){
    const journal=snap.journal.flatMap(h=>h.id!==memoryRevisionNote?[h]:mode==="missing"?[]:
      [{...h,payload:json({...h.payload as object,actor:"chinatsu"})}]);
    assert.throws(()=>t.restore({...snap,journal}),/记忆更正缺少对应的本人通知/);
  }
  bindRecollectionBranch(e,child);
  const reloaded=t.restore(e.snapshot());
  assert.equal(notes(reloaded)[0]?.branch,parent);
  assert.equal(view(t,reloaded,scope(reloaded,"rina",child)).items.find(x=>x.appointment==="withdrawal")?.ref.branch,child);
});

test("日结和反思各按本人通知生成；摘要不能重复计根，改约不能被写成履约",()=>{
  const {e,t}=appointment();
  change(e,"accept-river");
  const day=Math.floor(e.nowMs/DAY_MS);
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  const daily=(engine:SimulationEngine)=>{
    const s=interactionView(engine);
    return ["chinatsu","rina","lead","shiori"].map(actor=>{
      const req=packet(s,t.options,s.jobs["d-"+actor+"-"+day]!,engine);
      const changed=(req.data.evidence as {text:string}[]).some(row=>row.text.includes("原约不再有效"));
      assert.equal(changed,["chinatsu","rina"].includes(actor));
      assert.ok(req.data.rSeriesReflection);
      return req;
    });
  };
  const requests=daily(e),snapshots=()=>interactionView(e);
  const print="我记得改约的消息。那件事还要分清是约过，还是大家已经做到。";
  const key=`d-rina-${day}`, job={timeline:snapshots().timeline,id:key,task:"daily"};
  const refForDiary=snapshots().pages[key]!.frame.memoryRevisionRefs?.[0]!;
  command(e,WORK,{...job,op:"claim",attempt:0,refs:[refForDiary]});
  const summary={text:"这两次通知说的是同一个约定。",refs:[refForDiary]};
  command(e,WORK,{...job,op:"result",attempt:1,value:{diary:print,refs:[refForDiary],summaries:[summary]},mode:"mock"});
  const copy=t.restore(readManualSave(writeManualSave(e.snapshot(),origin())));
  copy.advanceVirtual(DAY_MS);
  const result=interactionView(copy).pages[key]?.result;
  assert.deepEqual([result?.diary,result?.summaries],[print,[summary]]);
  const replay=view(t,copy,scope(copy,"rina")),root=booked(copy).id;
  const ranked=replay.rank("小镇公园河岸步道约定闲聊",t.options.memory);
  assert.equal(ranked.filter(p=>p.source.roots.some(r=>r.id===root)).length,1);
  assert.ok(!replay.items.some(p=>p.channel==="derived"&&p.roots.some(r=>r.id===root)));
  assert.deepEqual(daily(copy),requests);
  const tampered=copy.snapshot(), state=interactionView(copy);
  const cut=state.pages[key]!.frame;
  const ref=cut.memoryRevisionRefs?.[0]!;
  cut.evidence.find(row=>row.ref===ref)!.text="我在旧地点履约了。";
  tampered.world.attributes[STATE]=json(state);
  assert.throws(()=>t.restore(tampered),/证据跨日、跨角色或被替换/u);
});

test("有无更正的同刻对照：评估、唤醒、行动与随机数原样保留",()=>{
  const run=(enabled:boolean)=>{
    const {e}=appointment(enabled);
    change(e,"accept-river");e.advanceVirtual(70*MINUTE);
    assert.equal(notes(e).length,enabled?2:0);
    const effects=new Set(["life.wake","life.decide","life.action","life.decision","story.fact",assessedEvent]);
    return {history:e.historyBetween(0,e.nowMs,effects),random:e.snapshot().world.random,story:storyView(e)};
  };
  assert.deepEqual(run(true),run(false));
});
