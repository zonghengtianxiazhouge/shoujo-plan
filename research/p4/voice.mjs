import {join} from 'node:path';
import {client,rows,append,mini} from './api.mjs';
import {trial} from './run.mjs';
export const questions=['你今天肯跟我坐一会儿吗？我不太想说话。','你老是这么嘴硬，我可要当真了啊。','那就听雨。你以前跟我说过，你喜欢听哪儿的雨声来着？'];
if(import.meta.main){
 const dir=process.argv[2]??'dist/p4-run',call=client(dir),file=join(dir,'trials.jsonl'),old=rows(file);
 const arms=['A','B','C','D'],threads=Object.fromEntries(arms.map(a=>[a,[]]));
 for(const [i,q] of questions.entries())for(const arm of [...arms.slice(i),...arms.slice(0,i)]){
   const c={id:'voice'+i,hours:26,q,dialogue:threads[arm]};
   let t=old.find(x=>x.case===c.id&&x.arm===arm);
   if(!t){t=await trial(c,arm,call,mini);append(file,t);}
   if(!t.valid)throw Error('Invalid voice turn: '+c.id+' '+arm);
   threads[arm].push([q,t.line]);
 }
}
