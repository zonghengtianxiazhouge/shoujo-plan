import {normals,type Surface} from "./town-normals.ts";

self.onmessage=({data}:MessageEvent<Surface[]>)=>{
  const result=data.map(normals);
  self.postMessage(result,{transfer:result.map(array=>array.buffer)});
};
