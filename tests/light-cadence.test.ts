import test from 'node:test';
import assert from 'node:assert/strict';
import { LightCadence } from '../src/life3d/walk/light-cadence.ts';
import { townQuality } from '../src/life3d/quality.ts';

for(const [name,{shadowHz:hz}] of Object.entries(townQuality)){
 test(name+"：连续 3 个周期内固定机位的日光、近灯交错；切镜和复位都要立即刷新",()=>{
  const clock=new LightCadence(),sun:number[]=[],local:number[]=[];
  const step=1000/(hz*4);
  for(let i=0;i<=12;i++){
   clock.step(i*step,hz,false);
   if(clock.sun)sun.push(i);
   if(clock.local)local.push(i);
  }
  assert.deepEqual(sun,[0,4,8,12]);
  assert.deepEqual(local,[0,2,6,10]);
  for(const cut of [true,false]){
   if(!cut)clock.reset();
   clock.step(12*step+1,hz,cut);
   assert.ok(clock.sun&&clock.local);
  }
 });

 test(name+"：卡顿和切镜不会拖过任一刷新截止时间",()=>{
  const clock=new LightCadence(),period=1000/hz-1;
  let sun=-Infinity,local=-Infinity,now=0;
  let sunFrames=0,localFrames=0;
  for(let i=0;i<3000;i++){
   const cut=i%251===0;
   now+=i%199===0?200:1+(i*13%31)*.43;
   clock.step(now,hz,cut);
   assert.equal(clock.sun,cut||now-sun>=period,"sun @ "+i);
   if(cut||now>=local+period)assert.ok(clock.local,"local @ "+i);
   if(clock.sun){sun=now;sunFrames++;}
   if(clock.local){local=now;localFrames++;}
  }
  assert.ok(sunFrames>0&&localFrames>0&&sunFrames<3000&&localFrames<3000);
 });
}
