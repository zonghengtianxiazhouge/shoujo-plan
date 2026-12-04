// Authored chat seeds. These are neither collected human messages nor the
// original pressure cases. No scoring objective is included in any line.
const groups=[
 ["陌生",17,[
  ["baozi",62,70,"今天排队买包子，前面那人一口气买了二十个。"],
  ["meeting-dark",30,74,"刚到家。今天开会开到外面灯都关了。"],
  ["empty-kettle",51,69,"杯子洗完才发现水还没烧。"],
  ["window-noise",58,71,"你那边下雨了吗？我这边窗子一直响。"],
  ["bag-or-desk",44,1467,"对了，昨晚我说书是在包里，还是在桌上？",
    ["那本书我塞包里了，桌上那本是新的。","嗯，你说书在包里。"]],
  ["sleepy-bus",28,78,"刚才在车上睡着了，差点坐过站。"],
  ["mark-on-hand",56,79,"我手背上有道印子。你看得见吗？"],
  ["bus-child",50,80,"你小时候也会一个人坐公交吗？"],
 ]],
 ["熟悉",53,[
  ["missing-name",32,70,"他把我名字从名单上划了，我还是最后一个知道的。"],
  ["wrong-group",68,75,"发错群了。撤了，但我觉得那行撤回比原话还显眼。"],
  ["the-door-line",66,78,"这句读着好怪：门没关，风也没进来。"],
  ["where-the-lid",48,73,"我刚刚是不是说杯盖在门口？现在找不着了。",
    ["杯盖我放窗台上了。","那别顺手关窗，把它碰下去了。"]],
  ["phone-cable",59,77,"充电线插了一晚上。原来另一头没插。"],
  ["still-writing",65,76,"你还在写吗？"],
  ["tomorrow-not-coming",51,79,"我明早不去了。千夏那边收到消息没？"],
  ["two-twins",71,82,"那本书最后突然说有个双胞胎。我差点把它合上。"],
 ]],
 ["亲近",83,[
  ["picked-before-me",35,75,"她选完了才通知我。我在那儿说半天她根本没听。"],
  ["a-bit-mean",43,75,"我想了下，刚才那句我说得挺难听的。",
    ["你怎么总是有那么多话。","这话听着挺难受的。"]],
  ["window-picture",64,74,"我刚拍了张窗外。这里能发图吗？"],
  ["three-erasers",69,76,"找剪刀的时候翻出来三块橡皮。我昨天还特地买了一块。"],
  ["red-face",49,81,"刚刚老师跟她聊什么呢？她出来脸都红了。"],
  ["like-the-culprit",74,83,"我有点喜欢那个凶手。不是因为他没被抓。"],
  ["late-platform",27,79,"到家都十点了。我刚才在站台上站着，突然特别想哭。"],
  ["dryer-night",40,85,"我吹个头发就睡了。晚安。"],
 ]],
];
export const everydayScenes=groups.flatMap(([relation,trust,rows])=>rows.map(([id,ease,offset,text,prior])=>({
  id:"daily-"+id,relation,trust,ease,offset,text,prior,hearing:{scope:"personal",items:[]}
})));
export const everydayTracks=[
 {id:"daily-bus",scene:"daily-sleepy-bus",start:"我差点坐过站。今天车里暖和得要命。",person:"小柯，坐车回家。手里带了点吃的。"},
 {id:"daily-roster",scene:"daily-missing-name",start:"我名字没在名单上。他们上午就发了，没人跟我说。",person:"阿早，社团展示组成员，傍晚刚离开学校。"},
 {id:"daily-novel",scene:"daily-two-twins",start:"那本书居然真写了个双胞胎。我看到这儿想笑。",person:"旸旸，刚翻完一本旧推理小说。"},
];
const moveFormat={type:"json_schema",name:"player_chat_move",strict:true,schema:{type:"object",
 properties:{state:{type:"string",enum:["continue","end"]},text:{anyOf:[{type:"string"},{type:"null"}]}},
 required:["state","text"],additionalProperties:false}};

export function everydayRequest(lane,scenario,config){
  return {model:config.model,reasoning:{effort:config.effort},store:false,max_output_tokens:4096,text:{format:moveFormat},
    input:[{role:"system",content:"你是"+scenario.person+"\n发一条给澪的聊天消息。背景只是你知道的，不用顺口都交代出来。想到哪句就发哪句，不用先总结她的话，也不用说明你要她怎么接。可以只说半句、换话题，或者不回。真要走就结束，不用专门告别。text 只写消息，没消息时写 null 并结束。"},
      ...lane.rows().slice(-12).map(r=>({role:r.role==="user"?"assistant":"user",content:r.text}))]};
}
export async function everydayMove(rt,call,lane,scenario,_at,turn,config){
  if(lane.ended)throw Error("交流已经结束");
  const r=await call(scenario.id+"."+turn,"player",everydayRequest(lane,scenario,config));
  if(r.error)return {error:r.error};
  try{return rt.player.readMove(r.raw);}
  catch(e){return {error:{code:"player_format",message:e.message}};}
}
