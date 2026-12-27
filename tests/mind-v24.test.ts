import assert from "node:assert/strict";
import test from "node:test";
import { at,town } from "./fixtures/lived-stories.ts";
import { scripts } from "./fixtures/first-meeting.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { firstEvening,meetingPrompt,openingMood } from "../src/content/town/first-contact.ts";
import { stages } from "../src/content/town/mind-stages.ts";
import { ledger,moods } from "../src/interaction/mind/memory.ts";
import { COMMIT,NOTE,log,type Source } from "../src/interaction/mind/types.ts";
import { judgment,nightly,stage } from "../src/interaction/mind/review.ts";
import { progress } from "../src/interaction/mind/scene.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { inspectTownPerson } from "../src/player/character-view.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { TownResume } from "../src/player/model-entry.ts";
import { attitudes,eveningPages,narrator,readings } from "../src/player/narrator-copy.ts";
import { endsConversation,firstExchange,hasHeardPlayer,meetingState,narratorNote,pressures,reading } from "../src/player/narrator.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { shotFor } from "../src/life3d/catalog.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { readManualSave,writeManualSave,readRuntimeCache,writeRuntimeCache } from "../src/storage/schemas.ts";

const fresh=()=>town.start(undefined,"aoniwa-opening");
const life=town.config.life;
const cast=["lead","chinatsu","rina","shiori"] as const;
const save=(e:ReturnType<typeof fresh>)=>town.restore(readManualSave(writeManualSave(e.snapshot())));

test("只给新 3D 局周日 18:45 的闲坐和心事；同刻旧档与同学没有，按普通 medium 衰减",()=>{
  const e=save(fresh()),old=town.start(undefined,"aoniwa");
  old.advanceVirtual(firstEvening-old.nowMs);
  const shot=shotFor(observeWorld(e,life).town!);
  assert.deepEqual([e.nowMs,new Date(e.nowMs).getUTCDay(),shot.place,shot.anchor,shot.sequence[0]],[at(6,18,45),0,"room","desk","sit"]);
  const here=(world:typeof e,actor:typeof cast[number],time=world.nowMs)=>moods(log(world),actor,time,[],interactionView(world).since)
    .find(m=>m.about===openingMood.about);
  assert.equal(here(e,"lead")?.layer,"top");
  assert.equal(here(save(old),"lead"),undefined);
  for(const actor of cast.slice(1))assert.equal(here(e,actor),undefined);
  assert.equal(here(e,"lead",firstEvening+6*3600000-1)?.feeling,openingMood.feeling);
  assert.equal(here(e,"lead",firstEvening+6*3600000),undefined);
  e.advanceVirtual(6*60000);
  assert.notEqual(observeWorld(e,life).town!.action?.id,"idle");
});

test("舞台和阅读锁可嵌套，切后台不补时；放行后按原速走，恢复运行缓存、读旧档都不锁",async()=>{
  let mono=0,cache:string|null=null;
  const wall=()=>Date.UTC(2026,11,25)+mono;
  const store={read:()=>cache,write:(s:string)=>{cache=s;}};
  const start=()=>playerRuntime(new Date(wall()),()=>mono,store,false,"opening",undefined,wall);
  const world=start();
  try{
    assert.ok(world.opening);
    const snapshot=world.save(),release=world.holdReading()!;
    assert.equal(readRuntimeCache(store.read()!).presentationBlocked,true);
    assert.throws(()=>world.submit({type:"rate",channel:"online",rate:20}));
    assert.throws(()=>world.advanceTime(60000));
    world.suspend();mono+=7200000;await world.resume();world.tick();
    release();world.narrator();world.tick();
    assert.equal(world.save(),snapshot);
    assert.equal(world.observe().time,firstEvening);
    const restored=start();
    assert.ok(!restored.opening);
    assert.equal(restored.awaitingFirstLine,false);
    assert.equal(restored.observe().time,firstEvening);
    restored.close();
    world.finishOpening();world.finishOpening();mono+=1500;world.tick();
    assert.equal(world.observe().time,firstEvening+1500);
    assert.equal(world.observe().paused,false);
    world.load(writeManualSave(town.start(undefined,"aoniwa").snapshot()));
    assert.equal(world.opening,false);
    assert.equal(world.observe().time,at(6,18,0));
  }finally{world.close();}
});

