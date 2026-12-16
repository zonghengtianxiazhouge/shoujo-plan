// Re-project both completed runs along the same predetermined observation route.
// No model connection. Only witnessed indices go into the manual save.
import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {readManualRecord,readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {interactionView} from "../src/interaction/state.ts";
import {storyView} from "../src/story/runtime.ts";
import {logbook} from "../src/interaction/school-director.ts";
import {ANSWER,records,stamp,personalScenes} from "../src/interaction/school-days.ts";
import {schoolWatch} from "../src/player/school-watch.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {shotFor} from "../src/life3d/catalog.ts";
import {MINUTE} from "../src/life/types.ts";
import {DAY_MS} from "../src/core/clock.ts";

const days=Number(process.argv[2]);
assert.ok(Number.isInteger(days)&&days>0&&days<=14);
const root=new URL("../dist/depth-live/",import.meta.url),out=new URL("../depth-review/两条人生/",root);
mkdirSync(out,{recursive:true});
const input=f=>readFileSync(new URL(f+".json",root),"utf8");
const json=f=>JSON.parse(input(f));
const atStart=readManualSave(input("opening"));
const town=officialTown(),life=town.config.life,policy=town.options.schoolPair;
const tape=json("calls"),routes=["A","B"];
const focus=["chinatsu","shiori","rina","lead"];
function target(time){
  const now=time%DAY_MS/MINUTE,day=Math.floor(time/DAY_MS)-Math.floor(atStart.world.nowMs/DAY_MS);
  const weekday=new Date(time).getUTCDay();
  if(weekday===0||weekday===6){
    if(now>=625&&now<660)return "@bookstore";
    if(now<885)return "chinatsu";
  }else if(now>=450&&now<630)return "@classroom";
  // Follow the same two lunch breaks on both recordings, even if nothing happens.
  if(day<=2&&now>=630&&now<885)return "chinatsu";
  return focus[(day+(now>=630&&now<885?1:0))%focus.length];
}

function project(route){
  const final=readManualSave(input(route+"-"+days));
  const e=town.restore(structuredClone(atStart)),watch=schoolWatch(e,life,policy);
  const names=[];
  const save=(title,rate)=>{
    const frozen=town.restore(e.snapshot());frozen.setPaused(true);
    if(rate)frozen.setRate("online",rate);
    const file=writeManualSave(frozen.snapshot(),undefined,undefined,undefined,watch.sight);
    const restored=readManualRecord(file);
    const check=schoolWatch(town.restore(restored.snapshot),life,policy,restored.sight);
    assert.deepEqual(check.lines,watch.lines);
    const name=route+" · "+title+".json";
    writeFileSync(new URL(name,out),file);names.push(name);
  };
  const stops=new Map([
    ["2026-12-07 12:05","02 周一午间"],
    ["2026-12-07 13:09","03 周一 13时09"],
    ["2026-12-08 13:32","04 周二午间"],
    ["2026-12-09 07:56","05 周三晨读前"],
    ["2026-12-12 10:42","06 周六镇上书店"],
    ["2026-12-16 07:54","08 第二个周三晨读前"],
    ["2026-12-17 07:54","09 第二个周四晨读前"],
    ["2026-12-20 16:29","11 周日跟着莉奈"]
  ]);
  function frame(){
    const selected=target(e.nowMs);
    if(watch.sight.target!==selected){watch.sample(false);watch.follow(selected);}
    const v=observeWorld(e,life,selected);
    watch.sample(!shotFor(v.town).private);
    const key=stamp(e.nowMs),title=stops.get(key);
    if(title){stops.delete(key);save(title,12);}
  }
  function advance(at){
    while(e.nowMs<at){
      e.advanceVirtual(Math.min(MINUTE-e.nowMs%MINUTE,at-e.nowMs));frame();
    }
  }
  frame();
  for(const h of final.journal.slice(atStart.journal.length)){
    if(h.kind!=="behavior")continue;
    advance(h.atMs);
    e.runBehavior(h.id,h.payload);e.advanceVirtual(0);frame();
    if(h.id===ANSWER&&h.payload.id==="step-0")save("01 开口前的咖啡厅",12);
    if(h.id===ANSWER&&h.payload.id===(route==="A"?"step-167":"step-190"))save("10 第二个周五早安之前",12);
  }
  advance(final.world.nowMs);e.setPaused(true);
  assert.equal(e.nowMs-atStart.world.nowMs,days*DAY_MS);
  assert.deepEqual(e.snapshot(),final);
  save(String(days).padStart(2,"0")+" 天后继续");
  const rows=records(e),story=storyView(e),state=interactionView(e);
  const calls=tape.flatMap((c,i)=>c.route===route&&c.day<=days?[{...c,n:i+1}]:[]);
  const choices=calls.filter(c=>c.task==="pair");
  assert.equal(choices.length,rows.length);
  const traces=[];
  for(const [i,row] of rows.entries()){
    const edit=row.thought?.edit;
    if(!edit)continue;
    const current=choices[i],next=choices.slice(i+1).find(c=>c.actor===row.actor);
    const before=json("request-"+current.n),system=before.input[0].content[0].text;
    const prompt=JSON.parse(before.input[1].content);
    const sources=edit.refs.map(id=>[...prompt.classmates,...prompt.practice].find(x=>x.id===id));
    assert.ok(sources.every(Boolean));
    assert.ok(!edit.before||system.includes(edit.before));
    const later=next&&json("request-"+next.n).input[0].content[0].text;
    if(later){
      assert.ok(!edit.after||later.includes(edit.after));
      assert.ok(!edit.before||edit.after.includes(edit.before)||!later.includes(edit.before));
    }
    traces.push({actor:row.actor,id:row.id,request:current.n,edit,sources,next:next?.id,delivered:next?.n});
  }
  const said=watch.lines.filter(x=>x.speech);
  const heard=said.map(l=>{
    const x=rows.find(x=>x.delivery?.at===l.at&&x.thought?.say&&l.text.endsWith("「"+x.thought.say+"」"));
    assert.ok(x&&x.thought.scope!=="only");
    const raw=JSON.parse(choices.find(c=>c.id===x.id).raw);
    assert.equal(x.thought.say,raw.say);
    return {id:x.id,actor:x.actor,say:raw.say,gesture:raw.gesture};
  });
  const pages=Object.values(state.pages).map(p=>({actor:p.actor,day:p.day,result:p.result}));
  const failed=Object.values(state.jobs).filter(j=>j.status==="failed").map(j=>[j.task,j.actor,j.created,j.error]);
  const reviews=logbook(e,story);
  const subjects=Object.fromEntries(policy.actors.map(actor=>[actor,personalScenes(rows,life,story,e.nowMs,actor)]));
  // Keep the underlying transitions distinct from what the director could
  // see at midnight or a pupil actually witnessed.
  const crisis=story.facts.filter(f=>policy.director.some(t=>t.line===f.chain||t.stop.includes(f.tag)||Object.hasOwn(t.events,f.tag))||
    ["exam-notice","meal-from-plan","study-independent","friend-heard","friend-own-time","campus-safe"].includes(f.tag));
  const report={days,names,rows,traces,pages,failed,reviews,crisis,facts:story.facts.filter(f=>f.chain?.startsWith("pair-")),
    heard,subjects,lines:watch.lines};
  writeFileSync(new URL("evidence-"+route+"-"+days+".json",root),JSON.stringify(report));
  console.log(route,stamp(e.nowMs),rows.length,"choices",heard.length,"heard",traces.length,"edits",pages.length,"pages",failed.length,"failures");
  return report;
}
const [left,right]=routes.map(project);
const first=route=>tape.findIndex(c=>c.route===route)+1;
assert.deepEqual(json("request-"+first("A")),json("request-"+first("B")));
const text=report=>report.lines.map(l=>stamp(l.at).slice(5)+"　"+l.place+"　"+l.text).join("\n");
writeFileSync(new URL("两本手账.txt",out),"\ufeff同一个星期日出发　/　两条独立的人生\n\nA　亲眼所见\n\n"+text(left)+"\n\nB　亲眼所见\n\n"+text(right)+"\n");
