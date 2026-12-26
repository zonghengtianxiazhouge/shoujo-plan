import type { PlayerRuntime } from "./runtime.ts";
import type { MountObserver } from "./text-shell.ts";
import { dateLabel, element, setText, timeLabel } from "./reading-elements.ts";
import { icon } from "./icons.ts";
import type { Renderer } from "../observation/types.ts";
export function textRenderer(root:HTMLElement):Renderer {
  const place=root.querySelector("#text-place")!, action=root.querySelector("#text-action")!, prose=root.querySelector("#prose")!;
  let last="";
  return {render(o) {
    const key=[o.place,o.people[0].activity,...o.paragraphs].join("|");
    if(key===last) return;
    last=key; place.textContent=o.place; action.textContent=o.people[0].activity;
    prose.replaceChildren(...o.paragraphs.map(line=>{const p=document.createElement("p"); p.textContent=line; return p;}));
  }};
}

// The historical standalone Web page is not in the desktop dependency graph.
export function paperObserver(world:PlayerRuntime):MountObserver {
  return page=>{
    const observe=element("div");page.append(observe);
    observe.innerHTML=`<div id="text-view" class="observation-layout"><article class="observation-reading">
      <div class="observation-heading"><span class="location-symbol">${icon("place")}</span><h2 id="text-place"></h2></div>
      <div class="observation-activity"><span id="text-person"></span><span class="activity-dot" aria-hidden="true"></span><strong id="text-action"></strong></div>
      <div id="prose" class="reading-prose"></div>
      <section id="pair-notes" hidden aria-label="亲眼所见">
        <header><h3>亲眼所见</h3><div id="pair-days" role="group" aria-label="查看日期"></div></header>
        <div id="pair-lines" tabindex="0" aria-label="当天的交流和活动"></div>
      </section>
      </article>
      <aside class="observation-companion" aria-label="此刻的生活">
        <details class="observation-card"><summary>澪的足迹</summary><ol id="observation-history"></ol><p id="observation-history-empty" class="muted">暂无记录</p></details>
        <details class="observation-card observation-journal"><summary>澪的日记</summary><p id="observation-journal-preview"></p><p id="observation-journal-source" class="source-note" hidden></p><button type="button" class="text-button" id="observation-open-diary">翻开日记</button></details>
      </aside></div>`;
    const obs=<T extends HTMLElement=HTMLElement>(id:string)=>observe.querySelector<T>("#"+id)!;
    let proseKey="",recentKey="",pairKey="",readingDay="",latestDay="";
    obs<HTMLButtonElement>("observation-open-diary").onclick=()=>document.querySelector<HTMLButtonElement>('[data-page="diary"]')?.click();
    return {async explore(){},destroy(){observe.remove();},
      reset(){proseKey=recentKey=readingDay=latestDay="";pairKey="reset";obs("pair-lines").replaceChildren();},
      update(v){
        setText(obs("text-place"),v.place);setText(obs("text-person"),v.people[0].name);setText(obs("text-action"),v.people[0].activity);
        const key=JSON.stringify(v.paragraphs);
        if(key!==proseKey){proseKey=key;obs("prose").replaceChildren(...v.paragraphs.map(p=>element("p","",p)));}
        // The overview reuses the public notebook, never a character's private memories or future events.
        const followingMio=!world.watch||world.watch.sight.target==="lead";
        obs("text-view").querySelector<HTMLElement>(".observation-companion")!.hidden=!followingMio;
        const recent=followingMio?world.notebook().history.slice(0,3):[],historyKey=JSON.stringify(recent);
        if(historyKey!==recentKey){
          recentKey=historyKey;obs("observation-history-empty").hidden=recent.length>0;
          obs("observation-history").replaceChildren(...recent.map(moment=>{
            const row=element("li","observation-event"),time=element("time","",timeLabel(moment.at));
            time.dateTime=new Date(moment.at).toISOString();row.append(time,element("p","",moment.text));return row;
          }));
        }
        const lines=world.watch?.lines??[],newKey=JSON.stringify(lines);
        if(pairKey!==newKey){
          pairKey=newKey;
          obs("pair-notes").hidden=!lines.length;
          const day=(t:number)=>new Date(t).toISOString().slice(0,10);
          const days=[...new Set(lines.map(x=>day(x.at)))];
          const list=obs("pair-lines");
          const controls=days.map(date=>{
            const button=element("button","text-button");
            const weekday="日一二三四五六"[new Date(date+"T00:00:00Z").getUTCDay()]!;
            button.append(element("span","","周"+weekday),element("time","",dateLabel(date)));
            button.type="button";button.onclick=()=>show(date);
            return button;
          });
          function show(date:string,offset=0){
            readingDay=date;
            controls.forEach((b,i)=>b.setAttribute("aria-pressed",String(days[i]===date)));
            const groups:HTMLElement[]=[];
            let group:HTMLElement|undefined,last="";
            for(const line of lines){
              if(day(line.at)!==date)continue;
              const caption=timeLabel(line.at)+"　"+line.place;
              if(!group||caption!==last){
                group=element("section","pair-scene");last=caption;
                group.append(element("time","",caption));groups.push(group);
              }
              group.append(element("p",line.speech?"pair-quote":"",line.text));
            }
            list.replaceChildren(...groups);list.scrollTop=offset;
          }
          obs("pair-days").replaceChildren(...controls);
          // Let someone finish reading Wednesday even as Friday keeps moving.
          const latest=days.at(-1)??"";
          const selected=readingDay!==latestDay&&days.includes(readingDay)?readingDay:latest;
          if(selected){
            const tail=selected===latest&&(readingDay!==selected||list.scrollHeight-list.clientHeight-list.scrollTop<12);
            show(selected,selected===readingDay?list.scrollTop:0);
            if(tail)list.scrollTop=list.scrollHeight;
          }else readingDay="";
          latestDay=latest;
        }
        const diaryEntries=followingMio?world.game?.journal().diaryEntries??[]:[];
        let latest=diaryEntries[0];
        for(const entry of diaryEntries)if(!latest||entry.date>latest.date)latest=entry;
        const preview=latest?.text.trim();
        setText(obs("observation-journal-preview"),preview ? preview.slice(0,70)+(preview.length>70?"…":"") : world.ended ? "这一段生活已停在这里，已有的记录都还留着。" : "今日尚未记录");
        const source=obs("observation-journal-source");source.hidden=!latest;
        setText(source,latest?dateLabel(latest.date):"");
      }};
  };
}
