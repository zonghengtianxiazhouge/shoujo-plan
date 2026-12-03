import { DAY_MS } from "../core/clock.ts";
import { townRestTime } from "../content/town/life.ts";
import { MINUTE } from "../life/types.ts";
import type { Json } from "../core/json.ts";
import type { Fact } from "../life/types.ts";
import type { ExpressionCompiler } from "../adapters/interaction-runner.ts";
import { initiativeRefs } from "../interaction/expression-context.ts";
import type { Turn } from "../interaction/types.ts";
import type { ModelInput } from "./language.ts";
import { fitRequest } from "./tasks.ts";

// The styles are experimental projections of the approved Mio dossier, not
// additional canon. None of these illustrative situations are world memories.
export const trials = ["B","C","D","E","F","X"] as const;
export type NaturalVoiceTrial = typeof trials[number];
const shortCard="朝仓澪，高二。温柔、好奇，有自己的判断。习惯省着用、能自己做便自己做。平时话简短；亲近时有兴致也会拿人打趣。不必每句都显出性格。";
const storyCard="澪待人并不冷，只是不习惯把自己的难处先交给别人。她想过好自己的日子，也想有人听她把话说完。这两件事不冲突。她可以接受好意，也可以暂时留一点距离。有兴致就聊两句，偶尔会对熟人使一点小坏；没话可说，一声「嗯」也够了。";
const staticExamples=[
  {scene:"觉得对方承诺太早",dialogue:"你先别说得那么早。"},
  {scene:"手头留钱，这次暂时不买书",dialogue:"下个月再买吧。反正它又不会跑掉。"},
];
const dynamic=(arm:NaturalVoiceTrial)=>arm==="C"||arm==="D"||arm==="F"||arm==="X";
const documentary=(kind:string)=>["eat-home","eat-lunch","eat-bento"].includes(kind);
const actionNotes=new Set(["life.action"]);
const mealNames={早:"早饭",午:"午饭",晚:"晚饭"} as const;
type MealName=keyof typeof mealNames;
type LifeDetail = {kind:"meal"|"sleep"; at:number; began?:number; meal?:MealName; recalled:boolean; label:string};
const label:Record<string,string>={"eat-home":"吃了自己做的饭","eat-lunch":"在食堂吃了午餐","eat-bento":"吃了便利店便当",sleep:"结束了一段睡眠"};

function selected(parts:string[],whole:string){
  return [...new Set(parts)].sort((a,b)=>whole.indexOf(a)-whole.indexOf(b)).join("\n");
}
function explicitDate(at:number){return new Date(at).toISOString().slice(0,16).replace("T"," ");}
function relative(at:number,now:number) {
  const ago=Math.floor(now/DAY_MS)-Math.floor(at/DAY_MS);
  return ago===0?"今天":ago===1?"昨天":explicitDate(at).slice(0,10);
}

function namedMeals(clause:string) {
  return [...new Set(Array.from(clause.matchAll(/([早午晚])[饭餐]/gu),m=>m[1] as MealName))];
}
const previousDay=(clause:string)=>/昨晚|昨天|昨夜/u.test(clause);

// Topic match is deliberately narrow. Social intent stays in the existing
// hearing and appraisal owner; a word about eating is not a social judgment.
function routine(clause:string):"meal"|"sleep"|undefined {
  if (/前天|上周|上个月|那年|以前|谁|见过|遇到|听说|说过/u.test(clause)) return;
  if (namedMeals(clause).length||/吃饭|吃没吃|吃过饭|吃了没/u.test(clause)) return "meal";
  if (/睡得|睡着|睡过|几点睡|没睡|睡了多久|昨晚睡/u.test(clause)) return "sleep";
}
function isHabit(clause:string) {
  return /平时|平常|通常|一般/u.test(clause) && /看|读/u.test(clause) && /小说|什么书|啥书/u.test(clause) &&
    !/那天|那本|上次|听说|前天|去年|跟我说过|记得|有一次|读完/u.test(clause);
}
function lastNight(clause:string) { return routine(clause)==="sleep" && /昨晚|昨天晚上|昨夜/u.test(clause); }

function routineDetails(clause:string, rows:readonly LifeDetail[], now:number) {
  const kind=routine(clause);
  if(!kind)return [];
  const midnight=Math.floor(now/DAY_MS)*DAY_MS;
  const dusk=midnight-DAY_MS+townRestTime.nightStartMinute*MINUTE, dawn=midnight+townRestTime.dayStartMinute*MINUTE;
  const overnight=lastNight(clause);
  const matches=rows.filter(r=>r.kind===kind&&(overnight ?
    r.began!==undefined && r.began<dawn && r.at>dusk && (r.began>=dusk || r.at>midnight) :
    previousDay(clause) ? r.recalled && r.at>=midnight-DAY_MS && r.at<midnight : r.at>=midnight));
  const named=kind==="meal"?namedMeals(clause):[];
  if(named.length)return named.flatMap(meal=>matches.filter(r=>r.meal===meal).slice(-1));
  return matches.slice(-1);
}

