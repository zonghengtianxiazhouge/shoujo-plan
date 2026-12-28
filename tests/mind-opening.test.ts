import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { firstEvening,meetingPrompt,openingMood } from "../src/content/town/first-contact.ts";
import { stages } from "../src/content/town/mind-stages.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { moods } from "../src/interaction/mind/memory.ts";
import { judgment,nightly,stage } from "../src/interaction/mind/review.ts";
import { progress } from "../src/interaction/mind/scene.ts";
import { log,type Source,COMMIT,NOTE } from "../src/interaction/mind/types.ts";
import { interactionView } from "../src/interaction/state.ts";
import { MINUTE,HOUR } from "../src/life/types.ts";
import { shotFor } from "../src/life3d/catalog.ts";
import { type TaskRequest } from "../src/model/tasks.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { inspectTownPerson } from "../src/player/character-view.ts";
import { TownResume } from "../src/player/model-entry.ts";
import { attitudes,eveningPages,narrator,readings } from "../src/player/narrator-copy.ts";
import { endsConversation,firstExchange,hasHeardPlayer,meetingState,narratorNote,pressures,reading } from "../src/player/narrator.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { readManualSave,writeManualSave,readRuntimeCache,writeRuntimeCache } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { scripts } from "./fixtures/first-meeting.ts";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";
import { answer,arrive,life,own,page,reload,saved,within } from "./fixtures/mind-session.ts";

const cast=["lead","chinatsu","rina","shiori"] as const;
const fresh=()=>town.start(undefined,"aoniwa-opening");
const inputs=(e:ReturnType<typeof fresh>)=>Object.values(interactionView(e).turns).filter(t=>t.actor==="lead").map(t=>t.input);
const unchanged={changes:[]};
const heard=(r:TaskRequest)=>({changes:[{dimension:"voice",from:"first_heard",to:"uncertain_real",
  evidence_ids:JSON.parse(r.prompt).new_evidence_ids,reason:"应答。"}]});

test("正式序幕有独立心事和坐姿；别人的日常与同刻的普通开局不受影响",()=>{
  const e=reload(fresh()),shot=shotFor(observeWorld(e,life).town!);
  assert.deepEqual([e.nowMs,new Date(e.nowMs).getUTCDay(),shot.place,shot.anchor,shot.sequence[0]],[at(6,18,45),0,"room","desk","sit"]);
  const mood=(actor:typeof cast[number],delta=0,world=e)=>
    moods(log(world),actor,world.nowMs+delta,[],interactionView(world).since).find(m=>m.about===openingMood.about);
  assert.equal(mood("lead")?.layer,"top");
  assert.equal(mood("lead",0,reload(arrive(firstEvening))),undefined);
  for(const actor of cast.slice(1))assert.equal(mood(actor),undefined);
  assert.equal(mood("lead",6*HOUR-1)?.feeling,openingMood.feeling);
  assert.equal(mood("lead",6*HOUR),undefined);
  e.advanceVirtual(6*MINUTE);
  assert.notEqual(observeWorld(e,life).town!.action?.id,"idle");
});

