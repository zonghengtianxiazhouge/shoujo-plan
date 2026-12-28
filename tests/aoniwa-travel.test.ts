import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { footways } from "../src/content/town/footways.ts";
import { MINUTE } from "../src/life/types.ts";
import { dining } from "../src/life3d/walk/dining.ts";
import type { TownMoment } from "../src/observation/town.ts";
import { ordinary } from "../src/content/town/map.ts";
import { shiftLocation } from "../src/life/places.ts";
import { stroll } from "../src/life3d/walk/stroll.ts";
import { atGate } from "../src/life3d/walk/outside.ts";
import { shopping } from "../src/life3d/walk/shopping.ts";
import { movements, OnCourse } from "../src/life3d/walk/activity.ts";
import { exercise } from "../src/life3d/walk/athletics.ts";
import { AlongStreet } from "../src/life3d/walk/follow.ts";
import { itinerary, StreetClock } from "../src/life3d/walk/itinerary.ts";
import { TownPath, type Plan } from "../src/life3d/walk/path.ts";
import { inLine, queueFront, schoolRoutes } from "../src/life3d/walk/school-route.ts";
import { survey } from "../src/life3d/walk/survey.ts";
import { keepPace } from "../src/life3d/walk/pace-group.ts";
import { fixture, type Locations } from "../src/life3d/catalog.ts";

const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
const nav=new TownPath(plan);
const catalog:Locations=JSON.parse(readFileSync(new URL("../assets/life3d/places.json",import.meta.url),"utf8")).places;
const sites=survey(plan,catalog);
const students=["lead","chinatsu","rina","shiori"];

function floor(x:number,y:number,z:number,tolerance:number) {
  assert.ok(Number.isFinite(nav.elevation(x,z,y,tolerance)),[x,y,z].join(" "));
}

function clearCamera(x:number,y:number,z:number,halfHeight:number,radius:number) {
  assert.ok(!nav.blocked(x,z,y-halfHeight,y+halfHeight,radius),[x,y,z].join(" "));
}

function seek<T>(read:(ms:number)=>T,duration:number) {
  const pivot=Math.floor(duration*.53),before=structuredClone(read(pivot));
  read(duration-16);
  read(0);
  assert.deepEqual(read(pivot),before,"跳到结尾和开头不应改变原时刻的姿态");
}

test("测绘道路：干湿两档总时长受约束，正反向路程互补、位置重合",()=>{
  for (const [from,to,dry,wet,length] of footways) {
    const out=itinerary(from,to),back=itinerary(to,from);
    assert.ok(Math.abs(out.length-length)<.051);
    assert.ok(Math.abs(out.duration-dry*60)<1.88);
    assert.equal(out.duration,back.duration);
    assert.ok(out.duration<wet*60+1.88);
    let previous=-Infinity;
    for(let i=0;i<=40;i++) {
      const t=i/40*out.duration,u=back.duration-t;
      const here=out.place(t),there=back.place(u);
      assert.ok(here.every((v,k)=>Math.abs(v-there[k]!)<1e-6),from+" → "+to);
      const distance=out.distance(t);
      assert.ok(Math.abs(distance+back.distance(u)-out.length)<1e-6);
      assert.ok(distance>previous);
      previous=distance;
    }
  }
});

test("从教室到窗口全程采样：有楼梯，视线无遮挡，镜头重建不改变脚下的点",()=>{
  const [a,b,dry]=footways.find(([a,b])=>a==="classroom"&&b==="canteen")!;
  const legMs=dry*MINUTE,nodes=[a,b],line=itinerary(a,b);
  const at=(p:number)=>({legMs,nodes,labels:nodes,leg:0,legProgress:p,progress:p});
  const street={plan,surface:(_x:number,_z:number,y:number)=>y+.062,
    obstructed:(x:number,y:number,z:number,r:number)=>nav.blocked(x,z,y-.09,y+.1,r)};
  let steps=0;
  const follow=new AlongStreet();
  for(let i=0;i<=1000;i++){
    const state=follow.step(street,at(i/1000),17,0,legMs/1e6,i===0);
    const [x,y,z]=state.anchor.position,[X,Y,Z]=state.anchor.camera;
    assert.ok(Math.hypot(x-X,z-Z)>1.26);
    for(let k=0;k<=10;k++)assert.ok(!street.obstructed(x+(X-x)*k/10,y+1.29+(Y-y-1.29)*k/10,z+(Z-z)*k/10,.033));
    if(state.stairs)steps++;
    assert.deepEqual(state.point,line.place(line.duration*(i/1000)));
  }
  assert.ok(steps>25);
  for (const progress of [.12,.45,.88]) {
    const shifted=progress+500/legMs;
    const predicted=follow.step(street,at(progress),17,500,.04,true);
    const paused=follow.step(street,at(shifted),17,0,0,false);
    const restored=new AlongStreet().step(street,at(shifted),17,0,.1,false);
    assert.deepEqual(predicted.point,paused.point);
    assert.deepEqual(paused.point,restored.point);
  }
});

