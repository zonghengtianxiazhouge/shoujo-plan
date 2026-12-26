# Windows x64：解压即玩

Windows 当前只分发 **Shoujo-Unpacked-版本-x64.zip**，不再构建安装程序或自解压单文件。

1. 在资源管理器右键 ZIP，选择「全部解压」。
2. 打开解压出来的目录，双击 **少女计划.exe**。请保留同目录的 DLL、`locales` 和 `resources`；不要从压缩包预览里直接运行，也不要单独复制 EXE。
3. 更新时，将新版解压到另一个目录再启动。运行记录仍在该 Windows 用户的应用数据目录，不随游戏目录移动；手动档由玩家自己选位置。

不要为了打开未签名的研发版本关闭系统防护。构建说明：在装好 Node.js 24 与 Git LFS 的 Windows 上，从仓库根目录运行 `powershell -File desktop/build-win.ps1`，或在依赖和资产就绪后运行 `npm run desktop:win`。ZIP 位于 `desktop/release/`，CI 附 `SHA256.txt`。

## 开发机的固定输出

- 在仓库根目录运行 `node desktop/storage.mjs` 只读查看各检出文件大小（十进制 GB，不跟随链接，不等于可释放空间）。超过 15 GB 先查临时文件。打包额外预留 1.6 GB，首次安装另预留 1.5 GB，单独准备客户端预留 0.5 GB；预计超过 20 GB 停止。此时可直接用已有 EXE 做轻量验收，不要改输出路径绕行。
- 打包在 `desktop/.scratch/` 临时生成，验证资源清单、ZIP 解压测试和独立档标题窗口后才更新 `desktop/release/win-unpacked` 与 ZIP。主检出的上版在 `desktop/release/previous`，回退检查另用隔离档。两个辅助工作区只允许其中一个持有对照包，不留上版。临时产物正常结束和异常退出均回收；强制中止或占用可能遗留文件。
- 未登记的旧包或与 `.shoujo-slots.json` 清单不符的文件不会自动接管。若有 `.space-lock`、`.retiring` 或未清理的任务目录，先核对进程、原包和任务记录，确认后再处理，禁止整目录清空。现用快捷方式不自动重定向。
- 验收脚本把临时档、导入导出样例和缺件测试副本放在各自的 `desktop/.scratch/` 子目录。报告与明确要求的图证保持原输出位置；CI 专用发行测试仍使用独立 runner 的受控环境。
