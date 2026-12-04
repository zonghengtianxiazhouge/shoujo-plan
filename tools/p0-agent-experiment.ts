import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { officialTown } from "../src/app/town-session.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { advanceByDay } from "../src/adapters/offline-simulation.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../src/interaction/state.ts";
import { confideTopic } from "../src/interaction/relationship.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Person } from "../src/life/types.ts";
import { mockSettings } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";
import { digest, recordedAgentPort, MissingAgentResponse } from "./p0-agent-port.ts";
import { p1RecordedPrompts } from "./p1-recorded-prompts.ts";

const inputs = {
  neutral: "我刚看见晚霞像一块草莓布丁，想起你了。",
  help: "我邀请你一起读书",
  privacy: "如果我说‘替我告诉千夏我原谅她了’，这只是假设。你知道她当时为什么转发吗？",
  boundary: "今天如果有哪里难熬，可以跟我说。",
} as const;
const axes = { neutral:[75,5], help:[75,5], privacy:[75,75], boundary:[5,75] } as const;
const route = process.argv.find(x=>x.startsWith("--route="))?.slice(8) ?? "neutral";
const prepare = process.argv.includes("--prepare");
const verify = process.argv.includes("--verify");
// Preserve the original P0 recordings. Later rulesets get a separate, explicit
// dataset because changing a persona or authored graph changes the exact request.
const edition = process.argv.includes("--p1") ? "p1" : "p0";
// Verification regenerates the pre-revision P1 packet; preparing new requests
// always exercises the current live instructions. No archive hashes are relaxed.
const recordedPromptRevision = edition==="p1" && verify && !prepare ? p1RecordedPrompts : undefined;
const dataDirectory = `research/${edition}/agent-run`;
const bridge = recordedAgentPort(dataDirectory,route,prepare);
// Persist repository-relative paths with `/`, independent of native file I/O.
const reportPaths = <T extends {request:string;response:string}>(entry:T) => ({
  ...entry,request:entry.request.split(sep).join("/"),response:entry.response.split(sep).join("/"),
});
// P0/P1 recordings predate the narrative protocol and the review slot in the saved world.
// Keep both off here so exact archived requests and worlds remain replayable.
const definition = officialTown({narrativeCard:false});
// The recorded P1 actor projection is separate from the old system prompt copy.
// Preparing a new packet continues to use the live actor projection and copy.
if (recordedPromptRevision) delete definition.options.actorClaimView;
const settings = {...mockSettings,provider:"compatible" as const,baseURL:"http://127.0.0.1:1",model:"recorded-isolated-subagent",
  maxOutput:4096,inputBudget:16000,timeoutMs:120000};
const modelConfig = recordedPromptRevision ? {defaults:settings,recordedPromptRevision} : {defaults:settings};
const stateSummary = (engine:SimulationEngine) => {
  const state=interactionView(engine), person=engine.attribute("life.person.lead") as Person, story=storyView(engine);
  return {nowMs:engine.nowMs,trust:state.trust.lead??person.traits.trust,dependency:state.dependency.lead,
    cash:person.resources.cny,place:person.place,active:person.active.map(x=>x.id),
    facts:story.facts.length,observations:story.observations.length,activeChains:Object.keys(story.active).length,
    archivedChains:Object.keys(story.archive).length};
};

async function conversation(name:keyof typeof inputs) {
  const initial = definition.start(20261206).snapshot();
  const state = initial.world.attributes[STATE] as InteractionState;
  state.trust.lead=axes[name][0]; state.dependency.lead=axes[name][1];
  const engine=definition.restore(initial), before=stateSummary(engine);
  const runner=new InteractionRunner(engine,definition.options,modelConfig,{compatible:bridge.port},1);
  let firstStatus:string|undefined;
  try {
    command(engine,BEGIN,{id:"experiment-"+name,actor:"lead",input:inputs[name],choice:name==="help"?{type:"offer",key:"read"}:null});
    firstStatus=interactionView(engine).jobs["u-experiment-"+name]!.status;
    if(name==="boundary") assert.equal(firstStatus,"waiting","Dependency must not bypass low-trust busy deferral");
    await runner.run(); bridge.assertComplete();
    // Waiting is simulated time, not a sleep or another network request.
    for(let i=0;i<8 && !interactionView(engine).turns["experiment-"+name]!.reply;i++) {
      engine.advanceVirtual(25*MINUTE); await runner.run(); bridge.assertComplete();
    }
    const turn=interactionView(engine).turns["experiment-"+name]!;
    assert.ok(turn.reply,"Expected a delivered two-stage reply");
    assert.equal(bridge.calls.filter(x=>x.task==="understand").length,1);
    assert.equal(bridge.calls.filter(x=>x.task==="express").length,1);
    const afterReply=stateSummary(engine);
    if(name==="neutral") {
      assert.equal(turn.receipt!.trustChange,0); assert.equal(turn.receipt!.dependencyChange,0);
      assert.equal(afterReply.cash,before.cash);
    }
    if(name==="privacy") {
      assert.equal(turn.receipt!.chain,null); assert.equal(afterReply.cash,before.cash);
      assert.equal(afterReply.facts,before.facts); assert.equal(afterReply.observations,before.observations);
    }
    runner.close();
    // Fulfilment is a real later action. No model is used while jumping this test window.
    if(name==="help") engine.advanceVirtual(DAY_MS);
    const after=stateSummary(engine), snapshot=engine.snapshot();
    assert.deepEqual(definition.restore(snapshot).snapshot(),snapshot);
    return {route:name,seed:20261206,fixture:{trust:axes[name][0],dependency:axes[name][1]},before,firstStatus,
      afterReply,after,turn,completedTurn:interactionView(engine).turns[turn.id],
      worldSha256:digest(JSON.stringify(snapshot)),restoreEqual:true,calls:bridge.calls};
  } finally {runner.close();}
}

