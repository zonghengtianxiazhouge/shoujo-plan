import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { json } from "../src/core/json.ts";
import { directPower } from "../src/divine/runtime.ts";
import { moods } from "../src/interaction/mind/memory.ts";
import { lookupWindow } from "../src/interaction/mind/protocol.ts";
import { judge,judgment,stage } from "../src/interaction/mind/review.ts";
import { ticket,type Decision } from "../src/interaction/mind/runtime.ts";
import { log,type Source,COMMIT,NOTE,type Entry,type Update } from "../src/interaction/mind/types.ts";
import { command } from "../src/interaction/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { type TaskRequest } from "../src/model/tasks.ts";
import { at,town } from "./fixtures/lived-stories.ts";
import { answer,arrive,decide,life,ordinary,own,page,rejectEdit,reload,reply,saved,say,start,voice,within } from "./fixtures/mind-session.ts";

const base={v:3,actor:"lead",at:at(7,7,53),id:"heard",timeline:"test"} as const;
const pair=(day:number,id:string):Source[]=>[
  {id:id+"-in",at:at(day,19,35),channel:"player_claim",kind:"speech",text:"是我"},
  {id:id+"-out",at:at(day,19,35),channel:"lived",kind:"speech",text:"我说：嗯"}
];
const guard={dimension:"guard" as const,from:"closed_polite",to:"cracked_wary",reason:"测试",evidence_ids:["b-in","b-out"]};
const privacy={dimension:"privacy" as const,from:"guarded_rules",to:"respected_space",reason:"测试",evidence_ids:["b-in"]};

