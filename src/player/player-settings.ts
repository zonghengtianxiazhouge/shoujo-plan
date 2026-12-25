import { stampTime } from "./folio-elements.ts";
import { windGeneral, windSaves, windSettings } from "./wind-settings.ts";
import { wing } from "./scene-frame.ts";
import { bindModelCenter,modelCenterHTML } from "./model-center.ts";
import { icon } from "./icons.ts";
import { modelDiagnosticsAvailable } from "../model/diagnostics.ts";
import { createModelDiagnosticsPanel } from "./model-diagnostics-panel.ts";
import { desktopBridge, desktopDocument } from "../adapters/desktop-client.ts";
import { matchesModelProfile, savedModelCredential } from "../adapters/model-profile.ts";
import type { ModelCredential, ModelProfile, ModelProfileInput, ModelProfiles } from "../adapters/model-profile.ts";
import { discoverProviderModels, providerPresets, protocolLabels, protocols } from "../adapters/provider-api.ts";
import type { ModelEffort, ModelProtocol, ProviderConnection } from "../adapters/provider-api.ts";
import type { Channel, ProviderTask, TaskConnections } from "../app/mio-connection.ts";
import { TownSaveError } from "../content/town/simulation.ts";
import { hasPrivateText } from "../core/private-text.ts";
import { DAY_MS, maxClockRate } from "../core/clock.ts";
import type { Observation } from "../observation/types.ts";
import { createAppearance } from "./appearance.ts";
import type { Motion, TextSize, Theme } from "./appearance.ts";
import { downloadFile, pageSection, setText } from "./reading-pages.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { createLiquidNavigation } from "./liquid-navigation.ts";
import { recentDialogueWindow } from "../interaction/recent-dialogue.ts";

const categories = [
  ["general","常规"], ["models","模型"], ["appearance","外观"], ["saves","存档"], ["advanced","高级"],
] as const;
type Category = typeof categories[number][0];
const categoryGlyph={general:"clock",models:"stars",appearance:"palette",saves:"disk",advanced:"sliders"} as const;
const channels = ["ordinary","wish"] as const;
const rateChannels = ["online","offline"] as const;
const taskRows = {
  ordinary:[["understand","理解"],["express","表达"],["daily","日记与整理"],["story","候选故事"]],
  wish:[["plan","神谕解析"],["verify","神谕验证"]],
} as const;
const allTasks=[...taskRows.ordinary,...taskRows.wish].map(([task])=>task);

function providerOptions(inherit=false) {
  return (inherit?'<option value="inherit">沿用默认服务</option>':"")+
    Object.entries(providerPresets).map(([id,preset])=>`<option value="${id}">${preset.label}</option>`).join("")+
    '<option value="custom">自定义</option>';
}
function protocolOptions() {
  return protocols.map(id=>`<option value="${id}">${protocolLabels[id]}</option>`).join("");
}
const selectableEfforts = ["default","low","medium","high","xhigh","max"] as const satisfies readonly ModelEffort[];
function effortField(id:string,task=false) {
  const field=`<label class="settings-field"><span>思考等级</span><select id="${id}-effort">
    ${selectableEfforts.filter(v=>v!=="medium"||id==="task-understand").map(value=>`<option value="${value}">${value}</option>`).join("")}</select></label>`;
  return task?`<label class="settings-toggle"><input type="checkbox" id="${id}-effort-override"><span>单独设置思考等级</span></label>
    <div id="${id}-effort-field" hidden>${field}</div>`:field;
}
function addressFields(id:string,initial="") {
  return `<label class="settings-field"><span>请求格式</span><select id="${id}-protocol">${protocolOptions()}</select></label>
    <label class="settings-field"><span>API 基础地址</span><input id="${id}-base" value="${initial}"
      placeholder="https://example.com/v1" maxlength="384" spellcheck="false" autocomplete="off"></label>
    <label class="settings-field"><span>API Key</span><input id="${id}-key" type="password" autocomplete="off" spellcheck="false"></label>`;
}
function listFields(id:string) {
  return `<datalist id="${id}-available"></datalist>
    <div class="settings-actions">
      ${id==="task-understand"?'<button type="button" id="fill-terra" hidden>填入 Terra 中档</button>':""}
      <button type="button" id="${id}-fetch-models">获取模型列表</button></div>
    <p id="${id}-model-list-note" class="settings-help" role="status">也可以直接填写模型 ID。</p>`;
}
function taskFields(channel:Channel,task:ProviderTask,label:string) {
  const id="task-"+task;
  return `<details class="settings-tasks"><summary>${label}</summary>
    ${task==="understand"?'<p class="settings-help">推荐 Terra 中档。这里选用 OpenAI 官方的 gpt-6.1-terra 或 gpt-6-luna 时，会发送最近几句对话和候选回忆，可能包括澪记下的原话。怎么接话仍由表达模型决定。</p>':""}
    <label class="settings-field"><span>服务商</span><select id="${id}-provider">${providerOptions(true)}</select></label>
    <div id="${id}-address" hidden>${addressFields(id)}</div>
    <label class="settings-field"><span>模型 ID</span><input id="${id}-model" data-task="${task}"
      list="${channel}-available" maxlength="192" placeholder="${task==="story"?"留空使用本地剧情":"留空沿用默认模型"}" autocomplete="off" spellcheck="false"></label>
    ${effortField(id,true)}${listFields(id)}</details>`;
}
function modelSection(channel: Channel, title: string) {
  return `<section class="settings-group"><h3>${title}</h3>
    <label class="settings-field"><span>服务商预设</span><select id="${channel}-provider">${providerOptions()}</select></label>
    ${addressFields(channel,providerPresets.deepseek.baseURL)}
    <label class="settings-field"><span>默认模型 ID</span><input id="${channel}-model" value="deepseek-flash"
      list="${channel}-available" maxlength="192" spellcheck="false" autocomplete="off"></label>
    ${effortField(channel)}${listFields(channel)}
    <details class="settings-tasks"><summary>单独配置各任务</summary>
      <p class="settings-help">各任务可单独选服务、模型和思考等级。等级选 default 时由服务商决定；未勾选单独设置时，使用本组的等级。候选故事留空时使用本地规则。</p>
      ${taskRows[channel].map(([task,label])=>taskFields(channel,task,label)).join("")}</details>
    ${channel==="ordinary"?`<label class="settings-toggle"><input type="checkbox" id="pair-online"><span>同学生活 · 四人试读</span></label>
    <p class="settings-help">普通学校新局只为澪联网写日记。首次勾选后，另外三人的日记也按各自设置联网。观察和快进会额外调用表达模型，每人每天至多七次选择（独立修订另计，不含日记和与玩家交流）。会发送本人的见闻、人格与私人思绪。读档后，已开启过的局仍会在联网交流与日记中使用这些材料；重新勾选才会继续自主思考。</p>
    <p class="settings-help">学校日结默认由本地规则挑选机会。单独配置「候选故事」后，才会将相关亲历与公开对话交给该模型判断是否跟进。没有新机会时不请求。</p>`:""}
    <div id="${channel}-local-settings" hidden>
      <label class="settings-toggle"><input type="checkbox" id="${channel}-remember"><span>记住本机模型设置</span></label>
      <p id="${channel}-remember-note" class="settings-help" role="status"></p>
      <div class="settings-actions">
        <button type="button" id="${channel}-restore">恢复已记住的设置</button>
        <button type="button" id="${channel}-forget">忘记本机设置</button>
      </div>
    </div>
    <div class="settings-actions"><button type="button" class="settings-primary" id="${channel}-connect">验证并连接</button>
      <button type="button" id="${channel}-off">离线模式</button></div>
    <output id="${channel}-status" class="settings-model-status" role="status"></output></section>`;
}

