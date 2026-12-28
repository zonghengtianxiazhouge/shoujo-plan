import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { json } from "../src/core/json.ts";
import { waitsForAttention,waitsForVoice } from "../src/interaction/conversation.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { stage } from "../src/interaction/mind/review.ts";
import { ticket } from "../src/interaction/mind/runtime.ts";
import { log,COMMIT } from "../src/interaction/mind/types.ts";
import { command } from "../src/interaction/runtime.ts";
import { interactionView,BEGIN } from "../src/interaction/state.ts";
import { MINUTE,HOUR } from "../src/life/types.ts";
import { type TaskRequest } from "../src/model/tasks.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";
import { lunchInvitation as setup,as,speech } from "./fixtures/lunch-invitation.ts";
import { answer,arrive,life,ordinary,rejectEdit,reload,reply,saved,start,voice,within } from "./fixtures/mind-session.ts";

const lines=["澪","我有件事想跟你说。"];
const retry=(owner:string)=>({kind:"conversation" as const,owner});
const job=(e:ReturnType<typeof town.start>)=>interactionView(e).jobs["u-"+latestTurn(e).id]!;
const stalled=()=>{
  let send!:(r:TaskRequest)=>void,release!:(result:{text:string})=>void;
  const first=new Promise<TaskRequest>(resolve=>{send=resolve;});
  return {first,hold(r:TaskRequest){send(r);return new Promise<{text:string}>(resolve=>{release=resolve;});},
    late(){release(reply("迟到的回答"));}};
};

test("忙碌合发按原分句排队，造假的排队内容读不回；离线取档及禁用回应不代答",async()=>{
  const e=town.start(),start=e.nowMs,calls:unknown[]=[];
  await within(e,async s=>{
    s.ordinary({async respond(){calls.push("提前请求");return reply("");}});
    await Promise.all(lines.map(line=>s.say(line)));
    const turn=latestTurn(e);
    assert.deepEqual([job(e).status,turn.input,turn.receipt,stage(log(e))[0]?.from],["waiting",lines.join("\n"),null,"unaware"]);
    rejectEdit(saved(e),copy=>{
      const state=copy.world.attributes["interaction.world"] as ReturnType<typeof interactionView>;
      state.jobs["u-"+turn.id]!.mindLines=["换过的原话"];
    });
    const restored=reload(e);
    await within(restored,async read=>{
      await read.advance(55*MINUTE);
      assert.equal(latestTurn(restored).receipt,null);
      assert.equal(calls.length,0);
      const interrupted=reload(restored);
      read.ordinary({async respond(){calls.push("关闭后代答");return reply("");}},false,undefined,undefined,
        {verify:async()=>{},talk:()=>"off",voice:()=>false});
      await read.drain();
      assert.equal(job(restored).status,"ready");
      const live={async respond(r:TaskRequest){calls.push(JSON.parse(r.prompt).incoming_messages);return reply("什么事？");}};
      read.ordinary(live);
      await read.drain();await read.drain();
      assert.deepEqual(calls,[lines]);
      const copy=reload(restored),heard=latestTurn(copy);
      assert.deepEqual([heard.id,heard.at,heard.receipt?.at,heard.reply?.text],[turn.id,start,restored.nowMs,"什么事？"]);
      const archive=townChronicle(copy,life).between(start,copy.nowMs).filter(row=>row.id==="life.conversation");
      assert.deepEqual(archive.map(row=>row.atMs),[restored.nowMs,restored.nowMs]);
      assert.match(String(archive[0]?.payload),/^你说：澪/);
      assert.equal(job(copy).attempt,1);
      assert.equal(stage(log(copy))[0]?.from,"first_heard");
      await within(interrupted,async other=>{
        const request=stalled();
        other.ordinary({respond:request.hold});
        const sending=other.drain();
        await request.first;
        other.cancelGeneration();
        await sending;
        request.late();
        assert.equal(job(interrupted).error,"interrupted");
        other.ordinary();
        await assert.rejects(other.retry(retry(turn.id)),/重新连接/);
        await other.retry();
        assert.equal(latestTurn(interrupted).receipt,null);
        other.ordinary(live);
        await other.retry(retry(turn.id));
        assert.deepEqual(calls,[lines,lines]);
        assert.equal(latestTurn(reload(interrupted)).reply?.text,"什么事？");
      });
    });
    let delivered=0;
    s.ordinary({async respond(){delivered++;return reply("");}});
    await s.advance(55*MINUTE);
    assert.equal(delivered,1);
    assert.equal(latestTurn(e).receipt?.at,start+50*MINUTE);
    assert.equal(latestTurn(reload(e)).silence?.at,start+50*MINUTE);
  });
});

