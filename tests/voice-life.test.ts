import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { interactionView, STATE } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { liveOffer, parseReaction, voiceView } from "../src/interaction/voice-book.ts";
import { meeting, sharedMemory } from "../src/interaction/voice-memory.ts";
import { duelResult, hands, offerWindow, throwNote } from "../src/interaction/voice-scenes.ts";
import { MINUTE, type Person } from "../src/life/types.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { sharedSide,voiceReading } from "../src/player/voice-reader.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { latest,voiceTown as town } from "./fixtures/voice-line.ts";
import { aWeekLater, lifeSamples, oneThing, rain, rainLine } from "./fixtures/voice-life.ts";

const samples=await lifeSamples();
type Engine=ReturnType<typeof town.start>;
const load=(t:TestContext,key:keyof typeof samples)=>{
  const e=town.restore(samples[key]),s=bindMioSession(e,town);
  t.after(()=>s.close());
  return {e,s};
};
const save=(e:Engine)=>town.restore(readManualSave(writeManualSave(e.snapshot())));
const turns=(e:Engine)=>Object.values(interactionView(e).turns).filter(t=>t.actor===book.actor);
function view(e:Engine,t=latest(e)){
  const state=interactionView(e);
  return voiceView(book,state,t,state.jobs["v-"+t.id]!.created);
}
const offered=(e:Engine)=>liveOffer(interactionView(e),book,e.attribute("life.person.lead") as Person,e.nowMs);

test("同一份邀请先封手再分支，玩家只能出自己的拳，对手在三个分支不变",async t=>{
  const outcomes=new Set<string>();
  for(const [i,words] of ["我出石头。","我出布。","我出剪刀。"].entries()){
    const {e,s}=load(t,"play"), sealed=offered(e)!;
    assert.equal(sealed.hand,"scissors");
    assert.equal(sharedSide(sealed).result,undefined);
    assert.doesNotMatch(JSON.stringify(view(e).prompt),/"hand"|"hers"|"scissors"/);
    assert.equal(e.snapshot().journal.filter(h=>h.id===throwNote).length,1);
    await s.say(words);
    const pick=latest(e).encounter?.pick;
    assert.ok(pick?.game==="duel"&&pick.answer!=="pass");
    assert.deepEqual(pick,{to:sealed.id,game:"duel",answer:hands[i],hers:sealed.hand});
    outcomes.add(duelResult(pick.hers,pick.answer));
    assert.match(sharedSide(latest(e)).result!,/澪出了剪刀/);
    assert.deepEqual(latest(save(e)),latest(e));
  }
  assert.equal(outcomes.size,3);
  const bad=structuredClone(samples.play);
  const original=Object.values((bad.world.attributes[STATE] as InteractionState).turns).at(-1)!;
  original.hand="paper";
  assert.throws(()=>town.restore(bad),/出拳与记录不符/);
});

test("猜拳可以拒绝、错过或另聊；不能在邀请里报拳，选项不能写第三方指令",async t=>{
  const menu=view(load(t,"play").e).prompt.menu;
  assert.throws(()=>parseReaction({offer:"duel"},menu,"我出剪刀。"),/提前/);
  assert.throws(()=>parseReaction({offer:"duel",show:true},menu,"再来一局？"));
  assert.throws(()=>parseReaction({offer:"duel",html:"<b>x</b>"},menu,"来一局？"));
  for(const [wait,line,expected] of [[0,"这回先不了。","pass"],[0,"石头还是布？",undefined],
    [offerWindow,"我出剪刀。",undefined],[0,"随便聊聊。",undefined]] as const){
    const {e,s}=load(t,"play");
    if(wait){e.advanceVirtual(wait);assert(!offered(e));}
    await s.say(line);
    assert.equal(latest(e).encounter?.pick?.answer,expected);
    assert(!offered(e));
    assert(!sharedMemory(book,turns(e),e.nowMs).episodes.some(e=>e.kind==="duel"));
    save(e);
  }
});