test("首句提示只等实际送达，不等序幕解锁；初闻纸条不催问，各种收束共用中性旁白",async()=>{
  const world=playerRuntime(new Date(),()=>0,undefined,false,"opening");
  try{
    assert.equal(narrator.placeholder,"现在，只有她能听见你。试着说第一句话…");
    assert.equal(world.awaitingFirstLine,true);
    world.narrator();
    assert.equal(world.awaitingFirstLine,true);
    await world.interact(g=>g.say(scripts.H1[0]!));
    assert.equal(world.awaitingFirstLine,false);
    assert.equal(world.firstExchange()?.heard,scripts.H1[0]);
    assert.equal(world.meeting().completed,false);
    assert.equal(world.narrator().attitude[0],"正警觉着呢，满屋子找声源，连这声音打哪儿冒出来的、有没有恶意都还没排干净。");
    assert.equal(narrator.farewell,"「行啦，第一照面先到这儿。时间要继续往前走了——明天是周一，她还得走进那间教室。平时我不打扰你们，想翻看她的状态和态度，随时点角落叫我就行。」");
  }finally{world.close();}
});

test("纸条边界、四轴和危机按真实记录投影；没有神迹或隐私经历就不加附注",()=>{
  const e=fresh(),before=e.snapshot();
  const slip=narratorNote(e,life);
  assert.deepEqual(slip.rows.map(r=>r.value),["64","65","26","172 元","29 · 心气 31"]);
  assert.deepEqual(slip.attitude,[attitudes.unaware,attitudes.closed_polite]);
  assert.deepEqual(e.snapshot(),before);
  const translated=Object.values(stages).flatMap(t=>Object.keys(t)).filter(id=>!["untested","none"].includes(id));
  assert.deepEqual(Object.keys(attitudes).sort(),translated.sort());
  for(const k of Object.keys(readings) as Array<keyof typeof readings>){
    const {thresholds,lines}=readings[k];
    thresholds.forEach((n,i)=>{
      assert.equal(reading(k,n-.01),lines[i]);
      assert.equal(reading(k,n),lines[i+1]);
    });
  }
  const story=storyView(e),fact=story.facts[0]!;
  for(const tag of ["budget-steady","work-split-signed","friend-distance-kept","studies-steady"])
    story.facts.push({...fact,at:e.nowMs,tag,chain:null,kind:"objective",actors:["lead","rina"]});
  assert.equal(pressures(progress(story,e.nowMs)),narrator.worries[1]);
  story.facts.push({...fact,at:e.nowMs+1,tag:"campus-safe",chain:null,kind:"objective"});
  assert.equal(pressures(progress(story,e.nowMs)),narrator.worries[1]);
  assert.equal(pressures(progress(story,e.nowMs+1)),narrator.clear);
});

const noNarrator=(data:unknown)=>{
  const text=JSON.stringify(data);
  const forbidden=[...eveningPages,...narrator.before,...narrator.after,narrator.placeholder,narrator.reminder,narrator.farewell,
    narrator.edit,narrator.send,narrator.ask,narrator.title,narrator.subtitle,narrator.attitude,narrator.issues,
    ...Object.values(attitudes),...Object.values(readings).flatMap(x=>x.lines)];
  for(const phrase of forbidden)assert.ok(!text.includes(phrase.replace(/^「|」$/gu,"")),phrase);
};

