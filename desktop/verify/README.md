# G0 真实桌面验收

验收对象是当前 Windows ZIP 解压出的客户端。日常检查用 `node desktop/verify/windows.mjs --exe "$exe" --only functional --functional-scope interaction`，按改动替换范围。长测只用于发布或指定排查。Node 24+、项目根目录 `npm ci`、Windows 10/11 登录且未锁屏的桌面。用普通权限运行。工具只操作自行启动的进程、专用临时 profile 及临时存档，模拟凭证仅发往本机假服务；不会打开玩家的浏览器档案或使用真实 API。关闭游戏、更新程序和其他 GPU 负载，接交流电。不要在测试时切去别的窗口。

## 分开看两份报告

从全新档进入常规用例时，脚本通过真实按钮连接临时回环服务，走完五屏，主动断开后进行三轮示例。重开后必须再次看到标题、连接卡和成功探测，才能进入这次进度。回放实录则从开局就使用指定回环服务。确认框关闭前输入框仍有旧稿，合发窗口内按钮也能点击；必须等旧稿清空且按钮回到可用的「发送」，再检查首句提示并继续。凭证回显用例只在界面明确显示「等待澪有空」时推进一小时。初次连接和重开后各核对一次请求总数及本轮来话，不能把之后的自主开口算作本次测试。

- **云端 Windows**：`G0 packaged Windows` 对正式 ZIP 做零参数启动、崩溃恢复和 `--only cloud`。崩溃恢复和功能检查用 Windows 自带的 D3D11 WARP（`--graphics software`），验证真实场景出帧、暂停、窗口、24× 跨日、系统文件框、模型凭证隔离、关窗后不补算。另核对资源清单、缺件后原地重试和禁用 WebGL 后的提示与退出。CI 产物 `shoujo-G0-windows-evidence/cloud/report.json` 标记 `hardware: not-assessed`，不替代显卡实测。
- **真实显卡 Windows**：解压本次 ZIP。定位问题用 smoke，发布验收用 full，无需每次两者都跑。两种预设都保留首次进入游戏后 55 秒内可见画布完成 GPU 工作、真实鼠标切换与新帧、1280×720 / DPR 1 青庭町高清 60 帧上限采样、四档应用缩放和原生窗口检查。只接受实际 WebGL 后端，缺失、软件回退或采样条件不符都会失败。四档是应用模拟，不替代物理高 DPI 显示器。
- **看结果**：`report.json` 的 `acceptance` 区分 `smoke-only`、`failed` 和 `awaiting-human-review`。full 在客户端各测一次 1× / 120×（每段 45 秒）和单独 900 秒耐久；交付时附同包标识、主报告和 `dpi/` 下的报告、场景截图，人工对照画质与操作。只有云端或短测报告时，硬件验收仍未完成。临时诊断用下方单项参数，不能覆盖正式预设。
- **逐窗口退出**：核对 `report.json` 的 `exits` 和 `failures`。每个受跟踪窗口都要确认正常退出；强制结束、信号、异常退出码或未收到退出证据都使整组失败。故障注入要同时查预期的故障和恢复后的窗口，不能用业务检查成功代替进程退出。

```powershell
# 从仓库根目录运行，指向本次 ZIP 解压出来的实际游戏程序。以下按需选一条。
$exe = "D:\试玩\少女计划.exe"
node desktop/verify/windows.mjs --exe "$exe" --only gpu --mode smoke --out dist/g0-gpu-smoke
node desktop/verify/windows.mjs --exe "$exe" --only gpu --mode full --out dist/g0-gpu-full
```

默认使用 `desktop/release/win-unpacked/少女计划.exe`。`--exe` 也可指定当前 ZIP 完整解压后的 `少女计划.exe`，同目录必须保留 `resources/app.asar` 和 `resources/game-assets`。正式 `--only gpu` 和 `--only cloud` 不接受自定画质、帧率、尺寸或时长。

