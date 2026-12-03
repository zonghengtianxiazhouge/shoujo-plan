# 澪的两分钟生活片段

在游戏里把时间调回 1×，停留在「观察」。开局澪会写算式，掰着手指心算，画图、核对答案，再翻页做另一道题。切「手部」看笔尖，切「近景」看她抬眼思索。[启动方法和离线打包](../../architecture/life3d.md)

## 三段网页实录

![上午的课，右肘落在桌面，掌根托着右侧下颌](close-lesson__prop.jpg)

- [上课和沙发休息](postures.mp4)：从同一条正式游戏轨迹分段读档。**00:00 右手托右腮，00:20 左手，00:38 走神，00:56 伏案，01:23 双手后撑，01:37 伸懒腰。** 01:51 起切到检片室看走跑。[分段时间](postures-chapters.json) · [真实行动和播放位置](relaxed.json)
- [开局备课，原速连续观察](routine.mp4)：约两分二十秒，只切镜头，不跳过任何一个动作。[镜头与笔迹](routine.json)
- [同样的阅读，随机抽两组](reading.mp4)：左右都是检片室的原速实录。留意手指循行、凑近看字、抬头和翻页出现的顺序。

## 怎样轮换

游戏里的「行动」和动画库里的「动作」是两回事。例如一次真实的上课可以包含很多段听讲和记笔记。打盹期间仍在上课，不结算睡眠或更改课堂结果。

- 连续观察以 **120 个现实秒**为一轮。单轮开头至少 62 秒不重抽同一片段，后半段允许已有手势返回。走跑的步子要连续重复，上半身每 6 秒换一个意图。付钱、放好便笺、取回便笺只做一次，后续维持物品的位置。
- 一页备课或速写用四段笔迹、四段持笔思索。整页无重复；四种手势次序和作图时机可变。同一页累积笔迹，翻页时清除。题目或插画有两套，交替使用。它们是示意内容，不会生成或存储学习资料。
- 只在真实教室的听课座位抽取走神、托腮或打盹。每隔一轮有一次打盹机会：通常 16%，公开表情为疲倦时 62%。打盹只是其中一段；不会连续两轮伏桌，不用于考试、小组讨论或普通自习。沙发的五种舒展坐法不用于课桌椅。
- 抽取只使用这次行动的公开标识和画面轮次。新行动立即取代旧行动。120× 下一个活动可能只剩几秒；不会把未播的片段带到下一个地点。暂停冻结进度。读档和离线补算后按当前阶段定位；付款、存取便笺等一次性交接另读[本次动作的播放书签](../../architecture/life3d.md)，不重演已看过的交接。

## 检查动作和物理

