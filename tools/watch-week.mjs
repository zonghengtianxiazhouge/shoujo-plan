// Formal player, program week and one real gift; separate synthetic integration
// fixture. No provider, credentials or user files. Run from the project root.
import assert from "node:assert/strict";
import {mkdirSync,writeFileSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {storyView} from "../src/story/runtime.ts";
import {records,stamp} from "../src/interaction/school-days.ts";
import {logbook} from "../src/interaction/school-director.ts";
import {interactionView} from "../src/interaction/state.ts";
import {schoolWatch} from "../src/player/school-watch.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {DAY_MS} from "../src/core/clock.ts";
const base=new URL("../dist/watch-review/",import.meta.url);
for(const dir of ["普通离线局","一次干预","合成联调"])mkdirSync(new URL(dir+"/",base),{recursive:true});
const write=(name,v)=>writeFileSync(new URL(name+".json",base),typeof v==="string"?v:JSON.stringify(v,null,2));
const town=officialTown(),life=town.config.life;
const player=()=>playerRuntime(new Date(2026,11,6),()=>0,undefined,false,true);
const p=player();
p.submit({type:"pause",paused:true});
const start=p.save();
const restore=x=>town.restore(readManualSave(x));
const since=restore(start).nowMs;
let split;
const offline=[];
for(let i=1;i<=7;i++){
  await p.advanceTime(DAY_MS);
  const wire=p.save(),e=restore(wire);
  assert.equal(e.nowMs,since+i*DAY_MS);
  assert.equal(records(e).length,0);
  const from=e.nowMs-DAY_MS;
  const actions=e.historyBetween(from,e.nowMs,new Set(["life.action"])).filter(h=>h.payload.phase==="complete");
  offline.push({at:stamp(e.nowMs),actions:actions.length,events:storyView(e).facts.filter(f=>f.at>=from)
    .map(f=>[stamp(f.at),f.tag]),lines:p.scrapbook().filter(l=>l.day===stamp(e.nowMs).slice(0,10)).map(l=>l.items.map(i=>i.line))});
  if(i===3){split=wire;write("一次干预/01 · 周三 18时 · 赠予前",wire);}
  if(i===7)write("普通离线局/周日 18时 · 继续",wire);
}
p.close();
const branches=[];
for(const give of [false,true]){
  const w=player();w.load(split);
  assert.equal(w.game.powers().grantCoins,true);
  if(give){
    assert.ok(w.game.performPower({kind:"gift",key:"milk",quantity:1}).accepted);
    write("一次干预/02 · 周三 18时 · 给了一份草莓牛奶",w.save());
  }
  await w.advanceTime((7*60+36)*60000);
  write("一次干预/"+(give?"04 · 周四 01时36 · 有赠予":"03 · 周四 01时36 · 没赠予"),w.save());
  await w.advanceTime(6*60000);
  const wire=w.save(),e=restore(wire);
  write("一次干预/"+(give?"06 · 周四 01时42 · 已经喝完":"05 · 周四 01时42 · 没赠予"),wire);
  const st=storyView(e),facts=st.facts.slice(storyView(restore(split)).facts.length);
  const journey=e.historyBetween(since+3*DAY_MS,e.nowMs,new Set(["life.action","life.resource"])).filter(h=>
    h.payload.actor==="lead"&&(h.payload.resource==="milk"||h.payload.phase!=="progress"&&h.atMs>e.nowMs-900000));
  const given=facts.find(f=>f.tag==="divine-resource");
  assert.equal(!!given,give);
  const observers=st.observations.filter(o=>facts.some(f=>o.fact===f.id&&f.tag==="divine-resource"));
  assert.ok(!observers.some(o=>o.observer!=="lead"));
  const use=journey.find(h=>h.payload.action==="drink-milk"&&h.payload.phase==="complete");
  assert.equal(!!use,give);
  const milk=journey.filter(h=>h.payload.resource==="milk").map(h=>[h.payload.delta,h.payload.balance]);
  assert.deepEqual(milk,give?[[1,1],[-1,0]]:[]);
  branches.push({give,journey:journey.map(h=>[stamp(h.atMs),h.payload]),given,observers,parcels:w.parcels()});
  w.close();
}
console.log("program days",offline.map(d=>d.actions),"gift",branches.map(x=>x.journey.map(h=>h[1].action??h[1].delta)));
write("普通局与干预",{offline,branches});

// A controlled port, never shipped with the game. A stable answer menu tests
// the hand-off from a heard line to a later cue, not the quality of the writing.
const receipts=[];
async function controlled(replay){
  let e=restore(start),cursor=0;
  for(let day=0;day<7;day++){
    const session=bindMioSession(e,town);
    const w=schoolWatch(e,life,town.options.schoolPair);
    const respond=async req=>{
      if(replay){
        const item=receipts[cursor++];
        assert.equal(item.task,req.task);assert.equal(item.prompt,req.prompt);assert.equal(item.system,req.system);
        return {text:item.text};
      }
      const data=req.data.pair,scene=req.data.director;
      let answer;
      if(data){
        const x=records(e).at(-1);
        const slot=data.choices.find(c=>c.soloOnly)??(data.remind?data.choices[0]:undefined);
        const act=x.why==="listen"?{choice:"listen"}:x.reply?
          {choice:"talk",peer:x.peers[0],say:"明天有空我也去走走。",concern:"明天有空去走走。",remind:"tomorrow",floor:"end"}:
          slot?{choice:"solo",plan:slot.index}:x.peers.length?
          {choice:"talk",peer:x.peers[0],say:"你最近有空出去走走吗？",floor:"ask"}:{choice:"pass"};
        answer={mind:"受控的私人测试记录："+x.id,...act,...(x.notice?{attendance:"no"}:{})};
      }else if(scene)answer={candidate:(scene.options.find(o=>o.possible)??scene.options[0]).id,reason:"受控日结"};
      else answer=req.task==="daily"?{diary:"受控日记。",refs:[],summaries:[]}:{say:"受控回应。",refs:[]};
      const text=JSON.stringify(answer);
      receipts.push({task:req.task,prompt:req.prompt,system:req.system,text});
      return {text};
    };
    session.ordinary({async respond(r){
      if(replay){
        const ids=["chinatsu","rina","shiori","@supermarket","lead"];
        w.follow(ids[cursor%ids.length]);observeWorld(e,life,w.sight.target);w.sample(true);
      }
      return respond(r);
    }},true);
    session.enablePairs();
    try{await session.advance(DAY_MS);}finally{session.close();}
    const wire=writeManualSave(e.snapshot());
    try{e=restore(wire);}catch(err){write("合成联调/失败点-"+day,wire);throw err;}
    if(!replay&&day===6)write("合成联调/仅供开发 · 非模型七日",wire);
  }
  if(replay)assert.equal(cursor,receipts.length);
  return e;
}
const once=await controlled(false),again=await controlled(true);
assert.deepEqual(again.snapshot(),once.snapshot());
const rows=records(once),s=storyView(once),reviews=logbook(once,s);
assert.equal(reviews.length,7);
assert.ok(rows.some(x=>x.why==="listen"));
assert.ok(rows.some(x=>x.reminder&&x.thought?.plan));
assert.ok(!Object.values(interactionView(once).turns).some(x=>x.input));
const failed=Object.values(interactionView(once).jobs).filter(x=>x.status==="failed").map(x=>x.id);
const result={source:"controlled",responses:receipts.length,failed,reviews,rows,
  events:s.facts.filter(f=>f.chain?.startsWith("pair-"))};
write("合成联调/同档重放",result);
console.log("controlled",receipts.length,rows.length,failed,reviews.map(d=>d.result?.outcome??"-"));
