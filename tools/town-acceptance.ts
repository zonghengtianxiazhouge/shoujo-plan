import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import type { officialTown } from "../src/app/town-session.ts";
import { castIds } from "../src/content/town/cast.ts";
import { supportActions, supportPlan, type Support } from "../src/content/town/interventions.ts";
import { townEnding } from "../src/content/town/simulation.ts";
import { crisisIds } from "../src/content/town/stories.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { EngineSnapshot, HistoryEntry } from "../src/core/world.ts";
import { COMMIT, type Receipt } from "../src/divine/protocol.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { HOUR, type Fact, type Person } from "../src/life/types.ts";
import { readManualRecord, writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { opening } from "./current-opening.ts";

type Town = ReturnType<typeof officialTown>;
type Session = ReturnType<typeof bindMioSession>;
type Credit = {id:string; at:number; amount:number; before:number; after:number; source:Receipt["source"]};
type Offer = {id:string; at:number; support:Support};
type Intervention = Credit | Offer;
type Oracle = (text:string)=>Promise<{status:string}>;
const balance=(e:SimulationEngine)=>(e.attribute("life.person.lead") as Person).resources.cny!;
const record=(row:HistoryEntry)=>row.payload&&typeof row.payload==="object"&&!Array.isArray(row.payload)?row.payload:null;

function verifyCredit(rows:HistoryEntry[],credit:Credit) {
  const {id,at,amount,before,after,source}=credit;
  const commits=rows.filter(row=>row.id===COMMIT&&row.kind==="behavior"&&record(row)?.id===id);
  assert.equal(commits.length,1,id);
  const commit=commits[0]!;
  assert.equal(commit.atMs,at,id);
  assert.equal(record(commit)?.source,source,id);
  assert.deepEqual(record(commit)?.plan,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:amount}]},id);
  // Engine notes precede the behavior receipt. Another transaction at the
  // same virtual millisecond must not be counted as this gift's credit.
  const beforeCommit=rows.slice(0,rows.indexOf(commit));
  const notes=beforeCommit.slice(beforeCommit.map(row=>row.id).lastIndexOf(COMMIT)+1);
  const credits=notes.filter(row=>row.id==="life.resource"&&row.kind==="note"&&row.atMs===at)
    .map(record).filter(p=>p?.actor==="lead"&&p.resource==="cny"&&p.source==="divine-resource");
  assert.equal(credits.length,1,id);
  assert.equal(after,before+amount,id);
  assert.partialDeepStrictEqual(credits[0],{delta:amount,balance:after},id);
}

// Select the route once. A rejected oracle call is never a direct grant.
export async function gift(engine:SimulationEngine,id:string,amount:number,oracle?:Oracle):Promise<Credit> {
  const {powers}=divineView(engine);
  assert.ok(powers.includes("resource"),id);
  assert.equal(outcome(engine,id),"unknown",id);
  const before=balance(engine),cursor=engine.historySize,at=engine.nowMs;
  const submit=powers.includes("oracle")?oracle:undefined;
  if(submit)assert.equal((await submit("给澪 "+amount+" 元")).status,"applied",id);
  else directPower(engine,id,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:amount}]});
  const source=submit?"wish":"direct";
  const credit={id,at,amount,source,before,after:balance(engine)} satisfies Credit;
  assert.equal(outcome(engine,id),"applied",id);
  assert.partialDeepStrictEqual(divineView(engine).receipts[id],{at,source,chains:[]},id);
  verifyCredit(engine.historyTail(engine.historySize-cursor),credit);
  return credit;
}

export function invite(engine:SimulationEngine,id:string,support:Support):Offer {
  const at=engine.nowMs;
  assert.equal(outcome(engine,id),"unknown",id);
  const receipt=directPower(engine,id,supportPlan(support,at,id));
  assert.partialDeepStrictEqual(receipt,{source:"direct",at,chains:["divine."+id]},id);
  assert.equal(outcome(engine,id),"pending",id);
  return {id,at,support};
}

