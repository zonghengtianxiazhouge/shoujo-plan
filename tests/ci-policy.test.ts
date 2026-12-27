import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { planDraftTests } from "../tools/ci-draft-tests.mjs";
import { execFileSync } from "node:child_process";
import { checkedPullMerge, normalMerge, acceptedRun, matchesProof, windowsCheckout } from "../tools/ci-proof.mjs";
import { simulationLevel } from "../tools/ci-scope.mjs";

test("draft selection follows transitive imports, dependencies and changed tests", () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"shoujo-draft-"));
  const files={
    "src/life3d/render.ts": "export const value=1;",
    "src/life3d/helper.ts": "export {value} from './render.ts';",
    "src/other.ts": "export const x=1;",
    "tests/cast-batches.test.ts":"import '../src/life3d/helper.ts';",
    "tests/render-core.test.ts":"import '../src/life3d/helper.ts';",
    "tests/window-cover.test.ts":"",
    "tests/other.test.ts":"import '../src/other.ts';",
    "tests/research/trial.test.ts":"import '../other.test.ts';",
    "tests/untracked.test.ts":"import '../src/life3d/render.ts';",
    "assets/life3d/test.glb":"",
    "package.json":"{}",
    "README.md":""
  };
  for(const [name,content] of Object.entries(files)){
    const target=path.join(dir,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content);
  }
  const tracked=Object.keys(files).filter(n=>!n.includes("untracked"));
  try {
    const render=planDraftTests(dir,["src/life3d/render.ts"],tracked);
    assert.deepEqual(render,{mode:"focused",tests:["tests/cast-batches.test.ts","tests/render-core.test.ts","tests/window-cover.test.ts"]});
    assert.deepEqual(planDraftTests(dir,["src/other.ts"],tracked),{mode:"focused",tests:["tests/other.test.ts"]});
    assert.deepEqual(planDraftTests(dir,["tests/other.test.ts","README.md"],tracked),{mode:"focused",tests:["tests/other.test.ts"]});
    assert.equal(planDraftTests(dir,["package.json"],tracked).mode,"fallback");
    assert.equal(planDraftTests(dir,["src/deleted.ts"],tracked).mode,"fallback");
    assert.equal(planDraftTests(dir,["tests/research/trial.test.ts"],tracked).mode,"none");
    assert.equal(planDraftTests(dir,["assets/life3d/test.glb"],tracked).mode,"focused");
    assert.deepEqual(planDraftTests(dir,["README.md"],tracked),{mode:"none",tests:[]});
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test("草稿变更 plan.json 时覆盖每个直接读取者，不只运行渲染白名单",()=>{
  const asset="assets/life3d/plan.json";
  const readers=fs.readdirSync("tests").filter(file=>file.endsWith(".test.ts"))
    .map(file=>"tests/"+file).filter(file=>fs.readFileSync(file,"utf8").includes("../"+asset));
  assert.ok(readers.length>=8);
  const plan=planDraftTests(process.cwd(),[asset],[asset,...readers,"tests/storage.test.ts"]);
  assert.deepEqual(plan,{mode:"focused",tests:readers.sort()});
});
test("正式心智入口、语言和模拟器走长测；独立研究不启动长测",()=>{
  const ready=(...paths:string[])=>simulationLevel(paths,"pull_request",false);
  for(const file of ["src/app/mio-session.ts","src/adapters/mind-runner.ts","src/interaction/mind/runtime.ts",
    "src/model/language.ts","src/app/model-policy.ts","src/player/mio.ts","src/player/narrator.ts","tools/town-acceptance.ts","tools/town-replay.ts"])
    assert.equal(ready(file),"full",file);
  assert.equal(ready("research/persona/run.mjs","tests/research/persona.test.ts"),"tests");
  assert.equal(ready("research/p4/data/run-01/trials.jsonl","src/life/runtime.ts"),"full");
  assert.equal(ready("src/life3d/lighting.ts"),"tests");
  assert.equal(simulationLevel(["src/life/runtime.ts"],"push",false),"tests");
  assert.equal(simulationLevel(["src/life/runtime.ts"],"pull_request",true),"draft");
  assert.equal(ready("docs/architecture/aoniwa-mind.md"),"docs");
});
test("Windows 工作流用事件检出验证模型设置和存读路径",()=>{
  const workflow=fs.readFileSync(".github/workflows/g0-windows.yml","utf8");
  assert.doesNotMatch(workflow,/ref:.*pull_request\.head\.sha|src\/app\/manual-import\.ts/);
  assert.match(workflow,/node tools\/ci-proof\.mjs windows /);
  for(const file of ["src/player/model-center.ts","src/app/model-policy.ts","src/app/model-meter.ts",
      "src/app/model-pair.ts","src/player/model-entry.ts","src/adapters/model-profile.ts","src/player/town-entry.ts"])
    assert.ok(workflow.includes(" - '"+file+"'"),file);
});
test("a main merge can reuse exactly the successful ready-PR tree and attempt", () => {
  const base="a".repeat(40),head="b".repeat(40),tree="c".repeat(40);
  const merge=normalMerge([base,head],base,tree)!;
  const run={event:"pull_request",status:"completed",conclusion:"success",head_sha:head,head_repository:{id:19},id:41,run_attempt:2};
  const proof={version:1,ready:true,level:"tests",...merge,runId:"41",attempt:"2"};
  assert.ok(acceptedRun(run,merge,"19"));assert.ok(matchesProof(proof,merge,run));
  for(const changed of [{conclusion:"failure"},{status:"in_progress"},{event:"push"},{head_sha:base},{head_repository:{id:20}},{run_attempt:undefined}]){
    assert.equal(acceptedRun({...run,...changed},merge,"19"),false);
  }
  for(const changed of [{tree:head},{head:base},{base:tree},{ready:false},{level:"draft"},{runId:"40"},{attempt:"1"},{version:0}]){
    assert.equal(matchesProof({...proof,...changed},merge,run),false);
  }
  assert.equal(normalMerge([base],base,tree),null);
  assert.equal(normalMerge([base,head,tree],base,tree),null);
  assert.equal(normalMerge([base,head],head,tree),null);
  assert.equal(matchesProof(null,merge,run),false);
});


test("PR 范围和证明采用合成树第一父；不能证明来源时保守回退",()=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"shoujo-pr-"));
  const git=(...args:string[])=>execFileSync("git",["-c","user.name=Test","-c","user.email=test@example.invalid",...args],{cwd,encoding:"utf8"}).trim();
  const commit=(file:string)=>{
    fs.mkdirSync(path.dirname(path.join(cwd,file)),{recursive:true});
    fs.writeFileSync(path.join(cwd,file),"fixture");
    git("add",file);git("commit","-qm",file);
    return git("rev-parse","HEAD");
  };
  try{
    git("init","-q","-b","main");
    const stale=commit("README.md"),base=commit("src/life/runtime.ts");
    for(const file of ["src/life3d/lighting.ts","src/core/world.ts"]){
      git("switch","-q","--detach",stale);
      const head=commit(file);
      git("switch","-q","--detach",base);
      git("merge","--no-edit","--no-ff",head);
      const repo={id:1},pr={number:17,base:{sha:stale,repo},head:{sha:head,repo},draft:false};
      const env={GITHUB_EVENT_NAME:"pull_request",GITHUB_REF:"refs/pull/17/merge",GITHUB_SHA:git("rev-parse","HEAD"),GITHUB_REPOSITORY_ID:"1"};
      const info=checkedPullMerge({pull_request:pr},env,git)!;
      assert.deepEqual(info,{base,head,tree:git("rev-parse","HEAD^{tree}")});
      const windows={...env,GITHUB_RUN_ID:"17",GITHUB_RUN_ATTEMPT:"2"};
      assert.deepEqual(windowsCheckout({pull_request:pr},windows,git),
        {event:"pull_request",checkout:env.GITHUB_SHA,...info,pr:17,runId:"17",attempt:"2"});
      assert.throws(()=>windowsCheckout({pull_request:pr},{...windows,GITHUB_SHA:head},git));
      assert.throws(()=>windowsCheckout({pull_request:{...pr,draft:true}},windows,git));
      assert.equal(windowsCheckout({},{...windows,GITHUB_EVENT_NAME:"workflow_dispatch"},git).tree,info.tree);
      assert.equal(git("diff","--name-only",info.base,"HEAD"),file);
      assert.equal(checkedPullMerge({pull_request:pr},{...env,GITHUB_REF:"refs/heads/main"},git),null);
      assert.equal(checkedPullMerge({pull_request:{...pr,head:{...pr.head,sha:stale}}},env,git),null);
      assert.equal(checkedPullMerge({pull_request:{...pr,head:{...pr.head,repo:{id:9}}}},env,git),null);
      assert.equal(normalMerge([base,head],stale,info.tree),null);
      assert.equal(matchesProof(undefined,info,{id:7,run_attempt:1}),false);
    }
  }finally{fs.rmSync(cwd,{recursive:true,force:true});}
});
