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
import { STORY,reconsiderChoice } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { inviteAgain,canInvite,lastOf } from "../../content/town/episodes.ts";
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
import { NOTE,MODE,COMMIT,DELIVERY,KEEP_MEMO,live,log,person,type Cue,type Entry,type PersonId,type TurnNote,type View } from "./types.ts";
import { check,turnResult,words } from "./protocol.ts";
import { ledger,surroundings } from "./memory.ts";
import { asleep,available,candidates,occasion,isInvitation,canMeet,invitationPolicy } from "./opportunities.ts";
import { growth,judge,judgment,nightly,review,revision,settledJudgment } from "./review.ts";
import { DIARY,registerDiary,verifyDiary } from "./diary.ts";

export type Ticket={actor:PersonId;timeline:string;at:number;cursor:number;version:Entry["v"]};
export function ticket(r:View,actor:PersonId):Ticket{
  return {actor,timeline:stateOf(r).timeline,at:r.nowMs,cursor:r.journalCursor,version:3};
}
export type Decision=Ticket&{value:Json;error?:string}&(
  {kind:"turn";cue:Cue}|{kind:"judge";night:boolean}|{kind:"review"|"growth";day:number});
const record=(ctx:SimulationContext,entry:Entry)=>ctx.note(NOTE,entry);

// The action alone is not permission; require a present commitment in her
// own words. The text being copied, guesses and reported speech never vote.
function memoClause(text:string){
  const clause=text.replace(/不用担心|别担心|不会忘记|不会忘|忘不了/gu,"");
  // Denying reluctance isn't a commitment: a separate "我现在就写" can be.
  if(!clause||/^(?:我)?(?:并|倒|也)?不是不(?:想|愿意|打算|肯|会)/u.test(clause))return "neutral";
  const later=/改天|以后|回头|下次再|之后再|再说|再想|等.+再|稍后|晚点|待会|过会|明天|有空|先等/u;
  const uncertain=/也许|可能|看情况|如果|假如|考虑|犹豫|好像|大概|开玩笑|反悔|划掉|擦掉|作废/u;
  if(/[不没别]|拒绝|算了/u.test(clause)||later.test(clause)||uncertain.test(clause))return "veto";
  if(/[?吗]|么$|能否|是否|想过|以前|上次|昨天|当时|你说|你让我|让[你他她]|她说/u.test(clause))return "neutral";

  // A polite reply ("嗯，我听见了") has no writing act. Conversely, a
  // request ("你写下来") has no first-person commitment or completed note.
  const verb=/(?:写|抄|记)(?:下|在|到|上|好|进|完|便签|了|啦|哦|吧|$)|留(?:张|个|一张|下.*便签)/u;
  const promise=/^(?:嗯|好[的吧呀]?|行|那)?(?:我(?:会|来|愿意|可以|现在|这就|马上|先|就|已经|帮你|替你|给你|把|将|在|写|抄|记|留)|现在|这就|马上)/u;
  const done=/^(?:我)?(?:已经|刚刚?|都)?(?:写|抄|记)(?:下(?:来)?|上|好|完)(?:了|啦|咯)/u;
  return verb.test(clause)&&(promise.test(clause)||done.test(clause))?"now":"neutral";
}
function acceptsMemo(say:string){
  const spoken=say.normalize("NFKC").replace(/「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|"[^"]*"/gu,"")
    .replace(/[^\S\n]/gu,"");
  const votes=spoken.split(/[,。.!;:、…\n]|(?<=\?)|但是|可是|不过|但|只是/u).map(memoClause);
  return votes.includes("now")&&!votes.includes("veto");
}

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

