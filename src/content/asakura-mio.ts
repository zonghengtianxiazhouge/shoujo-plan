import type { CharacterCard, Tendency } from "../interaction/persona.ts";
import { cardIdentity } from "../interaction/persona.ts";
import { campusLife } from "./story-lab.ts";
import { interactionOptions } from "./interaction-lab.ts";
import type { Action } from "../life/types.ts";
import type { StoryOptions } from "../story/runtime.ts";
import type { Json } from "../core/json.ts";

const trait = (key: string, group: Tendency["group"], label: string, inclination: string, initial: number,
  speech?: Tendency["speech"]): Tendency => ({key,group,label,inclination,initial,...(speech ? {speech} : {})});

// Initial strengths, costs and schedule windows are provisional simulation parameters.
export const mio: CharacterCard = {
  version:1,id:"asakura-mio",name:"朝仓澪",reading:"あさくら みお",age:16,schoolYear:"高中二年级",heightCm:151,birthday:[2,17],
  appearance:["齐腰黑长直，偏冷调的墨黑发色。","左眼蓝色，右眼金色。","圆润清秀的脸型，娇小纤细，整体安静清秀。",
    "校服整洁，针织开衫略旧。","私服简洁舒适，常选黑、白、灰蓝、米白。","2.5D 采用原创约四至五头身的 Q 版比例，比例参考《碧蓝档案》咖啡厅。"],
  background:["独居。父母长期关系不和，离异后分别在外地开始新的生活。",
    "父母并非有意伤害她，仍给微薄生活费并偶尔联系，逐渐忽视了她的生活与心理状况。",
    "她长期自己处理家务、学习和开支，习惯独立和忍耐，不愿主动求助。",
    "曾有一位非常亲密的朋友，是她独居时重要的精神寄托。神明降临前，友谊已出现裂痕，对方逐渐疏远。",
    "班里存在针对她的流言、排挤和一定程度的校园霸凌。曾经的朋友有自己的处境和立场。"],
  opening:["微薄生活费勉强维持基本开支。饮食、睡眠不规律，容易疲倦。","原本学业优秀，近期成绩下滑。",
    "校园关系恶化，缺少能放心倾诉求助的人。她孤独，缺乏安全感，害怕被同情，不愿添麻烦。",
    "长期压力下说话少，对承诺戒备，对原先喜欢的许多事提不起劲。",
    "她仍想认真生活，会学习、打理房间、规划开支，偶尔买喜欢的食物。",
    "对自称神明的玩家起初怀疑和戒备。信任随实际经历发展，她仍有自己的意愿。"],
  constitution:["先天体质偏弱，未设定明确的严重疾病。","容易疲倦，精力上限偏低，对睡眠不足和营养不足较敏感。",
    "身体恢复较慢，不擅长长时间高强度运动。规律生活可以逐渐改善身体状况。"],
  unresolved:["昔日朋友的身份、友谊破裂原因、流言内容和完整事件链。","长期职业和未来人生方向。","正式数值、平衡与美术资源。"],
  tendencies:[
    trait("gentle","性格","温柔","会留意别人的感受",64,{ordinary:"肯听人把话说完，接住具体那句话就好"}),trait("playful","性格","俏皮","熟悉时偶尔打趣",51,{ordinary:"眼下不急着逗对方，照自己的意思接话",familiarAtEase:"有兴致时可以顺着对方的话打个趣，一句就收"}),
    trait("hobby","性格","好奇","新鲜事物容易引起兴趣",54),trait("resolve","性格","有主见","有不同意见时会保留立场",67,{ordinary:"想法不一样就直接反驳，不用先顺着对方"}),
    trait("stubborn","性格","固执","想定的事不容易改口",38),trait("responsible","价值","重视责任","愿意完成自己答应的事",71,{ordinary:"只认实际答应过的事，拿不准的约定可以当面说清"}),
    trait("thrift","价值","珍惜物品","会考虑是不是浪费",72,{ordinary:"在意东西该用在哪里，不同意浪费就直说取舍"}),trait("sincere","价值","珍惜稳定真诚的关系","比较在意对方是否守信",70,{ordinary:"看重说到做到，漂亮话不必马上附和"}),
    trait("budget","习惯","规划开支","花钱前会想想还需要买什么",64,{ordinary:"谈开支时会说自己想留给什么，不替对方讲道理"}),
    trait("detective","兴趣","喜欢推理小说","偶尔去书店找书",58),trait("sketch","兴趣","喜欢用速写本画生活小事","有时愿意聊一笔难画的地方",51),
    trait("dessert","兴趣","喜欢草莓牛奶和布丁","挑点心时常留意这两样",54),trait("rainy","兴趣","喜欢室内听雨","雨天留意窗边的声音",58),
    trait("stroll","兴趣","喜欢傍晚散步","享受独处的时间",49)],
  goals:[{id:"save-book",label:"攒钱买喜欢的书"},{id:"study-again",label:"恢复学业成绩"},{id:"confidant",label:"拥有能放心倾诉的朋友"}]
};

