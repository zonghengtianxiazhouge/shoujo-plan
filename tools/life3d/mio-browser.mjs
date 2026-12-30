// Run after inspect:scenes. Exercise the actual GLTFLoader, wardrobe control and shared poses.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { browserRun } from "./harness.mjs";

const bytes=await readFile("assets/life3d/mio.glb");
const gltf=JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
const {clips}=JSON.parse(await readFile("assets/life3d/motions.json","utf8"));
assert.deepEqual(gltf.animations.map(a=>a.name).sort(),Object.keys(clips).sort());
for(const a of gltf.animations){
  assert(!a.channels.some(c=>c.target.path==="weights"),a.name+" 占用了表情轨");
  const end=Math.max(...a.samplers.map(s=>gltf.accessors[s.input].max[0]));
  assert(Math.abs(end-clips[a.name].seconds)<.0001,a.name+" 时长不符");
}
const joints=new Set(gltf.skins[0].joints.map(i=>gltf.nodes[i].name));
for(const side of ["L","R"])for(const name of ["palm.thenar","forearm.press","arc.carpus.in","forearm.sleeve.out",
  "upper_arm.cap.in","shin.patella.out","hair.cascade","bow.wing","pleat.front","knit.side"])
  assert.ok(joints.has(name+"."+side),"精绑缺骨："+name+"."+side);
assert.equal(clips.stand__heart.seconds,3.5);
assert.equal(clips.write__gesture.seconds,4.125);
const face=gltf.meshes[gltf.nodes.find(n=>n.name==="Mio_Face").mesh];
const portrait=gltf.materials[face.primitives[0].material].name;
assert.equal(portrait,"Mio • Portrait","面部手绘层须单独控制城镇接触阴影");
const names=face.extras.targetNames;
assert.deepEqual([...names].sort(),["BlinkL","BlinkR","LookLeft","LookRight","LookUp","LookDown",
  "Smile","Sad","Tired","Surprise","Upset","MouthA","MouthI","MouthU","MouthE","MouthO"].sort());
const body=gltf.meshes[gltf.nodes.find(n=>n.name==="Mio_Mesh").mesh];
assert.equal(body.name,"Mio_OriginalGeometry");
assert.equal(gltf.materials[body.primitives[1].material].name,portrait,"手部与面部共用手绘图集");
assert.equal(gltf.accessors[body.primitives[0].attributes.POSITION].count,35771);
const uniform=gltf.nodes.find(n=>n.name==="Mio_Drape");
assert.equal(uniform.skin,0);
const part=name=>gltf.meshes[gltf.nodes.find(n=>n.name===name).mesh].primitives[0];
assert.equal(gltf.accessors[part("Mio05_Head").indices].count,10352*3);
assert.equal(gltf.accessors[part("Mio05_Shirt").indices].count,1149*3);
assert.equal(gltf.accessors[part("Mio09_Form").indices].count,8432*3);
assert.equal(gltf.accessors[body.primitives[0].indices].count,22078*3);
const panels=gltf.meshes[uniform.mesh].primitives;
assert.equal(panels.length,3,"百褶、腿和内衬须随校服一起切换");
for(const p of panels){
  assert.ok(gltf.accessors[p.indices].count>0);
  assert.equal(gltf.accessors[p.attributes.JOINTS_0].componentType,5123);
  assert.ok(p.attributes._MIO_PANEL!==undefined);
}
for(const id of ["pivot.skirt.08","pivot.rib.08","seat.pad.000"])assert.ok(joints.has(id),id);

// A name-only append from the 187-bone rig can play, but the skirt stays
// in its neutral shape. Check the contact layer and the loaded joints too.
const recess=gltf.animations.filter(a=>/^(scroll|toast|bread_|tray_|cup_)/.test(a.name));
assert.equal(recess.length,19);
for(const {name,channels} of recess){
  const targets=new Set(channels.map(({target:t})=>gltf.nodes[t.node].name+":"+t.path));
  const mount=name.startsWith("scroll")?"phone":name.startsWith("cup_")?"coffee":"bento";
  for(const track of ["pivot.skirt.08:rotation","skirt.pleat.000:translation","coat.hem.000:translation",
    "arc.carpus.in.R:rotation","forearm.sleeve.out.L:rotation","mount_"+mount+":translation"])
    assert.ok(targets.has(track),name+" 缺少轨道 "+track);
  if(clips[name].posture!=="stand")assert.ok(targets.has("seat.pad.000:translation"),name+" 缺少承压层");
}

