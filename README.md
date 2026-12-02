# 少女计划 · Project Shoujo

非商业、全年龄向的 AI 陪伴与虚拟生命模拟沙箱。玩家作为突然降临的神明，与一名高中女生交流，并在持续运行的虚构小镇中观察、陪伴和改变她的生活。

**当前可玩：双模式观察前端 V0.1。** 同一个校园世界，可以看成立体小场景，也可以读成一段生活手记。两种方式都能交流、干预和存读档。角色与场景仍是原型素材。

## 打开观察界面

双击 `dist/index.html`，或下载 GitHub Actions 的 `shoujo-observation-html`，解压后打开 `index.html`。不需要服务器、网络或 API 密钥。首次按设备当地时间开局；右上角可在 **2.5D / 纯文本** 间切换。

想从课桌前开始，就在「设置 → 读取文件」选择随包的 `observation-evidence/classroom.save.json`。这是周一 16:20 的真实模拟存档。问她「在做什么？」，再用「神权干预 → 唤来阵雨」，可以在两个视角看到同一场雨。

[前端架构、试玩边界与实机截图](docs/architecture/observation-v01.md)

## 朝仓澪

打开 `dist/index.html`，在「设置 → 朝仓澪 · 交流与日记」进入正式人物的独立世界。点击「启用离线示例」可试交流、过日和手动存读档。固定示例只演示协议。原有观察界面、P4 小弦和 P5 调试台继续使用各自的存档。详见[人物档案](docs/characters/asakura-mio.md)、[人格卡规范](docs/architecture/persona-v1.md)与[验收记录](docs/architecture/persona-test-report.md)。

## P4 交流与日记

**P4 的交流与日记、P5 的直接干预与许愿共用同一个 P2/P3 校园和手动存档。** 可以和角色交谈、观察她是否接受邀约，再按虚拟日期阅读日记。角色和剧情采用试验配置。

## P5 神权试玩

构建后打开 `dist/p5/index.html`，或解压 Actions 的 `shoujo-p5-html` 后打开 `p5/index.html`。在「离线试验与手动存档」授予测试阶段，再通过独立入口直接干预或许愿。最终阶段的试验愿望「想给她一个小惊喜」会登记一个机会。推进时间后查看少女是否赴约及实际结果。两个页面可以互相导入手动存档。规划使用离线测试模型。

「神权设置」中的扩展权能默认关闭。可在试验区授予「独立试验授权 · 少女知识」，再打开设置并点击「受保护试验项 · 少女知识 +1」。关闭设置后再次点击，知识值会保持原值。开关随手动存档保存。

[P5 产品设计（V0.6）](docs/design/v0.6/00_P5_神权与许愿.md) · [验收与复现](docs/architecture/p5-test-report.md) · [定向源码研究](docs/research/p5-source-study.md)

## 从这里开始

- [P4 试玩、架构、参数、故障回归和 Flash 实测](docs/architecture/p4.md)
- [P4 正式设计 V0.5](docs/design/v0.5/00_P4_模型交互记忆与日记.md)
- [P3 动态故事系统设计与验收（V0.4）](docs/design/v0.4/00_P3_动态故事系统设计与验收.md)
- [P3 转移与恢复约束](docs/design/v0.3/01_P3_转移与恢复约束.md)
- [P3 因果、认知与故事筛选](docs/design/v0.3/02_P3_因果认知与故事筛选.md)
- [P4 前置研究：角色表达、记忆与真实模型对照](docs/research/p4-expression-memory.md)（含原始数据与离线重放，不是正式游戏功能）
- [P2 增量设计与验收（V0.3）](docs/design/v0.3/00_P2_虚拟生命模拟增量设计.md)
- [完整设计基线（V0.2）](docs/design/v0.2/00_版本索引与变更记录.md)
- [工程开发规范（AGENTS.md）](AGENTS.md)
- [待定事项与下一阶段](docs/design/v0.2/07_待定问题与下一阶段.md)

## 打开调试台

打开 `dist/debug/index.html`，或下载 `shoujo-debug-html` 后解压并打开 `index.html`。点击「进入 P4 交流与日记试验场」，启用离线示例即可聊天和按虚拟日期读日记。首页仍可试玩 P3 借作业、书店与停课支线，底部保留 P2、P0/P1 和 P5 入口。原路径 `dist/index.html?mode=p1`、`?mode=p2`、`?mode=p3`、`?mode=p4` 继续使用各阶段原有缓存和存档。

开发机使用 Node.js 24：运行 `npm ci`、`npm run check`，即可跑全阶段回归、七天生活与三个月加速，并生成 HTML 与可分析日志。详见 [P3 架构与参数](docs/architecture/p3.md)、[P3 实测报告](docs/architecture/p3-test-report.md)和 [P2 架构](docs/architecture/p2.md)。

## 基本原则

- 世界模拟与模型服务、表现层分离；不依赖模型也能推进客观世界。
- 模型负责语义理解、角色表达，以及可配置的日结整理和事件建议；程序验证并维护事实。
- 两套表现层共用模拟世界，最终打包为可离线直开的单 HTML。
- 优先可维护性、可复现性、测试和存档兼容；不为未确定的玩法提前构造复杂框架。
- 三个月是初版测试窗口，而非引擎的固定寿命。

## 协作约定

Chat 与项目所有者负责设计，Codex 实现与必要测试，使用 `codex/` 分支向 `main` 开 PR（禁止直推）；Dot 独立试玩、审查与合并。以仓库中的明确决策、版本记录和测试结果为准；不要把待定建议当成已定需求。

