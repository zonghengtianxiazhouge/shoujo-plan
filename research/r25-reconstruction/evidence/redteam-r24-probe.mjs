import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Node 24: node redteam-r24-probe.mjs /path/to/fixed/shoujo-plan
if (!process.argv[2]) throw new Error("Pass the fixed R2.4 source checkout as the first argument.");
const checkout = resolve(process.argv[2]);
const sourceCommit = "41af5dff9558e315ccf82d450450a642a427abba";
const blobs = {
  "src/model/r24-context.ts": "0e44a0b585dbce4cada9473d310c51927fba02bd",
  "src/interaction/relationship.ts": "01a87ab781308d839060766c00ba863c3eb39404",
  "src/model/persona-expression.ts": "dc2292b73c951a173d119f8ca2fbc1d2d80e6ebb",
  "src/core/clock.ts": "83175f621f3c6277f7459ecaab1bcec220bee22f",
  "src/life/types.ts": "16f975a4a7fc30bfe7425790d55ba32a879d546d",
};
for (const [file, expected] of Object.entries(blobs)) {
  const bytes = readFileSync(join(checkout, file));
  const got = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  assert.equal(got, expected, file);
}
const load = (file) => import(pathToFileURL(join(checkout, file)).href);
const [{ r24Context }, { confideTopic, recentConfidence }] = await Promise.all([
  load("src/model/r24-context.ts"),
  load("src/interaction/relationship.ts"),
]);

// These minimal synthetic records exercise projection and eligibility only.
function turn(id, input, scope, text, at) {
  return {
    id, actor: "mio", input, at, choice: null,
    receipt: input === null ? null : { at, scope },
    reply: text ? { text, at: at + 30, refs: [] } : null,
  };
}
const history = [
  turn("a", "你替我把这页写完。", "outside", "我不帮你写。", 1000),
  turn("b", "我先把正文写完。你帮我校字。", {
    personal: ["我先把正文写完。"], outside: ["你帮我校字。"],
  }, "你写吧。", 2000),
  turn("c", null, null, "说起来……", 3000),
  turn("d", "刚才是谁先开的口？", "personal", null, 4000),
];
const turns = Object.fromEntries(history.map((row) => [row.id, row]));
const recent = r24Context({ evidence: [] }, {
  state: { turns, memories: { mio: [] } }, job: { owner: "d", created: 4000 },
}).recent;
assert.equal(recent[0].source, "澪发起");
assert.equal(recent[0].player, "");
assert.equal(recent[1].player, "我先把正文写完。");
assert.equal(recent[2].source, "澪发起");

const variants = ["这个我不想说。", "这个我暂时不想说。", "我想找你说句话。"];
const eligibility = variants.map((text) => {
  const confide = { id: "x", actor: "mio", input: null, topic: confideTopic, reply: { text, at: 100 } };
  const state = { turns: { x: confide }, memories: { mio: [{ source: "reply", original: "x", at: 100 }] } };
  return { text, matchedTurn: recentConfidence(state, "mio", 101, 30) ?? null };
});
assert.deepEqual(eligibility.map((row) => row.matchedTurn), [null, "x", "x"]);
const report = {
  sourceCommit, checkedFileBlobs: blobs, node: process.version,
  level: "Two direct-function probes with author-constructed inputs; no browser, engine transaction, or relationship settlement.",
  realModelCalls: 0,
  historyProjection: { inputs: history, output: recent },
  confidenceEligibility: { confideTopic, actor: "mio", replyAt: 100, checkedAt: 101, windowMinutes: 30, output: eligibility },
};
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
