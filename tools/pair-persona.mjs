// Controlled edits on a fork of the same paused school game. No external calls.
// Default: ordinary program life. --recorded uses the authorized Sunday snapshot.
import assert from "node:assert/strict";
import { mkdirSync,readFileSync,writeFileSync } from "node:fs";
import { officialTown } from "../src/app/town-session.ts";
import { pairRunner } from "../src/adapters/pair-runner.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN,interactionView } from "../src/interaction/state.ts";
import { packet } from "../src/interaction/work.ts";
import { storyView } from "../src/story/runtime.ts";
import { START,edition,records,selfAt,practiceEvidence,stamp } from "../src/interaction/school-days.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { fitRequest,flashSettings } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { MINUTE } from "../src/life/types.ts";
const portrait=process.argv.includes("--portrait");
const week=process.argv.includes("--week"),recorded=week||process.argv.includes("--recorded");
const files=new URL("../dist/",import.meta.url),dir=new URL(portrait?"depth-control/":week?"pair-week-persona/":recorded?"pair-persona/":"pair-persona-dry/",files);
mkdirSync(dir,{recursive:true});
const write=(file,d)=>writeFileSync(new URL(file,dir),typeof d==="string"?d:JSON.stringify(d,null,2));
const start=new URL(week?"pair-week/1.save.json":"pair-first/01.save.json",files);
const t=officialTown(),policy=t.options.schoolPair,life=t.config.life;
if(!portrait)t.options.schoolPair={...policy,replayEdition:"school-circle.v1"};
const initial=recorded?t.restore(readManualSave(readFileSync(start,"utf8"))):t.start(undefined,"school");
if(!recorded){initial.runBehavior(START,edition);initial.setPaused(true);}
const trial={
 lead:"你近来画画更想留住光线的变化。独处时你宁愿在一页上画两次同一个角落，看看影子移到了哪里。",
 chinatsu:"你发觉跑步时有一段听得见自己脚步声的路特别好。功课多的时候，你更想一个人去跑一小段。",
 rina:"你练跑时开始在意自己最后半圈的呼吸。状态不好的时候你想先跑匀，再去看用时。",
 shiori:"你听音乐时渐渐更喜欢把整首曲子听完。如果课间只剩几分钟，你宁可把耳机收起来。"
};
const snapshot=e=>writeManualSave(e.snapshot()),from=wire=>t.restore(readManualSave(wire));
const settings={defaults:{...flashSettings,inputBudget:64000,timeoutMs:45000}};
const self=(e,actor)=>selfAt(policy,records(e),storyView(e),actor,e.nowMs,interactionView(e).since,[]);
const wire=r=>({system:r.system,prompt:r.prompt,history:r.history??[]});
const failed=[];
async function talk(saved){
  const e=from(saved),id="check-card",sent=[];
  command(e,BEGIN,{actor:"lead",input:"澪，今天过得怎么样？",id,choice:null});
  const service={async respond(request){
    if(request.task==="express")sent.push(wire(request));
    return townInteractionMock.respond(request);
  }};
  const port=new InteractionRunner(e,t.options,settings,{deepseek:service},1,{contact:false,accepts:j=>j.owner===id});
  await port.run();port.close();
  if(!sent.length)failed.push([stamp(e.nowMs),interactionView(e).turns[id]?.receipt]);
  return sent[0];
}
function diary(e,actor,day){
  const state=interactionView(e);
  const job=Object.values(state.jobs).find(x=>x.task==="daily"&&x.actor===actor&&x.created===Date.UTC(2026,11,day+1));
  assert.ok(job);
  return wire(fitRequest(settings,packet(state,t.options,job,e)));
}
initial.advanceVirtual(Date.UTC(2026,11,8,12)-initial.nowMs);
const fork=snapshot(initial);
write("before.save.json",fork);
const edits={},before={},after={},same={},support={};
for(const actor of policy.actors){
  const a=self(initial,actor);
  support[actor]=practiceEvidence(initial,actor,a.page.practice);
  console.log(actor,support[actor].map(x=>[stamp(x.at),x.action]));
}
async function branch(change){
  const e=from(fork),r=pairRunner(e,t.options);
  r.enable({async respond(req){
    const d=JSON.parse(req.prompt),actor=records(e).at(-1).actor;
    const offer=d.revisions.find(x=>x.slot==="habit");
    if(change){
      if(!before[actor]&&offer)before[actor]=wire(req);
      else if(self(e,actor).changes.has("habit")&&!after[actor]){
        after[actor]=wire(req);
        if(portrait&&actor==="lead")write("lead-revised.json",snapshot(e));
      }
    }else if(!portrait)same[actor]??=wire(req);
    else if(after[actor]&&JSON.parse(after[actor].prompt).time===d.time){
      same[actor]??=wire(req);
      if(actor==="lead")write("lead-original.json",snapshot(e));
    }
    return {text:JSON.stringify({mind:portrait?"等一下……我刚才走神了。":"受控分档，验证段落替换。",choice:"pass",
      ...change&&offer&&!self(e,actor).changes.has("habit")?{edit:{slot:offer.slot,version:offer.version,
        ...portrait?{reason:'我在不同的日子都试过，才慢慢分清喜欢的是哪一部分。',after:trial[actor],refs:offer.sources.slice(-6)}:{pick:1,refs:offer.sources}}}:{}})};
  }});
  while(e.nowMs<Date.UTC(2026,11,9,13,10)){
    if(r.ready())await r.drain();
    e.advanceVirtual(5*MINUTE);
  }
  r.stop();
  return from(snapshot(e));
}
const a=await branch(true),b=await branch(false);
for(const actor of policy.actors){
  const old=self(b,actor),current=self(a,actor),edit=current.changes.get("habit");
  console.log(actor,edit?.after,Boolean(after[actor]));
  assert.ok(edit&&before[actor]&&after[actor]);
  assert.equal(old.page.stable,current.page.stable);
  assert.equal(old.changes.size,0);
  assert.ok(same[actor].system.includes(edit.before));
  assert.ok(before[actor].system.includes(edit.before));
  assert.ok(after[actor].system.includes(edit.after)&&!after[actor].system.includes(edit.before));
  assert.ok(after[actor].system.includes(current.page.stable));
  const then=diary(a,actor,7),next=diary(a,actor,8);
  assert.ok(then.system.includes(edit.before)&&!then.system.includes(edit.after));
  assert.ok(next.system.includes(edit.after)&&!next.system.includes(edit.before));
  edits[actor]={...edit,at:stamp(records(a).find(x=>x.actor===actor&&x.thought?.edit?.slot==="habit").at),
    evidence:support[actor].map(x=>({id:x.id,time:stamp(x.at),action:life.actions[x.action].label})),
    kept:old.page.stable,then,next};
}
const changed=snapshot(a),retained=snapshot(b);
write("changed.save.json",changed);write("retained.save.json",retained);
const voice={changed:await talk(changed),retained:await talk(retained)};
console.log("player channel",Object.keys(voice).map(k=>!!voice[k]),failed);
write("contexts.json",{edits,before,after,same,voice});
for(const [branch,request] of Object.entries(voice)){
  const all=JSON.stringify(request),curr=branch==="changed"?"after":"before";
  assert.ok(request);
  assert.equal(all.split("你是朝仓澪，").length,2);
  assert.equal(all.split(edits.lead[curr]).length,2);
  assert.ok(!all.includes(edits.lead[curr==="before"?"after":"before"]));
  assert.ok(!all.includes("焦糖拿铁"));
}
assert.equal(self(from(fork),"lead").changes.size,0);
console.log("Both player requests, 4 autonomous pairs, and 8 diary projections verified.");
