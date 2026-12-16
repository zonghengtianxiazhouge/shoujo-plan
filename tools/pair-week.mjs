import { mkdirSync,writeFileSync,readFileSync,existsSync } from "node:fs";
import { resolve,join } from "node:path";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { providerCompletion,providerPayload,providerPresets } from "../src/adapters/provider-api.ts";
import { ANSWER,ISSUE,START,edition,records,scenes,stamp } from "../src/interaction/school-days.ts";
import { logbook } from "../src/interaction/school-director.ts";
import { pairView,pairRunner } from "../src/adapters/pair-runner.ts";
import { materials,opportunity } from "../src/interaction/pair-life.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";
import { playerRuntime } from "../src/player/runtime.ts";

// One fresh game only. Previous receipts count toward the same project
// budget. Reserve the wire ceiling before transport; never repeat a send.
const full=["--observe","--observe-dry","--independent"].includes(process.argv[2]);
const independent=process.argv[2]==="--independent";
const fork=["--preview-lead","--lead"].includes(process.argv[2]);
const consent=["--consent","--consent-dry"].includes(process.argv[2]);
const director=consent||["--director","--director-dry"].includes(process.argv[2]);
const circle=director||["--circle","--circle-dry"].includes(process.argv[2]);
const live=independent||process.argv[2]==="--observe"||process.argv[2]==="--consent"||process.argv[2]==="--director"||process.argv[2]==="--circle"||process.argv[2]==="--live"||process.argv[2]==="--lead",base=new URL("../dist/",import.meta.url);
const output=new URL(full?independent?"pair-independent/":live?"pair-observe/":"pair-observe-dry/":consent?live?"pair-consent/":"pair-consent-dry/":director?live?"pair-director/":"pair-director-dry/":circle?live?"pair-circle/":"pair-circle-dry/":fork?live?"pair-week-lead/":"pair-week-preview/":live?"pair-week/":"pair-week-dry/",base);
mkdirSync(output,{recursive:true});
const ledger=new URL("calls.json",output);
const read=name=>JSON.parse(readFileSync(new URL(name,base),"utf8"));
if(live&&existsSync(ledger))throw Error("Week ledger exists; do not resample");
const calls=[],previous=live?[...read("pair-first/calls.json"),...read("pair-next-day/calls.json")]:[];
if(full&&live){
  for(const id of ["week","week-lead","circle","director","consent"])previous.push(...read("pair-"+id+"/calls.json"));
  assert.equal(previous.length,214);
  assert.equal(Math.round(previous.reduce((n,c)=>n+c.estimate,0)*1e7),58836824);
  if(independent)previous.push(...read("pair-observe/calls.json"));
}
if((fork||circle)&&live){
  const week=read("pair-week/calls.json");
  assert.equal(week.at(-1).task,"contrast");
  previous.push(...week);
  if(circle)previous.push(...read("pair-week-lead/calls.json"));
  if(director)previous.push(...read("pair-circle/calls.json"));
  if(consent)previous.push(...read("pair-director/calls.json"));
}
const spent=previous.reduce((n,c)=>n+(c.estimate??c.reserved),0);
if(live){
  if(consent)assert.ok(previous.length===212&&Math.round(spent*1e7)===57662124);
  else if(director)assert.ok(previous.length===198&&Math.round(spent*1e7)===52092076);
  else if(circle)assert.ok(previous.length===147&&Math.round(spent*1e7)===36591632);
  assert.equal(Math.round(previous.slice(0,26).reduce((n,c)=>n+c.estimate,0)*1e6),741284);
  assert.ok(previous.every(c=>c.status==="completed"&&Number.isFinite(c.estimate)&&c.usage));
}
const baseline=previous[20],reference=live?read("pair-next-day/request-5.json"):null;
const write=(file,body)=>writeFileSync(new URL(file,output),typeof body==="string"?body:JSON.stringify(body,null,2));
let key,failure;
if(live){
  delete process.env.OPENAI_API_KEY;
  process.loadEnvFile(full?new URL("../.env.local",import.meta.url):join(resolve(process.argv[3]??"."),".env.local"));
  key=process.env.OPENAI_API_KEY;
  if(!key)throw Error("Missing project connection");
}
const model="gpt-6.3-astra";
const risk=()=>calls.reduce((n,c)=>n+(c.estimate??c.reserved),spent);
const submit=async (r,compare=false)=>{
  const effort=compare||r.task==="story"?"medium":"low",config={...providerPresets.openai,effort};
  if(failure)throw Error("Stopped after failed request");
  assert.ok(r.task==="express"||r.task==="daily"||(director||full)&&r.task==="story");
  if(consent){
    const step=records(e).at(-1);
    assert.ok(r.task==="express"&&r.data.pair?.schoolOffer&&step.notice);
    assert.ok(!calls.some(c=>c.actor===step.actor)&&!previous.some(c=>c.id===step.id));
  }
  if(r.task==="story"){
    assert.deepEqual(Object.keys(r.data),["director"]);
    assert.equal(r.history?.length??0,0);
    assert.ok(!calls.some(c=>c.task==="story"&&(!full||c.at===stamp(e.nowMs))));
    assert.deepEqual(Object.keys(r.data.director).sort(),["day","options","previous","week"]);
    assert.ok(!/mind|agenda|private|pastThoughts|readings|currentSelf|提案边界|支线 01|危机|神谕/.test(r.prompt));
  }
  const format=r.data.voiceReview?"review":Boolean(r.data.pair||r.data.pastThoughts||r.voiceFit?.prefix);
  const {body,url}=providerPayload(config,model,r.system,r.prompt,r.settings.maxOutput,r.history,format);
  assert.equal(url.href,"https://api.openai.com/v1/responses");
  assert.ok(body.store===false&&body.model===model&&body.reasoning.effort===effort);
  if(independent)assert.deepEqual(body,read("pair-observe/request-1.json"));
  if(compare)assert.deepEqual(body,{...reference,reasoning:{effort}});
  const bytes=Buffer.byteLength(JSON.stringify(body))+1024;
  // Same conservative per-million ceiling as lived-stories-api; allow full
  // 12 h cache write rates and full output even if usage is never returned.
  const reserved=(bytes*20+body.max_output_tokens*40)/1e6;
  if(risk()+reserved>Math.min(30,full?spent+(independent?1:12):consent?spent+1.5:director?spent+2.5:circle?spent+4:0.741284+8)||calls.length>=(full?independent?1:256:consent?2:director?36:circle?90:fork?1:230)){failure="budget";throw Error(failure);}
  const step=r.data.pair&&!compare?records(e).at(-1):undefined;
  const c={task:compare?"contrast":r.data.pair?"pair":r.task,at:compare?baseline.at:stamp(e.nowMs),reserved,
    ...(step?{actor:step.actor,id:step.id,why:step.why}:{})};
  calls.push(c);
  write("calls.json",calls);
  write("request-"+calls.length+".json",body);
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
  try{
    const res=await providerCompletion(config,model,key,r.system,r.prompt,r.settings.maxOutput,r.signal,transport,r.history,undefined,format);
    c.raw=res.text;
    assert.ok(c.status==="completed"&&c.usage);
    return res;
  }catch(err){failure=c.code??err.message;throw err;}
  finally{write("calls.json",calls);console.log(calls.length,c.at,c.task,c.http,c.code??c.status,risk().toFixed(6));}
};
const town=officialTown();
let e;
if(independent){
  // Same opening, one fresh external decision. Not a replacement for the first.
  e=town.restore(readManualSave(readFileSync(new URL("pair-observe/0.save.json",base),"utf8")));
  const opening=previous[214];
  assert.equal(opening.task,"pair");
  e.runBehavior(START,edition);
  const next=()=>opportunity(pairView(e),town.config.life,town.options.schoolPair);
  while(!next()&&stamp(e.nowMs)<opening.at)e.advanceVirtual(MINUTE);
  const cue=next();
  assert.equal(stamp(e.nowMs),opening.at);
  assert.equal(cue.actor,opening.actor);
  const {data,system}=materials(pairView(e),town.config.life,town.options,cue);
  e.runBehavior(ISSUE,cue);
  const answer=await submit({task:"express",data:{pair:data},prompt:JSON.stringify(data),system,
    settings:{maxOutput:2048},signal:AbortSignal.timeout(60000)});
  e.runBehavior(ANSWER,{id:cue.id,actor:cue.actor,timeline:interactionView(e).timeline,cursor:e.historySize,result:JSON.parse(answer.text)});
  e.advanceVirtual(0);
  e.setPaused(true);
  write("fork.save.json",writeManualSave(e.snapshot()));
  assert.ok(!failure&&calls.length===1);
  console.log("Independent opening:",records(e).at(-1).thought?.choice);
}else if(consent)await followUp();
else if(fork)await compareLead();
else await week();

