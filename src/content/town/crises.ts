import type { Json } from "../../core/json.ts";
import type { StoryOptions } from "../../story/runtime.ts";
import type { Score } from "../../story/types.ts";
import { momentClaims } from "./moments.ts";

const day = 1440;
const year = 365 * day;
export const crisisIds = ["campus-crisis","friendship-crisis","study-crisis","money-crisis"] as const;
type CrisisId = typeof crisisIds[number];
export const crisisTitles: Readonly<Record<CrisisId,string>> = {
  "campus-crisis":"分组名单上的空位", "friendship-crisis":"两个人的午休",
  "study-crisis":"习题本缺掉的一页", "money-crisis":"撑到下次到账",
};

type Stage = { title:string; node:Json };
type Turn = [fact:string, next:string, title:string];

// Presentation is keyed by authored facts. Character prompts only receive explicit first-person observations.
const titles: Record<string,string> = {
  "campus-repeated":"分组时第三次落单","work-split-signed":"澪和莉奈各自写下了负责的工作",
  "peer-study-circle":"两次实际交换过笔记","pact-in-class":"签过分工表后又上了一堂课",
  "roster-in-class":"班主任听过经过后又上了一堂课","peers-in-class":"有了交换笔记的同伴后又上了一堂课",
  "lunch-apart":"澪吃完学校的午餐，这回千夏没有在旁边","friend-own-time":"澪用空闲时间做了自己想做的事",
  "friend-returned":"澪和千夏在不同的两天都见了面","study-outline":"翻作业本时留了一道还要再看的题",
  "study-retried":"答疑后自己重新动了笔","pantry-cooked":"按伙食预算在家做了饭",
  "meal-from-plan":"做过预算，也吃到了自己做的饭","meal-after-call":"家庭款到账后真实吃了一餐",
  "meal-with-reserve":"吃过一餐时手上还留有周转款",
};
const protectedTags = new Set([
  "mio-good","mio-bad","campus-safe","friendship-choice","studies-steady","budget-steady",
  "exclusion-history","friendship-history","grades-history","budget-history","rumour-history",
  "campus-incident","school-lag","budget-tight","friend-distance-kept","shared-notes","friend-heard",
  "teacher-listened","study-help","budget-plan","family-help","mutual-confidence-established",
  "work-split-signed","pact-in-class","roster-in-class","peers-in-class","pantry-cooked","meal-after-call","meal-with-reserve",
]);
const branch = (on:string,next:string,tag:string,title:string) => {
  titles[tag] = title;
  protectedTags.add(tag);
  return {on,next,tag};
};
function crossroads(title:string, prefix:string, turns:Turn[], importance=2): Stage {
  const routes = turns.map(([tag]) => ({on:tag,tag}));
  const branches = turns.map(([tag,next,text]) => {
    protectedTags.add(tag);
    return branch(tag,next,prefix+"-"+tag,text);
  });
  return {title,node:{kind:"objective",start:0,end:year,routes,branches,importance}};
}

type Meeting = {
  id:string; title:string; action:string; place:string; asks:Score[]; day:number; from:number; until:number;
  next:string; fallback:string; accepted:string; done:string; missed:string;
};
// Sunday 18:00 is the town origin. On first reaching this node, offer its next weekly opening once.
function meeting(o:Meeting): Record<string,Stage> {
  const from = o.day*day + o.from - 18*60;
  const until = o.day*day + o.until - 18*60;
  const doing = o.id+"-visit";
  return {
    [o.id]:{title:o.title,node:{kind:"choice",start:0,end:year,importance:2,
      score:o.asks[0]!,...(o.asks.length>1?{consents:o.asks.slice(1)}:{}),
      offer:{actors:o.asks.map(s=>s.actor),action:o.action,places:[o.place],earliest:from,latest:until,intervalDays:7},
      branches:[branch("accept",doing,o.id+"-yes",o.accepted),
        branch("decline",o.fallback,o.id+"-declined",o.missed),
        branch("timeout",o.fallback,o.id+"-past",o.missed)]}},
    [doing]:{title:o.title,node:{kind:"objective",start:0,end:year,perform:true,importance:3,
      branches:[branch("done",o.next,o.id+"-done",o.done),
        branch("blocked",o.fallback,o.id+"-blocked",o.missed),
        branch("timeout",o.fallback,o.id+"-late",o.missed)]}},
  };
}

