import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { voiceView } from "../src/interaction/voice-book.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { associatedHearing, voiceReceipt } from "../src/model/voice-hearing.ts";
import { flashSettings, type TaskRequest } from "../src/model/tasks.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { voiceReading } from "../src/player/voice-reader.ts";
import { MINUTE, type Person } from "../src/life/types.ts";
import { at } from "./fixtures/lived-stories.ts";
import { hardEvening, opening } from "./fixtures/voice-confidences.ts";
import { evening as firstEvening, latest, voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon, night, reloaded, say, view, type TownEngine } from "./fixtures/voice-reviews.ts";

const line="我会认真听你说的。", question="我有件事，可以跟你说说吗？";
const hearing=(listening?:string|null,press=false)=>({
  scope:"personal",items:[],about:null,idea:null,association:{topic:"ordinary",who:"pair",recall:[],askingBack:false,
    signals:press?[{kind:"press",quote:listening!,value:null}]:[],...listening!==undefined?{listening}:{}}
});
const begin=(e:TownEngine,id:string,input:string)=>command(e,BEGIN,{id,actor:"lead",input,choice:null});
async function run(e:TownEngine,owner:string,provide:(r:TaskRequest)=>unknown){
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){return {text:JSON.stringify(provide(r))};}}},1,{contact:false,accepts:j=>j.owner===owner});
  try{await runner.run();}finally{runner.close();}
}
const speak=(say:string)=>({say,refs:[]});
// Exercise the distressed branch on an isolated town without editing an intent or a receipt.
const evening=hardEvening();
async function pending(){
  const e=reloaded(await evening);
  await say(e,"我叫晚风。");
  const id=opening(e);
  assert.equal(latest(e).encounter?.confiding,true);
  return {e:reloaded(e),id};
}

test("倾听只在对应的理解请求开放；只接受完整本人原话，不拿分句或未授权字段代替",()=>{
  const format=createRequire(import.meta.url)("../desktop/host-voice-hearing.cjs");
  const fields=(listeningNow?:boolean)=>format(JSON.stringify({listeningNow,associations:{memories:[]}})).format.schema.properties.association;
  assert.ok(fields(true).required.includes("listening"));
  assert.equal(fields().properties.listening,undefined);
  assert.throws(()=>associatedHearing(hearing(line),line));
  assert.throws(()=>associatedHearing(hearing(),line,false,true));
  assert.throws(()=>associatedHearing(hearing("听你说"),line,false,true));
  assert.throws(()=>associatedHearing(hearing(line),line+"但你只许找我。",false,true));
  assert.throws(()=>associatedHearing({...hearing(line),scope:"outside"},line,false,true));
  assert.equal(associatedHearing(hearing(null),line,false,true).association.listening,null);
  assert.equal(voiceReceipt(hearing(),line).association?.listening,undefined);
});

test("她自己想找人说话时仍有她的口吻、关系和前文；允许不开口，沉默不算发出邀请",async()=>{
  const {e,id}=await pending();
  const req:TaskRequest[]=[];
  await run(e,id,r=>{req.push(r);return {silence:true};});
  const r=req[0]!;
  assert.ok(r.system.startsWith(book.self));
  assert.match(r.prompt,/心里压了点事/);
  assert.equal(JSON.parse(r.prompt).input,null);
  assert.match(JSON.stringify(r.history),/我叫晚风/);
  assert.equal(JSON.parse(r.prompt).options,undefined);
  assert.ok(latest(reloaded(e)).silence);
  assert.equal(new Map(voiceReading(book,view(e),e.nowMs)).get("想找人说说话"),"这回没有开口。");
  begin(e,"answer",line);
  await run(e,"answer",r=>{req.push(r);return r.task==="understand"?hearing():speak("嗯。");});
  assert.equal(req[1]!.data.listeningNow,undefined);
  assert.equal(latest(reloaded(e)).receipt?.dependencyChange,0);
});

test("上一夜的私人印象会影响这次开口；下一次回顾看得到自己说了什么",async()=>{
  const e=reloaded(await evening);
  await say(e,"我叫晚风。");
  const thought="我还不知道晚风是不是神明。心里的事还不想说。";
  await night(e,p=>({keep:[],impression:{text:thought,from:[p.today[0]!.id]}}));
  e.advanceVirtual(at(29,17,10)-e.nowMs);
  const id=opening(e);
  assert.equal(voiceView(book,view(e),latest(e),e.nowMs).prompt.life?.personal?.impression?.text,thought);
  await run(e,id,()=>speak(question));
  let events:unknown;
  await night(e,p=>{events=p.today;return {keep:[],impression:null};});
  assert.ok(Array.isArray(events)&&events.some(x=>x.id===id&&x.input===null&&x.say===question));
  reloaded(e);
});

