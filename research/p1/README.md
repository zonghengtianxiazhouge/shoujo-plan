# P1 · 三项实现的复现实验

交付说明见 [完整报告](../../docs/architecture/p1-integration-report.md)。数据对应开发基线 `ed24c20efaa7361500a4e282b2a61f54e601ed9b` 上的 P1 实现。GitHub Actions 会在本 PR 上执行同一套检查，并提供完整构建与截图。

## 记录分工

- [长期模拟](validation/simulation.json)：5 条正式小镇路线，第 7／30／90 日检查，包含真实事实、目标、属性和队列。模拟使用明确的确定性适配器，不能当作 90 天真实模型输出。
- [模型清单](agent-run/manifest.json)：六种真实请求路径的原始请求、未经修改的子代理答复、输入／输出 SHA-256 与来源。
- [模型回放](validation/model-replay.json)：当前 6 条路线共 21 次请求，逐字匹配录制请求并核对最终世界摘要。运行回放时没有联网调用模型。
- [浏览器专项](validation/browser.json)：普通／通透可见性、四个人物、按日记录、手动读档分支、只读导入导出、桌面和手机布局。
- [完整检查](validation/check.txt)：类型检查、201 项测试、原有内核与生活／故事／互动模拟、构建与人格评估。

## 隔离模型方法

新增调用使用 `gpt-6.2-astra`、`max`、`fork_turns=none`。每次另起子代理，只发给它该次实际请求文件与原样写回答案的要求。子代理没有继承主线对话，按指令只读自己的 system／prompt。工作区由代理共享，因此这是指令层面的上下文隔离，不是操作系统沙箱。

本轮共 11 次新增调用，其中 9 次用于最终回放，2 次在源代码收口前产生，保留并标记为 superseded-source。另有 12 次沿用 P0 的真实原始答复，仅在 task、system、prompt 逐字相同、原答复摘要完全相同时复用。没有把复用或回放算成新调用。P0 原来 25 份答复保持完整。

当前 21 次回放包括理解 5 次、表达 6 次、剧情 2 次、日记 8 次。两日的 8 篇日记全部留存；其中 7 篇提出目标，6 条建议通过证据核对，1 条被单独忽略，1 篇没有提出建议。已受理的建议也要等待下一次目标选择，仍受每晚席位和本人生活条件限制。

这里没有测量真实服务商的 tokens、费用、网络延迟，也没有据此评估某个低成本模型的质量。线上供应商协议由独立的模拟传输测试覆盖。

## 复现

使用 Node.js 24：

```sh
npm ci
npm run check
node tools/p5-joint.mjs
npm run simulate:town
npm run simulate:p1
npm run replay:p0
npx --no-install playwright-core install --with-deps chromium
npm run test:browser
npm run test:p0-browser
npm run test:p1-browser
```

`replay:p0` 先核对旧 P0 全部原始文件，再运行当前 P1 的精确世界回放。P1 改变了正式危机图与人物状态，因此不要求当前世界等于旧规则的世界摘要。实际旧档迁移另由真正的 ed24c20 第八天存档测试。

`node tools/p1-prepare-recordings.mjs` 可导出当前缺失的下一批请求；它不会编造回答。默认只复用逐字相同的旧请求，`--fresh` 可禁用复用。改规则后应另行录制并更新清单与结果，保留所有已经生成的原始答复。

## 实际界面

![桌面通透人物页](validation/transparent-desktop.png)

![手机档案页](validation/archive-mobile.png)
