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
import { fitRequest,flashSettings,type TaskRequest } from "../src/model/tasks.ts";
import { publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { at } from "./fixtures/lived-stories.ts";
import { latest,voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon,night,reloaded,say,view,type TownEngine } from "./fixtures/voice-reviews.ts";

const tuesday=dayNumber(at(8,0));
const today=(e:TownEngine,minute:number)=>e.advanceVirtual(tuesday*DAY_MS+minute*MINUTE-e.nowMs);
const start=(seed=20261206,minute=656)=>{
  const e=town.start(seed,"aoniwa");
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

// Capture the two actual protocol stages. Set weather in the simulation,
// not in the utterance. Contact without a player line starts at expression.
async function turn(e:TownEngine,text:string|null,hear:(r:TaskRequest)=>unknown,reply:(r:TaskRequest)=>unknown){
  const id="school-"+e.historySize;
  if(text===null)command(e,WORK,{op:"contact",actor:"lead",timeline:view(e).timeline});
  else command(e,BEGIN,{id,actor:"lead",input:text,choice:null});
  const owner=text===null?latest(e).id:id;
  const seen:TaskRequest[]=[];
  const runner=new InteractionRunner(e,town.options,{defaults:{...flashSettings,inputBudget:64000},voiceAssociations:true},
    {deepseek:{async respond(r){
      seen.push(r);
      return {text:JSON.stringify(r.task==="understand"?hear(r):reply(r))};
    }}},1,{contact:false,accepts:j=>j.owner===owner});
  try{await runner.run();}finally{runner.close();}
  const request=seen.find(r=>r.task==="express")!;
  assert.ok(request);
  assert.doesNotMatch(request.prompt,/weather\.override|divine-weather|神明改变了这里|town\.bell|self-study/);
  return {request,job:view(e).jobs["v-"+owner]!,book:request.data.voiceBook as VoicePrompt};
}
const heard=(signals:unknown[]=[])=>({items:[],scope:"personal",about:null,idea:null,
  association:{who:"pair",topic:"ordinary",askingBack:false,recall:[],signals}});
async function choose(e:TownEngine,action:string|undefined,text:string|null,quiet=false,pause=false){
  const {book,job}=await turn(e,text,()=>heard(pause?[{kind:"quiet",quote:text,value:null}]:[]),
    ()=>({...quiet?{silence:true}:{say:"嗯，我想好了。",refs:[]},...action?{reaction:{useTime:action}}:{}}));
  if(action)assert.ok(book.menu?.useTime?.[action]);
  assert.equal(job.status,"done");
  assert.equal(latest(e).reaction?.useTime,action);
  return book;
}
const tags=(e:TownEngine)=>news(e).map(f=>f.tag);

test("同一节课的晴雨对照：路线不同，课时只算一次；雨停不反复结算",()=>{
  const dry=start(),wet=start(7);
  assert.equal(view(wet).intents.lead?.topic===voiceTopic,false);
  today(dry,667);
  assert.equal(p(dry).active[0]!.route?.nodes.at(-1),"field");
  for(const [e,rain] of [[dry,false],[wet,true]] as const){
    assert.deepEqual(tags(e),[rain?"pe-rain":"pe-next"]);
    today(e,673);
    for(const who of ["lead","chinatsu","rina","shiori"]){
      assert.equal(p(e,who).place,rain?"classroom":"field");
      assert.equal(tasks(e,who).includes("track"),!rain);
    }
    if(rain)for(const id of ["lead","rina"])assert.ok(tasks(e,id).includes("homework"));
    assert.equal(townStats(e).day.lessons,1);
    today(e,711);
    assert.deepEqual(tags(reloaded(e)),rain?["pe-rain","study-homework"]:["pe-next","pe-ran"]);
  }
  assert.ok(p(dry).attributes.fitness_credit!>p(wet).attributes.fitness_credit!);
  const cards=publicBeats(wet,at(8,10),wet.nowMs).filter(b=>b.thread==="life:pe");
  assert.deepEqual(cards.map(b=>b.tag),tags(wet));
  assert.ok(cards.every(b=>b.point));
  assert.equal(news(wet)[1]!.causes[0]!.id,news(wet)[0]!.id);
  today(wet,780);
  assert.equal(weatherAt(town.config.life,wet.attribute("life.environment") as Environment,"field"),"clear");
});

test("雨后改课只有一次；玩家建议和本人选择相反时，模拟执行本人最后的打算",async()=>{
  const e=start();
  await say(e,"听得见吗？","我现在就让外面下雨。");
  assert.equal(tags(e).at(-1),"pe-next");
  change(e);
  const first=await choose(e,"homework","要不要画画？");
  assert.ok(first.nearby?.includes("自习"));
  assert.ok(first.life?.facts.some(line=>line.includes("下起了雨")));
  change(e,"release");change(e);
  assert.equal(tags(e).filter(tag=>tag==="pe-rain").length,1);
  await choose(e,"sketch","我觉得还是做作业吧。");
  const menu=plan(e).menu;
  assert.equal(menu?.useTime?.sketch,"画几笔速写");
  for(const bad of [{useTime:"track"},{useTime:"__proto__"},{useTime:"sketch",time:123}] as const)
    assert.throws(()=>parseReaction(bad,menu,"嗯。"));
  const resumed=reloaded(e);
  today(e,675);
  assert.ok(tasks(e).includes("sketch"));
  assert.equal(tags(e).at(-1),"pe-rain");
  for(const state of [e,resumed]){
    today(state,708);
    assert.equal(tags(state).at(-1),"study-sketch");
    assert.ok(!tags(state).includes("study-homework"));
  }
  assert.deepEqual(news(resumed),news(e));
  assert.deepEqual(p(resumed),p(e));
  await choose(resumed,undefined,"刚才怎么样了？");
  assert.match(plan(resumed).nearby!,/画了几笔/);
  assert.equal(plan(resumed).menu?.useTime,undefined);
  assert.throws(()=>parseReaction({useTime:"read"},plan(resumed).menu,"嗯。"));
  const review=reviewForDay(view(e),townVoiceBook,tuesday,storyView(e))!;
  const line=review.packet.today.at(-1)!.action!;
  assert.match(line,/想画几笔.*后来.*画了几笔/);
  assert.doesNotMatch(line,/神明改变|莉奈/);
  reloaded(resumed);
});

test("空召回也不能吞掉寒暄中的追问及真实体育课经历",async()=>{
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
  const {input:outgoing,voiceBook,evidence}=JSON.parse(wire.prompt);
  assert.equal(outgoing.replace("\n",""),line);
  assert.match(voiceBook,/操场跑了步/);
  assert.doesNotMatch(voiceBook,/改.*自习/);
  assert.deepEqual(evidence,[]);
  assert.deepEqual(view(e).turns[t.id]?.input,line);
});

function topic(r:TaskRequest,words:string,key:string,askingBack:boolean){
  assert.equal(r.data.original,words);
  return {items:[{kind:"ask",quote:words}],scope:askingBack?"specificEpisode":"personal",
    about:{key,item:1},idea:null,association:{who:"mio",topic:"ordinary",askingBack,recall:[],signals:[]}};
}
for(const seed of [20261206,2])test("隔天追问通过本人亲历的时段定位，不靠预设答案，seed="+seed,async()=>{
  const e=start(seed);
  today(e,711);
  const event=news(e).at(-1)!;
  await say(e,"我先走啦。");
  await night(e);
  afternoon(e);
  const words="上午临吃饭那堂，昨天上的什么呀？";
  const {request,job}=await turn(e,words,r=>{
    const options=Object.entries(r.data.topics as Record<string,string>).filter(([,text])=>/昨天 .*上午最后一节课/.test(text));
    assert.equal(options.length,1);
    assert.ok(options[0]![1].includes(schoolWords[event.tag]!));
    return topic(r,words,options[0]![0],true);
  },()=>({say:"记得啊。",refs:[]}));
  assert.equal(job.status,"done");
  const episode=request.data.episode as {own:string;daysAgo:number};
  assert.equal(latest(reloaded(e)).receipt?.scene?.fact,event.id);
  assert.deepEqual([episode.daysAgo,episode.own],[1,"上午最后一节课："+schoolWords[event.tag]]);
});

test("改课通知只开放本人自习打算，不开放无关邀约",async()=>{
  const e=start(7),words="这节自习你自己打算怎么过呀？";
  await say(e,"听得见嘛？");
  const {request,book,job}=await turn(e,words,r=>{
    const [key]=Object.entries(r.data.topics as Record<string,string>).find(([,what])=>what.includes("自习"))!;
    return topic(r,words,key,false);
  },()=>({say:"好久没画画了。",reaction:{useTime:"sketch"},refs:[]}));
  assert.equal(job.status,"done");
  assert.ok(book.life?.exchanges.length&&book.menu?.useTime?.sketch);
  assert.equal(book.menu?.offers,undefined);
  assert.equal(request.data.proposal,undefined);
  assert.equal(latest(e).receipt?.scene?.fact,news(e).at(-1)!.id);
  assert.equal(latest(e).reaction?.useTime,"sketch");
  const after=reloaded(e);
  today(after,674);
  assert.ok(tasks(after).includes("sketch"));
});

test("铃响前询问，响完才返回：不改变已经执行的活动",async()=>{
  const e=start(7,669);
  const {job,book}=await turn(e,"这会儿想干嘛？",()=>heard(),()=>{
    today(e,670);
    return {say:"我画两笔。",refs:[],reaction:{useTime:"sketch"}};
  });
  assert.ok(book.menu?.useTime?.sketch);
  assert.equal(job.status,"expired");
  assert.equal(latest(e).reaction,undefined);
  const restored=reloaded(e);
  assert.ok(tasks(restored).includes("homework"));
  today(restored,711);
  assert.equal(tags(restored).at(-1),"study-homework");
});

test("只有玩家预告不会开放自习菜单，也没有天气目击",async()=>{
  const e=start();
  await say(e,"会下雨的。","我让你去画画。");
  assert.deepEqual([plan(e).menu?.useTime,latest(e).encounter?.sky,view(e).intents.lead?.topic===voiceTopic],[undefined,undefined,false]);
  today(e,675);
  const saved=reloaded(e);
  assert.ok(tasks(saved).includes("track"));
  assert.deepEqual(tags(saved),["pe-next"]);
});

test("自发选择可以沉默；错过铃声不追发，事先要求安静则不发起",async()=>{
  const e=start();
  await say(e,"澪？","我现在就让外面下雨。");
  today(e,658);change(e);
  assert.equal(view(e).intents.lead?.topic,voiceTopic);
  const late=reloaded(e);
  const prompt=await choose(e,"desk-rest",null,true);
  assert.equal(prompt.life?.occasion,"break");
  assert.ok(latest(e).silence);
  assert.equal(latest(e).input,null);
  assert.equal(view(e).intents.lead,undefined);
  for(const branch of [e,late])today(branch,675);
  const count=Object.keys(view(late).turns).length;
  command(late,WORK,{op:"contact",actor:"lead",timeline:view(late).timeline});
  assert.equal(Object.keys(view(late).turns).length,count);
  assert.ok(tasks(late).includes("homework"));
  assert.ok(tasks(e).includes("desk-rest"));
  today(e,708);
  assert.equal(tags(reloaded(e)).at(-1),"study-desk-rest");
  const quiet=start();
  await say(quiet,"澪？");
  await choose(quiet,undefined,"等我来找你，先别叫我。",false,true);
  today(quiet,658);change(quiet);
  assert.notEqual(view(quiet).intents.lead?.topic,voiceTopic);
});

test("跑步中途下雨：沿原路线返回，不算完成也不给体能",()=>{
  const e=start();
  today(e,675);
  assert.ok(tasks(e).includes("track"));
  const before=p(e).attributes.fitness_credit;
  change(e);
  assert.deepEqual([p(e).place,tasks(e).includes("track"),p(e).active[0]!.route?.nodes.at(-1)],["field",false,"classroom"]);
  for(const branch of [e,reloaded(e)]){
    today(branch,684);
    assert.equal(p(branch).place,"classroom");
    assert.ok(tasks(branch).includes("desk-rest"));
    today(branch,711);
    assert.deepEqual(tags(branch),["pe-next","pe-stop"]);
    assert.equal(p(branch).attributes.fitness_credit,before);
  }
});

test("请假只取消本人的课；世界仍有校铃，不能从存档抹去",()=>{
  const e=start(7,438);
  e.runBehavior(INPUT,{type:"schedule",actor:"lead",id:"morning-class",day:tuesday,override:null});
  e.advanceVirtual(0);
  today(e,678);
  const saved=reloaded(e);
  assert.equal(p(saved).plans[tuesday+":morning-class"],"canceled");
  assert.deepEqual(news(saved),[]);
  assert.ok(news(saved,"rina").some(f=>f.tag==="pe-rain"));
  const altered=e.snapshot();
  const events=altered.world.events.filter(v=>v.id!=="town.bell");
  assert.ok(events.length<altered.world.events.length);
  assert.throws(()=>town.restore({...altered,world:{...altered.world,events}}),/学校铃声/);
  const changed=e.snapshot();
  delete (changed.world.attributes["town.life"] as Record<string,unknown>).schoolEdition;
  assert.throws(()=>town.restore(changed),/当前青庭规则/);
});
