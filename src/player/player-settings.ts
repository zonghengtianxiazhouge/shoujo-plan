import { windGeneral, windSaves, windSettings } from "./wind-settings.ts";
import { bindModelCenter,modelCenterHTML } from "./model-center.ts";
import { schoolHTML,bindSchoolLife } from "./school-life.ts";
import { modelDiagnosticsAvailable } from "../model/diagnostics.ts";
import { createModelDiagnosticsPanel } from "./model-diagnostics-panel.ts";
import { desktopBridge, desktopDocument } from "../adapters/desktop-client.ts";
import { matchesModelProfile, savedModelCredential } from "../adapters/model-profile.ts";
import type { ModelFields,ModelProfiles } from "../adapters/model-profile.ts";
import type { Channel } from "../app/mio-connection.ts";
import { advancedSettings,allTasks,taskRows,bindConnectionFields,modelSection,safeIssue } from "./model-fields.ts";
import { destination, presetRates, stops } from "./pace.ts";
import type { Observation } from "../observation/types.ts";
import { createAppearance } from "./appearance.ts";
import { bindTownSound } from "./town-sound.ts";
import type { Motion, TextSize, Theme } from "./appearance.ts";
import { downloadFile, pageSection, setText } from "./reading-pages.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { canUseOracle } from "./discovery.ts";

const categories = [
  ["general","常规"], ["appearance","外观与声音"], ["models","模型"], ["advanced","高级"], ["saves","存读档"],
] as const;
type Category = typeof categories[number][0];
const channels = ["ordinary","wish"] as const;
function appearanceChoices(name: string, label: string, values: readonly (readonly [string,string])[]) {
  return `<fieldset class="settings-choice-group"><legend>${label}</legend><div class="settings-segment">
    ${values.map(([value,caption]) => `<label><input type="radio" name="${name}" value="${value}"><span>${caption}</span></label>`).join("")}
  </div></fieldset>`;
}

const sections: Record<Category,string> = {
  general: windGeneral,
  models: `${modelCenterHTML}<div id="mc-routes">
    ${modelSection("ordinary","默认模型")}
    ${schoolHTML}
    ${advancedSettings()}
    <p class="settings-intro" id="model-setting-intro">验证和使用可能计费。密钥与相关经历仅发送给你选择的服务。</p>
  </div>`,
  appearance: `<section class="settings-group"><h3>阅读外观</h3>
    ${appearanceChoices("theme","主题",[["light","浅色"],["dark","深色"],["system","跟随系统"]])}
    ${appearanceChoices("text-size","文字大小",[["standard","标准"],["large","大字"]])}
    ${appearanceChoices("motion","界面动效",[["full","完整"],["reduced","减少"]])}
    <p class="settings-help">跟随系统的减少动态效果设置。</p></section>`,
  saves: windSaves,
  advanced: `<section class="settings-group"><h3>扩展权能</h3>
    <label class="settings-toggle"><input id="extensions-enabled" type="checkbox"><span>启用扩展权能</span></label>
    <p class="settings-help">扩展项需要单独授权。这个开关随存档保存。</p></section>
    <details id="decision-debug" class="settings-group" hidden><summary>开发者调试：行动判定</summary><p>仅供检查模拟结果，不影响澪的选择。</p>
      <label>人物 <select id="debug-actor"></select></label><pre id="debug-decision"></pre></details>`,
};

const disable = (element: HTMLButtonElement | HTMLInputElement, value: boolean) => {
  if (element.disabled !== value) element.disabled = value;
};

