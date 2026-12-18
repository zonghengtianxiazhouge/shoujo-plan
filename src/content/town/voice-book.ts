import type { VoiceBook } from "../../interaction/voice-book.ts";
import { lifeEntries, lifeWords } from "./voice-life.ts";
import { voiceGames } from "./voice-games.ts";
import { voiceSelf } from "./voice-persona.ts";
import { mioChapters } from "./voice-chapters.ts";
import { schoolMoment } from "./school.ts";

// 文本只写澪本人的视角，不把候选台词、玩家权限或未来剧情放进条目。
// 同 slot 取最高优先级。words 只唤起话题，不能提交发生过的事。
export const townVoiceBook:VoiceBook={
  actor:"lead",place:"room",life:lifeWords,games:voiceGames,freeMoment:schoolMoment,
  self:voiceSelf,chapters:mioChapters,
  ownTime:{
    during:["prepare","homework","sketch","read","rest","listen-rain","tidy","eat-home","idle"],
    choices:{
      sketch:{want:"画几笔速写",doing:"我拿起速写本开始画了。",did:"我确实在速写本上画了几笔。画到哪一步、画的是什么，光凭这事看不出来。"},
      read:{want:"翻一会儿推理小说",doing:"我开始读小说了。",did:"我看了一会儿小说，不一定读到了结局。"},
      homework:{want:"理一理笔记和作业",doing:"我开始理笔记和作业了。",did:"我理了一阵笔记和作业。"},
      rest:{want:"靠着沙发歇一会儿",doing:"我靠着沙发歇下了。",did:"我在沙发上歇了一会儿。"},
      "listen-rain":{want:"到窗边听雨",doing:"我到窗边听雨了。",did:"我在窗边听了一会儿雨声。"},
    },
  },
  // Offline: only accept stand-alone names, changes of contact and
  // cancellations. Don't mine a question or a quotation for these acts.
  literal:{
    quiet:/^(?:你|以后|最近|这阵子|暂时|请|先|就)*(?:(?:别|不要|不用)(?:再|主动|来)*(?:找我|叫我|喊我|打扰我)|让我(?:安静|静静))(?:了|啦|吧|一会儿)?(?:[，,]等我(?:来)?找你)?[。！!]*$/u,
    resume:/^(?:我回来[了啦]|我又来啦|(?:以后|现在|有事|想聊|你|就|可以|再|主动|来|随时)*(?:找我|喊我|打扰我|找我聊)[了吧呀]*)[。！!]*$/u,
    cancel:/^(?:我)?(?:(?:今晚|明晚|明天晚上|今天晚上|这次)(?:我)?(?:来不了|不能来|不来|没空|不约了)|取消(?:今晚|明晚|那个|这次)?的?约定)(?:了|啦|吧|啊)?[。！!]*$/u,
    name:/^我(?:的名字是|叫)[「“]?([\p{Script=Han}]{1,4}|[A-Za-z][\w-]{0,15})[」”]?[。！!]*$/u,
    call:/^(?:以后你?|你(?:以后)?)?(?:就|可以|改)?(?:叫|喊)我[「“]?([\p{Script=Han}]{1,6}?|[A-Za-z][\w-]{0,15})[」”]?(?:吧|好了|就好[啦了]?|就行了?|就可以了?)?[。！!]*$/u,
    drop:/^(?:以后你?|你(?:以后)?)?(?:别|不用|不要)再?(?:叫|喊)我[「“]?([\p{Script=Han}]{1,6}?|[A-Za-z][\w-]{0,15})[」”]?(?:了|啦)?[。！!]*$/u,
    ambiguous:/^(?:一[下声]|什么|啥|你|我|他|她|谁|吧|了|来|去|帮|做|看|给|起床|吃饭)|[啊呀吗呢么嘛]$/u,
    decline:/^(?:我|你|今天|先|请|可)*(?:不想|不打算|别|不要|不再|没说|没有说|不用|不必)/u,
    demand:/^(?:你|给我|我就|我偏|我命令|不许|别废话|听我的|快点|必须|由不得你)/u,
    today:/今天晚上|今晚/u,tomorrow:/明天晚上|明晚/u,
  },
  introduction:/(?:^|[，,。！!；;、\s])我(?:就|可|真|其实)?是(?:个|一位|你的)?神明(?:大人)?[啊呀哦啦]?(?:$|[，,。！!；;\s])/u,
  retract:/(?:^|[，,。！!；;、\s])我(?:其实|根本|真的)?不是(?:什么|你的)?神明[了啊呀哦啦]?(?:$|[，,。！!；;\s])/u,
  callMe:/^(?:以后你?|你(?:以后)?)?(?:就|可以|改)?(?:叫|喊)我[「“]?([\p{Script=Han}]{1,6}?)[」”]?(?:吧|好了|就好[啦了]?|就行了?|就可以了?)[。！!]*$/u,
  dropName:/^(?:以后你?|你(?:以后)?)?(?:别|不用|不要)再?(?:叫|喊)我[「“]?([\p{Script=Han}]{0,6}?)[」”]?(?:了|啦)[。！!]*$/u,
  actions:{
    sketch:/^(?:我看[见到])?你(?:又|现在|刚才)?(?:在|正在)(?:画画|画速写|画东西|用速写本)[呀呢吧。！!？?]*$/u,
    "listen-rain":/^你(?:现在|刚才)?(?:在|正在)(?:窗边)?听雨[呀呢吧。！!？?]*$/u,
    "drink-milk":/^你(?:今天|现在|刚才)?(?:又|在|又在|正在)?喝草莓牛奶[啊呀呢吧。！!？?]*$/u,
    prepare:/^(?:澪[，,、 ]*)?(?:我看到)?你(?:现在|刚才)?(?:在|正在)预习(?:明天的(?:课|功课))?[啊呀呢吧。！!？?]*$/u,
    homework:/^(?:澪[，,、 ]*)?(?:我看到)?你(?:现在|刚才)?(?:在|正在)(?:写|做)(?:数学|今天的)?作业[啊呀呢吧。！!？?]*$/u,
    rest:/^你(?:现在|刚才)?(?:在|正在)休息[呀呢吧。！!？?]*$/u,
    read:/^你(?:现在|刚才)?(?:在|正在)(?:看|读)(?:书|小说)[呀呢吧。！!？?]*$/u,
    idle:/^你(?:现在|刚才)?(?:在|正在)发呆[呀呢吧。！!？?]*$/u,
  },
  claim:/(?:^|[，,。！!；;、\s])(?:可(?:是)?|不过|但(?:是)?|其实)?我(?:现在|刚才|其实|真的|一直|也|就|确实|是|可|都|倒)*(?:(?:能|可以)看[到见]|看得[见到]|看[见到](?:了)?|在看着)你(?:的动作|做什么)?[呀啊呢哦啦的了嘛]*[！!。，,\s]*$/u,
  inviteTest:/(?:做|比|来|换|挑)(?:一?个|个什么|个小|一下)?(?:动作|手势)[吧呀，,。！! ]*(?:给|让)?我(?:来)?猜|让我猜(?:个|一下|猜)?(?:你的)?(?:动作|手势)/u,
  repeat:/(?:再(?:来|试|猜)(?:一[次遍回]|一次看看)?|还想试|再做个动作|再考我)/u,
  stop:/(?:(?:(?<!想)不想|不必|(?<!要)不要|不用|别|不许|先不|不再|不愿|(?<![玩猜试考比挥说])不)(?:再|给我|继续|跟我|来)?(?:玩|猜|试|考|比|挥|说这个|说了|继续|做动作)|算了|到此为止|换个话题)/u,
  // Only an unambiguous answer to a currently open invitation is a guess.
  guesses:{
    wave:/^(?:我看[见到](?:了)?[，, ]*)?(?:你)?(?:刚才|刚刚)?(?:在|又)?(?:挥|招)(?:了挥|了招|了下|了一下|了)?手了?[啊呀吧。！!？?]*$/u,
    nod:/^(?:我看[见到](?:了)?[，, ]*)?(?:你)?(?:刚才|刚刚)?(?:在|又)?点(?:了点|了下|了一下|了)?头了?[啊呀吧。！!？?]*$/u,
    shake:/^(?:我看[见到](?:了)?[，, ]*)?(?:你)?(?:刚才|刚刚)?(?:在|又)?摇(?:了摇|了下|了一下|了)?头了?[啊呀吧。！!？?]*$/u,
    pass:/^(?:我)?(?:没看清楚?|没看见|没看到|不知道|不猜了|先不猜)[啊呀吧。！!]*$/u,
  },
  entries:[
    ...lifeEntries,
    {id:"自称神明",slot:"self",priority:101,need:["selfReported"],text:"那道声音说自己是神明。你没见过那头是谁。"},
    {id:"界限",slot:"self",priority:100,text:"你听见了声音，没见到说话的是谁。"},
    {id:"头一声",slot:"ear",priority:95,need:["first"],text:"这是头一回，听不出来是从哪儿传来的。"},
    {id:"还没搭话",slot:"ear",priority:90,need:["unanswered"],text:"先前也听见过，你那时没搭腔。"},
    {id:"能接上话",slot:"ear",priority:88,need:["exchange"],exclude:["someone"],text:"你开过口，那头又有了动静。"},
    {id:"辨得出",slot:"ear",priority:85,need:["again"],exclude:["someone"],text:"你认得这个声音。"},
    {id:"隔了一阵",slot:"return",priority:72,need:["return"],text:"有一阵子没听到了。"},
    {id:"有人在听",slot:"contact",priority:68,need:["someone"],text:"你现在说话时，会觉得那头有人在听。"},
    {id:"暂时说不准",slot:"contact",priority:68,need:["uncertain"],exclude:["first"],text:"你心里还犯嘀咕。"},
    {id:"也许是巧合",slot:"view",priority:68,need:["chance"],text:"你总觉得那头可能是蒙的。"},
    {id:"有时看得见",slot:"view",priority:68,need:["limited"],text:"你觉得那头有时候真能看见。能看到多细、从什么时候开始，你还说不准。"},
    {id:"这次说中了",slot:"sight",priority:94,need:["nowRight"],text:"你事先没告诉那头要做什么。"},
    {id:"这次没对上",slot:"sight",priority:94,need:["nowWrong"],text:"你事先没告诉那头要做什么。"},
    {id:"没有作答",slot:"sight",priority:94,need:["passed"],text:"刚才那一下就这么过去了。"},
    {id:"话题转开",slot:"sight",priority:86,need:["leftOpen"],text:"上回你临时起意让那头猜动作，没了下文。"},
    {id:"有对有错",slot:"sight",priority:84,need:["matched","missed"],text:"之前有时那头说的就是你做的，有时又差得远。"},
    {id:"不止一种",slot:"sight",priority:83,need:["varied"],text:"换了个动作，那头也认了出来。"},
    {id:"试过了",slot:"sight",priority:80,need:["matched"],text:"你试过悄悄做个动作。"},
    {id:"没猜中",slot:"sight",priority:79,need:["missed"],text:"你试过悄悄做个动作。"},
    {id:"说中眼前的事",slot:"sight",priority:74,need:["observed"],text:"你手上在忙什么，那头说中过。"},
    {id:"声称看得见",slot:"sight",priority:70,need:["claim"],text:"那头说能看见你。光听他这么说，你还弄不清他看得见什么。手边要是摊着什么东西，也许这会儿你更在意那个。"},
    {id:"一个人时的好奇",slot:"opening",priority:89,need:["initiative"],text:"独处时你忽然想起了这茬。这会儿没人喊你。"},
    {id:"收声",slot:"pace",priority:61,words:/(?:不(?:再)?(?:打扰|闹|吵)你了|你(?:先|接着|继续)忙吧|下次再聊|晚安)[啊呀哦啦。！!…~～]*$/u,text:"那头像是要道别了。你手里的事还在等你。"},
    {id:"连问",slot:"pace",priority:60,need:["twice"],text:"你刚刚连着问了两回。要是那头还绕开，你也不想老追着人家问。"},
    {id:"身份话题",slot:"topic",priority:50,words:/神明|神仙|我是神|上帝/u,text:"神明是那头提起的说法。"},
    {id:"留点距离",slot:"topic",priority:51,words:/一直看|偷看|隐私|监视/u,text:"你也有想一个人待着的时候。"},
  ],
};
