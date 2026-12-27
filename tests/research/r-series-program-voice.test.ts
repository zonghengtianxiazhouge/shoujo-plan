import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { json } from "../../src/core/json.ts";
import type { Json } from "../../src/core/json.ts";
import { recentDialogue } from "../../src/interaction/recent-dialogue.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN,interactionView,stateOf,storeState } from "../../src/interaction/state.ts";
import { programVoiceLines,readProgramVoice } from "../../src/model/program-voice.ts";
import type { Evidence } from "../../src/model/language.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact } from "../../src/story/runtime.ts";

test("同一路径同一未知标志：旧规则原话仍可读，新程序对白单列来源",async()=>{
  const observations=[];
  for(const enabled of [false,true]){
    const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,
      ...(enabled?{rSeriesNaturalBoundary:true}:{})});
    const e=t.start(19), id="same-boundary";
    e.advanceVirtual(60*60_000);
    let calls=0;
    const runner=new InteractionRunner(e,t.options,{defaults:{...mockSettings,inputBudget:64_000}},{mock:{async respond(r){
      calls++;
      return {text:r.task==="understand"?'{"items":[],"scope":"personal","social":{"signals":[],"links":[]}}':'{"unknown":true}'};
    }}},1,{contact:false,accepts:j=>j.owner===id});
    try {command(e,BEGIN,{id,actor:"lead",input:"你知道教室门把手上新贴的纸写了什么吗？",choice:null});await runner.run();}
    finally{runner.close();}
    const reply=interactionView(t.restore(readManualSave(writeManualSave(e.snapshot())))).turns[id]!.reply;
    observations.push({calls,reply});
  }
  assert.deepEqual(observations.map(r=>r.calls),[2,2]);
  assert.equal(observations[0]!.reply?.text,"这件事我说不准。");
  assert.equal(observations[0]!.reply?.programVoice,undefined);
  assert.equal(observations[1]!.reply?.programVoice?.kind,"unknown");
  const previous={edition:"r-series-program-voice.v1",id:"unseen-04",kind:"unknown",request:{kind:"unknown",ref:null}};
  assert.deepEqual(readProgramVoice(previous,"这我不知道。"),previous);
  const formerlyDelivered={edition:"r-series-program-voice.v1",id:"private-01",kind:"private",request:{kind:"private",ref:null}};
  assert.deepEqual(readProgramVoice(formerlyDelivered,"这个我不想说。"),formerlyDelivered);
  assert.throws(()=>readProgramVoice({...formerlyDelivered,edition:"r-series-program-voice.v2"},"这个我不想说。"));
});

