import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const hash = value => createHash("sha256").update(typeof value==="string"?value:JSON.stringify(value)).digest("hex");
const fields = {5:"体力",6:"身体舒适",7:"此刻心情",8:"对这个声音的态度",9:"所在地点",10:"正在做的事",
  11:"饱腹和补水",12:"周围状况",13:"近期心情",14:"长期压力",15:"个人目标",16:"同处情况",18:"虚拟时间"};
const ordinary = "已听到这句话。";
export const revision = "r25-shadow-v1";

export function recentSpeech(state, turn, at) {
  const turns = Object.values(state.turns);
  return turns.slice(0,turns.indexOf(turn)).filter(t=>t.actor===turn.actor &&
    (!t.receipt?.appraisal || ["program","model"].includes(t.receipt.appraisal.source)) &&
    (t.receipt?.at<=at || t.reply?.at<=at || t.silence?.at<=at)).slice(-6).flatMap(t=>{
    const heard = t.input!==null && t.receipt?.at<=at;
    const replied = t.reply?.at<=at;
    if (!heard&&!replied) return [];
    return [{turnId:t.id,initiator:t.input===null?"澪":"玩家",
      player:heard?{text:t.input,heardAt:t.receipt.at}:null,
      mio:replied?{text:t.reply.text,deliveredAt:t.reply.at,subjective:t.reply.perspective==="self-impression"}:null}];
  });
}

export function buildKnowledge({req,state,job,version,receipts=[],memoryBasis={},lifeBasis=[]}) {
  const d=req.data,t=state.turns[job.owner], at=job.created;
  assert.equal(t.input,d.originalSpeech);
  assert.equal(d.profile.length,19);
  const situation=Object.fromEntries(Object.entries(fields).filter(([i])=>d.profile[i] && d.profile[i]!=="同处人物：")
    .map(([i,name])=>[name,d.profile[i]]));
  const recent=recentSpeech(state,t,at);
  // May only use the already recalled, actor-scoped evidence. A quote retains its source,
  // including when supplied via a recalled diary. No second search or RNG draw.
  const memories=new Map((state.memories[t.actor]??[]).map(m=>[m.ref,m]));
  const recalled=d.evidence.map(e=>{
    const m=memories.get(e.ref);
    assert.ok(m?.actor===t.actor && m.timeline===state.timeline && m.at<=at,"越界的召回证据");
    const utterance=m.source==="heard"||m.source==="reply";
    const original=state.turns[m.original];
    const text=m.source==="heard" && original?.actor===t.actor && original.receipt?.at===m.at ?
      "来话（是对方的说法）："+original.input :
      m.source==="reply" && original?.actor===t.actor && original.reply?.at===m.at ?
      "我当时说过（不代表事实已证实）："+original.reply.text : e.text.replace(/^\d{4}-\d\d-\d\d \d\d:\d\d /u,"");
    return {id:e.ref,subject:t.actor,at:memoryBasis[e.ref]?.at??(utterance?m.at:null),knownAt:m.at,source:m.source,original:m.original,
      use:utterance?"quote":m.source==="summary"?"attributed-derivation":m.source==="claim"&&memoryBasis[e.ref]?.reported?"attributed-report":"known",
      displayAt:e.text.startsWith(new Date(m.at).toISOString().slice(0,16).replace("T"," ")) ?
        e.text.slice(0,16):null,text};
  });
  const life=(d.recentLife??[]).map((entry,i)=>({...entry,...lifeBasis[i]}));
  const packet={schema:revision,timelineId:state.timeline,actorId:t.actor,turnId:t.id,at,personaVersion:version,
    persona:d.personaV2,situation,reaction:d.appraisalCue??null,learned:d.learnedPractice??[],relations:d.currentNpcRelations??{},
    originalSpeech:t.input,heardAt:t.receipt?.at??null,recent,recalled,life,
    absence:{sleep:d.nightSleepUnknown===true,meals:d.mealUnconfirmed??[]},
    disposition:d.receipt===ordinary?null:d.receipt,storeReceipts:receipts,mayKeepSilent:d.mayKeepSilent===true};
  return {...packet,packetHash:hash(packet)};
}

function historyDisplay(turn,at) {
  const epoch=turn.player?.heardAt??turn.mio.deliveredAt, iso=new Date(epoch).toISOString();
  const days=Math.floor(at/86_400_000)-Math.floor(epoch/86_400_000);
  return {player:turn.player?.text??"",reply:turn.mio?.text??"",when:days===0?"今天":days===1?"昨天":iso.slice(0,10),
    heardAt:iso,source:turn.initiator==="玩家"?"玩家原话，不代表已证实":"澪发起",
    ...(turn.mio?.subjective?{subjective:true}:{})};
}
const dated = e => (e.displayAt?e.displayAt+" ":"")+e.text;

