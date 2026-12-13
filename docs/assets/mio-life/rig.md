# 朝仓澪：在 Blender 里改动作和表情

2026-12-13，按项目所有者要求，在恢复的初版澪上调整眼神、脸颊和绑定。底稿是首次入库的 `53d6832` 对应的 V1，动作以 `70de4f1` 的 296 段为基础。要看书桌侧脸，新开一局，使用周日 18:00 公寓里的「陪伴」镜头，切到「近景」看眼睛。

打开 `assets/source/mio.blend`，选 `Mio_Rig`，在动作编辑器切换动作。姿态模式里可以改手指、裙摆、头发与身体。动作之外，选 `Mio_Face` → 物体数据 → 形态键，把想要的表情滑到 0～1；鼠标悬停在数值上按 I 就能插帧。原图、口型、贴图与骨骼已在文件内。

### 面部

![同机位的微笑、托腮和侧脸。上：恢复的原版脸；下：精修后](portrait-touch.jpg)

在 [portrait.py](../../../tools/mio-rig/portrait.py) 里调整上眼睑弧度、外眼角和虹膜尺寸；在 [pigments.py](../../../tools/mio-rig/pigments.py) 里调整瞳孔、高光和虹膜下缘的反光。图集只改两块虹膜。下半脸沿横向每侧最多内收 2.8 mm。先选出包含唇周的连通面，再让脸和头共用的边界一起收，保留鼻尖、嘴、下巴尖和侧脸前后深度。

原版表情参考：[六种情绪](rig-face.jpg) · [眨眼与说话](rig-talk.jpg)（由 Blender 求值后的实际顶点和图集绘制）

- 平静：所有情绪键为零。其余为 `Smile` 微笑、`Tired` 疲倦、`Sad` 悲伤、`Surprise` 惊讶、`Upset` 不满。
- 左、右眼睑独立：`BlinkL`、`BlinkR`。疲倦等情绪本身已压低眼睑，闭眼剩余行程为 `1 − .095×Smile − .425×Tired − .32×Sad − .19×Upset`。虹膜随视线移动，眨眼不缩放它。
- 视线：`LookLeft / LookRight / LookUp / LookDown`。左右是澪自己的方向，左蓝右金。
- 口型：`MouthA / MouthI / MouthU / MouthE / MouthO`。情绪、口型各自混合，组内权重之和不超过 1。微笑抬高嘴角，不拉宽嘴巴。

### 身体与道具

原角色高 1.51 m，沿用 V1 的骨骼朝向、骨名和层级。在 Blender 中面向 −Y，导出后面向 +Z。原 JPEG（8192²）保留在 Blender 文件内。眼周、口腔重做了局部拓扑，手指细分并增加了指甲，另用一张自制 1024² 图集着色。刘海清掉了固定不动的眉毛纹理，裙腰重用原裙褶的布色。

- 角色本体 92 根骨骼。原 74 根（基础 32、手指 30、关节中间骨 10、裙腰与开衫下缘 2）不改名，新增 18 根有权重的辅助骨。道具骨另计。每点最多四个骨骼权重。
- `lumbar`、`ribs`、`blade.L/R` 负责腰背、呼吸和肩胛；`roll.upper_arm`、`roll.forearm` 两侧分摊袖管扭转；`cuff` 沿前臂滑动，`palm` 收拢小指一侧的手掌；`tip`、`fall`、`ribbon` 分别控制两侧前发梢、后发和领结飘带。权重见 [garment.py](../../../tools/mio-rig/garment.py)。
- 在脚本中先设定一帧全新的主体姿态，再调用 `mio_pose.fingers(rig, side, pose)` 和 `mio_pose.correct(rig)`。再按 [动作生成器](../../../tools/mio-motion/build.py) 的顺序应用姿态专属修正与 `articulation.finish`，最后插键。预设为 `open, relaxed, grip, pinch, point, write, press, book`，也可传入混合权重，例如 `{"book": 0.7, "point": 0.3}`。
- `arc.*` 中间骨缓和肩、肘、腕、髋、膝弯折时的体积损失。裙前后片分别跟随双腿的活动范围；坐下时抬起裙腰、折起开衫、约束发梢向胸前和椅背的摆动。它们都已烘焙为普通骨骼关键帧。直接手改主骨后要一并调整辅助骨，或重新计算这一帧。

### 从基础绑定重建

仓库根目录运行（Blender 5.3，使用自带 NumPy）：

```sh
blender -b --factory-startup assets/characters/asakura-mio/rig-v1/character/mio_basic_rig.blend --python-exit-code 1 -P tools/mio-rig/build.py
blender -b --factory-startup dist/rig/mio_life_rig.blend --python-exit-code 1 -P tools/mio-rig/verify.py
```

`dist/rig/mio_life_rig.blend` 是动作生成器的输入，`dist/rig/report.json` 是绑定检查报告。重建依赖这份 V1 的顶点序号，不能换成重新导入的 GLB。

### 绑定实测 · 2026-12-13

在 Blender 中调用与动作生成器相同的姿态输入。身体和脸共 31,976 点、62,478 三角面，全部有归一化权重。16 个面部形态键有真实顶点位移。另在游戏渲染器中抽看正面、斜侧、托腮和六种情绪下的睁闭眼。

- 坐下、躺下、走路、小跑按 24 fps 求值，坐着、睡觉各取七帧。腿和裙面在这 198 个采样中零三角形交叉。双髋分别前屈 78°、87°、99°并屈膝 88°也通过；坐着时裙底最低 0.4197 m，座面 0.42 m。
- 写字和速写各取七帧，笔杆半径 4.30 mm。拇指、食指、中指和拇根的接触区网格边到笔轴的最近距离均值依次为 4.19、4.26、4.20、4.05 mm。看书时两手拇指在书页一侧，四指托封底；七帧十指最近点对 14 mm 厚书面的最大偏差 0.09 mm。
- 上述数值取自烘焙前的姿态，GLB 关键帧间插值和道具横截面会有细微差异。姿态修正烘焙到角色中，游戏另有[局部回弹、接触和惯性](../life3d/longform.md#检查动作和物理)，不是全身实时布料解算。原网格的衣领与发丝、袖口内侧等仍有隐藏搭接；大幅手改动作需要按镜头复查。
