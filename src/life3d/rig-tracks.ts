import {AnimationClip,QuaternionKeyframeTrack,VectorKeyframeTrack,type Object3D} from "three";
import type {GLTFParser} from "three/addons/loaders/GLTFLoader.js";
import {binding,floatOffset,type Layout,type Motion,type RigIndex} from "./rig-layout.ts";

type IndexedRig={index:RigIndex;binary:ArrayBuffer};

// Mio has many clips on one rig. Keep Three's node naming, clip duration
// and interpolation, but resolve each target only once and let tracks
// share packed float views instead of loading thousands of tiny buffers.
export function rigTracks(parser:GLTFParser,prepared?:IndexedRig){
  const {buffers,accessors,bufferViews,animations}=parser.json as Layout;
  const bindings:string[]=[],arrays:Float32Array[]=[];
  let ready:Promise<ArrayBuffer>|undefined;

  function targets(){
    const ids=new Set<number>();
    for(const clip of animations)for(const {target} of clip.channels)
      if(target.node!==undefined)ids.add(target.node);
    return ids;
  }

  async function bind(){
    const [binary]=await Promise.all([
      prepared?.binary??parser.getDependency("buffer",0) as Promise<ArrayBuffer>,
      ...Array.from(prepared?.index.targets??targets(),async id=>{
        const node:Object3D|undefined=await parser.getDependency("node",id);
        if(!node)return;
        node.updateMatrix();
        const name=node.name||node.uuid;
        bindings[id*3]=name+".position";bindings[id*3+1]=name+".quaternion";bindings[id*3+2]=name+".scale";
      }),
    ]);
    return binary;
  }

  function floats(binary:ArrayBuffer,id:number,type:string,width:number){
    const a=accessors[id];
    if(!a||a.type!==type)return;
    if(arrays[id])return arrays[id];
    const offset=floatOffset(bufferViews,a,width,binary.byteLength);
    if(offset===undefined)return;
    return arrays[id]=new Float32Array(binary,offset,width*a.count);
  }

  function packed(clip:Motion,index:number,binary:ArrayBuffer){
    const tracks=[];
    for(const channel of clip.channels){
      const sampler=clip.samplers[channel.sampler];
      if(!sampler)return;
      const key=binding(channel,sampler);
      if(key===undefined||!bindings[key])return;
      const rotate=key%3===1;
      const times=floats(binary,sampler.input,"SCALAR",1);
      const values=rotate?floats(binary,sampler.output,"VEC4",4):floats(binary,sampler.output,"VEC3",3);
      if(!times||!values||values.length!==times.length*(rotate?4:3))return;
      tracks.push(rotate?new QuaternionKeyframeTrack(bindings[key]!,times,values):
        new VectorKeyframeTrack(bindings[key]!,times,values));
    }
    return new AnimationClip(clip.name||"animation_"+index,-1,tracks);
  }

  function indexed({index:{channels,spans},binary}:IndexedRig,id:number){
    const {first,end,name}=parser.json.animations[id];
    const values=(i:number)=>arrays[i]??=new Float32Array(binary,spans[2*i]!,spans[2*i+1]!);
    const tracks=[];
    for(let i=first;i<end;i+=3){
      const key=channels[i]!,times=values(channels[i+1]!),data=values(channels[i+2]!);
      tracks.push(key%3===1?new QuaternionKeyframeTrack(bindings[key]!,times,data):
        new VectorKeyframeTrack(bindings[key]!,times,data));
    }
    return new AnimationClip(name||"animation_"+id,-1,tracks);
  }

  return {
    name:"PackedRigTracks",
    loadBufferView(id:number){
      if(!prepared)return null;
      const {byteOffset=0,byteLength}=bufferViews[id]!;
      return Promise.resolve(prepared.binary.slice(byteOffset,byteOffset+byteLength));
    },
    loadAnimation(index:number){
      if(prepared)return (ready??=bind()).then(()=>indexed(prepared,index));
      const clip=animations[index]!;
      if(!buffers?.[0]||buffers[0].uri!==undefined||buffers[0].extensions||!accessors||!bufferViews||
         clip.parameters||clip.extensions||clip.extras)return null;
      ready??=bind();
      // A single unsupported channel delegates the complete clip to Three.
      return ready.then(binary=>packed(clip,index,binary)??parser.loadAnimation(index));
    },
  };
}
