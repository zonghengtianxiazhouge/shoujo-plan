import test from "node:test";
import assert from "node:assert/strict";
import {bindings,shotFor,familyOf} from "../src/life3d/catalog.ts";
import {compose,period,sample,setting,transfer} from "../src/life3d/routine.ts";
import {along,Playback,type Frame} from "../src/life3d/playback.ts";
import {ViewTime} from "../src/life3d/view-time.ts";
import {main,previewPose} from "../src/life3d/preview.ts";
import {clips,places,config,moment,coverage} from "../tools/life3d/coverage.ts";
import {contexts} from "../tools/life3d/decks.ts";
import {Group,Quaternion,Vector3} from "three";
import {Attention} from "../src/life3d/attention.ts";
import {Company} from "../src/life3d/company.ts";
import type {CastActor} from "../src/life3d/cast-actor.ts";
import type {Mio} from "../src/life3d/mio.ts";
import type {SchoolHands} from "../src/life3d/walk/school-hands.ts";
import {Spring} from "../src/life3d/drape.ts";
import {officialTown} from "../src/app/town-session.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {readManualRecord,readManualSave,readRuntimeCache,writeManualSave,writeRuntimeCache,type PlaybackMemory} from "../src/storage/schemas.ts";

test("同桌转向对方：按世界竖轴转头，暂停逐帧不叠加，转开后还原原动作",()=>{
  const root=new Group(),neck=new Group(),head=new Group();
  neck.name="neck";head.name="head";root.add(neck);neck.add(head);
  root.rotation.y=.71;neck.rotation.x=.1;head.rotation.z=-.15;
  const look=new Attention(root),pose=()=>head.getWorldQuaternion(new Quaternion());
  const base=pose(),aim=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-.87).multiply(base);
  for(let i=0;i<12;i++){
    look.restore();look.look(-.87);assert.ok(pose().angleTo(aim)<1e-6);
  }
  look.restore();look.look(0);assert.ok(pose().angleTo(base)<1e-6);
});

test("同一路径上真正赴约的人一起移动；路过的同学仍用自己的位置",()=>{
  const company=new Company(()=>{}),proxy=new Group(),place=places.river!,anchor=place.anchors.walkway!;
  const view=moment("riverside","river"),peer={id:"visitor",name:"同学",action:"riverside"};
  const update=(partners:string[])=>company.update({...view,present:[peer],
    action:{...view.action!,partners}},place,anchor,clips);
  update([peer.id]);
  assert.equal(company.sideBySide,true);
  const friend=company.group.children[0]!;
  for(const d of [0,7,18,18,40]){
    const point=along(anchor,d,false);
    proxy.position.set(...point.position);proxy.rotation.y=point.yaw;
    company.follow(proxy,"walk");
    assert.ok(Math.abs(friend.position.distanceTo(proxy.position)-Math.hypot(.64,.71))<1e-6);
    assert.equal(friend.rotation.y,point.yaw);
  }
  update([]);
  assert.equal(company.sideBySide,false);
  company.follow(proxy,"walk");
  assert.deepEqual(company.group.children[0]!.position.toArray(),place.peers![0]);
  company.dispose();
});

test("一起挑书时共用同一排架子；一人离开去结账后不再拼成合照",()=>{
  const company=new Company(()=>{}),place=places.bookstore!,anchor=place.anchors.shelves!;
  const view=moment("browse-books","bookstore"),proxy=new Group();
  proxy.position.fromArray(anchor.position);proxy.rotation.y=anchor.yaw;
  const update=(action:string)=>company.update({...view,present:[{id:"visitor",name:"同学",action}],
    action:{...view.action!,partners:["visitor"]}},place,anchor,clips);
  update("browse-books");company.follow(proxy,"browse");
  assert.equal(company.sideBySide,true);
  const friend=company.group.children[0]!;
  assert.ok(Math.abs(proxy.position.distanceTo(friend.position)-Math.hypot(.94,.2))<1e-6);
  assert.equal(friend.rotation.y,anchor.yaw);
  update("buy-novel");
  assert.equal(company.sideBySide,false);
  company.dispose();
});

