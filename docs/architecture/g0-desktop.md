# G0 · Windows 桌面客户端

G0 把**现有正式游戏**迁到桌面，不重写模拟引擎。Web 开发入口、双击 HTML、类型检查和游戏测试仍保留。同一份世界、角色、权限、事件、模型任务及存档格式；没有把研究支线并进正式默认方案。

## 构建和使用

源码需要 Node.js 24、npm、Git LFS。Windows x64：PowerShell 进入仓库，运行 `./desktop/build-win.ps1`。日常开发：根目录 `npm ci`，`npm --prefix desktop ci`，还原运行时 LFS 后 `npm run desktop:dev`。某些 npm 配置不会自动下载 Electron 的开发二进制；首次运行会按官方流程下载；已有 exe 的玩家不需要 Node 或网络。发布打包只取锁定的运行时和工具。

- Windows x64 只交付 ZIP：将 `Shoujo-Unpacked-版本-x64.zip` 完整解压，双击 **少女计划.exe**。无需安装程序或自解压外壳，详见[Windows 发行说明](../../desktop/WINDOWS-DISTRIBUTIONS.md)。
- 研发包未签名，不要关闭系统防护。Actions 附 SHA256 清单；没有更新服务，不自动安装软件。
- 导入旧进度：在原版「设置 → 存档」手动导出 JSON，再在桌面版手动读取。不会查找 Chrome/Edge 的用户目录，不会自动导入旧正式存档。窗口关闭后没有后台模拟；重新打开由原有运行缓存、虚拟时钟和离线补算机制处理。

## 边界和复用

- `src/life3d/entry.ts` 是 Web 及桌面共同的正式入口。外观、文字模式、场景内交流、模型预设及倍率行为仍来自原游戏。`tools/player-theme.mjs` 共用样式，不克隆一套菜单。仅窗口、主进程文件对话框和网络传输受桌面适配。
- `desktop/stage.mjs` 将本地游戏拆成 html、css、js，单独打包 JS 与界面进 ASAR；`game-assets/` 是已登记、分文件、按需读的数据。21 个正式 GLB（4 人与 17 场景）及地点/动作 JSON 不嵌入 HTML。Three 许可随包附上。构建拒绝 LFS 指针与损坏 GLB。游戏外的立绘/音乐/数据剧情等放在[扩展资源目录](../../assets/game-content/README.md)；没有额外实现演出或 Live2D。
- `shoujo://game/index.html` 作为固定受信 origin，资源按清单验证。无 Web 服务器、无远程页面、无任意路径/通用网络/执行命令 IPC。渲染器开启 sandbox 与 contextIsolation，禁用 Node、webview 及弹出导航。应用菜单及系统按钮控制窗口、最大化、全屏及退出。Chromium/Windows 负责 DPI，正式构建不强制缩放。
- Web 继续使用原有 fetch 或 localhost relay。桌面仅能发已确认的模型服务列表与协议请求，含 Chat/Responses/Anthropic。未勾选「记住本机模型设置」时，密钥只在本次连接使用，不写入日志、存档或配置。普通游戏保持离线可玩，不强制接模型。开发验证的协议模拟服务 **不是** 真实付费模型质量试验。
- 运行记录与手动存档不同。正常关闭等待运行记录写入，失败有明确提示；崩溃恢复只从最后成功运行记录返回，不创建或自动载入正式档。存档数据仍交给原有引擎校验，原资源、时钟和确定性随机源没有换实现。

## 版本与许可

2026-12-04 查询 Electron [官方维护分支](https://releases.electronjs.org/)和 npm，选择稳定 `45.6.1`（非 nightly）；electron-builder `26.18.0` 固定至专用锁文件。两者各自采用 MIT；Chromium、Node 和随包其他依赖保留原始声明，项目美术授权不变。参见官方 [安全建议](https://www.electronjs.org/docs/latest/tutorial/security)、[协议 API](https://www.electronjs.org/docs/latest/api/protocol)、[Windows NSIS 打包](https://www.electron.build/nsis/)。Electron 需定期追踪支持周期并发布新二进制，仅升级 npm 文件不会更新玩家机器。

## 验收与性能

发布验收以打包的 Windows EXE 为准，不以 Node 测试、开发模式或估算帧率代替。Windows CI 保留解压即玩 ZIP、哈希与实测报告，普通启动和功能验收均使用实际 ZIP 解压后的程序，具体可用范围以当次报告为准。历史实测详见 [对照报告、方法与已知限制](../research/g0-desktop-validation.md)。


2026-12-24 项目所有者确认：云端功能验收和真实显卡验收分开。托管 Windows 检查打包、资源一致性、启动、文字玩法、存档与离线恢复、凭证隔离及异常回退。软件渲染耗时不作为玩家性能判据。真实显卡单独检查同版 EXE 和 HTML 的首帧、画质、帧间隔、操作、缩放和长时运行。发布评审需同时查看两份证据，不能用 CI 成功替代硬件实测。见[运行方法和报告判读](../../desktop/verify/README.md)。

2026-12-25，按项目所有者的场景统一要求，桌面清单与直开包共用[城镇资源白名单](../../tools/life3d/game-assets.mjs)。真实显卡配对固定为最新青庭町、高清、60 帧上限，另验切档和跨模式位置。高刷与解除同步只作[单项性能诊断](../../desktop/verify/README.md#三档画质与高刷诊断)，不替代标准验收。

### Windows 本机模型设置

在「设置 → 模型」里，「交流与日记」与「神谕解析」可以各自勾选「记住本机模型设置」。显式验证成功后，Windows Electron 主进程用 [safeStorage 异步接口](https://www.electronjs.org/docs/latest/api/safe-storage) 和当前用户的 DPAPI 加密保存；浏览器和其他平台不提供此功能，不降级为未加密存储。密钥不进入存档、运行缓存或诊断。DPAPI 主要防止其他用户或复制密文到其他机器后的读取，并不隔离以同一 Windows 用户身份运行的恶意软件。

读档或重启仅还原服务预设、地址、协议、模型和各任务思考等级等设置；密钥输入框保持空白。点击「验证并重新连接」才发请求，仍受每次程序运行的原生服务授权约束。桌面页面以一组加密设置的引用发出请求，主进程只在匹配本组、任务、地址（含路径）、协议和模型时使用其中的密钥。首次保存成功后，当前连接立刻切换到本机凭证，不重复验证。更改配置不会自动沿用旧密钥，也不会自动覆盖之前记住的设置；若要替换，需修改完成后再次勾选「记住本机模型设置」。点「忘记本机设置」删除所选组并断开该组，另一组不受影响。
