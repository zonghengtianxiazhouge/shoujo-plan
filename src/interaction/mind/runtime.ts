import type { RestoreJournal } from "../../core/restore-journal.ts";
import { DAY_MS } from "../../core/clock.ts";
import { json,sameJson,type Json } from "../../core/json.ts";
import type { SimulationContext,SimulationRegistry } from "../../core/registry.ts";
import type { EngineSnapshot } from "../../core/world.ts";
import { MINUTE,type LifeConfig } from "../../life/types.ts";
import { lifeActor,lifeEnvironment,storyLifeEffects } from "../../life/runtime.ts";
import { location } from "../../life/places.ts";
import type { ChoiceGate } from "../../story/graph.ts";
import { bookActivity } from "../pair-life.ts";
import type { Delivery } from "../school-days.ts";
import { STORY,reconsiderChoice,signal } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { inviteAgain,lastOf } from "../../content/town/episodes.ts";
import { circulation } from "../../content/town/map.ts";
import { castIds } from "../../content/town/cast.ts";
import { stateOf,storeState,STATE } from "../state.ts";
import { newJob,type InteractionOptions,type InteractionState,type Turn } from "../types.ts";
import { remember } from "../memory.ts";
import { mayRevise,submitted } from "../delivery.ts";
import { profile } from "../context.ts";
import { shareTopic } from "../relationship.ts";
import { enrolled } from "../school-days.ts";
import { Earshot } from "../school-hearing.ts";
import type { Fact } from "../../life/types.ts";
import { schoolPair } from "../../content/town/school-pair.ts";
import { NOTE,MODE,COMMIT,DELIVERY,KEEP_MEMO,live,log,person,type Cue,type Entry,type PersonId,type TurnNote,type TurnResult,type View } from "./types.ts";
import { check,turnResult,words } from "./protocol.ts";
import { recallPool,rehearsal } from "./recollection.ts";
import { audience } from "./audience.ts";
import { settledRevision } from "./growth.ts";
import { ledger,moods,surroundings,personal } from "./memory.ts";
import { asleep,available,candidates,occasion,storySeat } from "./opportunities.ts";
import { isInvitation,proposal } from "./agency.ts";
import { growth,judge,judgment,nightly,review,revision,settledJudgment } from "./review.ts";
import { registerDiary,verifyDiary } from "./diary.ts";

export type Ticket={actor:PersonId;timeline:string;at:number;cursor:number;version:Entry["v"]};
export function ticket(r:View,actor:PersonId):Ticket{
  return {actor,timeline:stateOf(r).timeline,at:r.nowMs,cursor:r.journalCursor,version:3};
}
export type Decision=Ticket&{value:Json;error?:string}&(
  {kind:"turn";cue:Cue;recalled?:string[]}|{kind:"judge";night:boolean}|{kind:"review"|"growth";day:number});
const record=(ctx:SimulationContext,entry:Entry)=>ctx.note(NOTE,entry);

