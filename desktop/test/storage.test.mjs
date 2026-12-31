import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs,{link,mkdir,readFile,readdir,rename,symlink,utimes,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {bytes,checkBudget,largeJob,level,temporary,usage,packageReserve,stageReserve,runtimePlan} from "../storage.mjs";
import {clearStage,prepareStage,publish,readSlots,retireArchive,clearComparison} from "../windows-slots.mjs";

const text=path=>readFile(path,"utf8");
const names=async path=>(await readdir(path)).sort();
const app="win-unpacked",archive="Shoujo-Unpacked-1-x64.zip",receipt=".shoujo-slots.json";
const exe=join(app,"少女计划.exe"),hold=".retiring",stageReceipt=".stage-inventory.json";
const clock=1700000000;
async function put(path,data){
  await writeFile(path,data,{flag:"wx"});
  await utimes(path,clock,clock);
}
async function build(root,version,zip=archive){
  const dir=join(root,version);
  await mkdir(join(dir,app),{recursive:true});
  await put(join(dir,exe),version);
  await put(join(dir,zip),"zip-"+version);
  return dir;
}
async function pair(root){
  const dir=join(root,"output");
  await publish(dir,await build(root,"old"));
  const before=await text(join(dir,receipt)),incoming=await build(root,"new");
  await put(join(dir,"notes"),"keep");
  async function expectVersion(version){
    assert.equal(await text(join(dir,exe)),version);
    assert.equal(await text(join(dir,archive)),"zip-"+version);
    const raw=await text(join(dir,receipt));
    assert.equal(raw===before,version==="old");
    assert.deepEqual(Object.keys(JSON.parse(raw).slots).sort(),[archive,app].sort());
    assert.equal(await text(join(dir,"notes")),"keep");
  }
  return {dir,incoming,expectVersion,update:move=>publish(dir,incoming,move)};
}

test("release rotation changes the entire pair, including the versioned name, without inheriting history",async()=>{
  await using job=await temporary();
  const {dir,update,expectVersion}=await pair(job.path);
  await update();
  await expectVersion("new");
  const next="Shoujo-Unpacked-2-x64.zip";
  await publish(dir,await build(job.path,"third",next));
  assert.deepEqual(await names(dir),[receipt,"notes",app,next].sort());
  assert.deepEqual(Object.keys(await readSlots(dir)).sort(),[app,next].sort());
  assert.equal(await text(join(dir,next)),"zip-third");
});

test("explicit archive retirement keeps the very same app; the next full release can replace it",async()=>{
  await using job=await temporary();
  const {dir,update,expectVersion}=await pair(job.path);
  const file=join(dir,exe),id=(await fs.stat(file,{bigint:true})).ino;
  const size=await retireArchive(dir,async(folder,zip)=>{
    assert.equal(folder,join(dir,app));assert.equal(await text(zip),"zip-old");
  },async(a,b)=>{
    assert.notEqual(a,join(dir,app));await rename(a,b);
  });
  assert.equal(size,7);assert.equal((await fs.stat(file,{bigint:true})).ino,id);
  assert.equal(await text(file),"old");
  assert.deepEqual(Object.keys(await readSlots(dir)),[app]);
  assert.equal(await retireArchive(dir,()=>assert.fail()),0);
  await update();await expectVersion("new");
  await clearComparison(dir);
  assert.deepEqual(await names(dir),["notes"]);
});
test("local publication leaves the verified ZIP in the job and rolls back on failure",async()=>{
  await using job=await temporary();
  const {dir,incoming,expectVersion}=await pair(job.path);
  await assert.rejects(publish(dir,incoming,async(a,b)=>{
    if(b===join(dir,receipt))throw Error("busy");
    await rename(a,b);
  },{local:true}),/busy/);
  await expectVersion("old");
  assert.equal(await text(join(incoming,archive)),"zip-new");
  await assert.rejects(publish(dir,incoming,undefined,{local:true}),{code:"EEXIST"});
  const retry=await build(job.path,"retry");
  await publish(dir,retry,undefined,{local:true});
  assert.deepEqual(Object.keys(await readSlots(dir)),[app]);
  assert.equal(await text(join(dir,exe)),"retry");
  assert.equal(await text(join(retry,archive)),"zip-retry");
  const missing=await build(job.path,"incomplete");
  await fs.unlink(join(missing,archive));
  await assert.rejects(publish(dir,missing,undefined,{local:true}),/one Windows ZIP/);
  assert.equal(await text(join(dir,exe)),"retry");
});

test("archive mismatch, interrupted retirement and an unowned ZIP loss cannot become a lean release",async()=>{
  await using job=await temporary();
  const {dir,expectVersion}=await pair(job.path);
  await assert.rejects(retireArchive(dir,async()=>{throw Error("invalid archive");}),/invalid archive/);
  await expectVersion("old");
  await assert.rejects(retireArchive(dir,async()=>{},async(a,b)=>{
    if(b===join(dir,receipt))throw Error("busy");
    await rename(a,b);
  }),/busy/);
  await expectVersion("old");
  await rename(join(dir,archive),join(job.path,"saved"));
  await assert.rejects(readSlots(dir),/Slot list changed/);
  await assert.rejects(clearComparison(dir),/Slot list changed/);
  assert.equal(await text(join(dir,exe)),"old");
});
test("the retained app is checked again before commit and a changed ZIP cannot be retired",async()=>{
  await using job=await temporary();
  const {dir}=await pair(job.path);
  await assert.rejects(retireArchive(dir,async(_folder,zip)=>writeFile(zip,"foreign")),/Retiring output changed/);
  assert.equal(await text(join(dir,archive)),"foreign");
  assert.equal(await text(join(dir,exe)),"old");
});

for(const extra of ["previous","Shoujo-Unpacked-foreign-x64.zip"]){
  test("a managed name appearing beside the new receipt aborts the exchange: "+extra,async()=>{
    await using job=await temporary();
    const {dir,update,expectVersion}=await pair(job.path);
    const path=join(dir,extra),foreign=extra==="previous"?join(path,"keep"):path;
    await assert.rejects(update(async(a,b)=>{
      await rename(a,b);
      if(b===join(dir,receipt)){
        if(extra==="previous")await mkdir(path);
        await put(foreign,"foreign");
      }
    }),/Slot list changed/);
    await expectVersion("old");
    assert.equal(await text(foreign),"foreign");
    assert.ok(!(await names(dir)).includes(hold));
    await assert.rejects(readSlots(dir),/Slot list changed/);
  });
}
test("even a receipt claiming a second tree cannot make that tree disposable",async()=>{
  await using job=await temporary();
  const {dir,update}=await pair(job.path);
  const slots=await readSlots(dir);
  await mkdir(join(dir,"previous"));
  await writeFile(join(dir,receipt),JSON.stringify({format:2,slots:{...slots,previous:[]}}));
  await assert.rejects(update(),/Slot list changed/);
  assert.deepEqual(await names(join(dir,"previous")),[]);
});

for(const timing of ["during-move","during-new-verification"]){
  test("a foreign file found before commit preserves the old release: "+timing,async t=>{
    await using job=await temporary();
    const {dir,update,expectVersion}=await pair(job.path);
    const foreign=join(dir,hold,"keep");
    const list=fs.readdir;
    let installed=false,injected=false;
    t.mock.method(fs,"readdir",async(path,...args)=>{
      if(installed&&timing==="during-new-verification"&&path===join(dir,app)&&!injected){
        await put(foreign,"inserted");injected=true;
      }
      return list(path,...args);
    });
    await assert.rejects(update(async(a,b)=>{
      await rename(a,b);
      if(b===join(dir,receipt)){
        installed=true;
        if(timing==="during-move")await put(foreign,"inserted");
      }
    }),e=>e instanceof AggregateError&&/Retirement contents/.test(e.cause.message)&&e.rolledBack&&!e.committed);
    await expectVersion("old");
    assert.equal(await text(foreign),"inserted");
    assert.deepEqual(await names(join(dir,hold)),["keep"]);
    await assert.rejects(readSlots(dir),/Interrupted/);
  });
}

for(const target of ["extra","nested","replace-zip","locked"]){
  test("post-commit conflict retains the new version and never recursively removes "+target,async t=>{
    await using job=await temporary();
    const {dir,update,expectVersion}=await pair(job.path);
    const retired=join(dir,hold);
    const path=join(retired,target==="replace-zip"?archive:target==="nested"?join(app,"mine"):target);
    const unlink=fs.unlink;
    let injected=false;
    t.mock.method(fs,"unlink",async file=>{
      if(!injected){
        injected=true;
        if(target==="replace-zip"){
          await rename(path,join(retired,"original"));
          await put(path,"zip-fgn");
        }else await put(path,"mine");
        if(target==="locked")throw Error("sharing violation");
      }
      return unlink(file);
    });
    await assert.rejects(update(),e=>e.committed===true&&Boolean(e.cause)&&!(e instanceof AggregateError));
    await expectVersion("new");
    assert.equal(await text(path),target==="replace-zip"?"zip-fgn":"mine");
    await assert.rejects(readSlots(dir,{preflight:true}),/Interrupted/);
  });
}

for(const blocked of [app,archive,receipt]){
  test("each install failure restores old bytes and receipt: "+blocked,async()=>{
    await using job=await temporary();
    const {dir,incoming,update,expectVersion}=await pair(job.path);
    let attempts=0;
    await assert.rejects(update((a,b)=>{
      if(a!==join(incoming,blocked))return rename(a,b);
      attempts++;
      throw Object.assign(Error("locked"),{code:"EPERM"});
    }),{code:"EPERM"});
    assert.equal(attempts,blocked===app?6:1);
    await expectVersion("old");
    await readSlots(dir);
  });
}
for(const swap of [true,false]){
  test("EPERM retries the identical candidate only; path reused="+swap,async()=>{
    await using job=await temporary();
    const {dir,incoming,update,expectVersion}=await pair(job.path);
    let attempts=0;
    const result=update(async(a,b)=>{
      if(a===join(incoming,app)&&++attempts===1){
        if(swap){await rename(a,join(incoming,"moved"));await mkdir(a);}
        throw Object.assign(Error("busy"),{code:"EPERM"});
      }
      await rename(a,b);
    });
    if(swap)await assert.rejects(result,/replaced/);else await result;
    assert.equal(attempts,swap?1:2);
    await expectVersion(swap?"old":"new");
    await readSlots(dir);
  });
}
test("independent slots roll back even if a ZIP blocks restoration",async()=>{
  await using job=await temporary();
  const {dir,incoming,update}=await pair(job.path);
  const before=await text(join(dir,receipt));
  await assert.rejects(update(async(a,b)=>{
    if(a===join(incoming,archive)){await put(b,"foreign");throw Error("race");}
    await rename(a,b);
  }),e=>e instanceof AggregateError&&e.cause.message==="race"&&e.errors.length===2);
  assert.equal(await text(join(dir,archive)),"foreign");
  assert.equal(await text(join(dir,hold,archive)),"zip-old");
  assert.equal(await text(join(dir,exe)),"old");
  assert.equal(await text(join(dir,receipt)),before);
  await assert.rejects(readSlots(dir),/Interrupted/);
});
test("a changed incoming tree cannot be swept into disposable scratch during rollback",async()=>{
  await using job=await temporary();
  const {dir,update}=await pair(job.path);
  const personal=join(dir,app,"personal");
  await assert.rejects(update(async(a,b)=>{
    await rename(a,b);
    if(b===join(dir,receipt))await put(personal,"mine");
  }),AggregateError);
  assert.equal(await text(personal),"mine");
  assert.equal(await text(join(dir,hold,exe)),"old");
});

const compile=version=>async stage=>{
  await mkdir(stage);
  await put(join(stage,"app"),version);
  return version;
};
test("a partial compile cannot poison first setup or the next dev launch",async()=>{
  await using job=await temporary();
  const dir=job.path,fail=()=>prepareStage(dir,async stage=>{
    await compile("partial")(stage);
    throw Error("compilation failed");
  });
  await assert.rejects(fail(),/compilation failed/);
  assert.deepEqual(await names(dir),[".scratch"]);
  assert.equal(await prepareStage(dir,compile("v1")),"v1");
  const before=await text(join(dir,stageReceipt));
  await assert.rejects(fail(),/compilation failed/);
  await assert.rejects(prepareStage(dir,compile("v2"),(a,b)=>{
    if(b===join(dir,stageReceipt))throw Error("receipt locked");
    return rename(a,b);
  }),/receipt locked/);
  assert.equal(await text(join(dir,stageReceipt)),before);
  assert.equal(await text(join(dir,".stage","app")),"v1");
  await prepareStage(dir,compile("v3"));
  assert.equal(await text(join(dir,".stage","app")),"v3");
  assert.deepEqual(await names(join(dir,".scratch")),[]);
  await clearStage(dir);
  assert.deepEqual(await names(dir),[".scratch"]);
});
test("stage and release receipts reject equal-size edits even with restored modification times",async()=>{
  await using job=await temporary();
  const {dir,update}=await pair(job.path);
  await prepareStage(job.path,compile("old"));
  const paths=[join(dir,exe),join(job.path,".stage","app")];
  for(const path of paths){await writeFile(path,"bad");await utimes(path,clock,clock);}
  await assert.rejects(update(),/modified/);
  await assert.rejects(clearStage(job.path),/modified/);
  await assert.rejects(prepareStage(job.path,compile("new")),/modified/);
  assert.deepEqual(await Promise.all(paths.map(text)),["bad","bad"]);
});
test("unpaired, unsupported and hard-linked inventories grant no ownership",async()=>{
  await using job=await temporary();
  const dir=await build(job.path,"private"),stage=join(dir,".stage"),marker=join(dir,stageReceipt);
  await assert.rejects(readSlots(dir),/不覆盖/);
  await put(join(dir,receipt),"{}");
  await assert.rejects(readSlots(dir),/Unknown receipt/);
  await mkdir(stage);
  await assert.rejects(prepareStage(dir,compile("new")),/不覆盖/);
  await put(marker,"[]");
  await assert.rejects(clearStage(dir),/Unknown receipt/);
  await rename(stage,join(dir,"elsewhere"));
  await assert.rejects(prepareStage(dir,compile("new")),/Slot list changed/);
  await rename(join(dir,"elsewhere"),stage);
  await link(marker,join(dir,"mine"));
  await assert.rejects(prepareStage(dir,compile("new")),/linked/);
  assert.equal(await text(marker),"[]");
  assert.equal(await text(join(dir,exe)),"private");
});

test("space budget counts distinct physical checkouts and refuses excess peak allocation",async()=>{
  const GB=1e9;
  assert.ok(stageReserve<0.5*GB);
  assert.deepEqual(runtimePlan([
    {name:"assets/life3d/town.glb",size:40,downloaded:false,checkout:false},
    {name:"assets/game-content/x",size:10,downloaded:true,checkout:false},
    {name:"assets/life3d/full.glb",size:100,downloaded:false,checkout:true},
    {name:"assets/source/source.blend",size:5000},
  ]),{reserve:100,cached:["assets/game-content/x"],missing:["assets/life3d/town.glb"]});
  for(const name of ["assets/life3d/**","assets/life3d/../secret","assets/life3d/1,2"])
    assert.throws(()=>runtimePlan([{name,size:10,checkout:false,downloaded:false}]),/Invalid LFS/);
  assert.ok(packageReserve(2.45*GB,0.4*GB)>=5.7*GB);
  assert.throws(()=>packageReserve(-1,0),/Invalid build size/);
  assert.throws(()=>checkBudget([{size:15*GB}],packageReserve(2.45*GB,0.4*GB)),/20 GB/);
  for(const [n,status] of [[8,"normal"],[8.01,"watch"],[10,"watch"],[15,"watch"],[15.1,"review"],[20,"review"],[20.1,"stop"]])
    assert.equal(level(n*GB),status);
  assert.throws(()=>checkBudget([{size:19*GB}],1.6*GB),/20 GB/);
  await using job=await temporary();
  const desktop=join(job.path,"desktop");
  await mkdir(desktop);await put(join(desktop,"file"),"12345");
  await symlink(desktop,join(job.path,"deps"),process.platform==="win32"?"junction":"dir");
  assert.equal(bytes(job.path),5);
  assert.deepEqual(usage([desktop,job.path,job.path]),[{path:job.path,size:5}]);
  await assert.rejects(largeJob(21*GB,[job.path]),/20 GB/);
  assert.deepEqual(await names(desktop),["file"]);
});
test("only a dead, identifiable lock owner is reclaimable",async()=>{
  await using job=await temporary();
  const desktop=join(job.path,"desktop"),lock=join(desktop,".space-lock");
  await mkdir(desktop);
  const acquire=()=>largeJob(1,[job.path]);
  const child=spawnSync(process.execPath,["--input-type=module","-e",
    'import {largeJob} from "./storage.mjs";await largeJob(1,[process.argv[1]])',job.path],
    {cwd:fileURLToPath(new URL("../",import.meta.url)),windowsHide:true});
  assert.equal(child.status,0,String(child.stderr));
  const orphan=await names(lock);
  {await using owned=await acquire();
    assert.notDeepEqual(await names(lock),orphan);
    await assert.rejects(acquire(),/遗留锁/);
  }
  await mkdir(lock);
  await assert.rejects(acquire(),/遗留锁/);
  assert.deepEqual(await names(lock),[]);
});
test("scratch disposal is by directory identity and never by wildcard",async()=>{
  await using base=await temporary();
  await assert.rejects(temporary("../elsewhere-",base.path),/prefix/);
  const swapped=await temporary("owned-",base.path);
  await rename(swapped.path,join(base.path,"moved"));
  await mkdir(swapped.path);await put(join(swapped.path,"keep"),"private");
  await assert.rejects(swapped[Symbol.asyncDispose](),/replaced/);
  await assert.rejects(async()=>{
    await using partial=await temporary("partial-",base.path);
    await put(join(partial.path,"incomplete"),"bad");
    throw Error("launch failed");
  },/launch failed/);
  assert.equal(await text(join(swapped.path,"keep")),"private");
  assert.equal((await names(base.path)).length,2);
});
