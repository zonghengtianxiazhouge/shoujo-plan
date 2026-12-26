import { choose } from "./prose-selection.ts";

// Static scenery was checked against all 21 official town camera locations in
// assets/life3d/places.json (including shared outdoor meshes), and the school
// lettering in src/life3d/school-print.ts. None of it implies an open shop,
// current stock, a particular class, completed actions or extra people. A bracketed feature MUST exist
// locally to use that line. {时} is clock time, not a claim about light or weather.
const scenes:Readonly<Record<string,string>> = {
  room:"居民街上的小公寓，窗外也是一排屋顶|[desk]书桌上摆着一台显示器|[desk]书桌上方的木架上，书脊排成一列|[living-room]蓝沙发的一角放着橘色靠垫|[balcony]隔着落地玻璃，外面便是阳台|[living-room]沙发上方挂着一幅画，画里有山，也有太阳|{时}，窗边是那幅深色的帘子",
  "chinatsu-home":"千夏家里铺着木地板|[desk]墙上的小木架里排着书|书架旁的墙上挂着一条绿色的毛巾|一只蓝色的包靠在墙边|墙上的软木板钉着纸片和一张小画|[table]木桌的一角靠近贴着便条的那面墙|{时}，这里是居民街上的千夏家",
  "rina-home":"莉奈家里铺着木色的地板|墙上挂着一大一小两面镜子|镜子下面的小台面上摆着几只瓶子|几本薄册子叠在镜子下方|整理台的木色台面衬着浅色抽屉|墙上的软木板钉着几张纸|{时}，这里是居民街上的莉奈家",
  "shiori-home":"诗织家的一面木书架上排满了书|[desk]窗边的阅读椅旁摆着小圆桌|阅读椅和书架之间立着一盏落地灯|书架一层一层，书脊的颜色各不相同|透过窗玻璃，可以望见街对面的屋顶|[kitchen]阅读椅的另一边就是冰箱和厨房|{时}，诗织家的青色扶手椅就在窗下",
  residential:"居民街穿过一片低矮的屋顶|路旁那台红色售货机很显眼|住家沿着人行道排开|路口有一排白色的斑马线|街边有树，也有人家门前的花草|{时}，这里是澪住的那片街区|一栋栋房子之间，留着通往街上的路",
  street:"居民街的两旁都是住家|[walkway]人行道上立着一台红色的售货机|白色的斑马线横过街面|[walkway]树和花草挨着沿街的人行道|街边的屋顶一座接着一座|顺着街道能望见远处的山|{时}，这条街一直通向学校",
  school:"校名牌竖在正门一侧|[notice-board]正门一带还设着学校的通知栏|校门边围着一圈深色栏杆|门柱后面，露出教学楼的一排窗户|教学楼外的树冠高过了围墙|门边有低低的灌木|{时}的校门口，街道与校园在这里相接",
  classroom:"教室前方是一块深绿色的黑板|[desk]一排排课桌朝着黑板|[notice-board]墙上的通知栏里，几张不同颜色的纸挨在一起|黑板旁的墙上贴着一张课程表|[desk]木色的桌面下面是细细的金属桌腿|[notice-board]教室墙上，图书借阅和失物招领的通知贴在一处|{时}的高二教室",
  canteen:"食堂一侧的大窗对着校园|[counter]隔着打饭窗口的玻璃罩，能看见一排餐盘|[table]餐桌边排着浅绿色的椅子|[counter]打饭窗口上方挂着带编号的牌子|窗边有一盆小小的绿植|[counter]柜台上是玻璃，下面是木色的挡板|{时}，这里是校内的食堂",
  library:"图书馆的一面窗朝着校园里的树|[shelves]木书架一层层叠起来，书脊朝外|[desk]馆里的桌边留着读书的位置|[shelves]一排书架后面，又是另一排书架|窗外的树冠一直伸到窗格前|[shelves]架上的书脊有深有浅，其中几册贴着小标签|{时}，这里是校内的图书馆",
  field:"教学楼临着这片操场|[track]红跑道上划着一道道白线|[track]跑道旁是有顶棚的看台|操场边的一排树衬着教学楼的窗户|[track]从跑道这头望去，教学楼沿场边展开|看台有几级台阶，一层高过一层|{时}，这里是学校的操场",
  rooftop:"天台边上围着一圈铁丝网|[bench]长椅摆在天台的围网旁|[lookout]隔着围网，也能望见镇上的屋顶|[bench]木条拼成的长椅旁放着花槽|楼顶的花槽里是一丛绿色|[lookout]从教学楼顶望出去，屋顶后面还有山|{时}的天台，四周都是露天的",
  commerce:"商业街口的雨棚是绿白相间的条纹|店面的玻璃窗一路排过去|店门口立着一块小黑板，上面写着菜单|玻璃窗外，花盆旁竖着店招|街边的几家店共用这一段人行道|[walkway]人行道经过咖啡厅门前的小黑板|{时}，这里是商业街口",
  convenience:"隔着临街的大玻璃，能看到对面的住家|[counter]收银台就在这间街角便利店里|[table]店里留有用餐的桌子|便利店的玻璃门上横着一道绿色细线|街对面停着一辆自行车|透过店面的玻璃，街上人行道的边线也看得见|{时}的街角小店，一面窗就朝着街道",
  bakery:"面包房的招牌上写着小麦之家|条纹雨篷底下就是外卖窗口|[counter]烤箱和收银机之间有一个小托盘|[bench]面包房的长椅就靠着玻璃橱窗|玻璃后面排着几层面包|木牌上标着早上七点开门|{时}，这里是居民街上的面包房",
  supermarket:"超市里，一条条过道隔开了货架|[shelves]货架顶上立着绿色的分类牌|[shelves]一排排包装盒沿货架码开，背后是冷藏柜|[counter]结账的柜台和卖东西的过道同在一间店里|[shelves]货架尽头挂着一块分类牌|超市的地面铺着浅色方砖|{时}，这里是商业街一带的超市",
  bookstore:"店里铺着木地板，书架也是木色的|[shelves]书架的端头，几册书正面朝外陈列|[reading-chair]店里还留了一处读书的座位|[shelves]一排排书脊之间，插着写分类的牌子|[shelves]靠墙是一整列书架，中间还摆着矮一些的架子|[shelves]陈列台上的书竖着摆，能看清封面|{时}，这里是镇上的书店",
  cafe:"咖啡厅里铺着木色的地板|[counter]柜台侧面贴着深绿色的方砖|[table]窗边的小桌配着一把木椅|[counter]长柜台上，几只细颈瓶排成一列|墙上挂着两幅小画，下面的窄板上摆着绿植|[counter]柜台边有个玻璃罩，后面的搁板上摆着杯子|{时}，窗外就是商业街",
  leisure:"入口的矮墙上嵌着公园的牌子|一条小路从这里伸进园里|入口旁的树冠比路灯还高|[walkway]步道边是一片草地|路灯和绿树沿着入口的小路排开|商业街那边的路一直连到这里|{时}，过了这个入口就是休闲区",
  park:"公园里有一座圆形的喷泉池|[bench]园里留着歇脚的长椅|[track]跑道从园中绕过|[walkway]公园的小路在草地间穿过|喷泉池后面，树冠有高有低|草地和路之间种着低矮的灌木|{时}的小镇公园，喷泉池就在园中",
  river:"河水绕着步道拐了个弯|[lookout]沿岸望过去，河上架着一座拱桥|河和步道之间隔着护栏|[walkway]路灯沿着河边的小路排开|对岸是一片高低相间的屋顶|栏杆的另一侧就是河面|{时}，步道顺着河岸延伸",
  cinema:"影院墙上并排挂着几幅电影海报|[counter]售票柜台的木色台面下是一排蓝绿色竖纹|[screen]放映厅的银幕朝着观众席|红色隔离带划出了排队的地方|[counter]柜台旁靠墙立着一台红色机器|海报旁边挂着一块排片表|{时}，这里是小镇电影院",
  transit:"{时}的小镇路上|脚下是镇上的一段路|地点和地点之间，由这样的路连着|这一程还在途中|小镇的路还在向前延伸|还没到要去的地方|这是一段步行的路程",
};

