import assert from "node:assert/strict";
import { test } from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { command } from "../src/interaction/runtime.ts";
import { mioReadLines, mioReadProtocol } from "../src/interaction/mio-narrative-contract.ts";
import { MIO_REVIEW } from "../src/interaction/mio-narrative-review.ts";
import { interactionView } from "../src/interaction/state.ts";
import { decodeMioReply } from "../src/model/mio-narrative.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { storyLifeCommand } from "../src/life/runtime.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import type { InteractionState } from "../src/interaction/types.ts";

const minute=60_000, invite="要不要去学校图书馆看会儿书？";
const alternateInvite="想不想去图书馆读会儿书？";
const agreed=mioReadLines.accept[0]!, refused=mioReadLines.refuse[0]!, waiting=mioReadLines.undecided[0]!;
const personal=(original:string)=>({scope:"personal",items:[invite,alternateInvite].includes(original)?[{kind:"suggest",quote:original}]:[]});
const answer=(text:string,tags:object={})=>text+"\n<<<判定>>>\n"+JSON.stringify(tags);
const save=(e:ReturnType<ReturnType<typeof officialTown>["start"]>)=>readManualSave(writeManualSave(e.snapshot()));

test("新卡是自然中文且只发有出处的私聊；判定不接受越界字段或无邀约答应",()=>{
  assert.deepEqual(decodeMioReply(answer(agreed,{choice:"accept"}),[],true),
    {text:agreed,refs:[],narrativeChoice:"accept"});
  assert.throws(()=>decodeMioReply(answer(agreed+"不过我又不想去了。",{choice:"accept"}),[],true),/不一致/);
  assert.throws(()=>decodeMioReply(answer("好。",{choice:"accept"}),[],false),/本轮/);
  assert.throws(()=>decodeMioReply(answer("做完了。",{status:"completed"}),[],true),/字段/);
  assert.throws(()=>decodeMioReply(answer("我记得。",{refs:["m-99"]}),[],false),/引用/);
  assert.throws(()=>decodeMioReply("澪：嗯。\n<<<判定>>>\n{}",[],false),/分隔/);
  assert.deepEqual(decodeMioReply("<<<判定>>>\n{\"silence\":true}",[],false,true),{silence:true});
  assert.throws(()=>decodeMioReply("<<<判定>>>\n{\"silence\":true}",[],true,true),/不能保持沉默/);
});

test("正式默认使用自由对白，既不发实验菜单也不新建实验邀约",async()=>{
  const town=officialTown(), world=town.start(), s=bindMioSession(world,town);
  world.advanceVirtual(60*minute);
  const text="好啊，等写完作业我就去图书馆看一会儿。";
  try{
    s.ordinary({async respond(r){
      if(r.task==="understand")return {text:JSON.stringify(personal(String(r.data.original)))};
      assert.equal(r.outputStyle,"mio-narrative");
      assert.doesNotMatch(r.system,/只从对应选项逐字选一句/u);
      return {text:answer(text)};
    }},false,true);
    await s.say(invite);
    const turn=Object.values(interactionView(world).turns).find(v=>v.input===invite)!;
    assert.equal(turn.reply?.text,text);
    assert.equal(turn.receipt?.narrativeOffer,undefined);
    assert.equal(turn.receipt?.chain,null);
    assert.deepEqual(town.restore(save(world)).snapshot(),world.snapshot());
  }finally{s.close();}
});

