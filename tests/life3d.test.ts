import test from "node:test";
import assert from "node:assert/strict";
import {bindings,shotFor,familyOf} from "../src/life3d/catalog.ts";
import {compose,period,sample,setting,transfer} from "../src/life3d/routine.ts";
import {along,Playback,type Frame} from "../src/life3d/playback.ts";
import {main,previewPose} from "../src/life3d/preview.ts";
import {clips,places,townPlaces,config,moment,coverage} from "../tools/life3d/coverage.ts";
import {footways} from "../src/content/town/footways.ts";
import {contexts} from "../tools/life3d/decks.ts";
import {AnimationClip,AnimationMixer,Bone,Group,Quaternion,QuaternionKeyframeTrack,Vector3} from "three";
import {Attention} from "../src/life3d/attention.ts";
import {Company} from "../src/life3d/company.ts";
import {CastActor} from "../src/life3d/cast-actor.ts";
import {CastPace} from "../src/life3d/walk/cast-pace.ts";
import type {Mio} from "../src/life3d/mio.ts";
import type {SchoolHands} from "../src/life3d/walk/school-hands.ts";
import {Spring} from "../src/life3d/drape.ts";
import {officialTown} from "../src/app/town-session.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {readManualRecord,readManualSave,readRuntimeCache,writeManualSave,writeRuntimeCache,type PlaybackMemory} from "../src/storage/schemas.ts";

// Pose evaluation is absolute even when the same frame is sampled twice.
test("转头以演员当前位置为基准，不受上一段注视或暂停时长影响",()=>{
  const root=new Group(),neck=new Group(),head=new Group();
  neck.name="neck";head.name="head";root.add(neck);neck.add(head);
  neck.rotation.x=.1;head.rotation.z=-.15;
  const look=new Attention(root),pose=()=>head.getWorldQuaternion(new Quaternion());
  for(const yaw of [.71,-1.3,0]){
    look.restore();root.rotation.y=yaw;
    const rest=pose();
    for(const angle of [...Array<number>(12).fill(-.87),0,.45,0]){
      look.restore();look.look(angle);
      const delta=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),angle);
      assert.ok(pose().angleTo(delta.multiply(rest))<1e-6);
    }
  }
});

for(const [site,spot,activity,motion,dx,dz] of [
  ["river","walkway","riverside","walk",.64,.71],
  ["bookstore","shelves","browse-books","browse",.94,.2],
] as const)test("同场不等于同行："+site,t=>{
  const company=new Company(()=>{}),proxy=new Group(),place=places[site]!,anchor=place.anchors[spot]!;
  t.after(()=>company.dispose());
  const view=moment(activity,site);
  const render=(partners:string[],action:string)=>{
    company.update({...view,present:[{id:"visitor",name:"同学",action}],action:{...view.action!,partners}},place,anchor,clips);
    company.follow(proxy,motion);
    return company.group.children[0]!;
  };
  for(const d of site==="river"?[0,7,18,18,40,7,0]:[0]){
    const mark=site==="river"?along(anchor,d,false):anchor;
    proxy.position.fromArray(mark.position);proxy.rotation.y=mark.yaw;
    const friend=render(["visitor"],activity);
    assert.equal(company.sideBySide,true);
    assert.ok(Math.abs(friend.position.distanceTo(proxy.position)-Math.hypot(dx,dz))<1e-6);
    assert.equal(friend.rotation.y,mark.yaw);
  }
  const alone=site==="river"?render([],activity):render(["visitor"],"buy-novel");
  assert.equal(company.sideBySide,false);
  if(site==="river")assert.deepEqual(alone.position.toArray(),place.peers![0]);
  render(["visitor"],activity);
  assert.equal(company.sideBySide,true);
});

function classroom(){
  const game=officialTown(),engine=game.start(undefined,"aoniwa");
  engine.advanceVirtual(865*60000);engine.setPaused(true); // 周一 08:25
  const view=observeWorld(engine,game.config.life).town!,place=places.classroom!;
  assert.equal(view.location,"classroom");
  return {view,place,now:engine.nowMs};
}

