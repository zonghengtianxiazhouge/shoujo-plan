import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFile,mkdir,readFile,readdir,utimes,writeFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {pathToFileURL} from "node:url";
import {root,temporary} from "../storage.mjs";
import {publish} from "../windows-slots.mjs";
import {pointer,playerRoot} from "../player-assets.mjs";

const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
test("an installed model survives a share, offline edit and return to sharing",async()=>{
  await using job=await temporary("share-test-");
  const cwd=job.path,options={cwd,encoding:"utf8",windowsHide:true,env:{...process.env,
    GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(cwd,"empty.gitconfig"),GIT_ALLOW_PROTOCOL:"file",GIT_TERMINAL_PROMPT:"0"}};
  const git=(...args)=>execFileSync("git",args,options);
  git("init","-q");git("lfs","install","--local","--skip-repo");
  const key="life3d/town.glb",name="assets/"+key,model=join(cwd,name);
  const bytes=Buffer.from("town-model".repeat(256)),oid=sha(bytes),ref=pointer({oid,size:bytes.length});
  await put(join(cwd,".gitattributes"),"*.glb filter=lfs diff=lfs merge=lfs -text\n");
  await put(model,ref);git("add","--",".gitattributes",name);
  git("-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm","origin");
  await mkdir(join(cwd,"desktop"));
  for(const file of ["restore-assets","storage","player-assets","share-models","windows-slots"])
    await copyFile(join(root,"desktop",file+".mjs"),join(cwd,"desktop",file+".mjs"));
  await put(join(cwd,"tools/life3d/game-assets.mjs"),'export const townModels=["town.glb"];');
  const candidate=join(cwd,"build"),assets=join(candidate,"win-unpacked/resources/game-assets");
  await put(join(assets,key),bytes);
  await put(join(assets,"manifest.json"),JSON.stringify({files:{[key]:{size:bytes.length,sha256:oid}}}));
  await put(join(candidate,"Shoujo-Unpacked-1.0-x64.zip"),"fixture");
  await publish(join(cwd,"desktop/release"),candidate,undefined,{local:true});
  const installed=join(playerRoot(cwd),key);
  const share=()=>execFileSync(process.execPath,["--input-type=module","-e",
    'import {shareModels} from "./desktop/share-models.mjs";console.log(await shareModels());'],options).trim().split(/\r?\n/).at(-1);
  const restore=(...args)=>execFileSync(process.execPath,["desktop/restore-assets.mjs",...args],options);
  // Some Git LFS versions create this lazily only on the first download.
  await mkdir(join(cwd,".git/lfs/objects"),{recursive:true});
  const tree=git("write-tree"),before=await snapshot(join(cwd,".git/lfs/objects"));
  assert.deepEqual(before,[]);
  // Write the full working copy last. A Git index refresh while setting
  // up the fixture can otherwise seed the very cache we want to exclude.
  await put(model,bytes);
  assert.equal(+share(),bytes.length-ref.length);
  assert.equal(await readFile(model,"utf8"),ref);
  assert.equal(git("status","--short","--",name),"");
  assert.match(restore(),/downloaded: 0 shared: 1/);
  assert.equal(await readFile(model,"utf8"),ref);
  assert.equal(+share(),0);
  restore("--edit","town.glb");
  assert.deepEqual(await readFile(model),bytes);
  const edit=Buffer.alloc(bytes.length,13);
  await put(model,edit);
  assert.equal(+share(),0);
  assert.deepEqual(await readFile(model),edit);
  assert.deepEqual(await readFile(installed),bytes);
  await put(model,bytes);
  assert.equal(+share(),bytes.length-ref.length);
  assert.equal(git("write-tree"),tree);
  assert.deepEqual(await snapshot(join(cwd,".git/lfs/objects")),before);
  assert.deepEqual(await readFile(installed),bytes);
});
async function put(path,bytes){
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,bytes);
}
// A worktree query can itself invoke Git's clean filter. Inspect the object
// directory directly before and after each command, never via ls-files.
async function snapshot(dir,prefix=""){
  const files=[];
  for(const item of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,item.name),name=prefix+item.name;
    if(item.isDirectory())files.push(...await snapshot(path,name+"/"));
    else {
      assert.ok(item.isFile());
      const bytes=await readFile(path);
      files.push([name,bytes.length,sha(bytes)]);
    }
  }
  return files.sort();
}

test("LFS restore preserves the exact normal cache, work files, authoring pointer and config on two runs",async()=>{
  await using job=await temporary("restore-test-");
  const cwd=join(job.path,"work"),remote=join(job.path,"origin.git");
  const options={cwd,encoding:"utf8",windowsHide:true,env:{...process.env,
    GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(job.path,"empty.gitconfig"),
    GIT_ALLOW_PROTOCOL:"file",GIT_TERMINAL_PROMPT:"0"}};
  const git=(...args)=>execFileSync("git",args,options);
  await mkdir(cwd);
  git("init","-q","--bare",remote);
  git("init","-q");
  git("lfs","install","--local","--skip-repo");
  git("remote","add","origin",pathToFileURL(remote).href);
  await put(join(cwd,".gitattributes"),"*.bin filter=lfs diff=lfs merge=lfs -text\n");
  const objects=join(cwd,".git/lfs/objects");
  const files=["assets/life3d/cached.bin","assets/game-content/new.bin","assets/life3d/existing.bin","assets/source/keep.bin"]
    .map(name=>{
      const body=Buffer.from(name.repeat(480)),oid=sha(body);
      const pointer="version https://git-lfs.github.com/spec/v1\noid sha256:"+oid+"\nsize "+body.length+"\n";
      return {body,oid,pointer,path:join(cwd,name),key:[oid.slice(0,2),oid.slice(2,4),oid].join("/")};
    });
  for(const f of files)await put(f.path,f.pointer);
  git("add","--",".gitattributes","assets");
  git("-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm","Local LFS fixture");
  const [cached,missing,existing,source]=files;
  await put(join(objects,cached.key),cached.body);
  await put(join(remote,"lfs/objects",missing.key),missing.body);
  await put(existing.path,existing.body);
  // A full file with a stale stat record makes an implicit index refresh
  // run the clean filter. Prime it outside the checkout's normal store.
  git("-c","lfs.storage="+join(job.path,"priming"),"add","--","assets/life3d/existing.bin");
  await utimes(existing.path,1700000000,1700000000);
  await mkdir(join(cwd,"desktop"));
  for(const file of ["restore-assets.mjs","storage.mjs","player-assets.mjs"])
    await copyFile(join(root,"desktop",file),join(cwd,"desktop",file));
  const before=await snapshot(objects),config=await readFile(join(cwd,".git/config"));
  assert.deepEqual(before,[[cached.key,cached.body.length,cached.oid]]);
  for(const expected of [/from cache: 1 downloaded: 1/,/from cache: 0 downloaded: 0/]){
    const output=execFileSync(process.execPath,["desktop/restore-assets.mjs"],options);
    assert.match(output,expected);
    assert.deepEqual(await snapshot(objects),before);
    for(const f of [existing,cached,missing])assert.equal(sha(await readFile(f.path)),f.oid);
    assert.equal(await readFile(source.path,"utf8"),source.pointer);
    assert.deepEqual(await readFile(join(cwd,".git/config")),config);
    assert.deepEqual(await readdir(join(cwd,"desktop/.scratch")),[]);
  }
});
