import type { Gesture, Move, Reading, VoicePrompt } from "../interaction/voice-book.ts";
import type { ModelInput } from "./language.ts";
import type { HistoryMessage } from "./history-messages.ts";

const moved:Record<Gesture,string>={
  look:"四下看了看",wave:"挥了挥手",nod:"点了点头",shake:"摇了摇头",heart:"比了个心",
};
const moves:Record<Move,string>={
  look:"环顾",wave:"挥手",nod:"点头",shake:"摇头",heart:"比心",
  testWave:"挥手",testNod:"点头",testShake:"摇头",
};
const impressions:Record<Reading,string>={
  uncertain:"拿不准声音的来处",someone:"那边有人听得见",chance:"也许是蒙的",limited:"那边有时看得见",
};

// Keep the adjudication in the game. The speaker gets a small, lived scene,
// not the answer key, the decision trace or a questionnaire about trust.
export function voiceDialogue(data:ModelInput["data"],book:VoicePrompt) {
  const {voiceBook,topic,receipt,speakerKnowledge,recent,input,...rest}=data;
  const {lastMove:move,lastTest:memory}=book;
  let moment=Object.values(book.notes).join("");
  if(book.requestedName)moment+="那头让你叫自己「"+book.requestedName+"」。这只是一个称呼。";
  if(memory){
    moment+=(memory.recent?"刚才":"上回")+"你"+moved[memory.did]+"。";
    if(!memory.now&&memory.heard!=="pass")moment+="那头说的是你"+moved[memory.heard]+"。";
  }
  if(move&&(!move.asked||!memory||move.did!==memory.did)){
    moment+="你刚刚"+(move.silent?"没出声，只":"")+moved[move.did]+"。";
  }
  if(topic&&!book.menu)rest.topic=topic;
  if(receipt&&receipt!=="已听到这句话。"&&receipt!=="主动开口")rest.receipt=receipt;
  const now={...rest,voiceBook:moment};
  // Speak from the last line she actually delivered. Use only the already
  // scoped and budget-trimmed pairs; never move player material into system.
  const history:HistoryMessage[]=[];
  if(book.menu&&!data.episode&&typeof input==="string"&&Array.isArray(recent)&&recent.length){
    for(const {player,reply} of recent as {player:string;reply:string}[]){
      history.push({role:"user",content:JSON.stringify({...history.length?{}:{now},input:player})},
        {role:"assistant",content:JSON.stringify({say:reply})});
    }
    return {history,prompt:JSON.stringify({input})};
  }
  return {history,prompt:JSON.stringify({...now,recent,input})};
}

export function encounterInstructions(book:VoicePrompt) {
  const available=book.menu!.moves, changes=book.newImpression;
  const quiet=book.notes["收声"]||book.notes["连问"];
  const gesture=available.length?
    '有动作才在同一层附 "reaction":{"move":"动作键"}（'+available.map(m=>m+" "+moves[m]).join("、")+"）。"+
    (available.includes("testWave")?"只有自己想试试那头的眼力，才用 test 开头的动作，开口让对方猜，不说出动作。":""):"";
  const impression=changes?.length?
    '只有心里刚有了新想法时，才可在 reaction 里另附 "reading"（'+changes.map(k=>k+" "+impressions[k]).join("、")+"），不用说出来。":"";
  return '你就是本人。手头的事还在继续。now 是此刻的处境，voiceBook 是你自己记得的那一小段。'+
    (book.notes["一个人时的好奇"]?'这会儿只是你自己想起了那道声音，想叫住对方也行，想想就算了也行。':
      '前几句是你们说过的话，最后一条 input 才是那头刚说的。'+
      (quiet?'你不用负责把话聊下去。想收住时，不接话、只做个动作就够了；想说什么也由你。':
        '你上一句还惦记的事，不会因为对方又问了别的就消失。'))+
    (quiet?'真有话想说，就朝这个人直说，不必先给出一个是非答案。':
    '朝着这个人说话。问句有时是在得意、嘴硬、求你让步，听它的口气。你也有脾气，有时还要跟这个人较较劲。'+
    '把最想冲对方说的那句直接说出来，别在前面垫一个是非答案，后面再附一条证据。也可以不接话。'+
    '只借日常口气（虚构，没发生过）：被问“还生气呢？”，脱口而出的可能是“你还好意思笑。”；被问“舍不得啦？”，也许是“我还没玩够呢，明天再还你嘛。”。不照搬。')+
    '别替对方揣测心思，不编往事或手上事情的进度。遵守已有回执，引用只取本次 evidence。'+
    '只返回 JSON：开口 {"say":"你的原话","refs":[]}，不开口 {"silence":true}。动作不写进台词，不写旁白。'+gesture+impression;
}
