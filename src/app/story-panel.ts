import { DAY_MS } from "../core/clock.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { HOUR } from "../life/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { mockStoryProposal } from "../model/story-mock.ts";
import { knownBy } from "../story/ledger.ts";
import { sendStoryInput, storyView } from "../story/runtime.ts";
import type { Chain, Query } from "../story/types.ts";

const statuses: Record<string, string> = { pending: "待触发", active: "进行中", paused: "已暂停", completed: "已完成",
  failed: "失败", expired: "已失效", canceled: "已取消", soft: "软占用", travel: "正在赴约", actual: "实际占用" };
const labels: Record<string, string> = { "borrow-notebook": "借作业", bookstore: "周末书店", "temporary-closure": "临时停课",
  "reading-recommendation": "同学推荐闲书", "notebook-lent": "已借出笔记", "notebook-returned": "已归还笔记",
  "notebook-overdue": "笔记未按时归还", "building-inspection": "幕后检查校舍", "class-canceled": "收到停课通知",
  "school-reopened": "学校重新开放", "teacher-accepted": "老师接受说明", "teacher-warned": "老师提出提醒",
  "bookstore-promised": "接受书店邀约", "bookstore-visited": "履行书店约定", "bookstore-declined": "拒绝书店邀约",
  "bookstore-absent": "未能赴约", "probability-check": "概率检定", "traits-settled": "人格结算",
  "chain-completed": "支线结案", "chain-expired": "支线失效", "chain-canceled": "支线取消", "chain-failed": "支线失败",
  "commitment-outcome": "约定及结果", "obstacle-adjustment": "阻碍与调整", "news-plan": "获知新消息",
  "open-hook": "待解决线索", "turning-point": "关键转折", "received-claim": "收到的消息" };
const channels: Record<string, string> = { experienced: "亲历", witnessed: "目击", notified: "通知", told: "转述" };
const name = (value: string) => labels[value] ?? value;
const time = (ms: number) => new Date(ms).toISOString().slice(5, 16).replace("T", " ");
const example = "reading-example";

function condition(q: Query, life: LifeConfig): string {
  if (q.type === "time") return `建链后 ${q.minute} 分钟`;
  if (q.type === "fact") return `已有事实：${name(q.tag)}`;
  const who = "actor" in q ? life.actors[q.actor]!.label : "";
  const place = "place" in q ? life.places[q.place]!.label : "";
  switch (q.type) {
    case "weather": return `${place}天气为 ${q.value}`;
    case "open": return `${place}开放`;
    case "reachable": return `${who}可抵达${place}`;
    case "present": return `${who}在${place}`;
    case "known": return `${who}知道：${name(q.tag)}`;
    case "state": return `${who}处于「${life.states[q.key]!.label}」`;
    case "free": return `${who}在第 ${q.minute} 分钟有空，持续 ${q.duration} 分钟`;
    default: return `${who}的${"key" in q ? q.key : `关系 ${life.actors[q.other]!.label}`} ${({ gte: "≥", lte: "≤", eq: "=" })[q.op]} ${q.value}`;
  }
}

