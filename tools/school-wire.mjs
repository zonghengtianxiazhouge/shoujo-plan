import {resolve,join} from "node:path";
import assert from "node:assert/strict";
import { providerCompletion,providerPayload,providerPresets } from "../src/adapters/provider-api.ts";
// Shared by the approved school playtests only. The caller must reserve
// the returned upper bound on its ledger before sending the one request.
const model="gpt-6.3-astra";
export function schoolWire(r,compare=false){
  const effort=compare||r.task==="story"?"medium":"low",config={...providerPresets.openai,effort};
  if(r.task==="story"){
    assert.deepEqual(Object.keys(r.data),["director"]);
    assert.equal(r.history?.length??0,0);
    assert.deepEqual(Object.keys(r.data.director).sort(),["day","options","previous","week"]);
    assert.ok(!/mind|agenda|private|pastThoughts|readings|currentSelf|提案边界|支线 01|危机|神谕/.test(r.prompt));
  }
  const format=r.data.voiceReview?"review":Boolean(r.data.pair||r.data.pastThoughts||r.voiceFit?.prefix);
  const {body,url}=providerPayload(config,model,r.system,r.prompt,r.settings.maxOutput,r.history,format);
  assert.equal(url.href,"https://api.openai.com/v1/responses");
  assert.ok(body.store===false&&body.model===model&&body.reasoning.effort===effort);
  const bytes=Buffer.byteLength(JSON.stringify(body))+1024;
  // Same conservative per-million ceiling as lived-stories-api; allow full
  // 12 h cache write rates and full output even if usage is never returned.
  const reserved=(bytes*20+body.max_output_tokens*40)/1e6;
  return {config,body,effort,url,format,bytes,reserved};
}
export function schoolConnection(directory){
  let key;
  delete process.env.OPENAI_API_KEY;
  process.loadEnvFile(join(resolve(directory),".env.local"));
  key=process.env.OPENAI_API_KEY;
  if(!key)throw Error("Missing project connection");
  return async function send(r,c,{config,body,effort,url,format,bytes}){
    let sent=false;
    const transport=async (target,init)=>{
      assert.ok(!sent&&new URL(target).href===url.href);
      sent=true;
      const res=await fetch(target,{...init,redirect:"error"}).catch(err=>{c.code=err.cause?.code??err.name;throw err;});
      c.http=res.status;
      const data=await res.clone().json();
      if(!res.ok){c.code=String(data.error?.code??data.error?.type??"unknown").slice(0,70);return res;}
      c.model=data.model;c.effort=data.reasoning?.effort;c.tier=data.service_tier;c.status=data.status;
      assert.ok((c.model===model||c.model.startsWith(model+"-20"))&&(c.effort===effort)&&c.tier==="default");
      const {input_tokens:i,output_tokens:o,input_tokens_details:d}=data.usage;
      const cache=d?.cached_tokens??0,writes=d?.cache_write_tokens??0,long=d?.cache_write_tokens_details?.ttl_12h_tokens??0;
      assert.ok([i,o,cache,writes,long].every(x=>Number.isSafeInteger(x)&&x>=0)&&i<=bytes&&o<=body.max_output_tokens&&cache+writes<=i&&long<=writes);
      c.usage={i,o,cache:d?.cached_tokens??null,writes:d?.cache_write_tokens??null,long:d?.cache_write_tokens_details?.ttl_12h_tokens??null};
      c.estimate=((i-cache-writes)*8+cache*.4+(writes-long)*10+long*20+o*40)/1e6;
      return res;
    };
    const res=await providerCompletion(config,model,key,r.system,r.prompt,r.settings.maxOutput,r.signal,transport,r.history,undefined,format);
    c.raw=res.text;
    assert.ok(c.status==="completed"&&c.usage);
    return res;
  };
}
