import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdir,writeFile,readFile,unlink} from "node:fs/promises";
import {join,dirname} from "node:path";
import {temporary} from "../storage.mjs";
import {notices,stageResources} from "../resource-build.mjs";
import {checkArchiveEntries,checkClientAssets} from "../verify/assets.mjs";
import {createAssetHandler} from "../host-assets.cjs";
import {illustratedLayers} from "../../src/player/atlas-files.ts";
import {contentAsset,gameAssetURL} from "../../src/adapters/game-assets.ts";
import {courtSurvey} from "../trace/build.mjs";
import {playerRoot,pointer,fingerprint,matchingPlayerFiles} from "../player-assets.mjs";
import {protectSharedSources} from "../package-win.mjs";

test("原生天光与住宅导航读取同一份边界，拒绝错误坐标与残缺模型",()=>{
  const walls=[[-220,-160,4,6,0,5,.1],[-211,-149,2,3,0,6,.5],[-200,-157,.14,.19,0,2,0]];
  function model(){
    const data=Buffer.from(JSON.stringify({scenes:[{extras:{courts:walls}}]}));
    const block=Buffer.alloc(20+data.length);
    [0x46546c67,2,block.length,data.length,0x4e4f534a].forEach((n,i)=>block.writeUInt32LE(n,4*i));
    data.copy(block,20);
    return block;
  }
  assert.deepEqual(courtSurvey(model()),walls);
  assert.throws(()=>courtSurvey(model().subarray(0,-1)),/Invalid court/);
  walls[1][1]=-590;
  assert.throws(()=>courtSurvey(model()),/Invalid court survey/);
});

async function put(file,value){
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,value);
}
const models=["town.glb","commute.glb","commute-homes.glb","commute-roads.glb","commute-block.glb","commute-rays.bin",
  "ultra-home.glb","ultra-yards.glb","ultra-dooryard.glb","ultra-campus.glb","ultra-classroom.glb","ultra-windowsill.glb","ultra-paving.glb","campus-rays.bin",
  "ultra-woodland.glb","ultra-grain.glb","ultra-lawns.glb","ultra-bank.glb","ultra-bankside.glb","ultra-signal.glb","ultra-railbed.glb","mill-rays.bin",
  "ultra-mint.glb","ultra-shiori-garden.glb","ultra-library-garden.glb","ultra-tennis.glb","ultra-delivery.glb","ultra-kiosk.glb",
  "commute-courts.glb","commute-infill.glb","commute-cycle.glb","commute-gardens.glb","training.glb","mio.glb","mio-home.glb",
  ...["chinatsu","rina","new_friend"].map(id=>"characters/"+id+"/rigged.glb")];
const desk={position:[1,2,3]};
async function sample(root){
  const source=join(root,"assets/life3d"),dest=join(root,"game-assets");
  const glb=Buffer.from([103,108,84,70,2,0,0,0,12,0,0,0]);
  for(const file of models)await put(join(source,file),glb);
  for(const file of illustratedLayers)await put(join(source,file),"RIFFtestWEBP");
  await put(join(source,"motions.json"),'{"clips":{}}');
  await put(join(source,"plan.json"),'{"sites":{}}');
  await put(join(source,"places.json"),JSON.stringify({places:{room:{file:"places/room.glb",anchors:{desk}}}}));
  await put(join(source,"places/room.glb"),"studio");
  await put(join(root,"assets/game-content/story/序章.json"),"{}");
  for(const [name,input] of Object.entries(notices)){
    await put(join(root,input),name);await put(join(dest,name),name);
  }
  const stage=()=>stageResources(root,dest);
  const check=async manifest=>{
    await put(join(dest,"manifest.json"),JSON.stringify(manifest));
    return checkClientAssets(dest,manifest,root);
  };
  return {source,dest,stage,check};
}

