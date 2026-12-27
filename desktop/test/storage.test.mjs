import assert from "node:assert/strict";
import {test} from "node:test";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {link,mkdir,readdir,readFile,rename,stat,symlink,utimes,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {bytes,checkBudget,largeJob,level,temporary,usage} from "../storage.mjs";
import {clearStage,publish,readSlots,recordStage,retirePrevious} from "../windows-slots.mjs";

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

test("same pathname with a different directory identity is not ours",async()=>{
  await using fixture=await temporary();
  const job=await temporary("probe-",fixture.path);
  await rename(job.path,join(fixture.path,"moved"));
  await mkdir(job.path);
  const sentinel=join(job.path,"keep");
  await writeFile(sentinel,"unrelated");
  await assert.rejects(job[Symbol.asyncDispose](),/replaced/);
  assert.equal(await readFile(sentinel,"utf8"),"unrelated");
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
const receipt=".shoujo-slots.json";
async function previousBuild(root,dir){
  const first=join(root,"prior");
  await publish(first,await candidate(root,"a"));
  await publish(dir,await candidate(root,"b"));
  const old=await readSlots(first),slots=await readSlots(dir);
  await rename(join(first,"win-unpacked"),join(dir,"previous"));
  await writeFile(join(dir,receipt),JSON.stringify({format:2,slots:{...slots,previous:old["win-unpacked"]}}));
  return slots;
}
test("each publication keeps only the current executable tree and its matching ZIP",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release");
  await previousBuild(root,dir);
  for(const tag of ["c","d"]){
    await publish(dir,await candidate(root,tag));
    assert.equal(await version(dir),tag);
    assert.equal(await readFile(join(dir,zip),"utf8"),tag);
    assert.deepEqual(Object.keys(await readSlots(dir)).sort(),[zip,"win-unpacked"].sort());
    assert.deepEqual((await readdir(dir)).sort(),[receipt,zip,"win-unpacked"].sort());
  }
});
test("retiring a registered older build never moves the current pair or unrelated files",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release");
  const expected=await previousBuild(root,dir);
  await writeFile(join(dir,"notes"),"keep");
  assert.equal(await retirePrevious(dir,(a,b)=>{
    for(const name of [zip,"win-unpacked"])assert.ok(a!==join(dir,name)&&b!==join(dir,name));
    return rename(a,b);
  }),true);
  assert.equal(await retirePrevious(dir),false);
  assert.deepEqual(await readSlots(dir),expected);
  assert.deepEqual((await readdir(dir)).sort(),[receipt,zip,"win-unpacked","notes"].sort());
  assert.equal(await readFile(join(dir,"notes"),"utf8"),"keep");
});
test("receipt failure restores the registered older build, and extra files prevent retirement",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release");
  await previousBuild(root,dir);
  const before=await readSlots(dir);
  await assert.rejects(retirePrevious(dir,(a,b)=>{
    if(b===join(dir,receipt))throw Error("receipt locked");
    return rename(a,b);
  }),/receipt locked/);
  assert.deepEqual(await readSlots(dir),before);
  const note=join(dir,"previous","personal.txt");
  await writeFile(note,"keep");
  await assert.rejects(retirePrevious(dir),/modified/);
  assert.equal(await readFile(note,"utf8"),"keep");
  assert.equal(await version(dir),"b");
  assert.equal(await version(dir,"previous"),"a");
});
for(const operation of ["publish","retirePrevious"]){
  for(const extra of ["Shoujo-Unpacked-unregistered-x64.zip","previous"]){
    test(operation+" rejects an unregistered "+extra+" appearing after receipt installation",async()=>{
      await using fixture=await temporary();
      const root=fixture.path,dir=join(root,"release"),retire=operation==="retirePrevious";
      if(retire)await previousBuild(root,dir);
      else await publish(dir,await candidate(root,"b"));
      const before=await readFile(join(dir,receipt)),hold=join(dir,".retiring");
      const conflict=retire&&extra==="previous";
      const foreign=extra==="previous"?join(dir,extra,"keep"):join(dir,extra);
      const move=async(a,b)=>{
        await rename(a,b);
        if(b!==join(dir,receipt))return;
        if(extra==="previous")await mkdir(join(dir,extra));
        await writeFile(foreign,"foreign package",{flag:"wx"});
        await writeFile(join(dir,"notes"),"keep");
      };
      await assert.rejects(retire?retirePrevious(dir,move):publish(dir,await candidate(root,"c"),move),
        conflict?e=>e instanceof AggregateError&&/Slot list changed/.test(e.cause.message):/Slot list changed/);
      assert.equal(await version(dir),"b");
      assert.equal(await readFile(join(dir,zip),"utf8"),"b");
      assert.deepEqual(await readFile(join(dir,receipt)),before);
      assert.equal(await readFile(foreign,"utf8"),"foreign package");
      assert.equal(await readFile(join(dir,"notes"),"utf8"),"keep");
      if(retire)assert.equal(await version(conflict?hold:dir,"previous"),"a");
      assert.equal((await readdir(dir)).includes(".retiring"),conflict);
      if(conflict)await assert.rejects(readSlots(dir),/Interrupted/);
    });
  }
}
test("a transient EPERM on the verified candidate retries only that move",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),next=await candidate(root,"b");
  await publish(dir,await candidate(root,"a"));
  let attempts=0;
  await publish(dir,next,(a,b)=>{
    if(a===join(next,"win-unpacked")&&++attempts===1)throw Object.assign(Error("busy"),{code:"EPERM"});
    return rename(a,b);
  });
  assert.equal(attempts,2);
  assert.equal(await version(dir),"b");
  assert.ok(!(await readdir(dir)).includes("previous"));
  await readSlots(dir);
});
test("a replaced candidate must not be published during an EPERM retry",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),next=await candidate(root,"b");
  await publish(dir,await candidate(root,"a"));
  let attempts=0;
  await assert.rejects(publish(dir,next,async(a,b)=>{
    if(a!==join(next,"win-unpacked"))return rename(a,b);
    attempts++;
    await rename(a,join(next,"moved"));
    await mkdir(a);
    throw Object.assign(Error("busy"),{code:"EPERM"});
  }),/replaced/);
  assert.equal(attempts,1);
  assert.equal(await version(dir),"a");
  await readSlots(dir);
});
test("persistent candidate EPERM is bounded and rolls back the current build",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),next=await candidate(root,"b");
  await publish(dir,await candidate(root,"a"));
  let attempts=0;
  await assert.rejects(publish(dir,next,(a,b)=>{
    if(a!==join(next,"win-unpacked"))return rename(a,b);
    attempts++;
    throw Object.assign(Error("busy"),{code:"EPERM"});
  }),{code:"EPERM"});
  assert.equal(attempts,6);
  assert.equal(await version(dir),"a");
  await readSlots(dir);
});
test("failed rename restores every previously registered build and ZIP",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release");
  await previousBuild(root,dir);
  const next=await candidate(root,"c");
  await assert.rejects(publish(dir,next,(a,b)=>{
    if(a===join(next,zip))throw Error("locked archive");
    return rename(a,b);
  }),/locked archive/);
  await readSlots(dir);
  assert.equal(await version(dir),"b");
  assert.equal(await version(dir,"previous"),"a");
  assert.equal(await readFile(join(dir,zip),"utf8"),"b");
});
test("equal length and restored mtime do not authorize replacing a package or stage",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),stage=join(root,".stage");
  await mkdir(stage);
  const input=await candidate(root,"old-file"),copy=join(stage,"app");
  const source=join(input,"win-unpacked","少女计划.exe");
  await writeFile(copy,"old-file");
  const t=1700000000;
  for(const p of [source,copy])await utimes(p,t,t);
  await publish(dir,input);
  await recordStage(root);
  const exe=join(dir,"win-unpacked","少女计划.exe");
  for(const p of [exe,copy]){
    const before=await stat(p);
    await writeFile(p,"new-data");
    await utimes(p,t,t);
    const after=await stat(p);
    assert.equal(after.size,before.size);
    assert.equal(after.mtimeMs,before.mtimeMs);
  }
  await assert.rejects(publish(dir,await candidate(root,"next")),/modified/);
  await assert.rejects(clearStage(root),/modified/);
  for(const p of [exe,copy])assert.equal(await readFile(p,"utf8"),"new-data");
});

