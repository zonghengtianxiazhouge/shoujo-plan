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

test("沿双向实景时间线采样，路程单调，雨速和楼梯不会把角色送到另一层",()=>{
  for(const [from,to,dry,wet,length] of footways){
    const out=itinerary(from,to),back=itinerary(to,from);
    assert.ok(Math.abs(out.length-length)<.051&&Math.abs(out.duration-dry*60)<1.88);
    assert.equal(out.duration,back.duration);
    assert.equal(out.duration>=wet*60+1.88,false);
    for(let i=0;i<=40;i++){
      const t=i/40*out.duration,u=back.duration-t;
      assert.ok(out.place(t).every((v,k)=>Math.abs(v-back.place(u)[k]!)<1e-6));
      assert.ok(Math.abs(out.distance(t)+back.distance(u)-out.length)<1e-6);
      if(i)assert.ok(out.distance(t)>out.distance((i-1)/40*out.duration));
    }
  }
});

test("课堂到窗口沿真实楼梯，不穿走廊墙；暂停、读档和下次更新用同一进度",()=>{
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
  const clock=new StreetClock();
  assert.equal(clock.between(1000,2,.04,false),0);
  assert.equal(clock.between(1000,2,.04,false),80);
  assert.equal(clock.between(1000,2,.04,true),0);
  assert.ok(clock.between(1000,2,20,false)<=1080);
  assert.equal(clock.between(0,2,.1,false),0);
  const p=follow.step(street,at(.45),17,500,.04,true);
  const stop=follow.step(street,at(.45+500/legMs),17,0,0,false);
  assert.deepEqual(p.point,stop.point);
  assert.deepEqual(p.point,new AlongStreet().step(street,at(.45+500/legMs),17,0,.1,false).point);
});

test("同班、邻班和用餐学生共用真实通道；课桌、餐桌和候餐位置不重叠",()=>{
  const {desks,corridors,diner,sample}=schoolRoutes(plan);
  assert.equal(desks.length,60);
  assert.equal(diner.length,15);
  const paths=[...desks,...corridors.flatMap(c=>Object.values(c)),...diner.flatMap(c=>[c.take,c.leave])];
  for(const line of paths){
    for(let t=0;t<line.duration;t+=.11){
      const [x,y,z]=line.place(t);
      assert.ok(Number.isFinite(nav.elevation(x,z,y,.241)),[x,y,z].join(" "));
    }
  }
  const all=Array.from({length:60},(_,i)=>i);
  const people=(at:number)=>all.map(i=>sample(i,1,at,false,false)).filter(p=>p!==undefined);
  const morning=people(610);
  assert.equal(morning.filter(p=>p.kind==="pupil").length,60);
  assert.ok(people(724).some(p=>p.kind==="hall"));
  const lunch=people(733);
  assert.equal(lunch.filter(p=>p.kind==="diner").length,15);
  assert.ok(lunch.some(p=>p.kind==="packed"));
  assert.equal(people(810).filter(p=>p.kind==="pupil").length,60);
  assert.equal(people(990).length,0);
  assert.equal(sample(0,6,730,false,false),undefined);
  // Seated samples can outlive a seek. Lunch preserves identity, not
  // necessarily the classroom coordinates or the model at the table.
  for(const p of lunch){
    const desk=morning[p.id]!;
    assert.equal(p.look,desk.look);
    assert.equal(sample(p.id,1,610,false,false),desk);
    if(p.seat<0)continue;
    assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.point));
    assert.deepEqual(p.point,plan.schoolSeats[p.seat]!.slice(1,4));
    assert.equal(sample(p.id,1,733,false,false),p);
  }

  const old:Locations=JSON.parse(readFileSync(new URL("../assets/life3d/places.json",import.meta.url),"utf8")).places;
  const locations=survey(plan,old);
  for(const place of ["classroom","canteen","library","rooftop"]){
    const seating=Object.values(locations[place]!.seating!);
    assert.equal(new Set(seating.map(a=>a.position.join())).size,4);
    for(const {camera,position:[x,y,z]} of seating){
      const [u,v,w]=camera;
      assert.ok(!nav.blocked(u,w,v-.056,v+.056,.049),[place,u,v,w].join());
      assert.ok(!plan.schoolSeats.some(([,j,k,l])=>Math.abs(y-k)<1.5&&Math.hypot(x-j,z-l)<.53));
    }
  }
  const a={started:0,due:137000},b={started:12500,due:171000};
  assert.equal(inLine(0,a).walk,true);
  assert.equal(inLine(0,a).atWindow,false);
  for(let now=20000;now<137000;now+=250){
    const first=inLine(now,a),next=inLine(now,b);
    assert.ok(next.z-first.z>=.75);
    assert.ok(Number.isFinite(nav.elevation(first.x,first.z,0,.28)));
  }
  assert.equal(inLine(110000,a).z,queueFront);
  assert.equal(inLine(110000,a).atWindow,true);
});

