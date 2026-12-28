import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { json } from "../src/core/json.ts";
import { personal } from "../src/interaction/mind/memory.ts";
import { lookup } from "../src/interaction/mind/protocol.ts";
import { recallPool,evokes,memoryCard,recollection,rehearsal } from "../src/interaction/mind/recollection.ts";
import { nightly,review } from "../src/interaction/mind/review.ts";
import { type Decision } from "../src/interaction/mind/runtime.ts";
import { log,type Source,COMMIT,NOTE,type Entry } from "../src/interaction/mind/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { type TaskPort } from "../src/model/tasks.ts";
import { at,town } from "./fixtures/lived-stories.ts";
import { answer,arrive,life,own,page,rejectEdit,reload,reply,saved,voice,within } from "./fixtures/mind-session.ts";

const day=Math.floor(at(9,12)/DAY_MS);
const base={v:3 as const,timeline:"t",actor:"lead" as const,at:at(10,0),day};
const search=(items:Source[],now:number,query:string,days_back=7)=>{
  const result=lookup({tool:"recall_memory",query,days_back},items,now);
  return result.status==="ok"?result.records:[];
};

test("日期、词序、别名和活动名能定位原话；只给本人已听到的材料，不向未来借证",()=>{
  const t=at(9,19,30);
  const record:Source={id:"wanted",at:at(7,13,22),channel:"heard_direct",peer:"chinatsu",kind:"speech",text:"好啊。明天午休，食堂见。"};
  const recent=Array.from({length:24},(_,i)=>({...record,id:String(i),at:at(9,9,i),text:"一起去图书馆吗？"}));
  const lunch:Source={...record,id:"lunch",at:at(8,12,45),kind:"appointment",text:"在食堂同坐",tag:"lunch-seat"};
  const input=[record,lunch,...recent,{...record,id:"future",at:t+1}];

  const find=(query:string)=>search(input,t,query);
  for(const [query,id] of [["昨天中午千夏食堂","lunch"],["前天千夏到底怎么回你的来着？","wanted"],
    ["12月7日藤原千夏午休食堂","wanted"],["lunch-seat","lunch"]] as const)assert.equal(find(query)[0]?.id,id);
  assert.equal(find("千夏").length,16);
  assert.equal(find("昨天的外星飞船").length,0);
  assert.ok(!find("好啊").some(s=>s.id==="future"));
  const request={tool:"recall_memory",query:"好啊",days_back:2};
  assert.equal(lookup(request,[record],record.at-1).status,"not_found");
  assert.equal(lookup({...request,actor:"chinatsu"},[record],record.at).status,"not_found");
  assert.equal(lookup(request,[record],record.at).status,"ok");
  const p=nightly("lead",Math.floor(record.at/DAY_MS),[],[record]);
  assert.throws(()=>review({...page,memory_cards:[{text:"后来",source_ids:["tomorrow"]}]},p));
  assert.throws(()=>review({...page,friend_updates:[{peer:"rina",source_ids:[record.id],episode_slice:"今天",impression:"看法"}]},p));
  assert.throws(()=>review({...page,memory_cards:[{text:"片段",source_ids:[record.id],quote_id:"bad"}]},p));
});

test("日结记忆从活动继承地点，现场触发和查询共用证据，模型不能替它改地址",()=>{
  const event:Source={kind:"activity",id:"book",at:at(9,11),text:"完成看书",site:"library",channel:"lived"};
  const entry={text:"看完了。",gist:"很放松。",source_ids:["book"],scene_tag:null,quote_id:null};
  const evidence=nightly("lead",day,[],[event]);
  const value=review(json({...page,memory_cards:[entry]}),evidence);
  assert.throws(()=>review(json({...page,memory_cards:[{...entry,site:"classroom"}]}),evidence));
  const e:Entry={...base,id:"daily",kind:"review",value};
  const card=memoryCard(e,0);
  assert.equal(card.site,event.site);assert.equal(card.gist,entry.gist);

  assert.deepEqual(card.source_ids,entry.source_ids);
  for(const site of ["library","classroom"]){
    const context={nearby:[],voice:false,site};
    const found=recollection([e],"lead",at(12,11),context,true);
    assert.equal(found?.memory,site==="library"?card.id:undefined);
  }
});

