# 四宅前庭与西街附屋

2026-12-30，青庭项目内原创。按 `assets/life3d/plan.json` 现有房屋的局部坐标制作，沿用原入口、通行、花槽、树位和道路，新增的围合仅覆盖附屋与车棚实体，原有角色和室内家具不写入该资源。输出 `assets/life3d/ultra-yards.glb`。单位为米，世界坐标 Y 向上，根节点无变换。

## 设计与范围

- 玩家、藤原、水野和小林四户共八组花槽、两段砌块花墙、六段杉木栅栏、八处藤架。花槽按原两截矮篱的并集收边。沿街凸出部分降低为碎石排水边，细格栅顶面为 0.035 米。门柱和门前通道保留原地坪。
- `yard_hardscape.py` 建模釉陶花盆、陶托、土面、石子、倒角砌块及通风孔。前院十四盆，玩家后廊三盆。后廊每盆单独用原地石脚支承到标高 0.074 米。门阶右侧盆口半径缩至 0.139 米，水野家避开廊柱，小林家左侧盆花低于书窗。
- `yard_flowers.py` 按植株原位分配细枝、折叶和花序。前院十二段绿篱与后窗五段绿篱共用茎叶组。黄色花序由内层细花和外圈展开的萼片构成，蓝紫、粉红和白色绣球分别有两套色阶。四宅花头共 175 组，矮草沿 52 处原位置生长。在两处原本离地的 `hedge2` 位置另设低矮杉木框与土面，保留 20 组粉色绣球。小林家四段原位绿篱、二十六组花、门侧乔木均由 `commute.glb` 提供。
- `yard_trees.py` 处理十四棵树，包含近处春樱、后窗原大块树冠和门前沿街视野。保留枝条与树冠之间的透光。水野门口的樱树从原位置往电杆反方向生长，玩家门前的枝条绕开路灯，后窗上抬下层枝条露出街景。采用 `EXT_mesh_gpu_instancing` 复用曲面叶、花枝和低矮草株，每个实例包含世界位置、旋转和正尺度。
- `yard_poles.py` 使用同一组立杆、压箍、踏钉、警示包套、横担和绝缘子，按原位分配 11 根电杆。读取 `town.glb` 的高压线端点，逐根连接导线，五根配独立变压器。
- [西街附建](../commute/roads/outbuildings.py) 在玩家对面的原空地放一间家用附屋，玩家东侧两柱棚、藤原西侧四柱木格棚、水野对面原车顶的浅拱棚分别占用独立空地。附屋只作封闭外观。现车和原车位不移动。踏步和停车地坪按 `roadSheet_lane` 实际外沿向外偏 0.142 米的路缘切边，不新增门前障碍。入口与檐下保留可步行空隙。
- 附屋、车棚的基础版和细节版共用一套放样。`basic(out, rows)` 供 `../commute/block.py` 生成基础建筑，`detailed(out)` 生成完整构件。87 条障碍记录在 [outbuildings-walls.json](../commute/roads/outbuildings-walls.json)，逐行对应 `[x,z,宽,深,下界,上界,朝向]`，高处的梁与棚顶单独测量。无基础包时由运行端跳过对应的附建碰撞。
- `yard_stock.py` 生成 `src/life3d/walk/yard-layout.ts`。按旧模型名及世界坐标匹配 348 条原记录，另处理 `grove.ts` 生成的 14 个远树原型，含 `distantTreeWood2`。物件与既有通学路、室内替换记录分离。固定节点有 `YardBedCedar`、`YardBedClay`、`YardBedStone`。植被材质复用 `CampusBark`、`CampusLeaf`、`CampusLawn`、`CampusBud`、`CampusPetals`，仅 `CampusLeaf` 为遮罩裁切，阈值为 0.32。

## 复现与验证

从工程根目录执行。验证环境为 Python 3.12.10、NumPy 2.5.3、Pillow 12.3.0、OpenCV 5.0.0、Shapely 2.2.0。须有本项目 `commute.glb`、`town.glb` 的 Git LFS 实体。默认只写 GLB。加 `--layout` 同步生成旧物件坐标清单和新增建筑碰撞清单，加 `--output` 可指定候选路径。数值运算为单线程。

