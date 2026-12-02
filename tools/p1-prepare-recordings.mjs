import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";

// Export the exact next requests. Previously recorded answers may only be reused
// when the task, system and prompt match byte for byte. Missing answers stay missing.
const digest = value => createHash("sha256").update(value).digest("hex");
const original = JSON.parse(await readFile("research/p0/agent-run/manifest.json", "utf8"));
const prior = new Map();
for (const call of original.calls) {
  const request = JSON.parse(await readFile(call.request, "utf8"));
  const key = JSON.stringify({ task: request.task, system: request.system, prompt: request.prompt });
  if (digest(key) !== call.inputSha256) throw Error("Historical request changed: " + call.request);
  if (digest(await readFile(call.response)) !== call.outputSha256) throw Error("Historical response changed: " + call.response);
  prior.set(key, call);
}
const folder = "research/p1/agent-run";
await mkdir(folder, { recursive: true });
let reused = [];
try { reused = JSON.parse(await readFile(folder + "/reused.json", "utf8")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const pending = [], complete = [];
for (const route of ["neutral", "help", "privacy", "boundary", "confide", "offline"]) {
  for (let pass = 0; pass < 16; pass++) {
    const result = spawnSync(process.execPath, ["tools/p0-agent-experiment.ts", "--p1", "--prepare", "--route=" + route],
      { encoding: "utf8", maxBuffer: 8_000_000 });
    if (result.status !== 0 && result.status !== 2) throw Error(result.stderr || result.stdout);
    const report = JSON.parse(result.stdout.trim());
    if (report.status === "complete") { complete.push(report); break; }
    let copied = false;
    for (const missing of report.requests) {
      const request = JSON.parse(await readFile(missing.request, "utf8"));
      const key = JSON.stringify({ task: request.task, system: request.system, prompt: request.prompt });
      const old = prior.get(key);
      if (old && !process.argv.includes("--fresh")) {
        await copyFile(old.response, missing.response, constants.COPYFILE_EXCL);
        reused.push({ request: missing.request, response: missing.response, originalRequest: old.request,
          originalResponse: old.response, inputSha256: old.inputSha256, outputSha256: old.outputSha256 });
        copied = true;
      } else pending.push({ route, ...missing });
    }
    if (!copied) break;
  }
}
await writeFile(folder + "/reused.json", JSON.stringify(reused, null, 2) + "\n");
const unanswered = [];
for (const missing of [...new Map(pending.map(p => [p.response, p])).values()]) {
  try { await readFile(missing.response); }
  catch (error) { if (error.code === "ENOENT") unanswered.push(missing); else throw error; }
}
console.log(JSON.stringify({ complete, pending: unanswered, exactPriorAnswersReused: reused.length }, null, 2));
