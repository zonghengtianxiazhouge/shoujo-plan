import { illustrationURL } from "../adapters/game-assets.ts";
import { albumLines, prints, type AlbumLine } from "./album-script.ts";
import { albumMedia } from "../presentation/album-media.ts";
import { icon } from "./icons.ts";
import { dayLabel, element } from "./reading-elements.ts";
import type { Clipping, Illustration } from "./scrapbook.ts";

function picture(key:keyof typeof albumMedia){
  const img=element("img","print-"+key);
  img.alt="";img.draggable=false;img.src=illustrationURL(albumMedia[key]);
  return img;
}

// A still from the afternoon reading scene. It illustrates a matching
// published clue, not a replay or a photograph taken in the current room.
export function readingPrint(item:Clipping){
  const hour=new Date(item.at).getUTCHours();
  if(item.paper!=="clue"||item.site!=="classroom"||hour<12||hour>=17)return;
  const frame=element("span","album-print");
  const photo=picture("classroomClue");
  photo.alt="午后的教室里，澪在窗边读书";
  frame.append(photo);
  return frame;
}

export const playLabel=(art:Illustration)=>prints[art].button;
// A printed index sticker, never a depiction of where the reply took place.
export function conversationSticker(first:NonNullable<Clipping["revisit"]>){
  const frame=element("span","scrap-sticker");
  frame.dataset.first=first;
  frame.append(picture("conversation"));
  return frame;
}
export function print(art:Illustration){
  const frame=element("span","album-print");
  frame.dataset.art=art;
  const style=prints[art];
  if("background" in style){
    const pose=element("span","album-portrait");
    pose.append(picture(style.figure));
    frame.append(picture(style.background),pose);
  }else frame.append(picture(style.still));
  return frame;
}