// Project only the delivered line into the established conversation / diary UI.
// These two job records describe local hearing and delivery, not two API calls.
function publish(ctx:SimulationContext,life:LifeConfig,options:InteractionOptions,own:string,t:TurnNote){
  const s=stateOf(ctx),at=ctx.nowMs,actor="lead",input=t.cue.incoming?.join("\n")??null;
  const prior=s.turns[own],job=s.jobs["u-"+own];
  if(t.cue.queued||t.cue.retry){
    check(prior&&prior.input===input&&prior.pointedAt===t.cue.pointedAt&&!prior.receipt&&job);
    if(t.cue.queued)check(!t.cue.retry&&job.status==="running"&&sameJson(job.mindLines,t.cue.incoming));
    else check(mayRevise(s,own));
  }else check(!prior);
  const turn:Turn=prior??{actor,id:own,at,input,topic:input? "":shareTopic,choice:null,rolls:[],receipt:null,reply:null,frame:null};
  if(t.cue.sent!==undefined){
    check(!prior&&!t.cue.sent.service&&input);
    turn.sent=submitted(t.cue.sent,t.cue.pointedAt);
    if(turn.sent.replaces)check(mayRevise(s,turn.sent.replaces));
  }
  if(t.cue.pointedAt){
    check(input&&options.scenes?.canPoint(ctx.getAttribute,actor,t.cue.pointedAt,turn.at));
    turn.pointedAt=t.cue.pointedAt;
  }
  s.turns[own]=turn;
  if(input){
    const j=job??newJob("u-"+own,own,actor,"understand",at,at+options.replyWindowMin*MINUTE);
    if(!t.cue.queued)j.attempt++; // A queued message was already claimed by the scheduler.
    j.status=t.result?"done":"failed";j.error=t.result?null:t.error==="invalid"?"invalid":"unavailable";
    s.jobs[j.id]=j;
  }
  if(t.result){
    if(input){
      turn.receipt={at,meanings:[],disposition:"已听见",moodChange:0,trustChange:0,chain:null};
      remember(s,actor,at,"heard",own,"神明原话："+input,.25);
    }else s.lastInitiated[actor]=at;
    const v=newJob("v-"+own,own,actor,"express",at,at+options.replyWindowMin*MINUTE);
    v.attempt=1;v.status="done";s.jobs[v.id]=v;
    turn.frame={profile:profile(life,options,ctx,s,actor),recent:[],evidence:[]};
    if(t.result.say){
      turn.reply={at,mode:"model",text:t.result.say,refs:[]};
      remember(s,actor,at,"reply",own,"我说："+t.result.say,.25);
      if(t.result.do.action===KEEP_MEMO&&!t.ignored){
        check(options.scenes&&turn.sent?.paper&&turn.pointedAt&&turn.receipt);
        turn.receipt.scene={fact:turn.pointedAt,idea:"memo"};
        turn.reply.takeIdea=true;
        // Publish the same single fact as the local notebook, scoped to the
        // exact episode. Its public payload carries a turn ID, never the quote.
        options.scenes.adopt(ctx,life,turn);
      }
    }else turn.silence={at,mode:"model"};
    delete s.intents[actor];
  }
  storeState(ctx,s);
}

// At commit and restore, use the same audience and forgetting rules as at
// request time. Membership in the source ledger alone is not permission.
function verifyTurnEvidence(r:View,life:LifeConfig,entries:Entry[],cue:Cue,result:TurnResult|null,ids?:string[]){
  if(ids===undefined&&!(result?.say&&cue.actor==="lead"&&cue.scene==="peer"))return;
  check(result);
  const own=ledger(r,life,cue.actor,entries);
  const social=audience(cue,entries,own);
  check(!social||social.permits(result));
  if(ids===undefined)return;
  check(Array.isArray(ids)&&ids.length>0&&ids.length<=5&&new Set(ids).size===ids.length&&
    ids.every(id=>typeof id==="string"&&id.length>0&&id.length<=96));
  const eligible=recallPool(social?.events??own,r.nowMs,rehearsal(entries,cue.actor,r.nowMs));
  check(ids.every(id=>eligible.some(x=>x.id===id)));
}

