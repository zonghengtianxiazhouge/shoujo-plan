import assert from "node:assert/strict";
import test from "node:test";
import { characterSystem,mio,mioPrivacySample,mioThawedVoice,rhythmHint } from "../src/content/town/mind-prompts.ts";
import { judgment,judge,stage } from "../src/interaction/mind/review.ts";
import { turnResult } from "../src/interaction/mind/protocol.ts";
import { log,type Entry,type Source } from "../src/interaction/mind/types.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { at,town } from "./fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";

test("开局、越界、解冻样本只给对应的来话；同学、独处不继承玩家对话",()=>{
  const voice=(privacyKnown:boolean,thawed=false)=>characterSystem("lead","voice","",false,false,thawed,{privacyKnown});
  assert.ok(voice(false).startsWith(mio));
  assert.doesNotMatch(voice(false),/我就盯着你写作业|你能看见|能不能看见|我电脑上|一句两句就行/);
  assert.match(voice(false),/零碎念头.*直接留空沉默/);
  assert.ok(!voice(false).includes(mioPrivacySample));
  assert.ok(voice(true).startsWith(mio+mioPrivacySample));
  for(const privacy of [true,false]){
    const thawed=voice(privacy,true);
    assert.ok(thawed.includes(mioThawedVoice));
    assert.doesNotMatch(thawed,/开局语感样本|我就盯着你写作业/);
  }
  for(const actor of ["lead","chinatsu","rina","shiori"] as const){
    for(const scene of ["peer","solo"] as const){
      const text=characterSystem(actor,scene,"",false,false,true,{privacyKnown:true});
      assert.doesNotMatch(text,/开局语感样本|松下来之后的语感样本|我就盯着你写作业|那道声音/);
    }
  }
  assert.match(characterSystem("lead","solo","",false,false,false,{heard:true}),/那道声音/);
  const silent=turnResult({mind:"又来",say:"",mood:null,do:null},{key:"v",actor:"lead",scene:"voice",reason:"来话"});
  assert.equal(silent.say,"");
  assert.equal(silent.mind,"又来");
});

test("连续三次两截式才临时提醒；沉默、单句、换节奏都中断计数",()=>{
  const twice=["听得见。谁啊？","不用特地来。明晚也不一定有空。"];
  assert.equal(rhythmHint(twice),undefined);
  assert.ok(rhythmHint([...twice,"没等。你谁啊"]));
  for(const s of ["","哦","你还没说你是谁呢？","我？哪有！你别乱说。"]){
    assert.equal(rhythmHint([...twice,s]),undefined);
  }
});

const pair=(day:number,id:string):Source[]=>[
  {id:id+"-in",at:at(day,19,35),channel:"player_claim",kind:"speech",text:"喂"},
  {id:id+"-out",at:at(day,19,35),channel:"lived",kind:"speech",text:"我说：干嘛"}
];

test("认得声音看跨日成对交流，不拿单向来话、沉默、主动开口或天数当作来回",()=>{
  const one=pair(6,"a"),two=pair(7,"b");
  for(const rows of [[...one,...pair(6,"c")],[...one,two[0]!],[...one,two[0]!,pair(7,"initiative")[1]!]]){
    assert.ok(!judgment([],rows,true)!.data.跨日来回);
  }
  const evidence=[...one,...two],p=judgment([],evidence,true)!;
  assert.deepEqual(p.data.跨日来回,{"2026-12-06":[["a-in","a-out"]],"2026-12-07":[["b-in","b-out"]]});
  assert.equal(p.view.find(d=>d.key==="voice")?.from,"first_heard");
  assert.ok(!judgment([],evidence,true,2)!.data.跨日来回);
  const transition={dimension:"voice",from:"first_heard",to:"uncertain_real",reason:"能接上话。"};
  assert.throws(()=>judge({changes:[{...transition,evidence_ids:["a-in","b-in"]}]},p));
  const changes=judge({changes:[{...transition,evidence_ids:evidence.map(s=>s.id)}]},p);
  const entry:Entry={v:3,id:"j",at:at(7,19,35),timeline:"x",kind:"judge",actor:"lead",through:p.through,changes};
  const state=Object.fromEntries(stage([entry]).map(x=>[x.key,x.from]));
  assert.deepEqual(state,{voice:"uncertain_real",guard:"closed_polite",power:"none",privacy:"untested"});
});

test("跨日不反复提示刚才初次听见；拿到实际回执后才迁移，读档不回退",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  const go=(d:number,h:number,m=0)=>e.advanceVirtual(at(d,h,m)-e.nowMs);
  try{
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt);
      if(r.data.mind==="judge"){
        const changes=p.跨日来回?[{dimension:"voice",from:"first_heard",to:"uncertain_real",
          reason:"两天都能正常接上话。",evidence_ids:Object.values(p.跨日来回).flat(2)}]:[];
        return {text:JSON.stringify({changes})};
      }
      return {text:JSON.stringify({say:"嗯？",mind:"谁啊",do:null,mood:null})};
    }});
    go(6,18,50);await s.say("有人吗");
    go(7,19,35);
    const frame=characterFrame(view(e),town.config.life,{key:"v",scene:"voice",actor:"lead",reason:"来话"});
    assert.equal(frame.data.初次来话,undefined);
    assert.doesNotMatch(JSON.stringify(frame.data.对声音的认识),/刚才突然听见/);
    await s.say("又是我");
    assert.equal(stage(log(town.restore(e.snapshot())))[0]?.from,"uncertain_real");
  }finally{s.close();}
});
