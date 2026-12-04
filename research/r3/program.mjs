import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { officialTown } from "../../src/app/town-session.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { castIds } from "../../src/content/town/cast.ts";
import { supportPlan } from "../../src/content/town/interventions.ts";
import { townEnding, townStart } from "../../src/content/town/simulation.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { storyView } from "../../src/story/runtime.ts";
import { mechanisms } from "../../src/r3/types.ts";

const [out, mode="none", seedText="19,83,20261206", armsText="A,B", daysText="90",
  powerProfile=mode==="none"?"player":"research"]=process.argv.slice(2);
const seeds=seedText.split(",").map(Number), arms=armsText.split(","), days=Number(daysText);
if(!out||!["none","dialogue","conflict","support"].includes(mode)||!["player","research"].includes(powerProfile)||!seeds.every(Number.isSafeInteger)||
    !arms.every(a=>a==="A"||a==="B"||mechanisms.includes(a))||!Number.isSafeInteger(days)||days<1||days>90) throw Error(
  "用法：node research/r3/program.mjs <新目录> [none|dialogue|conflict|support] [种子] [A,B,needs,attention,intentions,skills,social,relations] [天数] [player|research]");
await mkdir(out,{recursive:true});
const DAY=86400000, HOUR=3600000;
const scenarios=[];
const dayWindows=new Set([1,2,3,7,30,days]);
const label=(d,id)=>d.config.life.actors[id]?.label??id;
const date=(n)=>new Date(n).toISOString().slice(5,16).replace("T"," ");
const by=(x,k)=>Object.groupBy(x,k);
const rowsToText=rows=>rows.map(r=>JSON.stringify(r)).join("\n")+"\n";
const counts=(values)=>Object.fromEntries(Object.entries(by(values,v=>v)).map(([k,items])=>[k,items.length]));
const noTestMutation="开局、虚拟时钟和终局均沿用正式小镇。相同组别给相同预定输入；若生命线已结束，后续输入不再提交。";

for (const seed of seeds) for(const arm of arms){
  const def=officialTown(arm==="A"?{}:{r3:mechanisms.filter(k=>k!==arm)});
  // No intervention uses precisely the player entry. The other runs need the
  // existing research permissions to supply paired external maintenance inputs.
  const e=def.start(seed,powerProfile==="player"), from=e.nowMs;
  const session=mode==="dialogue"||mode==="support"?bindMioSession(e,def):null;
  const inputs=[], daysLog=[];
  let last=0;
  try{
    for(let day=1;day<=days&&!e.ended;day++){
      e.advanceVirtual(6*HOUR);
      if(mode==="dialogue"&&!e.ended && [4,11,22,38,65].includes(day)){
        const id="r3-research-chat-"+day;
        const text=["我可以听你说，不用急。","我想听听你的想法。","今天想先做自己的事也可以。"][day%3];
        await session.submit(id,text); await session.drain();
        inputs.push({day,id,text,at:e.nowMs});
      }
      if(mode==="conflict"&&!e.ended && [2,9,18,25,40,62].includes(day)){
        const closed=day%2===0;
        const id="r3-research-conflict-"+day;
        directPower(e,id,{operations:[{op:"environment",place:"bookstore",closed}]});
        inputs.push({day,id,closed,place:"bookstore",at:e.nowMs});
      }
      if(mode==="support"&&!e.ended){
        if(day===4){
          const id="r3-study-gift", text="给澪 105 元";
          const reply=await session.submit(id,text); await session.drain();
          inputs.push({day,id,text,at:e.nowMs,status:reply.status});
        }
        const plans=({7:["teacher"],8:["lesson"],12:["budget"],15:["reading"],18:["friend"]})[day]??[];
        for(const plan of plans){const id="r3-study-"+plan;directPower(e,id,supportPlan(plan,e.nowMs,id));inputs.push({day,id,plan,at:e.nowMs});}
      }
      if(!e.ended)e.advanceVirtual(18*HOUR);
      const episode=e.historyTail(e.historySize-last);
      last=e.historySize;
      const actions=episode.filter(r=>r.id==="life.action"&&r.payload.phase==="complete");
      const selected=[];
      for(const actor of castIds){
        const completed=actions.filter(r=>r.payload.actor===actor);
        const choices=completed.filter(r=>!["idle","walk","drink","sleep","wash","morning-reading","morning-class","afternoon-class"].includes(r.payload.action));
        const sample=choices.length?choices.slice(-3):completed.slice(-2);
        selected.push({actor,rows:sample.map(r=> ({at:r.atMs,serial:r.payload.serial,action:r.payload.action,
          label:def.config.life.actions[r.payload.action]?.label??r.payload.action}))});
      }
      daysLog.push({day,to:e.nowMs,selected,offer:episode.filter(r=>r.id==="r3.offer").length});
    }
    const journal=e.historyTail(e.historySize), action=journal.filter(r=>r.id==="life.action"&&r.payload.phase==="complete");
    const story=storyView(e), social=story.facts.filter(f=>f.tag.startsWith("r3-"));
    const people=Object.fromEntries(castIds.map(actor=>[actor,counts(action.filter(r=>r.payload.actor===actor).map(r=>r.payload.action))]));
    const summary={arm,mode,seed,powerProfile,until:e.nowMs,days:(e.nowMs-from)/DAY,ending:townEnding(e)?.kind??null,history:e.historySize,
      offers:journal.filter(r=>r.id==="r3.offer").length,
      social:counts(social.map(r=>r.tag)),skills:counts(journal.filter(r=>r.id==="r3.skill").map(r=>r.payload.phase)),
      relationDirections:journal.filter(r=>r.id==="r3.relationship").length,people,inputs};
    scenarios.push(summary);
    const name=`${seed}-${arm}`;
    if(["A","B"].includes(arm)){
      // Keep the complete reproducible trace in a downloadable compressed file.
      await writeFile(join(out,name+".jsonl.gz"),gzipSync(rowsToText(journal),{level:6}));
      await writeFile(join(out,name+"-days.json"),JSON.stringify(daysLog,null,2));
    }
    console.log(name, mode, summary.days.toFixed(2), summary.ending??"running", summary.offers, summary.social,summary.skills);
  } finally {session?.close();}
}
await writeFile(join(out,"summary.json"),JSON.stringify({mode,requestedDays:days,actualStart:townStart.startMs,scenarios},null,2));

