import type { HistoryArchive } from "../core/world.ts";
import type { Observation } from "../observation/types.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { icon } from "./icons.ts";

import { dateLabel, dayLabel, downloadFile, element, pageSection, setText, timeLabel } from "./reading-elements.ts";
import { createDateArchive, createPersonInspector } from "./archive-pages.ts";
export { dateLabel, downloadFile, element, pageSection, setText, timeLabel } from "./reading-elements.ts";

function pageHeading(title:string,description?:string) {
  const header=element("header","page-heading");header.append(element("h2","",title));
  if(description)header.append(element("p","muted",description));return header;
}
function emptyState(title:string,body:string) {
  const node=element("div","empty-state");node.append(element("h3","",title),element("p","muted",body));return node;
}

/** Read-only pages consume the existing player projections, never the save or the simulation internals. */
export function createReadingPages(world:PlayerRuntime,view:()=>Observation,navigate?:(route:string)=>void) {
  const observe=pageSection("observe");observe.classList.add("observe-page");
  observe.setAttribute("aria-label","生活观察");
  observe.innerHTML=`<div id="text-view" class="observation-layout"><article class="observation-reading">
    <div class="observation-heading"><span class="location-symbol">${icon("place")}</span><h2 id="text-place"></h2></div>
    <div class="observation-activity"><span id="text-person"></span><span class="activity-dot" aria-hidden="true"></span><strong id="text-action"></strong></div>
    <div id="prose" class="reading-prose"></div><div id="nearby-people" class="nearby-people" hidden></div>
    <p id="life-ending" class="ending-note" role="status" hidden></p></article>
    <aside class="observation-companion" aria-label="此刻的生活">
      <section class="observation-card"><header>${icon("people")}<h3>在这里</h3></header><ul id="observation-people"></ul></section>
      <section class="observation-card"><header>${icon("history")}<h3>最近的足迹</h3></header><ol id="observation-history"></ol><p id="observation-history-empty" class="muted">暂无记录</p></section>
      <section class="observation-card observation-journal"><header>${icon("memory")}<h3>日记</h3></header><p id="observation-journal-preview"></p><p id="observation-journal-source" class="source-note" hidden></p><button type="button" class="text-button" id="observation-open-diary">翻开日记</button></section>
    </aside></div>`;
  const obs=<T extends HTMLElement=HTMLElement>(id:string)=>observe.querySelector<T>("#"+id)!;
  let proseKey="",companionsKey="",recentKey="";
  obs<HTMLButtonElement>("observation-open-diary").onclick=()=>navigate?.("diary");
  function renderObserve() {
    const v=view();setText(obs("text-place"),v.place);setText(obs("text-person"),v.people[0].name);setText(obs("text-action"),v.people[0].activity);
    const key=JSON.stringify(v.paragraphs);
    if(key!==proseKey){proseKey=key;obs("prose").replaceChildren(...v.paragraphs.map(p=>element("p","",p)));}
    const nearby=obs("nearby-people");nearby.hidden=v.people.length<2;
    setText(nearby,v.people.slice(1).map(p=>`${p.name} · ${p.activity}`).join("　／　"));
    const peopleKey=JSON.stringify(v.people.map(p=>[p.name,p.activity]));
    if(peopleKey!==companionsKey){
      companionsKey=peopleKey;
      obs("observation-people").replaceChildren(...v.people.map(person=>{
        const row=element("li","observation-person"),initial=element("span","observation-person-initial",person.name.slice(-1)),words=element("div");
        initial.setAttribute("aria-hidden","true");words.append(element("strong","",person.name),element("p","",person.activity));row.append(initial,words);return row;
      }));
    }
    // The overview reuses the public notebook, never a character's private memories or future events.
    const recent=world.notebook().history.slice(0,3),historyKey=JSON.stringify(recent);
    if(historyKey!==recentKey){
      recentKey=historyKey;obs("observation-history-empty").hidden=recent.length>0;
      obs("observation-history").replaceChildren(...recent.map(moment=>{
        const row=element("li","observation-event"),time=element("time","",timeLabel(moment.at));
        time.dateTime=new Date(moment.at).toISOString();row.append(time,element("p","",moment.text));return row;
      }));
    }
    const diaryEntries=world.game?.journal().diaryEntries??[];
    let latest=diaryEntries[0];
    for(const entry of diaryEntries)if(!latest||entry.date>latest.date)latest=entry;
    const preview=latest?.text.trim();
    setText(obs("observation-journal-preview"),preview ? preview.slice(0,70)+(preview.length>70?"…":"") : world.ended ? "这一段生活已停在这里，已有的记录都还留着。" : "今日尚未记录");
    const source=obs("observation-journal-source");source.hidden=!latest;
    setText(source,latest?dateLabel(latest.date):"");
    const ending=world.game?.ending(),note=obs("life-ending");note.hidden=!ending;
    setText(note,ending ? ending.kind==="good" ? "GOOD END · 澪还有想做的事。日子可以继续。" :
      "BAD END · 澪离开了小镇，再没有回到原来的学校。可以在档案中回顾这段人生，或从设置读取先前的存档。" : "");
  }

  const town=pageSection("town");town.append(pageHeading("小镇","她生活的地方，和从这里出发的路。"));
  const search=element("input","directory-search");search.type="search";search.placeholder="查找地点";search.setAttribute("aria-label","查找小镇地点");search.id="town-search";
  const directory=element("div","town-directory");directory.id="town-directory";
  const results=element("p","muted directory-result");results.setAttribute("role","status");
  town.append(search,results,directory);let directoryKey="";const expanded=new Set<string>();
  function renderTown() {
    const rows:readonly {label:string;lines:string;area?:string;hours?:string}[]=world.town();
    const query=search.value.trim().toLocaleLowerCase(),current=view().place;
    const key=JSON.stringify([rows,query,current]);if(key===directoryKey)return;directoryKey=key;
    const selected=rows.filter(p=>(p.label+" "+p.lines).toLocaleLowerCase().includes(query));
    const groups=new Map<string,typeof selected>();
    for(const row of selected){const area=row.area??"小镇";groups.set(area,[...(groups.get(area)??[]),row]);}
    setText(results,query?`找到 ${selected.length} 个地点`:"现在在 "+current);directory.replaceChildren();
    if(!selected.length){directory.append(emptyState("没有找到这个地点","试试地点名称、商品或活动。"));return;}
    for(const [area,places] of groups){
      const group=element("section","directory-group");group.append(element("h3","directory-area",area));
      const grid=element("div","directory-places");group.append(grid);
      for(const p of places){
        const details=element("details","place-entry");details.open=expanded.has(p.label)||!query&&p.label===current;
        details.addEventListener("toggle",()=>{if(details.open)expanded.add(p.label);else expanded.delete(p.label);});
        const summary=element("summary"),name=element("span","place-name",p.label);
        if(p.label===current)name.append(element("span","here-badge","澪在这里"));
        summary.append(name,element("span","place-hours",p.hours??"查看地点"));
        details.append(summary,element("p","place-details",p.lines||"她可以沿着镇上的路来到这里。"));grid.append(details);
      }directory.append(group);
    }
  }
  search.addEventListener("input",renderTown);

  const people=pageSection("people");people.append(pageHeading("人物"));
  const peoplePlace=element("p","page-intro"),peopleList=element("div","people-list");people.append(peoplePlace,peopleList);let peopleKey="";
  const inspector=createPersonInspector(world);people.append(inspector.node);
  function renderPeople(){
    inspector.refresh();
    const v=view();setText(peoplePlace,"此刻在 "+v.place);
    const key=JSON.stringify(v.people);if(key===peopleKey)return;peopleKey=key;peopleList.replaceChildren();
    for(const p of v.people){
      const row=element("article","person-row"),portrait=element("span","person-monogram",p.name.slice(-1));portrait.setAttribute("aria-hidden","true");
      const words=element("div");words.append(element("h3","",p.name),element("p","",p.activity));row.append(portrait,words);peopleList.append(row);
    }
  }

  const diary=pageSection("diary");diary.classList.add("diary-page");diary.append(pageHeading("澪的日记"));
  const diaryLayout=element("div","diary-layout"),diaryIndex=element("aside","diary-index"),dateSelect=element("select","diary-date");
  dateSelect.id="diary-date";dateSelect.setAttribute("aria-label","阅读哪一天的日记");
  const dateList=element("nav","diary-dates");dateList.setAttribute("aria-label","日记日期");diaryIndex.append(dateSelect,dateList);
  const diarySheet=element("article","diary-sheet"),diaryDate=element("h3","diary-title"),diaryText=element("div","diary-prose");diaryText.id="diary";
  const diaryRetry=element("button","ui-button","重试");diaryRetry.type="button";diaryRetry.id="diary-retry";diaryRetry.setAttribute("aria-label","重试日记");diaryRetry.hidden=true;
  const diaryNotice=element("p","inline-notice");diaryNotice.setAttribute("role","status");
  diarySheet.append(diaryDate,diaryText,diaryRetry,diaryNotice);diaryLayout.append(diaryIndex,diarySheet);diary.append(diaryLayout);
  let selectedDate:string|null=null,diaryKey="";
  function chooseDate(date:string){selectedDate=date;diaryKey="";renderDiary();}
  dateSelect.addEventListener("change",()=>chooseDate(dateSelect.value));
  diaryRetry.onclick=async()=>{
    if(world.busy||world.ended)return;
    diaryRetry.disabled=true;setText(diaryNotice,"正在生成日记…");
    try{world.activate();await world.interact(g=>g.retryDiary());setText(diaryNotice,world.game?.journal().diaryRetry?"日记尚未生成，可以稍后重试。":"");}
    catch{setText(diaryNotice,"日记生成失败，请稍后重试。");}
    finally{renderDiary();}
  };
  function renderDiary(){
    diaryRetry.hidden=!world.game?.journal().diaryRetry;diaryRetry.disabled=world.busy||world.ended;
    const entries=world.game?.journal().diaryEntries??[],dates=entries.map(p=>p.date).sort().reverse();
    if(selectedDate&&!dates.includes(selectedDate))selectedDate=null;
    const chosen=selectedDate??dates[0],entry=entries.find(p=>p.date===chosen);
    const key=JSON.stringify([entries,chosen]);if(key===diaryKey)return;diaryKey=key;
    const optionKey=dates.join(",");
    if(dateSelect.dataset.dates!==optionKey){
      dateSelect.dataset.dates=optionKey;dateSelect.replaceChildren(...dates.map(d=>new Option(d,d)));
      dateList.replaceChildren(...dates.map(d=>{const button=element("button","diary-date-button",dateLabel(d));button.type="button";button.dataset.diaryDate=d;
        button.addEventListener("click",()=>chooseDate(d));return button;}));
    }
    dateSelect.disabled=!dates.length;if(chosen)dateSelect.value=chosen;
    for(const b of dateList.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed",String(b.dataset.diaryDate===chosen));
    diaryIndex.hidden=!dates.length;diarySheet.classList.toggle("is-empty",!entry);
    setText(diaryDate,entry?dateLabel(entry.date):"今日尚未记录");
    setText(diaryText,entry?.text??"");

  }

  const archive=pageSection("archive");archive.append(pageHeading("档案"));
  const archiveFolders=element("div","archive-folders"),historyHeading=element("summary","section-label","行动记录"),history=element("ol","life-timeline");
  const dateArchive=createDateArchive(world);
  const actionHistory=element("details","archive-action-history");history.id="life-history";actionHistory.append(historyHeading,history);archive.append(dateArchive.node,archiveFolders,actionHistory);
  let historyKey="";
  const folders=new Map<HistoryArchive,HTMLDetailsElement>();
  function renderLifeHistory(){
    // A character's own observation is not automatically something the player knows.
    // The short recent list keeps its own reading position alongside the dated archive.
    const moments=world.notebook().history;
    const key=JSON.stringify(moments);if(key===historyKey)return;historyKey=key;
    history.replaceChildren(...moments.map(m=>{const row=element("li"),when=element("time","",dayLabel(m.at)+" · "+timeLabel(m.at));
      when.dateTime=new Date(m.at).toISOString();row.append(when,element("p","",m.text));return row;}));
    if(!moments.length){const row=element("li");row.append(element("p","muted","暂无记录"));history.append(row);}
  }
  function renderArchive(){
    renderLifeHistory();
    dateArchive.refresh();
    // The runtime returns a fresh list of the same immutable records. Keep their existing DOM in place.
    const archives=world.archives().reverse(), records=new Set(archives);
    for(const [a, folder] of folders){
      if(records.has(a))continue;
      folder.remove();folders.delete(a);
    }
    let next=archiveFolders.firstElementChild;
    for(const a of archives){
      const existing=folders.get(a);
      if(existing){next=existing.nextElementSibling;continue;}
      const folder=element("details","archive-folder"),summary=element("summary"),heading=String(a.entries.at(-1)?.payload??"人生档案");
      summary.append(element("span","",heading),element("time","",dayLabel(a.endedAtMs)));folder.append(summary);
      const entries=element("ol","life-timeline archive-timeline");
      const dayPicker=element("select"),dayField=element("label","archive-field");
      dayField.append(element("span","","结局档案日期"),dayPicker);
      const days=new Map<string,typeof a.entries[number][]>();
      for (const e of a.entries) {
        const day=new Date(e.atMs).toISOString().slice(0,10),list=days.get(day);
        if (list) list.push(e);else days.set(day,[e]);
      }
      dayPicker.replaceChildren(...[...days.keys()].reverse().map(d=>new Option(d,d)));
      function renderDay(){
        entries.replaceChildren(...(days.get(dayPicker.value)??[]).map(e=>{
          const row=element("li"),time=element("time","",timeLabel(e.atMs));
          time.dateTime=new Date(e.atMs).toISOString();row.append(time,element("p","",String(e.payload)));return row;
        }));
      }
      dayPicker.onchange=renderDay;renderDay();
      const save=element("button","ui-button","下载只读档案");save.onclick=()=>downloadFile("少女计划-人生档案.json",world.archiveFile(a));folder.append(dayField,entries,save);
      folders.set(a,folder);archiveFolders.insertBefore(folder,next);
    }
  }
  const renders:Record<string,()=>void>={observe:renderObserve,town:renderTown,people:renderPeople,diary:renderDiary,archive:renderArchive};
  return {pages:[{id:"observe",node:observe},{id:"town",node:town},{id:"people",node:people},{id:"diary",node:diary},{id:"archive",node:archive}],
    refresh(id:string){renders[id]?.();},
    modeChanged(){inspector.clear();dateArchive.clear();for(const node of folders.values())node.remove();folders.clear();},
    reset(){setText(diaryNotice,"");actionHistory.open=false;selectedDate=null;inspector.clear();dateArchive.reset();proseKey=companionsKey=recentKey=directoryKey=peopleKey=diaryKey=historyKey="";}};
}
