// One fixed ordinary school game. Never loads a user's save. No retries.
// The connection directory contains only the project's normal .env.local reference.
// Receipts, including undelivered drafts, stay in the ignored local output.
import { mkdirSync,writeFileSync,readFileSync,existsSync } from "node:fs";
import { resolve,join } from "node:path";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { providerCompletion,providerPayload,providerPresets } from "../src/adapters/provider-api.ts";
import { firstEdition,materials } from "../src/interaction/pair-life.ts";
import { pairView } from "../src/adapters/pair-runner.ts";
import { START,edition,ISSUE,ANSWER,enrolled,records,scenes,stamp } from "../src/interaction/school-days.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";
import { playerRuntime } from "../src/player/runtime.ts";

const continuation=process.argv[2]==="--continue-02";
const live=process.argv[2]==="--live"||continuation,base=new URL("../dist/",import.meta.url);
const replay=process.argv[2]==="--replay",decline=replay&&process.argv[3]==="--decline";
const output=new URL(continuation?"pair-next-day/":live?"pair-first/":replay?decline?"pair-decline/":"pair-replay/":"pair-dry/",base);
const fixed=replay?JSON.parse(readFileSync(new URL("pair-first/calls.json",base),"utf8")):[];
let read=0;
const playback=async r=>{
  if(r.task==="express"&&!r.data.pair)throw Error("No recording for the optional player contact");
  const item=fixed[read++];
  assert.equal(item.at,stamp(e.nowMs));
  assert.equal(item.task,r.data.pair?"pair":r.task);
  const wire=JSON.parse(readFileSync(new URL("pair-first/request-"+read+".json",base),"utf8"));
  const actor=system=>system.match(/你是[^。，\n]+，(?:\d+岁，)?读高中/u)?.[0];
  assert.ok(actor(r.system)&&actor(r.system)===actor(wire.instructions??wire.input[0].content[0].text));
  write("assembled-"+read+".json",providerPayload(config,model,r.system,r.prompt,r.settings.maxOutput,r.history,r.data.voiceReview?"review":true).body);
  if(decline&&r.data.pair?.invitation){
    // The single controlled contrast ends this conversation. Do not transplant
    // the following recorded dialogue into a situation where it didn't happen.
    while(fixed[read]?.at===item.at&&fixed[read]?.task==="pair")read++;
    return {text:JSON.stringify({mind:"拒绝分支的隔离回执",choice:"decline",say:"这次不去。",peer:r.data.pair.peers[0].id})};
  }
  return {text:item.raw};
};
mkdirSync(output,{recursive:true});
const ledger=new URL("calls.json",output);
const budget=30;
const previous=continuation?JSON.parse(readFileSync(new URL("pair-first/calls.json",base),"utf8")):[];
if(continuation)assert.ok(previous.length===16&&previous.every(c=>c.status==="completed"&&c.model==="gpt-6.3-astra"&&Number.isFinite(c.estimate)));
const spent=previous.reduce((n,c)=>n+(c.estimate??c.reserved),0);
const calls=existsSync(ledger)?JSON.parse(readFileSync(ledger,"utf8")):[];
if(live&&calls.length)throw Error("Existing live ledger: this batch is not re-runnable.");
const write=(file,body)=>writeFileSync(new URL(file,output),typeof body==="string"?body:JSON.stringify(body,null,2));
let key,failure;
if(live){
  delete process.env.OPENAI_API_KEY;
  process.loadEnvFile(join(resolve(process.argv[3]??"."),".env.local"));
  key=process.env.OPENAI_API_KEY;
  if(!key)throw Error("Missing project connection");
}
const model="gpt-6.3-astra",config={...providerPresets.openai,effort:"low"};
const risk=()=>calls.reduce((n,c)=>n+(c.estimate??c.reserved),spent);
const submit=async r=>{
  if(failure)throw Error("Stopped after failed request");
  assert.ok(r.task==="express"||r.task==="daily");
  const format=r.data.voiceReview?"review":Boolean(r.data.pair||r.data.pastThoughts||r.voiceFit?.prefix);
  const {body,url}=providerPayload(config,model,r.system,r.prompt,r.settings.maxOutput,r.history,format);
  assert.equal(url.href,"https://api.openai.com/v1/responses");
  assert.ok(body.store===false&&body.model===model&&body.reasoning.effort==="low");
  const bytes=Buffer.byteLength(JSON.stringify(body))+1024;
  // Same conservative per-million ceiling as lived-stories-api; allow full
  // 12 h cache write rates and full output even if usage is never returned.
  const reserved=(bytes*20+body.max_output_tokens*40)/1e6;
  if(risk()+reserved>budget||previous.length+calls.length>=30){failure="budget";throw Error(failure);}
  const c={task:r.data.pair?"pair":r.task,at:stamp(e.nowMs),reserved};
  calls.push(c);
  write("calls.json",calls);
  write("request-"+calls.length+".json",body);
  let sent=false;
  const transport=async (target,init)=>{
    assert.ok(!sent&&new URL(target).href===url.href);
    sent=true;
    const res=await fetch(target,init).catch(err=>{c.code=err.cause?.code??err.name;throw err;});
    c.http=res.status;
    const data=await res.clone().json();
    if(!res.ok){c.code=String(data.error?.code??data.error?.type??"unknown").slice(0,70);return res;}
    c.model=data.model;c.effort=data.reasoning?.effort;c.tier=data.service_tier;c.status=data.status;
    assert.ok((c.model===model||c.model.startsWith(model+"-20"))&&(!c.effort||c.effort==="low")&&c.tier==="default");
    const {input_tokens:i,output_tokens:o,input_tokens_details:d}=data.usage;
    const cache=d?.cached_tokens??0,writes=d?.cache_write_tokens??0,long=d?.cache_write_tokens_details?.ttl_12h_tokens??0;
    assert.ok([i,o,cache,writes,long].every(x=>Number.isSafeInteger(x)&&x>=0)&&i<=bytes&&o<=body.max_output_tokens&&cache+writes<=i&&long<=writes);
    c.usage={i,o,cache:d?.cached_tokens??null,writes:d?.cache_write_tokens??null,long:d?.cache_write_tokens_details?.ttl_12h_tokens??null};
    c.estimate=((i-cache-writes)*8+cache*.4+(writes-long)*10+long*20+o*40)/1e6;
    return res;
  };
  try{
    const res=await providerCompletion(config,model,key,r.system,r.prompt,r.settings.maxOutput,r.signal,transport,r.history,undefined,format);
    c.raw=res.text;
    return res;
  }catch(err){failure=c.code??err.message;throw err;}
  finally{write("calls.json",calls);console.log(calls.length,c.at,c.task,c.http,c.code??c.status,risk().toFixed(6));}
};
const town=officialTown();
const source=continuation?readFileSync(new URL("pair-replay/02.save.json",base),"utf8"):
  playerRuntime(new Date(),()=>0,undefined,false,true).save();
