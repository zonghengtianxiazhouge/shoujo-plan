import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {mkdir,realpath,writeFile,readFile,symlink} from "node:fs/promises";
import {copyExactTree,findFolderEntry,requirePlainEnvironment} from "../verify/ordinary-launch.mjs";
import {temporary} from "../storage.mjs";

test("zero-argument smoke refuses local use without touching a game executable",async()=>{
  await using job=await temporary();
  const runner=fileURLToPath(new URL("../verify/ordinary-launch.mjs",import.meta.url));
  const child=spawnSync(process.execPath,[runner,"--folder",join(job.path,"missing"),"--out",job.path],{
    windowsHide:true,timeout:10000,env:{...process.env,GITHUB_ACTIONS:"false"}});
  assert.equal(child.status,2,String(child.stderr));
  const report=JSON.parse(await readFile(join(job.path,"ordinary-launch-report.json")));
  assert.equal(report.status,"unavailable-not-ephemeral-hosted-windows");
  assert.deepEqual(report.checks,[]);assert.deepEqual(report.policy.gameArguments,[]);
  for(const flag of ["cdp","overrideProfile","overrideGpu","overrideSandbox"])assert.equal(report.policy[flag],false);
  assert.equal(report.policy.shellVerb,"open");
});
test("a stock launch may not inherit Electron or Node development overrides",()=>{
  requirePlainEnvironment({LANG:"zh_CN"});
  for(const name of ["ELECTRON_RUN_AS_NODE","ELECTRON_NO_ASAR","ELECTRON_DISABLE_SANDBOX","ELECTRON_OVERRIDE_DIST_PATH","NODE_OPTIONS"])
    assert.throws(()=>requirePlainEnvironment({[name]:"1"}),new RegExp(name));
});
test("only an unambiguous, self-contained, newly copied folder can be shell-launched",async()=>{
  await using job=await temporary();
  const root=join(job.path,"expanded"),folder=join(root,"青庭 中文路径"),dest=join(job.path,"零 参数");
  await mkdir(join(folder,"resources"),{recursive:true});
  await assert.rejects(findFolderEntry(root),/exactly one/);
  const files={"少女计划.exe":"fixture","resources/app.asar":"current","resources/other":"companion"};
  for(const [path,data] of Object.entries(files))await writeFile(join(folder,path),data);
  for(const path of [folder,root])assert.equal(await findFolderEntry(path),await realpath(folder));
  const result=await copyExactTree(folder,dest);
  assert.equal(result.files,3);assert.equal(result.bytes,23);assert.match(result.inventorySha256,/^[a-f0-9]{64}$/);
  for(const [path,data] of Object.entries(files))assert.equal(await readFile(join(dest,path),"utf8"),data);
  await assert.rejects(copyExactTree(folder,dest),{code:"EEXIST"});
  const alternate=join(root,"other");
  await mkdir(alternate);await writeFile(join(alternate,"少女计划.exe"),"other");
  await assert.rejects(findFolderEntry(root),/exactly one/);
  await symlink(alternate,join(folder,"external"),process.platform==="win32"?"junction":"dir");
  await assert.rejects(copyExactTree(folder,join(job.path,"reparse")),/Symlink/);
});
