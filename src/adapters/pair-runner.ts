import type { SimulationEngine } from "../core/engine.ts";
import { hasPrivateText } from "../core/private-text.ts";
import { modelJson } from "../model/language.ts";
import { json,type Json } from "../core/json.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import { interactionView } from "../interaction/state.ts";
import { START,enrolled,edition,ISSUE,ANSWER,records } from "../interaction/school-days.ts";
import { opportunity,materials } from "../interaction/pair-life.ts";
import { ModelBlocked, flashSettings,type TaskPort } from "../model/tasks.ts";

export const pairView=(engine:SimulationEngine)=>({nowMs:engine.nowMs,
  historyBetween:engine.historyBetween.bind(engine),getAttribute:engine.attribute.bind(engine)});

export function pairRunner(engine:SimulationEngine,options:InteractionOptions,hold? :()=>()=>void){
  const policy=options.schoolPair;
  let controller:AbortController|undefined;
  let port:TaskPort|undefined;
  let working=false,problem="";
  function next(){
    return policy&&port&&!engine.ended&&opportunity(pairView(engine),policy.life,policy);
  }
  function stop(){
    controller?.abort();
    controller=undefined;
    port=undefined;
  }
  function enable(service:TaskPort){
    stop();
    if(!policy||!policy.supports(engine.attribute.bind(engine)))
      throw Error("请在普通学校新局开启同学生活。");
    if(!enrolled(engine))engine.runBehavior(START,edition);
    controller=new AbortController();port=service;problem="";
  }
  async function drain(){
    if(working||!port||!policy||!controller||!next())return;
    working=true;
    const bound=controller,service=port;
    try{
      while(!bound.signal.aborted){
        const c=next();
        if(!c)break;
        const {data,system,self}=materials(pairView(engine),policy.life,options,c);
        const prompt=JSON.stringify(data);
        if(new TextEncoder().encode(system+prompt).length>58000){problem="同学生活的资料过长，已停止联网思考。";stop();break;}
        engine.runBehavior(ISSUE,json(c));
        const cursor=engine.historySize,timeline=interactionView(engine).timeline;
        const release=hold?.();
        const signal=AbortSignal.any([bound.signal,AbortSignal.timeout(60000)]);
        let result:Json=null,skipped=false;
        try{
          const request={task:"express" as const,pairSelf:self.body,actor:c.actor,at:c.at,social:!!(c.peers.length||c.reply||c.why==="listen"),
            data:{pair:json(data)},system,prompt,
            settings:{...flashSettings,timeoutMs:60000,maxOutput:2048,inputBudget:64000},signal};
          skipped=!!service.local?.(request);
          if(!skipped){
            const res=await service.respond(request);
            if(!signal.aborted&&!hasPrivateText(res.text))result=modelJson(res.text);
          }
        }catch(e){ if(e instanceof ModelBlocked){skipped=true;problem=e.message;} }
        finally{release?.();}
        if(bound.signal.aborted||engine.ended||engine.historySize!==cursor||engine.nowMs!==c.at)break;
        engine.runBehavior(ANSWER,{id:c.id,actor:c.actor,timeline,cursor,result});
        engine.advanceVirtual(0);
        const error=records(engine).at(-1)?.error;
        if(skipped)continue;
        if(error){
          problem=error==="invalid"?"同学的这次选择无效，没有执行。":"同学生活未收到有效回复，已停止联网思考。";
          if(!result)stop();
          break;
        }
      }
    }finally{working=false;}
  }
  return {enable,stop,drain,ready:()=>!!next(),get active(){return !!port;},get problem(){return problem;}};
}
