import assert from "node:assert/strict";
import test from "node:test";
import { at,town } from "./fixtures/lived-stories.ts";
import { given } from "./fixtures/mind-facts.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { characterSystem,reviewSystem,growthSystem,mioThawedVoice } from "../src/content/town/mind-prompts.ts";
import { openingMind } from "../src/content/town/mind-opening.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { ledger,moods,personal,surroundings } from "../src/interaction/mind/memory.ts";
import { candidates,occasion } from "../src/interaction/mind/opportunities.ts";
import { lookup } from "../src/interaction/mind/protocol.ts";
import { stage,judgment,judge,nightly } from "../src/interaction/mind/review.ts";
import { progress,sceneContext } from "../src/interaction/mind/scene.ts";
import { log,COMMIT,NOTE,type Entry,type Cue,type PersonId,type Source } from "../src/interaction/mind/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";

const life=town.config.life;
const fresh=()=>town.start(undefined,"aoniwa");
const classmates=["chinatsu","rina","shiori"] as const;
const voice:Cue={key:"v",actor:"lead",reason:"来话",scene:"voice",incoming:["想看推理小说吗？"]};
const meet=(actor:PersonId,peer:PersonId):Cue=>({actor,peer,key:"hello",scene:"peer",reason:"遇见了"});
const classroom=()=>{
  const e=fresh();
  e.advanceVirtual(at(7,7,53)-e.nowMs);
  return e;
};

test("周日傍晚四人的开局卡逐条来自本人观察；私聊原文仅两人可翻",()=>{
  const e=fresh(),r=view(e),story=storyView(e);
  assert.equal(e.nowMs,at(6,18));
  for(const actor of ["lead",...classmates] as const){
    const pool=personal([],actor,e.nowMs),sources=ledger(r,life,actor,[]);
    assert.equal(pool.friends.size,3);
    assert.ok(openingMind[actor].background.length&&pool.concerns.length);
    const cards=sources.filter(s=>s.kind==="card");
    assert.equal(cards.length,{lead:9,chinatsu:4,rina:2,shiori:1}[actor]);
    for(const card of cards){
      const o=story.observations.find(o=>o.id===card.id);
      assert.equal(o?.observer,actor);
      assert.equal(o?.fact,card.source_ids?.[0]);
    }
    const recall=lookup({tool:"recall_memory",query:"收拾烂摊子",days_back:60},sources,e.nowMs);
    assert.equal(recall.status==="ok"&&recall.records.some(x=>x.text.includes("我也会累啊")),actor==="lead"||actor==="chinatsu");
    if(actor==="lead")continue;
    const f=characterFrame(r,life,{...meet(actor,"lead"),incoming:["玩家私话"]});
    const payload=JSON.stringify([f,nightly(actor,Math.floor(e.nowMs/DAY_MS),[],sources),reviewSystem,growthSystem]);
    assert.doesNotMatch(payload,/玩家私话|对声音的认识|被看见|神权|神明|无形|那道声音|1000|一千块|实时余额|父母离婚/);
    if(actor!=="chinatsu")assert.doesNotMatch(payload,/旧公寓|我也会累啊|房租/);
    assert.throws(()=>characterSystem(actor,"voice"));
  }
  const first=characterFrame(r,life,voice);
  assert.ok(first.data.初次来话);
  assert.doesNotMatch(JSON.stringify(first),/他能看见你|被看见|他是神明|超能力|愧疚|确实心虚|参与转发/);
  assert.equal(first.data.心底底色.length,0,"读小说不必先想起所有困境");
  assert.ok(!first.system.includes(mioThawedVoice));
  assert.ok(characterSystem("lead","voice","",false,true).includes(mioThawedVoice));
  assert.ok(!characterSystem("lead","peer","",false,true).includes(mioThawedVoice));
});

