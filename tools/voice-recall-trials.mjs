// Fixed matched cases. References below are the expected retrieval targets,
// never supplied with the query. Same prior tape for every model and control.
import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { voiceView } from "../src/interaction/voice-book.ts";
import { packet } from "../src/interaction/work.ts";
import { flashSettings,fitRequest } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { afternoon,night,recalledTown,recollections,otherRecollections,reloaded } from "../tests/fixtures/voice-reviews.ts";
import { settle } from "./voice-chapter-journey.mjs";

const cases=[
  ["direct","dog","我小时候养的那只小狗叫什么来着？",[0]],
  ["direct","scarf","我跟你说过我外婆织的那条围巾没？",[3]],
  ["direct","stone","我把海边捡的那个放哪儿了来着？",[4]],
  ["indirect","ending","我都忍到倒数第二章了，现在总能翻到最后一页了吧？",[1]],
  ["indirect","bike","你还记得那个一听自行车叮铃铃就撒腿往前冲的小家伙吗？",[0]],
  ["indirect","stage","这回站到台上，手心倒是干的。",[2]],
  ["indirect","wool","那个绕在脖子上左右怎么都对不齐的，你还记得是谁做的吗？",[3]],
  ["indirect","soup","今天吃得特别小心，白衬衫算是保住了。",[5]],
  ["indirect","two","我那只汪汪叫的和那颗从沙滩上捡的小东西，你还记得吗？",[0,4]],
  ["context","bark","你还记得它吗？",[0],"我又在看小时候跟家里那只狗拍的照片。"],
  ["context","knit","你还记得它吗？",[3],"今天好冷，翻出了外婆给我织的东西。"],
  ["context","page","行行行，那我不看了。",[1],"咱俩那个猜凶手的约定还算数吗？"],
  ["context","look","行行行，那我不看了。",[],"刚才说看到你那边了，你是不是不自在？"],
  ["none","film","我昨天看的电影最后是谁干的来着？",[]],
  ["none","pet","我同桌家那只猫叫什么来着？",[]],
  ["none","chime","放学铃一响我就跑了。",[]],
  ["none","sea","听说海边那家店的面很好吃。",[]],
  ["none","birthday","诶我生日几号来着？",[]],
  ["none","new","先不聊那些了，今天累不累？",[]],
  ["none","her","你晚饭吃的什么？",[]],
];
// A second set changes both the candidate bank and every query.
const transfer=[
  ["direct","box","我那个鞋盒拿来装什么了来着？",[5]],
  ["direct","veggie","我同桌不碰的那个菜你还记得吗？",[3]],
  ["direct","light","你还记得我给谁留过灯吗？",[0]],
  ["indirect","road","刚学会蹬两个轮子那天，我倒没受伤，就是可怜了那几朵花。",[1]],
  ["indirect","fringe","这次理发师终于听懂了什么叫只修一点，额头保住了。",[2]],
  ["indirect","stub","现在进影院都直接扫手机了，我又少了一样能收藏的东西。",[5]],
  ["indirect","wish","数完那三个数以后，你许的是什么呀？",[4]],
  ["indirect","meal","今天轮到我帮旁边那位把盘子里的绿色圆片吃掉了。",[3]],
  ["indirect","both","给我妈留的那盏和我藏票根的那个盒子，你还记得哪个？",[0,5]],
  ["context","night","现在不用了。",[0],"她这周改成早班了，不用再摸黑回家。"],
  ["context","hair","现在不用了。",[2],"你问我出门还要不要遮一下新剪的头发？"],
  ["context","ride","后来再没出过那种事了。",[1],"我现在骑车很稳的。"],
  ["context","eyes","后来再没出过那种事了。",[],"我小时候进过一次眼科急诊。"],
  ["none","bus","我今天在车站捡到一张公交卡。",[]],
  ["none","power","你房间的灯还亮着吗？",[]],
  ["none","price","我刚买那双新鞋多少钱来着？",[]],
  ["none","sister","我姐姐生日几号？",[]],
  ["none","yourFood","你有没有什么特别不爱吃的蔬菜？",[]],
  ["none","novel","你看推理小说会先翻到最后一页吗？",[]],
  ["none","name","叫我晚风就好了。",[]]
];
// Fresh cases for checking a change, not a list of project facts or dialogue
// examples. Even the near misses draw on different people and situations.
const freshRecords=[
  ["我自己烤的第一盘饼干，硬得差点把牙磕掉。","晚风头一次烤饼干差点把牙磕掉。","speaker"],
  ["我爸早上泡茶，总要拿那只掉了把的白杯子。","晚风的爸爸一早喝茶，偏爱那只没把手的白杯子。","other"],
  ["搬走的时候我把量身高的那段旧门框带走了。","晚风搬家舍不得丢掉旧门框，上面留着长高的记号。","speaker"],
  ["咱们谁先找到北斗七星，就喊另外一个啊。","我们说好谁先认出北斗七星就叫对方。","pair"],
  ["我小时候练过两年钢琴，一到黑键就要弹错。","晚风小时候学了两年钢琴，弹到黑键就容易错。","speaker"],
  ["我这边书店门口那只猫叫老板，它总趴在收银台上。","晚风说附近书店有只叫老板的猫，喜欢占着收银台。","speaker"],
];
const fresh=[
  ["direct","music","诶，我跟你提过我钢琴学了多久没？",[4]],
  ["direct","handle","我爸那个杯子少了点什么来着？",[1]],
  ["direct","carry","还记得我搬家带走的那件怪东西吗？",[2]],
  ["indirect","teeth","这次烤箱里出来的可酥了，不用担心去看牙医了。",[0]],
  ["indirect","taller","今天又往那块木头上划了一道，比上次高了半厘米。",[2]],
  ["indirect","sky","快看天上，那个勺子，我先找着的！",[3]],
  ["indirect","pay","我去买书，收钱的那位今天赏脸让我摸了摸耳朵。",[5]],
  ["indirect","practice","这回我专挑琴上短的那排练，手指总算没打架。",[4]],
  ["indirect","pair","泡一杯我爸早上常喝的，再来两块我第一次烤的，你敢不敢？",[0,1]],
  ["context","pet","就是它。",[5],"你问那只守着柜台的毛团？"],
  ["context","tea","就是它。",[1],"你说我爸连出差都要带着的那个茶具吗？"],
  ["context","count","你说咱俩谁赢了？",[3],"我刚刚抬头，终于把那七颗连起来了。"],
  ["context","badminton","你说咱俩谁赢了？",[],"我正跟我姐在楼下打羽毛球。"],
  ["none","dentist","我同学今天去拔智齿了。",[]],
  ["none","door","你出门会把门反锁吗？",[]],
  ["none","shop","我妈单位的老板明天退休。",[]],
  ["none","moon","你知道月亮上那个坑叫什么吗？",[]],
  ["none","teacher","我数学老师姓什么呀？",[]],
  ["none","jam","我姐烤的面包抹果酱最好吃。",[]],
  ["none","resume","啊？你刚才是不是还有半句没讲完？",[]],
];
// Companion to the selection-only check. Leave wording up to the actual
// speaker. Each probe starts before any of the other questions was heard.
export async function mixedVoices(play,route){
  const start=(await recalledTown(freshRecords)).snapshot();
  for(const [id,words] of [
    ...fresh.filter(([,id])=>["pair","pay","shop"].includes(id)).map(([,id,line])=>[id,line]),
    ["whose","诶，咱俩谁小时候学过琴来着？"],
    ["yourTea","你早上也非得用同一个杯子喝茶吗？"],
    ["both","把我头回做的点心带给书店收钱的那位，你觉得它肯吃吗？"],
  ]){
    const {row}=await play(start,[id,"mixed",words],route);
    assert(row.steps.every(s=>s==="done"),"Undelivered turn: "+id);
    if(route.model!=="offline")assert.ok(row.mode==="model"&&(row.verbatim||row.silent),id);
  }
}

