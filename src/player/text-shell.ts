import { windNarrator } from "./wind-narrator.ts";
import { desktopBridge, desktopDocument } from "../adapters/desktop-client.ts";
import type { PlayerRuntime } from "./runtime.ts";
import type { Observation } from "../observation/types.ts";
import { quickTalk,explainPace } from "./school-life.ts";
import { windFrame } from "./wind-frame.ts";
import { mapOverview } from "./atlas-image.ts";
import { icon } from "./icons.ts";
import { createPageHost } from "./page-host.ts";
import { createBookmarks } from "./folio-bookmarks.ts";
import { paceEntrance } from "./navigation-gesture.ts";
import { leafGlyph, presetRates, sceneFrame, sceneRoutes, type SceneRoute as Route } from "./scene-frame.ts";
import { paperDetail } from "./episode-paper.ts";
import { createAlbum,playLabel } from "./album.ts";
import { createScrapbook } from "./scrapbook-page.ts";
import type { Clipping } from "./scrapbook.ts";
import { shotFor } from "../life3d/catalog.ts";
import type { mountSceneExperience } from "../presentation/scene-experience.ts";
import type { ObservationCue } from "./observation-live-cue.ts";
export type MountExperience = typeof mountSceneExperience;
import type { ModelFields } from "../adapters/model-profile.ts";
import { createSettingsPage } from "./player-settings.ts";
import { createReadingPages, setText } from "./reading-pages.ts";
import { dayLabel } from "./reading-elements.ts";
import { sceneConversation } from "./conversation-page.ts";
import type { VisualReply } from "../interaction/voice-book.ts";
import { createPowerPanel } from "./power-panel.ts";
import { watchControl } from "./watch-control.ts";
import { createDiscoveryView } from "./discovery-view.ts";

export type MountObserver = (page:HTMLElement, memory:PlayerRuntime["playbackMemory"],
  setSceneAction:(label:string|undefined)=>void,openExploration:()=>void, reportScene:(error:string|null)=>void) => {
  explore(view:Observation):Promise<void>;
  update(view:Observation, active:boolean, replied:VisualReply,peer?:string):void;
  reset():void;
  destroy():void;
};

