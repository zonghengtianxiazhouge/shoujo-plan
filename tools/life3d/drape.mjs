// Compare skin vertices at identical frames with and without spring offsets.
import {build} from "esbuild";
import assert from "node:assert/strict";
import {browserRun,report} from "./harness.mjs";
const bundle=await build({stdin:{contents:`
import {Vector3} from "three";
import {loadMio,loadCatalog} from "./src/life3d/assets.ts";
import {Mio} from "./src/life3d/mio.ts";
window.measure=async()=>{
  const [{clips},g]=await Promise.all([loadCatalog(),loadMio()]);
  const actor=new Mio(g,clips),points=[],weighted=new Set(),panels=new Set();
  const helpers=["lumbar","ribs",...["L","R"].flatMap(s=>
    ["blade","rollupper_arm","rollforearm","cuff","palm","tip","fall","ribbon"].map(id=>id+s))];
  g.scene.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const {skinWeight:w,skinIndex:j,_mio_panel:panel}=m.geometry.attributes;
    if(panel)for(let i=0;i<w.count;i++){
      panels.add(panel.getX(i));
      for(let k=0;k<4;k++)if(w.getComponent(i,k)>.01)
        weighted.add(m.skeleton.bones[j.getComponent(i,k)].name);
    }
    for(let i=0;i<w.count;i+=11){
      const name=m.skeleton.bones[j.getX(i)].name;
      if(w.getX(i)<.35)continue;
      const region=/^(hairback|fall)/.test(name)?"back":/^(hair|tip)/.test(name)?"front":
        name.startsWith("skirt")?"skirt":name==="coathem"?"coat":
        name.startsWith("ribbon")?"ribbon":name.startsWith("cuff")?"cuff":null;
      if(region)points.push({m,i,region,before:new Vector3()});
    }
  });
  for(const id of helpers)if(!weighted.has(id))throw Error("No skin influence: "+id);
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
      if(check){actor.root.updateMatrixWorld(true);for(const p of points)pos(p,p.before);}
      actor.drape.apply(dt,t,c.posture,air,name,!k);
      if(check){
        actor.root.updateMatrixWorld(true);
        for(const p of points){
          const d=p.before.distanceTo(pos(p,v))*1e3;
          max[p.region]=Math.max(max[p.region],d);
        }
      }
    }
    rows.push({name,air,max:Object.fromEntries(Object.entries(max).map(([k,v])=>[k,+v.toFixed(2)]))});
  }
  return {counts:Object.fromEntries(Object.entries(Object.groupBy(points,p=>p.region)).map(([k,v])=>[k,v.length])),rows};
};`,resolveDir:process.cwd()},bundle:true,write:false});
await browserRun(async(page,base)=>{
  await page.route("**/drape",r=>r.fulfill({contentType:"text/html",body:"<html></html>"}));
  await page.goto(base+"drape");
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const result=await page.evaluate(()=>window.measure());
  await report("drape",result);console.log(result.counts);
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