test("连续两句 drop 不吞掉实际送达的邀约，答复权仍在受邀人",async()=>{
  const e=classroom(),s=bindMioSession(e,town);
  let calls=0;
  try{
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt);
      const choices:string[]=p.candidates.map((x:{candidateId:string})=>x.candidateId);
      const action=++calls===2?choices.find(x=>x.startsWith("send_invite")):calls===3?"decline_invite":null;
      return {text:JSON.stringify({mind:"",say:calls===1?"早啊。":calls===2?"明天一起去吗？":"不了。",mood:null,do:{beat:"drop",action}})};
    }});
    s.enablePairs();await s.drain();
    await s.advance(3*60000);
    const heard=log(e).filter(e=>e.kind==="heard");
    assert.match(heard[1]?.action??"",/^send_invite/);
    assert.equal(heard[1]?.stop,false);
    assert.equal(heard[2]?.action,"decline_invite");
    assert.equal(heard[2]?.stop,true);
    assert.equal(heard[2]?.booking,undefined);
    town.restore(e.snapshot());
  }finally{s.close();}
});

test("v2 危机只用本人观察到的具体结果解除，不另造总括事实",()=>{
  const e=fresh(),later=e.nowMs+DAY_MS;
  given(e,"campus-incident");
  const read=(actor:PersonId)=>ledger(view(e),life,actor,[]);
  const stuck=()=>moods([],"lead",later,read("lead")).some(x=>x.feeling==="有点难堪");
  assert.ok(stuck());
  given(e,"class-peer-held","budget-week-family","study-independent");
  const own=read("lead"),peer=read("chinatsu");
  for(const tag of ["campus-safe","budget-steady","studies-steady"]){
    assert.equal(own.filter(x=>x.tag===tag).length,1);
    assert.ok(!peer.some(x=>x.tag===tag));
    assert.ok(progress(storyView(e),e.nowMs,"lead").tags.has(tag));
    assert.ok(!storyView(e).facts.some(f=>f.tag===tag));
  }
  assert.equal(stuck(),false);
  assert.deepEqual(ledger(view(town.restore(e.snapshot())),life,"lead",[]),own);
});

test("同场只改变本人的处境；旁人离开才是独处，签字不等于校园安全",()=>{
  const e=classroom();
  const frame=(a:PersonId,b:PersonId)=>characterFrame(view(e),life,meet(a,b)).data;
  const mio=frame("lead","chinatsu"),chi=frame("chinatsu","lead"),rina=frame("rina","lead");
  assert.match(mio.在场感受!,/千夏和莉奈都在/);
  assert.match(chi.在场感受!,/莉奈就在旁边/);
  assert.match(rina.在场感受!,/千夏也在/);
  assert.doesNotMatch(JSON.stringify(mio),/愧疚|心虚|不觉得自己欠/);
  assert.ok(mio.心底底色.length>0&&mio.心底底色.length<=2);
  const env=surroundings(view(e),life,"chinatsu");
  const alone=sceneContext(meet("chinatsu","lead"),{...env,site:"park",nearby:["lead"],frame:{...env.frame,旁人:undefined}},
    progress(storyView(e),e.nowMs));
  assert.match(alone.encounter!,/愧疚/);
  given(e,"work-split-signed");
  assert.match(frame("lead","rina").在场感受!,/各自写清/);
  assert.match(frame("lead","rina").地点感受!,/下课/);
  given(e,"campus-safe");
  assert.equal(frame("lead","rina").地点感受,undefined);
  assert.equal(progress(storyView(e),e.nowMs,"chinatsu").safe,false);
  const other=classroom();
  const chiBefore=characterFrame(view(other),life,meet("chinatsu","lead"));
  given(other,"campus-safe","friend-distance-kept");
  const chiAfter=characterFrame(view(other),life,meet("chinatsu","lead"));
  assert.deepEqual(chiAfter.data,chiBefore.data);
  assert.equal(chiAfter.system,chiBefore.system);
  const after=characterFrame(view(other),life,meet("lead","rina")).data;
  given(other,"friend-heard");
  assert.doesNotMatch(characterFrame(view(other),life,meet("chinatsu","lead")).system,/卡壳、含糊|躲开她的目光/);
  assert.match(after.在场感受!,/普通同学/);
  assert.match(after.在场感受!,/小组分工/);
  assert.doesNotMatch(after.心底底色.join(""),/发空|压抑/);
  const money={...voice,incoming:["生活费和考试呢？"]};
  assert.equal(characterFrame(view(other),life,money).data.心底底色.length,2);
  given(other,"budget-steady","studies-steady");
  assert.deepEqual(characterFrame(view(other),life,money).data.心底底色,[]);
});

