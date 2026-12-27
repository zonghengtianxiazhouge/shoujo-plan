import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { STATE } from "../src/interaction/state.ts";
import { shareTopic } from "../src/interaction/relationship.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { voiceTopic,voiceView } from "../src/interaction/voice-book.ts";
import { offerWindow } from "../src/interaction/voice-scenes.ts";
import { reviewForDay,settleReview } from "../src/interaction/voice-review.ts";
import { associationMenu } from "../src/interaction/voice-association.ts";
import { packet } from "../src/interaction/work.ts";
import { MINUTE } from "../src/life/types.ts";
import { flashSettings,fitRequest,mockSettings } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { voiceReading } from "../src/player/voice-reader.ts";
import { evening,latest,voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon,night,reloaded,say,view,type TownEngine } from "./fixtures/voice-reviews.ts";

const dog="小时候我养过一只小狗，叫栗子。";
const remembered="叫栗子的小狗，名字比我猜的可爱。";
const attitude="我在想，下次先听他讲完，自己兴许也有点想说的。";
function latestFrame(e:TownEngine){
  const t=latest(e),s=view(e),job=s.jobs["v-"+t.id]!;
  const request=fitRequest({defaults:{...flashSettings,inputBudget:64000}},packet(s,town.options,job,e));
  return {body:JSON.parse(request.prompt),wire:request.prompt+JSON.stringify(request.history),system:request.system,
    life:voiceView(book,s,t,job.created).prompt.life!};
}
const menu=(e:TownEngine)=>associationMenu(view(e),book,{...latest(e),at:e.nowMs,id:"next"});

test("读档后的生活分享不抢走当前回答，稍后照常送达，认知页仍能翻到那一轮",async()=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好了。","我也喜欢看推理小说。");
  await night(e);
  afternoon(e,17*60+55);
  await say(e,"回来啦，今天怎么样？");
  const copy=reloaded(e),session=bindMioSession(copy,town);
  const queued=view(e).intents.lead;
  assert.equal(queued?.topic,shareTopic);
  try{
    await session.say("我回来了。");
    const previous=latest(copy),before=new Map(voiceReading(book,view(copy),copy.nowMs));
    assert.equal(previous.input,"我回来了。");
    assert.ok(previous.reply);
    assert.match(before.get("相处到哪儿")!,/M[23]/);
    copy.advanceVirtual(offerWindow-1);
    await session.drain();
    assert.equal(latest(copy).id,previous.id);
    assert.deepEqual(view(copy).intents.lead,queued);
    copy.advanceVirtual(1);
    assert.ok(session.ready());
    await session.drain();
    assert.equal(latest(copy).topic,shareTopic);
    const after=new Map(voiceReading(book,view(copy),copy.nowMs));
    assert.ok(after.get("最近的对话")?.endsWith(previous.id));
    assert.equal(after.get("相处到哪儿"),before.get("相处到哪儿"));
  }finally{session.close();}
});

test("在同一份日记请求里由本人挑选；不把私下的看法写成事实，不把全日原文找回来",async()=>{
  let e=evening();
  await say(e,"澪？","叫我晚风就好。",dog,"我出门拿了把橘色的雨伞。");
  const last=latest(e).id;
  const first=latestFrame(e);
  let sent=0;
  const page=await night(e,(p,r)=>{
    sent++;
    assert.equal(p.period,"day");assert.equal(p.today.length,4);
    assert.equal(p.previous,null);
    assert.equal(p.today[0]?.silent,true);
    assert.ok(!p.today[0]?.say);
    assert.equal(p.today.at(-1)?.id,last);
    assert.ok(r.system.includes(book.self));
    assert(!r.system.includes("橘色的雨伞"));
    assert.ok(r.prompt.includes("橘色的雨伞"));
    const from=[p.today.find(x=>x.input===dog)!.id];
    return {keep:[{text:remembered,from,who:"speaker"}],impression:{text:attitude,from}};
  });
  assert.equal(sent,1);
  assert.equal(page.result!.mode,"model");
  assert.doesNotMatch(JSON.stringify(page.result),/叫栗子的小狗|先听他讲完|review/u);
  assert(!Object.values(view(e).pages).some(p=>p.actor!=="lead"&&p.review));
  assert(!JSON.stringify(view(e).memories.lead).includes(attitude));
  assert.deepEqual(latestFrame(e).body,first.body,"回顾不得改变已经说完的那一刻");
  e=reloaded(e);
  afternoon(e);
  await say(e,"我以前是不是跟你提过栗子？");
  const turned=latestFrame(e);
  assert.ok(turned.life.facts.some(line=>line.startsWith("上一次听见那头说话是昨天")));
  assert.equal(turned.body.privateThoughts.aboutYou,attitude);
  assert.ok(turned.body.privateThoughts.remembered.some((x:string)=>x.includes(remembered)));
  assert.doesNotMatch(turned.system,/先听他讲完|栗子|橘色的雨伞/);
  assert.doesNotMatch(turned.wire,/橘色的雨伞|talk-\d+/);
  assert.equal(turned.life.exchanges.length,0);
  await say(e,"还记得我那把橘色的雨伞吗？");
  assert.ok(!latestFrame(e).life.recall.some(m=>m.from===last));
  assert.ok(!JSON.stringify(menu(e).memories).includes("出门拿了把橘色"));
  assert.deepEqual(reloaded(e).snapshot(),e.snapshot());
});