- `--only functional`：验证三维首帧、翻页重绘、暂停、24× 跨日、窗口、上下文恢复、草稿、原生存读和重启。单项可加 `--functional-scope`，范围见下方。模型页拒绝脚本点击，通过真实按钮访问本机模拟服务；核查临时密钥不进入手动档、运行记录、localStorage 或 sessionStorage。
- `--functional-scope native-files`：在普通窗口中对照原生存读前后的完整快照、毫秒时刻与时间显示。由当前程序建立分工场景，单人近景不得当作两人同框，两人确实入镜后验证「靠近看」、结算后的「观看这一幕」和手动读回不重复播放。此项不用帧率探针。
- `--functional-scope assets`：临时副本缺少澪的 GLB 时应返回 404，重试仍失败；补回原件后可在同一局重新载入，不多发验证请求。仅另一个独立进程禁用硬件和软件 WebGL。点击提示框中的退出后，该进程必须自行以 0 退出。只关页面、超时清理或强退均失败。
- `--only perf`：只测客户端。120× 是保留给独立压力样本的引擎速率，正式玩法最高 24×。`smoke` 默认 1×、120× 各 8 秒，只测工具链，不能下性能结论。`full` 每个速率 45 秒；含功能的 full 运行另用新进程做 900 秒 120× 耐久采样。`--only perf` 不含耐久或功能；用 `--pairs N` 设置客户端重复次数，`--seconds N` 设置每段秒数。
- 独立 Node 计算/证据守卫测试：`node --test desktop/test/verify*.test.mjs`。结果不等同于 GUI 验收。

## 三档画质与高刷诊断

固定视口的测试窗口只缩放显示预览，拉大或缩小窗口时保留整幅画面。比例不同时会留边。三档对比在设置视口的同一会话中截取完整画面，并核对截屏前后的尺寸，避免截屏把下一档变回窗口尺寸。系统计数器发现测试进程的窗口最小化时，该次采样不可用于对比，即使画布仍报告可见。记录的视口、DPR 和 WebGL 画布仍为请求的测试条件；实际游戏、原生交互和四档 DPI 检查使用窗口自身大小，不套测试预览。

2026-12-25 起，真实显卡预设增加 `one-town-three-qualities`。在周一 08:25 教室同一暂停档，依次选择高清、流畅、极致、高清，检查实际画布、机位、姿态、同伴、时间、快照及城镇加载次数。再在 07:36 通学途中切档，进入探索、返回、重开，核对位置和偏好；见 `quality/`。验收要求实际模型为 `town`、实际帧率档与设置一致。

要排查显卡占用，单独使用 `--only perf`，不改变正式验收或玩家进程的启动设置：

```powershell
node desktop/verify/windows.mjs --exe "$exe" --only perf --mode smoke --width 2560 --height 1440 --quality high --pacing display --seconds 22 --out dist/g0-hd-display
node desktop/verify/windows.mjs --exe "$exe" --only perf --mode smoke --width 2560 --height 1440 --quality high --pacing uncapped --seconds 22 --out dist/g0-hd-uncapped
```

`--quality low|high|ultra` 对应流畅、高清、极致。省略 `--pacing` 时使用默认上限 60 帧；`display` 通过菜单选「跟随屏幕」，`uncapped` 还为本次诊断进程指定 `--disable-frame-rate-limit --disable-gpu-vsync`。后者用于找瓶颈，不能把 GPU 完成量当成屏幕实际显示帧率。比较时同时看内部像素、最长停顿、GPU 完成率和进程 3D 引擎采样；显卡工具的整卡读数另列，不等于游戏进程占比。

## 多核、CUDA 与光追（Windows）

进镇后在测试画布的 `data-town-preparation` 读取法线计算的线程数和毫秒数（0 表示单线程）。三档画质专项还检查光追切换、探索返回时世界快照不变，以及进入探索时没有再次请求城镇和澪的 GLB。普通启动默认关闭光追，测试应从全新临时资料目录开始。

```powershell
node desktop/verify/trace.mjs --exe "desktop/release/win-unpacked/resources/TownLight.exe" --require-cuda
```

