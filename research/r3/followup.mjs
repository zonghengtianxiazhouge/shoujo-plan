import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { officialTown } from "../../src/app/town-session.ts";
import { castIds } from "../../src/content/town/cast.ts";
import { project } from "../../src/life/attributes.ts";
import { location } from "../../src/life/places.ts";
import { lifeActor, reconsiderLife, storyLifeEffects } from "../../src/life/runtime.ts";
import { mindKey } from "../../src/r3/cognition.ts";
import { methods } from "../../src/r3/config.ts";
import { schoolFeedback } from "../../src/r3/education.ts";
import { mechanisms } from "../../src/r3/types.ts";
import { knownBy } from "../../src/story/ledger.ts";
import { publishWorldFact, storyView } from "../../src/story/runtime.ts";

const dir=process.argv[2]??"dist/r3-followup";
const filter=process.argv[3]??"all";
const seeds=[19,83,149];
const H=3600000, M=60000, DAY=24*H;
const B=officialTown({r3:mechanisms}), life=B.config.life;
const known=(e,a)=>knownBy(storyView(e),a,e.nowMs);
const person=(e,a)=>e.attribute("life.person."+a);
const mind=(e,a)=>e.attribute(mindKey(a));
const since=(e,t,id)=>e.historyBetween(t,e.nowMs,new Set([id]));
const shape=r=>[r.atMs,r.payload.action,r.payload.phase,r.payload.destination??null];
const place=(e,a)=>location(person(e,a));
const rng=e=>e.snapshot().world.random;

B.registry.registerBehavior({id:"r3.lab-conditions",run(ctx,input){
  const {actor,attributes,resources}=input;
  assert.ok(Object.hasOwn(life.actors,actor));
  const p=lifeActor(ctx,actor), actual=project(life,p,ctx.nowMs).attributes;
  const deltas=(chosen,base)=>Object.fromEntries(Object.entries(chosen??{}).map(([k,v])=>[k,v-base[k]]));
  storyLifeEffects(life,ctx,actor,"r3-lab-conditions",{attributes:deltas(attributes,actual),resources:deltas(resources,p.resources)});
}});
B.registry.registerBehavior({id:"r3.lab-feedback",run(ctx,{actors,assessment}){
  const feedback=schoolFeedback(actors,null,assessment);
  if(feedback) publishWorldFact(ctx,life,feedback,(c,s,first)=>B.bridge.observed(c,life,s,first));
  for(const actor of actors) reconsiderLife(ctx,actor,"r3-lab-feedback");
}});
B.registry.registerBehavior({id:"r3.lab-wake",run(ctx,actor){reconsiderLife(ctx,actor,"r3-lab-equivalent-wake");}});