test("教室同学反序加载与缓存重入时，暂停动作采样仍按各自的投影席位错开",async()=>{
  const game=officialTown(),engine=game.start(undefined,"aoniwa");
  engine.advanceVirtual(865*60000);engine.setPaused(true); // 周一 08:25
  const view=observeWorld(engine,game.config.life).town!,place=places.classroom!;
  assert.equal(view.location,"classroom");
  const company=new Company(()=>{}),ids=["chinatsu","rina","new_friend"] as const;
  const update=()=>company.update(view,place,place.anchors.desk!,clips);
  const samples=new Map<string,number>(),finish=new Map<string,()=>void>();
  for(const id of ids){
    const actor={id,root:new Group(),clips:new Map(),wear(){},pose(){},free(){},dynamics:{clear(){}}} as unknown as CastActor;
    company["models"].set(id,new Promise(resolve=>finish.set(id,()=>{
      company["loaded"].set(id,actor);resolve(actor);
    })));
    company["hands"].set(id,{restore(){},reset(){},apply(_root,_clips,_action,at){samples.set(id,at);}} as SchoolHands);
  }
  const sample=()=>{
    samples.clear();
    company.tick(3,0,false,{mio:{} as Mio,clips,id:"lesson",time:1,step:false,now:engine.nowMs});
    return ids.map(id=>samples.get(id));
  };
  update();
  const reverse=[...ids].reverse();
  for(const id of reverse){
    finish.get(id)!();
    await company["models"].get(id);
    if(id==="new_friend")assert.equal(sample()[2],3+3*1.571); // 诗织先到，也不占用千夏的相位。
  }
  assert.deepEqual(company.castAssets,reverse);
  const cold=sample();
  company.reset();update();
  assert.deepEqual(company.castAssets,ids);
  assert.deepEqual(cold,sample());
  assert.deepEqual(cold,[1,2,3].map(slot=>3+slot*1.571));
  company.dispose();
});

function trajectory(rate:number) {
  const game=officialTown();
  let engine=game.start();
  engine.setRate("online",rate);
  const origin=engine.nowMs;
  return {
    at(minutes:number,load=false):Frame {
      engine.advanceVirtual(origin+Math.round(minutes*60000)-engine.nowMs);
      if(load)engine=game.restore(readManualSave(writeManualSave(engine.snapshot())));
      const v=observeWorld(engine,game.config.life),town=v.town!;
      return {...v,town,shot:shotFor(town)};
    },
    purchases:()=>engine.historyBetween(origin,engine.nowMs,new Set(["life.resource"]))
      .map(e=>e.payload as {actor:string;source:string;resource:string;delta:number})
      .filter(e=>e.actor==="lead"&&e.source==="purchase:staples"),
  };
}

test("从静止教室继续时，动作只走点击后的时间；旧回调、等待绘制和重入都不补暂停时长",()=>{
  const view=trajectory(1).at(865),pose=new Playback(clips,places),timer=new ViewTime();
  const draw=(at:number)=>{
    const elapsed=pose.advance(timer.seconds(at)).elapsed;
    timer.drawn(at);
    return elapsed;
  };
  pose.update({...view,paused:true});
  const paused=draw(1000);
  assert.equal(draw(1200),paused);
  pose.update({...view,paused:false});
  timer.resume(1380);
  assert.equal(timer.staleResume(1379),true);
  assert.equal(timer.staleResume(1380),true); // The callback at 1379 did not draw.
  assert.equal(timer.staleResume(1382),false);
  assert.ok(Math.abs(draw(timer.staleResume(1380)?1383:1380)-paused-.003)<1e-8);
  assert.equal(timer.staleResume(1381),false);
  assert.ok(Math.abs(draw(1381)-paused-.003)<1e-8);
  assert.ok(Math.abs(draw(1385)-paused-.005)<1e-8);
  pose.update({...view,paused:true});
  assert.ok(Math.abs(draw(1600)-paused-.005)<1e-8);
  pose.update({...view,paused:false});
  timer.resume(1760);
  assert.equal(timer.seconds(1763),.003); // A skipped draw does not consume motion.
  assert.ok(Math.abs(draw(1768)-paused-.013)<1e-8);
  assert.equal(timer.seconds(2000),.1);
  timer.resume(2080);timer.reset();timer.resume(2100);
  assert.equal(timer.staleResume(2070),false);
  assert.equal(timer.seconds(2300),0);
});

