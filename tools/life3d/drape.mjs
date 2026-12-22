// Compare skin vertices at identical frames with and without spring offsets.
import {build} from "esbuild";
import assert from "node:assert/strict";
import {browserRun,report} from "./harness.mjs";
const bundle=await build({stdin:{contents:`
import {Raycaster,Vector3} from "three";
import {loadMio,loadPlace,loadCatalog} from "./src/life3d/assets.ts";
import {Mio} from "./src/life3d/mio.ts";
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
  // Use the room mesh and bed anchor rather than a fixed height limit.
  const room=locations.room,bed=room.anchors.bed;
  const duvet=(await loadPlace(room.file)).scene.getObjectByName("SleepingDuvet");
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
  return {counts:Object.fromEntries(Object.entries(Object.groupBy(points,p=>p.region)).map(([k,v])=>[k,v.length])),rows,bedding};
};`,resolveDir:process.cwd()},bundle:true,write:false});
await browserRun(async(page,base)=>{
  await page.route("**/drape",r=>r.fulfill({contentType:"text/html",body:"<html></html>"}));
  await page.goto(base+"drape");
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result=await page.evaluate(()=>window.measure());
  await report("drape",result);console.log(result.counts);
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
