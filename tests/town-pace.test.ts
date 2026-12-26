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
  const mid=line.duration*.51,first=pair(nav,mid);
  // Ten lateral probes per clear station; thousands of stations on this route.
  assert.ok(probes<1500);
  probes=0;
  assert.deepEqual(pair(nav,mid),first);
  assert.ok(probes<=2);
  const other=new TownPath(plan);
  const times=[0,mid-1,mid+.02,mid+3.6,mid+6,line.duration];
  const ordered=times.map(t=>pair(other,t));
  assert.deepEqual(times.reverse().map(t=>pair(nav,t)),ordered.reverse());
});

test("按需路宽包含窗口外的窄门，保留两侧完整的收拢与展开斜坡",()=>{
  const nav=new TownPath(plan),line=trail([[0,0,0,0],[0,0,300,300]]);
  const beat=.075,door=1000;
  nav.rail.nearest=()=>undefined;
  nav.elevation=(_x,z,_y,r)=>r===.297&&Math.abs(z-door*beat)<.001?NaN:0;
  // A zero-width sample constrains ten neighbours either way. The original
  // two-way ramp adds 0.334 m/s until reaching the full 0.403 m offset.
  for(const delta of [-57,43,-26,26,-11,11,-10,0,10,25,-25,27,-27]){
    let expected=0;
    for(let i=10;i<Math.abs(delta);i++)expected=Math.fround(expected+beat*.334);
    expected=Math.min(expected,Math.fround(.403));
    const pair=keepPace(nav,line,(door+delta)*beat,"lead",false,[peer]);
    for(const member of pair)assert.ok(Math.abs(Math.abs(member.point[0])-expected)<1e-11);
  }
});