test("同一天反复或单方面跨日不解冻；两个来话日只开放候选，第三天才可再转段",()=>{
  const one=pair(6,"a"),two=pair(7,"b");
  for(const rows of [[...one,...pair(6,"c")],[...one,two[0]!],[...one,two[0]!,pair(7,"initiative")[1]!]])
    assert.ok(!judgment([],rows,true)!.data.跨日来回);
  const evidence=[...one,...two],p=judgment([],evidence,true)!;
  assert.deepEqual(p.data.跨日来回,{"2026-12-06":[["a-in","a-out"]],"2026-12-07":[["b-in","b-out"]]});
  assert.equal(p.view.find(d=>d.key==="voice")?.from,"first_heard");
  const transition={dimension:"voice",from:"first_heard",to:"uncertain_real",reason:"能接上话。"};
  assert.throws(()=>judge({changes:[{...transition,evidence_ids:["a-in","b-in"]}]},p));
  const changes=judge({changes:[{...transition,evidence_ids:evidence.map(s=>s.id)}]},p);
  const entry:Entry={v:3,id:"j",at:at(7,19,35),timeline:"x",kind:"judge",observations:0,actor:"lead",through:p.through,changes};
  const state=Object.fromEntries(stage([entry]).map(x=>[x.key,x.from]));
  assert.deepEqual(state,{voice:"uncertain_real",guard:"closed_polite",power:"none",privacy:"untested"});

  const ruled:Entry={v:3,actor:"lead",timeline:"t",id:"j",at:at(6,19,35),kind:"judge",observations:0,dayGate:true,through:"a-out",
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

test("重新关门后的解冻还需本人先说及次日回应；只拿对方的话不能放行",()=>{
  const event=(to:string):Entry=>({...base,v:3,kind:"judge",observations:0,through:"old",changes:[
    {dimension:"guard",from:"closed_polite",to,evidence_ids:["old"],reason:"先前经历"}]});
  const guard=(id:string)=>stage([event(id)]).find(s=>s.key==="guard")!;
  assert.deepEqual(guard("re_closed").candidates.map(c=>c.id),["cracked_wary"]);
  const first:Source={id:"old",at:base.at,kind:"speech",channel:"player_claim",text:"我听着呢。"};
  const mine:Source={...first,id:"t-out",channel:"lived",text:"我今天心里真的不好受。"};
  const reply:Source={...first,id:"new",text:"说了实话却得一个人收拾烂摊子，换了我也难受。"};
  const ask=(delay:number)=>judgment([event("cracked_wary")],[first,{...mine,at:mine.at+delay},{...reply,at:reply.at+delay}],true)!;
  const propose=(evidence_ids:string[])=>({changes:[{dimension:"guard",from:"cracked_wary",to:"thawed_honest",reason:"主动谈起感受，并得到了具体回应。",evidence_ids}]});

  for(const [delay,ids,valid] of [[0,["t-out","new"],false],[DAY_MS,["new"],false],[DAY_MS,["t-out","new"],true]] as const){
    const apply=()=>judge(propose([...ids]),ask(delay));
    if(valid)assert.equal(apply()[0]?.to,"thawed_honest");
    else assert.throws(apply);
  }
});

test("首日晚上的合法交流只有下一次来话是新证据；不能靠改标记、降版本或越级来改写",async()=>{
  const e=arrive();
  let ids:string[]=[];
  await within(e,async s=>{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge"){
        ids=JSON.parse(r.prompt).recent_evidence.map((v:Source)=>v.id);
        return answer({changes:[{dimension:"voice",from:"first_heard",to:"uncertain_real",
          evidence_ids:ids,reason:"接得上话。"}]});
      }
      return answer({...ordinary,mind:"会是谁呢？",say:"听得见。"});
    }});
    for(const line of ["你好","听得见吗","明天见"])await s.say(line);
  });
  const good=saved(e),copy=town.restore(good),entries=log(copy);
  assert.equal(entries.filter(x=>x.kind==="judge").length,1);
  assert.equal(stage(entries).find(x=>x.key==="voice")?.from,"uncertain_real");
  const packet=judgment(entries,own(copy),true)!;
  assert.equal(packet.fresh.size,3);
  assert.deepEqual(packet.evidence.filter(x=>x.channel==="player_claim"&&packet.fresh.has(x.id)).map(x=>x.text),["明天见"]);
  rejectEdit(good,bad=>{
    for(const h of bad.journal){
      if(h.id===NOTE)(h.payload as {v:number}).v=2;
      if(h.id===COMMIT)(h.payload as {version:number}).version=2;
    }
  });
  for(const drop of [true,false])rejectEdit(good,bad=>{
    const note=bad.journal.find(h=>h.id===NOTE&&(h.payload as Entry).kind==="judge")!.payload as Entry;
    const decision=bad.journal.find(h=>h.id===COMMIT&&(h.payload as Decision).kind==="judge")!.payload as Decision;
    assert.ok(note.kind==="judge"&&note.dayGate);
    note.changes=[{...guard,evidence_ids:ids}];
    decision.value=json({changes:note.changes});
    if(drop)delete note.dayGate;
  });
  await within(copy,async s=>{
    s.ordinary({async respond(r){return answer(r.data.mind==="judge"?{changes:[]}:page);}});
    copy.advanceVirtual(at(7,0)-copy.nowMs);
    await s.settleOfflineDay(copy.nowMs);
    const sources=own(reload(copy)),diary=sources.find(x=>x.kind==="diary")!;
    assert.equal(diary.at,at(7,0)-1);
    assert.match(diary.text,/2026-12-06 睡前日记/);
    assert.doesNotMatch(sources.map(x=>x.text).join(""),/ · (changed|missed|on-time)/);
  });
});

test("真正隔日再开口不重复初次提示，获得跨日回执才转段",async()=>{
  const e=arrive();
  await within(e,async s=>{
    s.ordinary({async respond(r){
      if(r.data.mind!=="judge")return reply("嗯？");
      const pairs=JSON.parse(r.prompt).跨日来回;
      return answer({changes:pairs?[{dimension:"voice",from:"first_heard",to:"uncertain_real",
        reason:"两天都能正常接上话。",evidence_ids:Object.values(pairs).flat(2)}]:[]});
    }});
    await s.say("有人吗");
    e.advanceVirtual(at(7,19,35)-e.nowMs);
    const frame=characterFrame(view(e),life,voice);
    assert.equal(frame.data.初次来话,undefined);
    assert.doesNotMatch(JSON.stringify(frame.data.对声音的认识),/刚才突然听见/);
    await s.say("又是我");
    assert.equal(stage(log(reload(e)))[0]?.from,"uncertain_real");
  });
});

