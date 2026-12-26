import { BufferAttribute, Mesh, type Object3D, type BufferGeometry } from "three";
import type {Surface} from "./town-normals.ts";

type Batch={meshes:BufferGeometry[],data:Surface[],cost:number};
export function batches(shapes:BufferGeometry[],count:number){
  const jobs:Batch[]=Array.from({length:count},()=>({meshes:[],data:[],cost:0}));
  const ordered=shapes.map(geometry=>{
    const p=geometry.getAttribute("position"),i=geometry.index;
    if(!(p instanceof BufferAttribute&&p.itemSize===3&&!p.normalized&&p.array instanceof Float32Array&&
        i&&i.itemSize===1&&!i.normalized&&(i.array instanceof Uint16Array||i.array instanceof Uint32Array)))
      throw Error("Use Three.js for other vertex layouts");
    return {geometry,data:{position:p.array,index:i.array},cost:p.count+i.count};
  }).sort((a,b)=>b.cost-a.cost);
  for(const item of ordered){
    const job=jobs.reduce((a,b)=>a.cost<=b.cost?a:b);
    job.cost+=item.cost;
    job.data.push(item.data);
    job.meshes.push(item.geometry);
  }
  return jobs;
}

function compute(worker:Worker,job:Batch){
  return new Promise<Float32Array[]>((resolve,reject)=>{
    worker.onerror=event=>{event.preventDefault();reject(Error("Town worker failed"));};
    worker.onmessageerror=()=>reject(Error("Town worker message failed"));
    worker.onmessage=({data}:MessageEvent<Float32Array[]>)=>{
      if(data.length!==job.data.length||job.data.some((s,i)=>data[i]?.length!==s.position.length))
        reject(Error("Incomplete normal batch"));
      else resolve(data);
    };
    // Keep the original buffers usable if a worker dies or is blocked.
    worker.postMessage(job.data);
  });
}

export async function prepareShapes(root:Object3D) {
  const shapes=new Set<BufferGeometry>();
  root.traverse(o=>{if(o instanceof Mesh)shapes.add(o.geometry);});
  const start=performance.now();
  const count=typeof Worker!=="undefined"&&location.protocol==="shoujo:"?
    Math.min(6,shapes.size,Math.floor(navigator.hardwareConcurrency/2)):0;
  if(count>1){
    const workers:Worker[]=[];
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const jobs=batches([...shapes],count);
      const work=jobs.map(job=>{
        const worker=new Worker("./town-worker.js");
        workers.push(worker);
        return compute(worker,job);
      });
      const results=await Promise.race([Promise.all(work),new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>reject(Error("Town workers stalled")),8000);
      })]);
      jobs.forEach((job,i)=>job.meshes.forEach((g,k)=>{
        g.setAttribute("normal",new BufferAttribute(results[i]![k]!,3));
      }));
      return {workers:count,ms:performance.now()-start};
    }catch{
      console.warn("并行准备城镇未完成，改用本线程计算。");
    }finally{
      clearTimeout(timer);
      for(const worker of workers)worker.terminate();
    }
  }
  for(const g of shapes)g.computeVertexNormals();
  return {workers:0,ms:performance.now()-start};
}
