[完整计划总入口](https://chatgpt.com/space/page_963fe4d438108191a7ee199907bba838)

# 参考小样｜一次表达能写入什么

本目录独立于游戏仓库。用同一份小镇测试数据演示，哪些文字能进入人物的当前视图，一次明确同意怎样通过程序签发的工作票形成内存收据，以及认知规则撤回后旧记录如何保留。所有玩家、澪和诗织的台词、过往经历、拒绝与同意均为人工编写的虚构样本。演示借用角色名和地点方便阅读。

## 运行

在本目录运行以下命令。仅使用 Node.js 内置的 `assert` 和 `crypto`，不访问网络。

~~~sh
node --check demo.mjs
node demo.mjs
~~~

程序将实际场景、断言结果与摘要以 JSON 写到标准输出。有用例失败会保留错误并返回非零退出码。要另存一份本次实跑结果，可运行 `node demo.mjs > demo-result.json`。随附报告由 Node.js 24.22.3 生成。

## 19 个场景

| 编号 | 实际检验 |
|---|---|
| C01–C02 | 先取本人观察与对话，再按获知时刻、同毫秒游标、继承历史截点、任务权限和送达状态过滤。超出旧 90/100 字窗口的完整原分句、补充平面汉字与回复均保留。委托代办分句、兄弟分档、另一人物的资料和未送达稿均不会混入。只获概意的私人转述不返回原句。 |
| C03–C06 | 传入模型侧车不能改角色或业务键。有效接受写一则消息、一个预约、一个内存收据。不同技术代次可以引用同一业务键。入账后同载荷即使过期也返回原收据，异载荷报告冲突。 |
| C07–C10 | 尚未入账的旧代次、已到期的票、发生变化的预约/能力版本、无权的动作及引用、闭馆都无成功消息。共同约定使用诗织自己的工作票和同一邀约版本。仅发起者认可或诗织明确拒绝都不会排约。 |
| C11–C16 | 独立人工标签只从原稿全文读取。程序把其回执绑定到原文哈希、原提议、受限侧车及本次工作票。分别验证改换正文、套他轮回执、两个方向的决定错配、侧车为空却声称读完整本、明确假设和有来源的转述、服务缺失与语义未知。确有一次阅读的本人记录只支持“读了一会儿”。 |
| C17 | 真实接收入站来话在小样中表示为独立的、只计一次的收据。第一次草稿失败、修复成功、旧票重放，入站收据仍只有一条。 |
| C18–C19 | 日记及摘要派生自同一次本人经历，经程序回溯只得一个根。两次各自完成才可启用示例的有限规则。撤回追加新版本，旧版本记录、已送达原文保留，过时版本不能覆盖当前状态。 |

## 读结果时的边界

- **语义**用人工预标的原稿表查找，同义措辞未收录会产生 `semantic_unknown`，没有校验服务产生 `technical_deferred`。原稿哈希取 JSON 字符串的 SHA-256。每个样例显式经过这条校验，结果不测生产系统发现语义核验机会的召回率。模型调用和真人评分均为零。
- **世界**只有两个测试机会和少量程序字段。独立同意、到期和关闭是注入的前置条件。没有四人日程、真实行程、自然社交、真实信念学习、自然语言识别或完整游戏入口。
- **演化**的两根门槛只用于证明去重和版本冲突，不能复制为 R5 准入政策。本计划正式 R5 至少要 3 个独立支持根、跨 2 个虚拟日，其中至少 2 个是提案后预先登记的独立预测验证，并有独立排除样本及影子/冲突检查。小样没有实现这些条件，报告明确记 evolutionAdmissionDemonstrated=false。
- **提交**将同一组内存消息、预约与收据一次替换。此处无法验证浏览器持久化、并发存储、跨进程重启或外部送达。生产接入必须在原仓库注入崩溃、缓存空间不足、两个标签条件写冲突、持久写后 UI 尚未呈现等情况，验证成功消息与唯一预约能共同恢复。
- **验收**限于这些已执行的断言。真实角色语言、主观体验与长期成长仍需游戏原有权限边界下的仿真、真实模型及独立真人评读。[共用契约](https://chatgpt.com/space/page_d847869b099081918dc5dae32b31d634)


# 可运行参考代码

```javascript
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const stop = code => { throw Object.assign(new Error(code), { code }); };
const requireThat = (value, code) => { if (!value) stop(code); };
const rejects = (code, work) => assert.throws(work, { code });
const longQuestion = "你刚才提到书架上的那本推理小说。".repeat(8) + "末行那个「𠮷」字在哪页？";
const longReply = "我当时好像翻到下一页才想起来。".repeat(9) + "不过页数我记不清了。";
const lines = {
  yes: "行，我会找个空当去学校图书馆看会儿书。",
  no: "不用了，我今天不想去图书馆。", wait: "我再想想，先别定下来。",
  shared: "那就约好了，我会按时去书店跟诗织见面。",
  imagined: "要是能在那儿看会儿书，应该很舒服。", told: "诗织说，她见过那本书。",
  finished: "我已经在图书馆读了一会儿。", book: "我已经把那本书读完了。",
};
const manualLabels = new Map([
  [lines.yes, { decision: "accept", offer: "library" }], [lines.no, { decision: "decline", offer: "library" }],
  [lines.wait, { decision: "undecided", offer: "library" }], [lines.shared, { decision: "accept", offer: "bookshop" }],
  [lines.imagined, { decision: "none" }], [lines.told, { decision: "none", claim: "reported:book" }],
  [lines.finished, { decision: "none", claim: "completed:reading-session" }], [lines.book, { decision: "none", claim: "completed:entire-book" }],
]);
const turns = {
  read: { actor: "lead", original: "去学校图书馆读一会儿好吗？", offer: "library" },
  meet: { actor: "lead", original: "想和诗织一起逛书店吗？", offer: "bookshop" },
  peer: { actor: "shiori", original: "澪邀请你逛书店。", offer: "bookshop", response: true },
  chat: { actor: "lead", original: "后来呢？" }, next: { actor: "lead", original: "真的吗？" },
};
const record = (id, cursor, extra = {}) => ({
  id, actor: "lead", branch: "route-a", at: 100, cursor, delivered: true, task: "dialogue", ...extra,
});
const memories = [
  record("first", 12, { branch: "root", claim: "completed:help", episode: "practice-1" }),
  record("diary", 22, { parents: ["first"] }), record("summary", 23, { parents: ["diary"] }),
  record("second", 24, { claim: "completed:help", episode: "practice-2" }),
  record("heard", 25, { claim: "reported:book", access: "gist", text: "旧私聊原句", gist: "诗织说她见过这本书" }),
  record("sat", 26, { claim: "completed:reading-session", episode: "library-visit" }),
  record("private", 27, { actor: "shiori" }), record("late", 31), record("other", 18, { branch: "route-b" }),
  record("root-late", 21, { branch: "root" }), record("note", 20, { task: "reflection" }),
];
const turnRecord = (id, cursor, extra = {}) => record(id, cursor, { parts: [["personal", "带来源的来话。"]], reply: "嗯。", ...extra });
const history = [
  turnRecord("old-talk", 19, { branch: "root", parts: [["personal", longQuestion], ["outside", "代写工作邮件。"]], reply: longReply }),
  turnRecord("private-talk", 23, { actor: "rina" }), turnRecord("draft", 24, { delivered: false }),
  turnRecord("same-time-later", 31), turnRecord("sibling", 18, { branch: "route-b" }),
];
function ownIndex(entries) {
  const byActor = new Map();
  for (const item of entries) {
    if (!byActor.has(item.actor)) byActor.set(item.actor, []);
    byActor.get(item.actor).push(item);
  }
  return byActor;
}
const ownMemory = ownIndex(memories), ownHistory = ownIndex(history);
function viewOf(db, actor) {
  return { actor, branch: "route-a", at: db.now, cursor: db.cursor, ancestorCutoffs: { root: 20 } };
}
function visible(index, view) {
  return (index.get(view.actor) ?? []).filter(row => row.delivered && row.task === "dialogue" &&
    row.at <= view.at && row.cursor <= view.cursor && (row.branch === view.branch || row.cursor <= (view.ancestorCutoffs[row.branch] ?? -1)));
}
function recent(view) {
  return visible(ownHistory, view).map(row => ({ turnId: row.id, speaker: view.actor, at: row.at,
    input: row.parts.filter(([scope]) => scope === "personal").map(([, text]) => text), reply: row.reply }));
}
function evidence(view) {
  return visible(ownMemory, view).map(row => ({ id: row.id, claim: row.claim, quote: row.access === "gist" ? null : row.text ?? null, gist: row.gist ?? null }));
}
function fresh() {
  return { now: 100, cursor: 30, capabilityVersion: 1, dossierVersion: 1, registry: new Set(["read", "browse"]),
    offers: { library: { revision: 1, capability: "read", people: ["lead"], place: "library", open: true },
      bookshop: { revision: 1, capability: "browse", people: ["lead", "shiori"], place: "bookshop", open: true } },
    serial: 0, tickets: new Map(), active: new Map(), reviews: new WeakMap(), consents: new Map(), appraisals: new Map(),
    bundle: { receipts: new Map(), appointments: new Map(), messages: [] }, revisions: [{ version: 1, active: false, reason: "base" }] };
}
// Only trusted game code selects the source turn, actor, registered offer and business key.
function issue(db, turnId) {
  const turn = turns[turnId];
  requireThat(turn, "unknown_turn");
  const key = ["route-a", turn.actor, turnId, "outbound"].join("/");
  const offer = db.offers[turn.offer], token = "work-" + ++db.serial;
  const env = { token, key, actor: turn.actor, turnId, original: turn.original, view: viewOf(db, turn.actor),
    until: db.now + 10, offerId: turn.offer ?? null, revision: offer?.revision ?? null, choice: offer?.capability ?? null,
    capVersion: db.capabilityVersion, dossier: db.dossierVersion, response: turn.response === true };
  db.tickets.set(token, env); db.active.set(key, token);
  return token;
}
function checkActive(db, env) {
  requireThat(db.active.get(env.key) === env.token, "old_attempt");
  requireThat(db.now < env.until, "expired");
  requireThat(env.capVersion === db.capabilityVersion && env.dossier === db.dossierVersion &&
    (!env.offerId || db.offers[env.offerId]?.revision === env.revision), "snapshot_conflict");
}
function recordPeerDecision(db, handle, decision) {
  const env = db.tickets.get(handle);
  requireThat(env?.response && ["accept", "decline"].includes(decision), "not_recipient");
  checkActive(db, env);
  const offer = db.offers[env.offerId];
  requireThat(offer.people.includes(env.actor), "not_recipient");
  const key = [env.offerId, env.revision, env.actor].join("/");
  requireThat(!db.consents.has(key) || db.consents.get(key) === decision, "consent_conflict");
  db.consents.set(key, decision);
}
function hear(db, turnId) {
  const { actor, original } = turns[turnId];
  const key = ["route-a", actor, turnId, "heard"].join("/"), inputHash = hash(original);
  requireThat(!db.appraisals.has(key) || db.appraisals.get(key) === inputHash, "idempotency_conflict");
  db.appraisals.set(key, inputHash);
}
const draft = (text, decision = "none", offer = null, choice = null, refs = []) =>
  ({ text, decision, offer, choice, refs });
function payload(d) {
  requireThat(typeof d?.text === "string" && ["accept", "decline", "undecided", "none"].includes(d.decision) &&
    Array.isArray(d.refs) && d.refs.every(r => typeof r === "string") && new Set(d.refs).size === d.refs.length &&
    [d.offer, d.choice].every(v => v === null || typeof v === "string") &&
    Object.keys(d).every(k => ["text", "decision", "offer", "choice", "refs"].includes(k)), "invalid_sidecar");
  return hash([d.text, d.decision, d.offer, d.choice, [...d.refs].sort()]);
}
const pairHash = (env, p) => hash([env.token, env.key, env.original, env.offerId, env.revision, p]);
// Fixture reader: hand-labelled text -> reading. It has no access to the model's decision for classification.
function manualReview(db, handle, d) {
  const env = db.tickets.get(handle);
  requireThat(env, "unknown_envelope");
  const ticket = Object.freeze({ textHash: hash(d.text) });
  db.reviews.set(ticket, { binding: pairHash(env, payload(d)), label: manualLabels.get(d.text) });
  return ticket;
}
function submit(db, handle, d, review) {
  const env = db.tickets.get(handle);
  requireThat(env, "unknown_envelope");
  const canonical = payload(d), previous = db.bundle.receipts.get(env.key);
  if (previous) {
    requireThat(previous.canonical === canonical, "idempotency_conflict");
    return previous;
  }
  checkActive(db, env);
  const offer = db.offers[env.offerId], actionable = d.decision !== "none";
  requireThat(actionable ? env.offerId !== null && d.offer === env.offerId : d.offer === null, "offer_not_allowed");
  requireThat(d.decision === "accept" ? env.choice === d.choice && db.registry.has(d.choice) : d.choice === null, "capability_not_allowed");
  const known = evidence(env.view);
  requireThat(d.refs.every(id => known.some(e => e.id === id)), "evidence_not_allowed");
  if (!review) stop("technical_deferred");
  const judgment = db.reviews.get(review);
  requireThat(judgment && review.textHash === hash(d.text) && judgment.binding === pairHash(env, canonical), "review_binding");
  const label = judgment.label;
  requireThat(label, "semantic_unknown");
  requireThat(label.decision === d.decision && (label.offer ?? null) === d.offer, "semantic_conflict");
  if (label.claim) requireThat(known.some(e => d.refs.includes(e.id) && e.claim === label.claim), "unproven_claim");
  const next = { receipts: new Map(db.bundle.receipts), appointments: new Map(db.bundle.appointments), messages: [...db.bundle.messages] };
  let appointment = null;
  if (d.decision === "accept") {
    requireThat(offer.open && offer.people.includes(env.actor), "infeasible");
    requireThat(offer.people.every(id => id === env.actor || db.consents.get([env.offerId, offer.revision, id].join("/")) === "accept"), "missing_consent");
    appointment = env.offerId + "@" + env.revision;
    requireThat(!next.appointments.has(appointment), "already_scheduled");
    next.appointments.set(appointment, { place: offer.place, people: [...offer.people] });
  }
  const receipt = Object.freeze({ key: env.key, canonical, appointment, text: d.text });
  next.messages.push({ key: env.key, actor: env.actor, text: d.text }); next.receipts.set(env.key, receipt);
  db.bundle = next;  // Synchronous in-memory commit. No disk, browser or remote delivery.
  return receipt;
}
const reviewed = (db, h, d) => submit(db, h, d, manualReview(db, h, d));
const accept = () => draft(lines.yes, "accept", "library", "read");
function roots(view, refs) {
  const owned = new Map(visible(ownMemory, view).map(row => [row.id, row])), result = new Set();
  function visit(id, path) {
    const row = owned.get(id);
    requireThat(row && !path.has(id), "invalid_lineage");
    if (row.parents) for (const parent of row.parents) visit(parent, new Set([...path, id]));
    else if (row.episode && row.claim === "completed:help") result.add(row.episode);
  }
  for (const ref of refs) visit(ref, new Set());
  return [...result].sort();
}
function revise(db, base, active, refs) {
  // Toy root-count/version check only. The production R5 admission policy also needs
  // 3 roots, 2 virtual days, prospective shadow checks and an exclusion example.
  requireThat(base === db.dossierVersion, "version_conflict");
  const verified = roots(viewOf(db, "lead"), refs);
  requireThat(active ? verified.length >= 2 : db.revisions.at(-1).active, "insufficient_evidence");
  db.revisions.push({ version: ++db.dossierVersion, active, reason: active ? "two-observed-sessions" : "policy-revocation", roots: verified });
}

const cases = [];
function example(id, name, run) {
  try { cases.push({ id, name, status: "pass", observed: run(fresh()) }); }
  catch (error) { cases.push({ id, name, status: "fail", error: String(error.stack ?? error) }); process.exitCode = 1; }
}
example("C01", "按本人、分支和送达点恢复完整近聊，保留有权限的原句", db => {
  const rows = recent(viewOf(db, "lead"));
  assert.deepEqual(rows, [{ turnId: "old-talk", speaker: "lead", at: 100, input: [longQuestion], reply: longReply }]);
  const inputCodepoints = [...longQuestion].length, replyCodepoints = [...longReply].length;
  assert.ok(inputCodepoints > 90 && replyCodepoints > 100 && !rows[0].input.join("").includes("代写"));
  return { turnIds: rows.map(r => r.turnId), inputCodepoints, replyCodepoints };
});
example("C02", "共同祖先截止点、同毫秒游标、私人材料及仅概意授权", db => {
  const known = evidence(viewOf(db, "lead")), ids = known.map(r => r.id);
  assert.deepEqual(ids, ["first", "diary", "summary", "second", "heard", "sat"]);
  assert.deepEqual(known.find(e => e.id === "heard"), { id: "heard", claim: "reported:book", quote: null, gist: "诗织说她见过这本书" });
  return { availableRefs: ids, heardQuote: null };
});
example("C03", "工作票由程序签发，侧车不能自行指定角色或业务键", db => {
  rejects("unknown_envelope", () => submit(db, "made-up", accept()));
  const h = issue(db, "read");
  rejects("invalid_sidecar", () => submit(db, h, { ...accept(), actorId: "shiori", businessKey: "invented" }));
  assert.equal(db.bundle.receipts.size, 0); return { receipts: 0 };
});
example("C04", "一份已验证接受对应一条内存消息和一个单人预约", db => {
  const before = db.bundle, r = reviewed(db, issue(db, "read"), accept());
  assert.equal(r.appointment, "library@1"); assert.equal(db.bundle.messages[0].text, lines.yes);
  assert.equal(db.bundle.appointments.size, 1); assert.equal(before.messages.length, 0);
  return { messages: db.bundle.messages.length, appointments: db.bundle.appointments.size };
});
example("C05", "换代次、过期并遇到日程变化后，相同载荷重放返回原收据", db => {
  const old = issue(db, "read"), first = reviewed(db, old, accept()), current = issue(db, "read");
  db.now += 20; db.offers.library.revision++;
  assert.equal(submit(db, current, accept()), first); assert.equal(submit(db, old, accept()), first);
  assert.equal(db.bundle.receipts.size, 1); assert.equal(db.bundle.messages.length, 1);
  return { differentAttemptTokens: current !== old, sameReceipt: true, appointments: db.bundle.appointments.size };
});
example("C06", "同一业务键的不同载荷产生冲突，保留首条答复", db => {
  const h = issue(db, "read"); reviewed(db, h, accept());
  rejects("idempotency_conflict", () => submit(db, h, draft(lines.no, "decline", "library")));
  assert.equal(db.bundle.messages[0].text, lines.yes); return { status: "idempotency_conflict", messages: db.bundle.messages.length };
});
example("C07", "没有入账过的旧代次与到期回包均无副作用", db => {
  const old = issue(db, "read"), current = issue(db, "read");
  rejects("old_attempt", () => reviewed(db, old, accept())); db.now += 10;
  rejects("expired", () => reviewed(db, current, accept()));
  assert.equal(db.bundle.receipts.size, 0); return { statuses: ["old_attempt", "expired"], messages: db.bundle.messages.length };
});
example("C08", "修改预约/能力版本拦截旧快照，闭馆不能送达强承诺", db => {
  let h = issue(db, "read"); db.offers.library.revision++; rejects("snapshot_conflict", () => reviewed(db, h, accept()));
  h = issue(db, "read"); db.capabilityVersion++; rejects("snapshot_conflict", () => reviewed(db, h, accept()));
  h = issue(db, "read"); db.offers.library.open = false; rejects("infeasible", () => reviewed(db, h, accept()));
  assert.equal(db.bundle.appointments.size, 0); return { messages: db.bundle.messages.length, appointments: 0 };
});
example("C09", "没有登记的动作、其他轮的邀约和别人的资料均无授权", db => {
  const h = issue(db, "read");
  rejects("capability_not_allowed", () => reviewed(db, h, { ...accept(), choice: "teleport" }));
  rejects("offer_not_allowed", () => reviewed(db, issue(db, "chat"), accept()));
  rejects("evidence_not_allowed", () => reviewed(db, h, { ...accept(), refs: ["private"] }));
  assert.equal(db.bundle.messages.length, 0); return { messages: 0 };
});
example("C10", "共同约定需另一人自己收到邀约并独立答应", db => {
  const joint = draft(lines.shared, "accept", "bookshop", "browse"), h = issue(db, "meet");
  rejects("not_recipient", () => recordPeerDecision(db, h, "accept"));
  rejects("missing_consent", () => reviewed(db, h, joint));
  const refusal = fresh(), peer = issue(refusal, "peer"); recordPeerDecision(refusal, peer, "decline");
  rejects("consent_conflict", () => recordPeerDecision(refusal, peer, "accept"));
  rejects("missing_consent", () => reviewed(refusal, issue(refusal, "meet"), joint));
  recordPeerDecision(db, issue(db, "peer"), "accept"); const r = reviewed(db, h, joint);
  assert.deepEqual(db.bundle.appointments.get(r.appointment).people, ["lead", "shiori"]);
  return { participants: ["lead", "shiori"], appointments: db.bundle.appointments.size };
});
example("C11", "人工语义回执绑定原稿哈希和本轮工作票", db => {
  const h = issue(db, "read"), d = accept(), v = manualReview(db, h, d);
  rejects("review_binding", () => submit(db, h, draft(lines.no, "decline", "library"), v));
  rejects("review_binding", () => submit(db, h, d, { ...v }));
  const question = draft(lines.imagined), first = issue(db, "chat"), second = issue(db, "next");
  rejects("review_binding", () => submit(db, second, question, manualReview(db, first, question)));
  return { textHash: v.textHash, crossTurnAccepted: false };
});
example("C12", "答应配没有决定、拒绝配接受，这两个方向都拦截", db => {
  const h = issue(db, "read");
  rejects("semantic_conflict", () => reviewed(db, h, draft(lines.yes)));
  rejects("semantic_conflict", () => reviewed(db, h, { ...accept(), text: lines.no }));
  assert.equal(db.bundle.appointments.size, 0); return { messages: db.bundle.messages.length, appointments: 0 };
});
example("C13", "没有新邀约也拦截虚报整本读完，听说与读过一会儿不能补足证据", db => {
  rejects("unproven_claim", () => reviewed(db, issue(db, "chat"), draft(lines.book, "none", null, null, ["heard", "sat"])));
  assert.equal(db.bundle.messages.length, 0); return { status: "unproven_claim", messages: 0 };
});
example("C14", "假设和明确归属于诗织的转述可正常表达", db => {
  reviewed(db, issue(db, "chat"), draft(lines.imagined));
  reviewed(db, issue(db, "next"), draft(lines.told, "none", null, null, ["heard"]));
  assert.equal(db.bundle.messages.length, 2); assert.equal(db.bundle.appointments.size, 0);
  return { messages: 2, appointments: 0 };
});
example("C15", "语义未收录与缺失校验服务分别留下未知和技术状态", db => {
  const h = issue(db, "chat"), unfamiliar = draft("等我想明白再跟你讲吧。");
  rejects("semantic_unknown", () => reviewed(db, h, unfamiliar));
  rejects("technical_deferred", () => submit(db, h, unfamiliar));
  assert.equal(db.bundle.messages.length, 0); return { statuses: ["semantic_unknown", "technical_deferred"], delivered: 0 };
});
example("C16", "同一事实只支持角色完成一次阅读活动的自述", db => {
  const r = reviewed(db, issue(db, "chat"), draft(lines.finished, "none", null, null, ["sat"]));
  assert.equal(r.appointment, null); assert.equal(db.bundle.messages[0].text, lines.finished);
  return { claim: "completed:reading-session", appointments: db.bundle.appointments.size };
});
example("C17", "听见来话只结算一次，出站失败、修复及重放均不重复", db => {
  hear(db, "read"); const h = issue(db, "read");
  rejects("semantic_conflict", () => reviewed(db, h, { ...accept(), text: lines.no }));
  assert.equal(db.appraisals.size, 1); assert.equal(db.bundle.messages.length, 0);
  const retry = issue(db, "read"); hear(db, "read"); reviewed(db, retry, accept()); submit(db, h, accept());
  assert.equal(db.appraisals.size, 1); assert.equal(db.bundle.messages.length, 1);
  return { inboundSettlements: 1, messages: 1, appointments: db.bundle.appointments.size };
});
example("C18", "日记和摘要回溯同一个根，另一次实际完成才计作第二根", db => {
  const related = ["first", "diary", "summary"];
  const first = roots(viewOf(db, "lead"), related); assert.deepEqual(first, ["practice-1"]);
  rejects("insufficient_evidence", () => revise(db, 1, true, related));
  rejects("invalid_lineage", () => revise(db, 1, true, ["first", "private"]));
  const both = roots(viewOf(db, "lead"), [...related, "second"]); assert.deepEqual(both, ["practice-1", "practice-2"]);
  return { sameExperience: first, twoIndependentExperiences: both };
});
example("C19", "撤回新增版本；旧提议被拦，过去说过的话和已生效记录均保留", db => {
  const message = reviewed(db, issue(db, "chat"), draft(lines.imagined));
  revise(db, 1, true, ["first", "second"]); const historical = structuredClone(db.revisions[1]);
  rejects("version_conflict", () => revise(db, 1, false, [])); revise(db, 2, false, []);
  assert.deepEqual(db.revisions[1], historical); assert.equal(db.revisions.at(-1).active, false);
  assert.equal(db.bundle.messages[0].text, message.text);
  return { activeByVersion: db.revisions.map(r => [r.version, r.active]), retainedMessages: db.bundle.messages.length };
});

const passed = cases.filter(row => row.status === "pass").length;
console.log(JSON.stringify({ fixture: "shoujo-contract-reference-v1", runtime: process.version,
  evolutionAdmissionDemonstrated: false,
  evidenceKind: "人工台词与语义预标；内存断言", modelCalls: 0, humanRatings: 0, durableStorageTested: false,
  total: cases.length, passed, failed: cases.length - passed, cases }, null, 2));

```

# 本次实际运行结果

```json
{
  "fixture": "shoujo-contract-reference-v1",
  "runtime": "v24.22.3",
  "evolutionAdmissionDemonstrated": false,
  "evidenceKind": "人工台词与语义预标；内存断言",
  "modelCalls": 0,
  "humanRatings": 0,
  "durableStorageTested": false,
  "total": 19,
  "passed": 19,
  "failed": 0,
  "cases": [
    {
      "id": "C01",
      "name": "按本人、分支和送达点恢复完整近聊，保留有权限的原句",
      "status": "pass",
      "observed": {
        "turnIds": [
          "old-talk"
        ],
        "inputCodepoints": 140,
        "replyCodepoints": 145
      }
    },
    {
      "id": "C02",
      "name": "共同祖先截止点、同毫秒游标、私人材料及仅概意授权",
      "status": "pass",
      "observed": {
        "availableRefs": [
          "first",
          "diary",
          "summary",
          "second",
          "heard",
          "sat"
        ],
        "heardQuote": null
      }
    },
    {
      "id": "C03",
      "name": "工作票由程序签发，侧车不能自行指定角色或业务键",
      "status": "pass",
      "observed": {
        "receipts": 0
      }
    },
    {
      "id": "C04",
      "name": "一份已验证接受对应一条内存消息和一个单人预约",
      "status": "pass",
      "observed": {
        "messages": 1,
        "appointments": 1
      }
    },
    {
      "id": "C05",
      "name": "换代次、过期并遇到日程变化后，相同载荷重放返回原收据",
      "status": "pass",
      "observed": {
        "differentAttemptTokens": true,
        "sameReceipt": true,
        "appointments": 1
      }
    },
    {
      "id": "C06",
      "name": "同一业务键的不同载荷产生冲突，保留首条答复",
      "status": "pass",
      "observed": {
        "status": "idempotency_conflict",
        "messages": 1
      }
    },
    {
      "id": "C07",
      "name": "没有入账过的旧代次与到期回包均无副作用",
      "status": "pass",
      "observed": {
        "statuses": [
          "old_attempt",
          "expired"
        ],
        "messages": 0
      }
    },
    {
      "id": "C08",
      "name": "修改预约/能力版本拦截旧快照，闭馆不能送达强承诺",
      "status": "pass",
      "observed": {
        "messages": 0,
        "appointments": 0
      }
    },
    {
      "id": "C09",
      "name": "没有登记的动作、其他轮的邀约和别人的资料均无授权",
      "status": "pass",
      "observed": {
        "messages": 0
      }
    },
    {
      "id": "C10",
      "name": "共同约定需另一人自己收到邀约并独立答应",
      "status": "pass",
      "observed": {
        "participants": [
          "lead",
          "shiori"
        ],
        "appointments": 1
      }
    },
    {
      "id": "C11",
      "name": "人工语义回执绑定原稿哈希和本轮工作票",
      "status": "pass",
      "observed": {
        "textHash": "3670a8b676d4ff67c9036c4aeaba2170c422a01a4b14a8be41047bdb69f3ae33",
        "crossTurnAccepted": false
      }
    },
    {
      "id": "C12",
      "name": "答应配没有决定、拒绝配接受，这两个方向都拦截",
      "status": "pass",
      "observed": {
        "messages": 0,
        "appointments": 0
      }
    },
    {
      "id": "C13",
      "name": "没有新邀约也拦截虚报整本读完，听说与读过一会儿不能补足证据",
      "status": "pass",
      "observed": {
        "status": "unproven_claim",
        "messages": 0
      }
    },
    {
      "id": "C14",
      "name": "假设和明确归属于诗织的转述可正常表达",
      "status": "pass",
      "observed": {
        "messages": 2,
        "appointments": 0
      }
    },
    {
      "id": "C15",
      "name": "语义未收录与缺失校验服务分别留下未知和技术状态",
      "status": "pass",
      "observed": {
        "statuses": [
          "semantic_unknown",
          "technical_deferred"
        ],
        "delivered": 0
      }
    },
    {
      "id": "C16",
      "name": "同一事实只支持角色完成一次阅读活动的自述",
      "status": "pass",
      "observed": {
        "claim": "completed:reading-session",
        "appointments": 0
      }
    },
    {
      "id": "C17",
      "name": "听见来话只结算一次，出站失败、修复及重放均不重复",
      "status": "pass",
      "observed": {
        "inboundSettlements": 1,
        "messages": 1,
        "appointments": 1
      }
    },
    {
      "id": "C18",
      "name": "日记和摘要回溯同一个根，另一次实际完成才计作第二根",
      "status": "pass",
      "observed": {
        "sameExperience": [
          "practice-1"
        ],
        "twoIndependentExperiences": [
          "practice-1",
          "practice-2"
        ]
      }
    },
    {
      "id": "C19",
      "name": "撤回新增版本；旧提议被拦，过去说过的话和已生效记录均保留",
      "status": "pass",
      "observed": {
        "activeByVersion": [
          [
            1,
            false
          ],
          [
            2,
            true
          ],
          [
            3,
            false
          ]
        ],
        "retainedMessages": 1
      }
    }
  ]
}

```

