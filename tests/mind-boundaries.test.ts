import assert from "node:assert/strict";
import test from "node:test";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { json } from "../src/core/json.ts";
import { directPower } from "../src/divine/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { command } from "../src/interaction/runtime.ts";
import { ledger,moods } from "../src/interaction/mind/memory.ts";
import { judge,judgment,nightly,review,growth,stage } from "../src/interaction/mind/review.ts";
import { lookupWindow } from "../src/interaction/mind/protocol.ts";
import { ticket,type Decision } from "../src/interaction/mind/runtime.ts";
import { COMMIT,MODE,NOTE,log,type Cue,type Entry,type Source,type Update } from "../src/interaction/mind/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";

const life=town.config.life,voice:Cue={actor:"lead",scene:"voice",key:"v",reason:"来话"};
const page={diary:"今天。",friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},memory_cards:[],growth_clues:[]};
type Engine=ReturnType<typeof town.start>;
const save=(e:Engine)=>readManualSave(writeManualSave(e.snapshot()));
const own=(e:Engine)=>ledger(view(e),life,"lead",log(e));
function start(when=at(6,18,50)){
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual(when-e.nowMs);
  e.runBehavior(MODE,true);
  return e;
}
function say(e:Engine,line:string,recalled?:string[]){
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"turn",cue:{...voice,incoming:[line]},
    value:{mind:"",say:"我知道了。",mood:null,do:null},...recalled?{recalled}:{}}));
  return latestTurn(e).id;
}
function decide(e:Engine,changes:Update[]=[]){
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"judge",night:true,value:{changes}}));
}

test("玩家预告和写着天气、意外的记忆卡都不是应验，仍可作为回忆查到",()=>{
  const e=start(),day=Math.floor(e.nowMs/DAY_MS);
  const id=say(e,"我会让外面下雨，再给你钱。")+"-in";
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  const cards=["weather","unexpected"].map(scene_tag=>({source_ids:[id],text:"听说会下雨。",scene_tag,quote_id:null}));
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"review",day,value:{...page,memory_cards:cards}}));
  const copy=town.restore(save(e)),events=own(copy);
  const personal=events.filter(s=>s.trigger==="weather"||s.trigger==="unexpected");
  assert.equal(personal.length,2);
  assert.equal(lookupWindow({tool:"recall_memory",query:"weather",days_back:5},events,e.nowMs).status,"ok");
  assert.ok(!moods(log(copy),"lead",copy.nowMs,events).some(m=>personal.some(s=>s.id===m.id)));
  assert.equal(judgment(log(copy),events),undefined);
  for(const c of personal){
    const change:Update={dimension:"power",from:"none",to:"shaken_power",reason:"预告应验。",evidence_ids:[id,c.id]};
    assert.throws(()=>decide(copy,[change]));
  }
  decide(copy);
  assert.equal(stage(log(town.restore(save(copy)))).find(x=>x.key==="power")?.from,"none");
});

test("同一毫秒亲历先于预告不能倒推；当时真有先后可判，稍后的观察不改变旧判断",()=>{
  const e=start(at(9,13,5));
  const gift=(id:string)=>directPower(e,id,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:5}]});
  gift("first");
  const id=say(e,"这就给你五元。")+"-in";
  const change=(proof:string):Update=>({dimension:"power",from:"none",to:"shaken_power",
    reason:"说完多了五元。",evidence_ids:[id,proof]});
  const before=own(e).find(s=>s.tag==="unexpected")!;
  assert.throws(()=>decide(e,[change(before.id)]));
  gift("second");
  const after=own(e).filter(s=>s.tag==="unexpected").at(-1)!;
  decide(e,[change(after.id)]);
  directPower(e,"sky",{operations:[{op:"weather.override",place:"classroom",weather:"rain"}]});
  const copy=town.restore(save(e));
  assert.equal(stage(log(copy)).find(x=>x.key==="power")?.from,"shaken_power");
  assert.deepEqual(judgment(log(copy),own(copy),true)?.evidence.filter(x=>x.tag==="weather").map(x=>x.text),["眼前天气变化：下雨了"]);
});

