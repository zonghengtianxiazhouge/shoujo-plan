import type { StoryState } from "../../story/types.ts";
import type { Cue, PersonId } from "./types.ts";
import { recoveryOutcome } from "../../content/town/crises.ts";
import { openingMind } from "../../content/town/mind-opening.ts";
import type { surroundings } from "./memory.ts";

type Environment=ReturnType<typeof surroundings>;

// The player can see world outcomes. A character needs their own dated observation.
export function progress(story:StoryState,at:number,actor?:PersonId){
  const known=actor&&new Set(story.observations.filter(o=>o.observer===actor&&o.at<=at).map(o=>o.fact));
  const facts=story.facts.filter(f=>f.kind==="objective"&&f.chain===null&&f.at<=at&&(!known||known.has(f.id)));
  const tags=new Set(facts.map(f=>recoveryOutcome(f.tag)??f.tag));
  const friendship=["friend-distance-kept","friend-returned","friend-contact-chosen","friend-heard"].find(k=>tags.has(k));
  const signed=facts.find(f=>f.tag==="work-split-signed"&&f.actors.includes("lead")&&f.actors.includes("rina"));
  const notes=facts.some(f=>f.tag==="shared-notes"&&f.actors.includes("lead")&&f.actors.includes("shiori"));
  return {tags,friendship,signed,notes,safe:tags.has("campus-safe"),distant:friendship==="friend-distance-kept"};
}
type Progress=ReturnType<typeof progress>;

function encounter(actor:PersonId,env:Environment,p:Progress){
  const {site,nearby,frame,action}=env;
  const present=(who:PersonId)=>actor===who||nearby.includes(who);
  if(!present("lead"))return;
  const mio=actor==="lead",chi=actor==="chinatsu",rina=actor==="rina";
  const withChinatsu=()=>{
    if(!present("chinatsu")||!(mio||chi))return;
    if(p.distant)return mio?"你已经接受你们回不到从前了，不再等千夏先开口，碰见时当成普通同学就好。":
      "你和澪终究没能回到从前，偶尔想起还是有点遗憾，但也知道勉强不来。";
    if(p.friendship==="friend-returned")return "旧友之间又有了来往。你们正在慢慢走近，不必急着一下子回到从前。";
    if(p.friendship==="friend-contact-chosen")return "把话说开了，彼此也有各自想做的事。这样偶尔聊聊，给彼此留点空间也挺自在。";
    if(p.friendship)return "那段卡在喉咙里的话总算说开了，一时未必能像从前那样毫无芥蒂，但至少不用再假装不认识。";
    if(present("rina"))return mio?"千夏和莉奈都在。那句“先保持点距离”还横在中间，你不想在这么多人面前显得狼狈。":
      p.safe?"莉奈也在。以前的议论淡了，可你和澪之间还有没说完的话。":
        "莉奈就在旁边。上次你只是替澪解释了几句，接下来好几天，连你走进教室时都有人突然停下说话。你好不容易才重新融进她们中间。";
    if(nearby.length===1&&!frame.旁人)return mio?
      "对面只有千夏。那天她提出保持距离时连眼睛都没敢看你，你摸不准她是想说什么，还是只是碰巧撞上。":
      "四下没人盯着。你想起以前去她家、一起逛书店的日子，愧疚一下子涌上来。你不知道下一秒会不会有人经过，也不确定她还愿不愿意听你说话。";
    if(chi&&!p.safe)return "旁边还有人。上次替澪说话之后，你自己也被议论过。";
  }
  const withRina=()=>{
    if(!present("rina")||!(mio||rina))return;
    if(p.signed)return "你和"+(mio?"莉奈":"澪")+"各自写清了分工。至少那一页账算翻过去了，往后的交情是另一回事。";
    if(rina&&present("chinatsu")&&!p.friendship)return "千夏也在。上次分组被当众点名的账还没翻篇，你很在意此刻大家怎么看你。";
    return mio?"对面是水野莉奈。上次小组分工和流言的事像堵墙一样隔在中间，你没力气跟她吵，也不打算为了息事宁人先低头。":
      "面对朝仓澪，你想起的还是上次老师当着全班问分工时自己的难堪。你不想显得自己理亏，也不觉得自己欠她什么交代。";
  }
  // A change with one classmate must never mask the unresolved relationship with another.
  const oldFriend=withChinatsu();
  const group=oldFriend&&mio&&present("rina")&&!p.signed&&!p.friendship;
  const tension=group?oldFriend:[oldFriend,withRina()].filter(Boolean).join(" ");
  if(tension)return tension;
  if((mio||actor==="shiori")&&present("shiori")&&!present("rina")&&!p.notes&&
    (site==="bookstore"||site==="library"||site==="classroom"&&!action?.id.endsWith("-class")))
    return mio?"没见过诗织跟着传流言。你们不算熟，但待在同一块空间里不用一直竖着刺。":
      "是同班的朝仓澪。你没见过完整的聊天记录，不信那些传闻，也不想替谁站队或打听她的私事。";
}

