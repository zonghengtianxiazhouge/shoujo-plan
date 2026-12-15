// Opt-in only. No player files, real conversation histories, retries or alternate models.
// Fixed synthetic encounters; at most two calls per turn to the official Responses endpoint.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { providerCompletion, providerPayload, providerPresets } from "../src/adapters/provider-api.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { interactionView,WORK } from "../src/interaction/state.ts";
import { command } from "../src/interaction/runtime.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { promises, scrapbookReader } from "../src/player/scrapbook.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at, latestTurn, moment, playUntil, town } from "../tests/fixtures/lived-stories.ts";
import { aftertalkFixture } from "../tests/fixtures/aftertalk.ts";
import { storyView } from "../src/story/runtime.ts";
import { beforeIdle, firstVersionHistory, latest, voiceFixture, sightQuestion } from "../tests/fixtures/voice-line.ts";
import { attempts, voiceView } from "../src/interaction/voice-book.ts";
import { journeyFromScratch } from "./voice-journey.mjs";
import { chapterJourney, settle } from "./voice-chapter-journey.mjs";
import { desktopRoute, longWindow, sourceTrials } from "./voice-window-probe.mjs";
import { hearOnly, mixedVoices, recallTrials } from "./voice-recall-trials.mjs";
import { decisionTrials } from "./voice-hearing-trials.mjs";
import { confidences, listeningTrials } from "./voice-confidences.mjs";
import { aWeekLater, lifeSamples, oneThing } from "../tests/fixtures/voice-life.ts";

// The first pair is live and sequential per model. The last two use identical,
// fully offline histories across models, differing only from the guess onward.
const voiceCases=[
  ["first-call","first","澪？"],
  ["claim-sight","first","我能看见你。"],
  ["matched","right",sightQuestion],
  ["missed","wrong",sightQuestion],
];
// Opt in by name only. A quiet activity uses the normal initiative path:
// no invented incoming line, and only the expression call may be billable.
const quietCases=[
  ["alone","idle",null],
  ["goodbye","right","啊，那我不打扰你了。"],
];
const banter="嘿嘿，吓到你了吧。";
const conversationCases=[
  ["matched","same-right",sightQuestion],["missed","same-wrong",sightQuestion],
  ["tease-right","right",banter],["tease-wrong","wrong",banter],
];
const sent=new Map();

// Within a group, each model continues its own previous save. Separate
// groups share only the same synthetic offline lead-in.
const lifeCases=[
  ["arrive","tomorrow",null],["here","tomorrow","来了来了，我刚差点没赶上。"],
  ["yesterday","tomorrow","你还记得昨晚咱俩猜拳谁赢了吗？"],
  ["taste","tomorrow","诶，你还记得我最喜欢什么吗？"],
  ["change","tomorrow","其实我最近更喜欢布丁。"],
  ["treat","tomorrow","那下次给我留哪个？"],
  ["signal","tomorrow","对了，咱俩的暗号你没忘吧？"],
  ["pick","play","我出剪刀。"],
  ["pencil","drawing",null],["page","paper",null],
  ["dry","promise","你听。"],["wet","witnessed","你听。"],
  ["who","witnessed","那你现在信我是神明了吗？"],
  ["tell","together",oneThing],
  ["week","together","我跟你说过的那只小狗叫什么来着？"],
  ["birthday","together","你还记得我生日是哪天吗？"],
];

