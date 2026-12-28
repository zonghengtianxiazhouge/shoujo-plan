import assert from "node:assert/strict";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { DAY_MS,nextVirtualMidnight } from "../../src/core/clock.ts";
import { BEGIN, interactionView } from "../../src/interaction/state.ts";
import { command } from "../../src/interaction/runtime.ts";
import type { reviewForDay } from "../../src/interaction/voice-review.ts";
import { MINUTE,type Person } from "../../src/life/types.ts";
import { flashSettings,mockSettings,type TaskRequest } from "../../src/model/tasks.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { delivered } from "./voice-contract.ts";
import { forkSave } from "./world-contract.ts";
import { evening,latest,voiceTown as town } from "./voice-line.ts";

export type TownEngine=ReturnType<typeof evening>;
export type Paper=NonNullable<ReturnType<typeof reviewForDay>>["packet"];
export const reloaded=(e:TownEngine)=>forkSave(e,town.restore);
export const view=(e:TownEngine)=>interactionView(e);
export async function say(e:TownEngine,...words:string[]){
  const s=new InteractionRunner(e,town.options,{defaults:{...mockSettings,inputBudget:64000}},
    {mock:townInteractionMock},1,{contact:false,accepts:j=>j.task==="understand"||j.task==="express"});
  try{
    for(const line of words){
      const id="talk-"+e.historySize;
      command(e,BEGIN,{id,actor:"lead",input:line,choice:null});
      await s.run();
      const t=latest(e);
      assert.equal(t.id,id);
      assert.equal(t.input,line);
      assert.ok(t.receipt,line);
      delivered(view(e),t);
    }
  }finally{s.close();}
}

// Only the designated actor gets the test port. The other diaries stay on
// their usual offline path, without any injected reflection.
export async function night(e:TownEngine,choose?: (packet:Paper,r:TaskRequest)=>unknown){
  const midnight=nextVirtualMidnight(e.nowMs),id="d-lead-"+(midnight/DAY_MS-1);
  e.advanceVirtual(midnight-e.nowMs);
  if(choose&&view(e).pages[id]?.review){
    const runner=new InteractionRunner(e,town.options,
      {defaults:{...flashSettings,inputBudget:64000,maxOutput:1536}},{deepseek:{async respond(r){
        const page=JSON.parse((await townInteractionMock.respond(r)).text);
        const review=r.data.voiceReview&&choose(r.data.voiceReview as Paper,r);
        return {text:JSON.stringify({...page,review})};
      }}},1,{contact:false,accepts:j=>j.id===id});
    try{await runner.run();}finally{runner.close();}
    const job=view(e).jobs[id]!;
    assert.equal(job.status,"done",id+": "+job.error);
  }
  const s=bindMioSession(e,town);
  try{await s.settleOfflineDay(midnight,new Set(),"program");}finally{s.close();}
  return view(e).pages[id]!;
}
export function afternoon(e:TownEngine,minute=16*60){
  assert.equal(e.nowMs%DAY_MS,0);
  e.advanceVirtual(minute*MINUTE);
  while((e.attribute("life.person.lead") as Person).active.some(a=>a.plan||a.id==="sleep")){
    assert(e.nowMs%DAY_MS<22*60*MINUTE,"No free time");
    e.advanceVirtual(MINUTE);
  }
}

// These are controlled, fictional records for a matched retrieval experiment.
// They enter via actual speech and the validated day-end protocol, not by
// editing a page, replay record or saved JSON. Never use a player's file.
export const recollections=[
  ["我小时候养过一只小狗叫栗子，车铃一响它就跟着跑。","晚风小时候养的那只小狗叫栗子，一听见车铃就跟在后面跑。"],
  ["咱俩都先别翻答案，等看完各猜一个人。","提起推理小说，我们说好各自猜凶手，谁都不准偷看谜底。"],
  ["我上台前紧张得把稿子攥出汗来了。","晚风头一回当众讲话，紧张得连手里的纸都湿了。"],
  ["外婆给我织了条围巾，两头的长度差了好多。","晚风的外婆织的围巾一头长一头短。想想就暖和。"],
  ["海边捡到的小石头被我放在笔袋里了。","晚风在海边捡的那颗小石子，一直收在笔袋里。"],
  ["刚吃了碗面，差点把衣服也喂饱了。","晚风吃面的时候，差点把汤洒在衣服上。"],
] as const;
export const otherRecollections=[
  ["妈妈以前下夜班回来很迟，我会给她留盏小灯。","晚风以前会留一盏灯，等上夜班的妈妈回来。","speaker"],
  ["我头回学骑车，连人带车冲进花坛里了。","晚风刚学自行车就一头扎进了花坛。","speaker"],
  ["我每次剪完头发都得戴几天帽子。","晚风嫌刘海剪得太短，出门得戴帽子。","speaker"],
  ["上次不吃黄瓜的是我同桌啦，我什么都吃。","是晚风的同桌不吃黄瓜，晚风自己不挑食。","other"],
  ["等会儿我数完三下，咱们一起许个愿。","我们说好数到三就各自许个愿。还不知道那头许什么。","pair"],
  ["我藏在鞋盒里的都是用过的电影票。","晚风把一张张旧电影票放在鞋盒里，没舍得丢。","speaker"],
] as const;
export async function recalledTown(records:readonly (readonly [string,string,string?])[]=recollections){
  let e=evening();
  await say(e,"澪？","叫我晚风就好。");
  for(const offset of [0,3]){
    const lines=records.slice(offset,offset+3);
    await say(e,...lines.map(item=>item[0]));
    const page=await night(e,p=>({keep:lines.map(([line,text,who])=>({text,who:who??(line.startsWith("咱俩")?"pair":"speaker"),
      from:[p.today.find(x=>x.input===line)!.id]})),impression:null}));
    const r=page.review?.outcome;
    assert.ok(r&&!("skipped" in r)&&r.keep.length===3);
    e=reloaded(e);
    afternoon(e);
  }
  return e;
}
