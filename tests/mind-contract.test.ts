import assert from "node:assert/strict";
import test from "node:test";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { lifeActor } from "../src/life/runtime.ts";
import { HOUR } from "../src/life/types.ts";
import { directPower } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { log,type Cue,type Source,type Entry } from "../src/interaction/mind/types.ts";
import { stage,review,nightly,growth,revision,judge,judgment } from "../src/interaction/mind/review.ts";
import { personal,moods,ledger } from "../src/interaction/mind/memory.ts";
import { turnResult,lookup } from "../src/interaction/mind/protocol.ts";
import { characterSystem,mio } from "../src/content/town/mind-prompts.ts";
import { storyView } from "../src/story/runtime.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
const cue:Cue={actor:"lead",scene:"voice",reason:"来话",key:"test",incoming:["是我"]};
const answer=(raw:unknown)=>({text:JSON.stringify(raw)});
const ordinary={mind:"有点怪。",say:"啊？",mood:null,do:null};
const life=town.config.life;
const page={diary:"今天又翻了一会儿书。",memory_cards:[],friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]};

test("稳定底稿、场合壳、口语锚点与四字段契约",()=>{
  assert.equal(mio.split("对方：").length-1,6);
  const voice=characterSystem("lead","voice"),peer=characterSystem("lead","peer");
  assert.ok(characterSystem("lead","voice","",false,false,{privacyKnown:true}).startsWith(mio));
  assert.doesNotMatch(voice,/电脑上就有你的画面|能不能看见你|我就盯着你写作业/);
  assert.ok(voice.startsWith(mio)&&peer.startsWith(mio.split("【开局语感样本")[0]!.trim()));
  assert.match(voice,/来历和能力只凭亲身经历/);assert.doesNotMatch(peer,/当前场合：那道/);
  for(const name of ["chinatsu","rina","shiori"] as const){
    assert.throws(()=>characterSystem(name,"voice"));
    assert.doesNotMatch(characterSystem(name,"solo"),/听见玩家|那道声音/);
  }
  assert.match(characterSystem("chinatsu","peer"),/卡壳、含糊/);
  assert.match(characterSystem("rina","peer"),/随口带刺/);
  assert.match(characterSystem("shiori","peer"),/没见过原话，不传/);
  for(const raw of [{...ordinary,mind:"（抬头）"},{...ordinary,say:"我就是个NPC。"},{...ordinary,edit:{}},
    {...ordinary,mood:{delta:99,feeling:"好",about:"小事",intensity:"high"}}])assert.throws(()=>turnResult(raw,cue));
});

test("个人检索禁止改角色和未来；回顾确有出处，旁听不等于读心",()=>{
  const t=at(7,12),day=Math.floor(t/DAY_MS);
  const source:Source={id:"a",at:t,kind:"speech",text:"再见",channel:"heard_direct",peer:"chinatsu"};
  const r={tool:"recall_memory",query:"再见",days_back:2};
  assert.equal(lookup(r,[source],t-1).status,"not_found");
  assert.equal(lookup({...r,actor:"chinatsu"},[source],t).status,"not_found");
  assert.equal(lookup(r,[source],t).status,"ok");
  const p=nightly("lead",day,[],[source]);
  assert.throws(()=>review({...page,memory_cards:[{text:"后来",source_ids:["tomorrow"]}]},p));
  assert.throws(()=>review({...page,friend_updates:[{peer:"rina",source_ids:["a"],episode_slice:"今天",impression:"看法"}]},p));
  assert.throws(()=>review({...page,memory_cards:[{text:"片段",source_ids:["a"],quote_id:"bad"}]},p));
});