const base={v:3,actor:"lead",at:at(7,7,53),id:"heard",timeline:"test"} as const;
const heard=(actor:PersonId,peer:PersonId,id:string,place="library"):Extract<Entry,{kind:"heard"}>=>({...base,actor,peer,id,place,kind:"heard",
  listeners:[peer],turn:"t",root:"conversation",depth:1,whisper:false,say:"这本你看过吗？",action:null,missed:false,stop:false});

test("四人可以相互邀请；在场同学、剧情进度与好感不代替双方决定，命名事件只发生一次",()=>{
  const e=classroom();
  const choices=(actor:PersonId,peer:PersonId)=>candidates(view(e),life,meet(actor,peer),[]);
  for(const peer of classmates){
    for(const options of [choices("lead",peer),choices(peer,"lead")]){
      assert.ok(options.some(x=>x.candidateId==="send_invite_lunch-seat"));
      assert.ok(options.every(x=>x.offer&&x.offer.time>e.nowMs));
    }
  }
  assert.equal(occasion(view(e),life,[],true)?.actor,"chinatsu");
  e.advanceVirtual(at(7,13,20)-e.nowMs);
  assert.equal(choices("lead","chinatsu").filter(x=>x.candidateId==="send_invite").length,1);
  const event:Entry={...heard("lead","chinatsu","hello","classroom"),kind:"heard",action:"send_invite"};
  assert.deepEqual(candidates(view(e),life,meet("chinatsu","lead"),[event]).map(x=>x.candidateId),["accept_invite","decline_invite"]);
  assert.ok(!candidates(view(e),life,meet("rina","lead"),[event]).some(x=>x.candidateId==="accept_invite"));
  given(e,"friend-distance-kept");
  const offers=choices("lead","chinatsu");
  assert.ok(offers.length&&offers.every(x=>x.offer&&x.offer.time>e.nowMs&&/放学后|午休|傍晚/.test(x.label)&&!/[0-9]:/.test(x.label)));
  assert.ok(!candidates(view(e),life,{...voice,incoming:["去约千夏午饭？"]},[]).some(x=>x.candidateId==="intend_invite"));
});

test("并非只有签字后或书架旁才可邀约；即使还想疏远也可以选择当面交谈",()=>{
  const e=classroom();
  const impression:Entry={...base,kind:"review",day:Math.floor(e.nowMs/DAY_MS)-1,
    value:{diary:"说上了话。",memory_cards:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[],
      friend_updates:[{peer:"rina",episode_slice:"书架旁说过话。",impression:"还是想离远一点。",attitude:"negative",source_ids:["r"]}]}};
  for(const actor of ["shiori","rina"] as const){
    const options=candidates(view(e),life,meet("lead",actor),[]);
    assert.ok(options.some(x=>x.offer?.action==="riverside"));
    assert.deepEqual(candidates(view(e),life,meet("lead",actor),[heard("rina","lead","r"),impression]),options);
  }
});

