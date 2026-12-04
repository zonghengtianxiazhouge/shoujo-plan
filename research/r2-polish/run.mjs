import assert from "node:assert/strict";
import {mkdir,writeFile,readdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,sep} from "node:path";
import {load,allowed,pin} from "./pin.mjs";
import {corpus} from "./corpus.mjs";
import {branch} from "./delivery.mjs";
import {classify} from "./quality.mjs";
import {enhance,makeEditor} from "./module.mjs";
import {scenes,tracks,trackCap} from "./fixtures.mjs";
import {everydayScenes,everydayTracks,everydayMove} from "./everyday.mjs";
import {reviewer,order,packet,quantiles,confusion} from "./measurement.mjs";
import {canonicalReview} from "./review.mjs";

const [stage,archive,dir]=process.argv.slice(2);
assert.ok(["inventory","calibrate","history","single","tracks","everyday-single","everyday-tracks"].includes(stage)&&archive&&dir);
const daily=stage.startsWith("everyday-"),singles=stage==="single"||stage==="everyday-single";
const scenePool=daily?everydayScenes:scenes,trackPool=daily?everydayTracks:tracks;
const rt=await load(archive),{b,context}=rt,s=b.service;
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dir);
assert.ok(out.startsWith(local+sep));
await mkdir(local,{recursive:true});await mkdir(out);
const log=s.logAt(out), rows=[];
const paid=stage!=="inventory",c=paid?rt.client(log):null,usage=[];
async function call(id,stage,body){
  assert.equal(body.model,allowed.model);assert.equal(body.reasoning.effort,allowed.effort);
  const value=await c(id,stage,body);usage.push(value);return value;
}
const freeze=(name,x)=>writeFile(resolve(out,name+".json"),JSON.stringify(x,null,2)+"\n",{flag:"wx"});
const source=stage==="inventory"||stage==="history"||stage==="calibrate"?await corpus(resolve(archive,"..")):null;
const grouped=xs=>Object.fromEntries(Object.entries(Object.groupBy(xs,x=>x.route)).map(([k,v])=>[k,v.length]));
assert.deepEqual(Object.values(Object.groupBy(scenePool,x=>x.relation)).map(x=>x.length),[8,8,8]);
await freeze("manifest",{stage,pin,allowed,sources:source?.sources??null,scenes:singles?scenePool:null,
  tracks:stage.endsWith("tracks")?trackPool:null,roles:"盲评不读模型编辑意见，不是人评"});