test("the staged catalog, packaged files, renderer URLs and host inventory agree",async()=>{
  await using job=await temporary();
  const {source,dest,stage,check}=await sample(job.path);
  const manifest=await stage(),{files}=manifest;
  const family=kind=>Object.keys(files).filter(k=>files[k].kind===kind).sort();
  assert.deepEqual(family("models"),models.map(f=>"life3d/"+f).sort());
  assert.deepEqual(family("textures"),illustratedLayers.map(f=>"life3d/"+f).sort());
  assert.deepEqual(family("config"),["life3d/motions.json","life3d/places.json","life3d/plan.json"]);
  const story=contentAsset("story","序章.json");
  assert.equal(gameAssetURL(story),"./content/story/"+encodeURIComponent("序章")+".json");
  assert.equal(gameAssetURL("life3d/mio.glb"),"./life3d/mio.glb");
  assert.deepEqual(files["content/story/序章.json"],{size:2,kind:"story",sha256:"44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a"});
  for(const key of [...family("textures"),"life3d/plan.json"])
    assert.deepEqual(await readFile(join(dest,key)),await readFile(join(job.path,"assets",key)));
  const room=async directory=>JSON.parse(await readFile(join(directory,"places.json"))).places.room;
  assert.deepEqual(await room(join(dest,"life3d")),{file:"town.glb",anchors:{desk}});
  assert.equal((await room(source)).file,"places/room.glb");
  const parity=await check(manifest);
  assert.equal(parity.matching,true);
  assert.equal(parity.assetCount,models.length+illustratedLayers.length+4);
  for(const key of ["","../x","/x","x\\y","http:x","a#b","a?b","bad%20key"])assert.throws(()=>contentAsset("story",key));
});
test("dev reads the same bytes directly, isolates generated data and rejects edits after staging",async()=>{
  await using job=await temporary();
  const {source,dest,stage}=await sample(job.path);
  const slim=join(job.path,"shell");
  const expected=await stage();
  const manifest=await stageResources(job.path,slim,{development:true});
  assert.deepEqual(manifest,expected);
  await put(join(slim,"manifest.json"),JSON.stringify(manifest));
  const dev=createAssetHandler(null,slim,join(job.path,"assets"));
  const bundled=createAssetHandler(null,slim);
  const request=name=>new Request("shoujo://game/"+name);
  for(const name of Object.keys(manifest.files)){
    const response=await dev(request(name));
    assert.equal(response.status,200,name);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(join(dest,name)));
    if(name!=="life3d/places.json")await assert.rejects(readFile(join(slim,name)),{code:"ENOENT"});
  }
  const name="life3d/mio.glb";
  assert.equal((await bundled(request(name))).status,404);
  assert.equal((await dev(request("life3d/places/room.glb"))).status,404);
  await put(join(source,"mio.glb"),Buffer.alloc(12));
  assert.equal((await dev(request(name))).status,422);
  assert.equal((await readFile(join(dest,name))).toString("ascii",0,4),"glTF");
});

