# 青庭町 · 通学路、住宅、学校和水车河湾

青庭项目组，2026-12-29 至 30 日。以主线 `7e9b53ffd` 的原镇为准，沿用通学路、住宅位置和空地轮廓。保留地块上的弯曲土径、灌木和树位，重做沿街建筑、庭院、路口和地面。街边增加三户联排和两户双拼，保留空地的穿行视野。学校、四家住宅和河湾按原有地点实测，人物、可进入的房屋和街道路线仍由城镇数据决定。

## 地块与场景版本

| 文件 | SHA-256 |
| --- | --- |
| 主线 `assets/life3d/town.glb` | `52e02843393609cc72aa77a964abaaeb70c036fe3daf1324e9751fc1e0e9eb00` |
| 主线 `assets/life3d/plan.json` | `c649c01debfd20c083ee2ff83268902f7b04b9f80c78158c8258372f41c1506c` |
| R44f 可编辑地块 | `9056e16f3529a963c5af38fef3839c1fa7366beb78e7c8d6e66bbc52e0823dc8` |
| R45c 原作者增量 | `5e25cb86d5a35dc11d79985b2d3e43cb7493114720ad098c813db767df2206be` |

R45c 是作者场景。其 V30 地表高程、城镇模型与主线不同，不能把那一版的地形或 589 区光场直接叠在主线上。只提取已核对的地块布置、几何和材质，垂直方向贴合当前游戏地面。保留主线实时日照、屋檐和灯光遮挡、天气、接触阴影及光追选项。未重算以前的光场。作者备份、来源压缩包和原始截图留在版本库外。

## 作者原稿

| 制作入口 | 运行时文件 | 分工 |
| --- | --- | --- |
| [住宅](homes/README.md) | `commute-homes.glb` | 以原宅的门口为局部原点。墙体按窗洞留空，重建窗扇、百叶、屋面、室内可见部分、花箱和附属设备，重建车棚下静止的蓝车。 |
| [联排与双拼](homes/infill.py) | `commute-infill.glb` | 三户共享侧墙，前后错落，另一侧两户使用连续屋面和各自的入口。 |
| [自然景物](nature/README.md) | `commute.glb` | 四棵自生树、草甸、林下植物、十棵行道树、花床、绣球和绿篱。 |
| [道路与庭院](roads/README.md) | `commute-roads.glb` | 以原车道路面为边线。道路、路缘、进户铺装、排水、路灯、电杆和凸面镜外壳。 |
| [邻家庭院](roads/courts.py) | `commute-courts.glb` | 车棚、附屋、围墙和外院。 |
| [入口与街具](courtyard/build.py) | `commute-cycle.glb` | 连接五户的铺装、院门、信箱、揭示板与两台自行车。 |
| [草坪](backyards.py) | `commute-gardens.glb` | 庭院树、花边及草叶，按实际石板与墙脚留空。 |
| [基础外景](block.py) | `commute-block.glb` | 从新增建筑、庭院与草木生成全档位共用的外景和实体边界。 |
| [四家室内](../interiors/README.md)、[花园](../yards/README.md) | `ultra-home.glb`、`ultra-yards.glb` 等 | 家具和窗景、居家庭院与入户铺装。 |
| [校舍](../campus/README.md)、[教室](../classroom/README.md)、[球场](../tennis/README.md) | `ultra-campus.glb`、`ultra-classroom.glb`、`ultra-tennis.glb` 等 | 校门、各翼楼、教室与阅览室、体育场地。 |
| [校园设备](kiosk/kiosk.py) | `ultra-kiosk.glb` | 三台售货机及场边饮水机，保留原灯位。 |
| [河岸植被](../woodland/README.md)、[田地](roads/grain.py)和[道口](nature/railbed.py) | `ultra-woodland.glb`、`ultra-grain.glb`、`ultra-railbed.glb` 等 | 岸坡、树群、麦田、铁路和道口。 |
| [河岸建筑](homes/district.py)、[浴场](homes/sento.py)、[停放车辆](homes/river_delivery.py) | `commute-homes.glb`、`ultra-delivery.glb` | 按原建筑门槛和车辆位置放置，原有交通照常运行。 |
| [光追索引](rays.py) | `commute-rays.bin`、`campus-rays.bin`、`mill-rays.bin` | 从运行时清单读取静态三角形、实例变换、UV 和材质索引，剔除被替换的旧物件。 |

`beds.json` 的 30 组数据依次为世界 X、Z、两个半径、绕 Y 轴的旋转角及种植方案。改变花床后同步导出地面与植株。街区外壳、27 份精细模型和 3 份光追数据通过 Git LFS 提交，贴图内嵌。[外部素材和字体来源](../../../docs/assets/life3d/commute-sources.txt)随客户端资源清单附带。作品其他部分的权利归属不变。

## 重建顺序

在工程根目录运行。美术环境和地块提取方法见上表分项说明。以下步骤会更新对应的发布资源和边界，先确认本地有核过来源的自然景物提取物。日常游戏和桌面构建直接读取仓库中的资源。

