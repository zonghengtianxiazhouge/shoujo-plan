import type { TaskResult } from "../model/tasks.ts";

type Usage=NonNullable<TaskResult["usage"]>;
type Totals=Pick<Usage,"input"|"output">;
const key="shoujo.model.tokens.v1";
const valid=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
function counts(v:unknown):v is Totals {
  const row=v as Partial<Totals>|null;
  return valid(row?.input)&&valid(row?.output);
}
export function totals(store:Pick<Storage,"getItem">=localStorage):Totals {
  const raw=store.getItem(key);
  if(raw===null)return {input:0,output:0};
  const row=JSON.parse(raw);
  if(!counts(row))throw Error("无法读取累计用量");
  return {input:row.input,output:row.output};
}

// Count at the physical transport boundary. One merged call has one receipt,
// even if the provider adapter reports usage before it validates the reply.
export async function meter(send:(record:(usage:Usage|undefined)=>void)=>Promise<TaskResult>){
  let usage:Usage|undefined;
  try{
    const result=await send(value=>{usage=value;});
    usage=result.usage??usage;
    return result;
  }finally{
    const value=usage;
    if(typeof window!=="undefined"&&counts(value)){
      const add=()=>{
        const {input,output}=totals();
        const next={input:input+value.input,output:output+value.output};
        if(counts(next))localStorage.setItem(key,JSON.stringify(next));
      };
      // Do not lose a valid reply or ask the model twice if the counter is unavailable.
      try{
        // A synchronous throw from the lock callback can leave Node's Web
        // Lock held. Return a rejected promise on read/write failure instead.
        if(typeof navigator!=="undefined"&&navigator.locks)await navigator.locks.request(key,async()=>add());
        else add();
      }catch{ /* A damaged counter stays untouched. */ }
    }
  }
}
