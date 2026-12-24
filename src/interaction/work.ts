import { heardBy,privateReadings } from "./school-hearing.ts";
import { enrolled,concerns,records,personalScenes,selfAt,stamp,socialEvidence,type Reader } from "./school-days.ts";
import { acceptsImpression, solelyPersonalPast } from "../model/self-impression.ts";
import { hearingPacket, recordedHearing, speechInput } from "../model/speech-scope.ts";
import { voiceReceipt } from "../model/voice-hearing.ts";
import { checkAssociation } from "./voice-association.ts";
import { dailyReflection,reflectionOptions,reflectionSkipNote,settleReflection,withoutDiaryProposal } from "./reflection.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import { identifier, integer, json, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { LifeConfig } from "../life/types.ts";
import { diary, meanings, voice } from "../model/language.ts";
import type { ModelInput } from "../model/language.ts";
import { applyStoryInput, STORY, storyView } from "../story/runtime.ts";
import { row } from "../story/schema.ts";
import type { StoryState } from "../story/types.ts";
import { settleHeard, takeInitiative } from "./conversation.ts";
import { dialogueProfile, profile, sameProfileAtDelivery } from "./context.ts";
import { canReachVoice, expire } from "./daily.ts";
import { remember } from "./memory.ts";
import { directorInput,sheet,settleSchool } from "./school-director.ts";
import { storyProposal } from "./proposal.ts";
import { plannerPacket } from "./story-planner.ts";
import { conversationTopic, speakerFrame } from "./speaker-knowledge.ts";
import type { InteractionOptions, InteractionState, Job, Mode } from "./types.ts";
import { appraisalCue, experimentalAppraisal } from "./appraisal.ts";
import type { AppraisalFallback } from "./appraisal.ts";
import { canKeepSilent, compileExpression, initiativeRefs } from "./expression-context.ts";
import { heardDialogue,recentDialogue } from "./recent-dialogue.ts";
import { dossierGrowthVersion,personaTaskView } from "./actor-dossier.ts";
import { experienceCues } from "./lived-appraisal.ts";
import { readSubjectiveHearing, socialVersion } from "../model/social-hearing.ts";
import { subjectiveAppraisal, subjectiveCue } from "./subjective-appraisal.ts";
import { IntentRejected,managedIntention } from "./intention.ts";
import { readSemanticHint } from "./semantic-recall.ts";
import type { SemanticHint } from "./semantic-recall.ts";
import { programVoiceEdition,readProgramVoice } from "../model/program-voice.ts";
import { programAnswer,programMenu } from "./program-voice.ts";
import { actorKeepsTopic } from "./private-dialogue.ts";
import { planSkipNote,selectablePlanOptions,settleLocalPlan } from "../r3/local-plan.ts";
import { parseReaction, stageFor, voiceView,voiceOccasion,voiceTopic } from "./voice-book.ts";
import { reviewCount, reviewForDay, settleReview } from "./voice-review.ts";
import { activitySince, outcome, stillHere } from "./voice-plans.ts";
import { voiceWindowMs } from "./voice-window.ts";
import { hands, offerWindow, throwNote } from "./voice-scenes.ts";
import { listeningSource, shareTopic } from "./relationship.ts";
import { lifeActor } from "../life/runtime.ts";

export const initiativeSkipNote="r-series.initiative-skipped";

export function packet(s: InteractionState, config: InteractionOptions, j: Job, engine?: SimulationEngine, life?:LifeConfig): ModelInput {
  const input=frozenPacket(s,config,j,engine,life);
  const policy=config.schoolPair;
  if(!policy||!engine||!j.actor||!(j.task==="express"||j.task==="daily"))return input;
  const at=j.task==="daily"?j.created-1:j.created,actor=j.actor;
  if(!enrolled(engine,at))return input;
  const rows=records(engine,at);
  const story=storyView(engine),profile=[...input.data.profile as string[]];
  const goals=profile[15]!.slice(5).split("；");
  const current=selfAt(policy,rows,story,actor,at,s.since,goals);
  // Replace the identity, inclinations and the voice-book excerpt together.
  // Frozen body, mood and active goals retain their original coordinates.
  profile.splice(0,5,config.cards![actor]!.name,"","","","");
  if(actor!==config.voiceBook?.actor)profile[8]="";
  const data=input.data;
  data.profile=profile;
  if(data.voiceBook){
    const book=data.voiceBook as import("./voice-book.ts").VoicePrompt;
    if(book.menu&&book.life)book.self=current.body;
    else {delete book.self;data.currentSelf=current.body;}
  }else if(data.reviewAuthor)data.reviewAuthor=current.body;
  else data.currentSelf=current.body;
  if(j.task==="daily"){
    data.evidence=json([...(data.evidence as Json[]),...socialEvidence(rows,policy.life,story,at,actor)]);
  }else data.classmates=json(personalScenes(rows,policy.life,story,at,actor).map(({time,source,text})=>({time,source,text})));
  const thoughts=rows.filter(e=>e.actor===actor&&e.thought);
  const relevant=j.task==="daily"?thoughts.filter(e=>e.at>=j.created-DAY_MS):thoughts.slice(-2);
  const readings=privateReadings(rows,actor);
  if(readings.length)data.readings=json(readings);
  const open=concerns(rows,actor,at);
  if(open.length)data.concerns=json(open.map(e=>({when:stamp(e.at),thought:e.thought!.concern})));
  data.pastThoughts=json(relevant.map(e=>({when:stamp(e.at),thought:e.thought!.mind})));
  return input;
}

