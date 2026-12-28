import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { personal } from "../src/interaction/mind/memory.ts";
import { candidates,occasion } from "../src/interaction/mind/opportunities.ts";
import { log,type Source,NOTE,type Cue,type Entry,type PersonId } from "../src/interaction/mind/types.ts";
import { unanswered } from "../src/interaction/school-consent.ts";
import { interactionView } from "../src/interaction/state.ts";
import { sendLifeInput,lifeActor } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { type TaskPort } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town,latestTurn,moment } from "./fixtures/lived-stories.ts";
import { lunchInvitation as setup,as,speech } from "./fixtures/lunch-invitation.ts";
import { given } from "./fixtures/mind-facts.ts";
import { answer,arrive,life,ordinary,own,page,rejectEdit,reload,reply,saved,voice,within } from "./fixtures/mind-session.ts";

const meet=(actor:PersonId,peer:PersonId):Cue=>({actor,peer,key:"hello",scene:"peer",reason:"遇见了"});
const base={v:3,actor:"lead",at:at(7,7,53),id:"heard",timeline:"test"} as const;
const heard=(actor:PersonId,peer:PersonId,id:string,place="library"):Extract<Entry,{kind:"heard"}>=>({...base,actor,peer,id,place,kind:"heard",
  listeners:[peer],turn:"t",root:"conversation",depth:1,whisper:false,say:"这本你看过吗？",action:null,missed:false,stop:false});

test("午饭提议需当面转达并分别同意；统一从约定后分叉对照普通、快进、关闭和停用",async()=>{
  const {e,s,calls,until,port}=setup();
  const lines=["澪","你的午饭","要不要约千夏一起吃？"];
  try{
    assert.ok(moment(e,"lunch-apart"));
    await Promise.all(lines.map(line=>s.say(line)));
    assert.equal(calls.length,1);
    assert.deepEqual(JSON.parse(calls[0]!.prompt).incoming_messages,lines);
    assert.equal(latestTurn(e).reply?.text,"碰到她再说。");
    assert.equal(moment(e,"lunch-agreed"),undefined);
    await until(at(7,13,20));
    assert.equal(moment(e,"lunch-agreed"),undefined);
    const asking=calls.find(r=>r.actor==="lead"&&r.data.mind==="peer")!;
    assert.match(asking.prompt,/send_invite/);
    assert.match(JSON.stringify(characterFrame(view(e),life,voice).data),/私下有点想问/);
    assert.deepEqual(reload(e).snapshot(),e.snapshot());
    await until(at(7,13,23));
    const chinatsu=calls.find(r=>r.actor==="chinatsu"&&r.data.mind==="peer")!;
    assert.match(chinatsu.prompt,/明天午休去食堂一起坐吗/);
    for(const request of [asking,chinatsu])
      assert.doesNotMatch(request.prompt+request.system,/私下有点想问|刚才的声音|要不要约千夏|player_claim|无形声音/);
    assert.ok(moment(e,"lunch-agreed"));
    assert.match(JSON.stringify(storyView(e).facts.find(f=>f.tag==="seat-yes")?.data),/mutual-consent/);
    await until(at(8,12,38));
    const file=saved(e),end=at(8,13,30);
    assert.ok(personal(log(e),"lead",e.nowMs).friends.has("chinatsu"));
    assert.ok(personal(log(e),"chinatsu",e.nowMs).friends.has("lead"));
    for(const route of ["normal","closed","disabled","background"]){
      const other=town.restore(file),closed=route==="closed";
      await within(other,async read=>{
        read.ordinary(port);
        read.enablePairs();
        const from=calls.length;
        assert.ok(read.schoolLife.active);
        if(closed)sendLifeInput(other,{type:"environment",place:"canteen",closed:true});
        if(route==="disabled"){
          const before=log(other);
          await read.schoolLife.setActive(false);
          assert.equal(read.schoolLife.active,false);
          assert.deepEqual(log(other),before);
        }
        if(route==="background"){while(read.stepLive(end))await read.drain();}
        else await read.advance(end-other.nowMs);
        const after=reload(other);
        assert.equal(other.nowMs,end);
        assert.equal(!!moment(after,"lunch-sat"),!closed);
        assert.equal(!!moment(after,"lunch-missed"),closed);
        const recent=calls.slice(from);
        if(route==="disabled"){
          assert.equal(recent.filter(r=>r.actor!=="lead"||r.data.mind==="peer"||r.data.mind==="notice").length,0);
        }else if(route==="background"){
          assert.equal(recent.filter(r=>r.data.mind==="peer").length,3);
        }else{
          assert.ok(own(after,"chinatsu").some(x=>x.tag===(closed?"lunch-missed":"lunch-sat")));
          assert.equal(recent.filter(r=>r.data.mind==="peer"&&r.prompt.includes("食堂")).length,closed?0:3);
          await read.advance(at(9,8)-other.nowMs);
        }
      });
      if(route==="normal"||closed)await within(reload(other),async session=>{
        session.ordinary(port);
        session.enablePairs();
        await session.say("昨天呢？");
        const last=calls.filter(r=>r.data.mind==="voice").at(-1)!;
        const result=JSON.parse(last.prompt).翻书结果[0].result;
        assert.equal(result.status,"ok");
        const tags=result.records.map((r:Source)=>r.tag);
        assert.equal(tags.includes("lunch-missed"),closed);
        assert.equal(tags.includes("lunch-sat"),!closed);
      });
    }
    await until(at(8,12,49));
    assert.ok(!moment(e,"lunch-sat"));
    await until(at(8,13,4));
    assert.equal(log(e).filter(x=>x.kind==="heard"&&x.place==="canteen").length,3);
    assert.ok(moment(reload(e),"lunch-sat"));
    rejectEdit(saved(e),bad=>{
      const note=bad.journal.find(h=>h.id===NOTE&&(h.payload as Entry).kind==="heard")!.payload as Entry;
      assert.ok(note.kind==="heard");
      note.listeners.push("lead");
    });
  }finally{s.close();}
});

