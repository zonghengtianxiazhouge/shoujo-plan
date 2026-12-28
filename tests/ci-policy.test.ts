import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import test from "node:test";
import { temporary } from "../desktop/storage.mjs";
import { planDraftTests } from "../tools/ci-draft-tests.mjs";
import { acceptedRun, checkedPullMerge, matchesProof, normalMerge, windowsCheckout } from "../tools/ci-proof.mjs";
import { simulationLevel } from "../tools/ci-scope.mjs";

function write(root:string,file:string,text:string) {
  const path=join(root,file);
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,text);
  return path;
}

test("受影响的单测由实际读者决定：文件改名、间接导入、资源、循环依赖和跨界面合并",async()=>{
  await using work=await temporary("shoujo-ci-graph-");
  const tree={
    "src/life3d/rig.ts":"export const rig = 1",
    "src/life3d/sky.ts":"export const sky = 2",
    "src/player/menu.ts":"export const first = 3",
    "src/player/menu.css":"body{}",
    "src/life/state.ts":"export * from './world.ts'",
    "src/life/world.ts":"export * from './state.ts'",
    "src/unmatched.ts":"",
    "tests/fixtures/actors.ts":"export * from '../../src/life3d/rig.ts'",
    "tests/fixtures/image.ts":"new URL('../../assets/life3d/sprite.json', import.meta.url)",
    "assets/life3d/sprite.json":"{}",
    "assets/life3d/dynamic.webp":"",
    "desktop/preload.cjs":"",
    "package.json":"{}",
    "tests/a.test.ts":"import './fixtures/actors.ts'",
    "tests/b.test.ts":"import '../src/life3d/sky.ts'",
    "tests/c.test.ts":"import './fixtures/image.ts'",
    "tests/d.test.ts":"import '../src/player/menu.ts'",
    "tests/e.test.ts":"import '../src/life/state.ts'",
    "tests/research/persona.test.ts":"import '../d.test.ts'"
  };
  for(const [name,source] of Object.entries(tree))write(work.path,name,source);
  write(work.path,"tests/private.test.ts","import './fixtures/actors.ts'");
  const plan=(...paths:string[])=>planDraftTests(work.path,paths,Object.keys(tree));
  const focused=(...ids:string[])=>({mode:"focused",tests:ids.map(id=>"tests/"+id+".test.ts")});
  for(const file of ["src/life3d/rig.ts","assets/life3d/sprite.json","assets/life3d/dynamic.webp"])
    assert.deepEqual(plan(file),focused("a","b","c"),file);
  assert.deepEqual(plan("desktop/preload.cjs"),focused("a","b","d"));
  assert.deepEqual(plan("tests/fixtures/image.ts"),focused("c"));
  assert.deepEqual(plan("tests/d.test.ts","README.md"),focused("d"));
  assert.deepEqual(plan("src/life/world.ts","src/player/menu.css"),focused("d","e"));
  assert.deepEqual(plan("tests/research/persona.test.ts","docs/policy.md"),{mode:"none",tests:[]});
  for(const path of ["src/deleted.ts","src/unmatched.ts","package.json","tests/private.test.ts"])
    assert.deepEqual(plan(path,"tests/d.test.ts"),{...focused("a","b","c","d","e"),mode:"fallback"});
});

test("正式测试根目录的 plan.json 读取者全部进入依赖选择，不依赖旧文件名或数量",()=>{
  const asset="assets/life3d/plan.json";
  const tests=readdirSync("tests").filter(name=>name.endsWith(".test.ts")).map(name=>"tests/"+name);
  const readers=tests.filter(path=>readFileSync(path,"utf8").includes("../"+asset));
  assert.ok(readers.length);
  const plan=planDraftTests(process.cwd(),[asset],[asset,...tests]);
  for(const reader of readers)assert.ok(plan.tests.includes(reader),reader);
  assert.ok(plan.tests.every(file=>tests.includes(file)));
});