// Only a recent, direct endpoint of this speaker's own action is self-state.
// The start of a sleep span is used solely to disambiguate the endpoint's
// night. No observations during sleep are exposed. Older general recollection
// still requires a memory already admitted to the frozen speaker packet.
function ownRoutines(context:Parameters<ExpressionCompiler>[1],turn:Turn,data:ModelInput["data"]):LifeDetail[] {
  const {engine,state,job}=context, now=job.created;
  const refs=new Set((data.evidence as {ref:string}[]).map(e=>e.ref));
  const recalled=new Set(state.memories[turn.actor]!.filter(m=>m.actor===turn.actor&&m.timeline===state.timeline&&
    m.source==="activity"&&refs.has(m.ref)&&m.at<now).map(m=>m.original));
  const asleep=new Map<number,number>();
  return engine.historyBetween(Math.max(state.since,now-2*DAY_MS),now-1,actionNotes).flatMap<LifeDetail>(e=>{
    if(e.kind!=="note")return [];
    const f=e.payload as Fact;
    if(f.actor!==turn.actor)return [];
    if(f.action==="sleep"){
      if(f.phase==="start"||f.phase==="resume")asleep.set(f.serial,e.atMs);
      else if(f.phase!=="progress"){
        const began=asleep.get(f.serial);
        asleep.delete(f.serial);
        if(f.phase==="complete"&&began!==undefined)return [{kind:"sleep",at:e.atMs,began,recalled:false,label:label.sleep!}];
      }
    }
    if(f.phase!=="complete"||!documentary(f.action))return [];
    // Only the authored school-lunch action names a meal. Eating something
    // cooked at home or bought to go does not record breakfast or dinner.
    return [{kind:"meal",at:e.atMs,...(f.action==="eat-lunch"?{meal:"午"}:{}),
      recalled:recalled.has("a-"+f.serial),label:label[f.action]!}];
  });
}