// Decisions can write other notes before their receipt, and some life events
// write notes without a terminal event. Mark the actual ticket boundary.
const BEGIN_DECISION="mind.v1.begin";
function commit(ctx:SimulationContext,life:LifeConfig,options:InteractionOptions,d:Decision){
  const {actor,at,timeline,cursor}=d;
  check(live(ctx)&&person(actor)&&sameJson(json(ticket(ctx,actor)),json({actor,at,timeline,cursor,version:d.version})));
  ctx.note(BEGIN_DECISION,null);
  const entries=log(ctx),id="mind-"+cursor,base={id,v:3 as const,actor,at,timeline};
  if(d.kind==="turn"){
    const {cue}=d;
    check(cue.actor===actor&&!asleep(ctx,life,actor));
    if(cue.scene==="voice"){
      check(actor==="lead"&&!cue.peer&&!cue.notice&&!cue.planning&&Array.isArray(cue.incoming)&&cue.incoming.length&&cue.incoming.every(line=>words(line,480)===line));
      words(cue.incoming.join("\n"),480);
    }else{
      const matches=(social:boolean)=>sameJson(json(cue),json(occasion(ctx,life,entries,social)??null));
      check(!cue.incoming&&(enrolled(ctx)&&matches(true)||matches(false)));
    }
    const {site,public:outside}=surroundings(ctx,life,actor);
    const result=d.value===null?null:turnResult(d.value,cue);
    const t:TurnNote={kind:"turn",cue,result,place:site};
    verifyTurnEvidence(ctx,life,entries,cue,result,d.recalled);
    if(d.recalled!==undefined){
      const story=ctx.getAttribute(STORY) as StoryState;
      t.observations=story.observations.length;
      t.facts=story.facts.length;
      t.recalled=d.recalled;
    }
    if(!result)t.error=d.error??"unavailable";
    else{
      const {action,plan}=result.do;
      const selected=!action?undefined:plan?proposal(ctx,life,cue,plan,action,entries):
        candidates(ctx,life,cue,entries).find(c=>c.candidateId===action);
      // Dialogue may be a joke, a lie, or a quotation. It is never parsed as
      // consent. Only the participant's typed decision can settle an offer.
      const spoken=isInvitation(action)||action==="accept_invite"||action==="decline_invite"||action===KEEP_MEMO;
      if(action&&(!selected||spoken&&!result.say||action==="accept_invite"&&result.do.confirm!=="accept"||
        action===KEEP_MEMO&&result.do.confirm!=="write_now"))t.ignored=action;
      if(selected?.offer&&!t.ignored)t.offer=selected.offer;
      if(cue.scene==="voice"&&!result.say)t.pause=outside?"glance":"pause";
      if(selected?.choose&&!t.ignored){
        if(selected.choose(ctx))t.decision=selected.label;
        else t.ignored=selected.candidateId;
      }
      if(!t.ignored&&(selected?.slot||selected?.cancel)){
        const delivery:Delivery={at,status:"quiet",booking:null,reason:null};
        bookActivity(ctx,life,{actor,id},{choice:selected.slot?"solo":"cancel",peer:null,
          plan:selected.slot??null,cancel:selected.cancel??null},delivery);
        if(delivery.booking&&selected.slot)t.booking={id:delivery.booking,time:selected.slot.time};
        if(delivery.reason)t.ignored=selected.candidateId;
        else if(selected.cancel)t.decision=selected.label;
      }
      if(cue.notice)check(!result.say);
      if(cue.scene==="voice"&&outside&&result.say){
        result.do.volume="whisper";
        check([...result.say].length<=80);
      }
      if(result.mood?.delta)storyLifeEffects(life,ctx,actor,id,{mood:{ease:result.mood.delta*({light:2,medium:4,high:8}[result.mood.intensity])}});
    }
    if(cue.scene==="voice"||cue.scene==="solo"&&actor==="lead"&&result?.say){
      t.owner=cue.queued??cue.retry??(cue.scene==="voice"?"talk-":"initiative-mind-")+cursor;
      publish(ctx,life,options,t.owner,t);
    }
    record(ctx,{...base,...t});
    if(result&&cue.notice&&!t.ignored&&result.do.action)reconsiderChoice(ctx,cue.notice);
    if(result&&cue.scene==="peer")ctx.scheduleAt(at+MINUTE,DELIVERY,id);
    return;
  }
  const s=stateOf(ctx);
  if(d.kind==="judge"){
    check(actor==="lead");
    const packet=judgment(entries,ledger(ctx,life,actor,entries),d.night,s.since);
    check(packet);
    record(ctx,{...base,kind:"judge",dayGate:true,through:packet.through,
      observations:(ctx.getAttribute(STORY) as StoryState).observations.length,changes:d.value===null?[]:judge(d.value,packet)});
    return;
  }
  const day=d.day,end=(day+1)*DAY_MS,key="d-"+actor+"-"+day,page=s.pages[key],job=s.jobs[key];
  check(page&&job&&end<=ctx.nowMs&&ctx.nowMs<end+DAY_MS);
  const sources=ledger(ctx,life,actor,entries,end-1);
  if(d.kind==="review"){
    check(!page.result&&job.status==="ready");
    const value=review(d.value,nightly(actor,day,entries,sources,s.since));
    page.result={diary:value.diary,mode:"model",refs:[],summaries:[]};
    job.status="done";job.attempt++;job.error=null;
    storeState(ctx,s);
    record(ctx,{...base,kind:"review",day,value});
  }else{
    check(d.kind==="growth"&&(page.result&&job.status==="done"||job.status==="ready"&&!page.result));
    const packet=growth(actor,day,s.since,entries,sources);
    check(packet);
    const patch=d.value===null?null:revision(d.value,packet);
    if(patch?.influence){
      const {key,direction}=patch.influence;
      check(Object.hasOwn(lifeActor(ctx,actor).traits,key));
      // A small tendency in ordinary life, not permission or a forced act.
      storyLifeEffects(life,ctx,actor,id,{},{},{[key]:direction==="more"?1:-1});
      signal(ctx,["actor:"+actor+":trait:"+key]);
    }
    record(ctx,{...base,kind:"growth",day,patch});
  }
}

