// Already recorded external inputs, no service. Monday's E sample remains
// separate from the full integration week. Never project a future reply.
import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {schoolWatch} from "../src/player/school-watch.ts";
import {records,stamp,ANSWER} from "../src/interaction/school-days.ts";
import {personalScenes} from "../src/interaction/school-days.ts";
import {storyView} from "../src/story/runtime.ts";
import {interactionView} from "../src/interaction/state.ts";
const root=new URL("../dist/",import.meta.url),home=new URL("watch-review/",root);
mkdirSync(new URL("旧回执现场/",home),{recursive:true});
const read=h=>readManualSave(readFileSync(new URL("circle-review/接着玩/周一 "+h+"时.json",root),"utf8"));
const prior=read("08"),end=read("18"),town=officialTown(),life=town.config.life;
const save=(name,e,w)=>writeFileSync(new URL("旧回执现场/"+name+".json",home),writeManualSave(e.snapshot(),undefined,undefined,undefined,w.sight));
function run(mode){
  const e=town.restore(structuredClone(prior)),w=schoolWatch(e,life,town.options.schoolPair);
  const watch=id=>{w.follow(id);w.sample(true);};
  watch(mode==="saw"?"chinatsu":"lead");
  for(const h of end.journal.slice(prior.journal.length)){
    if(h.kind!=="behavior")continue;
    e.advanceVirtual(h.atMs-e.nowMs);w.sample(true);
    const step=h.id===ANSWER&&h.payload.id;
    e.runBehavior(h.id,h.payload);e.advanceVirtual(0);w.sample(true);
    if(step==="step-98"&&mode==="saw"){
      const preview=town.restore(e.snapshot());
      preview.setRate("online",12);save("01 · 12时24 · 一分钟后莉奈开口",preview,w);
      watch("rina");
    }
    if(step==="step-99"&&mode==="saw")watch("@supermarket");
    if(step==="step-101"){
      if(mode==="saw"){save("02 · 12时26 · 超市的三个人",e,w);watch("shiori");}
      else watch(mode==="missed"?"shiori":"lead");
    }
    if(step==="step-106"){
      if(mode==="saw")save("03 · 16时07 · 图书馆",e,w);
      watch("lead");
    }
  }
  e.advanceVirtual(end.world.nowMs-e.nowMs);w.sample(true);
  assert.deepEqual(records(e),records(town.restore(end)));
  assert.deepEqual(e.snapshot().clock,end.clock);
  assert.deepEqual(e.snapshot().world,end.world);
  assert.deepEqual(e.snapshot().journal,end.journal);
  const lines=w.lines.filter(x=>x.speech);
  assert.equal(lines.length,mode==="saw"?4:0);
  assert.ok(!JSON.stringify(w.lines).includes("轮着去问"));
  assert.ok(!personalScenes(records(e),life,storyView(e),e.nowMs,"lead",true).some(x=>/^step-(98|99|10[013456])(?:-|$)/.test(x.id)));
  if(mode==="saw")save("04 · 18时 · 回到澪",e,w);
  if(mode==="missed")save("05 · 18时 · 错过超市",e,w);
  return {mode,when:stamp(e.nowMs),lines:w.lines};
}
const cases=["saw","missed","lead"].map(run);
const e=town.restore(end);
const rows=records(e).filter(x=>+x.id.slice(5)>=98&&+x.id.slice(5)<=106);
const stats=interactionView(e);
writeFileSync(new URL("旧回执逐句验证.json",home),JSON.stringify({cases,rows,turns:Object.keys(stats.turns).length},null,2));
console.log(cases.map(x=>[x.mode,x.lines.length,x.lines.filter(l=>l.speech).length]));