test("暂不说话只留沉默回执；图书馆无法使用时，答应稿不能当成约定送达",async()=>{
  const t=officialTown({narrativeReadCandidate:true});
  t.registry.registerBehavior({id:"test-library-closed",run(ctx){
    storyLifeCommand(t.config.life,ctx,{type:"environment",place:"library",closed:true});
  }});
  const e=t.start();
  e.advanceVirtual(60*minute);
  command(e,"test-library-closed",null);
  const s=bindMioSession(e,t);
  try{
    s.ordinary({async respond(r){
      if(r.task==="understand")return {text:JSON.stringify(personal(String(r.data.original)))};
      if(r.system.includes("待决定的邀约"))return {text:answer(agreed,{choice:"accept"})};
      assert.match(r.system,/如果这轮确实不想开口/u);
      return {text:"<<<判定>>>\n{\"silence\":true}"};
    }},false,true);
    await s.say("今天真安静。");
    const quiet=Object.values(interactionView(e).turns).find(q=>q.input==="今天真安静。")!;
    assert.ok(quiet.silence&&!quiet.reply);
    assert.ok(!interactionView(e).memories.lead!.some(m=>m.source==="reply"&&m.original===quiet.id));
    await s.say(invite);
    const tried=Object.values(interactionView(e).turns).find(q=>q.input===invite)!;
    assert.equal(tried.reply?.mode,"mock");
    assert.equal(tried.reply?.text,"这次没排上，先算了吧。");
    assert.ok(!storyView(e).facts.some(f=>f.chain===tried.receipt!.chain&&f.kind==="accept"));
    assert.deepEqual(t.restore(save(e)).snapshot(),e.snapshot());
  }finally{s.close();}
});

test("真实小镇拒收双向矛盾、附加反悔和越权判定；暂不决定正常送达但不排约",async(t)=>{
  const town=officialTown({narrativeReadCandidate:true});
  for(const [name,input,text,choice,valid] of [
    ["复现 Dot：正文拒绝，尾部答应",invite,"我不想去，今天就算了。","accept",false],
    ["完整拒绝对白也不能配答应",invite,refused,"accept",false],
    ["反向：正文答应，尾部拒绝",invite,agreed,"refuse",false],
    ["答应句后追加反悔",invite,agreed+"不，还是算了。","accept",false],
    ["暂不决定不是答应",invite,waiting,"accept",false],
    ["没有邀约，不能凭尾部创造一个", "今天真安静。",agreed,"accept",false],
    ["暂不决定保持原话",invite,waiting,"undecided",true],
  ] as const){
    await t.test(name,async()=>{
      const world=town.start();
      world.advanceVirtual(60*minute);
      const s=bindMioSession(world,town);
      try{
        s.ordinary({async respond(r){
          if(r.task==="understand")return {text:JSON.stringify(personal(String(r.data.original)))};
          return {text:answer(text,{choice})};
        }},false,true);
        await s.say(input);
        const state=interactionView(world), turn=Object.values(state.turns).find(v=>v.input===input)!;
        assert.equal(turn.receipt?.chain,null);
        assert.equal(storyView(world).facts.filter(f=>f.kind==="accept").length,0);
        assert.equal(turn.reply?.text,valid?text:undefined);
        assert.equal(state.jobs["v-"+turn.id]?.error,valid?null:"invalid");
        assert.deepEqual(town.restore(save(world)).snapshot(),world.snapshot());
      }finally{s.close();}
    });
  }
});

test("过期的答应不得排约；迟到结果重新递交后读档仍未接受",async()=>{
  const town=officialTown({narrativeReadCandidate:true}), e=town.start(), s=bindMioSession(e,town);
  e.advanceVirtual(60*minute);
  let entered!:()=>void, release!:(v:{text:string})=>void;
  const reached=new Promise<void>(resolve=>{entered=resolve;});
  const response=new Promise<{text:string}>(resolve=>{release=resolve;});
  try{
    s.ordinary({async respond(r){
      if(r.task==="understand")return {text:JSON.stringify(personal(String(r.data.original)))};
      if(r.system.includes("待决定的邀约")){entered();return response;}
      return townInteractionMock.respond(r);
    }},false,true);
    const sending=s.say(invite);
    await reached;
    const state=interactionView(e), turn=Object.values(state.turns).find(t=>t.input===invite)!;
    const job=state.jobs["v-"+turn.id]!;
    assert.ok(job.until);
    e.advanceVirtual(job.until-e.nowMs+minute);
    release({text:answer(agreed,{choice:"accept"})});
    await sending;
    const replay={op:"result",id:job.id,task:job.task,attempt:job.attempt,timeline:state.timeline,
      value:{text:agreed,refs:[],narrativeChoice:"accept"},mode:"model",narrative:mioReadProtocol};
    command(e,"interaction.work",replay);
    const restored=town.restore(save(e));
    const after=interactionView(restored);
    assert.equal(after.jobs[job.id]?.status,"expired");
    assert.equal(after.turns[turn.id]?.reply,null);
    assert.equal(after.turns[turn.id]?.receipt?.chain,null);
    assert.equal(storyView(restored).facts.filter(f=>f.kind==="accept").length,0);
  }finally{s.close();}
});