for(const order of [[2,1,0],[1,0,2],[0,1,2]])test("教室席位不依赖到达顺序："+order,async t=>{
  const {view,place,now}=classroom();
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
  t.after(()=>company.dispose());
  const sample=()=>{
    samples.clear();
    company.tick(3,0,false,{mio:{} as Mio,clips,id:"lesson",time:1,step:false,now});
    return ids.map(id=>samples.get(id));
  };
  update();
  const arrived:string[]=[];
  for(const slot of order){
    const id=ids[slot]!;
    finish.get(id)!();await company["models"].get(id);
    arrived.push(id);
    assert.deepEqual(company.castAssets,arrived);
    const observed=sample();
    ids.forEach((key,i)=>{
      if(arrived.includes(key))assert.equal(observed[i],3+(i+1)*1.571,key);
    });
  }
  const cold=sample();
  for(let reentry=0;reentry<2;reentry++){
    company.reset();update();
    assert.deepEqual(company.castAssets,ids);
    assert.deepEqual(sample(),cold);
  }
});

test("同学视角的澪先翻页和落脚再贴合衣装，缺失手势时按坐姿走，离场后还原",t=>{
  const company=new Company(()=>{}),parent=new Group(),root=new Group(),bones=new Map<string,Bone>();
  t.after(()=>company.dispose());
  company.group.add(parent);parent.add(root);
  function joint(p:Group|Bone,name:string,x=0,y=0,z=0){
    const b=new Bone();b.name=name;b.position.set(x,y,z);p.add(b);
    bones.set(name.replace("_","").toLowerCase(),b);return b;
  }
  const chest=joint(joint(joint(root,"base"),"hips"),"chest");
  for(const s of ["L","R"]){
    const arm=joint(chest,"upper_arm"+s,s==="L"?.17:-.17,.5);
    joint(joint(arm,"forearm"+s,0,-.25,.09),"hand"+s,0,-.17,.21);
  }
  const read=new AnimationClip("read__turn",2,[
    new QuaternionKeyframeTrack("chest.quaternion",[0,2],[0,0,.6,.8,0,0,.6,.8]),
  ]);
  const mio={root,motionClip:(name:string)=>name===read.name?read:undefined};
  const samples:[string,number,boolean,boolean][]=[];
  let placed=false,saved:Quaternion|undefined;
  function restore(){if(saved)chest.quaternion.copy(saved);saved=undefined;}
  const wardrobe={restore,reset:restore,apply(id:string,at:number){
    samples.push([id,at,placed,chest.quaternion.z>.5]);
    saved=chest.quaternion.clone();chest.rotation.x=.15;
  }};
  const actor={id:"mio",root,bones,wardrobe,clip:"",pose:CastActor.prototype.pose,
    clips:new Map([["sit",new AnimationClip("sit",3,[])]]),mixer:new AnimationMixer(root),
    attention:{restore(){},look(){}},dynamics:{clear(){},restore(){}}} as unknown as CastActor;
  const pace=new CastPace(parent,"mio");
  pace.place=()=>{placed=true;};
  const seat={actor,pace,clip:"sit",still:"sit",activity:read.name,turn:0,handOffset:1,hotMeal:false,movement:undefined};
  company["visibleCast"].push(seat);
  function tick(seconds:number){
    placed=false;
    company.tick(seconds,0,false,{mio,clips,id:"lesson",time:1,step:false,now:0});
  }
  tick(3);tick(3.25);
  seat.activity="flip";tick(3.75); // Metadata exists but this source has no matching gesture.
  seat.activity=read.name;tick(5.5);
  company.reset();
  assert.deepEqual(chest.quaternion.toArray(),[0,0,0,1]);
  placed=false;actor.pose("sit",4,0,false); // Standalone inspector still fits exactly once.
  assert.deepEqual(samples,[
    ["read__turn",0,true,true],["read__turn",.25,true,true],["sit",.75,true,false],
    ["read__turn",.5,true,true],["sit",1,false,false],
  ]);
});

function trajectory(rate:number,seed?:number) {
  const game=officialTown();
  let engine=game.start(seed);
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
      .filter(e=>e.actor==="lead"&&e.source==="purchase:pantry"),
  };
}