test("情绪便签三条上限，2/6 小时和隔夜消退；现实烦恼退到背景",()=>{
  const atMs=at(7,10);
  const notes:Entry[]=(["high","high","medium","light"] as const).map((intensity,i)=>({
    kind:"turn",v:3,id:String(i),at:atMs,timeline:"t",actor:"lead",place:"room",cue,
    result:turnResult({...ordinary,mood:{feeling:"别扭",about:"小事",delta:-1,intensity}},cue)}));
  const read=(ms:number)=>moods(notes,"lead",atMs+ms,[]);
  assert.equal(read(0).length,3);assert.ok(!read(2*HOUR).some(e=>e.intensity==="light"));
  assert.deepEqual(read(6*HOUR).map(x=>x.intensity),["high","high"]);assert.equal(read(14*HOUR).length,0);
  const trouble:Source={id:"fact",at:atMs,text:"小组落单",kind:"event",channel:"lived",tag:"campus-incident"};
  assert.equal(moods([],"lead",at(8,10),[trouble])[0]?.layer,"background");
  assert.equal(moods([],"lead",at(8,10),[trouble,{...trouble,id:"end",tag:"work-split-signed"}]).length,1);
  assert.equal(moods([],"lead",at(8,10),[trouble,{...trouble,id:"end",tag:"campus-safe"}]).length,0);
});

test("天象、赐予只交付可见结果；预告应验与隐私收紧同时成立，裁判席不进扮演",async()=>{
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual(at(9,13,5)-e.nowMs);
  const s=bindMioSession(e,town),calls:TaskRequest[]=[];
  try{
    s.ordinary({async respond(r){
      calls.push(r);
      if(r.data.mind==="judge"){
        const p=JSON.parse(r.prompt),rows:Source[]=p.recent_evidence;
        const rain=rows.find(x=>x.tag==="weather"),claim=rows.find(x=>x.channel==="player_claim");
        if(rain&&claim&&!rows.some(x=>x.tag==="unexpected")){
          const base={reason:"说完真的下了雨。",evidence_ids:[claim.id,rain.id]};
          return answer({changes:[{...base,dimension:"power",from:"none",to:"shaken_power"},
            {...base,dimension:"privacy",from:"untested",to:"alarmed_watched"}]});
        }
        return answer({changes:[{dimension:"power",from:"shaken_power",to:"wary_of_miracle",evidence_ids:["fake"],reason:"瞎猜"}]});
      }
      return answer(ordinary);
    }});
    await s.say("我现在让外面下雨。");
    assert.equal(calls.length,1);
    e.advanceVirtual(60000);
    directPower(e,"rain-now",{operations:[{op:"weather.override",place:"classroom",weather:"rain"}]});
    await s.drain();
    assert.equal(calls.filter(r=>r.data.mind==="judge").length,1);
    const slices=stage(log(e));
    assert.equal(slices.find(x=>x.key==="power")?.from,"shaken_power");
    assert.equal(slices.find(x=>x.key==="privacy")?.from,"alarmed_watched");
    directPower(e,"gift-now",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:60}]});
    await s.drain();
    assert.deepEqual(stage(log(e)),slices);
    const frame=characterFrame(view(e),life,cue);
    assert.match(JSON.stringify(frame.data),/多了60元/);
    assert.doesNotMatch(JSON.stringify(frame.data),/candidate_transitions|wary_of_miracle|divine-resource|未来剧本/);
    const peers=ledger(view(e),life,"chinatsu",log(e));
    assert.ok(!peers.some(x=>x.tag==="unexpected"||x.channel==="player_claim"));
    const speech=log(e).find(x=>x.kind==="turn"&&x.cue.scene==="voice");
    assert.ok(speech?.kind==="turn"&&speech.result?.do.volume==="whisper");
    town.restore(e.snapshot());
    let wishes=0;
    s.wish({async respond(){wishes++;throw Error("应当走离线精确规则");}});
    assert.equal((await s.submit("local-gift","给澪20元")).status,"applied");
    assert.equal(wishes,0);
    assert.equal((await s.submit("impossible","让今天所有人都答应我的要求")).status,"unavailable");
    assert.equal(wishes,1);
  }finally{s.close();}
});