test("读档在每次判断和翻查前截断；两份回执一起改也不能借用将来的来话、空出处或旧证据",()=>{
  const e=start();
  const first=say(e,"一"),second=say(e,"二",[first+"-in"]);
  decide(e);
  const third=say(e,"三");
  decide(e);
  say(e,"四");
  const copy=town.restore(save(e));
  assert.deepEqual(own(copy).filter(x=>x.channel==="player_claim").map(s=>s.text),["一","二","三","四"]);
  for(const ref of ["missing",second+"-in",third+"-in"]){
    const bad=save(e);
    const turn=bad.journal.filter(h=>h.id===NOTE&&(h.payload as Entry).kind==="turn")[1]!.payload as Entry;
    const d=bad.journal.filter(h=>h.id===COMMIT&&(h.payload as Decision).kind==="turn")[1]!.payload as Decision;
    assert.ok(turn.kind==="turn"&&d.kind==="turn"&&turn.recalled);
    turn.recalled=[ref];d.recalled=[ref];
    assert.throws(()=>town.restore(bad));
  }
  for(const corrupt of ["missing-cut","future","claim-only","wrong-pair","stale","forged-through"]){
    const bad=save(e);
    const note=bad.journal.filter(h=>h.id===NOTE&&(h.payload as Entry).kind==="judge")[1]!.payload as Entry;
    const d=bad.journal.filter(h=>h.id===COMMIT&&(h.payload as Decision).kind==="judge")[1]!.payload as Decision;
    assert.ok(note.kind==="judge"&&d.kind==="judge");
    if(corrupt==="missing-cut")Reflect.deleteProperty(note,"observations");
    else if(corrupt==="forged-through")note.through=first+"-in";
    else{
      const evidence_ids=corrupt==="claim-only"?[third+"-in"]:corrupt==="wrong-pair"?[third+"-in",first+"-out"]:
        corrupt==="future"?[latestTurn(e).id+"-in",latestTurn(e).id+"-out"]:[first+"-in",first+"-out"];
      note.changes=[{dimension:"voice",from:"first_heard",to:"uncertain_real",reason:"能接话。",evidence_ids}];
      d.value=json({changes:note.changes});
    }
    assert.throws(()=>town.restore(bad),corrupt);
  }
});

test("长对话压缩提示窗口，不倒改当时有根有据的判断",()=>{
  const e=start(),first=say(e,"最初那句话");
  for(let i=0;i<18;i++)say(e,"后来的第"+i+"句话");
  const fresh=latestTurn(e).id+"-out";
  const packet=judgment(log(e),own(e),true)!;
  const change:Update={dimension:"privacy",from:"untested",to:"alarmed_watched",evidence_ids:[first+"-in",fresh],reason:"这次有些担心。"};
  assert.throws(()=>judge(json({changes:[change]}),packet));
  // The stored verdict may have had a wider display budget. Replay uses
  // the actual prefix, with the same provenance and freshness checks.
  decide(e,[{...change,evidence_ids:[fresh]}]);
  const old=save(e);
  const note=old.journal.find(h=>h.id===NOTE&&(h.payload as Entry).kind==="judge")!.payload as Entry;
  const d=old.journal.find(h=>h.id===COMMIT&&(h.payload as Decision).kind==="judge")!.payload as Decision;
  assert.ok(note.kind==="judge"&&d.kind==="judge");
  note.changes=[change];d.value=json({changes:note.changes});
  assert.deepEqual(log(town.restore(old)).at(-1),note);
});

test("同一时刻按实际听取回执合并心智与本地示例；示例不作回应、日结成长线索或人格证据",async()=>{
  const e=start(),s=bindMioSession(e,town);
  try{
    s.ordinary({async respond(){throw Error("此例直接提交已记录的回执");}});
    const first=say(e,"先说第一句"),second=say(e,"再说第二句");
    s.ordinary();
    await s.say("你好。");
    const example=latestTurn(e);
    assert.equal(example.reply?.mode,"mock");
    assert.equal(example.reply?.at,e.nowMs);
    for(const current of [e,town.restore(save(e))]){
      const events=own(current),expected=[first,second,example.id].flatMap(id=>[id+"-in",id+"-out"]);
      assert.deepEqual(events.filter(x=>expected.includes(x.id)).map(x=>x.id),expected);
      const id=example.id+"-out",out=events.find(x=>x.id===id)!;
      assert.ok(out.example&&!out.chosen);
      const day=Math.floor(e.nowMs/DAY_MS),entries=log(current);
      assert.ok(!judgment(entries,events,true)!.evidence.some(x=>x.id===id));
      assert.throws(()=>review({...page,growth_clues:[{topic:"主动",text:"说了。",source_ids:[id]}]},nightly("lead",day,entries,events)));
      assert.ok(!growth("lead",day+6,e.nowMs,entries,events)!.evidence.some(x=>x.id===id));
    }
  }finally{s.close();}
});

