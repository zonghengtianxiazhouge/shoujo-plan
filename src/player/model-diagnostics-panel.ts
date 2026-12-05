import type { ModelDiagnostics, ModelTraceEntry } from "../model/diagnostics.ts";

const stages = {
  understand: "理解来话",
  express: "生成回复",
} as const;
const statusLabels: Record<string,string> = {
  running:"处理中", done:"判定完成", failed:"未通过", timeout:"等待超时", cancelled:"任务已取消", expired:"已过期", superseded:"已被新尝试取代",
};

function element<K extends keyof HTMLElementTagNameMap>(tag:K, text?:string) {
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
}

function updateText(node:HTMLElement,text:string) {
  if(node.textContent!==text)node.textContent=text;
}

function section(title:string,attribute:string) {
  const details=element("details");
  details.className="model-trace-step";
  const code=element("pre");
  code.dataset.traceField=attribute;
  code.tabIndex=0;
  details.append(element("summary",title),code);
  return {details,code};
}

/** Every value here came from a single attempt; never inject provider text as HTML. */
function createAttemptView() {
  const node=element("article");
  node.className="model-trace-attempt";
  const title=element("h4"), caption=element("p"), decision=element("p"), final=element("p");
  caption.className="settings-help";
  decision.dataset.traceField="decision";
  final.dataset.traceField="final";
  const assembly=section("1 · 程序组装的提示词","assembly");
  const request=section("2 · 交给服务的原始请求体","request");
  const response=section("3 · 模型返回的原始文本","response");
  const parsed=section("4 · 程序校验后的结构","parsed");
  const receipt=section("5 · 理解与结算回执","receipt");
  node.append(title,caption,assembly.details,request.details,response.details,parsed.details,receipt.details,decision,final);
  let key:string|undefined;
  return {
    node,
    render(entry:ModelTraceEntry) {
      if(entry.key!==key){
        key=entry.key;
        for(const step of [assembly,request,response,parsed,receipt])step.details.open=false;
      }
      const route=[entry.format,entry.endpoint&&"POST "+entry.endpoint,entry.finish&&"结束状态 "+entry.finish].filter(Boolean).join(" · ");
      const at=new Date(entry.at).toISOString().slice(0,16).replace("T"," ");
      updateText(title,`${stages[entry.task]} · 第 ${entry.attempt} 次 · ${statusLabels[entry.status??"running"]??entry.status}`);
      updateText(caption,`${at}（游戏内） · ${entry.turn}${route?"\n"+route:""}`);
      updateText(assembly.code,entry.assembly??"本阶段未组装模型提示词。");
      updateText(request.code,entry.request??"本阶段没有可显示的网络请求体。");
      updateText(response.code,entry.response??"没有收到可显示的回复文本。");
      updateText(parsed.code,entry.parsed??"暂无可送交结算的结构。");
      receipt.details.hidden=entry.task!=="understand"||!entry.result;
      updateText(receipt.code,entry.task==="understand"?entry.result??"":"");
      updateText(decision,"程序判定："+(entry.decision??"等待本次尝试完成…")+
        (entry.transportFailure?"\n服务适配器："+entry.transportFailure:""));
      final.hidden=entry.task!=="express";
      updateText(final,entry.task==="express"
        ? "最终送达："+(entry.finalText??entry.result??"等待本次尝试完成…")+(entry.finalText&&entry.result?"〔"+entry.result+"〕":"")
        : "");
    },
  };
}

export function createModelDiagnosticsPanel(get:()=>ModelDiagnostics|undefined) {
  const node=element("section");
  node.id="model-diagnostics";
  node.className="settings-group";
  const title=element("h3","模型调试");
  const toggle=element("input");
  toggle.id="model-diagnostics-enabled";
  toggle.type="checkbox";
  const label=element("label");
  label.className="settings-toggle";
  label.append(toggle,element("span","记录本次会话的普通交流"));
  const description=element("p","勾选后再和澪交流。记录只在当前会话内存中保留，不进存档；关闭、刷新或读档即清除。提示词可能含交流原文，分享截图前请检查。");
  description.className="settings-help";
  const optionLabel=element("label","轮次与阶段");
  optionLabel.className="settings-field";
  const select=element("select");
  select.id="model-diagnostics-attempt";
  optionLabel.append(select);
  const clear=element("button","清空调试记录");
  clear.id="model-diagnostics-clear";
  clear.type="button";
  const empty=element("p","本次会话还没有普通交流记录。");
  empty.className="settings-help";
  const controls=element("div");
  const view=createAttemptView();
  controls.append(optionLabel,clear,empty,view.node);
  node.append(title,label,description,controls);
  let current:ModelDiagnostics|undefined, revision=-1, followLatest=true, entries:ModelTraceEntry[]=[];
  let unsubscribe:()=>void=()=>{};
  function draw() {
    const active=entries.find(e=>e.key===select.value);
    view.node.hidden=!active;
    if(active)view.render(active);
    else if(view.node.textContent) {
      // An earlier selection may contain prompt data; remove it from the DOM as well.
      for(const output of view.node.querySelectorAll<HTMLElement>("pre,[data-trace-field],h4,p"))updateText(output,"");
    }
    empty.hidden=entries.length!==0;
    select.disabled=clear.disabled=entries.length===0;
  }
  function refresh() {
    const next=get();
    toggle.disabled=!next;
    toggle.checked=next?.enabled??false;
    controls.hidden=!toggle.checked;
    if(next===current&&revision===(next?.version??-1))return;
    if(next!==current){
      unsubscribe();current=next;followLatest=true;
      unsubscribe=next?.onClear(refresh)??(()=>{});
    }
    const selected=followLatest?"":select.value;
    revision=next?.version??-1;
    entries=next?.enabled?next.entries():[];
    select.replaceChildren(...entries.map(e=>new Option(`[${stages[e.task]} · ${e.attempt}] ${e.input?.trim().slice(0,50)||"澪主动交流"} · ${e.turn}`,e.key)));
    if(entries.some(e=>e.key===selected))select.value=selected;
    if(!entries.length)followLatest=true;
    draw();
  }
  toggle.onchange=()=>{get()?.configure(toggle.checked);refresh();};
  select.onchange=()=>{followLatest=false;draw();};
  clear.onclick=()=>{get()?.clear();followLatest=true;refresh();};
  return {node,refresh,destroy(){unsubscribe();entries=[];select.replaceChildren();draw();}};
}

export function createTurnModelDiagnostics() {
  const node=element("details");
  node.className="model-trace-inline";
  node.append(element("summary","查看这一轮的模型调试"));
  const entries=element("div");
  node.append(entries);
  const views=new Map<string,ReturnType<typeof createAttemptView>>();
  let snapshot:readonly ModelTraceEntry[]=[];
  // Fully render only when expanded so looking through the dialogue stays responsive.
  function render(){
    if(!node.open)return;
    for(const [key,view] of views)if(!snapshot.some(entry=>entry.key===key)){view.node.remove();views.delete(key);}
    for(const entry of snapshot){
      let view=views.get(entry.key);
      if(!view){view=createAttemptView();views.set(entry.key,view);entries.append(view.node);}
      view.render(entry);
    }
  }
  node.ontoggle=()=>{if(node.open)render();};
  return {
    node,
    update(next:readonly ModelTraceEntry[]){
      snapshot=next;
      node.hidden=!next.length;
      if(!next.length){node.open=false;views.clear();entries.replaceChildren();return;}
      render();
    },
  };
}
