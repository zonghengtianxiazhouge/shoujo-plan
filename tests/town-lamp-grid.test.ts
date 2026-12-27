import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lightTable,PortraitLight,headlamps} from "../src/life3d/walk/lamps.ts";
import {interiorLights} from "../src/life3d/walk/interior-light.ts";
import {homeLighting} from "../src/life3d/walk/house-light.ts";
import {local,shift} from "../src/life3d/walk/geography.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));

// Read the one-metre headers as illumination() does. The intensity identifies
// each lamp, so a missing, duplicated or reordered source fails the check.
function lists(data:Float32Array,x:number,z:number){
  const key=4*(Math.floor(x)-16+(Math.floor(z)+611)*512);
  let offset=4*data[key]!;
  const take=(n:number)=>Array.from({length:n},()=>{
    const id=data[offset+4];
    offset+=8;
    return id;
  });
  return [take(data[key+1]!),take(data[key+2]!),take(data[key+3]!)];
}

test("校内按一米格筛灯，跨格灯和上下层各自保留原序，屋顶不受室内灯照射",()=>{
  const lamps:Plan["lamps"]=[
    [16.2,1,-89.8,.3,1,0,.1],[17.8,5,-89.8,.3,2,1,0],
    [17,4,-89.8,.4,3,2,0],[17,2,-89.8,.4,4,0,.2],
    [17.9,3,-89.8,.2,5,3,0],[16.2,2,-88.2,.3,6,1,0],
    [95.9,6,-83.91,.5,7,0,0],[16.1,2,-98.09,.5,8,0,0],
  ];
  const table=lightTable(lamps);
  const data=table.image.data as Float32Array;
  assert.deepEqual(lists(data,16.999,-89.8),[[],[1,4],[3]]);
  assert.deepEqual(lists(data,17,-89.8),[[],[4,5],[2,3]]);
  assert.deepEqual(lists(data,16.2,-88.2),[[],[6],[]]);
  assert.deepEqual(lists(data,95.99,-83.901),[[],[],[7]]);
  assert.deepEqual(lists(data,16.01,-98.099),[[],[8],[]]);
  table.dispose();
});

test("校内临界灯保留逐灯判断，额外楼层有灯时保留完整序列",()=>{
  const table=lightTable([
    [19,3.52,-91,1,1,0,0],[19,4,-91,1,2,1,0],
    [35,1,-93,1,3,1,0],[35,8,-93,1,4,0,0],[35,6,-93,1,5,1,0],
  ]);
  const data=table.image.data as Float32Array;
  assert.deepEqual(lists(data,19,-91),[[1,2],[],[]]);
  assert.equal(data[4*(19-16+(611-91)*512)+2],-1);
  assert.deepEqual(lists(data,35,-93),[[3,4,5],[3],[5]]);
  table.dispose();
});

test("货架区实景：两种店宽各有十二根灯带，灯格中心地面不再落在射程外",()=>{
  for(const id of ["supermarket","convenience"]){
    const block=plan.blocks.find(b=>b[0]===id)!;
    const [,x,z,w,,angle]=block;
    const {rooms,spans}=interiorLights(plan.lamps,{blocks:[block]});
    assert.equal(spans.size,12);
    assert.ok(rooms[0]!.cool>0&&rooms[0]!.warm===0);
    const [px,pz]=shift([x,z,angle],.319*w/2,0);
    let covered=0;
    for(const [[u,y,v,r],half] of spans){
      assert.ok(Math.abs(half-.112*w)<1e-6);
      const dx=px-u,dz=pz-v;
      const across=dx*Math.cos(angle)-dz*Math.sin(angle);
      const along=dx*Math.sin(angle)+dz*Math.cos(angle);
      if(Math.hypot(Math.max(0,Math.abs(across)-half),along,y-.114)<r)covered++;
    }
    assert.ok(covered>=4);
  }
  const {rooms}=interiorLights(plan.lamps,{blocks:plan.blocks.filter(b=>b[0]!=="houseBaker")});
  assert.equal(rooms.length,7); // 不把影院、住宅、学校和车站当作卖场。
  assert.ok(rooms.some(r=>r.warm>0&&r.cool===0));
  assert.ok(rooms.some(r=>r.warm>0&&r.cool>0));
});

test("灯带端部跨进相邻格，随建筑旋转；熄灯后不从橱窗、冷柜或路灯算室内反射",()=>{
  const blocks:Plan["blocks"]=[["supermarket",.2,.2,18,14,Math.PI/2]];
  const other:Plan["lamps"]=[
    [.2,2.08,.2,2.357,.581,1,0],[.2,1.9,.2,4,.46,2,0],[.2,3.2,.2,8,2.68,3,0],
    [.2,2.963,10,4.191,.914,1,0],[.2,2.963,.2,4.191,0,1,0],
  ];
  assert.equal(interiorLights(other,{blocks}).rooms.length,0);
  const table=lightTable([[.2,2.963,.2,4.191,.914,1,0]],{blocks});
  // 6–9 m: 区块最近端离灯心 5.8 m，离发光段端点只有 3.784 m。
  const data=table.image.data as Float32Array;
  const key=4*(352+(219+2)*512),i=data[key]!*4;
  assert.deepEqual([...data.slice(key+1,key+4)],[1,-1,1]);
  assert.ok(Math.abs(data[i-10]!)<1e-6);
  assert.deepEqual([...data.slice(i-9,i-5)],[-1,9,7,0]);
  assert.ok(data[i-5]!>0);
  assert.equal(data[i-2],0); // 有顶灯，但不能从屋顶透进天光。
  assert.ok(Math.abs(data[i+7]!-2.016)<1e-5);
  assert.ok(Math.abs(data[i+3]!-data[i+7]!-4.191)<1e-5);
  table.dispose();
});

