import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdir,readdir,readFile,rename,symlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {bytes,checkBudget,largeJob,level,temporary,usage} from "../storage.mjs";
import {publish,readSlots} from "../windows-slots.mjs";

test("decimal GB: check the peak, not only the files already on disk",()=>{
  assert.deepEqual([10,10.1,15,15.1,20,20.1].map(n=>level(n*1e9)),["normal","watch","watch","review","review","stop"]);
  assert.throws(()=>checkBudget([{size:9e9},{size:10e9}],1.6e9),/20 GB/);
});
test("linked dependencies, nested workspaces and concurrent copies are not counted twice",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,desktop=join(root,"desktop");
  await mkdir(desktop);
  await writeFile(join(desktop,"test"),"12345");
  await symlink(desktop,join(root,"node_modules"),process.platform==="win32"?"junction":"dir");
  assert.equal(bytes(root),5);
  assert.deepEqual(usage([desktop,root]),[{path:root,size:5}]);
  {
    await using lock=await largeJob(1,[root]);
    await assert.rejects(largeJob(1,[root]),/遗留锁/);
  }
  await assert.rejects(largeJob(21e9,[root]),/20 GB/);
  assert.ok(!(await readdir(desktop)).includes(".space-lock"));
});
test("launch failure clears only this job, including a partial 404 copy",async()=>{
  await using fixture=await temporary();
  const base=fixture.path;
  await mkdir(join(base,"shoujo-g0-legacy"));
  await assert.rejects(async()=>{
    await using job=await temporary("missing-",base);
    await writeFile(join(job.path,"partial.exe"),"incomplete");
    throw Error("launch failed");
  },/launch failed/);
  assert.deepEqual(await readdir(base),["shoujo-g0-legacy"]);
  await assert.rejects(temporary("../outside-",base),/prefix/);
});

const zip="Shoujo-Unpacked-0.1.0-x64.zip";
async function candidate(root,tag){
  const dir=join(root,tag);
  await mkdir(join(dir,"win-unpacked"),{recursive:true});
  await writeFile(join(dir,"win-unpacked","少女计划.exe"),tag);
  await writeFile(join(dir,zip),tag);
  return dir;
}
const version=(dir,name="win-unpacked")=>readFile(join(dir,name,"少女计划.exe"),"utf8");
test("three builds keep current, one previous and one ZIP; comparison has no previous",async()=>{
  await using fixture=await temporary();
  for(const main of [true,false]){
    const root=join(fixture.path,main?"main":"compare"),dir=join(root,"release");
    for(const tag of ["a","b","c"])await publish(dir,await candidate(root,tag),main);
    assert.equal(await version(dir),"c");
    assert.equal(await readFile(join(dir,zip),"utf8"),"c");
    const saved=await readSlots(dir);
    assert.equal(Object.keys(saved).length,main?3:2);
    if(main)assert.equal(await version(dir,"previous"),"b");
  }
});
test("lost publication race or failed rename restores both old builds and ZIP",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release");
  for(const tag of ["a","b"])await publish(dir,await candidate(root,tag),true);
  const next=await candidate(root,"c");
  await assert.rejects(publish(dir,next,true,(a,b)=>{
    if(a===join(next,zip))throw Error("locked archive");
    return rename(a,b);
  }),/locked archive/);
  await readSlots(dir);
  assert.equal(await version(dir),"b");
  assert.equal(await version(dir,"previous"),"a");
  assert.equal(await readFile(join(dir,zip),"utf8"),"b");
});
test("refuse to adopt old outputs or replace modified slots; unrelated files survive",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),old=await candidate(root,"legacy");
  await assert.rejects(readSlots(old),/不覆盖/);
  assert.equal(await version(old),"legacy");
  await mkdir(dir);
  await writeFile(join(dir,"notes"),"keep");
  await publish(dir,await candidate(root,"a"),true);
  await writeFile(join(dir,"win-unpacked","manual.json"),"do not delete");
  await assert.rejects(publish(dir,await candidate(root,"b"),true),/modified/);
  assert.equal(await version(dir),"a");
  assert.equal(await readFile(join(dir,"notes"),"utf8"),"keep");
});
