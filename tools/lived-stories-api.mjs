// Opt-in only. No player files, real conversation histories, retries or alternate models.
// Fixed synthetic encounters; at most two calls per turn to the official Responses endpoint.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { providerCompletion, providerPayload, providerPresets } from "../src/adapters/provider-api.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { at, latestTurn, moment, playUntil, town } from "../tests/fixtures/lived-stories.ts";

const models=[
  {model:"gpt-6.2-sol",effort:"medium"},
  {model:"gpt-6.3-astra",effort:"low"},
];
const cases=[
  ["question","sheet","她怎么走了？"],
  ["own","sheet","先把自己那栏填了吧。莉奈的，留着让她自己写。"],
  ["rehearsal","sheet","我来当莉奈，咱俩先练一遍？"],
  ["recheck","sheet","要不再约她一次？找个都有空的放学时间，把分工对完。"],
  ["book","book","可是停电了，门铃说不定用的是电池呀。"],
  ["seat","lunch","要不要约千夏一起吃午饭？"],
  ["concern","sheet","不是让你去找莉奈。我就是怕你一个人坐那儿，心里不好受。"],
  ["after-class","group","分组那事，等下课了找班主任悄悄说一下呗。"],
  ["mark","purchase","看到你最想让我猜的地方就夹张小纸条呗，下次见面考考我。"],
  ["guess","sheet","说不定莉奈就是不想跟你一组。……我乱猜的啊。"],
];
async function fixture(which){
  if(which==="group"){
    const e=town.start(20261206,true),s=bindMioSession(e,town);
    try{
      await s.advance(at(7,18)-e.nowMs);
      assert.ok(moment(e,"campus-incident"));
      return e.snapshot();
    }finally{s.close();}
  }
  const {e,s,until}=await playUntil(which==="purchase"?"book":which);
  try{
    if(which==="purchase"){
      await until(at(7,18,39));
      assert.ok(moment(e,"book-bought")&&!moment(e,"book-marked"));
    }else if(which==="book"){
      await until(at(7,18,39));
      await s.say("夹张书签，下次和我讲讲。");
      await until(at(7,20,25));
      await s.say("书签夹在哪儿了？");
      assert.ok(moment(e,"book-marked"));
    }else if(which==="sheet"){
      await until(at(16,16,32));assert.ok(moment(e,"sheet-left"));
    }else{
      await until(at(16,13,12));assert.ok(moment(e,"lunch-apart"));
    }
    return e.snapshot();
  }finally{s.close();}
}
function inbound(usage){
  const details=usage.input_tokens_details;
  return {input:usage.input_tokens,output:usage.output_tokens,
    reasoning:usage.output_tokens_details?.reasoning_tokens??0,cached:details?.cached_tokens??0,
    writes:details?.cache_write_tokens??0,longWrites:details?.cache_write_tokens_details?.ttl_12h_tokens??0};
}

async function trial(frozen,[id,,words],route,key){
  const e=town.restore(frozen),s=bindMioSession(e,town);
  const calls=[];
  let transportFailure;
  s.ordinary({async respond(r){
    assert.equal(r.task,["understand","express"][calls.length]);
    const call={task:r.task};
    calls.push(call);
    const start=performance.now();
    if(!key)return townInteractionMock.respond(r);
    const config={...providerPresets.openai,effort:route.effort};
    const {body,url:target}=providerPayload(config,route.model,r.system,r.prompt,r.settings.maxOutput,r.history);
    assert.equal(target.href,"https://api.openai.com/v1/responses");
    assert.equal(body.model,route.model);
    assert.equal(body.reasoning.effort,route.effort);
    assert.equal(body.store,false);
    assert.equal(body.max_output_tokens,2048);
    const transport=async(url,init)=>{
      assert.equal(new URL(url).href,target.href);
      const res=await fetch(url,init).catch(err=>{
        call.code=err.cause?.code??err.name;throw err;
      });
      call.http=res.status;
      const data=await res.clone().json();
      if(!res.ok){
        call.code=String(data.error?.code??data.error?.type??"unknown").slice(0,80);
        return res;
      }
      call.returned=data.model;call.effort=data.reasoning?.effort;
      call.tier=data.service_tier;call.finish=data.status;
      call.usage=inbound(data.usage);
      assert.ok(data.model===route.model||data.model.startsWith(route.model+"-20"),"Unexpected model");
      if(call.effort)assert.equal(call.effort,route.effort);
      return res;
    };
    try{
      const result=await providerCompletion(config,route.model,
        key,r.system,r.prompt,r.settings.maxOutput,r.signal,transport,r.history);
      call.raw=result.text;
      return result;
    }catch(err){
      transportFailure=err.message;throw err;
    }finally{call.ms=Math.round(performance.now()-start);}
  }});
  try{
    const start=performance.now();
    await s.say(words);
    const ms=Math.round(performance.now()-start);
    const turn=latestTurn(e),state=interactionView(e);
    const steps=["u-","v-"].map(prefix=>state.jobs[prefix+turn.id]?.status??"absent");
    const row={id,words,...route,calls,ms,steps,idea:turn.receipt?.scene?.idea??null,
      agreed:turn.reply?.takeIdea??null,said:turn.reply?.text??null,mode:turn.reply?.mode??null,
      plan:turn.receipt?.scene?.idea?!!moment(e,"episode-"+turn.receipt.scene.idea):false,
      ...(transportFailure?{transportFailure}:{})};
    if(!transportFailure)town.restore(e.snapshot());
    return row;
  }finally{s.close();}
}

const paid=process.argv.includes("--live");
const only=process.argv.slice(2).filter(arg=>!arg.startsWith("--"));
assert.ok(only.every(id=>cases.some(([name])=>name===id)),"Unknown encounter");
assert.ok(process.argv.slice(2).every(arg=>!arg.startsWith("--")||["--live","--sol","--astra"].includes(arg)));
assert.ok(!(process.argv.includes("--sol")&&process.argv.includes("--astra")));
const selected=models.filter((_,i)=>!process.argv.includes(i?"--sol":"--astra"));
let key,folder;
if(paid){
  // Run with the project-only credential, never a shell-level default.
  delete process.env.OPENAI_API_KEY;
  process.loadEnvFile(".env.local");
  key=process.env.OPENAI_API_KEY;
  if(!key)throw Error("No project credential");
  folder="dist/lived-models/"+new Date().toISOString().replace(/[:.]/g,"-");
  await mkdir(folder,{recursive:true});console.log(folder);
}
const fixtures=new Map();
for(const [index,c] of cases.entries()){
  if(only.length&&!only.includes(c[0]))continue;
  if(!fixtures.has(c[1]))fixtures.set(c[1],await fixture(c[1]));
  // Alternate request order; state and words are identical within a pair.
  for(const route of paid?(index%2?[...selected].reverse():selected):[{model:"offline",effort:"none"}]){
    const row=await trial(fixtures.get(c[1]),c,route,key);
    if(paid)await writeFile(folder+"/"+row.id+"-"+row.model+".json",JSON.stringify(row,null,2)+"\n",{flag:"wx"});
    console.log(row.id,row.model,row.steps.join("/"),row.ms+" ms",row.idea,row.agreed,row.said);
    if(row.transportFailure)throw Error(row.transportFailure+" "+(row.calls.at(-1).code??""));
    assert.equal(row.calls.length<=2,true);
  }
}
