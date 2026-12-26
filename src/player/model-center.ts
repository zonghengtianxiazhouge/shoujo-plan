import { providerPresets,efforts,structuredReview } from "../adapters/provider-api.ts";
import type { ModelLane,ModelProfileInput } from "../adapters/model-profile.ts";
import { afterOff,fixedOff,standards,bounds,connectionSlots,isWish,keyOf,kinds,loadPolicy,modules,parsePolicy,people,policyKey,resolve,slots,
  type Actor,type JobKind,type Layer,type Policy,type Rule } from "../app/model-policy.ts";
import { cost,ledger,priceFor,totals,type Entry } from "../app/model-meter.ts";
import { downloadFile } from "./reading-elements.ts";

type Field=keyof Rule;
const names:Record<Field,string>={
  enabled:"模型调用",fallback:"关闭后",model:"模型 ID",effort:"思考等级",slot:"使用连接",prompt:"系统工作要求",
  input:"输入 token 上限",output:"输出 token 上限",start:"开始时（含）",end:"结束时（不含）",
  times:"每日最多次数",cache:"显式缓存",merge:"人格修订",observe:"听后个人判断",relay:"结构化转述",cap:"累计上限 · USD",prices:"每百万 token · USD",
};
const label=(k:JobKind)=>modules[k].label;
const person=(a:string)=>people[a as Actor]??"不分角色";
const money=(n:number|null)=>n===null?"未知":"$"+Number(n.toFixed(7));
const count=(n:number|null)=>n===null?"未报":n.toLocaleString("zh-CN",{maximumFractionDigits:1});
function opts(values:Record<string,string>){
  return Object.entries(values).map(([k,v])=>new Option(v,k));
}
const menu=(id:string,name:string)=>`<label class="settings-field"><span>${name}</span><select id="mc-${id}"></select></label>`;
export const modelCenterHTML=`<section class="settings-group model-center">
  <div class="settings-actions mc-tabs"><button id="mc-connect">服务连接</button><button id="mc-policy">任务与预算</button><button id="mc-usage">用量账本</button></div>
  <div id="mc-pending" class="settings-actions" tabindex="-1" hidden>
    <span role="status">任务与预算尚未应用</span>
    <button id="mc-save" class="settings-primary">应用</button><button id="mc-drop">放弃修改</button><button id="mc-edit">返回编辑</button>
  </div>
  <output id="mc-status" role="status"></output>
  <div id="mc-editor" hidden>
    ${menu("kind","设置范围")}${menu("actor","应用给")}
    <p class="settings-help" id="mc-note"></p>
    <div id="mc-current"></div><p class="settings-help" id="mc-origin"></p>
    <div id="mc-basic"></div>
    <details class="settings-tasks"><summary>系统提示词、用量限制与触发方式</summary><p class="settings-help" id="mc-default"></p><div id="mc-more"></div>
      <p class="settings-help">输入按完整请求 UTF-8 字节加 64 保守拦截，不截断必需材料；不能突破游戏原有窗口。输出直接指定服务上限，过低可能截断思考或被拒。显式缓存仅官方支持的 Responses 前缀可用，关闭不禁止厂商自动缓存。</p>
      <p class="settings-help">可编辑任务的取舍、判断标准与表达。内置的事实、可知范围、权限和输出协议不可改。请勿填写隐私、对话原文或密钥。时间为游戏整点，只筛选已有机会，不额外唤醒。</p>
    </details>
    <details class="settings-tasks"><summary>单价与预算说明</summary><div id="mc-rate"></div>
      <p class="settings-help">按普通输入、缓存读取、缓存写入、输出顺序填四项，用空格分隔。手填价格对范围内所有线路有效，换服务请核价。留空仅对官方 Astra 使用项目参考价 8 / 0.4 / 20 / 40（写入按长缓存上界）。</p>
      <p class="settings-help">全局、模块、个人累计上限同时生效，0 禁止有费用的请求。连接验证计入全局及对应模块。发送前预留最坏用量，未决不释放。累计有未知单价时不能启用对应限额；不设限额仍可调用。次数按每人每游戏日、无角色按任务计算。</p>
    </details>
    <div class="settings-actions"><button id="mc-apply" class="settings-primary">应用设置</button><button id="mc-discard">放弃修改</button><button id="mc-reset">恢复本层继承</button></div>
    <p class="settings-help">先断开两组连接再应用。保存到本机，仍需手动连接。人格观察者尚未接入；没有独立请求的同调项不能另选服务。</p>
    <details class="settings-tasks"><summary>任务与提示词预设</summary>
      <p class="settings-help">只交换已应用的任务规则与提示词。连接按本机槽位引用，不含地址、密钥、存档或用量。导入替换全部任务规则，不会联网。</p>
      <div class="settings-actions"><button id="mc-export">导出预设</button><label class="settings-file">导入预览<input type="file" accept=".json,application/json" id="mc-import"></label></div>
      <pre id="mc-preview"></pre><button id="mc-accept" hidden>应用这份预设</button>
    </details>
  </div>
  <div id="mc-report" hidden><h3>Token 用量</h3>
    ${menu("group","分类查看")}${menu("filter","筛选")}
    <div id="mc-summary"></div><div id="mc-groups"></div>
    <p class="settings-help">按实际发送日统计，本机各局累计。读档不回滚，合并只记主任务一次。命中率 = 读取 / 输入，读写均含在输入内。费用为回执用量按请求时单价估算，不是账单。</p>
    <p class="settings-help">月估算：排除验证，按所选范围有调用的游戏日取平均 × 30，至少两日。按当前开关、时段、次数和单价重算已有样本，不预测新任务、拆分、新剧情或模型更换带来的长度变化，不按预算截顶。</p>
    <button id="mc-refresh">刷新账本</button>
  </div>
</section>`;