test("同分钟三次真实回执：情绪重排不换动作，二三轮各判断一次；纸条不留在四人证据、输入或日结",async()=>{
  const e=fresh(),session=bindMioSession(e,town);
  const captured:{role:string;system:string;prompt:string}[]=[];
  try{
    session.ordinary({async respond(r){
      captured.push({role:String(r.data.mind),system:r.system,prompt:r.prompt});
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      if(r.data.mind==="review")return {text:JSON.stringify({diary:"。",memory_cards:[],friend_updates:[],
        mood_and_concerns:{keep_concerns:[],drop_moods:[]},growth_clues:[]})};
      return {text:JSON.stringify({mind:"？",say:"谁？",next:"unsure",mood:{feeling:"警觉",about:"声音",intensity:"medium",delta:-1}})};
    }});
    for(const [index,line] of scripts.H1.entries()){
      const before=writeManualSave(e.snapshot());
      narratorNote(e,life);
      assert.equal(writeManualSave(e.snapshot()),before);
      await session.say(line);
      assert.deepEqual(meetingState(e),{remind:index===1,completed:index===2});
      assert.deepEqual([observeWorld(e,life).town!.action?.serial,e.nowMs],[0,firstEvening]);
    }
    assert.deepEqual(captured.map(r=>r.role),["voice","voice","judge","voice","judge"]);
    const last=JSON.parse(captured.at(-1)!.prompt);
    assert.deepEqual(last.recent_evidence.filter((x:Source)=>x.channel==="player_claim"&&last.new_evidence_ids.includes(x.id))
      .map((x:Source)=>x.text),[scripts.H1[2]]);
    assert.ok(last.candidate_transitions.voice.some((c:{id:string})=>c.id==="uncertain_real"));
    assert.ok(!last.candidate_transitions.guard.some((c:{id:string})=>c.id==="cracked_wary"));
    for(const r of captured.filter(r=>r.role==="voice")){
      assert.ok(r.prompt.includes(openingMood.about));
      assert.ok(r.system.endsWith(meetingPrompt));
      assert.equal(JSON.parse(r.prompt).现场.手头[0].事情,life.actions.idle!.label);
    }
    const copy=save(e),entries=log(copy),r=view(copy);
    assert.deepEqual(entities(copy),scripts.H1);
    const beforeReplay=copy.snapshot();
    assert.deepEqual(firstExchange(copy),{heard:scripts.H1[0],reply:"谁？"});
    assert.deepEqual(copy.snapshot(),beforeReplay);
    noNarrator([entries,interactionView(copy),last]);
    for(const actor of cast){
      const sources=ledger(r,life,actor,entries);
      const frame=characterFrame(r,life,{actor,peer:actor==="lead"?"rina":"lead",key:"meet",scene:"peer",reason:"照面"});
      const day=nightly(actor,Math.floor(e.nowMs/86400000),entries,sources,interactionView(copy).since);
      noNarrator([sources,day,frame]);
      if(actor!=="lead"){
        const payload=JSON.stringify([sources,day,frame]);
        for(const privateLine of [...scripts.H1,openingMood.about])assert.ok(!payload.includes(privateLine));
      }
    }
    e.advanceVirtual(at(7,0)-e.nowMs);
    await session.settleOfflineDay(e.nowMs);
    assert.ok(captured.some(r=>r.role==="review"));
    noNarrator([captured,log(save(e))]);
    for(const r of captured)assert.ok(!r.prompt.includes('"next"')&&(r.role==="voice"||!r.system.includes('"next"')));
    const receipts=e.snapshot().journal.filter(h=>h.id===COMMIT||h.id===NOTE);
    assert.doesNotMatch(JSON.stringify(receipts),/"next":/);
  }finally{session.close();}
});
function entities(e:ReturnType<typeof fresh>){
  return Object.values(interactionView(e).turns).filter(x=>x.actor==="lead").map(t=>t.input);
}

test("同刻的上一句应答不替还没回的第二句触发即时判断；非序幕也要对应本句",()=>{
  const claim=(id:string):Source=>({id:id+"-in",at:firstEvening,kind:"speech",channel:"player_claim",text:"是我"});
  const reply=(id:string):Source=>({id:id+"-out",at:firstEvening,kind:"speech",channel:"lived",text:"谁？"});
  const pending=[claim("a"),reply("a"),claim("b")];
  const ask=(sources:Source[])=>judgment([],sources,false,firstEvening);
  assert.ok(!ask(pending));
  assert.ok(!ask([...pending,reply("other")]));
  assert.ok(ask([...pending,reply("b")]));
  assert.ok(!judgment([],pending));
});