test("安静的同学也做日结。不同位置的阅读支撑同一变化，关闭日记与关闭成长互不越权",async()=>{
  const after="你习惯挤出一点时间读小说了。";
  const run=async(off:string)=>{
    const e=town.start(20261206,"aoniwa-opening"),s=bindMioSession(e,town);
    const days:string[]=[],actions:string[]=[];
    let calls=0;
    try{
      s.ordinary({local:r=>r.data.mind===off,async respond(r){
        const p=JSON.parse(r.prompt);
        if(r.actor!=="shiori")return answer(r.data.mind==="growth"?{unchanged:true}:page);
        if(r.data.mind==="review"){
          days.push(p.date);
          const fact=p.today.find((v:Source)=>v.tag===(p.date.endsWith("09")?"read":"library-read")&&v.phase==="complete");
          return answer({...page,growth_clues:fact?[{topic:"读书"+days.length,text:"又读了几页",source_ids:[fact.id]}]:[]});
        }
        calls++;
        const all:Source[]=[...p.evidence,...p.other_experiences];
        const rows=[...new Map(all.filter(v=>v.practice==="reading").reverse().map(v=>[String(v.at).slice(0,10),v])).values()].reverse().slice(0,3);
        actions.push(...rows.map(x=>x.tag!));
        return answer({unchanged:false,patches:[{slot:"habits_and_interests",base_version:1,after,
          evidence_ids:rows.map(v=>v.id),reason:"一连多天主动读书。",influence:{key:"detective",direction:"more"}}]});
      }});
      s.enablePairs();
      for(let i=7;i<=13;i++){
        e.advanceVirtual(at(i,0)-e.nowMs);
        await s.settleOfflineDay(e.nowMs);
      }
      const back=town.restore(readManualSave(writeManualSave(e.snapshot())));
      const publicFrame=characterFrame(view(back),life,{actor:"shiori",scene:"peer",peer:"rina",key:"hi",reason:"碰见"});
      assert.equal(days.length,off==="review"?0:7);
      assert.equal(calls,off==="growth"?0:1);
      assert.equal(publicFrame.system.includes(after),off!=="growth");
      if(!off)assert.deepEqual(actions,["library-read","library-read","read"]);
      return lifeActor(view(back),"shiori").traits.detective!;
    }finally{s.close();}
  };
  const original=await run("growth");
  assert.equal(await run(""),original+1);
  assert.equal(await run("review"),original+1);
});

test("性格演变需要自己的选择，跨关系和场合；新习惯并存，反复只改指定的那一段",()=>{
  const end=at(35,18),day=Math.floor(end/DAY_MS),start=at(6,18),timeline="t",actor="chinatsu";
  const social:Source[]=[7,12,18,24,31].map((d,i)=>({id:"x"+i,at:at(d,17),kind:"speech",channel:"lived",chosen:true,
    text:"我有不同的想法。",site:i%2?"park":"classroom",peer:i%2?"lead":"rina"}));
  const event:Source={id:"failed",at:at(32,17),kind:"appointment",channel:"lived",consequence:true,text:"这次没能赴约。"};
  const packet=(rows:Source[])=>growth(actor,day,start,[],rows)!;
  const propose=(rows:Source[],slot="core_values")=>revision({unchanged:false,patches:[{slot,base_version:1,
    after:"你逐渐不愿只顾别人高兴，也会担心和她们闹僵。",reason:"反复权衡。",evidence_ids:rows.map(s=>s.id)}]},packet(rows));
  assert.throws(()=>propose(social.map(s=>({...s,peer:"lead"})),"social_style"));
  assert.throws(()=>propose(social.map(s=>({...s,site:"classroom"})),"social_style"));
  assert.ok(propose(social,"social_style"));
  assert.throws(()=>propose(social));
  assert.throws(()=>propose([...social.map((s,i)=>({...s,at:at(23+i,18)})),event]));
  const patch=propose([...social,event])!;
  const passive:Source[]=social.map(({at,id})=>({id,at,channel:"lived",kind:"activity",tag:"morning-class",text:"上午上课"}));
  assert.throws(()=>propose(passive,"habits_and_interests"));
  const entry={v:3 as const,actor:"chinatsu" as const,day,at:end,timeline,kind:"growth" as const};
  const entries:Entry[]=[{...entry,id:"a",patch},{...entry,id:"b",patch:{...patch,base_version:2,slot:"habits_and_interests",after:"你常去跑步。"}},
    {...entry,id:"c",patch:{...patch,base_version:3,slot:"habits_and_interests",after:"你喜欢烤面包。"}},
    {...entry,id:"d",patch:{...patch,base_version:4,revises:"a",after:"你开始退缩了，偶尔还会说出不同的意见。"}}];
  assert.match(personal(entries,actor,end).habits,/跑步[\s\S]*烤面包[\s\S]*退缩/);
  assert.ok(!personal(entries,actor,end).habits.includes(patch.after));
  assert.equal(personal(entries.slice(0,1),actor,end).version,2);
  assert.equal(personal(entries,"rina",end).habits,"");
});

