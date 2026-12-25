import { shoppingMinutes,singlePurchase } from "./shop-counter.ts";
import { lifeLab } from "../life-lab.ts";
import { json } from "../../core/json.ts";
import { townPersonalRules } from "./goals.ts";
import { townActors } from "./cast.ts";
import { edges, circulation, survey, ordinary, places } from "./map.ts";
import { signals, crossingSignals } from "./railway.ts";
import * as grid from "./footways-v1.ts";
import { footways } from "./footways.ts";
import { economy, inventoryCaps, weekEnvelope } from "./stock.ts";
import type { Action, Effects, LifeConfig } from "../../life/types.ts";

const network = { edition:circulation, interchange:"school", survey, paths:footways, signals,
  original:{paths:grid.footways,signals:crossingSignals(grid.crossings)} };
const afternoon = [13 * 60, 19 * 60] as const;
const satiety = { need:"hunger", minimum:35 };
const body = (label:string,minutes:number,extras:Partial<Action>={},effect:Effects={}):Action =>
  ({label,minutes,channels:["body","attention"],tags:["awake"],intensity:.15,interrupt:{minMinutes:4},
    phases:[{at:1,...effect}],...extras});
const hobby = (trait:string,base:number,cooldown:number,window: readonly [number,number] = afternoon): NonNullable<Action["auto"]> =>
  ({trait,base,cooldown,window,minimum:5,minimumEnergy:24});
const purchase = (id:string,label:string,auto:NonNullable<Action["auto"]>):Action => body(label,singlePurchase,{
  place:economy.offers[id]!.place,exact:true,facility:"counter",purchase:id,interrupt:false,auto,
});
const lunchPlaces:Record<string,string>={
  room:"table","chinatsu-home":"table","rina-home":"table","shiori-home":"table",
  classroom:"desk",canteen:"table",rooftop:"bench",convenience:"table",
};
const boughtMeal = (key:string,label:string,place?:string,base=12):Action => body(label,17,{
  ...(place ? {place,exact:true} : {settings:lunchPlaces}),facility:"table",auto:{...satiety,base,minimumResource:{key,minimum:1}},
  interrupt:{minMinutes:9,commitment:29}
},{resources:{[key]:-1},attributes:{satiety:51,conditioning:.18},mood:{ease:3}});
const cook = (ingredient:string,label:string):Action => body(label,23,{
  facility:"kitchen",requires:{cookware:1},
  auto:{...satiety,base:11,minimumResource:{key:ingredient,minimum:1}},interrupt:{minMinutes:17,commitment:24},
},{resources:{[ingredient]:-1,"packed-meal":1},mood:{ease:2}});
const attention = (label:string,minutes:number,gain:number,place?:string):Action => body(label,minutes,{
  intensity:.05, ...(place ? {place,exact:true} : {}), facility:"desk",interrupt:{minMinutes:10,commitment:12}
},{attributes:{knowledge:gain,study_credit:1}});

