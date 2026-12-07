'use strict';
// Desktop storage format only. The renderer always receives the original GLB.
const {zstdDecompress}=require('node:zlib');
const {promisify}=require('node:util');
const decompress=typeof zstdDecompress==='function'?promisify(zstdDecompress):null;
const codec='glb-lanes-zstd-v1', suffix='.sgz', maxRaw=32*1024*1024;
const magic=Buffer.from('SGL1'), maxSpans=16384, headerBytes=12, spanBytes=9;
function validStorage(name,entry,s){
  return name.endsWith('.glb') && entry.size<=maxRaw && s?.codec===codec &&
    Number.isSafeInteger(s.size) && s.size>headerBytes && s.size<entry.size && /^[a-f0-9]{64}$/.test(s.sha256);
}
function validSpan(offset,length,width,last,size){
  return Number.isSafeInteger(offset)&&Number.isSafeInteger(length)&&Number.isInteger(width)&&
    offset>=last&&width>=1&&width<=252&&length>=256&&length%width===0&&offset+length<=size;
}
function transform(input,output,{offset,length,width},unpack) {
  // Byte-wise differential prediction along each attribute lane. Addition/subtraction
  // wraps modulo 256, so float bit patterns, indices, padding and unknown data survive.
  const end=offset+length;let p=offset;
  for(let lane=0;lane<width;lane++){
    let previous=0;
    if(unpack){for(let i=offset+lane;i<end;i+=width){previous=(previous+input[p++])&255;output[i]=previous;}}
    else{for(let i=offset+lane;i<end;i+=width){const now=input[i];output[p++]=(now-previous)&255;previous=now;}}
  }
}
async function decode(stored,expectedSize){
  // An unsupported host must not prevent the normal text window or unpacked assets from loading.
  if(!decompress)throw Error('This desktop host lacks Zstandard');
  if(!Number.isSafeInteger(expectedSize)||expectedSize<=0||expectedSize>maxRaw||
    stored.length<headerBytes||!stored.subarray(0,4).equals(magic)||stored.readUInt32LE(4)!==expectedSize)
    throw Error('Bad asset envelope');
  const count=stored.readUInt32LE(8),start=headerBytes+count*spanBytes;
  if(count>maxSpans||start>=stored.length)throw Error('Bad asset table');
  const spans=[];let last=0;
  for(let p=headerBytes;p<start;p+=spanBytes){
    const offset=stored.readUInt32LE(p),length=stored.readUInt32LE(p+4),width=stored[p+8];
    if(!validSpan(offset,length,width,last,expectedSize))throw Error('Invalid asset span');
    last=offset+length;spans.push({offset,length,width});
  }
  const predicted=await decompress(stored.subarray(start),{maxOutputLength:expectedSize,chunkSize:expectedSize+1});
  if(predicted.length!==expectedSize)throw Error('Bad decoded length');
  if(!spans.length)return predicted;
  const result=Buffer.allocUnsafe(expectedSize);let copied=0;
  for(const s of spans){
    predicted.copy(result,copied,copied,s.offset);transform(predicted,result,s,true);copied=s.offset+s.length;
  }
  predicted.copy(result,copied,copied);
  return result;
}
module.exports={codec,suffix,maxRaw,maxSpans,magic,headerBytes,spanBytes,validStorage,validSpan,transform,decode};
