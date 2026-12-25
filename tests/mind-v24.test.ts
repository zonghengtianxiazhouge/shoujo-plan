import assert from "node:assert/strict";
import test from "node:test";
import { at,town } from "./fixtures/lived-stories.ts";
import { scripts } from "./fixtures/first-meeting.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { firstEvening,openingMood } from "../src/content/town/first-contact.ts";
import { stages } from "../src/content/town/mind-stages.ts";
import { ledger,moods } from "../src/interaction/mind/memory.ts";
import { log,type Source } from "../src/interaction/mind/types.ts";
import { judgment,nightly,stage } from "../src/interaction/mind/review.ts";
import { progress } from "../src/interaction/mind/scene.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { attitudes,eveningPages,narrator,readings } from "../src/player/narrator-copy.ts";
import { endsConversation,meetingState,narratorNote,pressures,reading } from "../src/player/narrator.ts";
import { shotFor } from "../src/life3d/catalog.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { readManualSave,writeManualSave,readRuntimeCache } from "../src/storage/schemas.ts";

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
      return {text:JSON.stringify({mind:"？",say:"谁？",mood:{feeling:"警觉",about:"声音",intensity:"medium",delta:-1}})};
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
      assert.equal(JSON.parse(r.prompt).现场.手头[0].事情,life.actions.idle!.label);
    }
    const copy=save(e),entries=log(copy),r=view(copy);
    assert.deepEqual(entities(copy),scripts.H1);
    noNarrator([entries,interactionView(copy),last]);
    for(const actor of cast){
      const sources=ledger(r,life,actor,entries);
      const frame=characterFrame(r,life,{actor,peer:actor==="lead"?"rina":"lead",key:"meet",scene:"peer",reason:"照面"});
      const day=nightly(actor,Math.floor(e.nowMs/86400000),entries,sources,false,interactionView(copy).since);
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
  }finally{session.close();}
});
function entities(e:ReturnType<typeof fresh>){
  return Object.values(interactionView(e).turns).filter(x=>x.actor==="lead").map(t=>t.input);
}

test("同刻的上一句应答不替还没回的第二句触发即时判断；旧时间线按原规则重放",()=>{
  const claim=(id:string):Source=>({id:id+"-in",at:firstEvening,kind:"speech",channel:"player_claim",text:"是我"});
  const reply=(id:string):Source=>({id:id+"-out",at:firstEvening,kind:"speech",channel:"lived",text:"谁？"});
  const pending=[claim("a"),reply("a"),claim("b")];
  const ask=(sources:Source[])=>judgment([],sources,false,3,false,firstEvening);
  assert.ok(!ask(pending));
  assert.ok(!ask([...pending,reply("other")]));
  assert.ok(ask([...pending,reply("b")]));
  assert.ok(judgment([],pending));
});

test("合并的补句只算一轮；受控有效裁判在第二轮接话即解锁，读档纸条沿用同一判断",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  try{
    s.ordinary({async respond(r){
      if(r.data.mind!=="judge")return {text:'{"mind":"？","say":"嗯。"}'};
      return {text:JSON.stringify({changes:[{dimension:"voice",from:"first_heard",to:"uncertain_real",
        evidence_ids:JSON.parse(r.prompt).new_evidence_ids,reason:"应答。"}]})};
    }});
    const first=s.say(scripts.H2[0]!);
    assert.ok(s.appendLine(scripts.H2[1]!));
    await first;
    assert.equal(entities(e).length,1);
    assert.equal(meetingState(e).completed,false);
    await s.say(scripts.H2[2]!);
    assert.equal(entities(e).length,2);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.equal(narratorNote(save(e),life).attitude[0],attitudes.uncertain_real);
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
    fail=false;
    await s.retry({kind:"conversation",owner:Object.keys(interactionView(e).turns)[0]!});
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.equal(entities(e).length,1);
    const lines=narratorNote(save(e),life).attitude;
    assert.deepEqual(lines,[attitudes.first_heard,attitudes.closed_polite,attitudes.alarmed_watched]);
  }finally{s.close();}
});

test("正式新局：首轮反问不中断；第二轮用问句要求停止仍立即放行",async()=>{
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
