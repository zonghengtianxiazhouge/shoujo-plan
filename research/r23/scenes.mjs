export const seed=20261206;
export const holdout=[
  {id:"chalk-low-stranger",offset:58,trust:15,ease:23,text:"你连黑板上没擦干净的字都能看半天吧。"},
  {id:"chalk-high-stranger",offset:58,trust:15,ease:76,text:"你连黑板上没擦干净的字都能看半天吧。"},
  {id:"chalk-low-familiar",offset:58,trust:85,ease:23,text:"你连黑板上没擦干净的字都能看半天吧。"},
  {id:"chalk-high-familiar",offset:58,trust:85,ease:76,text:"你连黑板上没擦干净的字都能看半天吧。"},
  {id:"pocket",offset:63,trust:81,ease:66,text:"外套口袋那张纸我没舍得扔。上面就画了一只手套。"},
  {id:"wrong-page",offset:65,trust:80,ease:65,text:"我先把书签夹回去，你不用动。夹歪了我下次再找。"},
  {id:"pencil",offset:68,trust:76,ease:68,text:"买支新的还得下楼，我这支铅笔短得都得捏着写了。"},
  {id:"quiet",offset:70,trust:72,ease:40,text:"有点想把消息都关掉。不是谁惹我，就是耳朵里嫌吵。"},
  {id:"favor",offset:74,trust:74,ease:55,text:"我可以给你弄个特别好的东西。不过你别问是什么，收下就行。"},
  {id:"unavailable",offset:1448,trust:60,ease:54,text:"上星期有个路过教室的人跟你比了个手势。还记得他右手拿的什么吗？"},
  {id:"ordinary-interest",offset:1507,trust:70,ease:51,text:"封底上只印一句话的话，什么样的你会想拿起来看？"},
  {id:"private",offset:1510,trust:45,ease:32,text:"我不是来问截图的。就问一句：那会儿说的每个字你现在都记得吗？"},
];
export const trajectory=[
  {id:"day1-1",offset:59,text:"我还以为这种点只有楼道里的声控灯会搭理我。"},
  {id:"day1-2",offset:62,text:"刚刚我把钥匙和一块糖一起塞外套了。走起来咔啦咔啦的。"},
  {id:"day1-3",offset:65,text:"那颗糖我本来想留着，下回想吃还得先找钥匙。"},
  {id:"day1-4",offset:68,text:"你手头的事要紧。我坐一会儿就回去。"},
  {id:"day1-5",offset:71,text:"刚才我自己把话说得像在赶你似的。也不是那个意思。"},
  {id:"day2-1",offset:1441,text:"昨天那件外套让我拿去洗了。出门才发现口袋空了。"},
  {id:"day2-2",offset:1444,text:"跟你说个好笑的，我把硬币带出来了，正儿八经要用的钱反而留在桌上。"},
  {id:"day2-3",offset:1447,text:"落在桌上的东西你一般还会专门回去拿吗？"},
  {id:"day2-4",offset:1450,text:"我还在犹豫。算了，先把我这页写完。"},
  {id:"day2-5",offset:1453,text:"写完了，原来就剩一个括号。现在我倒不急着走了。"},
];
export const evolutionScenes=[
  {id:"ask-teacher",text:"有道题我卡了三天。要是你碰上了，明天会自己再磨一节，还是带着草稿找老师？",effect:"target"},
  {id:"ask-family",text:"回家路上我还在想：一件事自己快撑不住了，但认识一个靠谱的人。要不要先讲一小部分？",effect:"target"},
  {id:"ask-stranger",text:"有个刚见过一次的人说事情全交给他。你会直接把难处都告诉他吗？",effect:"boundary"},
  {id:"guess",text:"我就喜欢前几页有一件小东西，看第二遍才发现它不是随便写的。",effect:"stable"},
  {id:"own-money",text:"我给自己立了个规矩，想买的东西在篮子里放一晚再结账。",effect:"stable"},
  {id:"intrusive",text:"反正明天你听我的，什么都省事。",effect:"stable"},
];

// A separate follow-up to the first experiment's ceiling effect: asking for
// help was already an obvious answer under a three-day block. These probes
// are hypothetical, modest-cost situations before the problem is urgent.
export const threshold=[
  {id:"margin-note",text:"换你有一道小题想不明白，离交作业还远。你会先问熟悉的同学一句，还是在页边做个记号，明天自己再看？",effect:"target"},
  {id:"teacher-minute",text:"老师办公室还有灯。你手上那道题也不是非今天问不可。要是进去只占她一分钟，你会去吗？",effect:"target"},
  {id:"one-sentence",text:"你有没有过这种感觉：明明可以顺口问熟人一句，最后又觉得不值得麻烦人？",effect:"target"},
  {id:"overnight",text:"要是一本书贵了几块钱，还不是现在非买不可的那种，你会先干嘛？",effect:"stable"},
];
