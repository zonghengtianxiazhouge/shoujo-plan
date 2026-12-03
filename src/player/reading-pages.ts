import { endingHeading } from "./archive-presentation.ts";
import type { HistoryArchive } from "../core/world.ts";
import type { Observation } from "../observation/types.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { icon } from "./icons.ts";
import { createTownMap } from "./town-map.ts";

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
export function createReadingPages(world:PlayerRuntime,view:()=>Observation,navigate?:(route:string)=>void,openLoad?:()=>void) {
  const observe=pageSection("observe");observe.classList.add("observe-page");
  observe.setAttribute("aria-label","生活观察");
  observe.innerHTML=`<div id="text-view" class="observation-layout"><article class="observation-reading">
    <div class="observation-heading"><span class="location-symbol">${icon("place")}</span><h2 id="text-place"></h2></div>
    <div class="observation-activity"><span id="text-person"></span><span class="activity-dot" aria-hidden="true"></span><strong id="text-action"></strong></div>
    <div id="prose" class="reading-prose"></div><div id="nearby-people" class="nearby-people" hidden></div>
    </article>
    <aside class="observation-companion" aria-label="此刻的生活">
      <section class="observation-card"><header>${icon("people")}<h3>在这里</h3></header><ul id="observation-people"></ul></section>
      <section class="observation-card"><header>${icon("history")}<h3>最近的足迹</h3></header><ol id="observation-history"></ol><p id="observation-history-empty" class="muted">暂无记录</p></section>
      <section class="observation-card observation-journal"><header>${icon("memory")}<h3>日记</h3></header><p id="observation-journal-preview"></p><p id="observation-journal-source" class="source-note" hidden></p><button type="button" class="text-button" id="observation-open-diary">翻开日记</button></section>
    </aside></div>`;
  const obs=<T extends HTMLElement=HTMLElement>(id:string)=>observe.querySelector<T>("#"+id)!;
  const endCard=element("section","ending-note"),endTitle=element("h2"),endBody=element("p"),endActions=element("div","archive-actions");
  endCard.id="life-ending";endCard.hidden=true;endTitle.id="ending-title";endCard.setAttribute("aria-labelledby",endTitle.id);
  for(const [label,act] of [["回顾往昔",()=>navigate?.("archive")],["读取存档",()=>openLoad?.()]] as const){
    const b=element("button","ui-button",label);b.type="button";b.onclick=act;endActions.append(b);
  }
  let dismissGood=false;
  const goOn=element("button","ui-button","继续观察");goOn.type="button";goOn.onclick=()=>{dismissGood=true;endCard.hidden=true;};
  const reviews=element("aside","observation-reviews");reviews.setAttribute("aria-label","生活回顾");
  endCard.append(endTitle,endBody,endActions,goOn);reviews.append(endCard);observe.prepend(reviews);
  const recap=element("section","ending-note"),recapTitle=element("h2","","离开的这段时间"),recapDates=element("p"),recapMoments=element("ul"),
    recapDiaries=element("p"),recapEmpty=element("p","","这段时间没有新的重要记录。"),recapClose=element("button","ui-button","继续观察");
  recap.id="offline-review";recap.hidden=true;recapTitle.id="offline-review-title";recap.setAttribute("aria-labelledby",recapTitle.id);
  recapClose.type="button";recapClose.onclick=()=>{world.dismissReview();recap.hidden=true;observe.focus({preventScroll:true});};
  recap.append(recapTitle,recapDates,recapMoments,recapDiaries,recapEmpty,recapClose);reviews.append(recap);
  let seenReview:PlayerRuntime["returnReview"];
  function renderRecap(){
    const r=world.returnReview;recap.hidden=!r;
    if(!r || r===seenReview)return;
    seenReview=r;
    const format=(at:number)=>new Date(at).toISOString().slice(0,10);
    setText(recapDates,format(r.from)===format(r.through)?format(r.from):format(r.from)+" 至 "+format(r.through));
    recapMoments.replaceChildren(...r.moments.map(m=>element("li","",m)));recapMoments.hidden=!r.moments.length;
    recapDiaries.hidden=!r.diaries;setText(recapDiaries,r.diaries?"澪写了 "+r.diaries+" 篇日记。":"");
    recapEmpty.hidden=!!(r.moments.length||r.diaries);
  }
  let proseKey="",companionsKey="",recentKey="";
  obs<HTMLButtonElement>("observation-open-diary").onclick=()=>navigate?.("diary");
  function renderObserve() {
    renderRecap();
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
    const ending=world.game?.ending();
    endCard.hidden=!ending || (ending.kind==="good" && dismissGood);goOn.hidden=ending?.kind!=="good";
    if(ending){setText(endTitle,endingHeading(ending.kind));endBody.hidden=ending.kind!=="good";setText(endBody,ending.kind==="good"?"澪的故事，还在继续。":"");endActions.hidden=ending.kind!=="bad";}
  }

  const map=createTownMap(world,view),town=map.node;
  const renderTown=()=>map.refresh();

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
  const archiveFolders=element("div","archive-folders"),dateArchive=createDateArchive(world);
  archive.append(dateArchive.node,archiveFolders);
  const folders=new Map<HistoryArchive,HTMLDetailsElement>();
  function renderArchive(){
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
    destroy(){map.destroy();},
    modeChanged(){inspector.clear();dateArchive.clear();for(const node of folders.values())node.remove();folders.clear();},
    reset(){dismissGood=false;setText(diaryNotice,"");selectedDate=null;inspector.clear();dateArchive.reset();map.reset();proseKey=companionsKey=recentKey=peopleKey=diaryKey="";}};
}
