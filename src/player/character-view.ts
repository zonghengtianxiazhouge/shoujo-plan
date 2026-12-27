import { castIds, townCards } from "../content/town/cast.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { trustOf } from "../interaction/context.ts";
import { attitudeRows,currentAttitude,usesMind } from "./attitude.ts";
import { interactionView } from "../interaction/state.ts";
import { personalLifeView } from "../life/goal-view.ts";
import type { LifeConfig, Metrics, Person } from "../life/types.ts";
import { storyView } from "../story/runtime.ts";
import { inspectorHistory,livePerson } from "./town-evidence.ts";

import { metricNames as metrics, playerMetric, internalMetrics } from "./town-labels.ts";

const reasons:Record<string,string>={
  chosen:"已选",eligible:"本可进行，另一个行动得分更高","in-transit":"正在路上","before-window":"时间还没到",
  "wrong-place":"地点不合适",closed:"地点尚未开放","missing-facility":"缺少设施","action-not-allowed":"场地不允许",
  unreachable:"无法及时到达","not-present":"对方不在场","just-chosen":"刚刚选择的行动需要先进行",inertia:"手头的事更值得继续",
  "waiting-for-appointment":"已到约定地点，正在等候",unwilling:"目前意愿较低","state-conflict":"当前状态不允许",
  "sold-out":"已经售罄","already-running":"已经在做","protected-action":"手头的事暂时不能中断",
  "resource":"可支配数量不足","needs-item":"缺少物品",capacity:"没有余量",store:"无法存入",retrieve:"无法取出",
};
const sourceNames:Record<string,string>={autonomy:"自己想做",external:"外界机会",schedule:"日程",resume:"继续先前的事"};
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
const listMetrics=(values:Metrics,labels:Record<string,string>)=>Object.entries(values).flatMap(([k,v])=>
  Object.hasOwn(labels,k) && !internalMetrics.has(k) ? [{label:labels[k]!,value:number(v)}] : []);

// The runtime scopes these to one engine and journal revision. Do not retain
// the entire conversation state for an inspectable character's four labels.
export function inspectionSources(engine:SimulationEngine){
  const story=storyView(engine),at=engine.nowMs;
  const history=new Map<string,ReturnType<typeof inspectorHistory>>();
  const interaction=usesMind(engine)?undefined:interactionView(engine);
  let attitude:ReturnType<typeof currentAttitude>|undefined;
  return {story,
    history(actor:string){
      if(!history.has(actor))history.set(actor,inspectorHistory(story,actor,at));
      return history.get(actor)!;
    },
    relations(actor:string){
      if(!interaction)return actor==="lead"?attitudeRows(attitude??=currentAttitude(engine)):[];
      return [{label:"对你",value:"信任 "+number(trustOf(interaction,{getAttribute:k=>engine.attribute(k)},actor))+" · 依赖 "+number(interaction.dependency[actor]??0)}];
    },
  };
}

/** UI-only inspection. The engine makes defensive copies. No reconsideration, recall or simulated input runs here. */
export function inspectTownPerson(engine:SimulationEngine,life:LifeConfig,requested:string, sources=inspectionSources(engine)) {
  const actor=castIds.find(id=>id===requested);
  if (!actor) return null;
  const {person,values:p}=livePerson(engine,life,actor),card=townCards[actor];
  const {story:s}=sources;
  const plans=personalLifeView(life,actor,person,s);
  const sections:InspectorSection[]=[];
  function section(title:string,rows:InspectorRow[]){ sections.push({title,rows}); }
  const actualPlace=person.active.some(a=>a.route)?"小镇路上":life.places[person.place]?.label??"小镇";
  const activity=person.active.map(a=>life.actions[a.id]?.label).filter(Boolean).join("、")||"暂时歇一会儿";
  section("身心状态",[
    ...listMetrics(p.attributes,metrics),...listMetrics(p.derived,metrics),
    ...Object.keys(p.immediate).flatMap(k=>{const label=playerMetric(k);return label?[{label,value:"此刻 "+number(p.immediate[k]!)+" · 平日 "+number(p.ordinary[k]!)+" · 长期 "+number(person.mood.lasting[k]!)}]:[];}),
    ...Object.keys(person.statuses).map(k=>({label:"眼下状态",value:life.states[k]?.label??"正在经历一种状态"})),
  ]);
  const items=Object.fromEntries(Object.entries(life.economy?.items??{}).map(([key,item])=>[key,item.label]));
  if (life.economy) items[life.economy.currency]="现金（元）";
  section("物品",listMetrics(person.resources,items));
  const tendencies=Object.fromEntries(card.tendencies.map(t=>[t.key,t.group+" · "+t.label]));
  section("人格",[
    ...listMetrics(person.traits,{...metrics,...tendencies}),
    ...plans.habits.map(h=>({label:h.label,value:"习惯强度 "+number(h.strength)})),
    ...plans.changes.map(c=>({label:c.label,value:time(c.at)+" · "+(c.delta>0?"+":"")+number(c.delta)})),
  ]);
  const relationName=(id:typeof castIds[number])=>id==="lead"?"澪":townCards[id].name;
  section("人际关系",[
    ...castIds.filter(id=>id!==actor).map(id=>({label:relationName(id),
      value:relationName(actor)+"对"+relationName(id)+" "+number(s.relationships[actor]?.[id]??0)+" · "+relationName(id)+"对"+relationName(actor)+" "+number(s.relationships[id]?.[actor]??0)})),
    ...sources.relations(actor),
  ]);
  section("心愿",plans.goals.map(g=>({label:g.label,value:g.status})));
  const {ongoing,recent}=sources.history(actor);
  section("正在经历",ongoing.map(row=>({...row})));
  section("经历",recent.map(f=>({label:time(f.at),value:f.title})));
  return {name:card.name,here:actualPlace+" · "+activity,sections};
}

/** Developer-only diagnostics; never included in the player-facing inspection result. */
export function inspectTownPersonDebug(engine:SimulationEngine,life:LifeConfig,actor:string):InspectorSection|null {
  if (!Object.hasOwn(life.actors,actor)) return null;
  const person=engine.attribute("life.person."+actor) as Person;
  const decision=person.decision;
  return {title:"最近一次行动选择",rows:decision ? [
    {label:"当时的契机",value:time(decision.at)+" · "+[...new Set(decision.triggers.map(t=>triggerLabel(t,life,actor)))].join("、")},
    ...decision.candidates.map(c=>({label:life.actions[c.action]?.label??"一项活动",
      value:decisionSource(c.source,life)+" · "+decisionReason(c.reason,life)+(c.score===null?"":" · 得分 "+number(c.score))})),
  ]:[]};
}
