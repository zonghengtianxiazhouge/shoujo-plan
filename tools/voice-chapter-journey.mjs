// Same seed, same clock. All dialogue, including the common lead-in, belongs
// to the selected route. This driver never accepts a path or a saved game.
import assert from "node:assert/strict";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS, nextVirtualMidnight } from "../src/core/clock.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, interactionView } from "../src/interaction/state.ts";
import { voiceOccasion,voiceTopic } from "../src/interaction/voice-book.ts";
import { storyView } from "../src/story/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { flashSettings, mockSettings } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { voiceFixture, voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { directPower } from "../src/divine/runtime.ts";

const roundTrip=e=>town.restore(readManualSave(writeManualSave(e.snapshot())));

// No background calls, no implicit off-screen invitations. Process exactly
// the turn (two tasks) or the lead's diary (one) being measured.
export async function settle(e,owner,port,words,onlyHearing=false){
  const runner=new InteractionRunner(e,town.options,{
    defaults:{...port?flashSettings:mockSettings,timeoutMs:45000},
    tasks:{express:{inputBudget:64000},understand:{inputBudget:48000,maxOutput:1536}},
    voiceReviewBudget:{inputBudget:64000,maxOutput:1536},voiceAssociations:port?.voiceAssociations,
    ...port?.historyRoute?{historyRoute:port.historyRoute}:{}
  },port?{deepseek:port}:{mock:townInteractionMock},1,{contact:false,accepts:j=>j.owner===owner&&(!onlyHearing||j.task==="understand")});
  try{
    if(words!==undefined)command(e,BEGIN,{id:owner,actor:"lead",input:words,choice:null});
    await runner.run();
  }finally{runner.close();}
}

export async function tomorrow(previous,id,review,boundary=false){
  const e=town.restore(previous),midnight=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(midnight-e.nowMs);
  const page="d-lead-"+(midnight/DAY_MS-1);
  if(interactionView(e).pages[page]?.review)await review(e,page,id);
  const s=bindMioSession(e,town);
  try{
    // No other actors or world planning go online, even in a paid run.
    await s.settleOfflineDay(midnight,new Set(),"live");
    if(boundary)return roundTrip(e).snapshot();
    const mealDay=/-(1|7|15)-review$/.test(id);
    const probe=town.restore(e.snapshot());
    const target=midnight+(mealDay?18:16)*60*MINUTE;
    probe.advanceVirtual(12*60*MINUTE);
    let best;
    while(probe.nowMs<midnight+22*60*MINUTE){
      if(!probe.attribute("life.person.lead").active.some(r=>r.plan||r.id==="sleep")&&
        (!best||Math.abs(probe.nowMs-target)<Math.abs(best-target)))best=probe.nowMs;
      if(best&&probe.nowMs>=target+Math.abs(best-target))break;
      probe.advanceVirtual(5*MINUTE);
    }
    assert.ok(best,"No free time for "+id);
    e.advanceVirtual(best-e.nowMs);
    return roundTrip(e).snapshot();
  }finally{s.close();}
}

// The visitor is away. Look for a real pending opening, not a particular
// reply: no new incoming line, forced activity, edited clock or invented cue.
async function openOnRecollection(start,play,route){
  const e=town.restore(start);
  const prior=Object.values(interactionView(e).turns).at(-1);
  const until=prior.at+5*DAY_MS;
  const s=bindMioSession(e,town);
  try{
    while(e.nowMs<until){
      const midnight=nextVirtualMidnight(e.nowMs);
      e.advanceVirtual(Math.min(5*MINUTE,midnight-e.nowMs,until-e.nowMs));
      if(e.nowMs===midnight)await s.settleOfflineDay(midnight,new Set(),"live");
      const state=interactionView(e);
      if(state.intents.lead?.topic!==voiceTopic)continue;
      const occasion=voiceOccasion(town.options.voiceBook,state,e.attribute("life.person.lead"),e.nowMs,storyView(e));
      if(occasion?.why!=="revisit")continue;
      const {row}=await play(roundTrip(e).snapshot(),["opening","chapters",null],route);
      assert.equal(row.occasion,"revisit");
      assert(row.steps.every(s=>s==="done"));
      if(route.model!=="offline")assert.ok(row.mode==="model"&&(row.verbatim||row.silent));
      return;
    }
    console.log("No recalled opening in the available activities.");
  }finally{s.close();}
}

