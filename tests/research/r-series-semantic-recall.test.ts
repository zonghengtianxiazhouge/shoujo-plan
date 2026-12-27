import assert from "node:assert/strict";
import { test } from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import type { SemanticTrialPort } from "../../src/adapters/semantic-recall.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { BEGIN,interactionView } from "../../src/interaction/state.ts";
import { bindRecollectionBranch,readRecallEpisodes,recallNote } from "../../src/interaction/recollection.ts";
import { command } from "../../src/interaction/runtime.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact } from "../../src/story/runtime.ts";

const branch="life-00000000000000000000000000000261", target="深蓝色弹性箍", withheld="海角四一九";
const question="支架上的圆圈是什么颜色？";
function fixture() {
  const recent={recentTurns:30};
  const t=officialTown({rSeriesContext:recent,rSeriesPersona:true,rSeriesRecall:"active",
    rSeriesRecallDomains:true,rSeriesRecallSemantic:true,rSeriesLife:localLifeMechanisms});
  const rows=[
    ["test.foil-1","放在书架旁的厚圆圈现在不用。","lead"],
    ["test.foil-2","支架放在楼梯转角，需要挪位置。","lead"],
    ["test.target","给细杆套上了"+target+"。","lead"],
    ["test.private","莉奈亲自编号了"+withheld+"。","rina"],
    ["test.late","临时搬进了一张灰木凳。","lead"],
  ];
  for(const [tag,text] of rows)t.options.claims[tag!]=text!;
  t.registry.registerBehavior({id:"test.semantic-fixture",run(ctx,raw){
    const [, ,actor]=rows.find(([tag])=>tag===raw)!;
    publishWorldFact(ctx,t.config.life,{tag:String(raw),actors:[actor!],place:"library",importance:3,data:null,
      observations:[{actor:actor!,tag:String(raw),channel:"experienced"}]},(c,s,first)=>t.bridge.observed(c,t.config.life,s,first));
  }});
  const e=t.start(19);
  e.advanceVirtual(60*60_000);
  bindRecollectionBranch(e,branch);
  for(const [tag] of rows.slice(0,4))e.runBehavior("test.semantic-fixture",tag!);
  async function talk(rank:SemanticTrialPort["rank"],value:unknown={items:[],scope:"past"}) {
    const sent:{ref:string;text:string}[][]=[];
    const runner=new InteractionRunner(e,t.options,{defaults:{...mockSettings,inputBudget:64_000}},{mock:{async respond(r){
      if(r.task==="understand")return {text:JSON.stringify(value)};
      sent.push(r.data.evidence as {ref:string;text:string}[]);
      return {text:'{"say":"嗯，我只记得自己能说清的部分。","refs":[]}'};
    }}},1,{contact:false,accepts:j=>j.owner==="q-local"},undefined,{life:t.config.life,rank});
    try {
      command(e,BEGIN,{id:"q-local",actor:"lead",input:question,choice:null});
      await runner.run();
    } finally {runner.close();}
    return {episode:readRecallEpisodes(e.snapshot().journal).find(x=>x.key==="q-local")!,sent};
  }
  return {t,e,talk,recent};
}

test("a local semantic proposal may fill only one slot from the actor's legal pool; actual recall and reopen stay with the engine",async()=>{
  const {t,e,talk,recent}=fixture();
  let targetRef="";
  const {episode,sent}=await talk(async pool=>{
    assert.equal(pool.cue,question);
    assert.ok(!JSON.stringify(pool).includes(withheld));
    targetRef=pool.entries.find(x=>x.text.includes(target))!.ref;
    return [{ref:targetRef,cosine:.97}];
  });
  const used=episode.semantic;
  assert.equal(used?.status,"selected");
  if(used?.status!=="selected")return assert.fail("no semantic candidate");
  assert.ok(used.position<=2);
  assert.equal(episode.candidates[used.position]!.ref,targetRef);
  assert.equal(episode.candidates[used.position]!.relevance,.97);
  const candidate=episode.attempts.find(a=>a.ref===targetRef);
  assert.ok(candidate);
  assert.equal(episode.selected.some(x=>x.ref===targetRef),candidate.draw<candidate.chance);
  assert.equal(sent[0]!.some(r=>r.ref===targetRef),candidate.draw<candidate.chance);
  assert.equal(interactionView(e).turns["q-local"]?.reply?.text,"嗯，我只记得自己能说清的部分。");
  recent.recentTurns=100;
  const manual=readManualRecord(writeManualSave(e.snapshot(),{id:branch,parent:null,forkAt:null}));
  const copy=t.restore(manual.snapshot);
  assert.equal(copy.nowMs,e.nowMs);
  assert.deepEqual(readRecallEpisodes(copy.snapshot().journal),readRecallEpisodes(e.snapshot().journal));
  const altered=structuredClone(manual.snapshot);
  const note=altered.journal.find(r=>r.id===recallNote&&(r.payload as {key?:string}).key==="q-local")!;
  (note.payload as {semantic:{input:string}}).semantic.input="0123456789abcdef";
  assert.throws(()=>t.restore(altered),/本人机会、原始依据或强化回执/u);
});

test("a different legal pool while the encoder runs cannot attach the old proposal, and outside speech is not encoded",async()=>{
  const {e,talk}=fixture();
  let picked="";
  const {episode}=await talk(async pool=>{
    picked=pool.entries.find(x=>x.text.includes(target))!.ref;
    e.runBehavior("test.semantic-fixture","test.late");
    return [{ref:picked,cosine:.98}];
  });
  assert.deepEqual(episode.semantic,{status:"pool_changed"});
  assert.ok(episode.candidates.every(c=>c.ref!==picked));
  const denied=fixture();
  let calls=0;
  await denied.talk(async()=>{calls++;return [];},{items:[],scope:"outside"});
  assert.equal(calls,0);
});