本机服务启动后，可直达 [右手托右腮](http://127.0.0.1:4176/studio.html?clip=lesson__prop&lens=close)、[左手托左腮](http://127.0.0.1:4176/studio.html?clip=lesson__prop_left&lens=close)、[伏案](http://127.0.0.1:4176/studio.html?clip=lesson__doze)或[后撑舒腰](http://127.0.0.1:4176/studio.html?clip=sit__arch)。

打开[动作检片室](http://127.0.0.1:4176/studio.html)，点「换一组」看不同组合。想单看托腮或舒腰，切到「单个动作」，在「听讲」或「坐着休息」组里选。暂停时勾选或关闭「发丝衣摆」，可以比较同一帧。

长发分后发和左右两束，各用两节阻尼弹簧。头部转动、躯干前倾、角色加速和室外阵风共同影响发丝。前发靠近衣袖时限制向内位移，坐姿收紧后发的摆幅。四块裙片只向外张，坐下后由腿部绑定控制；开衫下摆随弯腰收拢。伏案、起卧与睡姿贴近手臂、枕被或桌面，改用专门制作的发丝、衣料动画。这里的实时物理是辅助骨骼和局部碰撞约束，衣袖、发束之间仍可能有轻微重叠。

[可编辑模型与动作表](../mio-life/motions.md) · [饮食与家务](../mio-life/daily.md) · [休闲、交谈与步态](../mio-life/quiet.md) · [沙发与身体支撑](../mio-life/lounge.md)

## 检查记录

保留 48 个基础动作，新增 248 个片段。课堂上是手肘撑桌、掌根托住同侧下颌；写题时是左手指尖轻抵下巴，右手仍握笔。[左右手与下颌的测量](../mio-life/motions.md)按澪自己的左右区分。设置 `METRICS=1` 后运行 `node tools/mio-motion/review.mjs`，如果撑住时肘离桌、掌根离同侧下颌达到 3 mm，或指尖越过脸部中线，会报错并保留出问题的帧号。正面可见头向手掌倾斜，侧面可看[右手](side-lesson__prop.jpg)与[左手](side-lesson__prop_left.jpg)的手指和肘部。

对比开启和关闭「发丝衣摆」的同一姿态，取样 782 个顶点。室外慢跑 `jog__pace` 时，后发最大偏移 12.2 cm，裙摆 2.4 cm，开衫 1.3 cm。这个差值是物理附加的位移，不是穿模深度。

正式小镇 61 个行动：60 个使用两分钟片段，洗澡只看关着的门。[行动与地点](long-coverage.md)保留两项通用回退：分工核对以交谈和记笔记表现，书店陈列用单册书示意。同场的其他人物仍用占位模型。

- [随机编排](decks.json)：40 种动作与设施组合，各试 24 个种子、连续 3 轮。按原速去重计时，2,880 轮最少都有 64 秒的不同原动画；每组有至少 61 种顺序。逐轮检查姿态、首分钟不重复、跨轮不连抽、写字与插画的页序、付款与存取次数，以及步幅与路径同步。
- [离线包实测](long-play.json) · [跨夜连续运行](long-overnight.json) · [两组抽取对照和翻页](phrases.json) · [地点与动作实绘](long-variants.json) · [实时物理取样](drape.json) · [1080p 性能](long-performance.md)。
- [左手托左腮](close-lesson__prop_left.jpg) · [下午伏案](game-lesson__doze.jpg) · [后撑](game-sit__arch.jpg) · [举臂](game-sit__stretch.jpg)。这四张取自游戏。下午的打盹仍显示「上下午的课」；沙发上的表现来自「暂时歇一会儿」。

初次离线复测遇到两条 `THREE.GLTFLoader: Couldn't load texture blob`：测试在检片室尚未完成加载时导航到游戏。建立存储来源时改为先打开同源的场景清单，不加载角色。未屏蔽此类错误，复测通过。

2026-12-03，Windows、Node.js 24。项目回归执行 `npm run check`（209 项通过）、P5 联合门禁、`simulate:town`、`simulate:p1`、`replay:p0`、`test:browser`、`test:p0-browser`、`test:p1-browser`，均退出 0。最后微调手掌、指尖和检片室直达链接后，重新检查类型、动作编排和导出的模型；在 ZIP 解压目录用 Edge 禁止外网，重录课堂、沙发及原速备课。296 段全数播放，1,518 组动作与机位实际绘制 4,554 帧。实绘检查的是可画出、角色和道具状态，不代替逐项视觉审查。

同一轮开发的 296 段版本中，阅读对照与 120× 连续过夜记录早于握姿和跑动发丝的微调；备课实录、性能测试早于同侧托腮的修改。过夜记录出现 21 种真实行动。最终包重录上课、休息及走跑，并复测所有动作、物理、镜头、道具、读档、离线补算、暂停和模式切换。单文件文字游戏由原项目浏览器回归覆盖。较早一版的[完整生活流程录像](validation.md)使用 48 段基础动作。

## 复测

在仓库执行 `npm run pack:3d`。用 Node.js 24，设置 `BROWSER_EXECUTABLE` 为浏览器路径；`TEST_PACK` 可指向从 ZIP 解压的目录，测试会阻止访问外网。以下命令产生的记录在 `dist/life-evidence`，录像还需要 `FFMPEG`。

```
node --test tests/life3d.test.ts
node tools/life3d/decks.ts
npm run test:3d
node tools/life3d/phrases.mjs
node tools/life3d/render-matrix.mjs --routines
node tools/life3d/drape.mjs
node tools/life3d/relaxed.mjs
node tools/life3d/overnight.mjs
node tools/life3d/performance.mjs
node tools/life3d/record.mjs routine
node tools/life3d/record.mjs postures
node tools/life3d/record.mjs read-1
node tools/life3d/record.mjs read-3
```