test("翻书只回送白名单结果；错包、越权与夹带的选择或草稿不回流到下一次请求",async()=>{
  const e=start(),s=bindMioSession(e,town),prompts:string[]=[];
  const extra="仅用于检查回灌的多余字段";
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      prompts.push(r.prompt);
      const response=prompts.length===1?{tool:"recall_memory",query:"手机",days_back:3,draft:extra,next:"listen"}:
        prompts.length===2?{tool:"query_own_record",kind:"speech",date:extra,actor:"chinatsu"}:{mind:"",say:"记不清了。"};
      return {text:JSON.stringify(response)};
    }});
    await s.say("昨天呢？");
    assert.equal(prompts.length,3);
    assert.ok(prompts.every(p=>!p.includes(extra)&&!p.includes('"next"')));
    assert.deepEqual(JSON.parse(prompts[2]!).翻书结果,Array.from({length:2},()=>({result:{status:"not_found"}})));
    assert.equal(latestTurn(town.restore(save(e))).reply?.text,"记不清了。");
  }finally{s.close();}
});

test("同学发言及翻查不含私聊；暗号复述不得投递，普通短句、相同话题与真正的当面交谈照常",async()=>{
  const secret="霜豆九七",plain="我知道了。一起吃饭？";
  for(const leak of [false,true]){
    const e=start(at(7,7,53)),s=bindMioSession(e,town);
    const frames:string[]=[],hers:string[]=[];
    try{
      s.ordinary({async respond(r){
        if(r.data.mind!=="peer")return {text:'{"mind":"","say":""}'};
        frames.push(r.prompt);
        if(r.actor==="lead"){
          hers.push(r.prompt);
          if(hers.length===1)return {text:'{"tool":"query_own_record","kind":"speech","date":"2026-12-07"}'};
        }
        const say=r.actor==="lead"?leak?"刚才有人说，霜豆九七。":plain:"今天吃什么？";
        return {text:JSON.stringify({mind:"",say,do:{beat:"drop"}})};
      }});
      s.enablePairs();
      command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"turn",cue:{...voice,incoming:["暗号是「"+secret+"」。","一起吃饭"]},
        value:{mind:"只有我们知道。",say:"我知道了。",mood:{about:"刚才的私聊",feeling:"高兴",intensity:"medium",delta:0},
          do:{concern:{text:"想悄悄记下暗号。",remind:"chinatsu"}}}}));
      await s.drain();await s.advance(3*MINUTE);
      assert.ok(hers.length>=2);
      assert.ok(frames.every(p=>!p.includes(secret)&&!/player_claim|刚才的私聊|只有我们知道|想悄悄记下暗号/.test(p)));
      const read=JSON.parse(hers[1]!).翻书结果[0].result;
      assert.equal(read.status,"ok");
      assert.ok(read.records.some((r:Source)=>r.text.includes("今天吃什么")));
      const copy=town.restore(save(e)),entries=log(copy);
      const lead=entries.find(x=>x.kind==="turn"&&x.cue.scene==="peer"&&x.actor==="lead");
      assert.ok(lead?.kind==="turn");
      const delivered=entries.find(x=>x.kind==="heard"&&x.turn===lead.id);
      const recipient=ledger(view(copy),life,"chinatsu",entries);
      assert.ok(!JSON.stringify(recipient).includes(secret));
      assert.ok(JSON.stringify(characterFrame(view(copy),life,voice).data).includes(secret));
      assert.equal(recipient.some(x=>x.text.includes(plain)),!leak);
      if(leak){
        assert.equal(lead.result,null);
        assert.equal(lead.error,"invalid");
        assert.equal(delivered,undefined);
        continue;
      }
      assert.ok(delivered?.kind==="heard"&&delivered.say===plain);
      const forged=save(e);
      const turn=forged.journal.find(h=>h.id===NOTE&&(h.payload as Entry).id===lead.id)!.payload as Entry;
      const heard=forged.journal.find(h=>h.id===NOTE&&(h.payload as Entry).id===delivered.id)!.payload as Entry;
      const d=forged.journal.find(h=>h.id===COMMIT&&"mind-"+(h.payload as Decision).cursor===lead.id)!.payload as Decision;
      assert.ok(turn.kind==="turn"&&turn.result&&heard.kind==="heard"&&d.kind==="turn");
      heard.say=turn.result.say=secret;
      d.value=json(turn.result);
      assert.throws(()=>town.restore(forged));
    }finally{s.close();}
  }
});
