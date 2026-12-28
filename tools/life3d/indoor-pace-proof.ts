import {indoorTimings,preRoll} from "./indoor-timing-proof.ts";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import { Playback,type Frame } from "../../src/life3d/playback.ts";
import { indoorAnchor,indoorFrame,doorOutside,roomRoute,clearRoomEdge,canStandInRoom } from "../../src/life3d/indoor-route.ts";
import { indoorPace,sampleIndoorPace,settleMs } from "../../src/life3d/indoor-pace.ts";
import { shotFor,type Vec3 } from "../../src/life3d/catalog.ts";
import { writeManualSave,readManualRecord,type PlaybackMemory } from "../../src/storage/schemas.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { observeWorld } from "../../src/observation/adapter.ts";
import manifest from "../../assets/life3d/places.json" with {type:"json"};
import library from "../../assets/life3d/motions.json" with {type:"json"};
import type { Clips,Locations } from "../../src/life3d/catalog.ts";

const places=manifest.places as unknown as Locations, clips=library.clips as unknown as Clips;
places.room!.anchors[indoorAnchor]=indoorFrame;
const town=officialTown();
const {tidy,wash}=indoorTimings(town);
const t=(w:ReturnType<typeof town.start>,memory:PlaybackMemory,rate=1):Frame=>{
  const v=observeWorld(w,town.config.life);return {...v,town:v.town!,shot:shotFor(v.town!),memory,rate};
};
const rad=Math.PI/180, yawGap=(a:number,b:number)=>Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));
const gap=(a:Vec3,b:Vec3)=>Math.hypot(...a.map((v,i)=>v-b[i]!));
const at=(w:ReturnType<typeof town.start>, time:number)=>{w.advanceVirtual(time-w.nowMs);return w;};
function pose(p:Playback,v:Frame,dt=.016) {
  p.update(v);const q=p.advance(dt),a=places[q.shot.place]!.anchors[q.shot.anchor]!;
  const point=q.arrival?.position??(q.shot.private&&q.shot.place==="room"?doorOutside:a.position);
  const yaw=q.arrival?.yaw??a.yaw;p.rendered(q.shot,point,yaw,q.clip);
  return {time:v.time,clip:q.clip,anchor:q.shot.anchor,private:q.shot.private,point,yaw,
    metres:q.arrival?.metres??null,phase:q.arrival?.phase??null,seconds:q.seconds};
}
const evidence:Record<string,unknown>={};
for(const [name,source,from,to] of [
  ["bed",tidy,"tidy","bedding"],["bath",wash,"bedding","privacy"],
] as const) {
  const w=source.open(), memory:PlaybackMemory={}, p=new Playback(clips,places);
  const start=pose(p,t(w,memory)), frames=[start];
  for(let i=1;i<625;i++){
    at(w,source.at+i*16);frames.push(pose(p,t(w,memory)));
    if(frames.at(-1)!.anchor===to)break;
  }
  assert.equal(start.anchor,from);
  const phase=frames.filter(r=>r.phase);
  assert.equal(phase[0]?.time,source.at+preRoll);
  assert.equal(phase[0]?.phase,"turn");
  assert.ok(gap(start.point,phase[0]!.point)<1e-8&&yawGap(start.yaw,phase[0]!.yaw)<1e-8);
  const firstSteps=phase.findIndex(f=>f.phase==="walk")!;
  const pivot=phase.slice(0,firstSteps);
  assert.ok(pivot.length>18&&pivot.every(f=>gap(f.point,start.point)<1e-8),"stand before moving");
  const velocities=phase.slice(1).map((f,i)=>gap(f.point,phase[i]!.point)/.016);
  const rotation=phase.slice(1).map((f,i)=>yawGap(f.yaw,phase[i]!.yaw)/.016/rad);
  assert.ok(Math.max(...rotation)<314,"no yaw snap");
  assert.ok(Math.max(...velocities)<.945);
  const moving=velocities.filter(v=>v>1e-5);
  assert.ok(moving[0]!<.07&&moving[2]!<.19&&moving.at(-1)!<.06&&Math.max(...moving)>.9,
    "eases into a real stride and back to nearly zero");
  const settled=phase.filter(f=>f.phase==="align");
  assert.ok(settled.length*.016*1000>=settleMs-16);
  const last=frames.at(-1)!;
  assert.equal(last.anchor,to);assert.ok(gap(last.point,phase.at(-1)!.point)<1e-8);
  assert.ok(yawGap(last.yaw,phase.at(-1)!.yaw)<1e-8);
  assert.ok(phase.every(f=>canStandInRoom(f.point)&&!f.private));
  if(name==="bath"){assert.equal(last.clip,"");assert.ok(last.private);assert.ok(phase.every(f=>f.point[2]<=doorOutside[2]+1e-8));}
  else assert.match(last.clip,/^make_bed/);
  evidence[name]={variant:source.variant,frames,turnTimeMs:pivot.length*16,maxDegreesSecond:Math.max(...rotation),
    initialSpeed:moving[0],finalSpeed:moving.at(-1),walkSpeed:Math.max(...moving),settledMs:settled.length*16};
  console.log(name,pivot.length*16,"ms planted start",Math.max(...rotation).toFixed(1),"deg/s max",settled.length*16,"ms settled →",last.clip||"closed door");
}
// Find a real navigable corner in addition to the straight crossings.
const grids:Vec3[]=[];
for(let i=-18;i<16;i+=2)for(let j=-26;j<21;j+=3){const p:Vec3=[i/10,0,j/10]; if(canStandInRoom(p))grids.push(p);}
const corner=grids.flatMap(a=>grids.filter(b=>gap(a,b)>.65&&!clearRoomEdge(a,b)).slice(0,1).map(b=>[a,b] as const))
  .map(([a,b])=>roomRoute(a,b)).find(p=>p&&p.spans.length>1)!;
