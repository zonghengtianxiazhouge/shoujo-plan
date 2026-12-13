import { gameAssetURL } from "../adapters/game-assets.ts";
import { mioPart, rinaPart } from "../content/town/moments.ts";
import { albumMedia } from "../presentation/album-media.ts";
import { icon } from "./icons.ts";
import { dayLabel, element } from "./reading-elements.ts";
import type { Clipping, Illustration } from "./scrapbook.ts";

const urls=new Map<string,string>();
function picture(key:keyof typeof albumMedia){
  const name=albumMedia[key];
  if(!urls.has(name)){
    const bytes=document.getElementById("content:"+name)?.textContent;
    urls.set(name,bytes?"data:image/png;base64,"+bytes:gameAssetURL(name));
  }
  const img=element("img","print-"+key);
  img.alt="";img.draggable=false;img.src=urls.get(name)!;
  return img;
}

export const playLabel=(art:Illustration)=>art==="in-class"?"看小剧场":"看放学后";
export function print(art:Illustration){
  const frame=element("span","album-print");
  frame.dataset.art=art;
  if(art==="after-school")frame.append(picture("classroom"),picture("pair"));
  else frame.append(picture("pause"));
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
  const notice=element("p","album-notice");
  notice.setAttribute("role","status");notice.hidden=true;
  clear.innerHTML=icon("observe");clear.title="隐藏文字（H）";clear.setAttribute("aria-label","隐藏文字");
  for(const b of [step,prev,exit,clear])b.type="button";
  bar.append(stamp,clear,exit);
  line.setAttribute("aria-live","polite");
  caption.append(voice,line,prev,step);
  dialog.append(stage,bar,caption);
  root.append(dialog);
  let page=0,lines:string[]=[],spoken=false;
  function close(){
    if(!release)return;
    const done=release;release=undefined;
    try{
      if(dialog.open)dialog.close();
      stage.replaceChildren();line.textContent="";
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
    voice.textContent=spoken&&page===1?"澪　·　当时的回话":"旁白";
    line.textContent=lines[page]!;
    line.scrollTop=0;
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
  function play(item:Clipping,fromBook:boolean){
    if(release||!item.art)return;
    try{release=hold();}catch{fail("现在放不了这一幕，稍后可以从手账再看。");return;}
    try{
      last=document.activeElement instanceof HTMLElement?document.activeElement:null;
      const comic=item.art==="in-class";
      const art=print(item.art);
      if(comic){
        const wash=picture("pause");
        wash.className="print-wash";art.prepend(wash);
        art.append(picture("relief"));
      }
      for(const img of art.querySelectorAll("img")){
        img.onerror=()=>{
          if(!stage.contains(art))return;
          close();fail("这张画没能打开，手账上的字还在。");
        };
      }
      stage.replaceChildren(art);dialog.dataset.art=item.art;
      stamp.textContent=dayLabel(item.at)+(comic?"　课上":"　放学后");
      exit.textContent=fromBook?"回手账":"回到观察";
      lines=comic?[item.line,"「"+rinaPart+"」在莉奈那一栏。澪只要看自己那一栏就好。"]:
        ["放学后，澪和莉奈留在教室核对分工。","澪写下「"+mioPart+"」。莉奈那一栏也有了字：「"+rinaPart+"」。"];
      const quote=item.conversations.find(t=>t.reply.length<=62&&
        (comic?/图表不用我画|不用我画图表|只看自己那一栏/.test(t.reply):t.reply.includes(rinaPart)));
      spoken=!!quote;
      if(quote)lines[1]=quote.reply;
      page=0;show();dialog.showModal();step.focus({preventScroll:true});refresh();
    }catch{close();fail("没能打开这一幕，稍后可以从手账再看。");}
  }
  return {play,active:()=>!!release,close,destroy(){close();clearTimeout(timer);notice.remove();dialog.remove();}};
}