从当前包取地图地点，在独立进程中分别跑强制 CPU 和自动后端。首包单列，随后每处重复三轮，比较完整体积的每个字节。此项包含进程管道、体素化、光线首交与回读；不含 Electron 绘制或显示。无 NVIDIA 显卡时去掉 `--require-cuda` 可以验证回退，但不能作为 CUDA 成绩。

用支持 DXR 的 Windows 实机核对极致档。第一条只检查三个区域的原生光照与距离，允许读取像素。第二条通过已有客户端和隔离资料目录进入自由探索，行走并转动镜头超过 100° 再转回，检查共享页上传、显卡完成信号、间接光、开关和正常退出。显示器实际呈现的帧数仍需另测。

```powershell
node desktop/verify/rays.mjs --directory "desktop/release/win-unpacked/resources"
node desktop/verify/gpu-rays.mjs --exe "desktop/release/win-unpacked/少女计划.exe"
```

## 翻页停顿

样本由当前客户端共用的造档工具现场生成，不依赖历史档案。用 `node desktop/verify/folio-performance.mjs --hd --out dist/folio-hd` 单独测 Windows 试玩包，`--exe` 可指定另一个完整目录中的 EXE；默认 1280 × 720，`--hd` 为 1920 × 1080。比较两版时同机、同尺寸、分开运行，使用不同输出目录，关闭录屏。

工具用新进程、独立临时档案，通过系统窗口读取推进了三天的虚构青庭档，保持暂停和完整动画。从现场翻手账、日记、档案，回手账问澪；收起后再进日记，连续切到地图、权能、设置并返回。每次点击后留 565 毫秒。初次翻页指本进程第一次打开对应内页，不包括启动和读档，也不清除系统缓存。

`folio.json` 保留点击和采样时刻（毫秒）。`ui` 测相邻动画回调间隔，跨过点击的间隔计入本次。阅读页打开时场景停画，`webgl` 为 null；`count` 是点击后的实际渲染提交数，最多允许一帧在途。回到现场时 `resumeMs` 单列首次提交耗时，`webgl` 测恢复后连续提交的间隔，不把整段阅读时间算作卡顿。折叠输入框不触发停画，仍计算跨点击的提交间隔。暂停时的自动镜头本身会限帧；界面停顿看 `ui` 的最长间隔和大于 50 毫秒的次数。这些都不是显示器实测帧率，也不替代上面的长时运行测试。

## 指标怎么读

`dpi-report.json` 的 `nativeWindow.menuSearch.timing` 用同一个秒表记录连接 UIA 前后、遍历器就绪和搜索结束的毫秒数；`elapsedMs` 还包含保存证据和截标题栏的时间。若 `polls=0`，还没有遍历菜单，不能据此判定菜单缺失。仍必须在原来的 7 秒搜索预算内查到所属窗口两项菜单的有效矩形。

原生取消检查的 `dialogSearch` 记录助手启动到开始探测、看见禁用宿主、匹配所属弹窗、检查控件的时间，以及轮询次数。桥接探针成功、按钮变灰或动作已发出都不能代替原生保存和取消按钮的位置证据；还要看到游戏返回「已取消。」且保存按钮恢复可用。保留 20 秒窗口查找和 36 秒助手上限。导出后读取并比对存档另看 `report.json` 的 `native-json-roundtrip`。

`report.json` 包含运行环境、软件版本与产物摘要、逐项失败、每次原始帧间隔、场景变化以及系统样本。启动是**冷进程/新 profile**，不声称清过 Windows 文件缓存；分别记录创建进程到观察到欢迎、到进入游戏、到首次提交、到观察到首个可见画布 GPU fence 完成，包含自动点击开始的时延；不是首个显示器实际 present。这些时间不含 ZIP 解压时间。

不同开发包对照用同一正式引擎、既有回归样本的固定种子、游戏时间和教室场景；导入后在暂停态以同一画质预热，再从相同快照继续。记录 CSS 视口、DPR、实际画布像素、WebGL 后端、场景/时刻/天气/镜头/同场人数及客户端版本；速率用虚拟时间实际增加量校验。画布、画质或后端不一致时不能拿来比较。120× 及耐久会经过场景变化，不是整段强行固定画面。