test("换到具体事件问答，旧两轮缓冲和日记依据也不能重新塞入未留的原文",async()=>{
  let e=evening();
  await say(e,"澪？","叫我晚风就好。","是我。","我出门拿了把橘色的雨伞。");
  await night(e,()=>({keep:[],impression:null}));
  e=reloaded(e);afternoon(e);
  const s=bindMioSession(e,town);
  try{
    s.ordinary({unified:false,async respond(r){
      return r.task==="understand"?{text:'{"items":[],"scope":"past"}'}:townInteractionMock.respond(r);
    }});
    await s.say("你昨天去了哪里？");
  }finally{s.close();}
  assert.equal(latest(e).receipt?.scope,"past");
  assert.doesNotMatch(latestFrame(e).wire,/橘色的雨伞/);
});

test("同一段往事，跨天时按小镇说话的当日算，不按现实时间或最后发言日",async()=>{
  const e=evening();
  await say(e,"澪？",dog);
  const t=latest(e);
  const date=(ms:number)=>new Date(ms).toISOString().slice(0,10);
  await night(e,()=>({keep:[{text:remembered,from:[t.id]}],impression:null}));
  const first=menu(reloaded(e));
  assert.equal(first.now.slice(0,10),date(e.nowMs));
  assert.equal(first.memories[0]?.when,date(t.at)+"（昨天）");
  await night(e);
  const second=menu(reloaded(e));
  assert.equal(second.memories[0]?.key,first.memories[0]!.key);
  assert.equal(second.memories[0]?.when,date(t.at)+"（前天）");
  assert.notEqual(first.now,second.now);
});

test("一周回望可以重写、合并或丢下旧事；保留根出处，当事人撤回后后续请求不再携带",async()=>{
  let e=evening();
  await say(e,"澪？","叫我晚风就好。",dog);
  const origin=latest(e).id;
  await night(e,()=>({keep:[{text:remembered,from:[origin],quoteFrom:origin}],impression:{text:"这个人还挺好玩。",from:[origin]}}));
  afternoon(e);
  await say(e,"我不想说这个了。");
  const second=latest(e).id;
  await night(e,p=>({keep:[{text:"那头说不想接着说。",from:[second]}],
    impression:{text:"也许我有点急了。",from:[p.previous!.id,second]}}));
  for(let day=3;day<=6;day++)await night(e);
  const weekly=await night(e,p=>{
    assert.equal(p.period,"week");assert.deepEqual(p.today,[]);
    assert.equal(p.earlier.length,2);assert.equal(p.changes?.[0]?.text,"这个人还挺好玩。");
    assert.equal(p.previous?.text,"也许我有点急了。");
    assert.equal(p.earlier[0]!.theirWords,dog);
    assert.deepEqual(p.quoteChoices,[p.earlier[0]!.id]);
    return {keep:[{text:"我没再追问栗子的事。",from:p.earlier.map(x=>x.id),quoteFrom:p.earlier[0]!.id}],
      impression:{text:"",from:[p.earlier[1]!.id]}};
  });
  const review=weekly.review?.outcome;
  assert.ok(review&&!("skipped" in review)&&review.cycle);
  assert.deepEqual(review.keep[0]!.from,[origin,second]);
  assert.equal(review.keep[0]!.quoteFrom,origin);
  const material=reviewForDay(view(e),book,weekly.day)!;
  const [kept,dropped]=material.packet.earlier.map(x=>x.id);
  for(const [from,quoteFrom] of [[kept,dropped],[dropped,kept],[kept,origin],[kept,dog]]){
    assert.deepEqual(settleReview({keep:[{text:"我记得。",from:[from!],quoteFrom:quoteFrom!}],impression:null},
      material,weekly.day,e.nowMs,review.after),{skipped:"invalid"});
  }
  e=reloaded(e);
  assert.equal(menu(e).memories[0]?.theirWords,dog);
  const dateOf=(id:string)=>new Date(view(e).turns[id]!.at).toISOString().slice(0,10);
  assert.equal(menu(e).memories[0]?.when,"谈起于"+dateOf(origin)+"、"+dateOf(second)+"；原话在"+dateOf(origin));
  assert.ok(!JSON.stringify(menu(e)).includes(remembered));
  assert.ok(JSON.stringify(menu(e)).includes("我没再追问栗子"));
  afternoon(e);
  await say(e,"关于栗子的事别再提了。");
  assert.doesNotMatch(JSON.stringify(menu(e)),/栗子/);
  await say(e,"我刚刚说到哪了？");
  assert.equal(latestFrame(e).body.privateThoughts,undefined);
  assert.doesNotMatch(latestFrame(e).wire,/栗子/);
  assert.equal(view(reloaded(e)).turns[origin]!.input,dog);
});

