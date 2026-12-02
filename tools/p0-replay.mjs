import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Re-execute the real simulation with the recorded, unedited model outputs.
// This makes no provider calls and never supplies an answer for a missing file.
const routes = ["neutral", "help", "privacy", "boundary", "confide", "offline"];
const integrityOnly = process.argv.includes("--integrity-only");
const results = [];
for (const route of integrityOnly ? [] : routes) {
  const output = execFileSync(process.execPath, ["tools/p0-agent-experiment.ts", `--route=${route}`, "--verify"], { encoding: "utf8" });
  const result = JSON.parse(output.trim());
  assert.equal(result.replayEqual, true);
  results.push(result);
  console.log(`${route}: ${result.calls} recorded calls; exact world replay passed`);
}
const manifest = JSON.parse(await readFile("research/p0/agent-run/manifest.json", "utf8"));
for (const call of manifest.calls) {
  const request = JSON.parse(await readFile(call.request, "utf8"));
  const input = JSON.stringify({ task: request.task, system: request.system, prompt: request.prompt });
  assert.equal(createHash("sha256").update(input).digest("hex"), call.inputSha256, call.request);
  const raw = await readFile(call.response);
  assert.equal(createHash("sha256").update(raw).digest("hex"), call.outputSha256, call.response);
}
await mkdir("dist/p0-evidence", { recursive: true });
await writeFile("dist/p0-evidence/replay.json", JSON.stringify({ modelCallsDuringReplay: 0, results }, null, 2) + "\n");
console.log(`P0: ${results.length} routes, ${results.reduce((n, r) => n + r.calls, 0)} final recorded calls; ${manifest.calls.length} original outputs verified; provider calls=0.${integrityOnly ? " Historical integrity only; current-world replay runs through replay:p1." : ""}`);
