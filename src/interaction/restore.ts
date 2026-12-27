import { KEEP_MEMO,NOTE as mindNote,type Entry as MindEntry } from "./mind/types.ts";
import { isImpressionExchange } from "./memory.ts";
import { acceptsImpression, solelyPersonalPast } from "../model/self-impression.ts";
import { outsideConversationNotice,readScope,recordedHearing } from "../model/speech-scope.ts";
import { voiceReceipt } from "../model/voice-hearing.ts";
import { checkAssociation } from "./voice-association.ts";
import { isClosedAnswer } from "../model/persona-expression.ts";
import { readProgramVoice } from "../model/program-voice.ts";
import { recordedProgramSituation } from "./program-voice.ts";
import { DAY_MS } from "../core/clock.ts";
import { identifier, integer, json, materialFingerprint, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact, LifeConfig } from "../life/types.ts";
import { diary, meanings, shortText, voice } from "../model/language.ts";
import { RestoreJournal } from "../core/restore-journal.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { row } from "../story/schema.ts";
import { BEGIN, CALENDAR, PREPARE, WAKE, WORK } from "./state.ts";
import { prepareTarget } from "./semantic-recall.ts";
import { matchesMessages, playerChoice } from "./conversation.ts";
import { revisions,submitted } from "./delivery.ts";
import type { Frame, InteractionState, InteractionOptions, Job } from "./types.ts";
import { allowedRefs } from "./work.ts";
import { encounter, encounterNote, parseReaction, voiceTopic, voiceView } from "./voice-book.ts";
import { reviewForDay, settleReview, type ReviewOutcome } from "./voice-review.ts";
import { checkOwnTime } from "./voice-plans.ts";
import { hands, throwNote } from "./voice-scenes.ts";
import { evidence, validProfile } from "./context.ts";
import { confideTopic, dependencyEvent, isListeningReply, listeningSource, shareTopic, supportedAction } from "./relationship.ts";
import { assertStoryFrames } from "./story-planner.ts";
import { evaluateHeard, experimentalAppraisal, heardImpact } from "./appraisal.ts";
import type { AppraisalSubject, HearingSource } from "./appraisal.ts";
import { canKeepSilent } from "./expression-context.ts";
import { dossierBindingNote, validDossier } from "./actor-dossier.ts";
import { assertAssessmentNotes } from "./lived-appraisal.ts";
import { hearingBindNote, usesBoundedHearing, validHearingSubject } from "./hearing-frame.ts";
import { readSubjectiveHearing } from "../model/social-hearing.ts";
import { evaluateSubjective, subjectiveAppraisal, subjectiveImpact } from "./subjective-appraisal.ts";
import { DELIVER_INTENTION } from "./intention.ts";
import { claimLabel } from "./appointment-notice.ts";
import { recallFrameEvidence,restoreRecollections } from "./recollection-restore.ts";
import { recallBranchInput } from "./recollection.ts";
import { verifyMemoryRevisions } from "./memory-revisions.ts";
import { appointmentMemoryEvidence,authorizedSources,sourceNotes } from "./memory-sources.ts";
import type { MemoryScope } from "./memory-sources.ts";
import { currentPersonaRevision,evolutionNote } from "./evolution-ledger.ts";
import type { EvolutionDecision } from "./evolution-ledger.ts";
import { reflectionChoice,reflectionJobId,reflectionNote,reflectionOptions } from "./reflection.ts";
import { assertPlanExecution,planChoice,planDue,planOfferNote,planResultNote } from "../r3/local-plan.ts";
import { protectedObservation } from "./private-dialogue.ts";