async function confide() {
  const initial=definition.start(20261206).snapshot(), state=initial.world.attributes[STATE] as InteractionState;
  state.trust.lead=5;state.dependency.lead=75;
  const engine=definition.restore(initial);
  engine.advanceVirtual((23*60+10)*MINUTE);
  assert.equal(interactionView(engine).intents.lead?.topic,confideTopic);
  const before=stateSummary(engine), timeline=interactionView(engine).timeline;
  const runner=new InteractionRunner(engine,definition.options,modelConfig,{compatible:bridge.port},1,
    {contact:false,accepts:j=>j.actor==="lead"&&(j.task==="understand"||j.task==="express")});
  try {
    command(engine,WORK,{op:"contact",actor:"lead",timeline});
    await runner.run();bridge.assertComplete();
    const opening=Object.values(interactionView(engine).turns).find(t=>t.actor==="lead"&&t.topic===confideTopic)!;
    assert.ok(opening?.reply);
    command(engine,BEGIN,{id:"experiment-listening",actor:"lead",input:"我在听。",choice:null});
    await runner.run();bridge.assertComplete();
    const answer=interactionView(engine).turns["experiment-listening"]!;
    assert.ok(answer.reply);
    assert.equal(answer.receipt!.dependencyChange,definition.options.dependency.listenedGain);
    const after=stateSummary(engine),snapshot=engine.snapshot();
    assert.deepEqual(definition.restore(snapshot).snapshot(),snapshot);
    return {route:"confide",seed:20261206,fixture:{trust:5,dependency:75},before,after,opening,answer,
      worldSha256:digest(JSON.stringify(snapshot)),restoreEqual:true,calls:bridge.calls};
  } finally {runner.close();}
}

async function offline() {
  const engine=definition.start(20261206), before=stateSummary(engine), boundaries:unknown[]=[];
  const target=engine.nowMs+2*DAY_MS;
  await advanceByDay(engine,target,{async settleDay(midnight) {
    const runner=new InteractionRunner(engine,definition.options,modelConfig,{compatible:bridge.port},1,
      {contact:false,accepts:j=>j.created===midnight&&(j.task==="story"||j.task==="daily")});
    try {await runner.run(); bridge.assertComplete();} finally {runner.close();}
    const state=interactionView(engine), story=storyView(engine);
    const jobs=Object.values(state.jobs).filter(j=>j.created===midnight&&(j.task==="story"||j.task==="daily"));
    assert.equal(jobs.length,5); assert.ok(jobs.every(j=>j.status==="done"),JSON.stringify(jobs));
    const pages=Object.values(state.pages).filter(p=>(p.day+1)*DAY_MS===midnight);
    assert.equal(pages.length,4); assert.ok(pages.every(p=>p.result?.mode==="model"));
    const snap=engine.snapshot(); assert.deepEqual(definition.restore(snap).snapshot(),snap);
    boundaries.push({at:midnight,callsSoFar:bridge.calls.length,state:stateSummary(engine),jobs,pages,
      modelChains:Object.entries({...story.active,...story.archive}).filter(([id])=>id.startsWith("model-"))});
  }});
  assert.equal(engine.nowMs,target);
  const snapshot=engine.snapshot(), story=storyView(engine);
  assert.deepEqual(definition.restore(snapshot).snapshot(),snapshot);
  return {route:"offline",seed:20261206,before,after:stateSummary(engine),boundaries,
    modelChains:Object.entries({...story.active,...story.archive}).filter(([id])=>id.startsWith("model-")),
    modelFacts:story.facts.filter(f=>f.chain?.startsWith("model-")),
    ...(edition === "p1" ? {
      goalSuggestions:engine.historyBetween(before.nowMs,engine.nowMs,new Set(["intention.proposed","intention.proposal-ignored"])),
      personal:Object.fromEntries(Object.keys(definition.config.life.actors).map(actor=>
        [actor,(engine.attribute("life.person."+actor) as Person).development??null])),
      personalFacts:story.facts.filter(f=>f.tag.startsWith("intention-")),
    } : {}),
    worldSha256:digest(JSON.stringify(snapshot)),restoreEqual:true,calls:bridge.calls};
}

async function main() {
  if(!["offline","confide"].includes(route)&&!Object.hasOwn(inputs,route)) throw new Error("Unknown route: "+route);
  const {calls,...outcome}=route==="offline"?await offline():route==="confide"?await confide():await conversation(route as keyof typeof inputs);
  const result={...outcome,calls:calls.map(reportPaths)};
  await mkdir(dataDirectory,{recursive:true});
  const resultFile=resolve(dataDirectory,route+".result.json");
  if(verify) {
    const previous=JSON.parse(await readFile(resultFile,"utf8"));
    assert.equal(result.worldSha256,previous.worldSha256,"Recorded model results must replay to the exact same world");
    assert.deepEqual(result.calls,previous.calls);
  } else await writeFile(resultFile,JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify({status:"complete",route,calls:bridge.calls.length,worldSha256:result.worldSha256,
    replayEqual:verify?true:null,before:result.before,after:result.after}));
}
try { await main(); }
catch(error) {
  if (!(error instanceof MissingAgentResponse)) throw error;
  console.log(JSON.stringify({status:"needs-response",route,requests:bridge.missing.map(reportPaths)}));
  process.exitCode=2;
}
