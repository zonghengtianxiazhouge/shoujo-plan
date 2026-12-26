import { given } from "./fixtures/mind-facts.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { storyView } from "../src/story/runtime.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { characterSystem,mio } from "../src/content/town/mind-prompts.ts";
import { log,type Source,type Entry,type Cue } from "../src/interaction/mind/types.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { candidates } from "../src/interaction/mind/opportunities.ts";
import { lookup } from "../src/interaction/mind/protocol.ts";
import { growth,nightly,judgment,stage } from "../src/interaction/mind/review.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
const life=town.config.life;
const peer:Cue={key:"hello",scene:"peer",actor:"lead",peer:"shiori",reason:"碰见了",fast:true};
const voice:Cue={key:"voice",scene:"voice",actor:"lead",reason:"来话",incoming:["前天千夏到底怎么回你的来着？"]};
const reply=(say:string,action:string|null=null)=>({text:JSON.stringify({mind:"",say,do:{action,beat:"open"},mood:null})});
const saved=(e:ReturnType<typeof town.start>)=>readManualSave(writeManualSave(e.snapshot()));
const noEpoch=(p:unknown)=>assert.doesNotMatch(JSON.stringify(p),/\b\d{13}\b/);
const lead="lead" as const;

test("语感与场合：不把同学的协议和日程发给玩家，也不把声音切片塞进同学场合",()=>{
  assert.equal(mio.split("对方：").length-1,6);
  assert.doesNotMatch(mio,/管家太明显|什么面|打印机/);
  assert.doesNotMatch(characterSystem(lead,"voice"),/beat|volume/);
  assert.doesNotMatch(characterSystem(lead,"solo"),/beat|volume/);
  assert.match(characterSystem(lead,"peer"),/没列出来绝不自己定死时间和邀约[\s\S]*beat.*volume/);
  const e=town.start(undefined,"aoniwa");e.advanceVirtual(at(9,7,50)-e.nowMs);
  assert.deepEqual(candidates(view(e),life,peer,[]),[]);
  given(e,"shared-notes");
  const a=characterFrame(view(e),life,voice),b=characterFrame(view(e),life,peer);
  assert.doesNotMatch(JSON.stringify(a.data),/plan_solo/);
  assert.ok(!Object.hasOwn(b.data,"对声音的认识"));
  assert.deepEqual(b.data.candidates.map(x=>x.candidateId).sort(),["send_invite_browse-books","send_invite_library-read","send_invite_lunch-seat","send_invite_riverside"]);
  sendLifeInput(e,{type:"environment",place:"canteen",closed:true});
  assert.ok(!candidates(view(e),life,peer,[]).some(o=>o.offer?.place==="canteen"));
});

test("中文检索：连写、错位词序、别名、日期和活动标签；命中数优先而非最新十六条",()=>{
  const t=at(9,19,30);
  const record:Source={id:"wanted",at:at(7,13,22),channel:"heard_direct",peer:"chinatsu",kind:"speech",text:"好啊。明天午休，食堂见。"};
  const recent=Array.from({length:24},(_,i)=>({...record,id:String(i),at:at(9,9,i),text:"一起去图书馆吗？"}));
  const lunch:Source={...record,id:"lunch",at:at(8,12,45),kind:"appointment",text:"在食堂同坐",tag:"lunch-seat"};
  const input=[record,lunch,...recent,{...record,id:"future",at:t+1}];
  const find=(query:string)=>{
    const r=lookup({tool:"recall_memory",query,days_back:7},input,t);
    return r.status==="ok"?r.records:[];
  };
  assert.equal(find("昨天中午千夏食堂")[0]?.id,"lunch");
  assert.equal(find("前天千夏到底怎么回你的来着？")[0]?.id,"wanted");
  assert.equal(find("12月7日藤原千夏午休食堂")[0]?.id,"wanted");
  assert.equal(find("lunch-seat")[0]?.id,"lunch");
  assert.equal(find("千夏").length,16);
  assert.equal(find("昨天的外星飞船").length,0);
  assert.ok(!find("好啊").some(s=>s.id==="future"));
});