const reader=()=>new Playback(clips,places);
test("超市结账以最后 58 秒为独立片段；慢帧、冷启动和读档不重复结算",()=>{
  const world=trajectory(1),normal=reader(),delayed=reader();
  const due=1343.125,counter=due-58/60;
  const at=(seconds:number,restore=false)=>world.at(counter+seconds/60,restore);
  const early=at(-2.5);
  delayed.update(early);
  assert.equal(delayed.advance(0).elapsed,early.town.action!.progress*period);
  normal.update(at(-.5));assert.equal(normal.current.anchor,"shelves");
  const first=at(0);
  assert.deepEqual([first.town.action?.id,first.town.action?.progress],["pantry",1-58/480]);
  assert.equal(normal.update(first),false);
  const payment=normal.advance(0);
  assert.deepEqual([payment.shot.anchor,payment.clip,payment.elapsed],["counter","buy",0]);
  for(const seek of [normal,reader()]){
    seek.reset();seek.update(at(0,true));
    assert.deepEqual(seek.advance(0),payment);
  }
  assert.equal(delayed.update(at(.5)),true);
  const catchup=delayed.advance(0);
  assert.equal(catchup.clip,"buy");assert.ok(Math.abs(catchup.elapsed-period*.5/58)<1e-8);
  assert.notEqual(normal.advance(5).clip,"buy");
  for(const seconds of [5,29]){
    normal.reset();normal.update(at(seconds,true));
    const sample=normal.advance(0);
    assert.notEqual(sample.clip,"buy");
    if(seconds===29){
      assert.ok(Math.abs(sample.elapsed-period/2)<1e-8);
      assert.match(sample.clip,/^buy__/);assert.match(normal.advance(period/2+.1).clip,/^buy__/);
    }
    assert.deepEqual(world.purchases(),[]);
  }
  normal.update(world.at(due,true));
  assert.notEqual(normal.current.anchor,"counter");
  const sales=world.purchases();
  assert.deepEqual(sales.map(e=>e.resource),["cny","raw-basic"]);
  assert.ok(sales[0]!.delta<0);assert.equal(sales[1]!.delta,3);
});

test("睡前从起居室走到床边：逐帧有过渡，慢帧、重进、120× 直接定位",()=>{
  const world=trajectory(30),continuous=reader(),gap=reader();
  const start=world.at(212.8);
  assert.equal(start.town.action?.id,"idle");
  for(const p of [continuous,gap])p.update(start);
  const frames=Array.from({length:6},(_,i)=>world.at(212.8+(i+1)*.25));
  const sleep=frames.at(-1)!;
  assert.equal(sleep.town.action?.id,"sleep");
  for(const next of frames){assert.equal(continuous.update(next),false);continuous.advance(.5);}
  const [rise,lie,last]=[0,.5,4].map(dt=>continuous.advance(dt).clip);
  assert.deepEqual([rise,lie,familyOf(last!)],["rise","lie_down","sleep"]);
  assert.equal(gap.update(sleep),true);
  continuous.reset();continuous.update(world.at(214.3,true));
  const destination=gap.advance(0);
  assert.equal(familyOf(destination.clip),"sleep");
  assert.deepEqual(continuous.advance(0),destination);
  const fast=trajectory(120),instant=reader();
  instant.update(fast.at(213));assert.equal(instant.update(fast.at(214)),false);
  assert.equal(familyOf(instant.advance(0).clip),"sleep");
});

test("书桌离场：落笔、合页、起身与下一动作的衔接",()=>{
  const world=trajectory(30),p=reader();
  const desk=(at:number,step:number)=>{
    const state=world.at(at),town={...state.town,concurrent:[]};
    p.update({...state,town,shot:shotFor(town)});
    return p.advance(step);
  };
  p.update(world.at(156.8));p.advance(.2);p.update(world.at(157));
  assert.equal(p.advance(.1).clip,"arrive_sketch");
  assert.equal(familyOf(p.advance(4.5).clip),"draw");
  const pages=Array.from({length:87},(_,i)=>desk(157+(i+1)*.5,1));
  assert.ok(pages.some(f=>f.ink?.length));
  const page=p.advance(0);
  // Drinking would keep the chair; explicitly select a standing follow-up.
  const state=world.at(201),next=moment("tidy","room");
  const town={...next,action:{...next.action!,started:state.time,segmentStart:state.time,due:state.time+23*60_000}};
  p.update({...state,town,shot:shotFor(town)});
  const leave=p.advance(.3);
  assert.deepEqual([leave.clip,leave.shot.anchor,leave.ink],["leave_sketch","desk",page.ink]);
  assert.notEqual(p.advance(4).shot.anchor,"desk");
});