async function week(){
  const saved=director?readFileSync(new URL("circle-review/接着玩/周二 18时 · 继续.json",base),"utf8"):circle?readFileSync(new URL("week-review/接着玩/12-13 18时 · 从这里继续.json",base),"utf8"):
    playerRuntime(new Date(),()=>0,undefined,false,true).save();
  e=town.restore(readManualSave(saved));
  assert.equal(stamp(e.nowMs),director?"2026-12-15 18:00":circle?"2026-12-13 18:00":"2026-12-06 18:00");
  if(circle){
    const prior=[...read("pair-week/calls.json"),...director?read("pair-circle/calls.json"):[]].filter(c=>c.task==="pair");
    assert.deepEqual(records(e).map(x=>x.thought.mind),prior.map(x=>JSON.parse(x.raw).mind));
    assert.ok(e.paused&&!Object.values(interactionView(e).turns).some(t=>t.input));
  }else assert.ok(!records(e).length);
  if(full)write("0.save.json",saved);
  const start=e.nowMs;
  const dry=async r=>{
    if(director||full){
      if(r.task==="story")return {text:JSON.stringify({candidate:r.data.director.options[0].id,reason:"合成检查"})};
      if(r.data.pair){
        const plan=r.data.pair.choices.find(x=>x.soloOnly);
        return {text:JSON.stringify({mind:"合成选择",choice:plan?"solo":"pass",plan:plan?.index??null})};
      }
    }
    if(r.data.pair){
      const d=r.data.pair,t=records(e).at(-1);
      const agree=d.invitation&&d.peers.length,invite=!t.reply&&d.peers.length&&d.choices.length;
      const edit=d.revisions.find(x=>x.slot==="habit"&&x.version===0);
      const action=agree?{choice:"accept",say:"行。",peer:d.peers[0].id}:
        invite?{choice:"invite",plan:d.choices[0].index,peer:d.peers[0].id,say:"去吗？"}:
        d.peers.length?{choice:"talk",say:"等一下"+t.id,peer:d.peers[0].id}:{choice:"pass"};
      return {text:JSON.stringify({...action,mind:"合成检查",concern:"当时的事",remind:"tomorrow",floor:t.depth<4?"ask":"end",
        ...(edit?{edit:{slot:"habit",pick:1,version:edit.version,refs:edit.sources}}:{})})};
    }
    return {text:JSON.stringify(r.task==="daily"?{diary:"合成日记。",refs:[],summaries:[]}:{say:"合成。",refs:[]})};
  };
  function checkpoint(day,minutes){
    e.setPaused(true);
    const wire=writeManualSave(e.snapshot());
    write(day+".save.json",wire);
    e=town.restore(readManualSave(wire));
    assert.equal(e.nowMs,start+minutes*MINUTE);
    const rows=records(e),story=storyView(e),state=interactionView(e);
    assert.ok(!Object.values(state.turns).some(x=>x.input));
    const view=scenes(rows,town.config.life,story,e.nowMs);
    const pages=Object.values(state.pages).map(x=>({actor:x.actor,day:x.day,result:x.result}));
    const failed=Object.values(state.jobs).filter(x=>x.status==="failed").map(x=>[x.task,x.actor,x.created,x.error]);
    const facts=story.facts.filter(f=>f.chain?.startsWith("pair-"));
    write("journey.json",{rows,view,pages,facts,failed,risk:risk(),...(director||full?{reviews:logbook(e,story)}:{})});
    console.log(day,stamp(e.nowMs),rows.length,view.length,pages.length,failed.length,risk().toFixed(6));
  }
  const points=director?[360,1140,1440]:circle?[840,1440,2880]:[1,2,3,4,5,6,7].map(d=>d*1440);
  for(const [i,minutes] of points.entries()){
    const session=bindMioSession(e,town);
    session.ordinary({respond:live?r=>submit(r):dry},director||full);
    session.enablePairs();
    try{await session.advance(start+minutes*MINUTE-e.nowMs);}
    finally{session.close();}
    checkpoint(i+1,minutes);
    if(failure){console.log("stopped",failure);process.exitCode=1;break;}
  }
  // One already-documented decision with an unsolicited suggestion from
  // yesterday. Identical wire except effort. This never enters the simulation.
  if(live&&!circle&&!full&&!failure){
    assert.equal(baseline.at,"2026-12-08 12:00");
    assert.equal(baseline.effort,"low");
    await submit({task:"express",data:{pair:true},system:reference.input[0].content[0].text,
      prompt:reference.input[1].content,settings:{maxOutput:reference.max_output_tokens},signal:AbortSignal.timeout(60000)},true);
  }
}

