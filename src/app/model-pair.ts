import { portraitGuide } from "../interaction/school-portrait.ts";
import { circleGuide } from "../interaction/school-hearing.ts";
import { hasPrivateText } from "../core/private-text.ts";
import { modelJson } from "../model/language.ts";
import type { TaskRequest, TaskResult } from "../model/tasks.ts";
import type { Layer } from "./model-policy.ts";

const compatible=(a:Layer,b:Layer)=>(["slot","model","effort","input","output","prices","cache","prompt"] as const)
  .every(field=>a[field]===b[field]);

// Only this speaker's existing packet may be split. Never include an uncommitted
// action or any new material from another character in the revision request.
export async function pairReply(r:TaskRequest,base:Layer,growth:Layer,
  send:(kind:"main"|"growth",system:string,prompt:string,merged:boolean)=>Promise<TaskResult>){
  const data=JSON.parse(r.prompt);
  const eligible=growth.enabled&&data.revisions?.length&&r.system.includes(portraitGuide);
  const merged=!!(eligible&&growth.merge&&compatible(base,growth));
  const {revisions,practice,...current}=data;
  let system=merged?r.system:r.system.replace(portraitGuide,portraitGuide.split("\n")[0]!);
  if(base.relay===false||base.observe===false){
    const take=circleGuide.indexOf("对听到的话有想法"),relay=circleGuide.indexOf("若想对别人转述");
    if(take<0||relay<take)throw Error("无法分离同学社交指令。");
    system=system.replace(circleGuide,circleGuide.slice(0,take)+
      (base.observe===false?"":circleGuide.slice(take,relay))+
      (base.relay===false?"不要转述或纠正别人的话。":circleGuide.slice(relay).replace("这两项","这项")));
  }
  const result=await send("main",system,merged?r.prompt:JSON.stringify(current),merged);
  if(merged&&base.relay!==false&&base.observe!==false)return result;
  const value=modelJson(result.text);
  if(!value||typeof value!=="object"||Array.isArray(value))return result;
  if(base.observe===false)delete value.take;
  if(base.relay===false&&value.relay!=null){
    // Never let rejected retellings through as unstructured speech.
    delete value.relay;
    Object.assign(value,{choice:"pass",say:null,plan:null,peer:null,cancel:null});
  }
  if(!merged){
    delete value.edit;
    if(eligible&&typeof value.mind==="string"&&value.mind.trim()&&!hasPrivateText(result.text)&&!r.signal?.aborted){
      const own=r.pairSelf;
      if(!own)throw Error("缺少本人修订材料。");
      const guide="只复核本人当前人格，返回 JSON 对象，仅含可选的 edit，不修订返回 {}。\n"+portraitGuide+"\n\n"+own;
      try{
        const other=await send("growth",guide,JSON.stringify({revisions,practice,classmates:data.classmates,evidence:data.evidence}),false);
        if(!hasPrivateText(other.text)){
          const v=modelJson(other.text);
          if(v&&typeof v==="object"&&!Array.isArray(v)&&v.edit)value.edit=v.edit;
        }
      }catch{ /* A refused/invalid optional edit cannot cancel the original decision. */ }
    }
  }
  return {...result,text:JSON.stringify(value)};
}
