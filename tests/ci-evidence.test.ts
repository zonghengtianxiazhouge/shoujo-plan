import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { temporary } from "../desktop/storage.mjs";
import { recordRun } from "../tools/ci-evidence.ts";

test("成功、强制中断、失败、重跑各有独立证据；上传和最近通过都不能沿用上次结果",async()=>{
  await using temp=await temporary("shoujo-ci-evidence-");
  const root=temp.path,output=join(root,"ci-outputs"),dir=join(root,"town");
  const read=(...names:string[])=>JSON.parse(readFileSync(join(dir,...names),"utf8"));
  const latest=()=>read("latest-run.json").run;
  const passed=()=>read("last-passed.json").run;
  const commit=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  const start=(seed:number)=>recordRun("town",{seed},async()=>({days:seed}),{root,output});
  await start(1);
  const first=latest();
  assert.equal(passed(),first);
  assert.partialDeepStrictEqual(read(first,"run.json"),{status:"passed",commit,input:{seed:1}});
  const original=read(first,"report.json");
  assert.partialDeepStrictEqual(original,{commit,run:first,result:{days:1}});

  // Stop inside a real process, not a caught exception: no cleanup or
  // successful end-of-run callback can run after this interruption.
  const child=spawnSync(process.execPath,["--input-type=module","--eval",
    'import {recordRun} from "./tools/ci-evidence.ts";'+
    'await recordRun("town",{seed:2},async()=>process.exit(23),{root:process.argv[1],output:process.argv[2]});',
    root,output],{encoding:"utf8"});
  assert.equal(child.status,23,child.stderr);
  const incomplete=latest();
  assert.notEqual(incomplete,first);
  assert.partialDeepStrictEqual(read(incomplete,"run.json"),{status:"running",commit,input:{seed:2}});
  assert.ok(!existsSync(join(dir,incomplete,"report.json")));
  assert.equal(passed(),first);

  await assert.rejects(recordRun("town",{seed:3},async()=>{throw Error("缺少日结");},{root,output}),/缺少日结/);
  const failed=latest();
  assert.equal(passed(),first);
  assert.partialDeepStrictEqual(read(failed,"run.json"),{status:"failed",reason:"缺少日结"});
  assert.ok(!existsSync(join(dir,failed,"report.json")));
  await start(4);
  const last=latest();
  assert.equal(passed(),last);
  assert.equal(new Set([first,incomplete,failed,last]).size,4);
  assert.deepEqual(read(first,"report.json"),original);
  assert.equal(read(last,"report.json").result.days,4);
  assert.deepEqual(readFileSync(output,"utf8").trim().split("\n"),[first,last].map(id=>"evidence="+join(dir,id)));
});
