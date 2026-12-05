# G1｜在同一个 Electron 客户端离线试玩与验镜

这是一条**独立演出**入口：不会读写正式存档、发起模型请求、改变人物意愿、触发事件、推进时钟或结算世界。普通发行包未配置私有资源时，仍以原方式启动，不显示剧情菜单，不寻找或打包 SDK。

## 两种入口

仅在显式装配的私有研发版中提供：

| 路径 | 能看到的内容 |
|---|---|
| 独立剧情试玩（`--g1-story-demo`） | 直接阅读预先固定的片段，可以继续、自动、回顾、隐藏、调音量、跳过或重播同一结果。没有角色选项、导入、跳句或分支栏。 |
| 演出作者验镜（`--g1-author-preview`） | 可选择已有分支、技术验镜、从句首重建、重播，或导入经校验、且使用同批固定资源的 JSON 草稿。显示实际渲染状态与诊断，能区分 Live2D、GLB 和静态回退。 |

打开游戏后按 Alt 显示「游戏」菜单，可从同一发行目录启动独立演出进程；也可以在解压目录直接双击上述两个同名 `.cmd`。角色并不需要安装或打开 Cubism Editor。若作者提供第二个已固定片段，`--g1-story-fixture-2` 是另一入口的**研发复验旗标**，不是玩家操控角色决定的选项。

## 稿件与运行资源

作者包为 `{catalog, scenes, resourceFiles, live2dBindings?, playerScenes?}`：

- 前三项复用 G1-01 的资源与剧本格式；`resourceFiles` 的值必须是作者包目录内的相对文件名。每个实际采用的文件以真实字节数和 SHA-256 固定，拒绝 Git LFS 指针和目录跳出。两个正式样段的作者文字与沉默、过场、音乐提示保存在私有材料，不自动创作新故事。
- `playerScenes` 是 1–2 个已编译的唯一 `sceneInstanceId`。第一项用于直接试玩；第二项仅用于复验另一已确定结果。默认只有第一段。单人或双人技术验镜需清楚标注「非剧情」，不放入玩家列表。
- `live2dBindings` 由演员对应的**完整** `appearanceKey` 索引。例：`{"expressionNames":{"neutral":null,"worried":"worried"},"motions":{"small_nod":{"group":"Cues","index":1}},"position":{"x":0,"y":0,"height":2.04},"idleBlink":"blink","idleBreath":true}`。这段仅示意：`actor.expressions/motions`、所有名称、索引、模型文件和资源必须与当批真实 Model3 一丝不差；有 `idleBlink` 时必须在 `motions` 注册该动作。neutral 的 null 重设表情，不表示假动画。
- 若模型的参数默认值与绘师的站姿不同，可提供 `restParameters`，例如 `{ "ParamArmRest": 1 }`。仅在该演员第一次入镜和切换减少运动时恢复这个站姿，不覆盖已开始的动作；只允许真实 MOC 内存在且在范围内的参数。动作本身继续使用作者的 motion3 曲线。
- 每名演员只加载自己登记的 MOC、纹理、眼口与物理等依赖；对模型列出的所有附属文件包括未使用的替代表情也验哈希。校验或 WebGL 失效后仅可降级为**同一角色**的登记立绘，再失败才显示名字；不把回退算真 Live2D。现有白名单 GLB 是过渡资源，不冒称 Live2D。
- 插画/替代人物、官方测试模型、平台工程源、SDK 压缩包和 Core 不进公开仓库。显式私有开发构建使用用户已获许可的本地 SDK for Web **5-r.5** 原 ZIP 与对应展开目录，沿用仓库 `tools/presentation/cubism-r5-provision.mjs` 的官方字节校验。本说明不给予再分发许可；不要把私有包/截图传到公开 CI 或 Release。

## 构建及复验

Windows 需要仓库锁定版本的 Node/依赖、Git LFS 和本机已经许可的私有材料。用作者验收机器在仓库外准备一个**尚不存在**的证据目录：

```powershell
.\desktop\build-g1-author.ps1 -AuthorBundle D:\Story\author-bundle.json -CubismDirectory D:\SDK\CubismSdkForWeb-5-r.5 -CubismArchive D:\SDK\CubismSdkForWeb-5-r.5.zip -PrivateEvidenceDirectory D:\Review\G1-private-session
```

