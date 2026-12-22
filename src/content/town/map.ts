import { bakeryBench,cafeTables,lunchTables,roofBenches } from "./lunch-wave.ts";
import type { LifeConfig, Ordinary, Place } from "../../life/types.ts";

const home = (label: string, actor: string): Place => ({label,parent:"residential",category:"home",access:[actor],
  facilities:["bed","desk","kitchen","bath","table","water","balcony","cabinet","living-room"]});
const bakeryHours=[420,1080] as const;
export const places: LifeConfig["places"] = {
  residential:{label:"居住区",category:"district"},
  street:{label:"居民街道",parent:"residential",category:"outdoor",facilities:["walkway"]},
  room:{...home("澪的公寓","lead"),areaSqm:30},
  "chinatsu-home":home("千夏的家","chinatsu"),
  "rina-home":home("莉奈的家","rina"),
  "shiori-home":home("诗织的家","shiori"),
  school:{label:"学校正门",category:"school",opens:[420,1140],facilities:["notice-board","water"]},
  classroom:{label:"高二教室",parent:"school",category:"school",facilities:["desk","water","notice-board"]},
  canteen:{label:"学校食堂",parent:"school",category:"school",opens:[700,816],seats:lunchTables.flat(),facilities:["counter","table","water"]},
  library:{label:"学校图书馆",parent:"school",category:"school",opens:[475,1050],facilities:["shelves","desk","table","water"]},
  field:{label:"操场",parent:"school",category:"outdoor",facilities:["track","water"]},
  rooftop:{label:"教学楼天台",parent:"school",category:"outdoor",opens:[690,1050],seats:roofBenches.flat(),facilities:["bench","lookout"]},
  commerce:{label:"商业街口",category:"district",facilities:["walkway"]},
  convenience:{label:"街角便利店",parent:"commerce",category:"shop",opens:[420,1380],facilities:["counter","table","water"]},
  supermarket:{label:"小镇超市",parent:"commerce",category:"shop",opens:[510,1290],facilities:["counter","shelves"]},
  bookstore:{label:"镇上书店",parent:"commerce",category:"shop",opens:[570,1200],facilities:["counter","shelves","reading-chair"]},
  cafe:{label:"街角咖啡厅",parent:"commerce",category:"shop",opens:[600,1245],seats:cafeTables.flat(),facilities:["counter","table","water"]},
  leisure:{label:"休闲区入口",category:"district",facilities:["walkway"]},
  park:{label:"小镇公园",parent:"leisure",category:"outdoor",opens:[360,1320],facilities:["bench","track","lookout","walkway"]},
  river:{label:"河岸步道",parent:"leisure",category:"outdoor",opens:[360,1350],facilities:["walkway","lookout"]},
  bakery:{label:"小麦之家面包房",parent:"residential",category:"shop",opens:bakeryHours,seats:bakeryBench.flat(),facilities:["counter","bench"]},
  cinema:{label:"小镇电影院",parent:"leisure",category:"shop",opens:[660,1335],facilities:["counter","screen"]},
};

export const circulation = "aoniwa-days.v1";
export const survey = "aoniwa-riverside.v2";

const links = [
  ["room","street",3], ["chinatsu-home","street",5], ["rina-home","street",7], ["shiori-home","street",8],
  ["street","convenience",2], ["street","supermarket",7], ["street","school",12],
  ["school","classroom",2], ["school","canteen",3], ["school","library",3], ["school","field",2], ["classroom","rooftop",3],
  ["school","commerce",10], ["school","river",5], ["commerce","leisure",10],
  ["convenience","commerce",5], ["supermarket","commerce",2], ["commerce","bookstore",2], ["commerce","cafe",3],
  ["leisure","cinema",3], ["leisure","park",1], ["leisure","river",7], ["park","river",8],
] as const;
export const edges: LifeConfig["edges"] = links.flatMap(([from,to,minutes]) => [{from,to,minutes},{from:to,to:from,minutes}]);
const all = [0,1,2,3,4,5,6], schoolDays = [1,2,3,4,5];
const shift = (label:string,place:string,opens:readonly [number,number],days=all): Ordinary =>
  ({label,shifts:[{days,opens,place}]});
export const ordinary: LifeConfig["ordinary"] = {
  teacher:{label:"班主任",shifts:[{days:schoolDays,opens:[495,720],place:"classroom"},
    {days:schoolDays,opens:[810,960],place:"classroom"},{days:schoolDays,opens:[970,1050],place:"library"},
    {days:[6],opens:[570,690],place:"library"}]},
  classmates: shift("班上其他同学","classroom",[480,960],schoolDays),
  "canteen-clerk":shift("食堂值班员","canteen",[700,816]),
  librarian:shift("学校图书管理员","library",[475,1050]),
  "convenience-clerk":shift("便利店值班员","convenience",[420,1380]),
  "market-clerk":shift("超市理货员","supermarket",[510,1290]),
  "bookseller":shift("书店值班员","bookstore",[570,1200]),
  barista:shift("咖啡厅店员","cafe",[600,1245]),
  usher:shift("影院检票员","cinema",[660,1335]),
  baker:shift("面包师","bakery",bakeryHours),
  mother:{label:"澪的母亲（外地，可通电话）",shifts:[]},
  father:{label:"澪的父亲（外地，可通电话）",shifts:[]},
};
