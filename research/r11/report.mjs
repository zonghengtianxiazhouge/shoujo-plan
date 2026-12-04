import {readdir,readFile,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {replayPairs} from "./pair-replay.mjs";

const root=resolve(process.argv[2]??"research/r11/evidence");
const read=async path=>JSON.parse(await readFile(path,"utf8"));
async function jsonl(path) {
  try {return (await readFile(path,"utf8")).trim().split("\n").filter(Boolean).map(JSON.parse);}
  catch(e){if(e.code==="ENOENT") return []; throw e;}
}
const groups=[];
for (const x of (await readdir(root,{withFileTypes:true})).filter(x=>x.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))) {
  const dir=join(root,x.name);
  const manifest=await read(join(dir,"manifest.json"));
  groups.push({name:x.name,manifest,calls:await jsonl(join(dir,"calls.jsonl")),trials:await jsonl(join(dir,"trials.jsonl")),fixed:await jsonl(join(dir,"fixed.jsonl"))});
}
const percentile=(values,p)=>values.sort((a,b)=>a-b)[Math.floor((values.length-1)*p)]??null;
const sorted=(counts)=>Object.fromEntries(Object.entries(counts).sort());
const count=(values)=>sorted(values.reduce((o,x)=>(o[x]=(o[x]??0)+1,o),{}));
const stats=(calls)=>({
  attempts:calls.length,completed:calls.filter(c=>c.status==="completed").length,valid:calls.filter(c=>c.structure==="valid").length,
  inputTokens:calls.reduce((n,c)=>n+(c.usage?.input_tokens??0),0),outputTokens:calls.reduce((n,c)=>n+(c.usage?.output_tokens??0),0),
  p50Ms:percentile(calls.filter(c=>c.structure==="valid").map(c=>c.ms),.5),
  failures:count(calls.filter(c=>c.structure!=="valid").map(c=>c.structureError??c.incomplete??c.error?.code??c.error?.message??"HTTP "+c.http))
});
const metrics=groups.map(g=>({batch:g.name,model:g.manifest.preset,expectedScenes:g.manifest.scenes.length,
  calls:stats(g.calls),
  stages:Object.fromEntries(["AB.understand","C.understand","A.express","B.express","C.express"].map(k=>[k,stats(g.calls.filter(c=>c.id.endsWith("."+k)))])),
  arms:Object.fromEntries(g.manifest.arms.map(arm=>{
    const rows=g.trials.filter(t=>t.arm===arm);
    const c=rows.map(t=>t.calls.length);
    return [arm,{trials:rows.length,understand:count(rows.map(t=>t.understand.status)),express:count(rows.map(t=>t.express?.status??"not-created")),
      callsPerTurn:count(c),modelFallback:count(rows.map(t=>t.turn.receipt?.appraisal?.source).filter(x=>["unavailable","timeout","invalid"].includes(x))),
      replies:rows.filter(t=>t.turn.reply).length,silent:rows.filter(t=>t.turn.silence).length,
      replayed:rows.filter(t=>t.restoreEqualsReplay).length}];
  })),
  fixedCases:g.fixed.filter(x=>x.arm==="C").length}));
await writeFile(join(root,"metrics.json"), JSON.stringify(metrics,null,2)+"\n");
const pairs=replayPairs(groups);
if(pairs.length) await writeFile(join(root,"fixed-pairs.jsonl"), pairs.map(x=>JSON.stringify(x)).join("\n")+"\n");

let seed=621124;
const shuffle=values=>{
  const xs=[...values];
  for(let i=xs.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=seed%(i+1); [xs[i],xs[j]]=[xs[j],xs[i]];
  }
  return xs;
};
const named={lead:"澪",shiori:"诗织"};
const blindGroups=shuffle(groups.filter(g=>g.manifest.preset).flatMap(g=>g.manifest.scenes.flatMap(scene=>{
  const rows=g.trials.filter(t=>t.scene===scene.id && t.arm!=="D").sort((a,b)=>a.arm.localeCompare(b.arm));
  return rows.length ? [{g,scene,rows}] : [];
})));
const blind=["# R1.1 匿名对白对照","","先盲读，后看答案。优先看：是否接住原话、语气是否符合当次关系、有没有替玩家认定动机或编造经历。","仅对照三个在线配置；纯程序组单列为工程基线。每个场景内答复顺序独立打乱。无台词的两种情况单独标记。",""];
const key=[];
if(!blindGroups.length) blind.push("尚无真实模型对白。纯程序组是运行与存档证据，不用于语言质量盲评。");
for(const [i,{g,scene,rows}] of blindGroups.entries()) {
  const id="Q"+String(i+1).padStart(2,"0");
  const state=rows[0].before, relation=state.trust<30?"戒备":state.trust<68?"相处过":"信任";
  const mood=state.ease<30?"紧绷":state.ease<68?"平静":"放松";
  blind.push("## "+id,"","样本："+(g.manifest.split==="holdout"?"留出":"开发")+"；角色："+(named[scene.actor]??"小镇人物")+"；关系："+relation+"；此刻："+mood+"。"+
    (scene.activity ? "此刻在整理笔记和作业。" : "")+
    (scene.goal ? "本人有正在进行的攒钱买书目标。" : ""),"");
  if(scene.history) blind.push("前一轮玩家："+scene.history.player,"前一轮角色："+scene.history.reply,"");
  blind.push("**玩家："+scene.input+"**","");
  for(const [j,r] of shuffle(rows).entries()) {
    const label="甲乙丙丁"[j];
    const answer=r.turn.reply?.text??(r.turn.silence ? "（角色选择不说话）" : "（没有送达对白）");
    blind.push("**"+label+"**　"+answer,"");
    key.push({id,label,batch:g.name,scene:scene.id,arm:r.arm});
  }
}
await writeFile(join(root,"blind.md"),blind.join("\n").trimEnd()+"\n");
await writeFile(join(root,"answer-key.json"),JSON.stringify(key,null,2)+"\n");