test("日结和周审只给可读时间、有效事件、单份人格和独立反例",()=>{
  const when=at(12,19),day=Math.floor(when/DAY_MS);
  const event:Source={at:when,id:"e",channel:"lived",kind:"activity",text:"完成画画",tag:"sketch"};
  const list:Source[]=[event,...["idle","wash","cups","drink","phone-time"].map(tag=>({...event,id:tag,tag})),
    {...event,id:"diary",kind:"diary",text:"昨天没能坚持下去。"},
    {...event,id:"diary2",at:when-DAY_MS,kind:"diary",text:"不知不觉又看完了一本书。"},
    {...event,id:"speech",kind:"speech",channel:"player_claim",text:"没想好。"},
    {...event,id:"priv",kind:"mind",channel:"personal",text:"先喝水。"}];
  const entries:Entry[]=[{v:2,actor:lead,at:when-DAY_MS,id:"prior",timeline:"t",kind:"review",day:day-2,
    value:{diary:"记在这里。",memory_cards:[],friend_updates:[{peer:"chinatsu",impression:"还不错。",episode_slice:"她叫我了。",source_ids:["old"]}],
      growth_clues:[],mood_and_concerns:{drop_moods:[],keep_concerns:[{text:"问她",remind:"chinatsu"}]}}}];
  const dayPacket=nightly(lead,day,entries,list);
  noEpoch(dayPacket);assert.deepEqual(dayPacket.today.map(x=>x.id),["e","speech","priv"]);
  assert.doesNotMatch(JSON.stringify(dayPacket.friends),/source_ids|"day"/);
  assert.equal(dayPacket.friends[0]?.同学,"藤原千夏");
  const weekly=growth(lead,day,when-6*DAY_MS,entries,list)!.data;
  noEpoch(weekly);
  assert.equal(weekly.current_persona.text,undefined);
  assert.doesNotMatch(JSON.stringify(weekly),/语感参考|说话的方式|打印机/);
  assert.deepEqual(weekly.counter_examples.map(x=>x.id),["diary"]);
  assert.deepEqual(weekly.other_context.map(x=>x.id),["diary2"]);
  noEpoch(judgment([],list,true)!.data);
});

test("澪在忙时只排队：没听见不计调用，读档离线不代答，空闲后按原来的分句送达一次",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  const calls:unknown[]=[],start=e.nowMs;
  const lines=["澪","我有件事想跟你说。"];
  try{
    s.ordinary({async respond(){calls.push("提前请求");return reply("");}});
    await Promise.all(lines.map(line=>s.say(line)));
    const turn=latestTurn(e);
    assert.equal(interactionView(e).jobs["u-"+turn.id]?.status,"waiting");
    assert.equal(turn.input,lines.join("\n"));
    assert.equal(turn.receipt,null);
    assert.equal(stage(log(e))[0]?.from,"unaware");
    const forged=saved(e);
    const state=forged.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>;
    state.jobs["u-"+turn.id]!.mindLines=["换过的原话"];
    assert.throws(()=>town.restore(forged));
    const restore=town.restore(saved(e)),read=bindMioSession(restore,town);
    try{
      await read.advance(55*60000);
      assert.equal(latestTurn(restore).receipt,null);
      assert.equal(calls.length,0);
      const ready=saved(restore);
      read.ordinary({async respond(r){calls.push(JSON.parse(r.prompt).incoming_messages);return reply("什么事？");}});
      await read.drain();await read.drain();
      assert.deepEqual(calls,[lines]);
      const after=town.restore(saved(restore)),heard=latestTurn(after);
      assert.equal(heard.id,turn.id);assert.equal(heard.at,start);
      assert.equal(heard.receipt?.at,restore.nowMs);
      const archive=townChronicle(after,town.config.life).between(start,after.nowMs)
        .filter(row=>row.id==="life.conversation");
      assert.deepEqual(archive.map(row=>row.atMs),[restore.nowMs,restore.nowMs]);
      assert.match(String(archive[0]?.payload),/^你说：澪/);
      assert.equal(heard.reply?.text,"什么事？");
      assert.equal(interactionView(after).jobs["u-"+turn.id]?.attempt,1);
      assert.equal(stage(log(after))[0]?.from,"first_heard");

      const retry=town.restore(ready),other=bindMioSession(retry,town);
      try{
        let started!:()=>void,late!:(value:ReturnType<typeof reply>)=>void;
        const flight=new Promise<void>(resolve=>{started=resolve;});
        other.ordinary({async respond(){started();return new Promise(resolve=>{late=resolve;});}});
        const waiting=other.drain();
        await flight;
        other.cancelGeneration();await waiting;late(reply("迟到的回答"));
        assert.equal(latestTurn(retry).receipt,null);
        assert.equal(interactionView(retry).jobs["u-"+turn.id]?.error,"interrupted");
        other.ordinary({async respond(r){calls.push(JSON.parse(r.prompt).incoming_messages);return reply("在。");}});
        await other.retry({kind:"conversation",owner:turn.id});
        assert.deepEqual(calls,[lines,lines]);
        assert.equal(latestTurn(town.restore(saved(retry))).reply?.text,"在。");
      }finally{other.close();}
    }finally{read.close();}
    let delivered=0;
    s.ordinary({async respond(){delivered++;return reply("");}});
    await s.advance(55*60000);
    assert.equal(delivered,1);
    assert.equal(latestTurn(e).receipt?.at,start+50*60000);
    assert.equal(latestTurn(town.restore(saved(e))).silence?.at,start+50*60000);
  }finally{s.close();}
});

