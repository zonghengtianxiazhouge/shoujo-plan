import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Color,PerspectiveCamera,Vector3} from 'three';
import {cameraPacket} from '../../src/life3d/walk/hardware-light.ts';
import {houseSwitch} from '../../src/life3d/walk/house-light.ts';
import {unpackStreetRays} from '../../src/life3d/walk/street-index.ts';
import {temporary} from '../storage.mjs';
import {rayCatalog,lightGrid} from '../trace/ray-assets.mjs';
import {createRayHost,cameraRequest} from '../host-rays.cjs';

function packet(tick=0){
 const eye=new PerspectiveCamera(48,16/9,.045,740);
 eye.position.set(-641,2,89);
 eye.lookAt(-641,2,102);
 eye.updateMatrixWorld();
 const light={value:new Color(1,.82,.65)};
 return cameraPacket(160,90,eye,{...houseSwitch(),dusk:{value:0},wet:{value:0},horizon:light,zenith:light},
                     new Vector3(1,2,1),{beam:light,skyUpper:light,skyLower:light},tick);
}

test('the same sky drift reaches the reflected and visible cloud layers without moving the camera',()=>{
 const time=141.35;
 const {bytes}=cameraRequest('campus',packet(time));
 assert.equal(bytes.readFloatLE(8),Math.fround(.16*Math.sin(.0041*time)));
 assert.equal(bytes.readFloatLE(12),Math.fround(.073*Math.sin(.0062*time)));
 assert.deepEqual(bytes.subarray(16),cameraRequest('campus',packet()).bytes.subarray(16));
 assert.throws(()=>cameraRequest('campus',packet(Infinity)),/光照/);
});

test('the desktop accepts only complete finite views of an installed area',()=>{
 const data=packet();
 for(const key of ['housing','campus','mill']){
  const {bytes,size}=cameraRequest(key,data);
  assert.equal(size,1+12*160*90);
  assert.equal(bytes.length,44*4);
  for(let i=0;i<44;i++)assert.equal(bytes.readFloatLE(4*i),Math.fround(data[i]));
  assert.equal(bytes.readFloatLE(6*4),89);
  assert.equal(bytes.readFloatLE(18*4),1);
 }
 for(const key of ['','../mill','--housing',null,{},['campus'],'C:\\scene.bin'])
  assert.throws(()=>cameraRequest(key,data),/光照视角/);
 const sparse=data.slice();
 delete sparse[36];
 for(const bad of [sparse,data.slice(1),[...data,0],data.with(0,0),data.with(1,.55),data.with(4,8193),
                   data.with(32,null),data.with(1,Infinity),data.with(6,'1'),data.with(17,NaN),
                   data.with(0,8192).with(1,8192),data.with(18,0),data.with(21,70)])
  assert.throws(()=>cameraRequest('mill',bad),/光照/);
});

test('a missing or cancelled native view releases the queue and cannot replace a different visit',async()=>{
 await using job=await temporary();
 const host=createRayHost(job.path);
 try{
  const first=host.trace('housing',packet());
  assert.equal(host.trace('housing',packet()),'busy');
  assert.throws(()=>host.trace('sky',packet()));
  const second=host.trace('mill',packet());
  assert.equal(await first,null);
  host.stop();
  assert.equal(await second,null);
  assert.equal(await host.trace('campus',packet()),null);
  host.stop();
 }finally{host.stop();}
});

test('area lights cross cell boundaries, simulated window fill is never double counted',()=>{
 const lamp=[-.11,1.7,-.12,.5,3,1,.06];
 const data=lightGrid([lamp,[4,2,2,5,2,2,.34],[3,5,2,1,0,1,.08]]);
 assert.deepEqual([0,4,8,12].map(i=>data.readInt32LE(i)),[-1,-1,2,2]);
 for(let cell=0;cell<4;cell++){
  const at=data.readUInt32LE(16+cell*8);
  assert.equal(data.readUInt32LE(20+cell*8),1);
  assert.equal(data.readFloatLE(at),Math.fround(lamp[0]));
  assert.equal(data.readFloatLE(at+4),Math.fround(lamp[1]));
 }
 for(const invalid of [[lamp.slice(0,5)],[lamp.with(3,0)],[lamp.with(6,3)],[lamp.with(5,7)],[lamp.with(0,Infinity)]])
  assert.throws(()=>lightGrid(invalid));
});

