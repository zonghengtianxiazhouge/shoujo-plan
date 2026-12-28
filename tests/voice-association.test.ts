import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { officialTown } from "../src/app/town-session.ts";
import { connectSession } from "../src/app/mio-connection.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import { providerPresets } from "../src/adapters/provider-api.ts";
import { interactionView as view } from "../src/interaction/state.ts";
import { latestTurn as latest } from "./fixtures/lived-stories.ts";
import { voiceArchive } from "./fixtures/voice-contract.ts";

const require=createRequire(import.meta.url);
const {prepare}=require("../desktop/host-model.cjs");
const config={...providerPresets.openai,effort:"low" as const};

test("正式线路只做来话、澪的日结和裁断；用当日授权和独立档位，不外送同学的日记",async t=>{
  const current=officialTown(),e=current.start(8,"aoniwa-opening"),s=bindMioSession(e,current);
  const sent:{model:string;effort:string;input:string}[]=[];
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;s.close();});
  globalThis.fetch=async (_url,init)=>{
    const body=String(init!.body),b=JSON.parse(body);
    const wire=prepare({id:"fixture",protocol:"responses",operation:"completion",baseURL:config.baseURL,apiKey:"",body});
    assert.deepEqual(JSON.parse(wire.init.body),b);
    const input=Array.isArray(b.input)?b.input.at(-1).content:b.input;
    let text='{"ok":true}';
    if(input.startsWith("{")){
      sent.push({model:b.model,effort:b.reasoning.effort,input});
      text=JSON.stringify(JSON.parse(input).new_evidence_ids?{changes:[]}:JSON.parse(input).today?
        {diary:"有点困了。",memory_cards:[],friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]}:
        {say:"听见了。",mind:"",do:{beat:"drop",action:null},mood:null});
    }
    return Response.json({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}]});
  };
  await connectSession(s,"ordinary","gpt-6.2-sol","",reason=>assert.fail(reason),
    {...config,effort:"medium"},{daily:{model:"gpt-6.3-astra",effort:"low"}});
  const words="听得见吗？";
  await s.say(words);
  assert.equal(sent.length,1);
  assert.deepEqual(JSON.parse(sent[0]!.input).incoming_messages,[words]);
  assert.doesNotMatch(sent[0]!.input,/associations|voiceReview|trustChange/);
  const reply=latest(e);
  assert.equal(reply.input,words);
  assert.equal(reply.reply?.text,"听见了。");
  const midnight=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(midnight-e.nowMs);
  await s.settleOfflineDay(midnight);
  assert.deepEqual(sent.map(x=>[x.model,x.effort]),[["gpt-6.2-sol","medium"],["gpt-6.3-astra","low"],["gpt-6.2-sol","medium"]]);
  assert.ok(Array.isArray(JSON.parse(sent[2]!.input).new_evidence_ids));
  const night=JSON.parse(sent[1]!.input);
  assert.equal(night.actor,"lead");
  assert.equal(night.date,"2026-12-06");
  const restored=current.restore(voiceArchive(e));
  assert.deepEqual(latest(restored),reply);
  const pages=Object.values(view(restored).pages);
  assert.ok(pages.every(p=>p.actor==="lead"||p.result?.mode!=="model"));
  assert.equal(pages.find(p=>p.actor==="lead")?.result?.diary,"有点困了。");
});
