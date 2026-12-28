import {indoorTimings,preRoll} from "./indoor-timing-proof.ts";
import assert from "node:assert/strict";
import { mkdir,readFile,writeFile } from "node:fs/promises";
import { officialTown } from "../../src/app/town-session.ts";
import { observeWorld } from "../../src/observation/adapter.ts";
import { shotFor,type Vec3 } from "../../src/life3d/catalog.ts";
import { clearRoomEdge,doorOutside,indoorAnchor,indoorFrame,roomRoute,sampleFinite } from "../../src/life3d/indoor-route.ts";
import { Playback,along,type Frame } from "../../src/life3d/playback.ts";
import { readManualRecord,writeManualSave,type PlaybackMemory } from "../../src/storage/schemas.ts";

const pack=(await readFile("assets/life3d/places.json","utf8"));
const locations=JSON.parse(pack).places, clips=JSON.parse(await readFile("assets/life3d/motions.json","utf8")).clips;
locations.room.anchors[indoorAnchor]=indoorFrame;
const town=officialTown(),{tidy,ordinaryWash,wash}=indoorTimings(town);
const frame=(world:ReturnType<typeof town.start>,memory?:PlaybackMemory,rate=1):Frame=>{
  const v=observeWorld(world,town.config.life), t=v.town!;
  return {...v,rate,town:t,shot:shotFor(t),...(memory?{memory}:{})};
};
const same=(a:Vec3,b:Vec3)=>assert.ok(a.every((x,i)=>Math.abs(x-b[i]!)<1e-7),JSON.stringify([a,b]));
function display(p:Playback,v:Frame,dt=.125){
  p.update(v);
  const c=p.advance(dt);
  const a=locations[c.shot.place].anchors[c.shot.anchor];
  const point:Vec3=c.arrival?.position??(c.shot.place==="room"&&c.shot.private?doorOutside:a.position);
  p.rendered(c.shot,point,c.arrival?.yaw??a.yaw,c.clip);
  return {time:v.time,action:v.town.action?.id,serial:v.town.action?.serial,anchor:c.shot.anchor,clip:c.clip,point,
    private:c.shot.private,phase:c.arrival?.phase,metres:c.arrival?.metres,target:c.arrival?.target};
}
const start:Vec3=[-1.5,0,-1.1], bed:Vec3=[.66,0,-1.4];
const path=roomRoute(start,bed)!;
assert.ok(path.length>2.18);
same(sampleFinite(path,-.1).position,start);
assert.equal(sampleFinite(path,path.length-.001).atEnd,false);
for(const m of [path.length,path.length+.01,10*path.length]){
  assert.equal(sampleFinite(path,m).atEnd,true);same(sampleFinite(path,m).position,bed);
}
const bath=roomRoute(bed,doorOutside)!;
assert.ok(bath.length>2.95);
assert.ok(bath.points.every((p,i)=>!i||clearRoomEdge(bath.points[i-1]!,p)));
assert.equal(roomRoute(bed,[-1.56,0,1.20]),undefined); // No route behind the bathroom door.
assert.equal(roomRoute(bed,[-1.56,0,.42]),undefined); // Old camera marker is not a walking target.

