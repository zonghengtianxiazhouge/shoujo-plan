import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { recallPool,rehearsal,evokes } from "../src/interaction/mind/recollection.ts";
import { lookup } from "../src/interaction/mind/protocol.ts";
import { ledger,personal } from "../src/interaction/mind/memory.ts";
import { judgment,judge,stage } from "../src/interaction/mind/review.ts";
import { COMMIT,NOTE,log,type Entry,type Source } from "../src/interaction/mind/types.ts";
import type { Decision } from "../src/interaction/mind/runtime.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { at,town } from "./fixtures/lived-stories.ts";

const pair=(day:number,id:string):Source[]=>[
  {id:id+"-in",at:at(day,19,35),channel:"player_claim",kind:"speech",text:"是我"},
  {id:id+"-out",at:at(day,19,35),channel:"lived",kind:"speech",text:"我说：嗯"}
];
const guard={dimension:"guard" as const,from:"closed_polite",to:"cracked_wary",reason:"测试",evidence_ids:["b-in","b-out"]};
const privacy={dimension:"privacy" as const,from:"guarded_rules",to:"respected_space",reason:"测试",evidence_ids:["b-in"]};

test("同日重复来话、仅澪跨日出声都不能卸防或放松隐私；两个来话日只开放候选",()=>{
  const ruled:Entry={v:3,actor:"lead",timeline:"t",id:"j",at:at(6,19,35),kind:"judge",dayGate:true,through:"a-out",
    changes:[{...privacy,from:"untested",to:"guarded_rules",evidence_ids:["a-in"]}]};
  const ask=(day:number)=>judgment([ruled],[...pair(6,"a"),...pair(day,"b")],true)!;
  for(const packet of [ask(6),judgment([ruled],[...pair(6,"a"),...pair(6,"b"),pair(7,"c")[1]!],true)!]){
    for(const change of [guard,privacy])assert.throws(()=>judge({changes:[change]},packet));
    assert.equal(judge({changes:[{...guard,to:"re_closed"}]},packet)[0]?.to,"re_closed");
  }
  const next=ask(7);
  assert.deepEqual(judge({changes:[]},next),[]);
  assert.throws(()=>judge({changes:[{...guard,to:"thawed_honest"}]},next));
  assert.throws(()=>judge({changes:[{...guard,evidence_ids:["b-in"]}]},next));
  assert.deepEqual(judge({changes:[guard,privacy]},next),[guard,privacy]);
  const cracked:Entry={...ruled,id:"j2",at:at(7,19,35),through:next.through,changes:[guard,privacy]};
  const later=judgment([ruled,cracked],[...next.evidence,...pair(8,"c")],true)!;
  const thaw={...guard,from:"cracked_wary",to:"thawed_honest",evidence_ids:["c-in","c-out"]};
  assert.deepEqual(judge({changes:[thaw]},later),[thaw]);
});

test("v3 首晚旧裁决可读，同样的首晚变更写进新版快照则拒绝恢复",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  let ids:string[]=[];
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge"){
        ids=JSON.parse(r.prompt).recent_evidence.map((v:Source)=>v.id);
        return {text:'{"changes":[]}'};
      }
      return {text:JSON.stringify({mind:"",say:"嗯",do:null,mood:null})};
    }});
    e.advanceVirtual(at(6,18,50)-e.nowMs);
    await s.say("喂");await s.say("是我");
    const save=e.snapshot();
    const note=save.journal.find(h=>h.id===NOTE&&(h.payload as Entry).kind==="judge")!.payload as Entry;
    const decision=save.journal.find(h=>h.id===COMMIT&&(h.payload as Decision).kind==="judge")!.payload as Decision;
    assert.ok(note.kind==="judge"&&note.dayGate);
    note.changes=[{...guard,evidence_ids:ids}];
    decision.value={changes:[{...guard,evidence_ids:ids}]};
    assert.throws(()=>town.restore(save));
    delete note.dayGate;
    const copy=town.restore(save);
    assert.equal(stage(log(copy)).find(x=>x.key==="guard")?.from,"cracked_wary");
  }finally{s.close();}
});

