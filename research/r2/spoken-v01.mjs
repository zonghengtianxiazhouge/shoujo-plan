import assert from "node:assert/strict";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../../src/interaction/state.ts";
import { townStart } from "../../src/content/town/simulation.ts";
import { project } from "../../src/life/attributes.ts";
import { knownBy } from "../../src/story/ledger.ts";
import { storyView } from "../../src/story/runtime.ts";

// Held-out player strings. None of these live in content or the example corpus.
export const groups = [
  {name:"初次接触",inputs:[
    "喂，听得见吗","你好呀","你能听见我说话？","我靠，还真能说话啊","别紧张，我就是来看看你","你叫澪是吧","我是神明哦","好吧，那我晚点再来找你",
  ]},
  {name:"普通日常闲聊",inputs:[
    "在干嘛呢","今天过得咋样","我刚下课，困死我了","好无聊啊","我操，今天睡到下午才起来","话说你平时都看啥小说啊","我有点想吃火锅了","晚安，明天见",
  ]},
  {name:"关心与日常陪伴",inputs:[
    "早啊，昨晚睡得咋样","怎么感觉你今天没啥精神","吃饭了没","今天学校有啥好玩的事情吗","有点想你了，过来看看","你一个人在家会不会觉得无聊啊","今天累的话就早点睡呗","没事啊，我又不着急走",
  ]},
  {name:"玩梗、调侃与亲近交流",inputs:[
    "哈哈哈哈哈你好笨","你还挺可爱的嘛","你怎么这么聪明，坏了，显得我很蠢","你猜猜我今天干嘛去了","我觉得我的数学水平肯定比你好","笑死，你怎么还急了","你这家伙有时候还挺腹黑的","不愧是你啊",
  ]},
  {name:"意见冲突与个人边界",inputs:[
    "听我的，今晚别写作业了","买呗，钱花完了再说","不就是个考试吗，有啥好烦的","你咋这么犟呢","我觉得你就应该直接去找老师","这有什么不能告诉我的","好吧好吧，当我没说","行，那你自己决定吧",
  ]},
  {name:"玩家主动分享自己的情绪",inputs:[
    "我今天好烦啊","艹，刚才跟别人吵了一架","我感觉我今天干了件特别蠢的事","明天又要上课，不想去啊啊啊","今天运气不错，开心","我啥也不想干，就想躺着","唉，算了，不说这个了","我这几天可能没啥时间来找你了",
  ]},
  {name:"结合实际游戏状态的交流",inputs:[
    "怎么还在写作业啊","你今天就吃这个啊？","看啥呢，这么认真","外面下雨了诶","画的啥呀，给我看看呗","今天没跟同学一起吃饭吗","想买那本书就买呗","你怎么又这么晚才睡",
  ]},
  {name:"真实语境中的记忆与认知",inputs:[
    "你还记得我昨天跟你说的事吗","你之前不是说想买本书来着吗","话说你生日是几号啊，我忘了","你昨天不是去图书馆了吗","我记得你跟我说过你挺喜欢猫的啊","你跟千夏以前关系挺好的吗","千夏有没有跟你说过这事","咱俩第一次聊天的时候你还记得吗",
  ]},
];

// Choose the cohort and game positions before collecting model outputs.
// Times are minutes from the real town starting point, not invented activity.
const cohort = {
  1:{offsetMinutes:58,ease:31},4:{offsetMinutes:58,ease:31},7:{offsetMinutes:58,ease:31},
  9:{offsetMinutes:63,ease:55},13:{offsetMinutes:140,ease:61},14:{offsetMinutes:1561,ease:73},
  17:{offsetMinutes:742,ease:55,completed:"sleep"},
  19:{offsetMinutes:1386,ease:55,completed:"eat-home"},
  21:{offsetMinutes:1435,ease:34},
  25:{offsetMinutes:146,ease:71},26:{offsetMinutes:146,ease:71},29:{offsetMinutes:60,ease:65},
  33:{offsetMinutes:60,ease:41,action:"homework"},34:{offsetMinutes:1437,ease:46,goal:"save-book"},
  38:{offsetMinutes:55,ease:45,history:"privacy"},
  41:{offsetMinutes:60,ease:38},42:{offsetMinutes:146,ease:49},45:{offsetMinutes:1437,ease:68},
  49:{offsetMinutes:60,ease:48,action:"homework"},
  51:{offsetMinutes:1561,ease:70,action:"read"},
  53:{offsetMinutes:146,ease:67,action:"sketch"},
  57:{offsetMinutes:1500,ease:57,history:"yesterday"},
  61:{offsetMinutes:60,ease:56},
  62:{offsetMinutes:60,ease:53,known:"old-friend-days",seed:20261212},
};
export const spokenScenes = Object.entries(cohort).map(([number,setup])=>{
  const n=Number(number), i=Math.floor((n-1)/8), category=groups[i].name;
  return {id:`s${number.padStart(2,"0")}`,number:n,category,title:`第 ${n} 条`,lines:[groups[i].inputs[(n-1)%8]],
    relation:n<=8?"戒备":"熟悉",emotion:setup.ease<30?"低落":setup.ease>=68?"轻松":"平静",...setup};
});