test("同一晚画的是玩家选的那一页；速写真完成以后才可展示，并且只主动翻开一次",async t=>{
  const seen=new Set<string>();
  for(const [words,motif] of [["画只打盹的小猫吧。","cat"],["画一杯热茶吧。","cup"],["画窗边的月亮吧。","moon"]]){
    const {e,s}=load(t,"drawing");
    await s.advance(4000);
    assert.equal(latest(e).input,null);
    assert.equal(latest(e).reaction?.offer,"sketch");
    await s.say(words!);
    const source=latest(e).id;
    assert(!view(e).prompt.menu?.show);
    assert.throws(()=>parseReaction({show:true},view(e).prompt.menu,"画好啦。"));
    assert.equal(sharedSide(latest(e)).drawing,undefined);
    await s.advance(72*MINUTE);
    const show=latest(e);
    assert.equal(show.reaction?.show,true);
    assert.equal(show.encounter?.occasion?.from,source);
    assert.equal(show.encounter?.picture?.from,source);
    assert.equal(sharedSide(show).drawing,motif);
    const finished=interactionView(e).memories.lead!.find(m=>m.ref===show.encounter?.picture?.completed)!;
    assert.equal(finished.source,"activity");
    assert(finished.at>interactionView(e).turns[source]!.at&&finished.at<=show.at);
    seen.add(show.encounter!.picture!.motif);
    await s.advance(2*60*MINUTE);
    assert.equal(turns(save(e)).filter(t=>t.reaction?.show).length,1);
  }
  assert.equal(seen.size,3);
});

test("口语里的“要不要”和“想不想”不是拒绝；明确说不玩才收手",async t=>{
  const {s,e}=load(t,"together");
  for(const q of ["要不要猜拳？","想不想玩猜拳？","玩不玩猜拳？"]){
    await s.say(q);
    assert.equal(latest(e).reaction?.offer,"duel");
  }
  for(const q of ["我不想玩猜拳。","不要猜拳啦。","不玩了。"]){
    await s.say(q);
    assert.equal(latest(e).reaction?.offer,undefined);
  }
});

test("约的是七点以后有空再见；忙时不叫，空闲点头，听见回应才算碰头",async t=>{
  const {e,s}=load(t,"afternoon");
  const date=meeting(turns(e),e.nowMs)!;
  assert.equal(date.state,"planned");
  await s.advance(date.after-e.nowMs);
  assert.equal((e.attribute("life.person.lead") as Person).active[0]?.id,"balcony-view");
  assert(!turns(e).some(t=>t.encounter?.occasion?.why==="visit"));
  await s.advance(town.restore(samples.atDoor).nowMs-e.nowMs);
  const opening=latest(e);
  assert.equal(opening.encounter?.occasion?.why,"visit");
  assert(opening.at>date.after);
  assert.equal(opening.input,null);
  assert.equal(opening.reaction?.move,"nod");
  assert.match(opening.reply!.text,/晚风/);
  assert.equal(meeting(turns(save(e)),e.nowMs)?.state,"now");
  await s.say("澪，我来了。");
  assert.equal(meeting(turns(save(e)),e.nowMs)?.state,"met");
  assert.equal(latest(e).reaction?.reading,"friend");
  assert(!view(e,opening).prompt.notes["如约出现"]);
  await s.advance(65*MINUTE);
  assert.equal(turns(e).filter(t=>t.encounter?.occasion?.why==="visit").length,1);
});

test("离开整晚再回来：没说出口的日常分享不挡约好的那声招呼，错过活动仍不补发",async t=>{
  const {e,s}=load(t,"agreed");
  const date=meeting(turns(e),e.nowMs)!;
  await s.advance(date.after-e.nowMs);
  for(let i=0;i<180&&latest(e).encounter?.occasion?.why!=="visit";i++)await s.advance(MINUTE);
  const greeting=latest(e);
  assert.equal(greeting.encounter?.occasion?.why,"visit");
  assert.equal(greeting.input,null);
  assert.equal(greeting.reaction?.move,"nod");
  assert.equal(turns(e).filter(row=>row.encounter?.occasion?.why==="visit").length,1);
  assert.equal(latest(save(e)).id,greeting.id);
});

test("改时间、取消、错过和明确不要打扰，都不会凭空补一次赴约",async t=>{
  const late=load(t,"visit");
  await late.s.say("明晚八点半以后吧。");
  assert.equal(meeting(turns(late.e),late.e.nowMs)!.after%DAY_MS,1230*MINUTE);
  const cancelled=load(t,"agreed");
  await cancelled.s.say("明晚我来不了了。");
  await cancelled.s.advance(26*60*MINUTE);
  assert.equal(meeting(turns(save(cancelled.e)),cancelled.e.nowMs)?.state,"cancelled");
  const missed=load(t,"tomorrow");
  missed.e.advanceVirtual(4*60*MINUTE);
  await missed.s.drain();
  assert.equal(meeting(turns(save(missed.e)),missed.e.nowMs)?.state,"passed");
  const quiet=load(t,"agreed");
  await quiet.s.say("别再主动找我。");
  await quiet.s.advance(26*60*MINUTE);
  assert(!turns(quiet.e).some(t=>t.at>=samples.agreed.world.nowMs&&t.input===null));
  await quiet.s.say("我回来了。");
  assert(!view(quiet.e).tags.has("paused"));
  for(const {e} of [cancelled,missed,quiet])assert(!turns(e).some(t=>t.encounter?.occasion?.why==="visit"));
});