分别统计正式 Three.js 渲染后的 `life-frame` 提交与对应 GPU fence 完成的观测时刻；两者都不是显示器呈现值或空 rAF。平均 FPS = 窗口内帧数 / 窗口时长；1% low = 1000 / 最慢 ceil(完整帧间隔数 × 1%) 个间隔的平均毫秒数。记录 p50/95/99、最长中间卡顿、**包括首尾无帧时间**的最大空档、隐藏或 WebGL 上下文丢失。完整间隔不足 100 个标记短样本。CPU 来自 CDP 各目标进程 CPU 时间差，总核等价值和占整机逻辑核比例分开；进程生灭单列，不伪算该进程的使用量。工作集、私有字节据已记录 PID 聚合（工作集可能跨进程重复计入共享页）；Windows WDDM 可用时采样同批进程最忙物理 3D 引擎，以及进程专用/共享 GPU 内存。采样非内核逐帧追踪，权限或驱动不支持时标为 unavailable，绝不填 0 冒充测得。

监控按已注册进程单独运行；验收程序不改电源计划、驱动或 Windows 网络。公共 HTTP/WebSocket 在游戏渲染器被阻断，本地模型探针是唯一有意的主进程联网。不存在“本机已物理断网”的证明。对正式比较，请固定显示器刷新率、电源与 GPU 切换模式并填写备注；虚拟机/远程桌面的软件渲染数据仅供功能检查。发布前在实际目标 GPU 完成一次完整采样。原始报告可能较大，每次独立输出目录。`failed` 返回退出码 1，报告保留各项实际结果。

## 图形后端与窗口

客户端显式指定 ANGLE 设置。默认 `--graphics hardware` 为 D3D11。无硬件的 Windows QA 使用 `--graphics software`（D3D11 WARP）或 GitHub 托管一次性 Windows 专用 `--graphics swiftshader`（ANGLE 的 SwiftShader 驱动，未关闭 sandbox 或启用不安全的 WebGL 回退）。软件结果不能代表真实独显。连续 3D 失败将留存场景提示、可见性、实际 canvas/WebGL 探针、资源与 meter 就绪及 GPU/驱动诊断，不假设必然是硬件问题。正常玩法、导入导出、模型发现、跨日和重开检查要求实际场景可用，不再转到其他观察方式。窗口模式用操作系统最大化/恢复该进程的真实窗口，并通过游戏的 F11/Escape 验证全屏进出；核对窗口样式与显示器矩形，不用 CSS 模拟。DPI 用例另在所属窗口的系统辅助树中核对「游戏」「窗口」菜单的位置。

查 `native-window-modes` 时，先看 `attempts`：页面按键后的观测和原生备用按键分开记，`keyPosted` 仅表示系统接受了按键消息，仍以同一游戏窗口（`ownerPid`、`hwnd`）的实际状态判定。整组复用一个 PowerShell 进程，避免在软件渲染期间反复编译 Win32 接口；每步限时 16 秒（首次含启动），其中状态轮询最多 4 秒。对比 `elapsedMs` 和 `state.pollMs` 可分辨整步和窗口轮询各自的耗时。

### 打开设置时场景还在载入

在空闲的 Windows 桌面从仓库根目录运行 `node desktop/verify/settings-on-load.mjs "desktop/release/win-unpacked/少女计划.exe"`。用独立临时档和本机测试连接，在载入暂停场景时立即进入设置。人物就绪后继续停留 7.2 秒，检查没有在面板背后提交城镇帧；返回观察必须画出同一暂停时刻的场景。完整快照只允许多出这次连接、断开的记录。这是单独的 WARP 回归检查，不替代下方重启验收。

### 独立复核实际重启

```powershell
$exe = (Resolve-Path 'desktop/release/win-unpacked/少女计划.exe').Path
node desktop/verify/windows.mjs --exe "$exe" --out desktop/verify-output/restart --only functional --functional-scope restart --mode smoke --graphics hardware
```

