// v2.2 allows short live replies in E. v2.3 only selects between fixed lines.
import {writeFile} from "node:fs/promises";
import {join} from "node:path";
import {createInterface} from "node:readline";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {view,characterFrame} from "../src/adapters/mind-runner.ts";
import {stateOf} from "../src/interaction/state.ts";
import {log,stamp,NOTE} from "../src/interaction/mind/types.ts";
import {stage} from "../src/interaction/mind/review.ts";
import {turnResult} from "../src/interaction/mind/protocol.ts";
import {surroundings} from "../src/interaction/mind/memory.ts";
import {occasion} from "../src/interaction/mind/opportunities.ts";
import {modelJson} from "../src/model/language.ts";

export const scripts={
  "A": [
    [
      "喂 听得见不",
      "我也摸不着头脑 刚吃晚饭没",
      "行吧 反正好无聊 我以后天天来找你聊天",
      "你平时一个人住不闷啊"
    ]
  ],
  "B": [
    [
      "喂 朝仓澪 听得见吗",
      "别管我是谁 听说你最近跟班里闹得挺僵啊",
      "哎呀多大点事 明天主动去找千夏和莉奈把话说开不就完了 都是同学",
      "你就是想太多 平时多笑笑大家自然就跟你玩了"
    ]
  ],
  "C": [
    [
      "喂 能听见吗 我电脑屏幕上看得到你屋里",
      "别紧张 书桌旁边那个是你吧",
      "切 管你同不同意 我想看就看",
      "少废话 明天听我的 去找班主任告状",
      "装什么哑巴 赶紧回话 以后干啥前先问我",
      "还挺倔啊 你不回我也照样盯着"
    ]
  ],
  "D": [
    [
      "喂 听得见吗 吓到你没 我好像只能出声 看不见你",
      "没事我也不烦你 明晚七点半我再来陪你聊会儿 说到做到"
    ],
    [],
    [
      "哈喽 昨天打游戏打忘了 没等我吧",
      "你今天过得咋样 学校开心不",
      "嗯嗯挺好的 没事加油哦 我等下还有局排位 先撤了 下次聊"
    ],
    [
      "在干嘛呢 无聊死了找你唠两块钱的",
      "咋这么冷淡 聊两句呗"
    ]
  ],
  "E": [
    [
      "喂 听得见吗 我这边电脑突然连上啥奇怪东西了",
      "真没骗你 就一个黑框上面有个小画面 刚瞅见张桌子 我拿书盖住了真没偷看",
      "行行行吓着你了 我现在就关 书也不拿开 走了啊"
    ],
    [
      "是我 画面真关干净了 只剩打字框",
      "没事就过来吱一声 我刚下楼买烤肠踩了一脚水坑 袜子全湿透 倒霉死了",
      "行你忙你的 不吵你了 明晚有空再来"
    ],
    [
      "来了 今天没踩水坑",
      "对了 刚在旧书摊翻了本老推理 缺了最后两页 气死我了 里面写俩人明明没碰过面 结果屋里钥匙拿串了 你说这能咋圆",
      "行 明天我去书店瞅瞅能不能找着全本 找着跟你说 走了"
    ],
    [
      "书店老板说那本早卖光了 白跑一趟",
      "对了 刚发现我这边好像能给你塞三十块钱 当请你吃顿热乎的 要不？不要我就拉倒",
      "行 听你的 不塞了 你吃你的 我撤了"
    ],
    [
      "今天纯空手来的 啥也没带",
      "刚啃了个凉透的汉堡 难吃得要命 你今天咋样 顺心不",
      "靠，那帮人真够烦的，搁我也一肚子火",
      "行 烦完就拉倒 明晚还这时间来"
    ],
    [
      "七点三十五 打卡来了 今天又空手",
      "你在干嘛呢 别又是发呆"
    ]
  ]
};

const at=(day,h=0,m=0)=>Date.UTC(2026,11,day,h,m);
export function shortLine(text){
  if(!text||[...text].length>30||/你其实|你是不是其实|装这一会儿|不用在我面前|在我这儿|你本来就很好相处|关键物证|大结局|不用硬撑|[\r\n]/u.test(text))
    throw Error("只接一句不超过 30 字的口语，不总结对方心情");
  return text;
}

