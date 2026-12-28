# R5-01：先确认是谁做了什么，再提出成长假设

> `research/r-integrated` 命令和证据只对应原研究环境，不随仓库提供。[独立诊断](../architecture/retired-paths.md#哪些结果可以相互比较)用 `npm run diagnose:r-series`。

第一条程序方法是图书馆读书笔记：在馆内亲自开始，50 虚拟分钟内完整结束，实际阅读至少 35 分钟。它只预测能否完成这一次阅读，不声称提升成绩、心情或技能。规则只读现有世界日志、本人已获知的活动记忆，以及固定的分支、时刻和游标。

- 同一个人的同一个原动作编号只记一根。收到任意人的转述、写进日记、同一时刻补录一条叙述，都不能增加练习次数。另一个人也不能借用这次阅读。换地点、走到地点和世界只记下场景推进也不算完成阅读。
- 中断后继续算同一次，按实际进行的时间累计，不把暂停时长当练习。还在尝试、未在本次游标内获得结果是未知；开做后失败或没达到标准另记。两天各有实际成功且没有同域反例才能在这个程序示例提出候选。遇到闭馆失败保留原因，不用多数成功盖掉反例。
- 仅 `rSeriesPractice:true` 的程序研究入口可将草案写进共用检查点。按版本、方法和本人原根确定同一笔业务，写入前从权威检查点重验；失败不留草案，重试只读同一收据。草案只多一笔历史记录，不改人物、活动、随机状态或手动档。新反例不会抹去旧草案，读回旧收据也不等于重新取得资格。以前的成功用来提出草案，不能回填作影子成绩。

```text
node --test tests/research/r-series-practice-candidate.test.ts tests/r-series-memory-sources.test.ts

# 以下仅为原研究环境的命令记录
node research/r-integrated/practice-candidate-run.mjs
node research/r-integrated/commit-browser.mjs
```

固定程序轨迹（种子 19）：诗织 12 月 7 日首次完成，没有候选；12 月 8 日另一次完成，才有两根证据的草案；12 月 9 日闭馆中断，原两次完成保留，本次不再提出同样的草案。其他三人均无相应草案。每个截点手动导出再恢复，资格、理由和根都一致。原始动作和三个存档在 `dist/r-integrated/r5-practice-candidates/`；这是一个程序开发轨迹，不是四类留出、真实模型或新技能通过的证据。

离线 Edge／IndexedDB 两页竞争同一草案，只落盘一份；关闭后重开原样读回，原世界、时钟和历史前缀逐项相同。对照与回执见 `dist/r-integrated/practice-checkpoint-readback.json`。从草案进入试验影子、验证和登记撤回见[成长预测](r-series-evolution-shadow.md)。