function readScenery() {
  return Object.fromEntries(Object.entries(scenes).map(([id,s])=>[id,s.split("|").map(line=>{
    const tag=/^\[([^\]]+)\]/.exec(line);
    return {requires:tag?.[1]?.split(",")??[],text:line.slice(tag?.[0].length??0)+"。"};
  })]));
}
const entries=/* @__PURE__ */ readScenery();
const sceneryLines=()=>Object.fromEntries(Object.entries(entries).map(([id,lines])=>[id,lines.map(x=>x.text)]));
export const sceneProse=/* @__PURE__ */ sceneryLines();
export function timeWord(at:number) {
  const hour=new Date(at).getUTCHours();
  return hour<5?"凌晨":hour<8?"清晨":hour<11?"上午":hour<13?"中午":hour<17?"下午":hour<19?"傍晚":hour<23?"晚上":"深夜";
}
export function environmentLine(location:string|null,name:string,at:number,facilities:readonly string[]=[]){
  const key=location??"transit", valid=entries[key]?.filter(entry=>entry.requires.every(f=>facilities.includes(f)));
  return valid?.length ? choose(valid,key,Math.floor(at/14_400_000)).text.replaceAll("{时}",timeWord(at)) : `这里是${name}。`;
}

// A moving observer is between nodes, not at either endpoint and not necessarily
// inside the landscape used by the 3D fallback camera.
export function roadLine(from:string,to:string,at:number,leg:number) {
  return choose([
    `从${from}出发，这一段路通向${to}。`,`这段路的另一头是${to}。`,
    `${from}和${to}之间，隔着这段路。`,`眼前的路一直通向${to}。`,
    `这条路连着${from}和${to}。`,`${to}就在这段路的前方。`,
    `${timeWord(at)}，路从${from}延伸向${to}。`,
  ],from+"/"+to,Math.floor(at/14_400_000)+leg);
}