for(const [due,id] of [[806.4375,"loaf"],[1343.125,"pantry"]] as const){
  test("付款书签跨变速、暂停、手动档和自动档："+id,()=>{
    const game=officialTown(),e=game.start();
    e.advanceVirtual(Math.round(due*60000)-58000);
    const start=e.snapshot(),opening=observeWorld(e,game.config.life);
    const purchase=opening.town!.action!;
    assert.equal(purchase.id,id);
    for(const [before,after,steps] of [[1,30,50],[1,120,50],[1,1,50],[30,30,5],[120,120,4]] as const){
      const run=game.restore(start),memory:PlaybackMemory={},p=reader();
      const frame=(cursor:PlaybackMemory):Frame=>{
        const view=observeWorld(run,game.config.life),town=view.town!;
        return {...view,town,shot:shotFor(town),memory:cursor};
      };
      run.setRate("online",before);p.update(frame(memory));
      assert.deepEqual([p.advance(0).clip,frame(memory).town.action!.serial],["buy",purchase.serial]);
      for(let i=0;i<steps;i++){
        run.advanceVirtual(100*before);p.update(frame(memory));p.advance(.1);
      }
      const last=p.advance(0);
      if(before===1)assert.match(last.clip,/^buy__/);
      run.setRate("online",after);run.setPaused(id!=="pantry");p.update(frame(memory));
      const manual=readManualRecord(writeManualSave(run.snapshot(),undefined,memory.transfer));
      const auto=readRuntimeCache(writeRuntimeCache({checkpointWallMs:0,snapshot:manual.snapshot,...memory}));
      assert.deepEqual(auto.transfer,manual.transfer);
      for(const book of [manual,auto]){
        const cold=reader();
        cold.update(frame({transfer:book.transfer!}));
        assert.deepEqual(cold.advance(0),last,id+" "+before+"→"+after);
        if(before===1){
          cold.reset();cold.update(frame({}));
          assert.match(cold.advance(0).clip,/^buy__/);
        }
      }
      const original=opening.town!,next={...original,action:{...purchase,serial:purchase.serial+1}};
      for(const [town,time,cursor] of [[original,opening.time,{}],[next,run.nowMs,memory]] as const){
        p.reset();p.update({...opening,time,town,shot:shotFor(town),memory:cursor});
        assert.equal(p.advance(0).clip,"buy","倒带或新单必须可以重新付款");
      }
    }
  });
}

test("同一地点清单区分工坊母版与正式城镇，预览和行走入口均有效",()=>{
  const keys=Object.keys(config.places).sort();
  for(const inventory of [places,townPlaces])assert.deepEqual(Object.keys(inventory).sort(),keys);
  const sources=new Set<string>();
  for(const key of keys){
    const workshop=places[key]!,entry=main[key]!;
    sources.add(workshop.file);
    assert.equal(townPlaces[key]!.file,"town.glb",key);
    assert.ok(workshop.anchors[entry]&&clips[previewPose(key,entry)],key);
    for(const [name,mark] of Object.entries(workshop.anchors)){
      const path=mark.path??[];
      const finite=[mark.yaw,mark.fov,...mark.position,...mark.target,...mark.camera];
      assert.ok(finite.every(Number.isFinite),key+" "+name);
      path.slice(1).forEach(([x,,z],i)=>{
        const [u,,v]=path[i]!;
        assert.ok(Math.hypot(x-u,z-v)>.01,key+" "+name+" #"+i);
      });
    }
  }
  assert.ok(sources.has("places/bakery.glb"));assert.equal(sources.size,18);
  const lane=places.street!.anchors.walkway!;
  for(const reverse of [false,true]){
    const mark=along(lane,0,reverse).position;
    const end=lane.path!.at(reverse?-1:0)!;
    if(!reverse)assert.deepEqual(mark,end);
    else assert.ok(mark.every((v,i)=>Math.abs(v-end[i]!)<.001));
  }
});

