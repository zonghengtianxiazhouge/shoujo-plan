# G0 桌面迁移 · 验收记录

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

高 DPI 复现：`node desktop/verify/dpi.mjs --exe "desktop/release/win-unpacked/少女计划.exe" --out desktop/verify-output/dpi` 可分别在隔离进程模拟 100/125/150/200% 缩放；`--native` 仅测本机当下显示器缩放，从不改 Windows 设置。报告区分实际窗口和应用强制缩放，不把软件驱动或虚拟显示器当玩家的高 DPI 独显机器。日常 PR 跑原生短测；足量配对比较与 15 分钟 120× 耐久用手动工作流的 full，或前述的同机命令复现。本次已启动的独立 full 运行见上方 954b680e 的工作流，不能以其后短测冒充。