/** One presentation for the existing formal runtime. Navigation never creates a session or advances time. */
export function startTownPlayer(world:PlayerRuntime, mountObserver:MountObserver, fresh=false, mountExperience?:MountExperience,prologue?:readonly string[],initial?:ModelFields) {
  document.documentElement.setAttribute("data-text-shell","");
  const root=document.querySelector<HTMLElement>("#player")!;root.className="text-shell scene-first";
  const wind=!!mountExperience;
  root.toggleAttribute("data-wind",wind);
  root.innerHTML=sceneFrame(wind);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>("#"+id)!;
  const sheet=el<HTMLDialogElement>("scene-sheet"),composer=el("scene-composer");
  const menu=root.querySelector<HTMLDialogElement>("#folio-menu"),toggle=el(wind?"wind-time":"folio-toggle");
  const skyline=wind?windFrame(root,()=>navigate("settings",true,"general")):undefined;
  let releaseReading:(()=>void)|undefined;
  const foot=el("leaf-foot"),slot=foot.querySelector(".foot-start")!;
  const footClock=foot.querySelector<HTMLElement>(".foot-end")!;
  const talkToggle=el<HTMLButtonElement>("scene-talk-toggle"), hudToggle=el<HTMLButtonElement>("scene-hud-toggle");
  let view=world.observe(),active:Route="observe",chatOpen=false,hudHidden=false;
  let closing:AbortController|undefined;
  let sheetFocus:HTMLElement|null=null, offeredCue:ObservationCue|undefined;
  let shownCue:string|undefined;
  const album=createAlbum(root,()=>world.ended?()=>{}:world.acquirePresentationHold("story"),refresh);
  const hasDraft=()=>!!el<HTMLTextAreaElement>("words").value.trim();
  const scrapbook=createScrapbook(world,item=>play(item,true),askAbout,hasDraft,day=>{
    if(discovery.allows("archive")&&reading.selectArchiveDay(day))navigate("archive",true);
  },wind);
  const reading=createReadingPages(world,()=>view,route=>navigate(route as Route,true),()=>{
    navigate("settings",true,"saves");settings.previewLoad();el<HTMLInputElement>("load-file").click();
  },askAbout,wind);
  const conversation=sceneConversation(world,reading.pages.find(p=>p.id==="observe")!.node,composer,refresh,()=>narration?.confirm(),target=>{
    navigate("settings",true,"models");
    settings.focusVoice(target);
  });
  const settings=createSettingsPage(world,()=>view,kind=>{
    if(kind==="load"){
      settings.sound?.reset();
      narration?.reset();
      releaseReading=undefined; // load() invalidates every hold on the previous world.
      if(wind)sheetFocus=el("page-heading"); // Space resumes the loaded scene, not the file picker.
      shownCue=undefined;experience?.dismiss();observer.reset();album.close();
      showComposer(false);reading.reset();conversation.reset();power.reset();scrapbook.reset();
    }refresh();
  },wind,initial);
  const power=createPowerPanel(world,refresh,()=>{
    navigate("scrapbook",true);
    if(active==="scrapbook")scrapbook.showGifts();
  },()=>navigate("observe",true),wind,action=>{
    if(action==="settings"){navigate("settings",true,"models");settings.focusWish();return;}
    return settings.shareWish();
  });root.append(power.node);
  const pageMap=new Map([...reading.pages,{id:"scrapbook",node:scrapbook.node},{id:"settings",node:settings.node}].map(p=>[p.id,p.node]));
  const scene=pageMap.get("observe")!;
  el("scene-stage").append(scene);
  const sheets=["town","diary","scrapbook","archive","settings"].map(id=>({id,node:pageMap.get(id)!}));
  el("page-host").append(...sheets.map(p=>p.node));
  const narration=wind&&prologue?windNarrator(root,world,prologue,()=>navigate("settings",true,"models")):undefined;
  let drawnAction:string|undefined;
  const compass=root.querySelector<HTMLButtonElement>("#explore-town");
  let exploring=false;
  if(compass)compass.onclick=explore;
  async function explore(){
    if(world.opening||recovering||!compass||compass.hidden||compass.disabled||exploring||closing||active!=="observe"||
      hudHidden||chatOpen||experience?.active()||album.active()||root.querySelector("dialog[open]"))return;
    const release=world.holdExploration();
    if(!release)return;
    exploring=true;settings.sound?.reset();
    try{
      // holdExploration settles the fraction since the last UI pulse. A door
      // may have closed during that fraction, including at high time rates.
      const current=world.observe();
      if(current.town&&!shotFor(current.town).private)await observer.explore(current);
    }finally{
      exploring=false;release();refresh();
    }
  }
  function moveTo(id:string){
    if(world.watch?.sight.target===id)return;
    world.follow(id);observer.reset();drawnAction=undefined;
    refresh();
  }
  const watching=watchControl(root,world,id=>{showComposer(false);moveTo(id);});
  if(skyline){
    const tools=document.createElement("div");tools.className="wind-tools";
    tools.append(el("scene-bottom-left"),el("watch-target"),hudToggle);
    root.append(tools);
  }
  const experience=mountExperience?.(scene,()=>world.acquirePresentationHold("story"));
  // A failed renderer must neither count as witnessing the town nor let time
  // run behind a blank screen. Retry replaces only the view, not the session.
  const recovery=document.createElement("dialog");
  recovery.id="scene-recovery";recovery.setAttribute("aria-labelledby","scene-error");
  recovery.setAttribute("aria-describedby","scene-help");
  recovery.innerHTML=`<h2 id="scene-error">场景暂时无法显示</h2><p id="scene-help" role="status"></p>
    <div><button type="button" id="scene-retry" autofocus>重新载入</button>
    <button type="button" id="scene-saves">存读档</button>
    <button type="button" id="scene-exit">退出游戏</button></div>`;
  root.append(recovery);
  const retry=el<HTMLButtonElement>("scene-retry"),saves=el<HTMLButtonElement>("scene-saves");
  let recovering=false;
  function reportScene(error:string|null){
    // The first scene submission can still be followed by character uploads
    // and initial UI actions. Give them priority over speculative decoding.
    if(wind&&!error)window.setTimeout(()=>window.requestIdleCallback?.(prepareMap),750);
    if(!error&&!recovering)return;
    recovering=!!error;
    if(error){
      world.dropObservationWitness();experience?.dismiss();
      setText(el("scene-help"),error);retry.disabled=false;saves.hidden=world.opening;
      if(recovery.open)retry.focus();
    }else recovery.close();
    queueMicrotask(refresh);
  }
  const mount=()=>mountObserver(scene,world.playbackMemory,label=>{
    if(drawnAction===label)return;
    drawnAction=label;updateHudAction();
  },explore,reportScene);
  let observer=mount();
  recovery.oncancel=e=>e.preventDefault();
  retry.onclick=()=>{
    retry.disabled=true;saves.hidden=true;
    setText(el("scene-help"),"正在重新载入场景…");
    observer.destroy();observer=mount();refresh();
  };
  saves.onclick=()=>{recovery.close();navigate("settings",true,"saves");};
  el("scene-exit").onclick=()=>window.close(); // Same desktop close handshake as the window button.
  const advanced=settings.node.querySelector<HTMLElement>("#settings-advanced")!;
  const screenTest=document.createElement("section");screenTest.className="settings-group scene-tryout";
  screenTest.innerHTML=`<h3>剧情试演</h3><p class="settings-help">独立试演，不写入澪的经历或存档。</p>
    <div class="settings-actions"><button type="button" id="try-story-focus">近景试演</button>
    <button type="button" id="try-story-scene">放学后的分工 · 剧情试演</button></div>
    <p id="story-tryout-note" role="status" hidden></p>`;
  if(experience)advanced.append(screenTest);
  const playTryout=async(kind:"focus"|"scene")=>{
    if(!experience)return;
    const figure=scene.querySelector("#life-scene");
    if(world.watch&&world.watch.sight.target!=="lead"||recovering||figure?.hasAttribute("data-private")||figure?.hasAttribute("data-awaiting-private")||world.catchingUp){
      const note=el("story-tryout-note");note.hidden=false;setText(note,"请回到可以观察澪的场景后再试。");return;
    }
    el("story-tryout-note").hidden=true;navigate("observe",true);
    // A cancelled rehearsal is not a request to reopen settings. The director reports genuine failures.
    if(kind==="scene")await experience.playSample();else experience.important();
  };
  screenTest.querySelector<HTMLButtonElement>("#try-story-focus")!.onclick=()=>void playTryout("focus");
  screenTest.querySelector<HTMLButtonElement>("#try-story-scene")!.onclick=()=>void playTryout("scene");
  const sceneCue=el<HTMLButtonElement>("scene-live-cue");
  const episode=el("episode-line"),caption=el("episode-text"),ask=el<HTMLButtonElement>("ask-about-this");
  let eventAtHand:{id:string;line:string}|undefined;
  const still=el<HTMLButtonElement>("open-still");
  let illustration:Clipping|undefined;
  function play(item:Clipping,fromBook:boolean){
    const id=item.point;
    const ask=id&&!world.ended&&!hasDraft()&&!world.busy&&!world.catchingUp?
      ()=>askAbout({id,line:dayLabel(item.at)+"　"+item.line}):undefined;
    album.play(item,fromBook,ask);
  }
  still.onclick=()=>{
    const item=illustration;
    if(!item||item.point!==eventAtHand?.id||episode.hidden||still.hidden||active!=="observe")return;
    if(item.art)play(item,false);
    else if(item.gift||item.retry||item.opportunityAt!==undefined){navigate("scrapbook",true);scrapbook.openEntry(item.id);}
  };
  function askAbout(point:{id:string;line:string}){
    if(active==="scrapbook"){
      navigate("observe");
      // Never change the subject or type of an unfinished note.
      if(hasDraft()){showComposer(true,true);refresh();return;}
    }
    conversation.pointAt(point);
    showComposer(true,true);
    refresh();
  }
  ask.onclick=()=>{
    if(eventAtHand&&!episode.hidden&&!ask.hidden&&active==="observe"&&!hudHidden)askAbout(eventAtHand);
  };
  const detail=paperDetail("stage");
  episode.after(detail.node);
  sceneCue.onclick=()=>{
    const cue=offeredCue;
    if (!experience || !cue || sceneCue.hidden) return;
    const current=world.observationCue();
    if (cue.kind === "focus") {
      if(current?.kind==="focus" && current.actionSerial===cue.actionSerial)experience.important();
      return;
    }
    if(current?.kind!=="performance" || current.factId!==cue.factId || current.timelineId!==cue.timelineId) return;
    const same=(timelineId:string,ids:readonly string[])=>{
      const now=world.observationCue();
      return active==="observe" && !hudHidden && now?.kind==="performance" && now.timelineId===timelineId &&
        ids.length===1 && now.factId===ids[0];
    };
    const result=paperDetail("stage");
    result.show(world.witnessedPaper(cue.factId));
    void experience.playWorkTable(cue.timelineId,cue.factId,same,result.node.hidden?undefined:result.node).then(played=>{
      if(played){shownCue=cue.timelineId+":"+cue.factId;refresh();}
    });
  };
  const discovery=createDiscoveryView(root,world,fresh,refresh);
  const leaves=[...root.querySelectorAll<HTMLButtonElement>("[data-leaf]")];
  const bookmarks=skyline?undefined:createBookmarks(leaves,route=>navigate(route,true));
  const placeMap=el<HTMLButtonElement>("place-map");
  function prepareMap(){
    if(!placeMap.disabled&&placeMap.isConnected&&!document.hidden&&!closing&&!recovering&&!exploring&&!world.catchingUp)
      mapOverview.prepare();
  }
  if(wind)for(const b of [placeMap,...leaves.filter(b=>b.dataset.leaf==="town")]){
    b.addEventListener("pointerenter",prepareMap);
    b.addEventListener("focus",prepareMap);
  }
  // The paper moves, not the last article read inside it.
  const host=createPageHost(el("page-host"),sheets,"town",{axis:"none"});
  function showComposer(open:boolean,focus=false) {
    if(world.opening&&!open)return;
    if(open&&world.watch)moveTo("lead");
    chatOpen=open && active==="observe" && !hudHidden;
    if(!chatOpen&&!el<HTMLTextAreaElement>("words").value.trim())conversation.pointAt();
    composer.hidden=!chatOpen;root.toggleAttribute("data-chat-open",chatOpen);
    talkToggle.setAttribute("aria-expanded",String(chatOpen));
    talkToggle.title=chatOpen?"收起交流":"和澪说话";
    talkToggle.setAttribute("aria-label",talkToggle.title);
    setText(talkToggle.querySelector("span")!,talkToggle.title);
    if(focus)(chatOpen?el("words"):talkToggle).focus({preventScroll:true});
  }
  function showHud(hidden:boolean) {
    if(world.opening)return;
    hudHidden=hidden;root.toggleAttribute("data-hud-hidden",hidden);
    if(hidden){watching.close();showComposer(false);}
    hudToggle.setAttribute("aria-pressed",String(hidden));
    hudToggle.title=hidden?"显示界面（H）":"隐藏界面（H）";
    setText(hudToggle.querySelector("span")!,hidden?"显示界面":"隐藏界面");
    hudToggle.focus({preventScroll:true});
  }
  talkToggle.onclick=()=>showComposer(!chatOpen,true);hudToggle.onclick=()=>showHud(!hudHidden);
  function focusScene(origin:HTMLElement|null){
    const input=el<HTMLTextAreaElement>("words");
    const dest=chatOpen&&!input.disabled?input:origin?.isConnected&&!origin.closest("dialog")?origin:toggle;
    dest.focus({preventScroll:true});
  }
  function navigate(destination:Route|"menu",focus=false,section?:"general"|"saves"|"models") {
    const route=destination==="menu"?"observe":destination;
    if(world.opening&&route!=="observe"&&!(route==="settings"&&section==="models"))return;
    if(!discovery.allows(route)||route==="power"&&world.ended)return;
    if(active==="town"&&route!=="town")reading.leaveMap();
    const wasSheet=active!=="observe";
    if(route!=="observe"&&!wasSheet){
      sheetFocus=menu?.open?toggle:document.activeElement instanceof HTMLElement?document.activeElement:null;
      // Restore keyboard navigation, but a pointer-opened toolbar must not
      // steal the next pause/resume shortcut when the player returns.
      if(wind&&sheetFocus?.closest("#wind-frame")&&!sheetFocus.matches(":focus-visible"))sheetFocus=el("page-heading");
      // The native modal covers the actual conversation. Don't fold it, lose
      // a selected range or discard the subject of an unwritten note.
      watching.close();world.dropObservationWitness();experience?.dismiss();
    }
    const panel=route==="power"?power.node:sheet;
    const other=route==="power"?sheet:power.node;
    const exchange=route!=="observe"&&other.open;
    if(exchange){
      // Trading dialog owners is a page turn, not two full-sheet entrances.
      other.setAttribute("data-exchange","");panel.setAttribute("data-exchange","");
      other.close();
    }
    active=route;root.dataset.page=route;
    if(route==="observe"){
      skyline?.home();
      if(power.node.open)power.node.close();
      if(sheet.open)sheet.close();
      if(destination!=="menu"&&menu?.open)menu.close();
      scene.inert=false;
    }else{
      lastLeaf=route;
      if(skyline)skyline.select(panel,route);else bookmarks?.select(panel,route,wasSheet);
      scene.inert=true;
      if(route==="settings"&&(section||skyline))settings.select(section??"general");
      if(route==="power")power.open();
      else showSheet(route);
      if(exchange){
        // Commit both native visibility changes before restoring fold motion.
        void panel.offsetWidth;
        other.removeAttribute("data-exchange");panel.removeAttribute("data-exchange");
      }
    }
    for(const b of root.querySelectorAll<HTMLButtonElement>("button[data-page]")){
      if(b.dataset.page===route)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
    }
    setText(el("page-heading"),sceneRoutes[route]);document.title=`少女计划 · ${sceneRoutes[route]}`;
    if(destination==="menu")return; // openMenu refreshes after the rail has focus.
    refresh();
    if(!wind&&!wasSheet&&route!=="observe")paceEntrance(panel);
    if(focus){
      if(route==="observe")focusScene(wasSheet?sheetFocus:null);
      else if(route!=="power")el("sheet-title").focus({preventScroll:true});
    }
  }
  function showSheet(route:Exclude<Route,"observe"|"power">){
    el("sheet-title").innerHTML=icon(leafGlyph[route])+sceneRoutes[route];
    slot.replaceChildren();footClock.textContent="";
    if(route==="scrapbook")slot.append(scrapbook.pager);
    if(route==="archive")slot.append(reading.archives);
    if(route==="diary")slot.append(reading.diaryPages);
    if(route==="settings"&&!wind){
      slot.innerHTML="<kbd>↑ ↓</kbd> 切换分类";
      footClock.innerHTML="<kbd>Enter</kbd> 确认";
    }
    if(route==="town")slot.innerHTML="<kbd>− ＋</kbd> 缩放　 <kbd>按住</kbd> 拖动地图";
    host.show(route);
    if(!sheet.open)sheet.showModal();
  }
  placeMap.onclick=()=>{
    if(placeMap.disabled)return;
    navigate("town",true);
    if(active==="town")reading.locateScene();
  };
  sheet.querySelector<HTMLButtonElement>("[data-page=observe]")!.onclick=()=>navigate("observe",true);
  sheet.addEventListener("cancel",e=>{
    e.preventDefault();
    if(active!=="town"||!reading.backMap())navigate("observe",true);
  });
  sheet.addEventListener("click",e=>{if(e.target!==sheet)return;const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)navigate("observe",true);});
  const speed=el<HTMLSelectElement>("speed"), speedDialog=el<HTMLDialogElement>("custom-speed");
  const speedInput=el<HTMLInputElement>("speed-value"), speedError=el("speed-error");
  const customOption=speed.querySelector<HTMLOptionElement>('option[value="current"]')!;
  function syncSpeed(){
    const selected=presetRates.includes(view.rate)?String(view.rate):"current";
    if(selected==="current")setText(customOption,view.rate+"×");
    customOption.hidden=selected!=="current";
    if(speed.value!==selected)speed.value=selected;
    speed.disabled=world.opening||world.ended||world.catchingUp;
  }
  const speedStatus=el("speed-status");
  let brief:number|undefined;
  function changeSpeedNotice(message:string,show:boolean){
    clearTimeout(brief);
    speedStatus.classList.toggle("sr-only",!show);
    setText(speedStatus,message);
    if(show)brief=window.setTimeout(()=>speedStatus.classList.add("sr-only"),4500);
  }
  function applySpeed(rate:number){
    try{
      const result=world.submit({type:"rate",channel:"online",rate});
      if(!result.accepted)throw new Error(result.text);
      const social=rate>=10&&explainPace(world.game);
      changeSpeedNotice(social?`${rate}× · ${quickTalk}`:`时间倍率已设为 ${rate}×。`,social);
      return "";
    }catch{return "时间倍率未生效，请稍后重试。";}
    finally{refresh();}
  }
  function editSpeedError(message:string){
    setText(speedError,message);speedError.hidden=!message;
    if(message)speedInput.setAttribute("aria-invalid","true");else speedInput.removeAttribute("aria-invalid");
  }
  speed.onchange=()=>{
    if(speed.value==="custom"){
      syncSpeed();
      speedInput.value=String(view.rate||1);editSpeedError("");
      speedDialog.showModal();speedInput.select();
    }else{
      const error=applySpeed(Number(speed.value));
      if(error)changeSpeedNotice(error,true);
    }
  };
  speedInput.oninput=()=>editSpeedError("");
  speedDialog.querySelector("form")!.onsubmit=event=>{
    event.preventDefault();
    if(!speedInput.validity.valid){
      editSpeedError(el("speed-help").textContent!);speedInput.focus();return;
    }
    const error=applySpeed(speedInput.valueAsNumber);
    if(error){editSpeedError(error);return;}
    speedDialog.close();
  };
  el("speed-cancel").onclick=()=>speedDialog.close();
  el("offline-connect").onclick=()=>navigate("settings",true,"models");
  el("offline-program").onclick=()=>{void world.useProgramOffline().then(refresh);refresh();};
  el("clock-pause").onclick=()=>{
    try{world.submit({type:"pause",paused:!view.paused});}catch{setText(el("runtime-message"),"时间未能暂停或继续，请稍后重试。");el("runtime-notice").hidden=false;}refresh();
  };
  const waiting=el("model-waiting"),cancelModel=el<HTMLButtonElement>("cancel-model-wait");
  cancelModel.onclick=()=>{world.cancelModelGeneration();refresh();};
  let lastLeaf="scrapbook";
  // A modal leaf covers the original rail. Back uncovers the very same
  // selection and camera position; only "return to scene" folds both away.
  function openMenu(){
    if(!menu){navigate(active==="observe"?"settings":"observe",true);return;}
    if(active!=="observe")navigate("menu");
    watching.close();
    if(!menu?.open){menu.showModal();paceEntrance(menu,scene.querySelector("#life-canvas"));}
    const available=leaves.filter(b=>!b.hidden&&!b.disabled);
    (available.find(b=>b.dataset.leaf===lastLeaf)??available[0])?.focus({preventScroll:true});
    refresh();
  }
  if(menu)toggle.onclick=openMenu;
  for(const link of root.querySelectorAll<HTMLButtonElement>(".back-menu"))link.onclick=openMenu;
  const typing=(e:KeyboardEvent)=>e.target instanceof Element&&!!e.target.closest("input,textarea,select,[contenteditable=true]");
  for(const panel of [sheet,power.node]){
    if(wind)panel.addEventListener("contextmenu",e=>{
      if(e.defaultPrevented||active==="town"||e.target instanceof Element&&e.target.closest("input,textarea,[contenteditable=true]"))return;
      e.preventDefault();navigate("observe",true);
    });
    panel.addEventListener("keydown",e=>{
      if(world.opening||e.defaultPrevented||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||typing(e)||root.querySelector(":popover-open"))return;
      if(root.querySelector("dialog[open]:not(#scene-sheet,#panel,#folio-menu)"))return;
      const key=e.key.toLowerCase();
      if(key==="b"){e.preventDefault();if(!e.repeat)openMenu();return;}
      if((key==="q"||key==="e")&&!e.shiftKey){
        e.preventDefault();if(!e.repeat)(skyline??bookmarks)?.step(key==="q"?-1:1);return;
      }
      if(panel!==sheet)return;
      if(wind&&active==="settings"&&settings.handleKey(e))return;
      const flip=slot.querySelectorAll<HTMLButtonElement>("button");
      if(flip.length&&["ArrowLeft","ArrowRight","End"].includes(e.key)){
        const action=e.key==="End"?slot.querySelector<HTMLButtonElement>("#archive-latest"):flip[e.key==="ArrowLeft"?0:1];
        if(action){e.preventDefault();action.click();}
      }
      if(active==="settings"&&["ArrowUp","ArrowDown"].includes(e.key)){
        const tabs=[...sheet.querySelectorAll<HTMLButtonElement>("[data-settings-category]:not([hidden])")];
        const at=tabs.findIndex(t=>t.getAttribute("aria-selected")==="true");
        const tab=tabs[(at+(e.key==="ArrowUp"?-1:1)+tabs.length)%tabs.length];
        if(tab){e.preventDefault();tab.click();tab.focus({preventScroll:true});}
      }
    });
  }
  const saveLink=el("folio-saves");
  saveLink.onclick=()=>{
    if(wind&&active==="settings"&&settings.category==="saves"){navigate("observe",true);return}
    navigate("settings",true,"saves");
  };
  if(menu){
    const closeMenu=()=>{menu.close();focusScene(toggle);refresh();};
    el("folio-close").onclick=closeMenu;
    menu.oncancel=e=>{e.preventDefault();closeMenu();};
    menu.onclick=e=>{if(e.target===menu)closeMenu();};
    menu.onkeydown=e=>{
      if(e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return;
      if(e.key.toLowerCase()==="b"){e.preventDefault();if(!e.repeat)closeMenu();return;}
      if(e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;
      e.preventDefault();
      const buttons=leaves.filter(b=>!b.hidden&&!b.disabled);
      const at=buttons.findIndex(b=>b===document.activeElement);
      const next=at<0?(e.key==="ArrowDown"?0:buttons.length-1):(at+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
      buttons[next]?.focus();
    };
    // Keep the ribbon on the item that Enter will open, even with a parked pointer.
    menu.addEventListener("focusin",e=>{
      if(e.target instanceof HTMLElement&&e.target.dataset.leaf)
        for(const b of leaves)b.toggleAttribute("data-ribbon",e.target===b);
    });
    for(const b of leaves)b.onpointermove=e=>{
      if(e.pointerType==="mouse"&&document.activeElement!==b&&!b.disabled)b.focus({preventScroll:true});
    };
  }
  for(const b of leaves)b.onclick=()=>{
    const target=b.dataset.leaf as Route;
    const same=active===target&&!(target==="settings"&&settings.category==="saves");
    navigate(wind&&same?"observe":target,true);
  };
  el("fold-chat").onclick=()=>showComposer(false,true);
  const onEscape=(e:KeyboardEvent)=>{
    if(world.opening||e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.repeat||active!=="observe"||root.querySelector("dialog[open]"))return;
    const edit=typing(e);
    if(!edit&&e.code==="KeyG"&&compass&&!compass.hidden){
      e.preventDefault();void explore();return;
    }
    if(!edit&&e.code==="Space"&&!hudHidden&&!experience?.active()&&!album.active()&&!document.fullscreenElement
      &&!(e.target instanceof Element&&e.target.closest("button,a,summary,[role=button]"))){
      e.preventDefault();el("clock-pause").click();return;
    }
    if(e.key==="Escape"&&chatOpen){e.preventDefault();showComposer(false,true);}
    else if(!edit&&(e.key.toLowerCase()==="h"||e.key==="Escape"&&hudHidden)){e.preventDefault();showHud(!hudHidden);}
    else if(!edit&&(e.key==="Escape"||e.key.toLowerCase()==="b")&&!hudHidden&&!document.fullscreenElement&&!experience?.active()&&!album.active()&&!root.querySelector(":popover-open")){
      e.preventDefault();openMenu();
    }
  };
  document.addEventListener("keydown",onEscape);
  const days=["日","一","二","三","四","五","六"];
  let visibleMode=world.transparent;
  function updateHudAction(privateShot=!!view.town&&shotFor(view.town).private){
    // Keep the last actually rendered caption until the next 3D frame.
    // A world pulse must not label a visible outside approach as behind a door.
    const subject=view.station&&view.town?.id!==("@"+view.station)?view.people[0].name+" · ":"";
    setText(el("hud-action"),subject+(drawnAction ?? (privateShot?"浴室门关着":view.people[0].activity)));
  }
  function refresh(){
    // While the desktop flushes its last save, neither a UI pulse nor
    // an arriving reply should restart the observer we just stopped.
    if(closing||exploring)return;
    if(visibleMode!==world.transparent){visibleMode=world.transparent;reading.modeChanged();}
    if(wind&&(active!=="observe"||recovering))releaseReading??=world.holdReading();
    else if(releaseReading){releaseReading();releaseReading=undefined;}
    if(recovering&&!world.catchingUp&&!document.hidden&&!root.querySelector("dialog[open]"))recovery.showModal();
    view=world.observe();const date=new Date(view.time);
    narration?.update(view.time);
    if(!wind){
      setText(el("date"),`${date.getUTCMonth()+1}月${date.getUTCDate()}日 / 周${days[date.getUTCDay()]}`);
      setText(el("time"),date.toISOString().slice(11,16));el("time").setAttribute("datetime",date.toISOString());
    }
    const journey=view.town?.journey;
    const site=journey?journey.labels[journey.leg]+" → "+journey.labels[journey.leg+1]:view.place;
    if(skyline)skyline.refresh(view,site,settings.category==="saves");
    else setText(placeMap,site);
    const privateShot=!!view.town&&shotFor(view.town).private;
    settings.sound?.update(view,active==="observe"&&!recovering&&!world.opening&&!world.catchingUp&&
      !world.game?.advancing&&!privateShot,world.bellAt);
    if(compass){
      compass.hidden=active!=="observe"||!view.town||privateShot||recovering||world.ended;
      compass.disabled=world.busy||world.catchingUp||!!world.presentationHold;
    }
    updateHudAction(privateShot);
    const weather=el("weather"),forecast=view.weatherLabel;
    const sky=el("sky-tab"),symbol=forecast==="雨"?"rain":date.getUTCHours()<6||date.getUTCHours()>=18?"moon":"sun";
    if(!wind&&sky.dataset.symbol!==symbol){sky.dataset.symbol=symbol;sky.innerHTML=icon(symbol);}
    weather.hidden=!forecast;
    if(weather.dataset.forecast!==(forecast??"")){
      weather.dataset.forecast=forecast??"";weather.textContent="";
      if(forecast){if(forecast==="雨")weather.innerHTML=icon("rain");weather.append(forecast);weather.setAttribute("aria-label",forecast);}
      else weather.removeAttribute("aria-label");
    }
    syncSpeed();const pause=el<HTMLButtonElement>("clock-pause");
    if(pause.dataset.paused!==String(view.paused)){
      pause.dataset.paused=String(view.paused);pause.innerHTML=icon(view.paused?"play":"pause")+'<kbd>空格</kbd><span>'+(view.paused?"继续":"暂停")+'</span>';
      pause.setAttribute("aria-label",view.paused?"继续时间":"暂停时间");pause.setAttribute("aria-pressed",String(view.paused));
    }pause.disabled=world.opening||world.ended||world.catchingUp;
    el<HTMLButtonElement>("power").disabled=world.opening||world.ended;
    waiting.hidden=world.presentationHold!=="model";
    if(!waiting.hidden){const target=power.node.open?power.node:sheet.open?sheet:menu?.open?menu:root;
      if(waiting.parentElement!==target)target.append(waiting);}
    else if(waiting.parentElement!==root)root.append(waiting);
    setText(el("runtime-message"),world.notice);el("runtime-notice").hidden=!world.notice;
    el("offline-actions").hidden=!world.waitingForModel;
    el<HTMLButtonElement>("offline-program").disabled=world.busy;
    const powers=world.game?.powers();
    discovery.refresh(view.time,active,powers,narration?.showingHint);
    if(menu){
      const unread=!!menu.querySelector(".unread-dot:not([hidden])");
      toggle.toggleAttribute("data-unread",unread);
      bookmarks?.sync(unread);
    }
    const mapLocked=world.opening||!world.formal||!discovery.allows("town");
    if(placeMap.disabled!==mapLocked)placeMap.disabled=mapLocked;
    const action=mapLocked?"":"在小镇地图上查看"+site;
    if(placeMap.title!==action){
      placeMap.title=action;
      if(action)placeMap.setAttribute("aria-label",action);
      else placeMap.removeAttribute("aria-label");
    }
    if(active==="town")setText(footClock,`${forecast??""}　${date.getUTCMonth()+1} 月 ${date.getUTCDate()} 日　${date.toISOString().slice(11,16)}`);
    root.toggleAttribute("data-clock-paused",view.paused);
    if(!discovery.allows(active)){navigate("observe",true);return;}
    const watchingMio=!world.watch||world.watch.sight.target==="lead";
    const onScreen=!recovering&&!world.opening&&active==="observe"&&!hudHidden&&!privateShot&&!document.hidden&&!world.catchingUp&&
      !root.querySelector("dialog[open]")&&!world.returnReview&&!experience?.active()&&!album.active()&&!world.ended;
    watching.refresh(onScreen,wind&&!recovering&&!chatOpen&&el("reply-preview").hidden);
    reading.refresh("observe");
    if(active==="scrapbook")scrapbook.refresh();else if(active!=="observe")reading.refresh(active);
    settings.refresh();if(power.node.open)power.refresh(powers);
    const response=conversation.refresh(!recovering&&watchingMio&&active==="observe"&&!hudHidden&&!privateShot&&!menu?.open&&!power.node.open&&!speedDialog.open&&!experience?.active()&&!album.active());
    // A reply that arrived during another action is history, not evidence of a reaction here.
    offeredCue=!world.opening && experience && watchingMio && active==="observe" && !hudHidden && !privateShot && !power.node.open && !album.active() &&
      !recovering && !experience.active() ? world.observationCue(view) : undefined;
    sceneCue.hidden=!offeredCue || (offeredCue.kind==="focus"
      ? !scene.querySelector("#life-canvas[data-inventory][data-actor-inventory]")
      : shownCue===offeredCue.timelineId+":"+offeredCue.factId);
    if(offeredCue)setText(sceneCue,offeredCue.kind==="focus"?"靠近看":"观看这一幕");
    // A reply occupies the caption space, not the view. Keep witnessing
    // changes behind it without restarting the real-time caption window.
    const witnessed=world.sceneLine(view,!recovering&&!world.opening&&active==="observe"&&!hudHidden&&!privateShot&&!document.hidden&&
      !root.querySelector("dialog[open]")&&!world.returnReview&&!experience?.active()&&!world.ended);
    const line=el("reply-preview").hidden?witnessed:undefined;
    episode.hidden=!line||!el("watch-caption").hidden||chatOpen&&conversation.pointing;
    setText(caption,line?.line??"");
    eventAtHand=line?.point?{id:line.point,line:line.line}:undefined;
    ask.hidden=!eventAtHand||conversation.pointing||world.busy;
    illustration=eventAtHand&&!ask.hidden?world.scrapbook().flatMap(p=>p.items).find(i=>i.point===eventAtHand?.id&&(i.art||i.gift||i.retry||i.opportunityAt!==undefined)):undefined;
    still.hidden=!illustration||!illustration.art&&!discovery.allows("scrapbook");
    if(illustration?.art)setText(still,playLabel(illustration.art));
    else if(illustration?.gift)setText(still,"你留下的"+illustration.gift.item+" ↗");
    else if(illustration?.retry)setText(still,"再试的那次 ↗");
    else if(illustration?.opportunityAt!==undefined)setText(still,"你留的机会 ↗");
    detail.show(conversation.paper??line?.paper);
    const run=view.town?.action;
    const recent=watchingMio&&response&&run&&run.segmentStart<=response.at&&response.at<=view.time;
    observer.update(view,!world.catchingUp&&!experience?.active()&&!album.active(),recent?(response.motion??true):false,line?.peer);
  }
  scene.addEventListener("shoujo-observation-performance",refresh);
  root.dataset.page="observe";
  if(world.opening)showComposer(true,true);
  refresh();world.checkpoint();
  const pulse=setInterval(()=>{world.tick();refresh();},500),checkpoint=setInterval(()=>world.checkpoint(),5000);
  const onPageHide=()=>{settings.sound?.reset();experience?.dismiss();conversation.suspend();if(!exploring)observer.reset();world.suspend();};
  const onDocumentHide=(event:PageTransitionEvent)=>{onPageHide();if(!event.persisted)world.close();};
  const onPageShow=()=>{if (!closing && !document.hidden) void world.resume().then(refresh);};
  const onVisibility=()=>document.hidden ? onPageHide() : onPageShow();
  document.addEventListener("visibilitychange",onVisibility);
  window.addEventListener("pagehide",onDocumentHide);window.addEventListener("pageshow",onPageShow);
  const desktop=desktopDocument() && window.shoujoDesktop ? desktopBridge() : undefined;
  const removePrepare=desktop?.onPrepareClose(async()=>{
    closing?.abort();
    const attempt=closing=new AbortController();
    root.inert=true;
    onPageHide();
    await settings.settled();
    await world.settled(attempt.signal);
  });
  const removeCancel=desktop?.onCloseCancelled(()=>{
    closing?.abort();closing=undefined;
    root.inert=false;onPageShow();
  });
  if (document.hidden) onPageHide();
  else if (world.catchingUp) onPageShow();
  return {destroy(){removePrepare?.();removeCancel?.();closing?.abort();narration?.reset();album.destroy();experience?.dispose();discovery.destroy();conversation.destroy();observer.destroy();clearTimeout(brief);clearInterval(pulse);clearInterval(checkpoint);document.removeEventListener("keydown",onEscape);
    document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("pagehide",onDocumentHide);
    window.removeEventListener("pageshow",onPageShow);reading.destroy();scrapbook.dispose();releaseReading?.();world.close();host.destroy();settings.destroy();}};
}
