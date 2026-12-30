import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {lightTable,PortraitLight,headlamps,lighting} from "../src/life3d/walk/lamps.ts";
import {finishStreet} from "../src/life3d/walk/commute-light.ts";
import {campus,interiors} from "../src/life3d/walk/commute-layout.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";
import {interiorLights} from "../src/life3d/walk/interior-light.ts";
import {homeLighting} from "../src/life3d/walk/house-light.ts";
import {local,shift} from "../src/life3d/walk/geography.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));

test("极致住宅与教室墙面使用灯罩角度衰减，保留近场和桌灯的原有光带",()=>{
  // Build the actual material programs without creating a WebGL context.
  assert.doesNotMatch(lighting,/#define STREET_LAMP_SPREAD/);
  for(const [slot,name] of [[interiors,"HomeLime"],[campus,"ClassLime"]] as const){
    const m=new T.MeshStandardMaterial({name}),mesh=new T.Mesh(new T.BufferGeometry(),m);
    const day={uniforms:{},street:{uniforms:{}}} as Daylight;
    finishStreet(new T.Group().add(mesh),slot,day,{value:0},{value:new T.Vector3()});
    const shader={...T.ShaderLib.standard!,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader,{} as T.WebGLRenderer);
    assert.match(shader.fragmentShader,/#define STREET_LAMP_SPREAD 1[\s\S]*#ifdef STREET_LAMP_SPREAD/);
    mesh.geometry.dispose();m.dispose();
  }
  // Measure the cone with the constants actually sent to the GPU.
  const cone=/if\(info\.z>([.\d]+)\)drop\*=min\(1\.,([.\d]+)\*invDistance\)/.exec(lighting.replace(/\s/g,""));
  assert.ok(cone);
  const scale=(radius:number,distance:number)=>radius>Number(cone[1])?Math.min(1,Number(cone[2])/distance):1;
  const sockets=new Set(plan.lamps.map(l=>l[6]));
  for(const radius of [.081,.092,.172,.188,.251]){
    assert.ok(sockets.has(radius));
    assert.equal(scale(radius,.30),1);
    if(radius<.1)assert.equal(scale(radius,1.45),1);
    else {
      assert.ok(.132/scale(radius,2)>.5); // half a metre of transition on a wall
      assert.ok(1.1*scale(radius,4.59)>.081); // unchanged output below the shade
    }
  }
});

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
  const expected=[
    [16.999,-89.8,[[],[1,4],[3]]],[17,-89.8,[[],[4,5],[2,3]]],
    [16.2,-88.2,[[],[6],[]]],[95.99,-83.901,[[],[],[7]]],[16.01,-98.099,[[],[8],[]]],
  ] as const;
  for(const reversed of [false,true]){
    const table=lightTable(reversed?lamps.slice().reverse():lamps);
    try{
      const data=table.image.data as Float32Array;
      for(const [x,z,floors] of expected){
        const sorted=floors.map(row=>reversed?[...row].reverse():row);
        assert.deepEqual(lists(data,x,z),sorted,"grid "+x+","+z);
      }
    }finally{table.dispose();}
  }
});

test("校内临界灯保留逐灯判断，额外楼层有灯时保留完整序列",()=>{
  const table=lightTable([
    [19,3.52,-91,1,1,0,0],[19,4,-91,1,2,1,0],
    [35,1,-93,1,3,1,0],[35,8,-93,1,4,0,0],[35,6,-93,1,5,1,0],
  ]);
  const data=table.image.data as Float32Array;
  const cases=[[19,-91,[[1,2],[],[]],-1],[35,-93,[[3,4,5],[3],[5]],1]] as const;
  for(const [x,z,columns,flag] of cases){
    const offset=4*(x-16+(611+z)*512);
    assert.equal(data[offset+2],flag);
    assert.deepEqual(lists(data,x,z),columns);
  }
  table.dispose();
});

