import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { townStats } from "../src/content/town/simulation.ts";
import { schoolWords } from "../src/content/town/school.ts";
import { townVoiceBook } from "../src/content/town/voice-book.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN,WORK } from "../src/interaction/state.ts";
import { parseReaction,voiceTopic,voiceView,type VoicePrompt } from "../src/interaction/voice-book.ts";
import { reviewForDay } from "../src/interaction/voice-review.ts";
import { packet } from "../src/interaction/work.ts";
import { dayNumber } from "../src/life/calendar.ts";
import { weatherAt } from "../src/life/places.ts";
import { INPUT } from "../src/life/runtime.ts";
import { MINUTE,type Person,type Environment } from "../src/life/types.ts";
import { fitRequest,flashSettings } from "../src/model/tasks.ts";
import { publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { at } from "./fixtures/lived-stories.ts";
import { latest,voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon,night,reloaded,say,view,type TownEngine } from "./fixtures/voice-reviews.ts";

const tuesday=dayNumber(at(8,0));
const today=(e:TownEngine,minute:number)=>e.advanceVirtual(tuesday*DAY_MS+minute*MINUTE-e.nowMs);
const start=(seed=20261206,minute=656)=>{
  const e=town.start(seed,"school");
  today(e,minute);
  return e;
};
const p=(e:TownEngine,id="lead")=>e.attribute("life.person."+id) as Person;
const tasks=(e:TownEngine,id="lead")=>p(e,id).active.map(r=>r.id);
const news=(e:TownEngine,id="lead")=>storyView(e).facts.filter(f=>Object.hasOwn(schoolWords,f.tag)&&f.actors.includes(id));
const change=(e:TownEngine,weather="rain")=>{
  directPower(e,"sky-"+e.historySize,{operations:[{op:"weather.override",place:p(e).place,weather}]});
  e.advanceVirtual(0);
};
const plan=(e:TownEngine)=>{
  const t=latest(e),s=view(e);
  return voiceView(townVoiceBook,s,t,s.jobs["v-"+t.id]!.created).prompt;
};

// Exercise the same packet, decoder and delivery checks without a network or
// an instruction embedded in the player's words. Only the role picks useTime.
async function choose(e:TownEngine,action:string|undefined,text:string|null,quiet=false,pause=false){
  const id="t-"+e.historySize;
  if(text===null)command(e,WORK,{op:"contact",actor:"lead",timeline:view(e).timeline});
  else command(e,BEGIN,{id,actor:"lead",input:text,choice:null});
  const owner=text===null?latest(e).id:id;
  let before:VoicePrompt|undefined;
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){
      if(r.task==="understand")return {text:JSON.stringify({items:[],scope:"personal",about:null,idea:null,
        association:{who:"pair",topic:"ordinary",askingBack:false,recall:[],
          signals:pause?[{kind:"quiet",quote:text,value:null}]:[]}})};
      before=r.data.voiceBook as VoicePrompt;
      if(action)assert.ok(before.menu?.useTime?.[action]);
      assert.doesNotMatch(r.prompt,/weather\.override|divine-weather|神明改变了这里|town\.bell|self-study/);
      return {text:JSON.stringify({...quiet?{silence:true}:{say:"嗯，我想好了。",refs:[]},...action?{reaction:{useTime:action}}:{}})};
    }}},1,{contact:false,accepts:j=>j.owner===owner});
  try{await runner.run();}finally{runner.close();}
  assert.ok(before);
  assert.equal(view(e).jobs["v-"+owner]!.status,"done");
  assert.equal(latest(e).reaction?.useTime,action);
  return before;
}

