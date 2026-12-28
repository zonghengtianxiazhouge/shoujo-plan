import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { type EngineSnapshot } from "../src/core/world.ts";
import { interactionView } from "../src/interaction/state.ts";
import { type TaskRequest } from "../src/model/tasks.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { scrapbook } from "../src/player/scrapbook.ts";
import { diaryPapers,notePoint,replySlip } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town,latestTurn,moment } from "./fixtures/lived-stories.ts";
import { answer,life,own,rejectEdit,reload,reply,saved,voice,within } from "./fixtures/mind-session.ts";

const writing=(when=at(7,19,5))=>{
  const e=town.start(20261206);
  e.advanceVirtual(when-e.nowMs);
  return e;
};
const input="给下次留张便签「别急着翻答案」";
const key=(e:ReturnType<typeof writing>)=>moment(e,"study-outline")!.id;
const fileState=(file:EngineSnapshot)=>file.world.attributes["interaction.world"] as ReturnType<typeof interactionView>;
const blank=()=>answer({changes:[]});

test("同一作业本上的便签只服从本次明确决定，不能靠台词猜测",async()=>{
  const original=writing(),point=key(original);
  const refusals=[
    "不想记。","我不想把这些话写下来。","我不会将这句话抄在便签上。","我先不写了。","暂不写。",
    "我暂时不想把「别急着翻答案」记在这里。","以后再写吧。","","……","「别急着翻答案」"
  ];
  const cases=[
    ...refusals.map(line=>[line,false,reply(line,"keep_memo"),true] as const),
    ["嗯。",false,reply("嗯。","keep_memo"),false],
    ["我记下了。",false,reply("我记下了。"),true],
    ...([
    ["我不打算替你写这张便签。",false],["写便签？才不要呢。",false],["我不是不想写，我现在就写。",true],
    ["我现在就写……算了。",false],["我不是不想写，等明天再说吧。",false],["我听到了。",false],
    ["就这样。",true],["就这样。",false],["我已经写好了。",false],["你记下来。",false],["我不是不想写。",false],["我记下来好不好？",false],["不用担心，我会把『别急着翻答案』写在这里。",true],["我刚刚记下来了。",true]

    ] as const).map(([line,accepted])=>[line,accepted,reply(line,"keep_memo",accepted?"write_now":"decline"),true] as const),
  ] as const;
  for(const [line,accepted,response,paper] of cases){
    const e=reload(original);
    let calls=0;
    await within(e,async s=>{
      s.ordinary({async respond(r){if(r.data.mind!=="voice")return blank();calls++;return response;}});
      await s.say(input,point,{paper});
    });
    const copy=reload(e),turn=latestTurn(copy);
    assert.equal(calls,1);
    assert.ok(turn.receipt);
    assert.equal(turn.reply?.text??"",line);
    assert.equal(turn.reply?.takeIdea===true,accepted,line);
    assert.deepEqual(turn.receipt.scene,accepted?{fact:point,idea:"memo"}:undefined);
    assert.equal(!!moment(copy,"episode-memo"),accepted);
    assert.equal(!!notePoint(copy,{id:point}),!accepted);
  }
});

test("排队、失败、重试与跨日重开后只有一张便签，公开事件没有私密正文",async()=>{
  const e=writing(at(7,8,15)),point=moment(e,"happening-tried-eat-bread")!.id;
  const words="放学去公园还是图书馆",line="给下次留张便签「"+words+"」";
  const offered:string[][]=[];
  const service={async respond(r:TaskRequest){
    if(r.data.mind!=="voice")return blank();
    offered.push(JSON.parse(r.prompt).candidates.map((c:{candidateId:string})=>c.candidateId));
    return offered.length===1?{text:"invalid"}:reply("我写在这儿，忘不了。","keep_memo","write_now");
  }};
  await within(e,async s=>{
    s.ordinary(service);
    await s.say(line,point,{paper:true});
    assert.equal(offered.length,0);
    e.advanceVirtual(at(7,12)-e.nowMs);
    await s.drain();
    assert.ok(!latestTurn(e).receipt&&!moment(e,"episode-memo"));
  });
  const loaded=reload(e),owner=latestTurn(loaded).id;
  await within(loaded,async s=>{
    s.ordinary(service);
    await s.retry({kind:"conversation",owner});
    assert.equal(notePoint(loaded,{id:point}),undefined);
    assert.deepEqual(replySlip(loaded,owner),{yourWords:words});
    await s.retry({kind:"conversation",owner});
    await s.say(line,point,{paper:true});
    assert.deepEqual(offered,[["keep_memo"],["keep_memo"],[]]);
    s.ordinary();
    await s.advance(at(8,12)-loaded.nowMs);
  });
  const later=reload(loaded),memo=moment(later,"episode-memo")!;
  assert.equal(memo.causes[0]?.id,point);
  assert.ok(!JSON.stringify(memo).includes(words));
  assert.equal(storyView(later).facts.filter(f=>f.tag==="episode-memo").length,1);
  assert.deepEqual(diaryPapers(later,at(7,0)),[{yourWords:words}]);
  assert.deepEqual(scrapbook(later).flatMap(l=>l.items).find(i=>i.id===memo.id)?.note,{yourWords:words});
  assert.equal(characterFrame(view(later),life,{...voice,pointedAt:point}).data.这件事的便签,words);
  for(const actor of ["lead","chinatsu","rina","shiori"] as const)
    assert.equal(own(later,actor).some(x=>x.tag==="memo"&&x.text.includes(words)),actor==="lead");
  rejectEdit(saved(later),bad=>{fileState(bad).turns[owner]!.reply!.takeIdea=false;});
});

