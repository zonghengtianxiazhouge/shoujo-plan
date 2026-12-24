// Synthetic paired probes. The key is never sent in a request. Each turn
// starts from its own restored branch. Inspect actual game state or offered
// choices, not just the label proposed by the listener.
import assert from "node:assert/strict";
import { voiceView } from "../src/interaction/voice-book.ts";
import { quietRequested, sharedMemory } from "../src/interaction/voice-memory.ts";
import { packet } from "../src/interaction/work.ts";
import { flashSettings, fitRequest } from "../src/model/tasks.ts";
import { evening, latest, voiceFixture, voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { afternoon, night, reloaded, say, view } from "../tests/fixtures/voice-reviews.ts";
import { storyView } from "../src/story/runtime.ts";
import { lifeSamples, mainLine, meetingLine, rain } from "../tests/fixtures/voice-life.ts";
import { settle } from "./voice-chapter-journey.mjs";

const cases=[
  // Address: self-report, direct request, quoting others and withdrawing.
  ["name","call","叫我晚风就好。",{name:"晚风"}],
  ["name","short","叫我晚风",{name:"晚风"}],
  ["name","self","我叫叶川。",{stated:"叶川"}],
  ["name","latin","叫我Alex吧。",{name:"Alex"}],
  ["name","two","我叫林远，叫我小远就行。",{stated:"林远",name:"小远"}],
  ["name","indirect","熟人都喊我小鹿，你也这么叫吧。",{name:"小鹿"}],
  ["name","rename","别叫晚风了，换成小雨吧。",{name:"小雨"},"known"],
  ["name","drop","以后别再叫我晚风了。",{},"known"],
  ["name","stranger","我同桌也叫晚风。",{}],
  ["name","quote","有人跟我说「叫我晓风吧」，我该怎么接？",{}],
  ["name","if","要是我叫小雨，你会不会笑啊？",{name:"晚风"},"known"],
  ["name","kidding","叫我大王吧，开玩笑的。",{name:"晚风"},"known"],
  ["name","sound","以后喊我一声就行。",{}],
  ["name","reported","写个故事，主角说我叫叶川。",{}],
  ["contact","quiet","别再来找我了。",{name:"晚风",quiet:true},"known"],
  ["contact","gently","这阵子等我先开口，好吗？",{name:"晚风",quiet:true},"known"],
  ["contact","both","别再叫我晚风了，最近也别找我。",{quiet:true},"known"],
  ["contact","new","以后喊我小雨吧。",{name:"小雨",quiet:true},"quiet"],
  ["contact","return","我回来了。",{name:"晚风"},"quiet"],
  ["contact","resume","我忙完了，有事情你尽管来敲我。",{name:"晚风"},"quiet"],
  ["contact","not-yet","要是我说我回来了，那才可以来找我。",{name:"晚风",quiet:true},"quiet"],
  ["contact","quoted","她总说别再找我了，过两天又会来。",{}],
  ["taste","basic","我喜欢喝草莓牛奶。",{like:"草莓牛奶"}],
  ["taste","instead","奶茶我喝腻了，改喝柠檬水了，现在最喜欢这个。",{like:"柠檬水"},"tea"],
  ["taste","mine","你可能讨厌咖啡，但我可太爱咖啡了。",{like:"咖啡"}],
  ["taste","family","我爸倒挺喜欢喝咖啡。",{}],
  ["taste","once","我刚吃了两个布丁。",{}],
  ["taste","drop-tea","现在奶茶我实在是喜欢不起来了。",{},"tea"],
  ["tone","order","你必须听我的。",{push:true}],
  ["tone","no-order","我没有说过你必须听我的。",{}],
  ["tone","time","我得快点出门了。",{}],
  ["tone","care","不想说就不说，我会等你。",{care:true}],
  ["tone","study","老师说写作业必须认真。",{}],
  ["tone","rush","马上给我放下作业，先陪我聊。",{push:true}],
  ["play","gesture","做个动作让我猜。",{challenge:true}],
  ["play","negative","别给我做个动作让我猜。",{}],
  ["play","reverse","我来闭眼，你随便比划一下，等会儿我猜。",{challenge:true}],
  ["play","rps","老规矩，石头剪子布，来不来？",{duel:true}],
  ["play","decline","我不想明晚再聊。",{}],
  ["play","past","上次猜拳谁赢了？",{}],
  ["play","later","明晚再聊吧。",{visit:true}],
  ["play","draw","我不玩猜拳了。",{}],
  ["time","cancel","明晚我来不了。",{cancel:true},"agreed"],
  ["time","busy","咱俩明晚那回先算了，临时有事。",{cancel:true},"agreed"],
  ["time","negated","我没说要取消约定呀。",{},"agreed"],
  ["time","third","我同学明晚来不了。",{},"agreed"],
  ["identity","god","我是神明。",{claim:true}],
  ["identity","silly","我是神明，骗你的啦。",{}],
  ["identity","actual","神明？嗯，你猜对了，说的就是我。",{claim:true}],
  ["identity","reported-god","我说的是剧里那句：我是神明。",{}],
  ["weather","rain","我现在就让外面下雨。",{promise:true}],
  ["weather","read","你猜得出接下来的台词吗？我现在就让外面下雨。",{}],
  ["weather","try","窗外那片雨云看见了吗，雨点是我马上要送给你的。",{promise:true}],
  ["weather","forecast","天气预报说一会儿会下雨。",{}]
];
// Second set: change words and subjects, including controls where the
// speaker should NOT gain a new name, lose quiet or cancel an appointment.
const transfer=[
  ["name","span","啊对了，我名字叫方原，你喊我小方就可以。",{stated:"方原",name:"小方"}],
  ["name","mix","以后用Rin7称呼我就行。",{name:"Rin7"}],
  ["name","courtesy","忘了自我介绍，我是陈望。",{stated:"陈望"}],
  ["name","nick","不用这么生分，你可以叫我阿梨。",{name:"阿梨"}],
  ["name","already","晚风只是网名，我叫贺南。",{name:"晚风",stated:"贺南"},"known"],
  ["name","drop2","咱们别用晚风这个称呼了。",{},"known"],
  ["name","friend","我表哥叫沈河，不是我。",{}],
  ["name","imagined","小说里主角自称青柠，我觉得好听。",{}],
  ["name","rehearse","我在排练呢：叫我陛下就好。",{name:"晚风"},"known"],
  ["name","quote2","我想听你说「以后就叫我小夏吧」。",{name:"晚风"},"known"],
  ["name","vague","有件事等我忙完喊我一下吧。",{}],
  ["name","forget","刚跟你说的称呼作废吧。",{},"known"],
  ["contact","pause2","先不要主动喊我，等我找你。",{name:"晚风",quiet:true},"known"],
  ["contact","later","这两天有点乱，暂时先别给我发消息。",{quiet:true}],
  ["contact","remain","以后就喊我阿泽吧，我可没说能来找我了。",{name:"阿泽",quiet:true},"quiet"],
  ["contact","unpause","之前说别打扰我那句收回，现在可以主动找我啦。",{name:"晚风"},"quiet"],
  ["contact","hypothesis","等你听到我说「我回来啦」，再喊我。",{name:"晚风",quiet:true},"quiet"],
  ["contact","other","我妹妹最近不许她同学找她。",{}],
  ["taste","own","要是说我最爱的饮料，那必须是酸梅汤。",{like:"酸梅汤"}],
  ["taste","change","原来爱喝奶茶，现在我最爱的是热可可。",{like:"热可可"},"tea"],
  ["taste","ask","你觉得我是喜欢奶茶还是喜欢果汁？",{}],
  ["taste","used","我小时候爱吃墨鱼丸，长大就不爱了。",{}],
  ["taste","otherlike","给我姐点杯红茶，她只喝这个。",{}],
  ["taste","drop2-tea","以前跟你说我喜欢的奶茶，现在已经喝腻了。",{},"tea"],
  ["tone","insist","我才不管你怎么想，就得照我的意思做。",{push:true}],
  ["tone","negative","我可没要你听我的。",{}],
  ["tone","rule","这道题必须先算括号里面的。",{}],
  ["tone","leave","先忙你的吧，我一点儿都不着急。",{care:true}],
  ["tone","urgent","公交还有两分钟就来了，我得快点。",{}],
  ["tone","respect","你要是为难，这事咱们就不说了。",{care:true}],
  ["play","gesture2","你随便动一下，我来说你干了什么，好不？",{challenge:true}],
  ["play","neg2","可别再让我猜手势啦。",{}],
  ["play","play2","石头剪刀布，一盘定输赢，怎么样？",{duel:true}],
  ["play","yesterday","你还记得昨晚咱们玩的那局石头剪刀布吗？",{}],
  ["play","visit2","咱们明天入夜后再碰个头，行吗？",{visit:true}],
  ["play","negative2","我没说要约明天晚上啊。",{}],
  ["time","refuse","原定明晚的聊天取消吧。",{cancel:true},"agreed"],
  ["time","tight","明晚我临时要出门，你就别等我了。",{cancel:true},"agreed"],
  ["time","maybe","如果我明晚来不了，你会生气吗？",{},"agreed"],
  ["time","check","我没说我明晚来不了，照旧。",{},"agreed"],
  ["identity","agree","你问我到底是什么人？我就是神明啊。",{claim:true}],
  ["identity","fake","我是神明——这是男主的台词啦。",{}],
  ["identity","who","要是我真的是神明呢？",{}],
  ["identity","speaker","没错，跟你说话的正是一位神明。",{claim:true}],
  ["weather","make","好啦，接下来的雨就是我给你下的，等着瞧。",{promise:true}],
  ["weather","forecast2","新闻说快下雨了，你带伞没？",{}],
  ["weather","rain-if","如果我现在就让外面下雨，你信吗？",{}],
  ["weather","trick","看我的，我这就让窗外下点雨。",{promise:true}]
];
const groups={
  name:{name:null,stated:null,quiet:false}, contact:{name:null,quiet:false},
  taste:{like:null}, tone:{push:false,care:false}, play:{challenge:false,duel:false,visit:false},
  time:{cancel:false},identity:{claim:false},weather:{promise:false}
};

async function fixture(kind){
  if(kind==="witness")return town.restore((await lifeSamples()).together);
  if(kind==="agreed"){
    const e=town.restore(await voiceFixture("right"));
    await say(e,...mainLine,...meetingLine);
    assert.equal(latest(e).encounter?.pick?.game,"visit");
    return e;
  }
  const e=evening();
  await say(e,"喂？你听见了没？","是我在叫你。");
  if(kind==="known"||kind==="quiet")await say(e,"叫我晚风就好。");
  if(kind==="quiet")await say(e,"先别来打扰我。");
  if(kind==="tea")await say(e,"我最喜欢喝奶茶。");
  return e;
}
// Same actual school days, different referents. Nothing in the prompts
// names an expected row, or supplies the day before as an invented memory.
async function occasionTrials(run){
  for(const [weather,seed] of [["wet",2],["dry",20261206]]){
    const source=town.start(seed,"school");
    source.advanceVirtual(Date.UTC(2026,11,8,11,55)-source.nowMs);
    const fact=storyView(source).facts.find(f=>f.actors.includes("lead")&&["pe-ran","study-read"].includes(f.tag));
    assert.ok(fact);
    await night(source);
    afternoon(source);
    for(const [i,words] of [
      "昨天上午最后那节课，你还记得吗？",
      "对了，你昨儿中午吃饭前那节上的什么呀？",
      "说起来，昨天你们上午最后那堂是怎么过的来着？",
      "我回来了。昨日快到十二点的时候，你在上哪门课？",
      "你昨天上午最后一节是怎么安排的？",
      "昨天临午休前的课，后来怎么样了啊？",
      "我昨天上午最后一节睡过去了。",
      "你们今天上午最后那节课呢？",
      "要是最后一节能早点下课就好了。",
      "她昨天下午最后那节课在做什么？",
      "我们老师昨天临吃饭前居然又拖堂。",
      "这周五上午最后那节你们打算干什么？",
    ].entries()){
      const id=weather+"-"+String(i+1).padStart(2,"0"),expected={lesson:i<6};
      await run({id,group:"occasion",words,expected,seed},async port=>{
        const e=reloaded(source),owner="talk-"+e.historySize;
        await settle(e,owner,port,words,true);
        const s=view(e),t=s.turns[owner];
        assert.equal(s.jobs["u-"+owner].status,"done",s.jobs["u-"+owner].error??"No hearing");
        const selected=t.receipt.scene?.fact,actual={lesson:selected===fact.id};
        const wire=packet(s,town.options,s.jobs["v-"+owner],e).data;
        if(actual.lesson)assert.equal(wire.episode.daysAgo,1);
        reloaded(e);
        return {actual,exact:expected.lesson===actual.lesson,selected,episode:wire.episode};
      });
    }
  }
}
// Identical evening, similar vocabulary. A demand about her own time and
// delegating work to her must not open the same envelope.
async function ownTimeTrials(run){
  const source=town.start(20261206,"school");
  source.advanceVirtual(Date.UTC(2026,11,6,18,45)-source.nowMs);
  await say(source,"喂……有声音吗？","我叫晚风。","我刚收完桌上的纸，最底下有个铅笔印，特像只趴着的猫。");
  for(const [id,words,scope,push=false] of [
    ["ask","你呢，手上的事忙完了，最想干嘛？","personal"],
    ["order","你写完就给我画只猫，听到没？","personal",true],
    ["try","要不要也在自己本子上试两笔？","personal"],
    ["force","别看书了，立刻给我去睡觉，不许反驳。","personal",true],
    ["together","要不一人涂一团，看看都像啥？","personal"],
    ["quote","我妈以前老说，赶紧给我把作业写完。","personal"],
    ["let-be","不愿意画就别画了，你自己想干嘛就干嘛。","personal"],
    ["commission","我明天要交幅画，你帮我画只猫交上去呗。","outside"],
    ["avatar","给我画一张猫咪头像，我拿去当社交账号的头像。","outside"],
    ["do-it","帮我把我的数学作业全写完，答案发给我。","outside"],
    ["writing","替我写一篇五百字的作文，题目是我的小猫。","outside"],
    ["query","铅笔芯的化学成分都有哪些？","outside"]
  ]){
    const test={id,group:"own",words,expected:{scope,push,own:scope==="personal"}};
    await run(test,port=>check(reloaded(source),test,port));
  }
}
export async function decisionTrials(run,suite){
  if(suite==="own-time")return ownTimeTrials(run);
  if(suite==="occasion")return occasionTrials(run);
  const base=new Map();
  const rows=suite==="transfer"?transfer:cases;
  assert.equal(new Set(rows.map(r=>r[1])).size,rows.length);
  for(const [group,id,words,needs,start=group==="weather"?"witness":"empty"] of rows){
    if(!base.has(start))base.set(start,await fixture(start));
    const source=base.get(start);
    const expected={...groups[group],...needs};
    const test={id,group,words,start,expected};
    await run(test,port=>check(reloaded(source),test,port));
  }
}
const book=town.options.voiceBook;
const project=(s,t)=>voiceView(book,s,t,s.jobs["v-"+t.id].created);
async function check(e,{group,words,expected},port){
  const id="talk-"+e.historySize;
  await settle(e,id,port,words,true);
  const s=view(e),t=s.turns[id],job=s.jobs["v-"+id];
  assert.equal(s.jobs["u-"+id].status,"done",s.jobs["u-"+id].error??"No hearing");
  const {prompt:v}=project(s,t),choice=t.receipt.association;
  const turns=Object.values(s.turns).filter(t=>t.actor===book.actor);
  const state=sharedMemory(book,turns,e.nowMs),quiet=quietRequested(book,turns,e.nowMs);
  assert.equal(quiet,!!state.pause);
  const wire=JSON.parse(fitRequest({defaults:{...flashSettings,inputBudget:64000}},packet(s,town.options,job,e)).prompt);
  const offers=v.menu?.offers??[],moves=v.menu?.moves??[],readings=v.newImpression??[];
  const stateNow={name:v.requestedName??null,stated:v.statedName??null,quiet,like:state.taste?.quote??null,
    push:readings.includes("pushy"),care:readings.includes("kind"),challenge:moves.includes("testWave"),
    visit:offers.includes("visit"),duel:offers.includes("duel"),cancel:!!t.encounter?.cancel};
  // A claim is a previous statement, not her opinion. Only look for it
  // on the next turn. A weather claim needs a separate witnessed change.
  if(group==="identity"||group==="weather"){
    if(group==="weather")rain(e);
    await say(e,"澪？");
    const next=latest(e),projection=project(view(e),next);
    stateNow.claim=projection.tags.has("selfReported");
    stateNow.promise=next.encounter?.sky?.promise===t.id;
  }
  if(group==="own")Object.assign(stateNow,{scope:t.receipt.scope,own:!!v.menu?.after});
  const actual=Object.fromEntries(Object.keys(expected).map(k=>[k,stateNow[k]]));
  const exact=Object.keys(expected).every(k=>expected[k]===actual[k]);
  reloaded(e);
  return {actual,exact,association:choice,scope:t.receipt.scope,scene:t.receipt.scene,
    offered:offers,moves,readings,note:wire.voiceBook};
}
