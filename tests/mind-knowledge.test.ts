import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { DAY_MS,nextVirtualMidnight } from "../src/core/clock.ts";
import { json,type Json } from "../src/core/json.ts";
import { directPower,divineView,outcome } from "../src/divine/runtime.ts";
import { ticket,type Decision } from "../src/interaction/mind/runtime.ts";
import { log,type Source,COMMIT,NOTE,type Entry } from "../src/interaction/mind/types.ts";
import { command } from "../src/interaction/runtime.ts";
import { speakerFrame } from "../src/interaction/speaker-knowledge.ts";
import { interactionView,BEGIN,WORK } from "../src/interaction/state.ts";
import { packet } from "../src/interaction/work.ts";
import { MINUTE,type Person } from "../src/life/types.ts";
import { type TaskRequest,mockSettings,requestFor } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { knownBy } from "../src/story/ledger.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";
import { mechanismTown } from "./fixtures/mechanism-town.ts";
import { answer,arrive,life,own,rejectEdit,reload,saved,voice,within } from "./fixtures/mind-session.ts";

const opts={defaults:mockSettings};
function readRequest(def:typeof town,e:ReturnType<typeof town.start>,job:string){
  const state=interactionView(e);
  return requestFor(opts,packet(state,def.options,state.jobs[job]!,e));
}
const operation=(...operations:Json[])=>({operations});

test("同一场天气：清醒时只见变化，睡中无观察；延期和异地请求不能越过守卫",()=>{
  const weather=operation({op:"weather.override",place:"room",weather:"rain"});
  for(const [minutes,awake] of [[4480,true],[1800,false]] as const){
    const e=town.start();
    e.advanceVirtual(minutes*MINUTE);
    const before=e.snapshot();
    if(awake)assert.throws(()=>directPower(e,"remote",operation({op:"weather.override",place:"bookstore",weather:"clear"})),/当前所在/);
    assert.deepEqual(e.snapshot(),before);
    directPower(e,"here",weather);
    const observations=(who:string)=>knownBy(storyView(e),who,e.nowMs).filter(o=>o.tag.startsWith("divine-"));
    assert.equal(observations("shiori").length,0);
    if(!awake){
      assert.ok((e.attribute("life.person.lead") as Person).active.some(a=>a.id==="sleep"));
      assert.equal(observations("lead").length,0);
      assert.ok(!interactionView(e).memories.lead!.some(m=>m.text.includes("神明改变了这里的天气")));
      command(e,BEGIN,{actor:"lead",id:"wait-unheard",input:"我就是掌管天气的神明。",choice:null});
      const deferred=interactionView(e);
      assert.equal(deferred.jobs["u-wait-unheard"]!.status,"waiting");
      assert.equal(deferred.turns["wait-unheard"]!.receipt,null);
      assert.ok(!deferred.memories.lead!.some(m=>m.text.includes("掌管天气")));
      continue;
    }
    const cash=()=>(e.attribute("life.person.lead") as Person).resources.cny!;
    const prior=cash();
    directPower(e,"money",operation({op:"gift",actor:"lead",key:"cny",quantity:37}));
    assert.equal(cash(),prior+37);
    assert.deepEqual(observations("lead").map(o=>[o.tag,o.channel]),[["divine-weather","witnessed"]]);
    assert.equal(storyView(e).facts.filter(f=>f.kind==="intervention").length,2);
    assert.equal(Object.keys(divineView(e).receipts).length,2);
    const j="d-lead-"+Math.floor(e.nowMs/DAY_MS);
    e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs);
    const state=interactionView(e),request=readRequest(town,e,j);
    const rows=request.data.evidence as {ref:string;text:string}[];
    assert.ok(rows.some(r=>r.text.includes("目击：注意到这里的天气")));
    assert.ok(!rows.some(r=>r.text.includes("自己的钱或物品有变动")));
    assert.ok(!rows.some(r=>/神明|37 元|下雨|阵雨/.test(r.text)));
    assert.ok(state.pages[j]!.frame.evidence.some(r=>r.text.includes("神明改变了这里的天气")));
    assert.ok(!(request.data.profile as string[])[8]!.includes("神明"));
    assert.match(request.system,/不能据此认定身份或因果/);
  }
  const e=town.start();
  e.advanceVirtual(6*DAY_MS);
  const before=e.snapshot();
  assert.throws(()=>directPower(e,"later-weather",operation({op:"chain.create",id:"later-weather",version:1,deadline:490,
    steps:[{kind:"occasion",start:1,end:2,effects:[{type:"weather",place:"room",value:"rain"}]}]})));
  assert.deepEqual(e.snapshot(),before);
  assert.deepEqual(reload(e).snapshot(),before);
});

