import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { illustratedLayers } from "../../src/player/atlas-files.ts";
import { notices,stageResources } from "../resource-build.mjs";
import { checkClientAssets,checkArchiveEntries } from "../verify/assets.mjs";
import { temporary } from "../storage.mjs";
import { contentAsset, gameAssetURL } from "../../src/adapters/game-assets.ts";
const paths=["mio.glb","town.glb","training.glb",...["chinatsu","rina","new_friend"].map(k=>"characters/"+k+"/rigged.glb")];
async function fixture(t){const root=await mkdtemp(join(tmpdir(),"shoujo-g0-assets-"));t.after(()=>rm(root,{recursive:true,force:true}));
  const dest=join(root,"stage"),dir=join(root,"assets/life3d");
  for(const file of paths){const fs=join(dir,file);await mkdir(join(fs,".."),{recursive:true});const b=Buffer.alloc(12);b.write("glTF");b.writeUInt32LE(2,4);b.writeUInt32LE(12,8);await writeFile(fs,b);}
  await mkdir(join(dir,"atlas"));
  for(const file of illustratedLayers)await writeFile(join(dir,file),"RIFFtestWEBP");
  await writeFile(join(dir,"places.json"),'{"places":{}}');await writeFile(join(dir,"motions.json"),'{"clips":{}}');
  await writeFile(join(dir,"plan.json"),'{"sites":{}}');
  return {root,dir,dest};}
test("stage lists only deliverable files with actual byte sizes/digests, plus opt-in narrative content",async t=>{
  const {root,dest}=await fixture(t),dir=join(root,"assets/game-content/story");await mkdir(dir,{recursive:true});await writeFile(join(dir,"opening.json"),"{}");
  const m=await stageResources(root,dest);assert.equal(Object.keys(m.files).length,paths.length+illustratedLayers.length+4);
  for(const key of illustratedLayers){
    assert.equal(m.files["life3d/"+key].kind,"textures");
    assert.equal(await readFile(join(dest,"life3d",key),"utf8"),"RIFFtestWEBP");
  }
  assert.equal(m.files["life3d/town.glb"].kind,"models");
  assert.deepEqual(Object.keys(m.files).filter(k=>k.endsWith(".glb")).sort(),paths.map(f=>"life3d/"+f).sort());
  assert.equal(m.files["life3d/plan.json"].kind,"config");
  assert.equal(await readFile(join(dest,"life3d/plan.json"),"utf8"),'{"sites":{}}');
  assert.deepEqual(m.files["content/story/opening.json"],{kind:"story",size:2,sha256:"44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a"});
  assert.equal(await readFile(join(dest,"content/story/opening.json"),"utf8"),"{}");});
test("unhydrated LFS or incomplete actors abort staging",async t=>{const {root,dir,dest}=await fixture(t);
  await writeFile(join(dir,"mio.glb"),"version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 120\n");await assert.rejects(stageResources(root,dest),/LFS|git lfs/);});
test("client inventory rejects missing requirements, unregistered files and same-size corruption",async t=>{
  const {root,dest}=await fixture(t);
  const manifest=await stageResources(root,dest);
  for(const [name,source] of Object.entries(notices)){
    await mkdir(join(root,source,".."),{recursive:true});
    await writeFile(join(root,source),name);
    await writeFile(join(dest,name),name);
  }
  const check=async()=>{
    await writeFile(join(dest,"manifest.json"),JSON.stringify(manifest));
    return checkClientAssets(dest,manifest,root);
  };
  assert.equal((await check()).matching,true);
  const file="life3d/town.glb";
  await writeFile(join(dest,file),Buffer.alloc(manifest.files[file].size));
  assert.deepEqual((await check()).mismatched,[file]);
  delete manifest.files[file];
  const partial=await check();
  assert.equal(partial.matching,false);
  assert.deepEqual(partial.missing,[file]);assert.deepEqual(partial.unexpected,[file]);
});
test("a valid ZIP still needs the exact current executable, ASAR and all companion bytes",async()=>{
  await using job=await temporary();
  const root=job.path;
  await mkdir(join(root,"resources"));
  const file=(path,value)=>({path,type:"File",uncompressedSize:Buffer.byteLength(value),
    stream:async function*(){yield Buffer.from(value);}});
  const exe=file("少女计划.exe","current"),asar=file("resources/app.asar","current"),dll=file("test.dll","x".repeat(150000));
  for(const item of [exe,asar,dll])for await(const bytes of item.stream())await writeFile(join(root,item.path),bytes);
  await checkArchiveEntries(root,[exe,asar,dll]);
  for(const list of [
    [exe,file(asar.path,"another"),dll],[file(exe.path,"another"),asar,dll],
    [exe,asar],[exe,asar,dll,exe],[exe,asar,dll,file("../extra","x")],
    [exe,{...file(asar.path,"short"),uncompressedSize:7},dll],
  ])await assert.rejects(checkArchiveEntries(root,list),/ZIP/);
});
test("renderer resolves registered 3D paths and accepts only data asset identifiers",()=>{
  assert.equal(gameAssetURL("life3d/mio.glb"),"./life3d/mio.glb");
  assert.equal(gameAssetURL(contentAsset("portraits","朝仓/澪.png")),"./content/portraits/%E6%9C%9D%E4%BB%93/%E6%BE%AA.png");
  for(const s of ["","../x","/x","x\\y","http:x","a#b","a?b","bad%20key"])assert.throws(()=>contentAsset("story",s));});

test("town packaging keeps local contact anchors, but retires workshop links and stale physical sets",async t=>{
  const {root,dir,dest}=await fixture(t);
  const source={version:1,places:{room:{file:"places/room.glb",anchors:{desk:{position:[1,2,3]}}}}};
  await writeFile(join(dir,"places.json"),JSON.stringify(source));
  const target=join(dest,"life3d");
  await mkdir(join(target,"places"),{recursive:true});
  const retired=["places/room.glb","places/room-art.glb","deck-table.glb"];
  for(const name of retired)await writeFile(join(target,name),"retired");
  await writeFile(join(target,"places","notes.txt"),"keep");
  const {files}=await stageResources(root,dest);
  for(const name of retired){
    assert.ok(!files["life3d/"+name]);
    await assert.rejects(readFile(join(target,name)),{code:"ENOENT"});
  }
  assert.equal(await readFile(join(target,"places","notes.txt"),"utf8"),"keep");
  const catalog=await readFile(join(target,"places.json"));
  assert.equal(files["life3d/places.json"].size,catalog.length);
  assert.deepEqual(JSON.parse(catalog).places.room,{...source.places.room,file:"town.glb"});
  assert.deepEqual(JSON.parse(await readFile(join(dir,"places.json"))),source);
});

test("staging into the asset source itself must not remove workshop models",async t=>{
  const {root,dir}=await fixture(t);
  const table=join(dir,"deck-table.glb");
  await writeFile(table,"authored");
  await assert.rejects(stageResources(root,join(root,"assets")),/Not a separate place output/);
  assert.equal(await readFile(table,"utf8"),"authored");
});