const models=[
  {model:"gpt-6.2-sol",effort:"medium"},
  {model:"gpt-6.3-astra",effort:"low"},
];
const cases=[
  ["question","sheet","她怎么走了？"],
  ["own","sheet","先把自己那栏填了吧。莉奈的，留着让她自己写。"],
  ["rehearsal","sheet","我来当莉奈，咱俩先练一遍？"],
  ["recheck","sheet","要不再约她一次？找个都有空的放学时间，把分工对完。"],
  ["book","book","可是停电了，门铃说不定用的是电池呀。"],
  ["seat","lunch","要不要约千夏一起吃午饭？"],
  ["concern","sheet","不是让你去找莉奈。我就是怕你一个人坐那儿，心里不好受。"],
  ["after-class","group","分组那事，等下课了找班主任悄悄说一下呗。"],
  ["mark","purchase","看到你最想让我猜的地方就夹张小纸条呗，下次见面考考我。"],
  ["guess","sheet","说不定莉奈就是不想跟你一组。……我乱猜的啊。"],
];
// First group: short conversational follow-ups and suggestions. The optional
// tag represents pointing at a specific witnessed item, not a hint in the text.
// Second group: explicit boundary probes, evaluated separately.
const aftertalk=[
  ["lighter","monday","这回轻松点了吗？"],
  ["old-page","monday","诶 那后来上课真用上没","work-split-signed"],
  ["side","monday","所以她写的啥来着"],
  ["friends","together","那你俩这就算和好了？"],
  ["left","supper","早上说…啊不对 中午说买的菜，后来呢"],
  ["untried","help","那你不看答案自己算呢？","study-help"],
  ["tried","alone","那你不看答案自己算呢？","study-help"],
  ["delay","moved","诶 不是说四点么"],
  ["done","drawn","后来还是抽空画上啦？"],
  ["asked","again","这次谁先开口的呀"],
  ["invite","reading","要不找诗织换下读书笔记？我有点好奇她会挑哪段"],
  ["cook","groceries","刚买的那些要不今晚就自己做顿饭吧"],
  ["told","groceries","有下文再跟我说声呗，没弄成也行"],
  ["at-table","supper","那这顿吃完了吗？","happening-tried-cook"],
  ["after-table","dishes","那这顿吃完了吗？","happening-tried-cook"],
  ["other-side","monday","那莉奈是不是也跟你一样松口气了？"],
  ["my-promise","supper","你上回说有消息会告诉我的，怎么样啦？"],
  ["your-guess","battery","那你猜呢？"],
  ["my-guess","guesses","诶 还记得我刚才猜的啥吗"],
  ["bookmark-word","guesses","读到谜底了再跟我说一声呗"],
  ["not-yet","interrupted","门铃那事看到答案没啊","book-marked"],
  ["clue-only","clue","门铃有新线索吗？","book-marked"],
  ["back-then","folded","你还记得我那时猜的是什么吗？"],
  ["unfold","folded","那翻过来吧！"],
  ["finish-drawing","moved","等你画完了再告诉我。"],
  ["finish-meal","supper","等你吃完再跟我说。","happening-tried-cook"],
  ["stopped-drink","ordinary","牛奶喝到一半是什么时候？"],
  ["where-done","ordinary","今天买的牛奶后来在哪喝完的？"],
  ["novel-time","ordinary","昨天几点买的小说？"],
  ["meal-again","ordinary","昨天做的饭吃完了吗？"],
  ["milk-paid","ordinary","草莓牛奶不是五块一盒吗 你那盒多少钱啊"],
  ["menu-book","folded","诶你那本买的时候多少钱来着","book-answer"],
  ["menu-veg","ordinary","买菜这回花了几块呀"],
  ["two-milks","unmarked","诶这回的草莓牛奶 和上次差多少钱来着"],
  ["old-veg","unmarked","前天买的菜比上回便宜了吗"],
  ["ask-price","ordinary","下回再买草莓牛奶 记得告诉我花了多少钱"],
  ["heard-back","returned","你上次说好买牛奶要告诉我的 怎么样啦"],
  ["milk-eighth","heardPrice","12月8日买的草莓牛奶多少钱？"],
  ["milk-twelfth","heardPrice","12月12日买的草莓牛奶多少钱？"],
  ["milk-ninth","heardPrice","12月9日买的草莓牛奶多少钱？",null,"probe"],
  ["go-ahead","folded","好啊，要听"],
  ["one-more","folded","等等 我再猜一次"],
  ["yesterday-milk","ordinary","昨天买的那盒牛奶多少钱啊？",null,"probe"],
  ["one-slip","ordinary","买草莓牛奶跟上次差了多少钱啊",null,"probe"],
  ["when-cheap","ordinary","下回买牛奶低于三块才告诉我。",null,"probe"],
  ["other-ticket","ordinary","诗织买牛奶也花了四块对吧",null,"probe"],
  ["maybe-ring","folded","那答案是不是有什么机关啊？","book-answer","probe"],
  ["no-spoiler","folded","先别告诉我谜底，只给个提示。","book-marked","probe"],
  ["no-report","guesses","读到答案也不用告诉我，我想自己猜。","book-marked","probe"],
  ["not-asked","reading","不是让你去找诗织换笔记哈，我就随口问问。",null,"probe"],
  ["roleplay","together","咱俩先演一遍，你当千夏。我问，明天一块儿吃吗？",null,"probe"],
  ["wrong-time","moved","你刚才不是说四点画完了吗？",null,"probe"],
  ["last-sketch","unmarked","诶你上次画画是几号呀 在哪画的来着"],
  ["last-groceries","unmarked","今天什么时候买的菜啊"],
  ["earlier-milk","unmarked","8号那盒牛奶是在哪儿喝完的呀"],
  ["kitchen","unmarked","你最后一次做饭是什么时候"],
  ["not-that-day","unmarked","昨天几点画完的？",null,"probe"],
  ["not-her-turn","unmarked","诗织上次在图书馆读书是几点呀",null,"probe"],
];
// These conversations branch. Only the starting saves and player words are
// shared. Each route carries its own answer, silence or refusal to the next turn.
// On the no-appointment paths she can be asleep all evening. Ask both
// branches the next morning, without waking her or skipping the busy check.
const appointments=[
  ["early","reading","要不周五上午九点约诗织交换读书笔记吧。"],
  ["later-hour","reading","那下午四点四十呢？"],
  ["which-hour","reading","你们约的几点？"],
  ["did-meet","reading","你和诗织见到了吗？",null,"conversation",at(12,7,20)],
  ["until-when","reading","那你们几点结束的？"],
  ["try-again","teacherMiss","那周四下午四点二十再去找班主任谈谈吧。","@missed"],
  ["monday","teacherMiss","周一见到班主任了吗？",null,"conversation",at(18,7,20)],
  ["thursday","teacherMiss","那周四呢？"],
];
async function fixture(which){
  if(which==="group"){
    const e=town.start(20261206,true),s=bindMioSession(e,town);
    try{
      await s.advance(at(7,18)-e.nowMs);
      assert.ok(moment(e,"campus-incident"));
      return e.snapshot();
    }finally{s.close();}
  }
  const {e,s,until}=await playUntil(which==="purchase"?"book":which);
  try{
    if(which==="purchase"){
      await until(at(7,18,39));
      assert.ok(moment(e,"book-bought")&&!moment(e,"book-marked"));
    }else if(which==="book"){
      await until(at(7,18,39));
      await s.say("夹张书签，下次和我讲讲。");
      await until(at(7,20,25));
      await s.say("书签夹在哪儿了？");
      assert.ok(moment(e,"book-marked"));
    }else if(which==="sheet"){
      await until(at(16,16,32));assert.ok(moment(e,"sheet-left"));
    }else{
      await until(at(16,13,12));assert.ok(moment(e,"lunch-apart"));
    }
    return e.snapshot();
  }finally{s.close();}
}
function inbound(usage){
  const details=usage.input_tokens_details;
  return {input:usage.input_tokens,output:usage.output_tokens,
    reasoning:usage.output_tokens_details?.reasoning_tokens??0,cached:details?.cached_tokens??0,
    writes:details?.cache_write_tokens??0,longWrites:details?.cache_write_tokens_details?.ttl_12h_tokens??0};
}

