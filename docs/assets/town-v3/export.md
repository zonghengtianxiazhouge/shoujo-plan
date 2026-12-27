# 小镇场景：看效果、改镜头、重新导出

当前[青庭町](../../research/walkable-town.md#山川连街的实景与复现)与下面的 V3 分景母本分开维护。检片和 Windows 客户端都用同一个 `town.glb`；改动旧分景不会替换现行城镇。

还原 LFS 资源和锁定依赖后，在根目录执行 `npm run inspect:scenes`，再运行 `node tools/serve-town-model.mjs`，打开终端显示的 `studio.html`。选地点和机位，拖动时间条检查人物与家具的接触。预览用朝仓澪做比例和动作参照，不改变角色在正式游戏里能去哪里。运行只需成品，不需要 Blender。

## 历史分景与四处住宅

从公寓入口看，左边是独立卫浴，右边是灶台、水槽和冰箱。生活区保留了 V2 的电脑书桌与北窗、阳台、单人床。书桌用原有的 1.6 米宽桌板，键盘、手写本和运动中的手各占一块位置。窗外是分层的住宅街区，电线、树木、屋瓦和零星灯窗都有实物距离。

![傍晚在公寓写字、千夏家的客厅、莉奈的镜前和诗织的阅读角](homes.jpg)

- **千夏家**：沙发镜头能看到一家人共用的餐桌、宽窗和卧室门；书桌旁放着运动包、跑鞋、毛巾和日历。
- **莉奈家**：矮柜上有梳妆用品，侧架收着电影杂志，书桌上放着手机架。高画质下，整理台的镜子能看到人物倒影。
- **诗织家**：卧室的五层书架旁有音响、耳机和备用毛毯。另一处阅读椅设在客餐厅西窗前，椅旁放着翻开的书和落地灯。

选「备菜」可看切菜，选「手部」看菜板上的动作；「铺床」中被面会随两手上抬，再向两侧展平。「床边」的睡眠镜头另有一层贴合卧姿的被子。「关门」只拍关闭的浴室门，不显示人物。

![切菜与整理床铺，各取两个时刻](chores.jpg)

铺床的接触检查使用四处住宅的实际被面网格，按网页的抬升公式逐帧变形。在第 38–112 帧（24 fps）分别取每只手最低的 32 个顶点，与其正下方的三角面比高。每帧每只手的最小高差在 −2.48 到 +2.36 毫米之间；负值表示压进被面。

## 只改镜头

[places.json](../../../assets/life3d/places.json) 仍提供局部锚点。修改后用 `npm run inspect:scenes` 更新检片资源。[构建清单](../../../tools/life3d/game-assets.mjs)会把每个地点的模型指向整镇。V3 工坊原有 17 份 [GLB](../../../assets/life3d/places/) 覆盖 21 个地点：住宅区和商业区使用街道，校园入口使用操场，休闲区入口使用公园。

- `position` 是人物脚下的世界坐标，单位米。Y 向上，朝向 `yaw` 绕 Y 轴旋转，单位弧度，零指向 +Z。坐姿、睡姿也从地面定位，具体偏移见[动作对齐](../mio-life/motions.md#对齐场景)。
- `camera` 是机位，`target` 是取景中心，`fov` 是垂直视角，单位度。人物沿 `path` 移动时，两点一起平移。
- `peer`、`peerYaw` 留给同桌或交谈对象；地点的 `peers` 是站位，`peerSeats` 是座位，`attendant` 是老师或店员的位置。
- `sun` 指向窗外光源；`lamps` 是局部照明坐标；`kettle` 是壶嘴蒸汽起点。移家具时，同步移动对应的动作和灯光位置。

## 从 V2 总工程重建

输入是 V2 素材包的 `shoujo_town_v2/shoujo_town_v2_master.blend`，[V2 归档 PR #28](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/28) 中的路径见下例。导出器读取母版，不覆盖母版或镜头表。只改公寓时，用 Blender 5.3：

```powershell
$master = 'assets/scenes/town-v2/shoujo_town_v2_master.blend'
blender -b --factory-startup --disable-autoexec $master --python-exit-code 1 -P tools/town-art/export.py -- room
```

重建整个镇时，先为五家商铺生成印刷图集，然后不带地点参数运行：

```powershell
python -B tools/town-art/shops.py
blender -b --factory-startup --disable-autoexec $master --python-exit-code 1 -P tools/town-art/export.py
```

图集生成需要 NumPy、Pillow 和字体，见[商铺重建说明](shops.md#资产与重建)。公寓从 `Mio_Day` 取几何，以 `Mio_Night` 标记原公寓楼的亮灯窗户，其余场景用同名 V2 数据。[导出代码](../../../tools/town-art/)按住宅、室内校园、室外、商铺分别调整原物件并添加新几何，再烘焙短距离接触阴影。网格按表面用途合批，用米制浮点位置、量化法线、线性顶点色；商铺的印刷品带 UV 和内嵌 JPEG。昼夜、雨、木纹、布纹和活动物件由网页实时绘制。

若改模型，保留材质名和活动节点名。比如 `WoodX/Y/Z` 区分木纹方向，`RainWindow` 承载窗雨，`ClockHour/ClockMinute` 的原点在表盘轴心，`BeddingCover` 是铺床时会动的被面，`SleepingDuvet` 是盖在睡者身上的被子。改动后在同一机位复看动作全程和不同天气；检查准则见[环境设计 V3](brief.md)。
