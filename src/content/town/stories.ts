import type { Json } from "../../core/json.ts";
import type { StoryOptions } from "../../story/runtime.ts";
import type { DeclaredEffect, ObservationRule, Query } from "../../story/types.ts";
import { townCards, castIds } from "./cast.ts";

const day = 1440, season = 365 * day;
const know = (tag:string, actors:string[], channel:ObservationRule["channel"]="experienced"):ObservationRule[] =>
  actors.map(actor => ({actor,tag,channel}));
const fact = (tag: string): Query => ({type:"fact",tag});
const attribute = (actor:string,key:string,value:number): Query => ({type:"attribute",actor,key,value,op:"gte"});
const resource = (actor:string,key:string,value:number): Query => ({type:"resource",actor,key,value,op:"gte"});
const lasting = (key:string,delta:number): DeclaredEffect => ({type:"lasting",actor:"lead",key,delta});
const ends = (on:string,next:string,tag:string,observations:ObservationRule[]=[],effects:DeclaredEffect[]=[]) =>
  ({on,next,tag,observations,effects});

export const claims: Record<string, string> = {
  "old-friend-days":"我和千夏常结伴吃午饭、逛书店，她也来过我家",
  "old-friend-for-chi":"我和澪以前会一起吃午饭、逛书店，也去过她家",
  "parent-transfer":"父母分开后去了外地，房租、水电和学费另外付，生活费由我自己安排",
  "project-overload":"上次小组作业有几份工作落到我身上，我没能一个人补完，老师问起时我说了实话",
  "project-chi":"小组作业没交齐，老师问起时澪说明了分工",
  "project-rina":"我没完成自己那部分，小组受批评时澪提到了分工",
  "private-chat-mio":"我只私下向千夏抱怨为什么每次都得替她们收拾烂摊子",
  "private-chat-chi":"澪只私下告诉我她也会累，我原想拿聊天帮她解释",
  "rumour-heard":"听见有人传澪看不起同学，不过我没听到原话",
  "rumour-in-class":"班里开始传我看不起其他人，私下说的那段话被断章取义了",
  "rumour-spread-rina":"我参与转发了聊天片段，没有把前后的说法都告诉别人",
  "chi-distance-mio":"千夏最近不再和我一起吃饭和放学，她提议先保持一点距离",
  "chi-distance-private":"同伴议论让我犹豫，虽然还在意澪，我还是开口说想保持距离",
  "opening-exclusion":"这几天经常是一个人吃饭，小组分工时也有人避开我",
  "opening-grades":"最近复习没跟上，原本还算擅长的课也开始掉分",
  "opening-budget":"得留够钱撑到下次生活费到账，先算伙食，书可以等等",
  "campus-incident":"班上又有人拿那段被截掉上下文的话起哄，分组时我没有被叫上",
  "campus-safe":"过去几次到校都有人认真听我说明，新的分组不再把我排除在外",
  "friend-distance-kept":"我们没有回到从前，但我不再等她每次都先开口",
  "friend-heard":"我和千夏把那段没说完的话说完了，往后怎样仍要看彼此",
  "friend-heard-chi":"我和澪把那段没说完的话说完了，也听到了她对保持距离的想法",
  "studies-steady":"这些天的笔记和课程逐渐接得上，进度不再一天天往后掉",
  "school-lag":"积下来的课堂和作业让我发现，光赶当天的课已经不太够",
  "budget-tight":"这几天伙食和日用品都得一笔一笔地算，有过没吃上像样一餐的时候",
  "budget-steady":"这一周有安排得下的伙食，手头还能留出接下来几天的钱",
  "teacher-listened":"班主任听完了我说的分工情况，让我先留好实际记录",
  "study-help":"有人和我一起把最近没弄懂的课程重新走了一遍",
  "family-help":"电话里商量过开支后，父母另外给了一点伙食周转的钱",
  "budget-plan":"我比较了接下来一周的伙食开支，知道什么时候做饭更省",
  "shared-notes":"今天和同学认真交换了各自觉得有意思的读书笔记",
  "mutual-confidence-established":"有过几次愿意互相听完再说的相处，想说的话不必都自己吞下去",
  "real-book-gift":"同学把带来的书送给了我",
  "real-book-given":"我把手边那本书送给了同学",
  "teacher-notice":"校舍检查，今天上午的课程取消了",
  "exam-notice":"老师通知下周有一次阶段测验",
  "exam-finished":"参加了阶段测验",
  "mio-good":"日子仍会有起伏，不过现在有想做的事，也有可以求助的人",
  "mio-bad":"最后没有再回到那间教室，原先的独居生活就这样结束了",
};