test("legacy, linked and orphaned receipts cannot silently take ownership",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=await candidate(root,"legacy"),receipt=join(root,".stage-inventory.json");
  await writeFile(join(dir,".shoujo-slots.json"),'{"win-unpacked":[]}');
  await assert.rejects(readSlots(dir),/legacy receipt/);
  await writeFile(receipt,"[]");
  await assert.rejects(clearStage(root),/Unpaired/);
  await mkdir(join(root,".stage"));
  await assert.rejects(clearStage(root),/legacy receipt/);
  await assert.rejects(recordStage(root),{code:"EEXIST"});
  await link(receipt,join(root,"outside"));
  await assert.rejects(clearStage(root),/linked receipt/);
  await assert.rejects(recordStage(root),{code:"EEXIST"});
  assert.equal(await readFile(receipt,"utf8"),"[]");
  assert.equal(await version(dir),"legacy");
});

test("standalone stage is recyclable only after successful registration",async()=>{
  await using fixture=await temporary();
  const root=fixture.path;
  await mkdir(join(root,".stage"));
  await assert.rejects(clearStage(root),/Unpaired/);
  await recordStage(root);
  await clearStage(root);
  assert.deepEqual(await readdir(root),[]);
});

test("refuse to adopt old outputs or replace modified slots; unrelated files survive",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),old=await candidate(root,"legacy");
  await assert.rejects(readSlots(old),/不覆盖/);
  assert.equal(await version(old),"legacy");
  await mkdir(dir);
  await writeFile(join(dir,"notes"),"keep");
  await publish(dir,await candidate(root,"a"));
  await writeFile(join(dir,"win-unpacked","manual.json"),"do not delete");
  await assert.rejects(publish(dir,await candidate(root,"b")),/modified/);
  assert.equal(await version(dir),"a");
  assert.equal(await readFile(join(dir,"notes"),"utf8"),"keep");
});

