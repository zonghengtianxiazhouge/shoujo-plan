import { element } from "./reading-elements.ts";

type CacheReader = { read(): string | null };

/** If existing progress is unreadable, go straight to the normal recovery UI. */
export function isFirstTownVisit(...stores: (CacheReader | undefined)[]) {
  try { return stores.every(store => store?.read() === null); }
  catch { return false; }
}

function storyBook(prologue:readonly string[]){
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

export function showTownOpening(root: HTMLElement, visit?:()=>Promise<void>, prologue?:readonly string[]): Promise<void> {
  const title = element("h1", "", "少女计划");
  const intro = element("p", "", "在一座平凡的小镇里，");
  intro.append(element("span", "", "生活着一名叫作朝仓澪的少女。"));
  const start = element("button", "", "开始");
  title.id = "town-opening-title";
  start.id = "town-start";
  start.type = "button";
  const card = element("section", "town-opening-card");
  card.setAttribute("aria-labelledby", title.id);
  card.append(title, intro, start);
  root.replaceChildren(card);
  if(visit){
    const walk=element("button","town-walk-link","自由探索");
    walk.type="button";walk.title="扮演澪，自由探索青庭町";
    walk.onclick=()=>void visit();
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
  return new Promise(resolve => start.addEventListener("click", () => {
    start.disabled = true;
    resolve();
  }, { once: true }));
}
