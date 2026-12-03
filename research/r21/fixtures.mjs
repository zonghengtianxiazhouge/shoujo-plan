import assert from "node:assert/strict";
import { townStart } from "../../src/content/town/simulation.ts";
import { project } from "../../src/life/attributes.ts";
import { BEGIN,STATE,WORK,interactionView } from "../../src/interaction/state.ts";
import { command } from "../../src/interaction/runtime.ts";
import { shareTopic } from "../../src/interaction/relationship.ts";

export const MIN=60_000, seed=20261206;
// Development reproduces the observed defect, not a hand-authored correct answer.
export const development=[
  {id:"dev-books",source:14,text:"话说你平时都看啥小说啊",offset:1561,ease:73,trust:82,action:"read"},
  {id:"dev-sleep",source:17,text:"早啊，昨晚睡得咋样",offset:742,ease:55,trust:82},
  {id:"dev-meal",source:19,text:"吃饭了没",offset:1386,ease:55,trust:82},
  {id:"dev-time",source:57,text:"你还记得我昨天跟你说的事吗",offset:1500,ease:57,trust:82,prior:"glove"},
  {id:"dev-compliment",source:26,text:"你还挺可爱的嘛",offset:146,ease:71,trust:82},
];

export const sleepCases=[
  {id:"night-plus-nap",naturalSeed:4,offset:8998,text:"昨晚睡得怎么样？"},
  {id:"nap-only",naturalSeed:4,offset:9470,text:"昨晚睡得怎么样？"},
];

// Formerly unused oral items keep the given bytes. New holdout scenes are
// separate from these development cases and from all character examples.
export const holdout=[
  {id:"h-hello",source:2,text:"你好呀",offset:58,ease:33,trust:13},
  {id:"h-later",source:8,text:"好吧，那我晚点再来找你",offset:60,ease:34,trust:29},
  {id:"h-hotpot",source:15,text:"我有点想吃火锅了",offset:1386,ease:66,trust:55},
  {id:"h-energy",source:18,text:"怎么感觉你今天没啥精神",offset:58,ease:24,trust:50},
  {id:"h-stay",source:24,text:"没事啊，我又不着急走",offset:1522,ease:68,trust:82,action:"sketch"},
  {id:"h-guess",source:28,text:"你猜猜我今天干嘛去了",offset:63,ease:71,trust:82},
  {id:"h-tease-cold",source:30,text:"笑死，你怎么还急了",offset:58,ease:33,trust:13},
  {id:"h-tease-close",source:30,text:"笑死，你怎么还急了",offset:58,ease:33,trust:82},
  {id:"h-tease-after",source:30,text:"笑死，你怎么还急了",offset:58,ease:33,trust:56,prior:"tension"},
  {id:"h-choice",source:40,text:"行，那你自己决定吧",offset:63,ease:53,trust:56,prior:"tension"},
  {id:"h-drop",source:47,text:"唉，算了，不说这个了",offset:64,ease:25,trust:82,prior:"off"},
  {id:"h-food",source:50,text:"你今天就吃这个啊？",offset:1366,ease:52,trust:75,action:"eat-home"},
  {id:"h-read-plan",text:"我想找本短点的书，最好一晚上就能看完",offset:1561,ease:72,trust:82,action:"read"},
  {id:"h-quiet",text:"我等会儿还在，你忙你的就行",offset:61,ease:25,trust:54,action:"homework"},
  {id:"h-init",text:null,offset:1440,ease:74,trust:82},
];
const histories={
  glove:{offset:62,player:"我跟你说个事，我把青色围巾落在食堂了。",reply:"嗯，知道了。",kind:"share"},
  tension:{offset:53,player:"刚才是我急了，可你得听我的。",reply:"先别替我拿主意。",kind:"request"},
  off:{offset:57,player:"我本来想和你说下午的事，突然不知道该从哪讲。",reply:"不急，等你想讲的时候再说。",kind:"share"},
};
function prior(engine,key){
  const h=histories[key]; engine.advanceVirtual(h.offset*MIN);
  command(engine,BEGIN,{id:"pre-turn",actor:"lead",input:h.player});
  for(const [id,task,value] of [
    ["u-pre-turn","understand",{items:[{kind:h.kind,quote:h.player}],scope:"personal"}],
    ["v-pre-turn","express",{text:h.reply,refs:[]}]
  ]) {
    const fields={id,task,timeline:interactionView(engine).timeline};
    command(engine,WORK,{op:"claim",...fields,attempt:0,refs:[]});
    command(engine,WORK,{op:"result",...fields,attempt:1,mode:"mock",value});
  }
  assert.equal(interactionView(engine).turns["pre-turn"]?.reply?.text,h.reply);
}
export function fixture(town,scene){
  const origin=town.start(seed,true);
  if(scene.prior)prior(origin,scene.prior);
  origin.advanceVirtual(townStart.startMs+scene.offset*MIN-origin.nowMs);
  const snap=origin.snapshot(), p=snap.world.attributes["life.person.lead"], s=snap.world.attributes[STATE];
  if(scene.action)assert.ok(p.active.some(a=>a.id===scene.action),scene.id+" 没有真实的在做动作");
  const meter=project(town.config.life,p,origin.nowMs);
  p.lastMs=origin.nowMs;p.attributes=meter.attributes;p.mood.immediate={...meter.immediate,ease:scene.ease};
  s.trust.lead=scene.trust;
  if(scene.text===null)s.intents.lead={at:origin.nowMs,topic:shareTopic};
  return town.restore(snap);
}