export const opening: NonNullable<StoryOptions["opening"]> = {
  relationships:{
    lead:{chinatsu:39,rina:12,shiori:27}, chinatsu:{lead:51,rina:37,shiori:31},
    rina:{lead:15,chinatsu:34,shiori:25}, shiori:{lead:29,chinatsu:30,rina:25},
  },
  history:[
    {agoMinutes:39*day,tag:"prior-friendship",place:"bookstore",actors:["lead","chinatsu"],importance:3,
      data:{description:"昔日好友曾经一起吃午饭、逛书店、去过澪家。"},
      observations:[...know("old-friend-days",["lead"]),...know("old-friend-for-chi",["chinatsu"])]},
    {agoMinutes:30*day,tag:"household",place:"room",actors:["lead","mother","father"],importance:3,
      data:{description:"父母分别在外地，生活费与房租、水电、学费分开。"},observations:know("parent-transfer",["lead"],"notified")},
    {agoMinutes:21*day,tag:"group-project-history",place:"classroom",actors:["lead","chinatsu","rina","teacher","classmates"],importance:4,
      data:{description:"小组作业分工失衡，澪说明分工后引来争议。"},
      observations:[...know("project-overload",["lead"]),...know("project-chi",["chinatsu"]),...know("project-rina",["rina"])]},
    {agoMinutes:14*day+90,tag:"private-message-history",place:null,actors:["lead","chinatsu"],importance:4,
      causes:["group-project-history"],data:{quote:"我也会累啊……为什么每次都要我替她们收拾烂摊子？"},
      observations:[...know("private-chat-mio",["lead"]),...know("private-chat-chi",["chinatsu"])]},
    {agoMinutes:14*day,tag:"rumour-history",place:"classroom",actors:[...castIds,"classmates"],importance:5,
      causes:["private-message-history"],data:{description:"聊天片段被截取、传播，变成了澪看不起其他同学的传闻。"},
      observations:[...know("rumour-in-class",["lead"],"witnessed"),...know("rumour-spread-rina",["rina"]),
        ...know("rumour-heard",["shiori"],"notified")]},
    {agoMinutes:7*day,tag:"friendship-history",place:"school",actors:["lead","chinatsu"],importance:4,
      causes:["rumour-history","prior-friendship"],data:{description:"千夏先辩解，后在同伴压力下要求保持距离。"},
      observations:[...know("chi-distance-mio",["lead"]),...know("chi-distance-private",["chinatsu"])]},
    {agoMinutes:3*day,tag:"exclusion-history",place:"classroom",actors:["lead","rina","classmates"],importance:4,
      causes:["rumour-history","friendship-history"],data:{description:"孤立、嘲讽和分组排斥已经在持续。"},observations:know("opening-exclusion",["lead"])},
    {agoMinutes:2*day,tag:"grades-history",place:"classroom",actors:["lead","teacher"],importance:3,
      causes:["exclusion-history"],data:{description:"老师反馈近一阵课程成绩下滑。"},observations:know("opening-grades",["lead"],"notified")},
    {agoMinutes:day,tag:"budget-history",place:"room",actors:["lead"],importance:3,
      causes:["household"],data:{description:"月底前需要精打细算。"},observations:know("opening-budget",["lead"])},
  ],
};

export const crisisIds = ["campus-crisis","friendship-crisis","study-crisis","money-crisis"] as const;
const crisis = (id:string, source:string, relief:string, checkpoint:number): NonNullable<StoryOptions["initial"]>[number] => ({
  id,causes:[source],definition:{id,version:1,entry:"situation",size:"large",deadline:season,
    traits:id==="campus-crisis" ? [{actor:"lead",key:"sincere",delta:3,on:"completed"}] :
      id==="study-crisis" ? [{actor:"lead",key:"responsible",delta:3,on:"completed"}] : [],
    nodes:{
      situation:{kind:"objective",start:0,end:checkpoint*day,importance:3,conditions:[fact(relief)],branches:[
        ends("done","completed",id+"-settled"),ends("timeout","still-open",id+"-unresolved")]},
      "still-open":{kind:"objective",start:0,end:season,importance:4,conditions:[fact(relief)],branches:[
        ends("done","completed",id+"-settled"),ends("timeout","expired",id+"-review")]},
    }},
});
const friendship = crisis("friendship-crisis","friendship-history","friendship-choice",17);
const goals: NonNullable<StoryOptions["initial"]> =
  ([["save-book",resource("lead","novel",1)],["study-again",fact("studies-steady")],["confidant",fact("mutual-confidence-established")],
    ["chi-run",attribute("chinatsu","fitness_credit",4)],["chi-cafe",fact("chi-cafe-visited")],
    ["ri-cinema",fact("ri-film-seen")],["ri-project",fact("ri-project-done")],["shi-book",resource("shiori","novel",1)],
    ["shi-score",attribute("shiori","reading_credit",7)]] as [string,Query][]).map(([id,q]) => ({
    id,definition:{id, version:1, entry:"seek", deadline:120*day, size:"small", nodes:{
      seek:{kind:"objective",start:0,end:120*day,importance:1,conditions:[q],
        branches:[ends("done","completed",id+"-achieved"),ends("timeout","expired",id+"-reconsidered")]}
    }},
  }));
