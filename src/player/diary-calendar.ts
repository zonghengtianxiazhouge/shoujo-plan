import { element,setText } from "./reading-elements.ts";

const weekdays="日一二三四五六";
const dateOf=(iso:string)=>new Date(iso+"T00:00:00Z");
const flip=(label:string)=>{
  const b=element("button","diary-flip",label);
  b.type="button";
  return b;
};

/** Index actual diary dates; empty days are ink, not missing tasks. */
export function diaryCalendar(choose:(date:string)=>void){
  const index=element("aside","diary-index");
  const picker=element("label","diary-month"),month=element("span");
  const select=element("select","diary-date");
  select.id="diary-date";select.setAttribute("aria-label","阅读哪一天的日记");
  picker.append(month,select);
  const months=element("header","diary-months"),back=flip("←"),forward=flip("→");
  back.setAttribute("aria-label","上个有日记的月份");forward.setAttribute("aria-label","下个有日记的月份");
  months.append(picker,back,forward);
  index.append(months);
  const prev=flip("上一篇"),next=flip("下一篇"),number=element("span");
  const pages=element("div","folio-pager");
  pages.append(prev,next,number);
  select.addEventListener("change",()=>choose(select.value));
  let key:string|undefined;
  function show(dates:string[],chosen:string|undefined,now:number){
    const day=dateOf(chosen??new Date(now).toISOString().slice(0,10));
    const year=day.getUTCFullYear(),m=day.getUTCMonth();
    const title=year+" 年 "+(m+1)+" 月";
    const current=dates.indexOf(chosen??"");
    const earlier=dates[current+1],later=dates[current-1];
    const monthKey=day.toISOString().slice(0,7);
    const prevMonth=dates.find(d=>d.slice(0,7)<monthKey),nextMonth=dates.slice().reverse().find(d=>d.slice(0,7)>monthKey);
    back.disabled=!prevMonth;forward.disabled=!nextMonth;
    back.onclick=()=>{if(prevMonth)choose(prevMonth);};
    forward.onclick=()=>{if(nextMonth)choose(nextMonth);};
    pages.hidden=dates.length<=1;
    months.hidden=dates.length<=6;
    prev.disabled=!earlier;next.disabled=!later;
    prev.onclick=()=>{if(earlier)choose(earlier);};
    next.onclick=()=>{if(later)choose(later);};
    setText(number,"―  "+(dates.length-current)+"  ―");
    setText(month,String(m+1));picker.title=title;
    select.disabled=!dates.length;
    const newKey=dates.join(",");
    if(newKey!==key){
      key=newKey;
      select.replaceChildren(...dates.map(d=>new Option(d,d)));
    }
    if(chosen)select.value=chosen;
    return "星期"+weekdays[day.getUTCDay()];
  }
  return {index,pages,show};
}
