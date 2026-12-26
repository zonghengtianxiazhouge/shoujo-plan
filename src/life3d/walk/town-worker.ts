import {normals,type Surface} from "./town-normals.ts";
import {hiddenFrom,type SightMap,type SightTask} from "./sight-cones.ts";

let map:SightMap|undefined;
self.onmessage=({data}:MessageEvent<Surface[]|SightMap|SightTask>)=>{
  if(!Array.isArray(data)){
    if('blocks' in data){map=data;return;}
    if(map){
      const hidden=hiddenFrom(map,data.eye);
      self.postMessage({eye:data.eye,hidden},{transfer:[hidden.buffer]});
    }
    return;
  }
  const result=data.map(normals);
  self.postMessage(result,{transfer:result.map(array=>array.buffer)});
};
