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

test('all 40 surveyed starts have a floor; a road pin never becomes a spawn point',()=>{
 assert.equal(Object.keys(nav.goals).length,40);
 for(const key of Object.keys(nav.goals)){
  const [x,y,z]=nav.destination(key)!;
  assert.ok(Math.abs(nav.elevation(x,z,y)-y)<.01,key);
  assert.ok(Number.isFinite(nav.goals[key]![3]));
 }
 assert.equal(nav.destination('pin'),undefined);
 assert.equal(nav.destination([1e5,0,1e5]),undefined);
});

test('guidance stays on foot, retains the correct floor and follows the actual stairs',()=>{
 const signs=new Waymarks(nav);
 const from=nav.destination('classroom')!,to=nav.destination('canteen')!;
 assert.ok(signs.mark(from,'canteen'));
 const samples=signs.route.slice();
 assert.ok(samples.some(([,y])=>y>0&&y<3.6));
 const above:Point=[to[0],3.6,to[2]];
 signs.update(above);
 assert.ok(signs.route.length,'upstairs is not arrival');
 assert.ok(signs.mark(from,'canteen'));
 for(const point of samples){
  signs.update(point);
  if(gap(point,to)>1)assert.ok(signs.route.length);
 }
 assert.deepEqual(signs.route,[]);
});

test('a detour reconnects the marker without steering, then manual input takes over a guided walk',()=>{
 const walker=new Walker(plan);
 const signs=new Waymarks(walker.nav);
 walker.person=nav.destination('river')!;
 const start=walker.person;
 assert.ok(signs.mark(start,'wisteria'));
 for(let i=0;i<60;i++){walker.frame(1/30);signs.update(walker.person)}
 assert.deepEqual(walker.person,start);
 assert.equal(walker.travelled,0);
 // Turn away from the first segment and take several steps.
 const [x,,z]=signs.route[1]!;
 walker.look(Math.atan2(start[0]-x,z-start[2])-walker.yaw);
 for(let i=0;i<36;i++){walker.frame(1/30,1,0,true);signs.update(walker.person)}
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

test('sit from the open side, keep the cat’s space and stand back on the same paving',()=>{
 const place=seats(nav);
 for(const [,cx,cy,cz] of plan.cats){
  const [,x,h,z,face]=plan.items.find(([kind,u,,v])=>kind==='bench'&&Math.hypot(cx-u,cz-v)<1)!;
  const front=(r:number):Point=>[x+Math.sin(face)*r,h,z+Math.cos(face)*r];
  assert.equal(place(front(-.85)),undefined);
  const foot=front(.85),seat=place(foot)!;
  assert.ok(seat&&Math.hypot(cx-seat.x,cz-seat.z)>.72);
  assert.ok(Math.abs(cy-seat.y-.44)<.012);
  const rest=new Rest(seat,face+1);
  const body=rest.pose(2.1,foot)!;
  assert.equal(body.clip,'bench');assert.ok(Math.hypot(body.x-x,body.z-z)<.59);
  rest.rising=true;
  assert.equal(rest.pose(.5,foot)!.clip,'rise');
  assert.equal(rest.pose(1,foot),undefined);
  assert.deepEqual(foot,front(.85));
 }
});

test('长椅：先换脚转身，收脚后不再挪座；中途起身从当前这一步退回',()=>{
 const target={x:0,y:0,z:0,face:0};
 for(const [foot,angle] of [[[.38,0,.87],Math.PI],[[.38,0,.80],1.5],[[-.73,0,1.14],-2.32],[[0,0,.58],0]] as const){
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
  for(const delay of [.29,1.55]){
   const turn=new Rest(target,angle);
   const a=turn.pose(delay,start)!;
   turn.rising=true;
   const b=turn.pose(0,start)!;
   assert.deepEqual(b.feet,a.feet);
   assert.deepEqual(b.point,a.point);
   assert.equal(b.face,a.face);
   assert.ok(Math.abs(a.phase+b.phase-1)<1e-7);
   assert.equal(turn.pose(2,start),undefined);
  }
 }
});
