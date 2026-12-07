import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageResources } from "../resource-build.mjs";
import { contentAsset, gameAssetURL } from "../../src/adapters/game-assets.ts";
const paths=["mio.glb",...["chinatsu","rina","new_friend"].map(k=>"characters/"+k+"/rigged.glb")];
async function fixture(t){const root=await mkdtemp(join(tmpdir(),"shoujo-g0-assets-"));t.after(()=>rm(root,{recursive:true,force:true}));
  const dest=join(root,"stage"),dir=join(root,"assets/life3d");
  for(const file of paths){const fs=join(dir,file);await mkdir(join(fs,".."),{recursive:true});const b=Buffer.alloc(12);b.write("glTF");b.writeUInt32LE(2,4);b.writeUInt32LE(12,8);await writeFile(fs,b);}
  await writeFile(join(dir,"places.json"),'{"places":{}}');await writeFile(join(dir,"motions.json"),'{"clips":{}}');
  return {root,dir,dest};}
test("stage lists only deliverable files with actual byte sizes/digests, plus opt-in narrative content",async t=>{
  const {root,dest}=await fixture(t),dir=join(root,"assets/game-content/story");await mkdir(dir,{recursive:true});await writeFile(join(dir,"opening.json"),"{}");
  const m=await stageResources(root,dest);assert.equal(Object.keys(m.files).length,7);assert.deepEqual(m.files["content/story/opening.json"],{kind:"story",size:2,sha256:"44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a"});
  assert.equal(await readFile(join(dest,"content/story/opening.json"),"utf8"),"{}");});
test("unhydrated LFS or incomplete actors abort staging",async t=>{const {root,dir,dest}=await fixture(t);
  await writeFile(join(dir,"mio.glb"),"version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 120\n");await assert.rejects(stageResources(root,dest),/LFS|git lfs/);});
test("renderer resolves old 3D paths unchanged and accepts only data asset identifiers",()=>{
  assert.equal(gameAssetURL("life3d/mio.glb"),"./life3d/mio.glb");
  assert.equal(gameAssetURL(contentAsset("portraits","朝仓/澪.png")),"./content/portraits/%E6%9C%9D%E4%BB%93/%E6%BE%AA.png");
  for(const s of ["","../x","/x","x\\y","http:x","a#b","a?b","bad%20key"])assert.throws(()=>contentAsset("story",s));});
test("dev is fast/unpacked; balanced preserves opening assets, all packs them and does not duplicate originals",async t=>{
  const {root,dir}=await fixture(t),data=Buffer.alloc(512*1024);
  const desc=Buffer.from(JSON.stringify({asset:{version:"2.0"},buffers:[{byteLength:data.length}]})),j=(desc.length+3)&~3;
  const b=Buffer.alloc(28+j+data.length);b.write("glTF");b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(j,12);b.write("JSON",16);b.fill(32,20,20+j);desc.copy(b,20);b.writeUInt32LE(data.length,20+j);b.writeUInt32LE(0x004e4942,24+j);
  await mkdir(join(dir,"places"),{recursive:true});await writeFile(join(dir,"mio.glb"),b);
  for(const loc of ["room","park"])await writeFile(join(dir,"places",loc+".glb"),b);
  await writeFile(join(dir,"places.json"),JSON.stringify({places:{room:{file:"places/room.glb"},park:{file:"places/park.glb"}}}));
  for(const mode of ["raw","balanced","all"]){
    const dest=join(root,"mode-"+mode),manifest=await stageResources(root,dest,mode==="raw"?{}:{mode});
    for(const key of ["life3d/mio.glb","life3d/places/room.glb","life3d/places/park.glb"]){
      const packed=mode==="all"||(mode==="balanced"&&key.includes("park"));
      assert.equal(Boolean(manifest.files[key].storage),packed);
      assert.ok((await readFile(join(dest,key+(packed?".sgz":"")))).length>0);
      await assert.rejects(readFile(join(dest,key+(packed?"":".sgz"))),{code:"ENOENT"});
    }
  }
});