let e=town.restore(readManualSave(source));
assert.equal(stamp(e.nowMs),continuation?"2026-12-07 19:00":"2026-12-06 18:00");
if(continuation){
  assert.ok(e.paused&&!Object.values(interactionView(e).turns).some(x=>x.input));
  assert.deepEqual(records(e).map(x=>x.thought.mind),previous.filter(c=>c.task==="pair").map(c=>JSON.parse(c.raw).mind));
}
let session;
function connect(){
  session=bindMioSession(e,town);
  session.ordinary({respond:live?submit:replay?playback:async r=>{
    if(r.data.pair){
      const d=r.data.pair;
      const answer=d.invitation?{choice:"accept",say:"行。",peer:d.peers[0].id}:
        d.peers.length&&!d.classmates.length&&d.choices.length?{choice:"invite",peer:d.peers[0].id,plan:0,say:"去吗？"}:{choice:"pass"};
      return {text:JSON.stringify({...answer,mind:"合成检查",concern:"当时的事",remind:"tomorrow"})};
    }
    return {text:JSON.stringify({diary:"合成日记。",refs:[],summaries:[]})};
  }});
  if(!replay)session.enablePairs();
  else if(!enrolled(e))e.runBehavior(START,edition);
}
// Historical recordings use the original wake conditions, including after a
// controlled refusal. Never ask today's actors to fill missing old receipts.
async function playFirst(minutes){
  const target=e.nowMs+minutes*MINUTE;
  for(;;){
    const view=pairView(e),policy=town.options.schoolPair;
    const cue=firstEdition(view,policy.life,policy);
    if(cue){
      const m=materials(view,policy.life,town.options,cue);
      e.runBehavior(ISSUE,cue);
      const reply=await playback({task:"express",system:m.system,prompt:JSON.stringify(m.data),data:{pair:m.data},settings:{maxOutput:2048}});
      e.runBehavior(ANSWER,{actor:cue.actor,id:cue.id,timeline:interactionView(e).timeline,cursor:e.historySize,result:JSON.parse(reply.text)});
      e.advanceVirtual(0);
    }else if(e.nowMs===target)break;
    else if((e.nowMs+MINUTE)%(1440*MINUTE)===0)await session.advance(MINUTE);
    else e.advanceVirtual(MINUTE);
  }
  await session.advance(0);
}
function save(file){
  e.setPaused(true);
  const wire=writeManualSave(e.snapshot());
  write(file+".save.json",wire);
  return town.restore(readManualSave(wire));
}
connect();
for(const [minutes,file] of continuation?[[1440,"07"]]:[[60,"01"],[1440,"02"]]){
  if(replay)await playFirst(minutes);
  else await session.advance(minutes*MINUTE);
  session.close();
  e=save(file);
  const rows=records(e);
  const view=scenes(rows,town.config.life,storyView(e),e.nowMs);
  const state=interactionView(e);
  assert.ok(!Object.values(state.turns).some(x=>x.input));
  write("journey.json",{rows,view,pages:Object.values(state.pages).map(x=>({actor:x.actor,result:x.result})),
    failed:Object.values(state.jobs).filter(x=>x.status==="failed"),risk:risk()});
  console.log(file,view.map(x=>x.text),rows.map(x=>[x.actor,x.thought?.choice,x.error]));
  if(failure){console.log("stopped",failure);process.exitCode=1;break;}
  if(continuation)assert.equal(stamp(e.nowMs),"2026-12-08 19:00");
  if(file==="01")connect();
}
if(replay){
  assert.equal(read,fixed.length);
  const state=interactionView(e);
  assert.ok(Object.values(state.pages).every(x=>x.result));
  const natural=JSON.parse(readFileSync(new URL("pair-first/journey.json",base),"utf8")).rows;
  const actual=records(e);
  if(decline){
    const index=actual.findIndex(x=>x.thought?.choice==="decline");
    assert.ok(index>=0&&!actual[index].delivery.booking);
    assert.deepEqual(actual.slice(0,index),natural.slice(0,index));
  }else assert.deepEqual(actual.map(x=>x.thought),natural.map(x=>x.thought));
}