// Close-ups in the same authored scenes; each is paired only with its actual
// public action and venue. No animation, movement of a prop, or outcome implied.
const focalScenery:Readonly<Record<string,readonly [string,string,string]>>={
  "store-note":["room","cabinet","公寓里那只窄柜，中间敞着一格。"],
  "read-note":["room","cabinet","窄柜分作上下几格，旁边就是蓝沙发。"],
  cups:["room","kitchen","厨房的台面靠着墙，另一边是吃饭的小圆桌。"],
  "balcony-view":["room","balcony","从阳台望出去，屋顶和电线一直延伸到远处。"],
  "school-board":["school","notice-board","校名牌旁的通知栏里，几张彩色的纸并排贴着。"],
  prepare:["room","desk","木书架和桌上的显示器，一高一低。"],
  homework:["room","desk","书桌就在那面放书的墙下。"],
  sketch:["room","desk","桌边是蓝沙发，再过去就是窗户。"],
  read:["room","desk","窗外的屋顶隔着一层玻璃，书桌在屋里。"],
  drink:["room","water","这间小公寓就在居民街上。"],
  "listen-rain":["room","living-room","窗帘边的玻璃隔开了屋里和屋外。"],
  rest:["room","living-room","蓝色的沙发上，靠垫是橘色的。"],
  sleep:["room","bed","这是居民街上的小公寓。"],
  cook:["room","kitchen","厨房和吃饭的桌子同在这间小公寓里。"],
  "cook-fresh":["room","kitchen","厨房和吃饭的桌子同在这间小公寓里。"],
  "morning-reading":["classroom","desk","木色的课桌朝着前面的绿黑板。"],
  "morning-class":["classroom","desk","黑板旁贴着课程表。"],
  "afternoon-class":["classroom","desk","黑板旁贴着课程表。"],
  "school-exam":["classroom","desk","课桌之间留着过道，前面是黑板。"],
  "library-read":["library","shelves","书架分成好几层，书脊上贴着小标签。"],
  "library-study":["library","desk","馆里一排书架后面，又是一排书架。"],
  "browse-books":["bookstore","shelves","挨着过道的那几册书，封面朝外摆着。"],
  loaf:["bakery","counter","四片一袋的厚切面包摆在小木板上。"],
  pantry:["supermarket","counter","大包装的食材放在货架下层。"],
  staples:["supermarket","counter","店里的货架上方竖着绿色的分类牌。"],
  fresh:["supermarket","counter","货架旁边，另摆着一张陈列台。"],
  "restock-soap":["supermarket","counter","超市的货架一排排隔开，留出了过道。"],
  "buy-bento":["convenience","counter","透过店门上的玻璃，能看见街对面。"],
  milk:["convenience","counter","便利店临街的一面是大块的玻璃。"],
  pudding:["convenience","counter","玻璃门中央横着一道细细的绿线。"],
  "buy-lunch":["canteen","counter","打饭的柜台上罩着玻璃。"],
  "buy-novel":["bookstore","counter","收银处和一排排书架都在这间店里。"],
  "buy-coffee":["cafe","counter","点单的柜台下方贴着绿色方砖。"],
  "buy-ticket":["cinema","counter","售票处旁边，红色的隔离带围出了排队的地方。"],
  riverside:["river","walkway","一座拱桥越过河面，步道贴着岸边延伸。"],
};
export function focalScene(id:string,location:string|null,facilities:readonly string[]):string|undefined {
  const row=focalScenery[id];
  return row && location===row[0] && facilities.includes(row[1]) ? row[2] : undefined;
}
