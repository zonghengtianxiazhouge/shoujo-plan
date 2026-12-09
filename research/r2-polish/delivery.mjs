import assert from "node:assert/strict";
const min=60000;

// This bridge is only constructed with isolated research engines. The quality
// module gives it one candidate; the engine settles ordinary speech once.
export function branch(runtime,fixture,{mock=false}={}){
  const {b,context}=runtime,engine=b.town.restore(b.readManualSave(fixture.settled));
  const settings={defaults:{...b.mockSettings,inputBudget:64_000,maxOutput:4096}};
  let seq=0;
  const state=()=>b.interactionView(engine);
  const by=(id,k)=>state().jobs[k+"-"+id];
  function work(j,op,rest={}){
    engine.runBehavior(b.WORK,{id:j.id,task:j.task,timeline:state().timeline,attempt:j.attempt,op,...rest});
    engine.advanceVirtual(0);
  }
  function take(x){
    assert.ok(x&&b.eligible(state(),x,engine.nowMs),"本轮未就绪");
    work(x,"claim",{refs:[]});return state().jobs[x.id];
  }
  function frame(id){
    const s=state(),j=by(id,"v"),t=s.turns[id];
    assert.ok(j?.status==="ready"&&t?.receipt);
    const old=b.town.trial.compile(b.packet(s,b.town.options,j,engine),{engine,state:s,job:j,model:settings});
    const p=b.buildKnowledge({req:old,state:s,job:j,version:b.cardAt(engine).card_id+"@"+b.cardAt(engine).revision,
      receipts:b.game.registeredReceipts(b.storyView(engine),t,j.created,b.town.config.life.places)});
    const access=context.voiceAccess(t,t.actor,p.at);
    return {p,access};
  }
  function settle(id,selected){
    const t=state().turns[id];
    if(t?.reply||t?.silence)return {status:"already_settled",text:t.reply?.text??null};
    const j=take(by(id,"v"));
    if(!selected){work(j,"fail",{error:"invalid"});return {status:"withheld",text:null};}
    try{
      work(j,"result",{mode:mock?"mock":"model",value:selected.kind==="silence"?{silence:true}:{text:selected.text,refs:[]}});
      const after=state().turns[id];
      return {status:after.reply?"delivered":after.silence?"silence":"expired",text:after.reply?.text??null};
    }catch(e){
      const latest=state().jobs[j.id];
      if(latest.status==="running")work(latest,"fail",{error:"invalid"});
      return {status:"engine_rejected",text:null,error:e.message};
    }
  }
  async function begin(text,call,hear={scope:"personal",items:[]}){
    const id="polish-"+(++seq);
    engine.runBehavior(b.BEGIN,{id,actor:"lead",input:text});
    engine.advanceVirtual(0);
    let job=by(id,"u");
    while(job?.status==="waiting"&&job.until>engine.nowMs&&!engine.ended){
      engine.advanceVirtual(Math.min(job.until-engine.nowMs,b.town.options.deferMin*min));job=by(id,"u");
    }
    if(job?.status!=="ready")return {id,error:"当前人物无法接收来话"};
    const j=take(job);
    if(call){
      const old=b.town.trial.compile(b.packet(state(),b.town.options,j,engine),{engine,state:state(),job:j,model:settings});
      const response=await call(id,"understand",b.service.request([b.service.msg("system",old.system),b.service.msg("user",old.prompt)],b.hearingFormat));
      if(response.error){work(j,"fail",{error:"unavailable"});return {id,error:response.error.message};}
      try{hear=b.modelJson(response.raw);}catch(e){work(j,"fail",{error:"invalid"});return {id,error:e.message};}
    }
    try{work(j,"result",{value:b.revisedHearing(hear,text),mode:mock||!call?"mock":"model"});return {id,fixture:frame(id)};}
    catch(e){if(state().jobs[j.id]?.status==="running")work(j,"fail",{error:"invalid"});return {id,error:e.message};}
  }
  return {engine,state,frame,settle,begin,save:()=>b.writeManualSave(engine.snapshot()),
    advance(minutes){assert.ok(Number.isInteger(minutes)&&minutes>0);engine.advanceVirtual(minutes*min);}};
}
