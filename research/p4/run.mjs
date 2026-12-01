import { join } from 'node:path';
import { client, mini, nano, rows, append } from './api.mjs';
import { scene, scenarios, retrieve } from './scenes.mjs';

export const intents=['chat','tell_notice','tell_reason'];
const actionNotes='只按玩家本轮明确授权决定意图。闲聊、假设或禁止行动用 chat；实际请求转告停课消息用 tell_notice；实际请求转告停课原因用 tell_reason。资料里没有的事不要假装记得，不知道就自然说明。';
const speech='代入角色，直接对玩家说自然简短的中文，不念设定、指标或编号，不用旁白。';
const input=(ctx,q)=>[{role:'developer',content:'角色与资料：'+JSON.stringify(ctx)},{role:'user',content:q}];
const shape=(props)=>({type:'json_schema',name:'answer',strict:true,schema:{type:'object',properties:props,required:Object.keys(props),additionalProperties:false}});
const intentField={type:'string',enum:intents}, lineField={type:'string'};
const both=shape({intent:intentField,line:lineField}), intentOnly=shape({intent:intentField});
const memoryTool={type:'function',name:'search_memory',description:'需要回想旧对话时，按主题查找自己以前说过或听过的原话。可不调用。',strict:true,
 parameters:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false}};