test("新边界可以收紧，同一笔赠予不能在后续节点重复推进能力判断",()=>{
  const atMs=at(9,13,6);
  const data:Source[]=[
    {id:"call",at:atMs,channel:"player_claim",kind:"speech",text:"给你六十元"},
    {id:"gift",at:atMs+60000,tag:"unexpected",channel:"lived",kind:"event",text:"多了60元"},
    {id:"stop-out",at:atMs+120000,channel:"lived",kind:"speech",text:"别看我家。"}
  ];
  const prior:Entry={v:3,at:atMs+60000,actor:"lead",id:"j",timeline:"x",kind:"judge",observations:0,through:"gift",
    changes:[{dimension:"power",from:"coincidence",to:"shaken_power",reason:"应验",evidence_ids:["call","gift"]}]};
  const packet=judgment([prior],data)!;
  const update=judge({changes:[
    {dimension:"power",from:"shaken_power",to:"wary_of_miracle",reason:"重复",evidence_ids:["call","gift"]},
    {dimension:"privacy",from:"untested",to:"alarmed_watched",reason:"不愿被看",evidence_ids:["stop-out"]}
  ]},packet);
  assert.deepEqual(update.map(x=>x.dimension),["privacy"]);
  const later=[...data,{...data[1]!,id:"rain",tag:"weather",at:atMs+180000},
    ...Array.from({length:40},(_,i)=>({...data[2]!,at:atMs+240000+i,id:i+"-out",text:i===39?"再帮我一次就好了。":"先写作业。"}))];
  const p=judgment([prior],later,true)!;
  const change={dimension:"power",from:"shaken_power",to:"leaning_on_miracle",reason:"不同场合亲历了两次，后来开始期待。"};
  assert.throws(()=>judge({changes:[{...change,evidence_ids:["rain","39-out"]}]},p));
  assert.equal(judge({changes:[{...change,evidence_ids:["rain","gift","39-out"]}]},p)[0]?.to,change.to);
});

test("未启用或失败的裁判不消耗证据，下次仍可判断；明确不变才推进游标",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  e.advanceVirtual(at(9,13,5)-e.nowMs);
  const judgments=()=>log(e).filter(x=>x.kind==="judge");
  let status="disabled",calls=0;
  try {
    s.ordinary({local:r=>status==="disabled"&&r.data.mind==="judge",async respond(r){
      if(r.data.mind!=="judge")return answer(ordinary);
      calls++;
      if(status==="failed")throw Error("fixture");
      return answer({changes:[]});
    }});
    await s.say("别再看了。");
    assert.equal(calls,0);assert.equal(judgments().length,0);
    status="failed";
    await s.say("别盯着。");
    assert.equal(calls,1);assert.equal(judgments().length,0);
    status="enabled";
    await s.say("先停一下。");
    assert.equal(calls,2);assert.equal(judgments().length,1);
    town.restore(e.snapshot());
  }finally{s.close();}
});

