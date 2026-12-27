import { diarySupplements } from "../interaction/mind/diary.ts";
import { heardDialogue } from "../interaction/recent-dialogue.ts";
import { attitudeChanges,usesMind } from "./attitude.ts";
import { endingHeading } from "./archive-presentation.ts";
import { playerReply } from "./offline-dialogue-copy.ts";
import { portraitNote } from "../content/town/portraits.ts";
import { playerMetric } from "./town-labels.ts";
import { DAY_MS } from "../core/clock.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { Json } from "../core/json.ts";
import type { ArchiveEntry, HistoryArchive } from "../core/world.ts";
import { COMMIT } from "../divine/protocol.ts";
import { storyView } from "../story/runtime.ts";
import { archiveFactTitle,eventReceipts } from "./town-evidence.ts";
import { interactionView } from "../interaction/state.ts";
import type { LifeConfig } from "../life/types.ts";
import { townEnding, townRules, townStats } from "../content/town/simulation.ts";
import { townLife } from "../content/town/life.ts";
import { archiveText } from "../storage/timeline.ts";

const portraitEvents:ReadonlySet<string>=new Set([portraitNote]);
const publicEvents = new Set(["life.action",COMMIT,"town.ending","story.fact"]);
const transparentEvents = new Set([...publicEvents,"life.resource","interaction.dependency",portraitNote]);
// Observable outcomes require the published fact, a real location and the protagonist's participation.
// A scheduled meeting or one participant finishing their part is insufficient.
const milestones:Record<string,string>={
  "teacher-listened":"澪和班主任谈完了最近的分组。","study-help":"澪和老师一起补了一次课。",
  "family-help":"澪打完了商量生活开支的电话。","budget-plan":"澪算完了下一周的伙食开支。",
  "shared-notes":"澪和同学交换了读书笔记。","friend-heard":"澪和千夏坐下来聊了一次。",
  "exam-finished":"澪完成了阶段测验。","book-gift":"同学把一本小说交给了澪。",
  "campus-incident":"班里再次分组时，澪落了单。",
};
const granted:Record<string,string> = {"chain.create":"登记了一次机会","chain.revise":"调整了已登记的机会","chain.cancel":"撤回了一次机会",
  place:"创建了地点",facility:"增设了设施",activity:"增设了活动",person:"安排了新人物",schedule:"调整了日程"};
const object = (p:Json|undefined):p is Record<string,Json> => p !== null && typeof p === "object" && !Array.isArray(p);

// Imported journals may contain older or unrecognised notes. Only registered, finite numeric fields enter a portrait.
function datedPortraits(at:number,data:Record<string,Json>,life:LifeConfig,mind:boolean):ArchiveEntry[] {
  if (data.version!==1 || !object(data.people)) return [];
  const rows:ArchiveEntry[]=[];
  for (const [id,p] of Object.entries(data.people)) {
    if (!Object.hasOwn(life.actors,id) || !object(p)) continue;
    const person=life.actors[id]!;
    const fields=(raw:Json|undefined,allowed:Record<string,unknown>,label:(key:string)=>string|undefined)=>
      object(raw)?Object.entries(raw).filter(([k,n])=>Object.hasOwn(allowed,k) && typeof n==="number" && Number.isFinite(n))
        .flatMap(([k,n])=>{const name=label(k);return name?[name+String(n)]:[];}).join("、"):"";
    const attrs=fields(p.attributes,person.attributes,playerMetric), mood=fields(p.immediate,person.mood.immediate,playerMetric);
    const lasting=fields(p.lasting,person.mood.lasting,playerMetric);
    const names=Object.fromEntries(Object.entries(life.actors).map(([key,actor])=>[key,actor.label]));
    const relations=fields(p.relations,names,k=>names[k]);
    if (!attrs || typeof p.trust!=="number" || typeof p.dependency!=="number") continue;
    rows.push({atMs:at,id:"life.portrait",kind:"note",visibility:"transparent",payload:person.label+" · "+attrs+
      "。此刻心情："+mood+"。长期心境："+lasting+"。对他人的关系："+relations+"。"+(mind?"":"对你的信任"+p.trust+"、依赖"+p.dependency+"。")});
  }
  return rows;
}

const archivePerson=(id:string,life:LifeConfig)=>id==="lead"?"澪":Object.hasOwn(life.actors,id)?life.actors[id]!.label:undefined;
const finite=(n:Json|undefined):n is number=>typeof n==="number"&&Number.isFinite(n);
const signed=(n:number)=>n>0?"+"+n:String(n);