function appearanceChoices(name: string, label: string, values: readonly (readonly [string,string])[]) {
  return `<fieldset class="settings-choice-group"><legend>${label}</legend><div class="settings-segment">
    ${values.map(([value,caption]) => `<label><input type="radio" name="${name}" value="${value}"><span>${caption}</span></label>`).join("")}
  </div></fieldset>`;
}

const sections: Record<Category,string> = {
  general: `<section class="clock-section"><header><h3>时间流逝</h3><time id="settings-clock"></time><i class="leaf-marker">${wing}</i></header>
    <div class="clock-row"><strong>世界时钟</strong><span id="tick-state"></span><button type="button" id="pause-world">暂停时间</button></div>
    ${rateChannels.map(channel=>`<div class="rate-stepper">
      <label for="${channel}-rate">${channel==="online"?"在线":"离线"}倍率</label>
      <span>0 – ${maxClockRate[channel]} 倍</span>
      <button type="button" id="${channel}-down" aria-label="降低${channel==="online"?"在线":"离线"}倍率">−</button>
      <div><input id="${channel}-rate" type="number" min="0" max="${maxClockRate[channel]}" step="0.001" required><b>×</b></div>
      <button type="button" id="${channel}-up" aria-label="提高${channel==="online"?"在线":"离线"}倍率">＋</button>
    </div>`).join("")}
    <p class="settings-help">离开后按离线倍率推进，单次最多补算七个游戏日。不连接模型也能继续生活，尚未生成的日记会保留。</p></section>
    <section class="sight-section"><label for="transparent-mode">${icon("observe")}全知视角</label>
      <p class="settings-help">开启后，可查看澪的身心状态、人际关系与相关记录。</p>
      <span id="sight-status"></span><input type="checkbox" id="transparent-mode" role="switch"></section>
    <section class="advance-section"><h3>推进时间</h3>
      <button type="button" id="advance-hour">推进一小时</button><button type="button" id="advance-day">推进一天并写日记</button></section>`,
  models: `${modelCenterHTML}<div id="mc-routes"><p class="settings-intro" id="model-setting-intro">默认离线模式。验证模型或实际调用可能产生费用。密钥与交流内容仅发往你选择的服务；密钥不保存，刷新或读档后需重新连接。</p>
    ${modelSection("ordinary","交流与日记")}${modelSection("wish","神谕解析")}</div>`,
  appearance: `<section class="settings-group"><h3>阅读外观</h3>
    ${appearanceChoices("theme","主题",[["light","浅色"],["dark","深色"],["system","跟随系统"]])}
    ${appearanceChoices("text-size","文字大小",[["standard","标准"],["large","大字"]])}
    ${appearanceChoices("motion","界面动效",[["full","完整"],["reduced","减少"]])}
    <p class="settings-help">系统开启减少动态效果时，会优先沿用系统设置。</p></section>
    <section class="settings-group"><h3>背景图片</h3><p id="wallpaper-state"></p>
      <p class="settings-help">选择本机的 PNG、JPEG 或 WebP 图片，上限 2 MB。</p>
      <div class="settings-actions"><label class="settings-file">选择图片<input id="wallpaper-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
      <button type="button" id="clear-wallpaper">移除背景</button></div></section>`,
  saves: `<section class="settings-group"><h3>存档管理</h3>
    <p>将此刻的世界保存到文件。读取存档会从当时分出一条时间线。此前的生活可在档案中回顾，模型连接需要重新建立。</p>
    <div class="settings-actions"><button type="button" class="settings-primary" id="save-file">保存存档</button>
      <label class="settings-file">读取存档<input id="load-file" type="file" accept=".json,application/json"></label></div></section>
    <section class="settings-group"><h3>进度保留</h3><p class="settings-help">浏览器会保留当前进度，方便下次在这里继续。这不会创建独立存档。</p>
      <p id="cache-status" role="status" hidden></p><button type="button" id="restore-cache" hidden>用当前进度恢复进度保留</button></section>`,
  advanced: `<section class="settings-group"><h3>扩展权能</h3>
    <label class="settings-toggle"><input id="extensions-enabled" type="checkbox"><span>启用扩展权能</span></label>
    <p class="settings-help">扩展项需要单独授权。这个开关随存档保存。</p></section>
    <details id="decision-debug" class="settings-group" hidden><summary>开发者调试：行动判定</summary><p>仅供检查模拟结果，不影响澪的选择。</p>
      <label>人物 <select id="debug-actor"></select></label><pre id="debug-decision"></pre></details>`,
};