test("本地预览合并分支、已暂存、未暂存与新文件；无基线或删除时退回全量",async()=>{
  await using work=await temporary("shoujo-ci-local-");
  const cwd=work.path;
  const git=(...args:string[])=>execFileSync("git",args,{cwd,encoding:"utf8"});
  const local=(...args:string[])=>{
    const result=spawnSync(process.execPath,[resolve("tools/ci-draft-tests.mjs"),"--local",...args],{cwd,encoding:"utf8"});
    assert.equal(result.status,0,result.stderr+result.stdout);
    return result;
  };
  const list=()=>local("--list").stdout.trim().split(/\s+/).slice(2);
  const commit=()=>git("-c","user.name=Test","-c","user.email=test@example.invalid","-c","commit.gpgsign=false","commit","-qm","fixture");
  git("init","-q","-b","main");
  const tests=["a","b","c","d","e"].map(id=>"tests/"+id+".test.ts");
  for(const file of tests)write(cwd,file,file===tests[0]?"// baseline":"throw Error('preview ran a test')");
  git("add",".");
  commit();
  assert.deepEqual(list(),["fallback","5",...tests]);
  git("update-ref","refs/remotes/origin/main","HEAD");
  assert.deepEqual(list(),["none","0"]);

  // The staged change survives a commit even when the net diff to HEAD is empty.
  write(cwd,tests[0]!,"throw Error('staged regression')");
  git("add",tests[0]!);
  write(cwd,tests[0]!,"// baseline");
  assert.equal(git("diff","--name-only","HEAD","--"),"");
  assert.deepEqual(list(),["focused","1",tests[0]]);
  const run=local();
  assert.match(run.stdout,/Formal regression: focused 1 tests\/a\.test\.ts/);
  assert.match(run.stderr,/只测工作区.*未验证暂存版本.*tests\/a\.test\.ts/);
  assert.match(git("show",":"+tests[0]),/staged regression/);

  write(cwd,tests[0]!,"// committed");
  git("add",".");
  commit();
  write(cwd,tests[1]!,"// staged");
  git("add",".");
  write(cwd,tests[2]!,"// unstaged");
  write(cwd,"tests/new.test.ts","// new");
  assert.deepEqual(list(),["focused","4",...tests.slice(0,3),"tests/new.test.ts"]);
  git("rm","-q",tests[4]!);
  assert.deepEqual(list(),["fallback","5",...tests.slice(0,4),"tests/new.test.ts"]);
});

test("连接开关改动保留禁用与传输对照；单改表单不会拖进全套",()=>{
  const tracked=execFileSync("git",["ls-files","-z"],{encoding:"utf8"}).split("\0");
  const plan=(file:string)=>planDraftTests(process.cwd(),[file],tracked);
  const policy=plan("src/app/mio-connection.ts");
  for(const name of ["model-off","model-entry","provider-api","mind-transport"])
    assert.ok(policy.tests.includes("tests/"+name+".test.ts"),name);
  const form=plan("src/player/model-fields.ts");
  assert.equal(form.mode,"focused");
  assert.ok(form.tests.includes("tests/model-entry.test.ts"));
  assert.ok(form.tests.length<tracked.filter(file=>/^tests\/[^/]+\.test\.ts$/.test(file)).length);
});

