// Compare skin vertices at identical frames with and without spring offsets.
import {build} from "esbuild";
import assert from "node:assert/strict";
import {browserRun,report} from "./harness.mjs";
const bundle=await build({stdin:{contents:`
import {Raycaster,Vector3} from "three";
import {loadMio,loadPlace,loadCatalog} from "./src/life3d/assets.ts";
import {fetchGameAsset} from "./src/adapters/game-assets.ts";
import {survey} from "./src/life3d/walk/survey.ts";
import {Mio} from "./src/life3d/mio.ts";
import {PivotFeet} from "./src/life3d/pivot-feet.ts";
import {seatTrack} from "./src/life3d/walk/seat-track.ts";
window.measure=async()=>{
  const [{clips,locations},g]=await Promise.all([loadCatalog(),loadMio()]);
  const actor=new Mio(g,clips),points=[],weighted=new Set(),panels=new Set();
  const helpers=["lumbar","ribs",...["L","R"].flatMap(s=>
    ["blade","rollupper_arm","rollforearm","cuff","palm","tip","fall","ribbon"].map(id=>id+s))];
  g.scene.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const {skinWeight:w,skinIndex:j,_mio_panel:panel}=m.geometry.attributes;
    const drawn=m.geometry.index && new Set(m.geometry.index.array);
    if(panel)for(let i=0;i<w.count;i++){
      if(drawn&&!drawn.has(i))continue;
      panels.add(panel.getX(i));
      for(let k=0;k<4;k++)if(w.getComponent(i,k)>.01)
        weighted.add(m.skeleton.bones[j.getComponent(i,k)].name);
    }
    for(let i=0;i<w.count;i+=11){
      if(drawn&&!drawn.has(i))continue;
      const name=m.skeleton.bones[j.getX(i)].name;
      if(w.getX(i)<.35)continue;
      const region=/^(hairback|fall)/.test(name)?"back":/^(hair|tip)/.test(name)?"front":
        name.startsWith("skirtpleat")?"skirt":/^coathem[0-9]+$/.test(name)?"coat":
        name.startsWith("ribbon")?"ribbon":name.startsWith("cuff")?"cuff":null;
      if(region)points.push({m,i,region,before:new Vector3()});
    }
  });
  for(const id of helpers)if(!weighted.has(id))throw Error("No skin influence: "+id);
  for(const key of ["skirt","coat"])if(!points.some(p=>p.region===key))throw Error("No visible 08 samples: "+key);
  for(let i=0;i<=6;i++)if(!panels.has(i))throw Error("Missing garment zone: "+i);
  // The exporter writes constant tracks to keep clips interchangeable.
  // A channel name alone does not prove that a knuckle actually moves.
  for(const a of g.animations){
    const family=a.name.split("__")[0];
    const digits=["thumb01R","index01R","middle01R","ring01R","little01R"];
    const active=family==="write"||family==="draw"?digits:clips[a.name].stride?["toeL","toeR"]:[];
    for(const bone of active){
      const t=a.tracks.find(t=>t.name===bone+".quaternion");
      if(!t || !t.values.some((v,i)=>Math.abs(v-t.values[i%4])>1e-4))
        throw Error(a.name+" has no motion on "+bone);
    }
  }
  const pos=(p,v)=>p.m.getVertexPosition(p.i,v).applyMatrix4(p.m.matrixWorld);
  // In the rib pivot, Z runs up the torso. A gust must not push the
  // windward hem inward through the skirt, even if the opposite side opens.
  const rib=g.scene.getObjectByName("pivotrib08").children;
  const radius=b=>Math.hypot(b.position.x,b.position.y);
  const cases=[["walk__across",.046],["jog__pace",.046],["write__think",.003],["write__support",.003],["write__stretch",.003],
    ["read__window",.003],["sleep__dream",.003]];
  for(const k of Object.keys(clips))if(clips[k].sofaOnly||clips[k].classroomOnly)cases.push([k,.003]);
  const rows=[],v=new Vector3();
  for(const [name,air] of cases){
    const c=clips[name],max={back:0,front:0,coat:0,skirt:0,ribbon:0,cuff:0};
    actor.reset();
    for(let k=0;k<c.seconds*60;k++){
      const t=k/60,dt=k?1/60:0,check=k%6===0;
      actor.root.position.z=t*c.stride/c.seconds;
      actor.pose(name,t,dt,!k);
      actor.express(t,"Calm",0,0,t);
      const fitted=check?rib.map(radius):null;
      if(check){actor.root.updateMatrixWorld(true);for(const p of points)pos(p,p.before);}
      actor.drape.apply(dt,t,c.posture,air,name,!k);
      if(check){
        if(rib.some((b,i)=>radius(b)<fitted[i]-.0001))throw Error(name+" wind pushed knit inward at "+t);
        actor.root.updateMatrixWorld(true);
        for(const p of points){
          const d=p.before.distanceTo(pos(p,v))*1e3;
          max[p.region]=Math.max(max[p.region],d);
        }
        // Reapplying a paused frame must not compound a previous gust.
        actor.drape.restore();
        actor.root.updateMatrixWorld(true);
        for(const p of points)if(p.before.distanceTo(pos(p,v))>1e-6)
          throw Error(name+" retained an offset on "+p.region+" at "+t);
      }
    }
    rows.push({name,air,max:Object.fromEntries(Object.entries(max).map(([k,v])=>[k,+v.toFixed(2)]))});
  }
  // A longer skirt may clear both knees but come through the duvet.
  // The shipped town places the sleeping geometry at the linen instance.
  // Project the actor with the same survey as the live apartment.
  const plan=await (await fetchGameAsset("life3d/plan.json")).json();
  const bed=survey(plan,locations).room.anchors.bed;
  const duvet=(await loadPlace("town.glb")).scene.getObjectByName("asleeproom");
  const [,x,y,z,yaw]=plan.items.find(([name])=>name==="linenroom");
  duvet.position.set(x,y,z);duvet.rotation.y=yaw;
  duvet.updateWorldMatrix(true,false);
  const ray=new Raycaster(),hem=points.filter(p=>p.region==="skirt"),bedding=[];
  ray.ray.direction.set(0,-1,0);
  for(const [name,c] of Object.entries(clips)){
    if(name.split("__")[0]!=="sleep")continue;
    actor.reset();
    actor.root.position.fromArray(bed.position);
    actor.root.rotation.y=bed.yaw;
    actor.pose(name,c.seconds*.5,0,true);
    actor.root.updateMatrixWorld(true);
    let covered=0,gap=Infinity;
    for(const p of hem){
      pos(p,v);
      ray.ray.origin.set(v.x,bed.position[1]+1,v.z);
      const hit=ray.intersectObject(duvet,false)[0];
      if(hit){covered++;gap=Math.min(gap,hit.point.y-v.y);}
    }
    bedding.push({name,covered,gapMm:gap*1000});
  }
  // Relative to the seated origin: canteenTable and the closer cafe
  // window table. The last part of the motion is already above the seat.
  actor.root.position.set(0,0,0);
  actor.root.rotation.set(0,0,0);
  const hand=actor.root.getObjectByName("Mio_OriginalGeometry_1");
  const fingers=[...new Set(hand.geometry.index.array)];
  const tray=actor.root.getObjectByName("prop_tray");
  const rim=[...new Set(tray.geometry.index.array)];
  for(const [name,edge,top,depth] of [["tray_down",.3205,.7075,.073],["cup_down",.2365,.725,.082]]){
    actor.reset();
    let base=Infinity;
    const frames=Math.round(clips[name].seconds*48);
    for(let i=Math.ceil(frames*.55);i<=frames;i++){
      actor.pose(name,i/48,1/48,i===Math.ceil(frames*.55));
      actor.root.updateMatrixWorld(true);
      if(name==="tray_down"){
        base=Infinity;
        for(const j of rim)base=Math.min(base,tray.getVertexPosition(j,v).applyMatrix4(tray.matrixWorld).y);
        if(base<top-.0002)throw Error("Tray inside table at "+i);
      }
      for(const j of fingers){
        hand.getVertexPosition(j,v).applyMatrix4(hand.matrixWorld);
        if(v.z>edge&&v.y<top&&v.y>top-depth)throw Error(name+" hand inside table at "+i);
      }
    }
    if(name==="tray_down"&&Math.abs(base-top)>.0002)throw Error("Tray did not settle: "+base);
  }
  // Sample the shipped rig, not just the camera path: during a turn only
  // the swinging shoe may travel. After the last step both stay planted.
  const feet=new PivotFeet(actor.root),at=name=>actor.root.getObjectByName(name).getWorldPosition(new Vector3());
  const planted=[];
  for(const [clip,start,heading,clearance] of [
    ["sit_down",[.38,0,.87],Math.PI,0],["tray_down",[.975,0,.128],-1.456,.096],
    ["cup_down",[.946,0,.115],-1.44,.16],["rise",[-.974,0,.125],-Math.PI/2,.09]]){
    actor.reset();
    let previous,drift=0,up=0;
    for(let n=0;n<=144;n++){
      const i=clip==="rise"?144-n:n;
      const bend=Math.max(0,(i-60)/84),phase=clip==="rise"?1-bend:bend;
      const m=seatTrack(start,[0,0,0],heading,0,i/60,bend,clearance);
      actor.drape.restore();feet.restore();
      actor.root.position.fromArray(m.mount);actor.root.rotation.y=m.yaw;
      actor.pose(clip,phase*clips[clip].seconds,1/50,!n);
      if(m.feet)feet.plant(m.feet,m.yaw,clip);
      actor.drape.apply(1/50,n/50,"transition",.004,clip,!n);
      const shoes=["L","R"].map((k,j)=>{
        const lift=m.feet?.[j?"right":"left"].lift??0;
        const heel=at("foot"+k),toe=at("toe"+k);
        const last=previous?.[j];
        if(lift>.016)up=Math.max(up,heel.y);
        if(last&&!lift&&!last.lift)
          drift=Math.max(drift,heel.distanceTo(last.heel),toe.distanceTo(last.toe));
        return {lift,heel,toe};
      });
      previous=shoes;
    }
    actor.drape.restore();feet.restore();
    planted.push({clip,driftMm:drift*1000,up});
  }
  actor.root.position.setScalar(0);actor.root.rotation.y=0;
  // The game uses one skeleton for all three sets, including the sleeves.
  // Loading an incomplete set must leave the uniform ready to retry.
  actor.reset();
  const wear=actor.wardrobe;
  const [kit,home]=await Promise.all(["training.glb","mio-home.glb"].map(async file=>(await loadPlace(file)).scene));
  const source=kit.getObjectByName("Training_Top").skeleton,target=wear.uniform[0].skeleton;
  for(const key of ["hips","chest","forearmL","handR","footL"]){
    const matrix=s=>s.boneInverses[s.bones.findIndex(b=>b.name===key)].elements;
    const a=matrix(source),b=matrix(target);
    if(a.some((v,i)=>Math.abs(v-b[i])>1e-5))throw Error("PE bind mismatch: "+key);
  }
  let caught=false;
  try{wear.install({home,pe:home},()=>{});}catch(e){caught=e.message.includes("Training_Top");}
  if(!caught||actor.root.getObjectByName("Mio10_Home"))throw Error("partial outfit committed");
  wear.install({home,pe:kit},()=>{});
  const pe=actor.root.getObjectByName("Aoniwa_PE"),night=actor.root.getObjectByName("Mio10_Home");
  const head=actor.root.getObjectByName("Mio05_Head"),locks=actor.root.getObjectByName("M02_Hair");
  const surfaces=[head,locks,wear.uniform[0]].map(m=>m.geometry.attributes.position.array);
  const original=surfaces.map(p=>p.slice());
  const top=pe.getObjectByName("Training_Top"),shirt=night.getObjectByName("Mio10_Top");
  let flex=false;
  for(const mode of ["home","pe","uniform","pe","home","uniform"]){
    wear.wear(mode);
    if(pe.visible!==(mode==="pe")||night.visible!==(mode==="home")||
       wear.uniform.some(m=>m.visible!==(mode==="uniform"))||!head.visible||!locks.visible||
       pe.children.length!==5||night.children.length!==10||
       [...pe.children,...night.children].some(m=>m.skeleton!==target))throw Error("outfit switch "+mode);
    const name=mode==="pe"?"walk__gather":mode==="home"?"lesson__prop":"sit__curl";
    for(const step of [0,1,2]){
      const t=clips[name].seconds*.52+step/24,cut=step===0;
      actor.pose(name,t,1/24,cut);
      actor.express(t,"Calm",0,0,t);
      actor.drape.apply(1/24,t,clips[name].posture,.02,name,cut);
      wear.apply(name,t,1/24,clips[name].posture,cut,true);
      for(const [i,p] of surfaces.entries()){
        if(p.some(n=>!Number.isFinite(n)))throw Error("invalid vertex "+mode);
        if(i<2&&p.some((n,j)=>n!==original[i][j]))flex=true;
      }
      if(mode!=="pe"&&top.morphTargetInfluences.some(Boolean)||
         mode!=="home"&&shirt.morphTargetInfluences.some(Boolean))throw Error("stale sleeve morphs");
    }
    actor.reset();
    if(surfaces.some((p,i)=>p.some((n,j)=>n!==original[i][j])))throw Error("stale wardrobe deformation");
  }
  if(!flex)throw Error("missing hair contact");
  const face=actor.root.getObjectByName("Mio_Face");
  for(const [clip,meta] of Object.entries(clips)){
    if(!clip.startsWith("toast"))continue;
    actor.reset();
    const t=meta.seconds*.385;
    actor.pose(clip,t,0,true);
    actor.express(t,"Calm",0,0,t);
    const open=face.morphTargetInfluences[face.morphTargetDictionary.MouthA]>.5;
    if(open!==Boolean(meta.mouthContact))throw Error("Unexpected bite: "+clip);
  }
  return {counts:Object.fromEntries(Object.entries(Object.groupBy(points,p=>p.region)).map(([k,v])=>[k,v.length])),rows,bedding,planted};
};`,resolveDir:process.cwd()},bundle:true,write:false});
await browserRun(async(page,base)=>{
  await page.route("**/drape",r=>r.fulfill({contentType:"text/html",body:"<html></html>"}));
  await page.goto(base+"drape");
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result=await page.evaluate(()=>window.measure());
  await report("drape",result);console.log(result.counts);
  for(const {clip,up,driftMm} of result.planted){
    console.log(clip,"planted shoe drift (mm)",driftMm);
    assert.ok(up>.10&&driftMm<1.5,clip+" lost its footing");
  }
  assert.ok(result.bedding.length>0);
  for(const {name,covered,gapMm} of result.bedding){
    assert.ok(covered>result.counts.skirt/2,name+" missed the blanket");
    assert.ok(gapMm>0,name+" hem through duvet (mm): "+gapMm);
  }
  for(const {name,max} of result.rows){
    console.log(name,max);
    for(const d of Object.values(max))assert.ok(Number.isFinite(d));
    if(name==="lesson__doze"||name==="sleep__dream")assert.ok(Object.values(max).every(d=>d===0));
    if(name==="write__stretch"){
      assert.ok(max.cuff>0&&max.cuff<6);
      assert.ok(max.ribbon>0&&max.ribbon<18);
    }
    if(name.startsWith("walk")||name.startsWith("jog")){
      assert.ok(max.back>15&&max.back<130);
      assert.ok(max.skirt>4&&max.skirt<65);
      assert.ok(max.coat>1&&max.coat<18);
    }
  }
});
