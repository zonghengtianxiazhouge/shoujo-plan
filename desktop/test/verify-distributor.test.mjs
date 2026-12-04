import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
test("distributor smoke refuses to install on any non-hosted machine, even when given installer args",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"g0-dist-refusal-"));
  try{
    const r=spawnSync(process.execPath,[fileURLToPath(new URL("../verify/distributions.mjs",import.meta.url)),"--release",dir,
      "--out",dir,"--installed-check","smoke"],{env:{...process.env,GITHUB_ACTIONS:"false",RUNNER_ENVIRONMENT:"self-hosted"},timeout:30_000});
    assert.equal(r.status,2);
    const report=JSON.parse(await readFile(join(dir,"distribution-report.json"),"utf8"));
    assert.equal(report.status,"unavailable-not-ephemeral-hosted-windows");assert.deepEqual(report.checks,[]);assert.deepEqual(report.artifacts,{});
  }finally{await rm(dir,{recursive:true,force:true});}
});
