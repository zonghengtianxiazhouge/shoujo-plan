import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { circulation, survey } from "../src/content/town/map.ts";
import { footways } from "../src/content/town/footways.ts";
import { departure, open, passageCheckpoint, route } from "../src/life/places.ts";
import { MINUTE, type Environment } from "../src/life/types.ts";
import { lanes } from "../src/life3d/walk/lanes.ts";
import { TownPath, type Plan } from "../src/life3d/walk/path.ts";

const town=officialTown(), life=town.config.life, noon=Date.UTC(2026,11,7,12);
const dry:Environment={circulation,survey,closed:[]};
const wet:Environment={...dry,weather:{school:"rain"}};
const walk=(a:string,b:string,env=dry)=>route(life,env,a,b,noon,"lead");

test("逐段沿实景正走和逆走，门牌、高度、长度与设定的干路秒数一致",()=>{
  const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
  const mesh=new TownPath(plan);
  assert.deepEqual(Object.keys(lanes).sort(),footways.map(([a,b])=>a+">"+b).sort());
  for(const [a,b,minutes,rain,distance] of footways){
    const key=a+">"+b, lane=lanes[key]!;
    assert.ok(rain>=minutes && Math.abs(lane.at(-1)![3]-60*minutes)<1.88,key);
    for(const [start,end,waypoints] of [[a,b,lane],[b,a,[...lane].reverse()]] as const){
      const origin=plan.sites[start]!, destination=plan.sites[end]!;
      assert.deepEqual(waypoints[0]!.slice(0,3),origin.slice(0,3),key);
      assert.deepEqual(waypoints.at(-1)!.slice(0,3),destination.slice(0,3),key);
      let floor=origin[1],length=0;
      for(const [i,point] of waypoints.entries()){
        if(!i)continue;
        const [x,,z]=waypoints[i-1]!,dx=point[0]-x,dz=point[2]-z;
        const metres=Math.hypot(dx,dz), n=Math.max(1,Math.ceil(metres/.085));
        length+=metres;
        for(let sample=1;sample<=n;sample++){
          floor=mesh.elevation(x+dx*sample/n,z+dz*sample/n,floor);
          assert.ok(Number.isFinite(floor),key+" #"+i);
        }
        assert.ok(Math.abs(floor-point[1])<.27,key+" floor #"+i);
      }
      assert.ok(Math.abs(length-distance)<.051,key);
    }
  }
});

test("午间所有可用目的地都可达，每条路线的起止、分段与毫秒一致",()=>{
  const sites=Object.keys(life.places).filter(site=>open(life,dry,site,noon,"lead"));
  assert.ok(sites.includes("classroom")&&sites.includes("room"));
  for(const from of sites)for(const to of sites){
    const path=walk(from,to);
    assert.ok(path?.legs,from+" → "+to);
    assert.equal(path.nodes[0],from);
    assert.equal(path.nodes.at(-1),to);
    assert.equal(path.legs.length+1,path.nodes.length);
    const elapsed=path.legs.reduce((ms,leg)=>ms+leg.minutes*MINUTE,0);
    assert.ok(Number.isSafeInteger(elapsed));
    assert.equal(elapsed,path.travelMinutes*MINUTE);
  }
});

test("进校与离校是两种权限；雨天只改变室外出发时间",()=>{
  const locked={...dry,closed:["school"]};
  assert.deepEqual(walk("room","classroom")!.nodes,["room","school","classroom"]);
  assert.deepEqual(walk("classroom","library")!.nodes,["classroom","library"]);
  assert.equal(walk("classroom","canteen")!.legs![0]!.metres,110.5);
  for(const from of ["room","library"])assert.equal(walk(from,"classroom",locked),null);
  assert.ok(walk("classroom","room",locked));
  assert.equal(walk("room","shiori-home"),null);
  assert.deepEqual(walk("classroom","library",wet),walk("classroom","library"));
  assert.ok(departure(life,wet,"room","school",noon,"lead")<departure(life,dry,"room","school",noon,"lead"));
  assert.ok(walk("room","school",wet)!.travelMinutes>walk("room","school")!.travelMinutes);
});

test("途中干预只在过门时生效，提前一毫秒结束和抵达后一毫秒结束结果相反",()=>{
  const trip={...walk("classroom","bookstore")!,passageChecked:true as const};
  const arrival=noon+trip.travelMinutes*MINUTE;
  const checkpoint=(until:number,now=noon+1)=>passageCheckpoint(life,{...wet,passages:{
    bookstore:{start:noon+1,until,sequence:1,closed:true},
  }},trip,noon,now,"lead");
  assert.equal(checkpoint(arrival-1),undefined);
  assert.equal(checkpoint(arrival),undefined);
  assert.deepEqual(checkpoint(arrival+1),{before:"school",at:arrival});
  assert.equal(checkpoint(arrival+10,arrival+1),undefined);
});

test("当前地图可以读回，不用默认动线填补损坏的存档",()=>{
  const snapshot=town.start(undefined,"aoniwa").snapshot();
  const environment=snapshot.world.attributes["life.environment"] as Environment;
  assert.equal(environment.circulation,circulation);
  assert.equal(town.restore(snapshot).nowMs,snapshot.world.nowMs);
  delete environment.circulation;
  assert.throws(()=>town.restore(snapshot),/动线版本/);
});
