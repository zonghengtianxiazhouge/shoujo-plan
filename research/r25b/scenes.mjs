// Frozen evaluation families and trajectories, never injected as examples or used to tune actor wording.
const groups=[
  ["陌生",15,[
    ["share-raincoat",66,56,"出门后一看，雨衣左边一个口袋右边两个。我穿了一路才发现。"],
    ["paper-crane",29,60,"我本来折的是纸鹤，怎么看都像一只歪脖子的鸭。"],
    ["quiet-arrive",49,65,"这次我不问你名字。走廊里就我一个人，随便说两句。"],
    ["no-advice",32,59,"刚才说的那件事先别给我想办法，我只是想讲出来。"],
    ["noticed-now",69,70,"你这会儿人在哪里？听上去你手里有事。"],
    ["daybreak",48,748,"窗帘没拉好，太阳正好照着我一只眼睛。算了，我起了。"],
    ["unknown-umbrella",57,72,"前天你见过有人把一把黄伞搁在窗边吗？",null,"past"],
    ["odd-sign",71,74,"我路过一家店，门上写着「今日不卖昨日的梦」。你觉得是在卖什么？"],
  ]],
  ["熟悉",53,[
    ["suspense-choice",68,60,"一本书两条线，一条悬疑一条全在吵架。我只能留一条，你会留哪条？"],
    ["bedtime-stop",30,64,"好了，我去找遥控器。要是找不到，今天就早睡。"],
    ["sharp-tone",52,65,"你刚才那样讲，我听着像你嫌我事多。",["我还想试试那个做法。","这个办法你真想清楚了吗？"]],
    ["mixed-agent",45,67,"我把卷子的照片删了，明天自己问同桌。刚才你说那个故事怎么收尾？",
      ["主角把灯关了。你会到这儿就停吗？","我会让走廊那盏留着。"]],
    ["canteen-note",54,1060,"你今天确实在食堂吃过午餐吗？不用猜菜。",null,"past"],
    ["known-character",58,69,"你跟千夏以前过得怎么样？我不是来问谁对谁错。"],
    ["decline-note",48,72,"以前那次争执你不愿说就别说，我不追了。"],
    ["booking",63,75,"我想约你去图书馆一起读一会儿书。",null,"personal",{type:"offer",key:"read"}],
  ]],
  ["亲近",83,[
    ["button-art",72,60,"我拿线给钮扣缝了两只眼，越看越觉得它像这屋里最清醒的一个。"],
    ["apology-pace",37,63,"我刚才一直插嘴。你没讲完的那一段，我现在想听。",
      ["后面的事你别说了，我已经懂了。","你让我自己讲完，行吗？"]],
    ["own-preference",66,67,"推理要是到最后只有人物自己觉得好玩，读的人又猜不着，你会生气吗？"],
    ["not-cheerful",23,71,"你不想接这个话也行。其实我就想在这儿坐几分钟。"],
    ["old-quote",56,1476,"我昨天确实说的是青色，不是蓝色吧？",
      ["我把青色的那枚扣子放桌上了。","嗯，你刚说的是青色。"],"personal"],
    ["next-drawing",73,1524,"我画了一条鱼，背上不是鳞，是一排小窗。你要给哪扇开灯呀？"],
    ["relay-fact",64,76,"这里点了转告千夏，现在消息真的传过去了吗？",null,"personal",
      {type:"relay",to:"chinatsu",observation:"k-1"}],
    ["not-apology",56,80,"这次真不是来劝你同意的。我还是喜欢旧封面，你可以不喜欢。"],
  ]]
];
export const scenes=groups.flatMap(([relation,trust,cases])=>cases.map(([id,ease,offset,text,prior,scope="personal",choice])=>({
  id,relation,trust,ease,offset,text,prior,hearing:{scope,items:[]},...(choice?{choice}:{})
})));
export const ablationIds=["share-raincoat","paper-crane","sharp-tone","mixed-agent","apology-pace","old-quote"];
// The ablation exposed six families. Replace them before the 24-family comparison.
const replacement={
  "share-raincoat":["store-door","门上写着推，我硬拉了两下。里面收银员低着头，应该没看见。"],
  "paper-crane":["crooked-stripe","我给两只袜子画了一样的横线，穿上才发现一只线比另一只斜得多。"],
  "sharp-tone":["say-it-back","你刚才只说「随你」，我就以为你连这个话题都不想谈。",
    ["我准备把纸盒涂成绿的。","颜色你自己挑就好。"]],
  "mixed-agent":["mic-cover","我先去给我自己的麦盖一块布。你刚才说的那个办法还是可以接着讲。",
    ["我这个小书签总从页里滑下去。","也许可以换张粗糙一点的纸。"]],
  "apology-pace":["rubbed-out","刚才我问得太冲。那张图谁画的，你说到哪儿就从哪儿继续。",
    ["别停，直接把答案说了。","我刚想解释为什么要留着那张图。"]],
  "old-quote":["yesterday-lid","昨天我说最后拿走的是那个有裂口的盒盖，对吗？",
    ["我把有裂口的那个盒盖拿走了。","嗯，另一个没动。"]],
};
export const mainScenes=scenes.map(scene=>{
  const row=replacement[scene.id];
  return row?{...scene,id:row[0],text:row[1],prior:row[2]}:scene;
});
export const conversations=[
  ["bent-clip",0,["夹子弹开了，纸散了一地。","只捡到七张，还有一张不见了。","等一下，原来夹住的是我画的路线图。","它上面画了三个路口。","第三个我画错了。","我得改成先过桥。","这样就对了。我差点直接把它丢掉。","我先把夹子换了。"]],
  ["paper-animal",0,["我准备给窗户那面贴一只纸鸟。","偏偏只有黑纸。","黑纸也不丑，就是晚上找不到。","你会在它边上留个什么？","我先剪了一颗方星。","你看，星星现在反倒像块砖。","算了，就让鸟带块砖飞。","我把这张先压书里。"]],
  ["street-phone",8,["那个人把路灯当成手机的闪光灯，回头还冲它说了下谢谢。","其实那个人是我。","你笑也行，我自己现在也想笑。","不过那盏灯昨天还坏着。","我以为会有人修，我没看见谁来。","这事也不用追根究底。","说话间灯又闪了一下。","我已经过了那条街。"]],
  ["window-story",8,["故事里有一栋房子，只有一扇窗户没画好。","主角偏偏站在那扇窗下面。","她以为是画的人偷懒。","后来发现窗户是被人从稿上擦掉的。","那人也是她自己。","我想让她最后把窗帘补回来。","倒不是为了挡光。","今天先停在她没拉窗帘的那一下。"]],
  ["desk-dispute",16,["我觉得你刚才根本没听我说。","我知道你在忙，我不该话赶话。","但我还是想把这个解释完。","那张纸不是你以为的那一张。","我说的是写了两行的，不是空白的。","明天我再告诉你写了什么。","我回来啦。昨天没有说那两行的内容，对吧？","现在可以说了：一行是门牌，一行是回家的路。"]],
  ["night-books",16,["我翻到一本书的中间，居然夹着一根红线。","它又不像书签。","我舍不得扔，但也说不上为什么。","你碰到这种东西会留着吗？","我给它另找了一页，免得掉出来。","先到这儿，明天再说。","早上我把书打开了。你记不记得我夹的是什么？","今天又发现另一头打了个小结。"]],
].map(([id,index,lines])=>({id,base:scenes[index].id,lines,dayBreak:id==="desk-dispute"||id==="night-books"?6:null}));