function listeners(space:Earshot,actor:PersonId,peer:PersonId,place:string,whisper:boolean,say:string,missed:boolean){
  if(missed)return [];
  if(whisper||!say)return [peer];
  return [peer,...castIds.filter(id=>{
    if(id===actor||id===peer)return false;
    const active=space.active.get(id);
    return active?.size&&[...active.values()].every(f=>f.place===place&&!f.route&&!f.origin&&!f.counterpart&&schoolPair.earshot?.includes(f.action));
  })];
}
function deliver(ctx:SimulationContext,life:LifeConfig,id:Json){
  const entries=log(ctx),t=entries.find(e=>e.id===id);
  check(t?.kind==="turn"&&t.cue.peer&&t.result&&t.place&&t.at+MINUTE===ctx.nowMs&&
    !entries.some(e=>e.kind==="heard"&&e.turn===id));
  const {actor,cue,place,result,timeline}=t,peer=t.cue.peer,at=ctx.nowMs;
  const root=cue.root??t.id,depth=cue.depth??1,whisper=result.do.volume==="whisper";
  const missed=![actor,peer].every(a=>available(ctx,life,a)&&location(lifeActor(ctx,a))===place);
  const space=new Earshot();
  if(!missed&&!whisper&&result.say)
    for(const h of ctx.historyBetween(0,at,new Set(["life.action"])))space.observe(h.payload as Fact);
  const audience=listeners(space,actor,peer,place,whisper,result.say,missed);
  const previous=entries.find(e=>e.id===cue.key);
  const first=previous?.kind==="heard"?entries.find(e=>e.id===previous.turn):undefined;
  const action=missed||t.ignored?null:result.do.action;
  const stop=missed||!result.say||result.do.beat==="leave"||depth>=8||
    !isInvitation(action)&&result.do.beat==="drop"&&first?.kind==="turn"&&first.result?.do.beat==="drop"||
    action==="accept_invite"||action==="decline_invite";
  const acceptance=action==="accept_invite"&&previous?.kind==="heard"&&
    previous.actor===peer&&previous.peer===actor&&previous.listeners.includes(actor);
  const receipt:Delivery={at,status:"heard",booking:null,reason:null};
  if(acceptance&&first?.kind==="turn"&&first.offer&&isInvitation(previous.action)){
    bookActivity(ctx,life,{id:t.id,actor},{choice:"accept",peer,plan:first.offer,cancel:null},receipt);
  }
  record(ctx,{kind:"heard",v:t.v,id:"heard-"+ctx.journalCursor,at,actor,timeline,turn:t.id,root,peer,place,listeners:audience,
    ...receipt.booking?{booking:receipt.booking}:{},...receipt.reason?{blocked:receipt.reason}:{},
    say:missed?"":result.say,whisper,action,depth,stop,missed});
  if(acceptance&&previous.action==="send_invite"){
    const story=ctx.getAttribute(STORY) as StoryState,cause=lastOf(story,"lunch-apart","friend-heard");
    if(cause&&storySeat(ctx,peer,actor))inviteAgain(ctx,life,"seat",cause.id);
  }
}

