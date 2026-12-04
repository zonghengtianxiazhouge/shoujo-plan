import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {actorRequest,readActor} from "./actor.mjs";
import {audit,hash} from "./audit.mjs";
import {installLife,lifeClock,lifeContext} from "./life.mjs";
import {msg,request} from "./service.mjs";

const MIN=60_000;
const settings=b=>({defaults:{...b.mockSettings,inputBudget:64_000,maxOutput:4096}});
export function registeredReceipts(story,t,at,places){
  const c=t.choice;
  if(c?.type==="relay"){
    const obs=story.observations.find(o=>o.observer===c.to&&o.from===t.actor&&o.channel==="told"&&o.at===t.receipt.at);
    const event=t.receipt.disposition==="这条消息已经转述给对方。"&&obs;
    return [{id:event?.id??("receipt-"+t.id),kind:"relay",actor:t.actor,target:c.to,text:t.receipt.disposition,
      at:t.receipt.at,turnId:t.id,status:event?"completed":"not_completed"}];
  }
  if(!t.receipt.chain)return [];
  const chain=story.active[t.receipt.chain]??story.archive[t.receipt.chain];
  const f=story.facts.find(f=>f.id===chain?.slot?.commitment&&f.kind==="accept"&&f.chain===t.receipt.chain&&
    f.at<=at&&chain.slot.actors.includes(t.actor));
  if(!f)return [];
  return [{id:f.id,kind:"offer",actor:t.actor,target:c?.key??t.receipt.chain,text:t.receipt.disposition,
    at:f.at,turnId:t.id,status:"accepted",place:places[chain.slot.place]?.label??chain.slot.place,
    scheduledAt:chain.slot.start}];
}
export function game(b,live,{seed=20261206,log=async()=>{},mock=false}={}){
  const town=b.personaTown("V2",true,{});
  installLife(town.registry);
  let epoch=randomUUID(),engine=town.start(seed,true,"r25b-"+epoch.slice(0,10)),clock=lifeClock(engine);
  // Boot already committed any starting actions; capture only this tick, before
  // the first advance or opening a save containing older action events.
  const boot=engine.historyBetween(engine.nowMs,engine.nowMs,new Set(["life.action"])).filter(r=>r.payload.actor==="lead");
  if(boot.length){engine.runBehavior("r25b.record-life",boot);clock=lifeClock(engine);}
  clock.advance(60*MIN);
  let seq=0, busy=false, previews=[];
  const state=()=>b.interactionView(engine);
  function doWork(j,op,props,attempt=j.attempt){
    const current=state();
    engine.runBehavior(b.WORK,{id:j.id,timeline:current.timeline,task:j.task,attempt,op,...props});
    clock.advance(0);
  }
  function queued(id,k){return state().jobs[k+"-"+id];}
  function claim(j,refs=[]){
    assert.ok(j&&b.eligible(state(),j,engine.nowMs),"工作没有准备好");
    doWork(j,"claim",{refs});
    const active=state().jobs[j.id];
    assert.equal(active.status,"running");
    return active;
  }
  const stateView=()=>{
    const s=state(), p=engine.attribute("life.person.lead");
    return {now:engine.nowMs,busy,place:p.place??null,life:lifeContext(engine,engine.nowMs).map(x=>x.text),
      turns:Object.values(s.turns).filter(t=>t.actor==="lead"&&t.input!==null).map(t=>({id:t.id,player:t.input,
        text:t.reply?.text??null,receipt:t.receipt?.disposition??null,silence:Boolean(t.silence),
        error:s.jobs["v-"+t.id]?.error??s.jobs["u-"+t.id]?.error??null})),previews:[...previews]};
  };
  async function play(input,{arm="A",choice}={}){
    assert.ok(!busy,"上一轮仍在处理");
    assert.ok(["A","C"].includes(arm)&&typeof input==="string"&&input.trim()&&[...input].length<=500,"来话或模式无效");
    busy=true;
    const id="r25b-"+(++seq), rev=epoch,start=performance.now();
    const key=rev+"."+id;
    let j=null,hearing=null,expression=null,shadow=null,repair=null,candidate=null,status="not_started",p=null,
      error=null;
    try{
      engine.runBehavior(b.BEGIN,{id,actor:"lead",input,...(choice?{choice}:{})});
      clock.advance(0);
      let q=queued(id,"u");
      while(q.status==="waiting"&&q.until>engine.nowMs&&!engine.ended){
        clock.advance(Math.min(q.until-engine.nowMs,town.options.deferMin*MIN));
        q=queued(id,"u");
      }
      if(q.status!=="ready"){status="hearing_not_available";return finish();}
      const s0=state();
      const h=town.trial.compile(b.packet(s0,town.options,q,engine),{engine,state:s0,job:q,model:settings(b)});
      j=claim(q);
      hearing=await live.call(key,"understand",request([msg("system",h.system),msg("user",h.prompt)],b.hearingFormat));
      if(hearing.error){status="hearing_failure";error=hearing.error.code;doWork(j,"fail",{error:"unavailable"});return finish();}
      let heard;
      try{heard=b.revisedHearing(b.modelJson(hearing.raw),input);}
      catch(e){status="hearing_format";error=e.message;doWork(j,"fail",{error:"invalid"});return finish();}
      doWork(j,"result",{value:heard,mode:mock?"mock":"model"});
      const s=state(), t=s.turns[id], ex=queued(id,"v"), opts={engine,state:s,job:ex,model:settings(b)};
      const old=town.trial.compile(b.packet(s,town.options,ex,engine),opts);
      p=b.buildKnowledge({req:old,state:s,job:ex,version:town.bundle.card.card_id+"@"+b.cardAt(engine,town).revision,
        receipts:registeredReceipts(b.storyView(engine),t,ex.created,town.config.life.places)});
      p={...p,details:lifeContext(engine,ex.created)};
      // The C preview sees its own earlier research replies as speech only.
      // They are not added to the authoritative story, journal or memory.
      if(arm==="C"){
        const previous=new Map(previews.filter(v=>v.arm==="C"&&v.shadowUsable&&v.candidate&&v.at!==null).map(v=>[v.id,v]));
        p.recent=p.recent.map(r=>previous.has(r.turnId)?{...r,mio:{text:previous.get(r.turnId).candidate,
          deliveredAt:previous.get(r.turnId).at,studyOnly:true}}:r);
      }
      j=claim(ex,old.data.evidence.map(e=>e.ref));
      const req=arm==="A"?b.reference.request(old):actorRequest(p);
      expression=await live.call(key,"actor",req);
      if(expression.error){status="actor_failure";error=expression.error.code;doWork(j,"fail",{error:"unavailable"});return finish();}
      if(arm==="A"){
        const result=b.candidate(expression.raw,"legacy",p);
        const gate=b.legacyCheck(b.reference.oldGate,{packet:p,legacyData:old.data},result);
        if(gate.status!=="pass"){status="legacy_rejected";error=gate.error??gate.reason;doWork(j,"fail",{error:"invalid"});return finish();}
        doWork(j,"result",{value:gate.result,mode:mock?"mock":"model"});
        const t=state().turns[id];
        status=t.silence?"silence":t.reply?"delivered":"expired";
        candidate=t.reply?.text??null;
      }else{
        let response;
        try{response=readActor(expression.raw,p);}
        catch(e){status="actor_format";error=e.message;doWork(j,"fail",{error:"invalid"});return finish();}
        if(response.kind==="silence"){
          doWork(j,"result",{value:{silence:true},mode:mock?"mock":"model"});
          status=state().turns[id].silence?"silence":"expired";
          return finish();
        }
        candidate=response.text;
        const binding={opportunity:key,epoch:rev,receiptVersion:hash([t.receipt,p.storeReceipts])};
        shadow=await audit(live,p,candidate,binding);
        const actionable=shadow.status==="violation"?shadow.checks.filter(x=>x.result==="unsupported"):[];
        if(actionable.length){
          const rewrite=await live.call(key,"repair",actorRequest(p,{repair:{原稿:candidate,问题:actionable.map(x=>({
            片段:x.span,原因:x.hardCheck??x.reason
          }))}}));
          if(rewrite.error)repair={status:"technical_failure",error:rewrite.error};
          else try{
            const content=readActor(rewrite.raw,p);
            if(content.kind!=="speech")repair={status:"not_text"};
            else if(content.text===candidate)repair={status:"unchanged",text:candidate};
            else repair={text:content.text,check:await audit(live,p,content.text,{...binding,revision:1})};
          }catch(e){repair={status:"format_failure",error:e.message};}
        }
        // The reviewed original and any single rewrite stay in the research lane.
        // Model output cannot create a game reply, memory or relation event.
        doWork(j,"fail",{error:"interrupted"});
        status="shadow_only";
      }
      return finish();
    }catch(e){
      status="program_failure";error=e.message;
      if(j&&state().jobs[j?.id]?.status==="running")doWork(j,"fail",{error:"invalid"});
      return finish();
    }finally{busy=false;}
    async function finish(){
      const t=state().turns[id], usable=["no_findings","reported_supported"];
      const accepted=usable.includes(shadow?.status)?candidate:usable.includes(repair?.check?.status)?repair.text:null;
      const m={id,key,arm,input,choice:choice??null,status,error,candidate,shadow,repair,p,
        actualText:t?.reply?.text??null,silence:Boolean(t?.silence),receipt:t?.receipt??null,
        at:t?.receipt?.at??null,elapsedMs:Math.round(performance.now()-start),
        firstVisibleMs:t?.reply?Math.round(performance.now()-start):null,
        shadowUsable:accepted!==null};
      if(arm==="C")previews.push({...m,p:undefined,candidate:accepted??candidate});
      await log("turns",m);
      return m;
    }
  }
  return {state:stateView,play,engine:()=>engine,
    advance(minutes){assert.ok(!busy&&Number.isSafeInteger(minutes)&&minutes>=1&&minutes<=1440,"推进范围无效");clock.advance(minutes*MIN);return stateView();},
    exportSave(){assert.ok(!busy,"请等当前轮结束");return {version:"r25b-save.1",world:b.writeManualSave(engine.snapshot()),seq};},
    restore(save){
      assert.ok(!busy&&save?.version==="r25b-save.1"&&Number.isSafeInteger(save.seq)&&save.seq>=0,"实验存档无效");
      const next=town.restore(b.readManualSave(save.world));
      // Official snapshots have no research marker. Restore never generates more detail.
      next.attribute("r25b.life-detail");
      engine=next;clock=lifeClock(engine);seq=save.seq;previews=[];epoch=randomUUID();
      return stateView();
    },
  };
}
