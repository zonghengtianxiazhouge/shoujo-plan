import assert from "node:assert/strict";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {isDeepStrictEqual as same} from "node:util";
import {lines,fromGit,original,pin} from "./frozen.mjs";

const root=process.argv[2]??"research/r22/evidence";
const put=(name,value)=>writeFile(join(root,name),typeof value==="string"?value:JSON.stringify(value,null,2)+"\n");
const batches=await Promise.all((await readdir(root,{withFileTypes:true})).filter(d=>d.isDirectory()).map(async d=>{
  const read=f=>readFile(join(root,d.name,f),"utf8");
  const manifest=JSON.parse(await read("manifest.json"));
  assert.ok(JSON.parse(await read("completed.json")).ok,d.name+" 批次未完成");
  return {name:d.name,manifest,calls:lines(await read("calls.jsonl")),turns:lines(await read("trials.jsonl"))};
}));
const by=new Map(batches.map(b=>[b.name,b]));
const delivered=t=>t.reply?.text;
const hasQuestion=text=>/[？?]/u.test(text??"");
const count=(list,fn)=>list.filter(fn).length;
const metric=b=>{
  const table={};
  for(const arm of b.manifest.arms){
    const turns=b.turns.filter(t=>t.arm===arm&&t.phase!=="prehistory");
    const calls=b.calls.filter(c=>c.id.endsWith("."+arm+".express")&&!/^p\d+\./u.test(c.id));
    const good=calls.filter(c=>c.usage);
    table[arm]={trials:turns.length,delivered:count(turns,delivered),question:count(turns,t=>hasQuestion(delivered(t))),
      invalid:count(calls,c=>c.structure==="invalid"),waiting:count(turns,t=>t.hearing?.error==="expired"||t.deferred.length&&!t.reply),
      newCalls:count(calls,c=>!c.reusedFrom),reusedCalls:count(calls,c=>c.reusedFrom),
      meanInput:good.length?Math.round(good.reduce((n,c)=>n+c.usage.input_tokens,0)/good.length):null,
      meanOutput:good.length?Math.round(good.reduce((n,c)=>n+c.usage.output_tokens,0)/good.length):null};
  }
  return {newCalls:count(b.calls,c=>!c.reusedFrom),reused:count(b.calls,c=>c.reusedFrom),table,
    failures:b.calls.filter(c=>c.http!==200||c.structure!=="valid").map(c=>({id:c.id,http:c.http,model:c.served,structure:c.structure,
      status:c.status,error:c.error??c.structureError,incomplete:c.incomplete})),
    nondelivery:b.turns.filter(t=>!delivered(t)).map(({id,arm,hearing,expression,deferred,silence})=>({id,arm,hearing,expression,deferred,silence}))};
};
const metrics=Object.fromEntries(batches.map(b=>[b.name,metric(b)]));
const requestBody=c=>JSON.parse(c.request.input[1].content);
for(const m of ["luna","sol"]){
  const all=[...by.get("oral-"+m).turns,...by.get("pilot-"+m).turns];
  for(const arm of ["A","A1","A2","A3"]){
    const set=new Set(all.filter(t=>t.arm===arm).map(t=>t.number));
    assert.deepEqual([...set].sort((a,b)=>a-b),Array.from({length:64},(_,i)=>i+1),m+" 缺口语原题");
  }
  const p=by.get("pilot-"+m), pick=(id,arm)=>p.calls.find(c=>c.id===id+".1."+arm+".express");
  for(const [id,check] of [
    ["s14",d=>assert.match(d.profile[1],/推理小说/u)],
    ["s19",d=>assert.deepEqual(d.recentLife,[{when:"今天 16:57",event:"吃了自己做的饭"}])],
    ["s57",d=>assert.equal(d.recent[0].when,"昨天")],
  ]){
    const a=requestBody(pick(id,"A")), fixed=requestBody(pick(id,"A1"));
    assert.deepEqual(fixed.profile,a.profile,id+" 生活修正改变了原角色投影");
    check(fixed);
  }
  for(const suffix of ["oral","sleep"]){
    const fixed=by.get("refs-"+suffix+"-"+m);
    assert.ok(fixed.turns.every(t=>t.reply&&t.restore&&t.replay));
    const sourceCalls=suffix==="oral"?[...p.calls,...by.get("oral-"+m).calls]:by.get("diagnostic-"+m).calls;
    for(const c of fixed.calls.filter(c=>c.task==="express")){
      const old=sourceCalls.find(r=>r.id===c.id.replace(".A1R.",".A1."));
      assert.equal(c.request.input[1].content,old.request.input[1].content,c.id+" 引用说明改动了事实");
      const extra=" recentLife 和 recent 可以用来回答，但没有可引用编号；用到这些字段时 refs 填 []，除非另有实际采用的 evidence.ref。";
      assert.ok(c.request.input[0].content===old.request.input[0].content||
        c.request.input[0].content===old.request.input[0].content+extra);
    }
  }
  const b=by.get("examples-"+m);
  for(const c of b.calls.filter(x=>x.id.endsWith(".E.express"))){
    const bare=b.calls.find(x=>x.id===c.id.replace(".E.",".E0."));
    const expected=structuredClone(c.request), data=JSON.parse(expected.input[1].content);
    delete data.fictionalExamples;
    expected.input[0].content=expected.input[0].content.replace(" fictionalExamples 只举口吻，不是往事，不照抄。","");
    expected.input[1].content=JSON.stringify(data);
    assert.deepEqual(bare.request,expected,c.id+" 例句消融混入其他变化");
  }
  const reactions=by.get("reaction-"+m);
  for(const c of reactions.calls.filter(x=>x.id.endsWith(".D.express"))){
    const bare=reactions.calls.find(x=>x.id===c.id.replace(".D.",".D0."));
    const expected=structuredClone(c.request), data=requestBody(c);
    assert.ok(data.reaction);
    delete data.reaction;
    expected.input[0].content=expected.input[0].content.replace(" reaction 只是此刻一点感受，不必说出来，更不决定答应还是拒绝。","");
    expected.input[1].content=JSON.stringify(data);
    assert.deepEqual(bare.request,expected,c.id+" 即时感受消融混入其他变化");
  }
  const d=by.get("diagnostic-"+m);
  for(const a of d.calls.filter(c=>c.id.endsWith(".A1.express"))){
    const find=arm=>d.calls.find(c=>c.id===a.id.replace(".A1.","."+arm+"."))?.request;
    const p=find("P"), note=find("M"), left=JSON.parse(a.request.input[1].content);
    assert.ok(p&&note);
    const other=JSON.parse(p.input[1].content), removed=[1,2,3,4,15];
    assert.deepEqual({...other,profile:other.profile.map((v,i)=>removed.includes(i)?left.profile[i]:v)},left);
    assert.equal(p.input[0].content,a.request.input[0].content);
    assert.equal(note.input[1].content,a.request.input[1].content);
    assert.ok(note.input[0].content===a.request.input[0].content||
      note.input[0].content===a.request.input[0].content.replace("别重复上轮句式、惯例安慰、总结或追问。",""));
    for(const arm of ["A2","A3"])assert.equal(find(arm).input[1].content,a.request.input[1].content);
  }
}