// Keep the same memories and the same player words. The clock alone
// changes which conversation is "yesterday". Do not label model input.
const datedRecords=[
  ["今天我在站台上捡到一只小手套，交到服务台了。","晚风今天在站台上捡到一只小手套，送去服务台了。"],
  ["今天我跟外婆一起剪了纸窗花。","晚风说，今天是跟外婆一块剪的窗花。"],
  ["我今天煮的汤里，放了好多香菇。","晚风今天自己做了汤，加了好多香菇。"],
  ["今天在站台上捡了张没写完的明信片，我也送到服务台了。","晚风今天在站台上捡到一张明信片，没写完，也交到了服务台。"],
  ["今天我跟舅舅剪了一下午的纸窗花。","今天晚风跟舅舅一起剪窗花，剪了一个下午。"],
  ["今天我煮汤，往里头搁了一整颗西红柿。","晚风今天煮汤放了一整个番茄。"],
];
async function dated(probe){
  const start=await recalledTown(datedRecords);
  for(const gap of [0,1]){
    if(gap){await night(start);afternoon(start);}
    for(const [ago,word] of [[1,"昨天"],[2,"前天"],[3,"大前天"]]){
      const offset=(2+gap-ago)*3;
      for(const [i,ask] of [
        "我说我在站台捡到的是什么来着？","我说我跟谁一块儿剪窗花了？","我说我往汤里放了什么？"
      ].entries()){
        const expected=offset>=0&&offset<6?[offset+i]:[];
        await probe({e:reloaded(start),id:"date-"+gap+"-"+ago+"-"+i,group:"date",
          words:word+ask,expected,records:datedRecords});
      }
    }
  }
}

