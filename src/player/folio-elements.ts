import { element, setText } from "./reading-elements.ts";
import { icon } from "./icons.ts";
import { TOWN_TERRAIN_SVG, TOWN_ROADS_SVG, TOWN_BUILDINGS_SVG } from "./town-map-art.ts";
import { TOWN_SITES } from "./town-map-layout.ts";

export function stampDate(node:HTMLElement, day:string, weekday=false){
  if(node.dataset.date===day)return;
  node.dataset.date=day;
  const slash=element("i","","/");
  node.replaceChildren(day.slice(5,7),slash,day.slice(8));
  node.title=day;
  if(weekday)node.append(element("small","","周"+"日一二三四五六"[new Date(day+"T00:00:00Z").getUTCDay()]));
}

export function stampTime(node:HTMLElement,at:number,weather:string|undefined, label:"date"|"weather"="date"){
  const d=new Date(at);
  const sky=weather==="雨"?"rain":d.getUTCHours()>=18||d.getUTCHours()<6?"moon":"sun";
  if(node.dataset.sky!==sky){
    node.dataset.sky=sky;
    node.innerHTML=icon(sky)+"<span></span><b></b>";
  }
  setText(node.querySelector("span")!,label==="weather"?weather??"":d.getUTCMonth()+1+" 月 "+d.getUTCDate()+" 日");
  setText(node.querySelector("b")!,d.toISOString().slice(11,16));
}

// A small clipping of the real atlas at the recorded location, never a
// screenshot of the current scene passed off as a picture of the past.
export function postcard(){
  const image=element("img","scrap-map");image.alt="";image.draggable=false;
  let map:string|undefined;
  return (site?:string)=>{
    map??=encodeURIComponent(TOWN_TERRAIN_SVG+TOWN_ROADS_SVG+TOWN_BUILDINGS_SVG);
    const pos=site&&TOWN_SITES[site]?.point;
    const box=pos?[Math.max(0,Math.min(1240,pos.x-180)),Math.max(0,Math.min(700,pos.y-135)),360,200]:[0,0,1600,900];
    image.src='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box.join(" ")+'">'+map+'</svg>';
    return image;
  };
}
