import type { SimulationEngine } from "../core/engine.ts";
import { dayNumber, occurrence } from "../life/calendar.ts";
import { lifeView, sendLifeInput } from "../life/runtime.ts";
import { HOUR, MINUTE } from "../life/types.ts";
import type { Command, LifeConfig, Metrics } from "../life/types.ts";

const names: Record<string, string> = {
  satiety: "饱腹", water: "水分", energy: "精力", knowledge: "学业", ease: "安心", joy: "愉快",
  coins: "零钱", portions: "口粮", pages: "已读页数", comfort: "舒适度",
};
const reasons: Record<string, string> = {
  chosen: "选中", eligible: "可行，未选", "already-running": "已在进行", inertia: "当前行动更难打断",
  "protected-action": "当前行动不可打断", "before-window": "尚未到时间", "wrong-place": "地点不符",
  closed: "地点关闭", "missing-facility": "缺少设施", "action-not-allowed": "地点不允许",
  "not-present": "对方不在场", "in-transit": "正在路上", "state-conflict": "状态不允许",
  unreachable: "当前无可走路线", unwilling: "角色不愿意", "just-chosen": "与刚选中的行动冲突",
};
const outcomes: Record<string, string> = {
  "on-time": "准时", late: "迟到", missed: "缺席", canceled: "取消", changed: "改期",
  "change-refused": "未变更", accepted: "接受", declined: "拒绝", observed: "已感知",
};
const metricText = (values: Metrics, decimal = true) => Object.entries(values)
  .map(([key, value]) => `${names[key] ?? key} ${decimal ? value.toFixed(1) : value}`).join("　");
const hm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

export function attachLifePanel(root: HTMLElement, config: LifeConfig, current: () => SimulationEngine,
  useWorld: (operation: () => void) => void, status: (value: string) => void) {
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#life-${id}`)!;
  const actor = el<HTMLSelectElement>("actor");
  const events = el<HTMLSelectElement>("event");
  const label = (id: string): string => config.places[id]?.label ?? id;
  const action = (id: string): string => config.actions[id]?.label ?? id;
  for (const [id, person] of Object.entries(config.actors)) actor.add(new Option(person.label, id));
  for (const [id, opportunity] of Object.entries(config.opportunities)) events.add(new Option(opportunity.label, id));
  events.add(new Option("切换学校开关", "toggle-school"));
  events.add(new Option("取消角色今天的日程", "cancel-plan"));
  actor.addEventListener("change", () => render());
  for (const [id, delta] of [["step-short", 10 * MINUTE], ["step-hour", HOUR]] as const) {
    el(id).addEventListener("click", () => useWorld(() => {
      current().advanceVirtual(delta);
      status(delta === HOUR ? "已推进 1 虚拟小时。" : "已推进 10 虚拟分钟。");
    }));
  }
  el("send").addEventListener("click", () => useWorld(() => {
    const engine = current();
    const view = lifeView(engine, config);
    const id = events.value;
    let input: Command;
    if (id === "toggle-school") input = { type: "environment", place: "school", closed: !view.environment.closed.includes("school") };
    else if (id === "cancel-plan") {
      const day = dayNumber(engine.nowMs);
      const person = view.people.find((p) => p.id === actor.value)!;
      const plan = config.actors[person.id]!.weekly.map((entry) => occurrence(person, day, entry))
        .find((p) => p && p.end > engine.nowMs && !person.plans[p.key]);
      if (!plan) throw new Error("这位角色今天没有可取消的日程。");
      input = { type: "schedule", actor: person.id, day, id: plan.id, override: null };
    } else input = { type: "opportunity", actor: actor.value, id };
    const previousHistory = engine.historySize;
    sendLifeInput(engine, input);
    const newest = engine.historyTail(engine.historySize - previousHistory).find((item) => item.id === "life.opportunity");
    const payload = newest?.payload;
    const result = payload && typeof payload === "object" && !Array.isArray(payload) ? String(payload.result) : null;
    status(result ? `事件已投递：${outcomes[result] ?? result}。` :
      input.type === "environment" ? `学校已${input.closed ? "关闭" : "开放"}。` : "当天日程已取消。");
  }));
  const write = (id: string, value: string): void => { if (el(id).textContent !== value) el(id).textContent = value; };

  function render(): void {
    const engine = current();
    const view = lifeView(engine, config);
    const person = view.people.find((value) => value.id === actor.value)!;
    const destination = person.active.find((run) => run.route)?.route?.nodes.at(-1);
    const here = person.location ? label(person.location) : destination ? `在路上 → ${label(destination)}` : "移动中";
    const peers = view.people.filter((p) => p.id !== person.id && p.location && p.location === person.location).map((p) => p.label);
    const ordinary = view.ordinary.filter((p) => p.place).map((p) => `${p.label} · ${label(p.place!)}`);
    write("place", `地点：${here}${peers.length ? `　同处：${peers.join("、")}` : ""}${ordinary.length ? `　｜　${ordinary.join("、")}` : ""}`);
    const running = person.active.map((run) => `${action(run.id)}　${Math.floor(run.progress * 100)}%` +
      (Object.keys(run.reserved).length ? `（预留 ${metricText(run.reserved, false)}）` : ""));
    const pending = person.suspended.map((run) => `待续：${action(run.id)}　${Math.floor(run.progress * 100)}%`);
    write("action", [...running, ...pending].join("\n") || "当前没有行动");
    write("physical", [
      ...Object.entries(person.attributes).map(([key, value]) => `${names[key] ?? key} ${value.toFixed(1)}`),
      `舒适度 ${person.derived.comfort.toFixed(1)}`,
      `状态：${Object.keys(person.statuses).map((id) => config.states[id]?.label ?? id).join("、") || "无"}`,
    ].join("\n"));
    write("mood", [
      `即时　${metricText(person.immediate)}`, `常态　${metricText(person.ordinary)}`,
      `长期　${metricText(person.mood.lasting)}`, "", metricText(person.resources, false),
    ].join("\n"));
    const decision = person.decision;
    write("decision", decision ? [
      `${hm(decision.at)}　选中：${decision.chosen.map(action).join("、") || "维持当前行动或暂缓"}`,
      `触发：${decision.triggers.join(" / ")}`,
      ...decision.candidates.slice().sort((a, b) => Number(b.reason === "chosen") - Number(a.reason === "chosen") ||
        (b.score ?? 0) - (a.score ?? 0)).map(({ action: id, source, score, reason }) =>
        `${action(id)} · ${score?.toFixed(1) ?? "—"} · ${reasons[reason] ?? reason}　[${source}]`),
    ].join("\n") : "暂未作出选择");
    const recent = engine.historyTail(150).flatMap(({ id, atMs, payload }) => {
      if (payload === null || typeof payload !== "object" || Array.isArray(payload) || payload.actor !== person.id) return [];
      if (id === "life.resource") return [`${hm(atMs)}　${names[String(payload.resource)] ?? payload.resource} ${Number(payload.delta) > 0 ? "+" : ""}${payload.delta} → ${payload.balance}　[${payload.source}]`];
      if (id === "life.schedule") return [`${hm(atMs)}　日程 ${payload.id}：${outcomes[String(payload.result)] ?? payload.result}`];
      return [];
    });
    write("ledger", recent.slice(-12).join("\n") || "最近没有日程或资源变动");
  }

  return { render, disable: (disabled: boolean) => {
    root.querySelectorAll<HTMLButtonElement>("#life-controls button").forEach((control) => { control.disabled = disabled; });
  } };
}
