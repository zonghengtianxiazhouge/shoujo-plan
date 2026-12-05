# Windows x64：解压即玩

Windows 当前只分发 **Shoujo-Unpacked-版本-x64.zip**，不再构建安装程序或自解压单文件。

1. 在资源管理器右键 ZIP，选择「全部解压」。
2. 打开解压出来的目录，双击 **少女计划.exe**。请保留同目录的 DLL、`locales` 和 `resources`；不要从压缩包预览里直接运行，也不要单独复制 EXE。
3. 更新时，将新版解压到另一个目录再启动。运行记录仍在该 Windows 用户的应用数据目录，不随游戏目录移动；手动档由玩家自己选位置。

不要为了打开未签名的研发版本关闭系统防护。构建说明：在装好 Node.js 与 Git LFS 的 Windows 上，从仓库根目录运行 `powershell -File desktop/build-win.ps1`，或在依赖和资产就绪后运行 `npm run desktop:win`。ZIP 位于 `desktop/release/`，CI 附 `SHA256.txt`。