export function assertInteractionRestore(snapshot: EngineSnapshot, s: InteractionState, life: LifeConfig, config: InteractionOptions,
  history = new RestoreJournal(snapshot.journal)) {
  const now = snapshot.world.nowMs;
  const fail = (reason: string): never => { throw new Error("交流存档无效：" + reason); };
  const check = (v: unknown, message: string) => { if (!v) fail(message); };
  const time = (at: number) => integer(at,"来源时刻",0,now);
  const actor = (id: string) => check(Object.hasOwn(life.actors,id), "未知角色");
  const ratio = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  const story = snapshot.world.attributes[STORY] as StoryState;
  if (config.rSeriesAppraisals) assertAssessmentNotes(s,story,config.rSeriesAppraisals,snapshot.journal);
  if(config.rSeriesMemoryRevisions)verifyMemoryRevisions(story,snapshot.journal,s.timeline,recallBranchInput);
  const memoryJournal=config.rSeriesMemoryRevisions?snapshot.journal.filter(e=>e.kind==="note"&&sourceNotes.has(e.id)):[];
  const completed = new Map<string, {at: number; fact: Fact}>();
  const activities:EngineSnapshot["journal"][number][]=[];
  const dependencyNotes = new Map<string,{at: number; payload: ReturnType<typeof row>}>();
  const dossierBindings = new Map<string,{at:number;hash:string;cursor:number}>();
  const hearingBindings = new Map<string,{at:number;hash:string;cursor:number}>();
  const growthLog = new Map<string,{cursor:number;decision:EvolutionDecision}[]>();
  const reflections=new Map<string,{at:number;actor:Json;goal:Json|undefined;cursor:number}>();
  const proposals=new Set<number>();
  const planOffers=new Map<string,{at:number;hash:Json}>();
  const planResults=new Map<string,{at:number;actor:Json;result:Json}>();
  const inputs = new Map<string, {at: number; payload: ReturnType<typeof row>}>();
  const mindSilence = new Set<string>();
  const mindMemos = new Set<string>(),mindOwners=new Set<string>();
  const encounters = new Map<string,{at:number;setting:Json;activityCount:number}>();
  const throws = new Map<string,{at:number;hand:Json}>();
  for (const [,h] of history.entries(BEGIN)) if (h.kind === "behavior") {
    const payload = row(h.payload,"id actor input choice pointedAt mindLines sent","交流原话");
    const id = identifier(payload.id);
    if (!inputs.has(id)) inputs.set(id,{at:h.atMs,payload});
  }
  for (const [cursor,h] of snapshot.journal.entries()) if (h.kind === "note") {
    if(h.id===mindNote&&config.schoolPair){
      const e=h.payload as MindEntry;
      if(e.kind==="turn"&&e.owner){
        mindOwners.add(e.owner);
        if(e.cue.scene==="voice"&&!e.cue.retry&&!e.cue.queued)inputs.set(e.owner,{at:h.atMs,payload:{
          actor:e.actor,input:e.cue.incoming!.join("\n"),choice:null,...e.cue.sent?{sent:e.cue.sent}:{},...e.cue.pointedAt?{pointedAt:e.cue.pointedAt}:{}
        }});
        if(e.result&&!e.result.say)mindSilence.add(e.owner);
        if(e.result?.do.action===KEEP_MEMO&&!e.ignored)mindMemos.add(e.owner);
      }
    }
    if(h.id===throwNote){
      const data=row(h.payload,"owner hand","猜拳"),owner=identifier(data.owner);
      check(!throws.has(owner)&&data.hand,"重复或空白的出拳");
      throws.set(owner,{at:h.atMs,hand:data.hand!});
    }
    if(h.id===encounterNote){
      const data=row(h.payload,"owner setting","声音场景"), id=identifier(data.owner);
      check(!encounters.has(id)&&data.setting,"重复或空白的声音场景");
      encounters.set(id,{at:h.atMs,setting:data.setting!,activityCount:activities.length});
    }
    if(h.id===planOfferNote&&config.rSeriesPlanning){
      const {id,fingerprint}=row(h.payload,"id fingerprint","候选计划快照");
      const key=identifier(id);
      check(!planOffers.has(key),"重复计划快照");
      planOffers.set(key,{at:h.atMs,hash:fingerprint!});
    }else if(h.id===planResultNote&&config.rSeriesPlanning){
      const {id,actor,result}=row(h.payload,"id actor result","计划提交回执");
      const key=identifier(id);
      check(!planResults.has(key),"重复计划提交回执");
      planResults.set(key,{at:h.atMs,actor:actor!,result:result!});
    }else if(h.id===reflectionNote&&config.rSeriesReflection){
      const r=row(h.payload,"actor page goal","独立反思回执"),page=identifier(r.page);
      check(!reflections.has(page),"重复反思回执");
      reflections.set(page,{actor:r.actor!,goal:r.goal,at:h.atMs,cursor});
    }else if(h.id==="intention.proposed"&&config.rSeriesReflection){
      proposals.add(cursor);
    }else if (h.id === "life.action") {
      const f = h.payload as Fact;
      if(f.actor===config.voiceBook?.actor)activities.push(h);
      if (f.phase === "complete") completed.set(f.actor + "/a-" + f.serial, {at:h.atMs,fact:f});
    } else if ((h.id === dossierBindingNote && config.personaDossiers) || (h.id===hearingBindNote && config.rSeriesHearing)) {
      const data=row(h.payload,"owner hash","人格视图冻结");
      const id=identifier(data.owner);
      const bindings=h.id===dossierBindingNote ? dossierBindings : hearingBindings;
      check(typeof data.hash==="string" && !bindings.has(id),"重复或无效的角色视图冻结");
      bindings.set(id,{at:h.atMs,hash:String(data.hash),cursor});
    } else if (h.id===evolutionNote&&config.personaGrowth) {
      const decision=h.payload as unknown as EvolutionDecision;
      check(decision?.target&&typeof decision.actor==="string"&&typeof decision.target.id==="string","无效的人格变更来源");
      const own=growthLog.get(decision.actor)??[];
      own.push({cursor,decision});
      growthLog.set(decision.actor,own);
    } else if (h.id === dependencyEvent) {
      const payload = row(h.payload,"actor turn kind source change","依赖结算日志");
      const key = identifier(payload.turn)+"/"+identifier(payload.kind);
      check(!dependencyNotes.has(key),"依赖重复结算");
      dependencyNotes.set(key,{at:h.atMs,payload});
    }
  }
  const expressions = new Map<string, ReturnType<typeof row>>();
  const hearings = new Map<string, ReturnType<typeof row>>();
  const reviewed = new Map<string,ReviewOutcome>();
  let encounterCount=0;
  const hearingSources = new Map<string, HearingSource>();
  for (const [,h] of history.entries(encounterNote, WORK, DELIVER_INTENTION)) {
    if(h.kind==="note"&&h.id===encounterNote)encounterCount++;
    if (h.kind !== "behavior" || h.id !== WORK && !(config.rSeriesIntents && h.id===DELIVER_INTENTION)) continue;
    const work = h.id===WORK ? h.payload : row(h.payload,"work intention terms admission","意愿交付").work;
    if (!work || typeof work !== "object" || Array.isArray(work) || work.op !== "result" ||
        work.timeline !== s.timeline || typeof work.id !== "string") continue;
    const job = s.jobs[work.id];
    if (!job || work.attempt !== job.attempt || job.task !== work.task) continue;
    if(work.task==="daily"&&job.status==="done"&&config.voiceBook?.actor===job.actor){
      const p=s.pages[job.owner], raw=work.value;
      if(p&&raw&&typeof raw==="object"&&!Array.isArray(raw)&&raw.review!==undefined&&!reviewed.has(job.owner)){
        check(p.review?.v===1&&p.result?.mode===work.mode&&h.atMs>=job.created,"回顾没有当天的本人日记");
        reviewed.set(job.owner,settleReview(raw.review,reviewForDay(s,config.voiceBook,p.day,story,
          ()=>activities.filter(e=>Math.floor(e.atMs/DAY_MS)===p.day)),p.day,h.atMs,encounterCount));
      }
      continue;
    }
    if(work.task!=="understand"&&work.task!=="express")continue;
    const turn = s.turns[job.owner];
    const results = work.task === "express" ? expressions : hearings;
    if (h.atMs !== (work.task === "express" ? turn?.reply?.at ?? turn?.silence?.at : turn?.receipt?.at) || results.has(job.owner)) continue;
    const value = work.value;
    if(config.schoolPair)check(work.mode==="mock"&&!mindOwners.has(job.owner)&&
      sameJson(value,work.task==="understand"?{items:[],scope:"personal"}:{text:turn?.reply?.text??"",refs:[]}),
      "离线示例只有台词，不能代替本人作决定");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      results.set(job.owner,value);
      if (work.task === "understand" &&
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
  check(s.version===2,"交流存档版本不受支持");
  identifier(s.timeline); time(s.since);
  row(json(s),"version timeline since memories turns pages jobs lastInitiated intents trust dependency dayProfiles dayDossiers closedAt storyBriefs storyFrames"+
    (config.rSeriesPlanning?" plans":""),"交流状态");
  check(Boolean(s.dayDossiers)===Boolean(config.personaDossiers && s.closedAt!==null),"日终人格档案范围");
  const dep = row(s.dependency,Object.keys(life.actors).join(" "),"角色依赖");
  for (const id of Object.keys(life.actors)) {
    const n = dep[id];
    check(typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100,"角色依赖缺失或越界");
  }
  for (const id of Object.keys(life.actors)) {
    check(Array.isArray(s.memories[id]), "缺少角色记忆索引");
    const observations=story.observations.filter(o=>o.observer===id&&o.at<=now);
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
        const index = Number(m.original.slice(2)), k = observations[index];
        if (!k || m.original !== "k-" + index || k.at !== m.at) fail("缺少角色实际收到的主张");
        const label = k!.channel === "told" ? life.actors[k!.from!]!.label + "转述" :
          ({ experienced:"亲历", witnessed:"目击", notified:"收到通知" } as const)[k!.channel];
        check(m.text === label + "：" + claimLabel(story,k!,config.claims), "主张被替换");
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
    check(s.memories[id]!.filter(m => m.source === "claim").length === observations.length, "可知主张索引不完整");
  }
  for (const id of Object.keys(s.memories)) actor(id);
  const dossier = (f: Frame["dossier"], who:string, at:number, owner:string) => {
    check(validDossier(life,config,s,story,f,who,at),"人格档案的本人、版本或知情范围无效");
    if (f) {
      const binding=dossierBindings.get(owner);
      check(binding?.at===at && binding.hash===materialFingerprint(f),"人格档案与当时冻结记录不一致");
      if(config.personaGrowth){
        const history=(growthLog.get(who)??[]).filter(h=>h.cursor<binding!.cursor);
        const expected=currentPersonaRevision(Object.fromEntries(history.map(({decision:d})=>[d.target.id,d])));
        check(sameJson(json(expected),json(f.growth)),"人格档案不是当时有效的本人演化版本");
      }
    }
  };
  const recallLedger=config.rSeriesRecall?restoreRecollections(snapshot,s,life,config):null;
  const frame = (f: Frame, who: string, at: number, min: number, owner:string) => {
    row(json(f), "profile recent evidence dossier"+(recallLedger?" recalled":"")+
      (config.rSeriesMemoryRevisions&&owner.startsWith("d-")?" memoryRevisionRefs":""), "冻结上下文");
    dossier(f.dossier,who,at,owner);
    check(validProfile(life,config,who,f.profile,at), "人物投影损坏");
    check(f.recent.length <= 2 && f.evidence.length <= 8, "上下文槽位超限");
    const recalled=f.recalled&&recallLedger?recallFrameEvidence(f,who,at,min,owner,recallLedger):new Map<string,string>();
    if(recallLedger)check(new Set(f.evidence.map(e=>e.ref)).size===f.evidence.length,"冻结证据不能重复引用");
    const scope:MemoryScope|undefined=config.rSeriesMemoryRevisions&&f.dossier&&owner.startsWith("d-")?
      {branch:s.timeline,purpose:"diary",actor:who,at,observationCursor:f.dossier.observationCursor,memoryCursor:f.dossier.memoryCursor}:undefined;
    const projection=scope&&authorizedSources({branch:scope.branch,now,state:s,story,journal:memoryJournal},scope,life,config);
    const revisionRefs:string[]=[];
    for (const e of f.evidence) {
      row(json(e),"ref text","证据片段");
      const m = s.memories[who]![Number(e.ref.slice(2))];
      const source=projection?.resolve({branch:s.timeline,actor:who,memory:e.ref});
      const current=source&&!recalled.has(e.ref)?appointmentMemoryEvidence(source):undefined;
      if(current)revisionRefs.push(e.ref);
      const expected=current?.text??(m&&evidence(m,Boolean(config.cards?.[who])).text);
      check(m && m.ref === e.ref && (!isImpressionExchange(s,m) || at < s.turns[m.original]!.reply!.at) &&
        !projection?.retired(e.ref) &&
        (!f.dossier || Number(m.ref.slice(2))<f.dossier.memoryCursor) &&
        m.at <= at && (recalled.has(e.ref)?recalled.get(e.ref)===e.text:m.at>=min&&expected===e.text),
        "证据跨日、跨角色或被替换");
    }
    check(sameJson(json(f.memoryRevisionRefs??[]),json(revisionRefs)),"日记更正未按本人当日视图冻结");
  };
  for (const [id,t] of Object.entries(s.turns)) {
    actor(t.actor); identifier(id); time(t.at);
    const note=encounters.get(id), archivedVoice=expressions.get(id);
    if(config.schoolPair){
      const local=!mindOwners.has(id),r=t.receipt;
      check(t.actor==="lead"&&!t.choice&&!t.encounter&&!t.listeningTo&&!t.opening&&!t.sent?.service&&
        !t.rolls.length&&(!t.reply||t.reply.mode===(local?"mock":"model"))&&
        (!r||!r.meanings.length&&!r.trustChange&&!r.moodChange&&!r.chain&&!r.appraisal),
        "青庭交流不能沿用旧的动作或评价");
      if(local)check(t.input&&!t.silence&&(!r||hearings.has(id)&&r.scope==="personal"&&!r.scene)&&
        (!t.reply||archivedVoice)&&(!s.jobs["u-"+id]?.mindLines||!r),"离线原话与回执不符");
    }
    check(sameJson(t.encounter,note?.setting)&&sameJson(t.reaction,archivedVoice?.reaction),"声音场景或判断与原记录不符");
    if(t.encounter){
      const book=config.voiceBook, job=s.jobs["v-"+id];
      if(!book||book.actor!==t.actor||!job||!t.frame||note?.at!==job.created)fail("声音场景没有当时的本人表达");
      const stage=t.encounter.stage;
      if(stage){
        row(stage,"action serial start","试探时的活动");
        check(Object.hasOwn(book!.actions,stage.action)&&time(stage.start)<=job!.created,"错误的动作环境");
        integer(stage.serial,"活动编号");
      }
      const modern=t.encounter.v===2;
      if(modern){
        const through=integer(t.encounter.through,"当时可知的记忆",0,s.memories[t.actor]!.length);
        const last=s.memories[t.actor]![through-1];
        check(!last||last.at<=job!.created,"不能想起未来");
      }
      const slot=t.encounter.ownTime;
      if(slot){
        row(slot,"v action serial start place until options","当时的打算");
        check(checkOwnTime(slot,book!,job!.created,activities,note!.activityCount),"打算与本人手上的事不符");
      }
      check(sameJson(t.encounter,encounter(book!,s,t,stage,job!.created,modern?story:undefined,t.encounter.through,slot)),"没有对应的试探或明确回答");
      if(t.reaction?.after)check(slot&&t.reply?.mode==="model"&&t.reply.at<slot.until,"打算没有及时送达");
      if(t.reaction)parseReaction(t.reaction,voiceView(book!,s,t,job!.created).prompt.menu,t.reply?.text);
      if(t.reaction?.useTime)check((t.reply?.at??t.silence?.at??Infinity)<(t.encounter.free?.until??0),"临时打算已过时");
      encounters.delete(id);
    }else check(!t.reaction,"没有当时的动作选择");
    if(t.reaction?.offer==="duel"){
      const draw=throws.get(id);
      check(t.hand&&hands.includes(t.hand)&&t.hand===draw?.hand&&draw.at===t.reply?.at,"出拳与记录不符");
      throws.delete(id);
    }else check(t.hand===undefined,"没有邀请就不能出拳");
    check(!t.intentDelivery || config.rSeriesIntents,"旧规则集不能载入新版约定");
    check(id === t.id && t.at >= s.since, "交流编号或起点");
    if(t.opening!==undefined)check(t.input===null&&t.topic===shareTopic&&
      config.scenes?.topicKey(story,t.actor,t.opening,t.at),"主动提起的不是当时已知的事");
    if(t.sent!==undefined){
      check(t.input,"只有玩家原话能记录发送方式");
      submitted(t.sent,t.pointedAt);
    }
    if(t.pointedAt!==undefined)check(t.input!==null&&!t.choice&&
      config.scenes?.canPoint(id=>snapshot.world.attributes[id]!,t.actor,identifier(t.pointedAt),t.at),
      "所指的一幕不属于当时的公开见闻");
    if (t.silence !== undefined) {
      row(json(t.silence),"at mode","沉默回执");
      check(t.frame && !t.reply && (mindSilence.has(id)&&t.silence.mode==="model"||
        canKeepSilent(config,t,s,s.jobs["v-"+id],story) &&
        sameJson(expressions.get(id),{silence:true,...(t.reaction?{reaction:t.reaction}:{})})) &&
        ["mock","model"].includes(t.silence.mode), "沉默来源或范围无效");
    }
    if (t.input !== null) {
      shortText(t.input,480);
      const original = inputs.get(id);
      check(original && original.at === t.at && original.payload.actor === t.actor && t.topic === "" &&
        shortText(original.payload.input,480) === t.input && original.payload.pointedAt===t.pointedAt && sameJson(t.sent,original.payload.sent) &&
        JSON.stringify(playerChoice(life,config,original.payload.choice,t.actor)) === JSON.stringify(t.choice), "交流输入或玩家授权与原记录不符");
      const j = s.jobs["u-" + id]; required.add("u-" + id);
      check(j?.owner === id && j?.actor === t.actor && j?.task === "understand" && (j.status === "done") === Boolean(t.receipt), "理解阶段损坏");
      check(sameJson(j?.mindLines,original!.payload.mindLines)&&(j?.mindLines===undefined||
        config.schoolPair&&t.actor==="lead"&&!t.choice&&matchesMessages(j.mindLines,t.input)),"暂存来话与输入不符");
      const binding=hearingBindings.get(id);
      if (t.hearing) {
        check(usesBoundedHearing(config,t) && t.hearing.actor===t.actor && t.hearing.author===config.personaDossiers?.[t.actor]?.version &&
          time(t.hearing.at)>=t.at && t.hearing.at<=(t.receipt?.at??now) && binding?.at===t.hearing.at &&
          binding.hash===materialFingerprint(t.hearing) && validHearingSubject(config,t.hearing),"理解菜单不是本人当时的冻结记录");
        hearingBindings.delete(id);
      } else check(!binding && (!usesBoundedHearing(config,t) || ["waiting","expired"].includes(j!.status)),"缺少本人理解菜单");
    } else check(id.startsWith("initiative-") && t.receipt === null && t.choice === null && t.frame &&
      ([shareTopic,confideTopic].includes(t.topic)||t.encounter&&t.topic===voiceTopic), "主动交流损坏");
    if (t.listeningTo !== undefined) {
      const source = s.turns[t.listeningTo];
      check(t.input && !t.choice && (t.receipt?.association?.listening!==undefined||isListeningReply(config,t.input)) &&
        source?.actor === t.actor && source.input === null &&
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
      const social=t.hearing && recorded?.scope!==undefined ? readSubjectiveHearing(recorded,t.input!,t.hearing.offer,true) : undefined;
      const listener=recorded?.association!==undefined?voiceReceipt(recorded,t.input!):undefined;
      if(listener)checkAssociation(s,config.voiceBook,t,listener.association);
      check(sameJson(r.association,listener?.association),"联想与本人当时的理解回执不符");
      if(listener?.association?.listening!==undefined)
        check(t.listeningTo===listeningSource(s,config,t,listener.association,hearingSources.get(id)==="model",snapshot),
          "倾听与实际听取不符");
      const understood=recorded?.scope===undefined ? undefined : social ?? listener ?? recordedHearing(recorded,t.input!);
      const idea=understood?.idea,about=understood?.about;
      const topic=r.scene&&config.scenes?.topicKey(story,t.actor,r.scene.fact,t.at);
      if(about)check(topic===about.key,
        "所指经历与当时的见闻不符");
      check(r.scene?.idea===(mindMemos.has(id)?"memo":idea?.key),"提议与实际听取的原话不符");
      if(r.scene){
        row(json(r.scene),"fact idea","本人经历");
        check(topic&&!t.choice&&!r.chain&&r.scope!=="outside","提议不是本人当时经历");
      }
      check(sameJson(r.scope,understood?.scope) && sameJson(r.social===undefined?undefined:json(r.social),
        social===undefined?undefined:json(social.social)),"意图分流与实际理解回执不符");
      if (config.appraisalRules === experimentalAppraisal) {
        const a = r.appraisal, source = hearingSources.get(id);
        if (!a || !source || !recorded || !sameJson(r.meanings,understood?.items??meanings(recorded,t.input!)))
          throw new Error("交流存档无效：事件评价缺少本人证据");
        const event={event:id,actor:t.actor,timeline:s.timeline,at:r.at,original:t.input!,source,items:r.meanings,scope:r.scope};
        const expected=(() => {
          if(t.hearing?.subject) {
            if(a.rules!==subjectiveAppraisal || typeof a.currentTrust!=="number" || !ratio(a.currentTrust/100))
              return fail("本人评价规则或结算信任值错误");
            return evaluateSubjective(event,t.hearing.subject,a.currentTrust,social?.social);
          }
          const subject=a.subject as AppraisalSubject;
          const ownGoals=[...config.cards?.[t.actor]?.goals ?? [],...life.personal?.[t.actor]?.goals ?? []].map(g=>g.label);
          if(a.rules!==experimentalAppraisal || !subject ||
            ![subject.ease,subject.trust,subject.temperament,subject.autonomy].every(n=>ratio(n/100) && typeof n==="number") ||
            !Array.isArray(subject.goals) || subject.goals.length>7 || !subject.goals.every(g=>ownGoals.includes(g)))
            return fail("事件评价缺少本人证据");
          return evaluateHeard(event,subject,experimentalAppraisal);
        })();
        const impact=expected.rules===subjectiveAppraisal ? subjectiveImpact(expected,config) : heardImpact(expected,a.subject,config);
        check(sameJson(json(a),json(expected)) && r.trustChange === impact.trust &&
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
      if(t.receipt?.disposition===outsideConversationNotice)
        check(config.rSeriesNaturalBoundary&&t.receipt.scope==="outside"&&!t.choice&&!t.receipt.chain&&
          j!.status==="expired"&&j!.attempt===0&&j!.error===null&&!t.reply&&!t.silence,"未进入对话却留下了人物表达");
      frame(t.frame, t.actor, j!.created, 0, "v-"+id);
      if (t.silence) check(time(t.silence.at)>=j!.created,"沉默时间损坏");
      for (const r of t.rolls) check(ratio(r.chance) && ratio(r.draw) && r.draw < 1 &&
        s.memories[t.actor]!.some(m => m.ref === r.ref && m.at <= j!.created &&
          (!isImpressionExchange(s,m) || j!.created < s.turns[m.original]!.reply!.at)), "召回检定损坏");
      if(recallLedger){
        const episode=t.frame.recalled&&recallLedger.get(t.frame.recalled.episodes[0]!);
        check(episode&&t.frame.recalled!.refs.length===t.frame.evidence.length&&
          sameJson(json(t.rolls),json(episode.attempts.map(({ref,chance,draw})=>({ref,chance,draw})))),"没有本人回想回执");
      }else check(t.frame.evidence.every(e => t.rolls.some(r => r.ref === e.ref && r.draw < r.chance)), "没有成功召回记录");
      for (const pair of t.frame.recent) {
        row(json(pair),"player reply","近期交流");
        check(Object.values(s.turns).some(old => old !== t && old.actor === t.actor &&
        old.reply && !old.reply.perspective && old.reply.at <= j!.created && pair.player === (old.input ?? "").slice(0,90) &&
        pair.reply === old.reply.text.slice(0,100)), "近期对话来源不匹配");
      }
      if (t.reply) {
        const archived = expressions.get(id);
        check(t.reply.takeIdea===(mindMemos.has(id)?true:archived?.takeIdea)&&Boolean(t.receipt?.scene?.idea)===(typeof t.reply.takeIdea==="boolean"),
          "是否采纳与送达回执不符");
        check(t.reply.perspective === archived?.perspective, "主观对白来源缺失");
        check(sameJson(t.reply.programVoice?json(t.reply.programVoice):undefined,archived?.programVoice),"程序对白来源不一致");
        if(t.reply.programVoice){
          const origin=readProgramVoice(json(t.reply.programVoice),t.reply.text);
          check(config.rSeriesNaturalBoundary&&archived?.text===t.reply.text&&!t.reply.refs.length&&!t.reply.perspective&&
            recordedProgramSituation(s,t,j!,story,origin),"程序对白不是当时已送达的本人原话");
        }
        if (t.reply.perspective !== undefined) {
          check(t.reply.perspective === "self-impression" && config.cards?.[t.actor] &&
            !t.choice && !t.receipt?.chain && solelyPersonalPast(t.receipt?.scope) &&
            j!.refs.length === 0 && archived?.text === t.reply.text &&
            acceptsImpression(t.reply.text,t.input!), "主观对白超出当轮范围");
        }
        voice({text:t.reply.text,refs:t.reply.refs},j!.refs);
        check(time(t.reply.at) >= j!.created && ["mock","model"].includes(t.reply.mode), "送达时间或来源");
      }
    } else if (t.receipt) check(snapshot.world.events.some(e => {
      if(e.id!==PREPARE||e.atMs!==now)return false;
      const p=prepareTarget(e.payload);
      return p.turn===id&&(!p.hint||config.rSeriesRecallSemantic===true);
    }), "已结算但缺少表达任务");
  }
  check(!dependencyNotes.size,"依赖结算日志缺少对应回执");
  check(!encounters.size,"声音场景缺少本人交流");
  check(!throws.size,"出拳缺少相应邀请");
  check(!hearingBindings.size,"存在没有本人交流的理解菜单");
  for (const [id,p] of Object.entries(s.pages)) {
    actor(p.actor); integer(p.day,"日记日期");
    const end = (p.day+1)*DAY_MS, j = s.jobs[id]; required.add(id);
    check(id === `d-${p.actor}-${p.day}` && end <= now && end > s.since && j?.owner === id && j.task === "daily" &&
      j.created === end && j.actor === p.actor && (j.status === "done") === Boolean(p.result), "日记身份或截止日");
    if (p.goalMenu !== undefined) check(life.personal?.[p.actor] && sameJson(p.goalMenu,
      life.personal[p.actor]!.goals.map(({key,label}) => ({key,label}))), "日记目标菜单越过本人范围");
    frame(p.frame,p.actor,end-1,Math.max(p.day*DAY_MS,s.since),id);
    check(p.frame.recent.length === 0, "日记不应包含未冻结对话");
    if(p.review){
      row(json(p.review),"v outcome","日记回顾");
      check(config.voiceBook?.actor===p.actor&&p.review.v===1,"回顾并非本人");
    }
    check(sameJson(p.review?.outcome,reviewed.get(id)),"私人回顾与原记录不符");
    if (p.result) {
      diary({diary:p.result.diary,refs:p.result.refs,summaries:p.result.summaries},j!.refs);
      if(config.schoolPair)check(!p.result.summaries.length&&!p.review,"正式日记不能沿用旧回顾");
      check(["mock","model"].includes(p.result.mode), "日记来源");
    }
    if(config.rSeriesReflection){
      const options=reflectionOptions(life,s,story,p), key=reflectionJobId(id), r=s.jobs[key], receipt=reflections.get(id);
      if(options.length){
        required.add(key);
        check(r?.task==="reflection"&&r.actor===p.actor&&r.owner===id&&r.created===end&&r.until===end+DAY_MS&&
          r.refs.every(ref=>options.some(o=>o.ref===ref))&&(r.status==="done")===Boolean(receipt),"反思机会与本人当日依据不符");
        if(receipt){
          check(receipt.actor===p.actor&&receipt.at>=end&&receipt.at<end+DAY_MS,"反思回执日期或身份不符");
          const goal=reflectionChoice(json({goal:receipt.goal}),options.filter(o=>r!.refs.includes(o.ref)));
          if(goal){
            const before=snapshot.journal[receipt.cursor-1];
            check(before?.atMs===receipt.at&&proposals.has(receipt.cursor-1)&&
              sameJson(before.payload,json({actor:p.actor,...goal,day:p.day,outlet:"reflection"})),"独立反思遗漏或伪造候选");
            proposals.delete(receipt.cursor-1);
          }
          reflections.delete(id);
        }
      }
    }
  }
  check(!reflections.size&&!proposals.size,"独立反思有无主回执");
  for(const [id,p] of Object.entries(s.plans??{})){
    actor(p.actor);time(p.at);required.add(id);
    const prefix=`think-${p.actor}-${Math.floor(p.at/DAY_MS)}-`, j=s.jobs[id];
    const {result,...frozen}=p, offer=planOffers.get(id), answer=planResults.get(id);
    check(id.startsWith(prefix)&&["1","2"].includes(id.slice(prefix.length))&&p.until===planDue(p.at)&&
      Object.hasOwn(life.places,p.place)&&offer?.at===p.at&&offer.hash===materialFingerprint(frozen),"计划没有对应的当时本人快照");
    check(j?.id===id&&j.owner===id&&j.task==="planning"&&j.actor===p.actor&&j.created===p.at&&j.until===p.until&&
      (j.status==="done")===Boolean(result),"计划任务与回执不匹配");
    frame(p.frame,p.actor,p.at,s.since,id);
    const own=story.observations.filter(o=>o.observer===p.actor&&o.at<=p.at);
    check(p.options.length>=2&&p.options.length<=4&&new Set(p.options.map(o=>o.action)).size===p.options.length&&
      new Set(p.options.map(o=>o.id)).size===p.options.length&&p.options.some(o=>o.ref||o.goal),"计划动作数量或来源无效");
    if(p.anchor){
      const base=p.options.find(o=>o.id===p.anchor!.id);
      const started=completed.get(p.actor+"/a-"+p.anchor.serial);
      check(base&&p.options.some(o=>o.intention!==base.intention)&&Number.isSafeInteger(p.anchor.serial)&&p.anchor.serial>0&&
        (!started||started.at>=p.at),"计划借用不相关的原行动");
    }
    for(const o of p.options){
      const act=life.actions[o.action];
      check(/^a-[1-4]$/u.test(o.id)&&o.intention.startsWith("r3-"+p.actor+"-")&&act&&!act.purchase&&!act.transfer&&
        !act.present&&!act.channels.includes("speech")&&!act.tags?.includes("sleep"),"计划动作越过本人范围");
      if(o.ref){
        const mem=s.memories[p.actor]!.find(m=>m.ref===o.ref);
        const source=mem&&own[Number(mem.original.slice(2))];
        check(source?.id===o.basis&&source?.channel!=="witnessed"&&!protectedObservation(story,source)&&
          mem?.source==="claim"&&p.frame.evidence.some(e=>e.ref===o.ref),"计划没有对应本人当时获知的材料");
      }else check(o.basis===null,"无授权证据不得进入计划");
    }
    if(result){
      check(answer?.actor===p.actor&&answer?.at===result.at&&result.at>=p.at&&result.at<p.until&&
        sameJson(answer.result,json(result))&&
        (result.steps.length?["accepted","stale"].includes(result.status):result.status==="no_candidate"),"计划处理结果不可重放");
      planChoice(json({steps:result.steps}),p.options.filter(o=>!o.ref||j!.refs.includes(o.ref)),p.anchor?.id);
    }else check(!answer,"未派发计划带已完成回执");
    planOffers.delete(id);planResults.delete(id);
  }
  check(!planOffers.size&&!planResults.size,"存在无主的计划回执");
  if(config.rSeriesPlanning)assertPlanExecution(snapshot,s,life);
  for (const report of story.reports.filter(r => (r.day+1)*DAY_MS > s.since)) {
    for (const who of Object.keys(life.actors)) check(s.pages[`d-${who}-${report.day}`], "已结日遗漏日记任务");
    if (!config.schoolPair && (config.storyPlanner || Object.keys(config.stories).length || Object.keys(config.activities).length)) {
      const id = `s-${report.day}`;
      required.add(id);
      check(JSON.stringify(s.storyBriefs[id]) === JSON.stringify(report.world.map(p=>story.facts[Number(p.anchor.slice(2))]!.tag)),
        "候选故事材料与当日日结不符");
    }
  }
  if(config.schoolPair)check(!s.storyFrames&&!Object.keys(s.storyBriefs).length&&!Object.keys(s.intents).length,
    "青庭不接收旧的日结方向或自动搭话");
  else if (s.storyFrames) assertStoryFrames(s,story,config.storyPlanner);
  revisions(s);
  check(Object.keys(s.jobs).length === required.size, "任务清单不完整");
  for (const [id,j] of Object.entries(s.jobs)) {
    check(id === j.id && required.has(id), "任务无来源");
    check(j.mindLines===undefined||j.task==="understand","只有玩家来话能暂存分句");
    integer(j.attempt,"代次"); time(j.created);
    const refs=allowedRefs(s,j);
    check(["ready","running","waiting","failed","done","expired"].includes(j.status) &&
      (j.until === null || Number.isSafeInteger(j.until) && j.until > j.created) &&
      (!["running","done","failed"].includes(j.status) || j.attempt > 0) && j.refs.every(r => refs.includes(r)), "任务阶段或证据索引");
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
    for (const who of Object.keys(life.actors)) {
      check(validProfile(life,config,who,s.dayProfiles[who]!,s.closedAt),"日终快照损坏");
      dossier(s.dayDossiers?.[who],who,s.closedAt,`d-${who}-${Math.floor(s.closedAt/DAY_MS)}`);
    }
  }
  for (const [id,intent] of Object.entries(s.intents)) { actor(id); time(intent.at); shortText(intent.topic,160); }
  const timers = snapshot.world.events.filter(e => e.id === CALENDAR);
  check(timers.length === 2 && timers.some(e => e.payload === "cutoff" && e.atMs % DAY_MS === DAY_MS-1) &&
    timers.some(e => e.payload === "initiative" && e.atMs % DAY_MS === config.initiativeMinute*MINUTE), "逐日计时器损坏");
}
