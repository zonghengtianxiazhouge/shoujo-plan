import {open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {commuteFiles,commuteRays,network} from '../../src/life3d/walk/commute-layout.ts';

function check(ok){
 if(!ok)throw Error('Invalid scene or material used for ray tracing');
}

async function range(handle,start,size){
 const data=Buffer.alloc(size);
 let filled=0;
 while(filled<size){
  const {bytesRead}=await handle.read(data,filled,size-filled,start+filled);
  check(bytesRead);
  filled+=bytesRead;
 }
 return data;
}

async function digest(handle,start,length){
 const hash=createHash('sha256');
 for(let i=0;i<length;i+=4194304){
  hash.update(await range(handle,start+i,Math.min(4194304,length-i)));
 }
 return hash.digest('hex');
}

// Four-metre cells. Every light is indexed across its full reach, including
// across grid boundaries. Window fill (2) is already sampled from the sky.
export function lightGrid(lamps){
 check(Array.isArray(lamps)&&lamps.length<=16384);
 const entries=[];
 let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity;
 for(const lamp of lamps){
  check(Array.isArray(lamp)&&lamp.length===7&&lamp.every(Number.isFinite));
  const [x,y,z,r,w,h,size]=lamp;
  check(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<4096&&r>0&&r<=32&&
        w>=0&&w<128&&Number.isInteger(h)&&h>=0&&h<=4&&size>=0&&size<=r);
  if(h===2||w===0)continue;
  const a=Math.floor((x-r)/4),b=Math.floor((x+r)/4),c=Math.floor((z-r)/4),d=Math.floor((z+r)/4);
  west=Math.min(a,west);east=Math.max(b,east);
  north=Math.min(c,north);south=Math.max(d,south);
  entries.push({a,b,c,d,lamp});
 }
 if(!entries.length)return Buffer.alloc(16);
 const width=east-west+1,height=south-north+1;
 check(width*height<=1048576);
 const cells=new Map();
 let count=0;
 for(const {a,b,c,d,lamp} of entries){
  for(let j=c;j<=d;j++)for(let i=a;i<=b;i++){
   const key=(j-north)*width+i-west;
   const items=cells.get(key)??[];
   items.push(lamp);cells.set(key,items);
   check(++count<=1048576);
  }
 }
 let offset=16+width*height*8;
 const bytes=Buffer.alloc(offset+count*32);
 [west,north,width,height].forEach((n,i)=>bytes.writeInt32LE(n,i*4));
 for(const [cell,items] of cells){
  bytes.writeUInt32LE(offset,16+8*cell);bytes.writeUInt32LE(items.length,20+8*cell);
  for(const lamp of items){
   lamp.forEach((n,i)=>bytes.writeFloatLE(n,offset+i*4));
   offset+=32;
  }
 }
 return bytes;
}

// Only package offsets into images in the signed-off town models. The
// renderer supplies camera parameters, never a filename or an offset.
async function materials(root,model,requests){
 const handle=await open(typeof root==='function'?root(model):join(root,model),'r');
 try{
  const h=await range(handle,0,20);
  const size=h.readUInt32LE(12),end=h.readUInt32LE(8);
  check(h.readUInt32LE(0)===0x46546c67&&h.readUInt32LE(4)===2&&h.readUInt32LE(16)===0x4e4f534a&&
        size>0&&size<33554432&&(await handle.stat()).size===end);
  const chunk=await range(handle,20+size,8);
  check(chunk.readUInt32LE(4)===0x004e4942&&chunk.readUInt32LE(0)+28+size===end);
  const glb=JSON.parse((await range(handle,20,size)).toString('utf8'));
  const verified=new Map();
  async function imageRecord(ref){
   if(!ref)return '-';
   check((ref.texCoord??0)===0&&Number.isSafeInteger(ref.index));
   const texture=glb.textures?.[ref.index];
   const image=glb.images?.[texture?.source];
   const view=glb.bufferViews?.[image?.bufferView];
   check(image&&view&&!image.uri&&!glb.buffers?.[0]?.uri);
   const at=size+28+(view.byteOffset??0),length=view.byteLength;
   check(['image/jpeg','image/png'].includes(image.mimeType)&&view.buffer===0&&Number.isSafeInteger(at)&&
         Number.isSafeInteger(length)&&at>=size+28&&length>0&&length<67108864&&at+length<=end);
   if(!verified.has(image.bufferView)){
    verified.set(image.bufferView,[model,at,length,await digest(handle,at,length)].join(' '));
   }
   return verified.get(image.bufferView);
  }
  for(const tile of requests){
   const match=glb.materials.find(m=>m.name===tile.label);
   const pbr=match?.pbrMetallicRoughness;
   const scale=match?.normalTexture?.scale??1,rough=pbr?.roughnessFactor??1;
   check(pbr?.baseColorTexture&&Number.isFinite(scale)&&Math.abs(scale)<=32&&Number.isFinite(rough)&&rough>=0&&rough<=1);
   tile.row=[await imageRecord(pbr.baseColorTexture),await imageRecord(match.normalTexture),
     await imageRecord(pbr.metallicRoughnessTexture),scale,rough,+tile.label.startsWith('LaneAsphalt')].join('|');
  }
 }finally{await handle.close();}
}

export async function rayCatalog(root,file=commuteRays,models=commuteFiles){
 const handle=await open(typeof root==='function'?root(file):join(root,file),'r');
 try{
  const length=(await handle.stat()).size;
  const head=await range(handle,0,32);
  const rows=Math.ceil(head.readUInt32LE(4)/4096),tail=head.readUInt32LE(28);
  check(head.toString('ascii',0,4)==='QTZ2'&&rows>0&&rows<=16384&&tail>=2&&tail<=65536&&
        length>50+tail&&length<1073807392&&/^[a-z-]+\.bin$/.test(file));
  const zip=await range(handle,32,3),footer=await range(handle,length-tail-4,4);
  check(zip.readUIntLE(0,3)===0x088b1f&&footer.readUInt32LE()===65536*rows);
  const slots=JSON.parse((await range(handle,length-tail,tail)).toString('utf8'));
  check(Array.isArray(slots)&&slots.length<256);
  const tiles=slots.map(([name,label])=>{
   check((name===network.file||models.some(m=>m.file===name))&&/^[a-z-]+\.glb$/.test(name)&&typeof label==='string');
   return {name,label};
  });
  for(const name of new Set(tiles.map(t=>t.name))){
   await materials(root,name,tiles.filter(t=>t.name===name));
  }
  const main=[file,0,length,await digest(handle,0,length)].join(' ');
  return [main,...tiles.map(t=>t.row)].join('\n');
 }finally{await handle.close();}
}
