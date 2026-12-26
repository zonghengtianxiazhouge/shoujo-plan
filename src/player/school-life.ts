import {castIds,townCards} from "../content/town/cast.ts";
import {schoolCost} from "./model-fields.ts";
import {setText} from "./reading-elements.ts";
import type {PlayerRuntime} from "./runtime.ts";

export const schoolHTML=`<section class="settings-group" id="school-life" hidden>
  <div class="school-row">
    <label class="settings-toggle"><input type="checkbox" id="pair-online" aria-describedby="school-state school-cost"><span>同学生活</span></label>
    <span id="school-state" role="status"></span>
  </div>
  <p id="school-cost">${schoolCost}</p>
  <details id="school-usage">
    <summary>今天的交谈</summary>
    <p id="school-limit"></p>
    <table><caption id="school-date"></caption>
      <thead><tr><th>人物</th><th>今日交谈决定</th></tr></thead>
      <tbody>${castIds.map(id=>`<tr><th scope="row">${townCards[id].name}</th><td></td></tr>`).join("")}</tbody>
    </table>
    <p>断开或读档后需重新开启。</p>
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
  function showCounts(time:number){
    const day=new Date(time).toISOString().slice(0,10);
    const game=world.game;
    if(!game)return;
    const decisions=game.schoolLife.decisions();
    setText(el("school-date"),day);
    for(const [index,id] of castIds.entries()){
      const cells=details.querySelectorAll("tbody tr")[index]!.querySelectorAll("td");
      setText(cells[0]!,String(decisions.get(id)??0));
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
      "每场交谈双方合计最多 8 轮。":
      "旧版学校存档沿用原规则。曾开启的存档重连后仍会按设置写同学日记。单独配置候选故事后，学校日结可能使用亲历和公开对话。");
    if(details.open&&time!==undefined&&Math.floor(time/60_000)!==shownMinute)showCounts(time);
  }
  return {refresh,selected:()=>!box.disabled&&box.checked};
}