test("补句合发只算一轮，首轮愿听不放行；二轮愿听收束，读档纸条沿用独立判断",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  try{
    s.ordinary({async respond(r){
      if(r.data.mind!=="judge")return {text:'{"mind":"？","say":"嗯。","next":"listen"}'};
      return {text:JSON.stringify({changes:[{dimension:"voice",from:"first_heard",to:"uncertain_real",
        evidence_ids:JSON.parse(r.prompt).new_evidence_ids,reason:"应答。"}]})};
    }});
    const lines=scripts["H2-clean-B"];
    const first=s.say(lines[0]!);
    assert.equal(s.appendLine("邮箱 example@example.com"),false);
    assert.ok(s.appendLine(lines[1]!));
    await first;
    assert.equal(entities(e).length,1);
    assert.equal(meetingState(e).completed,false);
    await s.say(lines[2]!);
    assert.equal(entities(e).length,2);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    const restored=save(e),before=restored.snapshot();
    assert.equal(narratorNote(restored,life).attitude[0],attitudes.uncertain_real);
    const relations=(id:string)=>inspectTownPerson(restored,life,id)!.sections.find(g=>g.title==="人际关系")!.rows;
    assert.match(relations("lead").find(r=>r.label==="你的声音")!.value,/隔空接话/);
    for(const id of cast)assert.ok(!relations(id).some(r=>r.label==="对你"||id!=="lead"&&r.label==="你的声音"));
    const book=townChronicle(restored,life);
    const changes=(all:boolean)=>book.between(book.from,restored.nowMs,all).filter(r=>r.id==="life.change"&&String(r.payload).includes("隔空接话"));
    assert.equal(changes(false).length,0);assert.equal(changes(true).length,1);
    assert.deepEqual(restored.snapshot(),before);
  }finally{s.close();}
});

test("H2-clean-B：两轮本人愿听即放行，裁判未转段；平时及同刻恢复不请求自判",async()=>{
  const e=fresh(),s=bindMioSession(e,town),lines=scripts["H2-clean-B"];
  const questions:string[]=[],roles:string[]=[],prompts:string[]=[];
  const service={async respond(r:TaskRequest){
    roles.push(String(r.data.mind));
    prompts.push(r.prompt);
    if(r.data.mind==="judge")return {text:'{"changes":[]}'};
    questions.push(r.system);
    return {text:JSON.stringify({mind:"？",say:"嗯。",...questions.length<=2?{next:"listen"}:{}})};
  }};
  try{
    s.ordinary(service);
    await s.say(lines[0]!);
    assert.deepEqual(meetingState(e),{completed:false,remind:false});
    const before=save(e);
    await s.say(lines[1]!);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.equal(stage(log(e))[0]!.from,"first_heard");
    assert.deepEqual(roles,["voice","voice","judge"]);
    assert.equal(JSON.parse(prompts[0]!).对声音的认识[0],stages.voice.first_heard.text);
    assert.match(JSON.parse(prompts[1]!).对声音的认识[0],/刚才已经响过不止一回了/);
    await s.say(lines[2]!);
    assert.equal(entities(e).length,3);
    const resumed=bindMioSession(before,town);
    try{
      resumed.ordinary(service);
      await resumed.say(lines[1]!);
      assert.ok(meetingState(before).completed);
      assert.equal(entities(before).length,2);
    }finally{resumed.close();}
    assert.deepEqual(questions.map(x=>x.endsWith(meetingPrompt)),[true,true,false,false]);
    assert.ok(prompts.every(x=>!x.includes('"next"')));
  }finally{s.close();}
});