test("活动目录与地点权限：就餐设施、分阶段购物、双向步道",()=>{
  const actions=Object.keys(config.actions).sort();
  const table=new Map(coverage().map(row=>[row.id,row]));
  assert.deepEqual(Object.keys(bindings).sort(),actions);
  assert.deepEqual([...table.keys()].sort(),actions);
  for(const action of actions){
    const row=table.get(action)!;
    assert.ok(row.registered&&row.cases.length>0,action);
    for(const shot of row.cases)assert.match(shot.status,/^(映射有效|通用动作回退)$/,action+" "+shot.from);
  }
  const cases=(id:string)=>table.get(id)!.cases;
  const homes={room:"table","chinatsu-home":"table","rina-home":"table","shiori-home":"table"};
  const lunch={...homes,classroom:"desk",canteen:"table",rooftop:"bench",convenience:"table"};
  for(const [id,venues] of [["eat-home",lunch],["eat-bento",lunch],["eat-bread",{...homes,bakery:"bench"}],
    ["eat-lunch",{canteen:"table"}]] as const){
    const actual=cases(id).map(({from,facility,anchor})=>{
      assert.equal(facility,anchor,id+" "+from);return [from,anchor];
    });
    assert.deepEqual(actual.sort(),Object.entries(venues).sort(),id);
  }
  const drink=cases("drink").filter(c=>c.from==="rooftop");
  assert.ok(drink.some(c=>c.facility==="water"));
  assert.deepEqual(cases("loaf").map(c=>c.sequence),[["gaze"],["buy"]]);
  assert.deepEqual(cases("pantry").map(c=>c.anchor),["shelves","counter"]);
  const routes=cases("walk");
  assert.equal(routes.length,footways.length*2);
  for(const [a,b,minutes,,metres] of footways){
    for(const from of [a+" → "+b,b+" → "+a]){
      const entries=routes.filter(c=>c.from===from);
      assert.deepEqual(entries.map(c=>[c.legMs,c.metres]),[[minutes*60000,metres]],from);
    }
  }
  assert.equal(shotFor(moment("unknown","room")).generic,"通用站姿");
});

test("正式观察的私密行动只取门外镜头；并行喝水也不能打开浴室镜头",()=>{
  for(const place of ["room","chinatsu-home","rina-home","shiori-home"]){
    for(const id of ["wash","shower"]){
      const town=moment(id,place);
      assert.ok(places[place]!.anchors.privacy);
      for(const concurrent of [[],[moment("drink",place).action!]]){
        const shot=shotFor({...town,concurrent});
        assert.deepEqual([shot.private,shot.anchor,shot.sequence],[true,"privacy",[]],place+" "+id);
      }
    }
  }
});

test("行动切换脚本：打断、换速、恢复同一页与撤销待播片段",()=>{
  const p=reader();
  const cue=(id:string,time:number,delta:number,rate=1,paused=false,resume=false)=>{
    const base=moment(id,"room",resume?.9:0);
    const town={...base,action:{...base.action!,segmentStart:resume?4600:0}};
    p.update({town,shot:shotFor(town),time,rate,paused,weather:"dry"});
    return p.advance(delta);
  };
  const approach=[cue("prepare",0,1),cue("sleep",1000,.2),p.advance(1.5)];
  assert.deepEqual(approach.map(f=>f.clip),["write__alt_base","rise","lie_down"]);
  assert.ok(cue("shower",1300,.08).shot.private);
  assert.equal(cue("read",1700,.4).clip,"sit_down");
  assert.equal(familyOf(cue("read",1800,.1,120).clip),"read");
  assert.equal(cue("drink",2900,.4,120).clip,"drink");
  assert.equal(cue("read",4700,.1,120,false,true).elapsed,.2);
  const still=cue("read",4700,0,120,true,true);
  for(const dt of [.016,1,4])assert.deepEqual(p.advance(dt),still);
  assert.equal(familyOf(cue("sleep",100,.1).clip),"sleep");
  p.reset();
  assert.equal(cue("store-note",0,.1).clip,"put");
  assert.match(p.advance(6).clip,/^put__/);
});

