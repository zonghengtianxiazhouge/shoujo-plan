import { dateLabel,element,setText } from "./reading-elements.ts";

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
  const grid=element("nav","diary-dates");
  grid.setAttribute("aria-label","日记日期");
  const sketch=element("div","diary-sketch");
  sketch.setAttribute("aria-hidden","true");
  index.append(picker,grid,sketch);
  const prev=flip("上一篇"),next=flip("下一篇"),number=element("span");
  const pages=element("footer","diary-flips");
  pages.append(prev,number,next);
  select.addEventListener("change",()=>choose(select.value));
  let key:string|undefined;
  function show(dates:string[],chosen:string|undefined,now:number){
    const day=dateOf(chosen??new Date(now).toISOString().slice(0,10));
    const year=day.getUTCFullYear(),m=day.getUTCMonth();
    const title=year+" 年 "+(m+1)+" 月";
    const current=dates.indexOf(chosen??"");
    const earlier=dates[current+1],later=dates[current-1];
    pages.hidden=dates.length<2;
    prev.disabled=!earlier;next.disabled=!later;
    prev.onclick=()=>{if(earlier)choose(earlier);};
    next.onclick=()=>{if(later)choose(later);};
    setText(number,"―  "+(dates.length-current)+"  ―");
    setText(month,title);
    select.disabled=!dates.length;
    const newKey=title+":"+dates.join(",");
    if(newKey!==key){
      key=newKey;
      select.replaceChildren(...dates.map(d=>new Option(d,d)));
      const cells:HTMLElement[]=[...weekdays].map(d=>element("span","weekday",d));
      const first=new Date(Date.UTC(year,m,1)).getUTCDay();
      for(let i=0;i<first;i++)cells.push(element("span"));
      const available=new Set(dates);
      const count=new Date(Date.UTC(year,m+1,0)).getUTCDate();
      for(let n=1;n<=count;n++){
        const d=new Date(Date.UTC(year,m,n)).toISOString().slice(0,10);
        if(!available.has(d)){cells.push(element("span","blank-day",String(n)));continue;}
        const b=element("button","diary-date-button",String(n));
        b.type="button";b.dataset.diaryDate=d;b.setAttribute("aria-label",dateLabel(d));
        b.addEventListener("click",()=>choose(d));cells.push(b);
      }
      grid.replaceChildren(...cells);
    }
    if(chosen)select.value=chosen;
    for(const b of grid.querySelectorAll<HTMLButtonElement>("button"))
      b.setAttribute("aria-pressed",String(b.dataset.diaryDate===chosen));
    return "星期"+weekdays[day.getUTCDay()];
  }
  return {index,pages,show};
}
