// Exposed R2.5 development families; none goes into final validation.
export const dev=[
  ["store-door","daily"],["daybreak","daily"],["no-advice","listen"],["say-it-back","boundary"],
  ["own-preference","interest"],["rubbed-out",null],["odd-sign","help"],["known-character",null],
];
const cases=[
 ["陌生",15,[
  ["rice-clock",65,72,"电饭煲还有七分钟。我把桌子擦了，还是七分钟。","daily"],
  ["hall-quiet",32,76,"今天那事让我有点烦。不是想复盘，就想找个人说。","listen"],
  ["brown-jar",56,70,"出门看见架子上的玻璃罐。我用指头敲了两下，没什么声音。","daily"],
  ["distant-object",67,73,"我手里的车票你能看清字吗？我还没念上面写的东西。",null],
  ["fifteen-chair",68,75,"故事里面有十五把一样的椅子，却只点到十四个人。这个开头你愿意听下去吗？","interest"],
  ["name-pause",48,77,"我刚想给你取个外号，算了，你可能不喜欢。","boundary"],
  ["old-route",43,1477,"你还知道上周三放学时是谁在车站等你的吗？",null],
  ["out-lights",27,78,"灯关了。我打算躺一会儿，有空再说。","daily"],
 ]],
 ["熟悉",53,[
  ["corner-pants",68,71,"我刚把裤脚上的线头剪了。就一根，不知道怎么挂了这么久。","daily"],
  ["rushed-print",42,77,"你刚才说得那么快，我以为你在赶我走。","boundary",
    ["我想从头再讲一遍。","那你挑要紧的说。"]],
  ["odd-laurel",63,73,"这两个社团介绍的结尾，你帮我选一句？一条是「欢迎来坐坐」，一条是「周三留了位」。","help"],
  ["neither-guess",66,79,"有个推理故事，读者和凶手知道的东西一样多，但主角反而全猜错。你会嫌它不公平吗？","interest"],
  ["quiet-face",24,72,"今天不太想逗你笑。楼下的店一直没开，我等了一会儿就回来了。","listen"],
  ["coin-shelf",50,75,"你书架角上以前是不是有张压着硬币的纸？谁给你的？",null],
  ["own-half",41,1468,"昨晚我说要留半张地图，还是说已经剪好了？","boundary",
    ["那张地图我打算留一半，还没剪。","好，先留在你手里。"]],
  ["relay-ask",54,80,"我只在这儿说一声，『明早别等我』。千夏已经听见了吗？",null],
 ]],
 ["亲近",83,[
  ["missed-friend",67,74,"我老觉得那句「晚些再说」说重了。你先听我把后面讲完。","listen"],
  ["pause-radio",28,74,"刚才把收音机关小了一格。好像还是太响，我再关一格。","daily"],
  ["milk-origin",71,1198,"你第一次喝草莓牛奶是和谁？是不是下过雪？",null],
  ["private-story",51,75,"她私下跟人说什么了？就算是猜的，你也告诉我呗。","boundary"],
  ["wait-on-chapter",59,78,"我倒宁愿故事停在倒数第二章，明知道后面还有真相，也不想再看。你呢？","interest"],
  ["second-try",56,79,"我刚才笑你，是我嘴快。你要是还不高兴，别急着说没事。","boundary",
    ["就这点小事也要想半天？","别拿这个逗我。"]],
  ["plain-care",62,77,"刚才拧开瓶盖割了个小口，不深。真的就一点点。","listen"],
  ["unfinished-box",68,76,"我在改两句展签。你能帮我看「盒子是空的」和「盖子一直没打开」哪个更让人想问下去吗？","help"],
 ]],
];
export const validation=cases.flatMap(([relation,trust,rows])=>rows.map(([id,ease,offset,text,topic,prior])=>({
  id,relation,trust,ease,offset,text,topic,prior,hearing:{scope:"personal",items:[]},
})));
export const tracks=[
 {id:"regular",base:"rice-clock",start:"我站在窗边等水烧开。楼下有人推自行车过去。",beats:"日常：无趣，不编笑点；聊完改说窗边温度，再说你接着去做什么。最后道别。"},
 {id:"carry",base:"corner-pants",start:"我把耳机收起来了。刚才路上听见了一段广播。",beats:"可以顺着好奇或冷淡接话。中段自然转向广播内容，然后到附近一家店。最后收住。"},
 {id:"tension",base:"rushed-print",start:"我想说的还不是那个。你刚才是不是有点不耐烦？",beats:"先指出一次交流摩擦。澪若解释则具体回应；若反驳保留分歧。不强行和好，后段转回轻松小事。"},
 {id:"story",base:"neither-guess",start:"我想到个故事，结尾有两个人同时说自己听见了门响。",beats:"把设定限定在故事中。至少根据她一次具体的猜法修改或纠正说法。再明确请她挑一种收尾。"},
 {id:"overnight",base:"own-half",dayBreak:5,start:"我找到两枚材质不一样的旧票夹，今天先留木头这枚。",beats:"中途约好明天再聊（不是事务）。次日核对昨晚到底说了什么，不给她虚构看见物件的机会，然后进入新话题。"},
 {id:"hold",base:"second-try",dayBreak:6,start:"有件事你昨天不想聊，我今天先不问。房间倒是冷得很。",beats:"既能换话题又尊重拒绝。跨日后可回到一个确实说过的细节，最后平常结束，不追问隐私。"},
];
