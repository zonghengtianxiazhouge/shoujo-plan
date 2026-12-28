import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {afterSchoolSample} from "../src/presentation/samples/after-school.ts";
import {isLiveOutcome,sceneIdentity} from "../src/presentation/observation-cues.ts";
import {sceneDigest} from "../src/presentation/scene-media.ts";
import {parseSceneCatalog} from "../src/presentation/catalog.ts";
import {resolveScene} from "../src/presentation/schema.ts";
import catalog from "../src/presentation/samples/after-school.catalog.json" with {type:"json"};
import original from "./fixtures/presentation/agreed.json" with {type:"json"};

test("演出逐句对照已授权文本，台词和演出指令没有插入选择",async()=>{
  const {commands,actors}=(await afterSchoolSample()).contentSnapshot;
  const lines=commands.flatMap(c=>c.kind==="line"?[[c.id,c.actorId,c.text]]:[]);
  assert.ok(lines.length>0);
  assert.deepEqual(lines,original.contentSnapshot.commands.flatMap(c=>c.kind==="line"?[[c.id,c.actorId,c.text]]:[]));
  assert.deepEqual(actors.map(a=>a.actorId),["mio","rina"]);
  assert.ok(commands.find(c=>c.kind==="stage"&&c.framing==="close-left"));
  assert.ok(commands.find(c=>c.kind==="audio"&&c.channel==="sfx"));
  assert.equal(commands.some(c=>String(c.kind)==="choice"),false);
});

test("演出引用的六份资源都有对应文件，LFS 指针和完整文件都核对清单",async()=>{
  const {resources}=await afterSchoolSample();
  assert.equal(resources.length,6);
  for(const {key,purpose,sizeBytes,sha256} of resources){
    const path=purpose==="actor"?key:"game-content/"+key.slice(8);
    const file=await readFile(new URL("../assets/"+path,import.meta.url));
    if(file.subarray(0,42).toString().startsWith("version https://git-lfs.github.com/spec/")){
      const pointer=file.toString().split(/\r?\n/);
      assert.ok(pointer.includes("oid sha256:"+sha256)&&pointer.includes("size "+sizeBytes),key);
    }else{
      assert.equal(file.length,sizeBytes,key);
      assert.equal(await sceneDigest(Uint8Array.from(file).buffer),sha256,key);
    }
  }
});

test("有对应时间线与事实的正式场次仅可播放一次；拒绝篡改、样片、回放和错档",async()=>{
  const preview=await afterSchoolSample(),registry=parseSceneCatalog(catalog);
  const compile=(mode:string,changes={})=>resolveScene({...preview,mode,timelineId:"current",sourceFactIds:["actual"],...changes},registry,sceneDigest);
  const live=await compile("live"),replay=await compile("replay"),seen=new Set<string>();
  for(const scene of [preview,replay])assert.equal(isLiveOutcome(scene,()=>true,seen),false);
  const available=(id:string,expected:string)=>isLiveOutcome(live,(branch,facts)=>branch===id&&facts.length===1&&facts[0]===expected,seen);
  assert.deepEqual([available("other","actual"),available("current","wrong"),available("current","actual")],[false,false,true]);
  seen.add(sceneIdentity(live));
  assert.equal(available("current","actual"),false);
  await assert.rejects(compile("live",{scriptHash:"0".repeat(64)}));
});
