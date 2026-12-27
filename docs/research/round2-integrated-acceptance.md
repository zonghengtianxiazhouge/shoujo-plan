# 第二轮玩家体验 · 整体验收记录

> **历史记录** · 以下规则、包名和命令只对应当时版本。开发与验收请用[现行入口](../../README.md#设计与开发文档)。

这份记录补充 [设计决策](../design/player-experience-round2-2026-12-03.md)，不是提交已合并的声明。需对最终合并提交再次核验实际入口。

## 视觉：在原界面上做减法

- 比较第一轮的正式观察、小镇、玻璃导航，与新开场、场景交流、回顾和引导。继续使用旧界面的配色变量、字族、圆角、阅读留白和轻量底部浏览。
- 修正了偏黄绿的新开场、居中的不必要遮暗、手机导航按旧固定列排时的空洞；把场景交流记录移到输入区域附近，回顾在窄幅场景左下，不代替主画面，不盖掉地点与动作。
- Chromium 用 390px 和 1440px 真正操作文字入口，用 390px 离线 3D 双击包走完整流程；额外核 320px、横屏、深色、键盘和 Esc 回焦。真实 3D 包含 18 个原模型，没有重做或替换资产。

## 可复用验证

- `npm run typecheck`、`node --test --test-concurrency=2 "tests/*.test.ts"`、`npm run simulate:town`。
- `npm run replay:p0`：保留原文件及精确 SHA，P1 六条真实录制路线还原原本的世界和状态；封存工具只在回放入口选择历史投影和旧提示。正式生成使用新的提示与角色认知投影。
- `node tools/town-browser.mjs`、`npm run test:p0-browser`、`npm run test:p1-browser`、`node tools/player-copy-browser.mjs`。
- `npm run pack:3d` 后，`node tools/scene-conversation-browser.mjs --pack`、`node tools/life3d/observation-records-browser.mjs`。核共用草稿、真实新回复、原消息重试、120× 与暂停、读档不重播、全知属性展开/关闭清空、全屏和两种终局入口。切换表现层不改事实和存档。
- `REQUIRE_OFFLINE_DIARY=1 node tools/discovery-browser.mjs`、`node tools/return-review-browser.mjs`。新局从观察开始；首次把话交给世界后可看地图，不等回复；不说话也会按实际跨日开放；跳过不发权能。真实跨两天产生四人八页离线日记，未发网络请求。回顾显示的是成功补算后的公开经历及实际写出的日期；暂停、读档或重新聚焦不重报。
- 角色归因覆盖直施权能、睡着、远处与延迟结算。内部观测事实、玩家来话、旧日记和对话原文保留；普通对话/日记不因世界内部标签凭空知道是谁干预。没有建立信仰数值。

## 限制

本阶段没有测试真实付费模型的文风或 Windows 实机，测试协议替身与无网络程序模式不等于实调。未做到所有稀有动作在一份短自然局中都出现，也不把文案样式差异当作七条新的世界事实。更复杂的动作反应用程序真实事件决定，本次不为每次送达硬加转身、停笔或强制回应。
