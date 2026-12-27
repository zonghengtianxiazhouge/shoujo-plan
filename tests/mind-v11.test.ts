import { given } from "./fixtures/mind-facts.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { at,town,latestTurn,moment } from "./fixtures/lived-stories.ts";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { diaryPapers,notePoint,replySlip } from "../src/player/town-moments.ts";
import { scrapbook } from "../src/player/scrapbook.ts";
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
const peer:Cue={key:"hello",scene:"peer",actor:"lead",peer:"shiori",reason:"碰见了"};
const voice:Cue={key:"voice",scene:"voice",actor:"lead",reason:"来话",incoming:["前天千夏到底怎么回你的来着？"]};
const reply=(say:string,action:string|null=null,confirm?:string)=>({text:JSON.stringify({mind:"",say,do:{action,confirm,beat:"open"},mood:null})});
const saved=(e:ReturnType<typeof town.start>)=>readManualSave(writeManualSave(e.snapshot()));
const noEpoch=(p:unknown)=>assert.doesNotMatch(JSON.stringify(p),/\b\d{13}\b/);
const lead="lead" as const;

test("语感与场合：不把同学的协议和日程发给玩家，也不把声音切片塞进同学场合",()=>{
  assert.equal(mio.split("对方：").length-1,6);
  assert.doesNotMatch(mio,/管家太明显|什么面|打印机/);
  assert.doesNotMatch(characterSystem(lead,"voice"),/beat|volume/);
  assert.doesNotMatch(characterSystem(lead,"solo"),/beat|volume/);
  assert.match(characterSystem(lead,"peer"),/她没听见或没答应，就还没约好[\s\S]*beat.*volume/);
  const e=town.start(undefined,"aoniwa");e.advanceVirtual(at(9,7,50)-e.nowMs);
  assert.ok(candidates(view(e),life,peer,[]).some(o=>o.offer?.place==="canteen"));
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
  const entries:Entry[]=[{v:3,actor:lead,at:when-DAY_MS,id:"prior",timeline:"t",kind:"review",day:day-2,
    value:{diary:"记在这里。",memory_cards:[],friend_updates:[{peer:"chinatsu",impression:"还不错。",episode_slice:"她叫我了。",source_ids:["old"]}],
      growth_clues:[],mood_and_concerns:{drop_moods:[],keep_concerns:[{text:"问她",remind:"chinatsu"}]}}}];
  const dayPacket=nightly(lead,day,entries,list);
  noEpoch(dayPacket);assert.deepEqual(dayPacket.today.map(x=>x.id),["e","speech","priv"]);
  assert.doesNotMatch(JSON.stringify(dayPacket.friends),/source_ids|"day"/);
  assert.equal(dayPacket.friends[0]?.同学,"藤原千夏");
  const setback:Source={...event,id:"interruption",phase:"interrupt",text:"活动暂停。"};
  const weekly=growth(lead,day,when-6*DAY_MS,entries,[...list,setback])!.data;
  noEpoch(weekly);
  assert.equal(weekly.current_persona.text,undefined);
  assert.doesNotMatch(JSON.stringify(weekly),/语感参考|说话的方式|打印机/);
  assert.deepEqual(weekly.counter_examples.map(x=>x.id),["interruption"]);
  assert.deepEqual(weekly.other_context.map(x=>x.id),["diary","diary2"]);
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
      read.ordinary({async respond(){calls.push("关闭后代答");return reply("");}},false,undefined,undefined,
        {verify:async()=>{},talk:()=>"off",voice:()=>false});
      await read.drain();
      assert.equal(interactionView(restore).jobs["u-"+turn.id]?.status,"ready");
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
        other.ordinary();
        await assert.rejects(other.retry({kind:"conversation",owner:turn.id}),/重新连接/);
        await other.retry();
        assert.equal(latestTurn(retry).receipt,null);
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

test("即时来话失败：断开、读档、关闭表达都不能代答；重连仅按原分句送达一次",async()=>{
  const e=town.start(undefined,"aoniwa-opening"),s=bindMioSession(e,town);
  const lines=["在吗？","听得到吗？"];
  try{
    s.ordinary({async respond(){return {text:"invalid"};}});
    await Promise.all(lines.map(line=>s.say(line)));
    const original=latestTurn(e),scope={kind:"conversation" as const,owner:original.id};
    assert.equal(interactionView(e).jobs["u-"+original.id]?.mindLines,undefined);
    s.ordinary();
    await assert.rejects(s.retry(scope),/重新连接/);
    await s.retry();await s.drain();
    assert.equal(latestTurn(e).receipt,null);
    const loaded=town.restore(saved(e)),ui=mioPlayer(loaded,town);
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
      assert.equal(latestTurn(town.restore(saved(loaded))).id,original.id);
      ui.disconnect("ordinary");
      await ui.say("你好。");
      assert.equal(latestTurn(loaded).reply?.mode,"mock","主动发起的独立离线示例仍可用");
    }finally{ui.close();}
  }finally{s.close();}
});

test("只听见、拒绝、沉默、普通引述都不算收下便签",async()=>{
  const e=town.start(20261206,"aoniwa");e.advanceVirtual(at(7,19,5)-e.nowMs);
  const s=bindMioSession(e,town),point=moment(e,"study-outline")!.id,input="给下次留张便签「别急着翻答案」";
  const replies=[reply("我记下了。"),...[
    "不想记。","我不想把这些话写下来。","我不会将这句话抄在便签上。","我先不写了。","暂不写。","我暂时不想把「别急着翻答案」记在这里。","以后再写吧。","","……","「别急着翻答案」"
  ].map(line=>reply(line,"keep_memo")),reply("嗯。","keep_memo")];
  try{
    s.ordinary({async respond(r){
      return r.data.mind==="voice"?replies.shift()!:{text:'{"changes":[]}'};
    }});
    const attempts=replies.length;
    for(let i=0;i<attempts;i++){
      const paper=replies.length!==1;
      await s.say(input,point,{paper});
      const turn=latestTurn(e);
      assert.ok(turn.receipt&&!turn.receipt.scene&&!turn.reply?.takeIdea&&!moment(e,"episode-memo"),turn.reply?.text);
    }
    assert.equal(replies.length,0);
    assert.ok(notePoint(town.restore(saved(e)),{id:point}));
  }finally{s.close();}
});

test("便签以明确的当下意愿为准；未确认、指向不符或只说不写，都不落纸",async()=>{
  for(const [line,accept] of [
    ["我不打算替你写这张便签。",false],["写便签？才不要呢。",false],["我不是不想写，我现在就写。",true],
    ["我现在就写……算了。",false],["我不是不想写，等明天再说吧。",false],["我听到了。",false],
    ["就这样。",true],["就这样。",false],["我已经写好了。",false],["你记下来。",false],["我不是不想写。",false],["我记下来好不好？",false],["不用担心，我会把『别急着翻答案』写在这里。",true],["我刚刚记下来了。",true]
  ] as const){
    const e=town.start(20261206,"aoniwa");e.advanceVirtual(at(7,19,5)-e.nowMs);
    const s=bindMioSession(e,town),point=moment(e,"study-outline")!.id;
    let requests=0;
    try{
      s.ordinary({async respond(r){
        if(r.data.mind!=="voice")return {text:'{"changes":[]}'};
        requests++;
        return reply(line,"keep_memo",accept?"write_now":"decline");
      }});
      await s.say("给下次留张便签「别急着翻答案」",point,{paper:true});
      const turn=latestTurn(e);
      assert.equal(requests,1);assert.equal(turn.reply?.text,line);
      assert.equal(turn.reply?.takeIdea===true,accept,line);
      assert.deepEqual(turn.receipt?.scene,accept?{fact:point,idea:"memo"}:undefined);
      assert.equal(!!moment(town.restore(saved(e)),"episode-memo"),accept,line);
    }finally{s.close();}
  }
});

test("联网便签：排队未送达，读档重试后同一件事只留一张，跨日仍可查且只在澪本人经历中",async()=>{
  const e=town.start(20261206,"aoniwa");e.advanceVirtual(at(7,8,15)-e.nowMs);
  const s=bindMioSession(e,town),point=moment(e,"happening-tried-eat-bread")!.id;
  const words="放学去公园还是图书馆",input="给下次留张便签「"+words+"」";
  const offered:string[][]=[];
  const connect=(session:typeof s)=>session.ordinary({async respond(r){
    if(r.data.mind!=="voice")return {text:'{"changes":[]}'};
    offered.push(JSON.parse(r.prompt).candidates.map((c:{candidateId:string})=>c.candidateId));
    return offered.length===1?{text:"invalid"}:reply("我写在这儿，忘不了。","keep_memo","write_now");
  }});
  try{
    connect(s);await s.say(input,point,{paper:true});assert.equal(offered.length,0);
    e.advanceVirtual(at(7,12)-e.nowMs);await s.drain();
    assert.ok(!latestTurn(e).receipt&&!moment(e,"episode-memo"));
    const loaded=town.restore(saved(e)),resume=bindMioSession(loaded,town),owner=latestTurn(loaded).id;
    try{
      connect(resume);await resume.retry({kind:"conversation",owner});
      const memo=moment(loaded,"episode-memo")!;
      assert.equal(memo.causes[0]?.id,point);assert.ok(!JSON.stringify(memo).includes(words));
      assert.deepEqual(replySlip(loaded,owner),{yourWords:words});
      assert.equal(notePoint(loaded,{id:point}),undefined);
      await resume.retry({kind:"conversation",owner});
      await resume.say(input,point,{paper:true});
      assert.deepEqual(offered,[["keep_memo"],["keep_memo"],[]]);
      resume.ordinary();await resume.advance(at(8,12)-loaded.nowMs);
      const later=town.restore(saved(loaded));
      assert.equal(storyView(later).facts.filter(f=>f.tag==="episode-memo").length,1);
      assert.deepEqual(diaryPapers(later,at(7,0)),[{yourWords:words}]);
      assert.deepEqual(scrapbook(later).flatMap(l=>l.items).find(i=>i.id===memo.id)?.note,{yourWords:words});
      assert.equal(characterFrame(view(later),life,{...voice,pointedAt:point}).data.这件事的便签,words);
      for(const actor of ["lead","chinatsu","rina","shiori"] as const)
        assert.equal(ledger(view(later),life,actor,log(later)).some(x=>x.tag==="memo"&&x.text.includes(words)),actor==="lead");
      const forged=saved(later);
      (forged.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>).turns[owner]!.reply!.takeIdea=false;
      assert.throws(()=>town.restore(forged));
    }finally{resume.close();}
  }finally{s.close();}
});

test("便签改发：保留原事件和模式，撤销、失败不替换；有效沉默落档后旧句不可再试",async()=>{
  const e=town.start(20261206,"aoniwa");e.advanceVirtual(at(7,19,5)-e.nowMs);
  const ui=mioPlayer(e,town),point=moment(e,"study-outline")!.id;
  const original="给下次留张便签「圈住那一题」",revision="给下次留张便签「明天再看看」";
  const calls:string[][]=[],points:string[]=[];let ok=false;
  const connect=()=>ui.enterTown({model:"fixture",attach(session){
    session.ordinary({async respond(r){
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      const data=JSON.parse(r.prompt);
      calls.push(data.incoming_messages);points.push(data.指给你看);
      return ok?reply(""):{text:"invalid"};
    }});
    return undefined;
  }});
  try{
    connect();
    const privateFact=storyView(e).facts.find(f=>f.tag==="private-message-history")!;
    assert.equal((await ui.say(original,privateFact.id,{paper:true})).accepted,false);
    assert.equal(calls.length,0,"不为无权指向的事调用模型");
    await ui.say(original,point,{paper:true});
    const first=latestTurn(e).id;
    await ui.retryConversation(first);
    const failed=ui.journal().conversation.at(-1)!;
    assert.equal(failed.id,first);assert.equal(failed.pointedAt,point);assert.equal(failed.paper,true);
    assert.match(ui.subject(point).line,/作业本/);
    const sleeping=town.restore(saved(e)),night=bindMioSession(sleeping,town);
    try{
      sleeping.advanceVirtual(at(7,22,45)-sleeping.nowMs);
      night.ordinary({async respond(){calls.push(["不该发出"]);return reply("");}});
      await assert.rejects(night.retry({kind:"conversation",owner:first}),/睡着了，醒来再试/);
      assert.equal(latestTurn(sleeping).receipt,null);
    }finally{night.close();}
    const edit=()=>ui.say(revision,point,{paper:true,replaces:first});
    ui.disconnect("ordinary");
    assert.equal((await edit()).accepted,false);
    assert.deepEqual(calls,[[original],[original]]);
    connect();
    const cancelled=edit();ui.cancelGeneration();await cancelled;
    assert.equal(ui.journal().conversation.length,1);
    assert.equal(ui.journal().conversation[0]!.retry,true);
    await edit();
    const second=latestTurn(e);
    assert.equal(second.pointedAt,point);assert.equal(second.sent?.replaces,first);
    assert.ok(ui.journal().conversation.every(t=>t.retry));
    ok=true;await ui.retryConversation(second.id);
    assert.ok(latestTurn(e).silence);
    assert.match(points[0]!,/我在页边留下/);
    assert.notEqual(points[0],ui.subject(point).line,"不能把玩家旁白传给本人");
    assert.equal(new Set(points).size,1,"重试和改发给澪看的仍是同一件事");
    const count=calls.length;
    await ui.retryConversation(first);await ui.retry();
    assert.equal(calls.length,count);
    const restored=town.restore(saved(e)),other=mioPlayer(restored,town);
    try{
      const history=other.journal().conversation;
      assert.equal(history.length,2);
      assert.match(history[0]!.delivery,/未送达.*已替换/);
      assert.equal(history[0]!.retry,false);assert.equal(history[1]!.paper,true);
      await other.retryConversation(first);
      assert.equal(interactionView(restored).turns[first]!.receipt,null);
      const forged=saved(restored);
      const state=forged.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>;
      delete state.turns[second.id]!.sent;
      assert.throws(()=>town.restore(forged),/原记录不符/);
    }finally{other.close();}
  }finally{ui.close();}
});

test("上课时重试有原因；排队改发须等实际听见，跨档不重发旧句",async()=>{
  const e=town.start(20261206,"aoniwa");e.advanceVirtual(at(7,7,45)-e.nowMs);
  const s=bindMioSession(e,town),point=moment(e,"happening-tried-eat-bread")!.id;
  try{
    s.ordinary({async respond(){return {text:"invalid"};}});
    await s.say("明早呢？",point);
    const first=latestTurn(e).id;
    e.advanceVirtual(at(7,8,15)-e.nowMs);
    await assert.rejects(s.retry({kind:"conversation",owner:first}),/等她有空再试/);
    await s.say("明早也吃吗？",point,{replaces:first,paper:false});
    const restored=town.restore(saved(e)),ui=mioPlayer(restored,town);
    try{
      const prior=()=>ui.journal().conversation.find(t=>t.id===first)!;
      assert.match(prior().delivery,/等待改发/);assert.equal(prior().retry,false);
      await ui.retryConversation(first);
      restored.advanceVirtual(at(7,12)-restored.nowMs);
      ui.enterTown({model:"fixture",attach(session){
        session.ordinary({async respond(){return reply("也许。");}});return undefined;
      }});
      await ui.drain();
      assert.match(prior().delivery,/已替换/);
      assert.equal(interactionView(restored).turns[first]!.receipt,null);
      assert.equal(latestTurn(town.restore(saved(restored))).pointedAt,point);
    }finally{ui.close();}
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

test("双人候选：只有确认答应且当面投递后才占双方时段；口头答应和沉默都不能单独落约",async()=>{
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
    for(const [say,confirm] of [["好啊，明天几点去食堂？","accept"],["不去别处了，就食堂吧","accept"],["算了。",undefined],["好啊，明天几点去食堂？",undefined],["","accept"]] as const){
      const f=town.restore(before),read=bindMioSession(f,town);
      try{
        const yes=!!say&&confirm==="accept";
        read.ordinary({async respond(r){
          assert.equal(r.actor,"shiori");
          assert.match(r.prompt,/accept_invite/);
          return reply(say,"accept_invite",confirm);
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