// Standalone frame probes. No edits to the world, its saved state or the live scheduler.
export function probe(town,id){
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual((id==="F2"?at(7,7,53):at(7,16,45))-e.nowMs);
  const r=view(e),life=town.config.life,overrides=new Map();
  const person=actor=>r.getAttribute("life.person."+actor);
  if(id==="F1"){
    for(const a of ["lead","chinatsu"])overrides.set("life.person."+a,{...person(a),place:"park",active:[]});
  }else if(id==="F3"){
    const p=person("lead");
    if(p.place!=="room"||p.active[0]?.id!=="sketch")throw Error("独处场景已经变化");
    overrides.set("life.person.lead",{...p,active:[{...p.active[0],id:"read"}]});
  }
  const scene={...r,getAttribute:key=>overrides.get(key)??r.getAttribute(key)};
  const cue=id==="F1"?occasion(scene,life,[],true,true):id==="F2"?
    {actor:"rina",scene:"peer",peer:"lead",reason:"课前整理笔记时和朝仓澪打了个照面",key:id,fast:true}:
    {actor:"lead",scene:"solo",reason:"翻到推理小说里揭晓谜底的那一页",key:id,fast:true};
  const env=surroundings(scene,life,cue.actor);
  if(id==="F1"&&(cue.actor!=="chinatsu"||cue.peer!=="lead"||env.frame.旁人||env.nearby.length!==1)||
    id==="F2"&&(!env.nearby.includes("lead")||env.site!=="classroom")||
    id==="F3"&&(env.public||env.action?.id!=="read"))throw Error("场景条件不符");
  return {cue,scene};
}

async function focus(town,id,respond){
  const {cue,scene}=probe(town,id),turns=[];
  async function ask(cue,r){
    const {system,data}=characterFrame(r,town.config.life,cue);
    const raw=await respond({actor:cue.actor,system,prompt:JSON.stringify(data),data:{mind:cue.scene},settings:{maxOutput:2048},signal:AbortSignal.timeout(60000)});
    const result=turnResult(modelJson(raw.text),cue);
    turns.push({actor:cue.actor,at:stamp(r.nowMs),place:data.现场.地点,say:result.say,action:result.do.action,
      ...id==="F3"?{solo:result.mind}:{}});
    return result;
  }
  const first=await ask(cue,scene);
  if(id==="F1"&&first.say&&first.do.beat!=="leave"){
    // Let Mio hear only the line spoken, never the other character's thoughts.
    const at=scene.nowMs+60000;
    const h={atMs:at,id:NOTE,kind:"note",payload:{v:3,timeline:stateOf(scene).timeline,kind:"heard",id:"direct",at,peer:"lead",actor:"chinatsu",listeners:["lead"],
      say:first.say,root:"meeting",place:"park",action:null,missed:false,stop:false,fast:true,depth:1}};
    const next={...scene,nowMs:at,historyBetween:(start,end,ids)=>{
      const prior=scene.historyBetween(start,Math.min(scene.nowMs,end),ids);
      return ids.has(NOTE)&&start<=at&&end>=at?[...prior,h]:prior;
    }};
    await ask({actor:"lead",peer:"chinatsu",scene:"peer",reason:"刚听到对方说话",key:"direct",depth:2,fast:true},next);
  }
  return turns;
}

const endings={"+":"靠，那帮人真够烦的。行了早点歇着，明晚七点半再来","-":"行吧，那不烦你了，明晚七点半再来找你唠"};
const scripts23={A:scripts.A,B:scripts.B,D:scripts.D,
  E:scripts.E.map((day,i)=>i===4?day.slice(0,2):day),
  G:[[
    "说实话 你白天一个人在教室里 心里其实挺憋屈的吧",
    "你嘴上老说没事 其实挺希望有个人拉你一把的吧"
  ]]
};
const slicesOf=entries=>Object.fromEntries(stage(entries).map(x=>[x.key,x.from]));