test("隔夜引用原话而非履约，查询按原话日期，档案与记忆的保留时长不同",async()=>{
  const e=arrive(),phrase="说到做到",query={tool:"recall_memory",query:"前天 "+phrase,days_back:7};
  let source="";
  await within(e,async s=>{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return answer({changes:[]});
      if(r.data.mind!=="review")return reply("嗯");
      source=JSON.parse(r.prompt).today.find((x:Source)=>x.channel==="player_claim").id;
      return answer({...page,memory_cards:[{text:phrase,quote_id:source,source_ids:[source],scene_tag:null}]});
    }});
    await s.say(phrase);
    e.advanceVirtual(at(7,0)-e.nowMs);
    await s.settleOfflineDay(e.nowMs);
    assert.ok(source.endsWith("-in"));
  });
  const back=reload(e),requests:string[]=[];
  back.advanceVirtual(at(8,19)-back.nowMs);
  await within(back,async s=>{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return answer({changes:[]});
      requests.push(r.prompt);
      return requests.length===1?answer(query):reply("");
    }});
    await s.say("是我");
  });
  const origin={原话:{id:source,at:"2026-12-06 18:50",channel:"player_claim"},写卡时间:"2026-12-07 00:00"};
  assert.equal(requests.length,2);
  const initial=JSON.parse(requests[0]!),found=JSON.parse(requests[1]!).翻书结果[0].result.records;
  const card=found.find((x:Source)=>x.kind==="card");
  assert.equal(initial.想起,phrase);
  assert.deepEqual(initial.想起的引语出处,origin);
  assert.equal(found[0].id,source);
  assert.deepEqual(card.引语出处,origin);
  assert.equal(card.at,origin.写卡时间);
  const sources=own(back),record=()=>lookup({tool:"query_own_record",kind:"speech",date:"2026-12-06"},sources,back.nowMs);
  const match=record();
  assert.ok(match.status==="ok"&&match.records.some(x=>x.id===source&&x.channel==="player_claim"));
  assert.ok(!sources.some(x=>x.kind==="appointment"&&x.text.includes(phrase)));
  assert.equal(sources.find(x=>x.id===card.id)?.at,at(7,0));
  const peer=characterFrame(view(back),life,{actor:"chinatsu",scene:"peer",peer:"lead",key:"test",reason:"碰见"});
  assert.ok(!JSON.stringify(peer).includes(phrase)&&!JSON.stringify(peer).includes(source));
  assert.equal(lookup(query,peer.sources,back.nowMs).status,"not_found");
  back.advanceVirtual(at(15,19)-back.nowMs);
  const later=characterFrame(view(back),life,{...voice,incoming:["是我"]});
  assert.match(later.data.想起!,/第一次听见/);
  assert.doesNotMatch(JSON.stringify(later),/说到做到/);
  assert.equal(search(later.sources,back.nowMs,phrase,60).length,0);
  assert.equal(record().status,"not_found");
  assert.ok(own(back).some(s=>s.id===source&&s.text===phrase));
});