function social(){
  return seeds.map(seed=>{
    const reference=B.start(seed), start=reference.nowMs;
    reference.advanceVirtual(7*DAY);
    const story=storyView(reference), acceptedCases=story.facts.filter(f=>f.tag==="r3-invite-accepted");
    const complete=new Set(story.facts.filter(f=>f.tag==="r3-social-completed").map(f=>f.chain));
    acceptedCases.sort((a,b)=>Number(complete.has(b.chain))-Number(complete.has(a.chain)));
    const noResponse=story.facts.filter(f=>f.tag==="r3-invite-expired").slice(0,3).map(f=>{
      const facts=story.facts.filter(g=>g.chain===f.chain);
      return {chain:f.chain,facts:facts.map(x=>x.tag),observations:story.observations.filter(o=>o.chain===f.chain),
        settlement:since(reference,start,"r3.relationship").filter(r=>r.payload.chain===f.chain)};
    });
    const cases={facing:null,apart:null};
    for(const accepted of acceptedCases.slice(0,16)){
      if(cases.facing&&cases.apart) break;
      const f=accepted;
      const baseline=B.start(seed);
      baseline.advanceVirtual(accepted.at-start);
      for(let cursor=0;cursor<=24;cursor++){
        const chain=storyView(baseline).active[f.chain];
        if(!chain?.slot || chain.slot.stage==="actual") break;
        const [a,b]=chain.slot.actors;
        const kind=place(baseline,a)&&place(baseline,a)===place(baseline,b)?"facing":"apart";
        if(!cases[kind]){
          const changed=B.restore(baseline.snapshot()), same=B.restore(baseline.snapshot());
          const checkpoint=baseline.nowMs, input={actor:a,attributes:{energy:13}};
          changed.runBehavior("r3.lab-conditions",input);
          same.runBehavior("r3.lab-wake",a);
          changed.advanceVirtual(0);same.advanceVirtual(0);
          const intimate=storyView(changed).observations.filter(o=>o.chain===f.chain && o.tag==="r3-invite-withdrawn");
          if(intimate.some(o=>o.observer===a)&&intimate.some(o=>o.observer===b)===(kind==="facing")){
            const facts=e=>storyView(e).facts.filter(g=>g.chain===f.chain).map(g=>({tag:g.tag,at:g.at,data:g.data}));
            const firstStatus=Object.values(mind(changed,b).intentions).find(i=>i.chain===f.chain)?.stage??null;
            changed.advanceVirtual(3*H);same.advanceVirtual(3*H);
            const final=Object.values(mind(changed,b).intentions).find(i=>i.chain===f.chain);
            const changes=since(changed,checkpoint,"r3.relationship").filter(r=>r.payload.chain===f.chain);
            if(kind==="facing"&&!facts(same).some(g=>g.tag==="r3-social-completed")) { baseline.advanceVirtual(2*M); continue; }
            cases[kind]={chain:f.chain,actors:[a,b],input,checkpoint,places:[place(baseline,a),place(baseline,b)],
              heard:intimate,partnerKnew:known(changed,b).some(k=>k.tag==="r3-invite-withdrawn"&&k.learnedAt>=checkpoint),
              partnerStageImmediately:firstStatus,partnerAfter:final?{stage:final.stage,reason:final.reason}:null,
              changed:facts(changed),normal:facts(same),settlement:changes};
          }
        }
        baseline.advanceVirtual(2*M);
      }
    }
    return {seed,noResponse,cases};
  });
}

function study(){
  // Same day, same authored assessment; only established personal evidence
  // is removed in the separate control. This is not part of the normal town.
  const scenarios=[];
  for(const seed of seeds){
    const e=B.start(seed,true), start=e.nowMs;
    // The third weekday afternoon is held out; repeat across seeds.
    for(const [day,minute] of [[7,979],[8,983],[9,974]]){
      const at=Math.floor(start/DAY)*DAY+day*DAY+minute*M;
      e.advanceVirtual(at-e.nowMs);
      const snapshot=e.snapshot();
      const actors=[...castIds];
      const raw={actors,assessment:61};
      const compare=(arm,subject)=>{
        const s=structuredClone(snapshot);
        if(arm==="erase-belief") s.world.attributes[mindKey(subject)].study={};
        const f=B.restore(s);
        const before=rng(f), from=f.historySize;
        f.runBehavior("r3.lab-feedback",{...raw,assessment:arm==="no-setback"?70:raw.assessment});
        f.advanceVirtual(0);
        const after=rng(f);
        f.advanceVirtual(100*M);
        return {before,after,
          feedback:storyView(f).facts.filter(x=>x.tag==="study-feedback"&&x.at===at),
          reads:since(f,at,"r3.appraisal").filter(r=>r.payload.tag==="study-setback"),
          actions:Object.fromEntries(actors.map(a=>[a,f.historyTail(f.historySize-from).filter(r=>r.id==="life.action"&&r.payload.actor===a&&
            ["start","complete"].includes(r.payload.phase)).map(shape)]))};
      };
      const matched=compare("matched"), no=compare("no-setback");
      const eraseByActor=Object.fromEntries(actors.map(actor=>[actor,compare("erase-belief",actor)]));
      const route=x=>x.filter(r=>r[2]==="complete"&&["homework","library-study","tutoring","rest","library-read","read","sketch","track"].includes(r[1]))
        .map(r=>r[1]);
      const beliefs=Object.fromEntries(actors.map(a=>[a,mind(e,a).study]));
      const switches=actors.filter(a=>JSON.stringify(matched.after)===JSON.stringify(eraseByActor[a].after)&&
        JSON.stringify(route(matched.actions[a]))!==JSON.stringify(route(eraseByActor[a].actions[a])));
      scenarios.push({seed,day,at,raw,actors,beliefs,arms:{matched,eraseByActor,no},switches});
    }
  }
  return scenarios;
}

