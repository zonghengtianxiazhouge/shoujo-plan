// Offline verification of the F week: no connection, no additional choices.
// First regenerate each request from the same opening, then take a walk with
// the camera along that recorded timeline, never treating a jump as a witness.
import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {providerPresets,providerPayload} from "../src/adapters/provider-api.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {DAY_MS} from "../src/core/clock.ts";
import {MINUTE} from "../src/life/types.ts";
import {personalScenes,records,stamp,ANSWER} from "../src/interaction/school-days.ts";
import {storyView} from "../src/story/runtime.ts";
import {interactionView} from "../src/interaction/state.ts";
import {schoolWatch} from "../src/player/school-watch.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {shotFor} from "../src/life3d/catalog.ts";

const root=new URL("../dist/pair-observe/",import.meta.url);
const out=new URL("../watch-review/联网七日/",root);
const input=f=>readFileSync(new URL(f+".json",root),"utf8");
const load=n=>readManualSave(input(n+".save"));
const write=(file,v)=>writeFileSync(new URL(file+".json",out),typeof v==="string"?v:JSON.stringify(v,null,2));
const receipts=JSON.parse(input("calls")),town=officialTown(),life=town.config.life;
// Replay the original wire format, not the new natural-language revision prompt.
town.options.schoolPair={...town.options.schoolPair,replayEdition:"school-circle.v1"};
const days=Number(process.argv[2]??7);
assert.ok(Number.isInteger(days)&&days>=1&&days<=7);
const initial=load(0),end=load(days);
assert.equal(end.world.nowMs-initial.world.nowMs,days*DAY_MS);
mkdirSync(out,{recursive:true});

async function replay(){
  let e=town.restore(initial),count=0,difference;
  const respond=async r=>{
    const c=receipts[count++];
    try{
      assert.equal(c.status,"completed");
      assert.equal(c.at,stamp(e.nowMs));
      assert.equal(c.task,r.data.pair?"pair":r.task);
      const format=r.data.voiceReview?"review":Boolean(r.data.pair||r.data.pastThoughts||r.voiceFit?.prefix);
      const {body}=providerPayload({...providerPresets.openai,effort:r.task==="story"?"medium":"low"},
        "gpt-6.3-astra",r.system,r.prompt,r.settings.maxOutput,r.history,format);
      assert.deepEqual(body,JSON.parse(input("request-"+count)));
      return {text:c.raw};
    }catch(err){difference??=count;throw err;}
  };
  for(let i=1;i<=days;i++){
    const session=bindMioSession(e,town);
    session.ordinary({respond},true);session.enablePairs();
    try{await session.advance(DAY_MS);}finally{session.close();}
    assert.equal(difference,undefined,"First changed request: "+difference);
    e.setPaused(true);
    const snap=readManualSave(writeManualSave(e.snapshot()));
    assert.deepEqual(snap,load(i),"World changed on day "+i);
    e=town.restore(snap);
    console.log("day",i,stamp(e.nowMs),"identical inputs and snapshot",count);
  }
  if(days===7)assert.equal(count,receipts.length);
  assert.ok(!Object.values(interactionView(e).turns).some(t=>t.input));
  return count;
}