export const initial: NonNullable<StoryOptions["initial"]> = [
  crisis("campus-crisis","exclusion-history","campus-safe",16), friendship,
  crisis("study-crisis","grades-history","studies-steady",20), crisis("money-crisis","budget-history","budget-steady",21), ...goals,
  {id:"school-inspection",definition:{id:"school-inspection",version:1,size:"small",entry:"notice",deadline:12*day,nodes:{
    notice:{kind:"objective",start:11*day+810,end:12*day,importance:2,branches:[
      ends("done","completed","teacher-notice",know("teacher-notice",[...castIds],"notified"),
        castIds.map(actor => ({type:"schedule",actor,id:"morning-class",minute:11*day+900,duration:220,place:"classroom",cancel:true}))) ]},
  }}},
];

type Invitation = { id:string; action:string; place:string; actors:string[]; start:number; latest:number;
  interest:string; base:number; second?: {actor:string; interest:string; base:number; other?:string; relationWeight?:number}; conditions?: Query[] };
export const invite = (o: Invitation): Json => ({
  id:o.id,version:1,size:"small",entry:"invite",deadline:Math.min(o.latest+120,4*day),
  nodes:{
    invite:{kind:"choice",start:o.start,end:o.start+45,importance:1,conditions:o.conditions??[],
      score:{actor:o.actors[0]!,threshold:12,base:o.base,trait:o.interest,weight:.8},
      ...(o.second ? {consents:[{actor:o.second.actor,threshold:15,base:o.second.base,trait:o.second.interest,weight:.8,
        ...(o.second.other?{other:o.second.other,relationWeight:o.second.relationWeight??0}:{})}]} : {}),
      offer:{actors:o.actors,action:o.action,places:[o.place],earliest:o.start+5,latest:o.latest},
      branches:[ends("accept","meet",o.id+"-accepted"),ends("decline","failed",o.id+"-declined"),ends("timeout","expired",o.id+"-passed")]},
    meet:{kind:"objective",start:o.start,end:Math.min(o.latest+90,4*day-1),importance:2,perform:true,
      branches:[ends("done","completed",o.id+"-done"),ends("blocked","failed",o.id+"-missed"),ends("timeout","expired",o.id+"-out")]},
  },
});

export const daily: NonNullable<StoryOptions["daily"]> = [
  {key:"class-project",days:[2],definition:invite({id:"class-project",action:"team-project",place:"library",actors:["rina"],
    start:969,latest:1050,interest:"responsible",base:27})},
  {key:"weekly-reading",days:[6],definition:invite({id:"weekly-reading",action:"shared-reading",place:"library",actors:["shiori","lead"],
    start:680,latest:920,interest:"detective",base:22,second:{actor:"lead",interest:"sincere",base:-28,other:"shiori",relationWeight:.2},
    conditions:[fact("campus-safe")]})},
  {key:"bookshelf-display",days:[0],definition:invite({id:"bookshelf-display",action:"shop-display",place:"bookstore",actors:["shiori"],
    start:630,latest:870,interest:"detective",base:12})},
  {key:"try-old-friend",days:[6],definition:invite({id:"try-old-friend",action:"talk-old-friend",place:"park",actors:["chinatsu","lead"],
    start:945,latest:1070,interest:"sincere",base:-23,second:{actor:"lead",interest:"sincere",base:-10,other:"chinatsu",relationWeight:.37},
    conditions:[fact("campus-safe")]})},
  {key:"stage-exam",days:[5],definition:{id:"stage-exam",version:1,size:"small",entry:"notice",deadline:day,nodes:{
    notice:{kind:"objective",start:470,end:500,importance:2,branches:[
      ends("done","completed","exam-notice",know("exam-notice",[...castIds],"notified"),
        castIds.map(actor => ({type:"schedule",actor,id:"morning-reading",minute:480,duration:20,place:"classroom",cancel:true}))) ]},
  }}},
  {key:"exam-sitting",days:[1],afterTag:"exam-notice",definition:invite({id:"exam-sitting",action:"school-exam",place:"classroom",actors:["lead"],
    start:690,latest:808,interest:"responsible",base:42})},
  {key:"make-a-plan",days:[3],definition:invite({id:"make-a-plan",action:"make-budget",place:"room",actors:["lead"],
    start:1110,latest:1260,interest:"budget",base:2,conditions:[{type:"resource",actor:"lead",key:"cny",op:"lte",value:45}]})},
];