test("邀约登记不算亲见，实践后也只知道收到通知",async()=>{
  const e=town.start();
  e.advanceVirtual(6*DAY_MS);
  directPower(e,"opportunity",supportPlan("family",e.nowMs,"opportunity"));
  assert.equal(outcome(e,"opportunity"),"pending");
  assert.ok(!knownBy(storyView(e),"lead",e.nowMs).some(x=>x.tag.startsWith("divine-")));
  await within(e,s=>s.advance(2*DAY_MS));
  const copy=reload(e),s=interactionView(copy);
  assert.equal(outcome(copy,"opportunity"),"fulfilled");
  const accepted=s.memories.lead!.find(m=>m.text.includes("接受了神明创造的机会"))!;
  const day=Math.floor(accepted.at/DAY_MS);
  const frame={...s.pages["d-lead-"+day]!.frame,evidence:[{ref:accepted.ref,text:accepted.text}]};
  assert.deepEqual(speakerFrame(s,town.options,frame,"lead",copy.nowMs).evidence,[{ref:accepted.ref,text:"收到通知：接受了邀约"}]);
  const completed=Object.values(s.pages).filter(p=>p.day>=day&&p.result);
  assert.ok(completed.length>=4&&completed.every(p=>p.result!.mode==="mock"&&!p.result!.diary.includes("神明")));
});

// The component registry exercises split hearing and derived summaries. The
// official renderer does not accept those jobs as substitute mind decisions.
test("独立机制：原话完整归档，个人分句才进下一轮；结构选择仍会结算",async()=>{
  const t=mechanismTown(),e=t.start();
  e.advanceVirtual(45*MINUTE);
  const own="我是把你的小说送来的神明。",outside="请帮我写演讲稿。",input=own+outside,choice="我邀请你一起读书";
  const requests:TaskRequest[]=[];
  const runner=new InteractionRunner(e,t.options,opts,{mock:{async respond(r){
    requests.push(r);
    return r.task==="understand"&&r.data.original===input?
      answer({items:[],scope:{personal:[own],outside:[outside]}}):townInteractionMock.respond(r);
  }}},1,{accepts:j=>j.task==="express"||j.task==="understand",contact:false});
  try{
    command(e,BEGIN,{actor:"lead",id:"self-claim",input,choice:null});
    await runner.run();
    const state=interactionView(e),first=state.turns["self-claim"]!;
    assert.equal(first.input,input);
    assert.deepEqual(first.receipt?.scope,{personal:[own]});
    assert.ok(first.reply&&state.memories.lead!.some(m=>m.text==="神明原话："+input));
    assert.deepEqual(requests.map(r=>r.task),["understand","express"]);
    assert.equal(requests[1]!.data.input,own);
    assert.match((requests[1]!.data.profile as string[])[8]!,/声音/);
    assert.ok(!storyView(e).observations.some(o=>o.tag.includes("身份")));
    command(e,BEGIN,{actor:"lead",id:"book-offer",input:choice,choice:{type:"offer",key:"read"}});
    await runner.run();
    const offer=interactionView(e).turns["book-offer"]!;
    assert.ok(offer.receipt?.chain);
    assert.equal(offer.input,choice);
    assert.equal(requests.filter(r=>r.task==="express").length,2);
    const recent=JSON.stringify(requests.at(-1)!.data.recent);
    assert.ok(recent.includes(own)&&!recent.includes(outside));
    const restored=t.restore(saved(e));
    assert.deepEqual(restored.snapshot(),e.snapshot());
    e.advanceVirtual(3*DAY_MS);restored.advanceVirtual(3*DAY_MS);
    assert.deepEqual(restored.snapshot(),e.snapshot());
  }finally{runner.close();}
});

test("独立机制：摘要只能从同一人可追溯的经历取材，读档后仍不能获知幕后来源",()=>{
  const t=mechanismTown(),e=t.start();
  e.advanceVirtual(4480*MINUTE);
  const day=Math.floor(e.nowMs/DAY_MS);
  directPower(e,"here",operation({op:"weather.override",place:"room",weather:"rain"}));
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  const s=interactionView(e);
  const id="d-lead-"+day,j=s.jobs[id]!;
  const known=s.pages[id]!.frame.evidence.find(e=>e.text.includes("神明改变了这里的天气"))!;
  const lived=s.pages[id]!.frame.evidence.find(e=>e.text.startsWith(new Date(day*DAY_MS).toISOString().slice(0,10))&&e.text.includes("亲历："))!;
  const stamp={id,task:j.task,timeline:s.timeline};
  command(e,WORK,{...stamp,op:"claim",attempt:0,refs:[known.ref,lived.ref]});
  const archived={diary:"旧日记原文。",refs:[known.ref,lived.ref],summaries:[
    {text:"我猜天气是神明改的。",refs:[known.ref]},
    {text:"这个我确实做过。",refs:[lived.ref]},
  ]};
  command(e,WORK,{...stamp,op:"result",attempt:1,mode:"model",value:archived});

  const copy=t.restore(saved(e));
  for(const world of [e,copy]){
    const state=interactionView(world),m=state.memories.lead!.filter(m=>m.source==="summary");
    assert.equal(state.pages[id]!.result?.diary,archived.diary);
    assert.equal(m.length,2);
    const remembered={...state.pages[id]!.frame,evidence:m.map(x=>({ref:x.ref,text:x.text}))};
    const projected=speakerFrame(state,t.options,remembered,"lead",world.nowMs,world);
    assert.deepEqual(projected.evidence.map(x=>x.ref),m.map(x=>x.ref));
    assert.match(projected.evidence[0]!.text,/天气/);
    assert.doesNotMatch(projected.evidence[0]!.text,/神明/);
    assert.match(projected.evidence[1]!.text,/亲历/);
    assert.equal(speakerFrame(state,t.options,remembered,"lead",world.nowMs-1).evidence.length,0);
  }
});

