// Offline only. Keep the raw school week intact. On a copy of its last
// checkpoint, deliver the already paid replies rejected for >8 diary refs.
import assert from "node:assert/strict";
import { readFileSync,writeFileSync,mkdirSync } from "node:fs";
import { officialTown } from "../src/app/town-session.ts";
import { WORK,interactionView } from "../src/interaction/state.ts";
import { command } from "../src/interaction/runtime.ts";
import { records,scenes,stamp } from "../src/interaction/school-days.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
const base=new URL("../dist/pair-week/",import.meta.url);
const out=new URL("../dist/week-review/接着玩/",import.meta.url);
mkdirSync(out,{recursive:true});
const read=name=>readFileSync(new URL(name+".json",base),"utf8");
const calls=JSON.parse(read("calls")),town=officialTown(),life=town.config.life;
const load=text=>town.restore(readManualSave(text));
let game;
for(let day=1;day<=7;day++){
  const wire=read(day+".save");
  game=load(wire);
  assert.ok(game.paused&&!Object.values(interactionView(game).turns).some(t=>t.input));
  assert.equal(stamp(game.nowMs),"2026-12-"+String(6+day).padStart(2,"0")+" 18:00");
  if(day<7)writeFileSync(new URL(stamp(game.nowMs).slice(5,10)+" 18时.json",out),wire);
}
const original=records(game),s=interactionView(game),redelivered=[];
for(const job of Object.values(s.jobs).filter(j=>j.status==="failed")){
  assert.equal(job.task,"daily");assert.equal(job.error,"invalid");
  const i=calls.findIndex((c,index)=>{
    if(c.at!==stamp(job.created)||c.task!=="daily")return false;
    const data=JSON.parse(JSON.parse(read("request-"+(index+1))).input.at(-1).content);
    return data.profile[0]===life.actors[job.actor].label;
  });
  assert.ok(i>=0);
  const value=JSON.parse(calls[i].raw);
  assert.ok(value.refs.length>8&&value.refs.every(ref=>job.refs.includes(ref)));
  const meta={id:job.id,task:"daily",timeline:s.timeline,attempt:job.attempt};
  command(game,WORK,{op:"retry",...meta});
  command(game,WORK,{op:"claim",...meta,refs:job.refs});
  command(game,WORK,{op:"result",...meta,attempt:meta.attempt+1,mode:"model",value});
  assert.equal(interactionView(game).pages[job.id].result.diary,value.diary);
  redelivered.push({id:job.id,request:i+1,refs:value.refs.length});
}
const wire=writeManualSave(game.snapshot());
const restored=load(wire);
assert.deepEqual(records(restored),original);
const pages=Object.values(interactionView(restored).pages);
assert.equal(pages.length,28);assert.ok(pages.every(x=>x.result?.mode==="model"));
const interruption=scenes(original,life,storyView(restored),restored.nowMs).find(x=>x.id==="f-41");
assert.match(interruption.text,/中途/);
assert.deepEqual(interruption.who,["chinatsu"]);
writeFileSync(new URL("12-13 18时 · 从这里继续.json",out),wire);
console.log(stamp(restored.nowMs),original.length,pages.length,redelivered,interruption.text);