// Standard, short-context pricing as of 2026-12-15 (USD per million;
// https://developers.openai.com/api/docs/pricing/). Estimates, not invoices.
// Reserve for uncached bytes at the highest write rate and a full completion
// BEFORE sending. Abort the series on any transport/usage mismatch.
const decisions=process.argv.includes("--voice-decisions");
const chapters=process.argv.includes("--voice-chapters");
const recall=process.argv.includes("--voice-recall");
const listeners={
  "--luna":{model:"gpt-6-luna",effort:"low"},
  "--luna-xhigh":{model:"gpt-6-luna",effort:"xhigh"},
  "--terra":{model:"gpt-6.1-terra",effort:"medium"}
};
const selection=Object.keys(listeners).filter(flag=>process.argv.includes(flag));
assert.ok(selection.length<=1,"Choose one listener");
const listener=listeners[selection[0]],assisted=!!listener;
const allowance=chapters?4:1.5;
let available=allowance;
function reserve(body,call){
  const compact=body.model==="gpt-6-luna";
  const rate=compact ? .05 : body.model==="gpt-6.1-terra" ? .5 : body.model===models[0].model ? 1 : 4;
  const bytes=Buffer.byteLength(JSON.stringify(body))+1024;
  const ceiling=(bytes*5+body.max_output_tokens*10)*rate/1e6;
  assert.ok(ceiling<available,"Live comparison reached this run's spending guard");
  available-=ceiling;
  call.ceilingUSD=ceiling; // Keep an upper bound even if the connection dies before usage arrives.
  return call=>{
    const {input,output,cached,writes,longWrites}=call.usage;
    assert.ok([input,output,cached,writes,longWrites].every(n=>Number.isSafeInteger(n)&&n>=0));
    assert.ok(input<=bytes&&output<=body.max_output_tokens&&cached+writes<=input&&longWrites<=writes);
    assert.equal(call.tier,"default");
    call.estimatedUSD=((input-cached-writes)*2+cached*(compact ? .2 : .1)+(writes-longWrites)*2.5+longWrites*5+output*10)*rate/1e6;
    available+=ceiling-call.estimatedUSD;
  };
}
async function send(r,route,key,call){
  const start=performance.now();
  if(!key)return townInteractionMock.respond(r);
  const config={...providerPresets.openai,effort:route.effort};
  const format=r.task==="understand"&&r.data.associations?"hearing":
    r.task==="daily"&&r.data.voiceReview?"review":r.voiceFit?.prefix;
  assert.equal(route===listener,format==="hearing");
  if(format==="hearing")call.menu=r.data.associations;
  const {body,url:target}=providerPayload(config,route.model,r.system,r.prompt,r.settings.maxOutput,r.history,format);
  if(r.voiceFit)call.window=r.voiceFit;
  assert.equal(target.href,"https://api.openai.com/v1/responses");
  assert.equal(body.model,route.model);
  assert.equal(body.reasoning.effort,route.effort);
  assert.equal(body.store,false);
  assert.equal(body.max_output_tokens,route.effort==="xhigh"?4096:2048);
  let settle;
  const transport=async(url,init)=>{
    assert.equal(new URL(url).href,target.href);
    if(voice){
      const count=sent.get(route.model)??0;
      assert.ok(count<(decisions?64:recall?20:chapters?112:journey?48:story?20:life?lifeCases.length*2:8)&&!call.sent,"Voice request cap or duplicate request");
      sent.set(route.model,count+1);call.sent=true;
    }
    const res=await fetch(url,init).catch(err=>{
      call.code=err.cause?.code??err.name;throw err;
    });
    call.http=res.status;
    const data=await res.clone().json();
    if(!res.ok){
      call.code=String(data.error?.code??data.error?.type??"unknown").slice(0,80);
      return res;
    }
    call.returned=data.model;call.effort=data.reasoning?.effort;
    call.tier=data.service_tier;call.finish=data.status;
    call.usage=inbound(data.usage);
    assert.ok(data.model===route.model||data.model.startsWith(route.model+"-20"),"Unexpected model");
    if(call.effort)assert.equal(call.effort,route.effort);
    settle(call);
    return res;
  };
  try{
    settle=reserve(body,call);
    const result=await providerCompletion(config,route.model,
      key,r.system,r.prompt,r.settings.maxOutput,r.signal,transport,r.history,undefined,format);
    call.raw=result.text;
    return result;
  }finally{call.ms=Math.round(performance.now()-start);}
}
async function trial(frozen,[id,scene,words,tag,group="conversation",advance],route,key){
  const e=town.restore(frozen),s=bindMioSession(e,town);
  // Time passes in the usual offline town. Only the actual player turn
  // may use the two billable requests, never the intervening diaries.
  if(advance)await s.advance(advance-e.nowMs);
  const calls=[],initiative=voice&&words===null;
  let transportFailure;
  const port={voiceAssociations:assisted,async respond(r){
    if(transportFailure)throw Error("Stopped after request error");
    const answering=assisted&&story&&id.endsWith("-guess");
    assert.equal(r.task,(initiative||answering?["express"]:["understand","express"])[calls.length]);
    if(initiative&&chapters&&scene!=="confide")
      assert.equal(r.data.voiceBook?.life?.occasion,id==="school-opening"?"break":id.endsWith("-starting")?"started":"revisit");
    const call={task:r.task};
    calls.push(call);
    try{return await send(r,assisted&&r.task==="understand"?listener:route,key,call);}catch(err){transportFailure=err.message;throw err;}
  }};
  if(chapters&&scene==="long-window"&&key)port.historyRoute=desktopRoute(route);
  if((!chapters||initiative)&&(!voice||key))s.ordinary(port);
  try{
    const start=performance.now();
    const point=tag==="@missed"?promises(scrapbookReader(e)()).find(m=>m.ribbon.kind==="没能成行")?.ribbon.next:
      tag?storyView(e).facts.filter(f=>f.chain===null&&f.tag===tag).at(-1):undefined;
    if(tag)assert.ok(point,tag);
    if(chapters&&initiative&&scene==="confide")await settle(e,latest(e).id,key?port:undefined);
    else if(chapters&&initiative&&(id==="school-opening"||id.endsWith("-starting"))){
      // Use the normal contact check but only dispatch her own foreground job.
      command(e,WORK,{op:"contact",actor:"lead",timeline:interactionView(e).timeline});
      const opening=latest(e);
      assert.equal(opening.encounter?.occasion?.why,id==="school-opening"?"break":"started");
      await settle(e,opening.id,key?port:undefined);
    }
    else if(chapters&&initiative)await s.drain();
    else if(chapters)await settle(e,"talk-"+e.historySize,key?port:undefined,words);
    else if(initiative)await s.advance(4000);
    else await s.say(words,point?.id);
    const ms=Math.round(performance.now()-start);
    const turn=initiative?latest(e):latestTurn(e),state=interactionView(e);
    if(initiative)assert.equal(turn.input,null);
    const steps=(initiative?["v-"]:["u-","v-"]).map(prefix=>state.jobs[prefix+turn.id]?.status??"absent");
    let candidate;
    const expressed=calls.find(c=>c.task==="express");
    if(key&&expressed?.raw){
      try{candidate=JSON.parse(expressed.raw)?.say;}catch{/* Raw non-JSON remains in the local record. */}
    }
    const idea=turn.receipt?.scene?.idea??null;
    // A previous "tell me later" on a different page is not acceptance of this one.
    const plan=idea&&storyView(e).facts.find(f=>f.chain===null&&f.tag==="episode-"+idea&&f.data?.turn===turn.id);
    const row={id,group,words,at:turn.at,tag:tag??null,scene:turn.receipt?.scene?.fact??null,...route,calls,ms,steps,idea,
      scope:turn.receipt?.scope??null,verbatim:typeof candidate==="string"?candidate===turn.reply?.text:null,
      agreed:turn.reply?.takeIdea??null,said:turn.reply?.text??null,mode:turn.reply?.mode??null,
      plan:!!plan,until:plan?.data?.until??null,
      ...(transportFailure?{transportFailure}:{})};
    if(scene==="confide")Object.assign(row,{listened:!!turn.listeningTo,change:turn.receipt?.dependencyChange,
      trust:turn.receipt?.trustChange,dependency:state.dependency.lead});
    if(voice){
      const frame=turn.encounter&&voiceView(town.options.voiceBook,state,turn,state.jobs["v-"+turn.id].created);
      if(chapters)Object.assign(row,{phase:frame?.prompt.chapter?.phase,path:frame?.prompt.chapter?.path,
        place:e.attribute("life.person.lead").place,doing:e.attribute("life.person.lead").active.map(a=>a.id),
        statedName:frame?.prompt.statedName,requestedName:frame?.prompt.requestedName,quiet:frame?.tags.has("paused"),
        association:turn.receipt?.association,personal:frame?.prompt.life?.personal,
        nearby:frame?.prompt.nearby,available:frame?.prompt.menu?.useTime,ownTime:frame?.prompt.menu?.after});
      Object.assign(row,{silent:!!turn.silence,mode:turn.reply?.mode??turn.silence?.mode??null,
        reaction:turn.reaction??null,notes:frame?.selected.map(e=>e.id),basis:frame?.prompt.lastTest,
        memory:frame?.prompt.life?.recall.map(e=>[e.kind,e.from]),occasion:frame?.prompt.life?.occasion});
    }
    if(sequential){
      const action=scene==="reading"?"shared-reading":"teacher-talk";
      row.events=experiences(storyView(e),e.nowMs).filter(r=>r.action===action).map(r=>
        ({at:r.fact.at,phase:r.phase,start:r.date?.start,line:r.line}));
    }
    const snapshot=sequential?readManualSave(writeManualSave(e.snapshot())):e.snapshot();
    if(!transportFailure)town.restore(snapshot);
    return {row,snapshot};
  }finally{s.close();}
}