test("同一变更在草稿、Ready、合并后的执行边界不同，研究不代替正式测试",()=>{
  const ready=(...paths:string[])=>simulationLevel(paths,"pull_request",false);
  const semantic=["src/app/mio-session.ts","src/adapters/mind-runner.ts","src/interaction/mind/runtime.ts",
    "src/model/language.ts","src/storage/schemas.ts","src/player/mio.ts","src/player/runtime.ts","tests/fixtures/first-meeting.ts",
    "src/life/runtime.ts","tools/town-acceptance.ts","tools/town-replay.ts","tools/ci-evidence.ts"];
  for(const file of semantic){
    assert.equal(ready(file,"tests/research/trial.test.ts"),"full",file);
    assert.equal(simulationLevel([file],"pull_request",true),"draft");
    assert.equal(simulationLevel([file],"push",false),"tests");
  }
  for(const file of ["src/life3d/lighting.ts","assets/life3d/plan.json","src/player/model-fields.ts",
    "src/app/model-policy.ts","src/app/mio-connection.ts","src/adapters/provider-api.ts","src/player/narrator.ts",
    "tests/model-entry.test.ts","tests/fixtures/model-wire.ts","src/player/base.css"]){
    assert.equal(ready(file,"README.md"),"focused",file);
    assert.equal(ready(file,"src/storage/schemas.ts"),"full",file);
    assert.equal(ready(file,"package.json"),"tests",file);
    assert.equal(simulationLevel([file],"push",false),"tests",file);
  }
  for(const file of ["tools/ci-scope.mjs","desktop/preload.cjs","src/new.ts",".github/workflows/ci.yml"])
    assert.equal(ready(file),"tests",file);
  assert.equal(ready("research/persona/run.mjs","tests/research/persona.test.ts"),"focused");
  assert.equal(ready("docs/policy.md"),"docs");
  const {scripts}=JSON.parse(readFileSync("package.json","utf8"));
  const formal=scripts.test.match(/"([^"]+)"/)[1],research=scripts["test:research"].match(/"([^"]+)"/)[1];
  for(const name of ["tests/desktop-renderer.test.ts","tests/research/persona.test.ts"]){
    assert.equal(posix.matchesGlob(name,formal),!name.includes("research/"));
    assert.equal(posix.matchesGlob(name,research),name.includes("research/"));
  }
  assert.doesNotMatch(scripts.check+" "+scripts["check:pr"],/research|test:ui|diagnose:|simulate:p4/);
  assert.equal(ready("tools/p4-experiment.ts","tools/p4-review.ts"),"tests");
  assert.doesNotMatch(readFileSync(".github/workflows/ci.yml","utf8"),/simulate:p4|shoujo-p4-evidence/);
});

test("单文件改动也独立触发 G0：观察、镜头、窗口、模型和存读；普通排版不打整包",()=>{
  const workflow=readFileSync(".github/workflows/g0-windows.yml","utf8");
  const section=workflow.split("    paths:")[1]!.split("  workflow_dispatch:")[0]!;
  const rules=Array.from(section.matchAll(/^\s*- '([^']+)'/gm),m=>m[1]!);
  const triggers=(file:string)=>rules.reduce((hit,rule)=>{
    const exclude=rule.startsWith("!");
    return posix.matchesGlob(file,exclude?rule.slice(1):rule)?!exclude:hit;
  },false);
  for(const file of ["tests/fixtures/observation-work-table.ts","tools/observation-live-browser.mjs","src/player/scene-frame.ts",
    "src/player/observation-live-cue.ts","src/player/watch-control.ts","src/player/school-watch.ts","src/life3d/view.ts",
    "src/player/model-center.ts","src/app/model-policy.ts","src/app/model-meter.ts","src/player/model-entry.ts",
    "src/adapters/model-profile.ts","src/player/town-entry.ts","src/player/timeline-book.ts","src/storage/schemas.ts"]){
    assert.ok(existsSync(file)&&triggers(file),file);
  }
  for(const file of ["src/player/base.css","src/player/icons.ts","src/app/model-pair.ts","desktop/README.md"])
    assert.equal(triggers(file),false,file);
  assert.doesNotMatch(workflow,/ref:.*pull_request\.head\.sha|src\/app\/manual-import\.ts/);
  assert.match(workflow,/node tools\/ci-proof\.mjs windows /);
});