test("首晚只听一次后存读档：同分钟第二轮保留定稿，两天后再开口不能说刚才响过多次",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  const calls:TaskRequest[]=[];
  const service={async respond(r:TaskRequest){
    if(r.data.mind==="judge")return {text:'{"changes":[]}'};
    calls.push(r);
    return {text:JSON.stringify({mind:"？",say:"谁？",...r.at===firstEvening?{next:"unsure"}:{}})};
  }};
  try{
    s.ordinary(service);
    await s.say(scripts["H2-clean-B"][0]!);
    const copy=save(e);
    assert.equal(entities(copy).length,1);
    const solo=characterFrame(view(copy),life,{actor:"lead",scene:"solo",key:"solo",reason:"独处"});
    assert.ok(solo.data.对声音的认识?.[0]?.startsWith("之前听过这道找不到来源的声音。"));
    await s.say(scripts["H2-clean-B"][1]!);
    assert.deepEqual(meetingState(e),{completed:false,remind:true});

    copy.advanceVirtual(at(8,18,45)-copy.nowMs);
    const resumed=bindMioSession(copy,town);
    try{
      resumed.ordinary(service);
      await resumed.say("前天我跟你说过话，你还记得吗？");
      assert.equal(entities(copy).length,2);
      assert.equal(stage(log(copy))[0]!.from,"first_heard");
    }finally{resumed.close();}
    assert.deepEqual(calls.map(r=>r.system.endsWith(meetingPrompt)),[true,true,false]);
    const [,same,later]=calls.map(r=>JSON.parse(r.prompt));
    assert.equal(same.对声音的认识[0],"这道声音找不到来源，刚才已经响过不止一回了。如果对方还在回避、光顾着扯家常，你懒得配合；但如果他正面回应了你的疑问、没表现出恶意，就算说法离谱、一时还摸不清他究竟是什么，也可以先听听他到底想说什么，或者干脆让他先停下。");
    assert.equal(later.初次来话,undefined);
    assert.deepEqual(later.近期原话与自己的念头,[]);
    assert.equal(later.对声音的认识[0],same.对声音的认识[0].replace("这道声音找不到来源，刚才已经响过不止一回了。","之前听过这道找不到来源的声音。"));
  }finally{s.close();}
});

test("H2-privacy：即使心态判定能接话，仍有疑问就先提醒；第三轮才到顶，不把追问写成愿听",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  const lines=scripts["H2-privacy"],voice:string[]=[];
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge"){
        const changes=voice.length===2?[{dimension:"voice",from:"first_heard",to:"uncertain_real",
          evidence_ids:JSON.parse(r.prompt).new_evidence_ids,reason:"应答。"}]:[];
        return {text:JSON.stringify({changes})};
      }
      voice.push(r.system);
      return {text:JSON.stringify({mind:"？",say:"你看得见我？",next:"unsure"})};
    }});
    for(const [i,line] of lines.entries()){
      await s.say(line);
      assert.deepEqual(meetingState(e),{completed:i===2,remind:i===1});
      if(i===1)assert.equal(stage(log(e))[0]!.from,"uncertain_real");
    }
    assert.equal(voice.length,3);
    assert.ok(voice.every(x=>x.endsWith(meetingPrompt)));
    assert.equal(narratorNote(save(e),life).attitude[0],"还是搞不清你到底是什么来头，不过至少不再当成一时听岔，知道确实有这么个声音能隔空接话了。");
    assert.equal(narrator.reminder,"「喂喂，她刚才问你的疑点还没打消呢。先老实正面回答她刚才在意的事，别顾左右而言他，不然她可没心思陪你聊别的哦。」");
  }finally{s.close();}
});