test("街景时间首次采样、暂停和时钟回退不补帧，长帧有上限",()=>{
  const clock=new StreetClock();
  const offsets=[false,false,true].map(paused=>clock.between(1000,2,.04,paused));
  assert.deepEqual(offsets,[0,80,0]);
  assert.ok(clock.between(1000,2,20,false)<=1080);
  assert.equal(clock.between(0,2,.1,false),0);
});

const school=schoolRoutes(plan);
test("学校实测通路与六十名学生：下午回班、午餐分流、周末不留人",()=>{
  const {desks,corridors,diner,sample}=school;
  assert.deepEqual([desks.length,diner.length],[60,15]);
  const routes=[...desks,...corridors.flatMap(c=>Object.values(c)),...diner.flatMap(c=>[c.take,c.leave])];
  for(const path of routes)
    for(let t=0;t<path.duration;t+=.11) {
      const [x,y,z]=path.place(t);
      floor(x,y,z,.241);
    }
  const people=(minute:number)=>Array.from({length:desks.length},(_,i)=>sample(i,1,minute,false,false))
    .filter(p=>p!==undefined);
  for (const minute of [610,810]) assert.equal(people(minute).filter(p=>p.kind==="pupil").length,60);
  assert.ok(people(724).some(p=>p.kind==="hall"));
  const lunch=people(733);
  assert.equal(lunch.filter(p=>p.kind==="diner").length,15);
  assert.ok(lunch.some(p=>p.kind==="packed"));
  assert.equal(people(990).length,0);
  assert.equal(sample(0,6,730,false,false),undefined);
});

test("座位与普通学生错开，候餐者始终与前一人保持间距",()=>{
  for(const place of ["classroom","canteen","library","rooftop"]){
    const seating=Object.values(sites[place]!.seating!);
    assert.equal(new Set(seating.map(a=>a.position.join())).size,4);
    for(const {camera,position:[x,y,z]} of seating){
      clearCamera(camera[0],camera[1],camera[2],.056,.049);
      assert.ok(!plan.schoolSeats.some(([,j,k,l])=>Math.abs(y-k)<1.5&&Math.hypot(x-j,z-l)<.53));
    }
  }
  const a={started:0,due:137000},b={started:12500,due:171000};
  assert.deepEqual([inLine(0,a).walk,inLine(0,a).atWindow],[true,false]);
  for(let now=20000;now<a.due;now+=250){
    const first=inLine(now,a),next=inLine(now,b);
    assert.ok(next.z-first.z>=.75);
    floor(first.x,0,first.z,.28);
  }
  const served=inLine(110000,a);
  assert.deepEqual([served.z,served.atWindow],[queueFront,true]);
});

test("同行不抢脚印，两位跟拍对象看到完全相同的路线",()=>{
  const peer=(id:string)=>({id,name:id,offset:0,waiting:false});
  for(const [from,to] of [["classroom","canteen"],["field","classroom"],["residential","leisure"]] as const){
    const line=itinerary(from,to);
    let previous:ReturnType<typeof keepPace>|undefined;
    for(let t=0;t<line.duration;t+=.08){
      const both=keepPace(nav,line,t,"lead",false,[peer("chinatsu")]);
      assert.deepEqual(keepPace(nav,line,t,"chinatsu",false,[peer("lead")]),both);
      for(const [i,{point:[x,y,z]}] of both.entries()){
        floor(x,y,z,.23);
        const old=previous?.[i]?.point;
        if(old)assert.ok(Math.hypot(x-old[0],z-old[2])<.22);
      }
      const [a,,b]=both[0]!.point,[c,,d]=both[1]!.point;
      assert.ok(Math.hypot(a-c,b-d)>.58);
      previous=both;
    }
  }
});

