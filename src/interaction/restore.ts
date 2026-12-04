import { isImpressionExchange } from "./memory.ts";
import { acceptsImpression, solelyPersonalPast } from "../model/self-impression.ts";
import { readScope, recordedHearing } from "../model/speech-scope.ts";
import { isClosedAnswer } from "../model/persona-expression.ts";
import { DAY_MS } from "../core/clock.ts";
import { identifier, integer, json, sameJson } from "../core/json.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact, LifeConfig } from "../life/types.ts";
import { diary, meanings, shortText, voice } from "../model/language.ts";
import { knownBy } from "../story/ledger.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { row } from "../story/schema.ts";
import { BEGIN, CALENDAR, PREPARE, STATE, WAKE, WORK } from "./state.ts";
import { playerChoice } from "./conversation.ts";
import type { Frame, InteractionState, InteractionOptions, Job } from "./types.ts";
import { allowedRefs } from "./work.ts";
import { evidence, validProfile } from "./context.ts";
import { confideTopic, dependencyEvent, initialDependency, isListeningReply, legacyChatTopic, shareTopic, supportedAction } from "./relationship.ts";
import { assertStoryFrames } from "./story-planner.ts";
import { evaluateHeard, experimentalAppraisal, heardImpact } from "./appraisal.ts";
import type { AppraisalSubject, HearingSource } from "./appraisal.ts";
import { subjectiveAppraisal } from "./subjective-appraisal.ts";
import { eligibleBeliefs, subjectiveTurn } from "./appraisal-offer.ts";
import { readSubjectiveHearing } from "../model/social-hearing.ts";
import { goalDefinition } from "../life/goals.ts";
import { canKeepSilent } from "./expression-context.ts";

// A v1 world contains no evidence of past reliance. Seed at import, retaining
// original receipts, pending expressions, frozen profiles, journals and clocks.
export function migrateInteractionSnapshot(snapshot: EngineSnapshot, life: LifeConfig, config: InteractionOptions): EngineSnapshot {
  const old = snapshot.world.attributes[STATE];
  if (!old || typeof old !== "object" || Array.isArray(old) || old.version !== 1) return snapshot;
  if (Object.hasOwn(old,"dependency") || snapshot.journal.some(h => h.kind === "note" && h.id === dependencyEvent))
    throw new Error("旧版交流存档含未登记的依赖值");
  const state = { ...old, version: 2, dependency: initialDependency(life,config) };
  return { ...snapshot, world: { ...snapshot.world, attributes: { ...snapshot.world.attributes, [STATE]: state } } };
}