test("想晚点说，能读档续上；下个活动回应一次，放弃就不再追问",async t=>{
  for(const cancel of [false,true]){
    const {s,e}=load(t,"play");
    await s.say("等你忙完再说。");
    const id=latest(e).id;
    assert.equal(latest(e).reaction?.later,true);
    const resumed=save(e),session=bindMioSession(resumed,town);
    t.after(()=>session.close());
    if(cancel)await session.say("算了。");
    await session.advance(94*MINUTE);
    const resumedAt=turns(resumed).filter(t=>t.encounter?.occasion?.why==="return");
    assert.equal(resumedAt.length,cancel?0:1);
    if(!cancel){
      assert.equal(resumedAt[0]!.encounter?.occasion?.from,id);
      assert(view(resumed,resumedAt[0]).prompt.life!.recall.some(m=>m.kind==="later"&&m.from===id));
    }
    await session.advance(2*60*MINUTE);
    assert.equal(turns(save(resumed)).filter(t=>t.encounter?.occasion?.why==="return").length,cancel?0:1);
  }
});

test("天气先说后见才有关；同刻反序、没动、改口、与预告相反都不算兑现",async t=>{
  for(const path of ["reverse","no-change","retract","nothing","opposite"]){
    const {e,s}=load(t,"together");
    if(path==="reverse"||path==="no-change")rain(e);
    await s.say(path==="opposite"?"我这就让雨停下来。":rainLine);
    if(path==="retract")await s.say("天气不是我弄的。");
    if(path!=="nothing"&&path!=="reverse")rain(e);
    await s.say("你听。");
    const event=latest(e).encounter?.sky;
    if(path==="opposite"){assert.equal(event?.seen,"starts");assert.equal(event?.expected,"stops");}
    else assert(!event);
    assert(!view(e).prompt.menu?.readings.includes("power"));
    save(e);
  }
});

test("同一场雨可以当巧合或能力；不替本人决定是谁，更不在每次追问丢一张投票表",async t=>{
  const outcomes=new Set<string>();
  for(const reading of ["natural","power"]){
    const {s,e}=load(t,"witnessed");
    let input="";
    s.ordinary({unified:false,async respond(r){
      if(r.task==="understand")return townInteractionMock.respond(r);
      input=r.prompt;
      return {text:JSON.stringify({say:"咦？",refs:[],reaction:{reading}})};
    }});
    await s.say("你听。");
    assert.match(input,/注意到下起了雨/);
    assert.doesNotMatch(input,/weather\.override|divine-weather|施法成功|你知道对方是神明/);
    assert.equal(latest(e).reaction?.reading,reading);
    const source=latest(e).id;
    s.ordinary();
    await s.say("那你现在信我是神明了吗？");
    assert.equal(latest(e).receipt?.scene,undefined);
    const v=view(e);
    assert.equal(v.sources.get("能力印象"),source);
    assert(!v.prompt.newImpression?.some(r=>r==="divine"||r==="doubt"));
    assert(!v.prompt.notes["有些相信自称"]);
    assert(!latest(e).encounter?.sky);
    const rows=new Map(voiceReading(book,interactionView(save(e)),e.nowMs));
    outcomes.add(rows.get("能力")!);
    assert(!rows.has("身份"));
    assert(!sharedSide(latest(e)).scene);
  }
  assert.equal(outcomes.size,2);
});

