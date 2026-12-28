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

for(const mode of ["same","pool-changed","outside"] as const)test("本地语义查找："+mode,async()=>{
  const {talk,e,t,recent}=fixture();
  const ranked:string[]=[];
  const {episode,sent}=await talk(async ({cue,entries})=>{
    assert.equal(cue,question);
    assert.ok(!JSON.stringify(entries).includes(withheld));
    const ref=entries.find(row=>row.text.includes(target))!.ref;
    ranked.push(ref);
    if(mode==="pool-changed")e.runBehavior("test.semantic-fixture","test.late");
    return [{ref,cosine:.97}];
  },{items:[],scope:mode==="outside"?"outside":"past"});
  if(mode==="outside"){assert.deepEqual(ranked,[]);return;}
  assert.equal(ranked.length,1);
  const [ref]=ranked;
  if(mode==="pool-changed"){
    assert.deepEqual(episode.semantic,{status:"pool_changed"});
    assert.ok(!episode.candidates.some(c=>c.ref===ref));
    return;
  }
  const semantic=episode.semantic;
  assert.ok(semantic?.status==="selected"&&semantic.position<=2);
  const candidate=episode.candidates[semantic.position]!;
  assert.deepEqual([candidate.ref,candidate.relevance],[ref,.97]);
  const attempts=episode.attempts.filter(a=>a.ref===ref);
  assert.equal(attempts.length,1);
  const {draw,chance}=attempts[0]!;
  for(const evidence of [episode.selected,sent[0]!])
    assert.equal(evidence.some(row=>row.ref===ref),draw<chance);
  assert.equal(interactionView(e).turns["q-local"]?.reply?.text,"嗯，我只记得自己能说清的部分。");
  recent.recentTurns=100;
  const {snapshot}=readManualRecord(writeManualSave(e.snapshot(),{id:branch,parent:null,forkAt:null}));
  const copy=t.restore(snapshot);
  assert.equal(copy.nowMs,e.nowMs);
  assert.deepEqual(readRecallEpisodes(copy.snapshot().journal),readRecallEpisodes(e.snapshot().journal));
  const corrupt=structuredClone(snapshot);
  for(const event of corrupt.journal){
    if(event.id!==recallNote)continue;
    const row=event.payload as {key?:string;semantic:{input:string}};
    if(row.key==="q-local")row.semantic.input="0123456789abcdef";
  }
  assert.throws(()=>t.restore(corrupt),/本人机会、原始依据或强化回执/);
});