const campusRoutes: Turn[] = [
  ["class-pact-held","completed","两个人写下的分工在新课堂里用上了"],
  ["class-roster-held","completed","几次点名后，澪在分组名单上有了位置"],
  ["class-peer-held","completed","从交换笔记开始，她有了能一起进组的同学"],
];
const campus: Record<string,Stage> = {
  roster:crossroads("老师把分组名单传到了后排","roster",[
    ["teacher-listened","work-table","班主任单独听完了澪的经过"],
    ["shared-notes","deskmates","有人愿意与澪交换笔记"],
    ["campus-incident","empty-desk","名单传完了，澪的名字还在外面"],
  ]),
  "empty-desk":crossroads("留下一份分工记录，或找愿意坐过来的人","empty-desk",[
    ["teacher-listened","work-table","澪把分工情况讲给了班主任"],
    ["shared-notes","deskmates","图书馆里有人先坐到了她对面"],
    ["campus-repeated","no-seat","这已经是第三次分组时落单"],
  ]),
  "no-seat":crossroads("接连三次落单，求助的路仍开着","no-seat",[
    ["teacher-listened","work-table","班主任答应重新核对分组"],
    ["shared-notes","deskmates","从一次交换笔记开始试着结伴"],
  ]),
  ...meeting({id:"work-table",title:"要和莉奈一起核对这一页分工吗",action:"compare-roles",place:"classroom",
    asks:[{actor:"lead",trait:"sincere",base:1,weight:.7,threshold:20,other:"rina",relationWeight:.15},
      {actor:"rina",trait:"responsible",base:-4,weight:.8,threshold:19,other:"lead",relationWeight:.25}],
    day:10,from:959,until:1022,next:"classweek",fallback:"classweek",
    accepted:"两人都答应放学后留在教室核对分工",done:"两人亲手把各自负责的部分写在同一页上",
    missed:"这次没能一起核对，之后仍可从老师或同学那里得到支持"}),
  deskmates:crossroads("一次交换之后，还会有人留座吗","desk",[
    ["peer-study-circle","classweek","两次交换笔记，课上有了可以搭话的同学"],
    ["teacher-listened","work-table","班主任愿意帮忙核对分工"],
  ]),
  classweek:crossroads("回到实际的课上，看看新的分组能否维持","classweek",campusRoutes,4),
};

const friendOutcomes: Turn[] = [
  ["friend-returned","completed","没有人催促，她们第二次走到了约好的地方"],
  ["friend-contact-chosen","completed","她们说开了，也给彼此留了自己的下午"],
  ["friend-distance-kept","completed","澪为自己留了位置，两个人可以各走各的路"],
];
const friendship: Record<string,Stage> = {
  lunch:crossroads("以前总会有人替她看着午餐的位置","lunch",[
    ["friend-heard","after-talk","她和千夏终于把没说完的话说完了"],
    ["campus-safe","park-invite","分组不再那么难，澪想起了以前的午休"],
    ["lunch-apart","separate-tables","这次午饭，没有像从前一样碰见千夏"],
  ]),
  "separate-tables":crossroads("没人来找的时候，今天的空闲留给谁","tables",[
    ["friend-heard","after-talk","她们自己找到了说话的机会"],
    ["campus-safe","park-invite","学校里的日子稳下来，要不要再约她一次"],
    ["shared-notes","park-invite","可以认识新朋友，也可以给旧朋友留个下午"],
  ]),
  ...meeting({id:"park-invite",title:"周六要不要在公园见一面",action:"talk-old-friend",place:"park",
    asks:[{actor:"chinatsu",trait:"sincere",base:-15,weight:.7,threshold:20,other:"lead",relationWeight:.3},
      {actor:"lead",trait:"sincere",base:-15,weight:.7,threshold:20,other:"chinatsu",relationWeight:.3}],
    day:13,from:978,until:1062,next:"after-talk",fallback:"own-table",
    accepted:"两个人分别答应了周六的公园之约",done:"她们在公园把那段话说完了",
    missed:"这次没有见成，澪把下午留了出来"}),
  "own-table":crossroads("不必等在原处，也可以等以后再开口","own-table",[
    ["friend-heard","after-talk","后来她们在另一次相处里听完了对方"],
    ["friend-distance-kept","completed","一段没能恢复原样的友谊也有了去处"],
  ],4),
  "after-talk":crossroads("话说完了，今后要怎么相处","after-talk",friendOutcomes,4),
};

