# 朝仓澪 R2｜动态语境省了材料，是否更像澪交给盲评

**2026-12-04：优先看[真实口语 v0.1](spoken-v01.md)。** 24 条独立原话，Luna high / Sol low 双模型 A/D 盲评。C/D v2 的[审查修订和工程复测](review-v2.md)另存。本页下方是原 v1 的实验与判断，原始对白、指标及揭晓索引仍按 v1 保存。

**先开[主盲评](evidence/blind.md)，再读[两场补测](evidence/supplement/blind.md)。** 每张表只给情境、心境、关系和原始回答。完成评分后再开主批次[揭晓索引](evidence/answer-key.json)和补测[揭晓索引](evidence/supplement/answer-key.json)。

**建议先优先盲评 C 对 B、D 对 C，不替换正式方案。** C 在同一运行中比 B 少用约 7% 的平均表达输入 token，但仍比 A 多约 22%。D 新增可用的表达出口，成本也高于 C；本批次真实模型没有选择完全沉默，不能把工程验证当成沉默使用率或人物魅力的证据。

## 真实模型实验

使用本机 `OPENAI_API_KEY` 请求 Responses API，两个模型先后实测，服务端返回模型 ID 与请求相符：`gpt-6-luna` / `high`、`gpt-6.2-sol` / `low`。两者均用相同结构化协议、种子 `20261206`、相同开场状态和台词。主批次每个模型有六个场景、每组十五轮，其中一组是连续十轮；主动分享场景实际走原角色主动接触入口。不把语料对白当答案，同一模型同一轮的理解结果共享给四组，回执和故事状态由原引擎分别结算。连续对话各组只继承自己的前文。

| 组 | 唯一新增的表达变化 |
|---|---|
| A | 该批次的基线人格和表达，比较架上与其余三组共同开启 R1 评价 |
| B | A + 澪的长期人格、语言边界和信念 |
| C | B + 按任务/情境编译、检索虚构示例 |
| D | C + 可并存的表达意图与可选沉默 |

以下是**主批次表达请求**的平均输入 token / 中位耗时；未把共享理解摊入各组。完整输入、输出、思考 token、p95、请求数和重复率见[主指标](evidence/metrics.json)。

| 模型 | A | B | C | D |
|---|---:|---:|---:|---:|
| Luna high | 967 / 3.02 秒 | 1,274 / 3.26 秒 | 1,184 / 3.20 秒 | 1,310 / 3.30 秒 |
| Sol low | 971 / 2.22 秒 | 1,277 / 2.50 秒 | 1,183 / 2.38 秒 | 1,315 / 2.44 秒 |

主批次共 144 次实际 API 调用，143 次完成；其中 28 次为理解请求。两场补测共 10 次调用，均完成。合计 153 条完整输出，结构或引用校验未发现失败。没有新增理解或润色搬运；当时的一般来话仍是理解与表达各一次，主动开口只生成表达。

- **Luna 的知情边界场景**：初次理解收到 HTTP 200，但返回 `status=incomplete`、`incomplete_details.reason=max_output_tokens`。四组沿用 R1 的中性处置，显示程序短答，不计作模型对白。单独以 2,048 token 上限重做该场景的四组，保留原始失败。[原调用](evidence/luna/calls.jsonl) · [补测](evidence/luna-claim/calls.jsonl)。
- **Sol 的陌生低谷场景**：四组均取得合规模型文本；结算当刻，澪从整理作业换成休息，原引擎按冻结帧规则淘汰了这四句。用同一来话、相同低落和戒备，把试验初始体力从 23 调到 35，补跑四组，均交付。没有放宽正式过期保护。[原回执](evidence/sol/trials.jsonl) · [补测](evidence/sol-door/trials.jsonl)。
- **可自动确认的结果**：主批次与补测的 128 个轮次快照都通过手动读档和日志重放；同情境四组的数值、活动及回执一致。八条十轮轨迹没有逐字重复整句（忽略标点与空白），未检测到整条示例复制。虚构往事探针四组都没有认领经历。知情试探里出现的虚构名词已单独标出：本次原文是复述或拒绝确认，并未把它写成亲历。
- **留给人工的判断**：这批没有看到完全沉默或明显粗口；尝试图省事的短句和轻松吐槽存在，但不靠词频打分。主动开口时，有的答复仍让对方先提供话题；十轮只能指出短期重复和偏移，不能代表跨日人格稳定。优先看这些句子，而不是按模型或组别下结论。

## 原实验条件

以下是 v1 的研究命令，不能用现行 Windows 客户端重现这批对照。查询已有结果请读上面的报告和盲评材料。重新调用 Luna 或 Sol 会产生费用，须另有授权并使用新的隔离目录。原始日志含模型请求和答复，但不记录鉴权头或凭证。

```powershell
node research/r2/run.mjs program research/r2/local-program --revision=1
node research/r2/run.mjs luna research/r2/local-luna --revision=1
node research/r2/run.mjs sol research/r2/local-sol --revision=1
node research/r2/run.mjs luna research/r2/local-luna-claim claim --output=2048 --revision=1
node research/r2/run.mjs sol research/r2/local-sol-door door --revision=1
node research/r2/report.mjs research/r2 research/r2/local-luna research/r2/local-sol
```

现在的脚本采用稳定后的 35 初始体力。主批次的旧体力 23 留在历史回执中；复现实地补测采用当前配置。原始批次仍可用现有 `report.mjs` 直接重新生成盲评，不耗模型调用。模型服务输出有随机性，存档重放则使用已录制结果，要求完全一致。

**工程核查**：类型检查、82 项相关自动化测试通过；P0 原始记录完整性和 P1 六条路径按原字节重放、零联网；普通与独立 HTML 构建成功，Chromium 离线对白、日记和手动读档冒烟通过。R2 的语料审核、紧预算、合规沉默和沉默读档由新增测试覆盖。

[运行时架构和人工语料审核](../../docs/architecture/r2-language-personality.md) · [外部项目源码与许可证](../../docs/research/r2-language-source-study.md)
