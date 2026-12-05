import type { Json } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import { intentAttempt, intakeIntentionProof, IntentRejected, needsIntentionCheck, screenedIntention } from "../interaction/intention.ts";
import type { OfferWindow } from "../interaction/intention.ts";
import type { Mode } from "../interaction/types.ts";
import { intentionCheckPacket, intentionDraftPacket } from "../model/intention-expression.ts";
import { modelJson } from "../model/language.ts";
import { knowingLine } from "../model/knowledge-boundary.ts";
import { readProgramRequest } from "../model/program-voice.ts";
import type { ProgramVoiceRequest } from "../model/program-voice.ts";
import { row } from "../story/schema.ts";
import type { Evidence, ModelInput,Voice } from "../model/language.ts";
import { fitRequest } from "../model/tasks.ts";
import type { ModelConfig, TaskRequest, TaskResult } from "../model/tasks.ts";
import type { BoundIntention, previewIntention } from "./r-series-intention.ts";
import type { IntentionBudgetBinding } from "./r-series-intention-budget.ts";
import type { Job } from "../interaction/types.ts";

export type PreparedIntention=ReturnType<typeof previewIntention>;
export type IntentPhase=typeof intentAttempt[number];
export type IntentionTrialPort=Readonly<{
  life:LifeConfig;
  budget?:Readonly<{
    bind(job:Job,attempt:number):Promise<IntentionBudgetBinding>;
    track<T>(work:Promise<T>):void;
  }>;
  bind(owner:string,attempt:number):BoundIntention;
  windows(bound:BoundIntention):readonly OfferWindow[];
  preview(bound:BoundIntention,raw:Json):PreparedIntention;
  publish(bound:BoundIntention,p:PreparedIntention,proof:Json,mode:Mode,signal:AbortSignal,checkTime?:()=>void):Promise<void>;
}>;

const feasibility={
  unwilling:"人物此刻没有选择赴约。本轮不要声称已经约好。",
  infeasible:"当前排不出能履约的时段。这不等于人物不想去；不要声称成约。",
};
const conflictReasons:Record<string,string>={
  offer:"正文不是同一个已登记提议",participant:"不能替另一位当事人作决定",time_place:"正文的时间或地点与可行排程冲突",
  past_fact:"正文声称了现有本人证据不能确认的已发生事件",scope:"正文超出本轮所知或许可范围",
};

type Repair={cause:string;previous:string|null};
export type IntentionAnswer<T>={ok:true;value:T}|{ok:false;repair:Repair};
export type IntentionTransport=<T>(phase:IntentPhase,request:TaskRequest,
  inspect:(result:TaskResult)=>IntentionAnswer<T>)=>Promise<IntentionAnswer<T>>;

function preparedRaw(raw:Json,request:TaskRequest,visible:readonly Evidence[],select?: (marker:ProgramVoiceRequest)=>Voice) {
  if(request.data.naturalBoundary!==1)return raw;
  const refs=visible.map(e=>e.ref);
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"programVoice"))
    throw Error("程序台词编号不接受模型提交");
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"silence"))return raw;
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"intention")){
    const {intention,...words}=raw, marker=readProgramRequest(words,request.data.cognitiveShortReplies);
    if(marker){
      const choice=row(intention,"decision offerRef","程序对白不能建立约定");
      if(!select||choice.decision!=="none"||choice.offerRef!==null)throw new IntentRejected("semantic_conflict");
      const line=select(marker);
      return {say:line.text,refs:line.refs,programVoice:line.programVoice!,intention:intention!};
    }
  }
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"boundary")){
    const draft=row(raw,"boundary say refs intention","带边界的自由意愿");
    const choice=row(draft.intention,"decision offerRef","边界不能建立意愿或约定");
    if(choice.decision!=="none"||choice.offerRef!==null)throw new IntentRejected("semantic_conflict");
    const line=knowingLine({boundary:draft.boundary!,say:draft.say!,refs:draft.refs!},request,refs);
    if(!line)throw Error("边界原话未获许可");
    return {say:line.text,refs:line.refs,intention:draft.intention!};
  }
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"intention")){
    const {intention,...words}=raw;
    knowingLine(words,request,refs);
  }else knowingLine(raw,request,refs);
  return raw;
}

export async function runIntentionTurn(input:ModelInput, request:TaskRequest, config:ModelConfig,port:IntentionTrialPort,
  owner:string,attempt:number,mode:Mode,signal:AbortSignal,ask:IntentionTransport,checkTime?:()=>void,
  selectProgram?: (marker:ProgramVoiceRequest)=>Voice) {
  const bound=port.bind(owner,attempt);
  let repair:Repair|undefined;
  for(const first of [true,false]) {
    if(!first && !repair) return;
    signal.throwIfAborted();
    const current=first?bound:port.bind(owner,attempt);
    const windows=port.windows(current);
    const draftRequest=first&&!windows.length ? request :
      fitRequest(config,intentionDraftPacket(input,current.offers,repair,windows));
    const draft=await ask<PreparedIntention>(first?"express":"repair",draftRequest,answer=>{
      const visible=(draftRequest.data.evidence as Evidence[]|undefined)??[];
      const raw=preparedRaw(modelJson(answer.text),draftRequest,visible,first?selectProgram:undefined);
      let p:PreparedIntention;
      try { p=port.preview(port.bind(owner,attempt),raw); }
      catch(error) {
        if(first && error instanceof IntentRejected && (error.reason==="unwilling" || error.reason==="infeasible"))
          return {ok:false,repair:{cause:feasibility[error.reason],previous:null}};
        throw error;
      }
      if(p.draft.voice?.refs.some(ref=>!visible.some(e=>e.ref===ref))) throw Error("修复引用了未发出的事实");
      if(!first && !p.draft.voice)throw new IntentRejected("semantic_conflict");
      return {ok:true,value:p};
    });
    if(!draft.ok) {repair=draft.repair;continue;}
    const p=draft.value;
    let proof:Json=screenedIntention;
    if(!first || needsIntentionCheck(bound.heard,p.draft,bound.offers)) {
      const verify=fitRequest(config,intentionCheckPacket(draftRequest,bound.heard,p.draft,bound.offers,p.terms));
      const checked=await ask<Json>(first?"verify":"repair_verify",verify,answer=>{
        const raw=modelJson(answer.text);
        try { intakeIntentionProof(raw,p.draft,bound.offers,bound.heard); }
        catch(error) {
          if(first && error instanceof IntentRejected && error.reason==="semantic_conflict" &&
              raw && typeof raw==="object" && !Array.isArray(raw) && typeof raw.quote==="string" && raw.quote &&
              p.draft.voice?.text.includes(raw.quote)) {
            const cause=typeof raw.reason==="string" && Object.hasOwn(conflictReasons,raw.reason) ? conflictReasons[raw.reason] :
              raw.decision!==p.draft.intention.decision || raw.offerRef!==p.draft.intention.offerRef ? "原句表达的决定与侧车不一致" : undefined;
            if(cause)return {ok:false,repair:{cause,previous:p.draft.voice.text}};
          }
          throw error;
        }
        return {ok:true,value:raw};
      });
      if(!checked.ok) {repair=checked.repair;continue;}
      proof=checked.value;
    }
    checkTime?.();
    await port.publish(bound,p,proof,mode,signal,checkTime);
    return;
  }
}
