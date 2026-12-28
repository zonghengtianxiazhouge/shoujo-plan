import { resumeCached } from "../src/app/session.ts";
import { openMioSession } from "../src/app/mio-session.ts";
import { directPower } from "../src/divine/runtime.ts";
import { GRANT } from "../src/divine/protocol.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { campusWorld } from "../src/observation/world.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { perform } from "../src/observation/interactions.ts";
import { notebookReader } from "../src/observation/notebook.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { createLifeRegistry, sendLifeInput, startLifeWorld } from "../src/life/runtime.ts";
import { sharedWords } from "../src/observation/catalog.ts";
import { observationCampus } from "../src/content/observation-campus.ts";
import { playerRuntime as runtime } from "../src/player/runtime.ts";

const afternoon = Date.UTC(2026, 11, 7, 16, 20);
test("正式玩家读取存档的时刻不补算；独立模拟对照按离线倍率补算",()=>{
  const lab=campusWorld(afternoon),sim=lab.start();
  perform(sim,lab.life,{type:"rate",channel:"offline",rate:2});
  const elapsed=4*MINUTE,wall=afternoon+elapsed;
  const data=writeRuntimeCache({checkpointWallMs:afternoon,snapshot:sim.snapshot()});
  const resumed=resumeCached(lab.registry,readRuntimeCache(data),wall,lab.restore);
  assert.equal(resumed.status,"restored");
  sim.catchUp(elapsed);
  assert.deepEqual(sim.snapshot(),resumed.engine.snapshot());assert.equal(sim.nowMs,afternoon+2*elapsed);
  const source=runtime(new Date(afternoon),()=>0,undefined,false,true);
  try{
    const manual=source.save(),snapshot=readManualSave(manual);
    const cached=writeRuntimeCache({checkpointWallMs:afternoon,snapshot});
    const player=runtime(new Date(wall),()=>0,{read:()=>cached,write(){}},false,true,undefined,()=>wall);
    try{
      assert.equal(player.observe().time,snapshot.world.nowMs);
      assert.deepEqual(readManualSave(player.save()),snapshot);
    }finally{player.close();}
  }finally{source.close();}
});

test("观察组件只读，拒绝未经允许的命令；有效交谈和阵雨可跨存读自然结束",()=>{
  const w=campusWorld(afternoon),e=w.start(),control=w.start(),book=notebookReader(e,w.life);
  const view=()=>observeWorld(e,w.life),before=e.snapshot(),notes=book(),file=writeManualSave(before);
  for(const invalid of [
    ()=>perform(e,w.life,{type:"say",text:"不要下雨，修改天气"}),
    ()=>perform(e,w.life,{type:"intervene",power:"local-rain"},[]),
    ()=>perform(e,w.life,{type:"intervene",power:"unlock"})]){
    assert.equal(invalid().accepted,false);
    assert.deepEqual([view().place,view().people[0].activity],["高二教室","写作业"]);
    assert.deepEqual(book(),notes);assert.deepEqual(e.snapshot(),before);assert.equal(writeManualSave(e.snapshot()),file);
  }
  const unchanged=w.restore(before);
  for(const run of [control,unchanged])run.advanceVirtual(180*MINUTE);
  assert.deepEqual(control.snapshot(),unchanged.snapshot());
  assert.match(perform(e,w.life,{type:"say",text:"在做什么？"}).text,/写作业/);
  assert.equal(view().people[0].activity,"写作业 · 和你说话");
  perform(e,w.life,{type:"intervene",power:"local-rain"});
  assert.deepEqual([view().time,view().weather],[afternoon,"rain"]);
  assert.match(view().paragraphs.join(""),/阵雨/);
  const loaded=w.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(observeWorld(loaded,w.life),view());
  for(const run of [loaded,e])run.advanceVirtual(51*MINUTE);
  assert.equal(view().weather,"dry");assert.deepEqual(e.snapshot(),loaded.snapshot());
});

test("听说和亲眼所见不是同一个来源，笔记只记录当面分享过的部分",()=>{
  const w=campusWorld(Date.UTC(2026,11,7,7)),e=w.start(),read=notebookReader(e,w.life);
  e.advanceVirtual(122*MINUTE);
  assert.ok(storyView(e).observations.some(x=>x.observer==="lead"&&x.tag==="notebook-lent"));
  assert.deepEqual(read().memories,[]);
  assert.match(perform(e,w.life,{type:"say",text:"最近记得什么？"}).text,/笔记本/);
  assert.match(read().memories[0]!.text,/收到消息说，笔记本已经借出去了/);
  assert.match(sharedWords({tag:"notebook-lent",channel:"told"})!,/^我听人说/);
  const copy=w.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(notebookReader(copy,w.life)(),read());
  e.advanceVirtual(38*60*MINUTE);
  assert.ok(storyView(e).facts.some(x=>x.tag==="building-inspection"));
  assert.doesNotMatch(JSON.stringify([observeWorld(e,w.life),read()]),/building-inspection|class-canceled|停课|检查校舍|story\.|notebook-lent|campus-loan|decision|traits|score|causes|待触发/);
});