// Reconstruct the actual old data slots from the new material, excluding only the
// listed protocol/control fields. Failure disqualifies a family before sampling.
export function checkPair(legacy,p) {
  const d=JSON.parse(legacy.prompt);
  assert.deepEqual(d,legacy.data);
  const sideOnly=new Set(["input","speechScope","expressionRevision","speakerKnowledge","topic","outside","pastOnly",
    "pendingPast","unconfirmedPast","pastBasis","r2Context","initiativeBasis","mayKeepSilent"]);
  const expected={profile:d.profile.map((v,i)=>fields[i]?p.situation[fields[i]]??(i===16&&v==="同处人物："?"同处人物：":""):v),
    originalSpeech:p.originalSpeech,recent:p.recent.map(t=>historyDisplay(t,p.at)),
    evidence:p.recalled.map(e=>({ref:e.id,text:dated(e)})),
    personaV2:p.persona,currentNpcRelations:p.relations,receipt:p.disposition??ordinary};
  assert.ok(d.profile.slice(0,5).every(v=>v==="") && d.profile[17]==="人物投影 v1","新材料没有映射旧卡槽位");
  if(p.reaction!==null) expected.appraisalCue=p.reaction;
  if(p.learned.length)expected.learnedPractice=p.learned;
  if(p.life.length)expected.recentLife=p.life.map(({when,event})=>({when,event}));
  if(p.absence.sleep)expected.nightSleepUnknown=true;
  if(p.absence.meals.length)expected.mealUnconfirmed=p.absence.meals;
  assert.equal(d.mayKeepSilent===true,p.mayKeepSilent);
  assert.deepEqual(Object.fromEntries(Object.entries(d).filter(([k])=>!sideOnly.has(k))),expected);
  // The viewer can recheck all fact-bearing slots separately.
  return {visibleFactsDigest:hash([p.situation,p.reaction,p.learned,p.relations,p.recalled,p.life,p.absence]),
    personaDigest:hash(p.persona),receiptDigest:hash([p.disposition,p.storeReceipts]),historyDigest:hash(p.recent),
    excludedFields:[...sideOnly].filter(k=>Object.hasOwn(d,k))};
}

export function actorRequest(p) {
  const person=p.persona;
  const history=p.recent.map(t=>{
    const h=historyDisplay(t,p.at);
    return [`[${h.heardAt}，${h.when}，${t.initiator}发起]`,
      ...(t.player?["对方原话："+JSON.stringify(h.player)]:[]),
      ...(t.mio?[(h.subjective?"你当时的主观说法：":"你的原话：")+JSON.stringify(h.reply)]:[])].join("\n");
  });
  const section=(title,lines)=>lines?.length?`【${title}】\n${lines.join("\n")}`:null;
  const prompt=[
    section("你自己", [JSON.stringify(person.identity),...person.knownHistory,...(person.selfKnownRelationships??[])]),
    section("一直以来的习惯、倾向和在意的事",Object.entries(person.tendencies).map(([k,v])=>k+"："+JSON.stringify(v))),
    section("眼下",Object.entries(p.situation).map(([k,v])=>k+"："+v).concat(p.reaction?[p.reaction]:[])),
    section("近来养成的习惯",p.learned),
    section("你对认识的人目前的关系（同一世界分档前数值）",Object.entries(p.relations).map(([k,v])=>k+"："+v)),
    section("此刻想得起来的材料，保留原出处",p.recalled.map(dated)),
    section("亲自做过的事",p.life.map(x=>x.when+" "+x.event)),
    section("没有确认的经历",[...(p.absence.sleep?["昨夜睡眠未确认"]:[]),...p.absence.meals]),
    section("已实际处理的结果",p.disposition?[p.disposition]:[]),
    section("刚才的往来（说过不等于发生）",history),
    section("现在听到的原话",p.originalSpeech===null?[]:[JSON.stringify(p.originalSpeech)]),
  ].filter(Boolean).join("\n\n");
  const system="你是朝仓澪。听到这句话，你现在想怎么回？实际的事情凭你知道的说，别人的话保留原意。"+
    ' 只返回 JSON {"text":"你的中文对白"}。'+(p.mayKeepSilent?' 这次可主动不答，也可只返回 {"silence":true}。':"");
  return {system,prompt,responseFormat:{type:"json_object"}};
}

export function actorDecode(raw,p) {
  const value=JSON.parse(raw);
  if(value && Object.keys(value).length===1){
    if(typeof value.text==="string" && value.text.trim())return {kind:"speech",text:value.text};
    if(value.silence===true && p.mayKeepSilent)return {kind:"silence"};
  }
  throw Error("自由对白协议无效，或本轮不允许沉默");
}

// Shadow output does not become a Turn.reply. Absence of legacy tags grants no qualification.
export const shadowEligibility = Object.freeze({delivered:false,worldFact:false,confiding:false,
  memory:false,diary:false,evolution:false,reason:"shadow_not_delivered"});