test("编排按连续三轮核验：时长守恒、场地、步幅、去重和动作多样性",()=>{
  for(const {sequence,venue} of contexts()){
    const base=sequence[0]!,ref=clips[base]!,orders=new Set<string>();
    assert.ok(ref.loop||transfer(base));
    for(let seed=0;seed<24;seed++){
      const key=sequence.join()+seed;
      const render=(round:number)=>compose(clips,sequence,key,round,seed%2,venue,seed%3===0);
      const rounds=[0,1,2].map(render);
      if(!seed)assert.deepEqual([0,1,2].map(render),rounds);
      const play=rounds.flat();
      assert.ok(play.every((beat,i)=>!i||beat.clip!==play[i-1]!.clip),key);
      for(const [index,track] of rounds.entries()){
        const ids=track.map(b=>b.clip),all=new Set(ids),early=track.filter(b=>b.start<=60).map(b=>b.clip);
        orders.add(ids.join());
        assert.equal(new Set(early).size,early.length,key);
        assert.ok([...all].reduce((total,id)=>total+clips[id]!.seconds,0)>60,key);
        if(sequence.includes("read"))assert.ok(all.has("read__turn")||all.has("flip"));
        if(transfer(base))assert.equal(ids.filter(id=>id===base).length,index?0:1);
        assert.equal(track.at(-1)!.end,period);
        for(const [i,{clip,start,end}] of track.entries()){
          const meta=clips[clip]!;
          assert.equal(start,i?track[i-1]!.end:0);
          assert.ok(end>start&&sequence.includes(familyOf(clip)));
          assert.equal(meta.posture,ref.posture);
          if(meta.classroomOnly)assert.equal(venue,"class");
          if(meta.sofaOnly)assert.equal(venue,"sofa");
          if(ref.stride){
            assert.equal((end-start)%meta.seconds,0);
            assert.ok(Math.abs(ref.stride/ref.seconds-meta.stride/meta.seconds)<1e-5);
          }
        }
      }
    }
    assert.ok(orders.size>=12,sequence.join());
  }
});

for(const id of ["write","draw"])test("换页前后的落笔轨迹可以逐段倒查："+id,()=>{
  const sheet=(round:number)=>compose(clips,[id],"lead",round);
  const first=sheet(0),marks=first.filter(b=>clips[b.clip]!.strokes).map(b=>b.clip);
  assert.equal(new Set(first.map(b=>b.clip)).size,first.length);
  assert.equal(marks.length,4);
  const next=sheet(1),turn=next[0]!;
  assert.equal(turn.clip,id+"__page");
  assert.deepEqual([...sample(clips,next,1).ink].sort(),marks.slice().sort());
  assert.deepEqual(sample(clips,next,turn.end).ink,[]);
  for(const [index,page] of [first,next].entries()){
    const filled:string[]=[];
    for(const beat of page){
      if(beat.clip===turn.clip)continue;
      assert.deepEqual(sample(clips,page,beat.start).ink,filled,beat.clip);
      if(clips[beat.clip]!.strokes)filled.push(beat.clip);
    }
    const final=sample(clips,page,119);
    assert.equal(filled.length,4);
    assert.deepEqual(final.ink,filled);
    assert.equal(filled.every(name=>name.startsWith(id+"__alt_")),index===1);
    for(const at of [119,1,62,0,85,...page.map(b=>b.start).reverse()]){
      assert.deepEqual(sample(clips,sheet(index),at),sample(clips,page,at));
    }
    assert.deepEqual(sample(clips,page,119),final);
  }
});

