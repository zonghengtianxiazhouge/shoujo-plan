import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";

type Layout={
  images?:unknown;textures?:unknown;skins?:unknown;animations?:unknown;
  extensionsUsed?:unknown;extensionsRequired?:unknown;extensions?:unknown;
  buffers?:{byteLength:number;uri?:string;type?:unknown;extensions?:unknown}[];
  bufferViews?:{buffer:number;byteOffset?:number;byteLength:number;byteStride?:number;extensions?:unknown}[];
  accessors?:{type:string;componentType:number;count:number;bufferView:number;byteOffset?:number;
    sparse?:unknown;extensions?:unknown}[];
};
const sizes=new Map([[5120,1],[5121,1],[5122,2],[5123,2],[5125,4],[5126,4]]);
const widths=new Map([["SCALAR",1],["VEC2",2],["VEC3",3],["VEC4",4]]);

// Only geometry can consume this binary. One dense accessor per disjoint
// view; several primitives may still reference the same accessor in Three.
function packed(json:Layout,length:number){
  if(!json||json.images||json.textures||json.skins||json.animations||
     json.extensionsUsed||json.extensionsRequired||json.extensions)return false;
  const {buffers,bufferViews,accessors}=json;
  if(!Array.isArray(buffers)||buffers.length!==1||!Array.isArray(accessors)||!accessors.length||
     !Array.isArray(bufferViews)||bufferViews.length!==accessors.length)return false;
  const buffer=buffers[0];
  if(!buffer||buffer.uri!==undefined||buffer.type!==undefined||buffer.extensions||!Number.isSafeInteger(buffer.byteLength)||
     Math.ceil(buffer.byteLength/4)*4!==length)return false;
  let end=0;
  for(const view of bufferViews){
    if(!view||view.buffer!==0||view.extensions||view.byteStride!==undefined||
       !Number.isSafeInteger(view.byteLength)||view.byteLength<1)return false;
    const start=view.byteOffset??0;
    if(start!==Math.ceil(end/4)*4)return false;
    end=start+view.byteLength;
    if(end>buffer.byteLength)return false;
  }
  if(Math.ceil(end/4)*4!==length)return false;
  const used=new Set<number>();
  for(const a of accessors){
    if(!a||a.extensions||a.sparse!==undefined||(a.byteOffset??0)!==0||
       !Number.isSafeInteger(a.bufferView)||used.has(a.bufferView)||
       !Number.isSafeInteger(a.count)||a.count<1)return false;
    const view=bufferViews[a.bufferView],size=sizes.get(a.componentType),width=widths.get(a.type);
    if(!view||!size||!width||a.count*size*width!==view.byteLength)return false;
    used.add(a.bufferView);
  }
  return true;
}

// GLB 2 with exactly JSON + BIN. The first 20 bytes suffice to find the
// second chunk; check its own header as well before reading either view.
export function binaryOffset(data:ArrayBuffer,size:number){
  const info=new DataView(data);
  if(data.byteLength<20||info.getUint32(0,true)!==0x46546c67||info.getUint32(4,true)!==2||
     info.getUint32(8,true)!==size||info.getUint32(16,true)!==0x4e4f534a)return;
  const offset=28+info.getUint32(12,true);
  if(offset%4===0&&offset<=size)return offset;
}

export function embeddedBinary(data:ArrayBuffer,offset:number,size:number){
  const info=new DataView(data);
  return offset<=data.byteLength&&info.getUint32(offset-4,true)===0x004e4942&&
    info.getUint32(offset-8,true)===size-offset;
}

// Unknown layouts go to Three's binary reader; invalid JSON and actual
// loading errors propagate to the caller.
export function embeddedScene(data:ArrayBuffer,path:string){
  const offset=binaryOffset(data,data.byteLength);
  if(offset===undefined||!embeddedBinary(data,offset,data.byteLength))return;
  const text=new TextDecoder().decode(new Uint8Array(data,20,offset-28));
  if(!packed(JSON.parse(text),data.byteLength-offset))return;

  // Pass JSON, not the GLB, so Three never slices out a second BIN. Its
  // typed arrays address the original file directly. No loader or cache
  // retaining this file is shared between requests.
  const whole=Promise.resolve(data);
  return new GLTFLoader().register(({json})=>({
    name:"EmbeddedScene",
    beforeRoot(){
      for(const a of json.accessors)a.byteOffset=offset+(json.bufferViews[a.bufferView].byteOffset??0);
      return null;
    },
    loadBufferView:()=>whole,
  })).parseAsync(text,path);
}
