import {normals,type Surface} from "./town-normals.ts";
import {sceneSight,type SightMap,type SightTask} from "./sight-cones.ts";

let map:SightMap|undefined;
self.onmessage=({data}:MessageEvent<Surface[]|SightMap|SightTask>)=>{
  if(!Array.isArray(data)){
    if('blocks' in data){map=data;return;}
    if(map){
      const {eye,moving=false}=data;
      const {hidden,walls}=sceneSight(map,eye,moving);
      self.postMessage(moving?{eye,hidden,walls}:{eye,hidden},{transfer:[hidden.buffer]});
    }
    return;
  }
  const result=data.map(normals);
  self.postMessage(result,{transfer:result.map(array=>array.buffer)});
};
