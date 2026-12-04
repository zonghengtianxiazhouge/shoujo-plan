import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {findFolderEntry,copyExactTree,requirePlainEnvironment} from "../verify/ordinary-launch.mjs";

test("ordinary launch refuses to start or install outside disposable hosted Windows",async()=>{
 const d=await mkdtemp(join(tmpdir(),"g0-ordinary-refusal-"));
 try{const r=spawnSync(process.execPath,[fileURLToPath(new URL("../verify/ordinary-launch.mjs",import.meta.url)),"--out",d,"--portable","not-run.exe","--setup","not-installed.exe"],{env:{...process.env,GITHUB_ACTIONS:"false"}});
 assert.equal(r.status,2);const j=JSON.parse(await readFile(join(d,"ordinary-launch-report.json")));assert.deepEqual(j.checks,[]);assert.deepEqual(j.policy.gameArguments,[]);assert.equal(j.status,"unavailable-not-ephemeral-hosted-windows");}
 finally{await rm(d,{recursive:true,force:true});}
});
test("stock-environment guard rejects accidental developer-only game switches",()=>{
 assert.doesNotThrow(()=>requirePlainEnvironment({}));assert.throws(()=>requirePlainEnvironment({ELECTRON_RUN_AS_NODE:"1"}),/Non-stock/);
 assert.throws(()=>requirePlainEnvironment({NODE_OPTIONS:"--inspect"}),/Non-stock/);
});
test("expanded ZIP launch copies and hashes every file and refuses ambiguous app roots",async()=>{
 const d=await mkdtemp(join(tmpdir(),"g0-ordinary-files-"));
 try{const unpack=join(d,"extracted"),p=join(unpack,"少女 发布包");await mkdir(join(p,"resources"),{recursive:true});
 await writeFile(join(p,"少女计划.exe"),"not a real executable");await writeFile(join(p,"resources","game.txt"),"binary test");
 assert.equal(await findFolderEntry(unpack),p);const target=join(d,"新 游戏");const proof=await copyExactTree(p,target);assert.equal(proof.files,2);
 assert.match(proof.inventorySha256,/^[0-9a-f]{64}$/);assert.equal(await readFile(join(target,"resources","game.txt"),"utf8"),"binary test");
 await mkdir(join(unpack,"alternate"));await writeFile(join(unpack,"alternate","少女计划.exe"),"other");await assert.rejects(findFolderEntry(unpack),/exactly one/);}
 finally{await rm(d,{recursive:true,force:true});}
});
