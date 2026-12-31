import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFile,mkdir,readFile,readdir,utimes,writeFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {pathToFileURL} from "node:url";
import {root,temporary} from "../storage.mjs";

const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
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
  for(const file of ["restore-assets.mjs","storage.mjs"])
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