test("H3：翻书意愿不回灌也不放行；首轮合法 end 无需命中停词，隐私裁判独立执行",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  const calls:{kind:string;system:string;prompt:string}[]=[];
  try{
    s.ordinary({async respond(r){
      calls.push({kind:String(r.data.mind),system:r.system,prompt:r.prompt});
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      if(calls.length===1)return {text:'{"tool":"recall_memory","query":"手机","days_back":1,"next":"listen"}'};
      return {text:'{"mind":"？","say":"够了。","next":"end"}'};
    }});
    await s.say(scripts.H3[0]!);
    assert.deepEqual(calls.map(c=>c.kind),["voice","voice","judge"]);
    assert.deepEqual(calls.map(c=>c.system.endsWith(meetingPrompt)),[true,true,false]);
    assert.ok(JSON.parse(calls[1]!.prompt).翻书结果);
    assert.ok(calls.every(c=>!c.prompt.includes('"next"')));
    assert.equal(endsConversation("够了。"),false);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.equal(entities(e).length,1);
    noNarrator(calls);
  }finally{s.close();}
});

test("字段缺失、值非法和无效来话都不能借先前的 listen 过关；重试不多算一轮",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  let n=0;
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      n++;
      if(n===1)return {text:'{"mind":"？","say":"嗯。","next":"listen"}'};
      if(n===2)return {text:'{"mind":"？","say":"嗯。","next":"end","unknown":true}'};
      if(n===3)return {text:'{"mind":"？","say":"嗯。","next":["listen"]}'};
      return {text:'{"mind":"？","say":"嗯。"}'};
    }});
    await s.say(scripts.H1[0]!);
    await s.say(scripts.H1[1]!);
    assert.deepEqual(meetingState(e),{completed:false,remind:false});
    const failed=Object.values(interactionView(e).turns).at(-1)!;
    assert.equal(failed.receipt,null);
    await s.retry({kind:"conversation",owner:failed.id});
    assert.deepEqual(meetingState(e),{completed:false,remind:true});
    await s.say(scripts.H1[2]!);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.deepEqual(entities(save(e)),scripts.H1);
    assert.equal(n,4);
  }finally{s.close();}
});

test("失败不算沉默；重试后真沉默即收束，首轮越界有独立判断机会",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  let fail=true;
  try{
    s.ordinary({async respond(r){
      if(fail)throw Error("fixture");
      if(r.data.mind!=="judge")return {text:'{"mind":"？","say":""}'};
      return {text:JSON.stringify({changes:[{dimension:"privacy",from:"untested",to:"alarmed_watched",
        evidence_ids:JSON.parse(r.prompt).new_evidence_ids,reason:"发觉被看。"}]})};
    }});
    await s.say(scripts.H3[0]!);
    assert.deepEqual(meetingState(e),{completed:false,remind:false});
    assert.equal(stage(log(e))[0]?.from,"unaware");
    assert.equal(hasHeardPlayer(e),false);
    assert.equal(firstExchange(e),undefined);
    assert.ok(!s.pairProblem);
    const book=townChronicle(e,life);
    const heard=()=>book.between(0,e.nowMs).filter(x=>x.id==="life.conversation").map(x=>x.payload);
    assert.deepEqual(heard(),[]);
    fail=false;
    await s.retry({kind:"conversation",owner:Object.keys(interactionView(e).turns)[0]!});
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.equal(entities(e).length,1);
    assert.equal(hasHeardPlayer(e),true);
    assert.deepEqual(heard(),["你说："+scripts.H3[0]]);
    assert.deepEqual(firstExchange(save(e)),{heard:scripts.H3[0],reply:null});
    assert.equal(Object.keys(interactionView(e).turns).length,1);
    const lines=narratorNote(save(e),life).attitude;
    assert.deepEqual(lines,[attitudes.first_heard,attitudes.closed_polite,attitudes.alarmed_watched]);
  }finally{s.close();}
});

