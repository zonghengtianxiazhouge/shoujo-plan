import { given } from "./fixtures/mind-facts.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { at,town,latestTurn,moment } from "./fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { MINUTE } from "../src/life/types.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { log,type Source } from "../src/interaction/mind/types.ts";
import { unanswered } from "../src/interaction/school-consent.ts";
import { records } from "../src/interaction/school-days.ts";
import { ledger,personal } from "../src/interaction/mind/memory.ts";
import type { TaskPort,TaskRequest } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";

const as=(result:unknown)=>({text:JSON.stringify(result)});
const speech=(say:string,action:string|null=null,beat="drop",mind="")=>({say,mind,do:{beat,action},mood:null});
const life=town.config.life;
function setup(accept=true){
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual(at(7,13,5)-e.nowMs);
  given(e,"friend-heard");
  const s=bindMioSession(e,town),calls:TaskRequest[]=[];
  const port:TaskPort={async respond(r){
    calls.push(r);
    const p=JSON.parse(r.prompt);
    switch(r.data.mind){
      case "voice":return p.incoming_messages?.[0]==="昨天呢？"?as({tool:"query_own_record",kind:"appointment",date:"2026-12-08"}):
        p.翻书结果?as(speech("我记得。")):as({...speech("碰到她再说。","intend_invite","drop","私下有点想问。"),
          mood:{feeling:"发毛",about:"刚才的声音",intensity:"high",delta:-1},do:{action:"intend_invite",concern:{text:"想问千夏午休能不能一起坐",remind:"chinatsu"}}});
      case "judge":return as({changes:[]});
      case "peer":
        if(p.candidates.some((c:{candidateId:string})=>c.candidateId==="send_invite"))return as(speech("明天午休去食堂一起坐吗？","send_invite","open"));
        if(p.candidates.some((c:{candidateId:string})=>c.candidateId==="accept_invite"))return as(accept?{...speech("行，我先去。"),do:{action:"accept_invite",confirm:"accept"}}:speech("我不去。","decline_invite"));
        if(p.缘由.includes("刚一起开始"))return as(speech("今天人好多。",null,"open"));
        if(p.缘由.includes("听到"))return as(speech("是啊。"));
        return as(speech(""));
      case "review":{
        const source=p.today.find((x:Source)=>x.kind==="speech"&&x.channel==="heard_direct"&&x.peer);
        return as({diary:"今天的事先记在这里。",memory_cards:source?[{text:"那句话。",source_ids:[source.id],scene_tag:"canteen"}]:[],
          friend_updates:source?[{peer:source.peer,episode_slice:"还是说上话了。",impression:"好像没那么尴尬了。",source_ids:[source.id]}]:[],
          mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]});
      }
      default:return as(speech(""));
    }
  }};
  s.ordinary(port);s.enablePairs();
  return {e,s,calls,port,until:(time:number)=>s.advance(time-e.nowMs)};
}
const saved=(e:ReturnType<typeof town.start>)=>readManualSave(writeManualSave(e.snapshot()));
test("青庭：谈开后只合并一次，确实遇见才开口；独立同意后分出正常、快进与关门时间线",async()=>{
  const {e,s,calls,until,port}=setup();
  try{
    assert.ok(moment(e,"lunch-apart"));
    await Promise.all([s.say("澪"),s.say("你的午饭"),s.say("要不要约千夏一起吃？")]);
    assert.equal(calls.length,1);
    assert.deepEqual(JSON.parse(calls[0]!.prompt).incoming_messages,["澪","你的午饭","要不要约千夏一起吃？"]);
    assert.equal(latestTurn(e).reply?.text,"碰到她再说。");
    assert.equal(moment(e,"lunch-agreed"),undefined);
    await until(at(7,13,20));
    assert.equal(moment(e,"lunch-agreed"),undefined);
    const asking=calls.find(r=>r.actor==="lead"&&r.data.mind==="peer");
    assert.ok(asking);
    assert.match(asking.prompt,/私下有点想问|刚才的声音/);
    town.restore(saved(e));
    await until(at(7,13,23));
    const chinatsu=calls.find(r=>r.actor==="chinatsu"&&r.data.mind==="peer")!;
    assert.match(chinatsu.prompt,/明天午休去食堂一起坐吗/);
    assert.doesNotMatch(chinatsu.prompt+chinatsu.system,/私下有点想问|刚才的声音|要不要约千夏|player_claim|无形声音/);
    assert.ok(moment(e,"lunch-agreed"));
    assert.match(JSON.stringify(storyView(e).facts.find(f=>f.tag==="seat-yes")?.data),/mutual-consent/);
    await until(at(8,12,38));
    const base=saved(e);
    assert.ok(personal(log(e),"lead",e.nowMs).friends.has("chinatsu"));
    assert.ok(personal(log(e),"chinatsu",e.nowMs).friends.has("lead"));
    const fork=async(closed:boolean)=>{
      const other=town.restore(base),read=bindMioSession(other,town);
      try{
        read.ordinary(port);read.enablePairs();
        if(closed)sendLifeInput(other,{type:"environment",place:"canteen",closed:true});
        const from=calls.length;
        await read.advance(at(8,13,30)-other.nowMs);
        assert.equal(!!moment(other,"lunch-sat"),!closed);
        assert.equal(!!moment(other,"lunch-missed"),closed);
        const hers=ledger(view(other),life,"chinatsu",log(other));
        assert.ok(hers.some(x=>x.tag===(closed?"lunch-missed":"lunch-sat")));
        assert.equal(calls.slice(from).filter(r=>r.data.mind==="peer"&&r.prompt.includes("食堂")).length,closed?0:3);
        await read.advance(at(9,8)-other.nowMs);
        const restored=town.restore(saved(other)),session=bindMioSession(restored,town);
        try{
          session.ordinary(port);session.enablePairs();
          await session.say("昨天呢？");
          const last=calls.filter(r=>r.data.mind==="voice").at(-1)!;
          const result=JSON.parse(last.prompt).翻书结果[0].result;
          assert.equal(result.status,"ok");
          const tags=result.records.map((r:Source)=>r.tag);
          assert.equal(tags.includes("lunch-missed"),closed);
          assert.equal(tags.includes("lunch-sat"),!closed);
        }finally{session.close();}
      }finally{read.close();}
    };
    await fork(false);await fork(true);
    const quiet=town.restore(base),off=bindMioSession(quiet,town);
    try{
      off.ordinary(port);off.enablePairs();
      const before=log(quiet),from=calls.length;
      await off.schoolLife.setActive(false);
      assert.equal(off.schoolLife.active,false);
      assert.deepEqual(log(quiet),before);
      await off.advance(at(8,13,30)-quiet.nowMs);
      assert.ok(moment(quiet,"lunch-sat"),"关掉新交谈不取消已订午餐");
      assert.equal(calls.slice(from).filter(r=>r.actor!=="lead"||r.data.mind==="peer"||r.data.mind==="notice").length,0);
    }finally{off.close();}
    const background=town.restore(base),away=bindMioSession(background,town);
    try{
      away.ordinary(port);away.enablePairs();
      assert.ok(away.schoolLife.active);
      const from=calls.length;
      const end=at(8,13,30);
      while(away.stepLive(end))await away.drain();
      assert.equal(background.nowMs,end);
      assert.ok(moment(background,"lunch-sat"));
      assert.deepEqual(calls.slice(from).filter(r=>r.data.mind==="peer").map(r=>r.data.mind),["peer","peer","peer"]);
      town.restore(saved(background));
    }finally{away.close();}
    await until(at(8,12,49));
    assert.ok(!moment(e,"lunch-sat"));
    await until(at(8,13,4));
    const heard=log(e).filter(x=>x.kind==="heard"&&x.place==="canteen");
    assert.equal(heard.length,3);
    const damaged=saved(e);
    const note=damaged.journal.find(h=>h.id==="mind.v1.record"&&(h.payload as {kind?:string}).kind==="heard")!;
    (note.payload as {listeners:string[]}).listeners.push("lead");
    assert.throws(()=>town.restore(damaged));
    assert.ok(moment(e,"lunch-sat"));
    town.restore(saved(e));
  }finally{s.close();}
});
test("拒绝不落约，过期的模型回执不能补写进度",async()=>{
  const {e,s,until}=setup(false);
  try{
    await s.say("午饭呢？");await until(at(7,13,30));
    assert.ok(log(e).some(x=>x.kind==="heard"&&x.action==="decline_invite"));
    assert.equal(moment(e,"lunch-agreed"),undefined);
    assert.equal(storyView(e).active["episode-seat"],undefined);
    const before=log(e).length;
    s.ordinary({async respond(){e.advanceVirtual(MINUTE);return as(speech("迟到。"));}});
    await assert.rejects(s.say("有人吗？"),/没有送达，请重试/);
    assert.equal(log(e).length,before);
    assert.notEqual(latestTurn(e).reply?.text,"迟到。");
    assert.ok(!Object.values(interactionView(town.restore(saved(e))).turns).some(t=>t.input==="有人吗？"));
  }finally{s.close();}
});
test("公园之约要听双方的决定，周六的日常安排不能替她们同意或重复赴约",async()=>{
  const source=town.start(83,"aoniwa"),before=bindMioSession(source,town);
  const replies=(answer:string|null):TaskPort=>({async respond(r){
    if(r.data.mind==="judge")return as({changes:[]});
    return as(speech("",r.data.mind==="notice"?(r.actor==="chinatsu"?"attend":answer):null));
  }});
  try{
    before.ordinary(replies("pass"));before.enablePairs();
    source.advanceVirtual(at(17,13,5)-source.nowMs);
    given(source,"campus-safe");
    source.advanceVirtual(MINUTE);
    const pending=saved(source);
    for(const answer of [null,"pass","attend"]){
      const e=town.restore(pending),s=bindMioSession(e,town);
      try{
        s.ordinary(replies(answer));s.enablePairs();
        await s.advance(2*MINUTE);
        if(!answer){
          const turns=log(e).filter(x=>x.kind==="turn"&&x.cue.notice);
          const vote=turns.find(x=>x.actor==="chinatsu"&&x.kind==="turn"&&x.result?.do.action==="attend");
          assert.ok(vote?.kind==="turn"&&vote.cue.joint);
          const id=vote.cue.notice!;
          assert.deepEqual(unanswered(view(e),records(e)).filter(o=>o.id===id),[{id,actor:"lead"}]);
          assert.equal(turns.filter(t=>t.kind==="turn"&&t.cue.notice===id&&t.actor==="lead").length,1);
          town.restore(saved(e));
          continue;
        }
        const accepted=answer==="attend";
        assert.ok(storyView(e).facts.some(f=>f.tag===(accepted?"park-invite-yes":"park-invite-declined")));
        e.advanceVirtual(at(19,18)-e.nowMs);
        const facts=storyView(e).facts.filter(f=>f.at>=at(19,0));
        assert.ok(facts.some(f=>f.tag==="try-old-friend-passed"));
        assert.equal(facts.some(f=>f.tag==="park-invite-done"),accepted);
        assert.equal(facts.filter(f=>f.tag==="friend-heard").length,accepted?1:0);
      }finally{s.close();}
    }
  }finally{before.close();}
});
test("补发立刻撤掉在途请求；沉默、无权动作和失败可以区分，存档仍可读",async()=>{
  const {e,s}=setup();
  try{
    let first!:(r:TaskRequest)=>void,late!:(v:{text:string})=>void;
    const started=new Promise<TaskRequest>(r=>{first=r;});
    let count=0;
    s.ordinary({async respond(r){
      if(++count===1){first(r);return new Promise(resolve=>{late=resolve;});}
      return as(speech("","accept_invite","drop","先不出声。"));
    }});
    const task=s.say("等一下");
    const req=await started;
    assert.ok(s.appendLine("还有一句"));
    assert.ok(req.signal!.aborted);
    late(as(speech("旧的")));
    await task;
    assert.equal(count,2);
    assert.equal(latestTurn(e).input,"等一下\n还有一句");
    assert.ok(latestTurn(e).silence);
    assert.ok(log(e).some(x=>x.kind==="turn"&&x.ignored==="accept_invite"));
    town.restore(saved(e));
    s.ordinary({async respond(){throw Error("test");}});
    await s.say("还在吗");
    const id=latestTurn(e).id;
    assert.equal(interactionView(e).jobs["u-"+id]?.status,"failed");
    assert.equal(latestTurn(e).silence,undefined);
    s.ordinary({async respond(){return as(speech("在。"));}});
    await s.retry({kind:"conversation",owner:id});
    assert.equal(latestTurn(e).reply?.text,"在。");
    town.restore(saved(e));
    const r=view(e),a=ledger(r,life,"chinatsu",log(e));
    assert.ok(!a.some(x=>x.channel==="player_claim"));
    const input=characterFrame(r,life,{actor:"lead",scene:"voice",reason:"来话",key:"q"});
    assert.doesNotMatch(JSON.stringify(input.data),/candidate_transitions|immediate|trustChange/);
    let reads=0;
    s.ordinary({async respond(){
      reads++;
      return as({tool:"recall_memory",query:"借过的字典",days_back:2});
    }});
    await s.say("那本字典呢？");
    assert.equal(reads,3);
    assert.equal(interactionView(e).jobs["u-"+latestTurn(e).id]?.status,"failed");
  }finally{s.close();}
});
