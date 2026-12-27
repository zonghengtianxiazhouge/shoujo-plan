import {test} from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {MINUTE,type Fact} from "../src/life/types.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {schoolWatch} from "../src/player/school-watch.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import {writeManualSave,readManualRecord,writeRuntimeCache,readRuntimeCache} from "../src/storage/schemas.ts";

const town=officialTown(),life=town.config.life;
const create=()=>town.start(undefined,"aoniwa");
const eyes=(e:ReturnType<typeof create>)=>schoolWatch(e,life,town.options.schoolPair!);

test("四人和地点只换镜头，不改时间、随机或日程；隐私动作只给门外",()=>{
  const e=create();
  e.advanceVirtual(140*MINUTE);
  const before=e.snapshot(),w=eyes(e);
  for(const target of w.options){
    w.follow(target.id);
    const v=observeWorld(e,life,target.id);
    if(target.id.startsWith("@"))assert.equal(v.town?.location,target.id.slice(1));
    else assert.equal(v.town?.id,target.id);
    if(target.id==="lead"){
      assert.deepEqual(v.paragraphs,["浴室门关着。"]);
      assert.equal(v.people[0].activity,"浴室门关着");
    }
  }
  w.follow("lead");
  assert.throws(()=>w.follow("@rina-home"));
  assert.deepEqual(observeWorld(e,life,w.sight.target),observeWorld(e,life));
  assert.deepEqual(e.snapshot(),before);
});

test("只收发声时在场的公开片段；私语、错过、旧档、切档都不能补齐见闻",async()=>{
  const e=town.start(undefined,"aoniwa-opening");e.advanceVirtual(Date.UTC(2026,11,7,7,51)-e.nowMs);
  const room=eyes(e),away=eyes(e),hidden=eyes(e),otherSite=eyes(e),switched=eyes(e);
  room.follow("@classroom");away.follow("@park");
  room.sample(true);away.sample(true);hidden.sample(false);
  otherSite.follow("@classroom");otherSite.sample(true,"park");
  switched.sample(true);switched.follow("@classroom");
  const r=bindMioSession(e,town);
  let voices=0;
  r.ordinary({async respond(request){
    const n=request.data.mind==="peer"?++voices:0;
    return {text:JSON.stringify({mind:"私下的想法",...(
      n===1?{say:"只说给你听。",do:{volume:"whisper",beat:"open"}}:
      n===2?{say:"午饭再说吧。",do:{beat:"leave"}}:{say:""})})};
  }});
  r.enablePairs();
  await r.drain();room.sample(true);
  assert.equal(room.lines.filter(l=>l.speech).length,0);
  await r.advance(2*MINUTE);r.close();
  assert.equal(voices,2);
  room.sample(true);away.sample(true);hidden.sample(true);
  otherSite.sample(true,"park");switched.sample(true,"classroom");
  assert.deepEqual(otherSite.sight.seen,[],"画面与驻点不符时不登记");
  assert.deepEqual(switched.sight.seen,[],"切换前的可见状态不能沿用到切换后的首帧");
  assert.ok(room.lines.some(l=>l.text.includes("压低声音")));
  assert.equal(room.lines.filter(l=>l.speech).length,1);
  assert.match(JSON.stringify(room.scrapbook([])),/午饭再说吧/);
  assert.doesNotMatch(JSON.stringify(room.lines),/私下的想法|只说给你听/);
  away.follow("@classroom");away.sample(true);
  assert.doesNotMatch(JSON.stringify([away.lines,hidden.lines]),/午饭再说吧/);
  const snap=e.snapshot(),s=room.sight;
  const file=writeManualSave(snap,undefined,undefined,undefined,s);
  const cache=writeRuntimeCache({snapshot:snap,checkpointWallMs:1,sight:s});
  assert.deepEqual(readRuntimeCache(cache).sight,readManualRecord(file).sight);
  const p=playerRuntime(new Date(2026,11,6),()=>0,undefined,false,true);
  p.load(file);
  assert.deepEqual(p.watch?.lines,room.lines);
  assert.throws(()=>p.load(writeManualSave(snap,undefined,undefined,undefined,{target:"lead",seen:[0]})));
  assert.deepEqual(p.watch?.lines,room.lines);
  p.load(writeManualSave(snap));
  assert.deepEqual(p.watch?.lines,[]);assert.equal(p.watch?.sight.target,"lead");
  assert.throws(()=>writeManualSave(snap,undefined,undefined,undefined,{...s,seen:[1,1]}));
  p.close();
});

test("食材在做饭中到期，当场结束预留；跨日档可恢复，不重复失败",()=>{
  // Control the shelf life, not the outcome. A longer cooking step overlaps expiry.
  const town=officialTown(),life=town.config.life;
  life.economy!.items["raw-basic"]={...life.economy!.items["raw-basic"]!,shelfMinutes:60};
  life.actions.cook={...life.actions.cook!,minutes:40};
  const e=town.start();e.advanceVirtual(60*MINUTE);
  const failures=(engine:typeof e)=>engine.snapshot().journal.filter(h=>h.id==="life.action"&&
    (h.payload as Fact).phase==="fail"&&(h.payload as Fact).reason==="reserved-supply-unavailable");
  const before=failures(e);
  assert.ok(before.some(h=>(h.payload as Fact).action==="cook"&&h.atMs===e.nowMs));
  const resumed=town.restore(e.snapshot());
  resumed.advanceVirtual(6*60*MINUTE);
  assert.deepEqual(failures(resumed),before);
});
