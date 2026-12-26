import type { Observation } from "../observation/types.ts";
import type { LeafRoute, SceneRoute } from "./scene-frame.ts";
import { clockFace } from "./wind-digits.ts";
import { setText } from "./reading-elements.ts";

/** The same clock and direct buttons travel with the native modal. Moving,
 * rather than mirroring, keeps discovery, keyboard focus and unread state shared. */
export function windFrame(root:HTMLElement,showTime:()=>void) {
  const frame=root.querySelector<HTMLElement>("#wind-frame")!;
  const find=(id:string)=>frame.querySelector<HTMLElement>("#"+id)!;
  const clock=find("time"),date=find("wind-day"),week=find("wind-week"),sky=find("wind-sky");
  // The weather SVG also travels alone in the walk viewer. In this shell
  // keep its document-wide rules still: moving a stylesheet into and out
  // of a native dialog invalidates styles across the whole player.
  const skyRules=sky.querySelector("style");
  if(skyRules)root.append(skyRules);
  const timeButton=find("wind-time"),place=find("wind-place");
  const nav=find("wind-nav");
  const links=[...nav.querySelectorAll("button")];
  const save=find("folio-saves");
  timeButton.onclick=showTime;
  let lastMinute="",active:SceneRoute="observe";
  function land(parent:HTMLElement,route:SceneRoute){
    if(frame.parentElement!==parent)parent.append(frame);
    active=route;
  }
  function refresh(view:Observation,site:string,saves:boolean) {
    const at=new Date(view.time),instant=at.toISOString(),minute=instant.slice(0,16);
    // The dial shows minutes, but its machine-readable time is the exact world instant.
    if(clock.getAttribute("datetime")!==instant)clock.setAttribute("datetime",instant);
    if(minute!==lastMinute){
      lastMinute=minute;
      const time=minute.slice(11);
      clock.innerHTML=clockFace(time);
      setText(date,(at.getUTCMonth()+1)+"月"+at.getUTCDate()+"日");
      setText(week,"周"+"日一二三四五六"[at.getUTCDay()]);
    }
    setText(place,site);
    const h=at.getUTCHours(),night=h<6||h>=18;
    const light=view.weatherLabel==="雨"?"rain":view.weatherLabel==="阴"?"cloud":night?"moon":h>=15?"late":h<11?"early":"noon";
    if(sky.dataset.light!==light){
      sky.dataset.light=light;
      sky.setAttribute("aria-label",light==="rain"?"雨":light==="cloud"?"阴":night?"晴夜":"晴");
    }
    const label=clock.textContent+"　"+date.textContent+" "+week.textContent+"　"+(view.weatherLabel??"")+"，时间设置";
    if(timeButton.ariaLabel!==label)timeButton.ariaLabel=label;
    for(const b of links){
      const on=active==="settings"&&saves?b===save:b.dataset.leaf===active;
      if(b.ariaPressed!==String(on))b.ariaPressed=String(on);
    }
  }
  function step(dir:number){
    const visible=links.filter(b=>!b.hidden&&!b.disabled);
    const index=visible.findIndex(b=>b.ariaPressed==="true");
    if(index>=0&&visible.length>1)visible[(index+dir+visible.length)%visible.length]!.click();
  }
  return {refresh,step,select:(panel:HTMLDialogElement,route:LeafRoute)=>land(panel,route),home:()=>land(root,"observe")};
}
