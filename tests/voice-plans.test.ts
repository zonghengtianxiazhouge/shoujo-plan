import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN,STATE,WORK } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { encounterNote,parseReaction,voiceOccasion,voiceTopic,type VoicePrompt } from "../src/interaction/voice-book.ts";
import { lastWhere,rememberedWish } from "../src/interaction/voice-memory.ts";
import { checkOwnTime,outcome,ownChoiceNote } from "../src/interaction/voice-plans.ts";
import { packet } from "../src/interaction/work.ts";
import type { Person } from "../src/life/types.ts";
import { flashSettings } from "../src/model/tasks.ts";
import { voiceReading } from "../src/player/voice-reader.ts";
import { storyView } from "../src/story/runtime.ts";
import { latest,voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon,night,reloaded,view,type TownEngine } from "./fixtures/voice-reviews.ts";
import { delivered } from "./fixtures/voice-contract.ts";

const go=(e:TownEngine,minute:number)=>e.advanceVirtual(Date.UTC(2026,11,6,18,minute)-e.nowMs);
const actor=(e:TownEngine)=>e.attribute("life.person.lead") as Person;
const current=(e:TownEngine)=>actor(e).active[0]!.id;
const notes=(e:TownEngine)=>e.snapshot().journal.filter(h=>h.id===ownChoiceNote);
const ask="手头的事忙完了想干嘛？";
const answer="等我写完，想在速写本上添两笔。";
type Reply={say?:string;after?:string;quiet?:boolean;recall?:string;later?:boolean;late?:boolean;silent?:boolean};

// The port supplies speech acts, never a task, schedule or life result.
// Exercise the same two jobs, dynamic context and decoder as a live session.
async function talk(e:TownEngine,input:string|null,reply:Reply={}){
  const id="evening-"+e.historySize;
  if(input===null)command(e,WORK,{op:"contact",actor:"lead",timeline:view(e).timeline});
  else command(e,BEGIN,{id,actor:"lead",input,choice:null});
  const owner=input===null?latest(e).id:id;
  let prompt:VoicePrompt|undefined,wire="";
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){
      if(r.task==="understand"){
        const askingBack=reply.recall!==undefined;
        const items=askingBack?[{kind:"ask",quote:input}]:reply.later?
          [{kind:"share",quote:"我去洗了几个杯子。"},{kind:"ask",quote:"你刚才干嘛去了？"}]:[];
        const scope=askingBack?"specificEpisode":reply.later?
          {personal:["我去洗了几个杯子。"],specificEpisode:["你刚才干嘛去了？"],outside:[]}:"personal";
        return {text:JSON.stringify({items,scope,about:null,idea:null,
          association:{who:"mio",topic:"ordinary",askingBack,recall:reply.recall?[reply.recall]:[],
            signals:reply.quiet?[{kind:"quiet",quote:input,value:null}]:[]}})};
      }
      wire=r.prompt+JSON.stringify(r.history);
      prompt=r.data.voiceBook as VoicePrompt;
      if(reply.late)go(e,72);
      const reaction=reply.after?{after:reply.after,...reply.after==="sketch"?{reading:"someone"}:{}}:undefined;
      return {text:JSON.stringify(reply.silent?{silence:true}:{say:reply.say??"嗯。",refs:[],reaction})};
    }}},1,{contact:false,accepts:j=>j.owner===owner});
  try{await runner.run();}finally{runner.close();}
  const job=view(e).jobs["v-"+owner]!;
  assert.equal(job?.status,reply.late?"expired":"done",job?.error??owner);
  assert.ok(prompt);
  const turn=view(e).turns[owner]!;
  assert.equal(turn.input,input);
  if(!reply.late)delivered(view(e),turn);
  return {prompt,wire,turn};
}
async function start(){
  const e=town.start(8,"aoniwa");
  go(e,45);
  assert.equal(current(e),"homework");
  const first=await talk(e,"有人吗？");
  assert.ok(!first.prompt.menu?.after);
  return e;
}
const wish=(e:TownEngine)=>talk(e,ask,{say:answer,after:"sketch"});
const cue=(e:TownEngine)=>voiceOccasion(book,view(e),actor(e),e.nowMs,storyView(e));
const result=(e:TownEngine,t:ReturnType<typeof latest>)=>outcome(book,t,e.nowMs,e.snapshot().journal)!;

