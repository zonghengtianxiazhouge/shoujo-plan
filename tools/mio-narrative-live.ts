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

const key=process.env.OPENAI_API_KEY, label=process.argv[2];
if(!key||!label||!/^[a-z\d-]+$/u.test(label))throw Error("需要 OPENAI_API_KEY 和新的实验名");
const out=resolve("dist","mio-narrative-"+label);
await mkdir(resolve("dist"),{recursive:true});await mkdir(out);
const model="gpt-6.2-sol",effort="low",minute=60_000,invite="要不要去学校图书馆看会儿书？";
const town=officialTown();
let engine=town.start(undefined,true);
engine.advanceVirtual(60*minute);
const calls:unknown[]=[],dialogue:unknown[]=[];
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
    return providerCompletion({protocol:"responses",baseURL:"https://api.openai.com/v1",effort},
      model,key!,r.system,r.prompt,r.settings.maxOutput,r.signal,liveTransport);
  }},false,true);
  return s;
}
let session=bind();
async function say(input:string) {
  await session.say(input);
  const s=interactionView(engine);
  const t=Object.values(s.turns).filter(t=>t.input===input).at(-1);
  assert.ok(t);
  const utterance={at:new Date(engine.nowMs).toISOString(),input,reply:t.reply?.text,mode:t.reply?.mode,
    hearing:s.jobs["u-"+t.id]?.status,expression:s.jobs["v-"+t.id]?.status,receipt:t.receipt};
  dialogue.push(utterance);
  console.log(JSON.stringify(utterance));
  assert.equal(t.reply?.mode,"model",JSON.stringify(utterance));
  return t;
}
try{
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
}finally{
  session.close();
  await writeFile(resolve(out,"run.json"),JSON.stringify({model,effort,dialogue,calls},null,2)+"\n");
}