test("日结的同一提醒时机可以有几件事；合并重复项，只触发一次，不波及其他时机",()=>{
  const call={remind:"evening",text:"七点半"},budget={remind:"evening",text:"饭钱"};
  const work={remind:"next_free",text:"习题"};
  const entry:Entry={v:3,actor:"lead",timeline:"t",at:at(11,0),id:"review",kind:"review",
    day:Math.floor(at(10,0)/86400000),value:{diary:"日记",memory_cards:[],growth_clues:[],friend_updates:[],
      mood_and_concerns:{drop_moods:[],keep_concerns:[call,budget,work,call]}}};
  const entries:Entry[]=[entry];
  const waiting=()=>personal(entries,"lead",at(11,19,35)).concerns.map(c=>c.text);
  assert.deepEqual(waiting(),[call.text,budget.text,work.text]);
  assert.deepEqual(personal(entries,"chinatsu",at(11,19,35)),personal([],"chinatsu",at(11,19,35),entry.at));
  const turn:Entry={v:3,actor:"lead",timeline:"t",at:at(11,19,35),id:"t",kind:"turn",place:"room",
    cue:{actor:"lead",scene:"solo",key:"solo-review",reason:call.text,remind:"evening"},
    result:{say:"",mind:"",mood:null,do:{action:null,volume:"normal",beat:"drop",concern:null}}};
  entries.push(turn);
  assert.deepEqual(waiting(),[work.text]);
  turn.result!.do.concern=budget;
  assert.deepEqual(waiting(),[work.text,budget.text]);
});

test("同一份日结：两名同学与两组独处各唤起一次；沉默、旧键和读档都不丢下一组",async()=>{
  const concerns=[{remind:"evening",text:"七点半"},{remind:"evening",text:"饭钱"},
    {remind:"tomorrow",text:"习题"},{remind:"chinatsu",text:"分组"},{remind:"rina",text:"署名"}];
  const frames:string[][]=[];
  const port:TaskPort={async respond(r){
    const kind=r.data.mind;
    if(kind==="solo")frames.push(JSON.parse(r.prompt).挂念.map((c:{text:string})=>c.text));
    return {text:JSON.stringify(kind==="review"?{diary:"日记",memory_cards:[],friend_updates:[],growth_clues:[],
      mood_and_concerns:{drop_moods:[],keep_concerns:concerns}}:kind==="judge"?{changes:[]}:
      {mind:"",say:kind==="voice"?"嗯":"",mood:null,do:null})};
  }};
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  const save=(engine:typeof e)=>readManualSave(writeManualSave(engine.snapshot()));
  const reminders=(engine:typeof e)=>log(engine).filter(t=>t.kind==="turn")
    .filter(t=>t.actor==="lead"&&t.cue.remind);
  try{
    s.ordinary(port);
    e.advanceVirtual(at(6,18,50)-e.nowMs);
    await s.say("喂");
    e.advanceVirtual(at(7,0)-e.nowMs);
    await s.settleOfflineDay(e.nowMs);
    e.advanceVirtual(at(7,7,53)-e.nowMs);
    s.enablePairs();
    await s.advance(4*60000);
    assert.deepEqual(reminders(e).map(t=>t.cue.peer),["chinatsu","rina"]);
    e.advanceVirtual(at(7,18,5)-e.nowMs);
    await s.drain();
    assert.deepEqual(frames,[["七点半","饭钱","习题"]]);
    assert.deepEqual(personal(log(e),"lead",e.nowMs).concerns.map(c=>c.remind),["tomorrow"]);
    const first=reminders(e).at(-1)!;
    assert.equal(first.cue.remind,"evening");
    assert.equal(first.result?.say,"");
    for(const legacy of [false,true]){
      const snapshot=save(e);
      if(legacy)for(const h of snapshot.journal){
        if(h.id!==NOTE&&h.id!==COMMIT)continue;
        const d=h.payload as Entry|Decision;
        if(d.kind==="turn"&&d.cue.remind==="evening")d.cue.key=d.cue.key.split(":")[0]!;
      }
      const back=town.restore(snapshot),session=bindMioSession(back,town);
      frames.length=0;
      try{
        session.ordinary(port);
        await session.advance(60000);
        assert.equal(frames.length,0);
        await session.advance(5*60000);
        assert.deepEqual(frames,[["习题"]]);
        const done=town.restore(save(back)),turns=reminders(done);
        assert.deepEqual(turns.map(t=>t.cue.remind),["chinatsu","rina","evening","tomorrow"]);
        assert.equal(turns.at(-1)?.result?.say,"");
        if(!legacy)assert.equal(new Set(turns.map(t=>t.cue.key)).size,4);
        assert.deepEqual(personal(log(done),"lead",done.nowMs).concerns,[]);
        const again=bindMioSession(done,town);
        try{
          again.ordinary(port);
          await again.advance(30*60000);
          assert.deepEqual(frames,[["习题"]]);
        }finally{again.close();}
      }finally{session.close();}
    }
  }finally{s.close();}
});

