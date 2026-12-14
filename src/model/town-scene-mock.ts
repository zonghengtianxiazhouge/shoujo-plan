import { supportsIdea } from "../content/town/scene-conversation.ts";
import { shortTime } from "../content/town/retry-time.ts";
import type { RecalledTime } from "../content/town/appointment-question.ts";
import { askingBack, askingMealStatus, checkingTime, guessed, recallingWords, whenAsked } from "../content/town/event-references.ts";
import { claims } from "../content/town/stories.ts";
import { bookPrice, weekEnvelope } from "../content/town/stock.ts";
import { quotedNote,type Slip } from "../content/town/notebook.ts";
import type { CounterSlip } from "../content/town/counter-slip.ts";
import { askForReceipt } from "../content/town/payment.ts";
import { bookmarkClue,mioPart } from "../content/town/moments.ts";
import type { bookmarkPage } from "../content/town/bookmark.ts";
import type { Gate } from "../content/town/return-word.ts";
import type { ModelInput } from "./language.ts";

// Local mode speaks the same protocol as a provider. It has no access to actors,
// schedules, private explanations or story flags beyond the prepared request.
const attempts:[string,RegExp,string][]=[
  ["memo",/便签|纸条|页边|便笺|小纸片/,"好。我先抄这一句，下面空一行……等有下文了，我来接着写。"],
  ["reserve",/(留|预留).{0,12}(饭钱|伙食|吃饭|生活费)|(饭钱|伙食|吃饭|生活费).{0,8}(留|搁着|放一边)/,
    "嗯。午饭加上晚饭的材料，一周先留 "+weekEnvelope+" 元。剩下的才拿来花。"],
  ["follow",/(有了?|下[次回]|下一[次回]|之后|以后|再|等|回头|到时候|后来|进展|结果|读到|看到|翻到|找到|知道|完|结束|挂断).{0,22}(告诉我|跟我说|和我说|让我知道|说给我听|跟我讲|和我讲|跟我聊|报个信|来找我)/,
    "好。等有了下文我来找你。没成也说。"],
  ["again",/再试(一试|一次|试|下)|改天再|再找.{0,4}时间|另找.{0,4}时间|换个时间|再来一[遍次]|再去(找|问|谈|试|一趟|一次)|再约一次|重约|重新(来|约|试)/,
    "那我换个时间再试试。这次先看看排不排得开。"],
  ["time",/(明天|改天|要不|不如|给|为|试着|可以|下次).{0,12}(留|腾|抽|安排).{0,6}(时间|空|一会儿?)/,
    "好呀。明天给自己留一小段时间。先看看能不能排开。"],
  ["exchange",/(约|邀|问|找|跟|和).{0,6}诗织.{0,12}笔记/,
    "我去问问诗织吧。让她也挑一段喜欢的，我们换着看。"],
  ["review",/(先|不如|要不|试试|抽|找|留).{0,15}(补|理|看|翻|对|整理|复习).{0,7}(笔记|功课|作业|课本|练习册)|先复习一(下|会)|(把|先).{0,4}笔记.{0,3}(补一补|补上|理一理)/,
    "我把本子翻回去，先看看是从哪儿开始跟不上的。"],
  ["tutor",/(拿|带|[那这]道?).{0,8}(题|本子|笔记).{0,8}(问|找|请教)老师|(找|问问|请教|去问).{0,3}老师.{0,10}(题|答疑|补课|功课|讲|问)/,
    "我想拿着本子去问。光说没听懂，老师也不知道从哪讲起。"],
  ["count",/(先|抽|找|一起|留|要不|不如).{0,10}(算|理|记|列|做).{0,12}(饭钱|开支|吃饭|伙食|预算|生活费)|(饭钱|开支|预算|伙食|生活费).{0,7}(算一下|算一算|理一理|记下来)/,
    "我先算吃饭要用掉多少。剩下的再说。"],
  ["meal",/(用|拿|要不|自己|不如|今天|明天|先).{0,12}(做饭|做顿|做一顿|煮饭|煮一顿)/,
    "那我看看厨房里还剩什么。够的话，就自己做一顿。"],
  ["rest",/(先|今天|回家|要不|不如|抽空).{0,6}(歇|休息|缓一缓)/,
    "嗯……给自己留一会儿，坐下来缓口气也好。"],
  ["own",/((先|只|就|不妨|可以|不如).{0,9}(写|填|做|整理|记).{0,9}(你|自己|那栏|你的部分)|(先|只|就|不妨|可以|不如).{0,5}(自己|你那|你负责|你的).{0,8}(写|填|记|做)|留空|留给莉奈|莉奈.{0,7}留给她|只管.{0,6}(自己|你的))/,
    "嗯。我的我先写，写到她那一栏就停。"],
  ["recheck",/再.{0,5}(约|找|问).{0,6}(她|莉奈)|另找.{0,6}时间.{0,8}(分工|对一遍)|明天.{0,8}(和|跟|找)莉奈.{0,6}(核对|分工)/,
    "我再问她一次吧。这回先问她哪天有空。"],
  ["seat",/(约|问|邀请|喊|叫|找).{0,4}千夏.{0,12}(午饭|午餐|吃饭|坐|食堂|午休)|跟千夏.{0,6}(吃午饭|一起坐)|午休.{0,6}(约|找|叫)千夏/,
    "那我先问问千夏。就问她午休要不要一起坐会儿。"],
  ["teacher",/(跟|找|和|告诉|去问|请).{0,6}(班主任|老师).{0,12}(说|聊|谈|分组|分工)|单独.{0,4}(去找|问).{0,2}(老师|班主任)/,
    "我想单独跟老师说。在班上说，可能又要被打断了。"],
  ["bookmark",/(夹|放|做|留|插|加|折|标).{0,6}(书签|便签|纸条|记号|一页)|标.{0,4}(读到|那一?页)|把.{0,8}(那页|读到的).{0,6}(记|标|夹)/,
    "好呀，等我读到喜欢的地方，就夹张纸条。下次你来猜。"],
];
const whenFinished:Record<string,string>={
  "画画":"好。等我画完这张，就来叫你。",
  "给家里打电话":"嗯，等我打完电话就跟你说。",
  "去找班主任谈分组":"好呀。跟班主任谈完，我再来找你。",
  "去找老师补课":"好。补完课我就告诉你。",
  "一起聊聊那次疏远":"嗯。等我们聊完，我再来找你。",
  "一起交换读书笔记":"好呀。等我们换完笔记就跟你说。",
  "理一理下周的饭钱":"嗯，算完了我就来找你。",
};
const result=(obj:object)=>({text:JSON.stringify(obj)});
// Quote only short, complete turns in the final speaker packet, after the
// provider budget cut. Never promote a guess (or a quoted request) to fact.
function recallLine(data:ModelInput["data"],which:NonNullable<ReturnType<typeof recallingWords>>){
  const self=which==="reply";
  const quote=(line:string,ref?:string)=>{
    if(!line||line.length>48||/[\r\n]/.test(line)||recallingWords(line))return;
    if(which==="guess"&&!guessed(line))return;
    return result({say:(self?"我说的是「":"你说的是「")+line+"」",refs:ref?[ref]:[]});
  };
  if(Array.isArray(data.recent))for(const pair of [...data.recent].reverse() as {player:string;reply:string}[]){
    const found=quote(self?pair.reply:pair.player);
    if(found)return found;
  }
  const prefix=self?"我当时说过（不代表事实已证实）：":"来话（是对方的说法）：";
  if(Array.isArray(data.evidence))for(const e of data.evidence as {text:string;ref:string}[]){
    const content=e.text.replace(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} /,"");
    if(!content.startsWith(prefix))continue;
    const found=quote(content.slice(prefix.length),e.ref);
    if(found)return found;
  }
  return result({say:"唔……原话我一下子想不起来了。",refs:[]});
}
export function localSceneHearing(data:ModelInput["data"]){
  const quote=String(data.original);
  if(data.ideas&&typeof data.ideas==="object"&&shortTime(quote)){
    const keys=Object.keys(data.ideas);
    if(keys.length===1)return result({items:[{kind:"suggest",quote}],scope:"personal",idea:{key:keys[0]!,quote}});
    return;
  }
  const memo=quotedNote(quote);
  const request=memo?quote.split(/[「“"]/u)[0]!:quote;
  if(!data.ideas||/^(你)?(别|没|难道|到底|会不会|能不能告诉我)|你有没有|你已经|没有让|不是让|不准/.test(request))return;
  const menu=data.ideas;
  if(typeof menu!=="object")return;
  const hits=attempts.filter(([key,re])=>Object.hasOwn(menu,key)&&re.test(quote)&&supportsIdea(key,quote,quote)&&
    (!memo||key==="memo")&&(key==="again"||!/[吗么呢][？?。]?$/.test(request)));
  if(hits.length>1&&hits.some(a=>a[0]==="follow"))hits.splice(hits.findIndex(a=>a[0]==="follow"),1);
  if(hits.length===1)return result({items:[{kind:"suggest",quote}],scope:"personal",idea:{key:hits[0]![0],quote}});
}
export function localSceneVoice(data:ModelInput["data"]){
  if(!data.episode||data.outside)return;
  const {own,earlier,agreedToTry,sheet}=data.episode as {own:string;earlier?:string;agreedToTry?:string;sheet?:{澪:string;莉奈:string}};
  const {cameToTalk,ourIdea,reportBack,stage,activity,stillWaiting,daysAgo,sameMoment}=data.episode as {
    cameToTalk?:boolean;ourIdea?:boolean;reportBack?:boolean;stage?:string;activity?:string;stillWaiting?:boolean;daysAgo:number;sameMoment?:boolean;
  };
  const input=String(data.input??"");
  const paper=(data.episode as {paper?:Slip}).paper;
  const date=(data.episode as {arrangement?:{when:string;where:string;what:string;who?:string;previous?:string}}).arrangement;
  const {payment,comparePrice}=data.episode as {payment?:CounterSlip|null;comparePrice?:{paid:number;difference:number}|null};
  const last=sameMoment&&Array.isArray(data.recent)?data.recent.at(-1) as {player?:string;reply?:string}|undefined:undefined;
  const speaks=(say:string)=>{
    if(last?.reply===say){
      if(payment)say=say==="嗯，"+payment.paid+" 块。"?payment.paid+" 块，没记错。":"嗯，"+payment.paid+" 块。";
      else if(date&&whenAsked(input))say=date.when+"，"+date.where+"。";
      else if(paper?.myLine&&/便签|纸条|续写/.test(input))say="我添的那行？「"+paper.myLine+"」";
      else if(stillWaiting)say="我还记得。等有消息，我会来找你的。";
      else if(stage==="missed"||stage==="stopped")say="唔……我倒是还想再试一次。";
      else if(own!==say&&own.length>4)say=own;
      else say="嗯？你还想问哪儿？";
    }
    return result({say:reportBack&&cameToTalk&&!payment?"上回说好要告诉你的。"+say:say,refs:[]});
  };
  const {retry,retryIssue}=data.episode as {retry?:boolean;retryIssue?:string};
  if(retryIssue)return result({say:retryIssue,refs:[]});
  const proposal=data.proposal as {key:string;until?:Gate;receipt?:boolean;when?:string;timeIssue?:string}|undefined;
  if(proposal){
    const request=proposal.key==="memo"?input.split(/[「“"]/u)[0]!:input;
    const takeIdea=!/(必须|照我说的|听我的|就这么定了|不许拒绝|命令你)/.test(request);
    if(!takeIdea)return result({say:"等一下。怎么就替我定好了？",refs:[],takeIdea});
    if(proposal.timeIssue)return result({say:proposal.timeIssue,refs:[],takeIdea:false});
    const usual=attempts.find(a=>a[0]===proposal.key)![2];
    const choice=proposal.when&&shortTime(input)==="clock"?
      proposal.when.slice(-5):proposal.when;
    const accepted=choice?choice+"？"+(proposal.key==="again"?"那我再试试，看那会儿能不能腾出空来。":
      proposal.key==="time"?"好啊，我看看能不能把那一小段空出来。":
      proposal.key==="recheck"?"我再问问莉奈，那会儿能不能一起把分工表对一遍。":usual):
      proposal.receipt?"嗯，下回我再买的时候，记着看一眼小票，回来告诉你。":proposal.until?{
      answer:"嗯，等我读到谜底就叫你。……不准催我翻到最后哦。",
      clue:"好呀。等我再找到一条线索，就拿来给你看。",
      finish:whenFinished[activity??""]??"好。等我做完了，再来跟你说。",
      use:/吃完/.test(input)?"嗯，等我吃完就跟你说。":/喝完/.test(input)?"好，我喝完再跟你说。":"嗯。等用上了我再来跟你说一声。",
    }[proposal.until]:usual;
    return result({say:accepted,refs:[],takeIdea});
  }
  const recall=recallingWords(input);
  if(recall)return recallLine(data,recall);
  const {appointmentTime:clock,noAppointment}=data.episode as {appointmentTime?:RecalledTime;noAppointment?:boolean};
  const {inProgress}=data.episode as {inProgress?:"onWay"|"started"};
  if(noAppointment)return result({say:own,refs:[]});
  if(clock){
    const {kind,when,was,where}=clock;
    if(kind==="made")return result({say:"是 "+when+" 说好的。当时定的是 "+was+"。",refs:[]});
    if(kind==="start"||kind==="finish"){
      if(when)return result({say:(where?"在"+where+"，":"")+when+(kind==="start"?" 开始的。":" 结束的。"),refs:[]});
      if(stage==="missed"||stage==="stopped"||stage==="passed")return result({say:own,refs:[]});
      if(stage==="done")return result({say:"那次是办完了。具体几点我记不清了。",refs:[]});
      if(date&&!inProgress)return result({say:"还没开始呢。约的是 "+date.when+"。",refs:[]});
    }else if(when){
      const change=was&&kind==="changed"&&stage==="changed"?"时间改到 "+when+" 了。":
        was?"原来说好的是 "+was+"，后来改到 "+(was.slice(0,-5)===when.slice(0,-5)?when.slice(-5):when)+" 了。":
        (kind==="changed"?"那次没改时间，说好的是 ":"说好的是 ")+when+"。";
      const end=stage==="missed"?"不过那次没去成。":stage==="stopped"?"后来没做完。":"";
      return result({say:change+end,refs:[]});
    }
  }
  if((data.episode as {waitingForReceipt?:boolean}).waitingForReceipt)
    return speaks("还没呢。小票的事我记着的，等我再买了就告诉你。");
  if(askForReceipt(input)&&!askingBack(input)&&!stillWaiting){
    if(/降价|涨价|打折|便宜|几块才|低于|高于/.test(input))return speaks("下回什么价，我也得到了店里才知道。");
    return speaks("嗯？你想让我留意哪一笔呀？");
  }
  if(payment===null){
    if(/她|同学|莉奈|千夏|诗织/.test(input))return speaks("她付了多少，我就不知道啦。");
    if(/一共|总共|合计/.test(input))return speaks("加起来多少？唔……得把几笔账翻出来算算。");
    return speaks("这笔我说不准。你问的是哪一次呀？");
  }
  if(payment){
    const {item,shop,paid}=payment;
    const money=paid+" 块";
    if(comparePrice){
      const d=comparePrice.difference;
      const name=cameToTalk?"你上回问的"+(item.includes("食材")?"菜钱":item)+"，我记着呢。":"";
      const diff=(d>0?"多":"少")+"花了 "+Math.abs(d)+" 块。";
      if(!d)return speaks(name+"两次都是 "+money+"，没变。");
      const answer=name+"上回 "+comparePrice.paid+" 块，这回 "+money+"。"+diff;
      return speaks(last?.reply===answer?"比上次"+diff+"这回是 "+money+"。":answer);
    }
    if(comparePrice===null)return speaks("这次是 "+money+"。上回的？我手上就这一张。");
    if(/刚才.*说|再说一遍/.test(input))return speaks("嗯，"+money+"。");
    if(/为啥|为什么|怎么才|怎么只/.test(input))return speaks("我付了 "+money+"。怎么定的价，我就不清楚了。");
    if(/哪里|在哪|哪儿|小票/.test(input))return speaks("在"+shop+"买的。小票上写的是 "+money+"。");
    if(/不是|难道|记得|标价|便宜|贵了/.test(input))
      return speaks("咦？那天收的是 "+money+"，小票上也是这个数。");
    if(item.includes("食材"))return speaks("买菜花了 "+money+"，就买了一顿的量。");
    if(item==="推理小说")return speaks("那本呀，"+money+"。");
    if(item==="草莓牛奶")return speaks("那盒草莓牛奶，我买的时候是 "+money+"。");
    return speaks(item+"？那次花了 "+money+"。");
  }
  const {happened,afterCooking}=data.episode as {happened?:{when:string;where?:string}|null;afterCooking?:{when:string;own:string}};
  if(happened===null)return speaks("唔，那次我记不清了。");
  // A repeated question can change the phrasing, never the meal's state.
  // Choose from the current evidence first, before generic de-duplication.
  const statusAnswer=(answer:string,again:string)=>speaks(last?.reply===answer?again:answer);
  if(inProgress==="onWay"&&(!whenAsked(input)||clock))return statusAnswer("正往"+(date?.where??"那边")+"去呢。还没到。","还在路上呢。");
  if(inProgress==="started"){
    const now:Record<string,string>={
      "去找班主任谈分组":"正跟班主任说呢。等我讲完呀。",
      "给家里打电话":"电话还没挂呢。等一下哦。",
      "去找老师补课":"老师还在讲呢，等我一下。",
      "一起交换读书笔记":"正看她写的那一页呢。还没看完。",
      "理一理下周的饭钱":"正算着呢。再等我一下。",
      "做饭":"还在做呢。没出锅呀。",
    };
    return statusAnswer(now[activity??""]??"已经开始啦。还没结束呢。","还没完呢。等一下哦。");
  }
  if(afterCooking)return statusAnswer("嗯，"+afterCooking.own+"那时是 "+afterCooking.when+"。",
    "嗯，那顿是 "+afterCooking.when+" 吃完的。");
  if(happened){
    const where=happened.where==="澪的公寓"?"家":happened.where;
    const place=where?"在"+where:"";
    const begin=/开始|几点去|几点到/.test(input)?"几点开始的我没记。":"";
    const end=stage==="stopped"?"停下来的":activity==="画画"?"放下的笔":activity==="读小说"?"合上的书":
      activity==="去看电影"?"散的场":activity==="在咖啡厅坐坐"?"喝完的":activity==="给家里打电话"?"挂的电话":
      activity==="做饭"?"关的火":activity?.includes("买")?"结的账":activity?.startsWith("喝")?"喝完的":activity?.startsWith("吃")?"吃完的":"忙完的";
    const when=daysAgo===0?"今天 "+happened.when.slice(-5):daysAgo===1?"昨天 "+happened.when.slice(-5):happened.when;
    if(/在哪|哪儿|什么地方/.test(input)&&!/几点|几号|哪天|哪一天|什么时候|什么时间/.test(input)&&place)return speaks(place+"。");
    const back=/再往前|前一次|再上一次/.test(input)?"再往前那回":"";
    return speaks(begin+back+(place?place+"，":"")+when+" "+end+"。");
  }
  if(date&&whenAsked(input)){
    if(date.previous&&checkingTime(input))
      return speaks("嗯，原来是 "+date.previous.slice(-5)+" 开始"+(/完|结束/.test(input)?"，不是做完":"")+"。后来挪到 "+date.when.slice(-5)+" 了。");
    const when=date.previous?"时间挪过了，改到 "+date.when+"。":date.when+"。";
    return speaks(date.who?when+"我跟"+date.who+"说好在"+date.where+"见，"+date.what+"。":
      when+(date.where==="澪的公寓"?"那时我在家，打算":"我把这段时间空出来了，打算")+date.what+"。");
  }
  // A sheet and a player memo can be on the same page. Name the writer
  // before answering a vague “写的什么”; don't read out the wrong paper.
  if(sheet&&!/纸条|便签|便笺/.test(input)){
    if(/(她|莉奈).{0,13}(轻松|松.{0,2}口气|累不累|心情|紧张|怎么想|开心|高兴)/.test(input))
      return speaks("莉奈怎么想的，我还不知道。……我自己倒是松了口气。");
    if(/^(那|所以)?她呢[?？。！!]*$/.test(input))
      return speaks(/轻松|松.{0,2}口气|累|担心|心情|紧张/.test(last?.player??"")?"莉奈呀？我倒不知道她怎么想。这个得听她自己说。":"莉奈管"+sheet.莉奈+"。");
    if(/负责|那一?栏|[写填]的?是?(什么|啥)|做什么|干什么|怎么分/.test(input))
      return speaks("她写的是「"+sheet.莉奈+"」。我这边是"+sheet.澪+"。");
    if(/轻松|松.{0,2}口气|好点|累不累|没那么累/.test(input))
      return speaks("嗯。光是不用一直惦记着另一栏，就轻松不少。");
  }
  if(own===claims["lunch-sat"]){
    if(/和好|没事了|没矛盾|跟以前一样/.test(input))return speaks("还不太敢这么说。……不过，她坐到我对面的时候，我挺高兴的。");
    if(/你当千夏|你来演千夏/.test(input)&&/演|练/.test(input))return speaks("好，我演千夏哦。……「嗯，那还是坐上回那桌？」");
  }
  if(askingMealStatus(input)){
    if(activity==="做饭"&&daysAgo===0&&Array.isArray(data.profile)&&data.profile[10]==="吃自己做的饭")
      return statusAnswer("正吃着呢。还没吃完。","还没吃完呀。让我慢慢吃嘛。");
    if(activity==="吃自己做的饭"&&["tried","done","back","later"].includes(stage??""))
      return statusAnswer("我吃完了自己做的饭。","嗯，自己做的那顿，我已经吃完了。");
  }
  if(activity==="做饭"&&paper?.myLine&&["tried","done","back","later"].includes(stage??"")&&
    (/后来|然后|买的菜|食材/.test(input)||reportBack&&askingBack(input)))
    return speaks("开火啦。……你写的「"+paper.yourWords+"」，下面那行我也补上了。");
  // Only use what she experienced. The tag inside the player's book is
  // neither a message to her nor evidence that she knows who left it.
  if(activity&&stage&&!/她|同学|莉奈|千夏|诗织|下次|明天|打算|如果/.test(input)){
    const finished=["tried","done","back","later"].includes(stage);
    const paused=stage==="stopped";
    if((finished||paused)&&/谁.{0,5}[送给留]|[送给留].{0,5}谁|知道.{0,6}我.{0,3}[送给留]/.test(input)&&
       /电影|咖啡厅|做饭|牛奶|布丁|便当/.test(activity)&&!earlier?.includes("买"))
      return statusAnswer("谁留的呀？这个我还真不知道。","我不知道是谁。你知道吗？");
    if(activity==="去看电影"&&/看完|看了|散场|用上|怎么样了|后来|去了吗/.test(input)){
      if(paused)return statusAnswer("没看完呢。中途就停了。","那回没看到最后。");
      if(finished)return statusAnswer("看完啦，一直看到散场。","嗯，看到最后了。");
    }
    if((activity==="在咖啡厅坐坐"||activity==="喝草莓牛奶")&&/喝完|喝了|后来|那杯|那盒/.test(input)){
      if(paused)return statusAnswer("还没喝完呢。喝到一半就放下了。","那回没把它喝完。");
      if(finished&&activity==="喝草莓牛奶")
        return statusAnswer(stage==="later"||stage==="back"?"嗯，后来我喝完了草莓牛奶。":own,"那盒草莓牛奶呀，喝完啦。");
      if(finished)return statusAnswer(stage==="later"?"嗯。上回没喝完，这回慢慢喝完啦。":"嗯，喝完了。","喝完啦，一口也没剩。");
    }
    if(activity==="做饭"&&/用上|用掉|做完|做好|煮好|煮完|开火|关火/.test(input)){
      if(paused)return statusAnswer("还没做好呢。做到一半停了。","那顿没做完。");
      if(finished)return statusAnswer(own.includes("新鲜食材")?"做好啦。那份新鲜食材，我拿来做饭了。":"嗯，饭做好了。","做好了，已经关火啦。");
    }
  }
  if(/不是让你|没让你/.test(input)&&/诗织/.test(input)&&activity==="读小说")
    return speaks("噢。那我有点好奇了，你会挑哪段给她看？");
  if(paper&&!paper.myLine&&/便签|纸条|续|写的|写了|补了|留的/.test(input))
    return speaks("第一行是「"+paper.yourWords+"」。下面还空着呢，等我有进展再写。");
  if(paper?.postscript&&(cameToTalk||/便签|纸条|那道题|后来|结果|自己算/.test(input)))
    return speaks("你猜我拿什么盖住解法的？就你那张「"+paper.yourWords+"」。我自己算了一遍，找到卡住的地方了。");
  if(paper?.myLine&&(cameToTalk||/便签|便笺|纸条|续|写的|写了|补了|留的/.test(input)))
    return speaks("你写的是「"+paper.yourWords+"」。我在下面添了句：「"+paper.myLine+"」");
  if(activity==="去找班主任谈分组"){
    if(stage==="missed"&&own.includes("没来得及赶过去"))return statusAnswer(
      retry?"这次也没赶上，没谈成。":"那天我没来得及赶过去，没能去成。",
      retry?"又晚了一步，还是没谈成。":"等我想赶过去，已经来不及了。没谈成。");
    if(stage==="missed")return statusAnswer(retry?"这回也没能赶上，还是没跟班主任谈成。":"那回没腾出时间，没谈成。",
      retry?"嗯，又错过了。":"那次没能去成，时间没腾出来。");
    if(own===claims["teacher-listened"])return statusAnswer("谈过啦。老师听我说完，让我先把分工的记录留好。",
      "嗯，谈上啦。老师让我把做过的事一件件记下来。");
    if(stage==="done")return statusAnswer("嗯，跟班主任谈过分组的事了。","这回谈上了呀。");
    if(stage==="passed")return statusAnswer("没定下来呢。找老师的事，先缓一缓吧。","还没约好时间。");
  }
  if(retry&&date)return statusAnswer((date.previous?"又改了时间，换到 ":"这回我留的是 ")+date.when+"。还没去呢。",
    "还没呢。打算 "+date.when+" 再试一次。");
  if(stage==="missed"&&own.includes("没来得及赶过去"))return statusAnswer(own,"那天没赶上。"+own);
  if(stillWaiting&&/后来|下文|结果|进展|消息|怎么样|变化|答应我|回音|告诉我|跟我说/.test(input)){
    if(stage==="changed"&&date)return speaks("时间往后挪了，还没做完。说好要告诉你的，我记着呢。");
    return speaks("还没呢。有下文我会告诉你的。");
  }
  const motive=(data.episode as {motive?:string}).motive;
  if(motive&&/为什么|怎么想的|怎么突然|什么让你|是因为/.test(input))return speaks(motive);
  if(agreedToTry?.includes("莉奈")&&!input)return speaks("刚才说的那一栏，还是留给莉奈自己写吧。");
  if(agreedToTry?.includes("莉奈")&&/写|填|分工表|那张表|试了吗/.test(input))return speaks("我记着呢。等我坐下来写，就先填自己那一栏。");
  if(agreedToTry?.includes("小说")&&/书签|小说|纸条|便签/.test(input))return speaks("记得呀。等我再读一会儿，挑一页给你。");
  if(own===claims["sheet-left"]){
    if(/练|试着说|演一遍/.test(input))return speaks("那我试试。……莉奈，你先看看这几行，是不是跟你记的一样？");
    if(/原因|怎么|为什|因为|是不是|饿|故意/.test(input))return speaks("不知道。她走的时候，我还在看那张表，没来得及问。");
    if(/难受|不好受|心疼|担心|还好|辛苦|我在|陪你|没事|别急/.test(input))return speaks("嗯。就是……又只剩我对着那张表了。");
    if(cameToTalk)return speaks("表还没对完，她就先走了。……你说，我要是只写自己那一栏呢？");
    return speaks("跟莉奈对分工来着。表还没对完，她就先走了。");
  }
  if(own===claims["sheet-draft"]&&earlier===claims["sheet-left"])
    return speaks("她走以后，我把自己那几项抄在草稿上了。省得下次又说不清。");
  if(own===claims["sheet-own"])return speaks("写了。"+mioPart+"，我填了这两项。旁边的还是空的。");
  if(own===claims["sheet-shown"])return speaks("给莉奈看过了。她那栏我没动，得她自己来。");
  if(own===claims["sheet-return"])return speaks("我以为还得再问她一次呢。结果莉奈先问我，放学能不能把表再带过去。");
  if(own===claims["sheet-agreed"])return speaks("我跟莉奈约好了。放学后一起把那张表对一遍。");
  if(own===claims["work-split-mio"])return speaks("写完啦。她填她的，我填我的，这回一眼就能分清了。");
  if(own===claims["pact-in-class"])return speaks("用上啦。课上我先看了自己写的「"+mioPart+"」。……看到旁边也有字，才反应过来，图表不用我画了。");
  if(own===claims["class-pact-held"])return speaks("那张表？一直在用啊。这几次上课，我把自己那栏做完就可以停了。");
  if(own===claims["class-roster-held"])return speaks("老师核过名单以后，分组都有我了。连着好几次呢。");
  if(own===claims["class-peer-held"])return speaks("和我换笔记的同学，慢慢也熟了。最近好几次分组，我都没落单。");
  if(own===claims["book-window"])return speaks("那本要 "+bookPrice+" 元。我正想去看看……买完还得够吃饭才行。");
  if(own===claims["book-wait"]){
    if(earlier===claims["book-window"]&&/多少钱|几块|花了|付了|小票|价格/.test(input))
      return speaks("标的是 "+bookPrice+" 元。那趟没买，书钱没花出去。");
    return speaks("没买。把咱们说好的 "+weekEnvelope+" 元饭钱留出来，就不够了。下次再去看吧。");
  }
  if(own===claims["book-bought"]&&earlier===claims["book-wait"])return speaks("上回在书店没买的那本？这次我带回来了。");
  if(own===claims["book-bought"])return speaks("是推理小说。买回来了，还没想好要不要一口气看完。");
  if(own===claims["book-opened"])return speaks("读了一会儿。你看推理小说，会不会先去翻最后一页？");
  const page=(data.episode as {bookmark?:ReturnType<typeof bookmarkPage>}).bookmark;
  if(page?.answer)return result({say:page.answer,refs:[]});
  if(page?.hint){
    if(/提示|线索|小狗/.test(input))return speaks("留意一下门铃响的时候。"+page.hint);
    if(page.keepFolded)return speaks(page.folded?"嗯，纸条我折起来啦。你想再猜就慢慢猜。":"我自己还没读到呢。咱俩再猜一回？");
    if(page.folded){
      if(/我猜|说不定|会不会|是不是|也许|电池|八哥|猜对/.test(input))return speaks("真的就押这个啦？那……要不要我把纸条翻过来？");
      return speaks("门铃的谜底我读到了！你还想再猜一回，还是现在就听？");
    }
    if(/答案|谜底|谁按|真相/.test(input))return speaks("还没读到。可那只小狗连头都没抬，这就有点奇怪了。");
    if(/你猜|你觉得|你呢/.test(input))return speaks("我倒觉得，那声「叮咚」根本不在门外。");
    if(/电池|我猜|会不会|也许/.test(input))return speaks("嗯……那小狗为什么没跑去门口呢？");
    return speaks("还记得停电那晚的门铃吗？"+page.hint);
  }
  if(own===claims["book-marked"]){
    if(/答案|谜底|剧透|线索|提示/.test(input))return speaks("还没读到呢。先不往后翻，咱俩各猜一个？");
    if(/你.{0,4}(猜|觉得|认为|押|想的)|你呢|谁按的|换你|轮到你|你的猜法/.test(input))
      return speaks("我猜根本没人按。那声「叮咚」，说不定是从屋里传出来的。");
    if(/电池|备用电源/.test(input))return speaks("那倒是……我光顾着怀疑按门铃的那个人了。先不翻后面，等我读到那儿。");
    if(/我猜|也许|兴许|会不会|可能|我觉得|肯定|说不定|没准/.test(input))
      return speaks("先记你这一票。……可不许等我翻到后面了再改口呀。");
    return speaks("我把问题写在纸条上了。"+bookmarkClue+"……你先猜。");
  }
  if(own===claims["lunch-apart"])return speaks("以前我吃完了，千夏还在挑最后那一口。今天一看，旁边都没她了。");
  if(own===claims["lunch-agreed"])return speaks("约上了。嗯，就是一起坐坐。");
  if(own===claims["lunch-sat"])return speaks("这回千夏就坐在我对面。以后啊……还没说到那么远。");
  if(own===claims["lunch-return"])return speaks("你猜这次谁先问的？……千夏。她问午休还坐不坐一起。");
  if(own===claims["lunch-twice"])return speaks("又坐到一起了。这次是千夏叫的我。下次嘛，碰上了我再问她。");
  if(own===claims["study-outline"])return speaks(cameToTalk?"这道题我圈起来了。你说，先自己再算一遍，还是拿去问老师？":"有道题卡住了，我在旁边画了个圈。下回翻到就能看见。");
  if(own===claims["study-interrupted"])return speaks("那页没做完就合上了。圈的地方还在，翻回去倒是不难。");
  if(own===claims["study-help"])return speaks("我去问老师了。跟着讲的能听懂……等自己再做一遍才知道。");
  if(own===claims["exam-notice"])return speaks("老师通知要测验了。还好，没说是今天。");
  if(own===claims["budget-plan"])return speaks(ourIdea?"你说先算饭钱，我真去算了。哪几顿自己做会省一点，我也标了。":"我把下周的伙食开支比了一下，有几顿自己做划算。");
  if(own===claims["budget-tight"])return speaks(cameToTalk?"我拿着钱算了两遍。要顾着吃饭，想买的东西就得再等等。":"这几天吃饭的钱有点紧。有一顿没怎么好好吃。");
  // She can describe her own choice and the call, never its origin in the
  // player's pocket. Finishing a call alone doesn't imply a transfer.
  if(activity==="给家里打电话"&&(reportBack||/电话|打了|打过|打没|打完|家里|后来|结果|怎么样了|饭钱|伙食费/.test(input))){
    if(own===claims["family-help"])return statusAnswer("嗯，打过啦。跟家里说了说，这回又给我转了点伙食费。",
      "打了呀。饭钱的事说过了，钱也收到了。");
    if(stage==="passed")return statusAnswer("我还没想好要不要打。……这回先算啦。","那通电话？这次没定下来。");
    if(stage==="agreed"&&date)return statusAnswer("还没呢。我把时间空出来了，想跟家里说说。",
      "嗯，打算打。还没跟家里说呢。");
    if(stage==="missed")return statusAnswer("本来想打的，结果没腾出时间。","那回没打成。");
    if(stage==="stopped")return statusAnswer("打了，没说完就挂了。","那回电话没打完。");
    if(stage==="done")return statusAnswer("嗯，跟家里通过电话了。","打过了呀。");
  }
  if(stage==="missed"&&activity==="理一理下周的饭钱")return speaks("说好要算的，最后连账本都没翻开。还没算。");
  if(stage==="passed"&&activity==="一起交换读书笔记")return speaks("这回没约成。想给她看的那段，我先留着。");
  if(stage==="done"&&activity==="一起交换读书笔记"&&(own.includes("两回笔记")||/见到|见面|碰面|当面/.test(input)))return speaks(own);
  if(stage==="done"&&activity==="一起交换读书笔记"&&own.includes("诗织"))
    return speaks("换过啦。各自挑一段喜欢的，给对方看。要是你，会挑哪一段？");
  if(stage==="done"&&ourIdea&&activity==="画画")return speaks("你说留点时间画画，我还真留出来了。……下次想试试只画影子。");
  if(stage==="stopped"&&activity==="去参加测验")return speaks("去了，没做完。卷子写到一半就停下来了。");
  if(stage==="agreed"&&ourIdea)return speaks("时间留出来了。不过还没做呢。");
  if(stage==="changed")return speaks("原来的时间不合适，往后推了一点。还没开始。");
  if(stage==="passed")return speaks(own+"算啦，这次先不勉强。");
  if(stage==="missed"&&ourIdea)return speaks("咱们商量的那次没成。"+own);
  if(stage==="stopped"&&ourIdea)return speaks("我有去试。"+own);
  if(stage==="done"&&ourIdea)return speaks("这次倒是照咱们说的做到了。"+own);
  const line=(daysAgo?own.replace(/^今天/,"那天"):own).replace(/([^。！？])$/,"$1。");
  if(daysAgo&&/今天|刚才|刚刚/.test(input)&&stage)return speaks("我记得的是"+(daysAgo===1?"昨天":"前些天")+"那次。"+line);
  return speaks(line);
}
