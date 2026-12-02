import test from "node:test";
import assert from "node:assert/strict";
import {bindings,shotFor} from "../src/life3d/catalog.ts";
import {along,Playback,type Frame} from "../src/life3d/playback.ts";
import {main,previewPose} from "../src/life3d/preview.ts";
import {clips,places,config,moment,coverage} from "../tools/life3d/coverage.ts";

test("正式小镇各行动、两段选购、继承设施、入口和全部有向路段，都有尺度与可用动作",()=>{
  assert.deepEqual(Object.keys(bindings).sort(),Object.keys(config.actions).sort());
  assert.deepEqual(Object.keys(places).sort(),Object.keys(config.places).sort());
  assert.equal(new Set(Object.values(places).map(p=>p.file)).size,17);
  for(const [id,p] of Object.entries(places)){
    const a=main[id]!;
    assert.ok(p.anchors[a]&&clips[previewPose(id,a)],id);
    for(const [,a] of Object.entries(p.anchors)){
      assert.ok([a.yaw,a.fov,...a.position,...a.target,...a.camera].every(Number.isFinite));
      if(a.path)for(let k=1;k<a.path.length;k++){
        const [x,,z]=a.path[k]!, [u,,v]=a.path[k-1]!;
        assert.ok(Math.hypot(x-u,z-v)>.01);
      }
    }
  }
  for(const item of coverage()){
    assert.ok(item.cases.length);
    for(const row of item.cases)assert.notEqual(row.status,"验证失败",item.id+" "+row.from+"/"+row.anchor);
  }
  assert.equal(shotFor(moment("unknown","room")).generic,"通用站姿");
  const lane=places.street!.anchors.walkway!;
  assert.deepEqual(along(lane,0,false).position,lane.path![0]);
  const end=along(lane,0,true).position;
  assert.ok(end.every((x,i)=>Math.abs(x-lane.path!.at(-1)![i]!)<.001));
});

test("进入、打断、恢复、读档和加速只播放当前行动，不积压过时动作",()=>{
  const p=new Playback(clips,places);
  function send(id:string,time:number,rate=1,paused=false,progress=0,segmentStart=0){
    const base=moment(id,"room",progress);
    const town={...base,action:{...base.action!,segmentStart}};
    const v:Frame={town,shot:shotFor(town),time,rate,paused,weather:"dry"};
    p.update(v);
  }
  send("prepare",0);assert.equal(p.advance(1).clip,"write");
  send("sleep",1000);assert.equal(p.advance(.2).clip,"rise");
  assert.equal(p.advance(1.5).clip,"lie_down");
  send("shower",1300);
  assert.ok(p.advance(.08).shot.private);
  send("read",1700);assert.equal(p.advance(.4).clip,"sit_down");
  send("read",1800,120);assert.equal(p.advance(.1).clip,"read");
  send("drink",2900,120);assert.equal(p.advance(.4).clip,"drink");
  send("read",4700,120,false,.9,4600);assert.equal(p.advance(.1).clip,"flip");
  send("read",4700,120,true,.9,4600);assert.deepEqual(p.advance(1),p.advance(4));
  send("sleep",100,1);assert.equal(p.advance(.1).clip,"sleep");
  p.reset();send("store-note",0);assert.equal(p.advance(6).seconds,clips.put!.seconds);
});