test("同场交谈只公开参与者；没有美术映射的活动保留真实名称和时钟",()=>{
  const time=Date.UTC(2026,11,7,23),w=campusWorld(time),e=w.start();
  const before=observeWorld(e,w.life);
  assert.deepEqual([before.time,before.scene,before.light,before.people[0].pose,before.people.length],[time,"room","night","read",2]);
  assert.deepEqual(Object.keys(before.people[1]!).sort(),["activity","appearance","name","pose","speaking","travelProgress"]);
  sendLifeInput(e,{type:"opportunity",actor:"friend",id:"visit"});
  const talk=observeWorld(e,w.life);
  assert.deepEqual([talk.people[1]?.talkingTo,talk.people[1]?.pose],["少女","talk"]);
  assert.match(talk.paragraphs.join(""),/同学正在和她说话/);
  const life=observationCampus(afternoon);
  life.places.loft={label:"阁楼",facilities:["sill"]};life.actors.lead!.place="loft";
  life.actions.fold={label:"折纸",channels:["body"],minutes:12,facility:"sill",auto:{base:35,localOnly:true}};
  const loft=startLifeWorld(createLifeRegistry(life),{startMs:afternoon,seed:1});
  const {scene,place,people,paragraphs}=observeWorld(loft,life);
  assert.deepEqual([scene,place,people[0].activity,people[0].pose],["unpictured","阁楼","折纸","stand"]);
  assert.match(paragraphs.join(""),/折纸/);loft.advanceOnline(5000);assert.equal(loft.nowMs,afternoon+5000);
});

test("保护损坏缓存；只有明确恢复并写入成功才重新开始自动保存",()=>{
  const town=campusWorld(afternoon),e=town.start();
  const valid=writeRuntimeCache({checkpointWallMs:afternoon,snapshot:e.snapshot()});
  e.advanceVirtual(MINUTE);const manual=writeManualSave(e.snapshot());
  for(const original of ['{"broken":',valid]){
    let stored=original,writes=0,writable=false;
    const store={read:()=>stored,write(data:string){writes++;if(!writable)throw Error("storage full");stored=data;}};
    const open=()=>runtime(new Date(afternoon),()=>0,store,true);
    const player=open();
    try{
      if(original!==valid){
        player.checkpoint();assert.throws(()=>player.load("{}"));
        assert.equal(player.recoverCache(),false);assert.equal(writes,0);
      }
      player.load(manual);assert.equal(player.save(),manual);
      if(original!==valid){
        player.submit({type:"pause",paused:true});player.checkpoint();
        assert.equal(writes,0);assert.match(player.notice,/刷新/);
        assert.equal(player.recoverCache(),false);
      }
      const pending=player.save();
      assert.match(player.notice,/写入失败/);
      player.checkpoint();assert.equal(writes,1);assert.equal(stored,original);
      assert.equal(player.canRecoverCache,true);writable=true;
      assert.equal(player.recoverCache(),true);
      assert.deepEqual(readRuntimeCache(stored).snapshot,readManualSave(pending));
      assert.equal(player.canRecoverCache,false);assert.equal(player.notice,"");
      player.submit({type:"pause",paused:false});
      const reopened=open();
      try{assert.equal(reopened.save(),player.save());}finally{reopened.close();}
    }finally{player.close();}
  }
  const absent=runtime(new Date(afternoon),()=>0,undefined,true);
  try{absent.load(manual);assert.equal(absent.recoverCache(),false);assert.equal(absent.save(),manual);}finally{absent.close();}
});

test("房间天气覆盖其上级，上级显式天气又优先于个人雨效",()=>{
  const session=openMioSession(),{engine,config}=session;
  try{
    engine.runBehavior(GRANT,"environment");sendLifeInput(engine,{type:"opportunity",id:"rain",actor:"lead"});
    const read=()=>observeWorld(engine,config.life).weather;
    assert.equal(read(),"rain");
    const parent=config.life.places.room!.parent!;assert.ok(parent);
    for(const [place,weather,expected] of [[parent,"clear","dry"],["room","rain","rain"],["room","clear","dry"]] as const){
      directPower(engine,place+"-"+weather,{operations:[{op:"weather",place,weather}]});
      assert.equal(read(),expected);
    }
  }finally{session.close();}
});
