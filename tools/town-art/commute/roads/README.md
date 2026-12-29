# 公寓前巷与坡上二番的路口、庭院

2026-12-29 制作。道路和街具取自《青庭》现有街道的测绘数据及规划。新模型、标牌图案、材质与庭院铺装均为本项目原创。建筑和成片绣球由相邻的 homes、nature 目录单独生成。

## 复现

在工程根目录执行下列命令。默认结果会覆盖 `assets/life3d/commute-roads.glb`，只读入原镇的 `town.glb` 和 `plan.json`。不启动 Blender，不写回地形、路线、碰撞或光场。

```powershell
python -B tools/town-art/commute/roads/build.py
```

要单独看道路、灯杆和反光镜，可把输出写到已存在的预览目录。此诊断版缺少庭院，不替换客户端使用的完整文件。

```powershell
python -B tools/town-art/commute/roads/build.py --no-frontage dist/road-study.glb
```

默认启用 `--frontage`，顺序为道路、三处庭院和三处屋后检修带、两座花池和低栏、街具。实测环境为 Python 3.12.10、numpy 2.5.3、shapely 2.2.0、opencv-python 5.0.0.93、Pillow 12.3.0。材质计算和布置使用固定随机种子，纹理内嵌在 GLB 中。

## 定位与接入

- `pavement.py` 直接读取 `roadSheet_lane` 的三角形边界。三个路尾的 `LaneAsphaltEdge` 用顶点透明度过渡到原路。中间的 `LaneAsphalt` 保持不透明，路面高 0.015 米，比原路高 3 毫米。两者共同接入昼夜、雨水和反射。井盖周边的补路区域与沥青共用三角网。
- `frontage.py` 以 house1、house7、house10 的门口朝向和道路外缘定位台阶、压边、透水铺装和草坪。道路边线内侧 0.22 米为排水沟，外侧 0.20 米为缘石。空地一侧的窄铺装伸至外侧 0.675 米。末排石板贴着斜向路缘下料，北侧石板在电杆处收窄。house3、house5、house11 的屋后检修带沿墙落地，朝向远端的原入户路保留。
- `garden.py` 以 house7 门口朝向定位七块凿面踏石，连接检修带和街角铺装。house7、house10 原草坪的不透明三角形分出 `GardenLawnCourt`，在同一张贴图里融合踩踏土、苔斑、细砾和石底暗部，不叠加同高平面。用 `GardenLawnStone` 承载踏石，细砾按下方草坪三角形的高度埋入地面，避让现有花丛和道路。两个新材质沿用 `GardenLawn` 的阴影设置。
- `planters.py` 替换两处 herbBed 和一处 fernFence。新坐标逐点检查旧绿篱和围墙的水平碰撞范围，基础向下沉入地面。在后侧预留灌木根部，花池土面分别高 0.117 和 0.335 米。原先附在旧土台上的八丛 meadow0/1 由客户端一起隐藏，避免悬空。挨门的一段矮栏有信箱和门铃，只作景物。
- `furniture.py` 按原位置重做三根电杆和两盏灯，保留旧线跨与灯光。两处 `LampOpal` 合为一个网格。凸面镜外壳带支架和压圈，玻璃由客户端原有 `junctionLens` 提供。球心为 `[-212.621024878, 2.977155786, -154.677654461]`，偏航 `-1.095` 弧度，下俯 `0.182` 弧度，曲率半径 1.36 米，光轴顶点为 `[-213.810, 2.731, -154.065]`。不要在外壳内另加玻璃。
- `mesh.py` 将世界坐标几何按材质合批。每个顶点依次为位置、法线、UV、线性 RGBA。内嵌图片包含颜色、法线和金属度粗糙度贴图。`src/life3d/walk/commute-layout.ts` 登记原件对应位置，`commute-light.ts` 负责天气和时段。

## 材质与字样来源

`finishes.py`、`frontage.py`、`garden.py`、`planters.py` 程序生成石料、沥青、金属、草皮、砖面和木纹。未使用外部摄影纹理、商品模型或游戏素材。标牌只输出绘制好的像素，不内嵌或分发字体文件。默认在 `C:/Windows/Fonts` 读取以下两款字体，也可用 `COMMUTE_FONTS` 指向含同名文件的目录。

- Noto Sans SC 2.04，`NotoSansSC-VF.ttf`，字重 700。© 2014–2021 Adobe，保留字体名称 Source。见 [Noto CJK 项目](https://github.com/notofonts/noto-cjk)。
- Noto Sans 2.015，`NotoSans-Bold.ttf`。© 2022 The Noto Project Authors。见 [Noto 拉丁字体项目](https://github.com/notofonts/latin-greek-cyrillic)。

以上两款字体文件的授权字段均为 [SIL Open Font License 1.1](https://scripts.sil.org/OFL)。
