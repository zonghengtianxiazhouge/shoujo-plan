/** Local observation of the existing conversation pipeline. Never a model input or save event. */
declare const __SHOUJO_MODEL_DEBUG__: boolean;
export const modelDiagnosticsAvailable = typeof __SHOUJO_MODEL_DEBUG__ === "undefined" || __SHOUJO_MODEL_DEBUG__;

export type ModelWireTrace = {
  request(format:string, body:string, origin?:string):void;
  response(meta: { finish: string; text?: string; parts?: readonly string[] }):void;
  failure(reason:string):void;
};
export type ModelTraceEntry = {
  key:string; turn:string; job:string; actor:string|null; task:"understand"|"express"; attempt:number; input:string|null; at:number;
  assembly?:string; format?:string; endpoint?:string; request?:string; response?:string; finish?:string; transportFailure?:string; parsed?:string;
  decision?:string; finalText?:string; result?:string; status?:string;
};
type Detail = Partial<Omit<ModelTraceEntry,"key"|"turn"|"job"|"actor"|"task"|"attempt"|"input"|"at">>;
const clip = (value: string) => value.length <= 524_288 ? value :
  value.slice(0, 524_288) + "\n[调试显示上限：仅保留前 524288 字符；实际请求未被改动]";
const safe = (value:string)=>clip(value.replace(/\bBearer[ \t]+[A-Za-z0-9._~+\/=\-]{8,}/gi,"Bearer [已隐去密钥]")
  .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{12,})\b/g,"[已隐去密钥]"));

export function prettyModelTrace(value:unknown):string { return JSON.stringify(value,null,2)??""; }

export function createModelDiagnostics() {
  let enabled=false, generation=0, version=0;
  const entries=new Map<string,ModelTraceEntry>(), cleared=new Set<()=>void>();
  const clear=()=>{
    generation++; version++; entries.clear();
    for(const forget of cleared)forget();
  };
  return {
    get enabled(){return enabled;},
    get version(){return version;},
    entries(){return Array.from(entries.values(),entry=>({...entry})).reverse();},
    configure(open:boolean) {
      const target=modelDiagnosticsAvailable&&open;
      if(target===enabled)return;
      enabled=target; clear();
    },
    onClear(forget:()=>void){
      cleared.add(forget);
      return ()=>{cleared.delete(forget);};
    },
    clear,
    close(){enabled=false;clear();},
    begin(info: Omit<ModelTraceEntry,keyof Detail|"key">) {
      if(!enabled)return;
      const key=info.job+":"+info.attempt, current=generation;
      const entry:ModelTraceEntry={...info,key,input:info.input===null?null:safe(info.input)};
      entries.set(key,entry);
      while(entries.size>24)entries.delete(entries.keys().next().value!);
      version++;
      const update=(next:Detail)=>{
        if(!enabled||current!==generation||entries.get(key)!==entry)return;
        for(const [field,value] of Object.entries(next) as [keyof Detail,string][])entry[field]=safe(value);
        // Bound total memory, without evicting the only remaining attempt.
        const size=(row:ModelTraceEntry)=>Object.values(row).reduce<number>((n,v)=>n+(typeof v==="string"?v.length:0),0);
        let total=Array.from(entries.values()).reduce((n,row)=>n+size(row),0);
        for(const [old,row] of entries)if(total>2_500_000&&entries.size>1&&old!==key){
          total-=size(row);entries.delete(old);
        }
        version++;
      };
      const wire:ModelWireTrace={
        request(format,body,origin){update({format,request:body,...(origin?{endpoint:origin}:{})});},
        failure(reason){update({transportFailure:reason});},
        response(meta){
          update({finish:meta.finish,...(meta.parts&&meta.parts.length>1?
            {response:prettyModelTrace(meta.parts)}:meta.text!==undefined?{response:meta.text}:meta.parts?.length?{response:meta.parts[0]!}:{})});
        },
      };
      return {update,wire};
    },
  };
}
export type ModelDiagnostics = ReturnType<typeof createModelDiagnostics>;
export type BeginModelTrace = ModelDiagnostics["begin"];