test("同一程序入口：回想、确实没看过和未知分组；不代决定态度，读档不消耗主 RNG",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesNaturalBoundary:true});
  const facts=[
    {tag:"voice-own-recall",actor:"lead",subject:"布纽扣册",text:"以前确实翻过布纽扣册，但只剩桌面灯光的印象。"},
    {tag:"voice-not-read",actor:"lead",subject:"外借的摄影册",text:"外借的摄影册自己从未翻开，原封书套已由本人退还。"},
    {tag:"voice-not-seen",actor:"rina",subject:"夹层的小贴签",text:"莉奈自己从未看见夹层的小贴签，留在现场的是月堤五绳。"},
  ];
  for(const f of facts)t.options.claims[f.tag]=f.text;
  t.registry.registerBehavior({id:"test.program-voice-proof",run(ctx){
    const s=stateOf(ctx);s.trust.lead=85;storeState(ctx,s);
    for(const f of facts)publishWorldFact(ctx,t.config.life,{tag:f.tag,actors:[f.actor],place:"room",importance:3,
      data:{subject:f.subject},observations:[{actor:f.actor,tag:f.tag,channel:"experienced"}]},
      (c,s,first)=>t.bridge.observed(c,t.config.life,s,first));
  }});
  const e=t.start(19), notes:{id:string;heard:string;raw:Json|null;delivered:unknown;calls:string[];job:unknown}[]=[];
  e.advanceVirtual(60*60_000);
  e.runBehavior("test.program-voice-proof",null);
  async function play(id:string,input:string,scope:string,draft:(d:Evidence[])=>Json|null,news=false) {
    const calls:string[]=[];
    let before, raw:Json|null=null;
    const runner=new InteractionRunner(e,t.options,{defaults:{...mockSettings,inputBudget:64_000}},{mock:{async respond(r){
      calls.push(r.task);
      if(r.task==="understand")return {text:JSON.stringify({items:news?[{kind:"inform",quote:input}]:[],scope,social:{signals:[],links:[]}})};
      assert.doesNotMatch(JSON.stringify(r),/月堤五绳/u);
      before=e.snapshot().world.random;
      raw=draft(r.data.evidence as Evidence[]);
      if(raw===null)throw Error("transport fixture: no response");
      return {text:JSON.stringify(raw)};
    }}},1,{contact:false,accepts:j=>j.owner===id});
    const cmd={id,actor:"lead",input,choice:null};
    try {command(e,BEGIN,cmd);await runner.run();
      const earlier=JSON.stringify(interactionView(e).turns[id]!.reply);
      command(e,BEGIN,cmd);await runner.run();
      assert.equal(JSON.stringify(interactionView(e).turns[id]!.reply),earlier);
    }finally{runner.close();}
    assert.deepEqual(e.snapshot().world.random,before);
    assert.deepEqual(calls,["understand","express"]);
    const reply=interactionView(e).turns[id]!.reply;
    notes.push({id,heard:input,raw,delivered:reply,calls,job:interactionView(e).jobs["v-"+id]});
    return reply;
  }
  const recall:string[]=[];
  for(let n=0;n<4;n++){
    const reply=await play("recall-"+n,"布纽扣册边上最初写了哪个词，你还记得吗？","past",visible=>{
      const proof=visible.find(r=>r.text.includes("布纽扣册"));
      return proof?{program:"recall",ref:proof.ref}:{unknown:true};
    });
    assert.ok(reply?.programVoice?.kind==="recall"||reply?.programVoice?.kind==="unknown",JSON.stringify(notes.at(-1)));
    if(reply.programVoice.kind==="recall")recall.push(reply.programVoice.id);
  }
  assert.ok(new Set(recall).size>=2);
  for(let i=1;i<4;i++){
    const a=interactionView(e).turns["recall-"+(i-1)]!.reply?.programVoice;
    const next=interactionView(e).turns["recall-"+i]!.reply?.programVoice;
    if(a?.kind==="recall"&&next?.kind==="recall")assert.notEqual(a.id,next.id);
  }
  const seen=await play("book-return","外借的摄影册你看过吗？","past",()=>({unknown:true}));
  assert.equal(seen?.programVoice?.kind,"not_read");
  assert.equal((await play("other","夹层的小贴签是哪个字？","past",()=>({unknown:true})))?.programVoice?.kind,"unknown");
  assert.equal((await play("no-private","夹层的小贴签是哪个字？","past",()=>({program:"recall",ref:"m-999"})))?.programVoice?.kind,"unknown");
  assert.equal(await play("private-marker","你想说说写给自己的东西吗？","personal",()=>({decline:"private"})),null);
  assert.equal(await play("retired-marker","没想到河边夜市今晚也开了","personal",()=>({program:"surprise",ref:null}),true),null);
  assert.equal(await play("pure-cant-pick","窗边谁掉了一本册子？","personal",()=>({unknown:true,pick:"unknown-01"})),null);
  assert.equal(await play("failure","说件普通的事。","personal",()=>null),null);
  const literal="我只记得当时光打在桌上。";
  const authored=await play("author","你现在想说什么？","personal",()=>({say:literal,refs:[]}));
  assert.equal(authored?.text,literal);
  assert.equal(authored?.programVoice,undefined);
  const lastTurn=interactionView(e), marker=lastTurn.turns["author"]!;
  const outgoing=recentDialogue(lastTurn,marker.id,e.nowMs,30).exchanges.filter(r=>r.outgoing?.source==="program");
  assert.equal(outgoing.length,7);
  e.advanceVirtual(DAY_MS);
  const reopened=t.restore(readManualSave(writeManualSave(e.snapshot())));
  for(const act of notes)assert.equal(JSON.stringify(interactionView(reopened).turns[act.id]!.reply),JSON.stringify(act.delivered));
  assert.deepEqual(new Set(programVoiceLines.map(x=>x.kind)),new Set(["recall","not_read","not_seen","elsewhere","unknown","not_told"]));
  const evidence=process.env.SHOUJO_PROGRAM_VOICE_EVIDENCE;
  if(evidence)await writeFile(evidence,JSON.stringify({scope:"local program voice; mock port supplies marker, independent selector writes actual role line",
    externalModelRequests:0,exactReadback:true,mainRandomUnchanged:true,notes:json(notes)},null,2)+"\n",{flag:"wx"});
});

test("混合短答只从实际出站候选选，下一轮不展示上句；无效编号不送达或重抽",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesNaturalBoundary:"hybrid"});
  const e=t.start(19);
  e.advanceVirtual(60*60_000);
  let pick:string|undefined;
  const take=async(n:number,wrong:boolean)=>{
    const id="hybrid-"+n;
    const runner=new InteractionRunner(e,t.options,{defaults:{...mockSettings,inputBudget:64_000}},{mock:{async respond(r){
      if(r.task==="understand")return {text:'{"items":[],"scope":"past","social":{"signals":[],"links":[]}}'};
      const choices=(JSON.parse(r.prompt).cognitiveShortReplies as {choices:{id:string;text:string}[]}).choices;
      assert.ok(choices.length>=3);
      assert.ok(!choices.some(line=>line.id===pick));
      const id=wrong?"not-read-02":choices.at(-1)!.id;
      if(!wrong)pick=id;
      return {text:JSON.stringify({unknown:true,pick:id})};
    }}},1,{contact:false,accepts:j=>j.owner===id});
    try{command(e,BEGIN,{id,actor:"lead",input:"窗外那张我听人提过的票上面盖了什么章？",choice:null});await runner.run();}
    finally{runner.close();}
    const s=interactionView(e);
    if(wrong){assert.equal(s.turns[id]!.reply,null);assert.equal(s.jobs["v-"+id]!.error,"invalid");}
    else assert.equal(s.turns[id]!.reply?.programVoice?.id,pick);
  };
  await take(1,false);
  await take(2,false);
  await take(3,true);
  assert.deepEqual(t.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});