test("同样答话，只有本人明确选择才在作业结束时参与权衡，且不替代吃饭",async()=>{
  const control=await start(),accepted=reloaded(control);
  const plain=await talk(control,ask,{say:answer});
  const {prompt,turn}=await wish(accepted);
  assert.deepEqual(Object.keys(prompt.menu!.after!),["sketch","rest"]);
  assert.ok(new Map(voiceReading(book,view(accepted),accepted.nowMs)).get("当时的打算")?.includes(turn.id));
  assert.equal(plain.turn.reply?.text,turn.reply?.text);
  assert.equal(plain.turn.reaction?.after,undefined);
  assert.equal(turn.reaction?.after,"sketch");
  const e=reloaded(accepted);
  go(e,71);go(control,71);
  assert.deepEqual(actor(e),actor(control));
  assert.equal(notes(e).length,0);
  go(e,72);go(control,72);
  assert.equal(current(control),"cook");assert.equal(notes(control).length,0);
  assert.equal(current(e),"cook"); // Eating still takes priority over the optional activity.
  const log=notes(e);
  assert.equal(log.length,1);
  const pick=log[0]!.payload as {from:string;serial:number;without:{action:string};selected:{action:string}};
  assert.equal(pick.from,turn.id);
  assert.equal(pick.without.action,current(control));assert.equal(pick.selected.action,current(e));
  assert.equal(pick.serial,actor(e).active[0]!.serial);
  let next=reloaded(e);
  for(const [minute,action] of [[103,"eat-home"],[135,"sketch"]] as const){
    go(next,minute);
    assert.equal(current(next),action);
    assert.deepEqual(notes(next),log);
    next=reloaded(next);
  }
});

test("撤回、意愿不强、回答过期都没有改写选择；不能生成虚假的休息经历",async()=>{
  const changed=await start(),tired=reloaded(changed),late=reloaded(changed);
  const {turn}=await wish(changed);
  const drop=await talk(changed,"要不就算了？",{say:"算了，先不画了。",after:"drop"});
  assert.ok(drop.prompt.menu?.after?.drop);
  assert.equal(rememberedWish([turn,drop.turn],new Set([turn.id]),changed.nowMs),undefined);
  await talk(tired,ask,{say:"想歇会儿。",after:"rest"});
  await talk(late,ask,{say:answer,after:"sketch",late:true});
  assert.equal(latest(late).reaction,undefined);
  for(const [label,e] of Object.entries({changed,tired,late})){
    go(e,72);
    const copy=reloaded(e);
    assert.equal(current(copy),"cook",label);
    assert.equal(notes(copy).length,0,label);
    assert.equal(cue(copy)?.why==="started",false,label);
  }
  const seen=await talk(tired,"我回来了。");
  assert.match(seen.wire,/我还没动手/u);
  assert.doesNotMatch(seen.wire,/我在沙发上歇了一会儿/u);
});

test("说到画画与开始画画分开：先做饭，等起笔才可主动接话，安静请求优先",async()=>{
  const e=await start();
  const {turn}=await wish(e);
  const quiet=reloaded(e);
  await talk(quiet,"先别来找我，等我叫你。",{quiet:true});
  go(e,75);
  assert.equal(current(e),"cook");
  assert.doesNotMatch(result(e,turn),/拿起速写本|画了几笔/);
  assert.notEqual(cue(e)?.why,"started");
  const again=reloaded(e);
  go(again,136);
  assert.equal(current(again),"sketch");
  assert.match(result(again,turn),/20:15 我拿起速写本/);
  assert.equal(notes(again).length,1);
  go(e,135);go(quiet,135);
  assert.equal(current(quiet),"sketch");
  assert.equal(cue(quiet),undefined);
  assert.equal(view(e).intents.lead?.topic,voiceTopic);
  assert.deepEqual(cue(e),{why:"started",from:turn.id});
});

test("主动接话可以沉默；记录真实开始时刻，不能提前报完工或重复邀请",async()=>{
  const e=await start(),{turn}=await wish(e);
  go(e,135);
  assert.equal(cue(e)?.from,turn.id);
  const opening=await talk(e,null,{silent:true});
  assert.equal(opening.turn.encounter?.occasion?.from,turn.id);
  assert.ok(opening.turn.silence);
  assert.match(opening.wire,/20:15 我拿起速写本开始画了/u);
  assert.doesNotMatch(opening.wire,/我确实在速写本上画了几笔/u);
  assert.equal(cue(reloaded(e)),undefined);
});