function portraitRelationships(atMs:number,current:Record<string,Json>,previous:Record<string,Json>,life:LifeConfig):ArchiveEntry[] {
  if(current.version!==1||previous.version!==1||!object(current.people)||!object(previous.people)) return [];
  const rows:ArchiveEntry[]=[];
  for(const [actor,person] of Object.entries(current.people)){
    const name=archivePerson(actor,life),prior=previous.people[actor];
    if(!name||!object(person)||!object(prior)||!object(person.relations)||!object(prior.relations)) continue;
    for(const [peer,value] of Object.entries(person.relations)){
      const other=archivePerson(peer,life),old=prior.relations[peer];
      if(!other||peer===actor||!finite(value)||!finite(old)) continue;
      // Daily portraits are rounded to tenths already. Compare only the observed readings;
      // do not infer when a change happened, and do not re-publish trust/dependency settlements.
      const delta=(Math.round(value*10)-Math.round(old*10))/10;
      if(delta) rows.push({atMs,kind:"note",id:"life.change",visibility:"transparent",
        payload:archiveText(name+"对"+other+"的关系"+signed(delta)+"（与前次记录相比）")});
    }
  }
  return rows;
}

function powerWords(raw: Json, life: LifeConfig): string {
  if (!object(raw) || typeof raw.op !== "string") return "完成了一次干预";
  const place = typeof raw.place === "string" && life.places[raw.place]?.label;
  if (raw.op === "weather.override" && place) {
    if (raw.weather==="release") return "在"+place+"解除了人工天气";
    if (raw.weather==="rain" || raw.weather==="clear")
      return "把"+place+"的天气改为"+(raw.weather==="rain"?"阵雨":"晴天");
  }
  if (raw.op==="passage" && place && typeof raw.closed==="boolean" && finite(raw.durationMinutes))
    return (raw.closed?"临时关闭了":"临时开放了")+place+"（"+raw.durationMinutes+" 分钟）";
  if (raw.op === "gift" && typeof raw.actor === "string" && typeof raw.quantity==="number" && typeof raw.key==="string") {
    const person=life.actors[raw.actor]?.label ?? "当事人", currency=raw.key===life.economy?.currency;
    const unit=currency?"元":("份"+(life.economy?.items[raw.key]?.label??"物品"));
    return "为"+person+"增加了"+raw.quantity+unit;
  }
  return granted[raw.op] ?? "完成了一次干预";
}

