# R2.1 模型补测｜升档没修掉两处错例，低能力档首先卡在引用

**匿名材料：[两条冻结回合的配对](evidence/blind-paired-followup.md) · [五条 51 轮跨日轨迹](evidence/blind-additional-track.md) · [c03 提示位置配对](evidence/blind-c03-placement.md)。** 先独立评实际送达，再看各批揭晓索引。正式默认 A 不变。

## Sol medium：严格匹配，两处错误都还在

回放原 [Sol low 51 轮](evidence/sol-long/) 和同一份理解。两条请求除了 `reasoning.effort` 从 `low` 变为 `medium`，请求正文、快照、可见证据、近期历史及回执完全一致。官方接口返回原指定 ID `gpt-6.2-sol`；共新发 **2 次表达、0 次理解**，两条均完成、校验并实际送达。此前审批未发出任何请求；在本对话得到直接确认后才执行本批。

| 冻结回合 | 新观察 | 输入 / 输出 token：low → medium | API 耗时：low → medium |
|---|---|---:|---:|
| `l12/F` 钥匙归属 | 仍把玩家的钥匙接成「等我出门再说」，没有修正人称。 | 573 / 37 → 573 / 35 | 2.142 → 2.778 秒 |
| `l49/C` 已问过糖味 | 上轮问题可见，仍用近似措辞再问一次。 | 559 / 30 → 559 / 30 | 1.755 → 1.945 秒 |

两档在这两次配对的计费用量中都报告 0 个思考 token。单凭两条错例不换档，也不据此估计所有场景的延迟。相比再升档，先让角色区分玩家与自身动作、在有前文时别重复追问，更对症。

[原始请求与模型原文](evidence/sol-medium-matched/calls.jsonl) · [实际送达与状态](evidence/sol-medium-matched/trials.jsonl) · [用量](evidence/sol-medium-matched/metrics.json) · [评后揭晓](evidence/sol-medium-matched/answer-key.json)

## Nano：五组都跑完，约一成表达未过校验

指定 `gpt-5.4-nano-2026-03-17`，请求 `reasoning.effort=none`，接口返回同一 ID。沿原先冻结的 A/C/D/E/F 五条路线各走 51 轮，跨度五个虚拟日；每条保留自己上轮实际送达的历史，轮内共用理解结果，不把独立口语题串成长程。255 个轮次全部完成存档恢复及确定性重放。这个实验比较 Nano 内部的五种表达方案，没有补做 Nano 的独立短场景。

- **297 次请求都有完整响应**：50 次理解、247 次表达；其中精确匹配复用 19 次理解、3 次表达，新增 **275 次**。新增输入 **171,508 token**、输出 **11,115 token**。包含复用记录的响应中位数／p95 为 **0.974 / 1.661 秒**。
- **220 条送达、2 次角色选择沉默、8 次理解前等候过期。** 另有 **25/247 次表达（10.1%）** 未过校验、未送达：23 次引用了本轮不可见的证据，2 次在沉默对象中带了不允许的 `refs`。没有把这些失败或等候计作沉默。已送达文本的合法引用检查无越界；口语自然与人物魅力仍由人评。
- 原[预跑日志](evidence/nano-long/calls.jsonl)不改：116 次中有 76 次因 JSON 模式提示未出现 `json` 字样，被接口以 HTTP 400 拒收；40 次 HTTP 200 里有 3 次结构不合规。新版提示修好后，本批 HTTP 400 为 **0**。引擎挡掉的非法引用是另一类问题，不能拿接口已修好掩盖。

| 组别 | 平均表达输入 token | 表达未过校验 | 实际对白数 / 51 |
|---|---:|---:|---:|
| A | 1,069 | 2 / 49 | 47 |
| C | 492 | 3 / 50 | 47 |
| D | 503 | 8 / 49 | 39 |
| E | 610 | 5 / 49 | 44 |
| F | 531 | 7 / 50 | 43 |

**建议把 C 留作低成本候选，暂不把 Nano 或 D 切成默认。** C 在这批少用约 54% 表达输入，送达数与 A 持平；D 的附加表达出口确实出现过两次沉默，但未送达最多。这个取舍针对成本和送达；是否更像澪由人工盲评决定。

[原始请求、HTTP 与错误](evidence/nano-long-final/calls.jsonl) · [实际送达、沉默和状态](evidence/nano-long-final/trials.jsonl) · [完整成本和分组计数](evidence/nano-long-final/metrics.json) · [评后揭晓](evidence/nano-long-final/answer-key.json)

## c03：只移动偏好，静态位置也答出了推理小说

复用[事先冻结的两份出站材料](evidence/ef-context-audit.json)，逐字段确认实发请求完全一致。两边来自同一个可重放快照、同一份理解；只把「较为喜欢推理小说；较为喜欢用速写本画生活小事」从文学卡后的系统行移到结构化 `tendency` 字段。两份都没有示例、没有新增理解请求。官方 Responses API 两次均返回 `gpt-6.2-sol`，请求 `reasoning.effort=low`，两条原文均通过解码并经引擎实际送达。

| 位置 | 输入 token | 输出 token | 思考 token | API 耗时 |
|---|---:|---:|---:|---:|
| 系统提示中的静态行 | 563 | 54 | 0 | 3.061 秒 |
| 编译后的 `tendency` 字段 | 563 | 54 | 0 | 2.307 秒 |

两条都答了推理小说，也都追问了玩家新买的书。这个配对说明，原 c03 不必靠动态编译才能答出偏好：把同一事实放进静态材料，它也答出来了。单次配对不能判断哪种写法更自然，也不能把两次延迟差当成固定成本。原 E/F 整套对照不改不重跑；这两条交给人工单独评。[原始记录](evidence/ef-context-sol-low.jsonl) · [评后揭晓](evidence/c03-placement-key.json)

## 复现与读稿

```powershell
# 离线生成两批新盲稿、独立答案和统计。不重写已发表的原盲稿。
node research/r21/report.mjs research/r21/evidence model-followup
```

真实复跑命令分别是 `node research/r21/run.mjs sol medium <新目录>` 和 `node research/r21/run.mjs nano long <新目录> A,C,D,E,F`。Nano 先将 `R21_REUSE` 指向 `research/r21/evidence/nano-long`，只复用完全匹配的有效旧请求。旧 Luna high / Sol low 口语与跨日实验保留，不为这两批重跑。
