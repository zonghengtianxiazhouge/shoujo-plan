import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {gzipSync} from "node:zlib";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {temporary} from "../storage.mjs";
import {buildTrace} from "../trace/build.mjs";
import {createTraceHost} from "../host-trace.cjs";

test("invalid coordinates cannot reserve the trace worker, duplicate tiles share one job, failed tiles release it",async()=>{
  await using job=await temporary();
  const host=createTraceHost(job.path);
  try{
    for(const point of [[1.5,0,0],[0,65,0],[0,-33,0],[0,0,2049],[-2049,1,0],["1",0,0],[NaN,1,0]])
      assert.throws(()=>host.trace(...point),/光照区域/);
    for(const point of [[2048,-32,-2048],[-2048,64,2048]]){
      const pending=host.trace(...point);
      assert.equal(host.trace(...point),pending);
      assert.deepEqual(host.trace(0,0,0),{backend:"busy"});
      assert.equal(await pending,null);
    }
    const last=host.trace(0,0,0);
    host.stop();assert.equal(await last,null);
  }finally{host.stop();}
});

const width=64,area=width**2,packet=1+area*16;
function cpuTiles(dir,points){
  const input=Buffer.alloc(12*points.length);
  points.forEach((xyz,i)=>xyz.forEach((n,j)=>input.writeInt32LE(n,12*i+j*4)));
  const process=spawnSync(join(dir,"TownLight.exe"),["--cpu"],{input,windowsHide:true,timeout:15000});
  if(process.error)throw process.error;
  assert.equal(process.status,0);
  assert.equal(process.stdout.length%packet,0);
  return Array.from({length:process.stdout.length/packet},(_,i)=>{
    const offset=i*packet;
    assert.equal(process.stdout[offset],1);
    return process.stdout.subarray(offset+1,offset+packet);
  });
}
// 64 equal-area sky samples. For the flat ceiling, first-hit distance is
// determined solely by vertical slope, independent of position in the layer.
function expectedRoof(height){
  const gap=17.5-2*height;
  return Math.round(Array.from({length:64},(_,i)=>{
    const travel=gap/((i+.5)/64);
    return Math.round(255*Math.max(0,1-travel/32)**2);
  }).reduce((a,b)=>a+b)/64);
}
test("the packaged worker and native host agree on geometry, wire format and cache semantics",{skip:process.platform!=="win32"},async t=>{
  await using job=await temporary();
  const dir=join(job.path,"game-assets/life3d");
  await mkdir(dir,{recursive:true});
  const survey={walls:[[64,0,12,.18,0,3,Math.PI/4]],shelter:[[0,0,32,32,0,2,0]]};
  await writeFile(join(dir,"plan.json"),JSON.stringify(survey));
  const courts=[-220,-215,-210].map(x=>[x,-150,1,1,0,2,0]);
  const block=Buffer.from(JSON.stringify({scenes:[{extras:{courts}}]}));
  const head=Buffer.alloc(20);
  [0x46546c67,2,20+block.length,block.length,0x4e4f534a].forEach((n,i)=>head.writeUInt32LE(n,i*4));
  await writeFile(join(dir,"commute-block.glb"),Buffer.concat([head,block]));
  const atlas=Buffer.concat([Buffer.alloc(32),gzipSync(Buffer.alloc(65536)),Buffer.from('[]')]);
  atlas.write('QTZ2');atlas.writeUInt32LE(269,4);atlas.writeUInt32LE(2,28);
  for(const name of ['commute','campus','mill'])await writeFile(join(dir,name+'-rays.bin'),atlas);
  await buildTrace(job.path);
  const queries=[[2048,64,-2048],[64,0,0],[0,0,0],[68,0,0],[0,0,0]];
  const tiles=cpuTiles(job.path,queries);
  assert.equal(tiles.length,queries.length);
  const [empty,wall,roof,shifted,repeated]=tiles;
  await t.test("empty sky and the ceiling follow analytic occlusion",()=>{
    assert.ok(empty.every(v=>v===0));
    assert.deepEqual(repeated,roof);
    for(let h=0;h<9;h++)assert.deepEqual(roof.subarray(h*area,(h+1)*area),Buffer.alloc(area,expectedRoof(h)));
    assert.ok(roof.subarray(10*area).every(v=>v===0));
  });
  await t.test("translating the tile by four units shifts the same diagonal wall by sixteen samples",()=>{
    assert.ok(wall.includes(0)&&wall.some(n=>n>128));
    for(let i=0;i<wall.length;i+=width)
      assert.deepEqual(wall.subarray(i+16,i+width),shifted.subarray(i,i+width-16));
    assert.deepEqual(cpuTiles(job.path,[[2049,0,0]]),[]);
  });
  await t.test("automatic backend returns the CPU reference and reuses only the requested tile",async()=>{
    const host=createTraceHost(job.path);
    try{
      for(const [i,point] of queries.entries()){
        const tile=await host.trace(...point);
        assert.ok(["CUDA","CPU"].includes(tile.backend));
        assert.deepEqual(Buffer.from(tile.values),tiles[i]);
        assert.equal(host.trace(...point),tile);
      }
    }finally{host.stop();}
  });
});
