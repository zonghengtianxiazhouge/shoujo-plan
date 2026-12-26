import {AnimationClip,QuaternionKeyframeTrack,VectorKeyframeTrack,type Object3D} from "three";
import type {GLTFParser} from "three/addons/loaders/GLTFLoader.js";

type Channel={sampler:number;extensions?:unknown;target:{node:number;path:string;extensions?:unknown}};
type Motion={
  name?:string;parameters?:unknown;extensions?:unknown;extras?:unknown;
  channels:Channel[];
  samplers:{input:number;output:number;interpolation?:string;extensions?:unknown}[];
};
type Layout={
  buffers:{uri?:string;extensions?:unknown}[];
  bufferViews:{buffer:number;byteOffset?:number;byteLength:number;byteStride?:number;extensions?:unknown}[];
  accessors:{type:string;componentType:number;count:number;bufferView:number;byteOffset?:number;
    normalized?:boolean;sparse?:unknown;extensions?:unknown}[];
  animations:Motion[];
};

// Mio has many clips on one rig. Keep Three's node naming, clip duration
// and interpolation, but resolve each target only once and let tracks
// share packed float views instead of loading thousands of tiny buffers.
export function rigTracks(parser:GLTFParser){
  const {buffers,accessors,bufferViews,animations}=parser.json as Layout;
  const bindings:{translation:string;rotation:string;scale:string}[]=[],arrays:Float32Array[]=[];
  let ready:Promise<ArrayBuffer>|undefined;

  async function bind(){
    const ids=new Set<number>();
    for(const clip of animations)for(const {target} of clip.channels)
      if(target.node!==undefined)ids.add(target.node);
    const [binary]=await Promise.all([
      parser.getDependency("buffer",0) as Promise<ArrayBuffer>,
      ...Array.from(ids,async id=>{
        const node:Object3D|undefined=await parser.getDependency("node",id);
        if(!node)return;
        node.updateMatrix();
        const name=node.name||node.uuid;
        bindings[id]={translation:name+".position",rotation:name+".quaternion",scale:name+".scale"};
      }),
    ]);
    return binary;
  }

  function floats(binary:ArrayBuffer,id:number,type:string,width:number){
    const a=accessors[id];
    if(!a||a.type!==type)return;
    if(arrays[id])return arrays[id];
    if(a.componentType!==5126||a.normalized||a.sparse||a.extensions||a.byteOffset||
       !Number.isSafeInteger(a.count)||a.count<1)return;
    const view=bufferViews[a.bufferView];
    if(!view||view.buffer!==0||view.extensions||view.byteStride!==undefined||
       view.byteLength!==4*width*a.count)return;
    const offset=view.byteOffset??0;
    if(!Number.isSafeInteger(offset)||offset<0||offset%4||offset+view.byteLength>binary.byteLength)return;
    return arrays[id]=new Float32Array(binary,offset,width*a.count);
  }

  function packed(clip:Motion,index:number,binary:ArrayBuffer){
    const tracks=[];
    for(const channel of clip.channels){
      const {target}=channel, sampler=clip.samplers[channel.sampler];
      if(!sampler||channel.extensions||target.extensions||sampler.extensions||
         (sampler.interpolation!==undefined&&sampler.interpolation!=="LINEAR"))return;
      const binding=bindings[target.node],path=target.path;
      if(!binding||(path!=="translation"&&path!=="rotation"&&path!=="scale"))return;
      const rotate=path==="rotation";
      const times=floats(binary,sampler.input,"SCALAR",1);
      const values=rotate?floats(binary,sampler.output,"VEC4",4):floats(binary,sampler.output,"VEC3",3);
      if(!times||!values||values.length!==times.length*(rotate?4:3))return;
      tracks.push(rotate?new QuaternionKeyframeTrack(binding.rotation,times,values):
        new VectorKeyframeTrack(binding[path],times,values));
    }
    return new AnimationClip(clip.name||"animation_"+index,-1,tracks);
  }

  return {
    name:"PackedRigTracks",
    loadAnimation(index:number){
      const clip=animations[index]!;
      if(!buffers?.[0]||buffers[0].uri!==undefined||buffers[0].extensions||!accessors||!bufferViews||
         clip.parameters||clip.extensions||clip.extras)return null;
      ready??=bind();
      // A single unsupported channel delegates the complete clip to Three.
      return ready.then(binary=>packed(clip,index,binary)??parser.loadAnimation(index));
    },
  };
}
