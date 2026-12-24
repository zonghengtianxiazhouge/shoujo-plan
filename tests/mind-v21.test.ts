import assert from "node:assert/strict";
import test from "node:test";
import { at,town } from "./fixtures/lived-stories.ts";
import { given } from "./fixtures/mind-facts.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { characterSystem,reviewSystem,growthSystem,mioThawedVoice } from "../src/content/town/mind-prompts.ts";
import { openingMind } from "../src/content/town/mind-opening.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { ledger,personal,surroundings } from "../src/interaction/mind/memory.ts";
import { candidates,invitationPolicy,occasion } from "../src/interaction/mind/opportunities.ts";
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
  assert.ok(characterSystem("lead","voice","",false,false,true).includes(mioThawedVoice));
  assert.ok(!characterSystem("lead","peer","",false,false,true).includes(mioThawedVoice));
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
  const other=classroom();
  given(other,"campus-safe","friend-distance-kept");
  const after=characterFrame(view(other),life,meet("lead","rina")).data;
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
  listeners:[peer],turn:"t",root:"conversation",depth:1,whisper:false,say:"这本你看过吗？",action:null,missed:false,stop:false,fast:false});

test("首日双方没有泛邀约；正式试探不可当众补约，保持距离后也不能绕回去",()=>{
  const e=classroom();
  const choices=(actor:PersonId,peer:PersonId)=>candidates(view(e),life,meet(actor,peer),[]);
  for(const peer of classmates){
    assert.deepEqual(choices("lead",peer),[]);
    assert.deepEqual(choices(peer,"lead"),[]);
  }
  assert.equal(occasion(view(e),life,[],true)?.actor,"chinatsu");
  e.advanceVirtual(at(7,13,20)-e.nowMs);
  assert.deepEqual(choices("lead","chinatsu").map(x=>x.candidateId),["send_invite"]);
  const event:Entry={...heard("lead","chinatsu","hello","classroom"),kind:"heard",action:"send_invite"};
  assert.deepEqual(candidates(view(e),life,meet("chinatsu","lead"),[event]).map(x=>x.candidateId),["decline_invite"]);
  const spoken=town.restore(e.snapshot());
  given(spoken,"friend-heard");
  const offers=candidates(view(spoken),life,meet("lead","chinatsu"),[]).filter(x=>x.offer);
  assert.ok(offers.length&&offers.every(x=>x.offer!.time>spoken.nowMs&&/放学后|午休|傍晚/.test(x.label)&&!/[0-9]:/.test(x.label)));
  given(e,"friend-distance-kept");
  assert.deepEqual(choices("lead","chinatsu"),[]);
  assert.ok(!candidates(view(e),life,{...voice,incoming:["去约千夏午饭？"]},[]).some(x=>x.candidateId==="intend_invite"));
  given(spoken,"friend-distance-kept");
  assert.deepEqual(candidates(view(spoken),life,meet("chinatsu","lead"),[]),[]);
});

test("诗织要在书架旁真正接过话；莉奈要签字后本人听到的事和正向印象",()=>{
  const e=classroom();
  const allowed=(peer:PersonId,...rows:Entry[])=>invitationPolicy(view(e),life,rows,"lead",peer).allowed;
  const a=heard("lead","shiori","a"),b=heard("shiori","lead","b");
  assert.equal(allowed("shiori",a).size,0);
  assert.deepEqual([...allowed("shiori",a,b)].sort(),["browse-books","library-read"]);
  given(e,"shared-notes","work-split-signed");
  assert.ok(allowed("shiori").has("lunch-seat"));
  assert.equal(allowed("rina").size,0);
  const initial=heard("rina","lead","r");
  e.advanceVirtual(60000);
  const later={...initial,at:e.nowMs};
  const impression=(attitude:"neutral"|"positive"):Entry=>({...base,at:e.nowMs,id:"daily",kind:"review",day:Math.floor(e.nowMs/DAY_MS),
    value:{diary:"说上了话。",memory_cards:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[],
      friend_updates:[{peer:"rina",episode_slice:"书架旁说过话。",impression:"还行。",attitude,source_ids:["r"]}]}});
  assert.equal(allowed("rina",initial,impression("positive")).size,0);
  assert.equal(allowed("rina",later,impression("neutral")).size,0);
  assert.ok(allowed("rina",later,impression("positive")).has("riverside"));
  assert.equal(invitationPolicy(view(e),life,[later,impression("positive")],"rina","lead").allowed.size,0);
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
    assert.match(sources.find(x=>x.kind==="diary")!.text,/2026-12-06 睡前日记/);
    assert.doesNotMatch(sources.map(x=>x.text).join(""),/ · (changed|missed|on-time)/);
    town.restore(e.snapshot());
  }finally{s.close();}
});