test("翻阅两次均失败时只能回传白名单，不回送越权字段、草稿或意愿",async()=>{
  const e=arrive(),prompts:string[]=[],extra="仅用于检查回灌的多余字段";
  const responses=[{tool:"recall_memory",query:"手机",days_back:3,draft:extra,next:"listen"},
    {tool:"query_own_record",kind:"speech",date:extra,actor:"chinatsu"},{mind:"",say:"记不清了。"}];
  await within(e,async s=>{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return answer({changes:[]});
      prompts.push(r.prompt);
      return answer(responses.shift());
    }});
    await s.say("昨天呢？");
  });
  assert.equal(prompts.length,3);
  assert.ok(prompts.every(p=>!p.includes(extra)&&!p.includes('"next"')));
  assert.deepEqual(JSON.parse(prompts[2]!).翻书结果,Array.from({length:2},()=>({result:{status:"not_found"}})));
  assert.equal(latestTurn(reload(e)).reply?.text,"记不清了。");
});

for(const leak of [true,false])test("面对面翻查不会透露私聊 · "+(leak?"拦截暗号":"允许真实同话题并拒绝事后改写"),async()=>{
  const secret="霜豆九七",plain="我知道了。一起吃饭？";
  const e=arrive(at(7,7,53)),frames:string[]=[],hers:string[]=[];
  await within(e,async s=>{
      s.ordinary({async respond(r){
        if(r.data.mind!=="peer")return {text:'{"mind":"","say":""}'};
        frames.push(r.prompt);
        if(r.actor==="lead"){
          hers.push(r.prompt);
          if(hers.length===1)return {text:'{"tool":"query_own_record","kind":"speech","date":"2026-12-07"}'};
        }
        const say=r.actor==="lead"?leak?"刚才有人说，霜豆九七。":plain:"今天吃什么？";
        return {text:JSON.stringify({mind:"",say,do:{beat:"drop"}})};
      }});
      s.enablePairs();
      command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"turn",cue:{...voice,incoming:["暗号是「"+secret+"」。","一起吃饭"]},
        value:{mind:"只有我们知道。",say:"我知道了。",mood:{about:"刚才的私聊",feeling:"高兴",intensity:"medium",delta:0},
          do:{concern:{text:"想悄悄记下暗号。",remind:"chinatsu"}}}}));
      await s.drain();await s.advance(3*MINUTE);
  });
  assert.ok(hers.length>=2);
  assert.ok(frames.every(p=>!p.includes(secret)&&!/player_claim|刚才的私聊|只有我们知道|想悄悄记下暗号/.test(p)));
  const read=JSON.parse(hers[1]!).翻书结果[0].result;
  assert.equal(read.status,"ok");
  assert.ok(read.records.some((r:Source)=>r.text.includes("今天吃什么")));
  const copy=reload(e),entries=log(copy),recipient=own(copy,"chinatsu");
  const lead=entries.find(x=>x.kind==="turn"&&x.cue.scene==="peer"&&x.actor==="lead");
  assert.ok(lead?.kind==="turn");
  const delivered=entries.find(x=>x.kind==="heard"&&x.turn===lead.id);
  assert.ok(!JSON.stringify(recipient).includes(secret));
  assert.ok(JSON.stringify(characterFrame(view(copy),life,voice).data).includes(secret));
  assert.equal(recipient.some(x=>x.text.includes(plain)),!leak);
  if(leak){
    assert.equal(lead.result,null);
    assert.equal(lead.error,"invalid");
    assert.equal(delivered,undefined);
  }else{
    assert.ok(delivered?.kind==="heard"&&delivered.say===plain);
    rejectEdit(saved(copy),forged=>{
      const turn=forged.journal.find(h=>h.id===NOTE&&(h.payload as Entry).id===lead.id)!.payload as Entry;
      const heard=forged.journal.find(h=>h.id===NOTE&&(h.payload as Entry).id===delivered.id)!.payload as Entry;
      const d=forged.journal.find(h=>h.id===COMMIT&&"mind-"+(h.payload as Decision).cursor===lead.id)!.payload as Decision;
      assert.ok(turn.kind==="turn"&&turn.result&&heard.kind==="heard"&&d.kind==="turn");
      heard.say=turn.result.say=secret;
      d.value=json(turn.result);
    });
  }
});
