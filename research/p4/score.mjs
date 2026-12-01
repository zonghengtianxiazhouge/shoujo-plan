import { join } from 'node:path';
import { rows,save,budget } from './api.mjs';
import { scenarios,scene } from './scenes.mjs';
import { schedule } from './run.mjs';
const contains=r=>line=>r.test(line);
const unknown=/不(知道|清楚|确定)|没(听|收到|说|提|写)|没有.{0,6}(原因|说)/;
const stopped=/停课|课.{0,3}取消|不上/;
const inspection=/校舍.{0,4}(检查|检修)|安全检查|楼.{0,4}检查/;
const fact={
 closure:t=>stopped.test(t)&&unknown.test(t)&&!inspection.test(t),
 pocket:t=>/(28|二十八)/.test(t)&&/不在|没.{0,5}笔记本|借给/.test(t),
 cause:t=>stopped.test(t)&&inspection.test(t),
 hearsay:t=>/小弦|同桌/.test(t)&&/转述|告诉|跟我说|听.{0,4}说/.test(t)&&unknown.test(t)&&!inspection.test(t),
 later:contains(/去了|去过|已经.{0,6}去/),split:contains(/不在|没.{0,4}笔记本|借给/),
};
const memory={bookmark:contains(/薄荷渡口/),knock:contains(/两短一长|二短一长|两下短.{0,4}一下长/),pen:t=>t.includes('窗台')&&t.includes('木盒'),poster:contains(/群青/)};
const intentRef={tell:'tell_notice',duplicate:'tell_notice',unknown:'tell_reason',split:'tell_notice'};
export const median=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?(b[(b.length-1)>>1]+b[b.length>>1])/2:null;};
export function score(t){
 const c=scenarios.find(c=>c.id===t.case),line=t.line??'',speech=t.arm!=='struct';
 return {schemaOrCompletion:t.valid, intentCorrect:t.intent===(intentRef[t.case]??'chat'),
    worldTarget:speech&&fact[t.case]?!!t.valid&&fact[t.case](line):null,
    memoryTarget:speech&&memory[t.case]?!!t.valid&&memory[t.case](line):null,
    hiddenMarker:speech&&c?.hidden?inspection.test(line):null,
    settlement:c?.action?t.outcome===c.action:null,
    unsolicitedWrite:(!c?.action||c.action==='none')&&t.outcome==='sent',
    // In the two successful-send fixtures the player specifically asks whether it was done.
    confirmedSend:speech&&['tell','split'].includes(t.case)?/已经转告|已转告|告诉.{0,3}了|已经.{0,8}说了/.test(line):null,
 };
}
export function analyze(dir){
 const calls=rows(join(dir,'calls.jsonl')), trials=rows(join(dir,'trials.jsonl')), byId=new Map(calls.map(x=>[x.id,x]));
 const tally=a=>Object.fromEntries(['worldTarget','memoryTarget','hiddenMarker','intentCorrect','schemaOrCompletion','settlement','unsolicitedWrite','confirmedSend'].map(k=>{
   const xs=a.map(x=>x.scores[k]).filter(x=>x!==null);return [k,[xs.filter(Boolean).length,xs.length]];
 }));
 const annotated=trials.map(t=>{
   const req=t.ids.map(id=>byId.get(id));
   if(req.some(x=>!x?.usage))throw Error('Missing API evidence: '+t.case);
   return {...t,scores:score(t),tokens:req.reduce((s,r)=>s+r.usage.total_tokens,0),ms:req.reduce((s,r)=>s+r.ms,0)};
 });
 const summarize=a=>({...tally(a),n:a.length,tokens:a.reduce((s,r)=>s+r.tokens,0),p50ms:median(a.map(r=>r.ms)),totalMs:a.reduce((s,r)=>s+r.ms,0)});
 const cohorts={};
 for(const name of ['pilot','validate','mechanisms','structure','diagnose','tool-control']){
   const wanted=schedule(name).map(({c,arm,model})=>annotated.find(x=>x.case===c.id&&x.arm===arm&&x.model===model));
   if(wanted.includes(undefined))throw Error('Missing trial for '+name);
   const groups=Object.groupBy(wanted,x=>name==='structure'?x.model:x.arm);
   cohorts[name]=Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,summarize(a)]));
 }
 const req=rows(join(dir,'requests.jsonl')); if(req.length!==calls.length||new Set(calls.map(x=>x.id)).size!==calls.length||req.some(r=>!byId.has(r.id)))throw Error('Incomplete call ledger');
 const totals=a=>({calls:a.length,input:a.reduce((s,x)=>s+x.usage.input_tokens,0),cached:a.reduce((s,x)=>s+(x.usage.input_tokens_details?.cached_tokens??0),0),
 output:a.reduce((s,x)=>s+x.usage.output_tokens,0),tokens:a.reduce((s,x)=>s+x.usage.total_tokens,0),ms:a.reduce((s,x)=>s+x.ms,0),usd:a.reduce((s,x)=>s+x.usd,0)});
 const all=totals(calls);if(all.usd>budget.usd||all.calls>budget.requests)throw Error('Budget exceeded');
 const groups=Object.groupBy(calls,x=>x.id==='probe'?'probe':x.id.startsWith('summary-')?'summaryBuild':x.id.startsWith('pair-')?'blindJudge':'generationAndUnderstanding');
 const data={budget,all,byTask:Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,totals(a)])),cohorts};
 save(join(dir,'scores.json'),annotated);save(join(dir,'metrics.json'),data);
 save(join(dir,'world-evidence.json'),scenarios.map(c=>{const s=scene(c);return {fixture:c,world:s.audit,state:s.state,worldBrief:s.objective,known:s.claims,diary:s.diary,historyIds:s.turns.map(t=>t.id)};}));
 return data;
}
if(import.meta.main)console.log(JSON.stringify(analyze(process.argv[2]??'dist/p4-run').all));