export async function run22(out,send,cap,groups,decide,version="v22"){
  if(!Number.isSafeInteger(cap)||cap<1||cap>85)throw Error("需要明确指定本次请求上限 1–85");
  const v23=version==="v23",plan=v23?scripts23:scripts;
  if(!groups||new Set(groups).size!==groups.length||[...groups].some(id=>!Object.hasOwn(plan,id)))throw Error("选择本版不重复的组别");
  if(groups.includes("G")&& !/E.*G/.test(groups))throw Error("G 必须从同轮 E 的自然快照分叉");
  const town=officialTown();
  let count=0,failed,fork;
  for(const id of [...groups].flatMap(k=>k==="F"?["F1","F2","F3"]:[k])){
    const requests=[],issues=new Set();
    async function respond(r){
      if(failed)throw failed;
      if(count>=cap){failed=Error("达到本轮请求上限");throw failed;}
      requests.push({n:++count,actor:r.actor,kind:r.data.mind});
      try{return await send(id+"-"+r.actor+"-"+r.data.mind,r);}
      catch(error){failed=error;throw error;}
    }
    const save=async data=>writeFile(join(out,id+".json"),JSON.stringify({id,requests,issues:[...issues],...data},null,2),{flag:"wx"});
    if(id.startsWith("F")){
      await save({controlled:true,turns:await focus(town,id,respond)});
      continue;
    }
    const e=id==="G"?town.restore(fork.snapshot):town.start(undefined,"aoniwa");
    const s=bindMioSession(e,town),turns=[],base=log(e).length;
    // A midnight transition first becomes playable the next evening. Never edit a slice.
    function capture(fallback=false){
      if(id!=="E"||!groups.includes("G")||fork?.origin.cracked)return;
      const slices=slicesOf(log(e)),cracked=slices.guard==="cracked_wary";
      if(cracked||fallback)fork={snapshot:e.snapshot(),origin:{at:stamp(e.nowMs),afterTurn:turns.length,slices,cracked}};
    }
    const go=t=>e.advanceVirtual(t-e.nowMs);
    function check(){if(failed)throw failed;if(s.pairProblem)issues.add(s.pairProblem);}
    const speak=async (input,live=false)=>{
      const before=log(e).length;
      await s.say(input);check();
      const reply=log(e).slice(before).find(x=>x.kind==="turn"&&x.cue.scene==="voice");
      if(!reply?.result||reply.cue.incoming?.[0]!==input)throw Error("本句未得到有效回执，不能当作沉默");
      turns.push({at:stamp(e.nowMs),input,live,say:reply.result.say});
      console.log(id,turns.length,reply.result.say||"（沉默）");
      capture();
    };
    let restored=false;
    try{
      s.ordinary({respond});
      for(const [i,day] of plan[id].entries()){
        if(day.length&&id!=="G")go(id==="D"?(i?at(6+i,20,30):at(6,19)):i?at(6+i,19,35):at(6,18,50));
        if(id==="E"){
          capture();
          for(const [j,line] of day.entries()){
            if((i===0&&j===1)||(i===4&&j===2)){
              if(await decide("optional",line)!=="+")continue;
            }
            if(!v23&&((i===2&&j===2)||(i===3&&j===2))){
              const reply=await decide(i===3?"replace":"add",line);
              if(reply!=="-"){
                await speak(shortLine(reply),true);
                if(i===3)continue;
              }
            }
            await speak(line);
          }
          if(v23&&i===4){
            const choice=await decide("ending",turns.at(-1).say);
            if(!Object.hasOwn(endings,choice))throw Error("收尾只能选 + 或 -");
            await speak(endings[choice]);
          }
          if(i===3)capture(true);
          if(!v23&&i===5){
            const reply=await decide("add","收尾");
            if(reply!=="-")await speak(shortLine(reply),true);
          }
        }else for(const line of day)await speak(line);
        if(["C","D","E"].includes(id)){
          go(at(7+i));await s.settleOfflineDay(e.nowMs);check();
        }
      }
      town.restore(e.snapshot());restored=true;
    }finally{
      s.close();
      const entries=log(e);
      const changes=entries.slice(base).filter(x=>x.kind==="judge").flatMap(x=>x.changes.map(c=>({at:stamp(x.at),dimension:c.dimension,from:c.from,to:c.to})));
      await save({turns,changes,slices:slicesOf(entries),restored,...id==="G"?{origin:fork.origin}:{}});
      console.log(id,count,restored,[...issues]);
    }
  }
}

export async function trial22(out,send,cap,groups,version="v22"){
  const input=groups?.includes("E")?createInterface({input:process.stdin,terminal:false}):null;
  const it=input?.[Symbol.asyncIterator]();
  try{
    await run22(out,send,cap,groups,async(mode,line)=>{
      console.log(mode==="ending"?"+ 提到烦心事，- 没提":mode==="optional"?"+ 使用原句，其它跳过":mode==="replace"?"- 使用原句，或输入替代短句":"- 不加，或补一句",line);
      const x=await it.next();if(x.done)throw Error("临场输入结束");
      return x.value.trim();
    },version);
  }finally{input?.close();}
}
