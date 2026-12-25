# 少女计划 · Project Shoujo

> 在一座平凡的小镇里，生活着一名叫作朝仓澪的少女。

**一款以观察、陪伴与自主生活为核心的 AI 虚拟生命模拟游戏。**

澪有自己的日程、朋友、烦恼与心愿。她会上学、做饭、读书，也会因为自己的经历而慢慢改变。即使你没有和她说话，小镇的生活也会继续。

你可以安静地观察她，偶尔和她聊聊，也可以尝试让她的生活发生一些改变。至于你是谁、你们会成为怎样的关系，以及这段故事最终会走向哪里，都留给相处的过程。

![开发实录：澪在窗边准备第二天的课程](docs/assets/life3d/game/01-prepare.jpg)

*游戏开发中的实际场景截图。*

[快速试玩](#快速试玩) · [游戏特色](#游戏特色) · [开发进度](#开发进度) · [设计与开发文档](#设计与开发文档)

## 游戏特色

- **独立生活的少女** — 人物拥有自己的意愿、日程、身体状态、情绪、兴趣与人际关系。她不会因为玩家的出现而停止自己的生活，也不一定接受每一个建议。
- **持续运转的小镇** — 学校、公寓、书店、咖啡厅、公园与街道构成一个共享时间、经济和空间的世界。人物实际行动，地点和事件彼此关联。
- **场景与文字观察** — 通过实时 3D 场景观察澪的日常，也可以切换为纯文字。两种表现方式读取同一个模拟世界。
- **交流与记忆** — 与澪交谈，逐渐积累共同的经历。回应与关系发展受到人物性格、处境和实际互动的影响。
- **日记与手账** — 澪在日记里写她的感受。翻开你的手账，按事情或日期找回那时的便签、约定和对话，还能指给她看，问问后来怎么样了。在生活档案里可以回顾过去的时间线。
- **自由的陪伴节奏** — 支持暂停、时间加速及离线生活推进。开始或继续游戏前需要连接自己的模型服务，支持云端和本机。

这里没有要求你完成的每日任务。澪的生活不是为玩家准备的一连串关卡，人物的选择也不只是对玩家指令的回应。

## 快速试玩

项目目前处于持续开发中的可玩原型阶段，尚非正式发行版本。

### Windows 桌面版（推荐）

**本分支试玩：山川连街 · 窗风。** 本地构建后，在 `desktop/release/win-unpacked/` 双击 `少女计划.exe`。新局点「开始」，先连接模型服务，再逐页读完五屏，周日 18:45，澪正坐在书桌前。第一次发话可以先读纸条、改稿再发。她喊停或沉默时，时间就会往前走。聊过两轮，她愿意听下去也能恢复自由操作，最迟第三轮结束序幕。之后点右上角信封「问问旁白」查看她的近况，点左上时钟调速，右上角软盘存读档。已有进度连接后直接续玩，先另存再试别的手动档。

**想扮演澪，选「自由探索」。** 已在 3D 生活中，点左下角地名旁的罗盘或按 G。WASD 走、Shift 跑、拖动环视。按 M 选「站前商店街 → 青庭写真馆 → 在此出发」，出门找橘猫，在长椅前停下按空格坐一会儿。想沿路走就选「只指路」。退出回到原来的生活进度。

点相机，选「流畅 / 高清 / 极致」。三档都是同一座青庭町，切档不会把人送回门口。默认「高清 · 60 帧」。高刷屏想让转镜和行走更顺，单独把帧率改为「跟随屏幕」。这两项记在本机，不写入存档。

[小镇与制作方法](docs/research/walkable-town.md) · [地图操作](docs/architecture/town-map.md) · [游戏界面](docs/architecture/page-edge.md)

**此前公开的版本（不含本分支改动）：** 在 [GitHub Release](https://github.com/zonghengtianxiazhouge/shoujo-plan/releases/tag/v0.1.0-g0-preview.2) 的附件中下载 `Shoujo-Unpacked-…-x64.zip`，选择「全部解压」，再双击解压目录里的 `少女计划.exe`。请保留同目录的资源和 DLL。后续 Windows 版本只发布 ZIP，旧版本的安装包不必下载。ZIP 包含文字与 3D，离线可玩，无需安装 Node。当前构建未签名。

要迁移旧网页的正式进度，请先在旧网页的「设置 → 存档」导出手动档，再在桌面版导入。原网页的进度缓存不会自动迁移。

### Web 开发与兼容入口

优先使用 Windows 桌面版。需要在浏览器里玩时，运行 `npm ci`、`npm run pack:3d`，双击 `dist/少女计划/打开3D.html`。也可以用 `npm run build:3d`、`npm run serve:town`，访问[本机生活观察](http://127.0.0.1:4176/life.html)。

独立文字离线版已停止构建和分发。只想看文字，在游戏内切换「文字」即可。旧版正式进度可用手动存档带过来；不同入口的自动缓存不会互相搬迁。详见 [3D 与动作检片说明](docs/architecture/life3d.md)。

### 开始前连接模型服务

在标题页点「开始」或「继续游戏」，选服务商、填 API Key 和模型 ID，点「连接并开始」或「连接并继续」。自定义服务还要核对 API 地址与格式。Ollama、LM Studio 等本机服务不要求密钥时可留空。验证通过才进入游戏，不再弹出第二次连接确认。验证失败可直接改设置重试，不会覆盖进度。

Windows 可以勾选「在这台电脑上加密记住」。下次打开不用重填密钥，点连接后才会发请求；多服务配置会先展示设置。验证和游玩可能产生费用，可在连接前查看「任务与预算」及「用量账本」。

游戏内「设置 → 模型」可以断开或更换服务，许愿规划另行连接。标题页和「设置 → 常规」都能重读七段「故事序章」。详见[初遇与旁白 v2.4b](docs/architecture/aoniwa-mind.md)。若要试同学生活，在游戏内断开交流服务，勾选「同学生活 · 四人试读」再连接，周一早晨留意千夏在教室里碰见澪时，有谁在旁边。

模型密钥不写入存档，刷新或读档后需要重新连接。真实模型调用可能产生费用；遇到浏览器跨域限制，可参考[本机转发说明](docs/architecture/p6-town.md#联网交流与许愿)。

## 开发进度

**当前可玩：** 自主生活模拟、动态事件、人物交流与记忆、日记与历史档案、手动存读档、时间控制、3D 场景与动作、小镇地图，以及多服务商模型接入。

**那道声音是谁？** 在澪有空时叫一声「澪？」。她可能想知道你看不看得见她，也可能只想安静一会儿。一起约个暗号、猜拳，帮她挑一页速写的题材。隔天再来，看看她还记得什么。[从源码试玩：初遇、重逢和一周之后](docs/architecture/voice-worldbook.md)。

**相处之后：** 和澪说好看完推理小说各猜一个人。过几天她又在读书，先别叫她，看看她会不会自己接起那半句。[阶段、私人回顾与可选的语义联想](docs/architecture/voice-chapters.md)说明了哪些事由程序核对，哪些留给她自己决定，以及怎么在离线版和模型版里对照。

**换个叫法：** 「我叫陈砚」和「以后叫我石头」可以同时算数。想试更自然的改口、回忆和委婉表达，可在[模型设置](docs/architecture/model-providers.md)的「理解」单独选择 Terra 中档。[实测与分工](docs/research/voice-boundaries-2026-12-15.md)列出了识别错了会发生什么。

**从源码试玩：** [没写完的分工表、书店里的小说和午休的座位](docs/architecture/lived-stories.md)。在观察中看见事情发生，和澪聊一聊，等她自己做出选择。旧版下载包不包含这组新内容。

**第二轮体验优化：** 本版本加入日常旁白、离线日记、场景内交流、全知视角、开场与引导、玩家身份认知及离线回顾。开始新局后可逐步发现地图与权能，也可以跳过引导提示。观察界面可展开交流记录和全知人物状态，不另列同场人物。

详细方向见[第二轮玩家体验设计](docs/design/player-experience-round2-2026-12-03.md)，实测与限制见[第二轮整体验收](docs/research/round2-integrated-acceptance.md)及 [PR #46](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/46)。付费模型的生成表现取决于所选服务；本轮验收不代表所有服务已经逐一实测。

想了解实际运行效果，可以查看[3D 游戏录像与场景实测](docs/assets/life3d/validation.md)、[日常动作演示](docs/assets/life3d/longform.md)及[小镇地图说明](docs/architecture/town-map.md)。

## 设计与开发文档

<details>
<summary>产品设计</summary>

| 文档 | 内容 |
| --- | --- |
| [完整设计基线](docs/design/v0.2/00_版本索引与变更记录.md) | 世界、人物、时间、事件与核心机制 |
| [第一轮玩家文案与信息呈现](docs/design/player-copy-and-presentation-2026-12-03.md) | 观察、交流、日记和档案的呈现原则 |
| [第二轮玩家体验设计](docs/design/player-experience-round2-2026-12-03.md) | 最新确认的文案、交互和体验方向 |
| [P2 虚拟生命模拟](docs/design/v0.3/00_P2_虚拟生命模拟增量设计.md) | 生活行为与模拟机制 |
| [P3 动态故事](docs/design/v0.4/00_P3_动态故事系统设计与验收.md) | 事件链与因果规则 |
| [P4 模型交互、记忆与日记](docs/design/v0.5/00_P4_模型交互记忆与日记.md) | 模型协议和人物认知 |
| [P5 权能机制](docs/design/v0.6/00_P5_神权与许愿.md) | 权限、干预及验证 |

历史文档中的称谓与玩法，以后续明确确认的修订为准。

</details>

<details>
<summary>架构、实验与技术说明</summary>

- [正式小镇](docs/architecture/p6-town.md) · [3D 观察](docs/architecture/life3d.md) · [地图](docs/architecture/town-map.md)
- [人物目标与成长](docs/architecture/p1-personal-goals.md) · [P1 交付与实测](docs/architecture/p1-integration-report.md)
- [前端](docs/architecture/text-frontend.md) · [玻璃导航与交互](docs/architecture/ui-glass-motion.md)
- [P0 实验与回放](docs/architecture/p0-integration-report.md) · [原始实验记录](research/p0/README.md)
- [P2 架构](docs/architecture/p2.md) · [P3 架构](docs/architecture/p3.md) · [P4 架构](docs/architecture/p4.md)
- [P5 验收](docs/architecture/p5-test-report.md) · [长期模拟报告](docs/architecture/p6-test-report.md)
- [R1 统一事件评价：试验入口与真实模型对照](research/r1/README.md)（正式小镇仍使用原规则）
- [R2 朝仓澪动态语言人格：复现与对白盲评](research/r2/README.md)（试验独立，正式表达未切换）

</details>

### 开发原则

程序维护客观世界与统一时钟，AI 负责语义理解、角色表达及受约束的叙事建议。表现层不决定世界事实；角色只能使用自己可知的信息。模拟核心不依赖特定模型、渲染器或网络服务。

优先保证人物自主性、确定性重放、存档兼容与可验证的因果关系，而不是一味堆叠功能。

### 构建与测试

建议使用 Node.js 24 和 Git LFS。Windows 的一键打包为 PowerShell `./desktop/build-win.ps1`，首次开发启动说明见[桌面客户端文档](docs/architecture/g0-desktop.md)。

模拟与浏览器回归（测试用临时页面不作发行）：

```bash
npm ci
npm run check
npm run test:browser
```

更多回归、历史回放与 3D 验收命令参见相应架构文档及 `package.json`。

<details>
<summary>开发者调试与历史入口</summary>

- [模型调试](docs/architecture/model-diagnostics.md)：在正式玩家入口查看普通交流的实际请求、原始回复与程序判定；发版可隐藏。
- 调试台：`dist/debug/index.html`，或 Actions 中的 `shoujo-debug-html`。
- 权能试验：`dist/p5/index.html`，参见 [P5 验收说明](docs/architecture/p5-test-report.md)。
- 旧阶段入口：`dist/debug/index.html?mode=p1`、`?mode=p2`、`?mode=p3`、`?mode=p4`。
- 旧校园档：本机 3D 服务的 `/life.html?mode=mio-campus`；旧观察档：`?mode=campus`。旧试验货币不会自动转换为正式世界的货币。
- 浏览器运行进度、手动存档与只读档案是不同的数据类型。手动读档会形成历史分支；只读档案导入不会覆盖当前世界。

</details>

### 协作

遵循 [AGENTS.md](AGENTS.md)。Chat 与项目所有者负责产品设计和重大决策；Codex 实现并提交独立 PR；Dot 负责协调、独立试玩、审查和合并。未确认的玩法不擅自定稿，未通过实际验证的功能不声称已经交付。

本项目为非商业、全年龄向的私人开发项目。仓库与资产的使用遵循现有授权边界；未声明对外开放的代码或美术许可。
