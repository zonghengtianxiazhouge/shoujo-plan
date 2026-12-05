import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,readdir,mkdir,writeFile,rm,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import {compileLiveBindings} from "../tools/presentation/electron-author/live-bindings.mjs";
import {parseSceneCatalog} from "../src/presentation/catalog.ts";
const require=createRequire(import.meta.url);
function fixture(){
  const dir="content/live2d/probe/",appearanceKey=dir+"probe.model3.json";
  const model={Version:3,FileReferences:{Moc:"probe.moc3",Textures:["atlas.png"],Expressions:[{Name:"calm",File:"calm.exp3.json"}],Motions:{Cue:[{File:"blink.motion3.json"}]}}};
  const relatedKeys=["probe.moc3","atlas.png","calm.exp3.json","blink.motion3.json"].map(k=>dir+k);
  const assets=[appearanceKey,...relatedKeys].map(key=>({key,purpose:"actor",actorId:"original",sizeBytes:12,sha256:"a".repeat(64)}));
  const actor={actorId:"original",appearanceKey,displayName:"试镜角色",renderer:"live2d",expressions:["neutral","relieved"],motions:["blink"],relatedKeys};
  const catalog=parseSceneCatalog({schemaVersion:1,assetsRevision:"stage-fixture",actors:[actor],assets});
  const files=new Map([[appearanceKey,{data:Buffer.from(JSON.stringify(model))}]]);
  const binding={expressionNames:{neutral:null,relieved:"calm"},motions:{blink:{group:"Cue",index:0}},idleBlink:"blink",idleBreath:true,position:{x:0,y:0,height:2}};
  return {catalog,files,binding,key:appearanceKey};
}
test("artist expressions, exact local motions, geometry and optional idle stay bounded by MODEL3",()=>{
  const {catalog,files,binding,key}=fixture();
  const r=compileLiveBindings(catalog,files,{[key]:binding})[key];
  assert.equal(r.related["atlas.png"],"content/live2d/probe/atlas.png");assert.equal(r.expressionNames.relieved,"calm");
  assert.equal(r.unvoiced,true);
  assert.throws(()=>compileLiveBindings(catalog,files,{[key]:{...binding,unvoiced:false}}));
  assert.equal(r.motions.blink.index,0);assert.equal(r.idleBlink,"blink");assert.equal(r.idleBreath,true);
  assert.deepEqual(compileLiveBindings(catalog,files,{[key]:{...binding,restParameters:{ParamArmRest:1}}})[key].restParameters,{ParamArmRest:1});
  for(const change of [{motions:{blink:{group:"Cue",index:8}}},{expressionNames:{neutral:null,relieved:"unwritten"}},
    {position:{x:0,y:0,height:999}},{idleBlink:"not-a-clip"},{idleBreath:1},{restParameters:{notAParameter:1}},{restParameters:{ParamFake:Infinity}}]){
    assert.throws(()=>compileLiveBindings(catalog,files,{[key]:{...binding,...change}}));
  }
  assert.throws(()=>compileLiveBindings(catalog,files,{}));assert.throws(()=>compileLiveBindings(catalog,new Map(),{[key]:binding}));
});
test("ordinary stage can be built and read without an SDK, remote service or private actor",async t=>{
  const root=await mkdtemp(join(tmpdir(),"g1-stage-test-"));t.after(()=>rm(root,{recursive:true,force:true}));
  const app=join(root,"app");
  execFileSync(process.execPath,["tools/presentation/stage-electron-author-preview.mjs","--fixtures","--out",app],{stdio:"pipe"});
  assert.equal(JSON.parse(await readFile(join(app,"package.json"))).main,"main.cjs");
  const {authorHandler,ORIGIN}=require(join(app,"author-host.cjs"));
  const handler=authorHandler(app);
  const pack=await handler(new Request(ORIGIN+"/content/story/author-pack.json"));
  assert.equal(pack.status,200);const data=await pack.json();assert.deepEqual(data.appearances,{});assert.equal(data.scenes.length,2);
  assert.equal((await handler(new Request(ORIGIN+"/content/live2d/unregistered/nothing.moc3"))).status,404);
  await assert.rejects(stat(join(app,"renderer/locked-shaders")));
  await assert.rejects(stat(join(app,"assets/content/live2d")));
  assert.ok(!data.fileKeys.length);
  assert.deepEqual(data.playerScenes,[data.scenes[0].sceneInstanceId]);
  const player=await handler(new Request(ORIGIN+"/play.html"));
  assert.equal(player.status,200);
  const shell=await player.text();assert.match(shell,/class="g1-player"/);assert.doesNotMatch(shell,/id="author-file"/);
  assert.match(player.headers.get("Content-Security-Policy"),/script-src 'self'/);
  assert.equal((await handler(new Request(ORIGIN+"/play.html?scene=other"))).status,404);
  assert.equal((await handler(new Request(ORIGIN+"/g1-cubism-local/live2dcubismcore.min.js"))).status,404,"SDK-free build serves no Core");
  assert.equal((await handler(new Request(ORIGIN+"/licenses/Live2D/Core/LICENSE.md"))).status,404,"notices are ordinary bundled files, not an open file-read route");
});