test("相同来话是否为便签只取决于发送方式，指向作业本也不猜测",async()=>{
  const original=writing(),point=key(original);
  for(const paper of [false,true]){
    const e=reload(original);
    await within(e,async s=>{
      s.ordinary({async respond(){return {text:"invalid"};}});
      await s.say(input,point,paper?{paper}:undefined);
    });
    const ui=mioPlayer(reload(e),town);
    try{
      const turn=ui.journal().conversation.at(-1)!;
      assert.equal(turn.pointedAt,point);
      assert.deepEqual([turn.input,turn.paper,turn.retry],[input,paper,true]);
    }finally{ui.close();}
  }
});

test("改发沿用本人经历；指向私事、入睡、断线、取消与失败均不等于已替换",async()=>{
  const e=writing(),point=key(e),ui=mioPlayer(e,town);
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

    assert.deepEqual([failed.id,failed.pointedAt,failed.paper],[first,point,true]);
    assert.match(ui.subject(point).line,/作业本/);
    const sleeping=reload(e);
    sleeping.advanceVirtual(at(7,22,45)-sleeping.nowMs);
    await within(sleeping,async s=>{
      s.ordinary({async respond(){calls.push(["不该发出"]);return reply("");}});
      await assert.rejects(s.retry({kind:"conversation",owner:first}),/睡着了，醒来再试/);
      assert.equal(latestTurn(sleeping).receipt,null);
    });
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

    const restored=reload(e),other=mioPlayer(restored,town);
    try{
      const [old,current]=other.journal().conversation;
      assert.equal(other.journal().conversation.length,2);
      assert.match(old!.delivery,/未送达.*已替换/);
      assert.equal(old!.retry,false);
      assert.equal(current!.paper,true);
      await other.retryConversation(first);
      assert.equal(interactionView(restored).turns[first]!.receipt,null);
      rejectEdit(saved(restored),bad=>{delete fileState(bad).turns[second.id]!.sent;});
    }finally{other.close();}
  }finally{ui.close();}
});

test("上课不强行重试，排队改发须等午间实际送达",async()=>{
  const e=writing(at(7,7,45)),point=moment(e,"happening-tried-eat-bread")!.id;
  let first="";
  await within(e,async s=>{
    s.ordinary({async respond(){return {text:"invalid"};}});
    await s.say("明早呢？",point);
    first=latestTurn(e).id;
    e.advanceVirtual(at(7,8,15)-e.nowMs);
    await assert.rejects(s.retry({kind:"conversation",owner:first}),/等她有空再试/);
    await s.say("明早也吃吗？",point,{replaces:first,paper:false});
  });
  const restored=reload(e),ui=mioPlayer(restored,town);
  try{
    const prior=()=>ui.journal().conversation.find(t=>t.id===first)!;
    assert.match(prior().delivery,/等待改发/);
    assert.equal(prior().retry,false);
    await ui.retryConversation(first);
    restored.advanceVirtual(at(7,12)-restored.nowMs);
    ui.enterTown({model:"fixture",attach(session){
      session.ordinary({async respond(){return reply("也许。");}});return undefined;
    }});
    await ui.drain();
    assert.match(prior().delivery,/已替换/);
    assert.equal(interactionView(restored).turns[first]!.receipt,null);
    assert.equal(latestTurn(reload(restored)).pointedAt,point);
  }finally{ui.close();}
});
