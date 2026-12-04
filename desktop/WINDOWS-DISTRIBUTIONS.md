# Windows x64 桌面发行文件

在安装 Node.js 和 Git LFS 的 Windows 上，从工作区根目录运行 `powershell -File desktop/build-win.ps1`。依赖和游戏资源准备好以后，也可用 `npm run desktop:win` 重建。产物写入 `desktop/release/`。以 0.1.0 为例：

- **Shoujo-Unpacked-0.1.0-x64.zip**：推荐免安装入口。先完整解压到本机普通目录，例如下载目录下新建的 `Shoujo` 文件夹，再打开里面的 **少女计划.exe**。不要在压缩包预览中直接运行，也不要只移动 exe；DLL、`locales`、`resources` 和完整游戏资产需要一起保留。它直接启动 Electron，不再运行第二次临时解包。
- **Shoujo-Setup-0.1.0-x64.exe**：为当前 Windows 用户安装，可以正常卸载。
- **Shoujo-Portable-0.1.0-x64.exe**：旧式单文件免安装入口。它用 NSIS 在系统临时目录展开程序，然后启动游戏。每次启动使用各自的临时目录，避免重复启动共享一份临时游戏文件。它不是目录版的必要启动器。

三种入口运行同一套游戏和资源；“免安装”不代表把进程缓存放进程序目录。正常运行缓存仍写到该 Windows 用户的应用数据目录。手动存档由玩家选择保存位置。不要为运行未签名程序关闭系统防护；如果打开失败，优先保留当时显示的安全提示或错误。