test("正式超市：柜台首帧、跨入口三秒及中途读档只定位本段，交易只结算一次",()=>{
  const game=trajectory(1),p=new Playback(clips,places),gap=new Playback(clips,places);
  const entry=1096.25;
  const shelf=game.at(entry-2.5/60);
  gap.update(shelf);
  assert.equal(gap.advance(0).elapsed,shelf.town.action!.progress*period);
  p.update(game.at(entry-.5/60));
  assert.equal(p.current.anchor,"shelves");
  const counter=game.at(entry);
  assert.equal(counter.town.action!.id,"staples");
  assert.equal(counter.town.action!.progress,.45);
  assert.equal(p.update(counter),false);
  const first=p.advance(0);
  assert.deepEqual([first.shot.anchor,first.clip,first.elapsed],["counter","buy",0]);
  p.reset();p.update(game.at(entry,true));
  assert.deepEqual(p.advance(0),first);
  assert.equal(gap.update(game.at(entry+.5/60)),true);
  const late=gap.advance(0);
  assert.equal(late.clip,"buy");assert.ok(Math.abs(late.elapsed-.5)<1e-8);
  // At 1× the till lasts 165 s, longer than one deck. A just-finished
  // payment must not reappear when that interval is mapped to 120 s.
  assert.notEqual(p.advance(5).clip,"buy");
  p.reset();p.update(game.at(entry+5/60,true));
  assert.notEqual(p.advance(0).clip,"buy");
  p.reset();p.update(game.at((entry+1099)/2,true));
  const mid=p.advance(0);
  assert.ok(Math.abs(mid.elapsed-period/2)<1e-8);
  assert.match(mid.clip,/^buy__/);
  assert.match(p.advance(period/2+.1).clip,/^buy__/);
  assert.deepEqual(game.purchases(),[]);
  p.update(game.at(1099,true));
  assert.notEqual(p.current.anchor,"counter");
  const entries=game.purchases();
  assert.deepEqual(entries.map(e=>e.resource),["cny","raw-basic"]);
  assert.ok(entries[0]!.delta<0);assert.equal(entries[1]!.delta,1);
});

test("正式晚饭到睡觉：30× 连续起身躺下，三秒慢帧、读档和 120× 直达睡姿",()=>{
  const game=trajectory(30),p=new Playback(clips,places),gap=new Playback(clips,places);
  const dinner=game.at(263.8);
  assert.equal(dinner.town.action!.id,"eat-home");
  gap.update(dinner);p.update(dinner);
  for(let i=1;i<=6;i++){
    const frame=game.at(263.8+i*.25);
    assert.equal(p.update(frame),false);
    if(i===6){
      assert.equal(frame.town.action!.id,"sleep");
      assert.equal(gap.update(frame),true);
      assert.equal(familyOf(gap.advance(0).clip),"sleep");
    }
    p.advance(.5);
  }
  assert.equal(p.advance(0).clip,"rise");
  assert.equal(p.advance(.5).clip,"lie_down");
  assert.equal(familyOf(p.advance(4).clip),"sleep");
  p.reset();p.update(game.at(265.3,true));
  assert.deepEqual(p.advance(0),gap.advance(0));
  const fast=trajectory(120);
  p.reset();p.update(fast.at(264));
  assert.equal(p.update(fast.at(265)),false);
  assert.equal(familyOf(p.advance(0).clip),"sleep");
});

test("正式速写：坐下再拿笔，正常收尾保留纸上痕迹，放下铅笔起身后才切水池",()=>{
  const game=trajectory(30),p=new Playback(clips,places);
  p.update(game.at(138.8));p.advance(.2);
  p.update(game.at(139));
  assert.equal(p.advance(.1).clip,"arrive_sketch");
  assert.equal(familyOf(p.advance(4.5).clip),"draw");
  for(let i=1;i<52;i++){
    p.update(game.at(139+i*.5));p.advance(1);
  }
  const page=p.advance(0);assert.ok(page.ink?.length);
  p.update(game.at(165));
  const leave=p.advance(.3);
  assert.equal(leave.clip,"leave_sketch");
  assert.equal(leave.shot.anchor,"desk");
  assert.deepEqual(leave.ink,page.ink);
  assert.equal(p.advance(4).shot.anchor,"sink");
});