test("有效沉默立刻离开 unaware，动作独立于私心；33–80 字的低声回复可存读",async()=>{
  const e=town.start(undefined,"aoniwa");e.advanceVirtual(at(7,13,5)-e.nowMs);
  const s=bindMioSession(e,town);
  try{
    let i=0;
    s.ordinary({async respond(r){return r.data.mind==="voice"?reply(++i===1?"":"啊".repeat(80)):{text:'{"changes":[]}'};}});
    assert.equal(stage(log(e))[0]?.from,"unaware");
    await s.say("澪？");
    const note=log(e).find(x=>x.kind==="turn");
    assert.ok(note?.kind==="turn"&&note.pause==="glance");
    assert.equal(stage(log(e))[0]?.from,"first_heard");
    const ctx=characterFrame(view(e),life,voice).data;
    assert.equal(ctx.对声音的认识?.length,2);
    assert.match(ctx.对声音的认识![0]!,/找不到来源/);
    assert.match(ctx.对声音的认识![1]!,/防备/);
    await s.say("听到了吗？");
    assert.equal(latestTurn(e).reply?.text.length,80);
    const restored=town.restore(saved(e));
    assert.equal(stage(log(restored))[0]?.from,"first_heard");
  }finally{s.close();}
});

test("已交换笔记的双人候选：只有投递后才占双方时段；问号和局部否定不是拒绝，整句拒词不能落约",async()=>{
  const e=town.start(undefined,"aoniwa");e.advanceVirtual(at(9,7,45)-e.nowMs);
  given(e,"shared-notes");
  const s=bindMioSession(e,town);
  let received=false;
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="voice")return {text:JSON.stringify({mind:"",say:"",mood:null,do:{concern:{text:"碰到诗织聊聊午饭",remind:"shiori"}}})};
      if(r.data.mind==="peer"&&r.actor==="lead"){
        received=true;
        return reply("中午要不要一起坐？","send_invite_lunch-seat");
      }
      return reply("");
    }});s.enablePairs();
    await s.say("午饭呢？");
    while(!received&&e.nowMs<at(9,8))await s.advance(60000);
    assert.ok(received);
    const before=saved(e);
    for(const say of ["好啊，明天几点去食堂？","不去别处了，就食堂吧","算了。",""]){
      const f=town.restore(before),read=bindMioSession(f,town);
      try{
        const yes=say.startsWith("好")||say.startsWith("不去别处");
        read.ordinary({async respond(r){
          assert.equal(r.actor,"shiori");
          assert.match(r.prompt,/accept_invite/);
          return reply(say,"accept_invite");
        }});read.enablePairs();
        await read.advance(60000);
        const booked=()=>Object.values(storyView(f).active).find(c=>c.id.startsWith("pair-mind-"));
        assert.equal(booked(),undefined);
        await read.advance(60000);
        assert.equal(!!booked(),yes);
        if(yes){
          assert.equal(booked()!.slot!.start,at(9,12,45));
          assert.deepEqual(booked()!.slot!.actors,["lead","shiori"]);
          for(const actor of ["lead","shiori"] as const)
            assert.ok(ledger(view(f),life,actor,log(f)).some(x=>x.tag==="pair-arranged"));
          const after=town.restore(saved(f));
          after.advanceVirtual(at(9,13,10)-after.nowMs);
          assert.ok(storyView(after).facts.some(x=>x.chain===booked()!.id&&x.tag==="pair-done"));
          town.restore(saved(after));
        }else assert.ok(log(f).some(t=>t.kind==="turn"&&t.ignored==="accept_invite"));
      }finally{read.close();}
    }
  }finally{s.close();}
});
