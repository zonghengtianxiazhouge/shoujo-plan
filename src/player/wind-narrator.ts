import type { PlayerRuntime } from "./runtime.ts";
import { DAY_MS } from "../core/clock.ts";
import { narrator } from "./narrator-copy.ts";
import { meetingBook,storyBook } from "./opening.ts";
import { element,setText } from "./reading-elements.ts";
import { icon } from "./icons.ts";

const letter='<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7H5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h22a2 2 0 0 0 2-2V14M4 9l12 9 6-4.5M4 25l9-9M28 25l-9-9"/><path d="M24 1q.5 6 6 6-5.5.5-6 6-.5-5.5-6-6 5.5 0 6-6Z" fill="currentColor" stroke="none"/></svg>';

function paper(note:ReturnType<PlayerRuntime["narrator"]>){
  const section=element("section","slip-facts"),list=element("dl");
  list.setAttribute("aria-label",narrator.life);
  for(const row of note.rows){
    const line=element("div"),value=element("dd","slip-value",row.value);
    line.append(element("dt","",row.label),value,element("dd","",row.line));
    list.append(line);
  }
  const pressure=element("section","slip-issues");
  pressure.append(element("h3","",narrator.issues),element("p","",note.issues));
  const body=element("details","slip-readings"),state=element("details","slip-attitude");
  body.append(element("summary","",narrator.life),list);
  state.append(element("summary","",narrator.attitude),...note.attitude.map(text=>element("p","",text)));
  const now=element("p","slip-now",note.rows.slice(0,2).map(row=>row.line).join("，")+"。");
  section.append(now,pressure,body);
  if(note.attitude.length)section.append(state);
  return section;
}

export function windNarrator(root:HTMLElement,world:PlayerRuntime,prologue:readonly string[],configure:()=>void){
  const input=root.querySelector<HTMLTextAreaElement>("#words")!,placeholder=input.placeholder;
  const ask=element("button"),slip=element("dialog","narrator-slip");
  ask.id="ask-narrator";ask.type="button";ask.title=narrator.ask;
  ask.setAttribute("aria-label",narrator.ask);ask.setAttribute("aria-haspopup","dialog");
  ask.innerHTML=letter;ask.append(element("span","",narrator.ask));
  root.querySelector("#wind-nav")!.prepend(ask);
  const {book,story}=storyBook(prologue);
  const replay=meetingBook(world.firstExchange);
  const shelf=element("div","opening-books");
  shelf.append(story,replay.link);
  root.querySelector("#settings-general .wind-options")!.append(shelf);
  const hint=element("aside","narrator-hint");
  hint.setAttribute("role","status");hint.hidden=true;
  const link=element("button","opening-model");
  link.type="button";link.onclick=configure;
  root.querySelector("#scene-composer")!.append(link);
  root.append(slip,hint,book,replay.dialog);
  const heading=element("h2","",narrator.title);
  heading.id="slip-title";slip.setAttribute("aria-labelledby",heading.id);
  const header=element("header"),body=element("div","slip-body"),footer=element("footer");
  const back=element("button","slip-close");
  back.innerHTML=icon("close");back.setAttribute("aria-label","返回");back.onclick=()=>slip.close();
  header.innerHTML=letter;
  header.append(heading,element("p","",narrator.subtitle),back);
  const edit=element("button","slip-edit",narrator.edit),send=element("button","slip-send",narrator.send);
  edit.onclick=()=>slip.close();send.onclick=()=>slip.close("send");
  footer.append(edit,send);slip.append(header,body,footer);
  const speech=(lines:readonly string[])=>lines.map(text=>element("p","slip-voice",text));

  // Modal state and the draft stay in the renderer. Both buttons return to the
  // original form submission; neither creates a turn or a second send path.
  function open(first:boolean){
    const release=world.holdReading();
    slip.returnValue="";
    slip.toggleAttribute("data-confirm",first);
    footer.hidden=!first;back.hidden=first;
    const facts=paper(world.narrator());
    body.replaceChildren(...first?[...speech(narrator.before),facts,...speech(narrator.after)]:[facts]);
    slip.showModal();
    (first?edit:back).focus({preventScroll:true});
    body.scrollTop=0;
    return new Promise<boolean>(resolve=>{
      slip.onclose=()=>{
        release?.();
        if(first)input.focus({preventScroll:true});
        resolve(slip.returnValue==="send");
      };
    });
  }
  ask.onclick=()=>{if(!world.opening&&!slip.open)void open(false);};
  let intercepted=false,reminded=false,timer=0;
  let shown:{game:PlayerRuntime["game"];day:number}|undefined;
  function dismissHint(){
    clearTimeout(timer);
    shown=undefined;
    hint.hidden=true;
    hint.replaceChildren();
  }
  function hintOnce(text:string,day:number){
    dismissHint();
    if(world.returnReview)return;
    shown={game:world.game,day};
    const mark=element("i");mark.innerHTML=letter;
    hint.append(mark,element("p","",text));
    hint.hidden=false;
    timer=window.setTimeout(dismissHint,13000);
  }
  function sync(){
    root.toggleAttribute("data-first-meeting",world.opening);
    input.placeholder=world.awaitingFirstLine?narrator.placeholder:placeholder;
    link.hidden=!world.opening;
  }
  sync();
  return {
    confirm(){
      if(!world.opening||intercepted)return;
      intercepted=true;
      return open(true);
    },
    get showingHint(){return !!shown;},
    update(time:number){
      // A hidden page may return within 13 seconds. A new day or timeline may not.
      const day=Math.floor(time/DAY_MS);
      if(shown&&(world.returnReview||shown.day!==day||shown.game!==world.game))dismissHint();
      if(!world.opening)return;
      // A draft, a confirmation click and a failed request have no hearing receipt.
      if(input.placeholder===narrator.placeholder&&!world.awaitingFirstLine)input.placeholder=placeholder;
      link.disabled=world.busy;
      setText(link,world.game?.models.ordinary?"模型设置":"连接模型");
      if(world.busy||document.hidden||slip.open)return;
      const status=world.meeting();
      if(status.completed){
        world.finishOpening();
        sync();
        hintOnce(narrator.farewell,day);
      }else if(status.remind&&!reminded){
        reminded=true;
        hintOnce(narrator.reminder,day);
      }
    },
    reset(){
      dismissHint();
      if(slip.open)slip.close();
      if(book.open)book.close();
      if(replay.dialog.open)replay.dialog.close();
      sync();
    }
  };
}
