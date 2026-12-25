import { stampDate } from "./folio-elements.ts";
import { wing } from "./scene-frame.ts";
import { endingHeading } from "./archive-presentation.ts";
import type { HistoryArchive } from "../core/world.ts";
import type { Observation } from "../observation/types.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { icon } from "./icons.ts";
import { createTownMap } from "./town-map.ts";

import { dateLabel, dayLabel, downloadFile, element, pageSection, setText, timeLabel } from "./reading-elements.ts";
import { createDateArchive, createPersonInspector } from "./archive-pages.ts";
export { dateLabel, downloadFile, element, pageSection, setText, timeLabel } from "./reading-elements.ts";

import { paperDetail } from "./episode-paper.ts";
import { dateIndex } from "./wind-index.ts";
import { diaryCalendar } from "./diary-calendar.ts";

function pageHeading(title:string,description?:string) {
  const header=element("header","page-heading");header.append(element("h2","",title));
  if(description)header.append(element("p","muted",description));return header;
}

/** Read-only pages consume the existing player projections, never the save or the simulation internals. */
export function createReadingPages(world:PlayerRuntime,view:()=>Observation,navigate?:(route:string)=>void,openLoad?:()=>void,
  ask?:(about:{id:string;line:string})=>void,wind=false) {
  const observe=pageSection("observe");observe.classList.add("observe-page");
  observe.setAttribute("aria-label","生活观察");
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
  const recapFoot=element("div","review-foot"),turnPage=element("button","review-diary");
  turnPage.type="button";turnPage.innerHTML=icon("memory");turnPage.append(element("span"));
  recapFoot.append(recapDiaries,turnPage,recapClose);
  recap.append(recapTitle,recapDates,recapMoments,recapEmpty,recapFoot);reviews.append(recap);
  let seenReview:PlayerRuntime["returnReview"];
  function renderRecap(){
    const r=world.returnReview;recap.hidden=!r;
    if(!r || r===seenReview)return;
    seenReview=r;
    setText(recapTitle,r.jump?r.through-r.from<=3600000?"这一小时":"这一天":"离开的这段时间");
    const stamp=(at:number)=>new Date(at).toISOString().slice(0,10);
    const from=stamp(r.from),to=stamp(r.through);
    const format=from.slice(0,4)===to.slice(0,4)?dateLabel:(d:string)=>d.slice(0,4)+"年"+dateLabel(d);
    setText(recapDates,from===to?format(from):format(from)+" 至 "+format(to));
    recapMoments.replaceChildren(...r.moments.map(raw=>{
      const id=world.reviewPoint(raw),date=r.days?.get(raw);
      // Time references in the live caption describe the day of the event.
      const text=date&&date!==to&&id?raw.replace(/^今天，/,"").replace("今天","那天")
        .replace("明天","第二天").replace("下周","下一周"):raw;
      const item=element("li"),line=date?format(date)+"　"+text:text;
      if(date){
        const mark=element("time","",from.slice(0,7)===to.slice(0,7)?Number(date.slice(8))+"日":dateLabel(date));
        mark.dateTime=date;item.append(mark);
      }
      if(!ask||!id||world.ended){item.append(element("span","",text));return item;}
      const button=element("button","review-ask");
      button.type="button";button.title="就这件事问澪";button.setAttribute("aria-label","问问澪："+line);
      button.innerHTML=icon("speech");button.prepend(element("span","",text));
      button.onclick=()=>{
        if(world.returnReview!==r||world.ended)return;
        world.dismissReview();recap.hidden=true;ask({id,line});
      };
      item.append(button);
      return item;
    }));recapMoments.hidden=!r.moments.length;
    const page=r.openAt;
    turnPage.hidden=!page||!navigate;
    if(page&&navigate){
      setText(turnPage.querySelector("span")!,r.diaries>1?"翻开日记（"+r.diaries+" 篇）":"翻开日记");
      turnPage.title="翻到"+format(page)+"的日记";
      turnPage.onclick=()=>{if(world.returnReview===r){chooseDate(page);navigate("diary");}};
    }
    recapDiaries.hidden=!r.diaries||!turnPage.hidden;setText(recapDiaries,r.diaries?"澪写了 "+r.diaries+" 篇日记。":"");
    recapEmpty.hidden=!!(r.moments.length||r.diaries);
  }
  let proseKey="",recentKey="",pairKey="",readingDay="",latestDay="";
  obs<HTMLButtonElement>("observation-open-diary").onclick=()=>navigate?.("diary");
  function renderObserve() {
    renderRecap();renderInspector();
    const v=view();setText(obs("text-place"),v.place);setText(obs("text-person"),v.people[0].name);setText(obs("text-action"),v.people[0].activity);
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
    const ending=world.game?.ending();
    endCard.hidden=!ending || (ending.kind==="good" && dismissGood);goOn.hidden=ending?.kind!=="good";
    if(ending){setText(endTitle,endingHeading(ending.kind));endBody.hidden=ending.kind!=="good";setText(endBody,ending.kind==="good"?"澪的故事，还在继续。":"");endActions.hidden=ending.kind!=="bad";}
  }

  const map=createTownMap(world,world.mioView,()=>navigate?.("observe"),wind),town=map.node;
  const renderTown=()=>map.refresh();

  // Detached by default. Turning full knowledge off clears the actual value nodes,
  // even while the player is on another page.
  const disclosure=element("details","observe-inspection"),inspector=createPersonInspector(world);
  const inspectionLabel=element("summary","","人物状态");disclosure.id="inspect-observation";disclosure.hidden=true;
  disclosure.append(inspectionLabel);observe.append(disclosure);
  function clearInspector(){disclosure.open=false;disclosure.hidden=true;inspector.clear();inspector.node.remove();}
  function renderInspector(){
    if(!world.transparent){if(!disclosure.hidden)clearInspector();return;}
    disclosure.hidden=false;
    if(!disclosure.open){if(inspector.node.isConnected){inspector.clear();inspector.node.remove();}return;}
    if(!inspector.node.isConnected)disclosure.append(inspector.node);
    inspector.refresh();
  }
  disclosure.ontoggle=renderInspector;

  // Start decoding the bundled handwriting while the town opens, rather
  // than swapping fonts and reflowing the spread halfway through a turn.
  void document.fonts.load("400 22px JasonHandwriting1").catch(()=>console.warn("手写字体加载失败，使用本机字体。"));
  const diary=pageSection("diary");diary.classList.add("diary-page");diary.append(pageHeading("澪的日记"));
  const diaryLayout=element("div","diary-layout"),calendar=diaryCalendar(chooseDate);
  const datesIndex=wind?dateIndex("选择日记",chooseDate,"pencil"):undefined;
  if(datesIndex)calendar.index.prepend(element("h2","wind-heading","澪的日记"),datesIndex.list);
  const diarySheet=element("article","diary-sheet"),diaryDate=element("h3","diary-title"),diaryText=element("div","diary-prose");diaryText.id="diary";
  const diaryRetry=element("button","ui-button","重试");diaryRetry.type="button";diaryRetry.id="diary-retry";diaryRetry.setAttribute("aria-label","重试日记");diaryRetry.hidden=true;
  const diaryNotice=element("p","inline-notice");diaryNotice.setAttribute("role","status");
  const keepsakes=element("div","diary-keepsakes");
  const dayName=element("span","diary-weekday"),dateline=element("header","diary-dateline");
  const ribbon=element("span","diary-ribbon");ribbon.innerHTML=wing;
  diaryDate.classList.add("folio-date");
  dateline.append(diaryDate,dayName,ribbon);
  const ink=element("div","diary-lines");
  const sketch=element("img","diary-sketch"),embedded=document.getElementById("content:diary-mio.png")?.textContent;
  sketch.alt="";sketch.draggable=false;sketch.decoding="async";sketch.fetchPriority="low";
  sketch.src=embedded?"data:image/png;base64,"+embedded:"diary-mio.png";
  // A hidden background would start decoding on the first visible frame.
  void sketch.decode().catch(()=>console.warn("日记插图加载失败。"));
  ink.append(diaryText,keepsakes,diaryRetry,diaryNotice,sketch);
  diarySheet.append(dateline,ink);
  diaryLayout.append(calendar.index,diarySheet);diary.append(diaryLayout);
  let selectedDate:string|null=null,diaryKey="";
  function chooseDate(date:string){
    const previous=selectedDate??diarySheet.dataset.date;
    selectedDate=date;renderDiary();
    if(previous&&date!==previous){
      ink.scrollTop=0;
      if(document.documentElement.dataset.motion!=="reduced"&&!matchMedia("(prefers-reduced-motion:reduce)").matches){
        const delta=previous<date?1:-1;
        ink.animate([{opacity:.22,transform:"translateX("+delta*10+"px) rotateY("+delta*8+"deg)"},{opacity:1,transform:"none"}],{duration:220,easing:"ease-out"});
      }
    }
  }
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
    const key=JSON.stringify([entries,chosen,new Date(view().time).toISOString().slice(0,10)]);if(key===diaryKey)return;diaryKey=key;
    const weekday=calendar.show(dates,chosen,view().time);
    if(datesIndex){
      const i=Math.max(0,Math.min(dates.length-6,dates.indexOf(chosen??"")-2));
      const titles=new Map(entries.map(e=>[e.date,e.text.trim().split(/[。！？\n]/u)[0]?.slice(0,28)??""]));
      datesIndex.show(dates.slice(i,i+6),chosen,titles);
      calendar.index.querySelector<HTMLElement>(".diary-months")!.hidden=dates.length<=6;
      calendar.pages.hidden=dates.length<=1;
    }
    diarySheet.dataset.date=chosen??"";
    setText(dayName,entry?weekday:"");
    diarySheet.classList.toggle("is-empty",!entry);
    const displayDay=chosen??new Date(view().time).toISOString().slice(0,10);
    if(wind)setText(diaryDate,dateLabel(displayDay));else stampDate(diaryDate,displayDay);
    if(!entry)setText(dayName,"今日尚未记录");
    setText(diaryText,entry?.text??"");
    const papers=entry?.complete?world.diaryPapers(entry.date):[];
    keepsakes.replaceChildren(...papers.map(p=>{const slip=paperDetail();slip.show(p);return slip.node;}));
  }

  const archive=pageSection("archive");archive.append(pageHeading("档案"));
  const archiveFolders=element("div","archive-folders"),dateArchive=createDateArchive(world,wind);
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
      const save=element("button","ui-button","下载只读档案"),notice=element("p","settings-help");
      notice.setAttribute("role","status");
      save.onclick=async()=>{
        try { setText(notice,await downloadFile("少女计划-人生档案.json",world.archiveFile(a))?"":"已取消。"); }
        catch {setText(notice,"档案未能导出，请重试。");}
      };
      folder.append(dayField,entries,save,notice);
      folders.set(a,folder);archiveFolders.insertBefore(folder,next);
    }
  }
  const renders:Record<string,()=>void>={observe:renderObserve,town:renderTown,diary:renderDiary,archive:renderArchive};
  return {diaryPages:calendar.pages,archives:dateArchive.pager,pages:[{id:"observe",node:observe},{id:"town",node:town},{id:"diary",node:diary},{id:"archive",node:archive}],
    selectArchiveDay:dateArchive.selectLiveDay,
    leaveMap(){if("leave" in map)map.leave();},
    backMap(){return "back" in map&&map.back();},
    locateScene(){if("locateScene" in map)map.locateScene(view());},
    refresh(id:string){renders[id]?.();},
    destroy(){map.destroy();},
    modeChanged(){clearInspector();dateArchive.clear();for(const node of folders.values())node.remove();folders.clear();},
    reset(){dismissGood=false;setText(diaryNotice,"");selectedDate=null;clearInspector();dateArchive.reset();map.reset();proseKey=recentKey=diaryKey=readingDay=latestDay="";pairKey="reset";obs("pair-lines").replaceChildren();}};
}