const power=(evidence_ids:string[]):Update=>({dimension:"power",from:"none",to:"shaken_power",reason:"预告应验。",evidence_ids});
test("预告卡片和标签不算亲历，同一毫秒的先后顺序也不能倒转",()=>{
  const e=start(),day=Math.floor(e.nowMs/DAY_MS);
  const id=say(e,"我会让外面下雨，再给你钱。")+"-in";
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  const cards=["weather","unexpected"].map(scene_tag=>({source_ids:[id],text:"听说会下雨。",scene_tag,quote_id:null}));
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"review",day,value:{...page,memory_cards:cards}}));
  const copy=reload(e),events=own(copy),personal=events.filter(s=>s.trigger==="weather"||s.trigger==="unexpected");
  assert.equal(personal.length,2);
  assert.equal(lookupWindow({tool:"recall_memory",query:"weather",days_back:5},events,e.nowMs).status,"ok");
  assert.ok(!moods(log(copy),"lead",copy.nowMs,events).some(m=>personal.some(s=>s.id===m.id)));
  assert.equal(judgment(log(copy),events),undefined);
  for(const c of personal)assert.throws(()=>decide(copy,[power([id,c.id])]));
  decide(copy);
  assert.equal(stage(log(reload(copy))).find(x=>x.key==="power")?.from,"none");

  const atSchool=start(at(9,13,5));
  const gift=(key:string)=>{
    directPower(atSchool,key,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:5}]});
    return own(atSchool).filter(s=>s.tag==="unexpected").at(-1)!.id;
  };
  const previous=gift("first"),claim=say(atSchool,"这就给你五元。")+"-in";
  assert.throws(()=>decide(atSchool,[power([claim,previous])]));
  decide(atSchool,[power([claim,gift("second")])]);
  directPower(atSchool,"sky",{operations:[{op:"weather.override",place:"classroom",weather:"rain"}]});
  const after=reload(atSchool);
  assert.equal(stage(log(after)).find(x=>x.key==="power")?.from,"shaken_power");
  assert.deepEqual(judgment(log(after),own(after),true)?.evidence.filter(x=>x.tag==="weather").map(x=>x.text),["眼前天气变化：下雨了"]);
});

test("实测下雨能同时动摇能力和隐私判断，伪造证据不会推进，观察者与同学不共享",async()=>{
  const e=arrive(at(9,13,5)),calls:TaskRequest[]=[];
  await within(e,async s=>{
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
    e.advanceVirtual(MINUTE);
    directPower(e,"rain-now",{operations:[{op:"weather.override",place:"classroom",weather:"rain"}]});
    await s.drain();
    assert.equal(calls.filter(r=>r.data.mind==="judge").length,1);
    const slices=stage(log(e));
    assert.equal(slices.find(x=>x.key==="power")?.from,"shaken_power");
    assert.equal(slices.find(x=>x.key==="privacy")?.from,"alarmed_watched");
    directPower(e,"gift-now",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:60}]});
    await s.drain();
    assert.deepEqual(stage(log(e)),slices);
    const frame=characterFrame(view(e),life,voice);
    assert.match(JSON.stringify(frame.data),/多了60元/);
    assert.doesNotMatch(JSON.stringify(frame.data),/candidate_transitions|wary_of_miracle|divine-resource|未来剧本/);
    const peers=own(e,"chinatsu");
    assert.ok(!peers.some(x=>x.tag==="unexpected"||x.channel==="player_claim"));
    const speech=log(e).find(x=>x.kind==="turn"&&x.cue.scene==="voice");
    assert.ok(speech?.kind==="turn"&&speech.result?.do.volume==="whisper");
    assert.deepEqual(stage(log(reload(e))),slices);
    let wishes=0;
    s.wish({async respond(){wishes++;throw Error("应当走离线精确规则");}});
    assert.equal((await s.submit("local-gift","给澪20元")).status,"applied");
    assert.equal(wishes,0);
    assert.equal((await s.submit("impossible","让今天所有人都答应我的要求")).status,"unavailable");
    assert.equal(wishes,1);
  });
});

test("新边界可以收紧；一笔证据不能重复使用，也不能因改变看法抹去亲历",()=>{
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

  const previous:Entry={...base,id:"judged",kind:"judge",observations:0,through:"gift",dayGate:true,changes:[
    {dimension:"privacy",from:"untested",to:"alarmed_watched",reason:"不安",evidence_ids:["call"]},
    {dimension:"power",from:"none",to:"coincidence",reason:"碰巧",evidence_ids:["gift"]}]};
  const reconsider=judgment([previous],data,true)!;
  for(const c of previous.changes){
    assert.ok(!stage([previous],true).find(x=>x.key===c.dimension)!.candidates.some(x=>x.id===c.from));
    assert.throws(()=>judge({changes:[{...c,from:c.to,to:c.from,evidence_ids:["stop-out"]}]},reconsider));
  }
});