export function attachStoryPanel(root: HTMLElement, life: LifeConfig, current: () => SimulationEngine,
  useWorld: (action: () => void) => void, status: (message: string) => void, viewChanged: (privateView: boolean) => void) {
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#story-${id}`)!;
  const chain = el<HTMLSelectElement>("chain");
  const perspective = el<HTMLSelectElement>("perspective");
  const write = (id: string, text: string) => { el(id).textContent = text; };
  let seen: SimulationEngine | null = null;
  let size = -1;
  let disabled = false;
  perspective.add(new Option("调试全知", ""));
  for (const [id, person] of Object.entries(life.actors)) perspective.add(new Option(person.label, id));
  perspective.addEventListener("change", () => { viewChanged(Boolean(perspective.value)); render(true); });
  chain.addEventListener("change", () => render(true));
  const command = (op: string) => `panel-${op}-${current().historySize}`;
  el("inject").addEventListener("click", () => useWorld(() => {
    sendStoryInput(current(), { op: "register", request: command("register"), id: example, definition: mockStoryProposal() });
    chain.add(new Option("同学推荐闲书", example));
    chain.value = example;
    status("固定 JSON 已通过校验并加入支线。");
  }));
  el("revise").addEventListener("click", () => useWorld(() => {
    sendStoryInput(current(), { op: "revise", request: command("revise"), id: example, definition: mockStoryProposal(true) });
    chain.value = example;
    status("未来节点已更新；已发生事实保留。");
  }));
  el("pause").addEventListener("click", () => useWorld(() => {
    const paused = storyView(current()).active[chain.value]?.status === "paused";
    const op = paused ? "resume" : "pause";
    sendStoryInput(current(), { op, request: command(op), id: chain.value, ...(!paused ? { freeze: true } : {}) });
    status(paused ? "已恢复支线。" : "支线和期限已暂停。");
  }));
  el("cancel").addEventListener("click", () => useWorld(() => {
    sendStoryInput(current(), { op: "cancel", request: command("cancel"), id: chain.value });
    status("支线已取消，过去的事实仍保留。");
  }));
  for (const [id, dt] of [["next-hour", HOUR], ["next-day", DAY_MS]] as const) {
    el(id).addEventListener("click", () => useWorld(() => { current().advanceVirtual(dt); status(""); }));
  }

  function render(force = false): void {
    const engine = current();
    if (!force && engine === seen && size === engine.historySize) return;
    seen = engine;
    size = engine.historySize;
    const state = storyView(engine);
    const actor = perspective.value;
    el("world").hidden = Boolean(actor);
    el("private").hidden = !actor;
    const report = state.reports.at(-1);
    if (actor) {
      const visible = knownBy(state, actor, engine.nowMs);
      const known = new Map(visible.map((o) => [o.id, o]));
      write("knowledge", visible.slice(-18).reverse().map((o) =>
        `${time(o.learnedAt)} · ${name(o.tag)} · ${channels[o.channel]}${o.from ? `自 ${life.actors[o.from]?.label}` : ""}`).join("\n") ||
        "这个角色还没有获知故事消息。");
      write("daily", report ? [
        time(report.day * DAY_MS).slice(0, 5),
        ...(report.characters[actor] ?? []).map((c) => `${name(c.pattern)}｜${c.evidence.map((id) => name(known.get(id)?.tag ?? id)).join("、")}`),
        ...(!(report.characters[actor]?.length) ? ["当天没有可见片段。"] : []),
      ].join("\n") : "等虚拟日结束后整理。");
      return;
    }
    const all = [...Object.values(state.active), ...Object.values(state.archive).slice(-12).reverse()];
    const selected = chain.value;
    chain.replaceChildren(...all.map((c) => new Option(`${name(c.definition)} · ${statuses[c.status]}`, c.id)));
    if (all.some((c) => c.id === selected)) chain.value = selected;
    const c: Chain | undefined = all.find((entry) => entry.id === chain.value);
    const def = c && state.definitions[`${c.definition}@${c.version}`];
    const node = c && def?.nodes[c.node];
    write("total", `${Object.keys(state.active).length} / ${state.limits.active} 条活跃｜${Object.keys(state.archive).length} 条已结案`);
    write("node", c && node ? [
      `${name(c.definition)} · v${c.version} · ${statuses[c.status]}`,
      `节点 ${c.node} · ${({ objective: "客观结算", choice: "人物选择", encounter: "遭遇检定" })[node.kind]}`,
      `有效窗口 ${time(c.windowOrigin + node.start * 60_000)} 至 ${time(c.windowOrigin + node.end * 60_000)}`,
      ...(c.timer ? [`下次检查 ${time(c.timer.at)}`] : []),
      ...node.conditions.map((q) => `条件：${condition(q, life)}`),
      `分支：${node.branches.map((b) => `${b.on} → ${b.next}`).join("，")}`,
    ].join("\n") : "暂无支线。");
    write("checks", c ? [
      c.decision.result ? `结果：${c.decision.result}` : "尚未完成当前节点",
      ...(c.decision.score === undefined ? [] : [`选择分 ${c.decision.score.toFixed(2)}`]),
      ...c.decision.reasons,
      ...(c.slot ? [`${statuses[c.slot.stage]} · ${life.places[c.slot.place]?.label} · ${time(c.slot.start)}`,
        `取舍成本 ${c.slot.cost.toFixed(1)} · ${c.slot.actors.map((id) => life.actors[id]?.label).join("、")}`, ...c.slot.reason] : ["无占用"]),
      ...Object.entries(c.locks).map(([id, check]) =>
        `${id}：第 ${check.attempts} 次 · 概率 ${(check.chance * 100).toFixed(1)}% · 抽值 ${check.draw.toFixed(3)} · ${check.pass ? "通过" : "未过"}（锁定）`),
    ].join("\n") : "暂无决策。");
    const factMap = new Map(state.facts.map((f) => [f.id, f]));
    write("facts", state.facts.slice(-12).reverse().map((f) => {
      const sources = f.causes.map(({ id }) => `${id} ${name(factMap.get(id)!.tag)}`);
      return `${time(f.at)} · ${f.id} ${name(f.tag)}${sources.length ? ` ← ${sources.join("、")}` : ""}`;
    }).join("\n") || "尚无已结算的故事事实。");
    write("daily", report ? [
      time(report.day * DAY_MS).slice(0, 5),
      ...report.world.map((p) => `${name(p.pattern)}｜${p.evidence.map((id) => name(factMap.get(id)?.tag ?? id)).join("、")}`),
      `日结草案生效 ${report.generated.length} 条；待解决线索 ${report.hooks.length} 条。`,
    ].join("\n") : "等虚拟日结束后整理。");
    el<HTMLButtonElement>("inject").disabled = disabled || Boolean(state.active[example] || state.archive[example]);
    el<HTMLButtonElement>("revise").disabled = disabled || state.active[example]?.version !== 1;
    el<HTMLButtonElement>("pause").disabled = disabled || !c || !state.active[c.id] || Boolean(c.slot && c.slot.stage !== "soft");
    el("pause").textContent = c?.status === "paused" ? "恢复所选支线" : "暂停所选支线";
    el<HTMLButtonElement>("cancel").disabled = disabled || !c || !state.active[c.id];
  }
  return { render, disable: (value: boolean) => {
    disabled = value;
    el<HTMLButtonElement>("next-hour").disabled = value;
    el<HTMLButtonElement>("next-day").disabled = value;
    render(true);
  } };
}