test("共进午餐双方互为对座，进出走道不断步、转身不跳，换视角仍同一时刻",()=>{
  const site=sites.canteen!,period={started:0,due:12*MINUTE};
  const look=(id:string,other:string)=>fixture(site,"table",{
    id,surveyed:true,location:"canteen",journey:null,expression:"Calm",concurrent:[],
    action:{id:"lunch-seat",serial:17,started:0,segmentStart:0,progress:.5,due:720000,facility:null,partners:[other]},
    present:[{id:other,name:other,action:"lunch-seat"}]
  });
  const a=look("lead","chinatsu"),b=look("chinatsu","lead");
  assert.deepEqual(a.position,b.peer);
  assert.deepEqual(b.position,a.peer);
  assert.deepEqual(a.camera,b.camera);
  assert.equal(a.yaw,b.peerYaw);
  assert.notDeepEqual(a.position,b.position);
  const together=(id:string,other:string):TownMoment=>({
    surveyed:true,location:"canteen",id,concurrent:[],expression:"Calm",journey:null,
    action:{id:"lunch-seat",...period,segmentStart:0,facility:"table",progress:0,serial:23,partners:[other]},
    present:[{id:other,name:other,session:period,action:"lunch-seat"}]
  });
  const mio=together("lead","chinatsu"),chi=together("chinatsu","lead");
  seek(time=>movements(nav,site,mio,time),period.due);
  const seen=new Set<string>(),stepping=new Set<string>();
  for(const offset of [0,period.due-16500]){
    let prev=movements(nav,site,mio,offset);
    for(let t=offset;t<offset+16500;t+=41){
      const pair=movements(nav,site,mio,t);
      assert.deepEqual(pair,movements(nav,site,chi,t));
      const [a,,b]=pair.get("lead")!.point,[c,,d]=pair.get("chinatsu")!.point;
      assert.ok(Math.hypot(a-c,b-d)>.65);
      for(const [id,m] of pair){
        seen.add(m.clip);
        if(m.feet&&(m.feet.left.lift||m.feet.right.lift))stepping.add(id+":"+m.clip);
        const [x,y,z]=m.point,[u,h,v]=m.frame!.camera,[X,,Z]=prev.get(id)!.point;
        if(m.clip==="walk")floor(x,y,z,.263);
        assert.ok(Math.hypot(x-X,z-Z)<.087);
        assert.ok(Math.acos(Math.cos(m.yaw-prev.get(id)!.yaw))<.24,`${id} turn at ${t}`);
        assert.ok(Math.hypot(x-u,z-v)>1.36&&!nav.blocked(u,v,h-.06,h+.06,.048));
      }
      prev=pair;
    }
  }
  for(const clip of ["walk","sit_down","rise"])assert.ok(seen.has(clip));
  for(const id of ["lead","chinatsu"])for(const clip of ["sit_down","rise"])assert.ok(stepping.has(id+":"+clip));
  const sitting=movements(nav,site,mio,360000);
  for(const t of [chi,mio]){
    assert.deepEqual(sitting.get(t.id)!.point,fixture(site,"table",t).position);
    assert.deepEqual(sitting.get(t.id)!.frame!.camera,fixture(site,"table",t).camera);
  }
});

for (const [venue,activity,minutes] of [["field","track",40],["field","field-stroll",16],["park","park-run",30]] as const){
  test("四人进出同一点，各自保持跑道与相机净空："+activity,()=>{
    const span={started:0,due:minutes*MINUTE};
    const poses=(at:number)=>students.map(id=>exercise(plan,venue,id,activity,span,at)!);
    const lens=new OnCourse();
    seek(poses,span.due);
    const start=poses(0);
    let previous=start;
    for(let t=0;t<span.due;t+=358){
      const group=poses(t),all=new Map(students.map((actor,i)=>[actor,group[i]!]));
      for(const [i,p] of group.entries()){
        const [x,y,z]=p.point,[u,,v]=previous[i]!.point;
        floor(x,y,z,.278);
        assert.ok(Math.hypot(x-u,z-v)<.96);
        for(const other of group.slice(0,i)){
          const [a,,b]=other.point;
          assert.ok(Math.hypot(x-a,z-b)>.58);
        }
        const [X,Y,Z]=lens.follow(p,all,()=>.027).camera;
        assert.ok(!nav.blocked(X,Z,Y-.09,Y+.07,.093));
        assert.equal(p.training,activity!=="field-stroll");
      }
      previous=group;
    }
    assert.deepEqual(poses(span.due).map(p=>p.point),start.map(p=>p.point));
    assert.notDeepEqual(poses(31000)[0]!.point,start[0]!.point);
  });
}