// One sight line per instant. Keep the opening conversations out of the
// second book by staying with Mio for the entire observation.
const path=[
  ["12-06 18:00","chinatsu"],["12-06 18:25","rina"],["12-06 19:00","chinatsu"],
  ["12-07 12:05","shiori"],["12-08 16:24","@river"],["12-08 17:08","lead"],
  ["12-08 18:00","rina"],["12-09 18:00","@classroom"],["12-10 08:00","rina"],
  ["12-10 18:00","shiori"],["12-11 16:24","@bookstore"],
  ["12-11 18:00","chinatsu"],["12-12 18:00","shiori"],["12-13 10:00","rina"],["12-13 16:30","lead"]
];
const stops=new Map([
  ["12-06 18:24","02 · 周日晚 · 杯上的名字"],
  ["12-07 12:04","04 · 周一午间 · 约好河边散步"],
  ["12-08 16:29","05 · 周二 16时29 · 河边步道"],
  ["12-08 17:09","06 · 周二 17时09 · 回到澪"],
  ["12-09 07:54","红灯 · 周三 07时54 · 晨读前"],
  ["12-10 07:57","煎蛋 1 · 周四 07时57 · 教室"],
  ["12-10 12:11","煎蛋 2 · 周四 12时11 · 超市"],
  ["12-11 12:14","煎蛋 3 · 周五 12时14 · 食堂"],
  ["12-11 16:29","煎蛋 4 · 周五 16时29 · 书店门口"],
  ["12-11 16:35","煎蛋 5 · 周五 16时35 · 在书架间"],
  ["12-11 17:10","煎蛋 6 · 周五 17时10 · 书店之后"],
  ["12-12 11:27","煎蛋 7 · 周六 11时27 · 千夏接了一句"],
  ["12-13 09:52","煎蛋 8 · 周日 09时52 · 看看几点了"],
  ["12-13 16:12","煎蛋 9 · 周日 16时12 · 往哪边啊"],
]);
function follow(missed){
  const e=town.restore(structuredClone(initial)),w=schoolWatch(e,life,town.options.schoolPair);
  const cuts=new Map(path.map(([time,id])=>["2026-"+time,missed?"lead":id]));
  const checkpoint=(label,rate)=>{
    const frozen=town.restore(e.snapshot());
    frozen.setPaused(true);
    if(rate)frozen.setRate("online",rate);
    const file=writeManualSave(frozen.snapshot(),undefined,undefined,undefined,w.sight);
    town.restore(readManualSave(file));
    write(label,file);
  };
  function frame(){
    const now=stamp(e.nowMs),target=cuts.get(now);
    const delta=e.nowMs-initial.world.nowMs;
    if(target&&w.sight.target!==target){w.sample(false);w.follow(target);}
    const shot=observeWorld(e,life,w.sight.target);
    w.sample(!shotFor(shot.town).private);
    if(now==="2026-12-08 16:34"&&!taken.has(now)){
      taken.add(now);
      assert.equal(shot.town.location,missed?"library":"river");
      assert.equal(shot.town.action.id,missed?"teacher-talk":"riverside");
      checkpoint(missed?"同刻乙 · 周二 16时34 · 澪在图书馆":"同刻甲 · 周二 16时34 · 千夏和诗织在河边",12);
    }
    if(delta%MINUTE===0&&stops.has(now.slice(5))&&!missed&&!taken.has(now)){
      taken.add(now);checkpoint(stops.get(now.slice(5)),12);
    }
  }
  const taken=new Set();
  function advance(until){
    while(e.nowMs<until){
      const delta=Math.min(MINUTE-e.nowMs%MINUTE,until-e.nowMs);
      e.advanceVirtual(delta);
      frame();
    }
  }
  frame();
  for(const h of end.journal.slice(initial.journal.length)){
    if(h.kind!=="behavior")continue;
    advance(h.atMs);
    e.runBehavior(h.id,h.payload);e.advanceVirtual(0);frame();
    if(!missed&&h.id===ANSWER){
      if(h.payload.id==="step-0")checkpoint("01 · 周日 18时22 · 咖啡厅开口前",12);
      if(h.payload.id==="step-7")checkpoint("03 · 周一 12时 · 千夏开口前",12);
    }
  }
  advance(end.world.nowMs);e.setPaused(true);
  assert.deepEqual(e.snapshot(),end,"Observer changed timeline");
  const rows=records(e),story=storyView(e);
  const absent=rows.slice(0,13).filter(x=>x.thought?.say);
  for(const x of absent){
    const spoken=w.lines.some(l=>l.speech&&l.at===x.delivery.at&&l.text.includes(x.thought.say));
    assert.equal(spoken,!missed,x.id);
    assert.ok(!personalScenes(rows,life,story,x.delivery.at,"lead",true).some(p=>p.id===x.id));
  }
  if(days===7)checkpoint(missed?"08 · 周日 18时 · 错过开头":"07 · 周日 18时 · 从这里继续");
  return w.lines;
}

const count=await replay();
if(process.argv.includes("--verify-only"))process.exit(0);
const saw=follow(false),missed=follow(true);
console.log("witnessed / missed",saw.length,missed.length);
if(days===7){
  const fork=new URL("../pair-independent/fork.save.json",root);
  let comparison=null;
  if(existsSync(fork)){
    const snap=readManualSave(readFileSync(fork,"utf8")),first=records(town.restore(snap))[0];
    const orig=records(town.restore(end))[0];
    // An answer transaction commits its derived notes before the behavior.
    // Compare up to its input cursor, not up to the trailing behavior.
    const decision=snap.journal.find(h=>h.id===ANSWER);
    const i=decision.payload.cursor;
    assert.ok(i>0&&end.journal.find(h=>h.id===ANSWER).payload.cursor===i);
    assert.deepEqual(snap.journal[i].payload.thought,first.thought);
    assert.deepEqual(end.journal[i].payload.thought,orig.thought);
    assert.deepEqual(end.journal.slice(0,i),snap.journal.slice(0,i));
    assert.deepEqual(JSON.parse(input("request-1")),JSON.parse(input("../pair-independent/request-1")));
    assert.equal(first.id,orig.id);assert.equal(first.at,orig.at);
    const changed=Object.keys(orig.thought).filter(k=>JSON.stringify(first.thought?.[k])!==JSON.stringify(orig.thought[k]));
    comparison={orig,first,identicalBefore:i,changed};
    console.log("first independent reply",first.id,changed);
    write("09 · 独立选择 · 只重选第一步",writeManualSave(snap,undefined,undefined,undefined,{target:first.actor,seen:[]}));
  }
  assert.equal(saw.filter(l=>l.site==="river"&&stamp(l.at)==="2026-12-08 16:58").length,2);
  assert.ok(!missed.some(l=>l.site==="river"&&stamp(l.at).startsWith("2026-12-08 16:")));
  const inStore=l=>l.speech&&l.site==="supermarket"&&stamp(l.at).startsWith("2026-12-10 12:");
  assert.equal(saw.filter(inStore).length,3);assert.equal(missed.filter(inStore).length,0);
  const canteen=l=>l.speech&&l.site==="canteen"&&stamp(l.at).startsWith("2026-12-11 12:");
  assert.equal(saw.filter(canteen).length,6);assert.equal(missed.filter(canteen).length,0);
  write("核对记录",{count,path,saw,missed,comparison});
}