test("拒绝后不创建故事，迟到的请求没有机会改写交流",async()=>{
  const {e,s,until}=setup(false);
  try{
    await s.say("午饭呢？");await until(at(7,13,30));
    assert.ok(log(reload(e)).some(x=>x.kind==="heard"&&x.action==="decline_invite"));
    assert.equal(moment(e,"lunch-agreed"),undefined);
    assert.equal(storyView(e).active["episode-seat"],undefined);
    const before=log(e);
    s.ordinary({async respond(){e.advanceVirtual(MINUTE);return reply("迟到。");}});
    await assert.rejects(s.say("有人吗？"),/没有送达，请重试/);
    assert.deepEqual(log(e),before);
    assert.notEqual(latestTurn(e).reply?.text,"迟到。");
    assert.ok(!Object.values(interactionView(reload(e)).turns).some(t=>t.input==="有人吗？"));
  }finally{s.close();}
});

test("公园邀约：一方已同意，另一方未答、放弃或参加，周末例程不能代答或重复履行",async()=>{
  const source=town.start(83);
  const replies=(decision:string|null):TaskPort=>({async respond(r){
    if(r.data.mind==="judge")return as({changes:[]});
    return as(speech("",r.data.mind==="notice"?(r.actor==="chinatsu"?"attend":decision):null));
  }});
  await within(source,async s=>{
    s.ordinary(replies("pass"));s.enablePairs();
    source.advanceVirtual(at(17,13,5)-source.nowMs);
    given(source,"campus-safe");
    source.advanceVirtual(MINUTE);
    const pending=saved(source);
    for(const choice of [null,"pass","attend"]){
      const e=town.restore(pending);
      await within(e,async other=>{
        other.ordinary(replies(choice));other.enablePairs();
        await other.advance(2*MINUTE);
        if(!choice){
          const turns=log(reload(e)).filter(x=>x.kind==="turn"&&x.cue.notice);
          const vote=turns.find(x=>x.actor==="chinatsu"&&x.kind==="turn"&&x.result?.do.action==="attend");
          assert.ok(vote?.kind==="turn"&&vote.cue.joint);
          const id=vote.cue.notice!;
          assert.deepEqual(unanswered(view(e)).filter(o=>o.id===id),[{id,actor:"lead"}]);
          assert.equal(turns.filter(t=>t.kind==="turn"&&t.cue.notice===id&&t.actor==="lead").length,1);
          return;
        }
        const accepted=choice==="attend";
        assert.ok(storyView(e).facts.some(f=>f.tag===(accepted?"park-invite-yes":"park-invite-declined")));
        e.advanceVirtual(at(19,18)-e.nowMs);
        const facts=storyView(e).facts.filter(f=>f.at>=at(19,0));
        assert.ok(facts.some(f=>f.tag==="try-old-friend-passed"));
        assert.equal(facts.some(f=>f.tag==="park-invite-done"),accepted);
        assert.equal(facts.filter(f=>f.tag==="friend-heard").length,accepted?1:0);
      });
    }
  });
});