for(const [base,place] of [["write","room"],["write","classroom"],["write","library"],["draw","room"]] as const){
  test("书桌节拍："+place+" / "+base,()=>{
    const site=setting(place,"desk",[base]);
    if(base==="write"){
      const pauses=["write__support","write__stretch"];
      const rests=[0,1].flatMap(round=>{
        const track=compose(clips,[base],"homework",round,0,site);
        const rest=track.filter(b=>pauses.includes(b.clip));
        assert.equal(rest.length,place==="room"?1:0);
        return rest.map(b=>{
          assert.equal(b.ink.length<=2,b.clip==="write__support");
          assert.deepEqual(sample(clips,track,(b.start+b.end)/2).ink,b.ink);
          return b.clip;
        });
      });
      assert.deepEqual(rests.sort(),place==="room"?pauses.sort():[]);
    }
    let gestures=0;
    for(let round=0;round<12;round++){
      const track=compose(clips,[base],"desk",round,0,site);
      for(const beat of track){
        const {start,end,clip,reading}=beat,meta=clips[clip]!,length=end-start;
        const at=(seconds:number)=>sample(clips,track,start+seconds);
        const wave=clip==="write__gesture";
        if(wave){
          gestures++;
          assert.ok(length>3.95&&length<4.46);
          assert.deepEqual(at(length/2).ink,beat.ink);
        }
        if(meta.strokes||wave){
          const fraction=at(.7*meta.seconds).seconds/meta.seconds;
          assert.ok(fraction>.64&&fraction<.74,clip+" "+fraction);
        }
        if(reading){
          const [a,b]=reading;
          const times=[a-.2,a,(a+b)/2,b,b+.2,length-.001].map(t=>at(t).seconds);
          assert.ok(times.every((v,i)=>v>(i?times[i-1]!:0)&&v<meta.seconds));
          assert.ok(meta.seconds-times.at(-1)!<.002);
        }
      }
    }
    assert.equal(gestures>0,base==="write"&&place==="room");
  });
}

test("课堂疲劳配对试验与场地负对照",()=>{
  const naps=[false,true].map(tired=>{
    const lessons=Array.from({length:100},(_,round)=>compose(clips,["lesson","write"],"teacher",round,0,"class",tired));
    const seen=new Set(lessons.flat().map(beat=>beat.clip));
    for(const pose of ["drift","prop","prop_left","doze"])assert.ok(seen.has("lesson__"+pose));
    const counts=lessons.map(track=>track.filter(beat=>beat.clip==="lesson__doze").length);
    assert.ok(counts.every((n,i)=>i%2===0||!n));
    return counts.reduce((a,b)=>a+b,0);
  });
  assert.ok(naps[1]!>naps[0]!);
  const sofa=compose(clips,["sit"],"rest",0,0,"sofa").map(b=>b.clip);
  for(const clip of ["sit__arch","sit__stretch"])assert.ok(sofa.includes(clip));
  for(const id of ["school-exam","compare-roles","idle"]){
    const {sequence}=shotFor(moment(id,"classroom"));
    const invalid=compose(clips,sequence,id,0).filter(b=>clips[b.clip]!.sofaOnly||clips[b.clip]!.classroomOnly);
    assert.deepEqual(invalid,[],id);
  }
});

test("餐具到嘴的有效区间与三个实测帧点",()=>{
  const shouldTouch=(id:string)=>["toast","toast__small","toast__crust"].includes(id)||
    /^(eat|pudding|drink|drink_sit|drink_milk|sip)($|__)/.test(id)&&!/__(pause|check|portion|roll)$/.test(id);
  const expected=Object.keys(clips).filter(shouldTouch);
  const intervals=new Map<string,number[]>();
  for(const [id,{seconds,mouthContact}] of Object.entries(clips)){
    if(!mouthContact)continue;
    assert.deepEqual(mouthContact.map(pair=>pair[1]),[0,1,1,0],id);
    const phases=mouthContact.map(pair=>pair[0]);
    assert.ok(phases.every((p,i)=>p<1&&p>(i?phases[i-1]!:0)),id);
    intervals.set(id,phases.slice(1,3).map(p=>Math.round(p*seconds*1000)));
  }
  assert.deepEqual([...intervals.keys()],expected);
  assert.deepEqual(intervals.get("sip"),[1606,3289]);
  assert.deepEqual(intervals.get("drink__wipe"),[2646,4237]);
  assert.deepEqual(intervals.get("eat__admire"),[4742,5325]);
});

for(const sign of [1,-1])test("发梢位移、暂停、回摆和清空："+sign,()=>{
  const anchor=new Vector3(),neutral=new Vector3(),spring=new Spring();
  const frame=(dt:number)=>spring.step(anchor,neutral,dt,10,.22).x;
  frame(1/60);anchor.x=sign*.08;
  const lag=frame(1/60);
  assert.ok(sign*lag<-.05);
  assert.equal(frame(0),lag);
  const trace=Array.from({length:120},()=>sign*frame(1/60));
  assert.ok(Math.max(...trace)>.003);
  assert.ok(Math.abs(frame(1/60))<.00001);
  spring.clear();anchor.x=75*sign;assert.equal(frame(1/60),0);
});