test("隔着别的话题仍记得自己问过，只有唤起的片段带上这件事，不重放旧问题",async()=>{
  const start=firstEvening();
  await say(start,"喂？");
  begin(start,"glove","我捡了只手套。");
  await run(start,"glove",r=>r.task==="understand"?hearing():speak("失主找到你了没有？"));
  await say(start,"我正在下楼呢。");
  const page=await night(start,()=>({keep:[{text:"那头捡了只手套。",from:["glove"]}],impression:null}));
  afternoon(start);
  for(const remind of [true,false]){
    const e=reloaded(start);
    begin(e,"next",remind?"今天又路过捡手套的地方啦。":"晚上好。");
    const req:TaskRequest[]=[];
    await run(e,"next",r=>{
      req.push(r);
      if(r.task==="express")return speak("嗯。");
      const answer=hearing();
      return {...answer,association:{...answer.association,recall:remind?["k"+page.day+"-0"]:[]}};
    });
    assert.equal(req[1]!.prompt.includes("已经问过一句"),remind);
    assert.doesNotMatch(req[1]!.prompt,/失主找到你了没有/);
    reloaded(e);
  }
});

test("暂停时先发来的话不能拿稍后才送达的同毫秒邀约结算",async()=>{
  const {e,id}=await pending();
  begin(e,"early",line);
  await run(e,id,()=>speak(question));
  assert.equal(view(e).turns[id]!.reply!.at,latest(e).at);
  const requests:TaskRequest[]=[];
  await run(e,"early",r=>{
    requests.push(r);
    return r.task==="understand"?hearing(r.data.listeningNow?line:undefined):speak("嗯。");
  });
  assert.equal(requests[0]!.data.listeningNow,undefined);
  assert.equal(latest(reloaded(e)).receipt?.dependencyChange,0);
});

test("同一次真的邀请，口语接话只记一次；听取记录绑定原句、本人和实际请求，不触发额外信任",async()=>{
  const {e,id}=await pending();
  await run(e,id,()=>speak(question));
  const before=view(e).dependency.lead!;
  for(const [text,quote,press,gain] of [
    [line,line,false,2],["我在听。",null,false,0],["下次再说吧。",null,false,0],
    ["说呀，快点。","说呀，快点。",true,0]
  ] as const){
    const branch=reloaded(e),requests:TaskRequest[]=[];
    begin(branch,"listen",text);
    await run(branch,"listen",r=>{
      requests.push(r);
      return r.task==="understand"?hearing(quote,press):speak("嗯。");
    });
    assert.equal(requests[0]?.data.listeningNow,true);
    assert.equal(JSON.parse(requests[0]!.prompt).associations.recent.at(-1).say,question);
    const t=latest(reloaded(branch));
    assert.equal(t.listeningTo,gain?id:undefined);
    assert.equal(t.receipt?.dependencyChange,gain);
    assert.equal(t.receipt?.trustChange,0);
    const heard=new Map(voiceReading(book,view(branch),branch.nowMs)).get("听到的回应");
    assert.ok(heard&&heard.includes(id)===!!gain);
    assert.equal(view(branch).dependency.lead,before+gain);
    if(!gain)continue;
    const tampered=branch.snapshot();
    delete (tampered.world.attributes[STATE] as InteractionState).turns.listen!.listeningTo;
    assert.throws(()=>town.restore(tampered));
    const wrongMode=branch.snapshot();
    for(const h of wrongMode.journal){
      if(h.kind!=="behavior"||h.id!==WORK)continue;
      const p=h.payload as {op:string;id:string;mode:string};
      if(p.op==="result"&&p.id==="u-listen")p.mode="mock";
    }
    assert.throws(()=>town.restore(wrongMode));
    begin(branch,"listen",text);
    begin(branch,"again",line);
    await run(branch,"again",r=>{requests.push(r);return r.task==="understand"?hearing():speak("好。");});
    assert.equal(requests[2]?.data.listeningNow,undefined);
    assert.equal(view(reloaded(branch)).dependency.lead,before+gain);
  }
  const late=reloaded(e);
  late.advanceVirtual(town.options.replyWindowMin*MINUTE);
  while((late.attribute("life.person.lead") as Person).active.some(a=>a.plan||a.id==="sleep")){
    assert.ok(late.nowMs<at(29,16));
    late.advanceVirtual(5*MINUTE);
  }
  begin(late,"late",line);
  const req:TaskRequest[]=[];
  await run(late,"late",r=>{req.push(r);return r.task==="understand"?hearing():speak("没事啦。");});
  assert.ok(req.length);
  assert.equal(req[0]!.data.listeningNow,undefined);
  assert.equal(view(reloaded(late)).dependency.lead,before);
});
