import { providerPresets,structuredReview } from "../adapters/provider-api.ts";
import type { ModelLane,ModelProfileInput } from "../adapters/model-profile.ts";
import { afterOff,fixedOff,standards,bounds,connectionSlots,isWish,keyOf,kinds,loadPolicy,modules,parsePolicy,people,policyKey,resolve,slots,
  type Actor,type JobKind,type Layer,type Policy,type Rule } from "../app/model-policy.ts";
import { cost,inputSamples,ledger,priceFor,totals,type Entry } from "../app/model-meter.ts";
import { downloadFile } from "./reading-elements.ts";
import { effortNames, showEfforts } from "./model-fields.ts";
import { count, money, showReceipts } from "./model-receipts.ts";

type Field=keyof Rule;
const names:Record<Field,string>={
  enabled:"模型调用",fallback:"关闭后",model:"模型 ID",effort:"思考等级",slot:"使用连接",prompt:"系统工作要求",
  input:"请求大小上限 · 字节",output:"输出 token 上限",start:"开始时（含）",end:"结束时（不含）",
  times:"每日最多次数",cache:"显式缓存",merge:"人格修订",observe:"听后个人判断",relay:"结构化转述",cap:"累计上限 · USD",prices:"每百万 token · USD",
};
const label=(k:JobKind)=>modules[k].label;
const person=(a:string)=>people[a as Actor]??"不分角色";
function opts(values:Record<string,string>){
  return Object.entries(values).map(([k,v])=>new Option(v,k));
}
const menu=(id:string,name:string)=>`<label class="settings-field"><span>${name}</span><select id="mc-${id}"></select></label>`;
export const modelCenterHTML=`<section class="settings-group model-center">
  <div class="settings-actions mc-tabs" id="mc-nav">
    <button id="mc-connect">返回连接</button><button id="mc-policy">任务与预算</button><button id="mc-usage">用量账本</button>
  </div>
  <div id="mc-pending" class="settings-actions" tabindex="-1" hidden>
    <span role="status" id="mc-pending-note"></span>
    <button id="mc-save" class="settings-primary">应用</button><button id="mc-drop">放弃修改</button><button id="mc-edit">返回编辑</button>
  </div>
  <output id="mc-status" role="status"></output>
  <div id="mc-editor" hidden>
    <fieldset id="mc-form">
      ${menu("kind","设置范围")}${menu("actor","应用给")}
      <p class="settings-help" id="mc-note"></p>
      <div id="mc-current"></div>
      <div id="mc-basic"></div>
      <details class="settings-tasks"><summary>单价与预算</summary><div id="mc-rate"></div>
        <p class="settings-help">每百万 token 的美元价格，依次填普通输入、缓存读取、缓存写入、输出。切换服务后请重新核价。</p>
        <p class="settings-help">连接验证也计费，各级上限同时生效。发送前按请求字节加 1,024、最高输入价和输出上限预留，不是实际扣款。缺价或回执不全时，可到用量账本核对。</p>
      </details>
      <details class="settings-tasks"><summary>工作要求与调用限制</summary>
        <p class="settings-help" id="mc-default"></p><div id="mc-more"></div>
        <p class="settings-help">大小按完整请求的 UTF-8 字节数再加 64 计算，不截短内容。时段按游戏时间计算。</p>
        <p class="settings-help">不要填入密钥或个人信息。工作要求不能改变角色的权限和知情范围。</p>
      </details>
      <details class="settings-tasks"><summary>查看继承来源</summary><p id="mc-origin"></p><div id="mc-sources"></div></details>
      <div class="settings-actions"><button id="mc-apply" class="settings-primary">应用设置</button><button id="mc-discard">放弃修改</button><button id="mc-reset">恢复默认</button></div>
    </fieldset>
    <details id="mc-presets" class="settings-tasks"><summary>导入或导出预设</summary>
      <p class="settings-help">仅包含已应用的规则和工作要求。连接沿用本机设置，不含密钥、存档或用量。</p>
      <div class="settings-actions"><button id="mc-export">导出预设</button><label class="settings-file">导入预览<input type="file" accept=".json,application/json" id="mc-import"></label></div>
      <pre id="mc-preview"></pre>
      <div class="settings-actions" id="mc-confirm" hidden><button id="mc-accept" class="settings-primary">采用预设，替换全部规则</button><button id="mc-cancel">放弃预设</button></div>
    </details>
  </div>
  <div id="mc-report" hidden>
    ${menu("group","分类查看")}${menu("filter","筛选")}
    <div id="mc-summary"></div>
    <details id="mc-receipts" class="settings-tasks" hidden></details>
    <div id="mc-groups"></div>
    <details class="settings-tasks" id="mc-input-estimate"><summary>估算输入 token</summary>
      <div id="mc-input-controls">
        ${menu("input-task","最近的请求")}
        <label class="settings-field"><span>输入字节数</span>
          <input id="mc-input-bytes" inputmode="numeric" maxlength="9" autocomplete="off"></label>
      </div>
      <p id="mc-input-result" role="status"></p>
      <p class="settings-help">默认用上次请求大小，含上下文和指令。按同一连接、型号、任务和角色近 3–20 笔回执的中位数试算，不改变限额或费用。</p>
    </details>
    <details class="settings-tasks"><summary>统计口径与月估算</summary>
      <p id="mc-estimate"></p>
      <p class="settings-help">按发送时的游戏日期统计本机各局，含连接验证。合并请求只记一次，读档不回滚。预留不是扣款，实付请以服务商账单为准。</p>
      <p class="settings-help">满两个活跃日后，按当前规则重算历史样本并取日均值乘 30，不含验证。未计入新任务、请求长度变化或预算上限。</p>
    </details>
    <button id="mc-refresh">刷新账本</button>
  </div>
</section>`;