// A single counterfactual at Saturday’s next encounter, never a second draw of
// the ordinary game. All dialogue up to the response is left untouched.
async function compareLead(){
  const snap=n=>readManualSave(readFileSync(new URL("pair-week/"+n+".save.json",base),"utf8"));
  const prior=snap(5),later=snap(6);
  const replies=read("pair-week/calls.json");
  const n=replies.findIndex(c=>c.id==="step-55"&&c.actor==="lead");
  assert.ok(n>0);
  const request=read("pair-week/request-"+(n+1)+".json");
  function untilChoice(change){
    const engine=town.restore(structuredClone(prior));
    for(const h of later.journal.slice(prior.journal.length)){
      if(h.kind!=="behavior")continue;
      engine.advanceVirtual(h.atMs-engine.nowMs);
      const payload=structuredClone(h.payload);
      if(change&&h.id===ANSWER&&payload.id==="step-51"){
        assert.equal(payload.actor,"lead");
        assert.ok(!payload.result.edit);
        payload.result.edit={slot:"with-chinatsu",version:0,pick:1,refs:["step-47"]};
      }
      engine.runBehavior(h.id,payload);engine.advanceVirtual(0);
      if(h.id===ISSUE&&payload.id==="step-55")break;
    }
    const cue=records(engine).at(-1);
    assert.equal(cue.id,"step-55");
    const parts=materials(pairView(engine),town.config.life,town.options,cue);
    return {engine,parts};
  }
  const original=untilChoice(false),changed=untilChoice(true);
  e=changed.engine;
  const edit=changed.parts.self.changes.get("with-chinatsu");
  assert.ok(edit&&edit.version===1);
  assert.equal(changed.parts.self.body,original.parts.self.body+"\n\n"+edit.after);
  // Preserve the instruction edition of the actual recorded request.
  const prefix=request.input[0].content[0].text;
  assert.ok(prefix.endsWith(original.parts.self.body));
  const system=prefix+"\n\n"+edit.after;
  const before=JSON.parse(request.input[1].content);
  const {revisions,...world}=original.parts.data;
  assert.deepEqual(before.revisions,revisions);
  assert.deepEqual({...changed.parts.data,revisions},original.parts.data);
  for(const key of ["time","energy","earlier","peers","classmates","choices","booked","now"])assert.deepEqual(before[key],world[key]);
  const data={...before,revisions:changed.parts.data.revisions};
  const prompt=JSON.stringify(data);
  write("branch.json",{edit,original:replies[n].raw,at:stamp(e.nowMs),before:before.revisions,after:data.revisions});
  console.log("Controlled card only",edit,stamp(e.nowMs),Object.keys(world));
  if(!live)return;
  const result=await submit({task:"express",data:{pair:data},system,prompt,settings:{maxOutput:request.max_output_tokens},signal:AbortSignal.timeout(60000)});
  e.runBehavior(ANSWER,{id:"step-55",actor:"lead",timeline:interactionView(e).timeline,cursor:e.historySize,result:JSON.parse(result.text)});
  e.advanceVirtual(MINUTE);
  e.setPaused(true);
  const wire=writeManualSave(e.snapshot());
  write("fork.save.json",wire);
  const last=records(town.restore(readManualSave(wire))).at(-1);
  console.log(last.actor,last.thought?.choice,last.delivery?.status);
}