test("邀约对四个人开放；谁也不能替被邀请人答复，负面印象不是禁止接触",()=>{
  const e=arrive(at(7,7,53)),classmates=["chinatsu","rina","shiori"] as const;
  const choices=(actor:PersonId,peer:PersonId,entries:Entry[]=[])=>candidates(view(e),life,meet(actor,peer),entries);
  const impression:Entry={...base,kind:"review",day:Math.floor(e.nowMs/DAY_MS)-1,value:{...page,
    friend_updates:[{peer:"rina",episode_slice:"书架旁说过话。",impression:"还是想离远一点。",attitude:"negative",source_ids:["r"]}]}};
  for(const peer of classmates){
    for(const options of [choices("lead",peer),choices(peer,"lead")]){
      assert.ok(options.some(x=>x.candidateId==="send_invite_lunch-seat"));
      assert.ok(options.every(x=>x.offer&&x.offer.time>e.nowMs));
    }
    if(peer==="chinatsu")continue;
    const ordinary=choices("lead",peer);
    assert.ok(ordinary.some(x=>x.offer?.action==="riverside"));
    assert.deepEqual(choices("lead",peer,[heard("rina","lead","r"),impression]),ordinary);
  }
  assert.equal(occasion(view(e),life,[],true)?.actor,"chinatsu");
  e.advanceVirtual(at(7,13,20)-e.nowMs);
  assert.equal(choices("lead","chinatsu").filter(x=>x.candidateId==="send_invite").length,1);
  const event:Entry={...heard("lead","chinatsu","hello","classroom"),action:"send_invite"};
  assert.deepEqual(choices("chinatsu","lead",[event]).map(x=>x.candidateId),["accept_invite","decline_invite"]);
  assert.ok(!choices("rina","lead",[event]).some(x=>x.candidateId==="accept_invite"));
  given(e,"friend-distance-kept");
  const offers=choices("lead","chinatsu");
  assert.ok(offers.length&&offers.every(x=>x.offer&&x.offer.time>e.nowMs&&/放学后|午休|傍晚/.test(x.label)&&!/[0-9]:/.test(x.label)));
  assert.ok(!candidates(view(e),life,{...voice,incoming:["去约千夏午饭？"]},[]).some(x=>x.candidateId==="intend_invite"));
});

test("连续两句 drop 后邀约依然送达，并等待被邀人明确拒绝",async()=>{
  const e=arrive(at(7,7,53));
  let calls=0;
  await within(e,async s=>{
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt);
      const choices:string[]=p.candidates.map((x:{candidateId:string})=>x.candidateId);
      const action=++calls===2?choices.find(x=>x.startsWith("send_invite")):calls===3?"decline_invite":null;
      return {text:JSON.stringify({mind:"",say:calls===1?"早啊。":calls===2?"明天一起去吗？":"不了。",mood:null,do:{beat:"drop",action}})};
    }});
    s.enablePairs();await s.drain();

    await s.advance(3*MINUTE);
  });
  const heard=log(reload(e)).filter(e=>e.kind==="heard");
  assert.match(heard[1]?.action??"",/^send_invite/);
  assert.equal(heard[1]?.stop,false);
  assert.equal(heard[2]?.action,"decline_invite");
  assert.equal(heard[2]?.stop,true);
  assert.equal(heard[2]?.booking,undefined);
});