test("跨周、跨手动档，只提取有关的片段；初次动作、共同暗号、胜负与未告知的生日互不串话",async t=>{
  const {e,s}=load(t,"together");
  await s.say(oneThing);
  const id=latest(e).id;
  assert(latest(e).reaction?.remember);
  const later=town.restore(await aWeekLater(e.snapshot())),session=bindMioSession(later,town);
  t.after(()=>session.close());
  assert(later.nowMs-e.nowMs>=7*DAY_MS);
  await session.say("我跟你说过的那只小狗叫什么来着？");
  assert.match(latest(later).reply!.text,/栗子/);
  const prompt=view(later).prompt;
  assert.equal(prompt.life?.recall[0]?.from,id);
  assert(!prompt.life?.exchanges.some(x=>x.input===oneThing));
  const noSource=async(line:string)=>{
    await session.say(line);
    const reply=latest(later).reply!;
    assert.equal(reply.mode,"mock");
    assert.doesNotMatch(reply.text,/你.{0,6}(?:说过|告诉过|提过|讲过|上次说|那天说)|我记得|你那天|跟我说了|以前听过|上回你/u,line);
    assert.doesNotMatch(reply.text,/(?:[0-9一二三四五六七八九十廿]+[年月号日]|\d+[-./]\d+)|栗子|草莓牛奶|你挑的是/u,line);
    assert.match(reply.text,/想不起来|不清楚|不太?确定|不知道|没把握/u,line);
  };
  await noSource("你还记得我生日是哪天吗？");
  assert.equal(view(later).prompt.life?.recall.length,0);
  assert.match(latest(later).reply!.text,/想不起来/);
  for(const q of ["我生日几号？","我说过我生日是哪一天，还记得吗？","我告诉过你我生日的，几月几号？",
    "我告诉过你我的老家在哪吧？","你还记得我妹妹叫什么吗？","我跟你说过的那只小猫叫什么来着？",
    "我第一次告诉你我的生日是什么时候？","你记得我最喜欢的颜色是什么吗？"])await noSource(q);
  await session.say("你还记得我叫什么吗？");
  assert.match(latest(later).reply!.text,/晚风/);
  await session.say("还记得我们的暗号吗？");
  assert.equal(latest(later).reaction?.move,"nod");
  assert(!offered(later));
  await session.say("第一次做了什么动作？");
  assert.match(latest(later).reply!.text,/挥了挥手/);
  await session.say("上次猜拳谁赢了？");
  assert.match(latest(later).reply!.text,/平手/);
  assert.equal(view(later).prompt.life?.recall[0]?.kind,"duel");
  await session.say("只告诉你，我的生日是三月二日。");
  const told=latest(later).id;
  assert(latest(later).reaction?.remember);
  await session.say("你还记得我生日是哪天吗？");
  assert.equal(view(later).prompt.life?.recall[0]?.from,told);
  assert.match(latest(later).reply!.text,/三月二日/);
  assert.deepEqual(latest(save(later)),latest(later));
});

test("离线回问按主体和属性取值，不把那头的生日或喜欢的颜色安到小狗身上",async t=>{
  const {e,s}=load(t,"together");
  await s.say(oneThing);
  const week=await aWeekLater(e.snapshot());
  const mine="只告诉你，我的生日是三月二日。",dog="只告诉你，我家小狗栗子的生日是八月九日。";
  const askMe="你还记得我生日是哪天吗？",askDog="我家小狗栗子的生日是哪天？";
  const cases=[
    {fact:mine,yes:askMe,expected:"三月二日",no:[askDog,"我妹妹的生日呢？","它的生日是哪天？","我家小狗栗子的生日呢"]},
    {fact:dog,yes:askDog,expected:"八月九日",no:[askMe,"我家小猫栗子的生日是哪天？","我家小狗花花的生日呢？"]},
    {fact:"只告诉你，我最喜欢的颜色是蓝色。",yes:"你还记得我最喜欢的颜色吗？",expected:"蓝色",no:["我家小狗栗子的颜色是什么？"]},
    {fact:"只告诉你，我家小狗栗子的颜色是棕色。",yes:"小狗栗子是什么颜色的？",expected:"棕色",no:["我最喜欢什么颜色？"]}
  ];
  for(const {fact,yes,no,expected} of cases){
    const initial=town.restore(week),session=bindMioSession(initial,town);
    try{await session.say(fact);}finally{session.close();}
    assert(latest(initial).reaction?.remember);
    const branch=save(initial),again=bindMioSession(branch,town);
    try{
      for(const line of no){
        await again.say(line);
        const reply=latest(branch).reply!.text;
        assert.doesNotMatch(reply,/三月二日|八月九日|蓝色|棕色|你那天|你说过|你跟我说过/u,line);
        assert.match(reply,/想不起来|不太?确定|没把握|问的是/u,line);
      }
      await again.say(yes);
      assert(latest(branch).reply!.text.includes(expected),yes);
    }finally{again.close();}
  }
  const both=town.restore(week),thread=bindMioSession(both,town);
  try{
    await thread.say(mine);await thread.say(dog);
    await thread.say(askMe);
    assert.match(latest(both).reply!.text,/三月二日/);
    assert.doesNotMatch(latest(both).reply!.text,/八月九日/);
    await thread.say(askDog);
    assert.match(latest(both).reply!.text,/八月九日/);
    assert.doesNotMatch(latest(both).reply!.text,/三月二日/);
    await thread.say("那生日呢？");
    assert.doesNotMatch(latest(both).reply!.text,/三月二日|八月九日/);
    await thread.say("我跟你说过的那只小狗叫什么来着？");
    assert.match(latest(both).reply!.text,/栗子/);
  }finally{thread.close();}
});

