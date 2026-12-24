// Two offline forks of the same school save. No generated history, network
// adapter or clock override: the listeners arrive on their own schedules.
import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {pairRunner} from "../src/adapters/pair-runner.ts";
import {records,stamp,personalScenes,scenes} from "../src/interaction/school-days.ts";
import {privateReadings,heardBy} from "../src/interaction/school-hearing.ts";
import {storyView} from "../src/story/runtime.ts";
import {MINUTE} from "../src/life/types.ts";

const base=new URL("../dist/",import.meta.url),out=new URL("circle-control/",base);
mkdirSync(out,{recursive:true});
const town=officialTown(),life=town.config.life;
const restore=wire=>town.restore(readManualSave(wire));
const save=e=>writeManualSave(e.snapshot());
const start=restore(readFileSync(new URL("week-review/接着玩/12-13 18时 · 从这里继续.json",base),"utf8"));
start.advanceVirtual(Date.UTC(2026,11,16,12,45)-start.nowMs);
const wire=save(start),offset=records(start).length;
assert.equal(offset,88);
const scope=(e,id)=>personalScenes(records(e),life,storyView(e),e.nowMs,id).filter(x=>x.time>="2026-12-16 12:45");
const say=(peer,say,scope="near",floor="ask")=>({choice:"talk",peer,say,scope,floor});
async function branch(stance){
  const e=restore(wire),trace=[];
  const r=pairRunner(e,town.options);
  r.enable({async respond(req){
    const d=req.data.pair,t=records(e).at(-1);
    let v={choice:"pass",mind:"受控分档，继续忙自己的。"};
    switch(t.id){
      case "step-88":v={...say("shiori","想给人挑个礼物，先别告诉别人。","only"),mind:"不想提前说破。"};break;
      case "step-89":v={...say("rina","你看中哪本了？","only"),mind:"那就给她保密。",take:{ref:"step-88",idea:"是要送人的。",keep:true}};break;
      case "step-90":v={...say("shiori","先挑了两本。封面都有一盏灯。"),mind:"还没想好。"};break;
      case "step-92":v={...say("rina","你刚说两本，是要借两本吗？"),mind:"我没太听清。",relay:{ref:"step-90",kind:"retell"}};break;
      case "step-93":
        assert.equal(t.actor,"chinatsu");assert.equal(t.why,"listen");
        assert.equal(d.classmates.at(-1).id,"step-92");
        assert.doesNotMatch(JSON.stringify(d),/礼物|一盏灯|提前说破|是要送人的/);
        v={choice:stance,mind:"两本啊。我还以为她只借了一本。",concern:"她借了几本？",remind:"evening",
          take:{ref:"step-92",idea:"我以为莉奈已经借了两本。",keep:false}};
        break;
      case "step-94":v={...say("shiori","是挑了两本，还一本也没借呢。","near","end"),
        mind:"得说清楚。",relay:{ref:"step-92",kind:"correct"}};break;
      default:
        if(t.actor==="chinatsu"&&t.reminder==="step-93"){
          const correction=d.classmates.find(x=>x.id==="step-94");
          assert.equal(!!correction,stance==="listen");
          assert.match(d.readings[0].idea,/已经借了两本/);
          v=correction?{choice:"pass",mind:"哦，原来只是挑了。",take:{ref:"step-94",idea:"她说还没有借。",keep:false,replaces:"step-92"}}:
            {choice:"pass",mind:"我也没听全，下次再问她。",concern:"借书的事没听全。",remind:"rina"};
        }
    }
    trace.push({id:t.id,actor:t.actor,at:stamp(e.nowMs),prompt:d,reply:v});
    return {text:JSON.stringify(v)};
  }});
  for(let i=0;i<4;i++){await r.drain();e.advanceVirtual(MINUTE);}
  e.advanceVirtual(Date.UTC(2026,11,16,18)-e.nowMs);
  for(let i=0;i<210&&!trace.some(x=>x.actor==="chinatsu"&&x.prompt.remind==="她借了几本？");i++){
    if(r.ready())await r.drain();
    e.advanceVirtual(MINUTE);
  }
  r.stop();e.setPaused(true);
  const final=save(e),back=restore(final);
  const rows=records(back).slice(offset);
  assert.deepEqual(heardBy(rows[4]),["rina","chinatsu"]);
  assert.equal(heardBy(rows[6]).includes("chinatsu"),stance==="listen");
  const personal=Object.fromEntries(town.options.schoolPair.actors.map(id=>[id,scope(back,id)]));
  const views=privateReadings(records(back),"chinatsu");
  assert.equal(views[0].ref,stance==="listen"?"step-94":"step-92");
  assert.doesNotMatch(JSON.stringify(personal.chinatsu),/礼物|一盏灯/);
  assert.doesNotMatch(JSON.stringify(personal.lead),/两本|礼物|一盏灯/);
  const visible=scenes(records(back),life,storyView(back),back.nowMs).filter(x=>x.at>=start.nowMs);
  assert.doesNotMatch(JSON.stringify(visible),/礼物|已经借了两本|提前说破/);
  writeFileSync(new URL(stance+".save.json",out),final);
  writeFileSync(new URL(stance+".json",out),JSON.stringify({rows,trace,personal,views,visible},null,2));
  console.log(stance,stamp(back.nowMs),views[0].idea);
  return rows;
}
const a=await branch("listen"),b=await branch("leave");
assert.deepEqual(a.slice(0,5),b.slice(0,5));