function placeMood(actor:PersonId,env:Environment,p:Progress){
  const {site,nearby}=env;
  if(site==="room"&&actor==="lead")return "在这间三十平米的小屋，白天撑着的那口气才松下来，安静得能听见冰箱和窗外的动静。";
  if(site==="classroom"&&!p.safe)return {
    lead:"课桌还是那张课桌，你照常听课记笔记，只是下课后周围的说笑自然绕开了这一块。",
    chinatsu:"教室里人多眼杂，谁跟谁多说两句话都在大家视线里。",
    rina:"这是你最熟悉风向的地方，谁站哪一边一眼就能看出来。",
    shiori:"教室里有点闷，下课看书或戴上耳机最清静。"
  }[actor];
  if(site==="canteen"&&!p.friendship&&!env.action?.origin?.startsWith("episode-"))return {
    lead:"以前总有人在对面慢慢挑菜，现在往往一个人吃完就走。",
    chinatsu:nearby.includes("lead")?"端着餐盘，余光却容易扫到澪那边。":"在这里你习惯跟大家凑一桌。",
    rina:"和圈子里的朋友一起吃，图个热闹。",shiori:"安安静静吃完就走。"
  }[actor];
  if(site==="shop"||site==="supermarket")return {
    lead:p.tags.has("budget-steady")?undefined:"货架前的标价总要多算一遍，路过冷柜里的草莓牛奶时容易停一秒。",
    chinatsu:"顺路看看有什么新点心或饮料。",rina:"买完东西就走。",shiori:"顺路买点日用品，不怎么逗留。"
  }[actor];
  if(site==="bookstore"||site==="library")return {
    lead:"一排排书架让人安静下来，翻到合胃口的推理小说时，偶尔能把外面的烦心事暂时放一边。",
    chinatsu:undefined,rina:"来这里时多半是查资料或做作业。",shiori:"这里最适合一个人挑书、记笔记。"
  }[actor];
}

export function sceneContext(cue:Cue,env:Environment,p:Progress){
  const {actor}=cue,input=actor==="lead"&&cue.scene==="voice"?cue.incoming?.join("")??"":"",action=env.action?.id??"";
  const interests=["read","sketch","browse-books","library-read"].includes(action)||/推理|小说|画画|速写/.test(input);
  // Topics rank existing moods only. They cannot establish a meeting, knowledge or a fact.
  const topics=new Set<string>();
  if(/饭钱|吃饭|晚饭|午饭|伙食|生活费|买|余额|开支/.test(input)||/^(eat-|cook|buy-|breakfast)/.test(action))topics.add("money");
  if(/成绩|考试|复习|作业|上课|习题/.test(input)||/^(study|review|homework|exam)/.test(action))topics.add("study");
  if(/千夏/.test(input))topics.add("chinatsu");
  if(/莉奈|流言|分组|排挤/.test(input))topics.add("rina");
  const live=openingMind[actor].background.filter(b=>!b.until.some(k=>p.tags.has(k)));
  const rank=(tag:string)=>topics.has(tag)?8:cue.peer===tag?6:env.nearby.some(x=>x===tag)?4:!interests&&tag===env.site?2:0;
  const bottom=live.map(b=>({b,score:Math.max(...b.tags.map(rank))})).filter(x=>x.score>0)
    .sort((a,b)=>b.score-a.score).slice(0,2).map(({b})=>b.about+"（"+b.feeling+"）");
  return {bottom,place:placeMood(actor,env,p),encounter:encounter(actor,env,p)};
}