test("隔夜卡保留写入时间，正式来话和翻查中分别标注原话时间与来源，不认作履约",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  const phrase="说到做到",query={tool:"recall_memory",query:"前天 "+phrase,days_back:7};
  let source="";
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      if(r.data.mind==="review"){
        source=JSON.parse(r.prompt).today.find((x:Source)=>x.channel==="player_claim").id;
        return {text:JSON.stringify({diary:"日记",friend_updates:[],growth_clues:[],
          mood_and_concerns:{drop_moods:[],keep_concerns:[]},
          memory_cards:[{text:phrase,quote_id:source,source_ids:[source],scene_tag:null}]})};
      }
      return {text:JSON.stringify({say:"嗯",mind:"",do:null,mood:null})};
    }});
    e.advanceVirtual(at(6,18,50)-e.nowMs);
    await s.say(phrase);
    e.advanceVirtual(at(7,0)-e.nowMs);
    await s.settleOfflineDay(e.nowMs);
    assert.ok(source.endsWith("-in"));
  }finally{s.close();}
  const back=town.restore(readManualSave(writeManualSave(e.snapshot())));
  back.advanceVirtual(at(8,19)-back.nowMs);
  const session=bindMioSession(back,town);
  const origin={原话:{id:source,at:"2026-12-06 18:50",channel:"player_claim"},写卡时间:"2026-12-07 00:00"};
  const requests:string[]=[];
  try{
    session.ordinary({async respond(r){
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      requests.push(r.prompt);
      return {text:JSON.stringify(requests.length===1?query:{say:"",mind:"",do:null,mood:null})};
    }});
    await session.say("是我");
    assert.equal(requests.length,2);
    const initial=JSON.parse(requests[0]!),found=JSON.parse(requests[1]!).翻书结果[0].result.records;
    assert.equal(initial.想起,phrase);
    assert.deepEqual(initial.想起的引语出处,origin);
    assert.equal(found[0].id,source);
    const card=found.find((x:Source)=>x.kind==="card");
    assert.deepEqual(card.引语出处,origin);
    assert.equal(card.at,origin.写卡时间);
    const r=view(back),life=town.config.life,sources=ledger(r,life,"lead",log(back));
    const own=lookup({tool:"query_own_record",kind:"speech",date:"2026-12-06"},sources,back.nowMs);
    assert.ok(own.status==="ok"&&own.records.some(x=>x.id===source&&x.channel==="player_claim"));
    assert.ok(!sources.some(x=>x.kind==="appointment"&&x.text.includes(phrase)));
    assert.equal(sources.find(x=>x.id===card.id)?.at,at(7,0));
    const peer=characterFrame(r,life,{actor:"chinatsu",scene:"peer",peer:"lead",key:"test",reason:"碰见"});
    assert.ok(!JSON.stringify(peer).includes(phrase)&&!JSON.stringify(peer).includes(source));
    assert.equal(lookup(query,peer.sources,back.nowMs).status,"not_found");
    back.advanceVirtual(at(15,19)-back.nowMs);
    const later=characterFrame(view(back),life,{actor:"lead",scene:"voice",key:"test",reason:"来话",incoming:["是我"]});
    assert.match(later.data.想起!,/第一次听见/);
    assert.doesNotMatch(JSON.stringify(later),/说到做到/);
    assert.equal(lookup({...query,query:phrase,days_back:60},later.sources,back.nowMs).status,"not_found");
    assert.equal(lookup({tool:"query_own_record",kind:"speech",date:"2026-12-06"},sources,back.nowMs).status,"not_found");
    assert.ok(ledger(view(back),life,"lead",log(back)).some(s=>s.id===source&&s.text===phrase));
  }finally{session.close();}
});

test("限定日期不以归档日替代引语日；混合、断链、同名、旧卡及窗口外证据不猜来源",()=>{
  const line:Source={id:"claim",kind:"speech",channel:"player_claim",at:at(6,18,50),text:"说到做到"};
  const card:Source={id:"card",kind:"card",channel:"personal",at:at(7,0),text:line.text,
    quote_id:line.id,source_ids:[line.id]};
  const find=(query:string,items=[line,card],days_back=3)=>{
    const result=lookup({tool:"recall_memory",query,days_back},items,at(8,0));
    return result.status==="ok"?result.records:[];
  };
  assert.equal(find(line.text)[0]?.at,card.at);
  assert.deepEqual(find("12月6日 说到做到").map(s=>s.id),["claim","card"]);
  for(const q of ["12月7日","12月7日 说到做到","昨天 说到做到"])assert.deepEqual(find(q),[]);
  const {quote_id,...old}=card;
  for(const items of [[line,old],[line,{...card,source_ids:["other"]}],[line,{...card,source_ids:[line.id,"other"]}],
    [card],[line,line,card],[{...line,kind:"mind" as const},card],[{...line,at:at(7,2)},card]]){
    const match=find(line.text,items).find(s=>s.id===card.id);
    assert.ok(match&&!match.引语出处);
    for(const day of ["12月6日","12月7日"])assert.ok(!find(day,items).some(s=>s.id===card.id));
  }
  const narrow=find(line.text,[line,card],1);
  assert.equal(narrow.length,1);
  assert.equal(narrow[0]!.id,card.id);
  assert.equal(narrow[0]!.引语出处,undefined);
  assert.deepEqual(find("昨天",[line,card],1),[]);
});