function frozenPacket(s: InteractionState, config: InteractionOptions, j: Job, engine?: SimulationEngine, life?:LifeConfig): ModelInput {
  const task = j.task;
  if(task==="planning"){
    if(!engine||!life||!config.rSeriesPlanning)throw Error("独立计划缺少当前世界");
    const f=s.plans![j.owner]!;
    const visible=speakerFrame(s,config,f.frame,f.actor,f.at,engine,true);
    const admitted=new Set(visible.evidence.map(e=>e.ref));
    const options=selectablePlanOptions(life,{nowMs:engine.nowMs,getAttribute:engine.attribute.bind(engine)},f)
      .filter(o=>!o.ref||admitted.has(o.ref)).map(o=>({id:o.id,intention:o.intention,
      label:life.actions[o.action]!.label,minutes:life.actions[o.action]!.minutes,ref:o.ref}));
    if(options.length<2)throw new IntentRejected("stale");
    return {task:"daily",data:{profile:visible.profile,evidence:visible.evidence,planningOptions:json(options),
      planningAnchor:f.anchor?.id??null,speakerKnowledge:1,
      rSeriesPersona:personaTaskView(config,f.frame,visible.profile,visible.evidence,"planning",s.since)}};
  }
  if(task==="reflection"){
    if(!engine||!life||!config.rSeriesReflection)throw Error("独立反思缺少当前世界");
    const page=s.pages[j.owner]!, visible=speakerFrame(s,config,page.frame,page.actor,j.created-1,engine,true);
    const admitted=new Set(visible.evidence.map(e=>e.ref));
    const options=reflectionOptions(life,s,storyView(engine),page).filter(o=>admitted.has(o.ref));
    const selected=new Set(options.map(o=>o.ref)), evidence=visible.evidence.filter(e=>selected.has(e.ref));
    return {task:"daily",data:{profile:visible.profile,evidence,reflectionOptions:json(options),speakerKnowledge:1,
      day:new Date(page.day*DAY_MS).toISOString().slice(0,10),
      rSeriesPersona:personaTaskView(config,page.frame,visible.profile,evidence,"reflection",s.since)}};
  }
  if (task === "story") {
    const school=config.schoolPair?.director&&engine&&sheet(engine,Number(j.owner));
    if(school)return {task,data:{director:json(directorInput(school,config.schoolPair!.life))}};
    const frame = s.storyFrames?.[j.id];
    return {task,data:{day:Number(j.owner),experiences:s.storyBriefs[j.id]!,menu:Object.keys(config.stories),
      activities:Object.keys(config.activities),...(config.storyPlanner && frame ? {planner:plannerPacket(config.storyPlanner,frame,j.created)} : {})}};
  }
  if (task === "daily") {
    const page = s.pages[j.owner]!;
    const book=page.review&&config.voiceBook?.actor===page.actor?config.voiceBook:undefined;
    const review=book&&reviewForDay(s,book,page.day,engine&&storyView(engine),
      ()=>activitySince(engine,(page.day+1)*DAY_MS-1));
    const frame = config.actorClaimView ? speakerFrame(s,config,page.frame,page.actor,(page.day+1)*DAY_MS-1,engine,
      Boolean(page.frame.dossier),undefined,!!book) : page.frame;
    const persona=page.frame.dossier ? personaTaskView(config,page.frame,frame.profile,frame.evidence,"diary",s.since) : undefined;
    const reflection=persona&&!config.rSeriesReflection ? personaTaskView(config,page.frame,frame.profile,frame.evidence,"reflection",s.since) : undefined;
    const lived=config.rSeriesAppraisals ? experienceCues(s,page.actor,frame.evidence,engine,(page.day+1)*DAY_MS-1) : [];
    return { task, data: { day: new Date(page.day * DAY_MS).toISOString().slice(0, 10),
      profile: frame.profile, evidence: frame.evidence, ...(config.actorClaimView ? {speakerKnowledge:1} : {}),
      ...(review&&book?{voiceReview:json(review.packet),reviewAuthor:book.self}:{}),
      ...(page.frame.recalled ? {rSeriesRecallEvidence:1} : {}),
      ...(config.rSeriesMemoryRevisions ? {rSeriesMemoryRevisions:1} : {}),
      ...(persona ? {rSeriesPersona:persona} : {}),...(reflection?{rSeriesReflection:reflection.viewHash}:{}),
      ...(lived.length ? {experienceCues:lived} : {}),
      ...(!config.rSeriesReflection&&page.goalMenu ? {goalMenu:page.goalMenu} : {}) } };
  }
  const t = s.turns[j.owner]!;
  if (task === "understand") {
    if (t.hearing) return {task,data:{...hearingPacket(t.input!).data,socialVersion,socialContext:t.hearing.offer,
      ...(config.rSeriesNaturalBoundary?{everydayHearing:1}:{})}};
    const packet:ModelInput=config.cards?.[t.actor] ? hearingPacket(t.input!) : {task, data:{original:t.input}};
    const menu=engine&&config.scenes?.menu(engine.attribute.bind(engine),t,engine.nowMs);
    if(menu&&Object.keys(menu).length)packet.data.ideas=menu;
    const topics=engine&&config.scenes?.topics(engine.attribute.bind(engine),s,t);
    if(topics)packet.data.topics=topics;
    if(topics&&t.pointedAt)packet.data.askedAboutThis=true;
    return packet;
  }
  const frame = t.frame!;
  const card = config.cards?.[t.actor];
  const history = config.rSeriesContext && recentDialogue(s,t.id,j.created,config.rSeriesContext.recentTurns);
  const book=t.encounter&&config.voiceBook&&voiceView(config.voiceBook,s,t,j.created).prompt;
  if(book?.menu&&book.life?.wish&&config.voiceBook&&engine){
    const origin=s.turns[book.life.wish]!,then=origin.reply!.at;
    const until=Math.min(j.created,(Math.floor(then/DAY_MS)+1)*DAY_MS-1);
    const past=until<j.created||j.created-then>voiceWindowMs;
    const update=outcome(config.voiceBook,origin,until,activitySince(engine,until),undefined,past);
    if(update)book.life.facts.push(new Date(then).toISOString().slice(0,10)+" 那次："+update);
  }
  const visible = config.actorClaimView ? speakerFrame(s,config,frame,t.actor,j.created,engine,Boolean(history),
    t.encounter?t.id:undefined,!!book?.life&&(!!book.menu||!!t.receipt?.association)) : frame;
  // Derive tone from the original freeze; the projected relationship vocabulary
  // does not alter trust or the expression clause available at the time.
  const profile = card ? dialogueProfile(card,frame.profile) : [...frame.profile];
  if (config.actorClaimView) profile[8]=visible.profile[8]!;
  const read=t.receipt?.appraisal;
  const reaction=read?.rules===subjectiveAppraisal ? subjectiveCue(read) : read && (config.rSeriesAppraisals && read.dimensions.conflicting && read.dimensions.pressure>0
    ? "听出了一点关心，也不喜欢被替自己决定。" : appraisalCue(read));
  const input = book?.life?.readback ? {input:heardDialogue(t,j.created)} :
    history && t.receipt?.scope === "outside" ? { input:null, outside:true } :
    speechInput(t.input, !history && (t.choice || t.receipt?.chain) ? undefined : t.receipt?.scope);
  const view = history ? (() => {
    const ids = new Set([t.id,...history.exchanges.map(e => e.turnId)]);
    const repeated = new Set(s.memories[t.actor]!.filter(m =>
      (m.source === "heard" || m.source === "reply") && ids.has(m.original)).map(m => m.ref));
    const { text:_, ...observed } = history.current ?? {};
    return { profile, evidence:visible.evidence.filter(e => !repeated.has(e.ref)),
      rSeriesHistory:history.exchanges, rSeriesHistoryTarget:history.target,
      currentExchange:{ actor:t.actor,initiator:t.input===null?t.actor:"external-voice",
        observed:history.current?observed:null },
      rSeriesRequiredEvidence:Boolean(t.choice || t.receipt?.chain || Object.hasOwn(input,"personalRemainder")) };
  })() : { ...visible, profile };
  const persona=frame.dossier ? personaTaskView(config,frame,profile,view.evidence,
    t.input===null ? "proactive_social" : "dialogue",s.since) : undefined;
  const lived=config.rSeriesAppraisals ? experienceCues(s,t.actor,view.evidence,engine,j.created) : [];
  const limit=config.rSeriesNaturalBoundary&&t.input!==null&&!t.choice&&t.receipt?.scope&&t.receipt.scope!=="outside"&&!t.receipt.chain;
  const story=limit&&engine?storyView(engine):undefined;
  const withheld=story&&actorKeepsTopic(t,story,heardDialogue(t,j.created));
  const choices=story&&!withheld&&config.rSeriesNaturalBoundary==="hybrid" ?
    programMenu(s,t,{...j,refs:view.evidence.map(e=>e.ref)},story):undefined;
  const scene=engine&&config.scenes?.view(engine.attribute.bind(engine),t,j.created,view.evidence,
    "recent" in view?view.recent:undefined,engine.historyBetween.bind(engine));
  // Only an explicitly scoped town scene uses the old two-pair buffer.
  // Don't hand a port a second, stale copy of a withdrawn private exchange.
  if(book?.life&&book.menu&&"recent" in view)view.recent=[];
  return { task, data: compileExpression(config,t,{ ...view,
    ...(book?{voiceBook:book}:{}),
    ...scene,
    ...input,
    ...(persona ? {rSeriesPersona:persona} : {}),
    ...(config.actorClaimView ? {speakerKnowledge:1} : {}),
    ...(frame.recalled ? {rSeriesRecallEvidence:1} : {}),
    ...(config.rSeriesMemoryRevisions ? {rSeriesMemoryRevisions:1} : {}),
    ...(limit ? {naturalBoundary:1,...solelyPersonalPast(t.receipt?.scope)?{naturalPastOnly:true}:{}} : {}),
    ...(withheld?{withheldTopic:true,mayKeepSilent:true}:{}),
    ...(choices?{cognitiveShortReplies:json(choices)}:{}),
    topic:config.actorClaimView ? conversationTopic(t.topic) : t.topic,
    receipt:t.receipt?.disposition ?? (config.actorClaimView ? "主动开口" : "主动与神明说话"),
    ...(lived.length ? {experienceCues:lived} : {}),
    ...(reaction ? {appraisalCue:reaction} : {}) },
    config.languageEditions?.[t.actor]?.contextVersion===2 ? initiativeRefs(s,t,j.created) : []) };
}
// A summary spanning multiple exchanges may cite the full frozen set
// only if it actually cites a shared line. No additional source is granted.
export function readPage(config:InteractionOptions,raw:Json,refs:string[],reader?:Reader){
  const social=!!config.schoolPair&&refs.some(ref=>ref.startsWith("step-")||ref.startsWith("f-"));
  const group=social&&reader&&refs.length>8?
    new Set(records(reader).filter(e=>refs.includes(e.id)&&heardBy(e).length>1).map(e=>e.id)):undefined;
  return diary(raw,refs,social,group);
}
export function allowedRefs(s: InteractionState, j: Job, social?:{reader:Reader;story:StoryState;life:LifeConfig}) {
  const frame = j.task === "express" ? s.turns[j.owner]?.frame : j.task === "daily"||j.task==="reflection" ? s.pages[j.owner]?.frame :
    j.task==="planning"?s.plans?.[j.owner]?.frame:null;
  const refs=frame?.evidence.map(e=>e.ref)??[];
  if(social&&j.task==="daily"&&j.actor&&enrolled(social.reader,j.created-1)){
    const cutoff=j.created-1;
    refs.push(...socialEvidence(records(social.reader,cutoff),social.life,social.story,cutoff,j.actor).map(x=>x.ref));
  }
  return refs;
}