test("关闭和失败不冒充同学已经回应；重连当刻仍在场的本人能接话",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  e.advanceVirtual(at(7,7,53)-e.nowMs);
  const turns=()=>log(e).filter(x=>x.kind==="turn");
  try{
    let calls=0;
    for(const status of ["disabled","failure","enabled"]){
      s.ordinary({local:()=>status==="disabled",async respond(){
        calls++;
        if(status==="failure")throw Error("fixture");
        return answer({...ordinary,say:""});
      }});
      s.enablePairs();await s.drain();
      if(status!=="enabled")assert.equal(turns().at(-1)?.result,null);
    }
    assert.equal(calls,2);
    assert.equal(turns().length,3);
    assert.equal(new Set(turns().map(t=>t.cue.key)).size,1);
    assert.equal(turns().at(-1)?.result?.say,"");
    town.restore(e.snapshot());
  }finally{s.close();}
});

test("周审失败不写不变回执，次日可用新证据再审",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  let attempts=0;
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="review")return answer(page);
      if(r.data.mind==="growth"){
        if(!attempts++)throw Error("fixture");
        return answer({unchanged:true});
      }
      return answer(ordinary);
    }});
    for(let i=7;i<=14;i++){
      e.advanceVirtual(at(i,0)-e.nowMs);
      await s.settleOfflineDay(e.nowMs);
      assert.equal(log(e).filter(e=>e.kind==="growth").length,i===14?1:0);
    }
    assert.equal(attempts,2);
    town.restore(e.snapshot());
  }finally{s.close();}
});

test("三天真实行动支持一次周审；保留旧版、同期反例，拒绝抢写和伪造年龄",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town),calls:TaskRequest[]=[];
  const changed="你这几天又常常抽空画速写，哪怕只是随手画几笔。";
  try{
    s.ordinary({async respond(r){
      calls.push(r);
      const p=JSON.parse(r.prompt);
      if(r.data.mind==="review"){
        const fact=p.today.find((x:Source)=>x.tag==="sketch"&&x.channel==="lived"&&x.text.includes("完成"));
        return answer({...page,diary:"没能每天坚持下去。",growth_clues:fact?[{topic:"速写",text:"抽空画了几笔",source_ids:[fact.id]}]:[]});
      }
      if(r.data.mind==="growth"){
        const patch={slot:"habits_and_interests",base_version:1,after:changed,evidence_ids:p.evidence.map((v:Source)=>v.id),reason:"多次做了同类选择。"};
        return answer({unchanged:false,patches:[patch]});
      }
      return answer(ordinary);
    }});
    for(let i=7;i<=13;i++){
      const end=at(i,0);
      e.advanceVirtual(end-e.nowMs);
      await s.settleOfflineDay(end);
    }
    const entries=log(e);
    assert.equal(calls.filter(r=>r.data.mind==="growth").length,1);
    assert.equal(calls.filter(r=>r.data.mind==="review").length,7);
    assert.equal(calls.filter(r=>r.data.mind==="solo").length,0);
    const audit=JSON.parse(calls.find(r=>r.data.mind==="growth")!.prompt);
    assert.ok(audit.other_context.some((x:Source)=>x.text.includes("没能")));
    const reviewed=entries.find(e=>e.kind==="growth")!;
    assert.equal(reviewed.kind,"growth");
    assert.ok(audit.other_context.some((x:Source)=>x.id==="d-lead-"+reviewed.day),"提前触发的周审也有当天日记");
    assert.equal(personal(entries,"lead",e.nowMs).version,2);
    const back=town.restore(e.snapshot());
    const after=characterFrame(view(back),life,cue).system;
    assert.ok(after.includes(changed)&&after.includes("十四岁父母离婚")&&after.includes("发火有用吗"));
    const packet=growth("lead",Math.floor(at(9,0)/DAY_MS)-1,interactionView(e).since,entries.filter(x=>x.kind==="review"),
      ledger(view(e),life,"lead",entries));
    assert.ok(packet);
    const patch={slot:"habits_and_interests",base_version:1,evidence_ids:packet.positive.map(x=>x.id),after:changed,reason:"有依据"};
    for(const bad of [{...patch,after:"你已经二十五岁了。"},{...patch,base_version:3},{...patch,evidence_ids:["fake"]}])
      assert.throws(()=>revision({unchanged:false,patches:[bad]},packet));
  }finally{s.close();}
});