test("旧档好感投影与新证据分开；一天内不得直接解冻，重新关门后只能逐步恢复",()=>{
  const event=(to:string):Entry=>({...base,v:2,kind:"judge",through:"old",changes:[
    {dimension:"rapport",from:"stranger",to,evidence_ids:["old"],reason:"旧档"}]});
  const guard=(id:string)=>stage([event(id)]).find(s=>s.key==="guard")!;
  assert.equal(guard("wary_curious").from,"cracked_wary");
  assert.equal(guard("banter_familiar").from,"thawed_honest");
  assert.equal(guard("quiet_reliance").from,"cracked_wary");
  assert.equal(guard("annoyed_distant").from,"re_closed");
  assert.deepEqual(guard("annoyed_distant").candidates.map(c=>c.id),["cracked_wary"]);
  const first:Source={id:"old",at:base.at,kind:"speech",channel:"player_claim",text:"我听着呢。"};
  const mine:Source={...first,id:"t-out",channel:"lived",text:"我今天心里真的不好受。"};
  const reply:Source={...first,id:"new",text:"说了实话却得一个人收拾烂摊子，换了我也难受。"};
  const ask=(delay:number)=>judgment([event("wary_curious")],[first,{...mine,at:mine.at+delay},{...reply,at:reply.at+delay}],true)!;
  const propose=(evidence_ids:string[])=>({changes:[{dimension:"guard",from:"cracked_wary",to:"thawed_honest",reason:"主动谈起感受，并得到了具体回应。",evidence_ids}]});
  assert.throws(()=>judge(propose(["t-out","new"]),ask(0)));
  assert.throws(()=>judge(propose(["new"]),ask(DAY_MS)));
  assert.equal(judge(propose(["t-out","new"]),ask(DAY_MS))[0]?.to,"thawed_honest");
});

test("同一分钟的第三句话不污染前两句的判断，读档后仍是新证据；日记标着实际归属日",async()=>{
  const e=fresh(),s=bindMioSession(e,town);
  e.advanceVirtual(at(6,18,50)-e.nowMs);
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge"){
        const input=JSON.parse(r.prompt);
        return {text:JSON.stringify({changes:[{dimension:"voice",from:"first_heard",to:"uncertain_real",
          evidence_ids:input.recent_evidence.map((v:Source)=>v.id),reason:"接得上话。"}]})};
      }
      return {text:JSON.stringify({mind:"会是谁呢？",say:"听得见。",do:null,mood:null})};
    }});
    for(const line of ["你好","听得见吗","明天见"])await s.say(line);
    assert.equal(log(e).filter(x=>x.kind==="judge").length,1);
    for(const version of [3,2] as const){
      const save=readManualSave(writeManualSave(e.snapshot()));
      // Same two-turn evidence contract, including the version-2 order (speeches before thoughts).
      for(const h of save.journal){
        if(h.id===NOTE)(h.payload as Entry).v=version;
        if(h.id===COMMIT)(h.payload as {version:number}).version=version;
      }
      const copy=town.restore(save),entries=log(copy);
      assert.equal(stage(entries).find(x=>x.key==="voice")?.from,"uncertain_real");
      const packet=judgment(entries,ledger(view(copy),life,"lead",entries),true)!;
      assert.equal(packet.fresh.size,3);
      assert.deepEqual(packet.evidence.filter(x=>x.channel==="player_claim"&&packet.fresh.has(x.id)).map(x=>x.text),["明天见"]);
    }
    s.ordinary({async respond(r){
      if(r.data.mind==="judge")return {text:'{"changes":[]}'};
      return {text:JSON.stringify({diary:"有人问好。",memory_cards:[],friend_updates:[],
        mood_and_concerns:{keep_concerns:[],drop_moods:[]},growth_clues:[]})};
    }});
    e.advanceVirtual(at(7,0)-e.nowMs);
    await s.settleOfflineDay(e.nowMs);
    const sources=ledger(view(e),life,"lead",log(e));
    assert.equal(sources.find(x=>x.kind==="diary")!.at,at(7,0)-1);
    assert.match(sources.find(x=>x.kind==="diary")!.text,/2026-12-06 睡前日记/);
    assert.doesNotMatch(sources.map(x=>x.text).join(""),/ · (changed|missed|on-time)/);
    town.restore(e.snapshot());
  }finally{s.close();}
});
