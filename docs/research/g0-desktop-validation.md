# G0 桌面迁移 · 验收记录

**目前可试玩的是 [preview.2 目录 ZIP](https://github.com/zonghengtianxiazhouge/shoujo-plan/releases/tag/v0.1.0-g0-preview.2)**，不是要求玩家重试初版自解压程序。本页前半按时间保留原始失败与修复，不代表当前结论。直接查看：[资源管理器解压与实际启动](#公开目录版的原生资源管理器验收)、[同机性能和 120× 耐久](#公开目录版对照与耐久)、[正式手动存读档及模型设置](#正式手动存读档及模型设置)。首版在玩家电脑瞬退的具体原因、玩家物理显卡性能和外部付费模型并未在本次桌面验收中复现或证明。

## 已验证（本地构建）

基线 main：`7dcba8e19500e06560dc995790d44dc0d766f1c0`。Node 24；Electron 45.6.1，electron-builder 26.18.0。根项目及 desktop 均由 npm 锁文件恢复。

- 实际还原 21 份 LFS GLB：4 个角色、17 个场景，另有 motions.json 与 places.json。桌面清单合计 **23 个文件、150,454,273 字节**。打开游戏不读全部资产；场景/角色在已有游戏逻辑需要时加载。构建和运行均检查模型/资源完整性。
- `npm run typecheck` 通过；`npm run test:desktop` 中的资源、原生文件、授权和模型传输测试通过；`node --test tests/desktop-renderer.test.ts` 的 6 项回归通过。覆盖保留原协议/默认参数、取消、保留异常状态、读档与运行检查点分离。数量不代替真人试玩。
- `npm run pack:3d` 实际成功，保留单文件 HTML 对照版，Web 构建反馈 21 个完整模型。Windows x64 unpacked 目录已由 Electron 45.6.1 实际打包，不是开发环境渲染示例。
- 未将真实付费服务、用户数据或密钥纳入测试。验证本地无凭证模型协议流程的成功不代表云模型质量。

## Windows 打包实测

Windows CI 的 `shoujo-G0-windows-x64` 保存便携 EXE、NSIS 安装包与各自 SHA256，`shoujo-G0-windows-evidence` 保存真实配对结果及限制。仅生成 exe 不等于成功运行，Windows 实测状态以所选提交、工件和报告为准。本记录初版暂无可报告的 Windows FPS 或独显显存数字；不能拿 Linux 或机器估算顶替。

同机复现（关闭其他重负载，固定接电、电源和显卡策略；为基准预留约 30 分钟）：

```powershell
npm run pack:3d
node desktop/verify/windows.mjs --exe "desktop/release/win-unpacked/少女计划.exe" --html "dist/少女计划/打开3D.html" --out desktop/verify-output --mode full
```

- 对照为实际安装布局的游戏 exe 与原构建方法生成的完整直开 HTML，不比较开发服务器。启动器自解压和安装耗时需与渲染性能区分。
- 固定画布/场景/时间倍率、导入同一正式引擎测试存档，查验资源与轨迹。分别统计冷进程启动（不声称清空 OS 磁盘缓存）、首场景、平均帧率、慢帧/帧时间、进程树与 Windows 可读的 GPU 计数器。硬件或计数器不可用时报告不可测而非零。
- 验收同时包含离线、3D/文字、时间暂停/跨日、120×、运行记录与手动存档、取消、模型连接、异常资源；独立试玩仍交 Dot，研究默认不改变。长时间数据必须注明实际时长。

## 限制

未签名；面向 Windows x64，其他平台不是本轮正式交付。没有品牌证书、自动更新、Live2D 演出或迁移浏览器隐私数据。旧版 Web 与桌面持久化 origin 不同，现有存档用手动导出/导入互通。默认不引入后台服务、后台模型请求或自动正式存档。账号或云额度不是本地离线运行的条件。

## 首轮实际发行产物

[Windows 原生构建记录](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47356766727)（PR 首个提交 ee5e91b）：在 Windows 2025 runner 真实生成并上传两种 exe + SHA256，发行 ZIP 为 317,472,983 字节，SHA256 为 `83b0197686afefc0b3765b4cbdbb5a015f8c3265db9b8289ab956c49ac8cd644`。这是构建证据，不等于通过所有桌面体验和性能验收。独立 Linux 云机交叉构建便携版（NSIS 自解压外壳，内含 Windows x64 游戏）为 150,323,909 字节；Linux 本机无 Wine，不能用未完成的 NSIS 引导文件代替原生安装包。

[Linux 补充记录](g0-evidence/linux-packaging.json)：真实打包成功并逐文件复验 23 份资源；云主机阻止 Unix 单实例 socket，正常沙箱客户端未抵达画面，所以没有 Linux FPS 或截图。不借禁用沙箱制造验收结果。Windows 结果另列。

首轮 D3D11：[同机原始记录](g0-evidence/windows-first-run.json)。在同一 Windows runner，Edge 158 与打包 Electron（Chromium 156）均等候首个可观测 3D 帧 90 秒后超时，因而未获得可用帧率。移除一份真实角色资源的独立用例在打包客户端已观察到 404，文字观察仍可用。没有证据据此区分显卡路径与测量条件，更不能推断两者实际帧率或 RTX 结果。后续验证在临时隔离 profile 明确选择软件图形驱动；正常游戏不更改图形或安全配置。原生云机数据不会冒称玩家独显机数据。

## 第二轮 Windows 实机工件与独立复核

[954b680e 原生 Windows 工作流](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47359205638) 在相同的游戏资源与隔离配置下，使用指定软件图形驱动。安装包 **166,479,111 B**，便携版 **150,927,055 B**；包的 SHA256 分别是 `dc3e578e55aa2cea046998dca288502327d740fbcc02fe62c6cbd261522f2983`、`93a2bab2075004b9d2d8fc0e3f88f80fd316cc0d5092ed76345500fb72834e39`。这不是对物理独显的测试。

- 在空的一次性 Windows 账户实际以当前用户安装（未写系统级安装记录），检查 23 个登记资源、安装目录 ASAR/清单，卸载后确认注册与游戏文件消失。
- 实际运行安装版及单文件便携启动器，两张 1280×720 抓图均呈现了澪在公寓写作业的 3D 观察画面和游戏控件；不是单个模型或独立调试页面。可下载[两张未经修改的实际截图和报告](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47359205638/artifacts/15854840509)，[退出失败原始记录](g0-evidence/windows-second-distributions.json)一并保留。该轮外部窗口脚本报告退出校验失败，但未保留整数退出码，不能断言是游戏崩溃或正常退出。后续测试在发出正常退出前打开进程句柄，区分 Windows 游戏进程与便携启动器，并先落盘启动证据。
- 独立测试 `node --test tests/clock.test.ts tests/p0-offline.test.ts tests/storage.test.ts tests/desktop-renderer.test.ts` 27 项通过，包括相同输入与存档恢复后的确定性比较；不代替手动存档的原生界面测试。

高 DPI 复现：`node desktop/verify/dpi.mjs --exe "desktop/release/win-unpacked/少女计划.exe" --out desktop/verify-output/dpi` 可分别在隔离进程模拟 100/125/150/200% 缩放；`--native` 仅测本机当下显示器缩放，从不改 Windows 设置。报告区分实际窗口和应用强制缩放，不把软件驱动或虚拟显示器当玩家的高 DPI 独显机器。普通控件/说明变更跑原生短测；改动游戏宿主、3D、基准预置或帧率采集逻辑时自动执行完整配对与 15 分钟 120× 耐久，也可用手动工作流的 full 或前述同机命令复现。本次已启动的独立 full 运行见上方 954b680e 的工作流，不能以其后短测冒充。

## 第三轮：可直接试玩的 Windows 包

[安装、启动、退出与卸载实测报告](g0-evidence/windows-native-distributions-final.json) / [两张原始截图](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47362009194/artifacts/15856516181)。5 项均通过：普通用户安装、安装内容逐文件核验、安装版打开正式游戏、完整卸载测试安装、单文件便携版打开正式游戏。两个游戏进程和便携外层均为 `0x00000000` / Node 退出码 0。前一轮遗漏退出码是验收工具的缺陷，并不是已证实的游戏崩溃。测试使用隔离配置，没有更改用户的正式进度。

|发行形态|压缩前 EXE|一次原生启动到欢迎页 / 第一次真实 3D 渲染提交|SHA256|
|---|---:|---|---|
|当前用户安装版|166,479,112 B|2.04 s / 4.97 s（从已安装游戏.exe运行，**不含安装时间**）|`8310ad6e7adde42b6a602143147c3a7ba728096d1f6b4bb63b43fb3b455f9f95`|
|免安装、自解压便携版|150,927,055 B|14.00 s / 16.64 s（**含解压**）|`51465dd0bcdb396a5119358dfe1e08fd6c6adefae45e370e9f462351a5292bec`|

两者均实际显示澪在公寓预习，首帧 46 draw calls / 448,355 个三角形。上述单次计时来自虚拟 Windows + 软件绘图，不是清空系统磁盘缓存后重复测得的物理独显成绩。[下载这份双包](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47362009194/artifacts/15854592458)（ZIP SHA256 `a8503b3e9641f2cde01b124668b1acb0bcea1030a34c2fc28ae333d34e2f6504`）。与 954b680e 相比，两个发行外壳的哈希不同，但真正运行的游戏二进制、app.asar、资源清单的 SHA 均相同，已取得上一份试玩包的人不必重复下载。

[四档缩放的原始实际窗口截图与报告](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47362009194/artifacts/15855198439)：对同一打包客户端先后验证 100、125、150、200%。四档的 3D 实际绘制缓冲、窗口截图、HUD 点击及文字与场景双向切换均通过。该轮的原生菜单/存档对话框定位失败，不能连带声称其 DPI 已通过。这是进程级缩放模拟，不是物理显示器的 DPI 验收。

[保留的完整对照失败轨迹](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47359205638/artifacts/15855962356)：同一 4 vCPU/约 16 GiB 云 Windows、SwiftShader、1280×720 高清，Web 版 4 轮×1/120 倍都真实测得；桌面 4 轮均到达正式 3D，现有弹窗脚本没能把正式测试存档载入同一处，因而 **没有任何有效的两版帧率差值**。此轮 HTML 两种倍率的平均 FPS 中位均约 0.43，显示了高画质软件渲染的局限，不应转述成显卡帧率。Web 4 轮到首帧中位 7.25 秒、桌面运行目录 3.35 秒，与便携自解压时长是不同定义。

改正的方法：仅在随机隔离的测试配置，用现有引擎生成与恢复正式运行检查点；实际读回世界快照摘要、随机状态、虚拟时刻、上学场景与角色骨架一致后开始计时。真实的手动导入/导出与模型服务首次授权仍必须分别走原生界面，不能靠预置通过。

## 第四轮：同机窗口、相同世界与真实帧

[完整原始采样](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47365843483/artifacts/15859324429) / [保存在仓库的逐段实测摘要](g0-evidence/windows-native-paired.json)。同一台 Windows Server 2025、4 vCPU、16 GiB，Edge 158.0.4370.45 对打包 Electron 的 Chromium 156.0.8078.129。两边同为 SwiftShader 软件渲染、1280×720 视口、1034×518 canvas、DPR 1、高清。23 份资产字节一致；每个档位均从相同正式存档、随机源与教室场景开始。AB/BA 轮换启动顺序，4 对/档，每个样本 45 秒。16 段全部有效，8 对均通过同条件检查；实测虚拟时钟比目标速率为 94.2%～98.4%。

|形态 / 倍率|平均 FPS / 1% low|帧时 p50 / p95 / p99（ms）|CPU 占整机 / 进程树工作集|
|---|---:|---:|---:|
|HTML 1×|0.44 / 0.42|2282 / 2347 / 2362|95.36% / 1273 MiB|
|桌面 1×|0.47 / 0.44|2215 / 2244 / 2250|95.47% / 872 MiB|
|HTML 120×|0.43 / 0.42|2280 / 2352 / 2352|95.50% / 1231 MiB|
|桌面 120×|0.44 / 0.44|2224 / 2267 / 2267|95.50% / 805 MiB|

表中为各段指标的中位数；逐对计算的帧率差中位数分别只有 +0.0115 / +0.0110 FPS，不能据此声称游戏变流畅。每段只有 19～21 帧，1% low/p99 实际由最慢的极少帧决定。虚拟机无可用物理 GPU / 显存计数，不能填 0 或冒称 RTX 测试。冷进程启动至欢迎页、第一帧的四次中位数：HTML 为 **3.16 / 7.20 秒**，已解压桌面实际游戏为 **1.29 / 3.43 秒**。没有清空操作系统磁盘缓存；首帧是正式 Three.js 的实际渲染提交，而非显示器扫描。

[20 项缩放交互和截图](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47365843483/artifacts/15858815499)：100/125/150/200% 下均实际打开菜单、显示并取消原生存档框、核对 HUD 命中、文字/3D 切换、3D 绘制像素。只改变应用缩放，系统显示器本身为 96 DPI。

已发布[免安装版、安装版及哈希校验](https://github.com/zonghengtianxiazhouge/shoujo-plan/releases/tag/v0.1.0-g0-preview.1)。预发行标签来自第三轮已测提交，不更新 main，不是最终硬件性能签收。该包内的运行时与本轮实测的游戏程序、app.asar、23 份资产清单具有相同 SHA256。

### 120×连续运行与独立验证边界

[完整运行记录、截图和未通过项目](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47365843483/artifacts/15861556273) / [体积较小的存档摘要](g0-evidence/windows-native-endurance.json)。在相同打包游戏里连续运行 **900.14 秒**，虚拟时间推进 **29.9059 小时**（目标速率的 **99.67%**），采集了 337 次真实渲染提交及 38 次场景/动作状态记录，窗口保持可见且未丢失 WebGL 上下文。这是 15 分钟试运行，不是数小时硬件稳定性结论。

- 真窗口的窗口化、最大化、还原、全屏和退出全屏通过；文字与真实 3D 切换、暂停时刻不变、断网载入，以及 120× 从虚拟 12 月 6 日跨到 7 日通过。
- 刻意从**独立复制的测试目录**去掉澪的 GLB：实际 404，在正式 UI 切换文字后仍可继续；原包未改动。
- 正式设置页成功向隔离的本机测试模型服务发出一次模型列表读取和一次已授权的推理请求，均携带正确的测试凭证：错误认证、其他请求均为 0。这不是第三方真实付费模型质量实验。
- 在本轮中，原生存档框弹出和取消已证实，真实文件导入/导出的自动化，以及最后对导出文件做凭证扫描，**尚未通过**，不能由单测替代。另发现旧验收脚本让 15 分钟 120× 耐久改动了随后重启检查使用的测试档；因此旧的深相等失败不足以诊断游戏恢复失败。新验收将耐久与重启放进互不共享的临时窗口和配置，并保留旧失败证据。


## 普通双击启动：旧版复核与目录版

玩家反馈公开预览的便携 EXE 一闪而过。此前的 3D 基准使用隔离 profile、软件渲染和 CDP，不足以证明普通双击能在所有设备成功。此次另以全新 Windows 账户、中文含空格的路径、不同工作目录，用系统 Shell 的 **open** 操作启动游戏，无参数，不指定 profile、DPI、显卡或沙箱选项。只采集此测试自己启动的进程和窗口。

|实际 Windows 发行物|首个可见游戏窗口|结果|
|---|---:|---|
|公开预览 f3d2791c，单文件便携 EXE|21.786 秒|欢迎页可见 10.19 秒、退出 0|
|公开预览 f3d2791c，安装后的游戏|0.524 秒|欢迎页可见 10.10 秒、退出 0|
|修复候选 aa9c6a34，单文件便携 EXE|15.248 秒|欢迎页可见 10.16 秒、退出 0|
|修复候选 aa9c6a34，安装后的游戏|0.688 秒|欢迎页可见 10.16 秒、退出 0|
|**修复候选 aa9c6a34，完整解压 ZIP 后的游戏**|**0.874 秒**|欢迎页可见 10.06 秒、退出 0|

数值各取一次，计时从系统接受 open 请求到可见游戏窗口，不包含安装或用户解压 ZIP 的耗时，不等于 3D 首帧时间。每一项都有真实游戏 HWND 的画面与进程退出记录，两次测试不一定使用同一台物理主机。[原版两张截图](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47380262175/artifacts/15863199793)；[候选三张截图及原始日志](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47380262175/artifacts/15863829149)；[持久保存的摘要](g0-evidence/windows-ordinary-startup.json)。

目录版从[不可变原生构建](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47379753037/artifacts/15861929727)取得：ZIP 216,422,585 字节，SHA256 `16e4e1b22d1befa48325d1d8ba6c4398cff2d3bc284348ba466537b1ec7882c8`；目录包含 97 份文件，共 527,558,162 字节。已逐文件验证 23 项游戏运行资源共 150,484,191 字节，均与 manifest 中记录的大小、SHA256 相符。目录版与已安装的 `少女计划.exe` SHA 均为 `3ced484008c0b19af79a9e54065610f249b5e9071512c30e7b2d96dee2c9425e`。正常游戏没有测试专用图形参数。

修正了共享临时解包目录的竞争风险；将 Electron 的 RunAsNode fuse 关闭；主进程启动与创建窗口的关键阶段有受限诊断，若窗口初始化失败可显示诊断代码。目录版避开自解压外壳。上述是可定位的工程问题，**不能断定它们就是这位玩家那次消失的原因**。该托管测试没有浏览器下载文件的 Zone.Identifier，不能模拟实际 PC 的文件信誉、显卡驱动或用户配置。不可据此归咎安全软件或建议关闭系统保护。若新目录版也失败，只需保留出现的诊断代码或本次 startup 日志，而非上传整份用户目录、设置或存档。

### 正常退出、重启与崩溃恢复

[真实重启与离线补算报告](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47372858816/artifacts/15863371113)的独立场景中，通过窗口正常退出两次，两个退出码均为 0。用同一测试 profile 重新启动，检查点与随机种子 20261206 均一致，30× 离线配置按实际经过时间推进虚拟时间 148,456ms；没有自动读取或改写手动档。

[真实单渲染进程失败、恢复原始记录和截图](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47372858816/artifacts/15860619797)：只在可抛弃的验证账户触发一个渲染进程故障。操作系统原生弹出「游戏画面已停止」，点击「重新打开」后出现新渲染进程，主进程未变，虚拟时间、暂停状态、随机状态、在线/离线倍率恢复，未打开或改变独立手动存档。这不是同时强杀整个操作系统的测试。


## 公开目录版的原生资源管理器验收

[公开预发行 v0.1.0-g0-preview.2](https://github.com/zonghengtianxiazhouge/shoujo-plan/releases/tag/v0.1.0-g0-preview.2) 提供上文同 SHA 的目录 ZIP，而不是需要临时自解压的单文件 EXE。[微软系统原生向导及打开后游戏窗口的原图和记录](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47384806788/artifacts/15863939962)以及[持久摘要](g0-evidence/windows-explorer-extract.json)独立验证了实际解压功能，不是把 PowerShell Expand-Archive 当作 Explorer 操作。

在新 Windows 环境选取原生 Shell 的 **Extract All** 菜单项，看到「Extract Compressed (Zipped) Folders」向导；确认默认目录确由该私有 ZIP 派生，输入独立的带空格中文目标目录，读回一致后点击真实的 **Extract** 按钮。解压后的 97 个文件、527,558,162 字节、全部 23 项运行资产、EXE、app.asar、manifest 哈希全部匹配。直接使用实际产出的目录启动，不复制进另一目录、不更换图形参数：2.145 秒看到真实欢迎页；窗口保持 10.096 秒，两进程句柄退出码均为 0。没有降低操作系统安全设置。

首轮验收只确认系统菜单存在，第二轮确认向导标题但无法辨认控件；保留[第一次](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47382644311/artifacts/15865127167)和[第二次](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47383763117/artifacts/15865600941)原始记录。最终用独立进程发起原生 Shell 动作，从外部观察准确归属的窗口，才接受解压结论。玩家反馈的那次瞬退仍无本机诊断记录；测试机不是玩家设备。


## 公开目录版对照与耐久

这次不是重新构建另一个 EXE：从 preview.2 公开下载同 SHA 的 ZIP，实际解压，核查游戏二进制、ASAR 和全部资源。对照 HTML 来自本项目独立构建的正式直开网页。

[原始 16 次实际采样](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47384795801/artifacts/15866679912) / [已归档数值](g0-evidence/windows-staged-zip-paired.json)。同一 Windows 主机、同样设置与教室存档，4 组交替先后顺序，各测 1× 和 120×、每段 45 秒，8 对均可比。下面是各组中位数。启动到欢迎页 / 首个正式 3D 渲染提交：HTML **4.11s / 8.47s**；已解压桌面程序 **1.06s / 3.26s**。这是冷进程启动，不是清空系统缓存后的干净启动。没有把用户解压 ZIP 所需时间算作游戏启动时间。

|版本 / 倍率|平均 FPS / 1% low|帧时 p50 / p95 / p99 (ms)|CPU 整机 / 进程工作集|
|---|---:|---:|---:|
|HTML 1×|0.444 / 0.415|2315 / 2406 / 2406|94.0% / 1270 MiB|
|桌面 1×|0.467 / 0.439|2206 / 2261 / 2282|95.0% / 853 MiB|
|HTML 120×|0.422 / 0.419|2320 / 2389 / 2389|93.6% / 1172 MiB|
|桌面 120×|0.444 / 0.443|2203 / 2257 / 2257|95.6% / 785 MiB|

软件渲染，每段只渲染 19～21 帧；1% low/p99 不能当作可靠的尾部分布。没有可用物理显卡负载、显存占用和玩家 RTX 基准；此处差值不能外推真实显卡流畅度。120× 时采样中的实际模拟时钟比目标速率在 95.64%～98.81%（HTML）和 97.31%～97.79%（桌面）。

[同一公开 ZIP 的 120× 耐久原始数据](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47383751579/artifacts/15868786315) / [摘要](g0-evidence/windows-staged-zip-soak.json)：在独立进程与隔离配置中，连续 900.013 秒产生 414 次渲染提交、推进 29.9846 个虚拟小时（99.95% 目标倍率），无 WebGL 上下文丢失，窗口未隐藏，无外部 HTTP 请求或未捕获的渲染异常。该次工作流的首轮 HTML 准备错误导致配对步骤未运行，不能把它计为配对成功；上面另列的 16 次有效样本来自修正后、实际生成了独立 HTML 的运行。15 分钟有效，不等于数小时或物理 RTX 稳定性验收。


## 正式手动存读档及模型设置

[两轮 Windows 原始结果、系统窗口操作记录](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47390157360/artifacts/15868149497) / [持久摘要](g0-evidence/windows-staged-native-files.json)。使用与公开目录包相同的游戏 EXE、ASAR 和资源。每轮由独立的游戏进程、独立临时目录从欢迎页进入正式游戏，切到文字并暂停。没有替换原生文件选择器、直接调用存档桥或跳过正式界面。

1. **兼容档往返**：从真实 Windows「读取 JSON 文件」打开既有网页/桌面兼容格式的正式小镇测试档。程序显示已读入后，在真实「导出 JSON 文件」对话框进入独立的空目录，由系统地址面包屑核对当前目录；保留产品默认文件名。点击系统保存按钮后，直接从磁盘读回 JSON。按正式 schema 解码，完整模拟存档与输入档深比较一致，不止对比时间或种子。没有覆盖既有文件。
2. **模型设置与凭据**：真实原生目标地址授权以后，测试服务收到恰好一次认证的模型列表请求和一次认证的连接测试，错误鉴权和无关请求均为零。设置输入框已清除；合成测试密钥不在正式运行缓存、localStorage、sessionStorage，另一次通过原生「另存为」落盘并解析的手动存档也不含该字符串。使用的是同机受控 HTTP 服务，仅证明产品链路，不是外部供应商实测或角色语言质量验收。
3. **先前为什么不能算过**：[上轮记录](https://github.com/zonghengtianxiazhouge/shoujo-plan/actions/runs/47388441147/artifacts/15867129326)只证明了选中文件名输入框、读回文字及点击，没在磁盘上读回正确的目标 JSON。最后一轮保留默认文件名，只通过真正的目录导航和可独立核对的系统地址栏选择临时目录，取得两份正式导出后才验收通过。未改动已公开的程序来通过测试。

### 在玩家电脑任选的一项复核

无需提供存档、API 密钥或桌面截图。在公开 ZIP 全部解压后的目录启动游戏，于「设置 → 存档」导出至新建空目录；重新打开同一文件查看游戏显示的时间和地点。若程序本身未出现窗口，或需要对比真实显卡性能，请参阅 [Windows 发行说明](../../desktop/WINDOWS-DISTRIBUTIONS.md) 与 [桌面基准复现步骤](../../desktop/verify/README.md)。G0 不会自动上传启动日志、存档或评测数据。

### Web 原有即时刷新边界

[双版本对照及独立 Chromium 实验](g0-evidence/web-checkpoint-race.json)。现有网页导航会在收到首次发言时立即开放地图，但画面更新不代表异步 IndexedDB 已经提交。真实写事务出现争用时，在该提交前强制刷新，原 main 和 G0 都可能回到上一份已提交的进度。这是网页原有边界，不是已被桌面迁移修复的产品问题，亦未改动原有模拟或恢复逻辑。G0 的正常桌面关闭则有独立的写入完成握手及原生验收。

仓库的地图引导浏览器测试保留「立即开放」「其他档案仍锁定」全部原断言，再从真实运行缓存中读到**本次发言**后才执行测试所需的页面刷新，并验证同一存档的地图仍开放。等不到实际提交仍明确失败；不写测试状态，不用固定等待代替确认，也不通过反复重跑获取绿色。