```powershell
python -B tools/town-art/yards/build.py --check
python -B tools/town-art/yards/build.py --layout
```

`--check` 生成内存几何，不写 GLB。`yard_check.py` 读取导出缓冲区，校验三角形面积、实例姿态和尺度，再按住宅局部坐标检查门槛、通道、柱脚、灯杆、线路杆、挑檐和窗边设施以及水野对面的车和檐口共 49 处空间。附建改动后同步运行 `../commute/block.py` 更新基础模型，再由项目端刷新实机光线数据，实拍四户入口、玩家后窗和街道来向。几何检查不代替实机验收。

## 水车河湾南岸道

[bank.py](bank.py) 单独输出 `assets/life3d/ultra-bank.glb`，不改住宅、铁路、车流或原碰撞。按 `plan.json` 的完整世界坐标识别 4 根电杆、5 盏灯、1 面人行横道牌和 26 段道口护栏。过滤表为 [bank-layout.ts](../../../src/life3d/walk/bank-layout.ts)，接口为 `replacesBank(name, x, z, y)`。

- 复用西街的柱体与电力部件、通学路的八角灯。连接件读取 `town.glb` 的 `wire_87`，每跨五条线，每条线含九个三角截面。首尾各两个截面的重心决定接头轴线。沿三跨的 30 个端头分别制作压套和固定带，原线形和弧垂不变。
- 黄黑反光护套采用包柱曲面。镀锌压圈随柱径收分。水车线电力铭牌、南岸道街名、道口提示和蓝色标志图案由本地程序绘制。灯罩沿用 `LampOpal` 的昼夜发光参数。
- 铁栏按两侧四臂分组。相邻段共用立柱，四个远端由原护栏的首根立柱承接。门口反光片、紧固件和横杆保留在原 99 毫米厚护栏范围内。原道口信号、活动栏杆和轨道不进入此资产。
- 稳定节点为 `BankPoleConcrete`、`BankLampEnamel`、`LampOpal`、`BankRailEnamel`、`BankCrosswalk`。立杆和护栏使用 `EXT_mesh_gpu_instancing`，其余接线与牌面按世界坐标合批。每个实例有完整的平移、旋转、尺度，维持米制 Y 轴向上。

从工程根目录运行。无需先构建西街或校园，只须可读取 `town.glb` 与 `plan.json` 及下方字体。

```powershell
python -B tools/town-art/yards/bank.py --check
python -B tools/town-art/yards/bank.py --layout
```

独立校验检查 36 处原坐标和碰撞记录、原五盏路灯位置、导线端点、实例转换后各三角面与活动道口栏杆的全程净空。`--check` 不写模型。`--layout` 写入旧物件表。`--output` 可将 GLB 指向候选位置。模型或节点变化后需同步运行端的街区光线数据。

## 素材出处

花槽陶土、锈色釉面、碎石由本目录程序生成。木作、金属、石料、枝叶、花朵与导出工具复用项目内 `../campus/`、`../commute/roads/` 和 `../commute/nature/` 代码。四宅读取 `commute.glb` 内两组原有扫描纹理的底色、法线和粗糙度，详见 [原素材记录](../commute/nature/README.md)。

| 用途 | 来源 | 许可 |
| --- | --- | --- |
| 树皮 | Charlotte Baglioni · [Japanese Zelkova Bark](https://polyhaven.com/a/japanese_zelkova_bark) | CC0 1.0 |
| 叶片 | ambientCG · [Leaf Set 018](https://ambientcg.com/view?id=LeafSet018) | CC0 1.0 |
| 电力牌与提示牌字样 | [Noto Sans SC](https://github.com/notofonts/noto-cjk) 与 [Noto Sans Bold](https://github.com/notofonts/latin-greek-cyrillic) | SIL OFL 1.1 |

字体按 [道路原素材记录](../commute/roads/README.md) 读取本机 `C:/Windows/Fonts` 或 `COMMUTE_FONTS` 指定目录。仅写入牌面栅格，不分发字体文件。公开许可限于表内素材，场景设计、地图、原创几何和代码沿用本工程许可。