export function assertInteractionRestore(snapshot: EngineSnapshot, s: InteractionState, life: LifeConfig, config: InteractionOptions) {
  const now = snapshot.world.nowMs;
  const fail = (reason: string): never => { throw new Error("交流存档无效：" + reason); };
  const check = (v: unknown, message: string) => { if (!v) fail(message); };
  const time = (at: number) => integer(at,"来源时刻",0,now);
  const actor = (id: string) => check(Object.hasOwn(life.actors,id), "未知角色");
  const ratio = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  const story = snapshot.world.attributes[STORY] as StoryState;
  const completed = new Map<string, {at: number; fact: Fact}>();
  const dependencyNotes = new Map<string,{at: number; payload: ReturnType<typeof row>}>();
  const inputs = new Map<string, {at: number; payload: ReturnType<typeof row>}>();
  for (const h of snapshot.journal) if (h.kind === "behavior" && h.id === BEGIN) {
    const payload = row(h.payload,"id actor input choice","交流原话");
    const id = identifier(payload.id);
    if (!inputs.has(id)) inputs.set(id,{at:h.atMs,payload});
  }
  for (const h of snapshot.journal) if (h.kind === "note") {
    if (h.id === "life.action") {
      const f = h.payload as Fact;
      if (f.phase === "complete") completed.set(f.actor + "/a-" + f.serial, {at:h.atMs,fact:f});
    } else if (h.id === dependencyEvent) {
      const payload = row(h.payload,"actor turn kind source change","依赖结算日志");
      const key = identifier(payload.turn)+"/"+identifier(payload.kind);
      check(!dependencyNotes.has(key),"依赖重复结算");
      dependencyNotes.set(key,{at:h.atMs,payload});
    }
  }
  const expressions = new Map<string, ReturnType<typeof row>>();
  const hearings = new Map<string, ReturnType<typeof row>>();
  const hearingSources = new Map<string, HearingSource>();
  const hearingClaims = new Map<string,number>();
  for (const h of snapshot.journal) {
    if (h.kind !== "behavior" || h.id !== WORK) continue;
    const work = h.payload;
    if (!work || typeof work !== "object" || Array.isArray(work) ||
        (work.task !== "understand" && work.task !== "express") || work.timeline !== s.timeline || typeof work.id !== "string") continue;
    if (work.op === "claim" && work.task === "understand" && typeof work.attempt === "number") {
      hearingClaims.set(work.id+"/"+(work.attempt+1),h.atMs);
    }
    if (work.op !== "result") continue;
    const job = s.jobs[work.id];
    if (!job || work.attempt !== job.attempt || job.task !== work.task) continue;
    const turn = s.turns[job.owner];
    const results = work.task === "express" ? expressions : hearings;
    if (h.atMs !== (work.task === "express" ? turn?.reply?.at ?? turn?.silence?.at : turn?.receipt?.at) || results.has(job.owner)) continue;
    const value = work.value;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      results.set(job.owner,value);
      if (config.appraisalRules && work.task === "understand" &&
          (work.mode === "mock" || work.mode === "model")) {
        const f = work.appraisalFallback;
        if (f === undefined) hearingSources.set(job.owner,work.mode === "model" ? "model" : "program");
        else if (!turn?.choice && work.mode === "mock" &&
            (f === "invalid" || f === "unavailable" || f === "timeout") && sameJson(value,{items:[]}))
          hearingSources.set(job.owner,f);
      }
    }
  }
  const required = new Set<string>();
  identifier(s.timeline); time(s.since);
  row(json(s),"version timeline since memories turns pages jobs lastInitiated intents trust dependency dayProfiles closedAt storyBriefs storyFrames","交流状态");
  const dep = row(s.dependency,Object.keys(life.actors).join(" "),"角色依赖");
  for (const id of Object.keys(life.actors)) {
    const n = dep[id];
    check(typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100,"角色依赖缺失或越界");
  }
  for (const id of Object.keys(life.actors)) {
    check(Array.isArray(s.memories[id]), "缺少角色记忆索引");
    const known = knownBy(story, id, now);
    for (const [index,m] of s.memories[id]!.entries()) {
      check(m.actor === id && m.timeline === s.timeline && m.ref === `m-${index}` &&
        ratio(m.importance) && ratio(m.strength), "记忆作用域或强度");
      time(m.at); shortText(m.text, 1800);
      if (m.lastRecall !== null) {
        check(time(m.lastRecall) >= m.at, "回忆时刻");
        check(!isImpressionExchange(s,m) || m.lastRecall < s.turns[m.original]!.reply!.at,
          "主观判断被用作后续召回");
      }
      if (m.source === "claim") {
        const k = known.find(x => x.id === m.original);
        if (!k || k.learnedAt !== m.at) fail("缺少角色实际收到的主张");
        const label = k!.channel === "told" ? life.actors[k!.from!]!.label + "转述" :
          ({ experienced:"亲历", witnessed:"目击", notified:"收到通知" } as const)[k!.channel];
        check(m.text === label + "：" + (config.claims[k!.tag] ?? k!.tag), "主张被替换");
      } else if (m.source === "activity") {
        const f = completed.get(id+"/"+m.original);
        check(f && f.at === m.at && Object.hasOwn(life.actions,f.fact.action) && m.text === "亲历：完成了" + life.actions[f.fact.action]!.label,
          "亲历行动没有已完成记录");
      } else if (m.source === "heard" || m.source === "reply") {
        const t = s.turns[m.original];
        check(t?.actor === id && (m.source === "heard" ? t.receipt?.at === m.at && m.text === "神明原话：" + t.input :
          !t.reply?.perspective && t.reply?.at === m.at && m.text === "我说：" + t.reply.text), "对话来源不匹配");
      } else if (m.source === "summary") {
        const [p,n] = m.original.split(".");
        const page = s.pages[p!], entry = page?.result?.summaries[Number(n)];
        check(page?.actor === id && entry && m.at >= (page.day+1)*DAY_MS && m.text === "当日日记派生摘要：" + entry.text, "摘要来源不匹配");
      } else fail("未知记忆来源");
    }
    check(new Set(s.memories[id]!.map(m => m.source + "/" + m.original)).size === s.memories[id]!.length, "记忆来源重复");
    check(s.memories[id]!.filter(m => m.source === "claim").length === known.length, "可知主张索引不完整");
  }
  for (const id of Object.keys(s.memories)) actor(id);
  const frame = (f: Frame, who: string, at: number, min: number) => {
    row(json(f), "profile recent evidence", "冻结上下文");
    check(validProfile(life,config,who,f.profile,at), "人物投影损坏");
    check(f.recent.length <= 2 && f.evidence.length <= 8, "上下文槽位超限");
    for (const e of f.evidence) {
      row(json(e),"ref text","证据片段");
      const m = s.memories[who]!.find(m => m.ref === e.ref);
      check(m && (!isImpressionExchange(s,m) || at < s.turns[m.original]!.reply!.at) &&
        m.at <= at && m.at >= min && evidence(m,Boolean(config.cards?.[who])).text === e.text, "证据跨日、跨角色或被替换");
    }
  };
  for (const [id,t] of Object.entries(s.turns)) {
    actor(t.actor); identifier(id); time(t.at);
    check(id === t.id && t.at >= s.since, "交流编号或起点");
    if (t.silence !== undefined) {
      row(json(t.silence),"at mode","沉默回执");
      check(t.frame && !t.reply && canKeepSilent(config,t,s,s.jobs["v-"+id]) && sameJson(expressions.get(id),{silence:true}) &&
        ["mock","model"].includes(t.silence.mode), "沉默来源或范围无效");
    }
    if (t.input !== null) {
      shortText(t.input,480);
      const original = inputs.get(id);
      check(original && original.at === t.at && original.payload.actor === t.actor && t.topic === "" &&
        shortText(original.payload.input,480) === t.input &&
        JSON.stringify(playerChoice(life,config,original.payload.choice,t.actor)) === JSON.stringify(t.choice), "交流输入或玩家授权与原记录不符");
      const j = s.jobs["u-" + id]; required.add("u-" + id);
      check(j?.owner === id && j?.actor === t.actor && j?.task === "understand" && (j.status === "done") === Boolean(t.receipt), "理解阶段损坏");
    } else check(id.startsWith("initiative-") && t.receipt === null && t.choice === null && t.frame &&
      [shareTopic,confideTopic,legacyChatTopic].includes(t.topic), "主动交流损坏");
    const isSubjective = Boolean(t.input && subjectiveTurn(config,t));
    const hearingJob = s.jobs["u-"+id];
    const offer = t.appraisalOffer, claimedAt = hearingClaims.get("u-"+id+"/"+hearingJob?.attempt);
    if (offer) {
      row(json(offer),"beliefs goals relation mood","本人认知候选");
      const validList = (menu: typeof offer.goals) => Array.isArray(menu) && new Set(menu.map(c=>c.id)).size===menu.length &&
        menu.every(c=>Boolean(row(json(c),"id label","本人候选项")));
      check(isSubjective && claimedAt!==undefined && claimedAt>=t.at && claimedAt<=(t.receipt?.at ?? now) &&
        ["戒备","相处过","信任"].includes(offer.relation) && ["紧绷","平静","放松"].includes(offer.mood) &&
        validList(offer.beliefs) && validList(offer.goals) && offer.goals.length<=7 &&
        offer.beliefs.every(c=>(config.appraisalBeliefs?.[t.actor]??[]).some(b=>c.id==="belief:"+b.id && c.label===b.label)),
        "认知候选不是本轮本人资料");
      for (const c of offer.goals) {
        const gid = c.id.slice(5);
        const chain = story.active[gid] ?? story.archive[gid];
        const last = story.archive[gid] && story.facts.find(f=>f.id===chain?.latest);
        check(c.id.startsWith("goal:") && chain && chain.origin<=claimedAt! && (!last || last.at>=claimedAt!) &&
          (config.cards?.[t.actor]?.goals.some(g=>g.id===gid && g.label===c.label) ||
            life.personal?.[t.actor]?.goals.some(g=>goalDefinition(t.actor,g.key)===chain.definition && g.label===c.label)),
          "目标不在本人候选范围");
      }
    } else check(!isSubjective || !hearingJob?.attempt,"理解已领取但缺少本人认知候选");
    if (t.listeningTo !== undefined) {
      const source = s.turns[t.listeningTo];
      check(t.input && !t.choice && isListeningReply(config,t.input) && source?.actor === t.actor && source.input === null &&
        source.topic === confideTopic && source.reply && !isClosedAnswer(source.reply.text) && source.reply.at <= t.at &&
        t.at - source.reply.at < config.replyWindowMin * MINUTE, "倾听没有对应的主动交流");
    }
    if (t.receipt) {
      const r = t.receipt;
      check(time(r.at) >= t.at && Number.isFinite(r.moodChange) && Number.isFinite(r.trustChange), "听取时间或结算损坏");
      if (r.dependencyChange !== undefined) {
        check(Number.isFinite(r.dependencyChange) && r.dependencyChange >= 0 && r.dependencyChange <= 100,"听取依赖结算越界");
        const key = id+"/listened", note = dependencyNotes.get(key);
        if (r.dependencyChange || note) {
          const index = s.memories[t.actor]!.findIndex(m => m.source === "heard" && m.original === id);
          const last = s.memories[t.actor]!.slice(0,index).filter(m => m.source === "heard" || m.source === "reply").at(-1);
          check(index >= 0 && t.listeningTo && last?.source === "reply" && last.original === t.listeningTo &&
            r.at - last.at < config.replyWindowMin * MINUTE && note?.at === r.at && note.payload.actor === t.actor &&
            note.payload.source === t.listeningTo && note.payload.change === r.dependencyChange, "依赖结算缺乏对应听取记录");
          dependencyNotes.delete(key);
        }
      }
      meanings({items:r.meanings}, t.input!);
      const recorded = hearings.get(id);
      const subjective = recorded?.scope !== undefined && offer ? readSubjectiveHearing(recorded,t.input!,offer,true) : undefined;
      const scoped = subjective ?? (recorded?.scope !== undefined ? recordedHearing(recorded,t.input!) : undefined);
      check(sameJson(r.scope,scoped?.scope),"意图分流与实际理解回执不符");
      if (config.appraisalRules) {
        const a = r.appraisal, source = hearingSources.get(id);
        const subject = a?.subject as AppraisalSubject | undefined;
        const rules = isSubjective ? subjectiveAppraisal : experimentalAppraisal;
        const ownGoals = isSubjective ? (offer?.goals ?? []).map(g=>g.id.slice(5)) :
          [...config.cards?.[t.actor]?.goals ?? [],...life.personal?.[t.actor]?.goals ?? []].map(g=>g.label);
        if (!a || a.rules!==rules || !subject || !source || !recorded ||
            ![subject.ease,subject.trust,subject.temperament,subject.autonomy].every(n=>ratio(n/100) && typeof n === "number") ||
            !Array.isArray(subject.goals) || subject.goals.length > 7 || !subject.goals.every(g=>ownGoals.includes(g)) ||
            !sameJson(r.meanings,scoped?.items ?? meanings(recorded,t.input!)))
          throw new Error("交流存档无效：事件评价缺少本人证据");
        if (a.rules === subjectiveAppraisal) {
          const beliefs = eligibleBeliefs(config,t.actor,subject.trust).filter(b=>offer?.beliefs.some(c=>c.id==="belief:"+b.id));
          check(sameJson(a.subject.beliefs,beliefs) && new Set(subject.goals).size===subject.goals.length,
            "评价的信念或目标不是本人有效候选");
        }
        const expected = evaluateHeard({event:id,actor:t.actor,timeline:s.timeline,at:r.at,original:t.input!,
          source,items:r.meanings,scope:r.scope,social:subjective?.social},
          a.subject,rules);
        const impact = heardImpact(expected,subject,config);
        check(sameJson(a,expected) && r.trustChange === impact.trust &&
          Math.abs(r.moodChange) <= Math.abs(impact.mood)+1e-9 && r.moodChange*impact.mood >= 0, "事件评价与结算不符");
      } else check(r.appraisal === undefined,"旧规则集不能载入试验评价");
      if (r.scope !== undefined) {
        check(config.cards?.[t.actor], "旧角色不能载入正式意图槽");
        readScope(r.scope, t.input!);
      }
      check(r.chain === null || Object.hasOwn(story.active,r.chain) || Object.hasOwn(story.archive,r.chain), "约定链已丢失");
    }
    if (t.completedSupport) {
      const result = t.completedSupport;
      row(json(result),"at actionRef dependencyChange","已完成帮助");
      const done = completed.get(t.actor+"/"+result.actionRef);
      const key = id+"/completed", note = dependencyNotes.get(key);
      check(time(result.at) >= (t.receipt?.at ?? Infinity) && done?.at === result.at && done.fact.origin === "offer-"+id &&
        done.fact.origin === t.receipt?.chain && done.fact.action === supportedAction(config,t) && note?.at === result.at &&
        note.payload.actor === t.actor && note.payload.source === result.actionRef && note.payload.change === result.dependencyChange &&
        Number.isFinite(result.dependencyChange) && result.dependencyChange >= 0 && result.dependencyChange <= 100,"帮助缺少已完成行动");
      dependencyNotes.delete(key);
    }
    if (t.frame) {
      const j = s.jobs["v-" + id]; required.add("v-" + id);
      check(j?.owner === id && j.actor === t.actor && j.task === "express" && (j.status === "done") === Boolean(t.reply || t.silence), "表达阶段损坏");
      frame(t.frame, t.actor, j!.created, 0);
      if (t.silence) check(time(t.silence.at)>=j!.created,"沉默时间损坏");
      for (const r of t.rolls) check(ratio(r.chance) && ratio(r.draw) && r.draw < 1 &&
        s.memories[t.actor]!.some(m => m.ref === r.ref && m.at <= j!.created &&
          (!isImpressionExchange(s,m) || j!.created < s.turns[m.original]!.reply!.at)), "召回检定损坏");
      check(t.frame.evidence.every(e => t.rolls.some(r => r.ref === e.ref && r.draw < r.chance)), "没有成功召回记录");
      for (const pair of t.frame.recent) {
        row(json(pair),"player reply","近期交流");
        check(Object.values(s.turns).some(old => old !== t && old.actor === t.actor &&
        old.reply && !old.reply.perspective && old.reply.at <= j!.created && pair.player === (old.input ?? "").slice(0,90) &&
        pair.reply === old.reply.text.slice(0,100)), "近期对话来源不匹配");
      }
      if (t.reply) {
        const archived = expressions.get(id);
        check(t.reply.perspective === archived?.perspective, "主观对白来源缺失");
        if (t.reply.perspective !== undefined) {
          check(t.reply.perspective === "self-impression" && config.cards?.[t.actor] &&
            !t.choice && !t.receipt?.chain && solelyPersonalPast(t.receipt?.scope) &&
            j!.refs.length === 0 && archived?.text === t.reply.text &&
            acceptsImpression(t.reply.text,t.input!), "主观对白超出当轮范围");
        }
        voice({text:t.reply.text,refs:t.reply.refs},j!.refs);
        check(time(t.reply.at) >= j!.created && ["mock","model"].includes(t.reply.mode), "送达时间或来源");
      }
    } else if (t.receipt) check(snapshot.world.events.some(e => e.id === PREPARE && e.payload === id && e.atMs === now), "已结算但缺少表达任务");
  }
  check(!dependencyNotes.size,"依赖结算日志缺少对应回执");
  for (const [id,p] of Object.entries(s.pages)) {
    actor(p.actor); integer(p.day,"日记日期");
    const end = (p.day+1)*DAY_MS, j = s.jobs[id]; required.add(id);
    check(id === `d-${p.actor}-${p.day}` && end <= now && end > s.since && j?.owner === id && j.task === "daily" &&
      j.created === end && j.actor === p.actor && (j.status === "done") === Boolean(p.result), "日记身份或截止日");
    if (p.goalMenu !== undefined) check(life.personal?.[p.actor] && sameJson(p.goalMenu,
      life.personal[p.actor]!.goals.map(({key,label}) => ({key,label}))), "日记目标菜单越过本人范围");
    frame(p.frame,p.actor,end-1,Math.max(p.day*DAY_MS,s.since));
    check(p.frame.recent.length === 0, "日记不应包含未冻结对话");
    if (p.result) {
      diary({diary:p.result.diary,refs:p.result.refs,summaries:p.result.summaries},j!.refs);
      check(["mock","model"].includes(p.result.mode), "日记来源");
    }
  }
  for (const report of story.reports.filter(r => (r.day+1)*DAY_MS > s.since)) {
    for (const who of Object.keys(life.actors)) check(s.pages[`d-${who}-${report.day}`], "已结日遗漏日记任务");
    if (config.storyPlanner || Object.keys(config.stories).length || Object.keys(config.activities).length) {
      const id = `s-${report.day}`;
      required.add(id);
      check(JSON.stringify(s.storyBriefs[id]) === JSON.stringify(report.world.map(p=>story.facts[Number(p.anchor.slice(2))]!.tag)),
        "候选故事材料与当日日结不符");
    }
  }
  if (s.storyFrames) assertStoryFrames(s,story,config.storyPlanner);
  check(Object.keys(s.jobs).length === required.size, "任务清单不完整");
  for (const [id,j] of Object.entries(s.jobs)) {
    check(id === j.id && required.has(id), "任务无来源");
    integer(j.attempt,"代次"); time(j.created);
    check(["ready","running","waiting","failed","done","expired"].includes(j.status) &&
      (j.until === null || Number.isSafeInteger(j.until) && j.until > j.created) &&
      (!["running","done","failed"].includes(j.status) || j.attempt > 0) && j.refs.every(r => allowedRefs(s,j).includes(r)), "任务阶段或证据索引");
    if (id.startsWith("s-")) check(j.task === "story" && id === "s-" + j.owner && j.actor === null &&
      j.created === (Number(j.owner)+1)*DAY_MS && j.until === j.created+DAY_MS, "故事日结关联");
    if (j.status === "waiting") check(snapshot.world.events.filter(e => e.id === WAKE && e.payload === j.owner).length === 1, "等待交流缺少唤醒");
  }
  for (const e of snapshot.world.events.filter(e => e.id === WAKE)) {
    const j: Job | undefined = s.jobs["u-" + String(e.payload)];
    check(j && (j.status === "waiting" || j.status === "expired"), "孤立交流唤醒");
  }
  for (const [id,value] of Object.entries(s.trust)) { actor(id); check(Number.isFinite(value) && value >= 0 && value <= 100,"信任越界"); }
  for (const [id,at] of Object.entries(s.lastInitiated)) { actor(id); time(at); }
  if (s.closedAt !== null) {
    check(time(s.closedAt) % DAY_MS === DAY_MS-1, "日终快照时刻");
    for (const who of Object.keys(life.actors)) check(validProfile(life,config,who,s.dayProfiles[who]!,s.closedAt),"日终快照损坏");
  }
  for (const [id,intent] of Object.entries(s.intents)) { actor(id); time(intent.at); shortText(intent.topic,160); }
  const timers = snapshot.world.events.filter(e => e.id === CALENDAR);
  check(timers.length === 2 && timers.some(e => e.payload === "cutoff" && e.atMs % DAY_MS === DAY_MS-1) &&
    timers.some(e => e.payload === "initiative" && e.atMs % DAY_MS === config.initiativeMinute*MINUTE), "逐日计时器损坏");
}
