# 第一批四种权能 · 实施与独立验收
设计依据：[第 48 号 PR 的设计](../design/first-four-powers-2026-12-03.md)。
## 实现
- 正式新局记录确定性的权能规则版本。四项觉醒分别源于已发生的情境或配置的世界时钟兜底，不靠按钮、旁观界面或模型。现有存档延续原阶段、原回放及原神谕入口。
- 天象在现有自然天气之上按地点覆盖，可解除；人在途中不猜地点。赐予利用现有库存、保质批次、预留和上限，不把到账算作同意或使用。通行使用配置允许的公共地点及 1/3/6 小时虚拟时限，不绕门禁、物理路径和独立活动条件。
- 神谕在发起规划和提交事务时都校验独立授权，普通交流不调用神谕。已登记契机和实际发生分开。所有操作使用 P5 同一提交、事务、时钟和历史，不从客观干预直接推断澪知道是谁。
- 当前校准：可配置地点与时长；四项分别最晚在第 1/3/5/6 次跨日兜底。这里的数值不是最终平衡。
## 验收
- 两层 TypeScript 检查通过；66 项相关单元/集成测试通过。覆盖权限、原子失败、实到账、旧档、跨日恢复、到期、路线/私宅、天气覆盖及神谕未获准零调用。120× 有真实世界更新时，可信程序已经精确解析的单笔即时赠款按当前实价/授权结算；超量仍拒绝，带时间条件的计划沿用严格重新规划。
- 旧规则种子 19、37、83：与改动前独立基线都推进 3 个虚拟日，三个完整快照的序列化字节一致。新规则复现跨日断点继续，真实阶段历史与兜底都能恢复。
- 用 18 个真实 GLB 生成 3D，全量资源按主分支 LFS SHA 核过。Chromium 分别打开真实离线文字和 WebGL 入口，同一份正常推进的新规则存档，在正式界面执行降雨/放晴/解除、赠款与物品、真实开放公园、离线神谕；导出核对余额、物品和事件期限，重读新旧档。零外部 HTTP(S) 请求；Windows 实机和付费模型未测试。
- 界面独立测试在 1200、320 像素宽下验证锁定、输入边界、选择目标、滚动及旧档入口；正式文字实际在 390 像素验收。
重跑命令（先安装锁定依赖，并准备 Git LFS 资产）：
```sh
npm run typecheck
node --test tests/town-first-powers.test.ts tests/power-passage.test.ts tests/power-weather-gifts.test.ts tests/player-discovery.test.ts tests/divine-lifecycle.test.ts tests/divine-wishes.test.ts tests/divine-world.test.ts tests/life-runtime.test.ts
npm run pack:3d
node tools/first-powers-panel-browser.mjs
node tools/first-powers-world-browser.mjs
```
