// Import just the two upper-body takes from the author's 自然节奏 candidate.
// Usage: node tools/life3d/voice-poses.mjs path/to/游戏候选/mio.glb
import {readFileSync,writeFileSync} from "node:fs";
import {Quaternion} from "three";
import assert from "node:assert/strict";

function read(file){
  const data=readFileSync(file),size=data.readUInt32LE(12);
  const {nodes,animations,accessors,bufferViews}=JSON.parse(data.toString("utf8",20,20+size));
  function floats(index,width){
    const a=accessors[index],v=bufferViews[a.bufferView];
    assert.equal(a.componentType,5126);
    assert(!v.byteStride||v.byteStride===width*4);
    return new Float32Array(data.buffer,data.byteOffset+28+size+(v.byteOffset||0)+(a.byteOffset||0),a.count*width);
  }
  return {nodes,animations,floats};
}
// Interpolate sparse rotations, keeping errors below 0.15 degrees.
function reduce(times,keys){
  const kept=new Set([0,times.length-1]), at=i=>new Quaternion().fromArray(keys,i*4).normalize();
  function refine(i,j){
    let worst=.0025,index=-1;
    const a=at(i),b=at(j);
    for(let k=i+1;k<j;k++){
      const error=a.clone().slerp(b,(times[k]-times[i])/(times[j]-times[i])).angleTo(at(k));
      if(error>worst){worst=error;index=k;}
    }
    if(index>=0){kept.add(index);refine(i,index);refine(index,j);}
  }
  refine(0,times.length-1);
  return [...kept].sort((a,b)=>a-b).flatMap(i=>[Math.round(times[i]*1000),...at(i).toArray().map(n=>Math.round(n*32767))]);
}
const model=read("assets/life3d/mio.glb"),source=read(process.argv[2]),result={};
for(const [id,name] of [["heart","stand__heart"],["wave","write__gesture"]]){
  const clip=source.animations.find(a=>a.name===name);
  const channels=result[id]={};
  for(const {sampler,target} of clip.channels){
    const joint=source.nodes[target.node];
    if(target.path!=="rotation"||!/^(?:spine$|chest$|neck$|head$|(?:arc\.|roll\.)?(?:upper_arm|forearm|hand|palm|clavicle|thumb|index|middle|ring|little)\.)/.test(joint.name))continue;
    const dest=model.nodes.find(n=>n.name===joint.name);
    if(!dest)continue;
    assert.deepEqual(dest.rotation,joint.rotation);
    assert.deepEqual(dest.translation,joint.translation);
    const channel=clip.samplers[sampler];
    assert(!channel.interpolation||channel.interpolation==="LINEAR");
    channels[joint.name.replaceAll(".","")]=reduce(source.floats(channel.input,1),source.floats(channel.output,4));
  }
  assert(Object.keys(channels).length>=44);
}
writeFileSync("src/life3d/voice-poses.json",JSON.stringify(result,null,2).replace(/\[[-\d,\s]+\]/g,s=>s.replace(/\s/g,""))+"\n");