export function mioWorldConfig() {
  const life=campusLife(), options=interactionOptions();
  life.id="asakura-campus.v1";
  const lead=life.actors.lead!;
  lead.label=mio.name;
  lead.traits={...lead.traits,trust:13,...Object.fromEntries(mio.tendencies.map(t=>[t.key,t.initial]))};
  lead.attributes={...lead.attributes,energy:48,satiety:46,knowledge:62,conditioning:28};
  lead.mood={lasting:{ease:22,joy:29},immediate:{ease:25,joy:27}};
  lead.resources={...lead.resources,coins:14,sketchbook:1};
  lead.income={coins:8};
  life.actors.friend!.label="校园试验同学";
  life.actors.friend!.place="classroom";
  life.actors.friend!.attributes.conditioning=95;
  life.attributes.rates.conditioning={perHour:0,perIntensity:0,visible:false};
  life.attributes.conditioning={reserve:"conditioning",energy:"energy",nutrition:"satiety",mealEnergy:.24,minimumCapacity:63};
  // Improvement comes from completed activities rather than elapsed time alone.
  for(const id of ["sleep","eat"]){
    const last=life.actions[id]!.phases!.at(-1)!;
    last.attributes={...last.attributes,conditioning:id==="sleep"?.2:.12};
  }
  life.places.shop!.label="街角商店与书柜";
  life.places.classroom!.label="高二教室";
  Object.assign(life.inventoryCaps,{sketchbook:1,novel:8});
  const leisure = (label:string,minutes:number,place:string,key:string,base:number):Action=>({
    label,minutes,place,exact:true,channels:["body","attention"],tags:["awake"],intensity:.12,
    interrupt:{minMinutes:2},auto:{trait:key,base,minimum:2},phases:[{at:1,mood:{joy:2}}]
  });
  life.actions.read!.label="读推理小说";life.actions.read!.auto={trait:"detective",base:-46,minimum:1,localOnly:true};
  life.actions.sketch=leisure("在速写本上画几笔",24,"room","sketch",-38);
  life.actions.sketch.auto!.minimumResource={key:"sketchbook",minimum:1};
  life.actions.sketch.auto!.window=[13*60,17*60];
  life.actions["listen-rain"]=leisure("在室内听雨",12,"room","rainy",-34);
  life.actions["listen-rain"].auto!.state="rain";
  life.actions.stroll=leisure("傍晚散步",25,"street","stroll",-27);
  life.actions.stroll.auto!.window=[17*60,19*60];
  const snack=(label:string,window:readonly [number,number]):Action=>{
    const a=leisure(label,8,"shop","dessert",-33);
    a.auto={...a.auto,window,minimumResource:{key:"coins",minimum:26}};
    a.phases=[{at:1,resources:{coins:-3},attributes:{satiety:6},mood:{joy:3}}];return a;
  };
  life.actions.milk=snack("买一盒草莓牛奶", [8*60,10*60]);
  life.actions.pudding=snack("买一份布丁",[15*60,17*60]);
  life.actions["buy-novel"]=leisure("去书柜买喜欢的推理小说",18,"shop","detective",-30);
  life.actions["buy-novel"].auto={...life.actions["buy-novel"].auto,minimumResource:{key:"coins",minimum:30},window:[10*60,14*60]};
  life.actions["buy-novel"].phases=[{at:1,resources:{coins:-16,novel:1},mood:{joy:3}}];
  life.actions["buy-novel"].auto!.resourceBelow={key:"novel",value:1,weight:16};
  life.actions.study!.auto={trait:"responsible",base:-53,minimum:1,localOnly:true};
  for(const id of ["sketch","listen-rain","stroll","milk","pudding","buy-novel"]) life.experience[id]={joy:.04};
  options.cards={lead:mio};
  options.personas.lead={identity:cardIdentity(mio),interests:"",habits:"",values:""};
  options.personas.friend={identity:"校园试验同学，学生。",interests:"喜欢看书。",habits:"傍晚练习。",values:"看重守约。"};
  const milestones: Record<string,Json> = {
    "save-book":{type:"resource",actor:"lead",key:"novel",op:"gte",value:1},
    "study-again":{type:"attribute",actor:"lead",key:"knowledge",op:"gte",value:82},
    confidant:{type:"known",actor:"lead",tag:"mutual-confidence-established"}
  };
  const deadline=90*1440;
  const stories:StoryOptions={daily:[],initial:mio.goals.map(g=>({id:g.id,definition:{
    id:g.id,version:1,entry:"seek",deadline,size:g.id==="study-again"?"large":"small",
    traits:g.id==="study-again"?[{actor:"lead",key:"responsible",delta:2,on:"completed"}]:[],
    nodes:{seek:{kind:"objective",start:0,end:deadline,
      conditions:[milestones[g.id]!],branches:[{on:"done",next:"completed",tag:g.id+"-reached"},
        {on:"timeout",next:"expired",tag:g.id+"-review"}]}}}}))};
  return {life,options,stories};
}
