import { dateLabel, element } from "./reading-elements.ts";
import { icon, type Icon } from "./icons.ts";

/** Each entry jumps to a real date. A moving window keeps very long timelines cheap. */
export function dateIndex(label:string,choose:(date:string)=>void,glyph:Icon){
  const list=element("nav","wind-list");
  list.ariaLabel=label;
  let signature="";
  function show(dates:string[],chosen:string|undefined,titles?:Map<string,string>,today?:string){
    const focus=list.contains(document.activeElement);
    const key=JSON.stringify([dates,chosen,dates.map(d=>titles?.get(d)),today]);
    if(key===signature)return;
    signature=key;
    const years=dates[0]?.slice(0,4)!==dates.at(-1)?.slice(0,4);
    list.replaceChildren(...dates.map(iso=>{
      const day=new Date(iso+"T00:00:00Z"),row=element("button","wind-index-item");
      const date=element("time","",(years?iso.slice(0,4)+" 年 ":"")+dateLabel(iso)+"　周"+"日一二三四五六"[day.getUTCDay()]);
      date.dateTime=iso;
      const title=titles?.get(iso),caption=element("span");
      row.innerHTML=icon(glyph);
      if(title)caption.append(element("strong","",title));
      caption.append(date);row.append(caption);
      if(iso===today)row.append(element("small","","今天"));
      row.type="button";row.dataset.date=iso;row.title=iso;
      if(iso===chosen)row.ariaCurrent="true";
      row.onclick=()=>choose(iso);
      return row;
    }));
    const current=list.querySelector<HTMLButtonElement>('[aria-current="true"]');
    if(current){
      if(focus)current.focus({preventScroll:true});
      if(list.scrollWidth>list.clientWidth)list.scrollLeft=current.offsetLeft-(list.clientWidth-current.offsetWidth)/2;
      if(current.offsetTop<list.scrollTop||current.offsetTop+current.offsetHeight>list.scrollTop+list.clientHeight)
        list.scrollTop=current.offsetTop-list.clientHeight/2+current.offsetHeight/2;
    }
  }
  return {list,show};
}
