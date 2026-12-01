# 少女计划 · Project Shoujo

非商业、全年龄向的 AI 陪伴与虚拟生命模拟沙箱。玩家作为突然降临的神明，与一名高中女生交流，并在持续运行的虚构小镇中观察、陪伴和改变她的生活。

**当前可玩：双模式观察前端 V0.1。** 同一个校园世界，可以看成立体小场景，也可以读成一段生活手记。两种方式都能交流、干预和存读档。角色与场景仍是原型素材。

## 打开观察界面

双击 `dist/index.html`，或下载 GitHub Actions 的 `shoujo-observation-html`，解压后打开 `index.html`。不需要服务器、网络或 API 密钥。首次按设备当地时间开局；右上角可在 **2.5D / 纯文本** 间切换。

想从课桌前开始，就在「设置 → 读取文件」选择随包的 `observation-evidence/classroom.save.json`。这是周一 16:20 的真实模拟存档。问她「在做什么？」，再用「神权干预 → 唤来阵雨」，可以在两个视角看到同一场雨。

[前端架构、试玩边界与实机截图](docs/architecture/observation-v01.md)

## 从这里开始

- [P3 动态故事系统设计与验收（V0.4）](docs/design/v0.4/00_P3_动态故事系统设计与验收.md)
- [P3 转移与恢复约束](docs/design/v0.3/01_P3_转移与恢复约束.md)
- [P3 因果、认知与故事筛选](docs/design/v0.3/02_P3_因果认知与故事筛选.md)
- [P4 前置研究：角色表达、记忆与真实模型对照](docs/research/p4-expression-memory.md)（含原始数据与离线重放，不是正式游戏功能）
- [P2 增量设计与验收（V0.3）](docs/design/v0.3/00_P2_虚拟生命模拟增量设计.md)
- [完整设计基线（V0.2）](docs/design/v0.2/00_版本索引与变更记录.md)
- [工程开发规范（AGENTS.md）](AGENTS.md)
- [待定事项与下一阶段](docs/design/v0.2/07_待定问题与下一阶段.md)

## 打开调试台

直接打开 `dist/debug/index.html`，或从 GitHub Actions 下载原有的 `shoujo-debug-html` 后解压。用「故事推进 1 小时」看借作业；切换「故事视角」，比较主角和同学各自收到的消息。底部保留 P2 与 P0/P1 入口。原地址 `dist/index.html?mode=p1`、`?mode=p2`、`?mode=p3` 仍可用于原路径的调试缓存和旧存档。

开发机使用 Node.js 24：运行 `npm ci`、`npm run check`，即可跑全阶段回归、七天生活与三个月加速，并生成 HTML 与可分析日志。详见 [P3 架构与参数](docs/architecture/p3.md)、[P3 实测报告](docs/architecture/p3-test-report.md)和 [P2 架构](docs/architecture/p2.md)。

## 基本原则

- 世界模拟与模型服务、表现层分离；不依赖模型也能推进客观世界。
- 模型负责语义理解、角色表达，以及可配置的日结整理和事件建议；程序验证并维护事实。
- 两套表现层共用模拟世界，最终打包为可离线直开的单 HTML。
- 优先可维护性、可复现性、测试和存档兼容；不为未确定的玩法提前构造复杂框架。
- 三个月是初版测试窗口，而非引擎的固定寿命。

## 协作约定

Chat 与项目所有者负责设计，Codex 实现与必要测试，使用 `codex/` 分支向 `main` 开 PR（禁止直推）；Dot 独立试玩、审查与合并。以仓库中的明确决策、版本记录和测试结果为准；不要把待定建议当成已定需求。

