import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {randomUUID} from "node:crypto";
export const pin="b640c43e57c9fc57410775b95e8ebbaf157a92b5";
export const models={L:{model:"gpt-6-luna",effort:"xhigh"},
  S:{model:"gpt-6.2-sol",effort:"medium"},N:{model:"gpt-5.4-nano-2026-03-17",effort:"none"}};
export const msg=(role,content)=>({role,content});
export const stamp=t=>new Date(t).toISOString().slice(0,16).replace("T"," ");
export async function pinned(r26,r25b,r24,r25){
  const root=resolve(r26), g=(...args)=>execFileSync("git",["-c","safe.directory="+root.replaceAll("\\","/"),
    "-C",root,...args],{encoding:"utf8"}).trim();
  assert.equal(g("rev-parse","HEAD"),pin,"R2.6 检出不符");
  assert.equal(g("status","--porcelain","--untracked-files=no"),"");
  const {frozen}=await import(pathToFileURL(resolve(root,"research/r26/pinned.mjs")).href);
  return frozen(r25b,r24,r25);
}

// R2.6's entry point is the engine's external voice, never a world actor.
// This takes a successful hearing from the actual turn, not the text's claims.
// No channel is inferred from the lead's room, current NPC, trust or an invitation.
export function voiceAccess(turn,actor,at){
  assert.ok(turn.actor===actor&&typeof turn.input==="string"&&turn.receipt?.at<=at,"无有效外部来话");
  return Object.freeze({heard:true,canSeeSpeaker:false,canSharePlace:false,canExchangeObjects:false,canReceivePlayerImages:false});
}
export function fromFixture(b,f){
  const engine=b.town.restore(b.readManualSave(f.settled)),p=f.packet;
  const turn=b.interactionView(engine).turns[p.turnId];
  assert.equal(turn.input,p.originalSpeech);
  return {p,access:voiceAccess(turn,p.actorId,p.at)};
}
export function project({p,access}){
  assert.ok(access?.heard);
  // Legacy 「同处人物」 refers to an in-world active counterpart, not the external
  // source. Keep the actual NPC observation without assigning it to the voice.
  const {同处情况:near,...rest}=p.situation;
  const situation={...rest,...(near?{身旁谈话:near.replace(/^同处人物：/u,"")}:{}),
    声音:"听得见这道声音；"+[!access.canSeeSpeaker?"看不见对方本人或他手边的物品":null,
      !access.canSharePlace?"这道声音在小镇里没有可当面赴约、同行的身体":null,
      !access.canExchangeObjects?"不能和这道声音当面递接物品":null,
      !access.canReceivePlayerImages?"这个渠道不接收照片或画面":null].filter(Boolean).join("；")};
  const learned=[...p.learned,...(p.details??[]).map(x=>x.text),
    ...p.storeReceipts.filter(r=>r.place&&r.scheduledAt!==undefined).map(r=>"已约："+r.place+"，虚拟 "+stamp(r.scheduledAt)+"。")];
  return {...p,situation,learned,recent:[]};
}

export function knownHistory(p){
  return (p.recent??[]).filter(t=>!t.studyOnly).flatMap(t=>[
    ...(t.player&&t.player.heardAt<=p.at?[{id:t.turnId+"-player",role:"user",text:t.player.text,at:t.player.heardAt}]:[]),
    ...(t.mio&&!t.mio.studyOnly&&t.mio.deliveredAt<=p.at?
      [{id:t.turnId+"-mio",role:"assistant",text:t.mio.text,at:t.mio.deliveredAt}]:[])
  ]);
}
export function timeline(){
  const id=randomUUID(), utterances=[];
  let ended=false;
  return {
    id, get ended(){return ended;}, rows:()=>utterances.map(r=>({...r})),
    add(role,text,at){
      assert.ok(!ended&&["user","assistant"].includes(role)&&typeof text==="string"&&text.trim()&&Number.isFinite(at));
      assert.ok(!(utterances.at(-1)?.at>at),"时间倒流");
      utterances.push(Object.freeze({id:"hyp-"+id+"-"+(utterances.length+1),role,text,at}));
    },
    end(){ended=true;},
  };
}
export function historyMessages(rows,now){
  let previous;
  return rows.filter(r=>r.at<=now).flatMap(r=>{
    const at=stamp(r.at), day=Math.floor(now/86400000)-Math.floor(r.at/86400000);
    const when=day===0?"今天":day===1?"昨天":day===2?"前天":at.slice(0,10);
    const notes=previous===at?[]:[msg("developer",when+" "+at)];
    previous=at;
    return [...notes,msg(r.role,r.text)];
  });
}
const readable=x=>Object.entries(x??{}).map(([k,v])=>k+"："+(Array.isArray(v)?v.join("；"):v)).join("；");
function person(p){
  const c=p.persona;
  return [readable(c.identity),...c.knownHistory,...(c.selfKnownRelationships??[]),
    ...Object.values(c.tendencies).flatMap(rows=>rows.map(r=>[
      r.label+"："+r.description,...(r.manifestations??[]),...(r.conditions??[]),...(r.exceptions??[])
    ].join(" ")))].join("\n");
}
export function bodyFor(b,fixture,environment,config,lane){
  const p=project(fixture), prior=(lane?lane.rows():knownHistory(fixture.p)).slice(-12), last=historyMessages(prior,p.at);
  const common={model:config.model,reasoning:{effort:config.effort},store:false,max_output_tokens:4096};
  if(environment==="P"){
    const context=[readable(p.situation),p.reaction,...p.learned,readable(p.relations),
      ...p.recalled.map(r=>[r.displayAt,r.text].filter(Boolean).join(" ")),
      ...p.life.map(r=>r.when+" "+r.event),p.absence.sleep?"昨夜睡眠未确认":null,...p.absence.meals,
      p.disposition].filter(Boolean).join("\n");
    return {body:{...common,input:[msg("system","你是朝仓澪。只说你会说出口的话。\n\n"+person(p)),
      msg("developer",context),...last,msg("user",p.originalSpeech)]},p,prior};
  }
  assert.equal(environment,"G");
  // Keep the frozen B render and format. Only move the same original speech
  // and the same dated history out of its packed prompt into ordinary roles.
  const req=b.reference.request(b.freeRequest({...p,originalSpeech:null}));
  return {body:{...req,...common,input:[...req.input,...last,msg("user",p.originalSpeech)]},p,prior};
}
export function decode(b,environment,p,raw){
  if(environment==="P"){assert.ok(raw.trim(),"无正文");return {kind:"speech",text:raw};}
  const c=b.candidate(raw,"new",p);
  assert.ok(["speech","silence"].includes(c?.kind)&&!c.formatError,"B 表达结构无效");
  return c;
}
