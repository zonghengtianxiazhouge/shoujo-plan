import type {SimulationEngine} from "../core/engine.ts";
import {hasPrivateText} from "../core/private-text.ts";
import {taskName,tasks,type JobKind} from "./model-policy.ts";

export type LiveRow={kind:"发出"|"收到"|"失败"|"变化";title:string;detail:string;at:number};
type Sink=(row:LiveRow)=>void;
const observers=new WeakMap<SimulationEngine,Sink>();
export function observeCalls(engine:SimulationEngine,sink:Sink){
  observers.set(engine,sink);
  return ()=>{if(observers.get(engine)===sink)observers.delete(engine);};
}
export function readable(value:string){
  if(hasPrivateText(value))return "含隐私信息，已隐藏";
  return value.length>96000?value.slice(0,96000)+"\n（仅展示前 96000 字）":value;
}
function brief(text:string){
  try{
    const data=JSON.parse(text);
    const lines=(data?.现场与来话??data)?.incoming_messages;
    const value=Array.isArray(lines)?lines.join(" "):data?.say;
    if(typeof value==="string")return value?" · 「"+value.slice(0,44)+(value.length>44?"…":"")+"」":" · 沉默";
    if(Array.isArray(data?.changes))return " · "+(data.changes.length?data.changes.length+" 项判断调整":"判断未变");
    if(data?.tool)return " · 请求翻查资料";
    if(data?.diary)return " · 返回了日记";
  }catch{ /* Plain text is displayed in the expanded row. */ }
  return "";
}
let sequence=0;
export function traceCall(engine:SimulationEngine|undefined,kind:JobKind|"probe",actor:string,model:string,
  level:string,prompt:string,payload:string,redact:(text:string)=>string){
  const sink=engine&&observers.get(engine);
  if(!engine||!sink)return;
  const task=kind==="probe"?"验证连接":kind==="verify"?"神谕复核":tasks.find(([key])=>key===taskName(kind))?.[1];
  const label="#"+(++sequence)+" "+[kind==="express"?"":actor,task].filter(Boolean).join(" · ");
  const start=performance.now();
  const write=(kind:LiveRow["kind"],title:string,detail:string)=>{
    if(observers.get(engine)!==sink)return;
    try{sink({kind,title:readable(redact(title)),detail:readable(redact(detail)),at:engine.nowMs});}catch{ /* observation only */ }
  };
  write("发出",label+" · "+model+" / "+level+brief(prompt),payload);
  return (text?:string,failure?:string)=>write(text===undefined?"失败":"收到",label+" · "+((performance.now()-start)/1000).toFixed(1)+" 秒"+(text?brief(text):failure?" · "+failure:""),
    text??failure??"请求未完成或回复被拦截，未收到可用文本。");
}
