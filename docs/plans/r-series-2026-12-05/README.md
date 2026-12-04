# 少女计划 R 系列执行入口

原始总计划、分册、任务与验收表按 ZIP 字节保存在 [固定 v1.0](../../../research/reference/r-series-plan-v1/README.md)。小样不进游戏构建。当前实现从 [执行锁](baseline-lock.json) 与 [进度](progress.json) 接续；[证据索引](evidence-index.jsonl) 区分当前切片通过和整体验收。

从仓库根目录执行 `node research/r-integrated/plan.mjs R2-01` 查看原任务及所有者追加；`node research/r-integrated/plan.mjs AC-34.100-turn` 查看新增长轨门。追加条目不覆盖原 22 项任务、40 个验收及阈值。运行前根据 [清单模板](run-manifest.example.json) 冻结输入、对照和预算，不把模板当实测。
