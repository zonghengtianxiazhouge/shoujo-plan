# P3 前置研究：成熟叙事组件技术验证

**推荐：P2 调度 + 自研轻量事件图 + Ajv 预编译的输入校验。** Ajv 只校验结构，项目继续校验角色、地点、时间、定义版本和允许产生的效果。XState、JsonLogic 和 json-rules-engine 暂不引入；Ink/inkjs 留给今后有实际需求的对话层。不是因为它们跑不起来，而是因为这次它们没能取代 P3 最难的部分：使用 P2 世界决定何时触发、谁知道、如何结算与存档。

## 实验设计

与 [Viv 实验](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/457c27ba16c28b8051c0fadfe390138854de083b/docs/research/p3-viv-validation.md) 共用 P2 基线 `5379bb11cf3dc289fb8514cfe4c3f0902609b509`、固定种子 20261201 和相同的七天校园情境。使用原有 P2 人物、活动、时钟、世界输入、队列和存档；研究外层保留一个 P2 驱动的检查点节奏，以每 360 虚拟分钟固定顺序处理。没有另起真实时钟、随机源或模型服务。

- 开局并行维护教室安排、交表、经费三条链；第 1 天关校、第 3 天重开；第 2.5 天由固定 JSON 注入展览链，第 3.25 天保存再恢复。第 1.25 天跳过一次叙事检查以模拟短暂停顿；P2 照常运行，叙事期限未冻结。
- 做五个配对变体：全自研、只加 XState、只加 Ajv 预编译校验、只加 JsonLogic、三者组合。各自都在三个反事实场景里对比直跑与读档续跑。比较同变体完整快照（含 P2 随机状态、事实日志、图定义、各实例状态、输出）；跨变体比较结局时间。
- 按原有 P2 输入投递社团确认，确保正常提交只发生一次，错过时不发生。因果边保留进日志；比如关校 → 改订 → 交表 → 展出。此轮不比较角色主观认知推理，本实验的图也没有递归和任意跨链写入。

| 七天场景 | 结果（虚拟分钟） |
|---|---|
| 关校、准备充分 | 2880 改订 → 4320 交表，5760 取消经费，7920 展出 |
| 不关校、准备充分 | 2880 照常会面 → 4320 交表，4680 获得经费，7920 展出 |
| 关校、准备不足 | 2880 改订，5760 错过交表，6120 取消经费，7920 归档 |

五个变体的 15 组首跑／恢复对照均一致；每次拒绝六个无效提交（倒置期限、额外字段、越权效果、未知事实、超长输入、重复定义 ID）。另测 512 个条件真值组合、16 个结构样本，均未发现与自研对照的结果差异。保存时轻量世代为 423,391 B，XState 变体为 423,639 B；绝大部分是原有 P2 存档。本例用序列化单元恢复，没有验证跨版本迁移、任意步长或多图并发写入。这不是任意模型产物验证：只接收固定窄 schema 和白名单，不接受脚本、模型提供的 schema 或组件原生配置。

## 三个主候选：源码与接入结果

### XState 5.33.4 · MIT

