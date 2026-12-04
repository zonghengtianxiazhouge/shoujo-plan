import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { r24Variants } from "../../src/model/r24-materials.ts";
import { authorCommit } from "./materials.mjs";

const [capture,file,choices,reason]=process.argv.slice(2);
assert.ok(capture&&file&&choices&&reason,"指定筛选记录、名单文件、比较组和选择依据");
const manifest=JSON.parse(await readFile(join(capture,"manifest.json"),"utf8"));
assert.ok(manifest.mode==="luna"&&manifest.stage==="screen");
const completed=JSON.parse(await readFile(join(capture,"completed.json"),"utf8"));
assert.ok(completed.attempted);
const candidates=choices.split(",");
assert.ok(candidates[0]==="L-A"&&candidates.length>=1&&candidates.length<=4&&
  new Set(candidates).size===candidates.length&&candidates.every(a=>r24Variants.includes(a)&&manifest.arms.includes(a)));
const commit=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
await writeFile(file,JSON.stringify({stage:"frozen",at:new Date().toISOString(),commit,authorCommit,candidates,reason},null,2)+"\n",{flag:"wx"});
