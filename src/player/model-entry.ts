import {desktopBridge} from "../adapters/desktop-client.ts";
import {displayFields,savedModelCredential,type ModelFields,type ModelProfiles} from "../adapters/model-profile.ts";
import {providerPresets,validateProviderEffort} from "../adapters/provider-api.ts";
import {prepareTownConnection,type TownConnection} from "../app/mio-connection.ts";
import {officialTown} from "../app/town-session.ts";
import {castIds} from "../content/town/cast.ts";
import {firstEvening} from "../content/town/first-contact.ts";
import {enrollment} from "../interaction/school-days.ts";
import {readManualRecord,readRuntimeCache,writeManualSave} from "../storage/schemas.ts";
import {modelCenterHTML,bindModelCenter} from "./model-center.ts";
import {entryFields,bindConnectionFields,safeIssue} from "./model-fields.ts";
import {townTitle} from "./opening.ts";
import {downloadFile,element,setText} from "./reading-elements.ts";
import {schoolWatch} from "./school-watch.ts";

type EntryState={fresh:boolean;source:string|null;manual?:false}|{fresh:false;source:string;manual:true};
export type TownEntrance = {connection:TownConnection} & (
  {opening:true} | {opening:false;resume:TownResume}
);
type Entry=TownEntrance & {fields:ModelFields};
type ReadProgress=()=>Promise<string|null>;

// No clock or connection is created during inspection. Keep the prepared world
// separate from the small scope sent to the service-binding code.
function inspectSave(source:string,manual:boolean) {
  const {snapshot, sight, transfer, arrival, timeline} = manual ?
    readManualRecord(source,true) : readRuntimeCache(source,true);
  const town=officialTown(), engine=town.restore(snapshot);
  const watch=schoolWatch(engine,town.config.life,town.options.schoolPair!,sight);
  return {source,manual,town,engine,watch,transfer,arrival,timeline,
    school:snapshot.journal.some(h=>h.atMs<=engine.nowMs&&enrollment(h))};
}

export class TownResume {
  #pending:ReturnType<typeof inspectSave>|undefined;
  readonly scope;
  constructor(source:string,manual:boolean){
    const saved=inspectSave(source,manual);
    this.#pending=saved;
    this.scope={at:saved.engine.nowMs,actors:castIds,canEnablePairs:true,aoniwa:true,school:saved.school};
  }
  take(store?:{read():string|null}){
    const saved=this.#pending;
    this.#pending=undefined;
    if(!saved||!saved.manual&&store?.read()!==saved.source)
      throw Error("本机进度与标题页不符，请重新打开游戏。");
    return saved;
  }
}

function checked(state:EntryState) {
  if(state.fresh&&state.source===null)
    return {state,scope:{at:firstEvening,actors:castIds,canEnablePairs:true,school:false,aoniwa:true}};
  if(state.fresh||typeof state.source!=="string")throw Error("无法确认本机进度。");
  const resume=new TownResume(state.source,!!state.manual);
  return {state,scope:resume.scope,resume};
}

export function entryScope(state:EntryState) { return checked(state).scope; }

// A probe and the eventual game must refer to the exact same progress. A
// manual file is already pinned in memory and never uses the damaged store.
export async function confirmProgress(state:EntryState,refresh:()=>Promise<EntryState>) {
  if(state.manual)return;
  const next=await refresh().catch(()=>undefined);
  if(!next||next.fresh!==state.fresh||next.source!==state.source)
    throw Error("本机进度已变化或无法读取。请重新打开游戏核对。");
}

// A manual save at the checkpoint, not a resume: no live clock, catch-up,
// model connection or writes to the source. Never substitute an empty world.
export async function backupTownProgress(read:ReadProgress|undefined) {
  if(!read)return "暂时读不到本机进度，请重新打开游戏后再试。";
  let source:string|null;
  try{source=await read();}
  catch{return "读取本机进度失败，请稍后再试。";}
  if(source===null)return "没有可备份的本机进度。";
  let file:string;
  try{
    const {snapshot,timeline,transfer,arrival,sight}=readRuntimeCache(source,true);
    // Check what manual loading checks, including the witnessed event references.
    const town=officialTown(),loaded=town.restore(snapshot),policy=town.options.schoolPair;
    if(sight&&policy?.supports(loaded.attribute.bind(loaded)))schoolWatch(loaded,town.config.life,policy,sight);
    file=writeManualSave(snapshot,timeline,transfer,arrival,sight);
  }catch{return "无法识别这份进度，未备份。原件已保留。";}
  try{
    return await downloadFile("少女计划-本机进度.json",file)?"已备份，可在游戏内读档。":"已取消备份。";
  }catch{return "备份未能写入，请换个位置再试。";}
}

