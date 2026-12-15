import { townVoiceBook as book } from "../content/town/voice-book.ts";
import { duelResult, handNames, motifNames, signNames } from "../interaction/voice-scenes.ts";
import type { Reaction, VoicePrompt } from "../interaction/voice-book.ts";

type Lived=NonNullable<VoicePrompt["life"]>;

// The short transcript may contain both answers even if only one older
// quote was selected. Never search the whole save or the girl's own reply.
const visibleWords=(h:Lived)=>[
  ...h.recall.filter(e=>e.kind==="words").map(e=>e.quote),
  ...h.exchanges.map(e=>e.input)
];
const subject=(s:string)=>s.replace(/的$/u,"").replace(/^(?:我的|我家的?)(?=小[猫狗])/u,"");
function statedFact(text:string){
  const fact=/^(?:(?:只告诉你|记住|你记着)[，,：:])?([\p{L}\p{N}]{1,14}?)(生日|颜色)(?:是|在)([\p{L}\p{N}]{1,12})[。！!]*$/u.exec(text);
  if(!fact)return;
  const owner=subject(fact[1]!),field=fact[2]!,value=fact[3]!;
  const form=field==="生日"?/^[一二三四五六七八九十〇零0-9]{1,2}月[一二三四五六七八九十廿〇零0-9]{1,3}[日号]$/u:
    /^[\p{Script=Han}]{1,5}色$/u;
  if(!form.test(value))return;
  const pet=/^小([狗猫])([\p{L}\p{N}]{1,6})$/u.exec(owner);
  return {owner,field,value,pet};
}

// A common topic isn't enough. Match one explicit subject and attribute;
// incompatible or ambiguous answers stay unanswered in the offline example.
function statedDetail(h:Lived,line:string,detail:string){
  if(line.match(/生日|颜色/gu)?.length!==1)return;
  const asked=subject(line.slice(0,line.indexOf(detail))
    .replace(/^(?:那|诶，)?(?:你?(?:还?记得|记不记得|知道))?/u,"").replace(/(?:是)?(?:什么|哪种)$/u,""));
  const favourite=(s:string)=>/^我最?喜欢$/u.test(s);
  const words=visibleWords(h);
  // Resolve which pet the bare name could refer to before choosing a field.
  // A heard name or any supported fact can identify a pet, even without this field.
  const species=new Set<string>();
  for(const text of words){
    if(!text)continue;
    const pet=statedFact(text)?.pet ?? /^(?:(?:只告诉你|记住啦?|你记着)[，,：:])?(?:我(?:家|的|(?:小时候|以前)?养过?的?)?)?(?:那|一)?只?小([狗猫])(?:也)?叫([\p{Script=Han}]{1,6})[。！!]*$/u.exec(text);
    if(pet&&pet[2]===asked)species.add(pet[1]!);
  }
  if(species.size>1)return null;
  const answers=new Set<string>();
  for(const text of words){
    const fact=text&&statedFact(text);
    if(!fact||fact.field!==detail)continue;
    const {pet,owner,value}=fact;
    const matches=pet?asked===owner||asked===pet[2]:
      detail==="生日"?owner==="我"&&asked==="我":favourite(owner)&&favourite(asked);
    if(matches)answers.add(value);
  }
  if(answers.size===1)return [...answers][0];
}