const disable = (element: HTMLButtonElement | HTMLInputElement, value: boolean) => {
  if (element.disabled !== value) element.disabled = value;
};

export function createSettingsPage(world: PlayerRuntime, getView: () => Observation, changed: (kind: "load" | "update") => void,wind=false) {
  const node = pageSection("settings");
  node.classList.add("settings-page");
  node.setAttribute("aria-label","设置");
  const order=wind?[categories[0],categories[2],categories[1],categories[4],categories[3]]:categories;
  const body=wind?{...sections,general:windGeneral,saves:windSaves}:sections;
  node.innerHTML = `<div class="${wind?"wind-board":"settings-layout"}">
    ${wind?'<h2 class="wind-heading">设置</h2>':""}
    <div class="${wind?"wind-tabs":"settings-menu"}" role="tablist" aria-label="设置分类">
    ${order.map(([key,label]) => `<button type="button" id="settings-tab-${key}" role="tab" data-settings-category="${key}"
      ${wind&&key==="saves"?"hidden":""} aria-controls="settings-${key}">${wind?"":icon(categoryGlyph[key])}${label}</button>`).join("")}</div>
    <div class="${wind?"wind-body":"settings-content"}"><p id="settings-note" role="status"></p>
    ${order.map(([key]) => `<div id="settings-${key}" role="tabpanel" aria-labelledby="settings-tab-${key}">${body[key]}</div>`).join("")}
    </div></div>`;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => node.querySelector<T>("#" + id)!;
  const input = (id: string) => el<HTMLInputElement>(id);
  const button = (id: string) => el<HTMLButtonElement>(id);
  const tabs = Array.from(node.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([hidden])'));
  const radioInputs = Array.from(node.querySelectorAll<HTMLInputElement>(".settings-segment input"));
  const appearance = createAppearance();
  const modelDebug=modelDiagnosticsAvailable?createModelDiagnosticsPanel(()=>world.game?.diagnostics):undefined;
  if(modelDebug) el("mc-routes").append(modelDebug.node);
  const narrow = matchMedia("(max-width: 760px), (max-height: 520px)");
  const updateOrientation = () => el("settings-tab-general").parentElement!.setAttribute("aria-orientation", wind || narrow.matches ? "horizontal" : "vertical");
  const notices: Partial<Record<Category,string>> = {};
  const scroll: Partial<Record<Category,number>> = {};
  const dirtyRates = new Set<string>();
  let active: Category = "general";
  let pending: Category | undefined;
  let pendingRun: Promise<void> | undefined;
  let connecting: Channel | undefined;
  let discovering: Channel | undefined;
  let profileVault: ModelProfiles | undefined;
  const touchedProfiles = new Set<Channel>();
  let profileBridge: ReturnType<typeof desktopBridge>;
  if(desktopDocument()) {
    try { profileBridge=desktopBridge(); }
    catch { /* The player still works offline when the desktop bridge isn't available. */ }
  }
  let currentGame = world.game;
  let disposed = false;
  let pickingWallpaper = false;
  let wallpaperSequence = 0;
  let debugWorld=world.game,debugStamp="";
  const glassTabs = wind?undefined:createLiquidNavigation(node.querySelector<HTMLElement>(".settings-menu")!,
    tabs.map(tab=>({id:tab.dataset.settingsCategory!,node:tab})),()=>active,select);
  if(world.recentDialogueTurns!==undefined) {
    const group=document.createElement("section");
    group.className="settings-group";
    group.innerHTML=`<h3>近期对话 · R 系列试验</h3>
      <label class="settings-field"><span>保留的完整轮数</span>
        <input id="recent-dialogue-turns" type="number" min="${recentDialogueWindow.min}" max="${recentDialogueWindow.max}" step="1" required></label>
      <p class="settings-help">空间不足时，先少送远期资料，再少送几轮旧对话。原始对话不会删除。</p>`;
    el("settings-models").prepend(group);
    const field=input("recent-dialogue-turns");
    field.value=String(world.recentDialogueTurns);
    field.onchange=()=>{
      if(!field.reportValidity())return;
      void run("models",()=>{
        const turns=field.valueAsNumber;
        const saved=world.setRecentDialogueTurns(turns);
        return saved?`近期对话目标设为 ${turns} 轮。`:`本次目标为 ${turns} 轮；浏览器未保存这个设置。`;
      });
    };
  }

  function safeIssue(error:unknown,fallback:string){
    if(!(error instanceof Error) || error.message.length>130 || hasPrivateText(error.message) || /https?:|[\n\r{}<>]/i.test(error.message))return fallback;
    return error.message;
  }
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
      owner = node.querySelector<HTMLElement>(wind?".wind-body":".settings-content")!;
      scroll[active] = owner.scrollTop;
    }
    active = next;
    node.dataset.section=active;
    if(wind){
      el("settings-saves").hidden=active!=="saves";
      if(active==="saves")windowView?.previewFile("save");
      if(active==="general")windowView?.focusTime();
      setText(node.querySelector(".wind-heading")!,active==="saves"?"存读档":"设置");
    }
    for (const tab of tabs) {
      const key = tab.dataset.settingsCategory!;
      const selected = key === active;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute("aria-selected", String(selected));
      el("settings-" + key).hidden = !selected;
    }
    glassTabs?.sync();
    setText(el("settings-note"), notices[active] ?? "");
    if (owner) owner.scrollTop = scroll[active] ?? 0;
    refresh();
  }

  for (const [index, tab] of tabs.entries()) {
    tab.onclick = () => select(tab.dataset.settingsCategory!);
    tab.onkeydown = event => {
      let destination: number;
      if (event.key === "Home") destination = 0;
      else if (event.key === "End") destination = tabs.length - 1;
      else if (event.key === (wind||narrow.matches ? "ArrowRight" : "ArrowDown")) destination = (index + 1) % tabs.length;
      else if (event.key === (wind||narrow.matches ? "ArrowLeft" : "ArrowUp")) destination = (index + tabs.length - 1) % tabs.length;
      else return;
      event.preventDefault();
      const target = tabs[destination]!;
      select(target.dataset.settingsCategory!);
      target.focus();
    };
  }
  updateOrientation();
  narrow.addEventListener("change",updateOrientation);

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

  const windowView=wind?windSettings(node,getView,(channel,rate)=>{
    const field=input(channel+"-rate");
    if(field.disabled||pending||world.busy)return;
    if(channel==="online"&&rate===0){
      if(!getView().paused)button("pause-world").click();
      return;
    }
    field.value=String(rate);dirtyRates.delete(channel);field.removeAttribute("aria-invalid");
    void run("general",()=>{
      const feedback=world.submit({type:"rate",channel,rate});
      if(!feedback.accepted)return feedback.text;
      if(channel==="online"&&getView().paused)world.submit({type:"pause",paused:false});
      return "";
    });
  }):undefined;
  input("transparent-mode").onchange=()=>{
    world.setTransparent(input("transparent-mode").checked);
    changed("update");
  };
  button("pause-world").onclick = () => { void run("general",() => world.submit({type:"pause",paused:!getView().paused}).text); };
  for (const channel of rateChannels) {
    const field = input(channel + "-rate");
    for(const delta of [-1,1]){
      button(channel+(delta<0?"-down":"-up")).onclick=()=>{
        if(field.disabled||!field.validity.valid)return;
        const value=Math.max(0,Math.min(maxClockRate[channel],field.valueAsNumber+delta));
        field.value=String(Number(value.toFixed(3)));
        field.dispatchEvent(new Event("change"));
      };
    }
    field.oninput = () => { dirtyRates.add(channel); field.removeAttribute("aria-invalid"); };
    field.onchange = () => {
      if (!field.validity.valid) {
        field.setAttribute("aria-invalid","true");
        notice("general",`请输入 0 到 ${maxClockRate[channel]} 之间的倍率，最多三位小数。`);
        return;
      }
      const rate = field.valueAsNumber;
      void run("general",() => {
        const feedback = world.submit({type:"rate",channel,rate});
        if (feedback.accepted) dirtyRates.delete(channel);
        return wind&&feedback.accepted?"":feedback.text;
      });
    };
    field.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); field.blur(); } };
  }
  for (const [id,delta,done] of [
    ["advance-hour",DAY_MS / 24,"已推进一小时。"],
    ["advance-day",DAY_MS,"已推进一天，可在「日记」按日期阅读。"],
  ] as const) {
    button(id).onclick = () => { void run("general", async () => {
      await world.advanceTime(delta);
      return done;
    },"正在推进时间…"); };
  }

  const listHelp="也可以直接填写模型 ID。";
  const choices=(id:string, field:"provider"|"protocol"|"effort")=>el<HTMLSelectElement>(id+"-"+field);
  const effort=(id:string)=>choices(id,"effort").value as typeof selectableEfforts[number];
  const connection=(id:string):ProviderConnection=>({
    protocol:choices(id,"protocol").value as ModelProtocol,baseURL:input(id+"-base").value.trim(),
    ...(!id.startsWith("task-") || input(id+"-effort-override").checked?{effort:effort(id)}:{}),
  });
  function clearList(id:string) {
    el(id+"-available").replaceChildren();
    setText(el(id+"-model-list-note"),listHelp);
  }
  function applyProvider(id:string, presetID:keyof typeof providerPresets) {
    const preset=providerPresets[presetID];
    choices(id,"provider").value=presetID;
    choices(id,"protocol").value=preset.protocol;
    if(!id.startsWith("task-"))choices(id,"effort").value="default";
    input(id+"-base").value=preset.baseURL;
    input(id+"-model").value=preset.model;
    input(id+"-key").value="";
    clearList(id);
  }
  function resetTask(task:ProviderTask, resetEffort=true) {
    const id="task-"+task;
    choices(id,"provider").value="inherit";
    choices(id,"protocol").value="chat";
    if(resetEffort){
      choices(id,"effort").value="default";
      input(id+"-effort-override").checked=false;
      el(id+"-effort-field").hidden=true;
    }
    for(const field of ["base","key","model"])input(id+"-"+field).value="";
    el(id+"-address").hidden=true;
    input(id+"-model").setAttribute("list",(task==="plan"||task==="verify"?"wish":"ordinary")+"-available");
    clearList(id);
  }
  function readModelProfile(channel:Channel):ModelProfileInput {
    const row=(id:string,separate:boolean)=>{
      const level=id===channel||input(id+"-effort-override").checked?effort(id):undefined;
      const {protocol,baseURL}=connection(id);
      return {
        model:input(id+"-model").value.trim(),
        ...(level===undefined?{}:{effort:level}),
        ...(separate?{provider:{preset:choices(id,"provider").value,protocol,baseURL},
          key:input(id+"-key").value.trim()}:{}),
      };
    };
    const root=row(channel,true);
    const tasks:ModelProfileInput["tasks"]={};
    for(const [task] of taskRows[channel]){
      const id="task-"+task, data=row(id,choices(id,"provider").value!=="inherit");
      if(data.provider||data.model||data.effort!==undefined)tasks[task]=data;
    }
    return {root:{...root,key:root.key!},tasks};
  }
  bindModelCenter(node,readModelProfile,()=>notice("models",""),()=>Boolean(pending||world.busy||channels.some(c=>world.game?.models[c])));
  function applyModelProfile(channel:Channel,saved:ModelProfile) {
    const apply=(id:string,row:ModelProfile["root"]|ModelProfile["tasks"][ProviderTask])=>{
      if(!row)return;
      const {provider}=row;
      if(provider){
        choices(id,"provider").value=provider.preset==="custom"||Object.hasOwn(providerPresets,provider.preset)?provider.preset:"custom";
        choices(id,"protocol").value=provider.protocol;
        input(id+"-base").value=provider.baseURL;
      }
      input(id+"-model").value=row.model;
      choices(id,"effort").value=row.effort??"default";
      if(id!==channel){
        input(id+"-effort-override").checked=row.effort!==undefined;
        el(id+"-effort-field").hidden=row.effort===undefined;
        el(id+"-address").hidden=!provider;
        input(id+"-model").setAttribute("list",(provider?id:channel)+"-available");
      }
      input(id+"-key").value="";
      clearList(id);
    };
    for(const [task] of taskRows[channel])resetTask(task);
    apply(channel,saved.root);
    for(const [task] of taskRows[channel])apply("task-"+task,saved.tasks[task]);
    input(channel+"-remember").checked=false;
  }
  function hasTypedKey(profile:ModelProfileInput) {
    return Boolean(profile.root.key)||Object.values(profile.tasks).some(row=>Boolean(row.key));
  }
  function activeProfile(channel:Channel,input=readModelProfile(channel)) {
    const saved=profileVault?.profiles[channel];
    return saved && !hasTypedKey(input) && matchesModelProfile(input,saved)?saved:undefined;
  }
  function profileDiscoveryKey(channel:Channel,id:string):ModelCredential {
    const typed=input(id+"-key").value.trim();
    const saved=activeProfile(channel);
    return saved?savedModelCredential(channel,saved,id===channel?"root":id.slice(5) as ProviderTask):typed;
  }
  function openAIListener(){
    const preset=choices("task-understand","provider").value;
    return (preset==="inherit"?choices("ordinary","provider").value:preset)==="openai";
  }
  // Populate two fields, never switch an endpoint, carry a key to another
  // service, connect, or change a running profile on behalf of the player.
  button("fill-terra").onclick=()=>{
    const id="task-understand",model=input(id+"-model");
    if(model.disabled||!openAIListener())return;
    model.value="gpt-6.1-terra";
    const override=input(id+"-effort-override");
    override.checked=true;
    choices(id,"effort").value="medium";
    override.dispatchEvent(new Event("change",{bubbles:true}));
    model.dispatchEvent(new Event("input",{bubbles:true}));
    setText(el(id+"-model-list-note"),"仅填写设置不会联网。验证并连接后才会生效。");
  };
  function bindProvider(id:string,channel:Channel) {
    const isTask=id!==channel;
    const listField=el<HTMLDataListElement>(id+"-available");
    const select=choices(id,"provider");
    if(isTask){
      const override=input(id+"-effort-override");
      override.onchange=()=>{el(id+"-effort-field").hidden=!override.checked;};
    }
    select.onchange=()=>{
      const value=select.value;
      if(value==="inherit" && isTask)resetTask(id.slice(5) as ProviderTask,false);
      else if(Object.hasOwn(providerPresets,value))applyProvider(id,value as keyof typeof providerPresets);
      else {input(id+"-key").value="";clearList(id);}
      if(isTask)el(id+"-address").hidden=value==="inherit";
      if(isTask)input(id+"-model").setAttribute("list",(value==="inherit"?channel:id)+"-available");
      else for(const [task] of taskRows[channel])if(choices("task-"+task,"provider").value==="inherit")clearList("task-"+task);
    };
    const changeAddress=()=>{
      select.value="custom";input(id+"-key").value="";clearList(id);
    };
    choices(id,"protocol").onchange=changeAddress;
    input(id+"-base").oninput=changeAddress;
    input(id+"-key").oninput=()=>clearList(id);
    button(id+"-fetch-models").onclick=()=>{
      if(pending||world.busy||world.ended)return;
      const from=isTask&&select.value==="inherit"?channel:id;
      const config=connection(from), key=profileDiscoveryKey(channel,from), gameAtStart=world.game;
      void run("models",async()=>{
        discovering=channel;
        setText(el(id+"-model-list-note"),"正在读取模型列表…");
        try{
          const models=await discoverProviderModels(config,key);
          if(disposed||gameAtStart!==world.game)return "";
          const destination=from===id?listField:el(from+"-available");
          destination.replaceChildren(...models.map(model=>new Option(model,model)));
          if(!input(id+"-model").value&&models.length===1)input(id+"-model").value=models[0]!;
          const message=models.length?`找到 ${models.length} 个模型，可在模型 ID 输入框选择。`:"服务未列出模型，请手动填写模型 ID。";
          setText(el(id+"-model-list-note"),message);return message;
        }catch(error){
          clearList(from);
          const message=(safeIssue(error,"读取模型列表失败"))+"。仍可手动填写模型 ID。";
          setText(el(id+"-model-list-note"),message);return message;
        }finally{discovering=undefined;}
      });
    };
  }
  for (const channel of channels) {
    bindProvider(channel,channel);
    for(const [task] of taskRows[channel])bindProvider("task-"+task,channel);
    for(const id of [channel,...taskRows[channel].map(([task])=>"task-"+task)]){
      for(const field of ["provider","protocol","base","model","key","effort",...(id===channel?["remember"]:["effort-override"])]){
        const control=el(id+"-"+field);
        for(const event of ["input","change"])control.addEventListener(event,()=>{
          touchedProfiles.add(channel);
          if(field!=="remember" && profileVault?.profiles[channel])input(channel+"-remember").checked=false;
          queueMicrotask(refresh); // Wait until existing preset/address handlers finish.
        });
      }
    }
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
      input(channel+"-remember").checked=false;
      if(!world.ended && world.game?.models[channel])await world.interact(game=>{
        game.disconnect(channel);
        if(channel==="ordinary")world.activate();
      });
      return "已忘记这组设置和密钥。另一组不受影响。";
    },"","update",true);};
    button(channel + "-connect").onclick = () => {
      if (world.busy || pending || world.ended) return;
      const keyField = input(channel + "-key");
      const details=readModelProfile(channel), saved=activeProfile(channel,details);
      const retain=profileVault?.available && input(channel+"-remember").checked && !saved;
      const existing=profileVault?.profiles[channel];
      if(!saved && existing && (!details.root.key && existing.root.hasKey ||
        taskRows[channel].some(([task])=>details.tasks[task]?.provider && existing.tasks[task]?.hasKey && !details.tasks[task]?.key))){
        notice("models","这组设置有变化；请重新填写仍在用的密钥，或恢复已记住的设置。");return;
      }
      const key:ModelCredential=saved?savedModelCredential(channel,saved,"root"):details.root.key;
      const provider = connection(channel);
      const model = input(channel + "-model").value.trim();
      const overrides:TaskConnections={};
      for(const [task] of taskRows[channel]){
        const id="task-"+task, separate=choices(id,"provider").value!=="inherit";
        const selected=input(id+"-model").value.trim(), level=input(id+"-effort-override").checked?effort(id):undefined;
        if(separate||selected||level!==undefined)overrides[task]={
          ...(selected?{model:selected}:{}), ...(level===undefined?{}:{effort:level}),
          ...(separate?{provider:connection(id),key:saved?savedModelCredential(channel,saved,task):details.tasks[task]?.key??""}:{}),
        };
      }
      const beginSchool=channel==="ordinary"&&input("pair-online").checked;
      void run("models", async () => {
        connecting = channel;
        let settingNote="";
        try {
          await world.interact(async game => {
            await game.connect(channel,model,key,undefined,provider,overrides,retain?async()=>{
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
            keyField.value = "";
            for(const [task] of taskRows[channel])input("task-"+task+"-key").value="";
            if (channel === "ordinary") {
              if(beginSchool){game.enablePairs();input("pair-online").checked=false;settingNote+="同学生活已启用。";}
              world.activate();
            }
          },channel === "ordinary");
        } finally { connecting = undefined; }
        return "模型已连接。"+settingNote;
      },"正在验证模型服务…");
    };
    button(channel + "-off").onclick = () => { void run("models", async () => {
      await world.interact(game => {
        game.disconnect(channel);
        if (channel === "ordinary") world.activate();
      });
      return "已启用离线示例。";
    }); };
  }

  const applied = (stored: boolean, message: string) => {
    notice("appearance", stored ? message : "此页已应用更改。浏览器未能保存外观偏好，刷新后会沿用先前的设置。");
    refresh();
  };
  for (const radio of radioInputs) radio.onchange = () => {
    if (!radio.checked) return;
    const stored = radio.name === "theme" ? appearance.setTheme(radio.value as Theme) :
      radio.name === "text-size" ? appearance.setTextSize(radio.value as TextSize) : appearance.setMotion(radio.value as Motion);
    applied(stored,"已更新阅读外观。");
  };
  input("wallpaper-file").onchange = async event => {
    const picker = event.currentTarget as HTMLInputElement;
    const file = picker.files?.[0];
    picker.value = "";
    if (!file) return;
    const sequence = ++wallpaperSequence;
    pickingWallpaper = true;
    notice("appearance","正在读取图片…");
    refresh();
    try {
      const stored = await appearance.setWallpaper(file);
      if (stored !== undefined && sequence === wallpaperSequence && !disposed) applied(stored,"已更新背景图片。");
    } catch (error) {
      if (sequence === wallpaperSequence && !disposed) notice("appearance",safeIssue(error,"未能读取这张图片。"));
    } finally {
      if (sequence === wallpaperSequence && !disposed) { pickingWallpaper = false; refresh(); }
    }
  };
  button("clear-wallpaper").onclick = () => {
    ++wallpaperSequence;
    pickingWallpaper = false;
    applied(appearance.clearWallpaper(),"已移除背景图片。");
  };

  button("save-file").onclick = () => { void run("saves",async () => {
    return await downloadFile("少女计划-朝仓澪存档.json",world.save()) ? "已导出这一刻的存档。" : null;
  }); };
  function loadSelected(read:()=>Promise<string|null>) {
    void run("saves", async () => {
      const source = await read();
      if (source===null) return null;
      if (disposed || world.busy) throw new Error("当前操作还在处理，请稍后再读档。");
      try { world.load(source); }
      catch (error) {
        const reason = error instanceof TownSaveError ? error.message : "文件损坏或所属世界不匹配";
        throw new Error("未能读取文件，" + reason + "。当前进度已保留。");
      }
      return "读档成功。";
    },"正在读取存档…","load");
  }
  if (desktopDocument()) {
    input("load-file").onclick = event => {
      event.preventDefault();
      loadSelected(async () => {
        try { return await desktopBridge()!.importJson(); }
        catch { throw new Error("未能打开文件，当前进度已保留。"); }
      });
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

  const developerDebug=new URLSearchParams(location.search).get("debug")==="1";

  function refresh() {
    if (disposed) return;
    const game = world.game;
    const view = getView();
    modelDebug?.refresh();
    if (game !== currentGame) {
      currentGame = game;
      dirtyRates.clear();
      input("pair-online").checked=false;
      for (const channel of channels) {
        applyProvider(channel,"deepseek");
      }
      for (const task of allTasks)resetTask(task);
      touchedProfiles.clear();
      for(const channel of channels){
        input(channel+"-remember").checked=false;
        const saved=profileVault?.profiles[channel];
        if(saved)applyModelProfile(channel,saved);
      }
      for (const channel of rateChannels) input(channel + "-rate").removeAttribute("aria-invalid");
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
    for (const channel of rateChannels) {
      const field = input(channel + "-rate"), value = String(channel === "online" ? view.rate : view.offlineRate);
      if (!dirtyRates.has(channel) && field.value !== value) field.value = value;
      disable(field,world.ended || world.catchingUp);
      disable(button(channel+"-down"),field.disabled||field.valueAsNumber<=0);
      disable(button(channel+"-up"),field.disabled||field.valueAsNumber>=maxClockRate[channel]);
    }
    if(!wind){
      stampTime(el("settings-clock"),view.time,view.weatherLabel);
      setText(el("tick-state"),view.paused?"已暂停":"流逝中");
    }
    setText(el("sight-status"),world.transparent?(wind?"开":"开启"):(wind?"关":"关闭"));
    button("pause-world").dataset.paused=String(view.paused);
    setText(button("pause-world"),view.paused ? "继续时间" : "暂停时间");
    for (const id of ["pause-world","advance-hour","advance-day"]) disable(button(id),locked || world.catchingUp);
    for (const channel of channels) {
      const connected = game?.models[channel] ?? "";
      const frozen = world.ended || Boolean(connected) || connecting === channel || discovering === channel;
      if(channel==="ordinary"){
        const optIn=input("pair-online");
        if(!game?.canEnablePairs)optIn.checked=false;
        disable(optIn,frozen||!game?.canEnablePairs);
      }
      for(const id of [channel,...taskRows[channel].map(([task])=>"task-"+task)]){
        for(const field of ["provider","protocol","effort"] as const)choices(id,field).disabled=frozen;
        for(const field of ["base","key","model"])disable(input(id+"-"+field),frozen);
        if(id!==channel)disable(input(id+"-effort-override"),frozen);
        if(id==="task-understand"){
          const fill=button("fill-terra");
          fill.hidden=!openAIListener();
          disable(fill,frozen||locked||!game);
        }
        disable(button(id+"-fetch-models"),locked || !game || Boolean(connected));
      }
      disable(button(channel + "-connect"),locked || !game || Boolean(connected));
      disable(button(channel + "-off"),locked || !connected);
      const saved=profileVault?.profiles[channel], damaged=profileVault?.unreadable.includes(channel);
      const current=readModelProfile(channel);
      const matching=Boolean(saved && matchesModelProfile(current,saved));
      const savedInUse=matching && !hasTypedKey(current);
      el(channel+"-local-settings").hidden=!profileVault?.available && !damaged;
      disable(input(channel+"-remember"),locked || frozen || savedInUse || !profileVault?.available);
      const restore=button(channel+"-restore"), forget=button(channel+"-forget");
      restore.hidden=!saved;
      forget.hidden=!saved && !damaged;
      disable(restore,locked || Boolean(connected) || savedInUse);
      disable(forget,working);
      setText(el(channel+"-remember-note"),damaged?"无法读取旧设置。可先忘记，再重新连接。":
        savedInUse?"已在本机记住，读档或重开后点连接即可，无需重填密钥。":
        saved?"未沿用已记住的密钥。这次连接不会替换原设置，除非重新勾选「记住本机模型设置」。":
        "验证成功后加密保存在本机，只在此 Windows 用户下可用，不写入存档。");
      setText(button(channel+"-connect"),savedInUse?"验证并重新连接":"验证并连接");
      setText(el(channel + "-status"),game?.status[channel] ?? "离线示例");
    }
    const appearanceValue = appearance.value;
    for (const radio of radioInputs) {
      const value = radio.name === "theme" ? appearanceValue.theme : radio.name === "text-size" ? appearanceValue.textSize : appearanceValue.motion;
      if (radio.checked !== (radio.value === value)) radio.checked = radio.value === value;
    }
    disable(button("clear-wallpaper"),!appearanceValue.wallpaper && !pickingWallpaper);
    setText(el("wallpaper-state"),appearanceValue.wallpaper ? "已使用本地图片" : "默认背景");
    disable(button("save-file"),working);
    disable(input("load-file"),working);
    const restore = button("restore-cache");
    restore.hidden = !world.canRecoverCache;
    disable(restore,working);
    const cache = el("cache-status");
    setText(cache,world.notice);
    cache.hidden = !world.notice;
    const extensions = input("extensions-enabled");
    disable(extensions,locked || !game);
    if (active === "advanced" && game) extensions.checked = game.powers().extensions;
    windowView?.refresh();
  }

  el("decision-debug").addEventListener("toggle",refresh);el("debug-actor").onchange=refresh;
  select("general");
  if(profileBridge && typeof profileBridge.modelProfiles==="function"){
    void profileBridge.modelProfiles().then(result=>{
      if(disposed)return;
      profileVault=result;
      if(result.available)setText(el("model-setting-intro"),
        "默认离线模式。验证模型或实际调用可能产生费用。可选择在本机记住模型设置，读档或重开时不会自动联网。");
      for(const channel of channels){
        const saved=result.profiles[channel];
        if(saved && !touchedProfiles.has(channel) && !world.game?.models[channel])applyModelProfile(channel,saved);
      }
      refresh();
    }).catch(()=>{ /* Do not fall back to browser storage. */ });
  }
  return { node, refresh, select,get category(){return active;},
    previewLoad:()=>windowView?.previewFile("load"),handleKey:(e:KeyboardEvent)=>windowView?.handleKey(e)??false,settled:()=>pendingRun, destroy() {
    disposed = true;
    ++wallpaperSequence;
    for (const id of [...channels,...allTasks.map(task=>"task-"+task)]) input(id + "-key").value = "";
    narrow.removeEventListener("change",updateOrientation);
    modelDebug?.destroy();
    glassTabs?.destroy();
    appearance.destroy();
    node.remove();
  }};
}