test("双方日程只在当面投递明确同意后占用，嘴上答应或不出声都不占用",async()=>{
  const e=arrive(at(9,7,45));
  given(e,"shared-notes");
  let received=false;
  await within(e,async s=>{
    s.ordinary({async respond(r){
      if(r.data.mind==="voice")return {text:JSON.stringify({mind:"",say:"",mood:null,do:{concern:{text:"碰到诗织聊聊午饭",remind:"shiori"}}})};
      if(r.data.mind==="peer"&&r.actor==="lead"){
        received=true;
        return reply("中午要不要一起坐？","send_invite_lunch-seat");
      }
      return reply("");
    }});s.enablePairs();
    await s.say("午饭呢？");
    while(!received&&e.nowMs<at(9,8))await s.advance(MINUTE);
    assert.ok(received);

    const before=saved(e);
    for(const [line,confirm] of [["好啊，明天几点去食堂？","accept"],["不去别处了，就食堂吧","accept"],["算了。",undefined],["好啊，明天几点去食堂？",undefined],["","accept"]] as const){
      const f=town.restore(before);
      await within(f,async read=>{
        read.ordinary({async respond(r){
          assert.equal(r.actor,"shiori");
          assert.match(r.prompt,/accept_invite/);
          return reply(line,"accept_invite",confirm);
        }});
        read.enablePairs();
        const booked=()=>Object.values(storyView(f).active).find(c=>c.id.startsWith("pair-mind-"));
        await read.advance(MINUTE);
        assert.equal(booked(),undefined);
        await read.advance(MINUTE);
        if(!line||confirm!=="accept"){
          assert.equal(booked(),undefined);
          assert.ok(log(f).some(t=>t.kind==="turn"&&t.ignored==="accept_invite"));
          return;
        }
        const booking=booked()!;
        assert.equal(booking.slot!.start,at(9,12,45));
        assert.deepEqual(booking.slot!.actors,["lead","shiori"]);
        for(const actor of ["lead","shiori"] as const)assert.ok(own(f,actor).some(x=>x.tag==="pair-arranged"));
        const after=reload(f);
        after.advanceVirtual(at(9,13,10)-after.nowMs);
        assert.ok(storyView(reload(after)).facts.some(x=>x.chain===booking.id&&x.tag==="pair-done"));
      });
    }
  });
});

test("个人日程从真实候选排入再取消，禁用后既不发起也不冒充沉默",async()=>{
  const e=arrive(at(7,13,5));
  await within(e,async s=>{
    let calls=0;
    s.ordinary({async respond(r){
      calls++;
      const candidates=JSON.parse(r.prompt).candidates;
      return answer({...ordinary,do:{action:candidates.find((x:{candidateId:string})=>x.candidateId.startsWith(calls===1?"plan_solo":"cancel_")).candidateId}});
    },local:r=>r.data.mind!=="voice"});
    await s.say("放学做什么？");
    const job=Object.keys(storyView(e).active).find(id=>id.startsWith("pair-mind-"));
    assert.ok(job);reload(e);
    await s.say("不去了？");
    assert.equal(storyView(e).archive[job]?.status,"canceled");
    assert.equal(calls,2);
    reload(e);
    s.ordinary({local:()=>true,async respond(){calls++;throw Error("不应有请求");}});
    await s.say("还在吗？");
    assert.equal(calls,2);
    assert.equal(latestTurn(e).reply,null);
    assert.equal(latestTurn(e).silence,undefined);
  });
});