export function projectNaturalVoice(input:ModelInput, turn:Turn, context:Parameters<ExpressionCompiler>[1],arm:NaturalVoiceTrial) {
  const {state,job}=context, now=job.created;
  const data={...input.data};
  const original=turn.input??"";
  if(turn.input===null&&!data.r2Initiative) {
    // Static cards still need the same opening provenance as dynamic cards.
    // The scheduler's reason to open is not a remembered fact.
    const refs=initiativeRefs(state,turn,now);
    delete data.topic;
    data.evidence=(data.evidence as {ref:string;text:string}[]).filter(e=>refs.includes(e.ref));
    data.r2Context=2;
    data.r2Initiative={refs,silence:false};
  }
  const scoped=turn.receipt?.scope;
  const past=scoped==="past"?[original]:typeof scoped==="object"?(scoped.past??[]):[];
  const personal=typeof scoped==="object"?scoped.personal:scoped==="past"?[]:[typeof data.input==="string"?data.input:""];
  const eligible=data.outside!==true&&!turn.choice&&!turn.receipt?.chain;
  const topics=eligible?[...personal,...past].flatMap(s=>s.split(/[。！!？?；;\n]/u)).filter(s=>routine(s)):[];
  const rows=topics.length ? ownRoutines(context,turn,data) : [];
  const selectedRoutines=topics.map(clause=>({clause,details:routineDetails(clause,rows,now)}));
  const found=[...new Map(selectedRoutines.flatMap(s=>s.details).map(r=>[r.kind+":"+r.at+":"+r.label,r])).values()];
  if(found.length) data.recentLife=found.map(r=>({when:relative(r.at,now)+" "+explicitDate(r.at).slice(-5),event:r.label}));
  if(selectedRoutines.some(s=>lastNight(s.clause)&&!s.details.length))data.nightSleepUnknown=true;
  const unknownMeals=new Set(selectedRoutines.flatMap(({clause,details})=>namedMeals(clause)
    .filter(meal=>!details.some(r=>r.meal===meal)).map(meal=>(previousDay(clause)?"昨天":"今天")+mealNames[meal])));
  if(unknownMeals.size) data.mealUnconfirmed=[...unknownMeals];
  const authorizedPast=eligible?past.filter(clause=>isHabit(clause)||routineDetails(clause,rows,now).length>0):[];
  if(authorizedPast.length){
    // Only recover the authorized clauses. Do not bring along a second,
    // unrelated purported memory merely because these facts exist.
    data.input=selected([...personal,...authorizedPast].filter(Boolean),original);
    delete data.personalRemainder;
    delete data.mayKeepSilent;
  }
  if(Array.isArray(data.recent)) {
    const history=Object.values(state.turns).filter(t=>t.actor===turn.actor&&t.id!==turn.id&&t.reply&&!t.reply.perspective&&t.reply.at<now);
    data.recent=data.recent.map(raw=>{
      const pair=raw as {player:string;reply:string};
      const candidates=history.filter(t=>t.reply!.text.slice(0,100)===pair.reply&&
        (pair.player==="" ? t.input===null : (t.input??"").includes(pair.player)));
      if(candidates.length!==1)return pair;
      const t=candidates[0]!;
      return {...pair,when:relative(t.receipt?.at??t.reply!.at,now)};
    });
  }

  const inherited=data.fictionalExamples;
  delete data.corePersona; delete data.personalBeliefs; delete data.fictionalExamples;
  const tendencies=(data.profile as Json[]).slice(1,5) as string[];
  const profile=[...data.profile as Json[]];
  // Leave the old decoder's marker and current-state slots in place, but
  // don't pay for repeated definitions of the same active tendencies.
  for(const i of [1,2,3,4,6,11,12,13,14,15,16]) profile[i]="";
  data.profile=profile;
  if(dynamic(arm)) {
    const topic=String(data.input??"");
    const interest=/(?:小说|画画|速写|看书|啥书|布丁|散步)/u.test(topic);
    const group=interest?tendencies[0]:/(?:花钱|买|省|生活费)/u.test(topic)?tendencies[1]:undefined;
    if(group) data.tendency=group.split("；").slice(0,2).join("；").replace(/（[^）]*）/gu,"");
  }
  if(eligible&&!past.length && turn.input!==null) {
    if(arm==="E")data.fictionalExamples=staticExamples;
    else if(arm!=="X"&&dynamic(arm)&&inherited)data.fictionalExamples=inherited;
  }
  if(arm!=="D"){
    delete data.expressionIntent; delete data.appraisalCue; delete data.mayKeepSilent;
  } else {
    delete data.expressionIntent;
    // One optional sign, not a checklist. A relaxed/neutral turn can just
    // be spoken, without program-assigned motives.
    if(typeof data.appraisalCue==="string"&&data.appraisalCue.length>0)
      data.reaction=data.appraisalCue.replace(/；.*$/u,"");
    delete data.appraisalCue;
  }
  return data;
}

export function naturalVoice(arm:NaturalVoiceTrial):ExpressionCompiler {
  const style=arm==="E"||arm==="F" ? storyCard : shortCard;
  return (input,context)=>{
    const turn=context.state.turns[context.job.owner]!;
    const data=projectNaturalVoice(input,turn,context,arm);
    return fitRequest(context.model,{task:"express",data},(final,old)=>{
      const mealLimit=final.mealUnconfirmed?" mealUnconfirmed 中列出的餐别没有可用证据，只能说不确定，不能断定没吃；不能拿另一餐、吃饭时间、地点或食物来补。":"";
      if(final.unconfirmedPast===true)return old+mealLimit;
      return style+"\n" +
        '只交付 JSON：{"say":"本人对白","refs":[]}；无从确认可用 {"unknown":true}，不想谈用 {"decline":"private"}，代办用 {"decline":"pass"}。' +
        (final.mayKeepSilent===true?'没话想说也可用 {"silence":true}。':"") +
        "\n可以同意、不同意、认真听、玩笑或结束，不用礼貌补偿，不替对方分析或总结。只据当前状态、实际获知和回执；说法不是客观事实，不能虚构过去或声称事已办成。仅 evidence 可引用。正在做不等于做完。" +
        (final.recentLife?" recentLife 是已发生的生活记录，没有录下的睡眠感受、饭菜或数量不要补。":"") +
        mealLimit +
        (final.nightSleepUnknown?" 昨晚的睡眠没有可靠记录；不能用白天补觉或现在的精神状态回答昨晚。":"") +
        (Array.isArray(final.recent)&&final.recent.length?" recent 是先前的原话；有 when 按所标日子，没日期就不猜。":"") +
        (final.fictionalExamples?" fictionalExamples 只举口吻，不是往事，不照抄。":"") +
        (Object.hasOwn(final,"initiativeBasis")?" 主动开口时有证据才聊那件事；否则可聊自己的此刻，不必抛问题求对方开场。":"") +
        (final.reaction?" reaction 只是此刻一点感受，不必说出来，更不决定答应还是拒绝。":"");
    });
  };
}
