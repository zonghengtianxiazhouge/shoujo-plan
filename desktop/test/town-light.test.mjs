import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {buildTrace} from "../trace/build.mjs";
import {createTraceHost} from "../host-trace.cjs";

test("native light requests accept integer town coordinates only",()=>{
  const host=createTraceHost(".");
  for(const point of [[1.1,0,0],[0,65,0],[0,-33,0],[0,0,2049],[-2049,1,0],["1",0,0],[NaN,1,0]])
    assert.throws(()=>host.trace(...point),/光照区域/);
});

test("missing tile worker resolves the pending tile and releases the slot",async()=>{
  const host=createTraceHost(fileURLToPath(new URL("./missing-worker/",import.meta.url)));
  try{
    const first=host.trace(0,0,0);
    assert.equal(host.trace(0,0,0),first);
    assert.deepEqual(host.trace(4,0,0),{backend:"busy"});
    assert.equal(await first,null);
    assert.equal(await host.trace(4,0,0),null);
  }finally{host.stop();}
});

const layer=64*64,packet=1+layer*16;
function cpu(exe,points){
  const input=Buffer.alloc(points.length*12);
  points.flat().forEach((n,i)=>input.writeInt32LE(n,4*i));
  const run=spawnSync(exe,["--cpu"],{input,windowsHide:true,timeout:10000});
  if(run.error)throw run.error;
  assert.equal(run.status,0);
  return run.stdout;
}

test("town light: first hits under a ceiling, translated walls and CPU/automatic agreement",
  {skip:process.platform!=="win32"},async t=>{
    const dist=fileURLToPath(new URL("../../dist",import.meta.url));
    await mkdir(dist,{recursive:true});
    const root=await mkdtemp(join(dist,"trace-test-"));
    t.after(async()=>{assert.equal(dirname(root),dist);await rm(root,{recursive:true,force:true,maxRetries:4});});
    const path=join(root,"game-assets","life3d");
    await mkdir(path,{recursive:true});
    // A floating roof slab at the origin, then an isolated diagonal wall.
    const plan={shelter:[[0,0,32,32,0,2,0]],walls:[[64,0,12,.18,0,3,Math.PI/4]]};
    await writeFile(join(path,"plan.json"),JSON.stringify(plan));
    await buildTrace(root);
    const exe=join(root,"TownLight.exe");
    const points=[[0,0,0],[64,0,0],[68,0,0],[2048,64,-2048],[0,0,0]];
    const out=cpu(exe,points);
    assert.equal(out.length,packet*points.length);
    const tiles=points.map((_,i)=>{
      assert.equal(out[i*packet],1);
      return out.subarray(i*packet+1,(i+1)*packet);
    });
    const [roof,wall,moved,empty,again]=tiles;
    assert.deepEqual(roof,again);
    assert.ok(empty.every(v=>v===0));
    // A horizontal roof covers all X/Z. Voxel 18 is its lower face;
    // only the vertical component of the ray determines its first hit.
    for(let h=0;h<9;h++){
      let sum=0;
      for(let ray=0;ray<64;ray++){
        const t=(17.5-2*h)/((ray+.5)/64);
        if(t<32)sum+=Math.round(255*(1-t/32)**2);
      }
      const expected=Math.round(sum/64);
      assert.ok(roof.subarray(h*layer,(h+1)*layer).every(v=>v===expected));
    }
    assert.ok(roof.subarray(10*layer).every(v=>v===0));
    assert.ok(wall.some(v=>v>128)&&wall.some(v=>v===0));
    for(let row=0;row<16*64;row++){
      const base=row*64;
      assert.deepEqual(moved.subarray(base,base+48),wall.subarray(base+16,base+64));
    }
    assert.equal(cpu(exe,[[2049,0,0]]).length,0);
    const host=createTraceHost(root);
    try{
      for(const [i,point] of points.entries()){
        const result=await host.trace(...point);
        assert.ok(result&&["CPU","CUDA"].includes(result.backend));
        assert.deepEqual(Buffer.from(result.values),tiles[i]);
      }
    }finally{host.stop();}
  });