test("面包房灯带只覆盖三组橱窗货架，柜台和长椅的投影灯不跟着拉长",()=>{
  const blocks=plan.blocks.filter(b=>b[0]==="houseBaker");
  const {rooms,spans}=interiorLights(plan.lamps,{blocks});
  assert.equal(rooms.length,1);
  const room=rooms[0]!;
  assert.equal(spans.size,1);
  const [strip,half]=[...spans][0]!;
  assert.equal(strip[6],0);
  assert.ok(half>2&&room.warm>0&&room.cool===0);
  const shelves=plan.items.filter(i=>i[0]==="breadShelf");
  assert.equal(shelves.length,3);
  for(const [,x,y,z] of shelves){
    const [u,v]=local([room.x,room.z,blocks[0]![5]],x,z);
    assert.ok(Math.abs(u)+.65<half&&Math.abs(v)<room.halfDepth);
    assert.ok(y>room.base&&y+1.36<room.top);
  }
  assert.equal(interiorLights(plan.lamps.filter(l=>l!==strip),{blocks}).rooms.length,0);
});

test("四座温室按实测棚顶范围接收天光；无电灯的格子也须能取到透光数据",()=>{
  const {rooms,spans}=interiorLights([],plan);
  assert.equal(rooms.length,4);assert.equal(spans.size,0);
  const table=lightTable([],plan);
  const data=table.image.data as Float32Array;
  for(const room of rooms){
    assert.ok(room.sky>0&&room.warm===0&&room.cool===0);
    assert.ok(room.base<=0&&room.top>2.9);
    const k=4*(352+Math.floor(room.x/3)+(219+Math.floor(room.z/3))*512);
    assert.equal(data[k+1],0);assert.equal(data[k+2],-1);
    const group=Array.from({length:data[k+3]!},(_,i)=>4*(data[k]!-3*(i+1)));
    assert.ok(group.some(j=>data[j]===Math.fround(room.x)&&data[j+1]===Math.fround(room.z)&&
      data[j+10]===Math.fround(room.sky)));
  }
  table.dispose();
});

test("按灯座配对外墙灯，不依赖灯序，同格的独立路灯保持全向",()=>{
  const lamps:Plan["lamps"]=[
    [3.146,1.786,2.1,3.785,1.688,3,0],[3.146,2,2.1,3.785,1.688,3,0],
    [3.146,1.786,2.1,3.785,1.688,0,.2],
  ];
  const table=lightTable(lamps,{items:[["gardenLight",2.7,1.7,2.1,Math.PI/2]]});
  const data=table.image.data as Float32Array;
  for(const column of [0,1]){
    const i=data[4*(352+column+219*512)]!*4;
    assert.equal(data[i+5],4);
    assert.equal(data[i+6],1);
    assert.ok(Math.abs(data[i+7]!)<1e-6);
    assert.deepEqual([...data.slice(i+13,i+16)],[3,0,0]);
    assert.equal(data[i+21],0);
    assert.equal(data[i+22],Math.fround(.2));
  }
  table.dispose();
});

test("初遇关灯、夜灯、探索和醒来分别生效；每户仅床头灯低于开关分界",()=>{
  const scene=()=>({...headlamps(),lightRecords:{value:null},dusk:{value:1},wet:{value:0}});
  const host=scene(),walk=scene(),actor=new PortraitLight();
  const apply=homeLighting(plan,host);
  assert.ok(apply("room",false,true));
  const bounds=host.quietBounds.value;
  assert.ok(bounds.x>0&&bounds.w===0);
  assert.equal(apply("room",false,true),false);
  for(const id of Object.keys(plan.homes)){
    assert.ok(apply(id,true,false));
    const [x,z,cos,negSin]=host.quietFlat.value.toArray();
    const angle=Math.atan2(-negSin,cos);
    const reading=plan.lamps.filter(([u,h,v,,,tone])=>{
      const [dx,dz]=local([x,z,angle],u,v);
      return tone===0&&h<bounds.z&&Math.abs(dx)<bounds.x&&Math.abs(dz)<bounds.y;
    });
    assert.equal(reading.length,1);
    assert.equal(reading[0]![6],0); // 熄灯后不应保留主灯的锥形投影。
    assert.ok(plan.items.some(([kit,u,,v])=>kit==="readingLight"&&
      Math.hypot(u-reading[0]![0],v-reading[0]![2])<.1));
    assert.ok(bounds.w>0&&bounds.w<1);
    actor.follow(host);
    assert.equal(actor.beams.quietBounds.value,bounds);
    actor.follow(walk);
    assert.equal(actor.beams.quietBounds.value.x,0);
    assert.ok(bounds.x>0);
  }
  actor.follow(host);
  assert.ok(apply("room",false,false));
  assert.equal(actor.beams.quietBounds.value.x,0);
  assert.equal(apply("cinema",true,false),false);
});
