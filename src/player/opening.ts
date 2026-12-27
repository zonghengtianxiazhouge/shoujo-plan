import { eveningPages,narrator } from "./narrator-copy.ts";
import type { firstExchange } from "./narrator.ts";
import { element } from "./reading-elements.ts";
import { TOWN_STORAGE_GENERATION } from "../storage/town-format.ts";

type CacheReader = { read(): string | null };

/** If existing progress is unreadable, go straight to the normal recovery UI. */
export function isFirstTownVisit(...stores: (CacheReader | undefined)[]) {
  try { return stores.every(store => store?.read() === null); }
  catch { return false; }
}

export function storyBook(prologue:readonly string[]){
  const story=element("button","town-story-link","故事序章");
  story.type="button";
  story.setAttribute("aria-haspopup","dialog");
  const book=element("dialog","town-prologue");
  const header=element("header"), heading=element("h2","","序章"), back=element("button","","返回");
  heading.id="town-prologue-title";
  book.setAttribute("aria-labelledby",heading.id);
  back.type="button";
  back.onclick=()=>book.close();
  header.append(heading,back);
  const body=element("div");
  body.append(...prologue.map(text=>element("p","",text)));
  book.append(header,body);
  story.onclick=()=>{book.showModal();body.scrollTop=0;};
  return {book,story};
}

// A reader on top of Settings, which already owns the reading hold. Never
// re-enter showEvening, the composer, the first-turn intercept or the clock.
export function meetingBook(read:()=>ReturnType<typeof firstExchange>){
  const link=element("button","","回看初遇"),dialog=element("dialog");
  link.id="replay-meeting";link.type="button";link.setAttribute("aria-haspopup","dialog");
  dialog.id="meeting-replay";
  const header=element("header"),title=element("h2","","初遇"),back=element("button","","返回");
  title.id="meeting-title";dialog.setAttribute("aria-labelledby",title.id);
  const body=element("div","meeting-page"),footer=element("footer");
  const prev=element("button","meeting-prev","上一页"),next=element("button","meeting-next");
  const skip=element("button","meeting-skip","看旁白"),marks=element("span","evening-marks");
  body.setAttribute("aria-live","polite");body.tabIndex=0;
  const steps=eveningPages.map(()=>element("i"));marks.append(...steps);
  for(const button of [back,prev,next,skip])button.type="button";
  header.append(title,skip,back);footer.append(prev,marks,next);
  dialog.append(header,body,footer);
  const end=eveningPages.length;
  let page=0;
  function show(index:number){
    page=index;
    const last=page===end;
    dialog.dataset.screen=last?"narrator":String(page+1);
    title.textContent=last?"初遇旁白":"初遇";
    skip.hidden=marks.hidden=last;prev.disabled=page===0;
    next.textContent=last?"读完了":page===end-1?"看旁白":"下一页";
    steps.forEach((step,i)=>step.toggleAttribute("data-lit",i<=page));
    body.replaceChildren();
    if(last){
      // Replay the opening circumstances, never today's stats or an inferred attitude.
      for(const line of narrator.before)body.append(element("p","",line));
      const then=element("section","meeting-words meeting-then");
      then.append(element("h3","","那时压着她的事"),element("p","",narrator.worries.join("、")));
      body.append(then);
      for(const line of narrator.after)body.append(element("p","",line));
      const exchange=read();
      if(exchange){
        const words=element("section","meeting-words");
        words.append(element("h3","","她听见的第一句话"),element("p","meeting-heard",exchange.heard));
        if(exchange.reply)words.append(element("h3","","澪"),element("p","meeting-reply",exchange.reply));
        body.append(words);
      }
      const aside=element("details");
      aside.append(element("summary","","如果她还有疑问"),element("p","",narrator.reminder));
      body.append(aside,element("p","",narrator.farewell));
    }else body.append(element("p","",eveningPages[page]));
    body.scrollTop=0;
  }
  link.onclick=()=>{show(0);dialog.showModal();next.focus({preventScroll:true});};
  skip.onclick=()=>{show(end);next.focus({preventScroll:true});};
  prev.onclick=()=>{show(page-1);if(!page)next.focus({preventScroll:true});};
  next.onclick=()=>{if(page===end)dialog.close();else show(page+1);};
  back.onclick=()=>dialog.close();
  dialog.onclose=()=>{if(!dialog.open)body.replaceChildren();};
  dialog.onkeydown=e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==="ArrowLeft"&&page>0){e.preventDefault();prev.click();}
    if(e.key==="ArrowRight"&&page<end){e.preventDefault();next.click();}
  };
  return {link,dialog};
}

declare const __SHOUJO_BUILD__: string;
export function townTitle(root:HTMLElement,explorable:boolean,prologue?:readonly string[],resume=false) {
  const title = element("h1", "", "少女计划");
  const intro = element("p", "", "在一座平凡的小镇里，");
  intro.append(element("span", "", "生活着一名叫作朝仓澪的少女。"));
  const start = element("button", "", resume?"继续游戏":"开始");
  title.id = "town-opening-title";
  start.id = "town-start";
  start.type = "button";
  const card = element("section", "town-opening-card");
  card.setAttribute("aria-labelledby", title.id);
  card.append(title, intro, start);
  root.replaceChildren(card);
  if(typeof __SHOUJO_BUILD__!=="undefined")
    root.append(element("small","town-build","开发版 "+__SHOUJO_BUILD__+" · 进度 v"+TOWN_STORAGE_GENERATION));
  let walk:HTMLButtonElement|undefined;
  if(explorable){
    walk=element("button","town-walk-link","自由探索");
    walk.type="button";walk.title="扮演澪，自由探索青庭町";
    if(prologue){
      const {book,story}=storyBook(prologue);
      const links=element("div","town-opening-links");
      links.append(story,walk);
      card.append(links);
      root.append(book);
    }else card.append(walk);
  }
  root.classList.add("town-opening");
  root.hidden = false;
  document.title = title.textContent!;
  // Let keyboard and assistive technology start from the title, not silently skip the story.
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  return {card,start,walk};
}

export function showTownOpening(root: HTMLElement, visit?:()=>Promise<void>, prologue?:readonly string[]): Promise<void> {
  const {start,walk}=townTitle(root,!!visit,prologue);
  if(walk&&visit)walk.onclick=()=>void visit();
  return new Promise(resolve => start.addEventListener("click", () => {
    start.disabled = true;
    resolve();
  }, { once: true }));
}

// No playerRuntime exists yet: a page can stay open indefinitely.
export function showEvening(root:HTMLElement){
  const next=element("button","evening-page");
  next.type="button";
  const text=element("span","evening-words");
  const marks=element("span","evening-marks");
  marks.setAttribute("aria-hidden","true");
  const steps=eveningPages.map(()=>element("i"));
  marks.append(...steps,element("b"));
  next.append(text,marks);
  root.replaceChildren(next);
  root.classList.add("evening");
  let page=0;
  function show(){
    next.dataset.screen=String(page+1);
    steps.forEach((step,i)=>step.toggleAttribute("data-lit",i<=page));
    text.replaceChildren(element("span","",eveningPages[page]));
    next.setAttribute("aria-label",(page+1)+" / "+eveningPages.length+"　"+eveningPages[page]);
  }
  show();
  next.focus({preventScroll:true});
  next.onkeydown=e=>{if(e.repeat)e.preventDefault();};
  return new Promise<void>(resolve=>{
    next.onclick=()=>{
      if(++page<eveningPages.length){show();return;}
      next.disabled=true;
      resolve();
    };
  });
}