test("记忆可跨年，复想延长印象，不恢复原话；别让最近的琐事挤掉重要往事",()=>{
  const line:Source={id:"a",at:at(31,18),kind:"speech",channel:"heard_direct",text:"读完雾灯了。",peer:"lead"};
  const query={tool:"recall_memory",query:"12月31日 澪",days_back:30};
  assert.equal(lookup(query,[line],at(32,7)).status,"ok");
  const card:Source={...line,id:"b",kind:"card",channel:"personal",source_ids:["a"],quote_id:"a",tag:"rain",
    gist:"那场雨里聊起小说，心里很踏实。",site:"library"};
  const later=at(55,18);
  assert.deepEqual(recallPool([line,card],later),[]);
  const t:Entry={v:3,timeline:"t",id:"c",actor:"shiori",at:at(40,18),kind:"turn",cue:{key:"c",actor:"shiori",scene:"solo",reason:"读书"},
    place:"library",result:{say:"",mind:"嗯",mood:null,do:{action:null,beat:"drop",volume:"normal",concern:null}},recalled:["b"]};
  const touched=rehearsal([t,t,{...t,result:null,at:at(41,18)}],"shiori",later);
  assert.equal(touched.get("b")?.count,1);
  assert.equal(rehearsal([t],"lead",later).size,0);
  const pool=recallPool([line,card],later,touched);
  assert.equal(pool[0]?.text,card.gist);
  assert.equal(pool[0]?.faded,true);
  assert.doesNotMatch(JSON.stringify(pool),/读完雾灯/);
  assert.equal(lookup(query,pool,later).status,"not_found");
  const major=recallPool([line,{...card,salient:true},{...card,id:"d",text:"饮料机修好了。",at:later,source_ids:[]}],later);
  for(const cue of [{site:"library"},{weather:"rain"},{nearby:["lead" as const]}])
    assert.equal(evokes(major,later,new Map(),{voice:false,site:null,nearby:[],...cue})?.id,"b");
});

test("没有挂念也能在次日碰面想起小说；自己的误会不代替同学同意",async()=>{
  const e=town.start(20261206,"aoniwa-opening"),s=bindMioSession(e,town),thoughts:string[]=[];
  e.advanceVirtual(at(7,7,39)-e.nowMs);
  try{
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt);
      if(r.data.mind==="review"){
        const source=p.today.find((x:Source)=>x.channel==="heard_direct"&&x.text.includes("雾灯"));
        return {text:JSON.stringify({diary:"今天。",growth_clues:[],friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},
          memory_cards:r.actor==="lead"&&source?[{text:"千夏答应借我《雾灯》。",source_ids:[source.id],scene_tag:"novel"}]:[]})};
      }
      if(r.data.mind==="peer"&&r.actor==="lead"&&e.nowMs>=at(8,0))thoughts.push(p.想起);
      const say=r.data.mind==="peer"&&e.nowMs<at(8,0)?r.actor==="chinatsu"?"读完《雾灯》了。":"别剧透。":"";
      return {text:JSON.stringify({mind:"",mood:null,do:{beat:"drop"},say})};
    }});
    s.enablePairs();
    await s.advance(at(8,8,40)-e.nowMs);
    assert.deepEqual(thoughts,["千夏答应借我《雾灯》。"]);
    const back=town.restore(readManualSave(writeManualSave(e.snapshot()))),entries=log(back);
    const prompted=entries.filter(t=>t.kind==="turn"&&t.cue.memory);
    assert.equal(prompted.length,1);
    const t=prompted[0];
    assert.ok(t?.kind==="turn"&&t.cue.peer==="chinatsu"&&t.cue.memory&&t.recalled?.includes(t.cue.memory));
    assert.ok(!ledger(view(back),town.config.life,"chinatsu",entries).some(x=>x.text.includes("答应借")));
    assert.ok(!entries.some(x=>x.kind==="heard"&&x.booking));
  }finally{s.close();}
});