test("清晨各自决定出勤、目标和日程，读档后只在上课时间结算缺席",async()=>{
  const e=town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(at(7,5)-e.nowMs);
  const day=Math.floor(e.nowMs/DAY_MS),seen=new Set<string>();
  const status=(actor:string)=>lifeActor(view(e),actor).plans[day+":morning-class"];
  await within(e,async s=>{
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt);
      if(!p.缘由?.includes("早上醒来"))return answer({mind:"",say:""});
      const actor=r.actor!;
      seen.add(actor);
      const doIt=actor==="shiori"?{plan:{with:"self",activity:"listen-music",when:"2026-12-07 19:33"}}:
        {action:actor==="chinatsu"?"drop_goal":"skip_day"};
      return answer({mind:"我想过了。",say:"",do:doIt});
    }});
    s.enablePairs();
    await s.advance(at(7,7)-e.nowMs);
    assert.deepEqual(seen,new Set(["lead","rina","shiori","chinatsu"]));
    assert.equal(status("rina"),undefined);
    const story=storyView(e),focus=lifeActor(view(e),"chinatsu").development!.focus!;
    assert.equal(story.archive[focus.id]?.status,"canceled");
    assert.ok(story.facts.some(f=>f.tag==="intention-put-aside"&&f.chain===focus.id));

    assert.deepEqual(lifeActor(view(reload(e)),"rina").skipping,lifeActor(view(e),"rina").skipping);
    e.advanceVirtual(at(7,21)-e.nowMs);
    for(const actor of seen)assert.equal(status(actor),["rina","lead"].includes(actor)?"missed":"on-time");
    const booking=log(e).find(x=>x.kind==="turn"&&x.actor==="shiori"&&x.booking);
    assert.ok(booking?.kind==="turn"&&booking.booking);
    assert.ok(storyView(e).facts.some(f=>f.tag==="appointment-started"&&f.chain===booking.booking!.id&&f.at===at(7,19,33)));
    const copy=reload(e);
    assert.ok(own(copy,"shiori").some(x=>x.tag==="pair-done"));
    assert.ok(!own(copy).some(x=>x.tag==="pair-done"));
  });
});

test("自定时间同意后仍能爽约，另一人事前不知道，事后也不算共同完成",async()=>{
  const e=town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(at(7,16,30)-e.nowMs);
  await within(e,async s=>{
    let round=0,accepted="";
    s.ordinary({async respond(r){
      const p=JSON.parse(r.prompt),mind="";
      if(r.data.mind==="peer"&&round++===0)return answer({mind,say:"明天十二点四十八，一起吃饭吗？",
        do:{beat:"open",plan:{activity:"lunch-seat",when:"2026-12-08 12:48",with:"peer"}}});
      if(r.data.mind==="peer"&&round===2){
        accepted=p.candidates.find((x:{candidateId:string})=>x.candidateId==="accept_invite")?.label;
        return answer({mind,say:"嗯。",do:{action:"accept_invite",confirm:"accept"}});
      }
      if(r.data.mind==="review")return answer(page);
      const choice=r.actor==="rina"&&p.缘由?.includes("快到约好")&&p.candidates.find((x:{candidateId:string})=>x.candidateId.startsWith("no_show_"));
      return answer({mind,say:"",do:choice?{action:choice.candidateId}:null});
    }});
    s.enablePairs();
    await s.advance(at(8,12,7)-e.nowMs);
    const chain=Object.values(storyView(e).active).find(c=>c.id.startsWith("pair-mind-"))!;
    assert.match(accepted,/2026-12-08 12:48/);
    assert.deepEqual(chain.slot?.actors,["chinatsu","rina"]);
    assert.deepEqual(chain.slot?.absent,["rina"]);
    const other=characterFrame(view(e),life,{actor:"chinatsu",scene:"solo",reason:"午饭",key:"test"});
    assert.equal(other.data.现场.约定[0]?.状态,"已约好，还没出发");
    assert.ok(!other.sources.some(x=>x.text.includes("决定不去")));

    const back=reload(e);
    back.advanceVirtual(at(8,13,8)-back.nowMs);
    const facts=storyView(reload(back)).facts.filter(f=>f.chain===chain.id);
    assert.ok(facts.some(f=>f.tag==="pair-missed"&&f.at===at(8,12,48)));
    assert.ok(!facts.some(f=>f.tag==="pair-done"||f.tag==="appointment-started"));
  });
});
