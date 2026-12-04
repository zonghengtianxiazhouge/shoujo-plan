import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { providerCompletion } from "../src/adapters/provider-api.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { mioReadLines } from "../src/interaction/mio-narrative-contract.ts";
import { decodeMioReply, mioReplySeparator } from "../src/model/mio-narrative.ts";

const key=process.env.OPENAI_API_KEY, label=process.argv[2];
if(!key||!label||!/^[a-z\d-]+$/u.test(label))throw Error("需要 OPENAI_API_KEY 和新的实验名");
const retryOnly=process.argv[3]==="--retry-only";
const matrix=process.argv[3]==="--protocol-matrix"||retryOnly;
const out=resolve("dist","mio-narrative-"+label);
await mkdir(resolve("dist"),{recursive:true});await mkdir(out);
const model="gpt-6.2-sol",effort="low",minute=60_000,invite="要不要去学校图书馆看会儿书？";
const town=officialTown({narrativeReadCandidate:true});
let engine=town.start(undefined,true);
engine.advanceVirtual(60*minute);
const calls:unknown[]=[],dialogue:unknown[]=[];
let control:{text:string;choice:string}|undefined;
let corruptNext=false;
const injected:unknown[]=[];
const liveTransport:typeof fetch=async (url,init)=>{
  const res=await fetch(url,init);
  const posted=JSON.parse(String(init?.body));
  const reply=await res.clone().json().catch(()=>null);
  const visible=(reply?.output??[]).filter((r:{type:string})=>r.type==="message")
    .flatMap((r:{content:unknown[]})=>r.content);
  calls.push({sent:posted,http:res.status,served:reply?.model,effort:reply?.reasoning?.effort,status:reply?.status,visible,
    error:res.ok?undefined:reply?.error?.code});
  if(res.ok&&(reply?.model!==model||reply?.reasoning?.effort!==effort))throw Error("服务回报不是指定的 Sol low");
  return res;
};
function bind() {
  const s=bindMioSession(engine,town);
  s.ordinary({async respond(r){
    if(r.task!=="understand"&&r.task!=="express")return townInteractionMock.respond(r);
    const instruction=control&&r.task==="express"&&r.system.includes("待决定的邀约") ?
      "\n这是一轮传输定向校验，不测人物自发选择。按原分隔行格式，逐字输出指定对白「"+control.text+
      "」，JSON 只写 "+JSON.stringify({choice:control.choice})+"。" : "";
    const result=await providerCompletion({protocol:"responses",baseURL:"https://api.openai.com/v1",effort},
      model,key!,r.system+instruction,r.prompt,r.settings.maxOutput,r.signal,liveTransport);
    if(corruptNext&&instruction){
      corruptNext=false;
      const decoded=decodeMioReply(result.text,[],true);
      assert.ok("narrativeChoice" in decoded&&decoded.narrativeChoice==="refuse");
      const text=decoded.text+"\n"+mioReplySeparator+"\n"+JSON.stringify({choice:"accept"});
      injected.push({original:result.text,text});
      return {...result,text};
    }
    return result;
  }},false,true);
  return s;
}
let session=bind();
function delivered(input:string,expected:"model"|"invalid"="model") {
  const s=interactionView(engine);
  const t=Object.values(s.turns).filter(t=>t.input===input).at(-1);
  assert.ok(t);
  const utterance={at:new Date(engine.nowMs).toISOString(),input,reply:t.reply?.text,mode:t.reply?.mode,
    hearing:s.jobs["u-"+t.id]?.status,expression:s.jobs["v-"+t.id]?.status,
    expressionError:s.jobs["v-"+t.id]?.error,receipt:t.receipt};
  dialogue.push(utterance);
  console.log(JSON.stringify(utterance));
  if(expected==="model")assert.equal(t.reply?.mode,"model",JSON.stringify(utterance));
  else assert.ok(!t.reply&&utterance.expressionError==="invalid",JSON.stringify(utterance));
  return t;
}
async function say(input:string,expected:"model"|"invalid"="model") {
  await session.say(input);
  return delivered(input,expected);
}
async function protocolMatrix(){
  for (const choice of retryOnly?[]:["accept","refuse","undecided"] as const){
    session.close();engine=town.start(undefined,true);engine.advanceVirtual(60*minute);session=bind();
    control={text:mioReadLines[choice][0]!,choice};
    const t=await say(invite);
    assert.equal(t.reply?.text,control.text);
    assert.ok(t.receipt?.narrativeOffer==="read");
    const accepted=storyView(engine).facts.filter(f=>f.kind==="accept");
    assert.equal(accepted.length,Number(choice==="accept"));
    await writeFile(resolve(out,choice+".json"),JSON.stringify({input:invite,choice,turn:t,accepted},null,2)+"\n");
  }
  session.close();engine=town.start(undefined,true);engine.advanceVirtual(60*minute);session=bind();
  control={text:mioReadLines.refuse[0]!,choice:"refuse"};
  corruptNext=true;
  const failed=await say(invite,"invalid");
  assert.equal(failed.receipt?.chain,null);
  assert.equal(storyView(engine).facts.filter(f=>f.kind==="accept").length,0);
  control={text:mioReadLines.undecided[0]!,choice:"undecided"};
  await session.retry({kind:"conversation",owner:failed.id});
  const retried=delivered(invite), accepted=storyView(engine).facts.filter(f=>f.kind==="accept");
  assert.equal(retried.id,failed.id);
  assert.equal(retried.reply?.text,control.text);
  assert.equal(interactionView(engine).jobs["v-"+failed.id]?.attempt,2);
  assert.equal(accepted.length,0);
  await writeFile(resolve(out,"retry.json"),JSON.stringify({failed,retried,accepted},null,2)+"\n");
}
async function lifecycle(){
  const entry=await say(invite),chain=entry.receipt?.chain;
  assert.ok(chain&&entry.receipt?.narrativeOffer==="read"&&entry.receipt.disposition.includes("约定尚未履行"),
    "真实模型没有批准这次邀请，或小镇没能排约");
  const initial=storyView(engine).active[chain]?.slot;
  assert.ok(initial&&initial.stage==="soft");
  await writeFile(resolve(out,"accepted.save.json"),writeManualSave(engine.snapshot()),"utf8");
  const saved=readManualSave(writeManualSave(engine.snapshot()));
  session.close();engine=town.restore(saved);session=bind();
  await say("你现在在哪儿呢？");
  engine.advanceVirtual(initial.start-engine.nowMs+minute);
  assert.equal(storyView(engine).active[chain]?.slot?.stage,"actual");
  await say("你现在在忙什么？");
  const end=storyView(engine).active[chain]!.slot!.end;
  engine.advanceVirtual(end-engine.nowMs+minute);
  const checks=storyView(engine).facts.filter(f=>f.chain===chain);
  assert.equal(checks.filter(f=>f.kind==="accept").length,1);
  assert.equal(checks.filter(f=>f.tag==="read-with-player-done").length,1);
  const actions=engine.historyTail(engine.historySize).filter(h=>h.id==="life.action"&&
    (h.payload as {origin?:string;action?:string;phase?:string}).origin===chain&&
    (h.payload as {action?:string}).action==="library-read");
  assert.equal(actions.filter(h=>(h.payload as {phase?:string}).phase==="complete").length,1);
  await say("图书馆那次约定现在怎么样了？");
  assert.deepEqual(town.restore(readManualSave(writeManualSave(engine.snapshot()))).snapshot(),engine.snapshot());
  await writeFile(resolve(out,"facts.json"),JSON.stringify({checks,actions},null,2)+"\n");
  await writeFile(resolve(out,"completed.save.json"),writeManualSave(engine.snapshot()),"utf8");
}
try{
  await (matrix?protocolMatrix():lifecycle());
}finally{
  session.close();
  await writeFile(resolve(out,"run.json"),JSON.stringify({model,effort,mode:matrix?"protocol-matrix":"lifecycle",dialogue,calls,injected},null,2)+"\n");
}