export function bindModelCenter(root:HTMLElement,profile:(lane:ModelLane)=>ModelProfileInput,clearNotice:()=>void,locked:()=>boolean,changed?:()=>void){
  const el=(id:string)=>root.querySelector<HTMLElement>("#mc-"+id)!;
  const select=(id:string)=>el(id) as HTMLSelectElement;
  const status=(s:string)=>{el("status").textContent=s;};
  const choices=Object.fromEntries(kinds.map(k=>[k,label(k)]));
  select("kind").replaceChildren(...opts({all:"全局默认",...choices}));
  select("actor").replaceChildren(...opts({all:"模块默认",...people}));
  select("group").replaceChildren(...opts({kind:"功能",actor:"角色",day:"游戏日"}));
  let policy:Policy={version:1,rules:{}},preview:Policy|undefined,dirty=false;
  function modified(message:string){
    dirty=true;changed?.();status(message);
  }
  try{policy=loadPolicy();}catch{status("本机规则无法读取，请导入有效预设。");}
  const secrets=()=>[...root.querySelectorAll<HTMLInputElement>('input[type="password"]')].map(x=>x.value.trim()).filter(Boolean);
  function effective(kind:JobKind,actor:string,parent?:Layer){
    const lane=profile(isWish(kind)?"wish":"ordinary"),slot=modules[kind].slot,old=lane.tasks[slot];
    const legacy:Layer={...old?.provider?{slot}:{},...old?.model?{model:old.model}:{},...old?.effort?{effort:old.effort}:{}};
    const {value,sources}=resolve(policy,kind,actor,legacy,parent);
    const route=value.slot==="root"?undefined:lane.tasks[value.slot!];
    const provider=route?.provider??lane.root.provider!;
    if(!value.model){value.model=route?.model||lane.root.model;sources.model="连接";}
    if(sources.effort==="程序"){value.effort=route?.effort??lane.root.effort??"default";sources.effort="连接";}
    return {value,sources,provider,story:!!lane.tasks.story?.model};
  }
  const scope=()=>select("kind").value==="all"?"all":keyOf(select("kind").value as JobKind,select("actor").value==="all"?"":select("actor").value);
  const controls=new Map<Field,HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>();
  function render(){
    controls.clear();
    const kind=select("kind").value as JobKind|"all",all=kind==="all";
    const personal=!all&&modules[kind].personal;
    select("actor").parentElement!.hidden=!personal;
    if(!personal)select("actor").value="all";
    const actor=select("actor").value==="all"?"":select("actor").value;
    const row=policy.rules[scope()]??{};
    const current=all?null:effective(kind,actor,kind==="growth"?effective("autonomy",actor).value:undefined);
    const value=current?.value??row;
    el("note").textContent=all?"全局 → 已有任务设置 → 模块 → 个人。留空沿用上层；各层限额同时生效。":modules[kind].note;
    const masterOff=(kind==="growth"||kind==="social")&&!effective("autonomy",actor).value.enabled;
    el("current").textContent=current?
      (masterOff?"自主生活已关闭":value.enabled?"允许调用":kind==="express"?"已关闭":"仅程序")+" · "+(providerPresets[current.provider.preset as keyof typeof providerPresets]?.label??"自定义服务")+" / "+current.provider.protocol+" · "+(value.model||"未填型号")+" · "+value.effort+
      (!all&&modules[kind].slot==="story"&&!current.story?" · 未开放候选故事":"")+
      (kind==="growth"?"（以独处为例）":""):"两组连接共用默认规则";
    el("origin").textContent=current?
      "连接来自「服务连接」的"+slots[value.slot!]+"。"+(current.provider.preset==="custom"?"请在连接页核对自定义地址。":"")+
      "已记住的密钥只可用于原型号。":"保留旧入口的单独设置。人物和任务都可以逐项恢复继承。";
    for(const id of ["basic","more","rate"])el(id).replaceChildren();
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
      reset.onclick=()=>{control.value="";delete control.dataset.builtin;modified("已修改，请应用设置。");};
      control.oninput=()=>{delete control.dataset.builtin;modified("修改待应用。");};
      const source=document.createElement("small");
      const active=value[k];
      source.textContent=(current?.sources[k]??(existing===undefined?"程序":"全局"))+" · "+
        (active===undefined||active===""?(k==="cap"||k==="times"?"未设限":"默认"):options?.[String(active)]??String(active));
      wrapper.append(title,control,reset,source);
      if(k==="prompt"&&!all){
        const builtIn=document.createElement("button");builtIn.id="mc-builtin";
        builtIn.textContent="恢复内置要求";
        if(existing==="")control.dataset.builtin="true";
        builtIn.onclick=()=>{control.value="";control.dataset.builtin="true";modified("将只用内置提示词，请应用设置。");};
        wrapper.append(builtIn);
      }
      el(section).append(wrapper);controls.set(k,control);
    }
    const toggle={true:"开启",false:"关闭"};
    field("enabled",toggle);
    if(all||kind in afterOff){
      field("fallback",{local:"沿用本地规则",skip:all?"跳过可选部分":afterOff[kind as keyof typeof afterOff]});
      el("note").textContent+=all?" 关闭后的选择只影响主动交流、学校导演和日记的可选摘要。":"";
    }else{
      const fixed=document.createElement("p");fixed.className="settings-help";
      fixed.textContent="关闭后（固定） · "+fixedOff[kind as keyof typeof fixedOff];
      el("basic").append(fixed);
    }
    el("default").textContent=all?"默认按每项任务的内置要求执行。下方补充的工作标准会被各任务继承。":
      "内置标准 · "+standards[kind]+(kind==="growth"?" 单独指定工作要求与主任务不同时，会分开请求并另计费用。":"");
    field("slot",Object.fromEntries((all?["root"]:connectionSlots(kind)).map(x=>[x,slots[x as keyof typeof slots]])));
    field("model");field("effort",Object.fromEntries(efforts.map(e=>[e,e])));
    field("cap");
    field("prompt",undefined,"more");field("input",undefined,"more");field("output",undefined,"more");field("times",undefined,"more");
    if(["autonomy","social","growth","initiative"].includes(kind)){field("start",undefined,"more");field("end",undefined,"more");}
    field("cache",toggle,"more");
    if(kind==="growth")field("merge",{true:"兼容时合并",false:"独立请求"},"more");
    if(kind==="social"){field("observe",toggle,"more");field("relay",toggle,"more");}
    field("prices",undefined,"rate");
    dirty=false;el("pending").hidden=true;
  }
  function apply(next:Policy){
    if(locked())throw Error("请先断开两组连接并等当前操作完成。");
    const valid=parsePolicy(JSON.stringify(next),secrets());
    localStorage.setItem(policyKey,JSON.stringify(valid));
    policy=valid;render();changed?.();status("已应用，未联网。");
    preview=undefined;el("accept").hidden=true;el("preview").textContent="";
  }
  const attempt=(fn:()=>void)=>{try{fn();}catch(e){status(e instanceof Error?e.message:"无法保存本机设置。");}};
  el("apply").onclick=()=>attempt(()=>{
    const next=structuredClone(policy),row:Record<string,unknown>={};
    for(const [field,control] of controls){
      if(!control.reportValidity())return;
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
    if(dirty){select("kind").value=lastKind;select("actor").value=lastActor;status("请先应用设置，或放弃修改。");return;}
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
    preview=undefined;el("accept").hidden=true;el("preview").textContent="";
    if(!file)return;
    try{
      if(file.size>800000)throw Error("预设过大。");
      preview=parsePolicy(await file.text(),secrets());
      el("preview").textContent="将替换全部任务规则，请核对连接与提示词：\n"+JSON.stringify(preview.rules,null,2);
      el("accept").hidden=false;
    }catch(e){status(e instanceof Error?e.message:"无法读取预设。");}
  };
  el("accept").onclick=()=>attempt(()=>{if(preview)apply(preview);});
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
  function report(reset=false){
    const rows=ledger(),by=select("group").value;
    const group=(r:Entry)=>by==="day"?r.day:by==="actor"?person(r.actor):r.probe?"连接验证":label(r.kind);
    const groups=[...new Set(rows.map(group))].sort();
    const prior=select("filter").value;
    select("filter").replaceChildren(...opts({"":"全部",...Object.fromEntries(groups.map(x=>[x,x]))}));
    if(!reset&&groups.includes(prior))select("filter").value=prior;
    const chosen=select("filter").value;
    const current=rows.filter(r=>!chosen||group(r)===chosen);
    const t=totals(current);
    const held=current.filter(x=>x.cost===null),unknown=held.some(x=>x.reserved===null);
    const cap=policy.rules.all?.cap;
    const risk=rows.some(x=>x.cost===null&&x.reserved===null)?null:rows.reduce((n,x)=>n+(x.cost??x.reserved!),0);
    const budget=cap===undefined?"":("\n全局累计上限 "+money(cap)+" · 可用 "+money(risk===null?null:Math.max(0,cap-risk)));
    const source={manual:"手填",astra:"项目 Astra",unknown:"未知"};
    el("summary").textContent=t.calls?
      t.calls+" 次 · "+count(t.tokens)+" token · 回执估费 "+money(t.cost)+
      "\n输入 "+count(t.input)+"  /  输出 "+count(t.output)+"  ·  读 "+count(t.read)+"  /  写 "+count(t.write)+"  ·  命中 "+(t.hit===null?"未知":(100*t.hit).toFixed(1)+"%")+
      "\n"+t.days+" 个活跃日 · 日均 "+count(t.calls/t.days)+" 次 / "+count(t.tokens===null?null:t.tokens/t.days)+" token / "+money(t.cost===null?null:t.cost/t.days)+
      "\n未决 "+t.pending+" · 未报 "+t.missing+" · 未结预留 "+money(unknown?null:held.reduce((n,x)=>n+x.reserved!,0))+
      "\n单价来源："+[...new Set(current.map(r=>source[r.price]))].join("、")+" · 含修订合并 "+current.filter(r=>r.merged).length+" 次"+budget+
      "\n\n按当前配置估算 30 日  ·  "+forecast(current):"还没有请求。连接验证也会在这里记账。";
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
  const views=["connect","policy","usage"];
  function show(id:string){
    clearNotice();
    for(const tab of views)el(tab).classList.toggle("settings-primary",id===tab);
    el("routes").hidden=id!=="connect";el("editor").hidden=id!=="policy";el("report").hidden=id!=="usage";
    el("pending").hidden=!dirty||id==="policy";
    status(dirty&&id==="policy"?"修改待应用。":"");
    if(id==="usage")attempt(()=>report());
    if(id==="policy"&&!dirty)render();
  }
  for(const tab of views)el(tab).onclick=()=>show(tab);
  el("discard").onclick=()=>{render();status("");};
  el("edit").onclick=()=>{show("policy");select("kind").focus();};
  el("save").onclick=()=>{
    // Reuse the visible editor's validation. Applying never initiates a connection.
    show("policy");el("apply").click();
    if(!dirty)show("connect");
    else if(el("status").textContent)el("status").scrollIntoView({block:"nearest"});
  };
  el("drop").onclick=()=>{el("discard").click();show("connect");};
  show("connect");
  return {
    get pending(){return dirty;},
    allowConnection(firstMeeting:boolean){
      if(dirty){
        el("pending").focus();
        el("pending").scrollIntoView({block:"nearest"});
        return false;
      }
      if(!firstMeeting)return true;
      try{policy=loadPolicy();}
      catch{show("policy");status("本机规则无法读取，请导入有效预设。");return false;}
      if(resolve(policy,"express","lead").value.enabled)return true;
      select("kind").value=lastKind="express";
      select("actor").value=lastActor="lead";
      show("policy");
      el("note").textContent="初遇需要澪的回应。请开启她的模型调用，应用后再连接。";
      // The remembered-route shortcut reveals this sheet on return from the guard.
      queueMicrotask(()=>{
        el("f-enabled").focus({preventScroll:true});
        el("note").scrollIntoView({block:"center"});
      });
      return false;
    }
  };
}
