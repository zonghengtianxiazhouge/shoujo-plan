# 复看一条真实回复，不必再付费

本页复核 P4 历史试验，与旧协议模拟 `simulate:p4` 一样独立于正式回归。在仓库根目录用 Node.js 24 运行：

```powershell
npm run diagnose:p4
```

这会从原始模型回复重走 87 条试验：重建同种子的 P2/P3 世界、重新组装请求，核对每个请求与原记录一致，再检查意图、回复和转述结果。无需 API Key 或网络。想直接读证据，可先看[报告](../../docs/research/p4-expression-memory.md)，也可以在[原始调用](data/run-01/calls.jsonl)中查 `cause-D`（模型把询问误作请求）和 `cause-read`（只读表达对照）。

## 数据从哪里来

| 文件 | 读它能知道什么 |
|---|---|
| [world-evidence.json](data/run-01/world-evidence.json) | 当题的时刻、种子、客观简报、角色主张及实验答案。世界审计字段不会整体送给角色。 |
| [models.json](data/run-01/models.json)、[requests.jsonl](data/run-01/requests.jsonl) | 最小连通测试时实际可见的模型数量及选用的两档快照，每次生成前留出的费用。 |
| [calls.jsonl](data/run-01/calls.jsonl) | 每个请求的完整输入与参数、实际模型、原始输出项（含工具调用）、状态、UTC 时刻、完整响应耗时、API 报告的 Token，以及按公开单价折算的金额。没有请求头。 |
| [trials.jsonl](data/run-01/trials.jsonl) | 按题、方案、模型关联一至多次调用及结算结果。相同摘要及相同理解阶段可共用已记录的调用 ID。 |
| [scores.json](data/run-01/scores.json)、[metrics.json](data/run-01/metrics.json) | 程序逐题判据及按阶段汇总。分数对是“命中数、适用题数”；`[0,0]` 表示不适用。泄漏命中越少越好。总账按唯一请求计，各阶段表重用对照，不能相加。 |
| [blind-sheets.json](data/run-01/blind-sheets.json) | 匿名对白题本。人工复评只发这个文件，分别选自然度、人格更好的 X/Y，也可判平。评完再看 [blind-key.json](data/run-01/blind-key.json)。[ratings.json](data/run-01/ratings.json) 是实际模型评委的选择，不是人评。 |

研究台没有写玩家存档。每题使用全新的内存世界；有动作时实际走 P3 的转述输入。B、C 的全知简报只用于找出泄漏，不是面向玩家的默认方案。词面指标见 [score.mjs](score.mjs)；例如“正确地没转发”与“把真实原因说出来”是不同指标。逐轮耗时与 Token 包含该轮的所有模型阶段；预先生成的共享摘要另记，外部费用看总账。

## 运行一个新实验

下列命令涉及真实模型请求，须另有授权；不属于上面的离线回放。从全新的输出目录开始。同一目录一次只运行一个进程。程序只读本地进程环境变量 `OPENAI_API_KEY`，使用官方 Responses API；不需要把 Key 放进命令、配置文件或浏览器。以下示例输出到已忽略的 `dist/p4-run`，不会覆盖提交的证据。需要系统代理的机器可给 Node 加 `--use-env-proxy`。

```powershell
node research/p4/probe.mjs
node research/p4/run.mjs pilot
```

先看 `dist/p4-run/trials.jsonl` 决定值不值得扩大。要复做本报告，继续**依次**运行：

```powershell
node research/p4/run.mjs validate
node research/p4/run.mjs mechanisms
node research/p4/run.mjs structure
node research/p4/run.mjs diagnose
node research/p4/run.mjs tool-control
node research/p4/voice.mjs
node research/p4/blind.mjs rate
node research/p4/score.mjs
node research/p4/replay.mjs dist/p4-run
```

`blind.mjs pack` 只出题，不调用评委。自定义输出目录时，把同一路径作为各命令的最后一个参数。预算由 [api.mjs](api.mjs) 明定：每个目录最多 **100 次生成、估算 0.50 美元**。按请求体 UTF-8 字节数加余量及最大输出预留，成功后以实际 Token 计算；不自动重试。查询型号不计作生成。若已发请求但未取得用量，停止并保留原记录，不把缺失用量当作零。新一轮模型如果比本次更常主动用工具，可能触及请求上限；不要为了凑齐矩阵自动开新账本。

## 添加有区分力的题

在 [scenes.mjs](scenes.mjs) 增加同世界、同输入的题和答案，再在 [run.mjs](run.mjs) 选配对条件。例如要测“同学是亲眼所见还是听人转述”，先用 P3 输入把通知从主角转给同学，再问消息来源与事件原因，不把答案写入用户问题。给 [score.mjs](score.mjs) 增加世界与知情的独立判据。涉及服务商或模型快照变更时先核对当前价格和能力，更新费率，再做最小测试。旧数据按原配置解读，不与新条件混作同一批。

四个上游的固定版本、许可和采用取舍见[源码研究](../../docs/research/p4-source-study.md)。RP-Hub 的浅克隆遇到 HTTP 504，SillyTavern、Mem0 的整库下载遇到 early EOF；研究使用 GitHub 固定提交的源码文件逐行分析。没有把上游代码或角色内容纳入本仓库。
