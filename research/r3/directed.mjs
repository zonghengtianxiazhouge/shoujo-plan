import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { officialTown } from "../../src/app/town-session.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { castIds } from "../../src/content/town/cast.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { mindKey } from "../../src/r3/cognition.ts";
import { mechanisms } from "../../src/r3/types.ts";
import { storyView } from "../../src/story/runtime.ts";

const target=process.argv[2]??"dist/r3-directed";
await mkdir(target,{recursive:true});
const B=officialTown({r3:mechanisms}), H=3600000, D=24*H;
const seed=83;
const mind=(e,a)=>e.attribute(mindKey(a));
const logs=(e,id)=>e.historyTail(e.historySize).filter(row=>row.id===id);
const actors=Object.fromEntries(castIds.map(id=>[id,B.config.life.actors[id].label]));
const slice=(e,from,ids)=>e.historyBetween(from,e.nowMs,new Set(ids));
const ideas=e=>Object.fromEntries(castIds.map(a=>[a,{
  focus:mind(e,a).focus,attending:mind(e,a).focus?mind(e,a).concerns[mind(e,a).focus]?.tag:null,
  choices:e.attribute("life.person."+a).decision?.chosen??[],
  intentions:Object.values(mind(e,a).intentions).map(({motive,target,stage})=>({motive,target,stage})),
}]));
function cognitiveAblations(){
  const arms=[["full",mechanisms],["no-attention",mechanisms.filter(x=>x!=="attention")],["no-need-pressure",mechanisms.filter(x=>x!=="needs")]];
  return arms.map(([arm,r3])=>{
    const e=officialTown({r3}).start(seed), from=e.nowMs;
    e.advanceVirtual(29*H);
    return {arm,at:e.nowMs,actors:ideas(e),evidence:slice(e,from,["r3.focus","r3.appraisal","r3.offer"])};
  });
}

function experienceComparison(){
  const e=B.start(seed);
  let ranked=null;
  for(let n=0;n<8*24;n++){
    const before=e.nowMs;
    const learned=mind(e,"lead").skills["cook-from-pantry"];
    if(learned?.successes>0){
      const fresh=e.snapshot();
      fresh.world.attributes[mindKey("lead")].skills["cook-from-pantry"].familiar=0;
      const counter=B.restore(fresh);
      const trained=B.restore(e.snapshot());
      trained.advanceVirtual(H);
      counter.advanceVirtual(H);
      const choices=branch=>slice(branch,before+1,["life.decision"]).filter(v=>v.payload.actor==="lead");
      for(const row of choices(trained)){
        const p=choices(counter).find(v=>v.atMs===row.atMs);
        if(!p)continue;
        const t=[...row.payload.chosen,...row.payload.alternatives].find(c=>c.source.startsWith("r3-skill:cook-from-pantry"));
        const c=[...p.payload.chosen,...p.payload.alternatives].find(c=>c.source===t?.source&&c.action===t.action);
        if(t && c && t.score>c.score){
          const changed=row.payload.chosen.map(x=>x.action).join()!==p.payload.chosen.map(x=>x.action).join();
          const evidence={at:row.atMs,before,knownVia:learned.evidence,
          successes:learned.successes,familiarity:[learned.familiar,0],score:[t.score,c.score],
          chosen:[row.payload.chosen,p.payload.chosen],changed,log:[row,p]};
          if(changed) return evidence;
          ranked??=evidence;
        }
      }
    }
    e.advanceVirtual(H);
  }
  return ranked??{measured:false,reason:"同一时刻没有出现可对照的熟悉度差值"};
}
function situatedPersonalities(){
  const runs=[];
  // Use the existent town's real building-inspection notification rather than
  // bypassing the game's rules against injecting private perceptions.
  for(const [name,id,hours] of [["before-notice",83,11*24+12],["after-notice",83,12*24],["held-out",149,12*24]]){
    const e=B.start(id), from=e.nowMs+11*D;
    e.advanceVirtual(hours*H);
    runs.push({name,seed:id,actors:ideas(e),
      observed:storyView(e).observations.filter(r=>r.tag==="teacher-notice"),
      receipt:slice(e,from,["r3.appraisal","r3.focus","r3.intention","life.decision"]).filter(r=>
        ["r3.appraisal","r3.focus"].includes(r.id)||JSON.stringify(r.payload).includes("study"))});
  }
  return runs;
}

