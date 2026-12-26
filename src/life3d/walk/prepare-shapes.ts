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
  }).sort((a,b)=>b.data.index.BYTES_PER_ELEMENT-a.data.index.BYTES_PER_ELEMENT||b.cost-a.cost);
  // Keep the few wide index buffers together where that still fits a
  // worker's share. The tight loop then uses one index type per worker.
  const share=ordered.reduce((total,item)=>total+item.cost,0)/count;
  for(const item of ordered){
    const wide=item.data.index instanceof Uint32Array;
    const lane=wide?jobs.find(j=>j.cost+item.cost/2<=share):undefined;
    const job=lane??jobs.reduce((a,b)=>a.cost<=b.cost?a:b);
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
    // Transfer one copy of each input instead of serializing large buffers.
    // Keep the originals intact for errors and for meshes sharing an index.
    const transfer:ArrayBuffer[]=[];
    const indices=new Map<Surface["index"],Surface["index"]>();
    const surfaces=job.data.map(source=>{
      const position=source.position.slice();
      transfer.push(position.buffer);
      let index=indices.get(source.index);
      if(!index){
        const copy=source.index.slice();
        indices.set(source.index,copy);
        transfer.push(copy.buffer);
        index=copy;
      }
      return {position,index};
    });
    worker.postMessage(surfaces,transfer);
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
      for(let i=0;i<count;i++)workers.push(new Worker("./town-worker.js"));
      const work=jobs.map((job,i)=>compute(workers[i]!,job));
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
