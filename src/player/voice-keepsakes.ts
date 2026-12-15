import type { Motif } from "../interaction/voice-scenes.ts";
import { motifNames } from "../interaction/voice-scenes.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { dateLabel, element, timeLabel } from "./reading-elements.ts";

// Local ink drawings, shown only for a completed page the artist chose to
// share. The model selects none of these SVG paths and cannot supply markup.
const strokes:Record<Motif,string>={
  cat:"M24 114 Q76 119 178 112 M38 98 C26 77 44 45 80 44 C119 21 165 42 169 78 C174 106 154 113 128 110 M49 61 L42 34 Q57 36 70 50 Q78 46 91 49 L115 34 L109 66 C125 91 95 105 78 104 C60 105 36 93 42 74 Q45 66 49 61 M51 58 L49 46 L60 54 M100 52 L108 44 L105 57 M56 77 q5 6 12 0 M87 76 q6 6 12 -2 M74 82 l6 0 -3 3 Z M77 85 q-5 6 -8 1 M77 85 q4 6 9 0 M47 81 l-20 -4 M47 86 l-17 3 M104 82 l19 -5 M103 86 l17 2 M69 50 l4 11 M77 50 l2 7 M87 50 l-1 9 M123 42 q12 4 16 13 M137 41 q14 5 16 13 M115 100 C155 107 161 77 140 80 C128 81 130 91 120 93 C99 94 73 95 83 106 Q93 114 124 110 M53 99 q-13 10 8 10 l13 -1 M61 104 l0 4 M67 105 l0 3 M120 22 h9 l-8 10 h10 M139 12 h12 l-10 13 h13",
  cup:"M26 95 Q12 101 45 112 Q99 128 164 111 Q198 98 158 92 M50 50 Q49 95 68 103 Q96 113 127 104 Q143 97 145 51 M49 53 C45 34 148 34 145 52 C144 67 48 67 49 53 M55 54 Q90 39 139 55 M144 60 Q180 43 170 74 Q162 93 138 92 M145 68 Q168 57 160 73 Q154 84 140 85 M63 74 Q66 92 76 96 M69 80 L73 89 M84 80 Q92 70 99 81 Q109 69 116 81 Q116 87 99 97 Q82 87 84 80 M80 33 C65 23 93 18 79 7 M102 37 Q94 31 105 24 Q115 16 102 11 M123 35 Q117 30 126 23 M18 118 l45 3 M136 121 l37 -4",
  moon:"M29 11 L26 115 L172 114 L174 12 L29 11 M36 19 L34 107 L165 107 L166 19 Z M41 73 L164 73 M91 20 L89 104 M95 20 L94 107 M16 116 L183 115 M21 123 L179 122 M140 28 C111 24 106 56 126 62 Q145 68 154 47 Q127 57 140 28 M43 92 l16 -14 17 14 M48 88 v17 M70 89 v15 M41 100 L88 100 M99 98 l10 -9 9 9 18 -18 24 17 M130 88 v17 M146 91 v14 M110 38 l-3 6 -6 1 6 2 2 6 2 -6 5 -2 -5 -1 Z M64 48 l1 11 M60 54 h10 M47 30 l2 4 M78 34 h4 M99 59 h3 M152 35 h2",
};
export function drawing(motif:Motif){
  const art=element("figure","voice-sketch");
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 200 134");svg.setAttribute("aria-hidden","true");
  const path=document.createElementNS(ns,"path");
  path.setAttribute("d",strokes[motif]);path.setAttribute("stroke","currentColor");path.setAttribute("stroke-width","1.8");
  path.setAttribute("stroke-linejoin","round");path.setAttribute("fill","none");path.setAttribute("stroke-linecap","round");
  const ghost=path.cloneNode() as SVGPathElement;ghost.setAttribute("opacity",".22");ghost.setAttribute("transform","translate(1.2 1) rotate(-0.7 80 80)");
  svg.append(ghost,path);art.append(svg,element("figcaption","",motifNames[motif]));
  return art;
}

type Turns=ReturnType<NonNullable<PlayerRuntime["game"]>["journal"]>["conversation"];
export function makeKeepsakes(log:HTMLDialogElement,world:PlayerRuntime,all:HTMLElement,focus:(id:string)=>void){
  const header=log.querySelector("header")!;
  const open=element("button","text-button shared-voice","两个人的事");
  const debug=element("button","text-button debug-voice","认知");
  const section=element("section","voice-pages");
  section.tabIndex=0;section.hidden=open.hidden=debug.hidden=true;
  const close=header.querySelector("button")!;
  header.insertBefore(open,close);header.insertBefore(debug,close);
  all.after(section);
  let mode:"log"|"shared"|"debug"="log";
  function switchTo(next:typeof mode){
    mode=next;all.hidden=mode!=="log";section.hidden=!all.hidden;
    open.textContent=mode==="shared"?"回到对话":"两个人的事";
    debug.textContent=mode==="debug"?"回到对话":"认知";
    open.setAttribute("aria-pressed",String(mode==="shared"));
    debug.setAttribute("aria-pressed",String(mode==="debug"));
    section.replaceChildren();
  }
  function render(turns:Turns){
    const shared=turns.filter(t=>t.scene);
    open.hidden=!shared.length;debug.hidden=!world.game?.diagnostics.enabled;
    if(mode==="log")return;
    if(mode==="debug"&&debug.hidden||mode==="shared"&&open.hidden){switchTo("log");return;}
    const last=section.scrollTop;
    section.replaceChildren();
    if(mode==="debug"){
      section.setAttribute("aria-label","本轮认知与依据");
      const dl=element("dl");
      for(const [key,value] of world.game!.voiceReading())dl.append(element("dt","",key),element("dd","",value));
      if(dl.childElementCount)section.append(dl);
      else section.append(element("p","muted","等她听见第一句。"));
    }else{
      section.setAttribute("aria-label","两个人的事");
      for(const t of shared.reverse()){
        const item=element("article","voice-keepsake");
        const time=t.reply?.at??t.at;
        const when=element("time","",dateLabel(new Date(time).toISOString().slice(0,10))+" · "+timeLabel(time));
        const link=element("button","text-button","看原话");
        link.onclick=()=>{switchTo("log");focus(t.id);};
        const inner=element("div");
        inner.append(when,element("h3","",t.scene),element("p","",t.result??t.input??""),link);
        item.append(inner);
        if(t.drawing)item.append(drawing(t.drawing));
        section.append(item);
      }
    }
    section.scrollTop=last;
  }
  for(const [button,target] of [[open,"shared"],[debug,"debug"]] as const)button.onclick=()=>{
    switchTo(mode===target?"log":target);
    if(world.game)render(world.game.journal().conversation);
    if(!section.hidden)section.focus({preventScroll:true});
  };
  const reset=()=>switchTo("log");
  log.addEventListener("close",reset);
  return {render,reset};
}
