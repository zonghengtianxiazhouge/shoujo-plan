import test from 'node:test';
import assert from 'node:assert/strict';
import { LightCadence } from '../src/life3d/walk/light-cadence.ts';
import { townQuality } from '../src/life3d/quality.ts';

test("晴天固定镜头：首帧完整，之后错开太阳与近灯/静止窗的重绘",()=>{
 const clock=new LightCadence(),sun:number[]=[],local:number[]=[];
 for(let i=0;i<=12;i++){
  clock.step(i*1000/120,30,false);
  if(clock.sun)sun.push(i);
  if(clock.local)local.push(i);
 }
 assert.deepEqual(sun,[0,4,8,12]);
 assert.deepEqual(local,[0,2,6,10]);
 clock.step(103,30,true);
 assert.ok(clock.sun&&clock.local);
 clock.reset();
 clock.step(105,60,false);
 assert.ok(clock.sun&&clock.local);
});

test("任意档位的变帧率与停顿：每一路到原间隔的第一帧必须刷新，不能拿延迟换低帧",()=>{
 for(const {shadowHz:hz} of Object.values(townQuality)){
  const clock=new LightCadence();
  const period=1000/hz-1;
  let sun=-Infinity,local=-Infinity,now=0;
  for(let i=0;i<3000;i++){
   const cut=i%251===0;
   now+=i%199===0?200:1+(i*13%31)*.43;
   clock.step(now,hz,cut);
   assert.equal(clock.sun,cut||now-sun>=period);
   if(cut||now>=local+period)assert.ok(clock.local);
   if(clock.sun)sun=now;
   if(clock.local)local=now;
  }
 }
});
