import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TownPath,type Plan,type Point} from '../src/life3d/walk/path.ts';
import {Walker} from '../src/life3d/walk/walker.ts';
import {Waymarks} from '../src/life3d/walk/waymarks.ts';
import {Rest,seats} from '../src/life3d/walk/bench.ts';

const plan:Plan=JSON.parse(readFileSync(new URL('../assets/life3d/plan.json',import.meta.url),'utf8'));
const nav=new TownPath(plan);
const gap=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

test("勘测入口都有脚下的地面与朝向，路标和越界点都不能用作出生点",()=>{
  const entries=Object.entries(nav.goals);
  assert.equal(entries.length,40);
  for (const [key,goal] of entries) {
    const [x,y,z]=nav.destination(key)!;
    assert.ok(Math.abs(nav.elevation(x,z,y)-y)<.01,key);
    assert.ok(Number.isFinite(goal[3]));
  }
  assert.equal(nav.destination("pin"),undefined);
  assert.equal(nav.destination([1e5,0,1e5]),undefined);
});

test("教室到食堂：同一水平位置不能跨楼层判定到达，走完实测楼梯才收起指引",()=>{
  const signs=new Waymarks(nav), from=nav.destination("classroom")!, to=nav.destination("canteen")!;
  assert.ok(signs.mark(from,"canteen"));
  const route=signs.route.slice();
  assert.ok(route.some(([,y])=>y>0&&y<3.6));
  signs.update([to[0],3.6,to[2]]);
  assert.ok(signs.route.length);
  assert.ok(signs.mark(from,"canteen"));
  assert.deepEqual(signs.route,route);
  for (const point of route) {
    signs.update(point);
    const offset=signs.offset;
    signs.update(point);
    assert.equal(signs.offset,offset);
    if (gap(point,to)>1) assert.ok(signs.route.length);
  }
  assert.deepEqual(signs.route,[]);
  assert.equal(signs.offset,0);
});

test("路标不接管行走；偏离后仍指向原目标，开启自动行走后按键即接管",()=>{
  const walker=new Walker(plan), signs=new Waymarks(walker.nav);
  walker.person=nav.destination("river")!;
  const start:Point=[...walker.person];
  assert.ok(signs.mark(start,"wisteria"));
  const step=(frames:number,forward=0)=>{
    for(let i=0;i<frames;i++){
      walker.frame(1/30,forward,0,forward!==0);
      signs.update(walker.person);
      assert.deepEqual(walker.route,[]);
    }
  };
  step(60);
  assert.deepEqual(walker.person,start);
  assert.equal(walker.travelled,0);
  const [x,,z]=signs.route[1]!;
  walker.look(Math.atan2(start[0]-x,z-start[2])-walker.yaw);
  step(36,1);
 assert.ok(walker.travelled>2);
 assert.ok(gap(signs.route[0]!,start)>1.5);
 assert.deepEqual(signs.route.at(-1),nav.destination('wisteria'));
 assert.deepEqual(walker.route,[]);
 signs.clear();
 assert.ok(walker.guide('wisteria'));
 assert.ok(walker.route.length);
 walker.frame(.05,1);
 assert.equal(walker.route.length,0);
});

test("长椅只从正面入座；每只猫保留活动空间，起来回到原铺面",()=>{
  const place=seats(nav);
  assert.ok(plan.cats.length);
 for(const [,cx,cy,cz] of plan.cats){
  const [,x,h,z,face]=plan.items.find(([kind,u,,v])=>kind==='bench'&&Math.hypot(cx-u,cz-v)<1)!;
  const front=(r:number):Point=>[x+Math.sin(face)*r,h,z+Math.cos(face)*r];
  assert.equal(place(front(-.85)),undefined);
  const foot=front(.85),seat=place(foot)!;
  assert.ok(seat&&Math.hypot(cx-seat.x,cz-seat.z)>.72);
  assert.ok(Math.abs(cy-seat.y-.44)<.012);
  const rest=new Rest(seat,face+1);
  const body=rest.pose(2.1,foot)!;
  assert.equal(body.clip,"bench");
  assert.ok(Math.hypot(body.x-x,body.z-z)<.59);
  rest.rising=true;
  assert.equal(rest.pose(.5,foot)!.clip,"rise");
  assert.equal(rest.pose(1,foot),undefined);
  assert.deepEqual(foot,front(.85));
 }
});

const target={x:0,y:0,z:0,face:0};
const approaches=[[[.38,0,.87],Math.PI],[[.38,0,.80],1.5],[[-.73,0,1.14],-2.32],[[0,0,.58],0]] as const;
for(const [foot,angle] of approaches) {
 test("长椅换脚后坐稳，动作任意时刻可无跳变地起身，朝向 "+angle,()=>{
  const start:Point=[...foot],rest=new Rest(target,angle),lifted=new Set<string>();
  let previous=rest.pose(0,start)!;
  assert.ok(gap(previous.point,start)<1e-6);
  for(let i=1;i<=220;i++){
   const q=rest.pose(1/60,start)!;
   if(q.feet){
    const {left,right}=q.feet;
    assert.equal(Math.min(left.lift,right.lift),0);
    if(left.lift>.016)lifted.add('left');
    if(right.lift>.016)lifted.add('right');
   }
   if(q.phase>=.06){
    assert.deepEqual([q.x,q.z,q.face],[0,0,0]);
    assert.equal(q.feet,undefined);
   }
   assert.ok(gap(previous.point,q.point)<.04);
   previous=q;
  }
  assert.equal(previous.clip,'bench');
  assert.equal(lifted.size,2);
  for(const delay of [.29,.65,1.55]){
   const turn=new Rest(target,angle);
   const before=turn.pose(delay,start)!;
   turn.rising=true;
   const after=turn.pose(0,start)!;
   assert.deepEqual([after.feet,after.point,after.face],[before.feet,before.point,before.face]);
   assert.ok(Math.abs(before.phase+after.phase-1)<1e-7);
   assert.equal(turn.pose(2,start),undefined);
   assert.deepEqual(start,foot);
  }
 });
}