test("同一节课：晴天走到操场，天然雨按各人条件自习；自习不是缺课也不是再记一次上课",()=>{
  const dry=start(),wet=start(2);
  assert.deepEqual(news(dry).map(f=>f.tag),["pe-next"]);
  assert.deepEqual(news(wet).map(f=>f.tag),["pe-rain"]);
  assert.equal(view(wet).intents.lead?.topic===voiceTopic,false,"没遇到过声音，不凭空招呼");
  today(dry,667);
  assert.equal(p(dry).active[0]!.route?.nodes.at(-1),"field");
  today(dry,673);today(wet,673);
  for(const id of ["lead","chinatsu","rina","shiori"]){
    assert.equal(p(dry,id).place,"field");assert.ok(tasks(dry,id).includes("track"));
    assert.equal(p(wet,id).place,"classroom");assert.ok(!tasks(wet,id).includes("track"));
  }
  assert.ok(tasks(wet).includes("read"));
  assert.ok(tasks(wet,"rina").includes("homework"));
  assert.equal(townStats(wet).day.lessons,townStats(dry).day.lessons);
  assert.equal(townStats(wet).day.lessons,1);
  today(dry,711);today(wet,711);
  assert.deepEqual(news(dry).map(f=>f.tag),["pe-next","pe-ran"]);
  assert.deepEqual(news(wet).map(f=>f.tag),["pe-rain","study-read"]);
  assert.ok(p(dry).attributes.fitness_credit!>p(wet).attributes.fitness_credit!);
  const captions=publicBeats(wet,at(8,10),wet.nowMs).filter(b=>b.thread==="life:pe");
  assert.deepEqual(captions.map(b=>b.tag),["pe-rain","study-read"]);
  assert.ok(captions.every(b=>b.point));
  assert.equal(news(wet)[1]!.causes[0]!.id,news(wet)[0]!.id);
  today(wet,780);
  assert.equal(weatherAt(town.config.life,wet.attribute("life.environment") as Environment,"field"),"clear");
  reloaded(wet);reloaded(dry);
});

test("下雨改课后，话是建议。本人最后的打算参与竞争；读档和整段补算的结果一致",async()=>{
  const e=start();
  await say(e,"听得见吗？","我现在就让外面下雨。");
  assert.equal(news(e).at(-1)!.tag,"pe-next");
  change(e);
  const first=await choose(e,"homework","要不要画画？");
  assert.ok(first.nearby?.includes("自习"));
  assert.ok(first.life?.facts.some(line=>line.includes("下起了雨")));
  change(e,"release");change(e);
  assert.equal(news(e).filter(row=>row.tag==="pe-rain").length,1);
  await choose(e,"sketch","我觉得还是做作业吧。");
  assert.equal(plan(e).menu?.useTime?.sketch,"画几笔速写");
  assert.throws(()=>parseReaction({useTime:"track"},plan(e).menu,"想跑步。"));
  assert.throws(()=>parseReaction({useTime:"__proto__"},plan(e).menu,"嗯。"));
  assert.throws(()=>parseReaction({useTime:"sketch",time:123},plan(e).menu,"嗯。"));
  const resumed=reloaded(e);
  today(e,675);
  assert.ok(tasks(e).includes("sketch"));
  assert.equal(news(e).at(-1)!.tag,"pe-rain","选择不等于做完");
  today(e,708);today(resumed,708);
  assert.deepEqual(news(resumed),news(e));
  assert.deepEqual(p(resumed),p(e));
  assert.equal(news(resumed).at(-1)!.tag,"study-sketch");
  assert.ok(!news(resumed).some(f=>f.tag==="study-homework"));
  await choose(resumed,undefined,"刚才怎么样了？");
  assert.match(plan(resumed).nearby!,/画了几笔/);
  assert.equal(plan(resumed).menu?.useTime,undefined);
  assert.throws(()=>parseReaction({useTime:"read"},plan(resumed).menu,"嗯。"));
  const review=reviewForDay(view(e),townVoiceBook,tuesday,storyView(e))!;
  assert.match(review.packet.today.at(-1)!.action!,/想画几笔.*后来.*画了几笔/);
  assert.doesNotMatch(review.packet.today.at(-1)!.action!,/神明改变|莉奈/);
  reloaded(resumed);
});

test("寒暄夹着追问时，即使抽到的旧线索为空，也把原问题和亲历交给澪",async()=>{
  const e=start();
  await say(e,"我回头再来。");
  today(e,711);
  const line="我回来啦。后来干嘛了呀？";
  await choose(e,undefined,line);
  const s=view(e),t=latest(e),job=s.jobs["v-"+t.id]!;
  const input=packet(s,town.options,job,e);
  const {episode,...data}=input.data;
  const wire=fitRequest({defaults:{...flashSettings,inputBudget:64000}},{...input,data:{
    ...data,evidence:[],input:"我回来啦。\n后来干嘛了呀？",personalRemainder:"我回来啦。"
  }});
  const prompt=JSON.parse(wire.prompt);
  assert.equal(prompt.input.replace("\n",""),line);
  assert.match(prompt.voiceBook,/操场跑了步/);
  assert.doesNotMatch(prompt.voiceBook,/改.*自习/);
  assert.deepEqual(prompt.evidence,[]);
});