function obsolete(s: InteractionState, job: Job, now: number): boolean {
  if (expire(job, now)) return true;
  if (job.task !== "express" && job.task !== "understand") return false;
  const turns = Object.keys(s.turns), index = turns.indexOf(job.owner);
  if (turns.slice(index + 1).some(id => s.turns[id]!.actor === job.actor && (s.turns[id]!.receipt || s.turns[id]!.reply || s.turns[id]!.silence))) {
    job.status = "expired";
    return true;
  }
  return false;
}

export function continuesExchange(why?:string){
  return why==="visit"||why==="return"||why==="picture";
}

// Don't enqueue an incidental news item right behind a player's sentence:
// it would hide the answer and close a just-offered game. Keep the original
// intent and its expiry; contact rechecks the world after the conversation.
export function contactReady(s:InteractionState,config:InteractionOptions,actor:string,now:number){
  const intent=s.intents[actor];
  if(!intent||!canReachVoice(config,s,actor,intent.topic,intent.at,intent.opening,"queue"))return false;
  if(actor!==config.voiceBook?.actor||intent.topic!==shareTopic)return true;
  const last=Object.values(s.turns).filter(t=>t.actor===actor).at(-1);
  if(!last||last.input===null&&!last.encounter?.occasion)return true;
  return now-(last.reply?.at??last.silence?.at??last.receipt?.at??last.at)>=offerWindow;
}