function verifyOffer(engine:SimulationEngine,story:StoryState,offer:Offer,final:boolean) {
  const {id,support,at}=offer,key="divine."+id;
  assert.partialDeepStrictEqual(divineView(engine).receipts[id],{source:"direct",at,chains:[key]},id);
  const result=outcome(engine,id),events=story.facts.filter(f=>f.chain===key);
  const event=(tag:string)=>events.find(f=>f.tag===tag);
  const accepted=event("divine-offer-accepted"),declined=event("divine-offer-declined");
  const done=event("divine-activity-completed"),missed=event("divine-activity-missed");
  const chain=story.archive[key];
  switch(result){
    case "pending":
      assert.ok(!final&&!chain&&story.active[key]&&story.active[key]!.deadline>engine.nowMs,id);
      break;
    case "fulfilled": {
      const start=event("appointment-started"),expected=supportActions[support];
      assert.ok(accepted&&!declined&&!missed&&start&&done&&at<=accepted.at&&accepted.at<=start.at&&start.at<done.at,id);
      assert.equal(chain?.status,"completed",id);
      assert.deepEqual(start.data,{action:expected.action},id);
      assert.deepEqual(start.actors,expected.actors,id);
      assert.equal(start.place,expected.place,id);
      assert.ok(done.causes.some(c=>c.id===accepted.id),id);
      const completions=engine.historyBetween(start.at,done.at,new Set(["life.action"]))
        .map(row=>row.payload as Fact).filter(f=>f.origin===key&&f.phase==="complete"&&
          f.action===expected.action&&f.place===expected.place);
      assert.deepEqual(completions.map(f=>f.actor).sort(),[...expected.actors].sort(),id);
      break;
    }
    case "failed":
      assert.ok(chain?.status==="failed"&&!done&&chain.decision.reasons.length,id);
      if(declined)assert.ok(!accepted&&!missed&&chain.decision.result==="decline",id);
      else assert.ok(accepted&&missed&&accepted.at<=missed.at&&chain.decision.result==="blocked"&&
        missed.causes.some(c=>c.id===accepted.id),id);
      break;
    default: assert.fail(id+" 缺少邀约回执");
  }
  return {...offer,result,decision:chain?.decision,facts:events.map(({id,at,tag})=>({id,at,tag}))};
}

export function interventions(engine:SimulationEngine,story:StoryState,items:Intervention[],final:boolean) {
  assert.equal(new Set(items.map(item=>item.id)).size,items.length);
  const receipts=divineView(engine).receipts;
  return Object.fromEntries(items.map(item=>{
    if("support" in item)return [item.id,verifyOffer(engine,story,item,final)];
    const {id,at,source}=item;
    assert.partialDeepStrictEqual(receipts[id],{source,at,chains:[]},id);
    const result=outcome(engine,id);
    assert.equal(result,"applied",id);
    verifyCredit(engine.historyBetween(at,at,new Set([COMMIT,"life.resource"])),item);
    return [id,{...item,result}];
  }));
}

// Every crossed midnight has one report, one page and one successful task per
// person. A model page additionally needs the matching adopted review.
export function settledDays(now:number,state:InteractionState,story:StoryState,reviews=new Map<string,string>()) {
  const first=Math.floor(state.since/DAY_MS),count=Math.floor(now/DAY_MS)-first;
  const expected=count*castIds.length;
  assert.equal(story.reports.length,count,"日结报告缺失");
  assert.equal(story.lastDay,count?first+count-1:null);
  assert.equal(Object.keys(state.pages).length,expected,"日记页数");
  assert.equal(Object.values(state.jobs).filter(j=>j.task==="daily").length,expected,"日记任务数");
  let modelPages=0;
  for(const [index,report] of story.reports.entries()){
    const day=first+index;
    assert.equal(report.day,day,"日结顺序");
    for(const actor of castIds){
      const id="d-"+actor+"-"+day,page=state.pages[id],job=state.jobs[id];
      assert.ok(Array.isArray(report.characters[actor]),id);
      assert.ok(page&&page.actor===actor&&page.day===day&&page.frame.evidence.length<=8,id);
      assert.ok(job&&job.id===id&&job.owner===id&&job.actor===actor&&job.task==="daily"&&job.created===(day+1)*DAY_MS,id);
      assert.equal(job.status,"done",id+" "+job.error);
      assert.ok(job.attempt>0&&job.error===null,id);
      assert.ok(page.result,id+" 缺少日记回执");
      assert.ok(page.result.diary.trim(),id+" 日记正文为空");
      if(reviews.has(id)){
        assert.equal(page.result.mode,"model",id);
        assert.equal(page.result.diary,reviews.get(id),id);
        modelPages++;
      }else assert.equal(page.result.mode,"mock",id);
    }
  }
  assert.equal(modelPages,reviews.size);
  return count;
}

export function readBack(town:Town,snapshot:EngineSnapshot) {
  const file=writeManualSave(snapshot);
  const restored=town.restore(readManualRecord(file,true).snapshot);
  assert.deepEqual(restored.snapshot(),snapshot,"手动档恢复后世界改变");
  return restored;
}

export async function finishDay(session:Session) {
  const {engine}=session;
  engine.advanceVirtual(0);
  await session.drain();
  session.idle();
  const interaction=interactionView(engine),story=storyView(engine);
  const days=settledDays(engine.nowMs,interaction,story);
  return {interaction,story,days};
}

export const plan={
  gifts:{4:205,29:100},
  offers:{6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"],14:["reading"],
    17:["lesson"],19:["friend"],22:["teacher"],27:["reading"]}
} satisfies Plan;
export type Plan={gifts:Record<number,number>;offers:Record<number,Support[]>};
export const split={hours:[7,17],restoreDay:17} as const;
export const rounded=(n:number)=>Math.round(n*100)/100;
type Campaign = {mode:"baseline"|"moderate"|"full"|"distance"|"peers"; seed:number; edition:"town"|"p1"; plan:Plan;
  parkClosedDay?:number; skip?:Support};
export type Observation = {engine:SimulationEngine; story:StoryState; interaction:InteractionState};

