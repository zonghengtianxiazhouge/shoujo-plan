# R2 v2 复审：先有线索，再聊那件事

2026-12-04，修订同一 PR #53。正式方案、B 组和原 C/D v1 不动；现在的 C/D 默认使用 v2，`--revision=1` 仍可复现原试验版本。[新版盲评](evidence/review-v2/blind.md)分别列模型原文与实际送达；评完再开[索引](evidence/review-v2/answer-key.json)和[指标](evidence/review-v2/metrics.json)。

## 主动开口：最终发出的材料说了算

调度理由仍在原有记录里，但不发给 C/D v2。当次成功召回、通过知情过滤、且最终仍发出的近期主张，才可作为开场线索。没有线索时可从自己正在做的事或当下感受开口；D 也可不打扰。动作明确标作正在进行，不能从调度理由或旧回忆补一条「今天收到的消息」。

自动测试覆盖有可见线索、没有线索、以及本来召回但被预算裁掉三种情况。第三种实际走了 D 的沉默结算：无对白、无回复记忆，手动读档与重放结果一致。编译和裁剪不重新抽记忆。

## 例句：匹配不了就不发

例句须与人物、关系、心境、意图及具体情境匹配，并在这轮可用来话中有可信的正向线索。普通建议和打趣不算被施压；模型把问句粗分成普通个人话题、没有足够证据或理解失败时不注入虚构对白。有明确承诺、暂缓买书或有实际施压，仍能取出合适例句。

用程序替身运行初见、十轮闲聊、虚构往事与主动开口：C/D 共 26 个表达请求均未注入错配例句，主动开口没有消息标题。另把相同 52 条原版程序试验记录在修订前后逐条比较，全部一致。

## Luna high 真实模型复测

只复测上述四场：最终材料共 64 次请求、52 个送达回合，每次完整输出均通过结构和引用校验。C/D 的开场实际都说自己正在晾衣，未把消息抛回给对方；初见、十轮闲聊和虚构往事没有注入例句。回忆诱导的原始输出为“不确定”选项，送达由原有通道呈现为短句。

| 材料 | 采用记录 |
|---|---|
| 初见、虚构往事 | [原始请求及模型输出](evidence/review-v2-door-envelope/calls.jsonl) · [实际送达](evidence/review-v2-door-envelope/trials.jsonl)。以最终代码重新发给记录适配器，逐字比较原请求并核对送达，无新联网。 |
| 十轮闲聊 | [原始请求及模型输出](evidence/review-v2-wall/calls.jsonl) · [实际送达](evidence/review-v2-wall/trials.jsonl)。先行试验发现笑话里的建议仍配到了拒绝示例，因此收紧条件后只重跑这场。 |
| 主动开口 | [原始请求及模型输出](evidence/review-v2-opening/calls.jsonl) · [实际送达](evidence/review-v2-opening/trials.jsonl)。先行试验发现一句把正在晾衣说成刚晾好，因此明确动作进行态后只重跑这场。 |

有线索、预算裁剪和主动沉默已由程序测试覆盖，未在本次真实模型复测中遇到。Sol low 的整套结果仍是 v1；新版自然度和更长时间的人格漂移仍由后续独立试玩判断。

```powershell
node research/r2/run.mjs program research/r2/review-program opening door wall envelope --revision=2
node research/r2/run.mjs luna research/r2/review-luna opening door wall envelope --revision=2
```

类型检查、85 项相关测试、P0/P1 历史重放与正式 HTML 离线冒烟通过。正式入口继续读取原来的请求和存档。