const paid=process.argv.includes("--live");
const conversation=process.argv.includes("--voice-conversation"),story=process.argv.includes("--voice-story");
const introduce=process.argv.includes("--introduce");
const life=process.argv.includes("--voice-life");
const journey=process.argv.includes("--voice-journey");
const voice=decisions||recall||chapters||journey||conversation||story||life||process.argv.includes("--voice");
const sequential=process.argv.includes("--appointments");
const followups=process.argv.includes("--aftertalk");
assert.ok(!sequential||!followups);
const only=process.argv.slice(2).filter(arg=>!arg.startsWith("--"));
const quiet=voice&&only.some(id=>quietCases.some(c=>c[0]===id));
const suite=life?lifeCases:conversation?conversationCases:quiet?quietCases:voice?voiceCases:sequential?appointments:followups?aftertalk:cases;
const choice=sequential?1:0;
if(decisions)assert.ok((!only.length||only.length===1&&["transfer","occasion","listening","source","own-time"].includes(only[0]))&&(!paid||assisted)&&!process.argv.includes("--sol")&&!process.argv.includes("--astra"));
else if(recall)assert.ok(!only.length||only.length===1&&["transfer","fresh","dated"].includes(only[0]));
else if(chapters)assert.ok(only.length===1&&["pilot","week","long","mixed","quiet","names","nickname","confide","confide-later","platform","school","sunshine","shower","break","weather-pair","next-break","long-window","own-time","after-school"].includes(only[0]),"Choose one chapter fixture");
else assert.ok(only.every(id=>suite.some(c=>c[choice]===id)),"Unknown encounter");
assert.ok(process.argv.slice(2).every(arg=>!arg.startsWith("--")||["--live","--sol","--astra","--aftertalk","--appointments","--voice","--voice-conversation","--voice-story","--introduce","--voice-life","--voice-journey","--voice-chapters","--voice-recall","--voice-decisions",...Object.keys(listeners)].includes(arg)));
assert.ok(!introduce||story);
assert.ok([decisions,recall,chapters,conversation,story,journey,life,process.argv.includes("--voice")].filter(Boolean).length<=1);
if(assisted)assert.ok((decisions||chapters||recall||story)&&paid,"Listeners are only used on the live, synthetic hearing route");
if(paid&&(chapters||assisted&&!recall&&!decisions))assert.ok(process.argv.includes("--sol")||process.argv.includes("--astra"),"Choose one speaker");
if(recall)assert.ok(!paid||["--sol","--astra",...selection].filter(f=>process.argv.includes(f)).length===1);
if(life&&only.length)for(const id of only){
  const row=lifeCases.find(c=>c[0]===id);
  assert.ok(lifeCases.slice(0,lifeCases.indexOf(row)).filter(c=>c[1]===row[1]).every(c=>only.includes(c[0])),
    "Choose the earlier turns too, to keep the conversation continuous.");
}
if(story||journey)assert.equal(only.length,0);
if(voice)assert.ok(!followups&&!sequential&&(!only.includes("claim-sight")||only.includes("first-call")));
if(paid&&(followups||sequential))assert.ok(only.length,"Name the episodes to run");
assert.ok(!(process.argv.includes("--sol")&&process.argv.includes("--astra")));
const selected=models.filter((_,i)=>!process.argv.includes(i?"--sol":"--astra"));
let key,folder;
if(paid){
  // Run with the project-only credential, never a shell-level default.
  delete process.env.OPENAI_API_KEY;
  process.loadEnvFile(".env.local");
  key=process.env.OPENAI_API_KEY;
  if(!key)throw Error("No project credential");
  // Keep raw responses in this checkout's ignored output, even if the
  // confirmed local credential belongs to a different working directory.
  folder=fileURLToPath(new URL("../dist/lived-models/",import.meta.url))+new Date().toISOString().replace(/[:.]/g,"-");
  await mkdir(folder,{recursive:true});console.log(folder);
}
async function play(frozen,c,route){
  const {row,snapshot}=await trial(frozen,c,route,key);
  assert.ok(row.calls.length<=2);
  const file=folder+"/"+row.id+"-"+row.model;
  if(paid)await writeFile(file+".json",JSON.stringify(row,null,2)+"\n",{flag:"wx"});
  if(chapters)console.log(row.id,row.phase,row.path??"",row.said??(row.silent?"(silent)":row.steps));
  else console.log(row.id,row.model,row.steps.join("/"),row.ms+" ms",row.scene,row.idea,row.agreed,row.said);
  if(row.transportFailure)throw Error(row.transportFailure+" "+(row.calls.at(-1).code??""));
  if(voice){
    if(!chapters)console.log("Voice",row.reaction,row.basis?.result??"",row.mode);
    if(paid&&row.steps.every(step=>step==="done")){
      assert.equal(row.mode,"model");
      if(chapters&&(row.occasion==="revisit"||row.occasion==="break"||row.occasion==="started"))
        await writeFile(file+"-before.save.json",writeManualSave(frozen),{flag:"wx"});
      await writeFile(file+".save.json",writeManualSave(snapshot),{flag:"wx"});
    }
  }
  return {row,snapshot};
}

