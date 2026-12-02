import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { blindPairs } from './blind.mjs';
import { scenes, styleScenes } from './scenes.mjs';
import { experimentFrame, renderArm } from './frame.ts';
import { completionPort } from '../../src/adapters/chat-completion.ts';
import { hearingPacket, scopedMeanings } from '../../src/model/speech-scope.ts';
import { fitRequest, flashSettings } from '../../src/model/tasks.ts';
import { decodeExpression } from '../../src/model/persona-expression.ts';
import { modelJson } from '../../src/model/language.ts';

const live = process.argv.includes('--live');
const output = process.argv.find(x=>x.startsWith('--out='))?.slice(6) ?? 'dist/persona-eval';
const subset = process.argv.find(arg => arg.startsWith('--cases='))?.slice(8).split(',');
const bank = process.argv.includes('--style') ? styleScenes : scenes;
if (subset?.some(id => !bank.some(s => s[0] === id))) throw Error('未知场景编号');
const selected = bank.filter(row => (!subset || subset.includes(row[0])) &&
  (!process.argv.includes('--holdout') || row[1] === 'holdout'));
if (!selected.length) throw Error('没有符合条件的场景');
const arms = process.argv.includes('--formal-c') ? ['C'] : ['A','B','C','D'];
const withScope = process.argv.includes('--with-scope');
const calls = selected.reduce((n,s)=>n+(arms.length+Number(withScope))*[s[2]].flat().length,0);
const localModel=process.argv.find(x=>x.startsWith("--local-model="))?.slice(14);
const maxCalls = Number(process.argv.find(x=>x.startsWith('--max-calls='))?.slice(12) ?? 0);
if(live && (!Number.isSafeInteger(maxCalls) || calls>maxCalls || (!localModel && !process.env.PERSONA_FLASH_KEY)))
  throw Error('真实运行需要足够的调用额度，以及已授权的本机模型或本次任务的 Flash 凭据。');
const settings=localModel ? {...flashSettings,provider:'compatible',baseURL:'http://127.0.0.1:8080/v1',model:localModel} : flashSettings;
const port = completionPort(origin=>!localModel && origin===new URL(flashSettings.baseURL).origin ? process.env.PERSONA_FLASH_KEY : undefined);
const digest = x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hearings=[], rows=[], sheets=[], key=[], packets=[[],[]];
mkdirSync(output,{recursive:true});
const write=(name,data)=>writeFileSync(output+'/'+name+'.json',JSON.stringify(data,null,2));
for (const [index,[id,split,questions,anchor,condition]] of selected.entries()) {
  const { frame,receipt } = experimentFrame(condition,[questions].flat()[0]);
  const byArm = {};
  const scopes = [];
  if (withScope && live) for (const [turn,input] of [questions].flat().entries()) {
    const request = fitRequest({defaults:{...settings,maxOutput:128}},hearingPacket(input));
    const log = {id, turn:turn+1, input, model:settings.model, inputBytes:Buffer.byteLength(request.system+request.prompt)};
    const started = performance.now();
    try {
      const result = await port.respond(request);
      Object.assign(log,{raw:result.text,usage:result.usage??null,latencyMs:Math.round(performance.now()-started)});
      const {scope} = scopedMeanings(modelJson(result.text), input);
      scopes.push(scope);
      log.scope = scope;
    } catch (error) {
      log.error = String(error); hearings.push(log); write('understanding',hearings); throw error;
    }
    hearings.push(log); write('understanding',hearings);
  }
  for(let offset=0;offset<arms.length;offset++){
    const arm=arms[(offset+index)%arms.length], history=[], answers=[];
    for(const [turnIndex,input] of [questions].flat().entries()){
      const request=renderArm(arm,frame,input,history,8192,receipt,scopes[turnIndex]);
      const invariant=digest([frame.profile.slice(5),frame.evidence,input,request.data.input,request.data.outside??false,request.data.receipt]);
      const record={id,split,arm,turn:turnIndex+1,invariant,model:live?settings.model:null,
        inputBytes:Buffer.byteLength(request.prompt+request.system),input,request:request.data,
        usage:null,latencyMs:null,text:null,refs:[],mode:live?'model':'offline-frame'};
      if(live){
        const start=performance.now();
        try {
          const result=await port.respond({...request,settings:{...request.settings,...settings,maxOutput:128}});
          record.raw=result.text;
          record.latencyMs=Math.round(performance.now()-start);
          record.usage=result.usage??null;
          const answer=decodeExpression(request,result.text,request.data.evidence.map(e=>e.ref));
          Object.assign(record,answer);
          answers.push({input,text:answer.text});
        } catch(error){record.error=String(error);rows.push(record);write('calls',rows);throw error;}
      }
      if (record.perspective !== 'self-impression') history.push({player:input,reply:record.text??'[离线占位]'});
      rows.push(record);
      if(live)write('calls',rows);
    }
    byArm[arm]=answers;
  }
  for(const turn of new Set(rows.filter(r=>r.id===id).map(r=>r.turn))){
    assert.equal(new Set(rows.filter(r=>r.id===id && r.turn===turn).map(r=>r.invariant)).size,1);
  }
  if(live && arms.length===4) for (const pair of blindPairs(id,{anchor,inputs:[questions].flat(),known:frame.evidence,receipt,state:frame.profile.slice(5)},byArm)){
    sheets.push(pair.sheet);key.push(pair.key);packets[pair.packet-1].push(pair.sheet);
  }
}
for(const [i,packet] of packets.entries()){
  write('review-'+(i+1),packet.sort((a,b)=>a.sheet.localeCompare(b.sheet)));
}
write('calls',rows);write('review',sheets.sort((a,b)=>a.sheet.localeCompare(b.sheet)));write('private-key',key);
console.log(JSON.stringify({mode:live?'model':'offline-frame',conversations:selected.length,arms:arms.length,requests:rows.length,understandCalls:hearings.length,
  actualCalls:live?rows.length+hearings.length:0,unit:'UTF-8 bytes without envelope',bytesByArm:Object.fromEntries(arms.map(a=>{
    const ns=rows.filter(r=>r.arm===a).map(r=>r.inputBytes);return [a,[Math.min(...ns),Math.max(...ns)]];
  }))}));
