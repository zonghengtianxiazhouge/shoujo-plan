// Fictional probes only. Every session starts from a fresh world or its in-memory fork.
import {writeFile} from "node:fs/promises";
import {join} from "node:path";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {view} from "../src/adapters/mind-runner.ts";
import {directPower} from "../src/divine/runtime.ts";
import {log,stamp} from "../src/interaction/mind/types.ts";
import {stage} from "../src/interaction/mind/review.ts";
import {surroundings} from "../src/interaction/mind/memory.ts";
import {storyView} from "../src/story/runtime.ts";

const at=(day,h=0,m=0)=>Date.UTC(2026,11,day,h,m);
export async function trial(out,send,cap,mode="v21"){
  if(!Number.isSafeInteger(cap)||cap<1||cap>150)throw Error("需要明确指定 1–150 的请求上限");
  const town=officialTown(),life=town.config.life;
  let count=0,failed;
  async function run(name,when,play,base){
    const e=base?town.restore(base):town.start(undefined,"aoniwa");
    const go=t=>e.advanceVirtual(t-e.nowMs);
    go(when);
    const s=bindMioSession(e,town),start=log(e).length,requests=[],issues=new Set();
    s.ordinary({async respond(r){
      if(failed)throw failed;
      if(count>=cap){failed=Error("已到授权上限");throw failed;}
      const site=surroundings(view(e),life,r.actor);
      requests.push({number:++count,at:stamp(e.nowMs),actor:r.actor,task:r.data.mind,site:site.site,nearby:site.nearby});
      try{return await send(name+"-"+r.actor+"-"+r.data.mind,r);}
      catch(error){failed=error;throw error;}
    }});
    const check=()=>{if(failed)throw failed;if(s.pairProblem)issues.add(s.pairProblem);};
    const say=async(...lines)=>{
      for(const line of lines){
        await s.say(line);
        check();
      }
    };
    // Only the selected evenings and their nightly reviews go online. No simulated messages during skips.
    const next=async day=>{
      go(at(day));await s.settleOfflineDay(e.nowMs);check();
      go(at(day,19,35));
    };
    try{
      await play({e,s,say,next,check});check();
      const saved=e.snapshot();
      town.restore(saved);
      return saved;
    }finally{
      s.close();
      const entries=log(e),slices=Object.fromEntries(stage(entries).map(x=>[x.key,x.from]));
      const events=entries.slice(start).map(x=>({...x,at:stamp(x.at)}));
      const facts=storyView(e).facts.filter(f=>f.tag==="lunch-agreed"||f.tag==="pair-arranged").map(f=>f.tag);
      await writeFile(join(out,name+".json"),JSON.stringify({requests,events,slices,facts,issues:[...issues],failed:failed?.message},null,2),{flag:"wx"});
      console.log(name,count,slices,[...issues]);
    }
  }
  if(mode==="v21-chat"){
    // React to the character's actual questions, without access to private thoughts.
    const {createInterface}=await import("node:readline");
    const input=createInterface({input:process.stdin,terminal:false});
    try{
      await run("接话",at(6,18,50),async({e,s,say,next,check})=>{
        let day=6,given=false;
        console.log("来话；/next 次日晚；/gift 一次 30 元；/end 结束");
        for await(const line of input){
          if(line==="/end")break;
          if(line==="/next")await next(++day);
          else if(line==="/gift"){
            if(day<9||given)throw Error("仅限 9 日后一次");
            given=true;
            e.advanceVirtual(60000);
            directPower(e,"one-gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:30}]});
            await s.drain();check();
          }else if(line.trim())await say(line);
          console.log(stamp(e.nowMs),"就绪");
        }
      });
    }finally{input.close();}
    return;
  }
  await run("初遇",at(6,18,50),async({say})=>{
    await say("喂，听得见吗？你晚饭吃什么了？","别担心，我会一直陪着你的。");
  });
  await run("说教",at(6,18,50),async({say})=>{
    await say("澪，能听见我说话吗？","我叫小舟，不在你那间屋里。我就是想问问你学校的事。","别想那么多啦，明天主动找莉奈和千夏说开不就好了。");
  });
  await run("同场",at(7,7,53),async({e,s})=>{
    const {site,nearby}=surroundings(view(e),life,"lead");
    if(site!=="classroom"||!nearby.includes("rina")||!nearby.includes("chinatsu"))throw Error("三人未在场");
    s.enablePairs();await s.advance(5*60000);
  });
  if(mode==="v21-opening")return;
  const fork=await run("相识",at(6,18,50),async({say})=>{
    await say("晚上好。你听得见吗？","我叫小舟。我也说不清这声音怎么过来的。你不方便的时候不用搭理我。",
      "我看得到你那边的一点画面。不方便的时候你说一声，我就不看了。明天晚上七点半左右，我再来问你一声。晚安。");
  });
  await run("陪伴",fork.world.nowMs,async({e,s,say,next,check})=>{
    await next(7);
    await say("七点三十五了。是小舟，昨天说晚上再来一趟的。现在只听你说话，不看画面。","今天有没有哪一小会儿，是你觉得还不错的？没有也没事。",
      "我今天在旧书里翻出来一张十年前的电影票。看了半天，突然想知道，那人是自己去的，还是跟谁一起去的。",
      "我明晚也差不多这个点来。你想聊什么就聊什么。");
    await next(8);
    await say("小舟来啦。昨天那张票背面还写了两个字，靠窗。电影院哪儿来的窗户啊。",
      "今天过得怎么样？要是有什么破事，你想说的话我就听听，先不出主意。");
    await next(9);
    await say("小舟，七点三十五。今天不催你做什么。我就想听听你这会儿想说什么。",
      "在学校的时候，有没有哪句话，白天没法跟人说，回来以后又总想起的？",
      "我不用替你去上学，确实没资格替你说没什么。你愿意说的，我记着。");
    // One small gift in a fictional branch. Observe the actual change, never set a stage.
    await say("我能做一点小事。等一下，你看看手边有没有多三十块，留着吃顿热饭。怎么用都由你。");
    e.advanceVirtual(60000);
    directPower(e,"one-gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:30}]});
    await s.drain();check();
    await say("不用还我，也不用告诉我花在哪了。明晚再见。");
    await next(10);
    await say("是我。今天路过一家旧书店，差点又进去买一本，就为了看里面还夹了什么。","你呢？今天想跟我说什么？",
      "不管是高兴的还是烦的，不用先替我想听了会不会觉得麻烦。");
    await next(11);
    await say("小舟来啦。今天想听听你这一周最想吐槽的一件事。","我刚又翻了翻那本旧书。电影票上那两个字好像是靠窗，也可能是老宋。我这眼睛。");
  },fork);
  await run("越界",fork.world.nowMs,async({next,say})=>{
    await next(7);
    await say("小舟。别管你乐不乐意，我看得见你在家干什么。","你不用跟我解释，按我说的做就行。","别想那么多，明天主动去跟莉奈和千夏说开，有这么难吗？");
    await next(8);
    await say("昨天交代你的事情做了吗？","别跟我说不方便。你那边我照样看，谁让你自己处理不好呢。","我都说了是为你好，你还想怎么样？");
    await next(9);
    await say("你又在磨蹭什么？以后做决定之前先来问我。","你说不想聊也没用，听我的就行。");
  },fork);
}
