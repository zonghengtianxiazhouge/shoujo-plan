'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),pack=require('../host-asset-pack.cjs');
const {createAssetHandler,validateManifest}=require('../host-assets.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
// Includes both interleaved geometry and an unreferenced tail (e.g. images/extensions).
function fixture(){
  const d={asset:{version:'2.0'},buffers:[{byteLength:451200}],bufferViews:[
    {buffer:0,byteOffset:4,byteLength:420000,byteStride:20},{buffer:0,byteOffset:420008,byteLength:28000}],
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:21000},
      {bufferView:0,type:'VEC2',componentType:5123,count:21000,byteOffset:12},{bufferView:1,type:'SCALAR',componentType:5123,count:14000}]};
  const json=Buffer.from(JSON.stringify(d)),j=(json.length+3)&~3,b=Buffer.alloc(28+j+d.buffers[0].byteLength);
  b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(j,12);
  b.write('JSON',16);b.fill(32,20,20+j);json.copy(b,20);b.writeUInt32LE(d.buffers[0].byteLength,20+j);b.writeUInt32LE(0x004e4942,24+j);
  for(let i=28+j;i<b.length;i++)b[i]=Math.imul(i,113)>>>6;
  return b;
}
test('original bytes preserved exactly, including padding and unrecognised contents; malformed envelopes fail closed',async()=>{
  const raw=fixture(),{encodeGLB}=await import('../asset-pack.mjs');
  const stored=await encodeGLB(raw);
  assert.ok(stored.length<raw.length/3);assert.equal(stored.readUInt32LE(8),2);
  assert.deepEqual(await pack.decode(stored,raw.length),raw);
  for(const mutate of [b=>b.write('BAD'),b=>b.writeUInt32LE(0xffffffff,4),b=>b.writeUInt32LE(0xffffffff,8),
    b=>b.writeUInt32LE(0xffffffff,12),b=>b.writeUInt8(0,20),b=>b.writeUInt32LE(64,21)]){
    const bad=Buffer.from(stored);mutate(bad);await assert.rejects(pack.decode(bad,raw.length));
  }
  await assert.rejects(pack.decode(stored,pack.maxRaw+1));
  await assert.rejects(pack.decode(stored.subarray(0,stored.length-5),raw.length));
});
test('packed assets are only reachable at original URL; full, HEAD, ranges, corruption, stale cache and absence',async t=>{
  const raw=fixture(),{encodeGLB}=await import('../asset-pack.mjs'),stored=await encodeGLB(raw);
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'shoujo-packed-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const name='life3d/model.glb',loc=path.join(root,name)+pack.suffix,url='shoujo://game/'+name;
  const f={kind:'models',size:raw.length,sha256:hash(raw),storage:{codec:pack.codec,size:stored.length,sha256:hash(stored)}};
  const manifest={version:2,files:{[name]:f}};await fs.mkdir(path.dirname(loc));
  await fs.writeFile(loc,stored);await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify(manifest));
  const h=createAssetHandler(root,root);
  assert.throws(()=>validateManifest({...manifest,version:1}));
  assert.throws(()=>validateManifest({...manifest,files:{'asset.json':f}}));
  const [full,partial]=await Promise.all([h(new Request(url)),h(new Request(url,{headers:{Range:'bytes=107-609'}}))]);
  assert.equal(full.status,200);assert.equal(full.headers.get('Content-Type'),'model/gltf-binary');
  assert.deepEqual(Buffer.from(await full.arrayBuffer()),raw);
  assert.equal(partial.status,206);assert.equal(partial.headers.get('Content-Range'),'bytes 107-609/'+raw.length);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()),raw.subarray(107,610));
  const head=await h(new Request(url,{method:'HEAD'}));
  assert.equal(await head.text(),'');assert.equal(head.headers.get('Content-Length'),String(raw.length));
  assert.equal((await h(new Request(url,{headers:{Range:'bytes=9999999-'}}))).status,416);
  assert.equal((await h(new Request(url+pack.suffix))).status,404);
  const mutated=Buffer.from(stored);mutated[mutated.length-1]^=1;
  await fs.writeFile(loc,mutated);await fs.utimes(loc,42,42);
  assert.equal((await h(new Request(url))).status,422);
  await fs.unlink(loc);assert.equal((await h(new Request(url))).status,404);
});