const MINUTE=60_000;
const beforeRecords={
  privacy:{offset:48,input:"你愿意说说你家里什么样吗",reply:"这个我不想说。"},
  yesterday:{offset:62,input:"我跟你说个事，我把青色围巾落在食堂了。",reply:"嗯，知道了。"},
};

function putHistory(e,kind) {
  const historical=beforeRecords[kind];
  e.advanceVirtual(historical.offset*MINUTE);
  command(e,BEGIN,{id:"fixture-prior",actor:"lead",input:historical.input});
  const s=interactionView(e);
  const hearing={id:"u-fixture-prior",task:"understand",timeline:s.timeline};
  const speaking={id:"v-fixture-prior",task:"express",timeline:s.timeline};
  command(e,WORK,{op:"claim",...hearing,attempt:0,refs:[]});
  command(e,WORK,{op:"result",...hearing,attempt:1,mode:"mock",
    value:{items:[{kind:kind==="privacy"?"ask":"share",quote:historical.input}],scope:"personal"}});
  command(e,WORK,{op:"claim",...speaking,attempt:0,refs:[]});
  command(e,WORK,{op:"result",...speaking,attempt:1,mode:"mock",value:{text:historical.reply,refs:[]}});
  assert.equal(interactionView(e).turns["fixture-prior"].reply?.text,historical.reply);
}

export function spokenFixture(town,scene,seed) {
  assert.equal(town.options.appraisalRules,experimentalAppraisal);
  const e=town.start(seed,"aoniwa");
  if(scene.history) putHistory(e,scene.history);
  e.advanceVirtual(townStart.startMs+scene.offsetMinutes*MINUTE-e.nowMs);
  const snapshot=e.snapshot(), p=snapshot.world.attributes["life.person.lead"], s=snapshot.world.attributes[STATE];
  // Condition only present affect and interlocutor's trust, never an action,
  // story fact, resource, available memory, recall roll, or completed past.
  const now=project(town.config.life,p,e.nowMs);
  p.lastMs=e.nowMs; p.attributes=now.attributes;
  p.mood.immediate={...now.immediate,ease:scene.ease};
  s.trust.lead=scene.relation==="熟悉" ? 82 : 13;
  if(scene.number<=8) assert.deepEqual(Object.keys(s.turns),[]);
  const factual={};
  if(scene.action || scene.completed) {
    const action=scene.action??scene.completed, phase=scene.action?"start":"complete";
    const event=e.historyBetween(townStart.startMs,e.nowMs,new Set(["life.action"]))
      .filter(x=>x.payload.actor==="lead"&&x.payload.action===action&&x.payload.phase===phase).at(-1);
    assert.ok(event,`${scene.id} 不存在指定的真实活动记录`);
    if(scene.action) assert.ok(p.active.some(a=>a.id===action&&a.start===event.atMs),`${scene.id} 活动已结束`);
    factual.action={event:action,phase,at:event.atMs,place:event.payload.place};
  }
  const story=storyView(e);
  if(scene.goal) {
    const goal=story.active[scene.goal];
    assert.ok(goal && ["active","pending"].includes(goal.status) && !p.resources.novel);
    factual.goal={id:scene.goal,status:goal.status};
  }
  if(scene.known) {
    const k=knownBy(story,"lead",e.nowMs).find(x=>x.tag===scene.known);
    const m=s.memories.lead.find(m=>m.source==="claim"&&m.original===k?.id);
    assert.ok(k && m); factual.known={id:k.id,ref:m.ref,tag:k.tag,at:k.learnedAt,channel:k.channel};
  }
  if(scene.history) {
    const t=s.turns["fixture-prior"];
    const m=s.memories.lead.find(m=>m.source==="heard"&&m.original===t.id);
    assert.ok(m && (scene.history!=="yesterday" ||
      Math.floor(m.at/86_400_000)===Math.floor(e.nowMs/86_400_000)-1));
    factual.history={at:t.at,player:t.input,reply:t.reply.text,ref:m.ref,source:"独立预置来话，已由原接口实际送达"};
  }
  if(scene.number===61) {
    assert.ok(!s.memories.lead.some(m=>m.text.includes("喜欢猫")));
    factual.negative="没有玩家曾听她说喜欢猫的记录；没有把该偏好加进角色。";
  }
  return {engine:town.restore(snapshot),factual};
}