export function eligible(s: InteractionState, job: Job, now: number): boolean {
  if (job.status !== "ready") return false;
  if (job.task !== "understand" && job.task !== "express") return true;
  for (const t of Object.values(s.turns)) {
    if (t.id === job.owner) break;
    if (t.actor !== job.actor) continue;
    if (["u-","v-"].some(prefix => {
      const j = s.jobs[prefix + t.id];
      return j && (j.until === null || now < j.until) && ["running","waiting","ready"].includes(j.status);
    })) return false;
  }
  return true;
}

function settleStory(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, job: Job, raw: Json) {
  const story = ctx.getAttribute(STORY) as StoryState;
  const day = Number(job.owner), report = story.reports.at(-1);
  const request = "model-"+job.id;
  if (!report || report.day !== day || story.inputs.includes(request)) return;
  const p = storyProposal(raw,config,life,job,ctx.nowMs,story,s.storyFrames?.[job.id]);
  if (!p) return;
  if (p.op !== "register") {
    applyStoryInput(life,ctx,{...p,request});
    return;
  }
  const busy = story.limits.importantPerDay > 0 && Object.keys(story.active).length > 0 &&
    story.facts.filter(f => f.at >= day*DAY_MS && f.at < (day+1)*DAY_MS && f.importance >= 3).length > story.limits.importantPerDay;
  if (busy || report.generated.length >= story.limits.newPerDay || Object.keys(story.active).length >= story.limits.active) {
    ctx.note("story.draft-deferred",{job:job.id,reason:busy ? "important-per-day" : "capacity"});
    return;
  }
  applyStoryInput(life, ctx, {op:p.op,request,id:request,definition:p.definition,causes:p.causes});
  const next = ctx.getAttribute(STORY) as StoryState;
  next.reports.at(-1)!.generated.push(request);
  next.generated++;
  ctx.setAttribute(STORY, next);
}

