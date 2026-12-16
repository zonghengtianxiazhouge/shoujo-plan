// Read the existing fictional run, including the incorrect legacy branch.
// No network port. Do not collect another response to improve a scene.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {interactionView} from "../src/interaction/state.ts";
import {storyView} from "../src/story/runtime.ts";
import {records,stamp} from "../src/interaction/school-days.ts";
import {logbook,directorInput} from "../src/interaction/school-director.ts";
import {schoolAgreements,invitations} from "../src/interaction/school-consent.ts";
import {pairRunner} from "../src/adapters/pair-runner.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {MINUTE} from "../src/life/types.ts";

const base=new URL("../dist/",import.meta.url),out=new URL("director-review/",base);
const town=officialTown(),life=town.config.life;
const read=f=>readFileSync(new URL(f,base),"utf8"),value=f=>JSON.parse(read(f));
const restore=raw=>town.restore(readManualSave(raw)),wire=e=>writeManualSave(e.snapshot());
const write=(f,v)=>writeFileSync(new URL(f,out),typeof v==="string"?v:JSON.stringify(v,null,2));
for(const dir of ["接着玩/","受控对照/"])mkdirSync(new URL(dir,out),{recursive:true});
const ledgers=["first","next-day","week","week-lead","circle","director","consent"].map(id=>value("pair-"+id+"/calls.json"));
const first=ledgers[5],next=ledgers[6],paid=[...first,...next];
assert.equal(paid.length,16);
assert.ok(ledgers.flat().every(c=>c.status==="completed"&&Number.isFinite(c.estimate)));
assert.ok(paid.every(c=>c.http===200&&c.model.startsWith("gpt-6.3-astra")&&c.effort===(c.task==="story"?"medium":"low")));
const home=restore(read("circle-review/接着玩/周二 18时 · 继续.json"));
const original=restore(read("pair-director/3.save.json"));
const final=restore(read("pair-consent/2.save.json"));
const prior=records(home),all=records(final),rows=all.slice(prior.length),s=storyView(final),state=interactionView(final);
assert.ok(final.paused&&!Object.values(state.turns).some(x=>x.input));
assert.equal(stamp(final.nowMs),"2026-12-16 18:45");
assert.deepEqual(all.slice(0,prior.length),prior);
assert.equal(Object.values(state.pages).filter(p=>p.result?.mode==="model").length,40);
assert.ok(!Object.values(state.jobs).some(j=>j.status==="failed"));
const story=logbook(final,s)[0];
assert.equal(story.result.outcome,"pair-done");
const suggestion=story.frame.options.find(x=>x.id===story.choice.key);
const packet=(folder,i)=>JSON.parse(value("pair-"+folder+"/request-"+i+".json").input.at(-1).content);
const directed=JSON.parse(value("pair-director/request-3.json").input);
assert.deepEqual(directed,{director:directorInput(story.frame,life)});
assert.ok(directed.director.options.some(x=>x.source==="step-124"&&x.observeOnly==="chinatsu"));
const role=packet("director",10);
const option=role.choices.find(x=>x.soloOnly);
assert.equal(option.index,JSON.parse(first[9].raw).plan);
assert.ok(!JSON.stringify(role).includes(story.choice.reason)&&!JSON.stringify(role).includes(story.choice.key));
assert.equal(suggestion.source,"f-361");
assert.equal(story.result.step,"step-134");
const choice=rows.find(x=>x.id===story.result.step);
assert.deepEqual(choice.thought.plan,suggestion.slot);
assert.ok(s.observations.some(o=>o.fact===suggestion.source&&o.observer===choice.actor&&o.channel==="experienced"));
for(const r of rows){
  const c=paid.find(x=>x.id===r.id);
  assert.equal(c.actor,r.actor);
  assert.equal(JSON.parse(c.raw).mind,r.thought.mind);
}
const notice=invitations(final)[0];
const meeting=schoolAgreements(final,s,life);
assert.equal(meeting.length,1);
const signed=s.facts.find(x=>x.tag==="work-table-yes");
assert.deepEqual(signed.data.reasons,["individual-consent"]);
assert.equal(signed.data.score,null);
const before=storyView(original).facts;
const heard=s.facts.find(x=>x.tag==="no-seat-teacher-listened");
assert.deepEqual(s.facts.slice(0,heard.order+1),before.slice(0,heard.order+1));
assert.ok(before.find(x=>x.tag==="work-table-yes").data.score!==null);
const yes=rows.slice(-2);
assert.deepEqual(yes.map(x=>x.thought.attendance),["yes","yes"]);
assert.equal(signed.at,yes[1].at);
for(const [i,row] of yes.entries()){
  const p=packet("consent",i+1);
  assert.equal(p.schoolOffer.when,stamp(notice.start));
  assert.ok(!JSON.stringify(p).includes(yes[1-i].thought.mind));
  assert.ok(!p.booked.some(x=>x.id===notice.chain));
  assert.ok(!JSON.stringify(p).includes("sheet-agreed"));
}
for(const [from,to] of [["director/1","周三 00时 · 日结"],["director/2","周三 13时 · 澪已选择"],
  ["consent/1","周三 16时55 · 等两人回答"],["consent/2","周三 18时45 · 从这里继续"]]){
  const raw=read("pair-"+from+".save.json");
  assert.ok(restore(raw).paused);
  write("接着玩/"+to+".json",raw);
}
// Consume exactly the first verified reply, then fork only the second answer.
async function ask(e,reply){
  const runner=pairRunner(e,town.options);
  runner.enable({async respond(req){
    assert.ok(req.data.pair.schoolOffer);
    assert.equal(req.prompt,value("pair-consent/request-"+(records(e).at(-1).actor==="lead"?1:2)+".json").input.at(-1).content);
    return {text:reply};
  }});
  await runner.drain();runner.stop();
  assert.ok(!runner.problem);
}
const pending=restore(read("pair-consent/1.save.json"));
pending.advanceVirtual(yes[0].at-pending.nowMs);
await ask(pending,next[0].raw);
assert.deepEqual(records(pending).at(-1),yes[0]);
assert.equal(storyView(pending).active[notice.chain].slot,null);
const half=wire(pending);
write("接着玩/周三 18时13 · 只有澪答应.json",half);
const branches=[];
for(const attendance of ["yes","no",null]){
  const e=restore(half);
  e.advanceVirtual(yes[1].at-e.nowMs);
  const reply=attendance==="yes"?next[1].raw:JSON.stringify({...JSON.parse(next[1].raw),
    mind:attendance?"受控：这次不参加。":"受控：还没想好。",attendance,concern:null,remind:null});
  await ask(e,reply);
  e.advanceVirtual(MINUTE);
  if(attendance==="yes"){assert.deepEqual(records(e),all);assert.deepEqual(storyView(e).facts,s.facts);continue;}
  const name=attendance?"莉奈拒绝":"莉奈未回答";
  const raw=wire(e);
  write("受控对照/"+name+".json",raw);
  const check=restore(raw);
  assert.deepEqual(schoolAgreements(check,storyView(check),life),[]);
  check.advanceVirtual(notice.until-check.nowMs+MINUTE);
  const later=restore(wire(check)),facts=storyView(later).facts;
  assert.ok(!facts.some(x=>x.tag==="work-table-yes"||x.tag==="sheet-agreed"));
  const outcome=facts.find(x=>x.tag===(attendance?"work-table-declined":"work-table-past"));
  assert.equal(outcome.at,attendance?yes[1].at:notice.until);
  assert.equal(later.snapshot().journal.filter(h=>h.id==="school.invitation"&&h.payload.chain===notice.chain).length,1);
  branches.push({name,reply:JSON.parse(reply),outcome,at:stamp(later.nowMs),review:logbook(later,storyView(later)).at(-1)});
}
const tally=a=>({calls:a.length,...Object.fromEntries(["i","cache","writes","o"].map(k=>[k,
  a.every(x=>Number.isFinite(x.usage[k]))?a.reduce((n,x)=>n+x.usage[k],0):null])),cost:a.reduce((n,x)=>n+x.estimate,0).toFixed(7)});
const fees={prior:tally(ledgers.slice(0,5).flat()).cost,batch:tally(paid),phase:tally(ledgers.flat()).cost,
  byTask:Object.fromEntries(Object.entries(Object.groupBy(paid,c=>next.includes(c)?"consent":c.task)).map(([k,g])=>[k,tally(g)]))};
const lines=story.frame.lines.map(x=>({...x,current:(s.active[x.line]??s.archive[x.line]).node}));
const calendar=s.facts.filter(x=>x.at>=Date.UTC(2026,11,16,16));
write("依据与结果.json",{story,directed,option,notice,lines,rows,meeting,calendar,branches,fees,
  original:{auto:before.find(x=>x.tag==="work-table-yes"),voice:JSON.parse(first.at(-1).raw)}});
console.log(stamp(final.nowMs),story.result,meeting,branches.map(x=>[x.name,x.outcome.tag]),fees);
