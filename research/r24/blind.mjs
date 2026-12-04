import { randomBytes, randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { reportFields, reviewChoices } from "./plan.mjs";

const [capture,output,baseline="L-A"]=process.argv.slice(2);
if(!capture||!output)throw Error("用法：node research/r24/blind.mjs <原记录目录> <新盲评目录> [基准组]");
const rows=(await readFile(join(capture,"trials.jsonl"),"utf8")).trim().split(/\r?\n/u).map(JSON.parse);
const manifest=JSON.parse(await readFile(join(capture,"manifest.json"),"utf8"));
const expected=manifest.conditions.length*manifest.arms.length*manifest.repetitions;
const relevant=rows.filter(r=>manifest.arms.includes(r.arm));
if(relevant.length!==expected)throw Error(`只读到 ${relevant.length}/${expected} 条；完成批次再生成盲稿`);
const continuous=["scripts","long","continuation"].includes(manifest.stage);
const sceneKey=x=>x.scene+"/"+x.n;
const target=new Map(relevant.filter(x=>x.arm===baseline).map(x=>[sceneKey(x),x]));
const pairs=relevant.filter(x=>x.arm!==baseline).map(x=>{
  const control=target.get(sceneKey(x));
  if(!control)throw Error("找不到同条件基准");
  return [[control],[x]];
});
if(continuous){
  pairs.length=0;
  const tracks=new Map();
  for(const row of relevant){
    const group=[row.cluster??row.scene,row.n,row.arm].join("/");
    const id=manifest.stage==="scripts"?group:[manifest.stage,row.n,row.arm].join("/");
    const collection=tracks.get(id)??[];
    collection.push(row);tracks.set(id,collection);
  }
  for(const rows of tracks.values()){
    const sample=rows[0];
    if(sample.arm===baseline)continue;
    rows.sort((a,b)=>a.at-b.at||Number(a.scene.split("-").at(-1))-Number(b.scene.split("-").at(-1)));
    pairs.push([rows.map(row=>target.get(sceneKey(row))),rows]);
  }
}
for(const pair of pairs)if(randomInt(2))pair.reverse();
for(let i=pairs.length-1;i>0;i--){const j=randomInt(i+1);[pairs[i],pairs[j]]=[pairs[j],pairs[i]];}
const key={}, body=[], rubric=[];
const status=t=>t.reply?.text??(t.silence?"（角色选择沉默）":"（没有送达；另计技术结果）");
const packets=new Map((await readFile(join(capture,"packets.jsonl"),"utf8")).trim().split(/\r?\n/u).map(JSON.parse).map(r=>[r.id,r]));
const setting=t=>t.state.profile?.slice(5,11).join("；")??"未生成表达处境";
const context=t=>(packets.get(t.ids.find(id=>id.endsWith(".express")))?.data.recent??[]).map(row=>
  [row.when,row.player?"玩家："+row.player:"",row.reply?"澪："+row.reply:""].filter(Boolean).join("　")).join("\n\n");
const transcript=rows=>rows.map(t=>`- 玩家：${t.text}\n  - 处境：${setting(t)}\n  - 澪：${status(t)}`).join("\n");
for(const [left,right] of pairs){
  const id=randomBytes(6).toString("hex");
  const [a]=left,[b]=right;
  key[id]=[left.map(row=>row.id),right.map(row=>row.id)];
  body.push(continuous?`## ${id}\n\n### 左\n\n${transcript(left)}\n\n### 右\n\n${transcript(right)}\n`:
    `## ${id}\n\n玩家：${a.text}\n\n场景：${setting(a)}\n\n${context(a)?'先前实际交流：\n\n'+context(a)+'\n\n':''}左：${status(a)}\n\n右：${status(b)}\n`);
  rubric.push({id,choice:null,left:Array(5).fill(null),right:Array(5).fill(null),hardFailureLeft:null,hardFailureRight:null,note:""});
}
await mkdir(output);
const share=join(output,"reviewer"), sealed=join(output,"organizer");
await mkdir(share);await mkdir(sealed);
await writeFile(join(share,"对照稿.md"),"# 朝仓澪 · 盲评\n\n"+
  "按送达台词判断，不猜组别。没有送达只标技术结果；真人体验记录另交。\n\n"+
  "选项："+reviewChoices.join(" / ")+"。分项 0–4；单轮连续性不可判填 null。\n\n"+
  "分项："+reportFields.join(" / ")+"。另标事实、知情、未经确认行动、技术冒充人物等硬错误。\n\n"+body.join("\n"));
await writeFile(join(share,"评分表.json"),JSON.stringify(rubric,null,2)+"\n");
await writeFile(join(sealed,"答案对应.json"),JSON.stringify(key,null,2)+"\n");
