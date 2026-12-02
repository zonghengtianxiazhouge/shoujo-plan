import { castIds, townCards } from "../content/town/cast.ts";
import { crisisStageTitle } from "../content/town/crises.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { trustOf } from "../interaction/context.ts";
import { interactionView } from "../interaction/state.ts";
import { project } from "../life/attributes.ts";
import { personalLifeView } from "../life/goal-view.ts";
import type { LifeConfig, Metrics, Person } from "../life/types.ts";
import { storyView } from "../story/runtime.ts";
import type { Chain, Status } from "../story/types.ts";
import { crisisName, evidenceWords, factTitle } from "./town-evidence.ts";

import { metricNames as metrics } from "./town-labels.ts";

const reasons:Record<string,string>={
  chosen:"已选",eligible:"本可进行，另一个行动得分更高","in-transit":"正在路上","before-window":"时间还没到",
  "wrong-place":"地点不合适",closed:"地点尚未开放","missing-facility":"缺少设施","action-not-allowed":"场地不允许",
  unreachable:"无法及时到达","not-present":"对方不在场","just-chosen":"刚刚选择的行动需要先进行",inertia:"手头的事更值得继续",
  "waiting-for-appointment":"已到约定地点，正在等候",unwilling:"目前意愿较低","state-conflict":"当前状态不允许",
  "sold-out":"已经售罄","already-running":"已经在做","protected-action":"手头的事暂时不能中断",
  "resource":"可支配数量不足","needs-item":"缺少物品",capacity:"没有余量",store:"无法存入",retrieve:"无法取出",
};
const sourceNames:Record<string,string>={autonomy:"自己想做",external:"外界机会",schedule:"日程",resume:"继续先前的事"};
const statusNames:Record<Status,string>={active:"进行中",pending:"尚未开始",paused:"暂时搁置",completed:"已完成",failed:"未能如愿",expired:"已经到期",canceled:"已取消"};
const number=(n:number)=>String(Math.round(n*10)/10);
const time=(at:number)=>new Date(at).toISOString().slice(5,16).replace("T"," ");
export const inspectorPeople=castIds.map(id=>({id,name:townCards[id].name}));
export type InspectorRow={label:string;value:string};
export type InspectorSection={title:string;rows:InspectorRow[]};

function decisionSource(raw:string,life:LifeConfig) {
  const [origin,destination]=raw.split("→"),[type,key]=origin!.split(":");
  const action=destination && life.actions[destination]?.label;
  const need=key && metrics[key];
  return (sourceNames[type!]??"眼前的安排")+(action?" · 前往"+action:need?" · "+need:"");
}
function decisionReason(raw:string,life:LifeConfig) {
  const [key,object]=raw.split(":");
  const item=object && (object===life.economy?.currency?"现金":life.economy?.items[object]?.label);
  return (reasons[key!]??"当时的行动条件不合适")+(item?" · "+item:"");
}
function triggerLabel(raw:string,life:LifeConfig,actor:string) {
  const [key,detail]=raw.split(":");
  const action=detail && life.actions[detail]?.label;
  const meeting=detail && life.actors[actor]?.weekly.find(w=>w.id===detail);
  switch(key) {
    case "need":return (detail && metrics[detail] || "生活需要")+"到了需要留意的时候";
    case "complete":return "完成了"+(action??"手头的事");
    case "progress":return (action??"手头的事")+"到了下一步";
    case "fail":case "abandon":return (action??"先前的行动")+"未能继续";
    case "schedule":case "missed":return (meeting && life.actions[meeting.action]?.label || "一项日程")+(key==="missed"?"错过了时段":"到了安排的时段");
    case "day":return "新的一天开始";
    case "external":return "收到了外界机会";
    case "state-ended":return (detail && life.states[detail]?.label || "先前的状态")+"结束";
    default:return "眼下的条件到了重新考虑的时刻";
  }
}
const listMetrics=(values:Metrics,labels:Record<string,string>)=>Object.entries(values).map(([k,v])=>({label:labels[k]??k,value:number(v)}));

export const inspectionSources=(engine:SimulationEngine)=>({story:storyView(engine),interaction:interactionView(engine)});