for (const [location,action,total] of [["canteen","eat-lunch",4],["cafe","sit-cafe",8],["bakery","eat-bread",2]] as const) {
  test("每个餐位从取餐走到落座：让出窗口、交替换脚、镜头不穿人 "+location,()=>{
    const a:TownMoment={surveyed:true,present:[],id:"rina",location,action:null,expression:"Calm",journey:null,concurrent:[]};
    const sessions=Object.entries(sites[location]!.seating!);
    assert.equal(new Set(sessions.map(([,s])=>s.position.join())).size,total);
    for(const [seat,chair] of sessions){
      const pose=(t:number)=>dining(plan,sites[location]!,a,action,{started:0,due:17*MINUTE},seat,t);
      const step=pose(3270)!;
      seek(pose,14000);
      assert.deepEqual(step,pose(3270));
      const lens=new OnCourse();
      let sat=false,closing=false,left=false,right=false,last=pose(0)!;
      for(let t=0;t<=14000;t+=43){
        const m=pose(t);
        if(!m)break;
        const [x,y,z]=m.point,[u,h,v]=m.frame!.camera;
        const [X,,Z]=last.point;
        assert.ok(Math.hypot(x-X,z-Z)<.078,seat);
        assert.ok(Math.hypot(x-u,z-v)>1.33,seat);
        clearCamera(u,h,v,.056,.049);
        // A walking surface does not include the seated hip correction.
        const height=lens.follow(m,new Map(),()=>.04).position[1];
        if(m.clip.endsWith("_walk")){
          if(m.gather&&m.gather>.5)closing=true;
          assert.equal(height,.04,seat);
          assert.ok(!sat&&Number.isFinite(nav.elevation(x,z,y,.268)),seat);
          if(t<3300&&location==="canteen"){
            const line=inLine(t,{started:-62000,due:33750});
            assert.ok(Math.hypot(x-line.x,z-line.z)>.63,seat);
          }
        }else{
          assert.ok(m.clip.endsWith("_down")&&m.phase!==undefined&&m.phase>=0&&m.phase<1);
          if(m.feet){
            assert.equal(Math.min(m.feet.left.lift,m.feet.right.lift),0,seat);
            if(m.feet.left.lift>.015)left=true;
            if(m.feet.right.lift>.015)right=true;
            if(m.phase>=.06)assert.equal(m.feet.left.lift+m.feet.right.lift,0,seat);
          }
          if(m.phase<.06)assert.equal(height,.04,seat);
          if(m.phase>=.5)assert.ok(Math.abs(height-chair.position[1])<1e-6,seat);
          sat=true;
        }
        last=m;
      }
      assert.ok(closing&&left&&right,seat);
      assert.ok(sat&&last.phase!>.975);
      assert.deepEqual(last.point,chair.position);
      assert.equal(pose(MINUTE),undefined);
    }
  });
}

test("店员和班主任按班次出现在独立站位，不能与其他工作人员重叠",()=>{
  const shifts=new Map<string,number>();
  for (const [id,place] of plan.work) {
    const key=id+":"+place;
    shifts.set(key,(shifts.get(key)??0)+1);
  }
  for(const [id,npc] of Object.entries(ordinary)){
    if(id==="classmates")continue;
    for(const {place} of npc.shifts)assert.equal(shifts.get(id+":"+place),1);
  }
  for(const [weekday,minute,where] of [[2,847,"classroom"],[2,970,"library"],[0,970,undefined]] as const)
    assert.equal(shiftLocation(ordinary.teacher,weekday,minute*MINUTE),where);
  for(const [i,[,,,x,y,z]] of plan.work.entries()){
    floor(x,y,z,.264);
    for(const [,,,u,h,v] of plan.work.slice(0,i))assert.ok(Math.abs(y-h)>2||Math.hypot(x-u,z-v)>.65);
  }
});