function commit(ctx:SimulationContext,life:LifeConfig,options:InteractionOptions,d:Decision){
  const {actor,at,timeline,cursor}=d;
  check(live(ctx)&&person(actor)&&sameJson(json(ticket(ctx,actor)),json({actor,at,timeline,cursor,version:d.version})));
  const entries=log(ctx),id="mind-"+cursor,base={id,v:3 as const,actor,at,timeline};
  if(d.kind==="turn"){
    const {cue}=d;
    check(cue.actor===actor&&!asleep(ctx,life,actor));
    if(cue.scene==="voice"){
      check(actor==="lead"&&Array.isArray(cue.incoming)&&cue.incoming.length&&cue.incoming.every(line=>words(line,480)===line));
      words(cue.incoming.join("\n"),480);
    }else{
      const matches=(social:boolean)=>sameJson(json(cue),json(occasion(ctx,life,entries,social)??null));
      check(!cue.incoming&&(enrolled(ctx)&&matches(true)||matches(false)));
    }
    const {site,public:outside}=surroundings(ctx,life,actor);
    const result=d.value===null?null:turnResult(d.value,cue);
    const t:TurnNote={kind:"turn",cue,result,place:site};
    if(!result)t.error=d.error??"unavailable";
    else{
      const {action}=result.do;
      const selected=action?candidates(ctx,life,cue,entries).find(c=>c.candidateId===action):undefined;
      const refusal=/^(?:算了|不去|没空|不行|不了|不想去|不去了|再说)(?:了|吧|啊)?[。!！…]*$/u.test(result.say);
      const needsYes=isInvitation(action)||action==="accept_invite";
      if(action&&(!selected||needsYes&&(!result.say||refusal)||action==="decline_invite"&&!result.say||
        action===KEEP_MEMO&&!acceptsMemo(result.say)))t.ignored=action;
      if(selected?.offer&&!t.ignored)t.offer=selected.offer;
      if(cue.scene==="voice"&&!result.say)t.pause=outside?"glance":"pause";
      if(selected?.slot||selected?.cancel){
        const delivery:Delivery={at,status:"quiet",booking:null,reason:null};
        bookActivity(ctx,life,{actor,id},{choice:selected.slot?"solo":"cancel",peer:null,
          plan:selected.slot??null,cancel:selected.cancel??null},delivery);
        if(delivery.booking&&selected.slot)t.booking={id:delivery.booking,time:selected.slot.time};
        if(delivery.reason)t.ignored=selected.candidateId;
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
    const packet=judgment(entries,ledger(ctx,life,actor,entries),d.night,3,false,s.since);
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
    const value=review(d.value,nightly(actor,day,entries,sources,false,s.since));
    page.result={diary:value.diary,mode:"model",refs:[],summaries:[]};
    job.status="done";job.attempt++;job.error=null;
    storeState(ctx,s);
    record(ctx,{...base,kind:"review",day,value});
  }else{
    check(d.kind==="growth"&&page.result?.mode==="model");
    const packet=growth(actor,day,s.since,entries,sources);
    check(packet);
    record(ctx,{...base,kind:"growth",day,patch:d.value===null?null:revision(d.value,packet)});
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
    result.do.beat==="drop"&&first?.kind==="turn"&&first.result?.do.beat==="drop"||
    action==="accept_invite"||action==="decline_invite";
  const acceptance=action==="accept_invite"&&previous?.kind==="heard"&&
    previous.actor===peer&&previous.peer===actor&&previous.listeners.includes(actor);
  const receipt:Delivery={at,status:"heard",booking:null,reason:null};
  const policy=acceptance&&t.v===3?invitationPolicy(ctx,life,entries,actor,peer):undefined;
  if(acceptance&&first?.kind==="turn"&&first.offer&&isInvitation(previous.action)){
    if((!policy||policy.allowed.has(first.offer.action))&&canMeet(ctx,life,actor,peer,first.offer))
      bookActivity(ctx,life,{id:t.id,actor},{choice:"accept",peer,plan:first.offer,cancel:null},receipt);
    else receipt.reason="unavailable";
  }
  record(ctx,{kind:"heard",v:t.v,id:"heard-"+ctx.journalCursor,at,actor,timeline,turn:t.id,root,peer,place,listeners:audience,
    ...receipt.booking?{booking:receipt.booking}:{},...receipt.reason?{blocked:receipt.reason}:{},
    say:missed?"":result.say,whisper,action,depth,stop,missed});
  if(acceptance&&previous.action==="send_invite"){
    const story=ctx.getAttribute(STORY) as StoryState,cause=lastOf(story,"lunch-apart","friend-heard");
    if(cause&&(!policy||policy.answer)&&canInvite(story,"seat"))inviteAgain(ctx,life,"seat",cause.id);
  }
}

// Independent acceptance supersedes willingness scoring, never the path/slot checks.
export const consent:ChoiceGate=({ctx,chain},slot)=>{
  if(chain.id!=="episode-seat"||!live(ctx))return;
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

export function verifyMind(snapshot:EngineSnapshot,life:LifeConfig){
  if(!snapshot.journal.some(h=>[COMMIT,NOTE,DELIVERY,MODE,DIARY].includes(h.id))&&
    !snapshot.world.events.some(e=>e.id===DELIVERY||String(e.payload).startsWith("pair-mind-")))return;
  const space=new Earshot(),entries:Entry[]=[];
  const s=snapshot.world.attributes[STATE] as InteractionState;
  verifyDiary(snapshot,s);
  const turns=new Map<string,Entry>(),pending=new Set<string>();
  const departures=new Map<string,number>();
  let outstanding:Entry|undefined;
  const seen=new Set<string>();
  for(const [index,h] of snapshot.journal.entries()){
    if(h.id==="life.action")space.observe(h.payload as Fact);
    if(h.id===NOTE){
      const e=h.payload as Entry;
      check(!outstanding&&(e.v===1||e.v===2||e.v===3)&&e.timeline===s.timeline&&person(e.actor)&&e.at===h.atMs&&h.kind==="note");
      check(!seen.has(e.id));
      seen.add(e.id);
      outstanding=e;
      if(e.kind==="turn"){
        check(e.cue.actor===e.actor&&!turns.has(e.id)&&
          (e.cue.scene==="voice"?e.actor==="lead"&&e.owner&&e.cue.incoming?.length:!e.cue.incoming)&&
          (e.cue.scene!=="peer"||person(e.cue.peer)&&e.actor!==e.cue.peer));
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
          // of her words. Earlier saves may predate the stricter consent rule.
          if(e.result?.do.action===KEEP_MEMO&&e.ignored)check(!turn.reply?.takeIdea&&turn.receipt?.scene?.idea!=="memo");
          if(e.result?.do.action===KEEP_MEMO&&!e.ignored){
            check(e.cue.scene==="voice"&&e.result.say&&turn.sent?.paper&&turn.pointedAt&&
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
      check(e&&e.actor===d.actor&&e.at===d.at&&e.at===h.atMs&&d.timeline===s.timeline&&d.version===e.v&&d.kind===e.kind&&
        e.id==="mind-"+d.cursor&&Number.isSafeInteger(d.cursor)&&d.cursor>=0);
      if(e.kind==="turn"&&d.kind==="turn"){
        const value=d.value===null?null:turnResult(d.value,d.cue);
        if(e.result?.do.volume==="whisper"&&value&&d.cue.scene==="voice")value.do.volume="whisper";
        check(sameJson(json(value),json(e.result))&&sameJson(json(e.cue),json(d.cue)));
      }else{
        // IDs are stable receipts. Their original numeric suffix is not a physical offset.
        const r:View={nowMs:e.at,journalCursor:d.cursor,getAttribute:id=>snapshot.world.attributes[id]!,
          historyBetween:(from,to,ids)=>snapshot.journal.slice(0,index).filter(x=>x.atMs>=from&&x.atMs<=to&&ids.has(x.id))};
        if(e.kind==="judge"&&d.kind==="judge"){
          const story=snapshot.world.attributes[STORY] as StoryState;
          const count=e.observations??story.observations.length;
          check(Number.isSafeInteger(count)&&count>=0&&count<=story.observations.length);
          const all=ledger({...r,getAttribute:id=>id===STORY?
            {...story,observations:story.observations.slice(0,count)}:r.getAttribute(id)},life,e.actor,entries,e.at,e.v!==3);
          check(d.value===null?e.changes.length===0:sameJson(json({changes:e.changes}),d.value));
          settledJudgment(e,entries,all);
        }else if((e.kind==="review"||e.kind==="growth")&&d.kind===e.kind){
          check(e.day===d.day&&e.day===Math.floor(e.at/DAY_MS)-1);
          const src=ledger(r,life,e.actor,entries,(e.day+1)*DAY_MS-1,e.v!==3);
          if(e.kind==="review"){
            const today=src.filter(x=>Math.floor(x.at/DAY_MS)===e.day&&x.kind!=="card"&&x.kind!=="diary");
            const moods=[...src.map(x=>({id:x.id})),{id:"opening-phone"}];
            check(s.pages["d-"+e.actor+"-"+e.day]?.result?.diary===e.value.diary&&
              sameJson(json(e.value),json(review(d.value,{actor:e.actor,today,moods}))));
          }else{
            const packet=growth(e.actor,e.day,s.since,entries,src);
            check(packet&&sameJson(json(e.patch),json(d.value===null?null:revision(d.value,packet))));
          }
        }else check(false);
      }
      entries.push(e);
      outstanding=undefined;
    }else if(h.id===DELIVERY){
      check(outstanding?.kind==="heard"&&outstanding.turn===h.payload);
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
  check(!outstanding&&!pending.size&&!departures.size);
}
