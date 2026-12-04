# 研究来源与借鉴范围

本轮只借鉴已读到的机制与评估方法，没有引入第三方运行时、代码或语料。下列资料不证明 Luna 的自然度或审核准确度；模型效果仍须用本项目的新样本测量。

## 最值得借鉴的四项

| 来源 | 本轮核对 | 借到本项目的具体做法 | 不搬进来什么 |
| --- | --- | --- | --- |
| Yarn Spinner | core v3.0.0，commit `946db0be77b5064b88a280cb71ce457e4f0e159c`，`VirtualMachine.cs` 的 `RunLine/LineHandler` 与 `RunCommand/CommandHandler`；MIT | 台词展示与游戏命令有不同出口。澪说“送到了”必须对照真实动作，展示文本本身不能执行动作 | 不把 LLM 台词交给命令解析器，不把整个游戏改成预写分支剧本 |
| Temporal TypeScript SDK | v1.11.8，commit `7c1ec798a491bd71443fd9f15445d72d7b77b71f`，`Worker.runReplayHistory/Histories`；MIT；官方幂等说明 | 将请求、阶段结果与已提交事件分开；失败只重试必要阶段；重放使用已记录结果，动作以稳定业务 ID 防重复 | 不部署 Temporal 服务，不为离线 HTML 引入工作流服务器，不宣称框架自动保证外部副作用只执行一次 |
| NeMo Guardrails | 官方 fact-checking 与 self-check 文档，访问于 2026-12-04；机制研究，未锁定代码用于复用 | 将输出核对作为独立可测模块，证据与候选分开；统计误拒、漏放、坏格式与截断 | 不照搬固定拒答兜底，不让同一模型的 yes/no 变成事实真值；不引入额外模型或框架 |
| ACUTE-Eval / CheckList | 原始论文与官方实现入口 | 整段对话成对人评；同义改写保持判断、同一句换证据应改变判断的成对用例 | 不用轮数或重复投票冒充独立样本，不直接套通用聊天分数 |

### Yarn Spinner

[固定源文件](https://github.com/YarnSpinnerTool/YarnSpinner/blob/946db0be77b5064b88a280cb71ce457e4f0e159c/YarnSpinner/VirtualMachine.cs) · [同版本许可](https://github.com/YarnSpinnerTool/YarnSpinner/blob/946db0be77b5064b88a280cb71ce457e4f0e159c/LICENSE.md) · [官方 lines/commands/options 说明](https://docs.yarnspinner.dev/write-yarn-scripts/scripting-fundamentals/lines-nodes-and-options)

该源文件在不同指令分支分别交付 line 和 command。我们借的是接口隔离，不是宣称游戏文本天然可信；自由模型仍可能把没有做的事说成做完，因此另需语义检查。

### Temporal 与 XState

[固定重放实现](https://github.com/temporalio/sdk-typescript/blob/7c1ec798a491bd71443fd9f15445d72d7b77b71f/packages/worker/src/worker.ts) · [同版本许可](https://github.com/temporalio/sdk-typescript/blob/7c1ec798a491bd71443fd9f15445d72d7b77b71f/LICENSE.md) · [官方 Activity 定义与幂等](https://docs.temporal.io/activity-definition) · [事件历史](https://docs.temporal.io/workflow-execution/event)

官方文档区分事件记录和实际执行。已完成活动在工作流重放时不重新执行，但失败及未报告可能导致实际尝试重复；业务仍需幂等。该限制正适用于“已转述但告知玩家失败”的恢复，不能因为玩家没看到回复就重新转述。

[XState 的纯转移](https://stately.ai/docs/pure-transitions) 说明可先计算下一状态与待做动作而不执行副作用。项目 P3 已采用相近原则；本轮继续使用现有 reducer，不新增 XState 依赖或第二个调度器。

### NeMo 与同模型复核的限制

[事实核对](https://docs.nvidia.com/nemo/guardrails/configure-guardrails/guardrail-catalog/fact-checking) · [自检与评估](https://docs.nvidia.com/nemo/guardrails/configure-guardrails/guardrail-catalog/self-check)

官方文档明确自检效果依赖模型能否遵循核对指令，也要求单列空输出、截断、错误格式及双向判错。我们的语义核对不能天然视为准确，更不能把核对故障变成角色失忆。两次相同模型调用不是两个独立的事实证人。

[LLM Evaluators Recognize and Favor Their Own Generations，NeurIPS 2024](https://proceedings.neurips.cc/paper_files/paper/2024/hash/7f1f0218e45f5414c79c0679633e47bc-Abstract.html) 研究了模型对自身生成的偏好；对象与任务不是本项目 Luna，因此只用于提醒评估风险。演员和审核器都用 Luna 是既定实验限制，最终自然度及边界真值必须有独立人评。

[Large Language Models Cannot Self-Correct Reasoning Yet，ICLR 2024](https://proceedings.iclr.cc/paper_files/paper/2024/hash/8b4add8b0aa8749d80a34ca5d941c355-Abstract-Conference.html) 针对无外部反馈的内在推理自纠指出局限，不可外推所有纠错都无效；本方案要求明确外部来源/回执反馈，并单独比较一次修复的收益与损害。

### 对话评估

[ACUTE-Eval 论文](https://arxiv.org/abs/1909.03087) · [ParlAI 官方实现](https://github.com/facebookresearch/ParlAI/tree/main/parlai/crowdsourcing/tasks/acute_eval) · [CheckList 论文](https://aclanthology.org/2020.acl-main.442/) · [CheckList 官方项目](https://github.com/marcotcr/checklist)

用整段会话比较衔接和是否愿意继续聊，补上只看一个顺耳句子的盲区。将“没依据但肯定否认”“有证据但委婉拒绝”“同一个好呀指审美或应允”分成成对用例，检查模型到底跟随语义还是词形。本文公开的手编案例和作者例句不能再当隐藏题。

## 项目源码证据

统一固定 [R2.4 head](https://github.com/zonghengtianxiazhouge/shoujo-plan/tree/41af5dff9558e315ccf82d450450a642a427abba)。

| 路径 | 本次检查的职责 |
| --- | --- |
| `src/model/persona-expression.ts`、`self-impression.ts` | 文本解码、未知/拒绝语法及新旧兼容 |
| `src/model/r24-context.ts`、`full-persona.ts`、`persona-life-facts.ts` | 资料投影、来源、时间、稳定人格及现实细节 |
| `src/model/speech-scope.ts`、`tasks.ts` | 理解与表达路由、原文和协议 |
| `src/interaction/conversation.ts`、`work.ts` | 先发生的结算、交付及失败重试 |
| `src/interaction/relationship.ts`、`memory.ts`、`speaker-knowledge.ts`、`restore.ts` | 自由措辞可能影响的下游消费者 |
| `src/content/persona-v2/evolution.ts` | 社交证据与长期人格变化的资格边界 |
| `research/r24/README.md`、`paths.mjs`、`run.mjs`、`blind.mjs` | 报告分母、对照含义、原始证据可见范围与盲稿 |

完整代码不是本次交付的副本。复现时检出固定提交，并使用 `evidence/` 的脚本；文档分支本身不包含尚未合并的 R2.4 实现。
