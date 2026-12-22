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

test("public G1 uses the unchanged authorized dialogue, real pinned assets and two actors; no player choice",async()=>{
  const scene=await afterSchoolSample(), cues=scene.contentSnapshot.commands, originals=original.contentSnapshot.commands;
  assert.deepEqual(cues.filter(c=>c.kind==="line").map(c=>[c.id,c.actorId,c.text]),originals.filter(c=>c.kind==="line").map(c=>[c.id,c.actorId,c.text]));
  assert.deepEqual(scene.contentSnapshot.actors.map(a=>a.actorId),["mio","rina"]);
  assert.ok(cues.some(c=>c.kind==="stage"&&c.framing==="close-left"));
  assert.ok(cues.some(c=>c.kind==="audio"&&c.channel==="sfx"));
  assert.equal(scene.resources.length,6);
  for(const resource of scene.resources){
    const path=resource.purpose==="actor"?resource.key:"game-content/"+resource.key.slice(8);
    const bytes=await readFile(new URL("../assets/"+path,import.meta.url));
    // Fresh Git checkouts may intentionally have only LFS pointers. In that case verify the pointer:
    // the packaged/real-browser verification below separately requires the exact real bytes.
    if(bytes.subarray(0,42).toString().startsWith("version https://git-lfs.github.com/spec/")){
      assert.match(bytes.toString(),new RegExp("oid sha256:"+resource.sha256));assert.match(bytes.toString(),new RegExp("size "+resource.sizeBytes));
    }else{assert.equal(bytes.length,resource.sizeBytes);assert.equal(await sceneDigest(Uint8Array.from(bytes).buffer),resource.sha256);}
  }
});
test("no fixture/replay/stale/duplicate/altered script can be presented as a current NPC outcome",async()=>{
  const p=await afterSchoolSample(),c=parseSceneCatalog(catalog),shown=new Set<string>();
  assert.equal(isLiveOutcome(p,()=>true,shown),false);
  const input={...p,mode:"live",timelineId:"comparison",sourceFactIds:["resolved-npc-interaction"]};
  const live=await resolveScene(input,c,sceneDigest);
  assert.equal(isLiveOutcome(live,()=>false,shown),false);
  assert.equal(isLiveOutcome(live,(timeline,facts)=>timeline==="comparison"&&facts[0]==="resolved-npc-interaction",shown),true);
  shown.add(sceneIdentity(live));assert.equal(isLiveOutcome(live,()=>true,shown),false);
  const replay=await resolveScene({...input,mode:"replay"},c,sceneDigest);
  assert.equal(isLiveOutcome(replay,()=>true,new Set()),false);
  await assert.rejects(()=>resolveScene({...input,scriptHash:"0".repeat(64)},c,sceneDigest));
});
