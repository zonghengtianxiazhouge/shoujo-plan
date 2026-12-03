import type { Observation } from "../observation/types.ts";
import type { MountObserver } from "../player/text-shell.ts";
import { element, setText, timeLabel } from "../player/reading-pages.ts";
import { icon } from "../player/icons.ts";
import { canInspect, type Framing } from "./camera.ts";
import { shotFor } from "./catalog.ts";
import { createStage, type LifeStage } from "./stage.ts";

export const mountLife:MountObserver=(page,heading,memory)=>{
  const modes=element("div","life-modes");
  modes.setAttribute("role","group");modes.setAttribute("aria-label","观察方式");
  modes.innerHTML=`<button type="button" data-mode="3d">3D</button><button type="button" data-mode="text">文字</button>`;
  heading.append(modes);
  const figure=element("figure","life-scene");figure.id="life-scene";
  figure.innerHTML=`
    <canvas id="life-canvas" aria-label="朝仓澪的实时生活画面"></canvas>
    <div class="scene-tools">
      <div class="scene-lenses" role="group" aria-label="镜头">
        <button type="button" data-lens="life" aria-pressed="true">陪伴</button>
        <button type="button" data-lens="close" aria-pressed="false">近景</button>
        <button type="button" data-lens="hands" aria-pressed="false">手部</button>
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
        <div class="scene-location">${icon("place")} <span></span><time></time></div>
        <strong id="scene-action"></strong><small id="scene-detail"></small>
        <progress aria-label="步行进度" max="1" hidden></progress>
      </div>
      <details class="scene-cast"><summary>${icon("people")}<span></span></summary><ul></ul></details>
    </figcaption>`;
  page.prepend(figure);
  const by=<T extends HTMLElement=HTMLElement>(s:string)=>figure.querySelector<T>(s)!;
  const canvas=by<HTMLCanvasElement>("canvas"), notice=by(".scene-notice"), quality=by<HTMLSelectElement>("select");
  const lensButtons=figure.querySelectorAll<HTMLButtonElement>("[data-lens]");
  let is3d=true, active=false, request=0, prev=0, loading=false, failed=false, destroyed=false;
  let stage:LifeStage|undefined, last:Observation, castKey="",requestedLens:Framing="life";
  function message(text:string) {
    notice.hidden=!text;setText(by(".scene-notice p"),text);by(".scene-notice button").hidden=!failed;
  }
  function stop() {
    cancelAnimationFrame(request);request=0;prev=0;
  }
  function failure(error:unknown) {
    stop();failed=true;
    message("画面已停下。"+(error instanceof Error?error.message:String(error)));
    console.error(error);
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
    for(const b of lensButtons)b.setAttribute("aria-pressed",String(b.dataset.lens===stage.lens.framing));
  }
  function paint(replied=false) {
    if(!active||!is3d||document.hidden||failed||!last)return;
    if(!stage){
      if(!loading) {
        loading=true;message("正在载入澪和小镇…");
        if(location.protocol==="file:"&&!document.getElementById("life3d:places.json")){
          failure(new Error("请双击试玩包里的「打开3D.html」或「启动3D.cmd」。"));return;
        }
        void createStage(canvas).then(s=>{
          if(destroyed){s.dispose();return;}
          stage=s;s.quality(quality.value==="high");paint();
        },failure);
      }
      return;
    }
    try{
      const {time,rate,paused,weather}=last, town=last.town!, shot=shotFor(town);
      const pending=stage.update({time,rate,paused,weather,town,shot,memory},replied);
      if(!stage.ready){
        message("正在前往"+last.place+"…");prev=0;
        void pending?.catch(failure);
      }
      frameChoice();
      const journey=town.journey;
      setText(by(".scene-location span"),journey ? journey.labels[journey.leg]+" → "+journey.labels[journey.leg+1] : last.place);
      setText(by("time"),timeLabel(last.time)+(last.weather==="rain"?" · 阵雨":""));
      setText(by("#scene-action"),journey ? "步行去"+journey.labels.at(-1) : last.people[0].activity);
      const progress=by<HTMLProgressElement>("progress");
      progress.hidden=!journey;if(journey)progress.value=journey.progress;
      const ending=page.querySelector<HTMLElement>("#life-ending")!;
      setText(by("#scene-detail"),ending.textContent || (shot.private?"浴室门关着":shot.generic??(shot.layered?"喝水仅文字显示":"")));
      const cast=by<HTMLDetailsElement>(".scene-cast");
      cast.hidden=!town.present.length || shot.private;
      const key=JSON.stringify([town.present,town.action?.partners]);
      if(key!==castKey){
        castKey=key;cast.open=false;
        setText(by(".scene-cast span"),"同场 "+town.present.length+" · 占位");
        const list=by(".scene-cast ul");
        list.replaceChildren(...town.present.map((p,i)=>{
          const row=element("li");
          row.append(element("b","",p.name),element("span","",last.people[i+1]!.activity));
          if(town.action?.partners.includes(p.id))row.classList.add("in-dialogue");
          return row;
        }));
      }
      if(!request)request=requestAnimationFrame(render);
    }catch(e){failure(e);}
  }
  function select(three:boolean){
    is3d=three;
    for(const b of modes.querySelectorAll("button"))b.setAttribute("aria-pressed",String((b.dataset.mode==="3d")===is3d));
    page.toggleAttribute("data-3d",is3d);figure.hidden=!is3d;
    page.querySelector<HTMLElement>("#text-view")!.hidden=is3d;
    if(is3d){page.scrollTop=0;paint();}else stop();
  }
  for(const b of modes.querySelectorAll("button"))b.onclick=()=>select(b.dataset.mode==="3d");
  for(const b of lensButtons)b.onclick=()=>{requestedLens=b.dataset.lens as Framing;frameChoice();};
  quality.onchange=()=>stage?.quality(quality.value==="high");
  const zoom=by<HTMLButtonElement>("#scene-zoom");zoom.hidden=!document.fullscreenEnabled;
  zoom.onclick=()=>{if(document.fullscreenElement)void document.exitFullscreen();else void figure.requestFullscreen();};
  figure.onfullscreenchange=()=>{
    zoom.title=document.fullscreenElement?"退出全屏":"全屏观察";zoom.setAttribute("aria-label",zoom.title);
  };
  canvas.addEventListener("webglcontextlost",()=>failure(new Error("浏览器已释放显卡资源。刷新可重新加载。")));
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
    reset(){stop();stage?.reset();},
    destroy(){stop();destroyed=true;stage?.dispose();modes.remove();figure.remove();},
  };
};