function compressed(directory='[]'){
 const head=Buffer.alloc(32),tile=Buffer.alloc(65536),tail=Buffer.from(directory);
 head.write('QTZ2');head.writeUInt32LE(290,4);head.writeUInt32LE(tail.length,28);
 tile[1423]=0x9a;
 return Buffer.concat([head,gzipSync(tile),tail]);
}
function bytes(a){return a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength);}

test('the fallback decodes the exact unpadded directory and bounded geometry, and stops on corruption',async()=>{
 const packed=compressed();
 const result=Buffer.from(await unpackStreetRays(bytes(packed)));
 assert.equal(result.subarray(0,4).toString(),'QTR2');
 assert.equal(result.length,32+65536+2);
 assert.equal(result[32+1423],0x9a);
 assert.equal(result.subarray(-2).toString(),'[]');
 const controller=new AbortController();
 controller.abort();
 await assert.rejects(unpackStreetRays(bytes(packed),controller.signal));
 const damaged=Buffer.from(packed);damaged[damaged.length-9]^=8;
 const bomb=Buffer.from(packed);bomb.writeUInt32LE(4096*16384+1,4);
 for(const invalid of [Buffer.alloc(20),packed.subarray(0,-5),damaged,bomb])
  await assert.rejects(unpackStreetRays(bytes(invalid)));
});

test('the embedded image table rejects unrelated models and broken gzip size claims',async()=>{
 await using job=await temporary();
 const path=join(job.path,'commute-rays.bin');
 await writeFile(path,compressed());
 assert.match(await rayCatalog(job.path),/^commute-rays\.bin 0 [0-9]+ [a-f0-9]{64}$/);
 const badSize=compressed();badSize[badSize.length-6]^=2;
 for(const bad of [badSize,compressed('[["../other.glb","mat"]]'),compressed('[["other.glb","mat"]]')]){
  await writeFile(path,bad);await assert.rejects(rayCatalog(job.path),/Invalid scene/);
 }
});

test('one albedo can have two distinct normal and metal/roughness bindings',async()=>{
 await using job=await temporary();
 const file='ultra-paving.glb',part=join(job.path,file);
 const cube=[Buffer.from('ABCD'),Buffer.from('EFGH'),Buffer.from('IJKL')];
 const physical={baseColorTexture:{index:0},roughnessFactor:.64};
 const normalTexture={index:1,scale:.27};
 const substrate={...physical,metallicRoughnessTexture:{index:2}};
 const scene={
  buffers:[{byteLength:12}],
  bufferViews:cube.map((_,i)=>({buffer:0,byteOffset:i*4,byteLength:4})),
  images:cube.map((_,i)=>({bufferView:i,mimeType:'image/png'})),
  textures:cube.map((_,i)=>({source:i})),
  materials:[{name:'Seal',pbrMetallicRoughness:physical},
   {name:'LaneAsphaltMain',normalTexture,pbrMetallicRoughness:substrate}],
 };
 function glb(){
  const json=JSON.stringify(scene),data=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
  const head=Buffer.from(new Uint32Array([0x46546c67,2,40+data.length,data.length,0x4e4f534a]).buffer);
  const chunk=Buffer.from(new Uint32Array([12,0x004e4942]).buffer);
  return Buffer.concat([head,data,chunk,...cube]);
 }
 const valid=glb();
 await writeFile(part,valid);
 await writeFile(join(job.path,'commute-rays.bin'),compressed(JSON.stringify([[file,'Seal'],[file,'LaneAsphaltMain']])));
 const [,seal,lane]=(await rayCatalog(job.path)).split('\n');
 const [base,normal,orm]=cube.map((part,i)=>[file,valid.length-12+i*4,4,createHash('sha256').update(part).digest('hex')].join(' '));
 assert.equal(seal,[base,'-','-',1,.64,0].join('|'));
 assert.equal(lane,[base,normal,orm,.27,.64,1].join('|'));
 for(const invalid of [{scale:40},{index:8},{texCoord:1}]){
  scene.materials[1].normalTexture={...normalTexture,...invalid};
  await writeFile(part,glb());
  await assert.rejects(rayCatalog(job.path),/Invalid scene/);
 }
 scene.materials[1].normalTexture=normalTexture;
 scene.bufferViews[2].byteLength=5;
 await writeFile(part,glb());
 await assert.rejects(rayCatalog(job.path),/Invalid scene/);
});