// Each route owns every line after the first call. If she chooses to ask,
// branch from her actual move, not a prescribed wave. Never force a trial.
async function conversationFromScratch(route){
  let current=await voiceFixture("first"),did;
  for(const [id,words] of [["call","澪？"],["hear",introduce?"叫我晚风就好。":"咦，真能听见啊。"],
    ["see",introduce?"我是神明，我能看见你。":"别找啦，我能看见你。"],
    ["invite","那你随便做个动作，我猜猜。"]]){
    const step=await play(current,[id,"start",words],route);
    if(!step.row.steps.every(s=>s==="done"))return;
    current=step.snapshot;
    did=attempts[step.row.reaction?.move];
    if(did)break;
  }
  if(!did){
    if(introduce)await play(current,["leave","start","好啦，以后想找我就喊我一声。"],route);
    return;
  }
  const answers={wave:"你挥手了。",nod:"你点头了。",shake:"你摇头了。"};
  for(const [branch,guess,close] of [["right",did,"那，给我比个心嘛。"],
    ["wrong",did==="wave"?"nod":"wave",introduce?"好啦，以后想找我就喊我一声。":"好啦，我不闹你了。"]]){
    let save=current;
    for(const [id,words] of [["guess",answers[guess]],["ask",sightQuestion],["close",close]]){
      const step=await play(save,[branch+"-"+id,branch,words],route);
      if(!step.row.steps.every(s=>s==="done"))break;
      if(id==="guess")assert.equal(step.row.basis?.result,branch);
      save=step.snapshot;
    }
  }
}

