import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [mainPath, narrativePath, mode, legacyPath] = process.argv.slice(2);
if (!mainPath || !narrativePath || (mode !== undefined &&
  !(mode === "--git-only" && !legacyPath || mode === "--legacy-dir" && legacyPath)))
  throw Error("用法：node research/r-integrated/boot-baseline.mjs <冻结 A 工作树> <冻结 #71 工作树> [--git-only | --legacy-dir <已授权的私有证据目录>]");
const main=resolve(mainPath), narrative=resolve(narrativePath);
const arms = [
  { id:"A", path:main, sha:"7dcba8e19500e06560dc995790d44dc0d766f1c0", args:["--test",
    "--test-name-pattern", "合法邀约|real baseline save restores|same diary prose|offline day one creates|登记契机不等于她知道",
    "tests/town.test.ts", "tests/persona.test.ts", "tests/town-diary.test.ts", "tests/p0-offline.test.ts", "tests/speaker-knowledge.test.ts"] },
  { id:"B-and-six-line-control", path:narrative, sha:"41f0551bdd49430228e930f4f10c1525a3b61ed0",
    args:["--test", "tests/mio-narrative.test.ts"] },
];
function execute(bin, args, cwd) {
  const run = spawnSync(bin, args, { cwd, encoding:"utf8", windowsHide:true });
  if (run.error) throw run.error;
  return { exitCode:run.status, stdout:run.stdout, stderr:run.stderr };
}
const results = [];
for (const arm of arms) {
  const rev = execute("git", ["rev-parse", "HEAD"], arm.path);
  assert.equal(rev.stdout.trim(), arm.sha, rev.stderr);
  const diff = execute("git", ["status", "--porcelain", "--", "src", "tests", "package.json", "package-lock.json"], arm.path);
  assert.equal(diff.exitCode, 0, diff.stderr);
  assert.equal(diff.stdout, "", `${arm.id} 不是冻结的源码和题目`);
  results.push({ arm:arm.id, sha:arm.sha, args:arm.args, ...execute(process.execPath, arm.args, arm.path) });
}

const moduleAt = (path) => pathToFileURL(resolve(narrative, path)).href;
const expectedSaves = new Map(JSON.parse(readFileSync(new URL("./evidence/boot-01.json", import.meta.url), "utf8"))
  .saves.map(({ file, sha256 }) => [file, sha256]));
globalThis.fetch = () => { throw Error("基线旧档验证禁止联网"); };
const { officialTown } = await import(moduleAt("src/app/town-session.ts"));
const { readManualSave, writeManualSave } = await import(moduleAt("src/storage/schemas.ts"));
const town = officialTown(); // 恢复使用普通入口，六句实验关闭。
const saves = [];
for (const set of mode==="--git-only" ? [] : ["real-01", "real-02", "review-gate-01", "review-v2-life"]) {
  for (const phase of ["accepted", "completed"]) {
    const file = `dist/mio-narrative-${set}/${phase}.save.json`;
    try {
      const path = legacyPath ? resolve(legacyPath,`mio-narrative-${set}-${phase}.save.json`) : resolve(narrative,file);
      const bytes = readFileSync(path);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      assert.equal(sha256, expectedSaves.get(file), `${file} 不是已冻结的原档`);
      const raw = bytes.toString("utf8");
      const version = JSON.parse(raw).version;
      const before = readManualSave(raw);
      const after = town.restore(before).snapshot();
      const attributes = { ...after.world.attributes };
      const review = "mio.narrative-review.state";
      if (!(review in before.world.attributes)) {
        assert.equal(attributes[review], null);
        delete attributes[review];
      }
      assert.deepEqual({ ...after, world:{ ...after.world, attributes } }, before);
      const turn = Object.values(attributes["interaction.world"].turns).find((t) => t.receipt?.narrativeOffer === "read");
      assert.ok(turn?.reply?.text && turn.receipt.chain);
      const protocol = before.journal.find((j) => j.id === "interaction.work" && j.payload.op === "result" &&
        j.payload.id === `v-${turn.id}`)?.payload.narrative;
      assert.equal(protocol, set === "review-v2-life" ? "read-lines-v1" : true);
      const { facts } = attributes["story.world"];
      const events = facts.filter((f) => f.chain === turn.receipt.chain);
      const accepts = events.filter((f) => f.kind === "accept").length;
      const completions = events.filter((f) => f.tag === "read-with-player-done").length;
      assert.equal(accepts, 1);
      assert.equal(completions, phase === "accepted" ? 0 : 1);
      assert.deepEqual(town.restore(readManualSave(writeManualSave(after))).snapshot(), after);
      saves.push({ file, version, protocol, accepts, completions, passed:true, sha256 });
    } catch (error) {
      saves.push({ file, passed:false, error:String(error.message).split("\n")[0] });
    }
  }
}
const report = { schemaVersion:1, stage:"local", networkModelRequests:0, results,
  legacyMode:mode==="--git-only"?"not_run":legacyPath?"private_evidence_directory":"original_local_dist", saves };
console.log(JSON.stringify(report, null, 2));
if (results.some((r) => r.exitCode !== 0) || saves.some((s) => !s.passed)) process.exitCode = 1;
