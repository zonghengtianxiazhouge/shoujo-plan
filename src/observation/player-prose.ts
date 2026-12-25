import { choose } from "./prose-selection.ts";
import { timeWord } from "./scene-prose.ts";
import type { Observation } from "./types.ts";
import type { VisibleAction } from "./town.ts";
export { environmentLine, sceneProse } from "./scene-prose.ts";

/**
 * Public narration, not an animation script. Each row supplies different
 * material: the bare action, its public focus/anchor, a place-specific line,
 * the verb at onset, and the still-unfinished activity. Time, continuity and
 * partners below are actual instance facts, never guessed from this table.
 */
type Entry = Readonly<{hud:string; plain:string; focus:string; place:string; start:string; ongoing:string}>;
const a=(hud:string,plain:string,focus:string,place:string,start:string,ongoing:string):Entry=>
  ({hud,plain,focus,place,start,ongoing});
const lesson=(period:string)=>a("上课","{人}在上课","课桌前，{人}正在上"+period+"的课","教室里，{人}正在上这一节课",
  "开始上这节课","{人}还在课上");
const buy=(object:string,venue:string,what:string)=>a("购物",`{人}在买${what}`,`柜台前，{人}要买的是${object}`,
  `${venue}里，{人}在买${what}`,`开始买${object}`,`{人}还在买${what}`);
