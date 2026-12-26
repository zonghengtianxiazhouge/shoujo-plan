// Kept independent of Three: the same layout checks are used by the
// ordinary loader and by the worker while the rest of a GLB is in flight.
type Channel={sampler:number;extensions?:unknown;target:{node:number;path:string;extensions?:unknown}};
export type Motion={
  name?:string;parameters?:unknown;extensions?:unknown;extras?:unknown;
  channels:Channel[];
  samplers:{input:number;output:number;interpolation?:string;extensions?:unknown}[];
};
type View={buffer:number;byteOffset?:number;byteLength:number;byteStride?:number;extensions?:unknown};
type Accessor={type:string;componentType:number;count:number;bufferView?:number;byteOffset?:number;
  normalized?:boolean;sparse?:{indices:{bufferView:number};values:{bufferView:number}};extensions?:unknown};
type Attributes=Record<string,number>;
export type Layout={
  buffers:{byteLength:number;uri?:string;type?:unknown;extensions?:unknown}[];
  bufferViews:View[];
  accessors:Accessor[];
  animations:Motion[];
  nodes:unknown[];
  extensionsUsed?:string[];extensionsRequired?:string[];extensions?:unknown;
  meshes?:{primitives:{indices?:number;attributes:Attributes;targets?:Attributes[]}[]}[];
  skins?:{inverseBindMatrices?:number}[];
  images?:{bufferView?:number}[];
};

export function floatOffset(views:View[],a:Accessor,width:number,bytes:number){
  if(a.componentType!==5126||a.normalized||a.sparse||a.extensions||a.byteOffset||
     !Number.isSafeInteger(a.count)||a.count<1||a.bufferView===undefined||!Number.isSafeInteger(a.bufferView))return;
  const view=views[a.bufferView];
  if(!view||view.buffer!==0||view.extensions||view.byteStride!==undefined||
     view.byteLength!==4*width*a.count)return;
  const offset=view.byteOffset??0;
  if(Number.isSafeInteger(offset)&&offset>=0&&offset%4===0&&offset+view.byteLength<=bytes)return offset;
}

// Each animated node has three possible bindings: position, quaternion,
// scale. Always resolve their actual names through Three, on the renderer.
export function binding(channel:Channel,sampler:Motion["samplers"][number]){
  const {node,path,extensions}=channel.target;
  if(channel.extensions||extensions||sampler.extensions||
     (sampler.interpolation!==undefined&&sampler.interpolation!=="LINEAR")||
     !Number.isSafeInteger(node)||node<0)return;
  if(path==="translation")return node*3;
  if(path==="rotation")return node*3+1;
  if(path==="scale")return node*3+2;
}

export type RigIndex={
  text:string;targets:number[];
  channels:Uint32Array<ArrayBuffer>; // binding, time accessor, value accessor
  spans:Uint32Array<ArrayBuffer>;    // byte offset, float count by accessor
};

// Transfer only lookup tables, never hundreds of thousands of JS objects.
// An unsupported clip or binary extension keeps the entire original reader.
export function indexRig(header:ArrayBuffer,bytes:number):RigIndex|undefined{
  const json:Layout=JSON.parse(new TextDecoder().decode(header));
  const {buffers,animations,bufferViews,accessors}=json;
  const unsupported=(key:string)=>key!=="KHR_materials_specular";
  const buffer=buffers?.[0];
  if(!animations?.length||!accessors?.length||!bufferViews?.length||buffers?.length!==1||
     !buffer||buffer.uri!==undefined||buffer.extensions||buffer.type!==undefined||buffer.byteLength!==bytes||
     json.extensions||json.extensionsUsed?.some(unsupported)||json.extensionsRequired?.some(unsupported)||
     bufferViews.some(view=>view.buffer!==0||view.extensions))return;
  const spans=new Uint32Array(accessors.length*2);
  function record(id:number,type:string,width:number){
    const a=accessors[id];
    if(!Number.isSafeInteger(id)||!a||a.type!==type)return false;
    if(spans[id*2+1])return true;
    const offset=floatOffset(bufferViews,a,width,bytes);
    if(offset===undefined)return false;
    spans[id*2]=offset;spans[id*2+1]=width*a.count;
    return true;
  }
  const targets=new Set<number>(),clips=[];
  const channels=new Uint32Array(animations.reduce((n,c)=>n+c.channels.length,0)*3);
  let at=0;
  for(const clip of animations){
    if(clip.parameters||clip.extensions||clip.extras)return;
    const first=at;
    for(const channel of clip.channels){
      const s=clip.samplers[channel.sampler];
      if(!s)return;
      const key=binding(channel,s),node=channel.target.node;
      if(key===undefined||!json.nodes[node])return;
      const rotation=key%3===1;
      if(!record(s.input,"SCALAR",1)||!record(s.output,rotation?"VEC4":"VEC3",rotation?4:3)||
         accessors[s.input]!.count!==accessors[s.output]!.count)return;
      targets.add(node);
      channels[at++]=key;channels[at++]=s.input;channels[at++]=s.output;
    }
    clips.push({name:clip.name,first,end:at});
  }

  // Preserve the original indices and complete definitions of all non-track
  // consumers, including morph targets, sparse data and shared accessors.
  const mesh:Accessor[]=[],views:View[]=[];
  function view(id?:number){if(id!==undefined)views[id]=bufferViews[id]!;}
  function keep(id?:number){
    if(id===undefined)return;
    const a=mesh[id]=accessors[id]!;
    view(a.bufferView);
    if(a.sparse){view(a.sparse.indices.bufferView);view(a.sparse.values.bufferView);}
  }
  for(const m of json.meshes??[])for(const p of m.primitives){
    keep(p.indices);
    for(const id of Object.values(p.attributes))keep(id);
    for(const target of p.targets??[])for(const id of Object.values(target))keep(id);
  }
  for(const skin of json.skins??[])keep(skin.inverseBindMatrices);
  for(const image of json.images??[])view(image.bufferView);
  const text=JSON.stringify({...json,accessors:mesh,bufferViews:views,animations:clips});
  return {text,targets:[...targets],channels,spans};
}
