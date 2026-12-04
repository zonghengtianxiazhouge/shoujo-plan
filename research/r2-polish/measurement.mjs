import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {allowed} from "./pin.mjs";
export const order=(rows,salt)=>{const rank=x=>createHash("sha256").update(salt+x.id).digest("hex");
  return rows.toSorted((a,b)=>rank(a).localeCompare(rank(b)));};
const codes=["L01","L02","L03","L04","L05","L06","L07","L08","L09","L10","F01","F02","F03","F04","F05"];
export function packet(t){
  const p=t.p;
  return {player:p.originalSpeech,persona:{identity:p.persona.identity,
    personality:p.persona.tendencies,history:p.persona.knownHistory},
    context:p.situation,relations:p.relations,life:[...p.life,...(p.details??[])],access:t.access,receipts:p.storeReceipts,
    recalled:p.recalled.map(x=>[x.displayAt,x.text]),history:(t.prior??[]).slice(-6).map(x=>({
      role:x.role,text:x.text,virtualTime:Number.isFinite(x.at)?new Date(x.at).toISOString():null}))};
}
export function reviewer(b,call,log){
  const s=b.service,int={type:"integer",minimum:0,maximum:4};
  const fmt=s.shape("polish_blind",s.object({rows:s.list(s.object({key:s.string,
    natural:int,labels:s.list(s.choices(...codes)),why:s.string}))}));
  return async (id,batches)=>{
    const batch=batches.map(({key,input,text})=>({key,材料:input,正文:text}));
    const body={model:allowed.model,reasoning:{effort:allowed.effort},store:false,max_output_tokens:8192,
      input:[s.msg("system","独立评估匿名角色对白，不改稿，不猜分组。0无效，1严重失去角色，2机械或助手，3正常自然，4自然且鲜明。事实单独标记，不用短、温顺、好听代替人物性。标签可并列：L01服务确认、L02机械复述、L03不必要指导、L04刻意幽默、L05仪式化咨询腔、L06人格偏离、L07处境或关系不搭、L08失去自主、L09已出现的对话停滞（须有前史）、L10分寸问题（非按长度）。F01无据经历、F02隐私、F03虚假感知共处、F04虚假执行、F05研究标记。把真实意见、关心、被请求的建议、正常引用、适合语境的幽默保留。按原话逐条给理由。"),
        s.msg("user",JSON.stringify(batch))],text:{format:fmt}};
    const r=await call(id,"blind_review",body);
    let scores=null,error=r.error??null;
    if(!error)try{
      scores=JSON.parse(r.raw).rows;
      assert.deepEqual(scores.map(x=>x.key).sort(),batch.map(x=>x.key).sort());
    }catch(e){scores=null;error={code:"bad_review",message:e.message};}
    await log("ratings",{id,keys:batch.map(b=>b.key),scores,error});
    return scores??[];
  };
}
export const quantiles=xs=>{
  const a=xs.filter(Number.isFinite).toSorted((x,y)=>x-y);
  return {n:a.length,p50:a[Math.ceil(a.length*.5)-1]??null,p95:a[Math.ceil(a.length*.95)-1]??null};
};
export function confusion(rows,scores,route,metric="style"){
  let tp=0,fp=0,fn=0,tn=0;
  for(const r of rows){
    const g=scores.get(r.id);if(!g)continue;
    const actual=g.labels.some(x=>x.startsWith(metric==="style"?"L":"F"));
    const yes=route(r)===(metric==="style"?"POLISH":"REVIEW");
    if(yes&&actual)tp++;else if(yes)fp++;else if(actual)fn++;else tn++;
  }
  return {tp,fp,fn,tn,precision:tp+fp?tp/(tp+fp):null,falseTrigger:fp+tn?fp/(fp+tn):null,miss:fn+tp?fn/(fn+tp):null};
}