assert.ok(corner);
const scored=indoorPace(corner,0,0,.94);
assert.ok(scored.beats.some(b=>b.kind==="turn"&&b.metres>0&&b.metres<corner.length&&b.from!==b.to));
for(const interval of [16,33,125]){
  let last=0;
  for(let ms=0;ms<=scored.duration;ms+=interval){
    const sample=sampleIndoorPace(scored,ms,0);
    assert.ok(canStandInRoom(sample.position));
    assert.ok(sample.metres+1e-9>=last&&sample.metres<=corner.length+1e-9);
    last=sample.metres;
  }
  assert.ok(gap(sampleIndoorPace(scored,scored.duration+interval,0).position,corner.points.at(-1)!)<1e-8);
}

const w=tidy.open(), mem:PlaybackMemory={}, p=new Playback(clips,places);
let before=pose(p,t(w,mem));
for(let i=0;i<300;i++){
  at(w,w.nowMs+16);before=pose(p,t(w,mem));
  if(before.metres!==null&&before.metres>.65)break;
}
assert.ok(mem.arrival&&before.phase==="walk");w.setPaused(true);
const precise=readManualRecord(writeManualSave(w.snapshot(),undefined,undefined,mem.arrival));
assert.deepEqual(w.snapshot(),precise.snapshot);
const loaded=town.restore(precise.snapshot);
const reopened=pose(new Playback(clips,places),t(loaded,precise),0);
assert.ok(gap(reopened.point,before.point)<1e-8&&yawGap(reopened.yaw,before.yaw)<1e-8);
for(const bad of [{key:"unversioned"},{elapsed:-1},{elapsed:25001},{at:w.nowMs+1}]){
  assert.throws(()=>writeManualSave(w.snapshot(),undefined,undefined,{...mem.arrival!,...bad}),/室内移动记录/);
}

w.setPaused(false);
const f=t(w,mem),back={...f,shot:{...f.shot,anchor:"tidy",sequence:["tidy"]}};
const frames=Array.from({length:290},(_,i)=>pose(p,{...back,time:back.time+i*16},i? .016:0));
assert.ok(gap(frames[0]!.point,before.point)<1e-8&&yawGap(frames[0]!.yaw,before.yaw)<1e-8);
const switchStart=frames.findIndex(f=>f.phase==="walk");
assert.ok(switchStart>18&&frames.slice(0,switchStart).every(f=>gap(f.point,before.point)<1e-8&&f.phase==="turn"));
assert.ok(frames.some(f=>f.anchor==="tidy"&&f.phase===null));
evidence.retarget={before,frames};evidence.corner={points:corner.points,beats:scored.beats};
const out=process.env.SHOUJO_LIFE_OUT??"dist/life-evidence";
await mkdir(out,{recursive:true});
await writeFile(out+"/pace-trace.json",JSON.stringify(evidence,null,2));
console.log("corner, re-target 180°, same-foot pause/read, obsolete cursor rejection and inner snapshot verified");
