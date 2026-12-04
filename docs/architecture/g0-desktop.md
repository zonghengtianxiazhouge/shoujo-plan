# G0 · Windows 桌面客户端

G0 把**现有正式游戏**迁到桌面，不重写模拟引擎。Web 开发入口、双击 HTML、类型检查和游戏测试仍保留。同一份世界、角色、权限、事件、模型任务及存档格式；没有把研究支线并进正式默认方案。

## 构建和使用

源码需要 Node.js 24、npm、Git LFS。Windows x64：PowerShell 进入仓库，运行 `./desktop/build-win.ps1`。日常开发：根目录 `npm ci`，`npm --prefix desktop ci`，还原运行时 LFS 后 `npm run desktop:dev`。某些 npm 配置不会自动下载 Electron 的开发二进制；首次运行会按官方流程下载；已有 exe 的玩家不需要 Node 或网络。发布打包只取锁定的运行时和工具。

- **推荐** `desktop/release/Shoujo-Unpacked-0.1.0-x64.zip`：完整解压，保留 DLL、`locales` 和 `resources`，再双击里面的 **少女计划.exe**。不需要运行自解压外壳，详见[三种发行方式](../../desktop/WINDOWS-DISTRIBUTIONS.md)。
- `desktop/release/Shoujo-Portable-0.1.0-x64.exe`：便携启动器，自解压后运行，可能比安装版首次启动慢。便携表示免安装，不表示把存档、密钥写在 exe 旁边。
- `desktop/release/Shoujo-Setup-0.1.0-x64.exe`：当前用户安装，无需管理员权限，不删除运行记录。三种入口共用游戏持久化规则及相同 appId。
- 三种发行方式都是未签名的研发版本；不要关闭系统安全保护。来自 PR 的 Actions 产物有 SHA256 清单，无更新服务，也不自动安装任何软件。
- 导入旧进度：在原版「设置 → 存档」手动导出 JSON，再在桌面版手动读取。不会查找 Chrome/Edge 的用户目录，不会自动导入旧正式存档。窗口关闭后没有后台模拟；重新打开由原有运行缓存、虚拟时钟和离线补算机制处理。

## 边界和复用

- `src/life3d/entry.ts` 是 Web 及桌面共同的正式入口。外观、文字模式、场景内交流、模型预设及倍率行为仍来自原游戏。`tools/player-theme.mjs` 共用样式，不克隆一套菜单。仅窗口、主进程文件对话框和网络传输受桌面适配。
- `desktop/stage.mjs` 将本地游戏拆成 html、css、js，单独打包 JS 与界面进 ASAR；`game-assets/` 是已登记、分文件、按需读的数据。21 个正式 GLB（4 人与 17 场景）及地点/动作 JSON 不嵌入 HTML。Three 许可随包附上。构建拒绝 LFS 指针与损坏 GLB。游戏外的立绘/音乐/数据剧情等放在[扩展资源目录](../../assets/game-content/README.md)；没有额外实现演出或 Live2D。
- `shoujo://game/index.html` 作为固定受信 origin，资源按清单验证。无 Web 服务器、无远程页面、无任意路径/通用网络/执行命令 IPC。渲染器开启 sandbox 与 contextIsolation，禁用 Node、webview 及弹出导航。应用菜单及系统按钮控制窗口、最大化、全屏及退出。Chromium/Windows 负责 DPI，正式构建不强制缩放。
- Web 继续使用原有 fetch 或 localhost relay。桌面仅能发已确认的模型服务列表与协议请求，含 Chat/Responses/Anthropic。密钥只在本次连接使用，不落日志、存档或配置。普通游戏保持离线可玩，不强制接模型。开发验证的协议模拟服务 **不是** 真实付费模型质量试验。
- 运行记录与手动存档不同。正常关闭等待运行记录写入，失败有明确提示；崩溃恢复只从最后成功运行记录返回，不创建或自动载入正式档。存档数据仍交给原有引擎校验，原资源、时钟和确定性随机源没有换实现。

## 版本与许可

2026-12-04 查询 Electron [官方维护分支](https://releases.electronjs.org/)和 npm，选择稳定 `45.6.1`（非 nightly）；electron-builder `26.18.0` 固定至专用锁文件。两者各自采用 MIT；Chromium、Node 和随包其他依赖保留原始声明，项目美术授权不变。参见官方 [安全建议](https://www.electronjs.org/docs/latest/tutorial/security)、[协议 API](https://www.electronjs.org/docs/latest/api/protocol)、[Windows NSIS 打包](https://www.electron.build/nsis/)。Electron 需定期追踪支持周期并发布新二进制，仅升级 npm 文件不会更新玩家机器。

## 验收与性能

发布验收以打包的 Windows EXE 为准，不以 Node 测试、开发模式或估算帧率代替。Windows CI 保留解压即玩 ZIP、自解压便携包、安装包、哈希与实际报告，具体可用范围以当次报告为准。当前分支不改变 main，不宣称 Windows 虚拟机等同于 RTX 5080 Laptop。详见 [对照报告、方法与已知限制](../research/g0-desktop-validation.md)。