// A scored follow-up offered by the legacy graph used to pre-empt both
// students. Continue from just before that offer. No regeneration of any
// prior choice, diary, solicitation or proactive line.
async function followUp(){
  const load=i=>town.restore(readManualSave(readFileSync(new URL("pair-director/"+i+".save.json",base),"utf8")));
  e=load(2);
  const original=load(3);
  assert.deepEqual(records(e),records(original));
  assert.equal(stamp(e.nowMs),"2026-12-16 13:00");
  assert.ok(!Object.values(interactionView(e).turns).some(t=>t.input));
  e.advanceVirtual(235*MINUTE);
  const facts=storyView(e).facts;
  assert.deepEqual(facts,storyView(original).facts.slice(0,facts.length));
  assert.equal(facts.at(-1).tag,"no-seat-teacher-listened");
  const checkpoint=i=>{
    e.setPaused(true);
    const wire=writeManualSave(e.snapshot());
    write(i+".save.json",wire);
    e=town.restore(readManualSave(wire));
    console.log(i,stamp(e.nowMs),records(e).length,storyView(e).facts.at(-1).tag);
  };
  checkpoint(1);
  const runner=pairRunner(e,town.options);
  runner.enable({respond:live?r=>submit(r):async r=>{
    assert.ok(r.data.pair.schoolOffer);
    return {text:JSON.stringify({mind:"合成测试",choice:"pass",attendance:"yes"})};
  }});
  const until=Date.UTC(2026,11,16,18,45);
  while(e.nowMs<until&&!failure){
    if(runner.ready()){
      await runner.drain();
      if(runner.problem)break;
    }
    e.advanceVirtual(MINUTE);
  }
  runner.stop();
  checkpoint(2);
  if(failure||runner.problem){console.log("stopped",runner.problem);process.exitCode=1;}
}
