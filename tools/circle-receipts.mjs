// Reconstitute the E handoff from the original receipts, never from a new
// model call. The raw trajectory and its failed diary remain in pair-circle.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {interactionView,WORK} from "../src/interaction/state.ts";
import {command} from "../src/interaction/runtime.ts";
import {records,scenes,stamp,personalScenes} from "../src/interaction/school-days.ts";
import {heardBy} from "../src/interaction/school-hearing.ts";
import {storyView} from "../src/story/runtime.ts";

const root=new URL("../dist/",import.meta.url),out=new URL("circle-review/",root);
mkdirSync(new URL("接着玩/",out),{recursive:true});
const read=f=>readFileSync(new URL(f,root),"utf8");
const save=(file,v)=>writeFileSync(new URL(file,out),typeof v==="string"?v:JSON.stringify(v,null,2));
const town=officialTown(),life=town.config.life;
const restore=x=>town.restore(readManualSave(x));
const source=restore(read("week-review/接着玩/12-13 18时 · 从这里继续.json"));
const prior=records(source),calls=JSON.parse(read("pair-circle/calls.json"));
const packet=i=>JSON.parse(JSON.parse(read("pair-circle/request-"+i+".json")).input.at(-1).content);
const start=source.nowMs;
let e;
for(const n of [1,2,3]){
  const wire=read("pair-circle/"+n+".save.json");
  e=restore(wire);
  assert.deepEqual(records(e).slice(0,prior.length),prior);
  assert.ok(e.paused&&!Object.values(interactionView(e).turns).some(x=>x.input));
  if(n!==3)save("接着玩/周一 "+(n===1?"08时":"18时")+".json",wire);
}
assert.equal(stamp(e.nowMs),"2026-12-15 18:00");
const s=interactionView(e),original=records(e),bad=Object.values(s.jobs).filter(j=>j.status==="failed");
assert.deepEqual(bad.map(j=>[j.id,j.error]),[["d-chinatsu-20801","invalid"]]);
const j=bad[0],receipt=calls[27],value=JSON.parse(receipt.raw);
assert.equal(receipt.at,stamp(j.created));
assert.equal(packet(28).profile[0],life.actors[j.actor].label);
assert.deepEqual(packet(28).evidence.map(x=>x.ref),j.refs);
assert.equal(value.summaries[0].refs.length,9);
const meta={id:j.id,task:j.task,attempt:j.attempt,timeline:s.timeline};
command(e,WORK,{op:"retry",...meta});
command(e,WORK,{op:"claim",...meta,refs:j.refs});
command(e,WORK,{op:"result",...meta,attempt:j.attempt+1,value,mode:"model"});
const final=writeManualSave(e.snapshot());
e=restore(final);
const actual=interactionView(e);
assert.equal(actual.pages[j.id].result.diary,value.diary);
assert.equal(Object.values(actual.pages).filter(p=>p.result?.mode==="model").length,36);
assert.deepEqual(records(e),original);
assert.ok(!Object.values(actual.jobs).some(j=>j.status==="failed"));
const rows=original.slice(prior.length);
const model=calls.filter(c=>c.task==="pair");
assert.equal(model.length,rows.length);
for(const [i,row] of rows.entries()){
  const receipt=model[i],data=packet(calls.indexOf(receipt)+1);
  assert.equal(receipt.id,row.id);
  assert.equal(receipt.actor,row.actor);
  assert.equal(JSON.parse(receipt.raw).mind,row.thought.mind);
  const seen=original.slice(0,prior.length+i);
  for(const x of data.classmates){
    const source=seen.find(e=>e.id===x.id);
    if(source){
      assert.ok(source.actor===row.actor||heardBy(source).includes(row.actor));
      if(source.thought.say)assert.ok(x.text.includes(source.thought.say));
    }
  }
  for(const x of data.earlier)assert.ok(seen.some(e=>e.actor===row.actor&&e.thought?.mind===x.mind));
}
const visible=scenes(original,life,storyView(e),e.nowMs).filter(x=>x.at>=start);
for(const r of rows.filter(r=>r.thought.scope==="only"&&r.thought.say))
  assert.ok(!JSON.stringify(visible).includes(r.thought.say));
const history=Object.fromEntries(town.options.schoolPair.actors.map(actor=>[actor,[14,15].flatMap(day=>
  personalScenes(original,life,storyView(e),Math.min(e.nowMs,Date.UTC(2026,11,day+1)-1),actor,true))]));
for(const r of rows.filter(r=>r.thought.say)){
  for(const [actor,lines] of Object.entries(history)){
    assert.equal(lines.some(x=>x.id===r.id),r.actor===actor||heardBy(r).includes(actor));
  }
}
for(const c of calls)assert.ok(c.status==="completed"&&c.http===200&&Number.isFinite(c.estimate));
const budget=group=>({calls:group.length,...Object.fromEntries(["i","cache","writes","o"].map(k=>[k,
  group.some(x=>x.usage[k]===null)?null:group.reduce((s,c)=>s+c.usage[k],0)])),cost:group.reduce((s,c)=>s+c.estimate,0).toFixed(7)});
const paid=["first","next-day","week","week-lead","circle"].map(id=>JSON.parse(read("pair-"+id+"/calls.json")));
const fees={phase:budget(paid.flat()),E:budget(calls),uses:Object.fromEntries(Object.entries(Object.groupBy(calls,c=>c.why??c.task)).map(([id,g])=>[id,budget(g)]))};
const pages=Object.values(actual.pages).filter(p=>p.day*86400000>=Date.UTC(2026,11,13));
const facts=storyView(e).facts.filter(f=>f.at>=start&&f.chain?.startsWith("pair-"));
save("接着玩/周二 18时 · 继续.json",final);
save("听到的原话与费用.json",{fees,rows,history,visible,facts,pages});
console.log(stamp(e.nowMs),rows.length,visible.length,pages.length,fees);