test("同一动作已播的位置随档携带；换速、暂停或打开新播放器都不会重付",()=>{
  for(const [minute,id,serial] of [[1096.25,"staples",22],[1471,"buy-novel",37],[14090.7355667,"buy-lunch",314]] as const){
    const game=officialTown(),e=game.start();
    e.advanceVirtual(Math.round(minute*60000));
    const start=e.snapshot();
    for(const [before,after] of [[1,30],[1,120],[1,1],[30,30],[120,120]]){
      const run=game.restore(start), memory:PlaybackMemory={}, p=new Playback(clips,places);
      const frame=(store:PlaybackMemory):Frame=>{
        const v=observeWorld(run,game.config.life),town=v.town!;
        return {...v,town,shot:shotFor(town),memory:store};
      };
      run.setRate("online",before!);p.update(frame(memory));
      assert.deepEqual([p.advance(0).clip,frame(memory).town.action!.serial],["buy",serial]);
      // A 120× till may finish the whole action before the gesture ends.
      const steps=before===1?50:5;
      for(let i=0;i<steps;i++){
        run.advanceVirtual(100*before!);p.update(frame(memory));p.advance(.1);
      }
      const last=p.advance(0);
      if(before===1)assert.match(last.clip,/^buy__/);
      run.setRate("online",after!);run.setPaused(id!=="staples");p.update(frame(memory));
      const file=writeManualSave(run.snapshot(),undefined,memory.transfer);
      const saved=readManualRecord(file),cold=new Playback(clips,places);
      const cached=readRuntimeCache(writeRuntimeCache({checkpointWallMs:0,snapshot:saved.snapshot,...memory}));
      assert.deepEqual(cached.transfer,saved.transfer);
      cold.update(frame({transfer:saved.transfer!}));
      assert.deepEqual(cold.advance(0),last,id+" "+before+"→"+after);
      if(before===1){
        cold.reset();cold.update(frame({}));
        assert.match(cold.advance(0).clip,/^buy__/,"无播放书签的旧档也不从头付款");
      }
      const earlier=game.restore(start),v=observeWorld(earlier,game.config.life),town=v.town!;
      cold.reset();cold.update({...v,town,shot:shotFor(town),memory:{}});
      assert.equal(cold.advance(0).clip,"buy"); // actual rewind before payment
      const next={...town,action:{...town.action!,serial:serial+1}};
      cold.reset();cold.update({...v,time:run.nowMs,town:next,shot:shotFor(next),memory});
      assert.equal(cold.advance(0).clip,"buy"); // same shop, different purchase
    }
  }
});