```powershell
python -B tools/town-art/commute/homes/build.py --publish
python -B tools/town-art/commute/homes/infill.py --publish
python -B tools/town-art/commute/bake.py dist/r46/nature/source assets/life3d/commute.glb
python -B tools/town-art/commute/roads/build.py
python -B tools/town-art/commute/roads/courts.py
python -B tools/town-art/commute/courtyard/build.py
python -B tools/town-art/commute/backyards.py dist/r46/nature/source assets/life3d/commute-gardens.glb
python -B tools/town-art/commute/block.py
python -B tools/town-art/commute/homes/river_delivery.py --publish
python -B tools/town-art/commute/kiosk/kiosk.py --publish
python -B tools/town-art/commute/kiosk/verify.py
python -B tools/town-art/commute/rays.py commute
python -B tools/town-art/commute/rays.py campus
python -B tools/town-art/commute/rays.py mill
```

以上为通学路与光追索引的制作步骤。按各分项说明先生成其余模型。道路、庭院和小径的铺装先于草坪生成。改变联排或院落后重新导出基础外景，五份 `*-walls.json` 供通行检查使用。最后生成受影响的光追索引。改共用道路须重建三个区，改共用住宅须重建住宅区与河湾。

桌面程序内嵌编译好的 `RayView.dxil` 和 `RayFilter.dxil`。只在改动 [HLSL](../../../desktop/trace/RayView.hlsl)、[原生降噪](../../../desktop/trace/RayFilter.hlsl)、时域处理或共用天空公式时，用 Microsoft.Direct3D.DXC 1.10.2611.19 运行 `node desktop/trace/compile-rays.mjs --dxc <dxc.exe路径>`。附加 `--check` 可比对现有字节码。运行 `npm run desktop:stage` 后，支持 DXR 的 Windows 机器可用 `node desktop/verify/rays.mjs` 逐区核对原生光照。共享纹理和移动转镜另见[客户端专项](../../../desktop/verify/README.md#多核cuda-与光追windows)。

## 游戏内替换

- [放置清单](../../../src/life3d/walk/commute-layout.ts)使用原型名和世界坐标。未登记的同型邻居保持不变。四家采用原门窗位置和原有交互点。
- [加载器](../../../src/life3d/walk/commute-detail.ts)随城镇放置基础外景和 233 处实体边界。极致档独立载入路网，街区按位置分组预读，齐备后同帧替换。读取中、缺件和其他档位保留基础外景。重新进入预读区时，仅重试未成功的资源。
- 从观察进入探索时，已就绪的模型沿用同一份几何和纹理。探索镜头单独维护材质和照明，归还时保留观察场景的资源及原画质。
- [材质](../../../src/life3d/walk/commute-light.ts)沿用原镇太阳阴影边缘过滤、天空、灯表、脚下遮蔽和雨天道路反射。共面玻璃借用原橱窗的单次倒影，凸面镜反射面由原路镜系统提供。干路按骨料的粗糙度和轮迹压实程度采样模糊倒影，雨天沿用积水和雨滴波纹。水平透明边缘按实际铺设顺序绘制。
- 极致档打开光追时，[街区光照](../../../src/life3d/walk/street-radiance.ts)通过独立进程对上述三个区域做 DXR 查询，用法线、金属度、粗糙度和灯位计算光照。路径最多追踪 10 次相交，其中最多 3 次漫反射。全镇的 CUDA 或多核 CPU 环境遮蔽独立工作。人物、列车和其他移动物体沿用实时绘制。
- [运动中的细节](../../../src/life3d/walk/street-history.ts)把上帧街景按当前像素的深度和视角对齐。只有相机连续且深度和颜色匹配时才参考上一帧，保留近处窗框、草叶和路面的纹理。
- [专项测试](../../../tests/commute-street.test.ts)检查替换点、镜头借还、画质切换、失败重试与销毁。改动几何时再逐一检查首层窗台、屋檐、栏杆与挂件、雨水罐底脚、花坛、坡道及路缘端口。

## 复看位置

从标题点「自由探索」，选择「极致」。从公寓沿巷向东走约 42 米，在空地西北角向东南看。沿路继续向东到丁字路口，右转进入空地，再回头看街面。按 V 切第一人称，T 切换时段和天气。测试切档时保持人物站位和镜头不动，确认花箱与植株成套切换。离开时按 Esc 返回标题。

下表仅用于检查时对齐相机。按游戏 Y 向上、16∶9 画幅、36 毫米传感器宽度、相对脚下 1.60 米眼高。俯角为正，单位为弧度。游戏中的默认视野和玩家身高保持原值。

| 机位 | X、Z | 看向 X、Z | 俯角 | 焦距 |
| --- | --- | --- | ---: | ---: |
| R45c 通学路 | -231, -159.04 | -221, -153.2 | 0.05177 | 33 mm |
| R45c 空地 | -217.05, -148.5 | -217.97666, -148.28471 | 0.31324 | 17.537 mm |
| 走近路口 | -226, -158.7 | -205, -160 | 0.07 | 29 mm |
| 进入后回望 | -215, -142 | -216, -160 | -0.045 | 32 mm |
| 侧窗百叶 | -206.9, -153.7 | -204.8, -149.45 | -0.076 | 30 mm |

前后对照使用同一镜头、天气和游戏时刻。自由探索的实走画面保留 HUD，和固定镜头的游戏渲染分开记录。
