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
import { delivered } from "./fixtures/voice-contract.ts";
import { rejectEdits } from "./fixtures/world-contract.ts";

const line="我会认真听你说的。", question="我有件事，可以跟你说说吗？";
const hearing=(listening?:string|null,press=false)=>({
  scope:"personal",items:[],about:null,idea:null,association:{topic:"ordinary",who:"pair",recall:[],askingBack:false,
    signals:press?[{kind:"press",quote:listening!,value:null}]:[],...listening!==undefined?{listening}:{}}
});
const begin=(e:TownEngine,id:string,input:string)=>command(e,BEGIN,{id,actor:"lead",input,choice:null});
async function run(e:TownEngine,owner:string,provide:(r:TaskRequest)=>unknown){
  const requests:TaskRequest[]=[];
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){requests.push(r);return {text:JSON.stringify(provide(r))};}}},1,{contact:false,accepts:j=>j.owner===owner});
  try{await runner.run();}finally{runner.close();}
  const current=view(e);
  delivered(current,current.turns[owner]!);
  return requests;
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

async function offered(){
  const {e,id}=await pending();
  const calls=await run(e,id,()=>speak(question));
  assert.deepEqual(calls.map(r=>r.task),["express"]);
  assert.equal(view(e).turns[id]!.reply?.text,question);
  return {start:reloaded(e),id,before:view(e).dependency.lead!};
}

async function respond(e:TownEngine,id:string,input:string,quote?:string|null,press=false){
  begin(e,id,input);
  const calls=await run(e,id,r=>r.task==="understand"?hearing(quote,press):speak("嗯。"));
  assert.deepEqual(calls.map(r=>r.task),["understand","express"]);
  const t=latest(reloaded(e));
  assert.equal(t.id,id);
  assert.equal(t.input,input);
  return {t,listen:calls[0]!};
}

test("同一份邀请，完整接话、婉拒、未表态、催促只让第一种增加依赖",async()=>{
  const {start,id,before}=await offered();
  for(const [text,quote,press,gain] of [
    [line,line,false,2],["我在听。",null,false,0],["下次再说吧。",null,false,0],
    ["说呀，快点。","说呀，快点。",true,0]
  ] as const){
    const branch=reloaded(start);
    const {t,listen}=await respond(branch,"listen",text,quote,press);
    assert.equal(listen.data.listeningNow,true);
    assert.equal(JSON.parse(listen.prompt).associations.recent.at(-1).say,question);
    assert.equal(t.listeningTo,gain?id:undefined);
    assert.equal(t.receipt?.dependencyChange,gain);
    assert.equal(t.receipt?.trustChange,0);
    const heard=new Map(voiceReading(book,view(branch),branch.nowMs)).get("听到的回应");
    assert.ok(heard&&heard.includes(id)===!!gain);
    assert.equal(view(branch).dependency.lead,before+gain);
    assert.equal(view(start).dependency.lead,before);
    assert.equal(t.receipt?.association?.listening,quote);
  }
});

test("邀请结算只记一次；恢复要核对邀请人、记录与当时的模型模式",async()=>{
  const {start:e,id,before}=await offered();
  const {t}=await respond(e,"listen",line,line);
  assert.equal(t.listeningTo,id);
  rejectEdits(e.snapshot(),town.restore,{
    missing:s=>{delete (s.world.attributes[STATE] as InteractionState).turns.listen!.listeningTo;},
    wrongMode:s=>{
      for(const h of s.journal){
        if(h.kind!=="behavior"||h.id!==WORK)continue;
        const p=h.payload as {op:string;id:string;mode:string};
        if(p.op==="result"&&p.id==="u-listen")p.mode="mock";
      }
    },
  });
  begin(e,"listen",line);
  const repeated=await respond(e,"again",line);
  assert.equal(repeated.listen.data.listeningNow,undefined);
  assert.equal(repeated.t.listeningTo,undefined);
  assert.equal(view(e).dependency.lead,before+2);
});

test("超过答复窗口，即使是同一句口头回应也不再归到这次邀请",async()=>{
  const {start:late,before}=await offered();
  late.advanceVirtual(town.options.replyWindowMin*MINUTE);
  while((late.attribute("life.person.lead") as Person).active.some(a=>a.plan||a.id==="sleep")){
    assert.ok(late.nowMs<at(29,16));
    late.advanceVirtual(5*MINUTE);
  }
  const {t,listen}=await respond(late,"late",line);
  assert.equal(listen.data.listeningNow,undefined);
  assert.equal(t.listeningTo,undefined);
  assert.equal(view(late).dependency.lead,before);
});

