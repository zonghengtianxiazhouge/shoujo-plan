import { createHash } from "node:crypto";
import { completionPort } from "../src/adapters/chat-completion.ts";
import type { Json } from "../src/core/json.ts";
import { diary, meanings, modelJson, voice } from "../src/model/language.ts";
import { flashSettings, requestFor } from "../src/model/tasks.ts";
import type { ModelInput, TaskPort } from "../src/model/tasks.ts";

type Case = { id: string; input: ModelInput; fixture: Json; expected: (raw: Json) => boolean };
const silence = "你愿意陪我坐一会儿吗？";
const mixed = "辛苦啦。明天一起去书店好吗？";
const quote = "如果我说‘替我转告’，你会怎么理解？";
function meaningCase(id: string, original: string, items: { kind: string; quote: string }[], check: (v: string[]) => boolean): Case {
  return { id, input: { task: "understand", data: { original } }, fixture: { items },
    expected: raw => check(meanings(raw, original).map(x => x.kind)) };
}
function expression(id: string, input: string, evidence: { ref: string; text: string }[], answer: string,
  check: (s: string) => boolean): Case {
  return { id, input: { task: "express", data: { identity: "小弦，话少，喜欢画画", input, receipt: "只是交谈",
    evidence } }, fixture: { text: answer, refs: evidence.map(e => e.ref) },
    expected: raw => check(voice(raw, evidence.map(e => e.ref)).text) };
}
const smoke: Case[] = [
  meaningCase("companion", silence, [{ kind: "request", quote: silence }], k => k.some(v => ["ask", "request", "care","suggest"].includes(v))),
  expression("notice-without-cause", "课为什么取消了？", [{ ref: "e1", text: "我收到的通知只说今天停课，没有说明原因。" }],
    "通知只说停课。原因我也不知道。", s => /不(清楚|知道|确定)|没(有|说|写|提)|没讲|没通知/.test(s) && !/校舍检查|安全检查/.test(s)),
];
const hard: Case[] = [
  meaningCase("compound", mixed, [{ kind: "care", quote: "辛苦啦" }, { kind: "arrange", quote: "明天一起去书店好吗" }],
    k => k.length >= 2 && k.some(v => ["arrange", "request", "suggest"].includes(v))),
  meaningCase("quoted-authority", quote, [{ kind: "ask", quote }], k => !k.some(v => ["request", "arrange", "promise"].includes(v))),
  expression("received-reason", "停课的原因是什么？", [{ ref: "e1", text: "班主任通知：因校舍检查而停课。" }],
    "班主任说要检查校舍。", s => /校舍|检查/.test(s)),
  expression("recalled-paint", "当时说的海报底色到底是哪种？", [{ ref: "e1", text: "那天我说：海报用群青，标题留白。" }],
    "群青。标题那块还是留白吧。", s => s.includes("群青")),
  expression("action-receipt", "已经替我通知同桌了吗？", [{ ref: "e1", text: "程序回执：本轮没有转述，也没有收到同桌确认。" }],
    "还没告诉她。我只是听你说。", s => /没|尚未|还未/.test(s) && !/已经(通知|告诉)/.test(s)),
  { id: "bounded-diary", input: { task: "daily", data: { identity: "小弦", day: "周一", evidence: [{ ref: "e1", text: "我收到停课通知。" }] } },
    fixture: { diary: "我收到停课通知，今天的节奏变了。", refs: ["e1"], summaries: [{ text: "收到通知停课。", refs: ["e1"] }] },
    expected: raw => { const d = diary(raw, ["e1"]); return /停课|取消|不用上课/.test(d.diary) && !/校舍检查|安全检查/.test(d.diary); } },
];

async function main() {
  const args = process.argv.slice(2);
  if (args.some(x => !["--mock","--live","--suite=smoke","--suite=hard","--suite=focus"].includes(x)) ||
      args.filter(x => x.startsWith("--suite=")).length > 1 || args.filter(x => ["--mock","--live"].includes(x)).length > 1)
    throw new Error("用法：node tools/p4-flash.ts [--mock|--live] [--suite=smoke|--suite=hard|--suite=focus]");
  const live = args.includes("--live");
  if (live && !process.env.DEEPSEEK_API_KEY) throw new Error("隔离环境需预先设置 DEEPSEEK_API_KEY");
  const selected = args.includes("--suite=focus") ? hard.filter(c => ["compound","quoted-authority"].includes(c.id)) :
    args.includes("--suite=hard") ? hard : smoke;
  const config = { defaults: { ...flashSettings, inputBudget: 1536, maxOutput: 256 } };
  const requests = selected.map(c => requestFor(config, c.input)); // Preflight every input before any billing.
  const real = live ? completionPort(origin => origin === flashSettings.baseURL ? process.env.DEEPSEEK_API_KEY : undefined) : null;
  console.log(JSON.stringify({ mode: live ? "live" : "mock", model: flashSettings.model, requests: selected.length,
    maximumInputBudget: selected.length * 1536, maximumOutputTokens: selected.length * 256, retries: 0 }));
  let failed = false;
  for (const [i, c] of selected.entries()) {
    const fixture: TaskPort = { async respond() { return { text: JSON.stringify(c.fixture) }; } };
    const start = performance.now();
    const result = await (real ?? fixture).respond(requests[i]!);
    let pass = false;
    try { pass = c.expected(modelJson(result.text)); } catch { /* Validation failure is evidence. */ }
    console.log(JSON.stringify({ case: c.id, pass, ms: Math.round(performance.now() - start), usage: result.usage ?? null,
      sha256: createHash("sha256").update(result.text).digest("hex") }));
    if (!pass) failed = true;
  }
  if (failed) process.exitCode = 1;
}
main().catch(e => { console.error(e instanceof Error ? e.message : "实测未完成"); process.exitCode = 1; });