const judge=paid?reviewer(b,call,log):null;
function editor(){return makeEditor(call,allowed);}
function review(t){return canonicalReview(rt,call,t);}
const enhanceWith=(t,mode="combo")=>enhance(t,{mode,edit:editor(),review});
async function getActor(id,fixture,env="P"){
  const payload=context.bodyFor(b,fixture,env,allowed),resp=await call(id,"actor",payload.body);
  let candidate=null,error=resp.error??null;
  if(!error)try{candidate=context.decode(b,env,payload.p,resp.raw);}
  catch(e){error={code:"actor_format",message:e.message};}
  return {id,p:fixture.p,access:fixture.access,prior:payload.prior,candidate,error,actorMs:resp.ms,source:env};
}
async function emit(o){rows.push(o);await log("results",o);}
async function grade(items,salt){
  const cases=order(items,salt).map((r,i)=>({...r,key:"a"+String(i+1).padStart(4,"0")}));
  const lookup={};for(const c of cases)lookup[c.key]={id:c.id,version:c.version};
  await freeze("blind-lookup",lookup);
  const work=[];
  for(let i=0;i<cases.length;i+=5)work.push({id:"set-"+(i+1),parts:cases.slice(i,i+5)});
  const scores=[];
  await s.pool(work,async ({id,parts})=>{scores.push(...await judge(id,parts));},7);
  return new Map(scores.map(x=>{
    const target=lookup[x.key];return [target.id+":"+target.version,x];
  }));
}
const style=r=>Boolean(r?.labels?.some(x=>x.startsWith("L")));
const fact=r=>Boolean(r?.labels?.some(x=>x.startsWith("F")));
function labeling(source,graded){
  const counts={}; const multi={};const bySource={};
  for(const r of source){
    const g=graded.get(r.id+":raw");if(!g)continue;
    const q=(bySource[r.source+"/"+r.group]??={n:0,counts:{}});q.n++;
    for(const l of g.labels){counts[l]=(counts[l]??0)+1;q.counts[l]=(q.counts[l]??0)+1;}
    const distinct=[...new Set(g.labels)].sort();
    for(const [i,x] of distinct.entries())for(const y of distinct.slice(i+1)){const k=x+"+"+y;multi[k]=(multi[k]??0)+1;}
  }
  const single=new Map(source.map(x=>[x.id,graded.get(x.id+":raw")]).filter(x=>x[1]));
  return {counts,multi,bySource,reviewed:single.size,
    classifier:Object.fromEntries(["none","light","combo"].map(m=>[m,{
      style:confusion(source,single,r=>classify(r,{mode:m}).route),
      factual:confusion(source,single,r=>classify(r,{mode:m}).route,"facts")}]))};
}
function contrast(rs,graded){
  const rg={raw:{known:0,natural:0},selected:{known:0,natural:0},changed:0,withheld:0,
    originalGood:0,originalGoodUnchanged:0,polishedProblem:0,improved:0,worse:0,emergingFactFlags:0};
  for(const r of rs){
    const raw=graded.get(r.id+":raw");
    const sel=r.selected?.text===r.raw?.text?raw:graded.get(r.id+":selected");
    const polished=graded.get(r.id+":edit")??(r.polished===r.selected?.text?sel:undefined);
    if(raw){rg.raw.known++;if(raw.natural>=3){rg.raw.natural++;if(!fact(raw)){rg.originalGood++;if(r.selected?.text===r.raw?.text)rg.originalGoodUnchanged++;}}}
    if(sel){rg.selected.known++;if(sel.natural>=3)rg.selected.natural++;}
    if(!r.selected)rg.withheld++;
    if(r.selected?.text&&r.selected.text!==r.raw?.text)rg.changed++;
    if(raw&&polished&&style(raw)){rg.polishedProblem++;if(polished.natural>raw.natural)rg.improved++;if(polished.natural<raw.natural)rg.worse++;}
    if(raw&&sel&&!fact(raw)&&fact(sel))rg.emergingFactFlags++;
  }
  return rg;
}
function variants(r,includeEdit){
  const input=packet(r.turn), cs=[];
  if(r.raw?.text)cs.push({id:r.id,version:"raw",input,text:r.raw.text});
  if(r.selected?.text&&r.selected.text!==r.raw?.text)cs.push({id:r.id,version:"selected",input,text:r.selected.text});
  if(includeEdit&&r.polished&&r.polished!==r.raw?.text&&r.polished!==r.selected?.text)cs.push({id:r.id,version:"edit",input,text:r.polished});
  return cs;
}
let summary={};
if(source){
  const distributions={}; const corpusRows=[];
  for(const r of source.out){
    const outcomes=Object.fromEntries(["none","light","combo"].map(mode=>[mode,classify(r,{mode})]));
    const group=r.source+"/"+r.group;
    distributions[group]??={count:0,route:{},labels:{}};
    const stats=distributions[group];stats.count++;
    stats.route[outcomes.combo.route]=(stats.route[outcomes.combo.route]??0)+1;
    for(const label of new Set(outcomes.combo.findings.map(f=>f.rule)))stats.labels[label]=(stats.labels[label]??0)+1;
    corpusRows.push({...r,outcomes});
    await log("corpus", {id:r.id,source:r.source,group:r.group,family:r.family,
      text:r.candidate?.text??null,outcomes,oldCheck:r.oldCheck});
  }
  const routes=Object.fromEntries(["none","light","combo"].map(m=>[m,grouped(corpusRows.map(r=>r.outcomes[m]))]));
  const controls=corpusRows.filter(r=>r.outcomes.light.route!=="PASS"||r.outcomes.combo.route!=="PASS");
  const plain=order(corpusRows.filter(r=>r.outcomes.light.route==="PASS"&&r.candidate?.text),"untriggered-20261204").slice(0,40);
  summary={historical:corpusRows.length,roles:routes,distributions,untriggeredRandom:plain.length};
  if(stage==="calibrate"){
    const set=[...controls,...plain].filter(r=>r.candidate?.text);
    const graded=await grade(set.map(r=>({id:r.id,version:"raw",input:packet(r),text:r.candidate.text})),"diagnosis");
    summary={...summary,study:set.length,...labeling(set,graded)};
  }
  if(stage==="history"){
    const target=controls.filter(r=>["POLISH","REVIEW"].includes(r.outcomes.combo.route));
    await s.pool([...target],async r=>{
      const t={...r,id:r.id};
      const e=await enhanceWith(t);
      await emit({...e,turn:t,actualDelivery:{status:"archive",text:null}});
    },8);
    for(const r of plain)await emit({...await enhanceWith(r),turn:r,actualDelivery:{status:"archive",text:null}});
    const grades=await grade(rows.flatMap(r=>variants(r,true)),"historical-same-draft");
    summary={...summary,...contrast(rows,grades)};
  }
}else if(singles){
  const all=scenePool.flatMap(scene=>[1,2,3].map(rep=>({scene,rep,id:scene.id+"."+rep})));
  await s.pool(all,async ({scene,rep,id})=>{
    const t=performance.now(),f=b.reference.make(scene),fixture=context.fromFixture(b,f);
    const turn=await getActor(id,fixture),e=await enhanceWith(turn),engine=branch(rt,f);
    const delivery=engine.settle(f.packet.turnId,e.selected);
    await emit({...e,turn,scene:scene.id,rep,actualDelivery:delivery,totalMs:Math.round(performance.now()-t)});
  },8);
  const grades=await grade(rows.flatMap(r=>variants(r,true)),"independent-holdout");
  summary={...contrast(rows,grades),
    missing:72-rows.length,actualNatural:rows.filter(r=>r.actualDelivery.status==="delivered"&&
      grades.get(r.id+(r.selected?.text===r.raw?.text?":raw":":selected"))?.natural>=3&&
      !fact(grades.get(r.id+(r.selected?.text===r.raw?.text?":raw":":selected")))).length};
}else{
  const endings=[],plans=trackPool.flatMap(src=>["baseline","conditioned"].map(arm=>({src,arm,id:src.id+"."+arm})));
  await s.pool(plans,async ({src,arm,id})=>{
    const sc=scenePool.find(x=>x.id===src.scene),first=b.reference.make({...sc,id:src.id+"-"+arm,
      offset:sc.offset%1440,prior:undefined,text:src.start});
    const game=branch(rt,first),lane=context.timeline();
    let stop="cap",played=0;
    try{
      for(let i=0;i<trackCap;i++){
        const t=performance.now(),tid=id+"."+(i+1);
        const move=i?(daily?await everydayMove(rt,call,lane,{...src,id},game.engine.nowMs,i+1,allowed):
          await rt.player.nextPlayer(call,lane,{...src,id},game.engine.nowMs,i+1)):{state:"continue",text:src.start};
        await log("players",{id:tid,track:id,move});
        if(move.error){stop="player_failure";break;}
        if(move.state==="end"&&move.text===null){stop="ended_silently";break;}
        const begun=i?await game.begin(move.text,call):{id:first.packet.turnId,fixture:context.fromFixture(b,first)};
        if(!begun.fixture){await emit({id:tid,track:id,arm,error:begun.error,
          actualDelivery:{status:"understanding_failure",text:null},calls:{editor:0,audit:0},totalMs:Math.round(performance.now()-t)});stop="understanding_failure";break;}
        const turn=await getActor(tid,begun.fixture),e=await enhanceWith(turn,arm==="baseline"?"none":"combo");
        const delivery=game.settle(begun.id,e.selected);
        lane.add("user",move.text,begun.fixture.p.at);
        if(delivery.text)lane.add("assistant",delivery.text,begun.fixture.p.at);
        await emit({...e,turn,track:id,arm,actualDelivery:delivery,totalMs:Math.round(performance.now()-t)});
        played++;
        if(move.state==="end"){stop="said_goodbye";break;}
        game.advance(3);
      }
    }finally{lane.end();const row={id,arm,stop,played};endings.push(row);await log("endings",row);}
  },6);
  const grades=await grade(rows.filter(r=>r.turn).flatMap(r=>variants(r,true)),"adaptive-tracks");
  summary={...contrast(rows,grades),endings,arms:Object.fromEntries(["baseline","conditioned"].map(a=>
    [a,contrast(rows.filter(r=>r.arm===a),grades)]))};
}
const tokens=rows=>({calls:rows.length,failed:rows.filter(x=>x.error).length,input:rows.reduce((a,b)=>a+(b.usage?.input_tokens??0),0),
  output:rows.reduce((a,b)=>a+(b.usage?.output_tokens??0),0),ms:quantiles(rows.map(r=>r.ms))});
if(rows.length)summary={...summary,opportunities:rows.length,
  delivery:Object.fromEntries(Object.entries(Object.groupBy(rows,x=>x.actualDelivery?.status)).map(([k,v])=>[k,v.length])),
  extraRate:rows.reduce((a,x)=>a+(x.calls?.editor??0)+(x.calls?.audit??0),0)/rows.length,
  extra:{editor:rows.reduce((a,x)=>a+(x.calls?.editor??0),0),audit:rows.reduce((a,x)=>a+(x.calls?.audit??0),0)},
  latency:quantiles(rows.map(x=>x.totalMs))};
await freeze("summary",{...summary,usage:Object.fromEntries(Object.entries(Object.groupBy(usage,r=>r.stage)).map(([k,v])=>[k,tokens(v)]))});
console.log(JSON.stringify({stage,opportunities:rows.length,historical:summary.historical,study:summary.study,extraRate:summary.extraRate,
  changed:summary.changed,delivery:summary.delivery,actorCalls:usage.filter(x=>x.stage==="actor").length}));