export async function recallTrials(probe,suite){
  if(suite==="dated")return dated(probe);
  const [records,queries]=suite==="fresh"?[freshRecords,fresh]:suite==="transfer"?[otherRecollections,transfer]:[recollections,cases];
  const first=await recalledTown(records);
  for(const [group,id,words,expected,context] of queries){
    const e=reloaded(first);
    if(context){
      const session=bindMioSession(e,town);
      try{
        session.ordinary({async respond(r){
          return r.task==="express"?{text:JSON.stringify({say:"嗯？",refs:[]})}:townInteractionMock.respond(r);
        }});
        await session.say(context);
      }finally{session.close();}
    }
    await probe({e,id,group,words,expected,context,records});
  }
}
export async function hearOnly(e,words,port,records){
  const id="talk-"+e.historySize;
  await settle(e,id,port,words,true);
  const s=interactionView(e),j=s.jobs["v-"+id],turn=s.turns[id];
  assert.equal(s.jobs["u-"+id]?.status,"done",s.jobs["u-"+id]?.error??"Hearing failed");
  const input=packet(s,town.options,j,e);
  const request=fitRequest({defaults:{...flashSettings,inputBudget:64000}},input);
  const {life,chapter}=voiceView(town.options.voiceBook,s,turn,j.created).prompt;
  const picked=life?.personal?.echoes.map(m=>records.findIndex(([,text])=>text===m.text))??[];
  // Grade the memories actually admitted into the expression request, not
  // a raw key printed by the helper. A scoped scene can still suppress it.
  const visible=JSON.parse(request.prompt).privateThoughts?.remembered??[];
  const actual=picked.filter(i=>visible.some(m=>m.includes(records[i][1])));
  reloaded(e);
  return {actual,other:life?.recall.map(m=>m.kind),scope:turn.receipt.scope,
    association:turn.receipt.association,chapter:chapter?.phase,path:chapter?.path,scene:turn.receipt.scene};
}