for(const [k,choices] of Object.entries({supermarket:["fresh","pantry","restock-soap"],convenience:["buy-bento","milk"]})){
  test("货架到收银台：商品走位有效，两人同秒进门不重叠 "+k,()=>{
    const store=sites[k]!;
    for(const item of choices)for(const id of students){
      const order={started:0,due:((item==="pantry"?8:5)+1)*MINUTE};
      const sample=(age:number)=>shopping(nav,store,k,id,item,order,age)!;
      seek(sample,order.due);
      let count=0;
      for(let t=0;t<=order.due;t+=153){
        const r=sample(t),[x,y,z]=r.point,[X,Y,Z]=r.frame!.camera;
        floor(x,y,z,.264);
        clearCamera(X,Y,Z,.043,.042);
        if(r.caption)count++;
        if(r.clip==="choose"&&t>25000&&t<order.due-130000)t=order.due-130000;
      }
      assert.ok(count>0);
      assert.deepEqual(sample(order.due).point,store.anchors.counter!.position);
    }
    const both=(index:number,now:number)=>{
      const who=["chinatsu","lead"],a=who[index]!,b=who[1-index]!;
      const item=choices[1]!;
      const session=(i:number)=>({started:0,due:(8+i)*MINUTE});
      return movements(nav,store,{id:a,location:k,expression:"Calm",journey:null,concurrent:[],surveyed:true,
        action:{id:item,...session(index),serial:1,segmentStart:0,progress:0,facility:"counter",partners:[]},
        present:[{id:b,name:b,action:item,session:session(1-index)}]},now);
    };
    for(let t=0;t<8800;t+=65){
      const duo=both(0,t);
      assert.deepEqual(duo,both(1,t));
      const [x,,z]=duo.get("lead")!.point,[u,,v]=duo.get("chinatsu")!.point;
      assert.ok(Math.hypot(x-u,z-v)>.58,[k,t].join());
    }
  });
}

test("校门公告栏：四个人站位各异，读完返回同一校门",()=>{
  const [,bx,,bz]=plan.items.find(([name])=>name==="gateDiary")!;
  const t={started:0,due:7*MINUTE};
  const places=new Set<string>();
  for (const id of students) {
    seek(now=>atGate(id,t,now),t.due);
    const start=atGate(id,t,t.started).point;
    const stop=atGate(id,t,t.due);
    assert.deepEqual(start,plan.sites.school!.slice(0,3));
    assert.deepEqual(stop.point,start);
    const read=atGate(id,t,3*MINUTE),[X,,Z]=read.point;
    assert.equal(read.clip,"gaze");
    assert.ok(Math.abs(bx-X)<1.4&&Z-bz>1&&Z-bz<1.94);
    places.add(read.point.join());
    for(let s=0;s<11500;s+=61){
      const [x,y,z]=atGate(id,t,s).point;
      floor(x,y,z,.287);
      assert.ok(z>=bz);
    }
  }
  assert.equal(places.size,4);
});

for(const [place,key,mins,gazes] of [["street","street-walk",3.25,2],["street","street-walk",5.75,2],
  ["park","park-bench",12,0],["river","riverside",7,1],["river","riverside",14,1]] as const){
  test("散步在真实路面连续前进，停看或落座后原路返回 "+place+" "+mins,()=>{
    const t={started:0,due:mins*MINUTE};
    const seats=new Set<string>();
    for(const id of students){
      const at=(now:number)=>stroll(nav,place,id,key,t,now)!;
      const start=at(0).point;
      assert.deepEqual(start,plan.sites[place]!.slice(0,3));
      assert.deepEqual(at(t.due).point,start);
      const pass=new Set<string>(),steps=new Set<string>();
      let [a,,b]=start,previous=0;
      for(let s=0;s<t.due;s+=173){
        const m=at(s),[x,y,z]=m.point,[u,,w]=m.frame!.camera;
        assert.ok(Math.hypot(x-a,z-b)<.224&&m.distance>=previous-1e-7);
        assert.ok(Math.hypot(u-x,w-z)>2);
        if(m.clip==="walk"||m.clip==="gaze")floor(x,y,z,.267);
        if(m.clip==="gaze")pass.add(m.point.join());
        if(m.clip==="bench")seats.add(m.point.join());
        if(m.feet)steps.add(m.clip);
        a=x;b=z;previous=m.distance;
      }
      assert.equal(pass.size,gazes);
      if(place!=="street")assert.deepEqual([...steps],["sit_down","rise"]);
      seek(at,t.due);
    }
    assert.equal(seats.size,place==="street"?0:4);
    for(const seat of seats){
      const [x,,z]=seat.split(",").map(Number);
      assert.ok(plan.items.some(([m,u,,v])=>m==="bench"&&Math.hypot(u-x!,v-z!)<.4));
    }
  });
}