async function reconnect(){
  const e=B.start(19,true);
  for(let step=0;step<24&&!interactionView(e).intents.lead;step++)e.advanceVirtual(H);
  const pending=interactionView(e).intents.lead??null;
  const original=e.snapshot();
  const trials=[];
  for(const offline of [0,2,12,40]){
    const clone=B.restore(original);
    clone.advanceVirtual(offline*H);
    const available=interactionView(clone).intents.lead??null;
    const before=Object.keys(interactionView(clone).turns).length;
    const session=bindMioSession(clone,B);
    let opened;
    try{await session.drain();opened=Object.values(interactionView(clone).turns).map(t=>({id:t.id,at:t.at,input:t.input,topic:t.topic}));}
    finally{session.close();}
    trials.push({offline,at:clone.nowMs,available,before,opened});
  }
  return {from:e.nowMs,pending,trials};
}
function social(){
  const held=[];
  for(const seed of [19,83,149]){
    const e=B.start(seed);e.advanceVirtual(7*D);
    const relevant=storyView(e).facts.filter(f=>f.tag.startsWith("r3-")||f.tag==="appointment-adjusted");
    held.push({seed,social:relevant.map(f=>({at:f.at,tag:f.tag,chain:f.chain,actors:f.actors,detail:f.data})),
      offers:logs(e,"r3.offer"),relationships:logs(e,"r3.relationship"),actions:logs(e,"life.action").filter(r=>r.payload.origin?.startsWith("r3-social-"))});
  }
  return held;
}
function conflictAtAcceptedVisit(){
  for(const seed of [19,83,149]){
    const program=B.start(seed), start=program.nowMs;
    program.advanceVirtual(7*D);
    const story=storyView(program);
    const accepted=story.facts.find(f=>f.tag==="r3-invite-accepted" && f.place && story.facts.some(g=>
      g.chain===f.chain&&g.tag==="r3-social-completed"));
    if(!accepted) continue;
    const ordinary=B.start(seed);
    ordinary.advanceVirtual(accepted.at-start);
    const pre=storyView(ordinary).active[accepted.chain];
    if(!pre?.slot||pre.slot.stage==="actual") continue;
    const changed=B.restore(ordinary.snapshot());
    const id="r3-directed-close", input={operations:[{op:"environment",place:pre.slot.place,closed:true}]};
    directPower(changed,id,input);
    const outcome=e=>{
      e.advanceVirtual(3*H);
      return {
        chain:storyView(e).facts.filter(f=>f.chain===accepted.chain).map(f=>({at:f.at,tag:f.tag,data:f.data})),
        directions:logs(e,"r3.relationship").filter(r=>r.payload.chain===accepted.chain),
      };
    };
    return {seed,accepted,slot:pre.slot,input,open:outcome(ordinary),closed:outcome(changed)};
  }
  return {reason:"未找到七天内先确认、随后实际完成并能在执行前分支的共同活动"};
}
const results={actors,openingSeed:seed,conditions:"除标明的试验前技能熟悉度外，不改运行状态；停课通知来自正式时间线。",
  concerns:cognitiveAblations(),experience:experienceComparison(),sharedSituation:situatedPersonalities(),
  reconnect:await reconnect(),social:social(),appointmentConflict:conflictAtAcceptedVisit()};
await writeFile(join(target,"directed.json"),JSON.stringify(results,null,2));
console.log("技能同刻对照",results.experience.score??results.experience.reason);
console.log("重新在线（离线小时、实际表达数）",results.reconnect.trials.map(t=>[t.offline,t.opened.length]));
console.log("三条社交留出事件数",results.social.map(x=>[x.seed,x.offers.length,x.relationships.length]));
