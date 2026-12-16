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

const go=(e:TownEngine,minute:number)=>e.advanceVirtual(Date.UTC(2026,11,6,18,minute)-e.nowMs);
const actor=(e:TownEngine)=>e.attribute("life.person.lead") as Person;
const current=(e:TownEngine)=>actor(e).active[0]!.id;
const notes=(e:TownEngine)=>e.snapshot().journal.filter(h=>h.id===ownChoiceNote);
const ask="手头的事忙完了想干嘛？";
const answer="等我写完，想在速写本上添两笔。";
type Reply={say?:string;after?:string;quiet?:boolean;recall?:string;askingBack?:boolean;topic?:"weather";late?:boolean;silent?:boolean;
  mixed?:{personal:string;kind:"ask"|"share";past:string}};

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
        const episode=reply.recall!==undefined,mixed=reply.mixed;
        const items=mixed?[{kind:mixed.kind,quote:mixed.personal},{kind:"ask",quote:mixed.past}]:
          episode?[{kind:"ask",quote:input}]:[];
        const scope=mixed?{personal:[mixed.personal],specificEpisode:[mixed.past],outside:[]}:
          episode?"specificEpisode":"personal";
        return {text:JSON.stringify({items,scope,about:null,idea:null,
          association:{who:"mio",topic:reply.topic??"ordinary",askingBack:reply.askingBack??episode,recall:reply.recall?[reply.recall]:[],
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
  return {prompt,wire,turn:latest(e)};
}
async function start(){
  const e=town.start(20261206,"school");
  go(e,45);
  assert.equal(current(e),"homework");
  const first=await talk(e,"有人吗？");
  assert.ok(!first.prompt.menu?.after);
  return e;
}
const wish=(e:TownEngine)=>talk(e,ask,{say:answer,after:"sketch"});

test("来话和答话完全一样，只有本人额外选了才在这一次收尾时纳入原选择",async()=>{
  const control=await start(),accepted=reloaded(control);
  await talk(control,ask,{say:answer});
  const {prompt,turn}=await wish(accepted);
  assert.deepEqual(Object.keys(prompt.menu!.after!),["sketch","rest"]);
  assert.ok(new Map(voiceReading(book,view(accepted),accepted.nowMs)).get("当时的打算")?.includes(turn.id));
  const e=reloaded(accepted);
  go(e,71);go(control,71);
  assert.deepEqual(actor(e),actor(control));
  assert.equal(notes(e).length,0);
  go(e,72);go(control,72);
  assert.equal(current(control),"shower");assert.equal(notes(control).length,0);
  assert.equal(current(e),"sketch");
  const log=notes(e);
  assert.equal(log.length,1);
  const pick=log[0]!.payload as {from:string;serial:number;without:{action:string};selected:{action:string}};
  assert.equal(pick.from,turn.id);
  assert.equal(pick.without.action,current(control));assert.equal(pick.selected.action,current(e));
  assert.equal(pick.serial,actor(e).active[0]!.serial);
  const copy=reloaded(e);
  go(copy,103);
  assert.equal(current(copy),"shower");
  assert.equal(notes(copy).length,1);
});

test("不是预约：改口、没那么想休息，或作业已结束才送达，都不能强塞一项活动",async()=>{
  const changed=await start(),tired=reloaded(changed),late=reloaded(changed);
  const {turn}=await wish(changed);
  const drop=await talk(changed,"要不就算了？",{say:"算了，先不画了。",after:"drop"});
  assert.ok(drop.prompt.menu?.after?.drop);
  assert.equal(rememberedWish([turn,drop.turn],new Set([turn.id]),changed.nowMs),undefined);
  await talk(tired,ask,{say:"想歇会儿。",after:"rest"});
  await talk(late,ask,{say:answer,after:"sketch",late:true});
  assert.equal(latest(late).reaction,undefined);
  for(const e of [changed,tired,late]){
    go(e,72);
    const copy=reloaded(e);
    assert.equal(current(copy),"shower");
    assert.equal(notes(copy).length,0);
  }
  const seen=await talk(tired,"我回来了。");
  assert.match(seen.wire,/我还没动手/u);
  assert.doesNotMatch(seen.wire,/我在沙发上歇了一会儿/u);
});

test("只有真的开始后才有主动接话的机会，可以沉默，也尊重对方要求安静",async()=>{
  const e=await start();
  const {turn}=await wish(e);
  const quiet=reloaded(e);
  await talk(quiet,"先别来找我，等我叫你。",{quiet:true});
  go(e,72);go(quiet,72);
  const cue=(x:TownEngine)=>voiceOccasion(book,view(x),actor(x),x.nowMs,storyView(x));
  assert.equal(current(quiet),"sketch");
  assert.equal(cue(quiet),undefined);
  assert.equal(view(e).intents.lead?.topic,voiceTopic);
  assert.deepEqual(cue(e),{why:"started",from:turn.id});
  const opening=await talk(e,null,{silent:true});
  assert.equal(opening.turn.encounter?.occasion?.from,turn.id);
  assert.ok(opening.turn.silence);
  assert.match(opening.wire,/19:12 我拿起速写本开始画了/u);
  assert.doesNotMatch(opening.wire,/我确实在速写本上画了几笔/u);
  assert.equal(cue(reloaded(e)),undefined);
});

test("没有选中那件往事，今天的打算不能充当昨天或今天早些时候的依据",async()=>{
  const e=await start();
  const {turn}=await wish(e);
  for(const line of ["昨天我给你讲完旧车票那会儿，你后来去做什么了？","今天上午我讲完风筝的事，你后来做什么去了？"]){
    for(const askingBack of [true,false]){
      const copy=reloaded(e);
      const {prompt,wire,turn:question}=await talk(copy,line,{recall:"",askingBack});
      assert.equal(question.receipt?.scope,"past");
      assert.equal(question.receipt?.association?.askingBack,askingBack);
      assert.equal(question.receipt?.scene,undefined);
      assert.equal(prompt.life?.wish,undefined);
      assert.equal(prompt.life?.missing,true);
      assert.ok(!prompt.life.facts.some(f=>f.includes("那次：")));
      assert.match(wire,/这会儿没想起别的相关往事/u);
      assert.doesNotMatch(wire,/2026-12-06 那次：/u);
      // This does not erase the preceding conversation or cancel her plan.
      assert.ok(wire.includes(answer));
      const now=await talk(reloaded(copy),ask);
      assert.equal(now.prompt.life?.wish,turn.id);
      assert.match(now.wire,/还是打算，还没做/u);
    }
  }
});

test("一边追问没想起的往事，一边问眼前的打算，不能把两件事混在一起",async()=>{
  const e=await start();
  await wish(e);
  const before="昨天我给你讲完旧车票那会儿，你后来去做什么了？";
  const {prompt,wire}=await talk(reloaded(e),ask+before,{recall:"",mixed:{kind:"ask",personal:ask,past:before}});
  assert.equal(prompt.life?.wish,undefined);
  assert.equal(prompt.life?.missing,true);
  assert.match(wire,/这会儿没想起别的相关往事/u);
  assert.match(wire,/只是今天的近况[^。]+。还是打算，还没做/u);
  assert.doesNotMatch(wire,/2026-12-06 那次：/u);
});

test("问起天气也能保留本人原有的沉默，不因话题不同而借用今天的打算",async()=>{
  const e=await start();
  await wish(e);
  const {prompt,turn}=await talk(e,"昨天我讲起那场雨时，你后来做什么去了？",
    {recall:"",askingBack:false,topic:"weather",silent:true});
  assert.ok(turn.silence);
  assert.equal(prompt.life?.wish,undefined);
  assert.equal(prompt.life?.missing,true);
  assert.deepEqual(latest(reloaded(e)).silence,turn.silence);
});

test("把先前对话归到个人交流也不借当天的打算填空",async()=>{
  const e=await start();
  await wish(e);
  const {prompt}=await talk(reloaded(e),"还记得我说过的风筝是什么颜色的吗？",{askingBack:true});
  assert.equal(prompt.life?.wish,undefined);
  assert.equal(prompt.life?.missing,true);
});

test("当时、事后和隔天各看各的证据，不能把那头的书桌当作澪在做的事",async()=>{
  const e=await start();
  const {turn}=await wish(e);
  const then=e.nowMs;
  go(e,72);
  const justStarted=e.nowMs;
  go(e,103);
  const personal="我去洗了几个杯子。",past="你刚才干嘛去了？";
  const later=await talk(e,personal+past,{mixed:{kind:"share",personal,past},say:"刚才在画画。"});
  assert.equal(later.prompt.life?.wish,undefined);
  assert.doesNotMatch(later.wire,/我当时想等手上的事|2026-12-06 那次：/u);
  assert.match(later.wire,/此刻仍在进行，还没做完：洗澡/u);
  assert.match(later.wire,/19:12 我确实在速写本上画了几笔/u);
  const full=e.snapshot().journal;
  assert.match(outcome(book,turn,then,full)!,/还没做/u);
  assert.match(outcome(book,turn,justStarted,full)!,/开始画了/u);
  const log=full.filter(h=>h.atMs<=justStarted);
  const last=lastWhere(log,h=>h.id==="life.action"&&(h.payload as {actor:string}).actor==="lead")!;
  const interrupted=outcome(book,turn,e.nowMs,[...log,{...last,atMs:e.nowMs,
    payload:{...last.payload as object,phase:"interrupt"}}]);
  assert.match(interrupted!,/中途停了/u);
  const old=packet(view(e),town.options,view(e).jobs["v-"+turn.id]!,e);
  assert.doesNotMatch(JSON.stringify(old),/19:12 我/u);

  const day=Math.floor(then/DAY_MS),text="聊起那头桌上的铅笔印，我拿出了速写本。";
  await night(e,p=>{
    const item=p.today.find(r=>r.id===turn.id)!;
    assert.match(item.action!,/19:12 我确实在速写本上画了几笔/u);
    return {keep:[{text,from:[item.id],who:"pair"}],impression:null};
  });
  const next=reloaded(e);afternoon(next);
  const question="昨天我收拾桌子那会儿，你后来做什么去了？";
  const linked=await talk(reloaded(next),question,{recall:"k"+day+"-0",askingBack:false});
  assert.equal(linked.prompt.life?.wish,turn.id);
  assert.match(linked.wire,/19:12 我确实在速写本上画了几笔/u);
  const memory=await talk(next,question,{recall:"k"+day+"-0",say:"我画画去了。"});
  assert.ok(!memory.turn.receipt?.scene);
  assert.equal(memory.prompt.life?.wish,turn.id);
  assert.ok(memory.wire.includes(text));
  assert.match(memory.wire,/19:12 我确实在速写本上画了几笔/u);
  assert.ok(!memory.wire.includes(answer)&&!memory.wire.includes(ask));
  assert.doesNotMatch(memory.wire,/我当时想等手上的事/u);
  reloaded(next);
});

test("上课回来很累：想画也会先休息，后来动笔才有这条经过，回顾不把中间整晚塞进来",async()=>{
  const e=town.start(20261206,"school");
  await night(e);
  afternoon(e,17*60+6);
  assert.equal(current(e),"homework");
  await talk(e,"在吗？");
  const {turn}=await wish(e);
  e.advanceVirtual(Date.UTC(2026,11,7,17,34)-e.nowMs);
  assert.equal(current(e),"rest");
  const pick=notes(e)[0]!.payload as {action:string;selected:{action:string}};
  assert.equal(pick.action,"sketch");
  assert.equal(pick.selected.action,"rest");
  const rest=await talk(e,"我回来了。");
  assert.match(rest.wire,/17:34 我靠着沙发歇下了。后来我还没动手/u);
  assert.doesNotMatch(rest.wire,/拿起速写本|画了几笔/u);
  const copy=reloaded(e);
  copy.advanceVirtual(Date.UTC(2026,11,7,19,12)-copy.nowMs);
  assert.equal(current(copy),"sketch");
  assert.equal(notes(copy).length,1);
  const started=await talk(copy,"那你呢？");
  assert.match(started.wire,/17:34 我在沙发上歇了一会儿。后来，19:08 我拿起速写本开始画了/u);
  await night(copy,p=>{
    const item=p.today.find(r=>r.id===turn.id)!;
    assert.match(item.action!,/17:34 我在沙发上歇了一会儿。后来，19:08 我确实在速写本上画了几笔/u);
    assert.doesNotMatch(item.action!,/书店|超市|洗衣/u);
    return {keep:[],impression:null};
  });
  const after=reloaded(copy);
  afternoon(after);
  const fresh=await talk(after,"昨天我收拾桌子那会儿，你后来做什么去了？",{recall:""});
  assert.equal(fresh.turn.receipt?.scene,undefined);
  assert.equal(fresh.prompt.life?.wish,undefined);
  assert.equal(fresh.prompt.life?.missing,true);
  assert.doesNotMatch(fresh.wire,/19:08 我|17:34 我|我把房间和书桌收拾好了/u);
});

test("打算不是动作指令；不能静默发出、并发试探、事后加选项或挂到别人的活动",async()=>{
  const e=await start(),{prompt,turn}=await wish(e);
  const menu=prompt.menu!,after="sketch";
  assert.throws(()=>parseReaction({after},menu,undefined));
  assert.throws(()=>parseReaction({after:"drop"},menu,answer));
  assert.throws(()=>parseReaction({after:"read"},menu,answer));
  assert.throws(()=>parseReaction({after,move:"testWave"},{...menu,moves:["testWave"]},"你猜呢？"));
  assert.throws(()=>parseReaction({after,useTime:"read"},{...menu,useTime:{read:"读书"}},answer));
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