test("阅读和舞台各自锁住时间，退出后台不追时；解锁与读档后靠实际第一句撤提示",async()=>{
  let mono=0,cache:string|null=null;
  const wall=()=>Date.UTC(2026,11,25)+mono;
  const store={read:()=>cache,write:(s:string)=>{cache=s;}};
  const open=()=>playerRuntime(new Date(wall()),()=>mono,store,false,"opening",undefined,wall);
  const p=open();
  try{
    const before=p.save(),release=p.holdReading()!;
    assert.ok(p.opening&&p.awaitingFirstLine);
    assert.equal(readRuntimeCache(store.read()!).presentationBlocked,true);
    assert.throws(()=>p.submit({type:"rate",channel:"online",rate:20}));
    assert.throws(()=>p.advanceTime(MINUTE));
    p.suspend();mono+=2*HOUR;await p.resume();p.tick();
    release();p.narrator();p.tick();
    assert.equal(p.save(),before);
    const restored=open();
    try{
      assert.deepEqual([restored.opening,restored.awaitingFirstLine,restored.observe().time],[false,false,firstEvening]);
    }finally{restored.close();}
    assert.equal(narrator.placeholder,"现在，只有她能听见你。试着说第一句话…");
    assert.ok(p.awaitingFirstLine);
    await p.interact(g=>g.say(scripts.H1[0]!));
    assert.equal(p.awaitingFirstLine,false);
    assert.equal(p.firstExchange()?.heard,scripts.H1[0]);
    assert.equal(p.meeting().completed,false);
    assert.equal(p.narrator().attitude[0],attitudes.first_heard);
    assert.match(narrator.farewell,/第一照面先到这儿.*周一/);
    p.finishOpening();p.finishOpening();mono+=1500;p.tick();
    assert.deepEqual([p.observe().time,p.observe().paused],[firstEvening+1500,false]);
    p.load(writeManualSave(town.start().snapshot()));
    assert.equal(p.opening,false);
    assert.equal(p.observe().time,at(6,18));
  }finally{p.close();}
});