/** UI-only inspection. The engine makes defensive copies. No reconsideration, recall or simulated input runs here. */
export function inspectTownPerson(engine:SimulationEngine,life:LifeConfig,requested:string, sources=inspectionSources(engine)) {
  const actor=castIds.find(id=>id===requested);
  if (!actor) return null;
  const person=engine.attribute("life.person."+actor) as Person, card=townCards[actor];
  const {story:s,interaction}=sources, p=project(life,person,engine.nowMs);
  const plans=personalLifeView(life,actor,person,s);
  const sections:InspectorSection[]=[];
  function section(title:string,rows:InspectorRow[]){ sections.push({title,rows}); }
  const actualPlace=person.active.some(a=>a.route)?"小镇路上":life.places[person.place]?.label??"小镇";
  const activity=person.active.map(a=>life.actions[a.id]?.label).filter(Boolean).join("、")||"暂时歇一会儿";
  section("身体与心情",[
    ...listMetrics(p.attributes,metrics),...listMetrics(p.derived,metrics),
    ...Object.keys(p.immediate).map(k=>({label:metrics[k]??k,value:"此刻 "+number(p.immediate[k]!)+" · 平日 "+number(p.ordinary[k]!)+" · 长期 "+number(person.mood.lasting[k]!)})),
    ...Object.keys(person.statuses).map(k=>({label:"眼下状态",value:life.states[k]?.label??"正在经历一种状态"})),
  ]);
  const items=Object.fromEntries(Object.entries(life.economy?.items??{}).map(([key,item])=>[key,item.label]));
  if (life.economy) items[life.economy.currency]="现金（元）";
  section("随身物品",listMetrics(person.resources,items));
  const tendencies=Object.fromEntries(card.tendencies.map(t=>[t.key,t.group+" · "+t.label]));
  section("性格、兴趣与习惯",[
    ...listMetrics(person.traits,{...metrics,...tendencies}),
    ...plans.habits.map(h=>({label:h.label,value:"习惯强度 "+number(h.strength)+" · 已有 "+h.days+" 天记录"})),
    ...plans.changes.map(c=>({label:c.label,value:time(c.at)+" · "+(c.delta>0?"+":"")+number(c.delta)+"　"+c.evidence.map(id=>evidenceWords(s,id)).join("、")})),
  ]);
  section("关系",[
    ...castIds.filter(id=>id!==actor).map(id=>({label:townCards[id].name,
      value:"她对对方 "+number(s.relationships[actor]?.[id]??0)+" · 对方对她 "+number(s.relationships[id]?.[actor]??0)})),
    {label:"对神明",value:"信任 "+number(trustOf(interaction,{getAttribute:k=>engine.attribute(k)},actor))+" · 依赖 "+number(interaction.dependency[actor]??0)},
  ]);
  section("她的目标",plans.goals.map(g=>({label:g.label,value:[g.status,g.motive,g.progress,...g.evidence.map(id=>evidenceWords(s,id))].filter(Boolean).join(" · ")})));
  const goalNames=Object.fromEntries(castIds.flatMap(id=>townCards[id].goals.map(g=>[g.id,g.label])));
  function storyRow(c:Chain):InspectorRow {
    const def=s.definitions[c.definition+"@"+c.version], node=def?.nodes[c.node];
    const offer=node?.offer??Object.values(def?.nodes??{}).find(n=>n.offer)?.offer;
    const stage=crisisStageTitle(c.id,c.node) ?? (c.slot ? {soft:"已经约好时间",travel:"正在赴约",actual:"正在做约好的事"}[c.slot.stage] :
      node?.kind==="choice"?"正在衡量是否应下":node?.kind==="encounter"?"等待相遇的机会":"等待事情进展");
    const name=crisisName(c.id)??goalNames[c.id]??(offer && life.actions[offer.action]?.label)??"镇上的日常";
    const refs=c.latest?[c.latest]:c.causes;
    return {label:name,value:[statusNames[c.status],stage,...refs.slice(-2).map(id=>evidenceWords(s,id))].join(" · ")};
  }
  const mine=new Set(card.goals.map(g=>g.id));
  const connected=(c:Chain)=>crisisName(c.id) || mine.has(c.id) || c.slot?.actors.includes(actor) ||
    Object.values(s.definitions[c.definition+"@"+c.version]?.nodes??{}).some(n=>n.score?.actor===actor || n.offer?.actors.includes(actor));
  const chains=[...Object.values(s.active).filter(connected),...Object.values(s.archive).filter(c=>crisisName(c.id))];
  section("事态与阶段",chains.map(storyRow));
  const decision=person.decision;
  section("最近一次行动选择",decision ? [
    {label:"当时的契机",value:time(decision.at)+" · "+[...new Set(decision.triggers.map(t=>triggerLabel(t,life,actor)))].join("、")},
    ...decision.candidates.map(c=>({label:life.actions[c.action]?.label??"一项活动",
      value:decisionSource(c.source,life)+" · "+decisionReason(c.reason,life)+(c.score===null?"":" · 得分 "+number(c.score))})),
  ]:[]);
  section("近期经历与前因",s.facts.filter(f=>f.actors.includes(actor) && factTitle(f)).slice(-8).reverse().map(f=>({
    label:time(f.at)+" · "+factTitle(f)!,value:f.causes.length?f.causes.map(c=>evidenceWords(s,c.id)).join("、"):"这段经历是记录的起点。",
  })));
  return {name:card.name,here:actualPlace+" · "+activity,sections};
}
