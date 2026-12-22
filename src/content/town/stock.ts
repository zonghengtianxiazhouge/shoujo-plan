import { circulation } from "./map.ts";
import { type Economy, type Item, type Offer } from "../../life/types.ts";

const day = 1440;
const food = (label:string, days:number):Item => ({label, category:"consumable",shelfMinutes:day*days});
const item = (label:string, category:Item["category"]):Item => ({label,category});
export const items = {
  "raw-basic":food("一顿基础食材",4), "raw-fresh":food("一顿新鲜食材",3), "packed-meal":food("简易家常饭",1),
  "hot-lunch":food("学校午餐",1), bento:food("便利店便当",1), milk:food("草莓牛奶",2), pudding:food("布丁",3),
  slice:food("厚切面包",4.5), coffee:food("咖啡厅饮品",1), "movie-ticket":food("电影票",3),
  soap:item("洗漱用品","consumable"), phone:item("手机","functional"), cookware:item("厨具","functional"),
  umbrella:item("雨伞","functional"), headphones:item("耳机","functional"),
  novel:item("普通小说","interest"), sketchbook:item("速写本","interest"),
  note:item("旧书便笺","keepsake"), photo:item("旧照片","keepsake"),
};
const offer = (place:string, item:string, price:number, delivery:number, target=delivery, extras:Partial<Offer>={}):Offer =>
  ({place,item,price,delivery,target,...extras});
export const economy: Economy = {currency:"cny",items,offers:{
  loaf:offer("bakery","slice",4,2,2,{pack:{count:4,label:"四片装厚切面包",edition:circulation},freshDaily:true}),
  lunch:offer("canteen","hot-lunch",12,32),
  bento:offer("convenience","bento",15,9,9,{shelfMinutes:18*60,markdown:{within:5*60,price:10}}),
  milk:offer("convenience","milk",5,8,14,{markdown:{within:12*60,price:4}}),
  pudding:offer("convenience","pudding",6,6,12,{promo:{days:[0],price:5}}),
  // The supermarket sells a single unit and a family-size pack. The till
  // debits one pack; its three meal portions share the actual sell-by date.
  pantry:offer("supermarket","raw-basic",15,4,5,{pack:{count:3,label:"三餐份基础食材",edition:circulation}}),
  staples:offer("supermarket","raw-basic",7,14,24,{markdown:{within:16*60,price:5},promo:{days:[0,3],price:6}}),
  fresh:offer("supermarket","raw-fresh",10,10,14,{markdown:{within:12*60,price:7}}),
  soap:offer("supermarket","soap",7,4,12,{promo:{days:[0],price:6}}),
  novel:offer("bookstore","novel",35,5,9),
  coffee:offer("cafe","coffee",20,12),
  ticket:offer("cinema","movie-ticket",40,16),
}};
// What she sets aside, at list prices: a school lunch and basic ingredients
// per day. This is a spending rule, not a purchase or an inventory hold.
export const weekEnvelope=7*(economy.offers.lunch!.price+economy.offers.staples!.price);
export const bookPrice=economy.offers.novel!.price;
export const inventoryCaps = { cny:1_000_000, "raw-basic":4,"raw-fresh":3,"packed-meal":3,"hot-lunch":2,bento:2,milk:2,pudding:2,coffee:2,
  "movie-ticket":2,slice:4,soap:8,phone:1,cookware:1,umbrella:1,headphones:1,novel:5,sketchbook:2,note:3,photo:4 };
