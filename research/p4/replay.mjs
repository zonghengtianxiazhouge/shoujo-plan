import assert from 'node:assert/strict';
import { join } from 'node:path';
import { rows,mini } from './api.mjs';
import { schedule,trial } from './run.mjs';
import { questions } from './voice.mjs';
import { pairs } from './blind.mjs';
import { readFileSync } from 'node:fs';
export async function replay(dir){
 const data=rows(join(dir,'trials.jsonl')),calls=new Map(rows(join(dir,'calls.jsonl')).map(x=>[x.id,x])), seen=new Set();
 const saved=async(id,model,body)=>{
   const r=calls.get(id);assert.ok(r,'missing call: '+id);
   assert.deepEqual(r.request,JSON.parse(JSON.stringify({model,store:false,reasoning:{effort:'none'},max_output_tokens:180,...body})),id);
   return r;
 };
 const check=async(c,arm,model)=>{
   const key=[c.id,arm,model].join('|');const old=data.find(x=>x.case===c.id&&x.arm===arm&&x.model===model);
   assert.ok(old,key);if(seen.has(key))return old;
   const t=await trial(c,arm,saved,model);assert.deepEqual(t,old,key);seen.add(key);return old;
 };
 for(const p of ['pilot','validate','mechanisms','structure','diagnose','tool-control'])
   for(const {c,arm,model} of schedule(p))await check(c,arm,model);
 for(const arm of ['A','B','C','D']){
   const dialogue=[];for(const [i,q] of questions.entries()){
     const t=await check({id:'voice'+i,q,dialogue,hours:26},arm,mini);dialogue.push([q,t.line]);
   }
 }
 assert.equal(seen.size,data.length);
 const sheets=JSON.parse(readFileSync(join(dir,'blind-sheets.json'),'utf8'));assert.deepEqual(pairs(data).map(x=>x.sheet),sheets);
 return seen.size;
}
if(import.meta.main){
 const count=await replay(process.argv[2]??'research/p4/data/run-01');
 if(!process.argv[2])assert.equal(count,87,'原始 87 条答卷必须完整');
 console.log('离线重放与原请求、回复及结算一致：',count);
}