test("未标注意愿的兼容回执：首轮反问不中断；第二轮用问句要求停止仍立即放行",async()=>{
  const cases=[
    ["出去？你到底在哪儿？","别说了，行吗？"],
    ["闭嘴？你刚才那么说的？","你能不能闭嘴？"],
    ["晚安？现在才几点？","你能不能先别说话了？"]
  ] as const;
  await Promise.all(cases.map(async answers=>{
    const e=fresh(),session=bindMioSession(e,town);
    let n=0;
    try{
      session.ordinary({async respond(r){
        if(r.data.mind==="judge")return {text:'{"changes":[]}'};
        assert.equal(r.data.mind,"voice");
        return {text:JSON.stringify({mind:"？",say:answers[n++]})};
      }});
      for(const i of [0,1] as const){
        await session.say(scripts.H1[i]!);
        const turns=Object.values(interactionView(e).turns);
        assert.equal(turns.at(-1)?.reply?.text,answers[i]);
        assert.equal(stage(log(e))[0]!.from,"first_heard");
        assert.deepEqual(meetingState(e),{completed:i===1,remind:false},answers[i]);
      }
    }finally{session.close();}
  }));
});

test("明确喊停或晚安即收束，普通追问、转述及否定不算喊停",()=>{
  for(const text of ["……那先别说了。","晚安。","这我家。别盯着我。","别看。有什么好看的啊。","别出声。我煮饭呢。","少盯着我。出去。","……那你先别说话了。",
    "别说了。","你能别盯着我吗？","别看我了，好不好？","闭嘴行吗?","你在哪儿？先别说话。","请你出去？"])
    assert.equal(endsConversation(text),true,text);
  for(const text of ["……你刚才说‘看’？","谁？你在哪儿？","别看，你是谁？","我没叫你闭嘴。","我说晚安了吗？","你要出去吗？",
    "出去?","闭嘴？！","晚安……？","你说，出去？","我能出去吗？","你是说让我闭嘴吗？","别说了？你刚才说什么？"])
    assert.equal(endsConversation(text),false,text);
});

test("午夜取档后只结算未开始的本机日记，不重发整理请求或重复结算",async()=>{
  const e=fresh(),day=Math.floor(e.nowMs/86400000),id="d-lead-"+day;
  e.advanceVirtual((day+1)*86400000-e.nowMs);
  const raw=writeRuntimeCache({checkpointWallMs:0,snapshot:e.snapshot()});
  let calls=0;
  const p=playerRuntime(new Date(),()=>0,{read:()=>raw,write(){}},false,{opening:false,resume:new TownResume(raw,false),
    connection:{model:"offline",attach(s){s.ordinary({async respond(){calls++;throw Error("禁止重发");}});return undefined;}}});
  try{
    const snapshot=()=>interactionView(town.restore(readManualSave(p.save())));
    assert.equal(snapshot().jobs[id]?.status,"ready");
    await p.advanceTime(60000);
    assert.equal(snapshot().pages[id]?.result?.mode,"mock");
    assert.equal(snapshot().jobs[id]?.attempt,1);
    assert.equal(calls,0);
    p.load(p.save());
    await p.advanceTime(60000);
    assert.equal(snapshot().jobs[id]?.attempt,1);
  }finally{p.close();}
});

test("长脉冲中途暂停或挂起，恢复首帧不吞掉几十分钟，也不计入休眠",async()=>{
  const start=Date.UTC(2026,11,7,16,30),e=town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(start-e.nowMs);
  const raw=writeRuntimeCache({checkpointWallMs:0,snapshot:e.snapshot()});
  for(const action of ["pause","suspend"]){
    let mono=0;
    const p=playerRuntime(new Date(),()=>mono,{read:()=>raw,write(){}},false,{opening:false,resume:new TownResume(raw,false),
      connection:{model:"模拟",attach(s){s.ordinary({async respond(){return {text:'{"mind":"","say":""}'};}});s.enablePairs();return undefined;}}});
    try{
      await p.interact(g=>g.drain());mono+=3600000;p.tick(false);const at=p.observe().time;
      assert.ok(at<start+3600000);
      if(action==="pause")p.submit({type:"pause",paused:true});else p.suspend();
      mono+=1800000;
      if(action==="pause")p.submit({type:"pause",paused:false});else await p.resume();
      await p.interact(g=>g.drain());mono+=250;p.tick(false);
      assert.equal(p.observe().time-at,500);
    }finally{p.close();}
  }
});