const entries:Readonly<Record<string,Entry>>={
  walk:a("步行","{人}沿着路往前走","{人}在去{终}的路上","{人}正步行前往{终}","动身去{终}","{人}还在途中"),
  "school-board":a("查看通知","{人}在看学校的通知","校门口的通知栏前，{人}读着公告","学校正门口，{人}在读通知","开始看通知","{人}还在读通知栏上的消息"),
  "team-project":a("整理分工","{人}在整理小组作业的分工","书桌前，{人}理着小组里各人的分工记录","图书馆里，{人}在整理小组作业","开始整理分工记录","那份分工记录还在{人}手头"),
  "compare-roles":a("核对分工","{人}在核对小组作业的分工","课桌前，{人}核对着那张分工表","高二教室里，{人}正在对小组的分工记录","开始核对分工表","{人}还在核对小组分工"),
  "lunch-seat":a("一起过午休","{人}在餐桌旁坐着","食堂里，{人}在桌边歇了一会儿","午休时分，{人}坐在食堂的餐桌旁","在餐桌旁坐下","{人}还在餐桌旁坐着"),
  "school-exam":a("测验","{人}在做阶段测验","课桌前，{人}正在答题","教室里正在测验，{人}也在其中","开始答题","{人}还在做题"),
  "listen-rain":a("听雨","{人}在窗边听雨","雨下在外面，{人}隔着窗听","{处}里，{人}在窗边听着雨声","开始在窗边听雨","{人}还在窗边听雨"),
  "balcony-view":a("看天色","{人}在阳台上看天色","{人}从阳台向外望天","{处}的阳台上，{人}望着天色","开始在阳台上看天","{人}仍在阳台上望着天"),
  laundry:a("晾衣服","{人}在晾衣服","洗过的衣服拿到阳台上，{人}正忙着晾晒","{处}的阳台上，{人}正在晾衣服","开始晾衣服","{人}还在阳台上晾衣"),
  cups:a("整理餐具","{人}在厨房忙着烧水和洗餐具","餐具是{人}正在厨房里料理的家务","{处}的厨房里，{人}在清洗餐具","开始烧水、洗餐具","{人}还在厨房里忙这一阵"),
  "drink-milk":a("喝草莓牛奶","{人}喝着草莓牛奶","{人}喝的是牛奶，草莓味的","在{处}，{人}喝着草莓牛奶","开始喝草莓牛奶","{人}还在喝牛奶"),
  "eat-pudding":a("吃布丁","{人}正在吃布丁","{人}在吃点心，是布丁","{人}在{处}吃着一份布丁","开始吃布丁","{人}还在吃点心"),
  movie:a("看电影","{人}在看电影","银幕上放着片子，{人}在看","放映厅里，{人}看着电影","开始看这部电影","{人}仍在看这部片子"),
  rooftop:a("在天台休息","{人}在天台歇一会儿","楼顶的眺望处，{人}在这里歇脚","教学楼顶，{人}留在露天的天台上","开始在楼顶休息","{人}还在天台歇着"),
  "store-note":a("收起便笺","{人}正收起旧便笺","那张旧便笺，{人}正在往柜里放","公寓里，{人}在柜子前收便笺","开始把便笺收进柜里","{人}还在柜边收便笺"),
  "read-note":a("取出便笺","{人}在取那张旧便笺","柜子里收着的旧便笺，{人}正往外拿","公寓里，{人}在柜边取便笺","开始从柜里取便笺","{人}还在柜子前取便笺"),
  tutoring:a("补课","{人}在补最近的课","图书馆的桌边，{人}在温习功课","这段补课的时间，{人}留在图书馆里","开始补课","{人}还在补习功课"),
  "family-call":a("打电话","{人}正在打电话","{人}的手机还在通话中","{人}在{处}打电话","开始打这通电话","{人}仍在通话"),
  "make-budget":a("整理开支","{人}在算下星期的伙食钱","下一周吃饭的开销，{人}正在书桌前盘算","在{处}，{人}正比较下一周的伙食开支","开始算下周的伙食钱","{人}还在做伙食预算"),
  "shop-display":a("整理书架","{人}正在帮忙摆新书","书架边，{人}在整理要摆出来的新书","书店里，{人}帮忙把新书往架上摆","开始帮忙摆新书","{人}还在书架前忙着摆书"),
  idle:a("休息","{人}歇一会儿","","{人}在{处}休息","开始歇息","{人}还歇着"),
  wait:a("等候","{人}还在等","","{人}留在{处}等候","开始等候","{人}还在等着"),
  drink:a("喝水","{人}正在喝水","取水处，{人}在喝水","{人}在{处}喝点水","开始喝水","{人}还在喝水"),
  sleep:a("睡觉","{人}睡着了","床上，{人}正睡着","{人}睡在{处}","睡下了","{人}仍在睡觉"),
  rest:a("休息","{人}靠在沙发上休息","沙发这一角，是{人}歇脚的地方","{处}里，{人}在沙发上歇着","开始在沙发上休息","{人}还在沙发上歇着"),
  prepare:a("预习","{人}在预习明天要上的课","明天的功课，{人}正在书桌前预习","在小公寓里，{人}正为第二天的课做准备","开始预习明天的课","{人}还在做课前准备"),
  "morning-reading":a("晨读","{人}在晨读","课桌前，{人}在读书","教室里正在晨读，{人}也在","开始晨读","{人}还在晨读"),
  "morning-class":lesson("上午"),"afternoon-class":lesson("下午"),
  "warm-up":a("热身","{人}在跑道旁热身","跑道旁，{人}正在做跑前准备","{人}已经到了{处}，正在热身","开始热身","{人}还在准备起跑"),
  "cool-down":a("跑后歇一歇","{人}停在跑道旁，慢慢调匀呼吸","跑完了，{人}还在原地缓气","{人}暂时没走，在{处}喘口气","停下来缓一缓","{人}还在跑道边歇着"),
  "field-stroll":a("操场散步","{人}正在操场散步","{人}散着步，沿跑道慢慢往前走","在操场，{人}正沿着跑道走","去操场走走","{人}还在操场散步"),
  "school-kit":a("理课本","{人}在看明天的课表","书桌上摊着课表，{人}在核对要带的课本","{人}正照着明天的课表整理书","翻开明天的课表","{人}还在核对课本"),
  "run-notes":a("记训练笔记","{人}在写跑步笔记","{人}坐在桌边，记下今天的跑步练习","{人}正在本子上记今天的训练","提笔记下今天的训练","{人}还在写训练笔记"),
  "phone-time":a("看手机","{人}正坐着看手机","{人}窝在沙发上，手指偶尔划一下屏幕","{人}坐下来翻了一会儿手机","坐下来看手机","{人}还在看手机"),
  "change-books":a("换课本","{人}正在换课本","{人}把下节课的书放到桌上","课间，{人}在桌前换课本","拿出下节课的书","{人}还在换课本"),
  "window-break":a("去窗边透气","{人}趁课间去窗边透透气","{人}去教室窗边看看外面","课间，{人}去窗边站一会儿","起身往窗边去","{人}还在课间休息"),
  "shelf-break":a("看书架","{人}在图书馆看书架","{人}顺着书架看过去","趁着课间，{人}在馆里看有什么书","在图书馆找书看","{人}还在图书馆看书架"),
  "sort-notes":a("整理课本","{人}在整理课本","{人}把课本和笔记在桌上摞齐","教室里，{人}在收拾桌上的书","开始整理课本","{人}还在理桌上的笔记"),
  "desk-rest":a("课桌前小憩","{人}坐在课桌前歇一会儿","{人}坐在自己的位子上，暂时没动笔","教室里，{人}坐在课桌前休息","在课桌前坐下来歇一会儿","{人}还在座位上休息"),
  homework:a("做作业","{人}在整理笔记和作业","书桌前，{人}理着自己的功课","在{处}，{人}正在整理作业","开始整理笔记和作业","{人}还在忙着理功课"),
  "library-study":a("补笔记","{人}正在补学习笔记","馆里的书桌前，{人}补写着笔记","这段时间，{人}在学校图书馆补笔记","开始补笔记","{人}还在馆里补写笔记"),
  read:a("读书","{人}在读一本推理小说","桌前的{人}，读的是推理故事","{人}在{处}读着小说","开始读这本推理小说","{人}仍在读那本小说"),
  "library-read":a("读书","{人}正在读书，也做些摘记","摘记是{人}这段阅读的一部分","{人}在学校图书馆里读书做记录","开始读书、做摘记","{人}还在馆里读书"),
  sketch:a("绘画","{人}正在画速写","书桌前，{人}在速写本上画画","{人}在{处}画画，用的是速写本","开始画速写","{人}还在本子上画着"),
  "listen-music":a("听音乐","{人}正在听音乐","音乐从耳机里传来","{人}在{处}听音乐","开始听音乐","{人}还在听音乐"),
  tidy:a("收拾房间","{人}正在收拾房间","书桌也是{人}正在整理的一处","在{处}，{人}正在归置屋里的东西","开始收拾房间","{人}还在收拾屋子"),
  cook:a("做饭","{人}正在做一顿家常饭","厨房里，{人}用食材准备这一餐","这一餐，{人}正在{处}自己做","开始准备这顿饭","{人}还在厨房里做饭"),
  "cook-fresh":a("做饭","{人}在用新鲜食材做饭","新鲜的食材，是{人}正在厨房里料理的","{人}在{处}准备这一餐","开始料理新鲜食材","{人}还在厨房做这顿饭"),
  "eat-home":a("吃饭","{人}在吃自己做的饭","桌边这餐饭，是{人}自己做的","在{处}，{人}吃着家常饭","开始吃这顿家常饭","{人}还在用餐"),
  "eat-lunch":a("吃午饭","{人}正在吃午饭","食堂的餐桌边，{人}吃着学校的午餐","这顿午饭，{人}在学校食堂吃","开始吃午餐","{人}还在食堂吃午饭"),
  "eat-bento":a("吃便当","{人}在吃便利店便当","这顿饭是一份便当，{人}正在桌边吃","{人}在{处}吃便当","开始吃这份便当","{人}还在吃便当"),
  loaf:buy("四片装的面包","小麦之家","一袋面包"),
  "eat-bread":a("吃面包","{人}正在吃面包","{人}手里拿着一片厚切面包","在{处}，{人}正吃着一片面包","开始吃面包","{人}还在吃这片面包"),
  pantry:buy("一包够做三顿饭的食材","超市","三餐份的食材"),staples:buy("做饭用的食材","超市","食材"),fresh:buy("新鲜食材","超市","新鲜食材"),
  "restock-soap":buy("洗漱用品","超市","洗漱用品"),"buy-novel":buy("一本小说","书店","小说"),
  "buy-bento":buy("一份便当","便利店","便当"),"buy-lunch":buy("一份午餐","学校食堂","午饭"),
  milk:buy("草莓牛奶","便利店","草莓牛奶"),pudding:buy("一份布丁","便利店","布丁"),
  "buy-ticket":a("买电影票","{人}正在买电影票","售票柜台前，{人}在买票","{人}在电影院买票","开始买电影票","{人}还在柜台前买票"),
  "browse-books":a("挑书","{人}正在挑书","在一排排书架之间，{人}看着有哪些书","书店里，{人}在挑选架上的书","开始挑书","{人}还在书架间选书"),
  "buy-coffee":a("点饮品","{人}正在点一杯饮品","柜台前，{人}在点喝的","街角的咖啡厅里，{人}正点着单","开始点单","{人}还在点那杯饮品"),
  "sit-cafe":a("喝饮品","{人}坐着喝饮品","咖啡厅的桌边，{人}慢慢喝着","这杯饮品，{人}留在咖啡厅里喝","开始喝自己点的饮品","{人}仍在店里喝饮品"),
  "park-bench":a("休息","{人}坐在公园的长椅上","园里的长椅是{人}这一会儿歇脚的地方","小镇公园里，{人}坐着休息","在长椅上坐了下来","{人}还在长椅上歇着"),
  "street-walk":a("散步","{人}正在散步","{人}沿着居民街的人行道走","{人}在镇上的居民街散步","开始沿街散步","{人}还在街上走着"),
  riverside:a("散步","{人}沿着河边慢慢走","河岸步道上，{人}走走停停","{人}这段路走在河边","开始沿河散步","{人}还在河边"),
  "park-run":a("慢跑","{人}在慢跑","{人}沿着园里的跑道慢慢跑","这段跑步练习，{人}是在小镇公园做的","开始慢跑","{人}还在园里跑着"),
  track:a("跑步","{人}正在练习跑步","{人}沿着学校的跑道跑","学校操场上，{人}正在练跑","开始练跑","{人}还在操场上跑着"),
  "talk-old-friend":a("交谈","{人}正在说话","长椅边，{人}正在交谈","小镇公园里，{人}聊着天","开始交谈","{人}还在说话"),
  "teacher-talk":a("交谈","{人}正在交谈","馆里桌边，{人}在说话","图书馆里，{人}正在谈事情","开始谈话","{人}还在说话"),
  "shared-reading":a("交流笔记","{人}正在交流阅读笔记","馆里的桌边，谈起的是读书笔记","图书馆里，{人}正在交流阅读摘记","开始交流阅读笔记","{人}还在谈读书笔记"),
};