test("a dev pointer borrows only the exact player model, while a release always owns its bytes",async()=>{
  await using job=await temporary();
  const {source,dest,stage}=await sample(job.path);
  const key="life3d/town.glb",work=join(source,"town.glb"),installed=join(playerRoot(job.path),key);
  const old=await readFile(work),ref={name:"assets/"+key,oid:await fingerprint(work),size:old.length,checkout:false};
  await put(installed,old);
  await put(work,pointer(ref));
  const slim=join(job.path,"shell");
  const manifest=await stageResources(job.path,slim,{development:true});
  assert.equal(manifest.files[key].fromPlayer,true);
  assert.equal((await matchingPlayerFiles(job.path,[ref])).size,1);
  await put(join(slim,"manifest.json"),JSON.stringify(manifest));
  const get=()=>new Request("shoujo://game/"+key);
  const dev=createAssetHandler(null,slim,join(job.path,"assets"));
  assert.deepEqual(Buffer.from(await (await dev(get())).arrayBuffer()),old);
  assert.equal((await createAssetHandler(null,slim)(get())).status,404);
  const independent=await stage();
  assert.equal(independent.files[key].fromPlayer,undefined);
  const candidate=join(job.path,"build");
  const path=join(candidate,"win-unpacked/resources/game-assets/manifest.json");
  await put(path,JSON.stringify(independent));
  await protectSharedSources(job.path,candidate);
  await put(path,JSON.stringify({files:{}}));
  await assert.rejects(protectSharedSources(job.path,candidate),/strand/);
  const bad=Buffer.from(old);bad[0]=0;
  await put(installed,bad);
  assert.equal((await dev(get())).status,422);
  assert.equal((await matchingPlayerFiles(job.path,[ref])).size,0);
  assert.deepEqual(await readFile(join(dest,key)),old);
  await assert.rejects(stageResources(job.path,slim,{development:true}),/incomplete/);
  await unlink(installed);
  await assert.rejects(stage(),/Missing matching asset/);
  await put(work,old);
  assert.deepEqual((await stage()).files[key],independent.files[key]);
});
test("a manifest cannot self-certify missing, undeclared, damaged or unlicensed files",async()=>{
  await using job=await temporary();
  const {stage,dest,check}=await sample(job.path);
  const manifest=await stage(),model="life3d/mio.glb",omitted="life3d/town.glb";
  const notice=Object.keys(notices)[0];
  await unlink(join(dest,notice));
  await put(join(dest,model),Buffer.alloc(manifest.files[model].size));
  delete manifest.files[omitted];
  const result=await check(manifest);
  assert.equal(result.matching,false);
  assert.deepEqual(result.missing.sort(),[notice,omitted].sort());
  assert.deepEqual(result.mismatched,[model]);
  assert.deepEqual(result.unexpected,[omitted]);
});
test("no workshop source can be cleaned as an output; incremental output removes only obsolete models",async()=>{
  await using job=await temporary();
  const {source,dest,stage}=await sample(job.path);
  const stale=["places/room.glb","places/room-art.glb","deck-table.glb"];
  for(const file of [...stale,"places/notes.txt"])await put(join(dest,"life3d",file),"before");
  await stage();
  for(const file of stale)await assert.rejects(readFile(join(dest,"life3d",file)),{code:"ENOENT"});
  assert.equal(await readFile(join(dest,"life3d/places/notes.txt"),"utf8"),"before");
  await assert.rejects(stageResources(job.path,dirname(source)),/separate/);
  assert.equal(await readFile(join(source,"places/room.glb"),"utf8"),"studio");
});
for(const [fault,value] of [["lfs","version https://git-lfs.github.com/spec/v1\n"],["truncated","glTF"],["empty",""]]){
  test("a required actor cannot be an unhydrated or broken file: "+fault,async()=>{
    await using job=await temporary();
    const {source,stage}=await sample(job.path);
    await put(join(source,models.at(-1)),value);
    await assert.rejects(stage(),/asset/);
  });
}

test("the archive must describe exactly one complete byte stream for every shipped component",async()=>{
  await using job=await temporary();
  const file=(path,value,declared=value.length)=>({type:"File",path,uncompressedSize:declared,
    async *stream(){yield value.subarray(0,1);yield value.subarray(1);}});
  const byName={"少女计划.exe":Buffer.from("current"),"resources/app.asar":Buffer.from("archive"),"large.dll":Buffer.alloc(150000,7)};
  const entries=Object.entries(byName).map(([name,bytes])=>file(name,bytes));
  for(const [name,value] of Object.entries(byName))await put(join(job.path,name),value);
  const check=list=>checkArchiveEntries(job.path,list);
  await check([{type:"Directory",path:"resources/"},...entries.toReversed()]);
  for(const entry of entries){
    const rest=entries.filter(x=>x!==entry);
    const changed=Buffer.from(byName[entry.path]);changed[changed.length-1]^=1;
    await assert.rejects(check([...rest,file(entry.path,changed)]),/ZIP content/);
    await assert.rejects(check([...rest,file(entry.path,changed.subarray(0,-1),changed.length)]),/Incomplete ZIP/);
    await assert.rejects(check([...rest,file(entry.path,changed,1)]),/ZIP size/);
    await assert.rejects(check(rest),/Missing ZIP/);
    await assert.rejects(check([...entries,entry]),/duplicate ZIP/);
  }
  await assert.rejects(check([...entries,file("../foreign",Buffer.of(1))]),/Unexpected/);
});