test("货架区实景：两种店宽各有十二根灯带，灯格中心地面不再落在射程外",()=>{
  for(const id of ["supermarket","convenience"]){
    const block=plan.blocks.find(b=>b[0]===id)!;
    const [,x,z,w,,angle]=block;
    const {rooms,spans}=interiorLights(plan.lamps,{blocks:[block]});
    const lights=[...spans];
    assert.deepEqual([lights.length,rooms[0]!.cool>0,rooms[0]!.warm],[12,true,0],id);
    for(const [,half] of lights)assert.ok(Math.abs(half-.112*w)<1e-6);
    const [px,pz]=shift([x,z,angle],.319*w/2,0);
    const coverage=lights.filter(([[u,y,v,r],half])=>{
      const [cross,along]=local([u,v,angle],px,pz);
      const distance=Math.hypot(Math.max(0,Math.abs(cross)-half),along,y-.114);
      return distance<r;
    });
    assert.ok(coverage.length>=4,id+" "+coverage.length);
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
  for(const candidates of [other,...other.map(lamp=>[lamp])]){
    assert.deepEqual(interiorLights(candidates,{blocks}).rooms,[]);
  }
  const table=lightTable([[.2,2.963,.2,4.191,.914,1,0]],{blocks});
  // 6–9 m: 区块最近端离灯心 5.8 m，离发光段端点只有 3.784 m。
  const data=table.image.data as Float32Array;
  const key=4*(352+(219+2)*512),i=data[key]!*4;
  const header=data.slice(key+1,key+4),room=data.slice(i-10,i-1),lamp=data.slice(i,i+8);
  assert.deepEqual([...header],[1,-1,1]);
  assert.deepEqual([...room.slice(1,5)],[-1,9,7,0]);
  assert.ok(Math.abs(room[0]!)<1e-6&&room[5]!>0);
  assert.equal(room[8],0);
  const half=lamp[7]!,reach=lamp[3]!-half;
  assert.ok(Math.abs(half-2.016)<1e-5&&Math.abs(reach-4.191)<1e-5);
  assert.ok(reach<5.8&&reach+half>5.8);
  table.dispose();
});

test("面包房灯带只覆盖三组橱窗货架，柜台和长椅的投影灯不跟着拉长",()=>{
  const blocks=plan.blocks.filter(b=>b[0]==="houseBaker");
  const {rooms,spans}=interiorLights(plan.lamps,{blocks});
  assert.deepEqual([rooms.length,spans.size],[1,1]);
  const room=rooms[0]!,[strip,half]=[...spans][0]!;
  assert.deepEqual([strip[6],room.cool,room.warm>0,half>2],[0,0,true,true]);
  const covered=plan.items.filter(i=>i[0]==="breadShelf").map(([,x,y,z])=>{
    const [u,v]=local([room.x,room.z,blocks[0]![5]],x,z);
    return Math.abs(u)+.65<half&&Math.abs(v)<room.halfDepth&&y>room.base&&y+1.36<room.top;
  });
  assert.deepEqual(covered,[true,true,true]);
  const other=plan.lamps.filter(lamp=>lamp!==strip);
  assert.deepEqual(interiorLights(other,{blocks}).rooms,[]);
});

test("四座温室按实测棚顶范围接收天光；无电灯的格子也须能取到透光数据",()=>{
  const {rooms,spans}=interiorLights([],plan);
  assert.equal(rooms.length,4);assert.equal(spans.size,0);
  const table=lightTable([],plan);
  const data=table.image.data as Float32Array;
  for(const room of rooms){
    assert.deepEqual([room.sky>0,room.warm,room.cool,room.base<=0,room.top>2.9],[true,0,0,true,true]);
    const offset=4*(352+Math.floor(room.x/3)+(219+Math.floor(room.z/3))*512);
    assert.deepEqual([...data.slice(offset+1,offset+3)],[0,-1]);
    const decoded=Array.from({length:data[offset+3]!},(_,n)=>{
      const i=4*(data[offset]!-3*(n+1));
      return [data[i],data[i+1],data[i+10]];
    });
    const match=decoded.find(([x,z])=>x===Math.fround(room.x)&&z===Math.fround(room.z));
    assert.deepEqual(match,[room.x,room.z,room.sky].map(Math.fround));
  }
  table.dispose();
});

test("按灯座配对外墙灯，不依赖灯序，同格的独立路灯保持全向",()=>{
  const lamps:Plan["lamps"]=[
    [3.146,1.786,2.1,3.785,1.688,3,0],[3.146,2,2.1,3.785,1.688,3,0],
    [3.146,1.786,2.1,3.785,1.688,0,.2],
  ];
  for(const reverse of [false,true]){
    const order=reverse?lamps.slice().reverse():lamps;
    const table=lightTable(order,{items:[["gardenLight",2.7,1.7,2.1,Math.PI/2]]});
    const data=table.image.data as Float32Array;
    for(const col of [0,1]){
      const cursor=data[4*(352+col+219*512)]!*4;
      const records=order.map((_,i)=>[...data.slice(cursor+i*8+5,cursor+i*8+8)]);
      if(reverse)records.reverse();
      assert.deepEqual(records[0]!.slice(0,2),[4,1]);
      assert.ok(Math.abs(records[0]![2]!)<1e-6);
      assert.deepEqual(records[1],[3,0,0]);
      assert.deepEqual(records[2]!.slice(0,2),[0,Math.fround(.2)]);
    }
    table.dispose();
  }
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
    assert.deepEqual(reading.map(l=>l[6]),[0],id);
    assert.ok(plan.items.some(([kit,u,,v])=>kit==="readingLight"&&
      Math.hypot(u-reading[0]![0],v-reading[0]![2])<.1));
    assert.ok(bounds.w>0&&bounds.w<1);
    for(const owner of [host,walk,host]){
      actor.follow(owner);
      if(owner===host)assert.equal(actor.beams.quietBounds.value,bounds);
      else assert.equal(actor.beams.quietBounds.value.x,0);
      assert.ok(bounds.x>0);
    }
  }
  actor.follow(host);
  assert.ok(apply("room",false,false));
  assert.equal(actor.beams.quietBounds.value.x,0);
  assert.equal(apply("cinema",true,false),false);
});