export function townLife(): LifeConfig {
  const base = json(lifeLab) as unknown as LifeConfig;
  const attributes = base.attributes;
  attributes.rates.satiety = {perHour:-3.55,perIntensity:-.85};
  attributes.rates.water = {perHour:-5.9,perIntensity:-1.2};
  attributes.rates.energy = {perHour:-3.0,perIntensity:-2};
  Object.assign(attributes.rates, Object.fromEntries(["conditioning","cleanliness","order","hope","study_credit","fitness_credit","reading_credit"]
    .map(key => [key,{perHour:key === "cleanliness" ? -.65 : key === "order" ? -.32 : 0,perIntensity:0,visible:false}])));
  attributes.conditioning = {reserve:"conditioning",energy:"energy",nutrition:"satiety",mealEnergy:.24,minimumCapacity:66};
  const actions: LifeConfig["actions"] = {
    walk:{...base.actions.walk!,intensity:1.15},
    idle:{...base.actions.idle!,label:"暂时歇一会儿",minutes:48},
    drink:{...base.actions.drink!,label:"喝水",facility:"water",phases:[{at:1,attributes:{water:53}}]},
    sleep:{...base.actions.sleep!,label:"睡觉",minutes:465,rates:{energy:17,water:4,satiety:1.4},
      auto:{...base.actions.sleep!.auto!,base:13,restTime:{dayStartMinute:450,nightStartMinute:1230,dayPenalty:59}},
      phases:[{at:1,mood:{ease:4},attributes:{conditioning:.28}}]},
    rest:body("靠在沙发上休息",26,{facility:"living-room",auto:{need:"sleep",base:-17,minimum:8,cooldown:240,window:[450,1200]},rates:{energy:15}},{mood:{ease:3}}),
    prepare:attention("在书桌前准备明天的课程",35,.32,"room"),
    "morning-reading":attention("参加晨读",20,.2,"classroom"),
    "sort-notes":body("理一理课桌上的书和笔记",4,{place:"classroom",exact:true,facility:"desk",interrupt:{minMinutes:1}}),
    "change-books":body("换好下一节课的书",3,{place:"classroom",exact:true,facility:"desk",intensity:.04,interrupt:{minMinutes:.5}}),
    "window-break":body("去教室窗边透口气",5,{place:"classroom",exact:true,channels:["body","hands","attention"],interrupt:{minMinutes:.5}}),
    "shelf-break":body("课间去图书馆看看书架",5,{place:"library",exact:true,facility:"shelves",channels:["body","hands","attention"],interrupt:{minMinutes:.5}}),
    "school-kit":body("照着明天的课表理好课本",11,{facility:"desk",intensity:.05}),
    "run-notes":body("记下今天的跑步练习",12,{facility:"desk",intensity:.05}),
    "phone-time":body("坐下来翻一会儿手机",18,{facility:"living-room",requires:{phone:1},intensity:.04}),
    "desk-rest":body("坐在课桌前歇一会儿",22,{place:"classroom",exact:true,facility:"desk",rates:{energy:9}},{mood:{ease:2}}),
    "morning-class":attention("上上午的课",220,.52,"classroom"),
    "afternoon-class":attention("上下午的课",150,.43,"classroom"),
    homework:{...attention("整理笔记和作业",37,.58),auto:{...hobby("responsible",-43,260,[960,1270]),goal:{id:"study-again",bonus:8}}},
    "library-study":{...attention("在图书馆补笔记",38,.64,"library"),
      auto:{...hobby("responsible",-46,360,[960,1050]),goal:{id:"study-again",bonus:9}}},
    "school-board":body("看校门口的通知",7,{facility:"notice-board",place:"school",exact:true,auto:hobby("hobby",-20,1440,[960,1090])}),
    "team-project":attention("整理小组作业的分工记录",35,1.25,"library"),
    "compare-roles":body("一起核对小组作业的分工表",18,{place:"classroom",exact:true,facility:"desk",
      channels:["body","speech"],interrupt:{minMinutes:14,commitment:34}},{attributes:{study_credit:1},mood:{ease:3}}),
    "lunch-seat":body("午休时一起坐一会儿",12,{place:"canteen",exact:true,facility:"table",
      channels:["body","speech"],interrupt:{minMinutes:6,commitment:24}},{mood:{ease:2}}),
    "school-exam":attention("做一次阶段测验",50,1.4,"classroom"),
    "library-read":body("在图书馆读书并记几句",35,{place:"library",exact:true,facility:"shelves",auto:{...hobby("detective",-53,600,[740,1060]),goal:{id:"shi-score",bonus:12}}},
      {attributes:{reading_credit:1},mood:{joy:6}}),
    "browse-books":body("在书架之间挑书",15,{place:"bookstore",exact:true,facility:"shelves",auto:hobby("detective",-51,1450,[970,1160])},{mood:{joy:4}}),
    "buy-novel":purchase("novel","买一本小说",{...hobby("detective",-50,7*1440,[960,1170]),resourceBelow:{key:"novel",value:1,weight:17},
      goal:{id:"save-book",bonus:8},minimumResource:{key:"cny",minimum:56}}),
    read:body("读推理小说",33,{facility:"desk",requires:{novel:1},auto:{...hobby("detective",-39,410,[740,1310]),localOnly:true},
      interrupt:{resume:true,minMinutes:4,expiresMin:95}},{attributes:{reading_credit:1},mood:{joy:7,ease:3}}),
    sketch:body("在速写本上画几笔",26,{facility:"desk",requires:{sketchbook:1},auto:hobby("sketch",-26,6*60,[920,1230])},{mood:{joy:8,ease:4}}),
    "listen-music":body("戴着耳机听音乐",24,{requires:{headphones:1},facility:"living-room",auto:hobby("music",-46,420,[990,1260])},{mood:{joy:6,ease:3}}),
    "listen-rain":body("在窗边听雨",16,{facility:"living-room",auto:{...hobby("rainy",-17,225,[420,1380]),weather:"rain",localOnly:true}},{mood:{joy:6,ease:4}}),
    "balcony-view":body("在阳台看会儿天色",14,{facility:"balcony",auto:{...hobby("stroll",-28,290,[970,1180]),localOnly:true}},{mood:{ease:5}}),
    "tidy":body("收拾房间和书桌",23,{facility:"living-room",auto:{trait:"responsible",base:-43,minimum:5,cooldown:28*60,window:[930,1260]}},{attributes:{order:40},mood:{ease:4}}),
    wash:body("简单洗漱",13,{facility:"bath",auto:{base:26,minimum:6,cooldown:10*60,window:[1080,530]}},{attributes:{cleanliness:24}}),
    shower:body("洗澡并换上干净衣服",22,{facility:"bath",auto:{base:35,minimum:5,cooldown:3*1440,window:[1120,1300]}},
      {resources:{soap:-1},attributes:{cleanliness:52},mood:{ease:5}}),
    laundry:body("把洗好的衣服晾到阳台",19,{facility:"balcony",auto:{base:27,minimum:5,cooldown:4*1440,window:[960,1150]}},{attributes:{cleanliness:9,order:13}}),
    cups:body("烧水并清洗餐具",12,{facility:"kitchen",requires:{cookware:1},auto:{base:21,minimum:4,cooldown:2*1440,window:[1020,1260]}},{attributes:{water:18,order:6}}),
    cook:cook("raw-basic","煮一顿简易家常饭"),
    "cook-fresh":cook("raw-fresh","用新鲜食材做饭"),
    "eat-home":boughtMeal("packed-meal","吃自己做的饭"),
    "eat-lunch":boughtMeal("hot-lunch","在食堂吃午餐","canteen"),
    "eat-bento":boughtMeal("bento","吃便利店便当",undefined,6),
    "buy-lunch":purchase("lunch","在食堂买午餐",{...satiety,base:8,window:[706,798],cooldown:180,
      resourceBelow:{key:"hot-lunch",value:1,weight:3}}),
    "buy-bento":purchase("bento","买一份便当",{...satiety,minimum:69,base:-12,cooldown:150,window:[650,1320],minimumResource:{key:"cny",minimum:16}}),
    loaf:body("到小麦之家买一袋切片面包",shoppingMinutes.loaf!,{place:"bakery",exact:true,facility:"counter",present:"baker",purchase:"loaf",interrupt:false}),
    "eat-bread":body("吃一片厚切面包",8,{facility:"table",settings:{
      room:"table","chinatsu-home":"table","rina-home":"table","shiori-home":"table",bakery:"bench"},
      interrupt:{minMinutes:6,commitment:23}},{resources:{slice:-1},attributes:{satiety:14},mood:{ease:1}}),
    pantry:body("到超市买三餐份的食材",shoppingMinutes.pantry!,{place:"supermarket",exact:true,facility:"counter",purchase:"pantry",interrupt:false}),
    staples:purchase("staples","到超市买基础食材",{base:4,resourceBelow:{key:"raw-basic",value:2,weight:22},minimum:20,
      cooldown:15,window:[525,1260]}),
    fresh:purchase("fresh","到超市挑点新鲜食材",{trait:"social",base:-52,minimum:4,cooldown:480,window:[810,1110],minimumResource:{key:"cny",minimum:130}}),
    "restock-soap":purchase("soap","补买洗漱用品",{resourceBelow:{key:"soap",value:2,weight:16},minimum:16,cooldown:80,window:[520,1040]}),
    milk:purchase("milk","买草莓牛奶",{...hobby("dessert",-36,4*1440,[740,1150]),minimumResource:{key:"cny",minimum:40}}),
    pudding:purchase("pudding","买布丁",{...hobby("dessert",-42,4*1440,[920,1150]),minimumResource:{key:"cny",minimum:44}}),
    "drink-milk":body("喝草莓牛奶",8,{auto:{base:36,minimum:10,minimumResource:{key:"milk",minimum:1}}},{resources:{milk:-1},attributes:{water:12,satiety:8},mood:{joy:7}}),
    "eat-pudding":body("吃布丁",9,{auto:{base:35,minimum:10,minimumResource:{key:"pudding",minimum:1}}},{resources:{pudding:-1},attributes:{satiety:9},mood:{joy:7}}),
    "buy-coffee":purchase("coffee","到咖啡厅点一杯饮品",{...hobby("dessert",-28,6*1440,[880,1120]),trait:"social",minimumResource:{key:"cny",minimum:115},goal:{id:"chi-cafe",bonus:8}}),
    "sit-cafe":body("坐在咖啡厅慢慢喝饮品",35,{place:"cafe",exact:true,facility:"table",auto:{base:50,minimumResource:{key:"coffee",minimum:1}}},
      {resources:{coffee:-1},attributes:{water:32},mood:{joy:7,ease:6}}),
    "buy-ticket":purchase("ticket","到电影院买一张电影票",{...hobby("screen",-34,7*1440,[970,1140]),minimumResource:{key:"cny",minimum:120},goal:{id:"ri-cinema",bonus:10}}),
    movie:body("在电影院看一部片子",99,{place:"cinema",exact:true,facility:"screen",auto:{base:52,minimumResource:{key:"movie-ticket",minimum:1}},interrupt:{minMinutes:50,commitment:16}},
      {resources:{"movie-ticket":-1},mood:{joy:11,ease:7}}),
    "street-walk":body("沿着居民街道散步",14,{place:"street",exact:true,facility:"walkway",auto:hobby("stroll",-33,9*60,[950,1180])},{mood:{joy:4,ease:5}}),
    "park-run":body("在公园绕一圈慢跑",30,{place:"park",exact:true,facility:"track",intensity:1.65,
      auto:{...hobby("fitness",-39,7*60,[955,1160]),minimumEnergy:44,goal:{id:"chi-run",bonus:12}}},{attributes:{conditioning:.8,fitness_credit:1},mood:{joy:7}}),
    track:body("在操场练习跑步",32,{place:"field",exact:true,facility:"track",intensity:1.9,auto:{...hobby("fitness",-47,10*60,[951,1070]),minimumEnergy:44}},
      {attributes:{conditioning:.9,fitness_credit:1},mood:{joy:6}}),
    "warm-up":body("在跑道旁热身",4,{facility:"track",intensity:.4,interrupt:{minMinutes:0}}),
    "cool-down":body("在跑道旁缓一缓",4,{facility:"track",intensity:.28,interrupt:{minMinutes:.25}}),
    "field-stroll":body("沿着操场慢慢散步",16,{place:"field",facility:"track",exact:true,intensity:.52},{mood:{ease:4}}),
    riverside:body("沿河岸慢慢走一段",28,{place:"river",exact:true,facility:"walkway",auto:hobby("stroll",-30,15*60,[970,1140])},{mood:{ease:9,joy:4}}),
    rooftop:body("在天台吹会儿风",19,{place:"rooftop",exact:true,facility:"lookout",auto:hobby("resolve",-50,18*60,[932,1040])},{mood:{ease:6}}),
    "park-bench":body("在公园长椅上坐会儿",20,{place:"park",exact:true,facility:"bench",auto:hobby("stroll",-45,14*60,[940,1200]),rates:{energy:8}},{mood:{ease:6}}),
    "store-note":body("把旧便笺收进柜子",4,{place:"room",exact:true,facility:"cabinet",transfer:{item:"note",direction:"store"},
      auto:{base:30,cooldown:4*1440,window:[1080,1250]}}),
    "read-note":body("从柜里取出旧便笺",5,{place:"room",exact:true,facility:"cabinet",transfer:{item:"note",direction:"retrieve"},
      auto:{base:33,cooldown:5*1440,window:[1150,1280],localOnly:true}},{mood:{ease:1}}),
    "teacher-talk":body("和班主任谈谈最近的分组情况",24,{place:"library",exact:true,present:"teacher",facility:"table",interrupt:{minMinutes:10,commitment:20}},
      {attributes:{hope:4},mood:{ease:8}}),
    "tutoring":body("和老师一起补最近的课程",34,{place:"library",exact:true,present:"teacher",facility:"table",interrupt:{minMinutes:12,commitment:17}},
      {attributes:{study_credit:4,knowledge:2.3,hope:4},mood:{ease:6}}),
    "family-call":body("打电话商量生活开支",19,{facility:"living-room",requires:{phone:1},interrupt:{minMinutes:17,commitment:42}},
      {attributes:{hope:4},mood:{ease:7}}),
    "make-budget":body("在家比较下一周的伙食开支",22,{facility:"desk",interrupt:{minMinutes:8,commitment:17}},{attributes:{hope:3},mood:{ease:4}}),
    "talk-old-friend":body("就疏远的事好好聊一次",20,{place:"park",exact:true,facility:"bench",channels:["body","speech"],interrupt:{minMinutes:17,commitment:40}},
      {attributes:{hope:4},mood:{ease:7}}),
    "shared-reading":body("一起交换阅读笔记",22,{place:"library",exact:true,facility:"table",channels:["body","speech"],interrupt:{minMinutes:17,commitment:32}},
      {attributes:{hope:3,reading_credit:1},mood:{ease:6,joy:5}}),
    "shop-display":body("帮忙摆好几册新书",15,{place:"bookstore",exact:true,present:"bookseller",facility:"shelves"},{mood:{joy:6}}),
  };
  for (const id of ["buy-lunch","buy-bento","fresh","milk","pudding","buy-coffee"]) actions[id]!.auto!.stateBias={state:"reduced-budget",delta:-14};
  actions.staples!.auto!.stateBias={state:"reduced-budget",delta:4};
  for(const id of ["buy-novel","buy-ticket","buy-coffee","pudding","milk"])
    actions[id]!.auto!.keepAfterPurchase={state:"meals-first",amount:weekEnvelope};
  return { ...base, id:"asakura-town.v1", attributes, actions, personal:townPersonalRules, actors:townActors(), ordinary, places, edges, network, inventoryCaps, economy,
    encounters:[], opportunities:{"keep-budget":{label:"开始照着一周的伙食预算生活",bonus:0,state:"reduced-budget"},
      "set-aside":{label:"给接下来一周留好饭钱",bonus:0,state:"meals-first"}}, fallbackMin:50, appointmentArrivalHold:true,
    inertia:{base:6,recent:8,progress:4,resume:17,npcYield:18,travelPerMinute:.57},
    states:{"class-time":{label:"课程进行中"},rain:{label:"外面有雨，能听见雨声",minutes:120},
      "reduced-budget":{label:"最近想多留一点生活费",minutes:7*1440},"meals-first":{label:"给这一周留着饭钱",minutes:7*1440}},
    experience:{ read:{joy:.13}, sketch:{joy:.12}, "sit-cafe":{joy:.14}, "eat-home":{ease:.17}, "eat-lunch":{ease:.12},
      "library-read":{joy:.11}, "talk-old-friend":{ease:.5}, "teacher-talk":{ease:.8}, "shared-reading":{ease:.24}, "park-run":{joy:.18}, riverside:{ease:.2} },
  };
}
