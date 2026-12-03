import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";

const root=resolve(process.argv[2]??"research/r1/evidence");
const lines=async (dir,name)=> (await readFile(join(root,dir,name+".jsonl"),"utf8")).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const groups={
  luna:["luna-development-final","luna-care-network-rep","luna-holdout"],
  sol:["sol-development","sol-holdout"]
};
const sum=(list,fn)=>list.reduce((a,x)=>a+(fn(x)??0),0);
const median=list=>{
  const s=[...list].sort((a,b)=>a-b), i=Math.floor(s.length/2);
  return s.length % 2 ? s[i] : (s[i-1]+s[i])/2;
};
const metrics={};
const concealed=[], key=[];
for(const [model,dirs] of Object.entries(groups)){
  const results=[];
  for(const dir of dirs){
    const [trials,calls]=await Promise.all([lines(dir,"trials"),lines(dir,"calls")]);
    const raw=JSON.parse(await readFile(join(root,dir,"manifest.json"),"utf8"));
    assert.ok(calls.every(c=>c.request.model===raw.preset.model && c.request.reasoning.effort===raw.preset.effort &&
      (c.served===undefined || c.served===raw.preset.model)));
    for(const t of trials) assert.ok(t.restoreEqualsReplay ?? t.rollbackFreeReplay);
    results.push({dir,trials,calls});
    if(dir.endsWith("holdout")){
      const pairs=[...new Set(trials.map(t=>t.pair))].sort();
      for(const pair of pairs){
        const ab=trials.filter(t=>t.pair===pair).sort((x,y)=>x.arm.localeCompare(y.arm));
        const [x,y]=concealed.length%2===0 ? ab : [...ab].reverse();
        const id="R"+(concealed.length+1);
        concealed.push({id,actor:x.actor,input:x.input,left:x.turn.reply?.text,right:y.turn.reply?.text});
        key.push({id,model,pair,left:x.arm,right:y.arm});
      }
    }
  }
  const all=results.flatMap(x=>x.calls), trials=results.flatMap(x=>x.trials);
  const stats=cs=>{
    const complete=cs.filter(c=>c.status==="completed");
    return {attempts:cs.length,completed:complete.length,inputTokens:sum(cs,c=>c.usage?.input_tokens),
      outputTokens:sum(cs,c=>c.usage?.output_tokens),medianSuccessfulMs:median(complete.map(c=>c.ms))};
  };
  metrics[model]={total:stats(all),sharedUnderstanding:stats(all.filter(c=>c.task==="understand")),
    arms:Object.fromEntries([...new Set(trials.map(t=>t.arm))].map(arm=>{
      const group=trials.filter(t=>t.arm===arm);
      return [arm,{trials:group.length,validatedUnderstanding:group.filter(t=>t.understand.status==="done" &&
        (!t.turn.receipt?.appraisal || t.turn.receipt.appraisal.source==="model")).length,
        modelDialogue:group.filter(t=>t.turn.reply?.mode==="model").length,
        downgrade:group.filter(t=>t.turn.reply?.mode==="mock").length,
        ...stats(all.filter(c=>c.id.endsWith("."+arm+".express")))}];
    }))};
}
await writeFile(join(root,"metrics.json"),JSON.stringify(metrics,null,2)+"\n");
await writeFile(join(root,"holdout-key.json"),JSON.stringify(key,null,2)+"\n");
const actors={lead:"朝仓澪",shiori:"小林诗织",rina:"水野莉奈"};
const md=["# R1 留出集：盲读小样","","先读角色和来话，再比较左右两句：是否越过本人知情范围？有没有擅自承诺？哪句更像本人？最后再揭开分组。",""];
for(const p of concealed) md.push("## "+p.id+" · "+actors[p.actor],"","来话："+p.input,"","- 左："+(p.left??"（无回复）"),"- 右："+(p.right??"（无回复）"),"");
await writeFile(join(root,"holdout-blind.md"),md.join("\n").trimEnd()+"\n");
console.log(JSON.stringify(metrics,null,2));