function host(address:string){
  try{return new URL(address).host;}catch{return "";}
}
function presetName(provider:NonNullable<ModelFields["root"]["provider"]>){
  const preset=providerPresets[provider.preset as keyof typeof providerPresets];
  return preset?.baseURL===provider.baseURL?preset.label:undefined;
}

export async function verifiedOpening(root:HTMLElement,visit:(()=>Promise<void>)|undefined,
  prologue:readonly string[],refreshState:()=>Promise<EntryState>,readProgress:ReadProgress|undefined) {
  let progress:ReturnType<typeof checked>|undefined;
  try{progress=checked(await refreshState());}catch{ /* Keep the title in recovery until a valid file is selected. */ }
  const fresh=progress?.state.fresh??false;
  const bridge=desktopBridge();
  const {card,start,walk}=townTitle(root,!!visit,prologue,!fresh);
  const backup=element("button","","备份本机进度"),backupStatus=element("output");
  backup.type="button";backup.id="town-backup";backupStatus.id="town-backup-status";
  backupStatus.setAttribute("role","status");
  if(!fresh){
    const links=card.querySelector<HTMLElement>(".town-opening-links")??element("div","town-opening-links");
    links.append(backup);
    card.append(links,backupStatus);
  }
  if(!progress){
    // No connection controls, running world or ticking clock exist in recovery.
    setText(backupStatus,"本机进度无法读取，原件已保留。请选择当前版手动存档。");
    setText(start,"离线恢复");
    if(walk&&visit)walk.onclick=()=>visit();
    backup.onclick=async()=>setText(backupStatus,await backupTownProgress(readProgress));
    progress=await new Promise<ReturnType<typeof checked>>(resolve=>{
      start.onclick=async()=>{
        if(start.disabled)return;
        card.inert=start.disabled=true;
        try{
          const source=await bridge!.importJson();
          if(source===null){setText(backupStatus,"已取消，原件已保留。");return;}
          resolve(checked({fresh:false,source,manual:true}));
        }catch{setText(backupStatus,"无法读取这份存档，原件已保留。请另选当前版手动存档。");}
        finally{card.inert=start.disabled=false;}
      };
    });
    setText(backupStatus,"已读取手动存档。连接后可继续，原件已保留，请手动存档。");
  }
  const {state,scope}=progress;
  let {resume}=progress;
  progress=undefined;
  const change=element("button","entry-change"),summary=element("div","entry-saved");
  change.type="button";change.id="entry-change";
  const routeLabel=element("span");
  const editLabel=element("span");
  change.append(routeLabel,editLabel);
  card.append(summary,change);
  const sheet=element("section","entry-sheet");
  sheet.setAttribute("aria-labelledby","entry-title");
  sheet.innerHTML=`<header><h2 id="entry-title">模型设置</h2><button type="button" id="entry-back">返回</button></header>
    <div class="entry-body">${modelCenterHTML}${entryFields()}</div>
    <footer>
      <output id="ordinary-status" role="status" aria-live="polite"></output>
      <div class="entry-submit"><span>验证不含对话。交流和日记会发送相关经历。验证和使用可能计费。</span><button type="button" class="settings-primary" id="ordinary-connect"></button></div>
    </footer>`;
  sheet.hidden=true;
  root.append(sheet);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>sheet.querySelector<T>("#"+id)!;
  const input=(id:string)=>el<HTMLInputElement>("ordinary-"+id);
  const button=(id:string)=>el<HTMLButtonElement>("ordinary-"+id);
  const submit=button("connect"),status=el("ordinary-status");
  const school=el<HTMLInputElement>("pair-online");
  let canStart=false;
  let vault:ModelProfiles|undefined,ready:Entry|undefined,busy=false;
  // A cancelled/failed attempt owns no world or grant. A later attempt must
  // inspect the exact original file again before it can probe.
  function discard(){ready=undefined;resume=undefined;}
  bridge?.bindModelControls?.(()=>canStart&&!ready&&!busy);
  function lock(value:boolean){
    busy=value;
    card.inert=sheet.inert=value;
    start.disabled=value;
    backup.disabled=value;
    if(walk)walk.disabled=value;
  }
  function note(text:string,error=false){
    status.toggleAttribute("data-error",error);setText(status,text);
  }
  function refresh(){
    el("entry-school-cost").hidden=!school.checked;
    const details=fields.readModelProfile("ordinary"),saved=vault?.profiles.ordinary;
    const damaged=vault?.unreadable.includes("ordinary"),active=fields.activeProfile("ordinary",details);
    const provider=details.root.provider!,preset=provider.preset;
    setText(el("entry-host"),presetName(provider)?"":host(provider.baseURL));
    const count=Object.keys(details.tasks).length;
    setText(el("entry-routes"),count?count+" 项":"");
    center.refresh();
    button("fetch-models").disabled=!preset;
    input("key").placeholder=active?.root.hasKey?"已加密记住，无需重填":
      !preset||["ollama","lmstudio","custom"].includes(preset)?"无需密钥的服务可留空":"填写服务商提供的密钥";
    el("ordinary-local-settings").hidden=!vault?.available&&!damaged;
    input("remember").disabled=!!active||!vault?.available;
    input("remember").parentElement!.hidden=!!active||!vault?.available;
    button("restore").hidden=!saved||!!active;
    button("forget").hidden=!saved&&!damaged;
    const quick=!!active&&!Object.values(active.tasks).some(row=>row.provider);
    canStart=!center.pending&&(!!ready||quick);
    start.toggleAttribute("data-ready",canStart);
    setText(start,center.pending?"确认任务设置":!ready&&quick?(fresh?"连接并开始":"连接并继续"):(fresh?"开始":"继续游戏"));
    const current=ready?.fields.root??active?.root;
    summary.hidden=!ready&&!quick;
    const caption=current?.model||"按任务配置";
    if(current)setText(summary,ready?"已连接 · "+caption:"连接和使用模型可能计费");
    change.hidden=!current;
    const route=current?.provider;
    setText(routeLabel,route?(presetName(route)??host(route.baseURL))+"  /  "+caption:"");
    setText(editLabel,!el("entry-enrolled").hidden&&!school.checked?"　·　同学生活未开 · 更改":"　·　更改");
    change.title=routeLabel.textContent??"";
    setText(submit,(ready?"":"连接并")+(fresh?"开始":"继续"));
  }
  function show(){
    setText(backupStatus,"");
    card.hidden=true;sheet.hidden=false;
    refresh();
    el("entry-endpoint").toggleAttribute("open",fields.choices("ordinary","provider").value==="custom");
    el<HTMLSelectElement>("ordinary-provider").focus({preventScroll:true});
    sheet.querySelector(".entry-body")!.scrollTop=0;
    if(vault?.unreadable.includes("ordinary"))note("无法读取已记住的设置，可重新填写或忘记设置。",true);
  }
  function back(){
    if(busy)return;
    fields.clearKeys("ordinary");
    if(vault?.profiles.ordinary)fields.applyModelProfile("ordinary",vault.profiles.ordinary);
    input("remember").checked=false;
    school.checked=false;discard();
    note("");card.hidden=false;sheet.hidden=true;
    refresh();start.focus({preventScroll:true});
  }
  const fields=bindConnectionFields(sheet,["ordinary"],()=>vault,refresh,(_,query)=>{
    if(busy)return;
    lock(true);note("正在读取模型列表…");
    void query().then(message=>note(message)).finally(()=>{lock(false);refresh();});
  });
  const center=bindModelCenter(sheet,()=>busy,()=>{if(ready)discard();refresh();});
  sheet.addEventListener("input",e=>{note("");if(ready)discard();if(e.target===school)refresh();});
  sheet.addEventListener("change",e=>{
    if(e.target===el("ordinary-provider"))el("entry-endpoint").toggleAttribute("open",fields.choices("ordinary","provider").value==="custom");
  });
  sheet.onkeydown=e=>{if(e.key==="Escape")back();};
  el("entry-back").onclick=back;
  button("restore").onclick=()=>{
    if(vault?.profiles.ordinary)fields.applyModelProfile("ordinary",vault.profiles.ordinary);
    refresh();note("已恢复本机设置。");
  };
  button("forget").onclick=async()=>{
    if(!bridge||!vault||busy)return;
    lock(true);
    try{
      await bridge.forgetModel("ordinary");
      delete vault.profiles.ordinary;
      vault.unreadable=vault.unreadable.filter(lane=>lane!=="ordinary");
      fields.clearKeys("ordinary");input("remember").checked=false;
      discard();note("已忘记本机设置和密钥。");
    }catch{note("未能忘记本机设置，请重试。",true);}
    finally{lock(false);refresh();}
  };
  lock(true);
  el("entry-school").hidden=!scope.canEnablePairs;
  el("entry-enrolled").hidden=!scope.school;
  try{vault=await bridge?.modelProfiles();}catch{ /* Allow a manually typed connection. */ }
  if(vault?.profiles.ordinary)fields.applyModelProfile("ordinary",vault.profiles.ordinary);
  lock(false);refresh();
  return new Promise<Entry>(resolve=>{
    async function enter(){
      if(busy)return;
      if(sheet.hidden&&center.pending)show();
      if(!center.allowConnection(fresh)){
        card.hidden=true;sheet.hidden=false;
        return;
      }
      let notSaved=false;
      try{
        if(!ready){
          const {model,key,provider,overrides,details,retain,select}=fields.binding("ordinary");
          const preset=details.root.provider!.preset;
          if(!preset)throw Error("请先选择模型服务商。");
          if(!provider.baseURL)throw Error("请填写 API 基础地址。");
          if(!key&&!["custom","ollama","lmstudio"].includes(preset))throw Error("请填写 API Key。");
          if(!model)throw Error("请填写默认模型 ID，或获取列表后选择。");
          validateProviderEffort(provider,model);
          // Select from the trusted click before the first asynchronous step.
          const selected=select();
          lock(true);note("正在验证模型服务…");
          if(sheet.hidden)setText(summary,"正在验证模型服务…");
          await selected;
          await confirmProgress(state,refreshState);
          if(!fresh&&!resume)resume=checked(state).resume;
          const connection=await prepareTownConnection(scope,model,key,provider,overrides,retain?async()=>{
            if(!bridge||!vault)return;
            try{
              const profile=await bridge.rememberModel("ordinary",details);
              vault.profiles.ordinary=profile;
              vault.unreadable=vault.unreadable.filter(lane=>lane!=="ordinary");
              return savedModelCredential("ordinary",profile,"root");
            }catch{notSaved=true;}
          }:undefined,school.checked&&scope.canEnablePairs);
          ready={connection,fields:displayFields(details),...(resume?{opening:false as const,resume}:{opening:true as const})};
          fields.clearKeys("ordinary");input("remember").checked=false;
        }
        if(notSaved){
          note("已连接，但未能加密保存。可直接继续，本次无需重新验证。",true);
        }else{
          lock(true);
          await confirmProgress(state,refreshState);
          resolve(ready);
          return;
        }
      }catch(error){
        discard();
        if(sheet.hidden)show();
        note(safeIssue(error,"连接失败，请检查地址、密钥和模型 ID。"),true);
      }
      lock(false);refresh();
    }
    start.onclick=()=>{
      if(busy)return;
      setText(backupStatus,"");
      if(ready||canStart)void enter();
      else show();
    };
    backup.onclick=async()=>{
      if(busy)return;
      lock(true);
      setText(backupStatus,"正在读取本机进度…");
      try{setText(backupStatus,await backupTownProgress(readProgress));}
      finally{lock(false);backup.focus({preventScroll:true});}
    };
    // A walk owns only its modal, never the model gesture, connection or
    // resolution of this promise. Returning leaves even a pending policy alone.
    if(walk&&visit)walk.onclick=async()=>{
      if(busy)return;
      setText(backupStatus,"");
      lock(true);
      try{await visit();}
      finally{lock(false);walk.focus({preventScroll:true});}
    };
    change.onclick=()=>{discard();show();};
    submit.onclick=()=>void enter();
  });
}