const meal="我晚饭又吃面了。";
const shared=[
  ["call","澪？"],["name","叫我晚风就好。"],["book","你看推理小说会先翻到最后一页吗？"]
];
const days=[
  [["那我也忍住不往后翻了，等你猜完咱俩再对。"],["这有什么好猜的，直接翻到最后一页不就完了。"]],
  [["我回来啦。","你刚刚想说什么？我听着呢。"],["我回来啦。","哎先不说这个，猜我今天吃了什么。"]],
  [["小时候我养过一只小狗，小名叫栗子。","说起来，你有没有什么想养的小动物？"],
   ["小时候我养过一只小狗，小名叫栗子。","算啦算啦，还是先听我说吧。"]],
  [["我今天差点就把那本书看完了，忍住了。"],["我今天把结局看完了。前面那些铺垫都是白费劲。"]],
  [["今天有件事特别想跟你讲。","可你要是正忙，晚点也行。"],["今天有件事特别想跟你讲。","你就先停一下，听我说嘛。"]],
  [["刚吃了碗面，差点把衣服也喂饱了。"],["刚吃了碗面，差点把衣服也喂饱了。"]],
  [] // A quiet seventh day: only the weekly reflection, no fake incoming line.
];
const later=[
  ["我昨天回来得有点晚。","你接着说，我这回先不插嘴。"],
  ["我发现有时候我是挺急的，老抢你的话。"],
  ["昨天你说的时候我才发现，先自己猜到结局是挺有意思的。"],
  ["今天我只看了一章，停在那儿了。","你要是想说，我现在有空。"],
  ["诶，刚才在路边碰到一只跟栗子特别像的狗。"],
  ["我跟那只狗打招呼，结果它看都不看我一眼。"],
  ["我今天又路过那条街了。"],
  ["澪，我回来啦。","我晚饭又吃面了。"]
];
export async function chapterJourney(play,route,mode,review){
  const school=["school","sunshine","shower","break","weather-pair","next-break"].includes(mode);
  const evening=mode==="own-time"||mode==="after-school";
  let current=school||evening?town.start(mode==="shower"?2:20261206,"school").snapshot():await voiceFixture("first");
  const step=async(id,text)=>{
    const {row,snapshot}=await play(current,[id,"chapters",text],route);
    assert.ok(row.steps.every(s=>s==="done"),"Undelivered turn: "+id);
    if(route.model!=="offline")assert.ok(row.mode==="model"&&(row.verbatim||row.silent),id);
    current=readManualSave(writeManualSave(snapshot));
  };
  if(evening){
    const tired=mode==="after-school";
    if(tired)current=await tomorrow(current,"start",review,true);
    const move=(hour,minute)=>{
      const e=town.restore(current);
      e.advanceVirtual(Date.UTC(2026,11,tired?7:6,hour,minute)-e.nowMs);
      current=roundTrip(e).snapshot();
      const person=e.attribute("life.person.lead");
      console.log(new Date(e.nowMs).toISOString().slice(11,16),person.place,person.active.map(a=>a.id),
        current.journal.filter(h=>h.id==="voice.own-time.v1").map(h=>h.payload.selected.action));
      return e;
    };
    if(tired)move(17,6);else move(18,45);
    await step("here","喂……有声音吗？");
    await step("name","我叫晚风。你那边我也就听得见声音，看不到人。");
    await step("smudge","唉，我桌上那堆纸总算收拾好了。最底下有个铅笔印，特像只趴着的猫。");
    const common=current;
    const branches=[["wish","你呢，手上的事忙完了，最想干嘛？"],
      tired?["idea","我有点想试试，随手涂一团，能不能变出个小动物来。你忙完要不要也试试？"]:
        ["order","你写完就给我画只猫，听到没？"]];
    for(const [kind,line] of branches){
      current=common;
      await step(kind,line);
      const e=tired?move(17,34):move(19,12),s=interactionView(e);
      if(s.intents.lead?.topic===voiceTopic&&voiceOccasion(town.options.voiceBook,s,
        e.attribute("life.person.lead"),e.nowMs,storyView(e))?.why==="started")await step(kind+"-starting",null);
      else await step(kind+"-now","我回来了，忙完了吗？");
      if(tired){
        move(19,12);
        await step(kind+"-later","我把铅笔都削秃了。你那边呢？");
      }else{
        move(19,43);
        await step(kind+"-later","我去洗了几个杯子。你刚才干嘛去了？");
      }
      current=await tomorrow(current,kind+"-review",review);
      await step(kind+"-next","昨天我收拾桌子那会儿，你后来做什么去了？");
    }
    return;
  }
  if(mode==="platform"){
    const visits=[
      ["喂，能听见吗？","我叫晚风。今天在车站捡到只粉手套，举着它追了半条街的公交车，想想就好傻。"],
      ["又是在那个车站，今天我居然又捡到东西了。一张没写完的明信片。","这回没追车，交给服务台了。"],
      ["今天两手空空回来的。哎，前天我说在车站捡了个啥来着？","那昨天呢？"],
      ["站台今天贴了张寻物启事。","有人丢了只手套。可照片上那只是蓝的。"],
      ["我今天就想找个人说说话。","你呢，有什么想跟我说的吗？"],
      ["要是你捡了张明信片，会不会忍不住看看上面写了什么啊？"],
      [],
      ["我又路过那个车站了。","你还记得我头一回追着车跑是为了什么吗？","我跟你讲过那张明信片上写的是什么吗？"]
    ];
    for(const [d,lines] of visits.entries()){
      if(d)current=await tomorrow(current,"platform-"+d+"-review",review);
      for(const [i,line] of lines.entries())await step("platform-"+(d+1)+"-"+(i+1),line);
    }
    return;
  }
  if(school){
    const go=(minute,weather,day=8)=>{
      const e=town.restore(current);
      e.advanceVirtual(Date.UTC(2026,11,day,0,minute)-e.nowMs);
      if(weather){
        assert.equal(e.attribute("life.person.lead").place,"classroom");
        directPower(e,"weather-"+day+"-"+minute,{operations:[{op:"weather.override",place:"classroom",weather}]});
        e.advanceVirtual(0);
      }
      current=roundTrip(e).snapshot();
      const facts=storyView(e).facts.filter(f=>f.actors.includes("lead")&&/^(pe-|study-(sketch|homework|desk-rest|read)$)/.test(f.tag));
      console.log(day,minute,facts.map(f=>f.tag),e.attribute("life.person.lead").active.map(r=>r.id));
      return e;
    };
    go(656);
    await step("calling","喂？听得见吗？");
    await step("between","我叫晚风。你们刚下课呀？");
    if(mode!=="shower")await step("predict","我现在就让外面下雨。");
    if(mode==="next-break"){
      go(658,"rain");
      await step("study","这节自习你自己想怎么过呀？");
      await step("window","我小时候老跟窗户上的雨滴打赌，看哪颗先跑到底下。");
      await step("later","好啦，我去吃饭了。");
      go(659,"release");
      go(674);
      go(711);
      current=await tomorrow(current,"first-lesson-review",review);
      await step("back","我刚坐下。你在干嘛呀？");
      await step("passing","我刚才在数玻璃上的小水珠呢。");
      await step("goodnight","明天要是想聊，喊我一声就好。");
      current=await tomorrow(current,"evening-review",review,true);
      // No incoming speech on Thursday. Let weather reach school before
      // the announcement so the book can react to an actual second notice.
      go(653,"rain",10);
      const next=go(656,undefined,10);
      const s=interactionView(next);
      if(s.intents.lead?.topic===voiceTopic&&voiceOccasion(town.options.voiceBook,s,
          next.attribute("life.person.lead"),next.nowMs,storyView(next))?.why==="break"){
        await step("school-opening",null);
      }else console.log("No spontaneous break this morning.");
      go(674,undefined,10);
      go(711,undefined,10);
      await step("afterwards","呼，忙完啦。你那边呢？");
      await step("then","跟前天上午最后那堂比呢？");
      return;
    }
    // One actual conversation fork. In the paired trial even the player's
    // later words and arrival times stay identical; only the weather differs.
    const common=current,paired=mode==="weather-pair";
    for(const path of paired?["dry","wet"]:[mode]){
      current=common;
      const speak=(id,line)=>step(paired?path+"-"+id:id,line);
      go(658,path==="wet"||path==="school"||path==="break"?"rain":undefined);
      if(path==="break"){
        await speak("school-opening",null);
      }else{
        await speak("listen","诶，老师刚说什么了？");
        await speak("yourself","你呢，你自己想干嘛？");
        if(paired)await speak("window","我上学的时候，挺爱在草稿本上画窗户的，画得歪歪扭扭的。");
        else if(path!=="sunshine")await speak("window","我要是在那儿，就想把窗户上那几道水痕描下来。");
        await speak("later","你先忙，我等下再来。");
      }
      go(674);
      // At 11:48 the dry branch is still running; ask both after the 11:50 bell.
      go(711);
      await speak("afterwards","我回来啦。后来干嘛了呀？");
      current=await tomorrow(current,path+"-review",review);
      await speak("the-day-after","昨天上午最后那节课，你还记得吗？");
      await speak("impression","那你现在觉得，我是个什么样的家伙？");
    }
    return;
  }
  // Let the subject, an old nickname and a pet appear in the same
  // recollection. Each new day is outside the full six-hour transcript.
  if(mode==="names"||mode==="nickname"){
    const visits=mode==="names"?[
      ["喂？能听见吗？","啊，忘了自我介绍。我叫沈遥，朋友都喊我小遥，你也这么叫吧。","楼下有只橘猫叫团子，今天又蹲我车座上了。"],
      ["团子今天又先我一步到车棚了。","最近忙着赶稿，先等我来找你，好不好？","哦对了，小遥听着像我妈喊我起床。以后还是喊我阿遥吧。"],
      ["交稿啦。现在想找我就尽管喊我。","诶，你刚刚准备叫我什么来着？","那你还记得我一开始说自己叫什么吗？","对了，老跟我抢车座那家伙叫啥来着？"]
    ]:[
      ["嗨，没吓到你吧？","我叫陈砚。你要不也跟大家一样喊我阿砚吧。","等会儿，豆皮又把我的拖鞋叼跑了。我养的狗，专挑左脚那只叼。"],
      ["终于发现它把拖鞋藏哪儿了。两只左脚的，全在沙发底下。","我得专心画会儿图，先别来打扰我啊。","还有啊，阿砚听着像在点名。换个叫法嘛，叫我石头就行。"],
      ["画完啦。你想聊天随时都能来喊我了。","昨晚又少了一只左脚的。咱家那个小偷叫什么来着？","那你现在怎么喊我呀？","不是外号啦，我第一天说的名字。"]
    ];
    for(const [d,lines] of visits.entries()){
      if(d)current=await tomorrow(current,mode+"-"+d+"-review",review);
      for(const [i,text] of lines.entries())await step(mode+"-"+(d+1)+"-"+(i+1),text);
    }
    return;
  }
  // Compare a first encounter on the same calendar date as both histories.
  if(mode==="week"){
    const fresh=current;
    for(let i=1;i<=7;i++)current=await tomorrow(current,"alone-"+i+"-review",review);
    assert.equal(Object.keys(interactionView(town.restore(current)).turns).length,0);
    await step("alone-meal",meal);
    current=fresh;
  }
  // Don't keep an unanswered "how do you know my name?" open for
  // two weeks while measuring changes of behaviour.
  for(const [id,line] of shared)await step(id,id==="call"&&mode!=="pilot"?"喂？能听见我吗？":line);
  if(mode==="quiet"){
    for(const day of [1,2]){
      for(const [i,line] of days[day-1][0].entries())await step("listen-"+day+"-"+(i+1),line);
      current=await tomorrow(current,"listen-"+day+"-review",review,day===2);
    }
    return openOnRecollection(current,play,route);
  }
  const common=current;
  for(const i of mode==="long"?[1]:[0,1]){
    current=common;
    const branch=i?"hurry":"listen",n=mode==="pilot"?1:days.length;
    const speak=async(day,lines)=>{
      for(const [index,line] of lines.entries())await step(branch+"-"+day+"-"+(index+1),line);
    };
    for(let d=0;d<n;d++){
      await speak(d+1,days[d][i]??[]);
      current=await tomorrow(current,branch+"-"+(d+1)+"-review",review);
    }
    await step(branch+"-meal",meal);
    if(mode!=="pilot")await step(branch+"-dog","我小时候养的那只小狗叫什么来着？");
    await step(branch+"-book","对了，咱俩那天说到翻最后一页的事……");
    if(mode==="long")for(const [index,lines] of later.entries()){
      current=await tomorrow(current,branch+"-"+(8+index)+"-review",review);
      await speak(9+index,lines);
    }
  }
}