test("隔天不靠台词猜测：理解菜单带上亲历的时段，选中对应记录才投给表达",async()=>{
  for(const seed of [20261206,2]){
    const e=start(seed);
    today(e,711);
    const event=news(e).at(-1)!;
    await say(e,"我先走啦。");
    await night(e);
    afternoon(e);
    const words="上午临吃饭那堂，昨天上的什么呀？";
    const id="t-"+e.historySize;
    command(e,BEGIN,{id,actor:"lead",input:words,choice:null});
    let episode:{own:string;daysAgo:number}|undefined;
    const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
      {deepseek:{async respond(r){
        if(r.task==="understand"){
          const candidates=Object.entries(r.data.topics as Record<string,string>).filter(([,text])=>/昨天 .*上午最后一节课/.test(text));
          assert.equal(candidates.length,1);
          assert.ok(candidates[0]![1].includes(schoolWords[event.tag]!));
          return {text:JSON.stringify({items:[{kind:"ask",quote:words}],scope:"specificEpisode",
            about:{key:candidates[0]![0],item:1},idea:null,association:{who:"mio",topic:"ordinary",askingBack:true,recall:[],signals:[]}})};
        }
        episode=r.data.episode as {own:string;daysAgo:number};
        return {text:JSON.stringify({say:"记得啊。",refs:[]})};
      }}},1,{contact:false,accepts:j=>j.owner===id});
    try{await runner.run();}finally{runner.close();}
    assert.equal(latest(e).receipt?.scene?.fact,event.id);
    assert.equal(episode?.daysAgo,1);
    assert.equal(episode?.own,"上午最后一节课："+schoolWords[event.tag]);
    reloaded(e);
  }
});

test("当面提到刚改的那节课，联想到通知后也能自己决定；不开无关许可",async()=>{
  const e=start(2),words="这节自习你自己打算怎么过呀？",id="school-change";
  await say(e,"听得见嘛？");
  command(e,BEGIN,{id,actor:"lead",input:words,choice:null});
  let received=false;
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){
      if(r.task==="understand"){
        const [key]=Object.entries(r.data.topics as Record<string,string>).find(([,what])=>what.includes("自习"))!;
        return {text:JSON.stringify({items:[{kind:"ask",quote:words}],scope:"personal",about:{key,item:1},idea:null,
          association:{who:"mio",topic:"ordinary",askingBack:false,recall:[],signals:[]}})};
      }
      const book=r.data.voiceBook as VoicePrompt;
      assert.ok(book.life?.exchanges.length);
      assert.ok(book.menu?.useTime?.sketch);
      assert.equal(book.menu?.offers,undefined);
      assert.equal(r.data.proposal,undefined);
      received=true;
      return {text:JSON.stringify({say:"好久没画画了。",reaction:{useTime:"sketch"},refs:[]})};
    }}},1,{contact:false,accepts:j=>j.owner===id});
  try{await runner.run();}finally{runner.close();}
  assert.equal(latest(e).receipt?.scene?.fact,news(e).at(-1)!.id);
  assert.ok(received);
  assert.equal(latest(e).reaction?.useTime,"sketch");
  const after=reloaded(e);
  today(after,674);
  assert.ok(tasks(after).includes("sketch"));
});

test("铃声先于模型返回：迟到的打算不能覆盖已开始的活动，读档也不补做",async()=>{
  const e=start(2,669),id="late-preference";
  command(e,BEGIN,{id,actor:"lead",input:"这会儿想干嘛？",choice:null});
  let offered=false;
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){
      if(r.task==="understand")return {text:JSON.stringify({items:[],scope:"personal",about:null,idea:null,
        association:{who:"mio",topic:"ordinary",askingBack:false,recall:[],signals:[]}})};
      offered=!!(r.data.voiceBook as VoicePrompt).menu?.useTime?.sketch;
      today(e,670);
      return {text:JSON.stringify({say:"我画两笔。",refs:[],reaction:{useTime:"sketch"}})};
    }}},1,{contact:false,accepts:j=>j.owner===id});
  try{await runner.run();}finally{runner.close();}
  assert.ok(offered);
  assert.equal(view(e).jobs["v-"+id]!.status,"expired");
  assert.equal(latest(e).reaction,undefined);
  const restored=reloaded(e);
  assert.ok(tasks(restored).includes("read"));
  today(restored,711);
  assert.equal(news(restored).at(-1)?.tag,"study-read");
});