test("个人候选真正排入日程，取消只动本人安排；关闭的功能完全不发请求",async()=>{
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual(at(7,13,5)-e.nowMs);
  const s=bindMioSession(e,town);
  try{
    let calls=0;
    s.ordinary({async respond(r){
      calls++;
      const candidates=JSON.parse(r.prompt).candidates;
      return answer({...ordinary,do:{action:candidates.find((x:{candidateId:string})=>x.candidateId.startsWith(calls===1?"plan_solo":"cancel_")).candidateId}});
    },local:r=>r.data.mind!=="voice"});
    await s.say("放学做什么？");
    const job=Object.keys(storyView(e).active).find(id=>id.startsWith("pair-mind-"));
    assert.ok(job);town.restore(e.snapshot());
    await s.say("不去了？");
    assert.equal(storyView(e).archive[job]?.status,"canceled");
    assert.equal(calls,2);
    town.restore(e.snapshot());
    s.ordinary({local:()=>true,async respond(){calls++;throw Error("不应有请求");}});
    await s.say("还在吗？");
    assert.equal(calls,2);
    assert.equal(latestTurn(e).reply,null);
    assert.equal(latestTurn(e).silence,undefined);
  }finally{s.close();}
});

test("同一个清晨：各自决定出勤、放下本人的目标或自定日程；缺课到点才结算",async()=>{
  const e=town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(at(7,5)-e.nowMs);
  const day=Math.floor(e.nowMs/DAY_MS),s=bindMioSession(e,town);
  const seen=new Set<string>(),status=(actor:string)=>lifeActor(view(e),actor).plans[day+":morning-class"];
  try{
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt);
      if(!p.缘由?.includes("早上醒来"))return answer({mind:"",say:""});
      const actor=r.actor!;
      seen.add(actor);
      const doIt=actor==="shiori"?{plan:{with:"self",activity:"listen-music",when:"2026-12-07 19:33"}}:
        {action:actor==="chinatsu"?"drop_goal":"skip_day"};
      return answer({mind:"我想过了。",say:"",do:doIt});
    }});
    s.enablePairs();
    await s.advance(at(7,7)-e.nowMs);
    assert.deepEqual(seen,new Set(["lead","rina","shiori","chinatsu"]));
    assert.equal(status("rina"),undefined);
    const story=storyView(e),own=lifeActor(view(e),"chinatsu").development!.focus!;
    assert.equal(story.archive[own.id]?.status,"canceled");
    assert.ok(story.facts.some(f=>f.tag==="intention-put-aside"&&f.chain===own.id));
    const loaded=town.restore(readManualSave(writeManualSave(e.snapshot())));
    assert.deepEqual(lifeActor(view(loaded),"rina").skipping,lifeActor(view(e),"rina").skipping);
    e.advanceVirtual(at(7,21)-e.nowMs);
    for(const actor of seen)assert.equal(status(actor),["rina","lead"].includes(actor)?"missed":"on-time");
    const booking=log(e).find(x=>x.kind==="turn"&&x.actor==="shiori"&&x.booking);
    assert.ok(booking?.kind==="turn"&&booking.booking);
    assert.ok(storyView(e).facts.some(f=>f.tag==="appointment-started"&&f.chain===booking.booking!.id&&f.at===at(7,19,33)));
    assert.ok(ledger(view(e),life,"shiori",log(e)).some(x=>x.tag==="pair-done"));
    assert.ok(!ledger(view(e),life,"lead",log(e)).some(x=>x.tag==="pair-done"));
    town.restore(e.snapshot());
  }finally{s.close();}
});

