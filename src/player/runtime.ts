import { finishMeeting,meetingState } from "../adapters/first-meeting.ts";
import { firstExchange,hasHeardPlayer,narratorNote } from "./narrator.ts";
import { PresentationClock } from "../app/presentation-clock.ts";
import { observationLiveCue, witnessWorkTable, type WorkTableWitness } from "./observation-live-cue.ts";
import { completedDiaryDates, offlineReviewBook } from "./offline-review.ts";
import { diaryPapers,liveMoments,notePoint,publicBeats,replySlip } from "./town-moments.ts";
import { scrapbookReader } from "./scrapbook.ts";
import { schoolBellAt } from "./town-sound.ts";
import { playerEntries } from "./archive-presentation.ts";
import { presetRates } from "./pace.ts";
import { initialVirtualTime, OnlineSession } from "../app/session.ts";
import { TownCacheConflict } from "../adapters/town-cache.ts";
import { SimulationAdvanceError } from "../core/engine.ts";
import { schoolWatch } from "./school-watch.ts";
import { observeWorld } from "../observation/adapter.ts";
import { perform } from "../observation/interactions.ts";
import { notebookReader } from "../observation/notebook.ts";
import { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { mioWorldConfig } from "../content/asakura-mio.ts";
import { officialTown } from "../app/town-session.ts";
import { TownSaveError } from "../content/town/simulation.ts";
import { encodeArchive, readArchive, townArchive, townDirectory, townWalks } from "./town-view.ts";
import { inspectorPeople, inspectionSources, inspectTownPerson, inspectTownPersonDebug } from "./character-view.ts";
import type { TimelineStore } from "./timeline-book.ts";
import { forkOrigin,timelineBook } from "./timeline-book.ts";
import { readPlayerArchive, visibleEntries } from "../storage/timeline.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import type { HistoryArchive } from "../core/world.ts";
import { startInteractionWorld } from "../interaction/runtime.ts";
import type { TownEntrance } from "./model-entry.ts";
import { mioPlayer } from "./mio.ts";
import { campusWorld } from "../observation/world.ts";
import type { Command } from "../observation/types.ts";
import { checkpointEncoder, LegacyTownSave, readManualRecord, readRuntimeCache, writeManualSave } from "../storage/schemas.ts";
import type { PlaybackMemory } from "../storage/schemas.ts";
import type { RuntimeCacheStore } from "../storage/port.ts";
import { integer, json, sameJson } from "../core/json.ts";
import { recentDialogueWindow } from "../interaction/recent-dialogue.ts";
import { interactionView } from "../interaction/state.ts";
import { IntentRejected } from "../interaction/intention.ts";
import { bindIntention, bindIntentionPreview, commitIntention, previewIntention, previewOfferWindows } from "../adapters/r-series-intention.ts";
import type { Checkpoint } from "../adapters/r-series-commit.ts";
import type { IntentionTrialPort } from "../adapters/r-series-intention-turn.ts";
import { IntentionBudgetFailure } from "../adapters/r-series-intention-budget.ts";
import type { LocalIntentionBudget } from "../adapters/r-series-intention-budget.ts";
import type { TaskPort } from "../model/tasks.ts";
import { localLifeMechanisms } from "../r3/local-life.ts";
import { bindRecollectionBranch,recallBranchKey } from "../interaction/recollection.ts";
import type { SemanticTrialPort } from "../adapters/semantic-recall.ts";
import { selectablePlanOptions } from "../r3/local-plan.ts";
type EndingStore = RuntimeCacheStore & { update?(transform:(raw:string|null)=>string):Promise<string> };
type CheckpointStore = Pick<RuntimeCacheStore,"read"> & Partial<Checkpoint> & { write(text:string): void | Promise<void> };
type RecentDialoguePreference = { turns:number; save(turns:number):boolean };
type LocalIntentionFixture = { service:TaskPort; budget?:LocalIntentionBudget; socialRevisions?:true|"rebooking";
  semanticRank?:SemanticTrialPort["rank"]; recallChoices?:true; replyGist?:true; naturalBoundary?:true|"hybrid";
  world?:"r-series-review.v1"; independentReflection?:true; personalPlanning?:true };

// Only explicit local callers can open the combined review world. The
// shipped browser/desktop path supplies no fixture, including long chat only.
const reviewWorldOptions = {
  rSeriesNaturalBoundary:true,rSeriesSocial:"rebooking",rSeriesRecallDomains:true,rSeriesRecallRandom:"episode",
  rSeriesReplyGist:true,rSeriesRecallBias:"ordinary-apply",rSeriesRecallBudget:"afternoon_slot",
  rSeriesPractice:true,rSeriesEvolution:true,rSeriesPracticeShadow:true,rSeriesPracticeLimits:true,
  rSeriesPracticeFamilies:true,rSeriesPracticeSequences:true,rSeriesPracticeTrial:true,rSeriesPersonaGrowth:true,
} as const;

export const CAMPUS_RUNTIME_KEY = "shoujo.observation.runtime.v1";
export const RUNTIME_KEY = "shoujo.mio.player.runtime.v1";
export { TOWN_RUNTIME_KEY, TOWN_ARCHIVE_KEY, TOWN_TIMELINES_KEY } from "../storage/town-format.ts";
const cacheNotices = {
  ready: "",
  protected: "运行缓存无法读取，原缓存已保留。请在设置中读取可用的手动存档。",
  imported: "自动保存尚未恢复，刷新会丢失本次进度。恢复自动保存会用当前世界替换原缓存。",
  failed: "自动保存写入失败，原缓存未更改。可以保存到文件，或重试用当前世界恢复自动保存。",
  conflict: "另一个页面更新了自动存档，本页没有覆盖。请先导出本页进度，再刷新读取最新自动存档。",
  unavailable: "本机无法自动保存进度。请在设置中手动保存到文件。",
};
// Preview settings and local fixtures must never choose the Windows world or its cache namespace.
function previewWorld(wall:Date,formal:boolean,campusPreview:boolean,opening:boolean,
  recentDialogue:RecentDialoguePreference|undefined,localIntentionFixture:TaskPort|LocalIntentionFixture|undefined,
  localRecollection:boolean|"domains"|"revisions") {
  const startMs = initialVirtualTime(wall.valueOf(), -wall.getTimezoneOffset());
  const trial:LocalIntentionFixture|undefined = formal&&localIntentionFixture ?
    ("respond" in localIntentionFixture ? {service:localIntentionFixture} : localIntentionFixture) : undefined;
  const review=trial?.world==="r-series-review.v1", recollection=review?"revisions":localRecollection;
  if(trial?.independentReflection&&!review)throw Error("独立反思只随明确的整合试玩开启");
  if(trial?.personalPlanning&&!review)throw Error("角色计划只随明确的整合试玩开启");
  if(recollection&&!trial)throw Error("主动回想试玩需要显式本机夹具");
  if(trial?.semanticRank&&recollection!=="domains"&&recollection!=="revisions")
    throw Error("本机语义试玩只与带词群的本人回想对照开放");
  if(trial?.recallChoices&&recollection!=="domains"&&recollection!=="revisions")
    throw Error("本人回想的实际动作试验需要独立的词群回想入口");
  if(trial?.replyGist&&!recollection)throw Error("旧对白回想需要本机试验的主动回想入口");
  const rSeriesContext = formal && (recentDialogue || trial) ?
    {recentTurns:recentDialogue?.turns??recentDialogueWindow.default} : undefined;
  const town = formal ? officialTown(trial&&rSeriesContext ? {rSeriesContext,rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesIntents:true,
    ...(trial.naturalBoundary?{rSeriesNaturalBoundary:trial.naturalBoundary}:{}),
    ...(recollection||trial.socialRevisions?
      {rSeriesLife:localLifeMechanisms,rSeriesSocial:trial.socialRevisions==="rebooking"?"rebooking":
        trial.socialRevisions||recollection==="revisions"?"revisions":true}:{}),
    ...(recollection?{rSeriesRecall:"active",rSeriesRecallDomains:recollection==="domains"||Boolean(trial.semanticRank||trial.recallChoices)}:{}),
    ...(trial.semanticRank?{rSeriesRecallSemantic:true}:{}),
    ...(trial.replyGist?{rSeriesReplyGist:true}:{}),
    ...(trial.recallChoices?{rSeriesRecallBias:"ordinary-apply",rSeriesRecallBudget:"afternoon_slot"}:{}),
    ...(recollection==="revisions"?{rSeriesMemoryRevisions:true}:{}),...(review?reviewWorldOptions:{}),
    ...(trial.independentReflection?{rSeriesReflection:true}:{}),...(trial.personalPlanning?{rSeriesPlanning:true}:{})} :
    rSeriesContext ? { rSeriesContext } : {}) : undefined;
  const definition = town ?? (campusPreview ? undefined : createDivineInteraction(mioWorldConfig()));
  const world = town ? { ...town, life:town.config.life, start:()=>town.start(undefined,!rSeriesContext&&opening?"aoniwa-opening":"aoniwa") } : definition ? { life:definition.config.life, registry:definition.registry, restore:definition.restore,
    start:() => startInteractionWorld(definition.registry,{seed:19,startMs}) } : campusWorld(startMs);
  return {trial,review,recollection,rSeriesContext,town,definition,world};
}

declare const __SHOUJO_DESKTOP__:boolean;
function desktopWorld(opening:boolean,town=officialTown()):ReturnType<typeof previewWorld> {
  return {town,definition:town,trial:undefined,review:false,recollection:false,rSeriesContext:undefined,
    world:{...town,life:town.config.life,start:()=>town.start(undefined,opening?"aoniwa-opening":"aoniwa")}};
}

export function playerRuntime(wall: Date, monotonic: () => number, checkpointStore?: CheckpointStore, campusPreview = false,
  edition:boolean|"opening"|TownEntrance = false, archiveStore?: EndingStore, wallClock: () => number = Date.now, timelineStore?: TimelineStore,
  recentDialogue?:RecentDialoguePreference, localIntentionFixture?:TaskPort|LocalIntentionFixture,
  localRecollection:boolean|"domains"|"revisions"=false) {
  const formal=!!edition;
  const entrance=typeof edition==="object"?edition:undefined;
  const desktop=typeof __SHOUJO_DESKTOP__!=="undefined"&&__SHOUJO_DESKTOP__;
  if((desktop||entrance)&&!entrance?.connection)
    throw Error("请先在标题页验证模型连接。");
  const prepared=entrance&&!entrance.opening?entrance.resume.take(checkpointStore):undefined;
  // A manually recovered game never writes to the unreadable original, even when closing.
  const store=prepared?.manual?undefined:checkpointStore;
  const opening=(edition==="opening"||!!entrance?.opening);
  const {trial,review,recollection,rSeriesContext,town,definition,world}=
    typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__ || entrance ? desktopWorld(opening,prepared?.town) :
      previewWorld(wall,formal,campusPreview,opening,recentDialogue,localIntentionFixture,localRecollection);
  let engine: ReturnType<typeof world.start> | undefined, fault = "", cacheReason = "";
  let cachedTimeline:TimelineOrigin|undefined;
  const playbackMemory:PlaybackMemory={};
  function bindWatch(source:ReturnType<typeof world.start>,saved?:PlaybackMemory["sight"]){
    const policy=town?.options.schoolPair;
    return policy?.supports(source.attribute.bind(source))?schoolWatch(source,world.life,policy,saved):undefined;
  }
  let watch:ReturnType<typeof bindWatch>;
  let cache: keyof typeof cacheNotices = store ? "ready" : "unavailable";
  if (prepared) {
    engine=prepared.engine;
    watch=prepared.watch;
    if(prepared.transfer)playbackMemory.transfer=prepared.transfer;
    if(prepared.arrival)playbackMemory.arrival=prepared.arrival;
    cachedTimeline=prepared.manual?forkOrigin(engine.nowMs,prepared.timeline):prepared.timeline;
  } else if (store) {
    try {
      const source = store.read();
      if (source !== null) {
        if(entrance)throw Error("本机进度与标题页不符，请重新打开游戏。");
        const saved = readRuntimeCache(source,formal&&!rSeriesContext);
        const loaded=world.restore(saved.snapshot);
        if(recollection&&saved.timeline&&loaded.attribute(recallBranchKey)!==null&&loaded.attribute(recallBranchKey)!==saved.timeline.id)
          throw new TownSaveError("主动回想档与运行缓存的活动分支不一致");
        watch=bindWatch(loaded,saved.sight);
        engine=loaded;
        if(saved.transfer)playbackMemory.transfer=saved.transfer;
        if(saved.arrival)playbackMemory.arrival=saved.arrival;
        cachedTimeline = saved.timeline;
      }
    } catch (error) {
      if(formal&&!rSeriesContext)throw error; // A rejected town is never a playable replacement world.
      cache = "protected";
      if (error instanceof TownSaveError || error instanceof LegacyTownSave) cacheReason=error.message;
    }
  }
  const restored = !!engine;
  if(entrance&&opening===restored)throw Error("本机进度与标题页不符，请重新打开游戏。");
  let current = engine ?? world.start();
  let intentionWriting=false;
  let intentionWrite:Promise<void>|undefined;
  const cas=store?.compareAndWrite && store.readAuthority ? {
    read:()=>store.read(),readAuthority:store.readAuthority.bind(store),compareAndWrite:store.compareAndWrite.bind(store),
  } : undefined;
  const intentionPort=typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__ ? undefined : function(bound:typeof current, candidate:NonNullable<typeof town>):IntentionTrialPort {
    const { life }=candidate.config;
    const assertPlayer=()=>{
      if(closed || suspendedAt!==undefined || current!==bound || bound.ended || fault)
        throw new IntentRejected("stale");
      if(!timelines || !cas || cache!=="ready")
        throw new IntentRejected(cache==="conflict"?"stale":"storage");
    };
    const terms=(p:ReturnType<typeof previewIntention>)=>p.terms?
      json({action:p.terms.action,place:p.terms.place,start:p.terms.start,end:p.terms.end,chain:p.terms.chain}):null;
    const localBudget=trial?.budget;
    return {life,...(localBudget?{budget:{track,async bind(job,attempt) {
      assertPlayer();
      const {ledger,purpose}=localBudget, opened=wallClock();
      const s=interactionView(bound), turn=s.turns[job.owner], branch=timelines!.origin.id;
      const page=job.task==="reflection"?s.pages[job.owner]:undefined;
      const plan=job.task==="planning"?s.plans?.[job.owner]:undefined, independent=page??plan;
      const actor=independent?.actor??turn?.actor;
      if(!actor||job.actor!==actor||(job.task==="planning"?!plan:job.task==="reflection"?!page:!turn))throw new IntentRejected("stale");
      const assertLive=async()=>{
        assertPlayer();
        const authoritative=await cas!.readAuthority().catch(cause=>{
          throw new IntentionBudgetFailure("intention_storage","未能核对活动世界",cause);
        });
        assertPlayer();
        const active=interactionView(bound).jobs[job.id];
        if(authoritative===null || authoritative!==cas!.read() || readRuntimeCache(authoritative).timeline?.id!==branch ||
          active?.status!=="running" || active.attempt!==attempt || active.until!==null&&bound.nowMs>=active.until)
          throw new IntentRejected("stale");
        if(plan&&selectablePlanOptions(life,{nowMs:bound.nowMs,getAttribute:bound.attribute.bind(bound)},plan).length<2)
          throw new IntentRejected("stale");
      };
      // A brand-new trial can speak before its first periodic checkpoint.
      if(cas!.read()===null && !await writeCurrent())throw new IntentRejected(cache==="conflict"?"stale":"storage");
      await assertLive();
      const root=await ledger.bind({world:s.timeline,branch,actor,source:independent?job.id:turn!.id,virtualAt:independent?job.created:turn!.at,
        lane:plan?"plan":page?"reflection":turn!.input===null?"proactive":"player",purpose},opened).catch(cause=>{
          throw new IntentionBudgetFailure("intention_storage","无法绑定本轮试验额度",cause);
        });
      return {ledger,root,assertLive,now:wallClock,...(localBudget.meter?{meter:localBudget.meter}:{})};
    }}}:{}),bind(owner,attempt){
      assertPlayer();
      return bindIntentionPreview(bound,timelines!.origin,life,candidate.options,owner,attempt);
    }, windows:ticket=>previewOfferWindows(candidate.restore,ticket), preview:(draft,raw)=>previewIntention(candidate.restore,draft,raw),
    async publish(original,p,proof,mode,signal,checkTime) {
      signal.throwIfAborted();
      assertPlayer();
      if(intentionWriting)throw new IntentRejected("stale");
      intentionWriting=true;
      const finalizing=(async()=>{
        // Only the final write is fenced. Speech and independent verification
        // above run while life continues. Don't overwrite that intervening life.
        const base=bound.snapshot();
        if(!await writeCurrent())throw new IntentRejected(cache==="conflict"?"stale":"storage");
        signal.throwIfAborted();
        assertPlayer();
        const live=bindIntention(cas!,bound,life,candidate.options,original.ticket.identity.sourceId,original.work.attempt);
        if(!sameJson(json(live.ticket.identity),json(original.ticket.identity)) || live.heard!==original.heard ||
            !sameJson(json(live.offers),json(original.offers)))throw new IntentRejected("stale");
        const available=previewIntention(candidate.restore,live,p.draft.voice ?
          json({say:p.draft.voice.text,refs:p.draft.voice.refs,intention:p.draft.intention,
            ...(p.draft.voice.programVoice?{programVoice:p.draft.voice.programVoice}:{})}) : {silence:true});
        if(!sameJson(terms(p),terms(available)))throw new IntentRejected("stale");
        checkTime?.();
        const committed=await track(commitIntention(cas!,candidate.restore,live,available,proof,mode,wallClock()).catch(error=>{
          if(error instanceof IntentRejected)throw error;
          // A failed acknowledgement can also mean the write got through but
          // wasn't observed. Keep this tab from writing its pre-commit world back.
          cache=error instanceof TownCacheConflict?"conflict":"protected";
          if(cache==="protected")cacheReason="约定写入的结果暂时未知，请重开核对";
          stamp="";
          throw new IntentRejected(cache==="conflict"?"stale":"storage");
        }));
        if(committed.status!=="committed")throw new IntentRejected("stale");
        try {bound.installPersistedContinuation(base,committed.engine);}
        catch {
          cache="protected";
          cacheReason="约定已写入，但没有应用到本页，请重开核对";
          stamp="";
          throw new IntentRejected("storage");
        }
        stamp=currentStamp();
      })();
      intentionWrite=track(finalizing);
      try { await finalizing; }
      finally { intentionWriting=false;intentionWrite=undefined; }
    }};
  };
  let suspendedAt:number|undefined;
  let witnessedSince = current.nowMs, currentWitness: WorkTableWitness|undefined;
  if(!restored)watch=bindWatch(current);
  const sight=()=>watch&&(watch.sight.seen.length||watch.sight.target!=="lead")?watch.sight:undefined;
  let live=liveMoments(current);
  let readBook=scrapbookReader(current);
  function dropObservationWitness(){watch?.sample(false);witnessedSince=current.nowMs;currentWitness=undefined;live=liveMoments(current);}
  // Holds belong to one world. A late release from a discarded reader or
  // model must never checkpoint a different engine or branch.
  function worldPresentation():PresentationClock {
    const owner=new PresentationClock(monotonic,()=>{if(owner===presentation)checkpoint();});
    return owner;
  }
  let presentation=worldPresentation();
  const eligibleNow=()=>presentation.eligibleNow();
  function bindGame(bound=current) {
    return definition && mioPlayer(bound,definition,() => {
      if (bound !== current || closed) return;
      automatic = true;
      checkedRevision = -1;
      checkpoint();
    },intentionPort&&trial&&town?{service:trial.service,port:intentionPort(bound,town),
      ...(review?{review:true}:{}),
      ...(trial.semanticRank?{semantic:{life:town.config.life,rank:trial.semanticRank}}:{})}:undefined,
      // Historical research fixtures inject deterministic program ports and test
      // intervening life by design. Only an explicitly metered real trial is a provider wait.
      trial && trial.budget?.meter?.source!=="model" ? undefined :
        ()=>bound===current&&!closed?presentation.hold("model"):()=>{});
  }
  let game = bindGame();
  if(entrance&&game&&cache!=="protected"&&!current.ended){
    game.enterTown(entrance.connection);
  }
  if (restored) {game?.recoverAbandonedGeneration();game?.deferPastJobs(current.nowMs);}
  const life = () => game?.life() ?? world.life;
  let clock = new OnlineSession(current, eligibleNow()), book = notebookReader(current, life());
  let transparent=false;
  let inspection:{engine:typeof current;revision:number;sources:ReturnType<typeof inspectionSources>}|undefined;
  let inspected:{at:number;id:string;value:ReturnType<typeof inspectTownPerson>}|undefined;
  function inspectPerson(id:string) {
    if (!transparent) return null;
    if (!inspection || inspection.engine!==current || inspection.revision!==current.historySize) {
      inspection={engine:current,revision:current.historySize,sources:inspectionSources(current)};
      inspected=undefined;
    }
    if (!inspected || inspected.id!==id || inspected.at!==current.nowMs)
      inspected={id,at:current.nowMs,value:inspectTownPerson(current,life(),id,inspection.sources)};
    return inspected.value;
  }
  // While closing the desktop host must wait for real commits, not just the synchronous
  // calls that enqueue them. Keep browser checkpoint/fork policy and file schemas intact.
  const pendingIO=new Set<Promise<unknown>>();
  function track<T>(job:Promise<T>) {
    pendingIO.add(job);
    const done=()=>{pendingIO.delete(job);};
    void job.then(done,done);
    return job;
  }
  let timelineWriteFailed=false,timelineGeneration=0;
  const trackedTimeline=timelineStore && {read:()=>timelineStore.read(),write:(data:string)=>{
    const generation=++timelineGeneration;
    try {
      const job=timelineStore.write(data);
      if (job) return track(job.then(()=>{
        if(generation===timelineGeneration)timelineWriteFailed=false;
      },error=>{
        if(generation===timelineGeneration)timelineWriteFailed=true;
        throw error;
      }));
      timelineWriteFailed=false;
    } catch(error) {timelineWriteFailed=true;throw error;}
  }};
  const timelines = formal ? timelineBook(current,life,()=>transparent,cachedTimeline,trackedTimeline) : undefined;
  if(recollection&&timelines)bindRecollectionBranch(current,timelines.origin.id);
  const offlineReview=offlineReviewBook();
  const writtenDates=()=>completedDiaryDates(game?.journal().diaryEntries??[]);
  let archives: HistoryArchive[] = [], archived: typeof current | undefined, encodedArchives:string[]=[];
  let archiveNotice="";
  // Until the shared shelf commits, keep every ending available for manual export.
  const pendingEndings=new Map<string,HistoryArchive>();
  function readShelf(raw:string|null):string[] {
    const entries:unknown=JSON.parse(raw??"[]");
    if (!Array.isArray(entries) || !entries.every(entry=>typeof entry==="string")) throw Error("结局档案格式无效");
    return entries;
  }
  const fullArchives=new WeakMap<HistoryArchive,HistoryArchive>();
  const ordinaryArchives=new WeakMap<HistoryArchive,HistoryArchive>();
  if (archiveStore) {
    try {
      encodedArchives=readShelf(archiveStore.read()); archives=encodedArchives.map(readArchive);
    } catch { archiveStore=undefined; archiveNotice="旧结局档案无法读取，原记录已保留。"; }
  }
  let busy = false, batchError = "", automatic = true, checkedRevision = -1, closed = false;
  let remaining=0,paceBacklog=false;
  let interactionDone: Promise<void> | undefined;
  async function interact<T>(run: (active: NonNullable<typeof game>) => Promise<T> | T, configuring = false): Promise<T> {
    if (current.ended) throw new Error("这一段人生已结束。你可以读档，或回看人生档案。");
    if (closed || suspendedAt!==undefined || fault || !game || busy || intentionWriting || presentation.reason && presentation.reason!=="reading" && !configuring)
      throw new Error(fault || "请等待当前操作结束。");
    // Settle already elapsed online time before preparing a player's request,
    // never inside the model transaction where it could invalidate its own evidence.
    tick(false);
    if(fault || current.ended)throw Error(fault || "这一段人生已结束。");
    busy = true;
    let finish!: () => void;
    interactionDone = new Promise<void>(resolve => {finish=resolve;});
    const active = game;
    try { return await run(game); }
    catch (error) {
      if (error instanceof SimulationAdvanceError) fault = "世界停在最后成功的一刻，可导出进度或读档。";
      throw error;
    } finally {
      active.idle();
      busy = false;
      interactionDone = undefined; finish();
      if (active === game && !closed) checkpoint();
    }
  }
  function tick(dispatch=true): void {
    if (closed || fault || suspendedAt !== undefined || intentionWriting || presentation.reason) return;
    if (game?.advancing) { clock = new OnlineSession(current,eligibleNow()); return; }
    try {
      let due=false;
      if(game?.living){
        const elapsed=clock.elapsed(eligibleNow());
        if(!current.paused&&!current.ended){
          // Only time earned *before* a request may remain. PresentationClock
          // excludes the entire wait; no repayment of model or sleep latency.
          // A pause can bisect a long pulse at a decision. Preserve earned
          // time, but drain that balance gradually rather than jumping on resume.
          const earned=elapsed*current.rate("online");
          const spend=paceBacklog?Math.min(remaining,earned):remaining;
          const target=current.nowMs+spend+earned;
          due=game.stepLive(target);
          remaining=current.ended?0:remaining-spend+(target-current.nowMs);
          if(!remaining)paceBacklog=false;
        }
      }else{
        remaining=0;paceBacklog=false;
        clock.pulse(eligibleNow());
        if(dispatch&&!busy&&game&&(!trial||!current.paused)&&checkedRevision!==current.historySize){
          checkedRevision=current.historySize;
          due=game.ready();
        }
      }
      if(dispatch&&due&&!busy&&automatic&&game)
        void interact(g=>g.drain()).catch(()=>{batchError="交流任务中断，可在交流记录中重试。";});
    }
    catch (error) {
      if (!(error instanceof SimulationAdvanceError)) throw error;
      fault = "世界暂停在最后成功的一刻。请在设置中保存进度或读取其他存档。";
    }
  }
  const encodeCheckpoint=checkpointEncoder();
  let stamp = "", saveGeneration = 0;
  let writing=false, queued=false;
  function currentStamp() { return [watch?.sight.target,watch?.sight.seen.length,current.nowMs,current.historySize,current.paused,current.rate("online"),Boolean(presentation.reason)].join(":"); }
  function writeCurrent(leaving=false): boolean | Promise<boolean> {
    if (!store || fault) return false;
    const generation=++saveGeneration, target=currentStamp();
    const result=(ok:boolean,error?:unknown)=>{
      if(generation===saveGeneration) {
        cache=ok?"ready":error instanceof TownCacheConflict?"conflict":"failed";
        if(!ok)stamp="";
      }
      return ok;
    };
    try {
      stamp=target;
      const job=store.write(encodeCheckpoint(current,{checkpointWallMs:suspendedAt ?? wallClock(),
        ...(!leaving&&presentation.reason?{presentationBlocked:true as const}:{}),
        ...playbackMemory,...(sight()?{sight:sight()!}:{}),
        ...(timelines ? {timeline:timelines.origin} : {})}));
      return job ? track(job.then(()=>result(true),error=>result(false,error))) : result(true);
    } catch (error) {
      return result(false,error);
    }
  }
  const endingRecords=()=>[...archives,...pendingEndings.values()];
  function retainEnding(a:HistoryArchive) {
    const encoded=encodeArchive(a);
    if (endingRecords().some(existing=>encodeArchive(existing)===encoded ||
        encodeArchive({...existing,entries:visibleEntries(existing.entries,false)})===encoded ||
        [true,false].some(mode=>encodeArchive({...existing,entries:playerEntries(existing.entries,mode)})===encoded))) return;
    const entry=encodeArchive(a,false);
    pendingEndings.set(entry,a);
    const store=archiveStore;
    if (!store) { if (!archiveNotice) archiveNotice="本页的结局档案可以下载保留。"; return; }
    const failure=()=>{archiveNotice="新结局档案目前只在本页保留。可从「档案」下载，已有记录仍在。";};
    function append(raw:string|null) {
      const latest=readShelf(raw);
      if (latest.includes(entry)) return raw!;
      // Validate the whole latest shelf before replacing it. An invalid old entry must not be lost.
      for (const row of latest) readArchive(row);
      const file=JSON.stringify([...latest,entry]);
      if (file.length>2_000_000) throw Error("结局档案容量不足");
      return file;
    }
    function accept(file:string) {
      const after=readShelf(file);
      const seen=new Map(encodedArchives.map((key,i)=>[key,archives[i]!]));
      const result=after.map(row=>seen.get(row)??pendingEndings.get(row)??readArchive(row));
      for (const row of after) pendingEndings.delete(row);
      encodedArchives=after; archives=result;
      if (!pendingEndings.size) archiveNotice="";
    }
    try {
      if (store.update) void track(store.update(append).then(accept).catch(failure));
      else { // Embedded/test stores are single-owner adapters; web archives always use update.
        const file=append(store.read()); store.write(file); accept(file);
      }
    } catch { failure(); }
  }
  function rememberEnding():void {
    if (formal && current!==archived && game?.ending()) {
      retainEnding(townArchive(current,life(),true)!);
      archived=current;
    }
  }
  function checkpoint(force = false): void {
    if (closed || intentionWriting) return;
    rememberEnding();
    if(cache!=="ready"||!force&&formal&&stamp===currentStamp())return;
    // Collapse ordinary autosaves during a slow commit. Never defer import,
    // suspend, closing or the explicit recovery/conflict paths.
    if(formal&&!trial&&!force&&suspendedAt===undefined){
      if(writing){queued=true;return;}
      const job=writeCurrent();
      if(typeof job!=="boolean"){
        writing=true;
        void job.then(()=>{
          writing=false;
          if(queued){queued=false;checkpoint();}
        });
      }
    }else void writeCurrent();
  }
  // Only page shutdown and an OS suspend park the simulation. Hiding or
  // minimizing a live window does not change the clock or its authorizations.
  function suspend() {
    if(closed||suspendedAt!==undefined)return;
    tick(false);
    dropObservationWitness();
    suspendedAt=wallClock();
    if(remaining>0)paceBacklog=true;
    if(trial)game?.idle();
    if(game?.advancing)game.cancelGeneration();
    checkpoint();
  }
  async function resume():Promise<void>{
    if(intentionWrite)await intentionWrite.catch(()=>{});
    if(closed||suspendedAt===undefined)return;
    suspendedAt=undefined;
    clock=new OnlineSession(current,eligibleNow());
    if(presentation.reason)checkpoint(true);
  }
  async function settled(signal?:AbortSignal) {
    // Closing is not permission for a hidden provider result or a new paid retry.
    if(presentation.has("model") && !intentionWriting)game?.cancelGeneration();
    // Invoked only by a desktop close handshake, after suspend(). An existing
    // interaction can still commit results in its finally block, including archive IO.
    await interactionDone;
    while (pendingIO.size && !signal?.aborted) await Promise.allSettled([...pendingIO]);
    if (signal?.aborted || suspendedAt===undefined) return;
    // The observer's presentation transfer can change even with a paused clock.
    if(cache==="ready")await writeCurrent(true);
    while (pendingIO.size && !signal?.aborted) await Promise.allSettled([...pendingIO]);
    if (!signal?.aborted && (fault || cache!=="ready" || pendingEndings.size || timelineWriteFailed))
      throw new Error("当前进度尚未全部保留，可回到游戏手动导出。");
  }
  function canRecover(): boolean {
    return !fault && !intentionWriting && (cache === "imported" || cache === "failed");
  }
  function holdView(reason:"story"|"reading"|"explore") {
    if(closed || suspendedAt!==undefined || !game || intentionWriting || game.advancing)return;
    tick(false);
    if(!current.ended&&!fault)return presentation.hold(reason);
  }
  // One ephemeral lease for a new 3D visit. It is never a pause command or a save flag.
  let releaseOpening=opening&&!restored&&!fault&&cache!=="protected"?presentation.hold("reading"):undefined;
  if(releaseOpening)clock=new OnlineSession(current,eligibleNow());
  else if(opening)finishMeeting(current);
  return {
    playbackMemory,
    get opening(){return !!releaseOpening;},
    get awaitingFirstLine(){return !!releaseOpening&&!hasHeardPlayer(current);},
    meeting:()=>meetingState(current),
    firstExchange:()=>firstExchange(current),
    narrator:()=>narratorNote(current,life()),
    finishOpening(){finishMeeting(current);releaseOpening?.();releaseOpening=undefined;},
    get watch(){return watch;},
    follow(id:string){
      if(releaseOpening||!watch||watch.sight.target===id)return;
      dropObservationWitness();watch.follow(id);
    },
    mioView:()=>observeWorld(current,life()),
    // Reading stops elapsed wall time, not an explicit action in the open sheet.
    holdReading:()=>holdView("reading"),
    holdMap:()=>holdView("story"),
    // A visit is not a pause command or a simulated journey. Do not
    // interrupt a conversation or another presentation.
    holdExploration(){
      if(busy||presentation.reason)return;
      const release=holdView("explore");
      if(release)dropObservationWitness();
      return release;
    },
    acquirePresentationHold(reason:"story") {
      const release=holdView(reason);
      if(!release)throw Error("当前无法开始剧情。");
      return release;
    },
    get presentationHold(){return presentation.reason;},
    sceneLine(view:ReturnType<typeof observeWorld>,visible:boolean){
      if(!formal||suspendedAt!==undefined||view.time!==current.nowMs)return;
      if(view.town?.id!=="lead")return;
      return live(view,visible,monotonic(),id=>readBook.parcels().some(g=>g.uses.some(u=>u.id===id))||
        readBook.opportunities().some(o=>o.steps.some(step=>step.id===id)));
    },
    diaryPapers(date:string){
      return formal?diaryPapers(current,Date.parse(date+"T00:00:00Z")):[];
    },
    scrapbook(){return formal?(watch?.scrapbook(readBook())??readBook()):[];},
    parcels(){return formal?readBook.parcels():[];},
    opportunities(){return formal?readBook.opportunities():[];},
    // Read the public prop of this witnessed fact once, when opening the scene.
    // The current HUD might instead be showing the player's private pencil note.
    witnessedPaper(factId:string) {
      if(!formal||!currentWitness)return;
      return publicBeats(current,currentWitness.due,currentWitness.due).find(beat=>beat.point===factId)?.paper;
    },
    replySlip(id:string){
      if(formal)return replySlip(current,id);
    },
    notePoint(source:{id:string}|{turn:string}){
      if(formal)return notePoint(current,source);
    },
    observationCue(view = observeWorld(current,life())){
      if (!formal || suspendedAt !== undefined || view.time !== current.nowMs) return;
      if(watch&&watch.sight.target!=="lead")return;
      currentWitness=witnessWorkTable(view)??currentWitness;
      return observationLiveCue(current,view,timelines?.origin.id ?? "online",witnessedSince,currentWitness);
    },
    dropObservationWitness,
    cancelModelGeneration() {
      if(closed || intentionWriting || !presentation.has("model"))return;
      game?.cancelGeneration();
    },
    get recentDialogueTurns(){return rSeriesContext?.recentTurns;},
    setRecentDialogueTurns(turns:number) {
      if (!rSeriesContext || !recentDialogue) throw Error("当前入口没有启用长对话试验");
      rSeriesContext.recentTurns=integer(turns,"近期对话轮数",recentDialogueWindow.min,recentDialogueWindow.max);
      return recentDialogue.save(turns);
    },
    get returnReview(){return offlineReview.card;}, dismissReview:offlineReview.dismiss,reviewPoint:offlineReview.point,
    get game() { return game; }, get busy() { return busy || intentionWriting; }, get ended() { return current.ended; }, formal,
    interact, activate() { automatic = true; },
    advanceTime(delta:number) {
      if(releaseOpening)throw Error("当前世界时间已暂缓。");
      return interact(async g=>{
        automatic=true;
        const from=current.nowMs,before=writtenDates();
        remaining=0;paceBacklog=false;
        try {await g.advance(delta);}
        finally {clock=new OnlineSession(current,eligibleNow());}
        if(!timelines||current.ended)return;
        offlineReview.begin(from,()=>before);
        offlineReview.complete(current.nowMs,writtenDates,timelines.publicRange,(a,b)=>publicBeats(current,a,b),true);
        dropObservationWitness();
      });
    },
    bellAt:(at:number)=>!!game?.aoniwa&&schoolBellAt(current,at),
    suspend, resume, settled,
    close() {
      if (closed) return;
      suspend(); game?.close(); presentation.clear(); checkpoint(true); closed=true;
    },
    observe: () => {
      const view=observeWorld(current,life(),watch?.sight.target);
      return presentation.reason?{...view,presentationHeld:true}:view;
    },
    notebook: () => book(),
    walks: (id:string) => formal ? townWalks(current,life(),id) : undefined,
    town: () => formal ? townDirectory(current,life()) : Object.entries(life().places).filter(([id]) => life().edges.some(e => e.to === id))
      .map(([, p]) => ({label:p.label,lines:""})),
    timelines:timelines && { choices:timelines.choices, day:timelines.day, file:timelines.file },
    openArchiveFile(source:string) {
      if (!timelines) throw Error("请在正式小镇打开人生档案");
      const imported=readPlayerArchive(source);
      if (imported.kind==="timeline") return timelines.importTimeline(imported.value);
      retainEnding(imported.value);
      return null;
    },
    inspectorPeople:()=>transparent ? inspectorPeople.map(p=>({...p})) : [],
    inspectPerson,
    inspectDecisionDebug:(id:string)=>transparent && formal ? inspectTownPersonDebug(current,life(),id) : null,
    get archiveNotice() { return [archiveNotice,timelines?.notice].filter(Boolean).join(" "); },
    get transparent(){return transparent;},
    setTransparent(value:boolean){transparent=formal && value;inspected=undefined;inspection=undefined;},
    archives: () => endingRecords().map(a=>{
      const memo=transparent?fullArchives:ordinaryArchives;
      if (!memo.has(a)) memo.set(a,{...a,entries:playerEntries(a.entries,transparent)});
      return memo.get(a)!;
    }),
    archiveFile: (a:HistoryArchive) => encodeArchive({...a,entries:playerEntries(a.entries,transparent)}),
    get cacheNotice() {
      return fault || (cache==="protected" && cacheReason
        ? "运行缓存无法读取："+cacheReason+"。原缓存已保留，请读取可用的手动存档。"
        : cacheNotices[cache]);
    },
    get notice() {
      return this.cacheNotice || batchError || game?.pairProblem || "";
    },
    get canRecoverCache() { return canRecover(); },
    recoverCache() {
      if (!canRecover()) return false;
      tick(false);
      return writeCurrent();
    },
    tick, checkpoint,
    submit(command: Command) {
      if(releaseOpening)throw Error("当前世界时间已暂缓。");
      tick(false);
      if (fault) throw new Error(fault);
      if(intentionWriting)throw new Error("正在确认这轮安排的写入。");
      if(presentation.reason && presentation.reason!=="reading" && command.type!=="rate" && command.type!=="pause")throw Error("当前世界时间已暂缓。");
      if(closed||suspendedAt!==undefined)throw Error("游戏已暂缓。");
      if(command.type==="rate"&&(command.channel!=="online"||!presetRates.includes(command.rate)))
        throw Error("请选择 1、6、12 或 24 倍速。");
      if (game && (command.type === "say" || command.type === "intervene")) throw new Error("请使用澪的交流或神权入口。");
      try {
        if(trial && command.type==="pause" && command.paused)game?.idle();
        const result = perform(current, life(), command);
        if(result.accepted&&command.type==="pause"&&command.paused&&remaining>0)paceBacklog=true;
        if (result.accepted) checkpoint();
        return result;
      } catch (error) {
        if (error instanceof SimulationAdvanceError) { fault = "世界已暂停，请保存进度或读取其他存档。"; throw new Error(fault); }
        throw error;
      }
    },
    // Export/read is not a request to start an autonomous or paid interaction.
    save() { tick(false); return writeManualSave(current.snapshot(),timelines?.origin,playbackMemory.transfer,playbackMemory.arrival,sight()); },
    load(source: string) {
      if (busy || intentionWriting) throw new Error("请等待当前操作结束后读档。");
      const data = readManualRecord(source,formal&&!rSeriesContext), loaded = world.restore(data.snapshot);
      if(recollection&&data.timeline&&loaded.attribute(recallBranchKey)!==null&&loaded.attribute(recallBranchKey)!==data.timeline.id)
        throw new TownSaveError("主动回想档不属于所声明的存档分支");
      const loadedWatch=bindWatch(loaded,data.sight);
      const branch=timelines&&forkOrigin(loaded.nowMs,data.timeline);
      if(recollection&&branch)bindRecollectionBranch(loaded,branch.id);
      const nextGame=bindGame(loaded);
      let nextBook:typeof book;
      try {
        nextGame?.recoverAbandonedGeneration();
        nextGame?.deferPastJobs(loaded.nowMs);
        nextBook=notebookReader(loaded,nextGame?.life()??world.life);
        rememberEnding();
        if(branch)timelines!.switchTo(loaded,branch);
      } catch(error) {nextGame?.close();throw error;}

      // Install the complete replacement before retiring the old game. Clearing
      // a live reading hold would synchronously persist a half-switched world.
      const previous=game;
      current=loaded;game=nextGame;watch=loadedWatch;
      presentation=worldPresentation();releaseOpening=undefined;
      if(data.transfer)playbackMemory.transfer=data.transfer;else delete playbackMemory.transfer;
      if(data.arrival)playbackMemory.arrival=data.arrival;else delete playbackMemory.arrival;
      dropObservationWitness();
      offlineReview.clear();
      remaining=0;paceBacklog=false;
      stamp="";
      clock=new OnlineSession(current,eligibleNow());
      book=nextBook;readBook=scrapbookReader(current);
      // The imported history remains deferred, but new online days must settle normally.
      automatic = true; checkedRevision = -1; batchError = "";
      fault = "";
      if (cache === "protected") cache = "imported";
      previous?.close();
      checkpoint(true);
    },
  };
}
export type PlayerRuntime = ReturnType<typeof playerRuntime>;