// The log selection excludes model work, objective story payloads, private memories and the future event queue.
export function townChronicle(engine: SimulationEngine, definition: LifeConfig|(()=>LifeConfig)) {
  const from=townStats(engine).started,mind=usesMind(engine);
  let wordRevision=-1, wordVisibility=false, words:ArchiveEntry[]=[];
  function spokenAndWritten(life:LifeConfig, transparent:boolean) {
    if (wordRevision === engine.historySize && wordVisibility===transparent) return words;
    const s=interactionView(engine);
    const entries:ArchiveEntry[]=[];
    if(transparent&&mind)for(const change of attitudeChanges(engine))
      entries.push({atMs:change.atMs,kind:"note",id:"life.change",visibility:"transparent",payload:change.text});
    for (const t of Object.values(s.turns)) {
      if (t.actor!=="lead") continue;
      if (transparent && !mind && t.receipt && finite(t.receipt.trustChange) && t.receipt.trustChange!==0) {
        const delta=Number(t.receipt.trustChange.toPrecision(12));
        entries.push({atMs:t.receipt.at,kind:"note",id:"life.change",visibility:"transparent",payload:"澪对你的信任"+signed(delta)});
      }
      const heard=heardDialogue(t,engine.nowMs);
      if (heard && t.receipt) entries.push({atMs:t.receipt.at,kind:"note",id:"life.conversation",payload:"你说："+archiveText(heard)});
      if (t.reply) {
        const reply=playerReply(t.input,t.reply);
        entries.push({atMs:reply.at,kind:"note",id:"life.conversation",payload:reply.speaker+"说："+archiveText(reply.text)});
      }
    }
    const supplements=mind ? diarySupplements(engine) : undefined;
    for (const p of Object.values(s.pages)) if ((p.actor==="lead" || transparent) && p.result) {
      const other=p.actor!=="lead",added=other ? undefined : supplements?.get(p.day)?.text;
      entries.push({atMs:(p.day+1)*DAY_MS-1,kind:"note",id:"life.diary",...(other?{visibility:"transparent"}:{}),
        payload:(other?(life.actors[p.actor]?.label??"镇上的同学")+"的日记：" : "")+archiveText(added ? "【补写】"+added : p.result.diary)});
    }
    wordRevision=engine.historySize;wordVisibility=transparent;
    return words=entries;
  }
  function between(start: number, end: number, transparent=false): ArchiveEntry[] {
    const life=typeof definition==="function"?definition():definition;
    start=Math.max(start,from); end=Math.min(end,engine.nowMs);
    const entries:ArchiveEntry[]=[];
    let story:ReturnType<typeof storyView>|undefined;
    const lived=townStats(engine).storyEdition;
    let receipt:ReturnType<typeof eventReceipts>|undefined;
    const published=new Set<string>();
    // At most one virtual day of lookback for single-day readers. Older missing daily
    // notes are left missing instead of inventing a baseline or scanning the full log.
    const last=transparent&&start<=end ? engine.historyBetween(Math.max(from,start-DAY_MS),start-1,portraitEvents).at(-1) : undefined;
    let previous=last && last.kind==="note" && object(last.payload) ? {at:last.atMs,data:last.payload}:undefined;
    for (const e of engine.historyBetween(start,end,transparent ? transparentEvents : publicEvents)) {
      const p=e.payload;
      if (!object(p)) continue;
      const add=(id:string,text:string)=>entries.push({atMs:e.atMs,kind:"note",id,payload:archiveText(text)});
      if (e.id==="life.action" && e.kind==="note" && typeof p.actor==="string" && (p.actor==="lead" || transparent) && typeof p.action==="string" && typeof p.place==="string") {
        const place=life.places[p.place]?.label,action=life.actions[p.action]?.label;
        if (!place || !action) continue;
        const privateAction=life.actions[p.action]?.facility==="bath";
        if (privateAction && !transparent) continue;
        if (p.phase==="start" || p.phase==="resume") {
          const name=p.actor==="lead"?"澪":life.actors[p.actor]?.label;
          if (name) entries.push({atMs:e.atMs,id:"life.action",kind:"note",...(p.actor==="lead"&&!privateAction?{}:{visibility:"transparent"}),
            payload:archiveText(p.action===life.travelAction ? name+"从"+place+"出发了。" : name+"在"+place+(p.phase==="resume"?"继续":"开始")+action+"。")});
        }
      } else if (transparent && e.id===portraitNote && e.kind==="note") {
        entries.push(...datedPortraits(e.atMs,p,life,mind));
        if(previous && e.atMs-previous.at===DAY_MS) entries.push(...portraitRelationships(e.atMs,p,previous.data,life));
        previous={at:e.atMs,data:p};
      } else if (e.id==="story.fact") {
        receipt??=eventReceipts(story??=storyView(engine),end,lived);
        const item=receipt(e);
        if(!item?.fact.actors.includes("lead"))continue;
        const {fact:f,caption}=item;
        const label=caption&&!caption.quiet?caption.line:
          f.place&&Object.hasOwn(milestones,f.tag)?milestones[f.tag]:undefined;
        if (label) {
          add("life.experience",archiveFactTitle(f,label)!);
          published.add(f.id);
        }
      } else if (e.kind==="note" && transparent && e.id==="life.resource" && typeof p.actor==="string" &&
        typeof p.delta==="number" && typeof p.balance==="number" && typeof p.resource==="string") {
        const label=p.resource===life.economy?.currency?"现金（元）":life.economy?.items[p.resource]?.label;
        const name=life.actors[p.actor]?.label;
        if (label && name) entries.push({atMs:e.atMs,id:"life.change",kind:"note",visibility:"transparent",
          payload:archiveText(name+" · "+label+" "+(p.delta>0?"+":"")+p.delta+"，现有 "+p.balance)});
      } else if (e.kind==="note" && transparent && !mind && e.id==="interaction.dependency" && typeof p.actor==="string" && typeof p.change==="number") {
        const name=life.actors[p.actor]?.label;
        if (name) entries.push({atMs:e.atMs,id:"life.change",kind:"note",visibility:"transparent",
          payload:name+"对你的依赖"+(p.change>=0?"+":"")+p.change+"（"+(p.kind==="listened"?"心事得到倾听":"约好的支持已经发生")+"）"});
      } else if (e.id===COMMIT && e.kind==="behavior" && object(p.plan) && Array.isArray(p.plan.operations)) {
        for (const op of p.plan.operations) add("life.intervention",(p.source==="wish"?"你的神谕：":"你")+powerWords(op,life)+"。");
      } else if (e.id==="town.ending" && e.kind==="note" && (p.kind==="good" || p.kind==="bad")) {
        add("life.ending",endingHeading(p.kind));
      }
    }
    if (transparent) {
      const facts=story??storyView(engine);
      for (const f of facts.facts) {
        if (f.at<start || f.at>end || published.has(f.id)) continue;
        const label=archiveFactTitle(f);
        if (!label) continue;
        entries.push({atMs:f.at,id:"life.experience",kind:"note",visibility:"transparent",
          payload:archiveText(label)});
      }
    }
    for (const e of spokenAndWritten(life,transparent)) if (e.atMs>=start && e.atMs<=end) entries.push({...e});
    return entries.sort((a,b)=>a.atMs-b.atMs || Number(a.id==="life.ending")-Number(b.id==="life.ending"));
  }
  return {from,between};
}

export function townArchive(engine: SimulationEngine, life:LifeConfig=townLife(), transparent=false): HistoryArchive|null {
  const ending=townEnding(engine);
  if (!ending) return null;
  const reader=townChronicle(engine,life);
  return {ruleset:townRules,endedAtMs:ending.at,entries:reader.between(reader.from,ending.at,transparent)};
}