const archived=[];
for(const [batch,ref] of [["luna-holdout-final",pin],["sol-holdout-final",pin],["sol-long",original],["sol-continuation-mood",pin]]){
  const dir="research/r21/evidence/"+batch+"/";
  const trials=fromGit(ref,dir+"trials.jsonl").filter(t=>!/^p\d+$/u.test(t.id));
  const calls=new Map(fromGit(ref,dir+"calls.jsonl").map(c=>[c.id,c]));
  const groups={};
  const rows=[];
  for(const t of trials.filter(t=>["A","B","C","D","E","F"].includes(t.arm))){
    const c=calls.get(t.id+"."+t.arm+".express");
    const u=calls.get(t.id+".understand");
    const data=c&&JSON.parse(c.request.input[1].content), rag=data?.fictionalExamples;
    const a=calls.get(t.id+".A.express");
    const base=a&&JSON.parse(a.request.input[1].content);
    const fields=data&&base?Object.keys({...base,...data}).filter(k=>!same(base[k],data[k])):[];
    const g=groups[t.arm]??={total:0,delivered:0,questions:0,examples:0,intent:0,reaction:0,questionsWithoutExamples:0};
    g.total++;g.delivered+=Boolean(delivered(t));g.questions+=hasQuestion(delivered(t));g.examples+=Boolean(rag?.length);
    g.intent+=Boolean(data?.expressionIntent);g.reaction+=Boolean(data?.reaction);
    g.questionsWithoutExamples+=hasQuestion(delivered(t))&&!rag?.length;
    rows.push({id:t.id,arm:t.arm,input:t.input,reply:delivered(t),request:c?.id,sharedHearing:u?.id,
      elidedProfile:data?.profile?.filter(v=>v==="").length,examples:rag?.length??0,intent:data?.expressionIntent,
      reaction:data?.reaction,tendency:data?.tendency,systemDiffers:c&&a?c.request.input[0].content!==a.request.input[0].content:undefined,fields});
  }
  archived.push({batch,ref,groups,rows});
}
await put("archive-audit.json",archived);
await put("metrics.json",metrics);