if(arms.includes("A")&&arms.includes("B")){
  const reports=["# 同一座小镇，两条生活线","",noTestMutation,"","## 连续观察"];
  const blind=["# 生活轨迹匿名阅读稿","","每组都是同一初始条件。先读之后再看揭晓索引。评分时留意：日常是否连贯；人物是否有各自的选择；社交结果是否像真实的碰面，而不只是重复安排。"];
  const answer={};
  const {readFile}=await import("node:fs/promises");
  for(const [i,seed] of seeds.entries()){
    const pair=Object.fromEntries(await Promise.all(["A","B"].map(async a=>[a,
      JSON.parse(await readFile(join(out,`${seed}-${a}-days.json`),"utf8"))])));
    const format=(s,limit)=>s.filter(day=>limit(day.day)).flatMap(day=>[`### 第 ${day.day} 日（截至 ${date(day.to)}）`,"",
      ...day.selected.filter(x=>x.rows.length).map(x=>{
        const name=label(officialTown(),x.actor);
        return `${name}当日完成的部分活动：${x.rows.map(r=>r.label).join("、")}。`;
      }),""]);
    for(const a of ["A","B"]){
      const res=scenarios.find(r=>r.arm===a&&r.seed===seed);
      reports.push("",`## 种子 ${seed} · ${a==="A"?"正式版":"R3"}`,"",`实跑 ${res.days.toFixed(2)} 天；${res.ending?"正式终局："+res.ending:"截至观察时仍在生活"}。`,"",
        ...format(pair[a],n=>dayWindows.has(n)),`<details><summary>展开动作证据（前七天摘录）</summary>\n\n\`\`\`json\n${JSON.stringify(pair[a].slice(0,7))}\n\`\`\`\n\n</details>`);
      reports.push("",`完整记录：[逐日证据](${seed}-${a}-days.json) · [事件日志](${seed}-${a}.jsonl.gz)。`);
    }
    const order=seed%2===0?["B","A"]:["A","B"];
    for(const [j,a] of order.entries()){
      const key=`${i+1}-${j+1}`;answer[key]={seed,arm:a};
      blind.push("",`## 记录 ${key}`,"",...format(pair[a],n=>n<=3));
    }
  }
  await writeFile(join(out,"comparison.md"),reports.join("\n")+"\n");
  await writeFile(join(out,"blind.md"),blind.join("\n").trimEnd()+"\n");
  await writeFile(join(out,"reveal.json"),JSON.stringify(answer,null,2));
}