test("forced early and late startup failures remove just this disposable preview profile after the process exits",async t=>{
  // No failure switches in the real app. Stub only Electron startup; create the actual private profile and run its real external post-exit janitor.
  const root=await mkdtemp(join(tmpdir(),"g1-failed-stage-"));t.after(()=>rm(root,{recursive:true,force:true}));
  const stub=`
    const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),{EventEmitter}=require("node:events");
    const here=process.cwd(),base=process.env.G1_TEST_ROOT;
    const profile=require(path.join(here,"tools/presentation/electron-author/cleanup.cjs"));
    const app=Object.assign(new EventEmitter(),{enableSandbox(){},setPath(){if(process.env.G1_TEST_FAIL==="early")throw Error("local test failure");},commandLine:{appendSwitch(){}},whenReady:async()=>{},exit(code){process.exit(code);}});
    const electron={app,protocol:{registerSchemesAsPrivileged(){}},session:{fromPartition(){throw Error("local test failure");}}};
    const code=fs.readFileSync(path.join(here,"tools/presentation/electron-author/main.cjs"),"utf8");
    vm.runInNewContext(code,{require:n=>n==="electron"?electron:n==="./author-host.cjs"?{ORIGIN:"g1-preview://author",HOME:"g1-preview://author/index.html"}:n==="./cleanup.cjs"?{
      ownPreviewProfile(){const p=profile.ownPreviewProfile();fs.writeFileSync(path.join(base,"created-name"),path.basename(p.path));return p;}
    }:require(n),process,console,__dirname:here});
  `;
  for(const fail of ["late","early"]){
    const dir=join(root,fail);await mkdir(dir);
    const keep=join(dir,"leave-normal-profile-alone");await writeFile(keep,"not owned by preview");
    const run=spawnSync(process.execPath,["-e",stub],{env:{...process.env,G1_TEST_ROOT:dir,G1_TEST_FAIL:fail,TMPDIR:dir,TMP:dir,TEMP:dir},encoding:"utf8"});
    assert.equal(run.status,1);assert.match(run.stderr,/G1 author preview could not start/);
    const name=await readFile(join(dir,"created-name"),"utf8");assert.match(name,/^shoujo-g1-author-[a-z0-9_-]{6}$/i);
    const deadline=Date.now()+8500;while((await readdir(dir)).includes(name)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,75));
    assert.ok(!(await readdir(dir)).includes(name),"orderly early exit must not leak Chromium's discarded private profile");
    assert.equal(await readFile(keep,"utf8"),"not owned by preview");
  }
});
