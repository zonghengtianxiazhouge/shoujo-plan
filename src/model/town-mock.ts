import { townDiary } from "../content/town/diary.ts";
import { voiceExample } from "./voice-example.ts";
import { localSceneHearing, localSceneVoice } from "./town-scene-mock.ts";
import { interactionMock } from "./interaction-mock.ts";
import type { Evidence, ModelInput } from "./language.ts";
import type { TaskPort } from "./tasks.ts";
import { speakerConfideTopic } from "../interaction/speaker-knowledge.ts";
import { confideTopic, shareTopic } from "../interaction/relationship.ts";

const plain=(value:string)=>value.replace(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} /,"");
// Attribution belongs in the spoken line; the memory channel belongs in
// the evidence. Preserve quotes (including words that look like labels).
function remembered(line:string){
  const heard="来话（是对方的说法）：",said="我当时说过（不代表事实已证实）：";
  if(line.startsWith(heard))return "我记得你说过："+line.slice(heard.length);
  if(line.startsWith(said))return "我记得自己当时这么说："+line.slice(said.length);
  if(line.startsWith("亲历："))return line.slice(3).replace(/^完成了(.+)$/,"嗯，那次我做的是$1。");
  return line.replace(/^目击：/,"我那时看见，").replace(/^收到通知：/,"我收到的通知是，")
    .replace(/^([^：]+)转述：/,"$1跟我说，");
}
function localPage(data:ModelInput["data"], preserveMemory:boolean) {
  const evidence=(data.evidence??[]) as Evidence[];
  const page=townDiary(String(data.day),(data.profile??[]) as string[],evidence);
  // The original live/explicit day pass already recorded this derived memory.
  // Keep that behavior; merely returning after absence must NOT invent one.
  const lived=preserveMemory ? evidence.slice().reverse().find(e=>/^(亲历|目击|收到通知)：/.test(plain(e.text))) : undefined;
  if(lived)page.summaries=[{text:lived.text,refs:[lived.ref]}];
  return {text:JSON.stringify(page)};
}
export const townProgramDiary:TaskPort={async respond({task,data}){
  if(task!=="daily")throw Error("此离线处理仅供日记使用");
  return localPage(data,false);
}};

// Local dialogue is deliberately narrower than a model turn. It receives
// neither a proposed action nor a private memory/appointment to act on.
export const townOffline:TaskPort={async respond(r){
  if(r.task==="daily")return townProgramDiary.respond(r);
  if(r.task==="understand")return {text:JSON.stringify({items:[],scope:"personal"})};
  if(r.task!=="express"||typeof r.data.input!=="string")throw Error("离线示例只回应玩家新发来的话。");
  const text=/你好|早安|晚上好/.test(r.data.input)?"嗯，你好。你想说什么？":
    /分享|说件/.test(r.data.input)?"好，你说。我在听。":"嗯，我听见了。";
  return {text:JSON.stringify({text,refs:[]})};
}};

// Synthetic scene decisions are inputs for isolated component studies only.
export const townInteractionMock:TaskPort = { async respond(request) {
  const { task,data }=request;
  const evidence=(data.evidence??[]) as Evidence[];
  if(task==="daily") return localPage(data,true);
  const episode=task==="understand"?localSceneHearing(data):task==="express"?localSceneVoice(data):undefined;
  if(episode)return episode;
  if(task==="express"&&data.voiceBook&&data.topic!==speakerConfideTopic&&data.topic!==confideTopic){
    const result=voiceExample(data);
    if(result)return result;
  }
  if(task==="express" && data.unconfirmedPast!==true && data.outside!==true){
    const input=typeof data.input==="string"?data.input:"";
    const profile=data.profile as string[];
    const matching=evidence.find(e=>["千夏","莉奈","诗织","作业","流言","开支","小说"].some(word=>input.includes(word)&&e.text.includes(word)));
    const recollection = matching && plain(matching.text);
    const recalled = recollection && (data.speakerKnowledge===1 ?
      remembered(recollection) : "我记得的是："+recollection.replace(/^.*?：/,""));
    const receipt=String(data.receipt??"");
    if(receipt!=="已听到这句话。" && data.input!==null)return interactionMock.respond(request);
    const say=data.input===null ? ((data.topic===confideTopic || data.topic===speakerConfideTopic)?"我有件心事，你现在方便听一会儿吗？":
      data.topic===shareTopic?"今天有件事，我想找人说一说。":"现在有空说两句吗？") :
      recalled ? recalled :
      /在做什么|忙什么/.test(input) ? (profile[10]==="暂时空闲"?"没忙什么。": "我这会儿在"+profile[10]!.split("、")[0]!.replace(/^在/,"")+"。") :
      /你好|早安|晚上好/.test(input) ? "嗯，你好。你想说什么？" :
      /分享|说件/.test(input) ? "好，你说。我在听。" : "嗯，我听见了。";
    return {text:JSON.stringify({say,refs:matching?[matching.ref]:[]})};
  }
  return interactionMock.respond(request);
}};