test("实建并行合并：范围、Windows 检出和 Ready 凭据都使用同一棵合成树",async()=>{
  await using temp=await temporary("shoujo-ci-pr-");
  const cwd=temp.path;
  const git=(...args:string[])=>execFileSync("git",["-c","user.name=Test","-c","user.email=test@example.invalid",
    "-c","commit.gpgsign=false",...args],{cwd,encoding:"utf8"}).trim();
  const commit=(file:string)=>{
    write(cwd,file,"fixture");
    git("add",file);
    git("commit","-qm",file);
    return git("rev-parse","HEAD");
  };
  git("init","-q","-b","main");
  const stale=commit("README.md"),base=commit("src/life/runtime.ts");
  for(const [file,level] of [["src/life3d/lighting.ts","focused"],["package.json","tests"],["src/core/world.ts","full"]] as const){
    git("switch","-q","--detach",stale);
    const head=commit(file);
    git("switch","-q","--detach",base);
    git("merge","-q","--no-edit","--no-ff",head);
    const repo={id:1},pr={number:17,base:{sha:stale,repo},head:{sha:head,repo},draft:false};
    const event=write(cwd,"event.json",JSON.stringify({pull_request:pr}));
    const env={GITHUB_EVENT_NAME:"pull_request",GITHUB_REF:"refs/pull/17/merge",GITHUB_SHA:git("rev-parse","HEAD"),
      GITHUB_REPOSITORY_ID:"1",GITHUB_RUN_ID:"41",GITHUB_RUN_ATTEMPT:"2",GITHUB_EVENT_PATH:event};
    const proofTool=(...args:string[])=>execFileSync(process.execPath,[resolve("tools/ci-proof.mjs"),...args],
      {cwd,env:{...process.env,...env},encoding:"utf8"}).trim();
    const tree=git("rev-parse","HEAD^{tree}"),merge={base,head,tree};
    assert.equal(proofTool("base"),base);
    assert.deepEqual(checkedPullMerge({pull_request:pr},env,git),merge);
    const diff=git("diff","--name-only",base,"HEAD");
    assert.equal(diff,file);
    assert.equal(simulationLevel([diff],"pull_request",false),level);
    assert.deepEqual(windowsCheckout({pull_request:pr},env,git),
      {event:"pull_request",checkout:env.GITHUB_SHA,...merge,pr:17,runId:"41",attempt:"2"});
    assert.equal(windowsCheckout({},{...env,GITHUB_EVENT_NAME:"workflow_dispatch"},git).tree,tree);
    const dest=join(cwd,"proof-"+level+".json");
    if(level!=="focused"){
      proofTool("stamp",dest+".narrow","focused");
      assert.ok(!existsSync(dest+".narrow"));
    }
    proofTool("stamp",dest,level);
    const proof=JSON.parse(readFileSync(dest,"utf8"));
    const run={event:"pull_request",status:"completed",conclusion:"success",head_sha:head,head_repository:repo,id:41,run_attempt:2};
    assert.deepEqual(normalMerge([base,head],base,tree),merge);
    assert.ok(acceptedRun(run,merge,"1")&&matchesProof(proof,merge,run));
    for(const changed of [{conclusion:"failure"},{status:"in_progress"},{event:"push"},{head_sha:base},
      {head_repository:{id:2}},{run_attempt:undefined}])assert.ok(!acceptedRun({...run,...changed},merge,"1"));
    for(const changed of [{tree:head},{head:base},{base:tree},{ready:false},{level:"draft"},
      {runId:"40"},{attempt:"1"},{version:0}])assert.ok(!matchesProof({...proof,...changed},merge,run));
    assert.ok(!matchesProof(undefined,merge,run));
    assert.equal(normalMerge([base,head],stale,tree),null);
    for(const parents of [[base],[base,base],[base,head,stale]])assert.equal(normalMerge(parents,base,tree),null);
    for(const changed of [{GITHUB_REF:"refs/heads/main"},{GITHUB_SHA:head}]){
      assert.equal(checkedPullMerge({pull_request:pr},{...env,...changed},git),null);
      assert.throws(()=>windowsCheckout({pull_request:pr},{...env,...changed},git));
    }
    for(const wrong of [{...pr,head:{...pr.head,sha:stale}},{...pr,head:{...pr.head,repo:{id:9}}}])
      assert.equal(checkedPullMerge({pull_request:wrong},env,git),null);
    write(cwd,"event.json",JSON.stringify({pull_request:{...pr,draft:true}}));
    proofTool("stamp",dest+".draft",level);
    assert.ok(!existsSync(dest+".draft"));
    assert.throws(()=>windowsCheckout({pull_request:{...pr,draft:true}},env,git));
  }
});
