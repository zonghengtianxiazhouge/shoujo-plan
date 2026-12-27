# 合入双模式观察页后的主线审计

对照取自包含 #7 的 `5a3658ed436b7b3b60195cbe2a61664d58797f73`。审计分支将它正常合入 `de441678f8fbc746e51d16a1641f643053b3d6a2`。两版分别运行仓库检查、P4/P5 联合探针和文件直开的 Chromium 用例。原版 109 项、审计版 124 项全过。给原版运行审计版的测试时，13 项失败。各项断言、年末缓存摘要、逐轮计时及截图校验和见 [本次记录](results.json)。合入观察页之前的实测另存于 [c803f33 记录](../audit-c803f33/README.md)。

## 长跑与迁移

三组 P3 校园世界从 2026-12-07 07:00 UTC 开始。原版的书店邀约正好撞上 95 分钟读书完成时刻。种子 7 在第 236.143 天中断，1510744102 在第 278.130 天中断，20261201 在第 320.174 天中断。每组均用审计版从原版故障现场续跑至第 365 天，最终完整缓存与审计版从头运行逐字节相同。另有三种种子的 P2/P3 六组 92 天完整缓存与原版相同。

九条手动存档路径覆盖 P2、P3、P4、独立 P5 以及 P4/P5 共用世界。每条有效迁移都保留既有日志前缀、时刻和随机状态，完整导出与原版逐字节相同。逐份删除主角的唤醒事件后，九条路径都在读入阶段拒绝坏档。

## 文件直开与性能

Chromium 141.0.7390.37 在离线模式验证了坏缓存保护、用 Tab 和 Enter 选档后的焦点、配额失败后手动恢复、暂停后双模式重载，以及 320×568 视口正文末字和底部控件。P4 与 P5 完成实际文件往返，也覆盖了重叠选档及展示失败回滚。观察页、P3 调试页和 P4/P5 两页沿用原构建入口。

两版使用同一台 Intel Xeon Platinum 8573C、逻辑 CPU 2、Node 24.22.3、种子 20261201。各预热一次后交替跑七对，中位数如下。

| 测量 | 5a3658e | 审计版 |
| --- | ---: | ---: |
| P3 推进 92 个虚拟日 | 2072.57 ms | 1045.24 ms |
| 为该世界生成快照并编码运行缓存 | 70.62 ms | 41.54 ms |
| P3 调试页暂停 10 秒，时钟节点写入 | 102 次 | 0 次 |
| 同一暂停期间，运行缓存写入 | 2 次 | 2 次 |

## 审计时的对照环境

以下为旧审计分支使用的命令记录，不是本机检出或现行验收步骤。两个检出使用 Node 24 和锁文件依赖。浏览器项使用项目锁定的 Playwright Chromium，两版可共用同一浏览器安装。

```text
git worktree add --detach /tmp/shoujo-main-5a3658e 5a3658ed436b7b3b60195cbe2a61664d58797f73
npm ci
npm --prefix /tmp/shoujo-main-5a3658e ci
npm --prefix /tmp/shoujo-main-5a3658e run check
npm run check
node tools/p5-joint.mjs
npm run test:browser
node docs/architecture/evidence/audit-5a3658e/migrations.mjs /tmp/shoujo-main-5a3658e .
node docs/architecture/evidence/audit-5a3658e/replay.mjs /tmp/shoujo-main-5a3658e .
node docs/architecture/evidence/audit-c803f33/annual.mjs /tmp/shoujo-main-5a3658e .
taskset -c 2 node --expose-gc docs/architecture/evidence/audit-c803f33/benchmark.mjs /tmp/shoujo-main-5a3658e .
taskset -c 2 node docs/architecture/evidence/audit-5a3658e/paused-browser.mjs /tmp/shoujo-main-5a3658e
taskset -c 2 node docs/architecture/evidence/audit-5a3658e/paused-browser.mjs .
```
