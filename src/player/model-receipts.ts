import { billAmount, cost, reconcile, type Entry } from "../app/model-meter.ts";
import { modules, people, rates, type Actor } from "../app/model-policy.ts";
import { safeIssue } from "./model-fields.ts";

export const money=(n:number|null)=>n===null?"未知":"$"+Number(n.toPrecision(9));
export const count=(n:number|null|undefined)=>n==null?"未报":n.toLocaleString("zh-CN",{maximumFractionDigits:1});

// One selection, one explicitly confirmed charge. Filtering never changes which
// ledger ID is settled, even if another window records a new request meanwhile.
export function showReceipts(root:HTMLElement,rows:Entry[],updated:(message:string)=>void){
  const pending=rows.filter(r=>r.cost===null);
  root.hidden=!rows.length;
  root.innerHTML=`<summary></summary>
    <label class="settings-field"><span>请求</span><select id="mc-receipt"></select></label>
    <p id="mc-evidence"></p>
    <fieldset id="mc-check-bill">
      <legend>核对这笔费用</legend>
      <label class="settings-field"><span>依据</span><select id="mc-proof">
        <option value="bill">服务商账单</option><option value="rates">当时的单价</option>
      </select></label>
      <label class="settings-field"><span id="mc-value-label"></span>
        <input id="mc-value" maxlength="99" autocomplete="off" spellcheck="false"></label>
      <p id="mc-quote"></p>
      <label class="settings-toggle" hidden><input type="checkbox" id="mc-free"><span>已核实服务商没有收费</span></label>
      <button type="button" id="mc-reconcile">确认金额</button>
      <output role="status"></output>
    </fieldset>`;
  if(!rows.length)return;
  const get=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  get("summary").textContent=pending.length?`${pending.length} 笔费用待核对`:"逐笔查看";
  const picker=get<HTMLSelectElement>("#mc-receipt"),editor=get<HTMLFieldSetElement>("fieldset");
  const proof=get<HTMLSelectElement>("#mc-proof"),value=get<HTMLInputElement>("#mc-value"),free=get<HTMLInputElement>("#mc-free");
  const result=get("output"),quote=get("#mc-quote");
  const entries=[...pending.reverse(),...rows.filter(r=>r.cost!==null).reverse()];
  picker.replaceChildren(...entries.map((r,i)=>{
    const when=r.day+(r.hour===undefined?"":" "+r.hour+"时");
    const who=r.actor?people[r.actor as Actor]+" · ":"";
    const what=(r.probe?"验证 · ":"")+modules[r.kind].label;
    return new Option(`${i+1}. ${when} · ${who}${what} · ${r.cost===null?"待核对":money(r.cost)}`,String(i));
  }));
  const selected=()=>entries[picker.selectedIndex]!;
  function preview(){
    free.checked=false;free.parentElement!.hidden=true;
    quote.textContent=result.textContent="";
    const s=value.value.trim();if(!s)return;
    let amount:number;
    if(proof.value==="rates"){
      try{
        const calculated=cost(selected().usage!,rates(s));
        if(calculated===null){quote.textContent="用量不完整，请按服务商账单核对。";return;}
        amount=calculated;
      }catch{return;}
    }else{
      try{amount=billAmount(s);}catch{return;}
    }
    quote.textContent="确认后，这笔按 "+money(amount)+" 计入本机预算。";
    free.parentElement!.hidden=amount!==0;
  }
  function reset(){
    const byRate=proof.value==="rates";
    get("#mc-value-label").textContent=byRate?"每百万 token · 美元":"实付金额 · 美元";
    value.inputMode=byRate?"text":"decimal";
    value.placeholder=byRate?"普通输入  缓存读取  缓存写入  输出":"按账单填写";
    value.value="";preview();
  }
  function pick(){
    const r=selected(),u=r.usage;
    const usage=u?`输入 ${count(u.input)} · 输出 ${count(u.output)} token · 缓存读 / 写 ${count(u.cacheRead)} / ${count(u.cacheWrite)}`:
      r.status==="pending"?"还没收到回执，可能已收费。":"服务商没有返回用量。";
    const source=r.reconciled==="bill"?"按账单核对":r.reconciled==="rates"?"按历史单价核对":r.cost!==null?"按回执估算":"金额未确认";
    get("#mc-evidence").textContent=[
      r.submittedAtMs?"本机时间 "+new Date(r.submittedAtMs).toLocaleString("zh-CN"):"",
      r.bytes===undefined?"":`请求大小 ${count(r.bytes)} 字节`,usage,
      "发送时单价："+({manual:"手动填写",astra:"项目参考价",unknown:"未知"})[r.price],
      `原预留 ${money(r.reserved)} · ${source}`+(r.cost===null?"":" "+money(r.cost)),
      r.historicalPrices?"历史单价 "+r.historicalPrices.join(" / "):""
    ].filter(Boolean).join("\n");
    editor.hidden=r.cost!==null;
    proof.options[1]!.disabled=!u;
    proof.value="bill";reset();
  }
  picker.onchange=pick;proof.onchange=reset;value.oninput=preview;
  get("button").onclick=async()=>{
    const row=selected();
    editor.disabled=picker.disabled=true;
    try{
      const entry=await reconcile(row.id,{...proof.value==="rates"?{prices:value.value}:{amount:value.value},confirmZero:free.checked});
      updated("已核对这笔费用，按 "+money(entry.cost)+" 计入预算。");
    }catch(error){
      result.textContent=safeIssue(error,"没有更改这笔记录，请刷新后重试。");
    }finally{editor.disabled=picker.disabled=false;}
  };
  pick();
}
