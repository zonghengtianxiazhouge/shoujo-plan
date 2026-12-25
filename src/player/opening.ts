import { eveningPages } from "./narrator-copy.ts";
import { element } from "./reading-elements.ts";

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