[测试版本源码](https://github.com/statelyai/xstate/tree/bd77717b8d33c49af1c8ee4a7e22cebb936cc8b1/packages/core)、[主线](https://github.com/statelyai/xstate/tree/b26ff5767cfcad74cc2c9ec0a1972064484cf57e)。稳定版实验锁 v5；观察到主线在推进 v6 beta，不能把主线的 JSON、校验或计时持久化实现当作已验证的 v5 功能。源码分离 machine、actor、scheduler，v5 源码有并行状态测试；主线补充了持久化和计时一致性测试。未运行完整 monorepo 测试。

每条支线用独立 actor；宿主把已验证 JSON 转成有限的 machine 状态和转换，P2 驱动 `TICK`。用 `getPersistedSnapshot` 保存，按原定义重新创建 actor 并传入快照。三条初始链和后入的第四条链均通过。**没用 XState 的 `after`／actor 计时器**，也没试计时器原生存档；排程、事实、确认事件、内容验证仍全部要在 P2 一侧写。它在角色行为需要层级状态、正交状态和中断恢复时可能更有价值；简单研究图目前只替代十余行流转。

### Ajv 8.20.0 · MIT

[校验代码生成](https://github.com/ajv-validator/ajv/blob/f177fe323420ccb23e1a79445fd470cbf80aee7c/lib/compile/index.ts)、[standalone 测试](https://github.com/ajv-validator/ajv/blob/f177fe323420ccb23e1a79445fd470cbf80aee7c/spec/standalone.spec.ts)。源中有严格模式、standalone 与 JSON Schema 标准测试组织；未跑完整上游覆盖套件。2026-04-24 可见源码版本化与发布流程维护。

固定 schema 在构建时生成校验器，运行时只送数据。实测 ID、时间字段类型、枚举、唯一项、额外字段拒绝有效；但 `deadline >= notBefore`、是否已经注册、是否允许「grant」等须由宿主另查。两种浏览器试验：常规 Ajv 即时编译在宽松 CSP 下可离线运行；禁用 `unsafe-eval` 后抛 `EvalError`；预编译版在同一严格条件下通过。ESM standalone 输出仍可能依赖 CommonJS helper（本例 uniqueItems）；本实验生成 CJS 由 esbuild 一起打包，Node 和浏览器都测过。生产推荐只下发生成物，不携带 Ajv 编译器，不允许模型动态定义 schema。

### JsonLogic 2.0.5 · MIT

[解释器和操作表](https://github.com/jwadhams/json-logic-js/blob/c5c73601c90b11e98f6846609bac4dec203d1c18/logic.js)、[上游测试](https://github.com/jwadhams/json-logic-js/blob/c5c73601c90b11e98f6846609bac4dec203d1c18/tests/tests.js)。HEAD 2024-07-09。源码小，支持短路、自己的 truthy 及可扩展操作表；不是 schema、调度器或事件图。上游 QUnit 7 组通过，其中跑了 278 条 applies 和 39 条 rule_like 远端夹具。

把受限 all／any／none 翻译成 JsonLogic 后，512 个真值对照及七天场景均过。没有直接执行输入者给的任意操作、变量路径或自定义运算。原生的真值/缺省路径语义不要求等于项目规则；本例先投影成已知布尔事实以免歧义。仅这些条件时，直接用 TS 更好审。未来如果需要标准化规则交换，可重新评估白名单 JSON 子集。

## 其他候选

| 候选 | 源码与维护检查 | 运行证据与取舍 |
|---|---|---|
| [json-rules-engine](https://github.com/CacheControl/json-rules-engine/tree/e1f1fda81bb384752531dc29a3817672df51d439) · ISC | 源码 2026-02-16 指向 7.3.2；本实验 npm 为 7.3.1。查看了引擎、优先队列与 tests 的 engine/rule/fact/operator/performance 文件；未跑全套 | 从三个校园场景的实际求值采集 92 个输入、5 种条件，异步规则返回与原结果完全一致。Promise、Almanac 和同优先级批次适合复杂事实提供者；不保存跨日链、不适合把异步引入 P2 同步结算。未把它跑成完整替代版 |
| [inkle/ink](https://github.com/inkle/ink/tree/4011b8c0a01828c61dd2331613c1038a3a5f294b) · MIT | 2026-11-16 最新为列表运行时修正；看了 Story/StoryState 与 C# 测试结构。云环境无 .NET，未运行 native C# | 可写互动对话，但主模拟不需要另一本脚本把事件与人物状态再写一遍 |
| [inkjs 2.4.0](https://github.com/y-lohse/inkjs/tree/fdc440a2c5a69c1fdb1e7d9765490a06d4cd092b) · MIT | 2026-11-01 有维护提交；上游 TS/Jest **37 套 / 308 测试**通过，未跑所有发行格式与 C# 一致性 | 实际 JS 编译同校园案例的公告栏对话，800 B 的编译剧情，三个结果均能在选择前存读档后重现。证明可当呈现层；没有让它调度 P2、热替换在跑剧情或纳入本轮全场景 HTML 同尺寸比较 |
| [the-tale/questgen](https://github.com/the-tale/questgen/tree/cce20e9dda4a1090d355412727c0f68968780652) · BSD-3-Clause | 2025-04-21 可见 HEAD；查看 selectors、requirements、transformators、machine。上游 Python **434 测试**通过 | 是任务生成和可达性验证思路，不是 P2 的浏览器叙事运行时；源码存在模块级 Python `random` 调用。没有评估跨语言移植、宿主种子接管或同场景浏览器版本，不作为运行时候选 |

## 构建与性能证据

Node 24.22.3，Chromium Headless 141.0.7390.37。`file://` + 浏览器上下文强制 offline，且 HTML CSP 不允许 `unsafe-eval`。五个主变体全部跑出三个场景，0 HTTP(S)、0 未捕获异常；即时编译负例是故意检测到的、被页面捕获的错误。

| 主变体 | 原始 HTML / gzip，B | 七天 Node 中位数，ms |
|---|---:|---:|
| 轻量 | 47,192 / 16,929 | 52.77 |
| 搭 XState | 83,741 / 28,827 | 52.72 |
| 搭 Ajv standalone | 61,792 / 19,762 | 51.15 |
| 搭 JsonLogic | 52,903 / 18,735 | 52.01 |
| 三者组合 | 103,513 / 33,141 | 52.58 |
| 完整 Ajv 加现场编译（专项对照） | 172,618 / 55,581 | 未纳入 |

计时先做全套行为预热，每种 9 次、轮换顺序，包含 P2 全程。51–53 ms 的差异不是性能优势，不能推出大场景吞吐或移动端性能。离线关注的确定差异是额外静态字节数和运行契约。

## 建议写入 P3 的实现边界

1. **首版按 P2 事件唤醒，不把本研究 360 分钟采样当生产规格。** 确定同刻条件、世界事实和多个候选结局的顺序。将图实例、版本、截止事件 ID、因果记录和可见者与 P2 共同持久化。
2. **动态输入先验结构、再验语义，最后原子注册。** Ajv standalone 适合提供同一份 schema 与运行校验，减少文档、类型边界和手写结构判断分岔；仍应测试事务边界、旧链版本冻结、取消/暂停语义。若第一个切片没有外来 JSON，可以先不引入 Ajv。
3. 先以小事件证明「准备不足就算被提醒也无法提交」。不直接接入自由脚本，不转移人物自主决策。以后复杂状态层确实出现，再重新评价 XState；固定互动对话需要独立编辑时，再拿 Ink 做呈现层。

## 复现

从研究分支仓库根目录运行（依赖安装需联网；之后 HTML 可断网）：

```bash
npm ci
cd research/components
npm ci
node compile-schema.ts
node run.ts
node build.mjs
# 使用根目录安装的 Playwright Chromium，也可指定 BROWSER_EXECUTABLE。
node ../../node_modules/playwright-core/cli.js install chromium --only-shell
node browser-check.mjs
```

原始输出：`research/components/evidence/{node.json,browser.jsonl,build.jsonl,upstream.txt}`。实验只提交源码、锁文件及证据，不分发第三方依赖或修改根目录构建。
