import {scene} from "./dialogue-session.ts";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { json } from "../../src/core/json.ts";
import type { Json } from "../../src/core/json.ts";
import { recentDialogue } from "../../src/interaction/recent-dialogue.ts";
import { interactionView,stateOf,storeState } from "../../src/interaction/state.ts";
import { programVoiceEdition,programVoiceLines,readProgramVoice } from "../../src/model/program-voice.ts";
import type { Evidence } from "../../src/model/language.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact } from "../../src/story/runtime.ts";
const heard=(scope:string,items:Json[]=[])=>({text:JSON.stringify({items,scope,social:{signals:[],links:[]}})});

for(const enabled of [true,false])test("未知标记如何投影到实送原话，认知短答："+enabled,async()=>{
    const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,
      ...(enabled?{rSeriesNaturalBoundary:true}:{})});
  const {engine,say}=scene(t),calls:string[]=[];
  const {turn}=await say("boundary","你知道教室门把手上新贴的纸写了什么吗？",async r=>{
    calls.push(r.task);
    return r.task==="understand"?heard("personal"):{text:'{"unknown":true}'};
  });
  assert.deepEqual(calls,["understand","express"]);
  const restored=t.restore(readManualSave(writeManualSave(engine.snapshot())));
  const reply=interactionView(restored).turns.boundary!.reply;
  assert.deepEqual(reply,turn.reply);
  if(enabled){
    assert.ok(reply?.programVoice);
    assert.equal(reply.programVoice.kind,"unknown");
    assert.deepEqual(readProgramVoice(json(reply.programVoice),reply.text),reply.programVoice);
    assert.throws(()=>readProgramVoice(json({...reply.programVoice,id:"unknown-fake"}),reply.text));
  }else assert.deepEqual([reply?.text,reply?.programVoice],["这件事我说不准。",undefined]);
});

test("多次回想不用主随机流，记录来源可辨别，同一来话不重复选句",async()=>{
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
  const {engine:e,listen}=scene(t);
  const notes:{id:string;heard:string;raw:Json|null;delivered:unknown;calls:string[];job:unknown}[]=[];
  e.runBehavior("test.program-voice-proof",null);
  async function play(id:string,input:string,scope:string,draft:(d:Evidence[])=>Json|null,news=false) {
    const calls:string[]=[];
    let before, raw:Json|null=null;
    const call=listen(id,input,async r=>{
      calls.push(r.task);
      if(r.task==="understand")return heard(scope,news?[{kind:"inform",quote:input}]:[]);
      assert.doesNotMatch(JSON.stringify(r),/月堤五绳/u);
      before=e.snapshot().world.random;
      raw=draft(r.data.evidence as Evidence[]);
      if(raw===null)throw Error("transport fixture: no response");
      return {text:JSON.stringify(raw)};
    });
    try{
      const {turn,job}=await call.run(),copy=structuredClone(turn.reply);
      assert.deepEqual((await call.run()).turn.reply,copy);
      assert.deepEqual(e.snapshot().world.random,before);
      assert.deepEqual(calls,["understand","express"]);
      notes.push({id,heard:input,raw,delivered:copy,calls,job});
      return copy;
    }finally{call.close();}
  }
  const unique=new Set<string>();
  let last:string|undefined;
  for(let n=0;n<4;n++){
    const reply=await play("recall-"+n,"布纽扣册边上最初写了哪个词，你还记得吗？","past",visible=>{
      const proof=visible.find(r=>r.text.includes("布纽扣册"));
      return proof?{program:"recall",ref:proof.ref}:{unknown:true};
    });
    const picked=reply?.programVoice;
    assert.ok(picked?.kind==="recall"||picked?.kind==="unknown");
    if(picked.kind==="recall"){
      assert.notEqual(picked.id,last);unique.add(picked.id);last=picked.id;
    }else last=undefined;
  }
  assert.ok(unique.size>=2);
  for(const [id,input,draft,kind] of [
    ["book-return","外借的摄影册你看过吗？",{unknown:true},"not_read"],
    ["other","夹层的小贴签是哪个字？",{unknown:true},"unknown"],
    ["no-private","夹层的小贴签是哪个字？",{program:"recall",ref:"m-999"},"unknown"]
  ] as const)assert.equal((await play(id,input,"past",()=>json(draft)))?.programVoice?.kind,kind);
  for(const [id,input,draft] of [
    ["private-marker","你想说说写给自己的东西吗？",{decline:"private"}],
    ["retired-marker","没想到河边夜市今晚也开了",{program:"surprise",ref:null}],
    ["pure-cant-pick","窗边谁掉了一本册子？",{unknown:true,pick:"unknown-01"}],
    ["failure","说件普通的事。",null]
  ] as const)assert.equal(await play(id,input,"personal",()=>json(draft),id==="retired-marker"),null);
  const literal="我只记得当时光打在桌上。";
  const authored=await play("author","你现在想说什么？","personal",()=>({say:literal,refs:[]}));
  assert.deepEqual([authored?.text,authored?.programVoice],[literal,undefined]);
  const exchanges=recentDialogue(interactionView(e),"author",e.nowMs,30).exchanges;
  assert.equal(exchanges.filter(r=>r.outgoing?.source==="program").length,7);
  e.advanceVirtual(DAY_MS);
  const archive=interactionView(t.restore(readManualSave(writeManualSave(e.snapshot()))));
  for(const row of notes)assert.deepEqual(archive.turns[row.id]!.reply,row.delivered);
  assert.deepEqual(new Set(programVoiceLines.map(x=>x.kind)),new Set(["recall","not_read","not_seen","elsewhere","unknown","not_told"]));
  const evidence=process.env.SHOUJO_PROGRAM_VOICE_EVIDENCE;
  if(evidence)await writeFile(evidence,JSON.stringify({scope:"local program voice; mock port supplies marker, independent selector writes actual role line",
    externalModelRequests:0,exactReadback:true,mainRandomUnchanged:true,notes:json(notes)},null,2)+"\n",{flag:"wx"});
});

test("混合模式连续两次从真实菜单选择，第三次越界不重抽",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesNaturalBoundary:"hybrid"});
  const {engine:e,say}=scene(t);
  let previous="";
  for(const n of [1,2,3]){
    let chosen="";
    const {turn,job}=await say("hybrid-"+n,"窗外那张我听人提过的票上面盖了什么章？",async r=>{
      if(r.task==="understand")return heard("past");
      const {choices}=JSON.parse(r.prompt).cognitiveShortReplies as {choices:{id:string}[]};
      assert.ok(choices.length>=3&&!choices.some(c=>c.id===previous));
      chosen=n===3?"not-read-02":choices.at(-1)!.id;
      return {text:JSON.stringify({unknown:true,pick:chosen})};
    });
    if(n===3)assert.deepEqual([turn.reply,job?.error],[null,"invalid"]);
    else assert.equal(turn.reply?.programVoice?.id,chosen);
    previous=chosen;
  }
  assert.deepEqual(t.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

test("程序短答的本次回执缺来源、错版本或正文不符均拒绝",()=>{
  const {id,kind,text}=programVoiceLines.find(row=>row.kind==="unknown")!;
  const receipt={edition:programVoiceEdition,id,kind,request:{kind,ref:null}};
  for(const patch of [{edition:"invalid"},{request:null},{kind:"recall"},{request:{kind:"unknown",ref:"m-1"}}])
    assert.throws(()=>readProgramVoice(json({...receipt,...patch}),text),/程序原话/);
  assert.throws(()=>readProgramVoice(json(receipt),text+"。"),/程序原话/);
});