test("同毫秒先到的回答不能匹配后来才交付的问题",async()=>{
  const {e,id}=await pending();
  begin(e,"early",line);
  await run(e,id,()=>speak(question));
  assert.equal(view(e).turns[id]!.reply!.at,latest(e).at);
  const [heard]=await run(e,"early",r=>r.task==="understand"?hearing(r.data.listeningNow?line:undefined):speak("嗯。"));
  assert.ok(heard);
  assert.equal(heard.data.listeningNow,undefined);
  const answer=latest(reloaded(e));
  assert.equal(answer.listeningTo,undefined);
  assert.equal(answer.receipt?.dependencyChange,0);
});

test("想开口也可以沉默；有角色和个人上下文，但不向玩家发出邀请",async()=>{
  const {e,id}=await pending();
  const [r]=await run(e,id,()=>({silence:true}));
  assert.ok(r);
  assert.ok(r.system.startsWith(book.self));
  assert.match(r.prompt,/心里压了点事/);
  assert.equal(JSON.parse(r.prompt).input,null);
  assert.match(JSON.stringify(r.history),/我叫晚风/);
  assert.equal(JSON.parse(r.prompt).options,undefined);
  assert.ok(latest(reloaded(e)).silence);
  assert.equal(new Map(voiceReading(book,view(e),e.nowMs)).get("想找人说说话"),"这回没有开口。");
  const {t,listen}=await respond(e,"answer",line);
  assert.equal(listen.data.listeningNow,undefined);
  assert.equal(t.receipt?.dependencyChange,0);
  assert.equal(t.listeningTo,undefined);
});

test("昨日印象影响今日邀约，今日实际说出的问题成为下一次回顾的证据",async()=>{
  const e=reloaded(await evening);
  await say(e,"我叫晚风。");
  const thought="我还不知道晚风是不是神明。心里的事还不想说。";
  await night(e,p=>({keep:[],impression:{text:thought,from:[p.today[0]!.id]}}));
  e.advanceVirtual(at(29,17,10)-e.nowMs);
  const id=opening(e);
  assert.equal(voiceView(book,view(e),latest(e),e.nowMs).prompt.life?.personal?.impression?.text,thought);
  await run(e,id,()=>speak(question));
  const spoken=latest(reloaded(e));
  assert.equal(spoken.id,id);
  assert.equal(spoken.reply?.text,question);
  let events:unknown;
  await night(e,p=>{events=p.today;return {keep:[],impression:null};});
  assert.ok(Array.isArray(events)&&events.some(x=>x.id===id&&x.input===null&&x.say===question));
  reloaded(e);
});

test("回忆有无命中只改变提醒，不得复述过去已问过的原句",async()=>{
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
    const req=await run(e,"next",r=>{
      if(r.task==="express")return speak("嗯。");
      const answer=hearing();
      return {...answer,association:{...answer.association,recall:remind?["k"+page.day+"-0"]:[]}};
    });
    assert.deepEqual(req.map(r=>r.task),["understand","express"]);
    assert.equal(req[1]!.prompt.includes("已经问过一句"),remind);
    assert.doesNotMatch(req[1]!.prompt,/失主找到你了没有/);
    assert.deepEqual(latest(reloaded(e)).receipt?.association?.recall,remind?["k"+page.day+"-0"]:[]);
  }
});

test("只有请求倾听才开放对应字段，原话、本人、完整句缺一不可",()=>{
  const format=createRequire(import.meta.url)("../desktop/host-voice-hearing.cjs");
  const fields=(listeningNow?:boolean)=>format(JSON.stringify({listeningNow,associations:{memories:[]}})).format.schema.properties.association;
  assert.ok(fields(true).required.includes("listening"));
  assert.equal(fields().properties.listening,undefined);
  assert.equal(associatedHearing(hearing(line),line,false,true).association.listening,line);
  assert.throws(()=>associatedHearing(hearing(line),line));
  assert.throws(()=>associatedHearing(hearing(),line,false,true));
  assert.throws(()=>associatedHearing(hearing("听你说"),line,false,true));
  assert.throws(()=>associatedHearing(hearing(line),line+"但你只许找我。",false,true));
  assert.throws(()=>associatedHearing({...hearing(line),scope:"outside"},line,false,true));
  assert.equal(associatedHearing(hearing(null),line,false,true).association.listening,null);
  assert.equal(voiceReceipt(hearing(),line).association?.listening,undefined);
});
