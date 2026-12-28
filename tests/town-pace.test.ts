import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {itinerary,trail} from "../src/life3d/walk/itinerary.ts";
import {keepPace} from "../src/life3d/walk/pace-group.ts";
import {TownPath,type Plan} from "../src/life3d/walk/path.ts";

const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
const peer={id:"chinatsu",name:"千夏",offset:0,waiting:false};

test("长路上初遇同行者只勘察附近路宽；回看、暂停与顺序经过走出相同脚印",()=>{
  const line=itinerary("school","cinema"),nav=new TownPath(plan);
  const elevation=nav.elevation.bind(nav);
  let probes=0;
  nav.elevation=(...args)=>{probes++;return elevation(...args);};
  const pair=(map:TownPath,t:number)=>keepPace(map,line,t,"lead",false,[peer]);
  const mid=line.duration*.51;
  const visit=(at:number,limit:number)=>{
    probes=0;
    const pose=pair(nav,at);
    assert.ok(probes<=limit,"probes "+probes+" / "+limit);
    return pose;
  };
  const initial=visit(mid,1499);
  for(let i=0;i<3;i++)assert.deepEqual(visit(mid,2),initial);
  const other=new TownPath(plan);
  const times=[0,mid-1,mid,mid,mid+.02,mid+3.6,mid+6,line.duration];
  const ordered=times.map(t=>pair(other,t));
  for(const index of [7,6,5,4,3,2,1,0,4,2,6,0,7]){
    assert.deepEqual(pair(nav,times[index]!),ordered[index],"seek "+index);
  }
});

test("按需路宽包含窗口外的窄门，保留两侧完整的收拢与展开斜坡",()=>{
  const nav=new TownPath(plan),line=trail([[0,0,0,0],[0,0,300,300]]);
  const beat=.075,door=1000;
  nav.rail.nearest=()=>undefined;
  nav.elevation=(_x,z,_y,r)=>r===.297&&Math.abs(z-door*beat)<.001?NaN:0;
  // A zero-width sample constrains ten neighbours either way. The original
  // two-way ramp adds 0.334 m/s until reaching the full 0.403 m offset.
  for(const delta of [-57,43,...Array.from({length:28},(_,i)=>[i,-i]).flat()]){
    const ramp=Array.from({length:Math.max(0,Math.abs(delta)-10)},()=>beat*.334);
    const width=Math.min(Math.fround(.403),ramp.reduce((width,step)=>Math.fround(width+step),0));
    const pair=keepPace(nav,line,(door+delta)*beat,"lead",false,[peer]);
    assert.equal(pair.length,2);
    const offsets=pair.map(member=>member.point[0]);
    assert.ok(Math.abs(offsets[0]!+offsets[1]!)<1e-11);
    assert.ok(offsets.every(x=>Math.abs(Math.abs(x)-width)<1e-11),String(delta));
  }
});