test("同一份活动日志按提问时刻截断：尚未开始、刚动手、中断、完工",async()=>{
  const e=await start();
  const {turn}=await wish(e);
  const then=e.nowMs;
  go(e,135);
  const justStarted=e.nowMs;
  go(e,185);
  const later=await talk(e,"我去洗了几个杯子。你刚才干嘛去了？",{later:true,say:"刚才在画画。"});
  assert.match(later.wire,/此刻仍在进行，还没做完：洗澡/u);
  assert.match(later.wire,/20:15 我确实在速写本上画了几笔/u);
  const full=e.snapshot().journal;
  assert.match(outcome(book,turn,then,full)!,/还没做/u);
  assert.match(outcome(book,turn,justStarted,full)!,/开始画了/u);
  const log=full.filter(h=>h.atMs<=justStarted);
  const last=lastWhere(log,h=>h.id==="life.action"&&(h.payload as {actor:string}).actor==="lead")!;
  const interrupted=outcome(book,turn,e.nowMs,[...log,{...last,atMs:e.nowMs,
    payload:{...last.payload as object,phase:"interrupt"}}]);
  assert.match(interrupted!,/中途停了/u);
  const old=packet(view(e),town.options,view(e).jobs["v-"+turn.id]!,e);
  assert.doesNotMatch(JSON.stringify(old),/20:15 我/u);
  assert.match(result(e,turn),/20:15 我确实在速写本上画了几笔/);
});

test("日结保留完成证据，隔天回想不泄露旧对话、误把对方的书桌当成自己的",async()=>{
  const e=await start(),{turn}=await wish(e),then=e.nowMs;
  go(e,185);
  await talk(e,"我去洗了几个杯子。你刚才干嘛去了？",{later:true,say:"刚才在画画。"});
  const day=Math.floor(then/DAY_MS),text="聊起那头桌上的铅笔印，我拿出了速写本。";
  await night(e,p=>{
    const item=p.today.find(r=>r.id===turn.id)!;
    assert.match(item.action!,/20:15 我确实在速写本上画了几笔/u);
    return {keep:[{text,from:[item.id],who:"pair"}],impression:null};
  });
  const next=reloaded(e);afternoon(next);
  const memory=await talk(next,"昨天我收拾桌子那会儿，你后来做什么去了？",{recall:"k"+day+"-0",say:"我画画去了。"});
  assert.ok(!memory.turn.receipt?.scene);
  assert.equal(memory.prompt.life?.wish,turn.id);
  assert.ok(memory.wire.includes(text));
  assert.match(memory.wire,/20:15 我确实在速写本上画了几笔/u);
  assert.ok(!memory.wire.includes(answer)&&!memory.wire.includes(ask));
  assert.doesNotMatch(memory.wire,/我当时想等手上的事/u);
  assert.equal(latest(reloaded(next)).id,memory.turn.id);
});

test("本人只能从当时的打算中选一项，不能当指令、静默、并发或追加选项",async()=>{
  const e=await start(),{prompt}=await wish(e);
  const menu=prompt.menu!,after="sketch";
  assert.throws(()=>parseReaction({after},menu,undefined));
  assert.throws(()=>parseReaction({after:"drop"},menu,answer));
  assert.throws(()=>parseReaction({after:"read"},menu,answer));
  assert.throws(()=>parseReaction({after,move:"testWave"},{...menu,moves:["testWave"]},"你猜呢？"));
  assert.throws(()=>parseReaction({after,useTime:"read"},{...menu,useTime:{read:"读书"}},answer));
});

test("本人活动以当时的日志位置为准，同时伪造记录与回执也无法通过恢复",async()=>{
  const e=await start(),{turn}=await wish(e);
  const snapshot=e.snapshot(),s=snapshot.world.attributes[STATE] as InteractionState;
  const slot=s.turns[turn.id]!.encounter!.ownTime!;
  const log=snapshot.journal.filter(h=>h.id==="life.action");
  const first=log.find(h=>(h.payload as {actor:string;serial:number}).actor==="lead"&&
    (h.payload as {serial:number}).serial===slot.serial)!;
  const afterNote=[...log,{...first,atMs:e.nowMs,payload:{...first.payload as object,phase:"interrupt"}}];
  assert.ok(checkOwnTime(slot,book,e.nowMs,afterNote,log.length));
  assert.ok(!checkOwnTime(slot,book,e.nowMs,afterNote,afterNote.length));
  const note=snapshot.journal.find(h=>h.id===encounterNote&&(h.payload as {owner:string}).owner===turn.id)!;
  const archived=note.payload as {setting:{ownTime:{serial:number}}};
  slot.serial=archived.setting.ownTime.serial=999;
  assert.throws(()=>town.restore(snapshot),/打算与本人手上的事不符/u);
});
