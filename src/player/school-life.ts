import {ledger} from "../app/model-meter.ts";
import {people} from "../app/model-policy.ts";
import {castIds} from "../content/town/cast.ts";
import {schoolCost} from "./model-fields.ts";
import {setText} from "./reading-elements.ts";
import type {PlayerRuntime} from "./runtime.ts";

export const quickTalk="同学每场交谈最多 2 轮，不额外翻查记忆。";
export function explainPace(game:PlayerRuntime["game"]){
  return !!game?.aoniwa&&game.schoolLife.active&&game.schoolLife.talk!=="off";
}

export const schoolHTML=`<section class="settings-group" id="school-life" hidden>
  <div class="school-row">
    <label class="settings-toggle"><input type="checkbox" id="pair-online" aria-describedby="school-state school-cost"><span>同学生活</span></label>
    <span id="school-state" role="status"></span>
  </div>
  <p id="school-cost">${schoolCost}</p>
  <details id="school-usage">
    <summary>今天的交谈与用量</summary>
    <p id="school-limit"></p>
    <table><caption id="school-date"></caption>
      <thead><tr><th>人物</th><th>本局交谈决定</th><th>本机社交请求</th></tr></thead>
      <tbody>${castIds.map(id=>`<tr><th scope="row">${people[id]}</th><td></td><td></td></tr>`).join("")}</tbody>
    </table>
    <p>请求按游戏日期合计，包含其他存档、翻查和失败，不含验证。断开或读档后需重新开启。</p>
    <div class="settings-actions"><button type="button" id="school-budget">任务与预算</button>
      <button type="button" id="school-ledger">用量账本</button></div>
  </details>
</section>`;

export function bindSchoolLife(root:HTMLElement,world:PlayerRuntime,change:(on:boolean)=>void){
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>("#"+id)!;
  const box=el<HTMLInputElement>("pair-online"),details=el<HTMLDetailsElement>("school-usage");
  let current:PlayerRuntime["game"],connected=false,enrolled=false,shownMinute=-1;
  box.onclick=event=>{
    if(!event.isTrusted){event.preventDefault();return;}
    if(connected)change(box.checked);
    else refresh(false);
  };
  for(const [link,tab] of [["budget","policy"],["ledger","usage"]] as const){
    el("school-"+link).onclick=()=>{
      el("mc-"+tab).click();
      el("mc-"+tab).focus();
    };
  }
  function showCounts(time:number){
    const day=new Date(time).toISOString().slice(0,10);
    const game=world.game;
    if(!game)return;
    const decisions=game.schoolLife.decisions();
    let requests:ReturnType<typeof ledger>|undefined;
    try{requests=ledger().filter(r=>r.day===day&&r.kind==="social"&&!r.probe);}
    catch{/* A damaged ledger is not evidence of zero usage. */}
    setText(el("school-date"),day+(requests?"":" · 用量账本暂不可读"));
    for(const [index,id] of castIds.entries()){
      const cells=details.querySelectorAll("tbody tr")[index]!.querySelectorAll("td");
      setText(cells[0]!,String(decisions.get(id)??0));
      setText(cells[1]!,requests?String(requests.filter(r=>r.actor===id).length):"—");
    }
    shownMinute=Math.floor(time/60_000);
  }
  details.ontoggle=()=>{if(details.open)showCounts(world.observe().time);};
  function refresh(locked:boolean,time?:number){
    const game=world.game;
    const online=!!game?.models.ordinary;
    if(current!==game||online!==connected){
      current=game;connected=online;
      el("school-life").hidden=!game?.canEnablePairs;
      enrolled=!!game?.schoolLife.enrolled;
      box.checked=false;
      details.open=false;
    }
    if(!game?.canEnablePairs)return;
    if(box.disabled!==locked)box.disabled=locked;
    const school=game.schoolLife;
    if(online&&box.checked!==school.active)box.checked=school.active;
    if(school.active)enrolled=true;
    const talk=school.active?school.talk:undefined;
    const status=school.active?talk==="off"?"本次已开 · 自主交谈已在任务设置中关闭":
      talk==="outside"?"本次已开 · 当前不在交谈时段":"本次已开 · 允许自主交谈":
      (enrolled?"本局曾开启 · ":"")+(box.checked?"连接后开启":"本次未开");
    setText(el("school-state"),status);
    setText(el("school-limit"),game.aoniwa?
      "平时双方合计最多 8 轮。在线 10× 起、单次推进至少 30 分钟，或联网补算离开期间的生活时，"+quickTalk+"每日请求上限可在「任务与预算」设置。":
      "旧版学校存档沿用原规则。曾开启的存档重连后仍会按设置写同学日记。单独配置候选故事后，学校日结可能使用亲历和公开对话。");
    if(details.open&&time!==undefined&&Math.floor(time/60_000)!==shownMinute)showCounts(time);
  }
  return {refresh,selected:()=>!box.disabled&&box.checked};
}
