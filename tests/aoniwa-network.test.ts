import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { circulation, survey } from "../src/content/town/map.ts";
import { footways } from "../src/content/town/footways.ts";
import { open, passageCheckpoint, route } from "../src/life/places.ts";
import { MINUTE, type Environment } from "../src/life/types.ts";
import { lanes } from "../src/life3d/walk/lanes.ts";
import { TownPath, type Plan } from "../src/life3d/walk/path.ts";

const town=officialTown(),life=town.config.life,env:Environment={closed:[],circulation,survey};
const noon=Date.UTC(2026,11,7,12);
const at=(from:string,to:string,world=env)=>route(life,world,from,to,noon,"lead");

test("双向走遍实景。时间、路程、楼层和门口坐标来自同一座镇子",()=>{
  const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
  const nav=new TownPath(plan);
  assert.equal(footways.length,Object.keys(lanes).length);
  for(const [a,b,dry,wet,metres] of footways){
    const path=lanes[a+">"+b]!;
    assert.deepEqual(path[0]!.slice(0,3),plan.sites[a]!.slice(0,3));
    assert.deepEqual(path.at(-1)!.slice(0,3),plan.sites[b]!.slice(0,3));
    assert.ok(Math.abs(dry*60-path.at(-1)![3])<1.88&&wet>=dry);
    for(const order of [path,[...path].reverse()]){
      let floor=order[0]![1],length=0;
      for(let i=1;i<order.length;i++){
        const [x,,z]=order[i-1]!,[X,Y,Z]=order[i]!;
        const distance=Math.hypot(X-x,Z-z),n=Math.ceil(distance/.085);
        length+=distance;
        for(let j=1;j<=n;j++){
          floor=nav.elevation(x+(X-x)*j/n,z+(Z-z)*j/n,floor);
          if(!Number.isFinite(floor))assert.fail([a,b,x,z,X,Z].join(" "));
        }
        assert.ok(Math.abs(floor-Y)<.27);
      }
      assert.ok(Math.abs(metres-length)<.051);
    }
  }
  for(const from of Object.keys(life.places))for(const to of Object.keys(life.places)){
    if(!open(life,env,from,noon,"lead")||!open(life,env,to,noon,"lead"))continue;
    const path=at(from,to);
    assert.ok(path,from+" → "+to);
    assert.ok(Number.isSafeInteger(path.travelMinutes*MINUTE));
    assert.equal(path.legs!.reduce((n,l)=>n+l.minutes,0),path.travelMinutes);
  }
});

test("校内走楼梯，不绕校门；校外进校经过门禁，个人住址不借道",()=>{
  assert.deepEqual(at("classroom","library")?.nodes,["classroom","library"]);
  assert.equal(at("classroom","canteen")?.legs?.[0]?.metres,110.5);
  assert.deepEqual(at("room","classroom")?.nodes,["room","school","classroom"]);
  assert.equal(at("room","shiori-home"),null);
  const closed={...env,closed:["school"]};
  assert.equal(at("library","classroom",closed),null);
  assert.equal(at("room","canteen",closed),null);
  assert.ok(at("classroom","room",closed));
  const rain={...env,weather:{school:"rain" as const}};
  assert.deepEqual(at("classroom","library",rain),at("classroom","library"));
  assert.ok(at("room","school",rain)!.travelMinutes>at("room","school")!.travelMinutes);
  const trip=at("classroom","bookstore")!;
  trip.passageChecked=true;
  const atMs=noon+trip.travelMinutes*MINUTE;
  assert.deepEqual(passageCheckpoint(life,{...rain,passages:{bookstore:{closed:true,start:noon+1,until:atMs+1,sequence:123}}},
    trip,noon,noon+1,"lead"),{at:atMs,before:"school"});
});

test("开局与动线版本绑定。旧档沿用旧路钟，不靠修改存档切换",()=>{
  const legacy=town.start(undefined,"school");
  const old=legacy.attribute("life.environment") as Environment;
  assert.equal(at("classroom","library",old)?.travelMinutes,5);
  assert.deepEqual(town.restore(legacy.snapshot()).snapshot(),legacy.snapshot());
  const current=town.start(undefined,"aoniwa"),s=current.snapshot();
  assert.equal((s.world.attributes["life.environment"] as Environment).circulation,circulation);
  delete (s.world.attributes["life.environment"] as Environment).circulation;
  assert.throws(()=>town.restore(s),/开局与存档/);
});