let rng=20261204;
const scramble=list=>{
  const copy=[...list];
  for(let i=copy.length-1;i>0;i--){rng=(Math.imul(rng,1664525)+1013904223)>>>0;const j=rng%(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
};
const title="# 澪的匿名对白｜先读实际送达，再揭晓";
const rubric="分别判断：哪句更像正在过自己生活的澪？是自然回应、独立表达，还是套路追问、复述情绪、越俎代庖？有值得问的问题时不扣分。标出事实错认、跑题以及双方各有长处的平局。未送达与主动沉默分开。";
const show=t=>delivered(t)??(t.silence?"（角色选择沉默）":"（未送达）");
const key={};
const blind=[title,"",rubric,""];
for(const m of ["luna","sol"]){
  const b=by.get("oral-"+m), p=by.get("pilot-"+m);
  blind.push("## 原始口语 64 条 · "+(m==="luna"?"模型一":"模型二"),"");
  for(const n of Array.from({length:64},(_,i)=>i+1)){
    const ts=scramble([...b.turns,...p.turns].filter(t=>t.number===n&&["A","A1","A2","A3"].includes(t.arm)).sort((a,b)=>a.arm.localeCompare(b.arm)));
    const id="O-"+m[0]+"-"+n;
    blind.push("### "+id+" · "+ts[0].text,"",
      "澪正在："+ts[0].before.activity.join("、")+"；地点："+ts[0].before.place+(ts[0].before.trust>=75?"；熟悉":ts[0].before.trust<30?"；戒备":""),"");
    key[id]=ts.map(t=>t.arm);
    ts.forEach((t,i)=>blind.push("- "+(i+1)+"：「"+show(t)+"」"));
    blind.push("");
  }
}
await put("blind-oral.md",blind.join("\n").trimEnd()+"\n");
for(const name of ["long-luna","long-sol","continuation-sol","continuation-luna"]){
  const b=by.get(name);
  if(!b)continue;
  const order=scramble(b.manifest.arms);
  key[name]=order;
  const text=[title,"",rubric,"","同一位置的编号贯穿整条轨迹。每一路使用自己前面实际收到的对白；不是自适应真人对聊。",""];
  const phase=b.turns.filter(t=>t.phase==="prehistory").sort((a,b)=>a.id.localeCompare(b.id));
  if(phase.length){
    text.push("## 六轮共同前史","");
    phase.forEach(t=>text.push("- 玩家："+t.text+"　澪："+show(t)));
    text.push("");
  }
  for(const n of [...new Set(b.turns.filter(t=>t.phase==="trajectory").map(t=>t.number))].sort((a,b)=>a-b)){
    const set=b.turns.filter(t=>t.phase==="trajectory"&&t.number===n);
    text.push("### "+n+" · "+set[0].text,"");
    order.forEach((a,i)=>{
      const t=set.find(t=>t.arm===a);
      text.push("- "+(i+1)+"：「"+show(t)+"」");
    });
    text.push("");
  }
  await put("blind-"+name+".md",text.join("\n").trimEnd()+"\n");
}
const controls=[title,"",rubric,""];
for(const m of ["luna","sol"])for(const suite of ["diagnostic","examples","reaction"]){
  const b=by.get(suite+"-"+m);
  controls.push("## "+({diagnostic:"人格、事实与表达",examples:"固定例句",reaction:"即时感受提示"}[suite])+" · "+(m==="luna"?"模型一":"模型二"),"");
  for(const id of [...new Set(b.turns.map(t=>t.id))].sort()){
    const set=scramble(b.turns.filter(t=>t.id===id).sort((a,b)=>a.arm.localeCompare(b.arm)));
    const k=suite[0]+"-"+m[0]+"-"+id;
    key[k]=set.map(t=>t.arm);
    controls.push("### "+k+" · "+(set[0].text??"（澪主动开口）"),"");
    set.forEach((t,i)=>controls.push("- "+(i+1)+"：「"+show(t)+"」"));
    controls.push("");
  }
}
await put("blind-controls.md",controls.join("\n").trimEnd()+"\n");
await put("answer-key.json",key);