function skills(heldOut=false){
  const results=[];
  for(const seed of heldOut?[149,307]:seeds){
    const e=B.start(seed,true), start=e.nowMs;
    let attempted=0, scoreOnly=null, matched=null;
    const sample=B.start(seed,true);
    sample.advanceVirtual(7*DAY);
    const practiced=since(sample,start,"r3.skill").filter(r=>r.payload.phase==="success");
    const decisionSites=since(sample,start,"life.decision").flatMap(row=>{
      const goal=row.payload.chosen.find(c=>c.source.startsWith("r3-skill:")&&c.action!=="walk");
      if(!goal)return [];
      const id=goal.source.split(":")[1];
      if(heldOut&&id==="cook-from-pantry") return [];
      if(!practiced.some(r=>r.payload.id===id&&r.payload.actor===row.payload.actor&&r.atMs<row.atMs)) return [];
      const gap=Math.min(...row.payload.alternatives.filter(v=>v.action!==goal.action&&v.reason==="protected-action"&&v.score<=goal.score)
        .map(v=>goal.score-v.score));
      return [{row,goal,id,gap}];
    }).sort((x,y)=>x.gap-y.gap).slice(0,14);
    for(const {row,goal,id} of decisionSites){
      const at=row.atMs, actor=row.payload.actor;
      const before=B.start(seed,true);
      before.advanceVirtual(at-start-1);
      const source=since(before,start,"r3.skill").findLast(r=>r.payload.actor===actor&&r.payload.id===id&&r.payload.phase==="success");
      const familiar=mind(before,actor).skills[id]?.familiar??0;
      if(!source||familiar<1) continue;
      attempted++;
      const snapshot=before.snapshot();
      const run=erase=>{
        const s=structuredClone(snapshot);
        if(erase) s.world.attributes[mindKey(actor)].skills[id].familiar=0;
        const branch=B.restore(s), startRng=rng(branch);
        branch.advanceVirtual(1);
        const after=rng(branch);
        branch.advanceVirtual(100*M);
        return {before:startRng,after,decisions:since(branch,at,"life.decision").filter(r=>r.payload.actor===actor),
          actions:since(branch,at,"life.action").filter(r=>r.payload.actor===actor&&["start","complete"].includes(r.payload.phase)).map(shape)};
      };
      const trained=run(false),novice=run(true);
      const atTime=arm=>arm.actions.filter(row=>row[0]===at&&row[2]==="start").map(row=>row[1]);
      const record={seed,actor,method:id,at,source,familiar,trained,novice,kind:"natural"};
      if(!scoreOnly)scoreOnly=record;
      if(atTime(trained).includes(goal.action)&&!atTime(novice).includes(goal.action)&&
          trained.actions.some(r=>r[1]===goal.action&&r[2]==="complete")&&
          JSON.stringify(trained.after)===JSON.stringify(novice.after)){
        const method=methods.find(m=>m.id===id), conditions=id==="cook-from-pantry"?{satiety:84}:
          id==="recover-quietly"?{energy:84}:{energy:25};
        const negative=B.restore(snapshot);
        const input={actor,attributes:conditions};
        negative.runBehavior("r3.lab-conditions",input);negative.advanceVirtual(1);
        matched={...record,negative:{input,decisions:since(negative,at-1,"life.decision").filter(r=>r.payload.actor===actor),
          plannedFirst:method.actions[0]}};
        break;
      }
    }
    for(let step=0;step<24*8&&!matched&&!e.ended;step++){
      e.advanceVirtual(H);
      if(step<36 || attempted>=80) continue;
      const at=e.nowMs;
      for(const actor of castIds){
        const p=person(e,actor), m=mind(e,actor), here=place(e,actor);
        if(!here||!life.places[here]||p.active.some(r=>r.plan||r.id==="sleep")) continue;
        const facilities=life.places[here].facilities??[];
        for(const method of methods){
          if(heldOut&&method.id==="cook-from-pantry") continue;
          const learned=m.skills[method.id];
          if(!learned?.successes || learned.familiar<1 || learned.trial || !life.actions[method.actions[0]].facility||
            !facilities.includes(life.actions[method.actions[0]].facility)) continue;
          const activity=since(e,start,"r3.skill").filter(r=>r.payload.actor===actor&&r.payload.id===method.id&&r.payload.phase==="success").at(-1);
          if(!activity) continue;
          const options=method.id==="cook-from-pantry"?[{satiety:54},{satiety:62}]:method.id==="recover-quietly"?
            [{energy:55},{energy:61}]:[{energy:57}];
          const snapshot=e.snapshot();
          for(const attributes of options){
            if(++attempted>80) break;
            const selected=arm=>{
              const s=structuredClone(snapshot);
              if(arm==="forget-practice") s.world.attributes[mindKey(actor)].skills[method.id].familiar=0;
              const f=B.restore(s), before=rng(f), from=f.historySize;
              f.runBehavior("r3.lab-conditions",{actor,attributes});
              f.advanceVirtual(0);
              const after=rng(f);
              f.advanceVirtual(100*M);
              const rows=f.historyTail(f.historySize-from);
              return {before,after,decisions:rows.filter(r=>r.id==="life.decision"&&r.payload.actor===actor),
                actions:rows.filter(r=>r.id==="life.action"&&r.payload.actor===actor&&["start","complete"].includes(r.payload.phase)).map(shape)};
            };
            const trained=selected("trained"), novice=selected("forget-practice");
            const a=trained.actions.filter(r=>r[0]===at&&r[2]==="start").map(r=>r[1]);
            const b=novice.actions.filter(r=>r[0]===at&&r[2]==="start").map(r=>r[1]);
            const picked=trained.decisions.some(r=>r.atMs===at && r.payload.chosen.some(c=>c.source.startsWith("r3-skill:"+method.id+":")));
            const record={seed,at,actor,attributes,method:method.id,source:activity,familiar:learned.familiar,trained,novice,kind:"matched-context"};
            if(picked) scoreOnly??=record;
            if(picked&&JSON.stringify(a)!==JSON.stringify(b)&&a.includes(method.actions[0])&&
                trained.actions.some(r=>r[1]===method.actions[0]&&r[2]==="complete")&&
                JSON.stringify(trained.after)===JSON.stringify(novice.after)){
              const negativeInput={actor,attributes:method.id==="cook-from-pantry"?{satiety:84}:method.id==="recover-quietly"?{energy:83}:{energy:25}};
              const negative=B.restore(e.snapshot());
              negative.runBehavior("r3.lab-conditions",negativeInput); negative.advanceVirtual(0);
              matched={...record,negative:{input:negativeInput,decisions:since(negative,at,"life.decision").filter(r=>r.payload.actor===actor)}};
              break;
            }
          }
          if(matched||attempted>=80) break;
        }
        if(matched||attempted>=80) break;
      }
    }
    results.push({seed,attempted,matched,scoreOnly:matched?null:scoreOnly});
  }
  return results;
}

await mkdir(dir,{recursive:true});
const checks={social,study,skills,holdout:()=>skills(true)};
for(const [name,run] of Object.entries(checks)){
  if(filter==="all"?name==="holdout":filter!==name) continue;
  const results=run();
  await writeFile(join(dir,name+".json"),JSON.stringify({ruleset:"r3-v2",seeds:[...new Set(results.map(row=>row.seed))],results},null,2)+"\n");
  console.log(name,results.map(r=>[r.seed,r.day??null,r.switches??null,r.matched?.actor??null,
    r.noResponse?.length??null,Object.keys(r.cases??{}).filter(key=>r.cases[key])]));
}