test("人物判定接入真实邀约：递交前无约，答应、进行、完成及跨日读档各有不同回执",async()=>{
  const t=officialTown({narrativeReadCandidate:true}), e=t.start(undefined,true);
  e.advanceVirtual(60*minute);
  const seen:TaskRequest[]=[];
  function bind(engine:typeof e) {
    const s=bindMioSession(engine,t);
    s.ordinary({async respond(r) {
      if(r.task==="understand")return {text:JSON.stringify(personal(String(r.data.original)))};
      if(r.task!=="express"||r.outputStyle!=="mio-narrative")return townInteractionMock.respond(r);
      seen.push(r);
      assert.equal(r.outputStyle,"mio-narrative");
      assert.match(r.system,/你不是为了与某个人聊天而存在的/u);
      assert.match(r.system,/## 04\. 你与其他人的关系[\s\S]*?## 05\. 此刻的你/u);
      assert.doesNotMatch(r.system,/为什么每次都要我替她们收拾烂摊子？/u);
      assert.doesNotMatch(r.prompt,/^\{/u);
      if(r.system.includes("待决定的邀约")){
        assert.equal(storyView(engine).facts.filter(f=>f.kind==="accept").length,0);
        return {text:answer(agreed,{choice:"accept"})};
      }
      if(r.system.includes("已完成那次"))return {text:answer("那次阅读已经结束啦。")};
      if(r.system.includes("这次阅读还没结束"))return {text:answer("在学校图书馆看书呢。")};
      return {text:answer("嗯，还在家，没去呢。")};
    }},false,true);
    return s;
  }
  const session=bind(e);
  await session.say(invite);
  const entry=Object.values(interactionView(e).turns).find(t=>t.input===invite)!;
  assert.ok(entry.reply);
  assert.equal(entry.reply.text,agreed);
  assert.equal(entry.receipt?.disposition,"我接受了这个安排，约定尚未履行。");
  assert.equal(entry.receipt?.narrativeOffer,"read");
  const chain=entry.receipt?.chain;
  assert.ok(chain);
  const slot=storyView(e).active[chain]?.slot;
  assert.ok(slot);
  const historical=save(e);
  const historicText="好啊，等写完作业我就去图书馆看一会儿。";
  const past=historical.world.attributes["interaction.world"] as InteractionState;
  past.turns[entry.id]!.reply!.text=historicText;
  past.memories.lead!.find(m=>m.original===entry.id&&m.source==="reply")!.text="我说："+historicText;
  for (const event of historical.journal) {
    if(event.kind!=="behavior"||event.id!=="interaction.work")continue;
    const work=event.payload as {op?:string;id?:string;narrative?:unknown;value?:{text?:string}};
    if(work.op!=="result"||work.narrative!==mioReadProtocol)continue;
    work.narrative=true;
    if(work.id==="v-"+entry.id)work.value!.text=historicText;
  }
  const reopened=officialTown().restore(historical);
  assert.deepEqual(reopened.snapshot(),historical);
  assert.equal(storyView(reopened).facts.filter(f=>f.chain===chain&&f.kind==="accept").length,1);
  assert.equal(storyView(reopened).facts.filter(f=>f.chain===chain&&f.kind==="done").length,0);
  // Current receipts do not get grandfathered just because a manipulated save contains the same old words.
  const invalidNew=structuredClone(historical);
  for(const event of invalidNew.journal)if(event.kind==="behavior"&&event.id==="interaction.work"){
    const work=event.payload as {narrative?:unknown};
    if(work.narrative===true)work.narrative=mioReadProtocol;
  }
  assert.throws(()=>officialTown().restore(invalidNew),/实送选择/u);
  // One already-consumed expression result must not schedule a second appointment.
  const acceptedWork=e.historyTail(e.historySize).find(h=>h.id==="interaction.work"&&
    (h.payload as {op?:string;id?:string}).op==="result"&&(h.payload as {id?:string}).id==="v-"+entry.id);
  assert.ok(acceptedWork);
  command(e,"interaction.work",acceptedWork.payload);
  assert.equal(storyView(e).facts.filter(f=>f.chain===chain&&f.kind==="accept").length,1);
  session.close();

  const loaded=t.restore(save(e)), fresh=bind(loaded);
  try{
    await fresh.say("你现在在哪儿呢？");
    assert.match(seen.at(-1)!.system,/这次约定尚未开始阅读/u);
    assert.equal(storyView(loaded).facts.filter(f=>f.chain===chain&&f.kind==="done").length,0);
    loaded.advanceVirtual(slot.start-loaded.nowMs+minute);
    await fresh.say("你现在在忙什么？");
    assert.match(seen.at(-1)!.system,/这次阅读还没结束/u);
    loaded.advanceVirtual(slot.end-loaded.nowMs+minute);
    await fresh.say("图书馆那次安排现在怎么样了？");
    assert.match(seen.at(-1)!.system,/已完成那次.*没有整本书的进度/u);
    assert.equal(storyView(loaded).facts.filter(f=>f.chain===chain&&f.tag==="read-with-player-done").length,1);
    assert.deepEqual(t.restore(save(loaded)).snapshot(),loaded.snapshot());
    assert.equal(seen.length,4);
  }finally{fresh.close();}
});

test("拒绝不入账；合法旧存档补空审批槽；审批只能绑定两次亲历并在生效后更新正文",async()=>{
  const t=officialTown({narrativeReadCandidate:true}), e=t.start(undefined,true);
  e.advanceVirtual(60*minute);
  const s=bindMioSession(e,t);
  try{
    s.ordinary({async respond(r) {
      return {text:r.task==="understand"?JSON.stringify(personal(String(r.data.original))):
        answer(refused,{choice:"refuse",reaction:"pressured"})};
    }},false,true);
    await s.say(alternateInvite);
    const heard=Object.values(interactionView(e).turns).find(q=>q.input===alternateInvite)!;
    assert.equal(heard.receipt?.narrativeOffer,"read");
    assert.equal(heard.receipt?.chain,null);
    assert.equal(heard.reply?.text,refused);
    assert.throws(()=>command(e,MIO_REVIEW,{evidence:["fake-1","fake-2"],reason:"证据不存在"}),/亲历|经历/u);
    const old=save(e);
    delete old.world.attributes["mio.narrative-review.state"];
    assert.equal(t.restore(old).attribute("mio.narrative-review.state"),null);
    assert.deepEqual(t.restore(save(e)).snapshot().world.attributes,e.snapshot().world.attributes);
  }finally{s.close();}

  const w=t.start(19);
  const plans={6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"],14:["reading"],17:["lesson"]} as const;
  for(let d=1;d<=18;d++){
    w.advanceVirtual(DAY_MS);
    if(d===4)directPower(w,"funds-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
    for(const item of plans[d as keyof typeof plans]??[]){
      const id=item+"-"+d;directPower(w,id,supportPlan(item,w.nowMs,id));
    }
  }
  const evidence=["study-help","study-tutor-return"].map(tag=>
    storyView(w).observations.find(o=>o.tag===tag&&o.observer==="lead")?.id);
  assert.ok(evidence.every(x=>typeof x==="string"));
  const prior=save(w);
  command(w,MIO_REVIEW,{evidence:evidence as string[],reason:"两次答疑均由澪本人经历，批准求助信念的局部更新。"});
  const reviewed=t.restore(save(w));
  assert.equal(t.restore(prior).attribute("mio.narrative-review.state"),null);
  assert.deepEqual(reviewed.attribute("mio.narrative-review.state"),w.attribute("mio.narrative-review.state"));
  const voice=bindMioSession(reviewed,t);
  let checked=false;
  try{
    voice.ordinary({async respond(r){
      if(r.task==="understand")return {text:JSON.stringify(personal(String(r.data.original)))};
      assert.match(r.system,/现在愿意考虑请信得过的老师点拨一下/u);
      assert.doesNotMatch(r.system,/也可能担心欠下人情/u);
      checked=true;
      return {text:answer("真不会的话，有时也可以问老师。")};
    }},false,true);
    await voice.say("遇到不会的题，你一般怎么办？");
    assert.equal(checked,true);
  }finally{voice.close();}
});