这会获取正式游戏已有 LFS 内容、按照锁文件构建同一 Electron 的正常游戏与私有演出，生成完整目录 ZIP，重新解压**该 ZIP**，运行其中的 Windows EXE，输出 ZIP / EXE / ASAR / 资源表哈希和实际截图。不会构建安装程序或发布。不要在这条流水线中改用 `npm run package:win`：那是**普通包**的命令，会重新暂存并有意排除作者内容。

已有依赖时可分步查错：

```sh
node desktop/stage.mjs --g1-input /private/author-bundle.json --g1-sdk /private/CubismSdkForWeb-5-r.5 --g1-archive /private/CubismSdkForWeb-5-r.5.zip
# 在 desktop 目录直接用已安装的 electron-builder（不要再 prepare）
# electron-builder --config builder.cjs --win zip --x64 --publish never
node tools/presentation/verify-packaged-author.mjs --exe /private/unpacked/少女计划.exe --game-default --out /private/check-ordinary-game
node tools/presentation/verify-packaged-author.mjs --exe /private/unpacked/少女计划.exe --out /private/check-author
node tools/presentation/verify-packaged-author.mjs --exe /private/unpacked/少女计划.exe --player primary --out /private/check-player
# 仅输入明确提供第二个已固定片段时：
node tools/presentation/verify-packaged-author.mjs --exe /private/unpacked/少女计划.exe --player alternate --out /private/check-alternate
```

纯公开夹具不需要 SDK：`node tools/presentation/stage-electron-author-preview.mjs --fixtures --out <仓库外的新目录>`。它不包含私有角色，不能作为美术或真实运行模型验收。在 Linux 云机上可用同版本真实 Electron 可执行文件和真正 `resources/app.asar` 执行同样的复验，加 `--linux-headless` 表示 Ozone + 软件 WebGL。真实 Linux Electron 不等于真实 Windows / 物理 GPU。

## 生命周期与验收边界

- 普通游戏与独立演出来自同一客户端；演出进程先分流，不安装游戏 preload、世界 API 或存档 IPC。沙盒与隔离开启，禁止 Node、外部导航、弹窗、权限、下载和外网请求；脚本数据无法提供要执行的命令或任意本地路径。
- `app.asar` 只含需要的私有运行时代码与固定着色器；独立可逐个校验的 `g1-author-assets/` 和 `game-assets/` 保持分离、按需读取。验收探针只经外部的本地开发者管道注入，不在客户端中，不启动调试网络端口。
- 切剧本、重播、跳过或关窗时释放音频和 WebGL 实例。Chromium 退出时还可能在 Node 退出回调之后写缓存，因此仅从受信主进程安排一次延迟清理：只删除该进程创建、有随机所有权标记的临时目录，不扫描其他临时目录、也不动正式资料。异常断电或系统策略阻止清理仍可能留下这个临时目录。
- 原生检查覆盖每个声明的 Live2D 角色真正可见的 WebGL 绘制、剧本逐句对照、独立分支、跳句重建、跳过后音频和 GL 全释放、重新打开、正常退出、私有临时目录移除、正常用户档未动。素材许可证、眨眼/手势的美术质量、真正 Windows 的权限及显卡、正式世界生命周期均是独立验收项，不能用这份检查代替。
- 可另行传入私有 `--cue-sheet`，捕捉已登记演员在真实台词入场前、达到作者指定姿态、回到起势的三个实际 Core 参数/透明人物帧，并分别保存相邻时刻的整窗截图。采样取真实绘制，不用参数曲线或预览图合成截图；软件 GPU 的墙钟间隔不代表硬件帧率。单独补测可加 `--cue-only`，其报告不能充当完整的双分支验收。

**静音对白。** 首部样板没有台词音频。编译器为此预演固定无配音模式：保留嘴型曲线、微笑、视线和表情，仅在实际帧提交前将标准颌部开度归零。文字速度不驱动嘴。动作为何有张嘴，仍可在原始艺术工程验证；不能把无配音样板当成带语音的口型同步。原生检查记录实际 Core 开度和直达玩家的逐句画面，不用模拟参数代替。

**私有构建与授权文件。** 单独脚本未经修改地装入 Cubism Web 5-r.5 Core，不能与游戏脚本拼接。三份原始声明随私有打包结果放在 `resources/g1-author-assets/licenses/Live2D/`，并固定摘要。完整 SDK、编辑器、官方样例、私有演员素材及生成的私有二进制均不提交到公共仓库。作者在分发前另行核对官方许可、署名、终端使用条款及各项美术许可；技术检查不等于分发授权。