const studyOutcomes: Turn[] = [
  ["study-tutor-return","completed","她用订正后的办法，自己接住了后来的课"],
  ["study-independent","completed","一页页补过的笔记终于和课堂接上了"],
];
const study: Record<string,Stage> = {
  notebook:crossroads("翻开作业本，找出最先掉队的地方","notebook",[
    ["study-help","practice","补课时把问题拆成了能自己再做的一步"],
    ["study-outline","unfinished","澪自己留了一行还要再看的题"],
    ["school-lag","behind","课表和作业都对不上当前进度"],
  ]),
  unfinished:crossroads("给当天补下来的题找一段完整的时间","unfinished",[
    ["study-help","practice","老师和她一起重新走了一遍难处"],
    ["study-independent","completed","靠后来的复习与到课，她自己补上了缺页"],
    ["study-interrupted","behind","这天没有把复习接下去，缺的那页还在"],
    ["campus-safe","desk-hour","学校里的日子缓过来，可以约一段答疑"],
  ]),
  behind:crossroads("漏掉一次复习后，先找回能坐下来的一段时间","behind",[
    ["study-help","practice","后来有了一次当面的答疑"],
    ["study-independent","completed","她自己重新排好课后的复习"],
    ["campus-safe","desk-hour","课堂里的压力缓下来，留出了答疑的可能"],
    ["budget-steady","desk-hour","伙食有了着落，留出了课后的一段时间"],
  ]),
  ...meeting({id:"desk-hour",title:"周一放学后，图书馆留了一段答疑时间",action:"tutoring",place:"library",
    asks:[{actor:"lead",trait:"responsible",base:0,weight:.8,threshold:22}],day:15,from:972,until:1048,
    next:"practice",fallback:"practice",accepted:"澪答应带着没弄懂的一页去图书馆",
    done:"她和老师一起把那道题重新走了一遍",missed:"这次答疑没能成行，作业本还在自己手里"}),
  practice:crossroads("下一次没有人代做，看看自己能否跟上","practice",studyOutcomes,4),
};

const moneyOutcomes: Turn[] = [
  ["budget-week-planned","completed","照着自己算的伙食单，吃够了也留得下钱"],
  ["budget-week-family","completed","家庭周转款真的撑过了一周的伙食"],
  ["budget-week-reserve","completed","原有周转金经得起连续几天的实际吃饭开支"],
];
const money: Record<string,Stage> = {
  wallet:crossroads("把余额、晚饭和下次到账放在一起算","wallet",[
    ["budget-plan","menu","她在自己的书桌上算过一周的伙食"],
    ["family-help","paid-week","电话里的周转款已经实际到账"],
    ["budget-tight","thin-purse","有几餐没吃好，手里的钱也快不够"],
    ["budget-week-reserve","completed","实际吃了几天饭，仍留得出下一周的开支"],
  ]),
  "thin-purse":crossroads("存下的零钱和冰箱里的食材都要用起来","thin-purse",[
    ["budget-plan","menu","她把剩下的钱排进每一餐"],
    ["family-help","paid-week","家里已经把商量的周转款转来"],
    ["campus-safe","home-call","在学校有人听过她说话，也许能再给家里打个电话"],
    ["budget-week-reserve","completed","后来的周转金支持了连续几天的实际吃饭"],
  ]),
  ...meeting({id:"home-call",title:"这个周三晚上，要不要给家里打个电话",action:"family-call",place:"room",
    asks:[{actor:"lead",trait:"resolve",base:-5,weight:.7,threshold:25}],day:17,from:1150,until:1235,
    next:"paid-week",fallback:"settle-week",accepted:"澪给自己留了打电话的时间",
    done:"澪亲自向家里讲了下次到账前的开支",missed:"这次电话没有打成，还可以按自己的办法过日子"}),
  menu:crossroads("写下的菜单，要真正变成一顿饭","menu",[
    ["meal-from-plan","settle-week","厨房里的食材成了自己吃下去的一餐"],
    ["family-help","paid-week","列清开支后，她也接了家里的一点援手"],
    ["budget-list-short","settle-week","菜单列出来了，手里的钱还是没跟上"],
    ["budget-week-reserve","completed","手上的结余足以覆盖这段日常开支"],
  ]),
  "paid-week":crossroads("到账的那一刻，伙食账才刚刚开始","paid-week",moneyOutcomes,4),
  "settle-week":crossroads("几天的饭都吃过后，再看余下多少钱","settle-week",moneyOutcomes,4),
};

const stages: Record<CrisisId,Record<string,Stage>> = {
  "campus-crisis":campus,"friendship-crisis":friendship,"study-crisis":study,"money-crisis":money,
};
const entries: Record<CrisisId,[string,string]> = {
  "campus-crisis":["roster","exclusion-history"],"friendship-crisis":["lunch","friendship-history"],
  "study-crisis":["notebook","grades-history"],"money-crisis":["wallet","budget-history"],
};
export const authoredCrises: NonNullable<StoryOptions["initial"]> = crisisIds.map(id => {
  const [entry,source] = entries[id];
  const trait = id === "campus-crisis" ? "sincere" : id === "study-crisis" ? "responsible" : null;
  return {id,causes:[source],definition:{id,version:2,entry,deadline:year,size:"large",
    traits:[...(trait?[{actor:"lead",key:trait,delta:3,on:"completed"}]:[]),
      ...(id==="campus-crisis" ? [
        {actor:"lead",key:"resolve",delta:1,on:"completed",experience:"work-split-mio"},
        {actor:"rina",key:"responsible",delta:2,on:"completed",experience:"work-split-rina"},
        {actor:"shiori",key:"sincere",delta:2,on:"completed",experience:"shared-notes"},
      ] : id==="friendship-crisis" ? [{actor:"chinatsu",key:"sincere",delta:2,on:"completed",experience:"friend-heard-chi"}] : [])],
    nodes:Object.fromEntries(Object.entries(stages[id]).map(([key,s])=>[key,s.node]))}};
});
export const crisisFactTitles: Readonly<Record<string,string>> = titles;

