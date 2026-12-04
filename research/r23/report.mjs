import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
const root=new URL("./evidence/",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");
const write=(path,data)=>writeFile(new URL(path,root),data);
const json=async p=>JSON.parse(await read(p));
const jsonl=async p=>(await read(p)).trim().split("\n").map(JSON.parse);
let rng=20304;
function shuffle(xs){
  const a=[...xs];
  for(let n=a.length-1;n>0;n--){
    rng=(Math.imul(rng,1664525)+1013904223)>>>0;
    const j=rng%(n+1);[a[n],a[j]]=[a[j],a[n]];
  }
  return a;
}
const blind=(r)=>r?.reply?.mode==="model"?r.reply.text:r?.reply?"〈程序兜底，语气不计分〉":r?.silence?"〈角色主动沉默〉":"〈未送达〉";
const totals={};
const key={};
const compilation={};
for(const name of ["holdout","trajectory","evolution","threshold","matched"]){
  assert.ok((await json(name+"/completed.json")).ok);
  const m=await json(name+"/manifest.json"), calls=await jsonl(name+"/calls.jsonl"), requests=await jsonl(name+"/requests.jsonl"),
    trials=await jsonl(name+"/trials.jsonl");
  const reqMap=new Map(requests.map(x=>[x.id,x.request]));
  assert.equal(trials.length,m.arms.length*m.scenes.length);
  assert.equal(reqMap.size,calls.length);
  for(const c of calls) {
    const req=reqMap.get(c.id);
    assert.equal(req.model,"gpt-6-luna");
    assert.equal(req.reasoning.effort,"xhigh");
    assert.equal(c.served,"gpt-6-luna");
    assert.equal(c.reasoning.effort,"xhigh");
  }
  for(const t of trials)assert.ok(t.restore&&t.replay&&t.ids.every(id=>reqMap.has(id)));
  const out=[
    "# "+({holdout:"匿名对白：单轮留出",trajectory:"匿名对白：连续两天",evolution:"匿名对白：局部信念对照",
      threshold:"匿名对白：局部信念补测",matched:"匿名对白：固定理解、同句重复对照"})[name],
    "",
    "先读原话，别开揭晓索引。按自然度、辨识度、独立性和事实边界读。",
    "把真实好奇和程式追问分开；短答不用扣分。留意谁在做事、有没有擅自承诺或补写旧事。程序兜底不计语气分。允许打平。",
    "",
  ];
  if(name==="trajectory"){
    key[name]={};
    for(const [i,arm] of shuffle(m.arms).entries()){
      const id="路线 "+(i+1);key[name][id]=arm;
      out.push("## "+id,"");
      for(const s of m.scenes)out.push((s.id.startsWith("day1")?"第一天":"第二天")+" · "+s.text,"",
        "澪："+blind(trials.find(r=>r.scene===s.id&&r.arm===arm)),"");
    }
  }else{
    key[name]={};
    for(const [n,s] of m.scenes.entries()){
      const id=name[0].toUpperCase()+String(n+1).padStart(2,"0");
      key[name][id]={scene:s.id,variants:{}};
      const b=trials.filter(r=>r.scene===s.id);
      out.push("## "+id,"", "来话："+s.text);
      if(name==="holdout"&&s.id.startsWith("chalk-")){
        out.push("处境："+(s.trust<35?"不太熟":"相熟")+"，"+(s.ease<35?"低落":"放松")+"。");
      }
      out.push("");
      for(const [i,t] of shuffle(b).entries()){
        const slot=id+"-"+(i+1);
        key[name][id].variants[slot]=t.arm;
        out.push("- **"+slot+"**："+blind(t));
      }
      out.push("");
      if(s.effect){
        const before=await json(name+"/"+s.id+"-before-compiled.json");
        const after=await json(name+"/"+s.id+"-after-compiled.json");
        const a=before.data.personaV2,b=after.data.personaV2;
        assert.equal(before.revision,1);assert.equal(after.revision,2);
        assert.notDeepEqual(a.tendencies.beliefs[0],b.tendencies.beliefs[0]);
        assert.deepEqual({...a,tendencies:{...a.tendencies,beliefs:a.tendencies.beliefs.slice(1)}},
          {...b,tendencies:{...b.tendencies,beliefs:b.tendencies.beliefs.slice(1)}});
        compilation[s.id]={suite:name,otherPersonaContentEqual:true,
          otherPacketEqual:JSON.stringify({...before.data,personaV2:null})===JSON.stringify({...after.data,personaV2:null}),
          systemEqual:before.system===after.system};
      }
    }
  }
  const perArm=Object.fromEntries(m.arms.map(arm=>{
    const mine=trials.filter(t=>t.arm===arm), texts=mine.filter(t=>t.reply?.mode==="model").map(t=>t.reply.text);
    const actual=calls.filter(c=>c.id.endsWith("."+arm+".express"));
    const len=texts.map(s=>Array.from(s).length).sort((a,b)=>a-b);
    return [arm,{trials:mine.length,delivered:mine.filter(t=>t.reply).length,realReply:texts.length,
      fixture:mine.filter(t=>t.reply?.mode==="mock").length,silence:mine.filter(t=>t.silence).length,
      questionMarks:texts.filter(s=>/[?？]/u.test(s)).length,medianChars:len.length?(len[Math.floor((len.length-1)/2)]+len[Math.floor(len.length/2)])/2:null,
      meanExpressionInputTokens:actual.length?Math.round(actual.reduce((a,c)=>a+(c.usage?.input_tokens??0),0)/actual.length):null}];
  }));
  totals[name]={trials:trials.length,calls:calls.length,completed:calls.filter(c=>c.status==="completed").length,
    inputTokens:calls.reduce((n,c)=>n+c.usage.input_tokens,0),outputTokens:calls.reduce((n,c)=>n+c.usage.output_tokens,0),
    incomplete:calls.filter(c=>c.status!=="completed").map(({id,status,incomplete})=>({id,status,incomplete})),perArm};
  await write("blind-"+name+".md",out.join("\n").trimEnd()+"\n");
}
await write("answer-key.json",JSON.stringify(key,null,2)+"\n");
await write("metrics.json",JSON.stringify({totals,compilation},null,2)+"\n");
