import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
export const mini = 'gpt-5.4-mini-2026-03-17', nano = 'gpt-5.4-nano-2026-03-17';
export const judge='gpt-5.4-2026-03-05';
export const rates = { [mini]: [0.75, 0.075, 4.5], [nano]: [0.20, 0.02, 1.25], [judge]:[2.5,0.25,15] };
export const budget = { usd: 0.50, requests: 100 };
export function cost(model,u) {
  const [a,b,c] = rates[model], cached = u.input_tokens_details?.cached_tokens ?? 0;
  return ((u.input_tokens-cached)*a + cached*b + u.output_tokens*c)/1e6;
}
export const rows = path => existsSync(path) ? readFileSync(path,'utf8').trim().split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x)) : [];
export const append = (path,value) => appendFileSync(path, JSON.stringify(value)+'\n');
export const save = (path,value) => writeFileSync(path,JSON.stringify(value,null,2)+'\n');
export function client(dir) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw Error('OPENAI_API_KEY missing in process environment');
  mkdirSync(dir,{recursive:true});
  const ledger=join(dir,'calls.jsonl'), started=join(dir,'requests.jsonl');
  const prior=rows(ledger), sent=rows(started);
  if(sent.some(x=>!prior.some(y=>y.id===x.id))) throw Error('Unresolved API request; inspect requests.jsonl before starting a new run.');
  return async function call(id,model,body) {
    const request={model,store:false,reasoning:{effort:'none'},max_output_tokens:180,...body};
    const existing=prior.find(x=>x.id===id);
    if(existing) {
      if(JSON.stringify(request)!==JSON.stringify(existing.request)) throw Error('Request changed: '+id);
      return existing;
    }
    if(!rates[model]) throw Error('Unknown tariff: '+model);
    const booked=sent.reduce((s,x)=>s+(prior.find(y=>y.id===x.id)?.usd??x.reserve),0);
    const reserve=cost(model,{input_tokens:Buffer.byteLength(JSON.stringify(request))+512,output_tokens:request.max_output_tokens});
    if(sent.length>=budget.requests || booked+reserve>budget.usd) throw Error('Experiment budget reached');
    const entry={id,model,reserve}; sent.push(entry); append(started,entry);
    const begin=performance.now(), utc=new Date().toISOString();
    const res=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(request)});
    const data=await res.json(), ms=Math.round(performance.now()-begin);
    if(!res.ok) {
      const error={id,utc,ms,request,http:res.status,code:data.error?.code,type:data.error?.type,usd:reserve};
      append(ledger,error); throw Error('API '+res.status+' '+error.code+' '+error.type);
    }
    if(!data.usage) throw Error('API did not report usage: '+id);
    const record={id,utc,ms,request,model:data.model,status:data.status,details:data.incomplete_details,
      output:data.output,text:data.output.flatMap(x=>x.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join(''),
      usage:data.usage,usd:cost(model,data.usage)};
    append(ledger,record); prior.push(record);
    return record;
  };
}
