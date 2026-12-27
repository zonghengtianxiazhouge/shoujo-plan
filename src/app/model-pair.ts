import { portraitGuide } from "../interaction/school-portrait.ts";
import { circleGuide } from "../interaction/school-hearing.ts";
import { hasPrivateText } from "../core/private-text.ts";
import { modelJson } from "../model/language.ts";
import type { TaskRequest, TaskResult } from "../model/tasks.ts";

// Only this speaker's existing packet may be split. Never include an uncommitted
// action or any new material from another character in the revision request.
export async function pairReply(r:TaskRequest,allowGrowth:boolean,
  send:(kind:"main"|"growth",system:string,prompt:string)=>Promise<TaskResult>){
  const data=JSON.parse(r.prompt);
  const eligible=allowGrowth&&data.revisions?.length&&r.system.includes(portraitGuide);
  const {revisions,practice,...current}=data;
  let system=r.system.replace(portraitGuide,portraitGuide.split("\n")[0]!);
  const take=circleGuide.indexOf("对听到的话有想法");
  if(take<0)throw Error("无法分离同学社交指令。");
  system=system.replace(circleGuide,circleGuide.slice(0,take)+"不要转述或纠正别人的话。");
  const result=await send("main",system,JSON.stringify(current));
  const value=modelJson(result.text);
  if(!value||typeof value!=="object"||Array.isArray(value))return result;
  delete value.take;
  if(value.relay!=null){
    // Never let rejected retellings through as unstructured speech.
    delete value.relay;
    Object.assign(value,{choice:"pass",say:null,plan:null,peer:null,cancel:null});
  }
  delete value.edit;
  if(eligible&&typeof value.mind==="string"&&value.mind.trim()&&!hasPrivateText(result.text)&&!r.signal?.aborted){
    const own=r.pairSelf;
    if(!own)throw Error("缺少本人修订材料。");
    const guide="只复核本人当前人格，返回 JSON 对象，仅含可选的 edit，不修订返回 {}。\n"+portraitGuide+"\n\n"+own;
    try{
      const other=await send("growth",guide,JSON.stringify({revisions,practice,classmates:data.classmates,evidence:data.evidence}));
      if(!hasPrivateText(other.text)){
        const v=modelJson(other.text);
        if(v&&typeof v==="object"&&!Array.isArray(v)&&v.edit)value.edit=v.edit;
      }
    }catch{ /* A refused/invalid optional edit cannot cancel the original decision. */ }
  }
  return {...result,text:JSON.stringify(value)};
}