// Offline proposals. The simulation checks each one with the same menu and
// receipts as an online player. These lines never enter the live instructions.
export function livedExample(v:VoicePrompt,line:string){
  const h=v.life, menu=v.menu;
  if(!h||!menu)return;
  const w=book.life, p=h.choice, name=v.requestedName, notes=v.notes;
  const make=(say:string|null,r:Reaction={})=>{
    if(r.reading&&!menu.readings.includes(r.reading))delete r.reading;
    if(r.move&&!menu.moves.includes(r.move))delete r.move;
    return {text:JSON.stringify({...say?{say,refs:[]}:{silence:true},...Object.keys(r).length?{reaction:r}:{}})};
  };
  const can=(game:NonNullable<Reaction["offer"]>)=>menu.offers?.includes(game);
  const invite=()=>make(h.occasion==="play"?"上回那局不算……再陪我玩一局嘛。":"一二三，一起出哦。",{offer:"duel"});
  if(p){
    if(p.answer==="pass")return make(null,{move:"nod"});
    switch(p.game){
      case "duel":{
        const outcome=duelResult(p.hers,p.answer);
        const again=can("duel")&&outcome!=="她赢";
        return make(outcome==="平手"?"……你怎么也出"+handNames[p.hers]+"呀？"+(again?"再来！":""):
          outcome==="你赢"?(again?"等一下，我刚刚手慢了……再来一把嘛。":"啊，慢了一拍。"):
          "嘿。刚才是谁说一起出的？",{...again?{offer:"duel"}:{},reading:"familiar"});
      }
      case "signal":return make(p.answer==="wave"?"像这样？那你看到就叫我一声。":"嗯。以后就这么叫你。",{move:p.answer,reading:"familiar"});
      case "visit":return make(p.answer==="early"?"好。那我吃完饭听听你在不在。":"那我先把作业写了。明晚见。",{move:"nod"});
      case "sketch":return make(p.answer==="cat"?"尾巴就这样……绕到前面来好了。":p.answer==="cup"?"热气要怎么画才像呢……":"我想把窗框也画进去。");
    }
  }
  if(h.occasion==="return")return make(name?name+"，刚才那句……你还想说吗？":"刚才你找我来着？我现在有空了。",{move:"look"});
  if(h.occasion==="visit")return make(name?name+"？……你来了吗？":"……喂？说好今晚的，没忘吧？",{move:h.sign??"look"});
  if(h.occasion==="play"&&can("duel"))return invite();
  if(h.occasion==="revisit"){
    const words=h.recall.find(e=>e.chosen)?.quote;
    if(words&&/小狗/u.test(words))return make("你说的那只小狗，耳朵是竖着的还是耷拉着的呀？");
    return make(name?name+"，还有件事想问你。":"诶，上回你说的那件事……后来呢？");
  }
  if(h.occasion==="hello"){
    if(h.sign&&menu.moves.includes(h.sign))return make(null,{move:h.sign});
    return make(name?name+"，今天也在呀？":"……在吗？就，想叫你一声。",{move:"wave"});
  }
  if(h.occasion==="picture"&&menu.show)return make("这页。……你挑的，认得出来吗？",{show:true});
  if(notes["雨声"]){
    if(menu.readings.includes("power"))return make("……等一下。你刚才怎么知道的？",{reading:"power",move:"look"});
    return make("咦？跟你刚才说的不一样嘛。",{reading:"natural",move:"look"});
  }
  if(notes["约定改了"]&&w.cancel.test(line))return make("那你忙吧，我就不等啦。");
  if(notes["如约出现"]&&/我来了|来了来了|在吗|澪|还记得|晚上好|到了/u.test(line)){
    return make(name?name+"！我还以为你忘了呢。":"真来了啊。……我才没一直等你。",{reading:menu.readings.includes("friend")?"friend":"kind",move:h.sign??"wave"});
  }
  if(notes["先不打扰"]&&book.literal.quiet.test(line))return make("嗯。你想说话了再叫我。",{move:"nod"});
  if(w.press.test(line)&&(menu.readings.includes("pushy")||notes["不想被摆布"]))
    return make(notes["想自己待会儿"]?"我刚才说了不想让你看。":"我又不是非得听你的。",{reading:w.boundary.test(line)?"space":"pushy",move:"shake"});
  if(w.care.test(line)&&w.boundary.test(line))return make("那等我叫你了，你再看。",{reading:"comfortable"});
  if(w.askToLook.test(line)&&h.recall.some(e=>e.kind==="reply"&&w.ownBoundary.test(e.quote!)))
    return notes["想自己待会儿"]?make("等我叫你吧。",{move:"shake"}):
      make("还真有先问我啊。……嗯，现在可以。",{reading:"comfortable",move:"nod"});
  if(notes["想自己待会儿"]&&/(?:看|比心|猜拳|挥手)/u.test(line))return make("我想先自己待一会儿。",{move:"shake"});
  if(w.care.test(line)&&!notes["收声"])return make("……嗯。让我自己试试看。",{reading:"kind"});
  if(menu.later&&/等你(?:忙完|写完|有空)|忙完再|一会儿再说|待会儿再说|晚点再说/u.test(line))
    return make("那等我一会儿。",{later:true});
  if(can("duel")&&w.play.test(line))return invite();
  if(can("visit")&&w.next.test(line))return make("明晚呢？七点以后，还是八点半以后？",{offer:"visit"});
  if(can("signal")&&w.sign.test(line))return make("那我下次想找你……点点头还是挥挥手？",{offer:"signal"});
  if(can("sketch")&&(h.occasion==="draw"||/画|题材|速写|帮你选/u.test(line)))
    return make("这页还空着呢。帮我挑个好画一点的？",{offer:"sketch"});
  if(menu.show&&w.memory.picture.test(line))return make("……只给你看这一页哦。",{show:true});
  if(h.forgotten)return make("嗯，那我们说别的。");
  if(notes["自称神明"]&&notes["也许有本事"]&&/神明|身份/u.test(line))
    return make("你倒是先跟我说说，那次窗外是怎么回事呀？");
  if(notes["有些相信自称"]&&/神明|谁|身份/u.test(line))return make(name?"我还是想叫你"+name+"。":"那也得让我自己慢慢想啊。");
  if(notes["也许有本事"]&&w.memory.weather.test(line))return make("你一说完，外头就变了……我到现在还会想这件事。");
  // A leading question isn't evidence. The offline examples must also
  // decline a nearby but unrelated memory (a pet's name isn't its birthday).
  const question=/[？?]|几月|几号|哪天|什么时候|(?:什么|哪种)颜色|叫什么|叫啥|记得|来着|[呢吗]$/u.test(line);
  const detail=question&&/生日|颜色/u.exec(line)?.[0];
  const unsure=()=>make(detail==="生日"?"唔……我想不起来。几月几号呀？":"这个我不太确定……你愿意告诉我吗？");
  if(detail){
    const value=statedDetail(h,line,detail);
    if(value===null)return make("你说的是哪一只呀？");
    return value?make(value+"呀。"):unsure();
  }
  if(w.preference.test(line)&&h.taste)return make(h.taste==="草莓牛奶"?"诶，我也喜欢。尤其是冰过的。":h.taste+"？我记住了。");
  if(w.dislike.test(line))return make("啊，那我不照以前的给你挑啦。");
  if(menu.remember&&/记住|记着|别忘|只告诉你|你要记得/u.test(line))return make("好。这句我会记着的。",{remember:true});
  if(h.sign&&w.memory.signal.test(line))return make("是这样吧？",{move:h.sign});
  if(w.memory.taste.test(line)&&/喜欢|口味|爱吃|爱喝|偏爱|给我挑|给我买|给我留哪个/u.test(line)){
    const taste=h.recall.find(e=>e.kind==="taste");
    if(taste&&/给我留/u.test(line))return make(taste.quote+"呗。……那我吃什么呀？");
    if(taste?.old)return make("那会儿你说的是"+taste.quote+"。后来不是改口了嘛。");
    return make(taste?"你上次说的是"+taste.quote+"。怎么，换口味啦？":"……我没把握，怕给你挑错。");
  }
  if(v.statedName&&/(?:我|自己)叫(?:什么|啥)|我的名字/u.test(line))return make("你说你叫"+v.statedName+"呀。");
  if(name&&/怎么叫我|我叫(?:什么|啥)|怎么称呼我/u.test(line))return; // ordinary nickname answer
  const askName=/叫什么|叫啥|名字/u.test(line);
  if(askName&&question){
    const species=line.match(/[狗猫]/gu);
    if(!species||new Set(species).size!==1)return unsure();
    const names=new Set<string>();
    for(const text of visibleWords(h)){
      if(!text)continue;
      const pet=/^(?:(?:只告诉你|记住啦?)[，,：:])?(?:我(?:家|的|(?:小时候|以前)?养过?的?)?)?(?:那|一)?只?小([狗猫])叫([\p{Script=Han}]{1,6})[。！!]*$/u.exec(text)
        ??statedFact(text)?.pet;
      if(pet&&pet[1]===species[0])names.add(pet[2]!);
    }
    return names.size===1?make([...names][0]+"呀。……我没叫错吧？"):unsure();
  }
  for(const e of h.recall){
    if(e.kind==="reply"&&w.memory.reply.test(line))return make((e.first?"第一句啊……":"我那天说的是……")+"「"+e.quote+"」");
    if(e.kind==="firstHeard")return make("我头一次听见的？「"+e.quote+"」");
    if(e.kind==="duel"&&/上次|那局|上一局|谁赢|出的是|第一次/u.test(line))return make(e.text.replace("那头","你"));
    if(e.kind==="words"&&w.recall.test(line))return make("你那天说的那句……「"+e.quote+"」");
    if(e.kind==="sight"&&/第一次|上次|当时|上回/u.test(line))return make(e.text.replace("那头","你"));
    if(e.kind==="sketch"&&w.memory.sketch.test(line)){
      const what=Object.values(motifNames).find(x=>e.text.includes(x));
      if(what)return make("你挑的是"+what+"呀。");
    }
    if(e.kind==="visit"&&/几点|说好|碰头|约定|记得/u.test(line)){
      if(notes["约定改了"])return make("你后来说来不了，我们就没约了呀。");
      if(notes["如约出现"])return make("说好了晚上见，你真的来了。");
      return make(e.text.replace("说好","我们说好"));
    }
  }
  if(h.missing&&question&&/记得|说过|告诉过你|我让你记/u.test(line))return unsure();
  if(notes["朋友"]&&/今天怎么样|过得怎么样|澪[。？?！!]*$/u.test(line))return make(name?name+"，你听我说。":"嗯？你来得倒巧。",{move:h.sign??"wave"});
  if(h.sign&&/暗号/u.test(line))return make(signNames[h.sign]+"，还记得吧？");
}
