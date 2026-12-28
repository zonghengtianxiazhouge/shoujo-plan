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

import {reload} from "./fixtures/mind-session.ts";

for(const activity of ["sit-cafe","movie","read"])test(activity+" 缺少资源：计划入口和回执都拒绝，仍保留言语",()=>{
  const e=plan(activity);
  for(const state of [e,reload(e)]){
    const entry=log(state).at(-1);
    assert.ok(entry?.kind==="turn");
    assert.deepEqual([entry.ignored,entry.result?.say,!!entry.booking],["plan_solo_custom","我想想。",false]);
    assert.equal(storyView(state).inputs.filter(x=>x.startsWith("pair-mind-")).length,0);
    assert.equal(Object.hasOwn(characterFrame(view(state),life,voice).data.可自定时间!,activity),false);
  }
});

test("预检逐人确认饮品，不能借用同伴的存货；预检本身不消耗物资",()=>{
  const t=officialTown();
  t.registry.registerBehavior({id:"test.drink",run(ctx,actor){
    storyLifeEffects(t.config.life,ctx,String(actor),"test.drink",{resources:{coffee:1}});
  }});
  const e=t.start(),slot={action:"sit-cafe",place:"cafe",time:at(6,19,11)};
  const issue=(...actors:string[])=>appointments(view(e),t.config.life)(slot,actors);
  e.runBehavior("test.drink","lead");
  for(const hasBoth of [false,true]){
    if(hasBoth)e.runBehavior("test.drink","chinatsu");
    const before=e.snapshot();
    assert.equal(issue("lead"),null);
    assert.equal(issue("lead","chinatsu"),hasBoth?null:"unavailable");
    assert.deepEqual(e.snapshot(),before);
  }
  const actor=lifeActor(view(e),"lead"),action=life.actions[slot.action]!;
  const usableUntil=actor.supplies!.held.coffee![0]!.until!-action.minutes*MINUTE;
  assert.deepEqual([-1,0,1].map(ms=>activityShortage(actor,action,usableUntil+ms)),[undefined,"coffee","coffee"]);
  actor.active[0]!.reserved.coffee=1;
  assert.equal(activityShortage(actor,action,slot.time),"coffee");
  assert.equal(lifeActor(view(e),"lead").resources.coffee,1);
});

test("算账仅澪独处可选：计划先于实践；两条时间线各记一次实际完成",()=>{
  const e=plan("make-budget");
  const scopes:Cue[]=[voice,{actor:"rina",scene:"solo",key:"me",reason:"自己考虑"},
    {actor:"lead",peer:"rina",scene:"peer",key:"ask",reason:"当面"}];
  assert.deepEqual(scopes.map(c=>itinerary(view(e),life,c).some(p=>p.id==="make-budget")),[true,false,false]);
  const turn=log(e).at(-1);
  assert.ok(turn?.kind==="turn"&&turn.booking);
  assert.equal(storyView(e).active[turn.booking.id]?.slot?.place,"room");
  const practice=(world:typeof e)=>ledger(view(world),life,"lead",log(world))
    .filter(x=>x.chosen&&x.interest==="budget"&&x.tag==="make-budget");
  const split=reload(e);
  for(const state of [split,e]){
    assert.equal(practice(state).length,0);
    state.advanceVirtual(at(6,19,34)-state.nowMs);
    assert.equal(practice(state).length,1);
  }
  assert.deepEqual(practice(reload(split)),practice(e));
});

test("重新加入只改变本人的出发等待，保持同行者的决定",()=>{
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
  const other=structuredClone(hold("chinatsu"));
  for(const [choice,attending] of [["no_show_",false],["rejoin_",true]] as const){
    command(e,"test.response",choice+id);
    const slot=storyView(e).active[id]!.slot!;
    assert.deepEqual(hold("lead"),attending?{origin:id,until:slot.depart+1}:undefined);
    assert.deepEqual(hold("chinatsu"),other);
    if(attending)assert.equal(slot.absent,undefined);
  }
});
