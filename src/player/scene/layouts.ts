import type { Observation, SceneKey, VisiblePerson } from "../../observation/types.ts";
import { bed, book, chair, cushion, desk, plant, satchel, shelf } from "./furniture.ts";
import { box, line, metal, tile, white, wood } from "./iso.ts";
import type { Item } from "./iso.ts";
import { slab, street, walls, windowLight } from "./environment.ts";

export type Anchor = [x:number,y:number,z:number,scale:number];
export interface Layout {
  base(o:Observation):string;
  furnish():Item[];
  anchor(p:VisiblePerson,index:number):Anchor;
}
const item=(depth:number,markup:string):Item=>({depth,markup});
const inside=(o:Observation)=>slab()+walls(o)+windowLight(o);
const desks = [[105,65],[228,68],[106,168],[240,175],[327,228]] as const;
const classroom:Layout={
  base:inside,
  furnish() {
    const items=[item(72,shelf(12,8,92)),item(77,plant(17,64,0,.85)),
      item(306,plant(22,259,0,.85)),item(68,book(26,12,53)+book(48,12,53,17,10,"#c19783")),
      item(336,box(290,9,0,38,19,40,white)+book(298,14,40)+
        line([292,28,20],[326,28,20],"#a7bdbb",1)+line([303,28.1,32],[314,28.1,32],"#849f9e",1.5)+
        line([303,28.1,14],[314,28.1,14],"#849f9e",1.5))];
    for (const [i,[x,y]] of desks.entries()) {
      items.push(item(x+y-26,chair(x-24,y-4)),item(x+y+20,desk(x,y,i===3?"work":i===1||i===4?"books":"plain")));
      if(i===2||i===3) items.push(item(x+y+40,satchel(x+7,y+32)));
    }
    return items;
  },
  anchor(p,i) {
    if(i===0) return p.pose==="write"||p.pose==="sit"||p.pose==="eat" ? [222,174,1,1.13] : [213,200,0,1.13];
    return [90+(i-1)*63,64,0,.91];
  },
};
function lamp(x:number,y:number) {
  return box(x,y,0,26,26,29,wood)+box(x+6,y+7,29,12,9,2,metal)+box(x+11,y+10,30,2,2,21,metal)+
    box(x+3,y+4,47,19,16,9,["#fff0c4","#edcba1","#ddbc93"]);
}
const room:Layout={
  base:inside,
  furnish:()=>[item(82,shelf(11,7,123)+plant(26,12,53,.48)),item(212,bed(22,152)),item(157,lamp(24,113)),
    item(387,desk(285,76,"work")),item(345,chair(256,77)),
    item(408,plant(365,42,0,1.08)),item(231,tile(125,108,.1,129,102,"#a5c5bd")+
      tile(128,111,.2,123,96,"#c5d6c8")+line([131,115,.3],[246,115,.3],"#e3e5ce",2)),
    item(339,cushion(157,157,["#c5d9d5","#91b2b3","#a1bfc0"])),item(367,book(204,166,.8,18,12,"#b88171"))],
  anchor(p,i) {
    if(p.pose==="sleep") return i ? [99,175,26,.85] : [75,181,26,1.04];
    if(i===0) return p.pose==="eat"||p.pose==="write" ? [267,76,0,1.12] :
      p.pose==="read" ? [174,174,10,1.13] : [192,199,0,1.13];
    return p.pose==="read" ? [93+(i-1)*55,171,26,.93] : [145+(i-1)*47,207,0,.95];
  },
};
const road:Layout={base:street,furnish:()=>[],
  anchor:(p,i)=>{const n=p.pose==="walk" ? p.travelProgress*109 : 54; return [121+n+i*40,224-n,0,i?.88:1.12];}};
const shop:Layout={base:inside,furnish:()=>[item(125,shelf(20,8,168)),item(310,shelf(247,8,105)),
  item(310,box(69,150,0,102,37,44,wood)+book(78,155,44)+book(125,155,44,17,11,"#ceb686"))],
  anchor:(_p,i)=>i?[103+i*16,121,0,.9]:[207,187,0,1.12]};
const blank:Layout={base:()=>slab(true),furnish:()=>[],anchor:(_p,i)=>[190+i*63,145,0,i?.9:1.12]};
export const layouts:Record<SceneKey,Layout>={classroom,room,street:road,shop,unpictured:blank};
