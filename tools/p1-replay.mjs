import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

// P1 changes authored graphs and actor profiles, so its real model recordings
// have their own exact request and result hashes. Original P0 bytes stay intact.
const routes = ["neutral", "help", "privacy", "boundary", "confide", "offline"];
const results = [];
for (const route of routes) {
  const output = execFileSync(process.execPath,
    ["tools/p0-agent-experiment.ts", "--p1", `--route=${route}`, "--verify"], { encoding: "utf8" });
  const result = JSON.parse(output.trim());
  assert.equal(result.replayEqual, true);
  results.push(result);
  console.log(`${route}: ${result.calls} recorded calls; exact P1 world replay passed`);
}
const manifest = JSON.parse(await readFile("research/p1/agent-run/manifest.json", "utf8"));
for (const call of manifest.calls) {
  const request = JSON.parse(await readFile(call.request, "utf8"));
  const input = JSON.stringify({ task: request.task, system: request.system, prompt: request.prompt });
  assert.equal(createHash("sha256").update(input).digest("hex"), call.inputSha256, call.request);
  const raw = await readFile(call.response);
  assert.equal(createHash("sha256").update(raw).digest("hex"), call.outputSha256, call.response);
}
assert.ok(results.every(result => result.calls > 0));
await mkdir("dist/p1-evidence", { recursive: true });
await writeFile("dist/p1-evidence/model-replay.json", JSON.stringify({
  providerCallsDuringReplay: 0,
  recordedModel: manifest.modelRequested,
  contextIsolation: manifest.method,
  results,
}, null, 2) + "\n");
console.log(`P1: ${results.length} routes, ${results.reduce((n, r) => n + r.calls, 0)} final recorded calls; ${manifest.calls.length} original outputs verified; provider calls=0.`);