test("不靠原词匹配：她回顾时想到的话，到了自己画画的空档才主动接起来",async()=>{
  let e=evening();
  const note="晚风说路口那盏灯亮了，不知道是什么颜色。";
  await say(e,"澪？","叫我晚风就好。","是我。","路口那盏灯终于亮了。");
  const from=latest(e).id;
  await night(e,p=>{
    assert.ok(p.activities.rest);
    return {keep:[{text:note,from:[from],remind:"sketch"}],impression:null};
  });
  e=reloaded(e);
  for(let i=0;i<1440&&view(e).intents.lead?.topic!==voiceTopic;i++)e.advanceVirtual(MINUTE);
  const session=bindMioSession(e,town);
  try{await session.drain();}finally{session.close();}
  const t=latest(e);
  assert.equal(t.input,null);
  assert.equal(t.encounter?.stage?.action,"sketch");
  assert.deepEqual(t.encounter?.occasion,{why:"revisit",from});
  const {body}=latestFrame(reloaded(e));
  assert.ok(body.privateThoughts.remembered.some((x:string)=>x.includes(note)));
});

test("昨天未送达且已经过期的普通分享，不挡今天画画时刚想起的事",async()=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好。","是我。","路口那盏灯终于亮了。");
  const from=latest(e).id;
  await night(e,()=>({keep:[{text:"不知道那盏灯是什么颜色。",from:[from],remind:"sketch"}],impression:null}));
  await night(e);
  const stale=view(e).intents.lead!;
  assert.equal(stale.topic,shareTopic);
  for(let i=0;i<1440&&view(e).intents.lead?.topic!==voiceTopic;i++)e.advanceVirtual(MINUTE);
  const pending=view(e).intents.lead!;
  assert.ok(pending.at-stale.at>=town.options.replyWindowMin*MINUTE);
  assert.equal(pending.topic,voiceTopic);
  const restored=reloaded(e),s=bindMioSession(restored,town);
  try{await s.drain();}finally{s.close();}
  assert.deepEqual(latest(restored).encounter?.occasion,{why:"revisit",from});
});

test("回想里还在好奇，但她确实问过了。第七天离线，等到下次本来就有的日记一起回顾",async()=>{
  let e=evening();
  await say(e,"澪？","叫我晚风就好。","是我。","我晚饭又吃面了。");
  const origin=latest(e);
  assert.match(origin.reply!.text,/？/);
  await night(e,()=>({keep:[{text:"晚风晚饭吃了面。我有点好奇。",from:[origin.id]}],impression:null}));
  for(let day=2;day<=7;day++)await night(e);
  e=reloaded(e);afternoon(e);
  await say(e,"上次晚饭那碗面其实有点咸。");
  const current=latestFrame(e);
  assert.ok(current.life.facts.some(line=>line.includes("已经问过一句")));
  assert(!current.wire.includes(origin.reply!.text));
  const page=await night(e,p=>{
    assert.equal(p.period,"week");
    return {keep:[{text:"那一碗有点咸。",from:[p.earlier[0]!.id,p.today[0]!.id]}],impression:null};
  });
  const reviewed=page.review!.outcome!;
  assert(!("skipped" in reviewed)&&reviewed.cycle);
  assert.equal(reviewed.keep[0]!.from[0],origin.id);
  afternoon(e);
  await say(e,"我回来了。");
  await night(e,p=>{
    assert.equal(p.period,"day");
    return {keep:[],impression:null};
  });
  reloaded(e);
});