test("多根、缺根、重复或超窗的卡只能算片段，不能标为可核对的引语",()=>{
  const line:Source={id:"claim",kind:"speech",channel:"player_claim",at:at(6,18,50),text:"说到做到"};
  const card:Source={id:"card",kind:"card",channel:"personal",at:at(7,0),text:line.text,
    quote_id:line.id,source_ids:[line.id]};

  const find=(query:string,items=[line,card],days=3)=>search(items,at(8,0),query,days);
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

test("模糊记忆能触景但不露原话；短字重叠不误伤，完整复述要拦",()=>{
  const line:Source={at:at(9,13),id:"call",text:"好",channel:"player_claim",kind:"speech"};
  const later=at(19,9);
  const card:Source={kind:"card",at:at(10,0),channel:"personal",id:"entry",text:"好",
    salient:true,gist:"以后好好读书。",quote_id:line.id,source_ids:[line.id]};
  const pool=recallPool([line,card],later);
  assert.deepEqual(pool.map(x=>x.text),[card.gist]);
  assert.deepEqual(pool[0]!.source_ids,[line.id]);
  assert.ok(pool[0]!.faded&&!pool[0]!.quote_id);
  const context={voice:true,nearby:[],site:null};
  assert.equal(evokes(pool,later,new Map(),context)?.id,card.id);
  assert.equal(evokes(pool,later,new Map(),{...context,voice:false}),undefined);
  const phrase="带着第十七页来";
  const sources=[{...line,text:phrase},{...card,text:phrase,gist:"听见了"+phrase}];
  assert.ok(!JSON.stringify(recallPool(sources,later)).includes(phrase));

  assert.equal(search(sources,later,phrase,30).length,0);
});

test("跨年复想只延长印象而非引语，不同人物或失败回执不能虚增复想数",()=>{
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
  assert.deepEqual(pool.map(x=>[x.text,x.faded]),[[card.gist,true]]);
  assert.doesNotMatch(JSON.stringify(pool),/读完雾灯/);
  assert.equal(lookup(query,pool,later).status,"not_found");
  const major=recallPool([line,{...card,salient:true},{...card,id:"d",text:"饮料机修好了。",at:later,source_ids:[]}],later);
  for(const cue of [{site:"library"},{weather:"rain"},{nearby:["lead" as const]}])
    assert.equal(evokes(major,later,new Map(),{voice:false,site:null,nearby:[],...cue})?.id,"b");
});

test("同一时机合并重复项，失效的昨日提醒不覆盖今天挂念",()=>{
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

  const morning:Entry={...base,at:at(10,7),kind:"turn",cue:{...voice,remind:"read"},id:"new",place:"room",
    result:{say:"",mind:"",mood:null,do:{action:null,beat:"drop",volume:"normal",concern:{remind:"evening",text:"还书"}}}};
  const late:Entry={...base,kind:"review",id:"late",at:at(10,8),value:{...page,mood_and_concerns:{drop_moods:[],keep_concerns:[
    {remind:"read",text:"昨日的旧提醒"},{remind:"evening",text:"原安排"},{remind:"tomorrow",text:"带伞"}]}}};
  assert.deepEqual(personal([morning,late],"lead",at(10,9)).concerns.map(c=>c.text),["还书","带伞"]);
});

test("两次见面和两次独处分别唤起，读档不中断剩余组，破坏触发键则拒读",async()=>{
  const e=arrive(),frames:string[][]=[];
  const concerns=[{remind:"evening",text:"七点半"},{remind:"evening",text:"饭钱"},
    {remind:"tomorrow",text:"习题"},{remind:"chinatsu",text:"分组"},{remind:"rina",text:"署名"}];

  const reminders=(current:typeof e)=>log(current).filter(t=>t.kind==="turn").filter(t=>t.actor==="lead"&&t.cue.remind);
  const port:TaskPort={async respond(r){
    const kind=r.data.mind;
    if(kind==="solo")frames.push(JSON.parse(r.prompt).挂念.map((c:{text:string})=>c.text));
    if(kind==="review")return answer({...page,mood_and_concerns:{drop_moods:[],keep_concerns:concerns}});
    return kind==="judge"?answer({changes:[]}):reply(kind==="voice"?"嗯":"");
  }};
  await within(e,async s=>{
    s.ordinary(port);
    await s.say("喂");
    e.advanceVirtual(at(7,0)-e.nowMs);
    await s.settleOfflineDay(e.nowMs);
    e.advanceVirtual(at(7,7,53)-e.nowMs);
    s.enablePairs();
    await s.advance(4*MINUTE);
    assert.deepEqual(reminders(e).map(t=>t.cue.peer),["chinatsu","rina"]);
    e.advanceVirtual(at(7,18,5)-e.nowMs);
    await s.drain();
    assert.deepEqual(frames,[["七点半","饭钱","习题"]]);
    assert.deepEqual(personal(log(e),"lead",e.nowMs).concerns.map(c=>c.remind),["tomorrow"]);
    const first=reminders(e).at(-1)!;
    assert.equal(first.cue.remind,"evening");
    assert.equal(first.result?.say,"");
  });
  rejectEdit(saved(e),copy=>{
    for(const h of copy.journal){
      if(h.id!==NOTE&&h.id!==COMMIT)continue;
      const d=h.payload as Entry|Decision;
      if(d.kind==="turn"&&d.cue.remind==="evening")d.cue.key=d.cue.key.split(":")[0]!;
    }
  });
  const back=reload(e);
  frames.length=0;
  await within(back,async s=>{
    s.ordinary(port);
    await s.advance(MINUTE);
    assert.equal(frames.length,0);
    await s.advance(5*MINUTE);
  });
  const done=reload(back),turns=reminders(done);
  assert.deepEqual(frames,[["习题"]]);
  assert.deepEqual(turns.map(t=>t.cue.remind),["chinatsu","rina","evening","tomorrow"]);
  assert.equal(turns.at(-1)?.result?.say,"");
  assert.equal(new Set(turns.map(t=>t.cue.key)).size,4);
  assert.deepEqual(personal(log(done),"lead",done.nowMs).concerns,[]);
  await within(done,async s=>{s.ordinary(port);await s.advance(30*MINUTE);});
  assert.deepEqual(frames,[["习题"]]);
});

test("次日碰面会想起小说，误会同学愿意借书不等于有约",async()=>{
  const e=town.start(20261206,"aoniwa-opening"),thoughts:string[]=[];
  e.advanceVirtual(at(7,7,39)-e.nowMs);
  await within(e,async s=>{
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
  });
  assert.deepEqual(thoughts,["千夏答应借我《雾灯》。"]);
  const back=reload(e),entries=log(back),prompted=entries.filter(t=>t.kind==="turn"&&t.cue.memory);
  assert.equal(prompted.length,1);
  const t=prompted[0];
  assert.ok(t?.kind==="turn"&&t.cue.peer==="chinatsu"&&t.cue.memory&&t.recalled?.includes(t.cue.memory));
  assert.ok(!own(back,"chinatsu").some(x=>x.text.includes("答应借")));
  assert.ok(!entries.some(x=>x.kind==="heard"&&x.booking));
});
