# 少女计划 · Project Shoujo

非商业、全年龄向的 AI 陪伴与虚拟生命模拟沙箱。在一座持续运转的虚构小镇里，观察和陪伴高中生朝仓澪。你可以和她说话，也可以逐步发现能影响世界的权能；游戏不会替你指定身份或使命。

## 打开游戏

双击 `dist/index.html`，或下载 Actions 的 `shoujo-player-html` 后打开 `index.html`。星期日傍晚，朝仓澪在公寓准备第二天的课。千夏、莉奈和诗织也在镇上按自己的安排生活。

**想看见澪的日常？** 解压完整的 3D 试玩包，双击 `打开3D.html` 即可断网玩。原有本机进度和检片室仍用 `启动3D.cmd`（需要 Node.js 24）；两个入口之间用手动存档互通。从源码运行先执行 `git lfs pull`、`npm ci`、`npm run build:3d`。[镜头、存档和动作检片室](docs/architecture/life3d.md)

- 离线日记按角色当天的已知经历撰写，不会联系模型服务。详见 [离线日记](docs/architecture/round2-offline-diary.md)。
- 在「观察」页和澪说话，输入框左侧可展开交流记录，文字和 3D 共用草稿与历史；开启全知视角后可在观察里查看人物。小镇、日记与档案跟同一局世界更新。「小镇」显示地点、简短用途和澪的行走位置。想加速，在右上角选 6×、12×、24×、30×、60× 或输入最高 120× 的自定义倍率；也可在「设置 → 常规」推进一小时或一天。
- 「权能」随实际权限开放降雨和赠予；可用后也能用自己的话发出「神谕」。登记了机会不代表澪一定会接受。设置、暂停和读档不用等引导。
- 默认可断网玩。联网时在「设置 → 模型」中为交流、日记和神谕配置提供商与模型。浏览器阻拦跨域时，使用[本机转发](docs/architecture/p6-town.md#联网交流与许愿)。
- GOOD END 后仍能继续。BAD END 会停在当时并留下人生档案；用「设置 → 存档」读回手动档。「档案」里的只读人生档案可以另行下载。

四条初始危机现在有各自的阶段和实际解决路线。人物也会根据自己的偏好、生活开支与亲身经历，形成新的近期目标；持续做同类事情会慢慢留下习惯和兴趣变化。普通观察仍从行动与交流理解她们，在「设置 → 常规」打开「全知视角」后，可在观察中展开人物状态，也能在档案回看已记录的变化；引擎评分只在显式开发模式中显示。

「档案」可按日期回看重要经历、对话、日记、干预和结局。手动读档会另开人生分支，之前走过的日子保留为只读记录；只读档案的导入不会切换游戏进度。普通导出保留公开记录，全知导出另含已记录的状态与数值变化。较长或较早的分支请下载保存。[本轮三项 P1 交付与实测](docs/architecture/p1-integration-report.md) · [目标与人格演化](docs/architecture/p1-personal-goals.md)

设置按常规、模型、外观、存档、高级分栏。支持浅色／深色／跟随系统、大字、减少动效和本地背景图。切页保留草稿和阅读位置，不影响世界时钟。[纯文本前端与验收](docs/architecture/text-frontend.md) · [界面参考研究](docs/research/frontend-fabric-study.md)

在正文左右滑动可以翻页，导航里的玻璃胶囊会跟着手指移动。观察页以澪和当下场景为主，不额外列实时同场名单。[玻璃导航与横向换页](docs/architecture/ui-glass-motion.md) · [第二轮整体验收](docs/research/round2-integrated-acceptance.md)

[正式小镇使用与参数](docs/architecture/p6-town.md) · [四人档案](docs/characters/town-cast.md) · [三个月实验](docs/architecture/p6-test-report.md)

2026-12-02 的三项 P0 补齐：离线按日结算模型、可分支的日常故事提案、独立的信任与依赖。已有模型连接的运行缓存重新打开后，会在待处理的日结提供「连接模型」和「改用纯程序继续」。[完整交付与实验报告](docs/architecture/p0-integration-report.md) · [原始模型记录与复现](research/p0/README.md)

旧澪校园档（`asakura-campus.v1`、`asakura-divine.v1`）从 `dist/index.html?mode=mio-campus` 打开；旧观察档从 `?mode=campus` 打开。不会把试验硬币自动换算成正式档人民币。

## P5 独立调试入口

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
- 玩家入口是可离线直开的单文件文字游戏。
- 优先可维护性、可复现性、测试和存档兼容；不为未确定的玩法提前构造复杂框架。
- 三个月是初版测试窗口，而非引擎的固定寿命。

## 协作约定

Chat 与项目所有者负责设计，Codex 实现与必要测试，使用 `codex/` 分支向 `main` 开 PR（禁止直推）；Dot 独立试玩、审查与合并。以仓库中的明确决策、版本记录和测试结果为准；不要把待定建议当成已定需求。