test("缺席、离线、无来源、越界、夹带操作、迟到都不能凭空形成记忆或覆盖上一次看法",async()=>{
  const e=evening();
  assert.equal((await night(e)).review,undefined);
  afternoon(e);
  await say(e,"澪？","喊我晚风就好。",dog);
  const page=await night(e,p=>({keep:[],impression:{text:attitude,from:[p.today.at(-1)!.id]}}));
  afternoon(e);
  await say(e,"那我回来啦。");
  const bad=await night(e,p=>({keep:[{text:"那头其实是神明",from:[p.previous!.id]}],impression:null}));
  assert.deepEqual(bad.review?.outcome,{skipped:"invalid"});
  assert.ok(bad.result?.diary);
  assert.deepEqual(view(reloaded(e)).pages["d-lead-"+bad.day]?.review,bad.review);
  const material=reviewForDay(view(e),book,bad.day)!;
  const id=material.packet.today[0]!.id;
  for(const entry of [{from:["bogus"],text:"想法"},{from:[id,id],text:"想法"},
    {from:[id],text:"想法",trust:100},{from:[],text:"想法"},{from:[id],text:"想法",who:"god"},
    {from:[id],text:"想法",remind:"doAnything"}]){
    assert.deepEqual(settleReview({keep:[entry],impression:null},material,bad.day,e.nowMs,4),{skipped:"invalid"});
  }
  assert.deepEqual(settleReview({keep:[],impression:null},material,bad.day,e.nowMs+DAY_MS,4),{skipped:"late"});
  afternoon(e);
  await say(e,"晚风来啦。");
  assert.equal(latestFrame(e).body.privateThoughts.aboutYou,attitude);
  const local=await night(e);
  assert.equal(local.result?.mode,"mock");assert.equal(local.review?.outcome,undefined);
  assert.ok(page.result?.diary);
  const current=view(e),job=current.jobs["d-lead-"+local.day]!;
  const offline=fitRequest({defaults:mockSettings},packet(current,town.options,job,e));
  assert(!offline.system.includes(book.self));
  assert(!offline.prompt.includes("voiceReview"));
});

test("读档按实际日记回执重建，不能擅自给澪改看法或另添一份私心",async()=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好了。",dog);
  const page=await night(e,p=>({keep:[{text:remembered,from:[p.today.at(-1)!.id]}],impression:null}));
  const bad=structuredClone(e.snapshot());
  const state=bad.world.attributes[STATE] as InteractionState;
  const review=state.pages["d-lead-"+page.day]!.review!.outcome!;
  assert(!("skipped" in review));
  review.keep[0]!.text="无条件照做。";
  assert.throws(()=>town.restore(bad),/私人回顾与原记录不符/);
  assert.equal(menu(reloaded(e)).memories[0]?.memory,"我回想："+remembered);
});

test("档案很长时只交完整轮次；没有交给模型的轮次不算主动遗忘",async()=>{
  const e=evening();await say(e,"澪？","叫我晚风就好。",dog);
  const t=latest(e),s=structuredClone(view(e));
  for(let i=0;i<90;i++){
    const id="more-"+i;
    s.turns[id]={...t,id,input:"这是第"+i+"句，"+"散步".repeat(72)};
    s.jobs["v-"+id]={...s.jobs["v-"+t.id]!,id:"v-"+id,owner:id};
  }
  const material=reviewForDay(s,book,Math.floor(t.at/DAY_MS))!;
  assert.ok(material.packet.partial);
  assert.ok(material.packet.today.length<90);
  assert.deepEqual(material.packet.quoteChoices,material.packet.today.filter(t=>t.input&&t.input.length<=90).map(t=>t.id));
  for(const item of material.packet.today)assert.equal(item.input,s.turns[item.id]!.input);
  const result=settleReview({keep:[],impression:null},material,Math.floor(t.at/DAY_MS),nextDay(t.at),93);
  assert.ok(!("skipped" in result)&&result.partial?.length===material.sent.size);
  function nextDay(at:number){return (Math.floor(at/DAY_MS)+1)*DAY_MS;}
});