// Independent acceptance supersedes willingness scoring, never the path/slot checks.
export const consent:ChoiceGate=({ctx,chain},slot)=>{
  // A pair-mind chain was created by a delivered acceptance (or a private
  // plan). It has no further personality roll, only the actual slot check.
  if(chain.id.startsWith("pair-mind-"))
    return {kind:"branch",on:slot?"accept":"decline",reasons:[slot?"planned":"no-feasible-slot"],evidence:[],...slot?{slot}:{}};
  if(chain.id!=="episode-seat")return;
  const yes=log(ctx).some(e=>e.kind==="heard"&&e.at===chain.origin&&e.actor==="chinatsu"&&e.action==="accept_invite"&&!e.missed);
  if(yes&&slot)return {kind:"branch",on:"accept",reasons:["mutual-consent"],evidence:[],slot};
  return {kind:"branch",on:"decline",reasons:[yes?"no-feasible-slot":"no-consent"],evidence:[]};
};

export function registerMind(reg:SimulationRegistry,life:LifeConfig,options:InteractionOptions){
  registerDiary(reg);
  reg.registerBehavior({id:MODE,run(ctx,raw){check(lifeEnvironment(ctx).circulation===circulation&&typeof raw==="boolean");}});
  reg.registerBehavior({id:COMMIT,run(ctx,raw){commit(ctx,life,options,raw as Decision);}});
  reg.registerEvent({id:DELIVERY,handle(ctx,raw){deliver(ctx,life,raw);}});
}

function prefix<T extends {at:number}>(rows:T[],count:number|undefined,at:number){
  check(count!==undefined&&Number.isSafeInteger(count)&&count>=0&&count<=rows.length&&
    (!count||rows[count-1]!.at<=at)&&(count===rows.length||rows[count]!.at>=at));
  return rows.slice(0,count);
}