const results:Record<string,unknown>={};
for(const [name,source,first,final,duration] of [
  ["tidy",tidy,"tidy","bedding",8000],
  ["ordinaryWash",ordinaryWash,"desk","privacy",9500],
  ["privacy",wash,"bedding","privacy",9500],
] as const) {
  const {at:from,serial,open}=source,finish=from+duration;
  const w=open(), p=new Playback(clips,locations), m:PlaybackMemory={}, frames=[];
  frames.push(display(p,frame(w,m)));
  for(let t=from+125;t<=finish;t+=125){w.advanceVirtual(t-w.nowMs);frames.push(display(p,frame(w,m)));}
  assert.equal(frames[0]?.anchor,first);
  const reference=open();
  reference.advanceVirtual(duration);
  assert.deepEqual(w.snapshot(),reference.snapshot());
  results[name]={variant:source.variant,frames};
  // Natural desk departure: there is no public floor route from a chair.
  // In particular, never invent a walk from the bed in this control.
  if(name==="ordinaryWash"){
    for(const row of frames){
      const after=row.time>=from+preRoll;
      assert.equal(row.phase,undefined);
      assert.equal(row.anchor,after?"privacy":"desk");
      assert.equal(row.private,after);
      if(after){assert.equal(row.clip,"");assert.equal(row.serial,serial);}
    }
    continue;
  }
  const pathFrames=frames.filter(x=>x.phase);
  assert.ok(pathFrames.length>13);
  assert.ok(pathFrames.every(x=>!x.private && (x.clip==="walk" || x.clip==="breathe")));
  const k=frames.findIndex(x=>x.phase!==undefined);
  assert.equal(frames[k]!.time,from+preRoll);
  same(pathFrames[0]!.point,frames[k-1]!.point);
  const end=frames.findIndex((x,i)=>i>k&&x.anchor===final&&!x.phase);
  assert.ok(end>k);
  same(frames[end]!.point,name==="tidy"?bed:doorOutside);
  same(frames[end-1]!.point,frames[end]!.point);
  assert.equal(frames[end]!.private,name==="privacy");
  assert.match(frames[end]!.clip,name==="tidy"?/^make_bed/:/^$/);
  assert.equal(frames[end]!.serial,serial);
  assert.equal(m.arrival,undefined);
  assert.equal(pathFrames.length,end-k);
  assert.ok(pathFrames.every((x,i)=>!i||(x.metres??0)>=(pathFrames[i-1]!.metres??0)));
}
const v=tidy.open(), p=new Playback(clips,locations), mem:PlaybackMemory={};
display(p,frame(v,mem));
for(let i=0;i<24;i++){v.advanceVirtual(125);display(p,frame(v,mem));}
let moving=display(p,frame(v,mem),.125);
for(let i=0;i<30&&(moving.metres??0)<.50;i++){
  v.advanceVirtual(125);moving=display(p,frame(v,mem));
}
assert.ok((moving.metres??0)>=.50);
const before=moving.point;
assert.ok(mem.arrival);
v.setPaused(true);
same(display(p,frame(v,mem),.7).point,before);
const save=writeManualSave(v.snapshot(),undefined,undefined,mem.arrival);
const read=readManualRecord(save), restored=town.restore(read.snapshot);
const reader=new Playback(clips,locations);
const restoredFrame=display(reader,frame(restored,read),0);
same(restoredFrame.point,before);
assert.ok(restoredFrame.phase);
same(display(reader,frame(restored,read),.6).point,before);
for(const speed of [6,12,24]){
  const loaded=town.restore(read.snapshot);const cursor=readManualRecord(save);
  const p2=new Playback(clips,locations);same(display(p2,frame(loaded,cursor,speed)).point,before);
  loaded.setPaused(false);
  for(let elapsed=0;elapsed<12_000;elapsed+=speed*100){
    loaded.advanceVirtual(speed*100);display(p2,frame(loaded,cursor,speed),.10);
  }
  assert.equal(cursor.arrival,undefined);assert.equal(p2.current.anchor,"bedding");
}
const turn=frame(v,mem);
v.setPaused(false);
const reroute={...turn,paused:false,shot:{...turn.shot,anchor:"tidy",sequence:["tidy"]}};
const re=display(p,reroute,0);same(re.point,before);assert.equal(re.target,"tidy");
const intoBath=wash.open();
intoBath.advanceVirtual(23_000);
const privacy=town.restore(readManualRecord(writeManualSave(intoBath.snapshot())).snapshot);
const firstPrivate=display(new Playback(clips,locations),frame(privacy,{}));
assert.equal(firstPrivate.private,true);assert.equal(firstPrivate.phase,undefined);
const road=town.start();let travel:Frame|undefined;
for(let n=0;n<18*60;n++){
  const f=frame(road,{});
  if(f.town.journey&&f.shot.place==="street"){travel=f;break;}road.advanceVirtual(60000);
}
assert.ok(travel);
const roadP=new Playback(clips,locations);roadP.update(travel);
const r=roadP.advance(.05);
assert.equal(r.arrival,undefined);
assert.equal(r.shot.place,"street");assert.equal(r.clip,"walk");
assert.equal(roadP.current.reverse,travel.shot.reverse);
const a=locations.street.anchors.walkway;
const stride=clips.walk.stride;const loop=along(a,stride*r.elapsed,false);
assert.ok(loop.position.every(Number.isFinite));
const out=(process.env.SHOUJO_LIFE_OUT??"dist/life-evidence")+"/indoor-arrival";
await mkdir(out,{recursive:true});
await writeFile(out+"/arrival-sequences.json",JSON.stringify(results,null,2)+"\n");
for(const [name,source] of [["tidy",tidy],["controlled-wash",wash]]as const){
 const w=source.open();w.setRate("online",1);w.setPaused(true);
 await writeFile(out+"/fixture-"+name+".json",writeManualSave(w.snapshot()));
}
console.log("Finite ends, natural controls, controlled bed-to-door approach, 1× sampling, retarget, paused restore, 6/12/24× and street regression passed.");
