import test from "node:test";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { json } from "../src/core/json.ts";
import { command } from "../src/interaction/runtime.ts";
import { appointments } from "../src/interaction/appointments.ts";
import { bookActivity } from "../src/interaction/pair-life.ts";
import { itinerary,ownChoices } from "../src/interaction/mind/agency.ts";
import { ticket } from "../src/interaction/mind/runtime.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { COMMIT,MODE,log,stamp,type Cue } from "../src/interaction/mind/types.ts";
import { activityShortage } from "../src/life/actions.ts";
import { lifeActor,storyLifeEffects } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town } from "./fixtures/lived-stories.ts";

const life=town.config.life;
const voice:Cue={actor:"lead",scene:"voice",reason:"来话",key:"plan",incoming:["今晚有什么安排？"]};
function plan(activity:string){
  const e=town.start(undefined,"aoniwa");
  e.runBehavior(MODE,true);
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"turn",cue:voice,
    value:{say:"我想想。",mind:"",mood:null,do:{plan:{activity,when:stamp(at(6,19,11)),with:"self"}}}}));
  return e;
}

test("饮品、电影票和书缺一不排：保留本人来话，不接受后当刻失败",()=>{
  for(const activity of ["sit-cafe","movie","read"]){
    const e=plan(activity),entry=log(e).at(-1);
    assert.ok(entry?.kind==="turn"&&entry.ignored==="plan_solo_custom");
    assert.equal(entry.result?.say,"我想想。");
    assert.ok(!entry.booking&&!storyView(e).inputs.some(x=>x.startsWith("pair-mind-")));
    assert.ok(!Object.hasOwn(characterFrame(view(e),life,voice).data.可自定时间!,activity));
    town.restore(e.snapshot());
  }
});

test("检查本人和同伴的物资、占用和实际消耗时刻；预检不扣款也不扣物品",()=>{
  const t=officialTown();
  t.registry.registerBehavior({id:"test.drink",run(ctx,actor){
    storyLifeEffects(t.config.life,ctx,String(actor),"test.drink",{resources:{coffee:1}});
  }});
  const e=t.start(),slot={action:"sit-cafe",place:"cafe",time:at(6,19,11)};
  const issue=(...actors:string[])=>appointments(view(e),t.config.life)(slot,actors);
  e.runBehavior("test.drink","lead");
  assert.equal(issue("lead"),null);
  assert.equal(issue("lead","chinatsu"),"unavailable");
  e.runBehavior("test.drink","chinatsu");
  assert.equal(issue("lead","chinatsu"),null);
  const p=lifeActor(view(e),"lead"),a=life.actions[slot.action]!;
  assert.equal(p.resources.coffee,1);
  const expiry=p.supplies!.held.coffee![0]!.until!;
  assert.equal(activityShortage(p,a,expiry-a.minutes*MINUTE-1),undefined);
  assert.equal(activityShortage(p,a,expiry-a.minutes*MINUTE),"coffee");
  p.active[0]!.reserved.coffee=1;
  assert.equal(activityShortage(p,a,slot.time),"coffee");
  assert.equal(lifeActor(view(e),"lead").resources.coffee,1);
});

test("比较伙食开支仅澪自己可排；读回后只有实际完成才产生预算实践",()=>{
  const e=plan("make-budget"),r=view(e);
  const options=(cue:Cue)=>itinerary(r,life,cue).some(a=>a.id==="make-budget");
  assert.ok(options(voice));
  assert.ok(!options({actor:"rina",scene:"solo",key:"me",reason:"自己考虑"}));
  assert.ok(!options({actor:"lead",peer:"rina",scene:"peer",key:"ask",reason:"当面"}));
  const turn=log(e).at(-1);
  assert.ok(turn?.kind==="turn"&&turn.booking);
  assert.equal(storyView(e).active[turn.booking.id]?.slot?.place,"room");
  const practice=(e:ReturnType<typeof town.start>)=>ledger(view(e),life,"lead",log(e))
    .filter(x=>x.chosen&&x.interest==="budget"&&x.tag==="make-budget");
  assert.equal(practice(e).length,0);
  const loaded=town.restore(e.snapshot());
  loaded.advanceVirtual(at(6,19,34)-loaded.nowMs);
  assert.equal(practice(loaded).length,1);
  town.restore(loaded.snapshot());
});

test("出发准备结束后再次决定参加，恢复本人的场地等待，不代同伴表态",()=>{
  const t=officialTown(),life=t.config.life,id="pair-mind-visit";
  t.registry.registerBehavior({id:"test.confirmed",run(ctx){
    bookActivity(ctx,life,{actor:"lead",id:"mind-visit"},
      {choice:"accept",peer:"chinatsu",cancel:null,plan:{action:"street-walk",place:"street",time:at(6,19,11)}},
      {status:"heard",at:ctx.nowMs,booking:null,reason:null});
  }});
  t.registry.registerBehavior({id:"test.response",run(ctx,value){
    const candidate=ownChoices(ctx,life,"lead").find(c=>c.candidateId===value);
    assert.ok(candidate?.choose?.(ctx));
  }});
  const e=t.start();
  command(e,"test.confirmed",null);
  e.advanceVirtual(at(6,18,40)-e.nowMs);
  const hold=(actor:string)=>lifeActor(view(e),actor).venueHold;
  assert.equal(hold("lead")?.origin,id);
  const before=hold("chinatsu");
  command(e,"test.response","no_show_"+id);
  assert.equal(hold("lead"),undefined);
  command(e,"test.response","rejoin_"+id);
  const slot=storyView(e).active[id]!.slot!;
  assert.deepEqual(hold("lead"),{origin:id,until:slot.depart+1});
  assert.equal(slot.absent,undefined);
  assert.deepEqual(hold("chinatsu"),before);
});