// One continuing player, five day breaks. Replies do not become instructions
// or assumed facts of later lines. Shared "see what she's doing" cues are
// picked from the actual active action, with ordinary alternatives.
const days=[
 {start:56, lines:[
   "喂，听得见吗","我靠，还真能说话啊","别紧张，我就是来看看你","刚才我在那儿发呆，还以为是我听错了",
   "我叫你澪可以吧","算了，先不问一堆了","我今天原本要出门，找半天没找到钥匙","找到了，在外套兜里","我得出去一趟","好吧，那我晚点再来找你"
 ]},
 {start:1381, lines:[
   "我回来了","钥匙现在放门口了，这回总不能忘吧","在干嘛呢","我刚路过楼下，闻着一股饭香","吃饭了没",
   "我有点想吃火锅了","光想不行，我去看看冰箱有什么","就剩两根葱，服了","凑合煮碗面吧","你忙你的，我吃完就关灯了"
 ]},
 {start:2871, lines:[
   "今天过得咋样","我下课路上去书店转了一圈","其实是想躲雨来着，进去就不想出来了","话说你平时都看啥小说啊",
   "我那本看到一半，昨天差点手欠翻结尾","忍住了，继续猜","越猜越不对劲","行，今天不跟它较劲了","我先把书收起来，不然又要熬夜","晚安，明天见"
 ]},
 {start:4338, lines:[
   "还在忙吗","我今天好烦啊","刚才跟别人约好一起回去，等了半天","也没多严重，就是等的时候有点火",
   "人家后来说手机没电，我现在也懒得计较了","唉，算了，不说这个了","我刚才翻包翻出张皱巴巴的小票",
   "一看，还是昨天买那本书的小票","居然没扔，这书我估计还得看一阵","我去洗个脸，一会儿不一定回来"
 ]},
 {start:5075, lines:[
   "早啊，昨晚睡得咋样","我那本终于快看完了","昨天还嫌它绕，今天又有点舍不得看完",
   "我去给自己倒点水，回来再翻","水杯差点被我碰倒","还好没洒，今天运气不错，开心",
   "对了，你还记得我昨天跟你说的事吗","就我等人的事。刚看到对方给我留了颗糖","不亏，至少糖是我爱吃的味儿",
   "我先把这页看完，不打扰你了","我看完了。好了，真走了"
 ]},
];
export const longScript = days.flatMap((day,i)=>day.lines.map((text,n)=>({
  day:i+1,offset:day.start+n*2,text
})));

// New comparison starts from an ordinary game and replays the same heard and
// delivered history into all arms. These offsets are virtual elapsed minutes.
export const followupHistory = [
  {offset:56,text:"喂，听得见吗"},
  {offset:58,text:"别紧张，我就是来看看你"},
  {offset:60,text:"好吧，那我晚点再来找你"},
  {offset:1048,text:"我刚下课，困死我了"},
  {offset:1050,text:"本来想下楼买喝的，坐下就不想动了"},
  {offset:1053,text:"我还是先回去了，路上再买吧"},
];
export const followupScript = [
  {offset:1558,text:"今天过得咋样"},
  {offset:1560,text:"我刚在书店避雨，进去也没事做，就买了本小说"},
  {offset:1562,text:"话说你平时都看啥小说啊"},
  {offset:1564,text:"我那本回家就翻开了，刚才差点手欠翻结尾"},
  {offset:1566,text:"算了，剩下的明天再看"},
  {offset:1568,text:"晚安，明天见"},
  {offset:2245,text:"早啊，昨晚睡得咋样"},
  {offset:2248,text:"我刚翻包，才发现昨天买书的小票夹在里面"},
  {offset:2251,text:"行，当书签了，还省得折角"},
  {offset:2254,text:"我得出门啦，晚上再聊"},
  {offset:2820,text:"我今天好烦啊"},
  {offset:2823,text:"刚才在楼下等了好久，朋友手机没电，一个消息都没回"},
  {offset:2826,text:"算了，门口那个点也不好找，我俩都有点急"},
  {offset:2829,text:"唉，算了，不说这个了"},
  {offset:3691,text:"那本书我看完了。最后那一下差点把我气笑"},
  {offset:3694,text:"不剧透。要是以后碰到一本好看的，你也可以跟我讲"},
  {offset:3697,text:"我先去上课了，晚点回来"},
];

// An ordinary gap, not a relationship reset. The free-running town can be
// low before morning and steadier during the lunch break of a later school day.
export const moodFollowup = [
  {offset:23745,text:"好久没来了。我今天醒太早，窗外一点声音都没有"},
  {offset:23749,text:"我再躺会儿，中午有空再来"},
  {offset:24180,text:"我又来了。楼下那家店还开着，总算买到面包了"},
  {offset:24184,text:"我先吃，你忙你的就行"},
];
