# 澪的休息、社交、购物与步态

在 Blender 动作编辑器里选择 `sort__support`，可以看到澪先举书，再用左手托住下沿。切到同组的其他动作，书仍在右手；每段开头和结尾都回到该组基础动作的起始姿态。随机顺序由播放器决定，模型里的每段都是可单独修改的动作。

## 片段索引

完整名称是“基础动作 + 两个下划线 + 后缀”。表内时长是按原速播放基础动作和表中变化各一次的合计；社交动作的站、坐两版分别计算。所有分段的中文名称、长度、道具和设施见 [motions.json](../../../assets/life3d/motions.json)。

| 基础动作 | 变化的后缀 | 合计（秒） |
| --- | --- | ---: |
| stand | fold, collar, cuff, tuck, stretch, heart | 60.875 |
| sit | settle, fold, palms, think, relax | 67.75 |
| breathe | chest, shoulders, belly, guide, release | 66.5 |
| sleep | settle, sigh, nestle, dream, stir | 72.75 |
| music | tempo, adjust, melody, chorus, piano | 62.125 |
| call | explain, listen, ponder, idea, aside | 64.5 |
| bench | sun, settle, breeze, drift, ease | 66.5 |
| window | follow, fold, track, shade, below | 66.75 |
| movie | anticipate, react, startle, suspense, moved | 62.75 |
| browse | trace, lower, high, near, pick | 63.625 |
| choose | compare, consider, shortlist, count, decide | 61.5 |
| sort | inspect, align, support, space, check | 60.875 |
| buy | receipt, wait, thanks, watch, clarify | 67.125 |
| talk、talk_sit | explain, recall, point, measure, share | 61.625 |
| listen、listen_sit | agree, incline, empathy, curious, attend | 62.75 |
| gaze、gaze_sit | study, consider, scan, follow, notice | 63 |

- **付款只递出一次手机。** 基础动作 `buy` 占 3.5 秒，之后的五段共 63.625 秒，分别是查看屏幕、等候、道谢、回头和指向柜台一侧。
- **通话有听和说。** `call__listen`、`call__ponder` 停止说话口型。持手机的手跟随耳侧，另一手独立活动；贴脸或扶耳机时也要避免把头单独转向相机。低头看书、手机或自己双手的片段有 `lookDown` 曲线，其时间是片段内的相对进度。
- **走跑保留步幅。** `walk__swing`、`walk__collar` 每段 6 秒，包括 6 个步态周期，移动距离 5.64 米；`jog__drive`、`jog__loosen` 每段 6 秒，包括 8 个周期，移动距离 10.88 米。只改摆臂、手腕和手指，落脚位置和节奏沿用基础动作。

## 原版制作与局部复查

[quiet.py](../../../tools/mio-motion/quiet.py) 的 `TAKES` 和 `PHRASES` 定义这 99 段变化。长段的两个姿态分别记录前倾、侧倾、转身、俯仰、歪头与转头，单位是度。头颈先转，胸口略晚跟上。双手单独安排起落时间；近脸的目标点相对头，持物的目标点相对道具。

只导出一段检查举书接触，可在仓库根目录运行：

```powershell
blender -b --factory-startup --disable-autoexec --python-exit-code 1 dist/rig/mio_life_rig.blend -P tools/mio-motion/build.py -- --module quiet --preview --out dist/quiet --only sort__support
$env:MODEL = 'dist/quiet'
$env:REVIEW_DIR = 'dist/quiet/review'
$env:BROWSER_EXECUTABLE = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:ZOOM = '1'
node tools/mio-motion/review.mjs sort__support
```

预览图写入 `dist/quiet/review/sort__support.jpg`。制作时在 Three.js 播放预览 GLB，从正面和斜侧面抽帧。另在 Blender 比较了 99 段的首尾和基础动作第一帧：手指、校正骨和道具全部计入，最大局部位置差小于 0.001 毫米，角差小于 0.001 度。

- 托书段 54% 处，左手掌、中指、无名指与书本下沿的垂直距离均小于 1 毫米。
- 睡眠基础段和五个变化各取 21 帧，与四间卧室共用的隆起被面做三角网格相交检查，未检出身体穿被。沿床身方向，手指离被缘最少约 10.8 毫米。
- 拢鬓发和睡觉时，个别指尖与发丝、针织衫表面仍有小范围重叠；被子按卧姿固定形状，不模拟翻身。