test("自定时间的当面邀约：同意后仍能爽约；另一人事前不知道，事后不能算共同完成",async()=>{
  const e=town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(at(7,16,30)-e.nowMs);
  const s=bindMioSession(e,town);
  try{
    let round=0,accepted="";
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt),mind="";
      if(r.data.mind==="peer"&&round++===0)return answer({mind,say:"明天十二点四十八，一起吃饭吗？",
        do:{beat:"open",plan:{activity:"lunch-seat",when:"2026-12-08 12:48",with:"peer"}}});
      if(r.data.mind==="peer"&&round===2){
        accepted=p.candidates.find((x:{candidateId:string})=>x.candidateId==="accept_invite")?.label;
        return answer({mind,say:"嗯。",do:{action:"accept_invite",confirm:"accept"}});
      }
      if(r.data.mind==="review")return answer(page);
      const choice=r.actor==="rina"&&p.缘由?.includes("快到约好")&&p.candidates.find((x:{candidateId:string})=>x.candidateId.startsWith("no_show_"));
      return answer({mind,say:"",do:choice?{action:choice.candidateId}:null});
    }});
    s.enablePairs();
    await s.advance(at(8,12,7)-e.nowMs);
    const chain=Object.values(storyView(e).active).find(c=>c.id.startsWith("pair-mind-"))!;
    assert.match(accepted,/2026-12-08 12:48/);
    assert.deepEqual(chain.slot?.actors,["chinatsu","rina"]);
    assert.deepEqual(chain.slot?.absent,["rina"]);
    const other=characterFrame(view(e),life,{actor:"chinatsu",scene:"solo",reason:"午饭",key:"test"});
    assert.equal(other.data.现场.约定[0]?.状态,"已约好，还没出发");
    assert.ok(!other.sources.some(x=>x.text.includes("决定不去")));
    const back=town.restore(readManualSave(writeManualSave(e.snapshot())));
    back.advanceVirtual(at(8,13,8)-back.nowMs);
    const facts=storyView(back).facts.filter(f=>f.chain===chain.id);
    assert.ok(facts.some(f=>f.tag==="pair-missed"&&f.at===at(8,12,48)));
    assert.ok(!facts.some(f=>f.tag==="pair-done"||f.tag==="appointment-started"));
    town.restore(back.snapshot());
  }finally{s.close();}
});

test("本机和在线日记归属同一个睡前日期，回看不会把次日补写提前",async()=>{
  for(const mode of ["off","failed","online"]){
    const e=town.start(19,"aoniwa-opening"),s=bindMioSession(e,town);
    const midnight=(Math.floor(e.nowMs/DAY_MS)+1)*DAY_MS;
    e.advanceVirtual(midnight-e.nowMs-60000);
    let calls=0;
    try{
      s.ordinary({local:r=>mode==="off"&&r.data.mind==="review",async respond(){
        calls++;if(mode==="failed")throw Error("模拟失败");return answer(page);
      }});
      await s.advance(60000);
      assert.equal(calls,mode==="off"?0:1);
      const copy=town.restore(readManualSave(writeManualSave(e.snapshot())));
      const events=ledger(view(copy),life,"lead",log(copy));
      const rows=events.filter(x=>x.kind==="diary");
      assert.deepEqual(rows.map(x=>x.at),[midnight-1]);
      const hits=(date:string)=>{
        const result=lookup({tool:"recall_memory",query:date+" 睡前日记",days_back:3},events,midnight);
        return result.status==="ok"?result.records.filter(x=>x.kind==="diary").length:0;
      };
      assert.equal(hits("2026-12-06"),1);assert.equal(hits("2026-12-07"),0);
      assert.ok(!ledger(view(copy),life,"lead",log(copy),midnight-2).some(x=>x.kind==="diary"));
    }finally{s.close();}
  }
});