export function verifyMind(snapshot:EngineSnapshot,life:LifeConfig,history:RestoreJournal){
  const s=snapshot.world.attributes[STATE] as InteractionState;
  verifyDiary(history,s);
  if(![COMMIT,NOTE,DELIVERY,MODE,BEGIN_DECISION].some(id=>history.has(id))&&
    !snapshot.world.events.some(e=>e.id===DELIVERY||String(e.payload).startsWith("pair-mind-")))return;
  const space=new Earshot(),entries:Entry[]=[];
  const turns=new Map<string,Entry>(),pending=new Set<string>();
  const departures=new Map<string,number>();
  let outstanding:Entry|undefined,start:number|undefined,online=false;
  const seen=new Set<string>();
  for(const [index,h] of history.entries("life.action",MODE,BEGIN_DECISION,NOTE,COMMIT,DELIVERY)){
    if(h.id===MODE){
      check(h.kind==="behavior"&&typeof h.payload==="boolean"&&start===undefined&&!outstanding);
      online=h.payload;
    }else if(h.id===BEGIN_DECISION){
      check(online&&h.kind==="note"&&h.payload===null&&start===undefined&&!outstanding);
      start=index;
    }
    if(h.id==="life.action")space.observe(h.payload as Fact);
    if(h.id===NOTE){
      const e=h.payload as Entry;
      check(!outstanding&&e.v===3&&e.timeline===s.timeline&&person(e.actor)&&e.at===h.atMs&&h.kind==="note");
      check(!seen.has(e.id));
      seen.add(e.id);
      outstanding=e;
      check(e.kind==="heard"?start===undefined&&e.id==="heard-"+index:start!==undefined);
      if(e.kind==="turn"){
        check(e.cue.actor===e.actor&&!turns.has(e.id)&&
          (e.cue.scene==="voice"?e.actor==="lead"&&e.owner&&e.cue.incoming?.length:!e.cue.incoming)&&
          (e.cue.scene!=="peer"||person(e.cue.peer)&&e.actor!==e.cue.peer));
        if(e.decision)check(e.result?.do.action&&!e.ignored&&words(e.decision)===e.decision);
        if(e.offer)check(!e.ignored&&e.cue.scene==="peer"&&e.result?.say&&
          e.result.do.action==="send_invite_"+e.offer.action&&life.actions[e.offer.action]?.place===e.offer.place&&e.offer.time>e.at);
        if(e.pause)check(e.cue.scene==="voice"&&e.result?.say===""&&(e.pause==="pause"||e.pause==="glance"));
        turns.set(e.id,e);
        if(e.result&&e.cue.scene==="peer")pending.add(e.id);
        if(e.booking){
          const story=snapshot.world.attributes[STORY] as StoryState;
          const c=story.active[e.booking.id]??story.archive[e.booking.id];
          check(c&&e.booking.id==="pair-"+e.id&&e.result?.do.action?.startsWith("plan_solo_")&&
            (story.definitions[c.definition+"@"+c.version]?.nodes.agreed?.offer?.earliest??-1)===Math.ceil((e.booking.time-e.at)/MINUTE));
          if(e.booking.time-31*MINUTE>snapshot.world.nowMs)departures.set(e.booking.id,e.booking.time-31*MINUTE);
        }
        if(e.owner){
          const turn=s.turns[e.owner];
          check(turn&&turn.actor===e.actor&&turn.input===(e.cue.incoming?.join("\n")??null));
          if(e.cue.queued)check(e.cue.queued===e.owner&&!e.cue.retry&&turn.pointedAt===e.cue.pointedAt&&
            sameJson(s.jobs["u-"+e.owner]?.mindLines,e.cue.incoming));
          if(e.result)check((turn.reply?.text??"")===e.result.say&&(turn.reply?.at??turn.silence?.at)===e.at);
          // Validate the original delivered receipt, not a new interpretation
          // of her words. The quote is not the write decision.
          if(e.result?.do.action===KEEP_MEMO&&e.ignored)check(!turn.reply?.takeIdea&&turn.receipt?.scene?.idea!=="memo");
          if(e.result?.do.action===KEEP_MEMO&&!e.ignored){
            check(e.cue.scene==="voice"&&e.result.say&&e.result.do.confirm==="write_now"&&turn.sent?.paper&&turn.pointedAt&&
              turn.pointedAt===e.cue.pointedAt&&turn.receipt?.scene?.idea==="memo"&&turn.receipt.scene.fact===turn.pointedAt&&
              turn.reply?.mode==="model"&&turn.reply.takeIdea===true);
          }
        }
      }else if(e.kind==="heard"){
        const t=turns.get(e.turn);
        check(pending.delete(e.turn)&&t?.kind==="turn"&&t.result&&t.at+MINUTE===e.at&&t.actor===e.actor&&
          t.cue.peer===e.peer&&t.place===e.place&&e.whisper===(t.result.do.volume==="whisper")&&
          e.say===(e.missed?"":t.result.say)&&e.action===(e.missed||t.ignored?null:t.result.do.action)&&
          sameJson(e.listeners,listeners(space,e.actor,e.peer,e.place,e.whisper,e.say,e.missed)));
        if(e.action==="accept_invite")check(t.result.do.confirm==="accept"&&e.say);
        if(e.booking){
          const invite=entries.find(x=>x.id===t.cue.key);
          check(e.action==="accept_invite"&&!e.blocked&&e.booking==="pair-"+t.id&&invite?.kind==="heard"&&
            invite.actor===e.peer&&invite.peer===e.actor&&invite.listeners.includes(e.actor)&&isInvitation(invite.action));
          const sent=turns.get(invite.turn),story=snapshot.world.attributes[STORY] as StoryState;
          const c=story.active[e.booking]??story.archive[e.booking];
          check(sent?.kind==="turn"&&sent.offer&&c?.origin===e.at);
          const slot=story.definitions[c.definition+"@"+c.version]?.nodes.agreed?.offer;
          check(slot&&slot.action===sent.offer.action&&sameJson(slot.places,[sent.offer.place])&&
            sameJson(slot.actors,[e.peer,e.actor])&&slot.earliest===Math.ceil((sent.offer.time-e.at)/MINUTE));
          if(sent.offer.time-31*MINUTE>snapshot.world.nowMs)departures.set(e.booking,sent.offer.time-31*MINUTE);
        }
      }
    }else if(h.id===COMMIT){
      const d=h.payload as Decision,e=outstanding;
      check(online&&start!==undefined&&h.kind==="behavior"&&d.cursor===start);
      for(let i=start;i<index;i++){
        const note=snapshot.journal[i]!;
        check(note.kind==="note"&&note.atMs===h.atMs);
      }
      check(e&&e.actor===d.actor&&e.at===d.at&&e.at===h.atMs&&d.timeline===s.timeline&&d.version===e.v&&d.kind===e.kind&&
        e.id==="mind-"+start);
      const r:View={...history.reader(e.at,start),journalCursor:start,getAttribute:id=>snapshot.world.attributes[id]!};
      const historical=(observations:number|undefined,facts?:number):View=>{
        const story=r.getAttribute(STORY) as StoryState;
        const past={...story,observations:prefix(story.observations,observations,e.at),
          facts:facts===undefined?story.facts:prefix(story.facts,facts,e.at)};
        return {...r,getAttribute:id=>id===STORY?past:r.getAttribute(id)};
      };
      if(e.kind==="turn"&&d.kind==="turn"){
        if(d.cue.remind)check(d.cue.key.endsWith(":"+d.cue.remind));
        const value=d.value===null?null:turnResult(d.value,d.cue);
        if(e.result?.do.volume==="whisper"&&value&&d.cue.scene==="voice")value.do.volume="whisper";
        check(sameJson(json(value),json(e.result))&&sameJson(json(e.cue),json(d.cue)));
        check(sameJson(e.recalled,d.recalled));
        if(e.recalled!==undefined)check(e.facts!==undefined&&e.observations!==undefined);
        else check(e.facts===undefined&&e.observations===undefined);
        verifyTurnEvidence(e.recalled!==undefined?historical(e.observations,e.facts):r,life,entries,e.cue,value,e.recalled);
      }else{
        if(e.kind==="judge"&&d.kind==="judge"){
          const all=ledger(historical(e.observations),life,e.actor,entries,e.at);
          check(d.value===null?e.changes.length===0:sameJson(json({changes:e.changes}),d.value));
          settledJudgment(e,entries,all);
        }else if((e.kind==="review"||e.kind==="growth")&&d.kind===e.kind){
          check(e.day===d.day&&e.day===Math.floor(e.at/DAY_MS)-1);
          const src=ledger(r,life,e.actor,entries,(e.day+1)*DAY_MS-1);
          if(e.kind==="review"){
            const today=src.filter(x=>!x.example&&Math.floor(x.at/DAY_MS)===e.day&&x.kind!=="card"&&x.kind!=="diary");
            const available=moods(entries,e.actor,(e.day+1)*DAY_MS-1,src,s.since);
            check(sameJson(json(e.value),json(review(d.value,{actor:e.actor,today,moods:available}))));
          }else{
            const p=personal(entries,e.actor,e.at,s.since);
            const prior=entries.slice().reverse().find(a=>a.kind==="growth"&&a.actor===e.actor);
            const last=prior?.kind==="growth"?prior.day:Math.floor(s.since/DAY_MS)-1;
            check(last<e.day);
            check(sameJson(json(e.patch),json(settledRevision(d.value,e.actor,p.version,p.changes,src,last))));
          }
        }else check(false);
      }
      entries.push(e);
      outstanding=undefined;
      start=undefined;
    }else if(h.id===DELIVERY){
      // An accepted line can arrive after the connection closes.
      check(h.kind==="event"&&outstanding?.kind==="heard"&&outstanding.turn===h.payload&&outstanding.at===h.atMs);
      entries.push(outstanding);
      outstanding=undefined;
    }
  }
  for(const event of snapshot.world.events)if(event.id===DELIVERY){
    const id=String(event.payload);check(pending.delete(id)&&turns.get(id)!.at+MINUTE===event.atMs);
  }
  for(const event of snapshot.world.events)if(event.id==="pair.departure"&&String(event.payload).startsWith("pair-mind-")){
    check(departures.get(String(event.payload))===event.atMs);
    departures.delete(String(event.payload));
  }
  check(start===undefined&&!outstanding&&!pending.size&&!departures.size);
}