test("即时失败重载后明确区分未连接、禁用和在途；新发的离线示例不补写旧句",async()=>{
  const e=town.start(undefined,"aoniwa-opening");
  await within(e,async s=>{
    s.ordinary({async respond(){return {text:"invalid"};}});
    await Promise.all(lines.map(line=>s.say(line)));
    const original=latestTurn(e);
    assert.equal(job(e).mindLines,undefined);
    s.ordinary();
    await assert.rejects(s.retry(retry(original.id)),/重新连接/);
    await s.retry();await s.drain();
    assert.equal(latestTurn(e).receipt,null);
  });
  const loaded=reload(e),original=latestTurn(loaded),ui=mioPlayer(loaded,town);
  try{
    const retry=()=>ui.retryConversation(original.id);
    assert.equal(ui.journal().heardPlayer,false);
    assert.equal(ui.voiceIssue(ui.journal().conversation[0]!.route),"connect");
    await assert.rejects(retry(),/重新连接/);
    let enabled=false;
    const calls:string[][]=[];
    ui.enterTown({model:"fixture",attach(session){
      session.ordinary({async respond(r){
        if(r.data.mind==="judge")return {text:'{"changes":[]}'};
        calls.push(JSON.parse(r.prompt).incoming_messages);return reply("听得见。");
      }},false,undefined,undefined,{verify:async()=>{},talk:()=>"off",voice:()=>enabled});
      return undefined;
    }});
    const before=loaded.historySize;
    assert.equal(ui.voiceIssue(),"express");
    assert.equal((await ui.say("只留在草稿")).accepted,false);
    await assert.rejects(retry(),/回应已关闭/);
    assert.equal(loaded.historySize,before);
    assert.deepEqual(calls,[]);
    enabled=true;
    const first=retry();
    await assert.rejects(retry(),/还在处理/);
    await first;await retry();
    assert.deepEqual(calls,[lines]);
    assert.equal(ui.journal().heardPlayer,true);
    assert.equal(ui.journal().conversation.length,1);
    assert.equal(latestTurn(reload(loaded)).id,original.id);
    ui.disconnect("ordinary");
    await ui.say("你好。");
    assert.equal(latestTurn(loaded).reply?.mode,"mock","主动发起的独立离线示例仍可用");
  }finally{ui.close();}
});

test("补句撤销旧请求；沉默、被忽略的动作、失败与超限翻书各有独立结果",async()=>{
  const {e,s}=setup();
  try{
    const hold=stalled();
    let count=0;
    s.ordinary({async respond(r){
      return ++count===1?hold.hold(r):as(speech("","accept_invite","drop","先不出声。"));
    }});
    const task=s.say("等一下"),req=await hold.first;
    assert.ok(s.appendLine("还有一句"));
    assert.ok(req.signal!.aborted);
    hold.late();
    await task;
    assert.equal(count,2);
    assert.equal(latestTurn(e).input,"等一下\n还有一句");
    assert.ok(latestTurn(e).silence);
    assert.ok(log(e).some(x=>x.kind==="turn"&&x.ignored==="accept_invite"));
    reload(e);
    s.ordinary({async respond(){throw Error("test");}});
    await s.say("还在吗");
    const id=latestTurn(e).id;
    assert.equal(interactionView(e).jobs["u-"+id]?.status,"failed");
    assert.equal(latestTurn(e).silence,undefined);
    s.ordinary({async respond(){return as(speech("在。"));}});
    await s.retry({kind:"conversation",owner:id});
    assert.equal(latestTurn(e).reply?.text,"在。");
    reload(e);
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

    assert.equal(job(reload(e)).status,"failed");
  }finally{s.close();}
});