function applyResult(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, j: Job,
  raw: Json, mode: Mode, fallback?: AppraisalFallback,hint?:SemanticHint) {
  if (j.task === "understand") {
    const turn = s.turns[j.owner]!;
    if (config.cards?.[turn.actor] && raw && typeof raw === "object" && Object.hasOwn(raw, "scope")) {
      const social=turn.hearing ? readSubjectiveHearing(raw,turn.input!,turn.hearing.offer,true) : undefined;
      const listener=Object.hasOwn(raw,"association")?voiceReceipt(raw,turn.input!):undefined;
      if(listener)checkAssociation(s,config.voiceBook,turn,listener.association);
      if(listener?.association?.listening!==undefined){
        const source=listeningSource(s,config,turn,listener.association,mode==="model",ctx);
        if(source)turn.listeningTo=source;
        else delete turn.listeningTo;
      }
      const heard=social??listener??recordedHearing(raw,turn.input!);
      const {items,scope}=heard;
      settleHeard(life, config, ctx, s, turn, items, mode === "model" ? "model" : "program", scope,social?.social,hint);
      turn.receipt!.scope = scope;
      if(listener)turn.receipt!.association=listener.association;
      if (social) turn.receipt!.social=social.social;
      const {idea,about}=heard;
      const scene=config.scenes?.link(ctx,s,turn,idea,about?.key);
      if(about&&!scene)throw Error("这句话没有对应的本人见闻");
      if(scene)turn.receipt!.scene=scene;
      if(idea&&!scene?.idea)throw Error("这条提议没有对应的本人经历");
    } else {
      if(hint)throw Error("本地语义检索必须听取已校验分句");
      if (turn.hearing && !fallback) throw Error("受限理解请求缺少已校验的分句");
      // Recorded understand results from before the scope protocol still replay.
      settleHeard(life, config, ctx, s, turn, meanings(raw, turn.input!), fallback ?? (mode === "model" ? "model" : "program"));
    }
  } else if (j.task === "express") {
    const t = s.turns[j.owner]!;
    const current = profile(life, config, ctx, s, t.actor);
    if (!sameProfileAtDelivery(current,t.frame!.profile)) { j.status = "expired"; return; }
    if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"reaction")){
      const book=config.voiceBook;
      if(!book||!t.encounter||book.actor!==t.actor)throw Error("本轮没有声音认知上下文");
      const {reaction,...spoken}=raw;
      const choice=parseReaction(reaction!,voiceView(book,s,t,j.created).prompt.menu,spoken.text);
      if(choice.useTime&&ctx.nowMs>=(t.encounter.free?.until??0)){j.status="expired";return;}
      if(choice.after){
        if(mode!=="model"||!t.encounter.ownTime)throw Error("只有本人表达可以留下眼下的打算");
        if(!stillHere(t.encounter.ownTime,lifeActor(ctx,t.actor),ctx.nowMs)){j.status="expired";return;}
      }
      if((choice.move||choice.offer||choice.show)&&!sameJson(t.encounter.stage,stageFor(book,lifeActor(ctx,t.actor)))){j.status="expired";return;}
      t.reaction=choice;
      if(choice.offer==="duel"){
        // Commit before the player can answer. Hidden from both prompt and UI
        // until an unambiguous response is received in the same activity.
        t.hand=hands[Math.floor(ctx.random()*hands.length)]!;
        ctx.note(throwNote,{owner:t.id,hand:t.hand});
      }
      raw=spoken;
    }
    if (raw && typeof raw === "object" && !Array.isArray(raw) && Object.hasOwn(raw,"silence")) {
      if (row(raw,"silence","保持沉默").silence!==true || !canKeepSilent(config,t,s,j,ctx.getAttribute(STORY) as StoryState)) throw Error("本轮不能以沉默结算");
      t.silence = {at:ctx.nowMs,mode};
    } else if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"programVoice")){
      if(!config.rSeriesNaturalBoundary)throw Error("该规则未打开程序角色对白");
      const o=row(raw,"text refs programVoice","本人程序对白"), spoken=voice({text:o.text!,refs:o.refs!},[]);
      const logged=readProgramVoice(o.programVoice!,spoken.text);
      if(logged.edition!==programVoiceEdition)throw Error("旧版程序原话只从已送达的档案读取");
      const bound=programAnswer(s,t,j,ctx.getAttribute(STORY) as StoryState,logged.request,config.rSeriesNaturalBoundary==="hybrid");
      if(!sameJson(json(bound),raw))throw Error("程序原话没有绑定当轮本人依据");
      t.reply={...bound,at:ctx.nowMs,mode};
      remember(s,t.actor,ctx.nowMs,"reply",t.id,"我说："+bound.text,.25);
    } else if (raw && typeof raw === "object" && !Array.isArray(raw) && Object.hasOwn(raw,"perspective")) {
      const value = row(raw,"perspective text refs","当时的主观判断");
      const spoken = voice({text:value.text!, refs:value.refs!}, []);
      if (!config.cards?.[t.actor] || t.choice || t.receipt?.chain || !solelyPersonalPast(t.receipt?.scope) ||
          j.refs.length || value.perspective !== "self-impression" || !acceptsImpression(spoken.text,t.input!))
        throw Error("主观回忆超出本轮范围");
      t.reply = {...spoken,at:ctx.nowMs,mode,perspective:"self-impression"};
    } else {
      let spoken=raw,takeIdea:boolean|undefined;
      if(t.receipt?.scene?.idea){
        const v=row(raw,"text refs takeIdea","事件回应");
        if(!config.scenes||typeof v.takeIdea!=="boolean")throw Error("事件回应缺少本人选择");
        spoken={text:v.text!,refs:v.refs!};
        takeIdea=v.takeIdea;
        if(v.takeIdea)config.scenes.adopt(ctx,life,t);
      }
      t.reply = { ...voice(spoken, j.refs), at: ctx.nowMs, mode,...(takeIdea!==undefined?{takeIdea}:{}) };
      remember(s, t.actor, ctx.nowMs, "reply", t.id, "我说：" + t.reply.text, .25);
    }
  } else if(j.task==="planning"){
    settleLocalPlan(life,ctx,s,j,raw);
  } else if(j.task==="reflection"){
    settleReflection(life,ctx,s,j,s.pages[j.owner]!,raw);
  } else if (j.task === "daily") {
    const page = s.pages[j.owner]!;
    if(page.review&&config.voiceBook?.actor===page.actor&&raw&&typeof raw==="object"&&!Array.isArray(raw)){
      const {review,...diaryOnly}=raw;
      raw=diaryOnly;
      if(review!==undefined)page.review.outcome=settleReview(review,reviewForDay(s,config.voiceBook,page.day,
          ctx.getAttribute(STORY) as StoryState,()=>activitySince(ctx,(page.day+1)*DAY_MS-1)),
        page.day,ctx.nowMs,reviewCount(s,page.actor));
    }
    page.result = { ...readPage(config,config.rSeriesReflection?withoutDiaryProposal(raw):dailyReflection(life,ctx,s,j,page,raw), j.refs,ctx), mode };
    page.result.summaries.forEach((entry,i) => remember(s, page.actor, ctx.nowMs, "summary", `${j.id}.${i}`,
      "当日日记派生摘要：" + entry.text, .3));
  } else {
    const frozen=config.schoolPair?.director&&sheet(ctx,Number(j.owner));
    if(frozen)settleSchool(ctx,frozen,raw,mode);
    else settleStory(life, config, ctx, s, j, raw);
  }
  j.status = "done";
  j.error = null;
}