test("a dead allocation owner releases no other files, and old unmarked locks stay untouched",async()=>{
  await using fixture=await temporary();
  const desktop=join(fixture.path,"desktop"),lock=join(desktop,".space-lock");
  await mkdir(desktop);
  const child=spawnSync(process.execPath,["--input-type=module","-e",
    'import {largeJob} from "./storage.mjs";await largeJob(1,[process.argv[1]]);process.exit(0)',fixture.path],
    {cwd:fileURLToPath(new URL("../",import.meta.url)),encoding:"utf8",windowsHide:true});
  assert.equal(child.status,0,child.stderr);
  assert.equal((await readdir(lock)).length,1);
  {await using lease=await largeJob(1,[fixture.path]);}
  await mkdir(lock);
  await assert.rejects(largeJob(1,[fixture.path]),/遗留锁/);
  assert.deepEqual(await readdir(lock),[]);
});

test("rollback isolates a conflicting ZIP and still restores independent slots",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),next=await candidate(root,"c");
  await previousBuild(root,dir);
  await assert.rejects(publish(dir,next,async(a,b)=>{
    if(a===join(next,zip)){
      await writeFile(b,"foreign",{flag:"wx"});
      throw Error("lost ZIP");
    }
    await rename(a,b);
  }),e=>e instanceof AggregateError&&e.cause.message==="lost ZIP"&&e.errors.length===2);
  assert.equal(await version(dir),"b");
  assert.equal(await version(dir,"previous"),"a");
  assert.equal(await readFile(join(dir,zip),"utf8"),"foreign");
  assert.equal(await readFile(join(dir,".retiring",zip),"utf8"),"b");
  await assert.rejects(readSlots(dir),/Interrupted/);
});

test("never retire an extra file inserted after the inventory",async()=>{
  await using fixture=await temporary();
  const root=fixture.path,dir=join(root,"release"),next=await candidate(root,"b");
  await publish(dir,await candidate(root,"a"));
  const unexpected=join(dir,".retiring","keep.txt");
  await assert.rejects(publish(dir,next,async(a,b)=>{
    if(a===join(next,zip))await writeFile(unexpected,"keep");
    return rename(a,b);
  }),/回滚未完成/);
  assert.equal(await version(dir),"a");
  assert.equal(await readFile(unexpected,"utf8"),"keep");
});
