import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const dir=process.argv[2]??"dist/r3-v2-checked";
const read=async name=>JSON.parse(await readFile(join(dir,name+".json"),"utf8")).results;
const social=await read("social"), study=await read("study"), skills=await read("skills"), holdout=await read("holdout");
const distinct=(xs)=>new Set(xs).size;
assert.ok(distinct(social.map(x=>x.seed))>=3);
for(const row of social){
  assert.ok(row.noResponse.length>0);
  for(const wait of row.noResponse){
    assert.ok(wait.facts.includes("r3-invite-heard"));
    assert.ok(wait.facts.includes("r3-invite-expired"));
    assert.ok(!wait.facts.some(t=>["r3-invite-reply-ready","r3-invite-declined","r3-invite-accepted","r3-social-completed"].includes(t)));
    assert.equal(wait.settlement.length,0);
    assert.ok(wait.observations.every(o=>o.tag==="r3-invite-heard"));
  }
  for(const [k,v] of Object.entries(row.cases)){
    assert.ok(v);
    assert.equal(v.partnerKnew,k==="facing");
    if(k==="apart"){
      assert.equal(v.partnerStageImmediately,"committed");
      assert.deepEqual(v.partnerAfter,{stage:"expired",reason:"约定时段已过，没有见面"});
    }
    else assert.ok(v.normal.some(f=>f.tag==="r3-social-completed"));
    assert.ok(v.changed.some(f=>f.tag==="r3-invite-withdrawn"));
    assert.ok(!v.changed.some(f=>f.tag==="r3-social-completed"));
    assert.equal(v.settlement.length,0);
  }
}
const positive=study.filter(r=>r.switches.length);
assert.ok(distinct(positive.map(r=>r.seed))>=2 && distinct(positive.flatMap(r=>r.switches))>=2);
assert.ok(study.some(r=>!r.switches.length),"应保留反例");
for(const r of study){
  assert.equal(r.arms.no.feedback.length,0);
  assert.equal(r.arms.matched.feedback.length,1);
  assert.equal(distinct(r.arms.matched.reads.map(x=>x.payload.actor)),4);
  for(const a of r.switches){
    assert.deepEqual(r.arms.matched.before,r.arms.eraseByActor[a].before);
    assert.deepEqual(r.arms.matched.after,r.arms.eraseByActor[a].after);
    assert.ok(Object.keys(r.beliefs[a]).length);
  }
}
assert.ok(distinct(skills.filter(r=>r.matched).map(r=>r.seed))>=2);
assert.ok(holdout.some(r=>r.matched&&!skills.some(x=>x.matched?.actor===r.matched.actor||x.matched?.method===r.matched.method)));
for(const {matched:r} of [...skills,...holdout].filter(r=>r.matched)){
  assert.deepEqual(r.trained.before,r.novice.before);
  assert.deepEqual(r.trained.after,r.novice.after);
  assert.equal(r.source.payload.phase,"success");
  const relevant=a=>a.actions.filter(x=>x[0]===r.at&&x[2]==="start").map(x=>x[1]);
  assert.notDeepEqual(relevant(r.trained),relevant(r.novice));
  assert.ok(!r.negative.decisions.some(x=>x.payload.chosen.some(y=>y.source.startsWith("r3-skill:"+r.method+":"))));
}
console.log("验收输出通过：静默与撤回知情隔离、个体经验成对控制、技能真实选择与前提反例。");