export function changeWork(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, raw: Json,
  verifiedIntention=false) {
  const o = row(raw, "op id task attempt timeline refs value error mode actor appraisalFallback historyFit personaAudit requestMetrics semanticRecall", "任务回执");
  if (o.timeline !== s.timeline) return;
  if(o.op==="omit-contact"){
    row(raw,"op actor timeline","略过主动开口");
    const actor=identifier(o.actor);
    if(config.rSeriesIntents||!contactReady(s,config,actor,ctx.nowMs))throw Error("只能略过当前可选的主动开口");
    const book=config.voiceBook;
    const occasion=book?.actor===actor&&s.intents[actor]?.topic===voiceTopic?
      voiceOccasion(book,s,lifeActor(ctx,actor),ctx.nowMs,ctx.getAttribute(STORY) as StoryState):undefined;
    if(continuesExchange(occasion?.why))takeInitiative(life,config,ctx,s,actor);
    else delete s.intents[actor];
    return;
  }
  if (o.op === "contact") {
    row(raw, "op actor timeline", "上线重判");
    takeInitiative(life, config, ctx, s, identifier(o.actor));
    return;
  }
  if(o.op==="skip-initiative"&&o.actor!==undefined){
    row(raw,"op actor timeline error","跳过未形成草稿的主动表达");
    const actor=identifier(o.actor), pending=s.intents[actor];
    if(!config.rSeriesIntents||o.error!=="budget_required")throw Error("未形成草稿的主动表达只接受额度终态");
    if(pending){
      delete s.intents[actor];
      ctx.note(initiativeSkipNote,{actor,owner:null,reason:o.error,created:pending.at});
    }
    return;
  }
  const id = identifier(o.id);
  const j = Object.hasOwn(s.jobs, id) ? s.jobs[id]! : null;
  if (!j || j.task !== o.task || j.attempt !== integer(o.attempt,"任务代次") || ["done","expired"].includes(j.status)) return;
  if(o.op==="omit-opening"){
    row(raw,"op id task attempt timeline","略过未派发的主动表达");
    if(config.rSeriesIntents||j.task!=="express"||s.turns[j.owner]?.input!==null||continuesExchange(s.turns[j.owner]?.encounter?.occasion?.why)||j.status!=="ready")
      throw Error("不能略过玩家来话或已派发任务");
    j.status="expired";j.error=null;
    return;
  }
  if(o.op==="skip-initiative"){
    row(raw,"op id task attempt timeline error","跳过主动表达");
    const t=s.turns[j.owner];
    if(!config.rSeriesIntents||j.task!=="express"||t?.input!==null||j.status!=="ready"||
      (o.error!=="outside_foreground"&&o.error!=="budget_required"&&o.error!=="player_priority"))throw Error("只能跳过尚未派发的本人主动表达");
    j.status="expired";
    j.error=null;
    ctx.note(initiativeSkipNote,{actor:t.actor,owner:t.id,reason:o.error,created:j.created});
    return;
  }
  if(o.op==="skip-reflection"||o.op==="skip-planning"){
    row(raw,"op id task attempt timeline error","跳过可选认知任务");
    const valid=o.op==="skip-reflection"?config.rSeriesReflection&&j.task==="reflection":config.rSeriesPlanning&&j.task==="planning";
    if(!valid||j.status!=="ready"||(o.error!=="outside_foreground"&&o.error!=="budget_required"))
      throw Error("只能跳过尚未派发的可选认知任务");
    j.status="expired";
    if(j.task==="reflection")ctx.note(reflectionSkipNote,{actor:j.actor,page:j.owner,reason:o.error});
    else ctx.note(planSkipNote,{actor:j.actor,owner:j.owner,reason:o.error});
    return;
  }
  if (obsolete(s, j, ctx.nowMs)) return;
  if (o.op === "retry") {
    row(raw, "op id task attempt timeline", "重试任务");
    if (j.status === "failed") { j.status = "ready"; j.error = null; }
    return;
  }
  if (o.op === "claim") {
    row(raw, "op id task attempt timeline refs historyFit personaAudit", "领取任务");
    if (!eligible(s,j,ctx.nowMs)) return;
    const allowed = allowedRefs(s,j,config.schoolPair&&j.task==="daily"?{reader:ctx,story:ctx.getAttribute(STORY) as StoryState,life}:undefined);
    if (!Array.isArray(o.refs) || o.refs.some(r => typeof r !== "string" || !allowed.includes(r)) ||
        o.refs.length !== new Set(o.refs).size) throw new Error("非法证据范围");
    // An old save may already have turned an ungrounded opening into an
    // expression job. Expire it before dispatch; never revise delivered text.
    const turn=j.task==="express"?s.turns[j.owner]:undefined;
    if(turn?.input===null&&!canReachVoice(config,s,turn.actor,turn.topic,j.created,turn.opening,ctx.getAttribute)){
      j.status="expired";
      return;
    }
    if (o.historyFit !== undefined) {
      if (!config.rSeriesContext || j.task !== "express") throw new Error("该任务不使用近期交流窗口");
      ctx.note("r-series.history-fit",{ owner:j.owner,attempt:j.attempt+1,fit:o.historyFit });
    }
    if (o.personaAudit !== undefined) {
      if (!config.personaDossiers || j.task==="understand"||j.task==="story") throw new Error("该任务不使用共享人格档案");
      if(config.personaGrowth){
        const frozen=(j.task==="daily"||j.task==="reflection"?s.pages[j.owner]?.frame:
          j.task==="planning"?s.plans?.[j.owner]?.frame:s.turns[j.owner]?.frame)?.dossier;
        const audit=row(o.personaAudit,"actor outlet cutoff authorVersion beliefVersion growthVersion viewHash reflectionHash inputHash","人格模型出站");
        if(!frozen||audit.actor!==frozen.actor||audit.cutoff!==frozen.at||audit.authorVersion!==frozen.authorVersion||
          audit.beliefVersion!==frozen.beliefVersion||audit.growthVersion!==dossierGrowthVersion(frozen))
          throw Error("出站人格版本与本次冻结不符");
      }
      ctx.note("r-series.persona-view",{ owner:j.owner,attempt:j.attempt+1,view:o.personaAudit });
    }
    j.refs = o.refs as string[];
    j.attempt++;
    j.status = "running";
    return;
  }
  if (j.status !== "running") return;
  if (o.requestMetrics!==undefined) {
    if(!config.rSeriesContext || j.task!=="express" || o.op!=="fail" && (o.op!=="result" || o.mode!=="model"))
      throw Error("该任务不记录长聊模型用量");
    const metrics=row(o.requestMetrics,"elapsedMs inputTokens outputTokens","长聊模型用量");
    integer(metrics.elapsedMs,"请求耗时");
    for(const v of [metrics.inputTokens,metrics.outputTokens]) if(v!==null) integer(v,"请求 Token");
    ctx.note("r-series.history-usage",{owner:j.owner,attempt:j.attempt,status:o.op,...metrics});
  }
  if (o.op === "fail") {
    row(raw, "op id task attempt timeline error requestMetrics", "任务失败");
    const reason = o.error as Job["error"];
    if (!reason || !(["invalid","unavailable","timeout","interrupted"].includes(reason) ||
        config.rSeriesIntents && ["semantic_conflict","semantic_unknown","intention_infeasible","intention_unwilling","intention_stale","intention_limit","intention_budget","intention_storage"].includes(reason) ||
        reason === "context_insufficient" && ((config.rSeriesContext||config.voiceBook&&s.turns[j.owner]?.encounter?.v===2) && j.task === "express" ||
          config.personaDossiers && (j.task === "daily"||j.task==="reflection"||j.task==="planning")))) throw new Error("无效失败类别");
    j.status = "failed"; j.error = reason;
  } else if (o.op === "result") {
    row(raw, "op id task attempt timeline value mode appraisalFallback requestMetrics semanticRecall", "提交结果");
    if(j.task==="express" && managedIntention(config,s.turns[j.owner]) && !verifiedIntention)
      throw Error("自由意愿走验证后的耐久交付");
    if (o.value === undefined || (o.mode !== "mock" && o.mode !== "model")) throw new Error("返回结果无效");
    const fallback = o.appraisalFallback;
    if (fallback !== undefined && (config.appraisalRules !== experimentalAppraisal || j.task !== "understand" ||
        s.turns[j.owner]?.choice || o.mode !== "mock" ||
        (fallback !== "invalid" && fallback !== "unavailable" && fallback !== "timeout") ||
        !sameJson(o.value,{items:[]}))) throw new Error("事件评价降级回执无效");
    if(o.semanticRecall!==undefined && (!config.rSeriesRecallSemantic||j.task!=="understand"||s.turns[j.owner]?.choice||fallback))
      throw Error("该结果不接受本地语义检索");
    applyResult(life, config, ctx, s, j, o.value, o.mode, fallback,o.semanticRecall===undefined?undefined:readSemanticHint(o.semanticRecall));
  } else throw new Error("未知交流任务操作");
}
