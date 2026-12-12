import {observationCast} from "./observation-cast.ts";
import {setSceneStoryFocus} from "../life3d/story-focus.ts";
import {isLiveOutcome,sceneIdentity,type CurrentOutcome} from "./observation-cues.ts";
import type {ResolvedScene} from "./types.ts";
import {sceneDigest,loadSceneMedia} from "./scene-media.ts";
import type {LineDetail} from "./preview.ts";

type Presentation = {abort:AbortController;release:()=>void;dialog:HTMLDialogElement;restore:HTMLElement|null;stage?:{dispose():void}};
type ReadyScene={readonly scene:ResolvedScene;readonly current?:CurrentOutcome};

/** Three levels share one observation timeline. Daily movement/dialogue belongs to the existing
 * view. This host owns only short camera emphasis or one blocking (read-only) G1 performance. */
export function mountSceneExperience(scene:HTMLElement,acquireHold:()=>()=>void){
  let session:Presentation|undefined, timer:ReturnType<typeof setTimeout>|undefined, disposed=false;
  const shown=new Set<string>();
  let lastFocus=false;
  const scene3D=()=>scene.querySelector<HTMLElement>("#life-scene");
  const available=()=>{
    const figure=scene3D(), route=scene.closest<HTMLElement>("#player")?.dataset.page;
    return !disposed && !document.hidden && !scene.hidden && (!route||route==="observe") && !!figure &&
      !figure.hidden && !figure.hasAttribute("data-private") && !figure.hasAttribute("data-awaiting-private");
  };
  function unfocus(){
    if(timer!==undefined)clearTimeout(timer);timer=undefined;
    if(lastFocus)setSceneStoryFocus(scene,false);lastFocus=false;
  }
  function important(){
    if(session||!available())return false;
    if(timer!==undefined)clearTimeout(timer);
    if(!lastFocus)setSceneStoryFocus(scene,true);
    lastFocus=true;timer=setTimeout(unfocus,3600);return true;
  }
  function close(expected?:Presentation){
    if(!session || expected && session!==expected)return;
    const p=session;session=undefined;
    try{
      p.abort.abort();p.stage?.dispose();
      if(p.dialog.open)p.dialog.close();
      p.dialog.remove();
    }finally{
      try{p.release();}finally{
        scene.dispatchEvent(new CustomEvent("shoujo-observation-performance",{detail:false}));
        if(!document.hidden) {
          const target=p.restore?.isConnected && p.restore.getClientRects().length
            ? p.restore : scene.closest("#player")?.querySelector<HTMLElement>("#page-heading");
          target?.focus({preventScroll:true});
        }
      }
    }
  }
  function dismiss(){unfocus();close();}
  function reportFailure(message:string){
    const existing=scene.querySelector(".scene-failure");
    existing?.remove();
    const note=document.createElement("span");note.className="scene-failure";note.setAttribute("role","status");
    note.textContent=message;scene.append(note);setTimeout(()=>note.remove(),4500);
  }
  async function stage(get:()=>Promise<ReadyScene>,sample:boolean,detail?:LineDetail):Promise<boolean>{
    if(session||!available())return false;
    unfocus();
    const dialog=document.createElement("dialog");dialog.className="scene-performance";dialog.setAttribute("aria-label",sample?"独立剧情试演":"剧情演出");
    const host=document.createElement("div"), loading=document.createElement("div");
    loading.className="scene-load";loading.setAttribute("role","status");const title=document.createElement("small");title.textContent="少女计划　/　剧情";loading.append(title,"正在布置舞台…");
    const back=document.createElement("button");back.type="button";back.className="scene-return-observe";back.textContent="返回观察";back.setAttribute("aria-label","退出演出，返回观察");
    let release:()=>void;
    try{release=acquireHold();}
    catch{reportFailure("此刻不能开始演出，已回到观察。");return false;}
    const p=session={abort:new AbortController(),release,dialog,restore:document.activeElement instanceof HTMLElement?document.activeElement:null} as Presentation;
    let lease:Awaited<ReturnType<typeof loadSceneMedia>>|undefined;
    try{
      dialog.append(host,loading,back);scene.append(dialog);dialog.showModal();scene.dispatchEvent(new CustomEvent("shoujo-observation-performance",{detail:true}));back.focus({preventScroll:true});
      dialog.addEventListener("cancel",e=>{if(e.target===dialog){e.preventDefault();close(p);}},{signal:p.abort.signal});
      dialog.addEventListener("close",()=>{if(!dialog.open)close(p);},{signal:p.abort.signal});
      back.onclick=()=>close(p);
      const {scene:record,current}=await get();
      p.abort.signal.throwIfAborted();
      if(sample?record.mode!=="preview":!current||!isLiveOutcome(record,current,shown)){close(p);return false;}
      const makeCast=observationCast();if(!makeCast)throw Error("没有注册角色画面");
      const {mountResolvedStage}=await import("./preview.ts");
      p.abort.signal.throwIfAborted();
      const media=lease=await loadSceneMedia(record.resources,p.abort.signal);
      if(session!==p||p.abort.signal.aborted)return false;
      // Do not render a changed timeline or an event that is no longer observable during asynchronous reads.
      if(!available() || !sample && (!current||!isLiveOutcome(record,current,shown))){close(p);return false;}
      loading.remove();
      const mounted=mountResolvedStage(host,record,media.get,castHost=>makeCast(castHost,record,media.get,()=>{
          if(session!==p)return;
          const note=host.querySelector<HTMLElement>('[data-part="warning"]');
          if(note){note.textContent="人物画面暂不可用，可继续阅读或返回观察。";note.hidden=false;}
        }),()=>close(p),detail);
      p.stage={dispose(){try{mounted.dispose();}finally{media.dispose();}}};
      lease=undefined; // Resource ownership transferred to the mounted stage.
      if(!sample)shown.add(sceneIdentity(record));
      return true;
    }catch(error){
      if(!p.abort.signal.aborted && session===p){
        close(p);
        // Non-modal, transient diagnostic: a damaged asset must not leave time frozen.
        reportFailure("这段演出未能载入，已回到观察。");
        console.warn("G1 presentation unavailable",error instanceof Error?error.name:"error");
      }
      return false;
    }finally{lease?.dispose();}
  }
  /** For an explicit registered current outcome. No input inference or second settlement. */
  async function present(record:unknown,catalog:unknown,current:CurrentOutcome,detail?:LineDetail){
    const [{parseSceneCatalog},{resolveScene}]=await Promise.all([import("./catalog.ts"),import("./schema.ts")]);
    let approved:ResolvedScene;
    try{approved=await resolveScene(record,parseSceneCatalog(catalog),sceneDigest);}catch{return false;}
    if(!isLiveOutcome(approved,current,shown))return false;
    return stage(async()=>({scene:approved,current}),false,detail);
  }
  return {
    important,active:()=>!!session,dismiss,present,
    playSample:()=>stage(async()=>({scene:await (await import("./samples/after-school.ts")).afterSchoolSample()}),true),
    async playWorkTable(timelineId:string,factId:string,current:CurrentOutcome,sheet?:HTMLElement){
      if(!available()||!current(timelineId,[factId]))return false;
      try{
        const {scene:workTable,catalog,resultLine}=await (await import("./samples/after-school.ts")).afterSchoolLive(timelineId,factId);
        return await present(workTable,catalog,current,sheet?{line:resultLine,node:sheet}:undefined);
      }catch{reportFailure("这段演出未能载入，已回到观察。");return false;}
    },
    dispose(){if(disposed)return;disposed=true;dismiss();shown.clear();},
  };
}