test("同一句在回复完成时已跨帧：不留幽灵回执，主动重发只听见一次",async()=>{
  const e=arrive(),ui=mioPlayer(e,town),pending=stalled();
  let sent=false;
  try{
    ui.enterTown({model:"fixture",attach(s){
      s.ordinary({async respond(r){
        if(r.data.mind==="judge")return answer({changes:[]});
        if(sent)return reply("嗯。");
        sent=true;
        return pending.hold(r);
      }});
      return undefined;
    }});
    const sending=ui.say("是我。");
    await pending.first;
    e.advanceVirtual(1);
    pending.late();
    const failed=await sending;
    assert.equal(failed.accepted,false);
    assert.match(failed.text,/重试/);
    assert.equal(log(e).length,0);
    assert.equal(ui.journal().conversation.length,0);
    assert.equal((await ui.say("是我。")).accepted,true);
    assert.deepEqual(ui.journal().conversation.map(t=>t.input),["是我。"]);
    assert.equal(log(reload(e)).filter(e=>e.kind==="turn"&&e.result).length,1);
  }finally{ui.close();}
});

test("新消息和队中消息共用注意力；六小时内保留全部原话和念头，下一毫秒全部退出",async()=>{
  const e=start();
  for(let i=0;i<7;i++)command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"turn",
    cue:{...voice,incoming:["第"+i+"句"]},value:{say:"嗯",mind:"我听到了。",mood:null,do:null}}));
  const recent=()=>characterFrame(view(e),life,voice).data.近期原话与自己的念头;
  assert.equal(recent().length,21);assert.equal(recent()[0]!.text,"第0句");
  const other=characterFrame(view(e),life,{actor:"rina",scene:"solo",key:"alone",reason:"独处"});
  assert.ok(!JSON.stringify(other).includes("第0句"));
  e.advanceVirtual(6*HOUR);assert.equal(recent().length,21);
  e.advanceVirtual(1);assert.equal(recent().length,0);
  e.advanceVirtual(at(7,8,30)-e.nowMs);
  const r=view(e),state=interactionView(e);
  assert.ok(waitsForAttention(life,town.options,r,state,"lead"));
  assert.equal(waitsForVoice(life,town.options,r,state),false);
  const id="talk-"+e.historySize;
  command(e,BEGIN,{actor:"lead",id,input:"早上好",choice:null,mindLines:["早上好"]});
  assert.equal(job(e).status,"ready");
  await within(e,async s=>{
    s.ordinary({async respond(r){return r.data.mind==="judge"?answer({changes:[]}):reply("嗯。");}});
    await s.drain();
    assert.equal(latestTurn(reload(e)).reply?.text,"嗯。");
  });
});

test("公共场合合法沉默只抬眼，低声回话可以写到八十个字",async()=>{
  const e=arrive(at(7,13,5));
  await within(e,async s=>{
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
    const restored=reload(e);
    assert.equal(stage(log(restored))[0]?.from,"first_heard");
  });
});

for(const kind of ["judge","peer"])test("停用和失败不代替本人作决定，重连同一机会仍可回应 · "+kind,async()=>{
  const e=arrive(kind==="judge"?at(9,13,5):at(7,7,53));
  const attempts=["disabled","failure","enabled"];
  const words=["别再看了。","别盯着。","先停一下。"];
  let calls=0,status="";
  await within(e,async s=>{
    const service={
      local:(r:TaskRequest)=>status==="disabled"&&(kind==="peer"||r.data.mind==="judge"),
      async respond(r:TaskRequest){
        if(kind==="judge"&&r.data.mind!=="judge")return answer(ordinary);
        calls++;
        if(status==="failure")throw Error("fixture");
        return kind==="judge"?answer({changes:[]}):reply("");
      }
    };
    if(kind==="judge")s.ordinary(service);
    for(const [i,mode] of attempts.entries()){
      status=mode;
      if(kind==="judge")await s.say(words[i]!);
      else{s.ordinary(service);s.enablePairs();await s.drain();}
      assert.equal(calls,i);
      const entries=log(reload(e));
      if(kind==="judge")assert.equal(entries.filter(x=>x.kind==="judge").length,i===2?1:0);
      else{
        const turns=entries.filter(x=>x.kind==="turn");
        assert.equal(turns.length,i+1);
        assert.equal(new Set(turns.map(t=>t.cue.key)).size,1);
        if(i<2)assert.equal(turns.at(-1)?.result,null);
        else assert.equal(turns.at(-1)?.result?.say,"");
      }
    }
  });
});
