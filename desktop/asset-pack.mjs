import {constants,zstdCompress} from 'node:zlib';
import {promisify} from 'node:util';
import pack from './host-asset-pack.cjs';
const compress=promisify(zstdCompress);
const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
const bytes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
function spansOf(source){
  if(source.length<28||source.toString('ascii',0,4)!=='glTF'||source.readUInt32LE(4)!==2||
    source.readUInt32LE(8)!==source.length||source.toString('ascii',16,20)!=='JSON')return [];
  const end=20+source.readUInt32LE(12);
  if(end+8>source.length||source.readUInt32LE(end+4)!==0x004e4942)return [];
  let data;
  try{data=JSON.parse(source.toString('utf8',20,end));}catch{return [];}
  if(!Array.isArray(data?.accessors)||!Array.isArray(data.bufferViews))return [];
  const strides=new Map();
  for(const a of data.accessors){
    const v=data.bufferViews[a?.bufferView];
    if(!v||v.buffer!==0)continue;
    const width=v.byteStride??components[a.type]*bytes[a.componentType];
    if(!strides.has(a.bufferView))strides.set(a.bufferView,width);
    else if(strides.get(a.bufferView)!==width)strides.set(a.bufferView,0);
  }
  const start=end+8,limit=Math.min(source.length,start+source.readUInt32LE(end)),candidates=[];
  for(const [index,width] of strides){
    const v=data.bufferViews[index],off=v.byteOffset??0;
    if(Number.isSafeInteger(off)&&off>=0)candidates.push({offset:start+off,length:v.byteLength,width});
  }
  candidates.sort((a,b)=>a.offset-b.offset);
  const spans=[];let last=start;
  for(const s of candidates){
    if(pack.validSpan(s.offset,s.length,s.width,last,limit)){
      spans.push(s);last=s.offset+s.length;
      if(spans.length===pack.maxSpans)break;
    }
  }
  return spans;
}
export async function encodeGLB(source,level=19){
  if(source.length<256*1024||source.length>pack.maxRaw)return null;
  const spans=spansOf(source),predicted=Buffer.from(source);
  const h=Buffer.alloc(pack.headerBytes+spans.length*pack.spanBytes);
  pack.magic.copy(h);h.writeUInt32LE(source.length,4);h.writeUInt32LE(spans.length,8);
  spans.forEach((s,i)=>{
    const p=pack.headerBytes+i*pack.spanBytes;
    h.writeUInt32LE(s.offset,p);h.writeUInt32LE(s.length,p+4);h[p+8]=s.width;
    pack.transform(source,predicted,s,false);
  });
  const blob=await compress(predicted,{params:{[constants.ZSTD_c_compressionLevel]:level}});
  return h.length+blob.length<source.length*0.95?Buffer.concat([h,blob]):null;
}