test("纸条金额、态度和危机分界都从本人此刻数据得出，不会把签字等同于安全",()=>{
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

for(const [script,next,changed] of [["H1","unsure",false],["H2-clean-B","listen",false],["H2-privacy","unsure",true]] as const){
  test("是否愿听和是否转段分开结算 · "+script,async()=>{
    const e=fresh(),calls:TaskRequest[]=[];
    const service={async respond(r:TaskRequest){
      calls.push(r);
      if(r.data.mind==="judge")return answer(changed&&inputs(e).length===2?heard(r):unchanged);
      if(r.data.mind==="review")return answer(page);
      return answer({mind:"？",say:"谁？",next,mood:{feeling:"警觉",about:"声音",intensity:"medium",delta:-1}});
    }};
    await within(e,async s=>{
      s.ordinary(service);
      const limit=next==="listen"?2:3;
      for(const [i,line] of scripts[script].slice(0,limit).entries()){
        const before=saved(e);
        narratorNote(e,life);
        assert.deepEqual(saved(e),before);
        await s.say(line);
        assert.deepEqual(meetingState(e),{remind:i===1&&limit===3,completed:i===limit-1});
        assert.deepEqual([observeWorld(e,life).town!.action?.serial,e.nowMs],[0,firstEvening]);
        if(i===1)assert.equal(stage(log(e))[0]?.from,changed?"uncertain_real":"first_heard");
      }
      assert.deepEqual(calls.map(r=>r.data.mind),["voice","voice","judge","voice","judge"].slice(0,limit===2?3:5));
      for(const r of calls.filter(r=>r.data.mind==="voice")){
        assert.ok(r.prompt.includes(openingMood.about));
        assert.ok(r.system.endsWith(meetingPrompt));
        assert.equal(JSON.parse(r.prompt).现场.手头[0].事情,life.actions.idle!.label);
      }
      const copy=reload(e);
      assert.deepEqual(inputs(copy),scripts[script].slice(0,limit));
      assert.deepEqual(firstExchange(copy),{heard:scripts[script][0],reply:"谁？"});
      assert.equal(narratorNote(copy,life).attitude[0],changed?attitudes.uncertain_real:attitudes.first_heard);
      if(script==="H2-privacy")assert.match(narrator.reminder,/疑点还没打消/);
      if(script==="H1"){
        const last=JSON.parse(calls.at(-1)!.prompt);
        assert.deepEqual(last.recent_evidence.filter((x:Source)=>x.channel==="player_claim"&&last.new_evidence_ids.includes(x.id))
          .map((x:Source)=>x.text),[scripts.H1[2]]);
        assert.ok(last.candidate_transitions.voice.some((c:{id:string})=>c.id==="uncertain_real"));
        assert.ok(!last.candidate_transitions.guard.some((c:{id:string})=>c.id==="cracked_wary"));
        noNarrator([log(copy),interactionView(copy),last]);
        for(const actor of cast){
          const sources=own(copy,actor);
          const frame=characterFrame(view(copy),life,{actor,peer:actor==="lead"?"rina":"lead",key:"meet",scene:"peer",reason:"照面"});
          const daily=nightly(actor,Math.floor(e.nowMs/DAY_MS),log(copy),sources,interactionView(copy).since);
          noNarrator([sources,daily,frame]);
          if(actor!=="lead")for(const secret of [...scripts.H1,openingMood.about])
            assert.ok(!JSON.stringify([sources,daily,frame]).includes(secret));
        }
        e.advanceVirtual(at(7,0)-e.nowMs);
        await s.settleOfflineDay(e.nowMs);
        assert.ok(calls.some(r=>r.data.mind==="review"));
        noNarrator([calls,log(reload(e))]);
      }
      for(const r of calls)assert.ok(!r.prompt.includes('"next"')&&(r.data.mind==="voice"||!r.system.includes('"next"')));
      assert.doesNotMatch(JSON.stringify(e.snapshot().journal.filter(h=>h.id===COMMIT||h.id===NOTE)),/"next":/);
    });
  });
}

test("同一分钟补句合并、拒绝私密信息；本人已转段仅在本人资料和完整年表显示",async()=>{
  const e=fresh(),lines=scripts["H2-clean-B"];
  await within(e,async s=>{
    const requests:string[]=[];
    s.ordinary({async respond(r){
      requests.push(r.prompt);
      return answer(r.data.mind==="judge"?heard(r):{mind:"？",say:"嗯。",next:"listen"});
    }});
    const first=s.say(lines[0]!);
    assert.equal(s.appendLine("邮箱 example@example.com"),false);
    assert.ok(s.appendLine(lines[1]!));
    await first;
    assert.equal(inputs(e).length,1);
    assert.equal(meetingState(e).completed,false);
    await s.say(lines[2]!);
    assert.ok(requests.every(p=>!p.includes("example@example.com")));
    assert.equal(inputs(e).length,2);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    const restored=reload(e),before=restored.snapshot();
    assert.equal(narratorNote(restored,life).attitude[0],attitudes.uncertain_real);
    const relations=(id:string)=>inspectTownPerson(restored,life,id)!.sections.find(g=>g.title==="人际关系")!.rows;
    assert.match(relations("lead").find(r=>r.label==="你的声音")!.value,/隔空接话/);
    for(const id of cast)assert.ok(!relations(id).some(r=>r.label==="对你"||id!=="lead"&&r.label==="你的声音"));
    const book=townChronicle(restored,life);
    const changes=(all:boolean)=>book.between(book.from,restored.nowMs,all).filter(r=>r.id==="life.change"&&String(r.payload).includes("隔空接话"));
    assert.equal(changes(false).length,0);assert.equal(changes(true).length,1);
    assert.deepEqual(restored.snapshot(),before);
  });
});

test("同毫秒仍需本句应答，不能拿邻句给待送达的第二句凑数",()=>{
  const claim=(id:string):Source=>({id:id+"-in",at:firstEvening,kind:"speech",channel:"player_claim",text:"是我"});
  const reply=(id:string):Source=>({id:id+"-out",at:firstEvening,kind:"speech",channel:"lived",text:"谁？"});
  const pending=[claim("a"),reply("a"),claim("b")];
  const ask=(sources:Source[])=>judgment([],sources,false,firstEvening);
  assert.ok(!ask(pending));
  assert.ok(!ask([...pending,reply("other")]));
  assert.ok(ask([...pending,reply("b")]));
  assert.ok(!judgment([],pending));
});

test("一句后分三路：当场继续，同刻重载，隔日重载。只有第一路仍在初遇",async()=>{
  const e=fresh(),calls:TaskRequest[]=[],lines=scripts["H2-clean-B"];
  const service={async respond(r:TaskRequest){
    if(r.data.mind==="judge")return answer(unchanged);
    calls.push(r);
    return answer({mind:"？",say:"谁？",...calls.length<=2?{next:"listen"}:{}});
  }};
  await within(e,async s=>{
    s.ordinary(service);
    await s.say(lines[0]!);
    const same=reload(e),later=reload(e);
    assert.equal(inputs(same).length,1);
    const solo=characterFrame(view(same),life,{actor:"lead",scene:"solo",key:"solo",reason:"独处"});
    assert.ok(solo.data.对声音的认识?.[0]?.startsWith("之前听过这道找不到来源的声音。"));
    await s.say(lines[1]!);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    await s.say(lines[2]!);
    assert.equal(inputs(e).length,3);
    later.advanceVirtual(at(8,18,45)-later.nowMs);
    for(const copy of [same,later])await within(copy,async resumed=>{
      resumed.ordinary(service);
      await resumed.say(lines[1]!);
      assert.ok(meetingState(copy).completed);
      assert.equal(inputs(copy).length,2);
      assert.equal(stage(log(copy))[0]?.from,"first_heard");
    });
    assert.deepEqual(calls.map(r=>r.system.endsWith(meetingPrompt)),[true,true,false,false,false]);
    const [first,second,,,last]=calls.map(r=>JSON.parse(r.prompt));
    assert.equal(first.对声音的认识[0],stages.voice.first_heard.text);
    assert.match(second.对声音的认识[0],/刚才已经响过不止一回了/);
    assert.equal(last.初次来话,undefined);
    assert.deepEqual(last.近期原话与自己的念头,[]);
    assert.equal(last.对声音的认识[0],second.对声音的认识[0].replace("这道声音找不到来源，刚才已经响过不止一回了。","之前听过这道找不到来源的声音。"));
  });
});

test("翻书不是答复；只采用最终明确结束意愿，隐私判断仍独立执行",async()=>{
  const e=fresh(),calls:TaskRequest[]=[];
  await within(e,async s=>{
    s.ordinary({async respond(r){
      calls.push(r);
      if(r.data.mind==="judge")return answer(unchanged);
      return answer(calls.length===1?{tool:"recall_memory",query:"手机",days_back:1,next:"listen"}:{mind:"？",say:"够了。",next:"end"});
    }});
    await s.say(scripts.H3[0]!);
    assert.deepEqual(calls.map(c=>c.data.mind),["voice","voice","judge"]);
    assert.deepEqual(calls.map(c=>c.system.endsWith(meetingPrompt)),[true,true,false]);
    assert.ok(JSON.parse(calls[1]!.prompt).翻书结果);
    assert.ok(calls.every(c=>!c.prompt.includes('"next"')));
    assert.equal(endsConversation("够了。"),false);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.equal(inputs(e).length,1);
    noNarrator(calls);
  });
});

test("错误字段不沿用上次意愿，失败后重试仍是原来的一轮",async()=>{
  const e=fresh(),attempts=[{next:"listen"},{next:"end",unknown:true},{next:["listen"]},{}];
  await within(e,async s=>{
    s.ordinary({async respond(r){return answer(r.data.mind==="judge"?unchanged:{mind:"？",say:"嗯。",...attempts.shift()});}});
    await s.say(scripts.H1[0]!);
    await s.say(scripts.H1[1]!);
    const failed=latestTurn(e);
    assert.equal(failed.receipt,null);
    assert.deepEqual(meetingState(e),{completed:false,remind:false});
    await s.retry({kind:"conversation",owner:failed.id});
    assert.deepEqual(meetingState(e),{completed:false,remind:true});
    await s.say(scripts.H1[2]!);
    assert.deepEqual(meetingState(e),{completed:true,remind:false});
    assert.deepEqual(inputs(reload(e)),scripts.H1);
    assert.equal(attempts.length,0);
  });
});

test("请求失败不算听见；重试后真沉默才收束并独立判隐私",async()=>{
  const e=fresh();
  let fail=true;
  await within(e,async s=>{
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
    assert.equal(inputs(e).length,1);
    assert.equal(hasHeardPlayer(e),true);
    assert.deepEqual(heard(),["你说："+scripts.H3[0]]);
    assert.deepEqual(firstExchange(reload(e)),{heard:scripts.H3[0],reply:null});
    assert.equal(Object.keys(interactionView(e).turns).length,1);
    const lines=narratorNote(reload(e),life).attitude;
    assert.deepEqual(lines,[attitudes.first_heard,attitudes.closed_polite,attitudes.alarmed_watched]);
  });
});

test("没有额外标记的已发表问句，只有真要求停止才结束",async()=>{
  const cases=[
    ["出去？你到底在哪儿？","别说了，行吗？"],
    ["闭嘴？你刚才那么说的？","你能不能闭嘴？"],
    ["晚安？现在才几点？","你能不能先别说话了？"]
  ] as const;

  for(const answers of cases){
    const e=fresh();
    await within(e,async s=>{
      let n=0;
      s.ordinary({async respond(r){return answer(r.data.mind==="judge"?unchanged:{mind:"？",say:answers[n++]});}});
      for(const i of [0,1] as const){
        await s.say(scripts.H1[i]!);
        assert.equal(latestTurn(e).reply?.text,answers[i]);
        assert.equal(stage(log(e))[0]!.from,"first_heard");
        assert.deepEqual(meetingState(e),{completed:i===1,remind:false},answers[i]);
      }
    });
  }
  for(const text of ["……那先别说了。","晚安。","这我家。别盯着我。","别看。有什么好看的啊。","别出声。我煮饭呢。","少盯着我。出去。","……那你先别说话了。",
    "别说了。","你能别盯着我吗？","别看我了，好不好？","闭嘴行吗?","你在哪儿？先别说话。","请你出去？"])
    assert.equal(endsConversation(text),true,text);
  for(const text of ["……你刚才说‘看’？","谁？你在哪儿？","别看，你是谁？","我没叫你闭嘴。","我说晚安了吗？","你要出去吗？",
    "出去?","闭嘴？！","晚安……？","你说，出去？","我能出去吗？","你是说让我闭嘴吗？","别说了？你刚才说什么？"])
    assert.equal(endsConversation(text),false,text);
});

function fromRuntime(e:ReturnType<typeof fresh>,mono:()=>number,attach:(s:ReturnType<typeof bindMioSession>)=>void){
  const raw=writeRuntimeCache({checkpointWallMs:0,snapshot:e.snapshot()});
  return playerRuntime(new Date(),mono,{read:()=>raw,write(){}},false,{opening:false,resume:new TownResume(raw,false),
    connection:{model:"模拟",attach(s){attach(s);return undefined;}}});
}

test("刚越日时恢复只写待处理页，不重发整理请求，二次加载也只尝试一次",async()=>{
  const e=fresh(),id="d-lead-"+Math.floor(e.nowMs/DAY_MS);
  e.advanceVirtual(at(7,0)-e.nowMs);
  let calls=0;
  const p=fromRuntime(e,()=>0,s=>s.ordinary({async respond(){calls++;throw Error("禁止重发");}}));
  try{
    const read=()=>interactionView(town.restore(readManualSave(p.save())));
    assert.equal(read().jobs[id]?.status,"ready");
    for(let n=0;n<2;n++){
      await p.advanceTime(MINUTE);
      assert.equal(read().pages[id]?.result?.mode,"mock");
      assert.equal(read().jobs[id]?.attempt,1);
      assert.equal(calls,0);
      p.load(p.save());
    }
  }finally{p.close();}
});

for(const action of ["pause","suspend"])test("长脉冲中断不吞时或补算 · "+action,async()=>{
  const start=at(7,16,30),e=town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(start-e.nowMs);
  let mono=0;
  const p=fromRuntime(e,()=>mono,s=>{
    s.ordinary({async respond(){return answer({mind:"",say:""});}});
    s.enablePairs();
  });
  try{
    await p.interact(g=>g.drain());
    mono+=HOUR;p.tick(false);
    const before=p.observe().time;
    assert.ok(before<start+HOUR);
    if(action==="pause")p.submit({type:"pause",paused:true});else p.suspend();
    mono+=HOUR/2;
    if(action==="pause")p.submit({type:"pause",paused:false});else await p.resume();
    await p.interact(g=>g.drain());
    mono+=250;p.tick(false);
    assert.equal(p.observe().time-before,500);
  }finally{p.close();}
});