仅在 GitHub 托管的临时 Windows runner 上可将 `hardware` 换成 `swiftshader`。该命令不会跑性能对照或 15 分钟耐久。它用新测试档启动正式 EXE，写入已核实的 1× 暂停世界；关闭真实游戏窗口后，以 Win32 进程句柄和 Node 退出码双重核实退出。重启到标题时完整引擎快照和时间线必须不变。每次点击继续后，用引擎重放一次模型连接和一次断开，再比对完整快照，不过滤日志。随后确认设置中没有离线倍率，在 1× 运行态再次正常关闭。只观察关窗时已完成的 IndexedDB 写入事务，不用关窗前读到的表盘时间代替。等待至少 2.6 秒后重开，标题页原始进度必须与最后一次已提交的运行记录逐字相同；连接后只允许本次运行耗时内的进度。只在两次关闭及两次恢复都成功后通过。查 `report.json` 的 `checks[name=restart-isolated-profile]` 及 `runs[].profileLabel`。

`--functional-scope all`（默认）分别在新进程/独立临时档依次完成 `interaction`、`native-files`、`title-recovery`、`model`、`model-persistence`、`restart`、`endurance`、`assets`；单项失败不阻挡其他项。smoke 默认不做耐久，专跑耐久时须给 `--soak-seconds` 或选 full。功能验收用的重启档不再被 120× 的性能/耐久采样改变。

### 标题拒载和恢复

```powershell
node desktop/verify/windows.mjs --exe "$exe" --out desktop/verify-output/title-recovery --only functional --functional-scope title-recovery --graphics software
```

此项随 `--only cloud` 运行。先对照 `app.asar` 中的构建号。用现场生成的进度和手动档构造非字符串、JSON 破损、读库异常、类别不符和数据损坏五组反例。记住回环服务的首次探测单独计数。进度异常、选档、拒绝无效文件时不能探测、走时、创建替代世界或覆盖原件。选到有效手动档后，先让连接失败，再重试成功；核对时钟、导出档的分支来源与分支时刻。重开后核对原件。见 `report.json` 的 `protected-title-recovery` 和 `protected-title.png`。

隔离的首周、序幕与初遇专项可分别运行 `node desktop/verify/first-week.mjs --screenshots --out=dist/qa/week`、`node desktop/verify/prologue.mjs --out=dist/qa/prologue`、`node desktop/verify/meeting-replay.mjs --listen --compact --out=dist/qa/meeting`。每次指定独立输出目录。

### 模型连接和本机记忆

```powershell
node desktop/verify/windows.mjs --exe "$exe" --out desktop/verify-output/model-persistence --only functional --functional-scope model-persistence --mode smoke --graphics hardware
```

该用例在打包后的 Windows 客户端中使用真实 DPAPI 和隔离应用目录，两个进程复用同一目录，测试客户端冷启动、手动读档、两组配置、任务覆盖与单组忘记。全部模型流量仅发往测试创建的环回服务，不消耗真实 API 额度。


### 零参数普通启动（含“一闪就退出”）

仅在干净的 GitHub 托管 Windows runner 运行，不能在开发者或玩家账户运行。只接受从当前 ZIP 解压出的目录。例：

```powershell
node desktop/verify/ordinary-launch.mjs --folder "$expanded" --out evidence-ordinary
```

脚本将已解压文件逐一比对后放入临时中文路径，以 Windows Shell 的 open 动词、**零参数**启动。工作目录不同于程序目录，不启用 CDP，不更换图形后端，不改环境变量或答复安全提示。根报告记录源文件和启动文件的 SHA-256、来源标记是否存在（不读取或清除）、目录逐文件比对结果。`folder/launch-observation.json` 记录进程树、持续画面检查、响应和 Win32 退出码；`game.png` 只截获归属本次启动的游戏窗口。必须出现有内容的真实窗口、持续至少 10 秒、正常关闭并以 0 退出。普通启动不代表已进入 3D 或通过了玩家本机显卡、SmartScreen 和安全软件验证。
