# 第一版 3D 游戏实测 · 2026-12-03

这组录像和回归记录对应 48 个基础动作的首版。两分钟动作上线后的[原速实机、覆盖和性能](longform.md)单独记录。

先看[正式游戏录像](game.mp4)（2 分钟），再看[动作检片录像](studio.mp4)（71 秒）。都是实时网页录制，1600 × 900、30 fps。Git LFS 克隆时若跳过了视频，执行 `git lfs pull --include="docs/assets/life3d/*.mp4"`。

![开局，澪在窗边准备课程](game/01-prepare.jpg)

## 在正式游戏里看什么

录像选取了真实模拟器生成的手动存档，片段间有跳切。[准确时间](game-chapters.json) · [正式游戏截图](game/) · [逐场景检查](scenes.md)

| 从哪里看 | 录到了什么 |
| --- | --- |
| 0:00 | 周日 18:00 写字，手部镜头，暂停切回文字，同一局恢复；玩家发消息，推进一小时后看到离线回复。 |
| 0:18 | 浴室门外、铺床、速写、切菜、煮饭。 |
| 0:39 | 30× 晚饭结束、起身、躺下、入睡；次日清晨起床喝水。 |
| 1:00 | 120× 离开公寓、步行、经过校门、到教室；上课、选购食材、付款、窗雨。 |
| 1:27 | 阳台活动被打断，澪自己改为阅读。之后是图书馆、食堂、与诗织交换笔记、跟千夏谈心。 |

交流与行动打断是两次不同的实测。玩家消息不保证立即打断行动。两次赴约是第六天用程序已有权限提供机会后的两个独立分支。场景和镜头都没有回写模拟事实。

## 连续运行、读档和覆盖

- [连续一夜的逐段轨迹](overnight.json)：新局不读档，正式网页以 120× 从周日 18:00 跑到周一 13:37 之后。逐次对照同种子的独立模拟器，48 次画面变化，21 种行动，行动 ID、序号及到达后的地点一致，隐私镜头不显示人物。
- [试玩包检验记录](play.json)：从 ZIP 解出的独立服务启动，阻止所有非本机请求，通过。1× / 30× / 120×、暂停、切换、手部镜头、原手动档、跨日、离线 865 分钟后的教室、玩家交流及两次赴约通过。暂停切换前后下载的存档完全相同。桌面与 [390 × 844 窄屏](game/mobile.jpg)均检查过。
- 正式轨迹合计触发 27 种主行动。其余按 [覆盖表](coverage.md)检查：61 个注册 ID，265 条行动、地点及路段组合。在独立渲染检查中按场景、机位、动作去重，[203 组合](variants.json)各在 12%、42%、71% 处实际绘制，609 帧通过角色可见性、道具、时间、位置、缓存和网页报错检查。该测试不改游戏，也不把组合预览当作实际发生的事件。
- 所有 48 个动作在网页逐个播放，核对切换后的道具。关节、裙摆、握笔和持书按更密集的采样另外检查，见[角色绑定](../mio-life/rig.md)、[逐动作误差](../mio-life/motions.md)、[四处住宅的被面接触](../town-v3/export.md)和[检片时间表](studio-chapters.json)。

## 项目全量回归

Windows，Node 24.19.0。原项目浏览器回归用 Playwright Chromium，3D 在 Edge 上实测。按项目 CI 入口执行：

| 命令 | 结果 |
| --- | --- |
| `npm run check` | 通过：类型、205 项测试、模拟、构建、角色评估。包括旧存档迁移、同输入重放和离线结算。 |
| `node tools/p5-joint.mjs`、`npm run simulate:town`、`npm run simulate:p1` | 均通过。 |
| `npm run replay:p0` | 初次失败：P0 原始答复检出成 CRLF；恢复原字节后，P1 的报告路径仍为反斜杠。[独立修复](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/31)后复测通过：P0 25 份原始答复，P1 23 份答复、6 条路线精确重放，0 次联网。 |
| `npm run test:browser`、`npm run test:p0-browser`、`npm run test:p1-browser` | 均通过。涵盖单文件离线、旧版入口、交流、导入导出、档案和回到历史分支。 |

## 复现 3D 验收

先执行 `npm ci`、`npm run pack:3d`。可设置 `BROWSER_EXECUTABLE` 指向 Edge，否则使用项目安装的 Chromium。测试新开本机端口和隔离浏览器档，不接触玩家缓存。

```
npm run test:3d
node tools/life3d/render-matrix.mjs
node tools/life3d/overnight.mjs
node tools/life3d/performance.mjs
node tools/life3d/portraits.mjs library/desk/18 river/walkway/18
node tools/life3d/record.mjs game
node tools/life3d/record.mjs studio
```

连续运行需要约十分钟。录像需 FFmpeg，可设置 `FFMPEG` 为其完整路径。设置 `TEST_PACK` 为解压后的游戏目录再执行 `npm run test:3d`，可复测分发版。产物在 `dist/life-evidence`。[性能原始数据和统计方法](performance.md)

## 仍需留意

- 分工核对用交谈和笔记示意；陈列多本新书只做单本摆放。游戏提示并在覆盖表中列为回退。
- 同伴是占位人物，跟随真实名单和互动对象，只有简化的头部和身体姿态。没有合适站位的人只在同场名单显示。
- 衣物、发丝采用针对动作烘焙的修正；不是自由姿态下的实时碰撞。起卧时切换盖被状态。睡姿发丝最多压入枕面约 8.6 mm。
- 浏览器会忽略原游戏内容安全策略中 `http://[::1]:*` 这一项；试玩包使用 IPv4 本机地址。实测中其余网页脚本和着色器错误均会使测试失败。

独立试玩、审查和合并由 Dot 负责。