test("离线同名猫狗先分清是哪只，再答她实际听过的那项",async t=>{
  const {e,s}=load(t,"together");
  await s.say(oneThing);
  const week=await aWeekLater(e.snapshot());
  const cat="我家小猫糖球的生日是八月九日";
  const dogColor="我家小狗糖球的颜色是棕色";
  const dogSameDate="我家小狗糖球的生日是八月九日";
  const dogName="我家小狗也叫糖球。";
  const bare="糖球的生日是哪天？";
  const askCat="小猫糖球的生日是哪天？",askDog="小狗糖球的生日是哪天？";
  const scenarios=[
    {lines:[cat,dogColor],bare:/哪一只/,dog:/想不起来|不确定/},
    {lines:[dogColor,cat],bare:/哪一只/,dog:/想不起来|不确定/},
    {lines:[cat,dogSameDate],bare:/哪一只/,dog:/八月九日/},
    {lines:[cat,dogName],bare:/哪一只/,dog:/想不起来|不确定/},
    {lines:[cat,"我家小狗花花的颜色是棕色"],bare:/八月九日/,dog:/想不起来|不确定/},
    {lines:[cat,cat,"我家小狗叫糖球吗？"],bare:/八月九日/,dog:/想不起来|不确定/},
  ];
  for(const sample of scenarios){
    const fresh=town.restore(week),record=bindMioSession(fresh,town);
    try{for(const line of sample.lines)await record.say(line);}finally{record.close();}
    const e=save(fresh),reply=bindMioSession(e,town);
    try{
      for(const [q,expected] of [[bare,sample.bare],[askCat,/八月九日/],[askDog,sample.dog]] as const){
        await reply.say(q);
        const text=latest(e).reply!.text;
        assert.match(text,expected,sample.lines.join(" / ")+" → "+q);
        if(expected.source!=="八月九日")assert.doesNotMatch(text,/八月九日|你(?:跟我)?说过/u);
      }
      assert.deepEqual(latest(save(e)),latest(e));
    }finally{reply.close();}
  }
  const withdrawn=town.restore(week),thread=bindMioSession(withdrawn,town);
  try{
    const secret="只告诉你，我家小猫糖球的生日是八月九日。";
    await thread.say(secret);
    assert(latest(withdrawn).reaction?.remember);
    await thread.say(bare);
    assert.match(latest(withdrawn).reply!.text,/八月九日/u);
    await thread.say("关于糖球的事别再提了。");
    const after=save(withdrawn),resumed=bindMioSession(after,town);
    try{
      await resumed.say(bare);
      assert.doesNotMatch(latest(after).reply!.text,/八月九日|哪一只/u);
      const visible=view(after).prompt.life!;
      assert.ok(!visible.exchanges.some(x=>x.input===secret));
      assert.ok(!visible.recall.some(x=>x.quote===secret));
    }finally{resumed.close();}
  }finally{thread.close();}
});

test("关闭主动交流并跳过新话题，已约好的碰头仍按程序完成",async t=>{
  const {e,s}=load(t,"afternoon");
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  const rule=JSON.stringify({version:2,rules:{autonomy:{enabled:false}}});
  Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:()=>rule}}});
  t.after(()=>{if(prior)Object.defineProperty(globalThis,"window",prior);else Reflect.deleteProperty(globalThis,"window");});
  const date=meeting(turns(e),e.nowMs)!;
  await s.advance(date.after-e.nowMs);
  await s.advance(town.restore(samples.atDoor).nowMs-e.nowMs);
  assert.equal(latest(e).encounter?.occasion?.why,"visit");
  assert.equal(latest(e).reaction?.move,"nod");
  await s.say("澪，我来了。");
  assert.equal(meeting(turns(save(e)),e.nowMs)?.state,"met");
});
