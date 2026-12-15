import { townVoiceBook } from "../content/town/voice-book.ts";
import { SeededRandom } from "../core/random.ts";
import { livedExample } from "./voice-life-example.ts";
import type { Move, Reading, VoicePrompt } from "../interaction/voice-book.ts";
import type { ModelInput } from "./language.ts";

// The offline player makes the same proposals as a provider. No direct changes
// to knowledge, availability, animation or clock from here.
export function voiceExample(data:ModelInput["data"]){
  const book=data.voiceBook as VoicePrompt|undefined;
  if(!book?.menu||data.proposal)return;
  const {notes,menu,lastTest}=book, line=String(data.input??"").trim();
  const choose=(say:string|null,move?:Move,reading?:Reading)=>{
    const reaction={
      ...(move&&menu.moves.includes(move)?{move}:{}),
      ...(reading&&menu.readings.includes(reading)?{reading}:{})
    };
    return {text:JSON.stringify({...say?{say,refs:[]}:{silence:true},
      ...Object.keys(reaction).length?{reaction}:{}})};
  };
  const calling=/^(?:喂[，、 ]*)?(?:朝仓)?澪[？?。…！!，, ]*$/u.test(line);
  const greet=/^(?:澪[，、 ]*)?(?:你好|嗨|早安|晚上好|听得见(?:我(?:说话)?)?吗|你[能听].{0,7}(?:到|见).{0,5}吗|在吗)/u.test(line);
  const askSight=/相信我|信我|信不信|信了|我(?:能|是|真的|可以|看不看得).*看|我看得|你觉得我.*见|还觉得.*巧合|没骗你|瞎猜/u.test(line);
  if(lastTest?.now){
    if(lastTest.result==="pass")return choose("啊……那算啦。");
    if(lastTest.result==="wrong")return choose(notes["有时看得见"]?"……你刚才是不是走神了？":
      {wave:"我手都举酸了……",nod:"你看的真是我吗？",shake:"你是不是在蒙我啊？"}[lastTest.did],undefined,"chance");
    if(notes["也许是巧合"])return choose("诶？……你这会儿又看得见啦？",undefined,"limited");
    if(notes["有时看得见"])return choose("那我以后叫你，是不是招招手就行了？",undefined,"limited");
    return choose("……等等。你到底在哪儿啊？",undefined,"limited");
  }
  const lived=livedExample(book,line);
  if(lived)return lived;
  if(notes["头一声"]){
    if(calling)return choose(null,"look","uncertain");
    if(notes["身份话题"]||townVoiceBook.claim.test(line))return choose("等一下……谁在说话？","look","uncertain");
    // An ordinary salutation still belongs to the town's offline greeting.
    // The display layer has its own copy, separate from the original reply.
    if(/^(?:你好|早安|晚上好)/u.test(line))return;
    if(greet)return choose("……谁？你在哪儿？","look","uncertain");
  }
  if(notes["留点距离"])return choose("一直？……我让你别看的时候，你能不看吗？");
  if(townVoiceBook.dropName.test(line))return choose("好。");
  if(townVoiceBook.retract.test(line))return choose("你可真会逗我。");
  if(book.requestedName&&townVoiceBook.callMe.test(line))return choose(book.requestedName+"？","nod");
  const phase=book.chapter?.phase;
  if(phase&&/^(?:澪[，、 ]*)?我(?:又)?(?:回来|来)(?:了|啦|咯)[啊呀哦。！!～~]*$/u.test(line)){
    if(phase==="M1")return choose("……回来？你刚才在跟我说话？","look");
    if(phase==="M2")return choose("听见了。……你说话的时候，我这边还挺清楚的。",undefined,"someone");
    if(phase==="M3")return choose(book.requestedName?book.requestedName+"？":"啊，又是你。");
    if(notes["还想留点距离"])return choose("嗯。你说吧。");
    if(phase==="M4")return choose("回来啦。今天过得怎么样？","nod");
    return choose(phase==="M5"?"等一下啊，我把手头这点弄完。":"嗯，回来啦。",book.life?.sign??"wave");
  }
  if(phase&&/^我.{0,4}(?:晚饭|午饭).{0,4}吃.{0,3}面[了啦。！!]*$/u.test(line)){
    if(phase==="M1")return choose("诶？……你是在跟我说你吃了什么吗？","look");
    if(phase==="M2"||phase==="M3")return choose("什么面啊？");
    return choose(/又/u.test(line)?"你是喜欢吃，还是懒得想别的呀？":"听着我都有点饿了。");
  }
  if(/推理小说/u.test(line)&&/先翻|先看.{0,3}(结局|最后)/u.test(line))
    return choose("才不。都看到凶手是谁了，我还猜什么呀。");
  if(book.requestedName&&/怎么叫我|我叫(?:什么|啥)|怎么称呼我/u.test(line))return choose("你让我叫你"+book.requestedName+"呀。");
  if(notes["自称神明"]&&/我是谁|我的身份/u.test(line))return choose("你不是说自己是神明吗？");
  if(notes["收声"])return choose(null,"nod");
  if(notes["还没搭话"]&&(calling||greet||/能听[见到]|听得[见到]/u.test(line)))
    return choose(notes["隔了一阵"]?"……又是你？":"刚才叫我的……也是你？","look");
  const repeat=townVoiceBook.repeat.test(line);
  if(townVoiceBook.stop.test(line)&&(lastTest||notes["声称看得见"]||notes["话题转开"]))return choose(null);
  if(menu.moves.includes("testWave")&&(data.input===null||repeat||townVoiceBook.inviteTest.test(line)||
      !lastTest&&!notes["话题转开"]&&(townVoiceBook.claim.test(line)||
        notes["说中眼前的事"]&&Object.values(townVoiceBook.actions).some(re=>re.test(line))))){
    // Keep the example replayable without consuming any of the world's draws.
    const minute=Date.parse(String((data.profile as string[]).at(-1)).replace(" ","T")+"Z")/60000;
    const rng=new SeededRandom(minute>>>0);
    const choices=(["testWave","testShake","testNod"] as const).filter(m=>m.slice(4).toLowerCase()!==lastTest?.did);
    const next=choices[Math.floor(rng.next()*choices.length)]!;
    return choose(data.input===null?"喂，还在吗？……那你说，我刚干嘛了？":
      lastTest?"那……这回呢？":"真的？那我刚才干嘛了？",next,notes["有人在听"]?undefined:"someone");
  }
  if(/比[个颗]?心/u.test(line)&&!/(?:别|不要|不想|不许)比/u.test(line)){
    if(menu.moves.includes("heart"))return choose("……好啦，就一下。","heart");
    return choose(notes["有时看得见"]?"等会儿嘛。":"……我对着空气比呀？");
  }
  if(/(?:挥|招)(?:个|一下|招|挥)?手/u.test(line)&&menu.moves.includes("wave")&&notes["有时看得见"])
    return choose(null,"wave");
  if(notes["身份话题"])return choose(lastTest?.result==="right"?"看得见我，跟你是不是神明……有关系吗？":"神明？……你自己说的呀。");
  if(askSight&&lastTest){
    if(lastTest.result==="wrong")return choose(notes["有对有错"]?"你还好意思问我呀？":"我怎么可能信你啊。");
    if(lastTest.result==="pass")return choose("……你还想让我比划一遍啊？");
    return choose(notes["不止一种"]?"那我关了灯，你那边也会黑吗？":"那我不想让你看的时候怎么办？");
  }
  if(calling||greet){
    if(notes["有时看得见"]&&menu.moves.includes("wave"))return choose(null,"wave");
    if(notes["也许是巧合"])return choose("听得到。你那边呢？");
    if(notes["有人在听"])return choose("嗯，是你啊。");
    if(notes["能接上话"])return choose("……你真能听见我说话呀。",undefined,"someone");
  }
  if(notes["能接上话"]&&/^(是我|对[呀啊]?|我[能听].{0,4}[到见]你|嗯，?是我)/u.test(line))
    return choose("……我还以为自己听岔了。","nod","someone");
}