test("只预告不下雨，没有目击也没有改课；玩家的一句话不能开动作许可",async()=>{
  const e=start();
  await say(e,"会下雨的。","我让你去画画。");
  assert.equal(plan(e).menu?.useTime,undefined);
  assert.equal(latest(e).encounter?.sky,undefined);
  assert.equal(view(e).intents.lead?.topic===voiceTopic,false);
  today(e,675);
  assert.ok(tasks(e).includes("track"));
  assert.deepEqual(news(e).map(f=>f.tag),["pe-next"]);
});

test("空出来的时间也能自己安排，不必有人追问或强迫她说话；过铃和请勿打扰时不追发",async()=>{
  const e=start();
  await say(e,"澪？","我现在就让外面下雨。");
  today(e,658);change(e);
  assert.equal(view(e).intents.lead?.topic,voiceTopic);
  const late=reloaded(e);
  const before=await choose(e,"desk-rest",null,true);
  assert.equal(before.life?.occasion,"break");
  assert.ok(latest(e).silence);assert.equal(latest(e).input,null);
  assert.equal(view(e).intents.lead,undefined);
  today(e,675);assert.ok(tasks(e).includes("desk-rest"));
  today(e,708);assert.equal(news(e).at(-1)!.tag,"study-desk-rest");
  reloaded(e);
  today(late,675);
  const count=Object.keys(view(late).turns).length;
  command(late,WORK,{op:"contact",actor:"lead",timeline:view(late).timeline});
  assert.equal(Object.keys(view(late).turns).length,count);
  assert.ok(tasks(late).includes("read"));
  const quiet=start();
  await say(quiet,"澪？");
  await choose(quiet,undefined,"等我来找你，先别叫我。",false,true);
  today(quiet,658);change(quiet);
  assert.notEqual(view(quiet).intents.lead?.topic,voiceTopic);
});

test("跑到一半下雨会停下、按路返回，不算跑完；雨停不重复开课",()=>{
  const e=start();today(e,675);
  assert.ok(tasks(e).includes("track"));
  const before=p(e).attributes.fitness_credit;
  change(e);
  assert.equal(p(e).place,"field");
  assert.ok(!tasks(e).includes("track"));assert.equal(p(e).active[0]!.route?.nodes.at(-1),"classroom");
  const saved=reloaded(e);
  today(saved,684);
  assert.equal(p(saved).place,"classroom");
  assert.ok(tasks(saved).includes("desk-rest"));
  today(saved,711);
  assert.deepEqual(news(saved).map(f=>f.tag),["pe-next","pe-stop"]);
  assert.equal(p(saved).attributes.fitness_credit,before);
});

test("请假没有回填课表或本人通知；旧档沿用原课表，不补排也不能删新档铃声",()=>{
  const e=start(2,438);
  e.runBehavior(INPUT,{type:"schedule",actor:"lead",id:"morning-class",day:tuesday,override:null});
  e.advanceVirtual(0);today(e,678);
  assert.equal(p(e).plans[tuesday+":morning-class"],"canceled");
  assert.deepEqual(news(e),[]);
  assert.ok(news(e,"rina").some(f=>f.tag==="pe-rain"));
  const legacy=town.start(2,true);today(legacy,675);
  assert.equal(townStats(legacy).schoolEdition,undefined);
  assert.ok(tasks(legacy).includes("morning-class"));assert.deepEqual(news(reloaded(legacy)),[]);
  const altered=e.snapshot();
  const events=altered.world.events.filter(v=>v.id!=="town.bell");
  assert.throws(()=>town.restore({...altered,world:{...altered.world,events}}),/学校铃声/);
  const changed=e.snapshot();
  delete (changed.world.attributes["town.life"] as Record<string,unknown>).schoolEdition;
  assert.throws(()=>town.restore(changed),/学校铃声|开局/);
});
