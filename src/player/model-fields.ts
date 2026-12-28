import {selectModelServices} from "../adapters/desktop-client.ts";
import {matchesModelProfile,savedModelCredential} from "../adapters/model-profile.ts";
import type {ModelCredential,ModelFields,ModelProfileInput,ModelProfiles} from "../adapters/model-profile.ts";
import {discoverProviderModels,providerEfforts,providerPresets,protocolLabels,protocols} from "../adapters/provider-api.ts";
import type {ModelEffort,ModelProtocol,ProviderConnection} from "../adapters/provider-api.ts";
import type {Channel,ProviderTask,TaskConnections} from "../app/mio-connection.ts";
import {tasks} from "../app/model-policy.ts";
import {hasPrivateText} from "../core/private-text.ts";
import {setText} from "./reading-elements.ts";

export function safeIssue(error:unknown,fallback:string){
  if(!(error instanceof Error) || error.message.length>130 || hasPrivateText(error.message) || /https?:|[\n\r{}<>]/i.test(error.message))return fallback;
  return error.message;
}
export const taskRows = {ordinary:tasks,wish:[]} as const;
export const allTasks=[...taskRows.ordinary,...taskRows.wish].map(([task])=>task);

function providerOptions(inherit=false) {
  return (inherit?'<option value="inherit">沿用默认服务</option>':"")+
    Object.entries(providerPresets).map(([id,preset])=>`<option value="${id}">${preset.label}</option>`).join("")+
    '<option value="custom">自定义</option>';
}
function protocolOptions() {
  return protocols.map(id=>`<option value="${id}">${protocolLabels[id]}</option>`).join("");
}
export const effortNames:Record<ModelEffort,string>={
  default:"服务默认",none:"关闭",minimal:"最低",low:"低",medium:"中",high:"高",xhigh:"超高",max:"最高",
};
// Keep saved values visible even if the player has just changed the service.
// Silently selecting the first available value would change the request.
export function showEfforts(select:HTMLSelectElement,service:ProviderConnection,model:string,selected:string,inherit?:string){
  const allowed=providerEfforts(service,model);
  const levels:ModelEffort[]=["default","low","medium","high","xhigh","max"];
  if(selected==="none"||selected==="minimal")levels.push(selected);
  const choices=levels.map(value=>{
    const option=new Option(value+" · "+effortNames[value],value);
    option.disabled=!allowed.includes(value);
    if(option.disabled)option.text+=value===selected?"（请重选）":"（不可用）";
    return option;
  });
  if(inherit)choices.unshift(new Option(inherit,""));
  const invalid=!!selected&&!allowed.includes(selected as ModelEffort);
  if(invalid&&!levels.includes(selected as ModelEffort)){
    const old=new Option(effortNames[selected as ModelEffort]+"（请重选）",selected);
    old.disabled=true;choices.push(old);
  }
  select.replaceChildren(...choices);select.value=selected;
  select.setCustomValidity(invalid?"当前服务和型号不支持这个等级，请重新选择。":"");
}
function effortField(id:string,task=false) {
  const field=`<label class="settings-field"><span>思考等级</span><select id="${id}-effort"><option value="default">服务默认</option></select></label>`;
  return task?`<label class="settings-toggle"><input type="checkbox" id="${id}-effort-override"><span>单独设置思考等级</span></label>
    <div id="${id}-effort-field" hidden>${field}</div>`:field;
}
function keyField(id:string){
  return `<label class="settings-field"><span>API Key</span><input id="${id}-key" type="password" autocomplete="off" spellcheck="false"></label>`;
}
function addressFields(id:string,initial="") {
  return `<label class="settings-field"><span>请求格式</span><select id="${id}-protocol">${protocolOptions()}</select></label>
    <label class="settings-field"><span>API 地址</span><input id="${id}-base" value="${initial}"
      placeholder="https://example.com/v1" maxlength="384" spellcheck="false" autocomplete="off"></label>`;
}
function listFields(id:string) {
  return `<datalist id="${id}-available"></datalist>
    <div class="settings-actions">
      <button type="button" id="${id}-fetch-models">获取模型列表</button></div>
    <p id="${id}-model-list-note" class="settings-help" role="status"></p>`;
}
function taskFields(task:ProviderTask,label:string,title:boolean) {
  const id="task-"+task;
  return `<details class="settings-tasks task-route" id="${id}-group">
    <summary>${label}<span id="${id}-state"></span></summary>
    <label class="settings-toggle"><input type="checkbox" checked id="${id}-enabled"><span>启用${label}</span></label>
    <label class="settings-field"><span>服务商</span><select id="${id}-provider">${providerOptions(true)}</select></label>
    <div id="${id}-address" hidden>${addressFields(id)}${keyField(id)}</div>
    <label class="settings-field"><span>模型 ID</span><input id="${id}-model" data-task="${task}"
      list="ordinary-available" maxlength="192" placeholder="留空沿用默认模型" autocomplete="off" spellcheck="false"></label>
    ${effortField(id,true)}${listFields(id)}
    ${!title&&task==="oracle"?`<details id="wish-options" class="settings-tasks">
      <summary>独立连接神谕<span id="wish-state"></span></summary>
      ${modelSection("wish","")}
    </details>`:""}
  </details>`;
}
export function advancedSettings(title=false) {
  return `<details id="mc-advanced" class="settings-tasks settings-group">
    <summary>高级配置${title?'<span id="entry-routes"></span>':""}</summary>
    ${title?`<p class="settings-help">${schoolCost}</p>`:""}
    <div id="${title?"entry":"ordinary"}-tasks">
      ${tasks.map(([task,label])=>taskFields(task,label,title)).join("")}
    </div>
  </details>`;
}
export const schoolCost="同学会独立生活、交谈和回顾。各自的见闻、性格与想法会发给所选模型，可能额外计费。";
export function entryFields() {
  return `<div id="mc-routes">
    <label class="settings-field"><span>模型服务商</span><select id="ordinary-provider" required>
      <option value="" disabled selected>选择服务商</option>${providerOptions()}</select></label>
    ${keyField("ordinary")}
    <div class="entry-model">
      <label class="settings-field"><span>模型 ID</span><input id="ordinary-model" list="ordinary-available"
        maxlength="192" placeholder="填写或从列表选择" autocomplete="off" spellcheck="false"></label>
      <datalist id="ordinary-available"></datalist>
      <button type="button" id="ordinary-fetch-models">获取列表</button>
    </div>
    ${effortField("ordinary")}
    <p id="ordinary-model-list-note" hidden></p>
    <details id="entry-endpoint"><summary>连接选项<span id="entry-host"></span></summary>
      ${addressFields("ordinary")}
    </details>
    <div id="ordinary-local-settings" hidden>
      <span id="ordinary-remember-note"></span>
      <button id="ordinary-restore" type="button">恢复设置</button>
      <button id="ordinary-forget" type="button">忘记设置</button>
    </div>
    ${advancedSettings(true)}
  </div>`;
}
export function modelSection(channel: Channel, title: string) {
  return `<section class="settings-group model-channel">
    ${title?`<header><h3>${title}</h3><output id="mc-tokens"></output></header>`:""}
    <output id="${channel}-status" class="settings-model-status" role="status"></output>
    <details class="settings-tasks" id="${channel}-fields" open>
      <summary hidden>查看连接设置</summary>
      <label class="settings-field"><span>服务商</span><select id="${channel}-provider">${providerOptions()}</select></label>
      ${keyField(channel)}
      <label class="settings-field"><span>模型 ID</span><input id="${channel}-model" value="deepseek-flash"
        list="${channel}-available" maxlength="192" spellcheck="false" autocomplete="off"></label>
      ${effortField(channel)}${listFields(channel)}
      <details class="settings-tasks" id="${channel}-endpoint"><summary>地址与格式</summary>
        ${addressFields(channel,providerPresets.deepseek.baseURL)}
      </details>
    </details>
    <div class="local-model" id="${channel}-local-settings" hidden>
      <p id="${channel}-remember-note" class="settings-help" role="status"></p>
      <div class="settings-actions">
        <button type="button" id="${channel}-restore">恢复已记住的设置</button>
        <button type="button" id="${channel}-forget">忘记本机设置</button>
      </div>
    </div>
    <div class="settings-actions"><button type="button" class="settings-primary" id="${channel}-connect">验证并连接</button>
      <button type="button" id="${channel}-off">断开连接</button></div></section>`;
}

