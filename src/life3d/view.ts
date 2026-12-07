import type { Observation } from "../observation/types.ts";
import type { MountObserver } from "../player/text-shell.ts";
import { element, setText } from "../player/reading-pages.ts";
import { icon } from "../player/icons.ts";
import { companionAsset } from "./cast-actor.ts";
import { canInspect, type Framing } from "./camera.ts";
import { shotFor } from "./catalog.ts";
import { createStage, type LifeStage } from "./stage.ts";

function lensButton(id:Framing,label:string,shape:string) {
  return `<button type="button" data-lens="${id}" aria-label="${label}" title="${label}" aria-pressed="${id==="life"}">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65"
      stroke-linecap="round" stroke-linejoin="round">${shape}</svg></button>`;
}

export const mountLife:MountObserver=(page,heading,memory)=>{
  const modes=element("div","life-modes");
  modes.setAttribute("role","group");modes.setAttribute("aria-label","观察方式");
  modes.innerHTML=`<button type="button" data-mode="3d">场景</button><button type="button" data-mode="text">文字</button>`;
  heading.append(modes);
  const figure=element("figure","life-scene");figure.id="life-scene";
  figure.innerHTML=`
    <canvas id="life-canvas" aria-label="澪的生活画面"></canvas>
    <div class="scene-tools">
      <div class="scene-lenses" role="group" aria-label="镜头">
        ${lensButton("life","陪伴",'<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="11" r="2.4"/><path d="M8 17c.6-3.3 7.4-3.3 8 0"/>')}
        ${lensButton("close","近景",'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/><circle cx="12" cy="10" r="2.5"/><path d="M8 17c.8-3.5 7.2-3.5 8 0"/>')}
        ${lensButton("hands","手部",'<path d="M8 14V6a1.3 1.3 0 0 1 2.6 0v5-6.5a1.3 1.3 0 0 1 2.6 0V11 6a1.3 1.3 0 0 1 2.6 0v6-3.5a1.3 1.3 0 0 1 2.6 0V15c0 3.4-2.2 6-5.8 6-2.3 0-4-1-5.4-3.2l-3.3-5a1.4 1.4 0 0 1 2.2-1.7Z"/>')}
        <button type="button" id="scene-cast" aria-label="同场镜头" title="同场镜头" aria-pressed="false" hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8.5" cy="10" r="2.4"/><circle cx="16" cy="10.8" r="1.9"/><path d="M3.5 18c.4-5.5 9.4-5.5 9.8 0m.2-2.8c2.9-2 6.3-.3 6.8 2.8M3 7V4h4m10 0h4v3"/></svg></button>
      </div>
      <div class="scene-options">
        <select aria-label="画质"><option value="high">高清</option><option value="low">流畅</option></select>
        <button type="button" id="scene-zoom" aria-label="全屏观察" title="全屏观察">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M4 9V4H9 M15 4h5v5 M4 15v5h5 M20 15v5h-5"/></svg></button></div>
    </div>
    <div class="scene-notice" role="status" hidden><p></p>
      <button type="button" class="ui-button" hidden>切到文字</button></div>
    <figcaption>
      <div class="scene-caption">
        <div class="scene-location">${icon("place")} <span></span></div>
        <strong id="scene-action"></strong>
      </div>
    </figcaption>`;
  page.prepend(figure);
  const by=<T extends HTMLElement=HTMLElement>(s:string)=>figure.querySelector<T>(s)!;
  const canvas=by<HTMLCanvasElement>("canvas"), notice=by(".scene-notice"), quality=by<HTMLSelectElement>("select");
  const castButton=by<HTMLButtonElement>("#scene-cast");
  let groupView=false;
  const lensButtons=figure.querySelectorAll<HTMLButtonElement>("[data-lens]");
  let is3d=true, active=false, request=0, prev=0, loading=false, failed=false, destroyed=false;
  let stage:LifeStage|undefined, last:Observation, requestedLens:Framing="life";
  let watched:Promise<void>|undefined, retryable=false;
  function message(text:string) {
    notice.hidden=!text;setText(by(".scene-notice p"),text);by(".scene-notice button").hidden=!failed;
  }
  function stop() {
    cancelAnimationFrame(request);request=0;prev=0;stage?.clearReply();
  }
  function failure(error:unknown, help="场景暂时无法显示，可以切到文字继续。", retry=false) {
    stop();failed=true;retryable=retry;
    message(help);
    if(error)console.error(error);
  }
  function render(timestamp:number){
    request=0;
    if(!active || !is3d || document.hidden || failed || !stage)return;
    try {
      if(stage.ready && stage.due(timestamp)) {
        stage.frame(prev ? Math.min(.1,(timestamp-prev)/1000) : 0);
        if(!notice.hidden)message("");
        prev=timestamp;
      }
      request=requestAnimationFrame(render);
    }catch(e){failure(e);}
  }
  function frameChoice(){
    if(!stage)return;
    const shot=stage.playback.current;
    by(".scene-lenses").hidden=shot.private;
    by("[data-lens=hands]").hidden=!canInspect(shot.sequence);
    stage.lens.framing=shot.private || requestedLens==="hands" && !canInspect(shot.sequence) ? "life" : requestedLens;
    const present=!!last?.town?.present.some(p=>companionAsset(p.id)) && !shot.private;
    castButton.hidden=!present;
    stage.castView=present && groupView;
    castButton.setAttribute("aria-pressed",String(stage.castView));
    for(const b of lensButtons)b.setAttribute("aria-pressed",String(!stage.castView && b.dataset.lens===stage.lens.framing));
  }
  function paint(replied=false) {
    if(!active||!is3d||document.hidden||failed||!last)return;
    if(!stage){
      if(!loading) {
        loading=true;message("正在载入…");
        if(location.protocol==="file:"&&!document.getElementById("life3d:places.json")){
          failure(null,"请打开试玩包里的「打开3D.html」，也可以切到文字继续。");return;
        }
        void createStage(canvas,last.town && shotFor(last.town).place).then(s=>{
          if(destroyed){s.dispose();return;}
          stage=s;s.quality(quality.value==="high");paint();
        },error=>{loading=false; if(!destroyed)failure(error,undefined,true);});
      }
      return;
    }
    try{
      const {time,rate,paused,weather}=last, town=last.town!, shot=shotFor(town);
      const pending=stage.update({time,rate,paused,weather,town,shot,memory},replied);
      if(!stage.ready){
        message("正在载入…");prev=0;
        if(pending && watched!==pending){
          watched=pending;
          void pending.catch(error=>{if(!destroyed && watched===pending)failure(error,undefined,true);});
        }
      }
      frameChoice();
      const journey=town.journey;
      setText(by(".scene-location span"),journey ? journey.labels[journey.leg]+" → "+journey.labels[journey.leg+1] : last.place);
      // The observation names the actual activity, not an approximate animation.
      setText(by("#scene-action"),shot.private ? "浴室门关着" : last.people[0].activity);
      if(!request)request=requestAnimationFrame(render);
    }catch(e){failure(e);}
  }
  function select(three:boolean){
    is3d=three;
    for(const b of modes.querySelectorAll("button"))b.setAttribute("aria-pressed",String((b.dataset.mode==="3d")===is3d));
    page.toggleAttribute("data-3d",is3d);figure.hidden=!is3d;
    page.querySelector<HTMLElement>("#text-view")!.hidden=is3d;
    if(is3d){
      page.scrollTop=0;
      if(failed && retryable){failed=false;retryable=false;watched=undefined;}
      paint();
    }else stop();
  }
  for(const b of modes.querySelectorAll("button"))b.onclick=()=>select(b.dataset.mode==="3d");
  castButton.onclick=()=>{groupView=!groupView;frameChoice();};
  for(const b of lensButtons)b.onclick=()=>{groupView=false;requestedLens=b.dataset.lens as Framing;frameChoice();};
  quality.onchange=()=>stage?.quality(quality.value==="high");
  const zoom=by<HTMLButtonElement>("#scene-zoom");zoom.hidden=!document.fullscreenEnabled;
  zoom.onclick=()=>{if(document.fullscreenElement)void document.exitFullscreen();else void page.requestFullscreen();};
  page.onfullscreenchange=()=>{
    zoom.title=document.fullscreenElement?"退出全屏":"全屏观察";zoom.setAttribute("aria-label",zoom.title);
  };
  canvas.addEventListener("webglcontextlost",()=>failure(null,"画面已中断，可以切到文字继续，或刷新后重试。"));
  by(".scene-notice button").onclick=()=>{
    if(document.fullscreenElement)void document.exitFullscreen();
    select(false);
  };
  select(true);
  return {
    update(view,show,replied){
      last=view;active=show;modes.hidden=!show;
      if(show)paint(replied);else stop();
    },
    reset(){stop();groupView=false;stage?.reset();},
    destroy(){stop();destroyed=true;stage?.dispose();modes.remove();figure.remove();},
  };
};
