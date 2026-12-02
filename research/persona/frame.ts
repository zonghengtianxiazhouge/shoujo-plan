import { speechInput } from "../../src/model/speech-scope.ts";
import type { SpeechScope } from "../../src/model/speech-scope.ts";
import { mio, mioWorldConfig } from "../../src/content/asakura-mio.ts";
import { command, createInteractionRegistry, startInteractionWorld } from "../../src/interaction/runtime.ts";
import { dialogueProfile } from "../../src/interaction/context.ts";
import { BEGIN, WORK, interactionView } from "../../src/interaction/state.ts";
import { sendStoryInput } from "../../src/story/runtime.ts";
import type { Frame } from "../../src/interaction/types.ts";
import { flashSettings, fitRequest } from "../../src/model/tasks.ts";
import type { Json } from "../../src/core/json.ts";

// All four arms consume one frozen frame. Scenario-only interventions settle through P3.
export function experimentFrame(condition?: string, input="聊两句。") {
  const {life,options,stories}=mioWorldConfig();
  if(["close","close-rested","refused","shared","forgotten","reading"].includes(condition??"")) life.actors.lead!.traits.trust=82;
  const fresh = condition === "distant-rested" || condition === "close-rested";
  const rested = condition === "rested" || fresh;
  if (fresh) life.actors.lead!.attributes.energy = 92;
  if(condition==="refused") {
    const offer=options.offers.read as {nodes:{ask:{score:{threshold:number}}}};
    offer.nodes.ask.score.threshold=100;
  }
  if(["notice","reason","relay","shared","forgotten","reading"].includes(condition??"")){
    options.memory.aliases.push(["暗号","纸桥"]);
    Object.assign(options.memory,{lexicalScale:["shared","forgotten","reading"].includes(condition??"")?4:.05,strengthWeight:1,relevanceWeight:1,cueFloor:1,
      maxChance:condition==="forgotten" ? 0 : 1});
  }
  const reg=createInteractionRegistry(life,stories,options);
  const e=startInteractionWorld(reg,{seed:20261202,startMs:Date.UTC(2026,11,7,12)});
  if(condition==="notice" || condition==="reason" || condition==="relay" || condition==="changed" || rested){
    const observations:Json[]=[{actor:condition==="relay"?"friend":"lead",channel:"notified",tag:"class-canceled"}];
    if(condition==="reason") observations.push({actor:"lead",channel:"notified",tag:"closure-explained"});
    const branch:Json={on:"done",next:"completed",tag:"experiment-outcome",
      observations:["notice","reason","relay"].includes(condition??"") ? observations : [],
      effects:rested?[{type:"lasting",actor:"lead",key:"ease",delta:65},{type:"mood",actor:"lead",key:"ease",delta:65}]:[]};
    sendStoryInput(e,{op:"register",request:"experiment",id:"experience",definition:{id:"experience",entry:"actual",version:1,
      size:condition==="changed"?"large":"small",deadline:10,
      traits:condition==="changed"?[{actor:"lead",key:"sketch",delta:-100,on:"completed"}]:[],
      nodes:{actual:{kind:"objective",start:0,end:3,branches:[branch]}}}});
  }
  if(condition==="relay") sendStoryInput(e,{op:"tell",request:"retell",actor:"friend",to:"lead",observation:"k-0"});
  const s=()=>interactionView(e);
  function hear(id:string,input:string,items:Json[],choice:Json=null){
    command(e,BEGIN,{id,input,actor:"lead",choice});
    const ticket={timeline:s().timeline,id:"u-"+id,task:"understand"};
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    command(e,WORK,{...ticket,op:"result",attempt:1,value:{items},mode:"mock"});
  }
  if(condition==="shared" || condition==="forgotten"){
    hear("prior","我答应把纸桥作为暗号。",[{kind:"promise",quote:"我答应"}]);
    const ticket={timeline:s().timeline,id:"v-prior",task:"express"};
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{text:"嗯。",refs:[]}});
    e.advanceVirtual(7*86400000);
  }
  if(condition==="reading") e.advanceVirtual(7*86400000);
  hear("sample",input,condition==="refused"?[{kind:"arrange",quote:input}]:[],condition==="refused"?{type:"offer",key:"read"}:null);
  const frame=s().turns.sample!.frame;
  if(!frame) throw Error("实验帧没有实际结算");
  return {frame,receipt:s().turns.sample!.receipt!.disposition};
}
const example=[{player:"买到书啦？",reply:"昨天买了本书，先让我看完这页。"}];
export function renderArm(arm:string,frame:Frame,input:string,
  history:{player:string;reply:string}[]=[],inputBudget=8192,receipt="已听到这句话。", scope?: SpeechScope) {
  const compact=frame.profile.slice(1,5).map(line=>line.replace(/（[^）]*）/gu,""));
  let personality:string[];
  switch(arm){
    case "A": personality=["说到兴趣，"+compact[0]+"。平时的习惯有"+compact[1]+"。看重的是"+compact[2]+"。性情上"+compact[3]+"。"];break;
    case "B": personality=compact;break;
    case "C": case "D": personality=dialogueProfile(mio, frame.profile).slice(1,5);break;
    default: throw Error("未知实验臂");
  }
  const data:Record<string,Json>={profile:[frame.profile[0]!,...personality,...frame.profile.slice(5)],...speechInput(input,scope),topic:"",
    receipt,recent:[...frame.recent,...history].slice(-2),evidence:[...frame.evidence]};
  if(arm==="D") data.fictionalExamples={scope:"以下为虚构语言示例，不属于本人的经历，不可引用。",dialogue:example};
  return fitRequest({defaults:{...flashSettings,inputBudget,maxOutput:128}},{task:"express",data});
}
