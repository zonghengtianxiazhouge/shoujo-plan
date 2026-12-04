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