// The raw P3 debug input is distinct from the ordinary model compiler. Neither may write authored evidence.
export const crisisInputGuards: Pick<StoryOptions,"externalDefinition"|"externalInput"> = {
  externalDefinition(d) {
    const reserved=(s:string)=>s.startsWith("episode-")||s.startsWith("happening-")||Object.hasOwn(momentClaims,s);
    if (reserved(d.id)||Object.values(d.nodes).some(n=>n.branches.some(b=>protectedTags.has(b.tag)||reserved(b.tag)||b.observations.some(o=>reserved(o.tag)))))
      throw new Error("外来故事不能写入正式危机的事实");
  },
  externalInput(raw) {
    if (!raw || Array.isArray(raw) || typeof raw !== "object") return;
    const targets = [raw.id,...(Array.isArray(raw.replaces)?raw.replaces:[])];
    if (targets.some(id=>typeof id==="string" && (id.startsWith("episode-")||Object.hasOwn(crisisTitles,id))))
      throw new Error("外来故事不能改写正式危机");
  },
};

// V2 exposes the route the character experienced. Its aggregate marker is private world bookkeeping.
export function recoveryOutcome(tag:string) {
  switch(tag){
    case "class-pact-held":case "class-roster-held":case "class-peer-held":return "campus-safe";
    case "budget-week-planned":case "budget-week-family":case "budget-week-reserve":return "budget-steady";
    case "study-independent":case "study-tutor-return":return "studies-steady";
  }
}

export const crisisClaims: Record<string,string> = {
  "campus-repeated":"我已经好几次站在传完的分组名单旁边，没找着自己的名字。",
  "work-split-mio":"放学后在教室里，我把自己负责的几行写了出来。莉奈也填了她的那一栏。",
  "work-split-rina":"我在分工表上填了自己负责的部分。澪也写上了她的。",
  "peer-study-circle":"已经不止一次和同学坐下来交换笔记，下次想一起进组时有了能问的人。",
  "class-pact-held":"最近上课照着那张分工表做事，我终于不用把每一项都接过来。",
  "class-roster-held":"最近几回上课，按班主任核对过的名册分组，我也分到了自己的事。",
  "class-peer-held":"能交换笔记的人慢慢熟了。最近几次上课，分组都没再把我落下。",
  "lunch-apart":"那天我吃完了学校的午餐。以前，千夏经常还在旁边慢慢挑最后那一口。",
  "friend-own-time":"空下来的这段时间，我拿来做自己想做的事了。",
  "friend-returned":"那次在公园聊过以后，我们后来又见了一回。第二次开口没那么难了。",
  "friend-returned-chi":"后来又在公园和澪说上了话，我还想和她一回一回慢慢来。",
  "friend-contact-chosen":"我们把话说开了。我也想把一些下午留给自己，以后碰上再聊就好。",
  "study-outline":"写作业时我在页边留下了还没弄懂的一处，下次就从那里开始。",
  "study-interrupted":"今天那页复习没接下去，合上本子的时候我还记得停在哪儿。",
  "study-retried":"答疑之后，我又自己动手做了一次，这回能找出卡住的那一步了。",
  "study-tutor-return":"定下来的复习我自己做了几天，老师讲过的步骤也能再用出来。",
  "study-independent":"重新翻过的笔记和实际上的课，终于能一页页对起来了。",
  "meal-from-plan":"算过开支后，自己做的饭确实吃进了肚子，省下的那笔钱还在。",
  "budget-list-short":"菜单写过了，这几天手里的钱还没跟上，有一餐没吃好。",
  "budget-week-planned":"我按自己算的办法吃了几天饭，下一周也还留得出伙食费。",
  "budget-week-family":"家里转来的那笔钱用过几天，饭能好好吃，手里也还有结余。",
  "budget-week-reserve":"这几天吃饭的钱都实际花过了，看过余额，我能把下一周也排进去。",
};
for (const tag of Object.keys(crisisClaims)) protectedTags.add(tag);