export function createSettingsPage(world: PlayerRuntime, getView: () => Observation, changed: (kind: "load" | "update") => void,initial?:ModelFields) {
  const node = pageSection("settings");
  node.classList.add("settings-page");
  node.setAttribute("aria-label","设置");
  const developerDebug=new URLSearchParams(location.search).get("debug")==="1";
  node.innerHTML = `<div class="wind-board">
    <h2 class="wind-heading">设置</h2>
    <div class="wind-tabs" role="tablist" aria-label="设置分类" aria-orientation="horizontal">
    ${categories.filter(([key])=>key!=="saves").map(([key,label]) => `<button type="button" id="settings-tab-${key}" role="tab" data-settings-category="${key}"
      aria-controls="settings-${key}">${label}</button>`).join("")}</div>
    <div class="wind-body"><p id="settings-note" role="status"></p>
    ${categories.map(([key]) => `<div id="settings-${key}" ${key==="saves"?'role="region" aria-label="存读档"':`role="tabpanel" aria-labelledby="settings-tab-${key}"`}>${sections[key]}</div>`).join("")}
    </div></div>`;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => node.querySelector<T>("#" + id)!;
  const input = (id: string) => el<HTMLInputElement>(id);
  const button = (id: string) => el<HTMLButtonElement>(id);
  const tabs = Array.from(node.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([hidden])'));
  const radioInputs = Array.from(node.querySelectorAll<HTMLInputElement>(".settings-segment input"));
  const appearance = createAppearance();
  const sound=bindTownSound(el("settings-appearance"));
  const modelDebug=modelDiagnosticsAvailable?createModelDiagnosticsPanel(()=>world.game?.diagnostics):undefined;
  if(modelDebug) el("mc-advanced").append(modelDebug.node);
  const notices: Partial<Record<Category,string>> = {};
  const scroll: Partial<Record<Category,number>> = {};
  let active: Category = "general";
  let pending: Category | undefined;
  let pendingRun: Promise<void> | undefined;
  let importGeneration=0;
  let connecting: Channel | undefined;
  let discovering: Channel | undefined;
  let profileVault: ModelProfiles | undefined;
  let profileBridge: ReturnType<typeof desktopBridge>;
  if(desktopDocument()) {
    try { profileBridge=desktopBridge(); }
    catch { /* The player still works offline when the desktop bridge isn't available. */ }
  }
  let currentGame = world.game;
  let disposed = false;
  let debugWorld=world.game,debugStamp="";

  function notice(where: Category, message: string) {
    notices[where] = message;
    if (where === active) setText(el("settings-note"), message);
  }

  function select(category: string) {
    if(world.opening&&category!=="models")return;
    const next = categories.find(([key]) => key === category)?.[0];
    if (!next) return;
    let owner: Element | undefined;
    if (active !== next && node.isConnected && node.getClientRects().length) {
      owner = node.querySelector<HTMLElement>(".wind-body")!;
      scroll[active] = owner.scrollTop;
    }
    active = next;
    node.dataset.section=active;
    el("settings-saves").hidden=active!=="saves";
    if(active==="saves")windowView.previewFile("save");
    if(active==="general")windowView.focusTime();
    setText(node.querySelector(".wind-heading")!,active==="saves"?"存读档":"设置");
    for (const tab of tabs) {
      const key = tab.dataset.settingsCategory!;
      const selected = key === active;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute("aria-selected", String(selected));
      el("settings-" + key).hidden = !selected;
    }
    setText(el("settings-note"), notices[active] ?? "");
    if (owner) owner.scrollTop = scroll[active] ?? 0;
    refresh();
  }

  for (const tab of tabs) {
    tab.onclick = () => select(tab.dataset.settingsCategory!);
    tab.onkeydown = event => {
      const available=tabs.filter(t=>!t.hidden),index=available.indexOf(tab);
      let destination: number;
      if (event.key === "Home") destination = 0;
      else if (event.key === "End") destination = available.length - 1;
      else if (event.key === "ArrowRight") destination = (index + 1) % available.length;
      else if (event.key === "ArrowLeft") destination = (index + available.length - 1) % available.length;
      else return;
      event.preventDefault();
      const target = available[destination]!;
      select(target.dataset.settingsCategory!);
      target.focus();
    };
  }

  async function run(where: Category, action: () => string | Promise<string|null>, running = "", kind: "load" | "update" = "update", allowEnded=false) {
    if (disposed || (world.ended && where !== "saves" && !allowEnded)) return;
    if (pending || world.busy) { notice(where,"请等当前操作结束后再试。"); return; }
    pending = where;
    let finish!:()=>void;
    pendingRun=new Promise<void>(resolve=>{finish=resolve;});
    notice(where,running);
    let message: string;
    let success = false;
    try {
      const result = action();
      refresh();
      const completed = await result;
      success = completed !== null;
      message = completed ?? "已取消。";
    } catch (error) { message = safeIssue(error,"这次操作没有完成，请检查设置后重试。"); }
    pending = undefined;pendingRun=undefined;finish();
    if (disposed) return;
    changed(success ? kind : "update");
    refresh();
    notice(where,message);
  }

  function setRate(rate:number){
    if(pending||world.busy||world.ended)return;
    if(rate===0){
      if(!getView().paused)button("pause-world").click();
      return;
    }
    void run("general",()=>{
      const feedback=world.submit({type:"rate",channel:"online",rate});
      if(!feedback.accepted)return feedback.text;
      if(getView().paused)world.submit({type:"pause",paused:false});
      return "";
    });
  }
  const windowView=windSettings(node,getView,setRate);
  input("transparent-mode").onchange=()=>{
    world.setTransparent(input("transparent-mode").checked);
    changed("update");
  };
  button("pause-world").onclick = () => { void run("general",() => world.submit({type:"pause",paused:!getView().paused}).text); };
  for(const [id,delta] of [["online-down",-1],["online-up",1]] as const){
    button(id).onclick=()=>{
      const rate=presetRates[presetRates.indexOf(getView().rate)+delta];
      if(rate)setRate(rate);
    };
  }
  for(const stop of stops){
    button("advance-"+stop).onclick=()=>{void run("general",async()=>{
      const at=world.observe().time,goal=destination(at,stop);
      if(goal.passed)return "这个时段已经过去了。";
      await world.advanceTime(goal.time-at);
      const end=world.observe().time;
      return end===goal.time?"已到 "+goal.clock:"已停在 "+new Date(end).toISOString().slice(11,16)+"。";
    },"正在推进时间…");};
  }

  const {choices,readModelProfile,applyModelProfile,applyProvider,resetTask,touchedProfiles,services,
    hasTypedKey,binding,clearKeys}=bindConnectionFields(node,channels,()=>profileVault,refresh,(channel,query)=>{
    if(pending||world.busy||world.ended)return;
    void run("models",async()=>{
      discovering=channel;
      try{return await query();}finally{discovering=undefined;}
    });
  });
  if(initial)applyModelProfile("ordinary",initial);
  const center=bindModelCenter(node,()=>Boolean(pending||world.busy||channels.some(c=>world.game?.models[c])));
  function syncOptions(){
    const game=world.game;
    // Keep development tools and empty extensions off the ordinary town menu.
    button("settings-tab-advanced").hidden=!developerDebug&&!!game?.aoniwa&&!game.powers().extensions;
  }
  syncOptions();
  function focusWish(){
    el<HTMLDetailsElement>("mc-advanced").open=true;
    el<HTMLDetailsElement>("task-oracle-group").open=true;
    const options=el<HTMLDetailsElement>("wish-options");
    options.open=true;
    const target=center.pending?el("mc-pending"):options.querySelector("summary")!;
    target.focus({preventScroll:true});target.scrollIntoView({block:"center"});
  }
  async function shareWish(){
    if(disposed||pending||world.busy)return "请等当前操作结束后再试。";
    if(center.pending)return "模型设置尚未确认。先在神谕设置中处理修改。";
    try{
      await world.interact(game=>{
        if(!game.aoniwa||!canUseOracle(game.powers()))throw Error("神谕尚未觉醒。");
        game.shareWish();
      });
      return "已启用神谕模型。愿望尚未发送。";
    }catch(error){return safeIssue(error,"未能沿用交流服务，请单独连接。");}
    finally{if(!disposed)refresh();}
  }
  const school=bindSchoolLife(node,world,on=>{
    if(on&&!center.allowConnection(false)){refresh();return;}
    void run("models",async()=>{
      await world.interact(game=>game.schoolLife.setActive(on),true);
      return on?"":"已有记忆和约定不变。";
    },on?"正在确认同学生活的连接…":"");
  });
  for (const channel of channels) {
    button(channel+"-restore").onclick=()=>{
      const saved=profileVault?.profiles[channel];
      if(!saved || world.busy || pending || world.game?.models[channel])return;
      applyModelProfile(channel,saved);refresh();
      notice("models","已恢复本机设置。点击「验证并连接」才会联网。");
    };
    button(channel+"-forget").onclick=()=>{void run("models",async()=>{
      if(!profileBridge||!profileVault)return null;
      await profileBridge.forgetModel(channel);
      delete profileVault.profiles[channel];
      profileVault.unreadable=profileVault.unreadable.filter(lane=>lane!==channel);
      applyProvider(channel,"deepseek");
      for(const [task] of taskRows[channel])resetTask(task);
      services(channel);
      input(channel+"-remember").checked=false;
      if(!world.ended && world.game?.models[channel])await world.interact(game=>{
        game.disconnect(channel);
        if(channel==="ordinary")world.activate();
      });
      return "已忘记这组设置和密钥。";
    },"","update",true);};
    button(channel + "-connect").onclick = () => {
      if (world.busy || pending || world.ended) return;
      if(!center.allowConnection(channel==="ordinary"&&world.opening))return;
      const beginSchool=channel==="ordinary"&&school.selected();
      void run("models", async () => {
        connecting = channel;
        let settingNote="";
        try {
          const {provider,model,key,overrides,details,retain,select}=binding(channel);
          await world.interact(async game => {
            await select();
            await game.connect(channel,model,key,provider,overrides,retain?async()=>{
              if(!profileVault||!profileBridge)return;
              try {
                const profile=await profileBridge.rememberModel(channel,details);
                profileVault.profiles[channel]=profile;
                profileVault.unreadable=profileVault.unreadable.filter(lane=>lane!==channel);
                input(channel+"-remember").checked=false;
                settingNote="已加密记住这组设置。";
                return savedModelCredential(channel,profile,"root");
              } catch {
                settingNote="未能加密保存，本次仍可使用；请检查地址及其他字段是否误填了密钥。";
              }
            }:undefined,beginSchool);
            clearKeys(channel);
            if (channel === "ordinary") {
              if(beginSchool)settingNote+="本次已开启同学生活。";
              world.activate();
            }
          },channel === "ordinary");
        } finally { connecting = undefined; }
        return "模型已连接。"+settingNote;
      },"正在验证模型服务…");
    };
    button(channel + "-off").onclick = () => { void run("models", async () => {
      const linked=channel==="ordinary"&&world.game?.sharingWish;
      await world.interact(game => {
        game.disconnect(channel);
        if (channel === "ordinary") world.activate();
      });
      return linked?"已断开交流服务，神谕恢复本机处理。":"已断开这组连接。";
    }); };
  }

  const applied = (stored: boolean, message: string) => {
    notice("appearance", stored ? message : "本次已更改外观，但未能保存。下次启动时会沿用原来的设置。");
    refresh();
  };
  for (const radio of radioInputs) radio.onchange = () => {
    if (!radio.checked) return;
    const stored = radio.name === "theme" ? appearance.setTheme(radio.value as Theme) :
      radio.name === "text-size" ? appearance.setTextSize(radio.value as TextSize) : appearance.setMotion(radio.value as Motion);
    applied(stored,"已更新阅读外观。");
  };
  button("save-file").onclick = () => { void run("saves",async () => {
    return await downloadFile("少女计划-朝仓澪存档.json",world.save()) ? "已导出这一刻的存档。" : null;
  }); };
  button("export-branch").onclick=()=>void run("saves",async()=>{
    const book=world.timelines,branch=book?.choices().find(c=>c.unsaved);
    if(!book||!branch)return "历史时间线已保存。";
    try {
      return await book.exportFile(branch.key,undefined,text=>downloadFile("少女计划-历史-"+branch.key+".json",text))
        ?"已导出这条历史时间线。":null;
    } catch {return "未能导出，请重试或在「档案」中逐日下载。";}
  });
  function loadSelected(read:()=>Promise<string|null>) {
    void run("saves", async () => {
      const generation=importGeneration;
      const unreadable = "未能读取文件。当前进度已保留，请另选手动存档。";
      let source:string|null;
      try { source=await read(); }
      catch { throw new Error(unreadable); }
      if (source===null || generation!==importGeneration) return null;
      if (disposed || world.busy) throw new Error("当前操作还在处理，请稍后再读档。");
      try { world.load(source); }
      catch { throw new Error(unreadable); }
      return world.timelines?.warning?"读档成功。切档前的历史尚未保存，请先导出。":"读档成功。";
    },"正在读取存档…","load");
  }
  if (desktopDocument()) {
    input("load-file").onclick = event => {
      event.preventDefault();
      loadSelected(() => desktopBridge()!.importJson());
    };
  } else {
    input("load-file").onchange = event => {
      const picker = event.currentTarget as HTMLInputElement;
      const file = picker.files?.[0];
      picker.value = "";
      if (file) loadSelected(()=>file.text());
    };
  }
  button("restore-cache").onclick = () => { void run("saves",async () => {
    const result = await world.recoverCache();
    return result ? "进度保留已恢复，当前进度已写入。" : "进度保留未能恢复，仍可将进度保存到文件。";
  },"正在恢复进度保留…"); };
  input("extensions-enabled").onchange = event => {
    const enabled = (event.currentTarget as HTMLInputElement).checked;
    void run("advanced",async () => {
      await world.interact(game => game.extensions(enabled));
      return enabled ? "本存档的扩展权能已开启。" : "本存档的扩展权能已关闭。";
    });
  };

  function refresh() {
    if (disposed) return;
    const game = world.game;
    const view = getView();
    modelDebug?.refresh();
    if (game !== currentGame) {
      currentGame = game;
      syncOptions();
      for (const channel of channels) {
        applyProvider(channel,"deepseek");
      }
      for (const task of allTasks)resetTask(task);
      services("ordinary");
      touchedProfiles.clear();
      for(const channel of channels){
        input(channel+"-remember").checked=false;
        const saved=profileVault?.profiles[channel];
        if(saved)applyModelProfile(channel,saved);
      }
      for (const category of ["general","models","saves","advanced"] as const) delete notices[category];
      setText(el("settings-note"),notices[active] ?? "");
    }
    input("transparent-mode").checked=world.transparent;
    const debug=el<HTMLDetailsElement>("decision-debug"),actor=el<HTMLSelectElement>("debug-actor");
    debug.hidden=!developerDebug||!world.transparent;
    if(debug.hidden || active!=="advanced"){if(debug.open)debug.open=false;}
    if(debug.open){
      if(!actor.length)actor.replaceChildren(...world.inspectorPeople().map(p=>new Option(p.name,p.id)));
      const stamp=actor.value+":"+Math.floor(view.time/60000);
      if(debugWorld!==world.game||debugStamp!==stamp){
        debugWorld=world.game;debugStamp=stamp;
        const d=world.inspectDecisionDebug(actor.value);
        setText(el("debug-decision"),d?.rows.map(r=>r.label+"："+r.value).join("\n")||"暂无记录");
      }
    } else {debugStamp="";setText(el("debug-decision"),"");if(actor.length)actor.replaceChildren();}

    const working = Boolean(pending) || world.busy;
    const locked = working || world.ended;
    setText(el("online-rate"),String(view.rate));
    disable(button("online-down"),locked||view.rate===presetRates[0]);
    disable(button("online-up"),locked||view.rate===presetRates.at(-1));
    for(const stop of stops){
      const item=button("advance-"+stop),goal=destination(view.time,stop);
      disable(item,locked||goal.passed);
      setText(item.querySelector("span")!,goal.label);
      setText(item.querySelector("time")!,goal.clock);
    }
    setText(el("sight-status"),world.transparent?"开":"关");
    button("pause-world").dataset.paused=String(view.paused);
    setText(button("pause-world"),view.paused ? "继续时间" : "暂停时间");
    disable(button("pause-world"),locked);
    school.refresh(locked,view.time);
    if(active==="models")center.refresh();
    for (const channel of channels) {
      const connected = game?.models[channel] ?? "";
      const fields=el<HTMLDetailsElement>(channel+"-fields");
      const summary=fields.querySelector("summary")!;
      const editing=!connected;
      fields.closest("section")!.toggleAttribute("data-connected",!!connected);
      if(summary.hidden!==editing){
        summary.hidden=editing;fields.open=editing;
      }
      const shared=channel==="wish"&&!!game?.sharingWish;
      if(channel==="wish"){
        fields.hidden=shared;
        setText(el("wish-state"),shared?" · 使用任务配置":connected?" · 已连接":"");
      }
      button(channel+"-connect").hidden=!!connected;
      button(channel+"-off").hidden=!connected;
      const frozen = world.ended || Boolean(connected) || connecting === channel || discovering === channel;
      for(const id of [channel,...taskRows[channel].map(([task])=>"task-"+task)]){
        for(const field of ["provider","protocol","effort"] as const)choices(id,field).disabled=frozen;
        for(const field of ["base","key","model"])disable(input(id+"-"+field),frozen);
        if(id!==channel)disable(input(id+"-effort-override"),frozen);
        disable(button(id+"-fetch-models"),locked || !game || Boolean(connected));
      }
      disable(button(channel + "-connect"),locked || !game || Boolean(connected));
      disable(button(channel + "-off"),locked || !connected);
      const saved=profileVault?.profiles[channel], damaged=profileVault?.unreadable.includes(channel);
      const current=readModelProfile(channel);
      const matching=Boolean(saved && matchesModelProfile(current,saved));
      const savedInUse=matching && !hasTypedKey(current);
      input(channel+"-remember").parentElement!.hidden=savedInUse||!!connected||!profileVault?.available;
      disable(input(channel+"-remember"),locked || frozen || savedInUse || !profileVault?.available);
      const restore=button(channel+"-restore"), forget=button(channel+"-forget");
      restore.hidden=!saved||!!connected||savedInUse;
      forget.hidden=!saved && !damaged;
      disable(restore,locked || Boolean(connected) || savedInUse);
      disable(forget,working);
      setText(el(channel+"-remember-note"),damaged?"无法读取本机设置。可先忘记，再重新连接。":
        savedInUse?(connected?"已在本机记住":"已在本机记住，无需重填密钥。"):
        saved?"本次未沿用已记住的密钥。重新勾选后才会替换。":"");
      el(channel+"-local-settings").hidden=shared||(!profileVault?.available||!!connected)&&!damaged&&!saved;
      setText(button(channel+"-connect"),savedInUse?"验证并重新连接":"验证并连接");
      setText(el(channel + "-status"),channel==="wish"&&!connected&&!connecting&&game?.aoniwa&&game.status.wish==="离线示例"?
        "独立连接优先，断开默认模型后也能使用。":game?.status[channel] ?? "离线示例");
    }
    const appearanceValue = appearance.value;
    for (const radio of radioInputs) {
      const value = radio.name === "theme" ? appearanceValue.theme : radio.name === "text-size" ? appearanceValue.textSize : appearanceValue.motion;
      if (radio.checked !== (radio.value === value)) radio.checked = radio.value === value;
    }
    disable(button("save-file"),working);
    disable(input("load-file"),working);
    const restore = button("restore-cache");
    restore.hidden = !world.canRecoverCache;
    disable(restore,working);
    const exportBranch=button("export-branch");
    exportBranch.hidden=!world.timelines?.warning;
    disable(exportBranch,working);
    const cache = el("cache-status");
    setText(cache,world.cacheNotice);
    cache.hidden = !world.cacheNotice;
    const extensions = input("extensions-enabled");
    disable(extensions,locked || !game);
    if (active === "advanced" && game) extensions.checked = game.powers().extensions;
    windowView.refresh();
  }

  el("decision-debug").addEventListener("toggle",refresh);el("debug-actor").onchange=refresh;
  select("general");
  if(profileBridge && typeof profileBridge.modelProfiles==="function"){
    void profileBridge.modelProfiles().then(result=>{
      if(disposed)return;
      profileVault=result;
      for(const channel of channels){
        const saved=result.profiles[channel];
        if(saved && !touchedProfiles.has(channel) && (!world.game?.models[channel]||channel==="wish"&&world.game.sharingWish))applyModelProfile(channel,saved);
      }
      refresh();
    }).catch(()=>{ /* Do not fall back to browser storage. */ });
  }
  return { node, sound, refresh, select,focusVoice:center.focusVoice,focusWish,shareWish,get category(){return active;},
    previewLoad:()=>windowView.previewFile("load"),handleKey:(e:KeyboardEvent)=>windowView.handleKey(e),
    // Invalidate even a file already being read. Cancelling shutdown must not
    // turn a late native reply into an import on the resumed timeline.
    prepareClose(){importGeneration++;return pendingRun;}, destroy() {
    disposed = true;
    for (const id of [...channels,...allTasks.map(task=>"task-"+task)]) input(id + "-key").value = "";
    modelDebug?.destroy();
    sound.destroy();
    appearance.destroy();
    node.remove();
  }};
}