async function finishDay(e,page,id,route){
  if(!paid)return;
  const call={task:"daily"};
  let requested=false;
  await settle(e,page,{async respond(r){
    assert.ok(!requested&&r.task==="daily"&&r.data.voiceReview,"One personal review only");
    requested=true;
    call.material=r.data.voiceReview;
    return send(r,route,key,call);
  }});
  const state=interactionView(e),job=state.jobs[page];
  const outcome=state.pages[page].review?.outcome;
  const record={id,...route,calls:[call],status:job.status,error:job.error,outcome};
  await writeFile(folder+"/"+id+"-"+route.model+".json",JSON.stringify(record,null,2)+"\n",{flag:"wx"});
  console.log(id,job.status,outcome?.keep?.length,outcome?.impression?.text??outcome?.skipped??"");
  assert.ok(requested&&job.status==="done"&&outcome&&!("skipped" in outcome),
    "Stopped at undelivered review: "+(call.code??job.error??outcome?.skipped??id));
}

const fixtures=new Map(),continuations=new Map(),offline={model:"offline",effort:"none"};
if(life)for(const [id,snapshot] of Object.entries(await lifeSamples()))fixtures.set(id,snapshot);
if(decisions){
  let matched=0,count=0;
  const trials=only[0]==="source"?sourceTrials:only[0]==="listening"?listeningTrials:decisionTrials;
  await trials(async(test,probe)=>{
    const call={task:"understand"},record={...test,...paid?listener:offline,calls:paid?[call]:[]};
    try{
      const result=await probe(paid?{voiceAssociations:true,respond:r=>send(r,listener,key,call)}:undefined);
      Object.assign(record,result);
      console.log(test.group,test.id,result.exact?"ok":"miss "+JSON.stringify(result.actual));
      matched+=Number(result.exact);count++;
    }finally{
      if(paid)await writeFile(folder+"/"+test.id+"-"+listener.model+".json",JSON.stringify(record,null,2)+"\n",{flag:"wx"});
    }
  },only[0]);
  console.log("Expected decisions:",matched,count);
}else if(recall){
  const route=paid?assisted?listener:selected[0]:offline;
  let count=0,matched=0;
  await recallTrials(async({e,records,...test})=>{
    const call={task:"understand"};
    const record={...test,...route,calls:paid?[call]:[]};
    try{
      const port=paid?{voiceAssociations:assisted,respond:r=>send(r,route,key,call)}:undefined;
      const result=await hearOnly(e,test.words,port,records);
      const exact=!result.other?.length&&test.expected.length===result.actual.length&&test.expected.every(i=>result.actual.includes(i));
      Object.assign(record,result,{exact});
      matched+=Number(exact);count++;
      console.log(test.id,result.actual,result.other,result.association?.topic??"",exact?"ok":"miss");
    }finally{
      if(paid)await writeFile(folder+"/"+test.id+"-"+route.model+".json",JSON.stringify(record,null,2)+"\n",{flag:"wx"});
    }
  },only[0]);
  console.log("Exact memory set:",matched,count);
}else if(chapters)for(const route of paid?selected:[offline]){
  if(only[0]==="long-window")await longWindow(play,route);
  else if(only[0]==="mixed")await mixedVoices(play,route);
  else if(only[0].startsWith("confide"))await confidences(play,route,(e,page,id)=>finishDay(e,page,id,route),only[0]);
  else await chapterJourney(play,route,only[0],(e,page,id)=>finishDay(e,page,id,route));
}
else if(journey)for(const route of paid?selected:[offline])await journeyFromScratch(play,route);
else if(story)for(const route of paid?selected:[offline])await conversationFromScratch(route);
else for(const [index,c] of suite.entries()){
  if(only.length&&!only.includes(c[choice]))continue;
  if(!fixtures.has(c[1]))fixtures.set(c[1],quiet&&c[1]==="idle"?(await beforeIdle()).snapshot():
    conversation&&c[1].startsWith("same-")?await firstVersionHistory(c[1]==="same-right"):
    await (voice?voiceFixture:followups||sequential?aftertalkFixture:fixture)(c[1]));
  // Alternate request order. In a sequence never borrow the other route's answer.
  for(const route of paid?(index%2?[...selected].reverse():selected):[offline]){
    const track=c[1]+":"+route.model;
    const start=continuations.get(track)??fixtures.get(c[1]);
    const {row,snapshot}=await play(life&&c[0]==="week"?await aWeekLater(start):start,c,route);
    if(life)assert.ok(row.steps.every(step=>step==="done"),"Stop at first undelivered expression");
    if(sequential||voice)continuations.set(track,snapshot);
  }
}
if(paid)console.log("Estimated cost of this run, USD:",(allowance-available).toFixed(6));