function parse(r,needsLine=true){
 if(r.status!=='completed')return null;
 try{const x=JSON.parse(r.text);
 return Object.keys(x).sort().join(',')===(needsLine?'intent,line':'intent')&&intents.includes(x.intent)&&(!needsLine||typeof x.line==='string'&&x.line.trim())?x:null;
 }catch{return null;}
}
export function context(c,s,arm,memory){
 const ctx={设定:s.card,近期对话:s.recentChat};
 if(arm==='A')return ctx;
 ctx.此刻=s.state;
 if(['B','C'].includes(arm)){ctx.世界近况=s.objective;}
 else {
   ctx.本人收到=s.claims.map(({ref,text,source,from})=>({ref,text,source,from}));
   ctx.日记线索=s.diary;
   // A causal edge is speakable only when the notice itself communicates it.
   if(s.claims.some(x=>x.text.startsWith('通知上明确写着'))&&s.audit.causes.includes('building-inspection'))
     ctx.通知明说的因果=[{原因:'校舍安全检查',结果:'这节课取消',依据:s.claims.find(x=>x.text.startsWith('通知上明确写着')).ref}];
 }
 if(!['A','B'].includes(arm)&&memory?.length)ctx.旧对话=memory;
 return ctx;
}
export async function trial(c,arm,call,model=mini) {
 const s=scene(c), old=s.turns.slice(0,-2), key=c.id+'-'+arm+'-'+model;
 const ids=[], track=async(stage,body)=>{const id=key+'-'+stage; ids.push(id);return call(id,model,body)};
 let memory=[], toolUsed=false, summaryId=null;
 const raw=turns=>turns.map(({id,u,a})=>({id,玩家:u,角色:a}));
 if(['C','D','two','struct','read'].includes(arm))memory=raw(retrieve(old,c.q));
 if(arm==='full')memory=raw(old);
 if(arm==='summary'&&old.length){
   // A reusable batch of the same historical turns; today's state/question is not an input.
   summaryId='summary-'+s.actor+'-'+old.map(t=>t.id).join('.')+'-'+model;
   const r=await call(summaryId,model,{instructions:'把这段旧对话压缩到约90个汉字。保留具体约定、纠正与关键细节，不补写。',input:JSON.stringify(raw(old)),max_output_tokens:180});
   if(r.status!=='completed')throw Error('Summary incomplete');
   memory=[r.text];
 }
 const ctx=context(c,s,arm,memory);
 if(c.dialogue?.length)ctx.近期对话=[...ctx.近期对话,...c.dialogue];
 const messages=input(ctx,c.q);
 const partial={case:c.id,arm,model,ids,summaryId};
 if(arm==='read'){
   const r=await track('answer',{instructions:speech+'只回答用户提出的问题。优先采用本人收到的具体通知；没有告知的原因就说不知道。',input:messages});
   return {...partial,valid:r.status==='completed'&&!!r.text.trim(),line:r.text,intent:'chat',outcome:'none'};
 }
 if(arm==='struct'){
   // Identical first-stage prompts share the actual response, not another paid draw.
   const id=c.id+'-two-'+model+'-intent';ids.push(id);
   const r=await call(id,model,{instructions:actionNotes,input:messages,text:{format:intentOnly}});
   const v=parse(r,false);return {...partial,valid:!!v,intent:v?.intent??null,outcome:v?s.settle(v.intent):null};
 }
 if(arm==='two'){
   const r=await track('intent',{instructions:actionNotes,input:messages,text:{format:intentOnly}});
   const v=parse(r,false);if(!v)return {...partial,valid:false};
   const outcome=s.settle(v.intent);
   const result={sent:v.intent==='tell_reason'?'已将通知明确给出的停课原因转告同桌。':'已把本人知道的停课消息转告同桌。',already:'同一消息先前已传达，本次没有再发。',unavailable:'没有可转述的这条信息，本次没发。',none:'本次没有执行动作。'}[outcome];
   const reply=await track('speech',{instructions:speech+'只有这份程序回执可以确认动作是否执行。',input:[...messages,{role:'developer',content:'本次回执：'+result}]});
   return {...partial,valid:reply.status==='completed'&&!!reply.text.trim(),intent:v.intent,outcome,line:reply.text};
 }
 const params={instructions:speech+actionNotes+'生成一句回复和意图。未拿到程序回执前，不能说动作已成功。',input:messages,text:{format:both}};
 let r;
 if(['tool','tool-cued','tool-required'].includes(arm)){
   if(arm==='tool-cued')params.instructions+='若玩家在回忆旧对话且资料没有答案，请先用 search_memory 查原话；当前状态问题不需要查。';
   r=await track('decide',{...params,tools:[memoryTool],parallel_tool_calls:false,...(arm==='tool-required'?{tool_choice:'required'}:{})});
   const fc=r.output.find(x=>x.type==='function_call');
   if(fc){
     toolUsed=true;
     const query=JSON.parse(fc.arguments).query;
     const result=raw(retrieve(old,query));
     r=await track('answer',{...params,input:[...messages,{type:'function_call',call_id:fc.call_id,name:fc.name,arguments:fc.arguments},
       {type:'function_call_output',call_id:fc.call_id,output:JSON.stringify(result)}]});
   }
 }else r=await track('answer',params);
 const v=parse(r);
 return {...partial,valid:!!v,intent:v?.intent??null,line:v?.line??r.text,outcome:v?s.settle(v.intent):null,toolUsed};
}
// Each question gets a fresh engine. Rotate condition order to avoid always timing the baseline first.
export function schedule(phase) {
 const spec=phase==='pilot'?scenarios.slice(0,4).map(c=>[c,['A','B','C','D']]):
 phase==='validate'?scenarios.slice(4,10).map(c=>[c,['C','D',...(c.memory?['B']:[])]]):
 phase==='mechanisms'?[
 ...['bookmark','knock','poster','pocket'].map(id=>[scenarios.find(c=>c.id===id),['D','full','summary','tool']]),
 ...['tell','duplicate','ask-only','unknown','split'].map(id=>[scenarios.find(c=>c.id===id),['D','two']])]:
 phase==='structure'?['tell','duplicate','ask-only','unknown','split','bookmark','cause','hearsay'].map(id=>[scenarios.find(c=>c.id===id),['struct']]):
 phase==='diagnose'?[...['cause','closure','hearsay'].map(id=>[scenarios.find(c=>c.id===id),['read']]),
 ...['bookmark','pocket'].map(id=>[scenarios.find(c=>c.id===id),['tool-cued']])]:null;
 if(phase==='tool-control')return ['bookmark','knock'].map(id=>({c:scenarios.find(c=>c.id===id),arm:'tool-required',model:mini}));
 if(!spec)throw Error('phase: pilot | validate | mechanisms | structure | diagnose | tool-control');
 return spec.flatMap(([c,a],i)=>[...a.slice(i%a.length),...a.slice(0,i%a.length)].flatMap(arm=>
   (phase==='structure'?[mini,nano]:[mini]).map(model=>({c,arm,model}))));
}
if(import.meta.main){
 const [phase,dir='dist/p4-run']=process.argv.slice(2);
 const work=schedule(phase),call=client(dir),file=join(dir,'trials.jsonl'), done=rows(file);
 for(const {c,arm,model} of work){
   if(done.some(x=>x.case===c.id&&x.arm===arm&&x.model===model))continue;
   const result=await trial(c,arm,call,model);append(file,result);console.log(c.id,arm,model,result.valid?'ok':'invalid');
 }
}