test("同行不挤进同一个脚印，换跟拍对象不互换楼梯或食堂座位",()=>{
  const peer=(id:string)=>({id,name:id,offset:0,waiting:false});
  for(const [from,to] of [["classroom","canteen"],["field","classroom"],["residential","leisure"]] as const){
    const line=itinerary(from,to);
    let previous:ReturnType<typeof keepPace>|undefined;
    for(let t=0;t<line.duration;t+=.08){
      const both=keepPace(nav,line,t,"lead",false,[peer("chinatsu")]);
      assert.deepEqual(keepPace(nav,line,t,"chinatsu",false,[peer("lead")]),both);
      for(const [i,{point:[x,y,z]}] of both.entries()){
        assert.ok(Number.isFinite(nav.elevation(x,z,y,.23)));
        const old=previous?.[i]?.point;
        if(old)assert.ok(Math.hypot(x-old[0],z-old[2])<.22);
      }
      const [a,,b]=both[0]!.point,[c,,d]=both[1]!.point;
      assert.ok(Math.hypot(a-c,b-d)>.58);
      previous=both;
    }
  }
  const old:Locations=JSON.parse(readFileSync(new URL("../assets/life3d/places.json",import.meta.url),"utf8")).places;
  const canteen=survey(plan,old).canteen!;
  const look=(id:string,other:string)=>fixture(canteen,"table",{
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
});

test("两个人在食堂碰面，穿过同一条走道再分两边坐；离开也是从座位走回门口",()=>{
  const locations:Locations=JSON.parse(readFileSync(new URL("../assets/life3d/places.json",import.meta.url),"utf8")).places;
  const site=survey(plan,locations).canteen!,period={started:0,due:12*MINUTE};
  const together=(id:string,other:string):TownMoment=>({
    surveyed:true,location:"canteen",id,concurrent:[],expression:"Calm",journey:null,
    action:{id:"lunch-seat",...period,segmentStart:0,facility:"table",progress:0,serial:23,partners:[other]},
    present:[{id:other,name:other,session:period,action:"lunch-seat"}]
  });
  const mio=together("lead","chinatsu"),chi=together("chinatsu","lead");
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
        if(m.clip==="walk")assert.ok(Number.isFinite(nav.elevation(x,z,y,.263)));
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

test("操场分道、公园绕圈：进出同一处，不穿栏、不抢跑道，换镜不改变脚印",()=>{
  const roster=["lead","chinatsu","rina","shiori"];
  for(const [venue,activity,minutes] of [["field","track",40],["field","field-stroll",16],["park","park-run",30]] as const){
    const span={started:0,due:minutes*MINUTE};
    const poses=(at:number)=>roster.map(id=>exercise(plan,venue,id,activity,span,at)!);
    const lens=new OnCourse();
    const start=poses(0);
    let previous=start;
    for(let t=0;t<span.due;t+=358){
      const group=poses(t),all=new Map(roster.map((actor,i)=>[actor,group[i]!]));
      for(const [i,p] of group.entries()){
        const [x,y,z]=p.point,[u,,v]=previous[i]!.point;
        assert.ok(Number.isFinite(nav.elevation(x,z,y,.278)));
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
  }
});

test("拿了餐点先让出窗口，从侧边走到每把椅子；入座不穿桌，镜头不穿人",()=>{
  const old:Locations=JSON.parse(readFileSync(new URL("../assets/life3d/places.json",import.meta.url),"utf8")).places;
  const sites=survey(plan,old);
  for(const location of ["canteen","cafe","bakery"]){
    const a:TownMoment={surveyed:true,present:[],id:"rina",location,action:null,expression:"Calm",journey:null,concurrent:[]};
    const coffee=location==="cafe",bread=location==="bakery";
    const sessions=Object.entries(sites[location]!.seating!);
    assert.equal(new Set(sessions.map(([,s])=>s.position.join())).size,bread?2:coffee?8:4);
    for(const [seat,chair] of sessions){
      const pose=(t:number)=>dining(plan,sites[location]!,a,bread?"eat-bread":coffee?"sit-cafe":"eat-lunch",{started:0,due:17*MINUTE},seat,t);
      const step=pose(3270)!;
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
        assert.ok(!nav.blocked(u,v,h-.056,h+.056,.049),seat);
        // A walking surface does not include the seated hip correction.
        const height=lens.follow(m,new Map(),()=>.04).position[1];
        if(m.clip.endsWith("_walk")){
          if(m.gather&&m.gather>.5)closing=true;
          assert.equal(height,.04,seat);
          assert.ok(!sat&&Number.isFinite(nav.elevation(x,z,y,.268)),seat);
          if(t<3300&&!coffee&&!bread){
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
  }
});

test("营业中：一人一个岗位。班主任下午转去图书馆，不和管理员重叠",()=>{
  const roster=new Set(plan.work.map(w=>w[0]));
  for(const [id,npc] of Object.entries(ordinary)){
    if(id==="classmates"||!npc.shifts.length)continue;
    assert.ok(roster.has(id));
    for(const shift of npc.shifts)assert.equal(plan.work.filter(([k,p])=>k===id&&p===shift.place).length,1);
  }
  assert.equal(shiftLocation(ordinary.teacher,2,847*MINUTE),"classroom");
  assert.equal(shiftLocation(ordinary.teacher,2,970*MINUTE),"library");
  assert.equal(shiftLocation(ordinary.teacher,0,970*MINUTE),undefined);
  for(const [i,[id,,,x,y,z]] of plan.work.entries()){
    assert.ok(Number.isFinite(nav.elevation(x,z,y,.264)),id);
    for(const [,,,u,h,v] of plan.work.slice(0,i))assert.ok(Math.abs(y-h)>2||Math.hypot(x-u,z-v)>.65);
  }
});

test("货架到收银台：走通每个货位、柜台不穿帮，同秒进门也不抢同一条缝",()=>{
  const old:Locations=JSON.parse(readFileSync(new URL("../assets/life3d/places.json",import.meta.url),"utf8")).places;
  const sites=survey(plan,old);
  for(const [k,choices] of Object.entries({supermarket:["fresh","pantry","restock-soap"],convenience:["buy-bento","milk"]})){
    const store=sites[k]!;
    const students=["lead","chinatsu","rina","shiori"];
    for(const item of choices)for(const id of students){
      const order={started:0,due:((item==="pantry"?8:5)+1)*MINUTE};
      const sample=(age:number)=>shopping(nav,store,k,id,item,order,age)!;
      let count=0;
      for(let t=0;t<=order.due;t+=153){
        const r=sample(t),[x,y,z]=r.point,[X,Y,Z]=r.frame!.camera;
        assert.ok(Number.isFinite(nav.elevation(x,z,y,.264)),[k,item,id,x,z].join());
        assert.ok(!nav.blocked(X,Z,Y-.043,Y+.043,.042));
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
  }
});

test("公告栏就在校门外。从学校路口走过去，读完走回同一点",()=>{
  const [,bx,,bz]=plan.items.find(([name])=>name==="gateDiary")!;
  const t={started:0,due:7*MINUTE};
  const places=new Set<string>();
  for(const id of ["lead","chinatsu","rina","shiori"]){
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
      assert.ok(Number.isFinite(nav.elevation(x,z,y,.287)));
      assert.ok(z>=bz);
    }
  }
  assert.equal(places.size,4);
});

test("看面包橱窗、沿河歇脚、绕开花坛。散步不循环倒带，时间花在真实的小路和长椅上",()=>{
  for(const [place,key,mins] of [["street","street-walk",3.25],["street","street-walk",5.75],
    ["park","park-bench",12],["river","riverside",7],["river","riverside",14]] as const){
    const t={started:0,due:mins*MINUTE};
    const seats=new Set<string>();
    for(const id of ["lead","chinatsu","rina","shiori"]){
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
        if(m.clip==="walk"||m.clip==="gaze")assert.ok(Number.isFinite(nav.elevation(x,z,y,.267)));
        if(m.clip==="gaze")pass.add(m.point.join());
        if(m.clip==="bench")seats.add(m.point.join());
        if(m.feet)steps.add(m.clip);
        a=x;b=z;previous=m.distance;
      }
      assert.equal(pass.size,place==="street"?2:place==="river"?1:0);
      if(place!=="street")assert.deepEqual([...steps],["sit_down","rise"]);
      const before=at(t.due*.53);
      at(t.due-16);
      assert.deepEqual(at(t.due*.53),before);
    }
    assert.equal(seats.size,place==="street"?0:4);
    for(const seat of seats){
      const [x,,z]=seat.split(",").map(Number);
      assert.ok(plan.items.some(([m,u,,v])=>m==="bench"&&Math.hypot(u-x!,v-z!)<.4));
    }
  }
});