const privateActions=new Set(["wash","shower"]);
export const isPrivateAction=(id:string)=>privateActions.has(id);
export function shortActivity(id:string,fallback:string) {return isPrivateAction(id)?"浴室门关着":entries[id]?.hud??fallback;}

type Evidence=Readonly<{
  now:number; place:string; facilities:readonly string[]; action:VisibleAction;
  /** Actual current edge; distinct from a route's final destination. */
  leg?:{from:string;to:string;index:number;last:boolean};
  previous?:string; focal?:string;
  details?:readonly {lens:"weather"|"presence";text:string}[];
}>;
type Reading={lens:string;text:string;detail?:string;setting?:string};
const weekdays=["星期日","星期一","星期二","星期三","星期四","星期五","星期六"];
function clock(at:number){
  const d=new Date(at),h=d.getUTCHours(),m=d.getUTCMinutes(),n=(v:number)=>v<10?"零一二三四五六七八九"[v]!:v===10?"十":(v<20?"":("零一二三四五六七八九"[Math.floor(v/10)]!))+"十"+(v%10?"零一二三四五六七八九"[v%10]!:"");
  return timeWord(at)+n(h%12||12)+"点"+(!m?"":m===30?"半":(m<10?"零":"")+n(m)+"分");
}

// A sparse frame deliberately yields fewer readings. No rotation through seven
// paraphrases of “X is doing Y”; alternatives have different facts to show.
export function actionReadings(id:string,name:string,location:string|null,partner?:string,destination?:string,
  weather?:Observation["weatherLabel"],e?:Evidence):Reading[]{
  if(isPrivateAction(id))return [{lens:"privacy",text:"浴室门关着。"}];
  if(id==="listen-rain"&&weather!=="雨")return [{lens:"window",text:`${name}还在窗边。`}];
  const row=entries[id];
  if(!row)return [{lens:"unknown",text:`${name}在这里。`}];
  const readings:Reading[]=[];
  const placeName=e?.place===name+"的公寓"?"家":e?.place??"这里";
  const prosePlace=(p:string)=>p===name+"的公寓"?"公寓":p;
  const add=(lens:string,s:string)=>readings.push({lens,text:s.replaceAll("{人}",name).replaceAll("{处}",placeName).replaceAll("{终}",prosePlace(destination??"下一处地方"))+"。"});
  add("action",row.plain);
  if(e){
    if(e.previous) readings.push({lens:"previous",text:e.previous+readings[0]!.text.replace(name,"她")});
    if(e.focal) readings.push({lens:"landmark",text:readings[0]!.text,setting:e.focal});
    for(const d of e.details??[]){
      readings.push({lens:d.lens,text:readings[0]!.text,detail:d.text});
    }
    const {now,action,leg}=e,place=location!==null,age=now-action.segmentStart;
    if(place)add("place",row.place);
    if(row.focus && (action.facility && e.facilities.includes(action.facility)||id==="drink-milk"||id==="eat-pudding"||leg))add("focus",row.focus);
    add("weekday",weekdays[new Date(now).getUTCDay()]!+timeWord(now)+"，"+row.plain);
    if(age>=0 && action.segmentStart===action.started){
      add("onset",clock(action.started)+"，{人}"+row.start);
      if(age>=15*60000) add("duration",(age>=60*60000?"一个钟头过去了":age>=30*60000?"半个钟头过去了":"一刻钟过去了")+"，"+row.ongoing);
      else if(age>=2*60000 && action.due-action.segmentStart<=15*60000) add("duration","过了一会儿，"+row.ongoing);
      if(age>=2*60000 && timeWord(now)!==timeWord(action.started))
        add("cross-period",timeWord(action.started)+"，{人}"+row.start+"。到了"+timeWord(now)+"，"+row.ongoing);
    } else if(action.segmentStart>action.started) add("resumed",id==="read"?"中途停过的阅读又续上了。{人}在读那本推理小说":"{人}接着做先前的事。"+row.plain);
    if(id==="walk" && leg && destination) {
      add("next-node",`{人}正往${prosePlace(leg.to)}走`);
      add("destination","{人}这一趟的目的地是{终}");
      if(leg.index>0)add("passed-node",`{人}已经走过${prosePlace(leg.from)}，还在往前`);
      if(leg.last)add("last-leg",`这一程只剩最后一段。{人}正往${prosePlace(leg.to)}走`);
    }
  }
  if(partner && ["teacher-talk","tutoring","talk-old-friend","shared-reading","compare-roles","lunch-seat"].includes(id)){
    const what=id==="tutoring"?"补课":id==="shared-reading"?"交流读书笔记":id==="compare-roles"?"核对分工表":id==="lunch-seat"?"坐在同一张餐桌旁":"说着话";
    add("partner",`{人}和${partner}${what}`);
  }
  return readings;
}
export const actionProse=entries;
export function selectAction(id:string,name:string,serial:number,location:string|null,partner?:string,destination?:string,
  weather?:Observation["weatherLabel"],e?:Evidence):Reading {
  return choose(actionReadings(id,name,location,partner,destination,weather,e),`${id}/${location}`,serial);
}
export function actionLine(id:string,name:string,serial:number,location:string|null,partner?:string,destination?:string,
  weather?:Observation["weatherLabel"],e?:Evidence) {
  return selectAction(id,name,serial,location,partner,destination,weather,e).text;
}
