import {frameRateMenu,qualityMenu,selectedFrameRate,selectedQuality,tracingMenu} from "./quality.ts";
import { openWalk } from "./walk/entry.ts";
import type { Observation } from "../observation/types.ts";
import type { MountObserver } from "../player/text-shell.ts";
import type { VisualReply } from "../interaction/voice-book.ts";
import { element, setText } from "../player/reading-pages.ts";
import { icon } from "../player/icons.ts";
import { companionAsset } from "./cast-actor.ts";
import { canInspect, type Framing } from "./camera.ts";
import { bindCameraInput } from "./camera-input.ts";
import type { CameraMode } from "./observation-camera.ts";
import { SCENE_STORY_FOCUS } from "./story-focus.ts";
import { shotFor } from "./catalog.ts";
import { createStage, type LifeStage } from "./stage.ts";
import {takeOpening} from "./opening-surface.ts";
import { ViewTime } from "./view-time.ts";

function lensButton(id:Framing,label:string,shape:string) {
  return `<button type="button" data-lens="${id}" aria-label="${label}" title="${label}" aria-pressed="${id==="life"}">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65"
      stroke-linecap="round" stroke-linejoin="round">${shape}</svg></button>`;
}

export const mountLife:MountObserver=(page,memory,setSceneAction,openExploration,reportScene)=>{
  page.setAttribute("data-3d","");
  const figure=element("figure","life-scene");figure.id="life-scene";
  figure.innerHTML=`
    <canvas id="life-canvas" aria-label="澪的生活画面"></canvas>
    <div class="scene-tools">
      <button type="button" id="scene-camera-toggle" aria-controls="scene-camera-panel" aria-expanded="false" aria-label="镜头与画面" title="镜头与画面">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5h4l1.5-2.3h7L17 7.5h4v12H3z"/><circle cx="12" cy="13" r="3.2"/></svg>
      </button>
      <div class="scene-camera-panel" id="scene-camera-panel" hidden>
        <div class="scene-lenses">
        <div class="camera-legend">镜头方式</div>
        <div class="camera-choices" role="group" aria-label="镜头方式">
          <button type="button" data-camera-mode="auto" aria-pressed="true">自动跟随</button>
          <button type="button" data-camera-mode="free" aria-pressed="false">自由观察</button>
          <button type="button" data-camera-mode="fixed" aria-pressed="false">固定机位</button>
        </div>
        <p id="scene-camera-hint">镜头跟随澪，在不同地点使用各自的取景。</p>
        <div class="camera-framings" role="group" aria-label="取景">
        ${lensButton("life","陪伴",'<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="11" r="2.4"/><path d="M8 17c.6-3.3 7.4-3.3 8 0"/>')}
        ${lensButton("close","近景",'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/><circle cx="12" cy="10" r="2.5"/><path d="M8 17c.8-3.5 7.2-3.5 8 0"/>')}
        ${lensButton("hands","手部",'<path d="M8 14V6a1.3 1.3 0 0 1 2.6 0v5-6.5a1.3 1.3 0 0 1 2.6 0V11 6a1.3 1.3 0 0 1 2.6 0v6-3.5a1.3 1.3 0 0 1 2.6 0V15c0 3.4-2.2 6-5.8 6-2.3 0-4-1-5.4-3.2l-3.3-5a1.4 1.4 0 0 1 2.2-1.7Z"/>')}
        <button type="button" id="scene-cast" aria-label="同场镜头" title="同场镜头" aria-pressed="false" hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8.5" cy="10" r="2.4"/><circle cx="16" cy="10.8" r="1.9"/><path d="M3.5 18c.4-5.5 9.4-5.5 9.8 0m.2-2.8c2.9-2 6.3-.3 6.8 2.8M3 7V4h4m10 0h4v3"/></svg></button>
      </div></div>
      <div class="scene-options">
        <select aria-label="画质"></select>
        <select aria-label="帧率"></select>
        <select aria-label="光追环境遮蔽"></select>
      </div><div class="scene-options">
        <button type="button" id="scene-walk" title="扮演澪，自由探索青庭町 · G">自由探索</button>
        <button type="button" id="scene-zoom" aria-label="全屏观察" title="全屏观察">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><path d="M4 9V4H9 M15 4h5v5 M4 15v5h5 M20 15v5h-5"/></svg></button></div></div>
    </div>
    <div class="scene-notice" role="status" hidden></div>
    <figcaption>
      <div class="scene-caption">
        <div class="scene-location">${icon("place")} <span></span></div>
        <strong id="scene-action"></strong>
      </div>
    </figcaption>`;
  let opening=takeOpening();
  if(opening){
    const slot=figure.querySelector("canvas")!;
    for(const attr of Array.from(slot.attributes))opening.canvas.setAttribute(attr.name,attr.value);
    slot.replaceWith(opening.canvas);
  }
  page.prepend(figure);
  const by=<T extends HTMLElement=HTMLElement>(s:string)=>figure.querySelector<T>(s)!;
  const canvas=by<HTMLCanvasElement>("canvas"), notice=by(".scene-notice"), quality=by<HTMLSelectElement>('select[aria-label="画质"]');
  const rateMenu=by<HTMLSelectElement>('select[aria-label="帧率"]');
  const walkButton=by<HTMLButtonElement>("#scene-walk");
  let visiting=false;
  walkButton.onclick=openExploration;
  const castButton=by<HTMLButtonElement>("#scene-cast");
  const panel=by("div.scene-camera-panel"), toggle=by<HTMLButtonElement>("#scene-camera-toggle");
  const framingTools=by(".camera-framings"), lensControls=by(".scene-lenses"), hint=by("#scene-camera-hint");
  const hands=by("[data-lens=hands]");
  const modeButtons=figure.querySelectorAll<HTMLButtonElement>("[data-camera-mode]");
  const hints={auto:"镜头跟随澪，在不同地点使用各自的取景。",
    free:"拖动旋转，Shift＋拖动或双指平移，滚轮或捏合缩放。键盘：方向键旋转，Shift＋方向键平移，＋ / − 缩放，Home 归位。",
    fixed:"镜头留在这里。想换位置，可以先用自由观察取景，再固定。"};
  let groupView:boolean|undefined, mode:CameraMode="auto",privateShot=false;
  let focusPeer:string|undefined;
  const lensButtons=figure.querySelectorAll<HTMLButtonElement>("[data-lens]");
  let active=false, request=0, loading=false, failed=false, destroyed=false;
  const frameTime=new ViewTime();
  let stage:LifeStage|undefined, last:Observation, requestedLens:Framing="life";
  const player=page.closest<HTMLElement>("#player");
  const mapPhoto=player?.querySelector<HTMLCanvasElement>("#map-photo");
  const reply=page.querySelector<HTMLElement>("#reply-preview");
  // Snap to a coarse grid so breathing never jiggles the text. Hold the
  // reading position while the player is scrolling or choosing an answer.
  function placeSpeech(x:number,y:number){
    if(!reply||reply.matches(":hover,:focus-within"))return;
    const left=reply.hasAttribute("data-left")?x>.43:x>.54;
    reply.toggleAttribute("data-left",left);
    reply.style.setProperty("--face-x",Math.round(x*32)*3.125+"%");
    reply.style.setProperty("--face-y",Math.round(y*20)*5+"%");
  }
  let watched:Promise<void>|undefined, presented=false, unavailable=false;
  const inputs=bindCameraInput(canvas,()=>!visiting&&active&&!failed?stage?.observerCamera:undefined);
  const listeners=new AbortController(), opts={signal:listeners.signal};
  function openPanel(open:boolean,restoreFocus=false){
    panel.hidden=!open;toggle.setAttribute("aria-expanded",String(open));
    if(restoreFocus)toggle.focus({preventScroll:true});
  }
  toggle.onclick=()=>openPanel(panel.hidden);
  document.addEventListener("pointerdown",e=>{
    if(!panel.hidden && e.target instanceof Node && !panel.parentElement!.contains(e.target))openPanel(false);
  },opts);
  panel.parentElement!.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!panel.hidden){e.preventDefault();e.stopPropagation();openPanel(false,true);}
  },opts);
  figure.addEventListener(SCENE_STORY_FOCUS,e=>{
    if((e as CustomEvent<unknown>).detail===false)stage?.storyFocus(false);
    else if((e as CustomEvent<unknown>).detail===true && active && !failed && !privateShot && !document.hidden)
      stage?.storyFocus(true);
  },opts);
  function message(text:string) {
    notice.hidden=!text;setText(notice,text);
  }
  function stop() {
    cancelAnimationFrame(request);request=0;frameTime.reset();stage?.clearReply();stage?.storyFocus(false);inputs.cancel();openPanel(false);
  }
  function failure(error:unknown,help="请检查游戏文件是否完整，然后重新载入场景。") {
    if(destroyed||failed)return;
    failed=true;
    // A walk may have borrowed this canvas. Return it before replacing the stage.
    listeners.abort();
    stop();setSceneAction(undefined);
    canvas.removeAttribute("data-life-ready");canvas.hidden=true;
    message("");
    reportScene(unavailable?"无法启动图形加速。请检查显卡驱动是否支持 WebGL 2。":help);
    if(error)console.error(error);
  }
  function render(timestamp:number){
    request=0;
    if(visiting || !active || document.hidden || failed || !stage)return;
    try {
      // Input can arrive after rAF's timestamp but before this callback.
      // Show the time actually played, without moving the scheduler's clock.
      const poseTimestamp=!last.paused&&frameTime.staleResume(timestamp)?performance.now():timestamp;
      if(stage.ready && stage.due(timestamp)) {
        const speaking=reply&&!reply.hidden&&reply.dataset.speaker==="mio"&&!reply.hasAttribute("data-silent");
        const shown=stage.frame(frameTime.seconds(poseTimestamp),speaking?placeSpeech:undefined);
        if(shown){
          // One local print per location request, never from a private shot,
          // another character, or an approach between rooms.
          if(mapPhoto?.dataset.request&&player?.dataset.page==="town"&&
            shown==="ordinary"&&!privateShot&&last.town?.id==="lead"&&!last.town.journey&&
            last.town.location===mapPhoto.dataset.request){
            const ctx=mapPhoto.getContext("2d");
            if(ctx){
              const w=Math.min(canvas.width,canvas.height*16/9),h=w*9/16;
              ctx.drawImage(canvas,(canvas.width-w)/2,(canvas.height-h)/2,w,h,0,0,480,270);
              mapPhoto.hidden=false;delete mapPhoto.dataset.request;
            }
          }
          canvas.toggleAttribute("data-life-ready",!privateShot);
          const line=shown==="bath-approach"?"走向浴室门口":shown==="room-approach"?"在房间里走过去":
            shown==="private"||privateShot?"浴室门关着":last.people[0].activity;
          setText(by("#scene-action"),line);
          setSceneAction(line);
          if(privateShot)figure.removeAttribute("data-awaiting-private");
          if(!notice.hidden)message("");
          frameTime.drawn(poseTimestamp);
          if(!presented){presented=true;reportScene(null);}
          if(last.paused&&!privateShot)stage.prepareWalk();
        }
      }
      request=requestAnimationFrame(render);
    }catch(e){failure(e);}
  }
  function frameChoice(){
    lensControls.hidden=privateShot;
    framingTools.hidden=mode!=="auto"||!!last?.station;
    setText(hint,mode==="auto"&&last?.station?"镜头留在这里，不随人离开。":
      mode==="auto"&&last?.town?.id!=="lead"?"跟随当前观察对象，地点变化时自动取景。":hints[mode]);
    const canMove=!privateShot && mode==="free";
    canvas.tabIndex=canMove?0:-1;canvas.toggleAttribute("data-free",canMove);
    if(canMove)canvas.setAttribute("aria-describedby","scene-camera-hint");else canvas.removeAttribute("aria-describedby");
    for(const b of modeButtons)b.setAttribute("aria-pressed",String(b.dataset.cameraMode===mode));
    if(!stage || !stage.playback.current)return;
    stage.observerCamera.setMode(mode);
    const shot=stage.playback.current;
    hands.hidden=last?.town?.id!=="lead"||!canInspect(shot.sequence);
    stage.lens.framing=shot.private || requestedLens==="hands" && !canInspect(shot.sequence) ? "life" : requestedLens;
    const present=!!last?.town?.present.some(p=>p.id==="lead"||companionAsset(p.id)) && !shot.private;
    castButton.hidden=!present;
    const action=last?.town?.action;
    const joint=action?.id==="compare-roles"&&action.partners.includes("rina")||
      action?.id==="shared-reading"&&action.partners.includes("shiori")||
      action?.id==="lunch-seat"&&action.partners.includes("chinatsu");
    const pair=focusPeer?[focusPeer]:action&&(joint||stage.sideBySide)?action.partners:false;
    stage.castView=present && mode==="auto" && (groupView??(last.station?true:pair));
    castButton.setAttribute("aria-pressed",String(!!stage.castView));
    for(const b of lensButtons)b.setAttribute("aria-pressed",String(!stage.castView && b.dataset.lens===stage.lens.framing));
  }
  function paint(replied:VisualReply=false) {
    if(!last?.town||visiting||failed)return;
    const shot=shotFor(last.town);
    if(privateShot!==shot.private){
      privateShot=shot.private;inputs.cancel();figure.toggleAttribute("data-private",privateShot);
      figure.toggleAttribute("data-awaiting-private",privateShot);lensControls.hidden=privateShot;
      if(privateShot){stage?.observerCamera.guard(true);stage?.clearReply();}
    }
    walkButton.disabled=!!last.presentationHeld||privateShot;
    walkButton.hidden=privateShot;
    if(!active||document.hidden)return;
    if(!stage){
      if(!loading) {
        loading=true;message("正在载入…");
        const creating=createStage(canvas,opening);opening=undefined;
        void creating.then(s=>{
          if(destroyed||failed){s.dispose();return;}
          stage=s;syncQuality();paint();
        },error=>{loading=false; if(!destroyed)failure(error);});
      }
      return;
    }
    try{
      const {time,rate,paused,weather}=last, town=last.town!;
      const pending=stage.update({time,rate,paused,weather,town,shot,...(town.id==="lead"&&!last.station?{memory}:{}),...(focusPeer?{showingSheetTo:focusPeer}:{}),
        presentationHeld:(last as Observation & {presentationHeld?:boolean}).presentationHeld===true},replied);
      if(!stage.ready){
        canvas.removeAttribute("data-life-ready");
        message("正在载入…");frameTime.reset();
        if(pending && watched!==pending){
          watched=pending;
          void pending.catch(error=>{if(!destroyed && watched===pending)failure(error);});
        }
      }
      frameChoice();
      const journey=town.journey;
      setText(by(".scene-location span"),journey ? journey.labels[journey.leg]+" → "+journey.labels[journey.leg+1] : last.place);
      if(!request){stage.wake();request=requestAnimationFrame(render);}
    }catch(e){failure(e);}
  }
  for(const b of modeButtons)b.onclick=()=>{
    if(privateShot)return;
    mode=b.dataset.cameraMode as CameraMode;inputs.cancel();frameChoice();stage?.wake(true);
    openPanel(false,mode!=="free");if(mode==="free")canvas.focus({preventScroll:true});
  };
  castButton.onclick=()=>{groupView=!stage?.castView;frameChoice();stage?.wake(true);};
  for(const b of lensButtons)b.onclick=()=>{groupView=false;requestedLens=b.dataset.lens as Framing;frameChoice();stage?.wake(true);};
  frameRateMenu(rateMenu);
  const syncTrace=tracingMenu(by<HTMLSelectElement>('select[aria-label="光追环境遮蔽"]'),canvas,listeners.signal);
  qualityMenu(quality,level=>stage?.quality(level));
  function syncQuality(){
    syncTrace();
    const level=selectedQuality();
    quality.value=level;rateMenu.value=selectedFrameRate();stage?.quality(level);
  }
  const zoom=by<HTMLButtonElement>("#scene-zoom");zoom.hidden=!document.fullscreenEnabled;
  zoom.onclick=()=>{
    const game=page.closest<HTMLElement>("#player")??document.documentElement;
    const change=document.fullscreenElement?document.exitFullscreen():game.requestFullscreen();
    void change.catch(()=>{zoom.title="当前窗口暂时不能切换全屏";});openPanel(false);
  };
  document.addEventListener("fullscreenchange",()=>{
    zoom.title=document.fullscreenElement?"退出全屏":"全屏观察";zoom.setAttribute("aria-label",zoom.title);
  },opts);
  canvas.addEventListener("webglcontextcreationerror",()=>{unavailable=true;},opts);
  canvas.addEventListener("webglcontextlost",()=>failure(null,"画面中断了。重新载入后可以从这里继续。"),opts);
  const tools=by(".scene-tools");
  page.closest("#player")?.querySelector(".wind-tools")?.prepend(tools);
  return {
    async explore(view){
      if(visiting||failed||privateShot||!view.town)return;
      const focus=panel.contains(document.activeElement);
      const origin=view.town.id==="lead"&&stage?.ready&&last.town?.id==="lead"
        ? stage.walkOrigin : view.town.location??undefined;
      visiting=true;stop();
      let shared:ReturnType<LifeStage["walkAssets"]>;
      try{
        shared=stage?.walkAssets();
        await openWalk(false,origin,view,listeners.signal,shared);
      }finally{
        shared?.visit?.dispose();
        visiting=false;
        if(!destroyed&&!failed)syncQuality();
        if(focus&&!destroyed&&!failed)toggle.focus({preventScroll:true});
      }
    },
    update(view,show,replied,peer){
      if(last&&(last.town?.id!==view.town?.id||last.station!==view.station)){
        canvas.removeAttribute("data-life-ready");
        groupView=undefined;requestedLens="life";setSceneAction(undefined);
      }
      canvas.setAttribute("aria-label",view.station?view.place+"的现场":view.people[0].name+"的生活画面");
      if(show&&request&&last?.paused&&!view.paused){
        frameTime.resume(performance.now());
        stage?.wake();
      }
      last=view;active=show;focusPeer=peer;
      if(failed)return;
      // Settings may open before createStage resolves. Mark the observer
      // inactive too, so its completion cannot start a draw behind the sheet.
      // Other sheets (notably the map photo) keep their first-frame path.
      if(show&&view.presentationHeld&&(stage?.ready||player?.dataset.page==="settings")&&
        player?.querySelector("#scene-sheet[open],#panel[open]")){
        active=false;
        cancelAnimationFrame(request);request=0;frameTime.reset();inputs.cancel();openPanel(false);return;
      }
      if(show)paint(replied);else{stop();setSceneAction(undefined);}
    },
    reset(){if(failed)return;stop();setSceneAction(undefined);groupView=undefined;focusPeer=undefined;mode="auto";requestedLens="life";stage?.reset();frameChoice();},
    destroy(){stop();setSceneAction(undefined);destroyed=true;listeners.abort();inputs.dispose();opening?.dispose();stage?.dispose();tools.remove();figure.remove();},
  };
};