// A witnessed event or its saved clipping opens the same short performance.
// No generator, roll, reply or commitment is involved in a second viewing.
export function createAlbum(root:HTMLElement,hold:()=>()=>void,refresh:()=>void){
  let last:HTMLElement|null=null,release:(()=>void)|undefined;
  const dialog=element("dialog","album-stage"),stage=element("div","album-stage-picture");
  dialog.setAttribute("aria-label","手账里的这一幕");
  const bar=element("header"),stamp=element("span"),exit=element("button"),clear=element("button");
  const caption=element("div","album-caption"),voice=element("span","","旁白"),line=element("p");
  const step=element("button","album-next"),prev=element("button","album-previous","上一句");
  const actions=element("div","album-actions"),talk=element("button","album-talk");
  const notice=element("p","album-notice");
  notice.setAttribute("role","status");notice.hidden=true;
  clear.innerHTML=icon("observe");clear.title="隐藏文字（H）";clear.setAttribute("aria-label","隐藏文字");
  for(const b of [step,prev,exit,clear,talk])b.type="button";
  bar.append(stamp,clear,exit);
  line.setAttribute("aria-live","polite");
  actions.append(talk,step);caption.append(voice,line,prev,actions);
  dialog.append(stage,bar,caption);
  root.append(dialog);
  let page=0,lines:AlbumLine[]=[];
  // The print stays on the page under the enlargement. Measure it again
  // on return in case the player resized the window while looking at it.
  function anchor(){
    const source=last?.querySelector(".album-print")??last;
    const rect=source?.getBoundingClientRect();
    if(!rect?.width||!rect.height){dialog.style.removeProperty("--album-origin");return;}
    const x=rect.left+(rect.width-innerWidth)/2,y=rect.top+(rect.height-innerHeight)/2;
    const scale=Math.min(rect.width/innerWidth,rect.height/innerHeight);
    dialog.style.setProperty("--album-origin",`translate(${x}px,${y}px) scale(${scale})`);
  }
  function close(){
    if(!release)return;
    const done=release;release=undefined;
    try{
      if(dialog.open){anchor();dialog.close();}
      talk.onclick=null;
      const print=stage.firstChild;
      const clearPrint=()=>{
        if(!dialog.open&&stage.firstChild===print){stage.replaceChildren();line.textContent="";}
      };
      const retreat=dialog.getAnimations().find(a=>a instanceof CSSTransition&&a.transitionProperty==="opacity");
      if(retreat)void retreat.finished.then(clearPrint,clearPrint);else clearPrint();
    }finally{
      done();
      if(!document.hidden&&last?.isConnected)last.focus({preventScroll:true});
      last=null;refresh();
    }
  }
  function plain(value:boolean){
    dialog.toggleAttribute("data-clear",value);
    clear.title=(value?"显示":"隐藏")+"文字（H）";
    clear.setAttribute("aria-label",value?"显示文字":"隐藏文字");
    // The focused line disappears too. Keep keyboard control inside the
    // open dialog so the next H (or Enter) can bring the text back.
    if(dialog.open)(value?clear:step).focus({preventScroll:true});
  }
  function show(){
    dialog.toggleAttribute("data-second",page===1);
    plain(false);prev.hidden=page===0;
    voice.textContent=lines[page]!.speaker;
    line.textContent=lines[page]!.text;
    line.scrollTop=0;
    talk.hidden=!talk.onclick||page!==lines.length-1;
    step.textContent=page===lines.length-1?"看完了　›":"继续　›";
  }
  function advance(){
    if(dialog.hasAttribute("data-clear"))plain(false);
    else if(page+1===lines.length)close();
    else {page++;show();}
  }
  step.onclick=advance;exit.onclick=close;
  prev.onclick=()=>{if(page>0){page--;show();step.focus({preventScroll:true});}};
  clear.onclick=()=>plain(!dialog.hasAttribute("data-clear"));
  stage.onclick=advance;
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onclose=()=>{if(!dialog.open)close();};
  dialog.onkeydown=e=>{
    if(e.isComposing||e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
    if(e.key.toLowerCase()==="h")clear.click();
    else if(e.key==="ArrowRight")advance();
    else if(e.key==="ArrowLeft")prev.click();
    else return;
    e.preventDefault();
  };
  let timer:number|undefined;
  function fail(message:string){
    if(timer!==undefined)clearTimeout(timer);
    (root.querySelector("dialog[open]")??root).append(notice);
    notice.hidden=false;notice.textContent=message;
    timer=window.setTimeout(()=>{notice.hidden=true;},4000);
  }
  function play(item:Clipping,fromBook:boolean,ask?:()=>void){
    if(release||!item.art)return;
    try{release=hold();}catch{fail("现在放不了这一幕，稍后可以从手账再看。");return;}
    try{
      last=document.activeElement instanceof HTMLElement?document.activeElement:null;
      const style=prints[item.art];
      const art=print(item.art);
      dialog.toggleAttribute("data-panel","still" in style);
      if("still" in style){
        const wash=picture(style.still);
        wash.className="print-wash";art.prepend(wash);
        if(style.second)art.append(picture(style.second));
      }
      for(const img of art.querySelectorAll("img")){
        img.onerror=()=>{
          if(!release||!stage.contains(art))return;
          close();fail("这张画没能打开，手账上的字还在。");
        };
      }
      stage.replaceChildren(art);dialog.dataset.art=item.art;
      stamp.textContent=dayLabel(item.at)+"　"+style.stamp;
      exit.textContent=fromBook?"回手账":"回到观察";
      talk.textContent=item.art==="mystery"?"我来猜":"跟澪说";
      talk.insertAdjacentHTML("afterbegin",icon("speech"));
      talk.onclick=ask?()=>{close();ask();}:null;
      lines=albumLines(item.art,item);
      page=0;show();anchor();dialog.showModal();paceEntrance(dialog);
      step.focus({preventScroll:true});refresh();
    }catch{close();fail("没能打开这一幕，稍后可以从手账再看。");}
  }
  return {play,active:()=>!!release,close,destroy(){close();clearTimeout(timer);notice.remove();dialog.remove();}};
}

// A cold font decode or GPU paint can take longer than the entire slide.
// Follow the CSS path without spending it on frames that weren't presented.
function paceEntrance(surface: HTMLDialogElement) {
  const slides = surface.getAnimations().filter(a => a instanceof CSSTransition &&
    ["transform", "opacity"].includes(a.transitionProperty));
  if (!slides.length) return;
  // Don't take the clock away from CSS until the first frame arrives.
  // A suspended frame loop must not leave the controls off screen.
  requestAnimationFrame(start => {
    const travel = slides.filter(a => a.playState === "running").map(animation => {
      animation.pause();
      animation.currentTime = 0;
      return { animation, end: Number(animation.effect!.getComputedTiming().endTime) };
    });
    if (!travel.length) return;
    // Brief hitches should not eat the entrance. If rendering stalls for
    // several whole trips, finish the opening on resume.
    const deadline = start + 3 * Math.max(...travel.map(t => t.end));
    let elapsed = 0, last = start;
    function frame(now: number) {
      elapsed += Math.min(now - last, 1000 / 30);
      last = now;
      let moving = false;
      for (const { animation, end } of travel) {
        // Closing cancels the old transition. Its replacement belongs to CSS.
        if (animation.playState !== "paused") continue;
        if (elapsed >= end || now >= deadline) animation.finish();
        else { animation.currentTime = elapsed; moving = true; }
      }
      if (moving) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}