export function bindModelCenter(root:HTMLElement,profile:(lane:ModelLane)=>ModelProfileInput,clearNotice:()=>void,locked:()=>boolean,changed?:()=>void){
  const el=(id:string)=>root.querySelector<HTMLElement>("#mc-"+id)!;
  const select=(id:string)=>el(id) as HTMLSelectElement;
  const status=(s:string)=>{el("status").textContent=s;};
  const form=el("form") as HTMLFieldSetElement;
  const presets=el("presets") as HTMLDetailsElement;
  let aoniwa=true,worldAoniwa=true;
  const slotLabel=(slot:keyof typeof slots)=>aoniwa&&slot==="story"?"备用线路":slots[slot];
  // Keep a draft attached to the task it was edited for, even if a newly
  // loaded save hides that task. Never apply its controls to the global rule.
  function syncKinds(){
    if(select("kind").length&&worldAoniwa===aoniwa)return;
    aoniwa=worldAoniwa;
    const selected=select("kind").value;
    const visible=kinds.filter(k=>!aoniwa||modules[k].slot!=="story");
    select("kind").replaceChildren(...opts({all:"全局默认",...Object.fromEntries(visible.map(k=>[k,label(k)]))}));
    if(visible.some(k=>k===selected))select("kind").value=selected;
    root.querySelector<HTMLElement>("#story-route-name")!.textContent=slotLabel("story");
    lastKind=select("kind").value;
    if(lastKind!==selected)select("actor").value=lastActor="all";
  }
  select("actor").replaceChildren(...opts({all:"模块默认",...people}));
  select("group").replaceChildren(...opts({kind:"功能",actor:"角色",day:"游戏日"}));
  let policy:Policy={version:1,rules:{}},preview:Policy|undefined,dirty=false;
  let reading=false;
  const hasDraft=()=>dirty||!!preview||reading;
  function updateDraft(){
    el("pending").hidden=!hasDraft()||!el("editor").hidden;
    el("pending-note").textContent=reading?"正在读取预设…":preview?"预设尚未采用":"修改尚未生效";
    el("save").hidden=!dirty;
    el("edit").textContent=preview?"查看预设":"返回编辑";
    el("edit").hidden=el("drop").hidden=reading;
    el("drop").textContent=preview?"放弃预设":"放弃修改";
    form.disabled=reading||!!preview;
    el("confirm").hidden=!preview;
    (el("import") as HTMLInputElement).disabled=reading;
  }
  function modified(message:string){
    dirty=true;changed?.();status(message);
  }
  try{policy=loadPolicy();}catch{status("本机规则无法读取，请导入有效预设。");}
  const secrets=()=>[...root.querySelectorAll<HTMLInputElement>('input[type="password"]')].map(x=>x.value.trim()).filter(Boolean);
  function effective(kind:JobKind,actor:string,parent?:Layer,source=policy){
    const lane=profile(isWish(kind)?"wish":"ordinary"),slot=modules[kind].slot,old=lane.tasks[slot];
    const legacy:Layer={...old?.provider?{slot}:{},...old?.model?{model:old.model}:{},...old?.effort?{effort:old.effort}:{}};
    const {value,sources}=resolve(source,kind,actor,legacy,parent);
    const route=value.slot==="root"?undefined:lane.tasks[value.slot!];
    const provider=route?.provider??lane.root.provider!;
    if(!value.model){value.model=route?.model||lane.root.model;sources.model="连接";}
    if(sources.effort==="程序"){value.effort=route?.effort??lane.root.effort??"default";sources.effort="连接";}
    return {value,sources,provider,story:!!lane.tasks.story?.model};
  }
  const scope=()=>select("kind").value==="all"?"all":keyOf(select("kind").value as JobKind,select("actor").value==="all"?"":select("actor").value);
  const controls=new Map<Field,HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>();
  function render(){
    syncKinds();
    controls.clear();
    const kind=select("kind").value as JobKind|"all",all=kind==="all";
    const personal=!all&&modules[kind].personal;
    select("actor").parentElement!.hidden=!personal;
    if(!personal)select("actor").value="all";
    const actor=select("actor").value==="all"?"":select("actor").value;
    const row=policy.rules[scope()]??{};
    const current=all?null:effective(kind,actor,kind==="growth"?effective("autonomy",actor).value:undefined);
    const value=current?.value??row;
    el("note").textContent=all?"单项设置优先。各级预算同时生效。":modules[kind].note;
    const masterOff=(kind==="growth"||kind==="social")&&!effective("autonomy",actor).value.enabled;
    el("current").hidden=!current;
    if(current)el("current").textContent=
      (masterOff?"自主生活已关闭":value.enabled?"已开启":"已关闭")+" · "+
      (providerPresets[current.provider.preset as keyof typeof providerPresets]?.label??"自定义服务")+" · "+
      (value.model||"未填型号")+" · "+effortNames[value.effort??"default"]+
      (!all&&modules[kind].slot==="story"&&!current.story?" · 还未配置候选故事":"");
    el("origin").textContent=current?"使用"+slotLabel(value.slot!)+"的连接。已记住的密钥只用于原型号。":"交流和神谕共用默认规则。";
    el("reset").textContent=all?"恢复默认":"恢复继承";
    for(const id of ["basic","more","rate","sources"])el(id).replaceChildren();
    function field(k:Field,options?:Record<string,string>,section="basic"){
      const wrapper=document.createElement("div");
      wrapper.className="mc-field";
      const title=document.createElement("label");
      title.htmlFor="mc-f-"+k;title.textContent=names[k];
      const control=options?document.createElement("select"):k==="prompt"?document.createElement("textarea"):document.createElement("input");
      const existing=row[k];
      if(control instanceof HTMLSelectElement)control.replaceChildren(...opts({"":all?"默认":"继承",...options}));
      if(control instanceof HTMLInputElement){
        if(Object.hasOwn(bounds,k)){
          const [min,max]=bounds[k as keyof typeof bounds];
          control.type="number";control.min=String(min);control.max=String(max);control.step=k==="cap"?"any":"1";
          control.placeholder=min+" – "+max;
        }else control.placeholder=k==="prices"?"普通  读取  写入  输出":"留空沿用";
      }
      if(control instanceof HTMLTextAreaElement){
        control.rows=4;control.maxLength=1600;
        control.placeholder=kind==="growth"?"例如：只在不同日期有独立依据时才提议长期修订。":
          kind==="director"?"例如：只有重复线索、没有新选择时留白。":
          kind==="daily"?"例如：优先整理今天改变想法的经历，不重复日常琐事。":"在此补充工作要求，留空继承";
      }
      control.id=title.htmlFor;control.value=existing===undefined?"":String(existing);
      const reset=document.createElement("button");reset.textContent=all?"默认":"继承";
      reset.hidden=existing===undefined;
      const edit=()=>{
        delete control.dataset.builtin;
        reset.hidden=!control.value;
        if(k==="model"||k==="slot"||k==="effort")updateEffort();
        modified("修改尚未生效。");
      };
      reset.onclick=()=>{control.value="";edit();};
      control.oninput=edit;
      const active=value[k];
      const source=document.createElement("p");
      source.textContent=names[k]+" · "+(current?.sources[k]??(existing===undefined?"默认":"全局"))+" · "+
        (active===undefined||active===""?(k==="cap"||k==="times"?"未设限":"默认"):options?.[String(active)]??String(active));
      el("sources").append(source);
      wrapper.append(title,control,reset);
      if(k==="prompt"&&!all){
        const builtIn=document.createElement("button");builtIn.id="mc-builtin";
        builtIn.textContent="恢复内置要求";
        if(existing==="")control.dataset.builtin="true";
        builtIn.onclick=()=>{control.value="";control.dataset.builtin="true";reset.hidden=false;modified("将只用内置提示词，请应用设置。");};
        wrapper.append(builtIn);
      }
      el(section).append(wrapper);controls.set(k,control);
    }
    function updateEffort(initial?:string){
      const service=profile("ordinary").root;
      const level=select("f-effort");
      const draft={...row};
      const model=controls.get("model")!.value.trim(),slot=controls.get("slot")!.value as Rule["slot"]|"";
      if(model)draft.model=model;else delete draft.model;
      if(slot)draft.slot=slot;else delete draft.slot;
      const target=all?null:effective(kind,actor,kind==="growth"?effective("autonomy",actor).value:undefined,
        {...policy,rules:{...policy.rules,[scope()]:draft}});
      showEfforts(level,target?.provider??service.provider!,target?.value.model??(model||service.model),
        initial??level.value,all?"默认":"继承");
    }
    const toggle={true:"开启",false:"关闭"};
    field("enabled",toggle);
    field("cap");
    if(all||kind in afterOff){
      field("fallback",{local:"沿用本地规则",skip:all?"跳过可选部分":afterOff[kind as keyof typeof afterOff]});
      if(all)el("note").textContent+=aoniwa?" 关闭后的选择只影响主动交流和日记摘要。":" 关闭后的选择只影响主动交流、学校导演和日记摘要。";
    }else{
      const fixed=document.createElement("p");fixed.className="settings-help";
      fixed.textContent="关闭后（固定） · "+fixedOff[kind as keyof typeof fixedOff];
      el("basic").append(fixed);
    }
    el("default").textContent=all?"默认按每项任务的内置要求执行。下方补充的工作标准会被各任务继承。":
      "内置标准 · "+standards[kind]+(!aoniwa&&kind==="growth"?" 单独指定工作要求与主任务不同时，会分开请求并另计费用。":"");
    field("slot",Object.fromEntries((all?["root"]:connectionSlots(kind)).map(x=>[x,slotLabel(x as keyof typeof slots)])));
    field("model");field("effort",effortNames);
    updateEffort(row.effort??"");
    field("prompt",undefined,"more");field("input",undefined,"more");field("output",undefined,"more");field("times",undefined,"more");
    if(["autonomy","social","growth","initiative"].includes(kind)){field("start",undefined,"more");field("end",undefined,"more");}
    field("cache",toggle,"more");
    if(!aoniwa&&kind==="growth")field("merge",{true:"兼容时合并",false:"独立请求"},"more");
    if(!aoniwa&&kind==="social"){field("observe",toggle,"more");field("relay",toggle,"more");}
    field("prices",undefined,"rate");
    dirty=false;updateDraft();
  }
  const savedMessage="已应用，未联网。";
  function clearPreview(){
    preview=undefined;el("preview").textContent="";updateDraft();
  }
  function apply(next:Policy){
    if(locked())throw Error("请先断开已连接的服务，等当前操作结束再应用。");
    const valid=parsePolicy(JSON.stringify(next),secrets());
    localStorage.setItem(policyKey,JSON.stringify(valid));
    policy=valid;clearPreview();render();changed?.();status(savedMessage);
    el("status").scrollIntoView({block:"nearest"});
  }
  function attempt(fn:()=>void){
    try{fn();}
    catch(e){
      status(e instanceof Error?e.message:"无法保存本机设置。");
      el("status").scrollIntoView({block:"nearest"});
    }
  }
  el("apply").onclick=()=>attempt(()=>{
    if(preview||reading)return;
    // Retain settings for other engines that this save intentionally hides.
    const next=structuredClone(policy),row:Record<string,unknown>={...next.rules[scope()]};
    for(const [field,control] of controls){
      if(!control.checkValidity()){
        const panel=control.closest("details");if(panel)panel.open=true;
        control.reportValidity();return;
      }
      delete row[field];
      const v=control.value.trim();
      if(field==="prompt"&&control.dataset.builtin)row.prompt="";
      else if(v)row[field]=Object.hasOwn(bounds,field)?Number(v):["enabled","merge","cache","observe","relay"].includes(field)?v==="true":v;
    }
    next.rules[scope()]=row;
    apply(next);
  });
  el("reset").onclick=()=>attempt(()=>{const next=structuredClone(policy);delete next.rules[scope()];apply(next);});
  let lastKind="all",lastActor="all";
  select("actor").onchange=select("kind").onchange=()=>{
    if(hasDraft()){select("kind").value=lastKind;select("actor").value=lastActor;status("请先应用设置，或放弃修改。");return;}
    if(lastKind!==select("kind").value)select("actor").value="all";
    render();lastKind=select("kind").value;lastActor=select("actor").value;status("");
  };
  el("export").onclick=()=>attempt(()=>{
    const text=JSON.stringify(policy,null,2);
    parsePolicy(text,secrets());
    void downloadFile("少女计划-模型预设.json",text).then(ok=>status(ok?"已导出已应用的规则。":"已取消。"),()=>status("预设未能写入。"));
  });
  el("import").onchange=async e=>{
    const picker=e.target as HTMLInputElement,file=picker.files?.[0];picker.value="";
    if(!file||reading)return;
    if(dirty){status("请先应用或放弃当前修改，再导入预设。");el("status").scrollIntoView({block:"nearest"});return;}
    reading=true;updateDraft();changed?.();status("");
    try{
      if(file.size>800000)throw Error("预设过大。");
      const parsed=parsePolicy(await file.text(),secrets());
      const lines=Object.entries(parsed.rules).map(([key,rule])=>{
        const [kind,actor]=key.split(":");
        const name=kind==="all"?"全局默认":label(kind as JobKind)+(actor?" · "+person(actor):"");
        return name+"\n"+Object.entries(rule).map(([k,v])=>{
          const text=typeof v==="boolean"?v?"开启":"关闭":k==="effort"?effortNames[v as Rule["effort"]]:
            k==="slot"?slotLabel(v as Rule["slot"]):k==="fallback"?v==="skip"?"跳过":"本地规则":v;
          return names[k as Field]+"："+(text||"默认");
        }).join("\n");
      });
      preview=parsed;
      el("preview").textContent=lines.length?lines.join("\n\n"):"空预设，将清除所有自定义规则。";
      el("preview").scrollIntoView({block:"nearest"});
    }catch(e){status(e instanceof Error?e.message:"无法读取预设。");el("status").scrollIntoView({block:"nearest"});}
    finally{reading=false;updateDraft();}
  };
  el("accept").onclick=()=>attempt(()=>{if(preview&&!reading)apply(preview);});
  el("cancel").onclick=()=>{clearPreview();status("已放弃预设，原设置不变。");};
  function forecast(rows:Entry[]){
    const sample=rows.filter(r=>!r.probe),days=totals(sample).days;
    if(days<2)return "样本不足";
    let usd=0,tokens=0,n=0;
    const uses=new Map<string,number>();
    for(const r of sample){
      const parent=r.kind==="growth"?effective(r.parent??"autonomy",r.actor).value:undefined;
      const {value,provider,story}=effective(r.kind,r.actor,parent);
      const allowed=(v:Layer)=>v.enabled&&(r.hour===undefined||r.hour>=(v.start??0)&&r.hour<(v.end??24));
      if(!allowed(value)||parent&&!allowed(parent)||modules[r.kind].slot==="story"&&!story||
        (r.kind==="social"||r.kind==="growth")&&!allowed(effective("autonomy",r.actor).value))continue;
      const key=[r.kind,r.actor,r.day].join(":");
      const seen=uses.get(key)??0;
      if(value.times&&seen>=value.times)continue;
      uses.set(key,seen+1);
      if(!r.usage)return "用量未报";
      tokens+=r.usage.input+r.usage.output;
      const prices=priceFor(value,value.model==="gpt-6.3-astra"&&structuredReview(provider,value.model));
      const fee=prices&&cost(r.usage,prices);
      usd+=fee??NaN;n++;
    }
    return n?count(tokens*30/days)+" token · "+money(Number.isFinite(usd)?usd*30/days:null):"无启用样本";
  }
  // Trying a size here must not invalidate a verified connection on the title page.
  el("input-estimate").oninput=e=>e.stopPropagation();
  function showInputEstimate(rows:Entry[]){
    const samples=inputSamples(rows),task=select("input-task"),bytes=el("input-bytes") as HTMLInputElement;
    const result=el("input-result"),previous=task.value;
    task.replaceChildren(...samples.map(({id,last:r})=>new Option(label(r.kind)+(r.actor?" · "+person(r.actor):"")+
      (r.parent?" · "+label(r.parent):"")+(r.merged?" · 合并":""),id)));
    el("input-controls").hidden=!samples.length;
    if(!samples.length){result.textContent="样本不足。需要同一连接下至少 3 笔带用量的正式请求，验证和旧版记录不计。";return;}
    if(samples.some(s=>s.id===previous))task.value=previous;
    function chooseSample(){
      const {last,n,rate}=samples[task.selectedIndex]!;
      bytes.value=String(last.bytes);
      bytes.disabled=rate===null;
      function calculate(){
        if(rate===null){result.textContent="样本不足。这组已有 "+n+" 笔有效回执，至少需要 3 笔。";return;}
        if(!/^[1-9]\d{0,8}$/.test(bytes.value)){result.textContent="请填写完整请求的字节数（正整数）。";return;}
        const size=Number(bytes.value),tokens=(b:number)=>count(Math.max(1,Math.round(b*rate)));
        let text="按近 "+n+" 笔回执估算，输入约 "+tokens(size)+" token。";
        if(last.inputLimit&&Number.isSafeInteger(last.inputLimit)&&last.inputLimit>64){
          const usable=last.inputLimit-64,difference=usable-size;
          text+="按当时上限，预留 64 字节后可用 "+count(usable)+" 字节"+
            (tokens(usable)===tokens(size)?"":"（约 "+tokens(usable)+" token）")+"。"+
            (difference<0?"超出 "+count(-difference)+" 字节。":difference?"还可增加 "+count(difference)+" 字节。":"正好达到上限。");
        }
        result.textContent=text;
      }
      bytes.oninput=calculate;calculate();
    }
    task.onchange=chooseSample;chooseSample();
  }
  function report(reset=false){
    const rows=ledger(),by=select("group").value;
    const group=(r:Entry)=>by==="day"?r.day:by==="actor"?person(r.actor):r.probe?"连接验证":label(r.kind);
    const groups=[...new Set(rows.map(group))].sort();
    const prior=select("filter").value;
    select("filter").replaceChildren(...opts({"":"全部",...Object.fromEntries(groups.map(x=>[x,x]))}));
    if(!reset&&groups.includes(prior))select("filter").value=prior;
    const chosen=select("filter").value;
    const current=rows.filter(r=>!chosen||group(r)===chosen);
    showInputEstimate(current);
    const t=totals(current);
    const held=current.filter(x=>x.cost===null),unknown=held.some(x=>x.reserved===null);
    const cap=policy.rules.all?.cap;
    const risk=rows.some(x=>x.cost===null&&x.reserved===null)?null:rows.reduce((n,x)=>n+(x.cost??x.reserved!),0);
    const budget=cap===undefined?"":("\n全局累计上限 "+money(cap)+" · 可用 "+money(risk===null?null:Math.max(0,cap-risk)));
    el("summary").textContent=t.calls?
      t.calls+" 次 · "+count(t.tokens)+" token · 累计费用 "+money(t.cost)+
      "\n输入 "+count(t.input)+" / 输出 "+count(t.output)+" · 缓存读 "+count(t.read)+" / 写 "+count(t.write)+
      "\n未结预留 "+money(unknown?null:held.reduce((n,x)=>n+x.reserved!,0))+budget:"还没有请求。";
    el("estimate").textContent="按当前规则估算 30 天："+forecast(current)+
      "\n活跃 "+t.days+" 天 · 缓存命中 "+(t.hit===null?"未知":(100*t.hit).toFixed(1)+"%")+
      " · 未决 "+t.pending+" · 未报用量 "+t.missing+" · 合并 "+current.filter(r=>r.merged).length+" 次";
    showReceipts(el("receipts"),current,message=>{
      status(message);attempt(()=>report());el("status").scrollIntoView({block:"nearest"});
    });
    el("groups").replaceChildren();
    for(const g of groups){
      if(chosen&&chosen!==g)continue;
      const s=totals(current.filter(r=>group(r)===g)),line=document.createElement("p");
      line.textContent=g+"  ·  "+s.calls+" 次  ·  输入 "+count(s.input)+" / 输出 "+count(s.output)+"  ·  "+money(s.cost);
      el("groups").append(line);
    }
  }
  select("group").onchange=()=>attempt(()=>report(true));
  select("filter").onchange=el("refresh").onclick=()=>attempt(()=>report());
  const views=["connect","policy","usage"] as const;
  function show(id:typeof views[number],message=""){
    clearNotice();
    for(const tab of views){
      el(tab).classList.toggle("settings-primary",id===tab);
      el(tab).setAttribute("aria-pressed",String(id===tab));
    }
    el("connect").hidden=id==="connect";
    if(id==="connect")el("links").append(el("nav"));
    else el("pending").before(el("nav"));
    el("routes").hidden=id!=="connect";el("editor").hidden=id!=="policy";el("report").hidden=id!=="usage";
    updateDraft();
    status(message||(dirty&&id==="policy"?"修改尚未生效。":""));
    if(id==="usage")attempt(()=>report());
    if(id==="policy"&&!hasDraft())render();
    const pane=el("pending").closest<HTMLElement>(".wind-body,.entry-body,.settings-content");
    if(pane)pane.scrollTop=0;
  }
  for(const tab of views)el(tab).onclick=()=>show(tab);
  el("discard").onclick=()=>{render();status("");};
  function seeDraft(){
    show("policy");
    if(preview){
      presets.open=true;el("accept").focus();
    }else select("kind").focus();
  }
  el("edit").onclick=seeDraft;
  el("save").onclick=()=>{
    if(!dirty||preview||reading)return;
    // Only this editor's own draft can be applied here. Imported presets require
    // a separate review and explicit replacement of the full policy.
    show("policy");el("apply").click();
    if(!dirty){show("connect",savedMessage);el("status").scrollIntoView({block:"nearest"});}
    else if(el("status").textContent)el("status").scrollIntoView({block:"nearest"});
  };
  el("drop").onclick=()=>{
    if(reading)return;
    const imported=!!preview;
    clearPreview();render();show("connect",imported?"已放弃预设，原设置不变。":"已放弃修改。");
  };
  function focusExpress(firstMeeting=false){
    if(hasDraft()){seeDraft();return;}
    select("kind").value=lastKind="express";
    select("actor").value=lastActor="lead";
    show("policy");
    el("note").textContent=firstMeeting?"初遇需要澪的回应。请开启她的模型调用，应用后再连接。":
      locked()?"请先返回连接，断开服务后再开启澪的回应。":"开启澪的回应，应用后重新连接。";
    // The remembered-route shortcut reveals the sheet after this guard returns.
    queueMicrotask(()=>{
      el("f-enabled").focus({preventScroll:true});
      el("note").scrollIntoView({block:"center"});
    });
  }
  syncKinds();show("connect");
  return {
    get pending(){return hasDraft();},
    setAoniwa(value:boolean){
      worldAoniwa=value;
      if(dirty||aoniwa===value)return;
      if(el("editor").hidden)syncKinds();else render();
    },
    focusVoice(target:"connect"|"express"){
      if(target==="express")focusExpress();
      else {
        show("connect");
        if(hasDraft())el("pending").focus();
        else root.querySelector<HTMLElement>("#ordinary-provider")!.focus();
      }
    },
    allowConnection(firstMeeting:boolean){
      if(hasDraft()){
        updateDraft();el("pending").focus();el("pending").scrollIntoView({block:"nearest"});
        return false;
      }
      if(!firstMeeting)return true;
      try{policy=loadPolicy();}
      catch{show("policy","本机规则无法读取，请导入有效预设。");return false;}
      if(resolve(policy,"express","lead").value.enabled)return true;
      focusExpress(true);return false;
    }
  };
}