test("正式小镇各行动、两段选购、继承设施、入口和全部有向路段，都有尺度与可用动作",()=>{
  assert.deepEqual(Object.keys(bindings).sort(),Object.keys(config.actions).sort());
  assert.deepEqual(Object.keys(places).sort(),Object.keys(config.places).sort());
  const files=new Set(Object.values(places).map(p=>p.file));
  assert.equal(files.size,18);
  assert.equal(files.delete("places/bakery.glb"),true);
  assert.equal(files.size,17);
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

test("正式观察的私密行动只取门外镜头；并行喝水也不能打开浴室镜头",()=>{
  for(const place of ["room","chinatsu-home","rina-home","shiori-home"]){
    for(const id of ["wash","shower"]){
      const town=moment(id,place);
      const shot=shotFor({...town,concurrent:[moment("drink",place).action!]});
      assert.ok(places[place]!.anchors.privacy);
      assert.equal(shot.private,true);
      assert.equal(shot.anchor,"privacy");
      assert.deepEqual(shot.sequence,[]);
    }
  }
});

test("进入、打断、恢复、读档和加速只播放当前行动，不积压过时动作",()=>{
  const p=new Playback(clips,places);
  function send(id:string,time:number,rate=1,paused=false,progress=0,segmentStart=0){
    const base=moment(id,"room",progress);
    const town={...base,action:{...base.action!,segmentStart}};
    const v:Frame={town,shot:shotFor(town),time,rate,paused,weather:"dry"};
    p.update(v);
  }
  send("prepare",0);assert.equal(p.advance(1).clip,"write__alt_base");
  send("sleep",1000);assert.equal(p.advance(.2).clip,"rise");
  assert.equal(p.advance(1.5).clip,"lie_down");
  send("shower",1300);
  assert.ok(p.advance(.08).shot.private);
  send("read",1700);assert.equal(p.advance(.4).clip,"sit_down");
  send("read",1800,120);assert.equal(familyOf(p.advance(.1).clip),"read");
  send("drink",2900,120);assert.equal(p.advance(.4).clip,"drink");
  send("read",4700,120,false,.9,4600);
  assert.equal(p.advance(.1).elapsed,.2); // same serial resumes the interrupted page
  send("read",4700,120,true,.9,4600);assert.deepEqual(p.advance(1),p.advance(4));
  send("sleep",100,1);assert.equal(familyOf(p.advance(.1).clip),"sleep");
  p.reset();send("store-note",0);
  assert.equal(p.advance(.1).clip,"put");
  assert.ok(p.advance(6).clip.startsWith("put__"));
});

test("每种持续编排：两分钟，首分钟无重复，跨轮不连抽；步态沿路径保持整步",()=>{
  for(const {sequence:seq,venue} of contexts()){
    const list=seq.join(),base=seq[0]!,m=clips[base]!;
    assert.ok(m.loop||transfer(base));
    const orders=new Set<string>();
    for(let s=0;s<24;s++){
      const key=list+s;
      let last="";
      for(let round=0;round<3;round++){
        const plan=compose(clips,seq,key,round,s%2,venue,s%3===0),seen=new Set<string>();
        if(!s)assert.deepEqual(compose(clips,seq,key,round,0,venue,true),plan);
        orders.add(plan.map(b=>b.clip).join());
        let t=0;
        for(const b of plan){
          const c=clips[b.clip]!;
          if(c.classroomOnly)assert.equal(venue,"class");
          if(c.sofaOnly)assert.equal(venue,"sofa");
          assert.ok(seq.includes(familyOf(b.clip)));
          assert.equal(c.posture,m.posture);
          assert.equal(b.start,t);assert.ok(b.end>t);t=b.end;
          assert.notEqual(b.clip,last);last=b.clip;
          if(b.start<=60)assert.ok(!seen.has(b.clip),key+" "+b.clip+" at "+b.start);
          seen.add(b.clip);
          if(m.stride){
            assert.equal((b.end-b.start)%c.seconds,0);
            assert.ok(Math.abs(m.stride/m.seconds-c.stride/c.seconds)<1e-5);
          }
        }
        assert.equal(t,period);
        const sourceSeconds=[...seen].reduce((n,id)=>n+clips[id]!.seconds,0);
        assert.ok(sourceSeconds>60,key+" unique clip time "+sourceSeconds);
        if(seq.includes("read"))assert.ok(seen.has("read__turn")||seen.has("flip"));
        if(transfer(base))assert.equal(plan.filter(b=>b.clip===base).length,round?0:1);
      }
    }
    assert.ok(orders.size>=12,"抽取顺序缺少变化："+list);
  }
});

test("备课和速写逐笔累计，换页才擦掉，下一页内容不同；任意跳转可重建",()=>{
  for(const id of ["write","draw"]){
    const a=compose(clips,[id],"lead",0),b=compose(clips,[id],"lead",1);
    const marks=a.filter(x=>clips[x.clip]!.strokes).map(x=>x.clip);
    assert.equal(marks.length,4);
    assert.equal(new Set(a.map(x=>x.clip)).size,a.length);
    assert.deepEqual(sample(clips,a,119).ink,marks);
    assert.equal(b[0]!.clip,id+"__page");
    assert.deepEqual([...sample(clips,b,1).ink].sort(),marks.sort());
    assert.equal(sample(clips,b,b[0]!.end).ink.length,0);
    const next=sample(clips,b,119).ink;
    assert.equal(next.length,4);
    for(const name of next)assert.ok(name.startsWith(id+"__alt_"));
  }
});

test("家中写作业：隔页交替长停顿，托腮在前半页，舒展在后半页；考试不套用",()=>{
  const pauses=["write__support","write__stretch"];
  for(const place of ["room","classroom","library"]){
    const venue=setting(place,"desk",["write"]);
    const seen=[];
    for(let round=0;round<2;round++){
      const beats=compose(clips,["write"],"homework",round,0,venue);
      const rest=beats.filter(b=>pauses.includes(b.clip));
      assert.equal(rest.length,place==="room"?1:0);
      for(const b of rest){
        assert.equal(b.ink.length<=2,b.clip==="write__support");
        assert.deepEqual(sample(clips,beats,(b.start+b.end)/2).ink,b.ink);
        seen.push(b.clip);
      }
    }
    if(place==="room")assert.deepEqual(seen.sort(),[...pauses].sort());
  }
});

test("书桌按实际节拍落笔和挥手，停顿时仍向前走；考试和图书馆不挥手",()=>{
  let waves=0;
  for(const [base,place] of [["write","room"],["write","classroom"],["write","library"],["draw","room"]] as const){
    const venue=setting(place,"desk",[base]);
    for(let round=0;round<12;round++){
      const beats=compose(clips,[base],"desk",round,0,venue);
      for(const b of beats){
        const meta=clips[b.clip]!, length=b.end-b.start;
        const at=(seconds:number)=>sample(clips,beats,b.start+seconds);
        if(b.clip==="write__gesture"){
          assert.equal(place,"room");
          assert.ok(length>3.95&&length<4.46);
          assert.deepEqual(at(length/2).ink,b.ink);
          waves++;
        }
        if(meta.strokes||b.clip==="write__gesture"){
          // The first 70% contains the live strokes. Stretch reading, never these.
          const fraction=at(.7*meta.seconds).seconds/meta.seconds;
          assert.ok(fraction>.64&&fraction<.74,b.clip+" "+fraction);
        }
        if(!b.reading)continue;
        const [start,end]=b.reading;
        let prev=0;
        for(const t of [start-.2,start,(start+end)/2,end,end+.2,length-.001]){
          const local=at(t).seconds;
          assert.ok(local>prev&&local<meta.seconds,b.clip+" "+local);
          prev=local;
        }
        assert.ok(meta.seconds-prev<.002);
      }
    }
  }
  assert.ok(waves>0);
});

test("困时更容易伏桌打盹；不连续两轮睡，不在考试、讨论或直背椅上套用沙发动作",()=>{
  const count=(tired:boolean)=>{
    let naps=0;
    const seen=new Set<string>();
    for(let i=0;i<100;i++){
      const beats=compose(clips,["lesson","write"],"teacher",i,0,"class",tired);
      for(const b of beats){
        seen.add(b.clip);
        if(b.clip==="lesson__doze"){assert.equal(i%2,0);naps++;}
      }
    }
    for(const name of ["lesson__drift","lesson__prop","lesson__prop_left","lesson__doze"])assert.ok(seen.has(name));
    return naps;
  };
  assert.ok(count(true)>count(false));
  const sofa=compose(clips,["sit"],"rest",0,0,"sofa");
  assert.ok(sofa.some(b=>b.clip==="sit__arch")&&sofa.some(b=>b.clip==="sit__stretch"));
  for(const a of ["school-exam","compare-roles","idle"]){
    const s=shotFor(moment(a,"classroom"));
    const poses=compose(clips,s.sequence,a,0);
    assert.ok(!poses.some(b=>clips[b.clip]!.sofaOnly||clips[b.clip]!.classroomOnly));
  }
});

test("进食和喝水：嘴型跟餐具到达和离开的时点，不在端详、分餐或暂停时张嘴",()=>{
  const meal=/^(eat|pudding|drink|drink_sit|drink_milk|sip)($|__)/;
  for(const [id,c] of Object.entries(clips)){
    const touches=meal.test(id)&&!/__(pause|check|portion|roll)$/.test(id)||
      ["toast","toast__small","toast__crust"].includes(id);
    assert.equal(!!c.mouthContact,touches,id);
    if(!c.mouthContact)continue;
    assert.deepEqual(c.mouthContact.map(([,value])=>value),[0,1,1,0]);
    let last=0;
    for(const [phase] of c.mouthContact){
      assert.ok(phase>last&&phase<1,id);
      last=phase;
    }
  }
  // Measured contact intervals from the hand/prop tracks, in milliseconds.
  for(const [id,from,to] of [["sip",1606,3289],["drink__wipe",2646,4237],["eat__admire",4742,5325]] as const){
    const c=clips[id]!;
    assert.deepEqual(c.mouthContact!.slice(1,3).map(([t])=>Math.round(t*c.seconds*1000)),[from,to]);
  }
});

test("发梢先滞后再回摆；暂停不漂移，大幅跳转不保留惯性",()=>{
  const anchor=new Vector3(),neutral=new Vector3(),s=new Spring();
  const step=(dt=1/60)=>s.step(anchor,neutral,dt,10,.22).x;
  step();anchor.x=.08;
  const lag=step();assert.ok(lag<-.05);assert.equal(step(0),lag);
  let high=lag;
  for(let k=0;k<120;k++)high=Math.max(high,step());
  assert.ok(high>.003);
  assert.ok(Math.abs(step())<.00001);
  s.clear();anchor.x=75;assert.equal(step(),0);
});
