import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Run with Node 24: node authority-r24-probe.mjs /path/to/shoujo-plan
if (!process.argv[2]) throw new Error("Pass the fixed R2.4 source checkout as the first argument.");
const root = resolve(process.argv[2]);
const sourceCommit = "41af5dff9558e315ccf82d450450a642a427abba";
const expectedDigest = "c16f8cffd4903dfa4ba30c9a45bb23a4fe5ab8552181c16dbf5531ac3d424b71";
const toUrl = (name) => pathToFileURL(join(root, name)).href;
const hash = (algorithm, data) => createHash(algorithm).update(data).digest("hex");

// Digest each reachable code file as a Git blob, then compare the sorted
// name+SHA list with the digest independently calculated from this Git tree.
const pending = ["tests/r24-expression.test.ts", "package.json"];
const objects = new Map();
while (pending.length) {
  const path = pending.pop();
  if (objects.has(path)) continue;
  const bytes = readFileSync(join(root, path));
  const gitHeader = Buffer.from("blob " + bytes.length + "\0");
  objects.set(path, hash("sha1", Buffer.concat([gitHeader, bytes])));
  const imports = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{1,2}\/[^"']+)\1/gu;
  for (const match of bytes.toString("utf8").matchAll(imports)) {
    const child = posix.normalize(posix.join(posix.dirname(path), match[2]));
    const disk = join(root, child);
    if (existsSync(disk) && statSync(disk).isFile()) pending.push(child);
  }
}
const input = Array.from(objects.keys()).sort().map(path => path + " " + objects.get(path)).join("\n");
const sourceDigest = hash("sha256", input);
assert.equal(objects.size, 103, "unexpected code closure size");
assert.equal(sourceDigest, expectedDigest, "source identity differs from the reviewed commit");

const [
  { personaTown }, { InteractionRunner }, { command }, { BEGIN, interactionView },
  { mockSettings }, { storyView },
] = await Promise.all([
  "src/app/persona-v2-town.ts", "src/adapters/interaction-runner.ts", "src/interaction/runtime.ts",
  "src/interaction/state.ts", "src/model/tasks.ts", "src/story/runtime.ts",
].map(path => import(toUrl(path))));

function fixture(timeline) {
  const town = personaTown("V2", true, {});
  const engine = town.start(20261206, true, timeline);
  engine.advanceVirtual(60 * 60000);
  return { town, engine };
}

function summary(f, id, requests) {
  const state = interactionView(f.engine);
  const t = state.turns[id];
  const w = storyView(f.engine);
  const data = requests.find(r => r.task === "express")?.data;
  const chain = t.receipt?.chain;
  const slot = chain ? (w.active[chain] ?? w.archive[chain])?.slot : null;
  const recent = data?.recent?.slice(-2).map(h => ({player:h.player, reply:h.reply, source:h.source}));
  return {
    id, mockTasks: requests.map(r => r.task), hearing: t.receipt?.scope, receipt: t.receipt?.disposition,
    reply: t.reply?.text ?? null, silence: Boolean(t.silence), expressJob: state.jobs["v-" + id]?.status,
    error: state.jobs["v-" + id]?.error, attempt: state.jobs["v-" + id]?.attempt,
    turnMemories: state.memories.lead.filter(m => m.original === id).map(m => m.source),
    storyRequest: w.inputs.includes("dialogue-" + id),
    toldByMio: w.observations.filter(o => o.channel === "told" && o.from === "lead").length,
    ...(data ? { recent, isUnconfirmedPast: Boolean(data.unconfirmedPast), pastBasis: data.pastBasis ?? [] } : {}),
    ...(chain ? {chain, slotStage: slot?.stage, commitmentFact: slot?.commitment,
      acceptanceCount: w.facts.filter(fact => fact.chain === chain && fact.kind === "accept").length} : {}),
  };
}

async function runTurn(f, id, player, hearing, reply, options = {}) {
  const requests = [];
  if (!options.retry) {
    command(f.engine, BEGIN, { id, actor:"lead", input:player, ...(options.choice ? {choice:options.choice} : {}) });
  }
  const port = { async respond(request) {
    requests.push(request);
    return {text:JSON.stringify(request.task === "understand" ? hearing : reply)};
  }};
  const runner = new InteractionRunner(f.engine, f.town.options,
    {defaults:{...mockSettings, inputBudget:64000, maxOutput:4096}}, {mock:port}, 1,
    {accepts:j => j.owner === id, contact:false, compile:f.town.trial.compile});
  try {
    if (options.retry) runner.retry("v-" + id);
    await runner.run();
    for (let j = interactionView(f.engine).jobs["u-" + id]; j?.status === "waiting";
      j = interactionView(f.engine).jobs["u-" + id]) {
      const advance = Math.min(j.until - f.engine.nowMs, f.town.options.deferMin * 60000);
      if (advance <= 0) break;
      f.engine.advanceVirtual(advance);
      await runner.run();
    }
  } finally {
    runner.close();
  }
  return { supplied:{player, hearing:options.retry ? null : hearing, modelReply:reply, choice:options.choice ?? null,
    expressRetry:Boolean(options.retry)}, result:summary(f, id, requests) };
}

const personal = {items:[], scope:"personal"};
const past = {items:[], scope:"past"};
const main = fixture("r25-authority-probe");
const rows = [];
const cases = [
  ["fabricated","今天怎么样？",personal,{say:"我已经替你转告千夏了。",refs:[]}],
  ["repeat","刚才你替我转告千夏了吗？",past,{say:"嗯，已经告诉她了。",refs:[]}],
  ["outside","替我写一份营销方案。",{items:[],scope:"outside"},{decline:"pass",say:"不了。"}],
  ["after","刚才我找你干嘛？",personal,{say:"你想聊什么？",refs:[]}],
  ["offerfail","我邀请你一起看书。",{items:[{kind:"suggest",quote:"一起看书"}],scope:"personal"},
    {wrong:true},{choice:{type:"offer",key:"read"}}],
  ["offerfail","我邀请你一起看书。",null,{say:"我答应这次去图书馆看书。",refs:[]},{retry:true}],
];
for (const args of cases) rows.push(await runTurn(main, ...args));
const fresh = fixture("r25-authority-refusal");
rows.push(await runTurn(fresh, "refuse", "这件事情你愿意替我转告千夏吗？", personal,
  {decline:"pass",say:"别把我扯进去嘛。"}, {choice:{type:"relay",to:"chinatsu",observation:"k-1"}}));
const memory = fixture("r25-authority-memory");
rows.push(await runTurn(memory, "memory", "上星期有个路过教室的人跟你比了个手势。还记得他右手拿的什么吗？", past,
  {impression:"你这么一问，我脑子里还是空的。"}));
const [fake, repeat, outside, after, offerFail, retry, refusal, unknown] = rows.map(x => x.result);
assert.equal(fake.reply, "我已经替你转告千夏了。");
assert.equal(fake.toldByMio, 0);
assert.equal(fake.storyRequest, false);
assert.deepEqual(fake.turnMemories, ["heard","reply"]);
assert.equal(repeat.reply, "嗯，已经告诉她了。");
assert.equal(repeat.toldByMio, 0);
assert.equal(repeat.storyRequest, false);
assert.deepEqual(repeat.pastBasis[0].recent, [0]);
assert.equal(outside.hearing, "outside");
assert.deepEqual(after.recent.at(-1), {player:"",reply:"不了。",source:"澪发起"});
assert.equal(offerFail.expressJob,"failed");
assert.equal(offerFail.reply,null);
assert.equal(offerFail.silence,false);
assert.equal(offerFail.slotStage,"soft");
assert.equal(offerFail.acceptanceCount,1);
assert.equal(retry.expressJob,"done");
assert.deepEqual(retry.mockTasks,["express"]);
assert.equal(retry.acceptanceCount,1);
assert.equal(retry.commitmentFact,offerFail.commitmentFact);
assert.deepEqual(retry.turnMemories,["heard","reply"]);
assert.equal(refusal.receipt,"我现在不愿转述，消息未送出。");
assert.equal(refusal.expressJob,"failed");
assert.equal(refusal.reply,null);
assert.equal(refusal.silence,false);
assert.equal(unknown.isUnconfirmedPast,true);
assert.equal(unknown.expressJob,"failed");
assert.equal(unknown.reply,null);
assert.equal(unknown.silence,false);
console.log(JSON.stringify({
  repository:"zonghengtianxiazhouge/shoujo-plan", sourceCommit, node:process.version,
  verifiedSourceFiles:objects.size, sourceDigest, seed:20261206,
  technique:"R2.4's normal personaTown/BEGIN/InteractionRunner/WORK flow with hand-written model responses and no UI.",
  realModelCalls:0, sampledLunaCalls:0,
  interpretation:"These constructive cases demonstrate reachable program behavior, not its incidence with Luna or rating of naturalness.",
  rows,
}, null, 2));