await browserRun(async (page,base)=>{
  await page.goto(base+"cast.html");
  await page.waitForFunction(()=>{const s=window.castStudio?.snapshot();return s?.ready||s?.error;});
  const snapshot=()=>page.evaluate(()=>window.castStudio.snapshot());
  const initial=await snapshot();
  assert(!initial.error,initial.error);
  assert.equal(initial.selected,"mio");
  assert.deepEqual(initial.actors.map(actor=>actor.id).sort(),["chinatsu","mio","new_friend","rina"]);
  const mio=s=>s.actors.find(a=>a.id==="mio");
  assert.equal(mio(initial).source,"mio.glb");
  assert.equal(mio(initial).heightCm,151);
  const poses=await page.locator("#motion option").evaluateAll(options=>options.map(o=>o.value));
  assert.equal(poses.length,13);
  assert.equal(new Set(poses).size,poses.length);
  const outfit=page.locator("#outfit"),motion=page.locator("#motion");
  const school=[body.name,uniform.name,"Mio05_Shirt","Mio09_Form"],home=["Mio10_Home"];
  function wardrobe(snapshot,chosen="mio",alternate=false){
    assert.equal(snapshot.selected,chosen);
    assert.ok(snapshot.drawCalls>0&&snapshot.triangles>0);
    for(const actor of snapshot.actors){
      const wearing=actor.id===chosen&&alternate;
      assert.ok(actor.ready&&actor.canChange&&actor.clip===snapshot.clip);
      assert.equal(actor.outfit,wearing?"alternate":"default");
      assert.ok((wearing?actor.alternateVisible:actor.defaultVisible).length>0,actor.id);
      assert.deepEqual(wearing?actor.defaultVisible:actor.alternateVisible,[]);
      if(actor.id==="mio"){
        assert.equal(actor.mioOutfit,wearing?"pajamas":"uniform");
        assert.deepEqual(wearing?actor.alternateVisible:actor.defaultVisible,wearing?home:school);
      }
    }
  }
  const jointsOf=state=>state.actors.map(({id,hips,thigh})=>{
    for(const joint of [hips,thigh]){
      assert.ok(joint?.length===4&&joint.every(Number.isFinite),id+" 缺少髋骨或大腿采样");
    }
    return {id,hips,thigh};
  });
  const change=async id=>{
    const before=await snapshot();
    assert.ok(before.paused);
    for(const on of [true,false]){
      await outfit.setChecked(on);
      const after=await snapshot();
      wardrobe(after,id,on);
      assert.deepEqual([after.clip,after.time,after.paused],[before.clip,before.time,true]);
      assert.deepEqual(jointsOf(after),jointsOf(before),id+" / "+before.clip);
    }
  };
  wardrobe(initial);
  await page.locator("#play").click();
  for(const clip of poses){
    await motion.selectOption(clip);
    const start=await snapshot();
    assert.deepEqual([start.clip,start.time],[clip,0]);
    await change("mio");
    await page.evaluate(name=>window.castStudio.poseAt(name,.48),clip);
    const held=await snapshot();
    assert.deepEqual([held.clip,held.time],[clip,.48]);
    await change("mio");
  }
  // Select the wearer in the real studio, not by mutating the actor map.
  await page.locator("#location").selectOption("studio");
  await motion.selectOption("sit");
  await page.locator("#seek").fill("500");
  for(const {id} of initial.actors){
    await page.locator('#cast-list [data-id="'+id+'"]').click();
    const row=await snapshot();
    assert.deepEqual([row.scene,row.clip,row.time>0],["studio","sit",true]);
    await change(id);
  }
  console.log("澪："+gltf.animations.length+" 段动作、"+names.length+" 个表情；四人同屏 "+poses.length+" 段动作换装通过");
},{width:1024,height:670});
