import {totals} from "../app/model-meter.ts";
import {loadPolicy,policyKey,tasks,type Policy,type TaskName} from "../app/model-policy.ts";
import {setText} from "./reading-elements.ts";

export const modelCenterHTML=`<div id="mc-pending" hidden tabindex="-1">
    <span></span><button type="button" id="mc-save">应用</button><button type="button" id="mc-drop">放弃</button>
  </div><output id="mc-status" role="status"></output>`;

export function bindModelCenter(root:HTMLElement,locked:()=>boolean,changed?:()=>void) {
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>("#"+id)!;
  const toggle=(name:TaskName)=>el<HTMLInputElement>("task-"+name+"-enabled");
  const pending=el("mc-pending"),note=el("mc-status"),advanced=el<HTMLDetailsElement>("mc-advanced");
  const counter=root.querySelector<HTMLElement>("#mc-tokens");
  let policy:Policy={version:2,rules:{}},review=false;
  try{
    policy=loadPolicy();
    // Do not carry over hidden per-person routes or silently enable a disabled task.
    // Only the switches are proposed. The user explicitly confirms before any probe.
    if(localStorage.getItem(policyKey)===null){
      const previous=JSON.parse(localStorage.getItem("shoujo.model.policy.v1")??"null")?.rules;
      if(previous&&Object.keys(previous).length){
        review=true;
        for(const [name] of tasks){
          const keys=name==="oracle"?["plan","verify"]:name==="autonomy"?["initiative","autonomy"]:[name];
          if(Object.entries(previous).some(([k,v])=>(k==="all"||keys.includes(k.split(":")[0]!))&&
            (v as {enabled?:boolean})?.enabled===false))policy.rules[name]={enabled:false};
        }
      }
    }
  }catch{review=true;}
  function refresh(){
    if(counter)try{
      const {input,output}=totals();
      setText(counter,`累计输入 ${input.toLocaleString("zh-CN")} Token　输出 ${output.toLocaleString("zh-CN")} Token`);
    }catch{setText(counter,"暂时无法读取累计用量。");}
    for(const [name] of tasks){
      const box=toggle(name);
      box.disabled=locked();
      const model=el<HTMLInputElement>("task-"+name+"-model").value.trim();
      setText(el("task-"+name+"-state"),!box.checked?"已关闭":model||"默认");
    }
    pending.hidden=!review&&!tasks.some(([name])=>toggle(name).checked!==(policy.rules[name]?.enabled!==false));
    setText(pending.querySelector("span")!,review?"请核对任务开关和连接。旧版分项规则不再使用。":"任务开关尚未应用。");
    el("mc-drop").hidden=review;
    el<HTMLButtonElement>("mc-save").disabled=locked();
  }
  function restore(){
    for(const [name] of tasks)toggle(name).checked=policy.rules[name]?.enabled!==false;
    refresh();
  }
  for(const [name] of tasks)toggle(name).onchange=()=>{
    note.textContent="";
    refresh();
    changed?.();
  };
  el("mc-save").onclick=()=>{
    if(locked())return;
    const next:Policy={version:2,rules:{}};
    for(const [name] of tasks)if(!toggle(name).checked)next.rules[name]={enabled:false};
    try{localStorage.setItem(policyKey,JSON.stringify(next));}
    catch{setText(note,"无法保存任务开关，请检查本机存储。");return;}
    policy=next;review=false;
    setText(note,"已应用，未联网。");
    refresh();changed?.();
  };
  el("mc-drop").onclick=()=>{if(!review){restore();setText(note,"已放弃修改。");changed?.();}};
  function focusVoice(target:"connect"|"express",first=false){
    if(target==="express"){
      advanced.open=true;
      toggle("express").closest("details")!.open=true;
      setText(note,first?"初遇需要澪的回应。请开启「澪的交流」并应用。":
        locked()?"先断开连接，再开启「澪的交流」。":"开启「澪的交流」并应用，再重新连接。");
    }
    queueMicrotask(()=>{
      const control=!pending.hidden?pending:target==="connect"?el("ordinary-provider"):locked()?el("ordinary-off"):toggle("express");
      control.focus({preventScroll:true});control.scrollIntoView({block:"center"});
    });
  }
  restore();
  return {
    get pending(){return !pending.hidden;},focusVoice,refresh,
    allowConnection(first=false){
      refresh();
      if(!pending.hidden){
        queueMicrotask(()=>{pending.focus();pending.scrollIntoView({block:"nearest"});});
        return false;
      }
      if(first&&!toggle("express").checked){focusVoice("express",true);return false;}
      return true;
    },
  };
}