async function intervene({edition,plan,skip,parkClosedDay}:Campaign,session:Session,day:number,log:Intervention[]) {
  const {engine}=session,prefix=edition==="town"?"":"p1-";
  // Controlled environmental input for the distance experiment, not a
  // player power. The genuine power interface is used for all gifts/offers.
  if(day===parkClosedDay)sendLifeInput(engine,{type:"environment",place:"park",closed:true});
  const amount=plan.gifts[day];
  if(amount){
    const id=prefix+"gift-"+day;
    log.push(await gift(engine,id,amount,day===4&&edition==="town"?text=>session.submit(id,text):undefined));
  }
  for(const support of plan.offers[day]??[]){
    if(support===skip)continue;
    log.push(invite(engine,prefix+support+"-"+day,support));
  }
}

// Both 90-day matrices share advancement, watermarks, actual intervention
// receipts and stop conditions. Their observations differ (economy vs goals).
export async function campaign<T>(town:Town,spec:Campaign,observe:(state:Observation)=>T,segmented=false) {
  const {mode,seed,edition}=spec;
  const start=edition==="town"?await opening(town,seed):
    {session:bindMioSession(town.start(seed,"aoniwa"),town),requests:[]};
  let session=start.session,peak=session.engine.pendingEventCount,restoreAt:number|undefined;
  const since=session.engine.nowMs,recorded:Intervention[]=[],checkpoints=[],duration=[0,0,0];
  try {
    for(let day=1;day<=90;day++){
      const t0=performance.now(),target=since+DAY_MS*day;
      if(!session.engine.ended){
        if(segmented){
          session.engine.advanceVirtual(split.hours[0]*HOUR);
          if(day===split.restoreDay){
            session.close();
            const restored=readBack(town,session.engine.snapshot());
            restoreAt=restored.nowMs;
            session=bindMioSession(restored,town);
          }
          if(!session.engine.ended)session.engine.advanceVirtual(split.hours[1]*HOUR);
        }else session.engine.advanceVirtual(DAY_MS);
        if(!session.engine.ended)await intervene(spec,session,day,recorded);
      }
      const engine=session.engine;
      const checkpoint=day===30||day===90||edition==="p1"&&day===7;
      if(engine.ended&&!checkpoint)continue;
      const {interaction,story,days}=await finishDay(session);
      if(!engine.ended){
        assert.equal(engine.nowMs,target);
        assert.equal(days,day);
      }
      peak=Math.max(peak,engine.pendingEventCount);
      assert.ok(peak<(edition==="p1"?150:100),"事件队列过大");
      const window=Math.floor((day-1)/30);
      duration[window]=duration[window]!+performance.now()-t0;
      if(!checkpoint)continue;
      assert.ok(days>0);
      const ending=townEnding(engine);
      assert.equal(engine.ended,ending?.kind==="bad");
      const marks=story.facts.filter(f=>f.tag==="mio-good"||f.tag==="mio-bad");
      assert.deepEqual(marks.map(f=>[f.tag,f.at]),ending?[["mio-"+ending.kind,ending.at]]:[]);
      if(ending?.kind==="good")assert.ok(crisisIds.every(id=>story.archive[id]?.status==="completed"));
      checkpoints.push({targetDays:day,actualDays:rounded((engine.nowMs-since)/DAY_MS),
        ending:ending?.kind??null,endingDay:ending?rounded((ending.at-since)/DAY_MS):null,
        settledDays:days,peak,pending:engine.pendingEventCount,history:engine.historySize,
        interventions:interventions(engine,story,recorded,day===90),...observe({engine,story,interaction})});
    }
    if(mode!=="baseline")assert.ok(recorded.some(x=>"amount" in x)&&recorded.some(x=>"support" in x),mode);
    if(segmented)assert.equal(restoreAt,since+(split.restoreDay-1)*DAY_MS+split.hours[0]*HOUR);
    const snapshot=session.engine.snapshot();
    const restored=readBack(town,snapshot);
    interventions(restored,storyView(restored),recorded,true);
    const report={mode,seed,since,openingRequests:start.requests.length,restoreAt,checkpoints,msPer30:duration.map(rounded)};
    console.log(mode,seed,segmented?"分段":"连续",checkpoints.map(p=>[p.targetDays,p.settledDays,p.ending,p.pending]),report.msPer30);
    return {snapshot,report};
  } finally {session.close();}
}

export async function matrix<T>(town:Town,inputs:Campaign[],observe:(state:Observation)=>T) {
  const runs=[];
  let reference:Awaited<ReturnType<typeof campaign<T>>>|undefined;
  for(const input of inputs){
    const run=await campaign(town,input,observe);
    if(input.mode==="full"&&input.seed===19)reference=run;
    runs.push(run.report);
  }
  const repeat=inputs.find(item=>item.mode==="full"&&item.seed===19);
  assert.ok(reference&&repeat);
  const replay=await campaign(town,repeat,observe,true);
  assert.deepEqual(replay.report.checkpoints,reference.report.checkpoints);
  assert.deepEqual(replay.snapshot,reference.snapshot,"分段/读档改变了最终世界");
  return {runs,replay:{...replay.report,...split,equivalent:true}};
}
