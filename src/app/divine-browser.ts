import { DAY_MS } from "../core/clock.ts";
import { studyPower } from "../content/divine-lab.ts";
import { openDivineSession } from "../adapters/divine-p4-session.ts";
import { weatherAt } from "../life/places.ts";
import { MINUTE } from "../life/types.ts";
import type { Environment, Person } from "../life/types.ts";
import { knownBy } from "../story/ledger.ts";
import { storyView } from "../story/runtime.ts";
import { readManualSave, writeManualSave } from "../storage/schemas.ts";
import { directPower, visibleLife, divineView, outcome } from "../divine/runtime.ts";
import { GRANT, SET_EXTENSIONS } from "../divine/protocol.ts";
import type { WishStatus } from "../divine/wishes.ts";

let session = openDivineSession();
let world = session.engine;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const write = (id: string, value: string) => { el(id).textContent = value; };
const message = (e: unknown) => e instanceof Error ? e.message : "操作失败";
let serial = 0;
const request = () => "player-" + world.historySize + "-" + ++serial;
const result: Record<WishStatus, string> = { applied: "愿望已执行。", registered: "愿望已受理，机会已登记。",
  impossible: "按当前世界和权限，这个愿望无法满足。", invalid: "方案未通过校验。", conflict: "世界已变化，本次未执行。",
  busy: "规划服务正在处理其他请求，请稍后再试。", switched: "已切换存档。", timeout: "规划超时，本次未执行。", unavailable: "规划服务未能完成本次请求。" };
function render() {
  const life = visibleLife(world, session.config);
  const p = world.attribute("life.person.lead") as Person;
  const env = world.attribute("life.environment") as Environment;
  const { powers, extensionsEnabled, receipts } = divineView(world);
  el<HTMLInputElement>("extensions-enabled").checked = extensionsEnabled;
  write("study-value", String(p.attributes.knowledge));
  write("now", new Date(world.nowMs).toISOString().slice(0, 16).replace("T", " "));
  write("scene", (p.active.some((r) => r.route) ? "正在路上" : life.places[p.place]!.label) +
    " · " + (weatherAt(life, env, p.place) === "rain" ? "下雨" : "无雨"));
  write("inventory", "持有 " + p.resources.coins + " 枚硬币" +
    (p.resources.bookmark ? "，" + p.resources.bookmark + " 枚自制书签" : "") + "。");
  const names: Record<string,string> = { "divine-weather": "看见了神明带来的天气变化", "divine-resource": "收到神明赠予的资源",
    "divine-offer-accepted": "接受了神明创造的机会", "divine-offer-declined": "拒绝了这次邀约",
    "divine-activity-completed": "完成了约定的活动" };
  const last = knownBy(storyView(world), "lead", world.nowMs).filter(o => names[o.tag]).at(-1);
  write("known", last ? "她" + names[last.tag] + "。" : "她还没有获知神明干预。");
  el<HTMLButtonElement>("rain").disabled = !powers.includes("weather");
  el<HTMLButtonElement>("coins").disabled = !powers.includes("resource");
  const receipt = Object.entries(receipts).reverse().find(([, r]) => r.source === "wish");
  const key = receipt && outcome(world, receipt[0]);
  write("outcome", key === "pending" ? "最近愿望的结果仍待发生。" : key === "fulfilled" ? "最近愿望已经实现。" :
    key === "failed" ? "最近愿望的机会已经结束，愿望未实现。" : "");
}
el("ordinary").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = el<HTMLInputElement>("speech");
  const current = session;
  try {
    const answer = await current.say(input.value);
    if (session !== current) return;
    write("said", answer); input.value = "";
  } catch (error) { if (session === current) write("said", message(error)); }
  render();
});
for (const [button, action] of [["rain", { op: "weather", place: "room", weather: "rain" }],
  ["coins", { op: "resource", actor: "lead", key: "coins", delta: 2 }]] as const) {
  el(button).addEventListener("click", () => {
    try { directPower(world, request(), { operations: [action] }); write("direct-result", "直接干预已执行。"); }
    catch (error) { write("direct-result", message(error)); }
    render();
  });
}
el("wish").addEventListener("submit", async (e) => {
  e.preventDefault();
  const current = session;
  const input = el<HTMLInputElement>("wish-text");
  const text = input.value.trim();
  const button = el<HTMLButtonElement>("submit-wish");
  button.disabled = true; write("wish-result", "正在规划…");
  const response = await current.wishes.submit(request(), text);
  if (session !== current) return;
  button.disabled = false; write("wish-result", result[response.status]);
  if (response.status === "registered" || response.status === "applied") input.value = "";
  render();
});
el<HTMLInputElement>("extensions-enabled").addEventListener("change", (e) => {
  world.runBehavior(SET_EXTENSIONS, (e.currentTarget as HTMLInputElement).checked);
  write("study-result", "");
  render();
});
el("study").addEventListener("click", () => {
  try {
    directPower(world, request(), { operations: [{ op: studyPower, delta: 1 }] });
    write("study-result", "试验项已执行。");
  } catch (error) { write("study-result", message(error)); }
  render();
});
el("grant").addEventListener("click", () => {
  world.runBehavior(GRANT, el<HTMLSelectElement>("stage").value); write("status", "试验阶段已授予。"); render();
});
for (const [button, delta] of [["step", 10 * MINUTE], ["day", DAY_MS]] as const) {
  el(button).addEventListener("click", () => { world.advanceVirtual(delta); render(); });
}
el("export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([writeManualSave(world.snapshot())], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "少女计划-P5-手动存档.json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});
el<HTMLInputElement>("import").addEventListener("change", async (event) => {
  const field = event.currentTarget as HTMLInputElement;
  try {
    if (!field.files?.[0]) return;
    const next = openDivineSession(readManualSave(await field.files[0].text()));
    session.close(); session = next; world = next.engine;
    for (const id of ["said", "direct-result", "wish-result", "study-result"]) write(id, "");
    for (const id of ["speech", "wish-text"]) el<HTMLInputElement>(id).value = "";
    el<HTMLButtonElement>("submit-wish").disabled = false;
    write("status", "已导入手动存档。"); render();
  } catch (error) { write("status", "导入失败：" + message(error)); }
  finally { field.value = ""; }
});
render();