export function bindConnectionFields(node:HTMLElement,channels:readonly Channel[],vault:()=>ModelProfiles|undefined,
  refresh:()=>void,discover:(channel:Channel,query:()=>Promise<string>)=>void) {
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>node.querySelector<T>("#"+id)!;
  const input=(id:string)=>el<HTMLInputElement>(id);
  const button=(id:string)=>el<HTMLButtonElement>(id);
  const touchedProfiles=new Set<Channel>();
  const choices=(id:string, field:"provider"|"protocol"|"effort")=>el<HTMLSelectElement>(id+"-"+field);
  const effort=(id:string)=>choices(id,"effort").value as ModelEffort;
  const connection=(id:string):ProviderConnection=>({
    protocol:choices(id,"protocol").value as ModelProtocol,baseURL:input(id+"-base").value.trim(),
    ...(!id.startsWith("task-") || input(id+"-effort-override").checked?{effort:effort(id)}:{}),
  });
  // Links reuse only the endpoint and its credential. Never inherit another
  // task's model or effort, and never silently redirect a broken link.
  const sharing=(id:string)=>choices(id,"provider").value.startsWith("use:");
  const sourceOf=(id:string,channel:Channel)=>{
    const value=choices(id,"provider").value;
    return value==="inherit"?channel:sharing(id)?"task-"+value.slice(4):id;
  };
  function services(channel:Channel,saved?:ModelFields){
    for(const [task] of taskRows[channel]){
      const id="task-"+task,select=choices(id,"provider"),using=saved?.tasks[task]?.using;
      const current=using?"use:"+using:select.value;
      for(const option of select.querySelectorAll('option[value^="use:"]'))option.remove();
      for(const [other,name] of taskRows[channel]){
        const peer="task-"+other;
        if(task===other||saved?.tasks[other]?.using||sourceOf(peer,channel)!==peer)continue;
        select.add(new Option("与"+name+"共用服务","use:"+other));
      }
      if(current.startsWith("use:")&&![...select.options].some(o=>o.value===current)){
        const invalid=new Option("原服务已更改，请重选",current);
        invalid.disabled=true;select.add(invalid);
      }
      select.value=current;
      if(sharing(id))input(id+"-model").setAttribute("list",sourceOf(id,channel)+"-available");
    }
  }
  function refreshEfforts(channel:Channel,saved?:ModelFields){
    const model=input(channel+"-model").value.trim();
    const update=(id:string,level?:ModelEffort)=>{
      const source=sourceOf(id,channel);
      const own=input(id+"-model").value.trim();
      showEfforts(choices(id,"effort"),connection(source),own||(source===channel?model:""),level??effort(id));
    };
    update(channel,saved?.root.effort);
    for(const [task] of taskRows[channel])update("task-"+task,saved?.tasks[task]?.effort);
  }
  function clearList(id:string) {
    el(id+"-available").replaceChildren();
    setText(el(id+"-model-list-note"),"");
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
    if(id==="ordinary"||id==="wish")refreshEfforts(id);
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
    input(id+"-model").setAttribute("list","ordinary-available");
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
      const id="task-"+task, data=row(id,sourceOf(id,channel)===id);
      if(sharing(id))tasks[task]={...data,using:choices(id,"provider").value.slice(4) as ProviderTask};
      else if(data.provider||data.model||data.effort!==undefined)tasks[task]=data;
    }
    return {root:{...root,key:root.key!},tasks};
  }
  function applyModelProfile(channel:Channel,saved:ModelFields) {
    const apply=(id:string,row:ModelFields["root"]|undefined)=>{
      if(!row)return;
      const {provider}=row;
      if(provider){
        choices(id,"provider").value=provider.preset==="custom"||Object.hasOwn(providerPresets,provider.preset)?provider.preset:"custom";
        choices(id,"protocol").value=provider.protocol;
        input(id+"-base").value=provider.baseURL;
      }
      input(id+"-model").value=row.model;
      choices(id,"effort").value="default";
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
    services(channel,saved);
    refreshEfforts(channel,saved);
    const endpoint=el<HTMLDetailsElement>(channel+"-endpoint");
    if(endpoint)endpoint.open=saved.root.provider?.preset==="custom";
  }
  function hasTypedKey(profile:ModelProfileInput) {
    return Boolean(profile.root.key)||Object.values(profile.tasks).some(row=>Boolean(row.key));
  }
  function activeProfile(channel:Channel,input=readModelProfile(channel)) {
    const saved=vault()?.profiles[channel];
    return saved && !hasTypedKey(input) && matchesModelProfile(input,saved)?saved:undefined;
  }
  function reusable(channel:Channel,id:string){
    const saved=vault()?.profiles[channel];
    const slot=id===channel?"root":id.slice(5) as ProviderTask;
    const prior=slot==="root"?saved?.root:saved?.tasks[slot];
    const route=connection(id);
    if(saved&&prior?.hasKey&&prior.provider?.baseURL===route.baseURL&&prior.provider.protocol===route.protocol&&
      prior.model===input(id+"-model").value.trim())return savedModelCredential(channel,saved,slot);
  }
  function profileDiscoveryKey(channel:Channel,id:string):ModelCredential {
    const typed=input(id+"-key").value.trim();
    return typed||(reusable(channel,id)??"");
  }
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
      else if(sharing(id)){
        for(const field of ["base","key"])input(id+"-"+field).value="";
        clearList(id);
      }
      else if(Object.hasOwn(providerPresets,value))applyProvider(id,value as keyof typeof providerPresets);
      else {
        // Picking “custom” is a new destination, not permission to keep
        // submitting to the previous preset. Editing its address directly
        // still preserves the chosen protocol and model.
        choices(id,"protocol").value="chat";
        if(!isTask)choices(id,"effort").value="default";
        for(const field of ["base","key","model"])input(id+"-"+field).value="";
        clearList(id);
      }
      if(isTask)el(id+"-address").hidden=value==="inherit"||sharing(id);
      else {
        const endpoint=el<HTMLDetailsElement>(channel+"-endpoint");
        if(endpoint)endpoint.open=value==="custom";
      }
      if(isTask)input(id+"-model").setAttribute("list",sourceOf(id,channel)+"-available");
      else for(const [task] of taskRows[channel])if(choices("task-"+task,"provider").value==="inherit")clearList("task-"+task);
    };
    const changeAddress=()=>{
      select.value="custom";input(id+"-key").value="";clearList(id);
    };
    choices(id,"protocol").onchange=changeAddress;
    input(id+"-base").oninput=changeAddress;
    input(id+"-key").oninput=()=>clearList(id);
    button(id+"-fetch-models").onclick=()=>{
      const from=sourceOf(id,channel);
      if(sharing(id)&&sourceOf(from,channel)!==from){
        setText(el(id+"-model-list-note"),"请重新选择服务。");return;
      }
      const config=connection(from), key=profileDiscoveryKey(channel,from);
      discover(channel,async()=>{
        setText(el(id+"-model-list-note"),"正在读取模型列表…");
        try{
          await selectModelServices([config]);
          const models=await discoverProviderModels(config,key);
          const destination=from===id?listField:el(from+"-available");
          destination.replaceChildren(...models.map(model=>new Option(model,model)));
          if(!input(id+"-model").value&&models.length===1){
            input(id+"-model").value=models[0]!;
            input(id+"-model").dispatchEvent(new Event("input",{bubbles:true}));
          }
          const message=models.length?`找到 ${models.length} 个模型，可在模型 ID 输入框选择。`:"服务未列出模型，请手动填写模型 ID。";
          setText(el(id+"-model-list-note"),message);return message;
        }catch(error){
          clearList(from);
          const message=(safeIssue(error,"读取模型列表失败"))+"。仍可手动填写模型 ID。";
          setText(el(id+"-model-list-note"),message);return message;
        }
      });
    };
  }
  for (const channel of channels) {
    bindProvider(channel,channel);
    for(const [task] of taskRows[channel])bindProvider("task-"+task,channel);
    refreshEfforts(channel);
    for(const id of [channel,...taskRows[channel].map(([task])=>"task-"+task)]){
      for(const field of ["provider","protocol","base","model","key","effort",...(id===channel?[]:["effort-override"])]){
        const control=el(id+"-"+field);
        for(const event of ["input","change"])control.addEventListener(event,()=>{
          touchedProfiles.add(channel);
          if(field==="provider")services(channel);
          if(field==="model"||field==="base"||field==="protocol"||field==="provider")refreshEfforts(channel);
          if(field==="effort")choices(id,"effort").setCustomValidity("");
          queueMicrotask(refresh);
        });
      }
    }
  }
  function binding(channel:Channel){
    const details=readModelProfile(channel), saved=activeProfile(channel,details);
    const existing=vault()?.profiles[channel];
    const store=vault();
    const retain=store?.available&&!store.unreadable.includes(channel)&&!saved;
    const reuse=existing&&!saved?existing.id:undefined;
    function credential(slot:"root"|ProviderTask):ModelCredential{
      const row=slot==="root"?details.root:details.tasks[slot];
      const old=slot==="root"?existing?.root:existing?.tasks[slot];
      if(row?.key||!existing||!old?.hasKey||!row?.provider||old.provider?.baseURL!==row.provider.baseURL)return row?.key??"";
      const stored=reusable(channel,slot==="root"?channel:"task-"+slot);
      if(!stored)throw Error("型号或协议已改变，请重新填写这条线路的密钥。");
      return stored;
    }
    const key=credential("root");
    const provider = connection(channel);
    const model = input(channel + "-model").value.trim();
    const overrides:TaskConnections={};
    for(const [task] of taskRows[channel]){
      const data=details.tasks[task];
      // Only active consumers can require credentials. A disabled service may
      // still supply one through an explicit link from an active consumer.
      if(!data||!input("task-"+task+"-enabled").checked)continue;
      if(!data.provider&&data.model){
        const prior=existing?.tasks[task];
        const service=data.using?credential(data.using):key;
        if(typeof service!=="string"&&(!prior||prior.provider||prior.using!==data.using||prior.model!==data.model))
          throw Error("任务型号已改变，请重新填写它所用服务的密钥。");
      }
      const source=data.using?details.tasks[data.using]:data;
      if(data.using&&!source?.provider)throw Error("共用的服务已更改，请重新选择。");
      const {model:selected,effort:level}=data;
      if(source?.provider&&!selected)throw Error("请为单独选择的服务填写模型 ID。");
      const route=source?.provider;
      overrides[task]={
        ...(selected?{model:selected}:{}),...(level===undefined?{}:{effort:level}),
        ...(data.using?{using:data.using}:{}),
        ...(route?{provider:{baseURL:route.baseURL,protocol:route.protocol},
          key:credential(data.using??task)}:{}),
      };
    }
    // Disabled tasks are never probed. Their services can still be explicitly shared.
    const routes=[provider,...Object.values(overrides).flatMap(task=>task.provider?[task.provider]:[])];
    // Saving is a separate, atomic operation after verification. Never replace
    // a dormant secret with a blank key when its destination was edited.
    const profileForSave=()=>{
      for(const [task] of taskRows[channel]){
        const old=existing?.tasks[task],row=details.tasks[task];
        if(old?.hasKey&&row?.provider&&!row.key&&row.provider.baseURL!==old.provider?.baseURL&&!overrides[task])
          throw Error("未验证停用线路的新地址。");
      }
      return reuse?{...details,reuse}:details;
    };
    return {provider,model,key,overrides,details,profileForSave,retain,select:()=>selectModelServices(routes)};
  }
  function clearKeys(channel:Channel){
    for(const id of [channel,...taskRows[channel].map(([task])=>"task-"+task)])input(id+"-key").value="";
  }
  return {choices,readModelProfile,applyModelProfile,applyProvider,resetTask,touchedProfiles,services,
    activeProfile,reusable,hasTypedKey,binding,clearKeys};
}
