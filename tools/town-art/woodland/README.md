# 水车河湾林地

2026-12-30，本地 R46 作者稿。独立的极致档分区以原镇区图为准，不增删碰撞、道路、田面或行动点。

## 原位替换

- 在 x∈[−760, −628]、z∈[52, 196] 读取 192 个现有树根和各自的朝向。采用 12 类树种、26 个树形。阔叶、针叶、粉花及深浅分布沿用地图。新枝干与叶片连续跨过旧近景、中景、远景切换距离。
- 44 个独立叶冠和 7 组花序跟随母树一同替换。两棵临街树按实际电缆方向和两端山墙的间距单独调整骨架。林下通过冠层离地高度与土面足迹保留行走空间。
- 另有 4 个街边花床、6 盆宅前花以及 2 盆澡堂门口花，连其附属灌木、绣球与草株合计 120 条。后两盆原始中心高 26 毫米，新托盘底面贴合 118 毫米铺装。其他院墙、窗台挂件保留原有归属。
- `src/life3d/walk/woodland-layout.ts` 在客户端识别这 363 条原始记录和由客户端派生的远景模型。校验节点是 `WoodlandTrunks0`、`WoodlandBroadleaf0`、`WoodlandNeedles6`、`WoodlandUnderstory`。只在分区完整可用时替换。
- 林缘和住宅草坪按现有道路、门槛、车位、地砖、田面与墙体投影建立排除区。外侧田埂从原 105 毫米高的边缘接到草地，不负责麦穗或内侧田沟。

## 重建和检查

在项目根目录运行，先完成通学路和全镇道路作者资产。Python 3.12.10、NumPy 2.5.3、OpenCV 5.0.0、Pillow 12.3.0、Shapely 2.2.0。沿用项目 Node 和 Three.js。无需联网、Blender 或显卡。

```powershell
python -B tools/town-art/woodland/build.py
python -B tools/town-art/woodland/verify.py
```

`build.py` 以单线程低优先级生成 `assets/life3d/ultra-woodland.glb`，保存完成后再替换。输入为 `assets/life3d/` 下的 `plan.json`、`town.glb`、`commute.glb`、`commute-roads.glb`、`ultra-paving.glb`。通过 `EXT_mesh_gpu_instancing` 共享树形、林下植物和容器。全区射线索引由河湾合成时另行更新。

`verify.py` 额外读取 `commute-homes.glb`。Pillow 单独解码嵌入贴图，Three.js 读取几何和材质。核对替换记录、原朝向、有效坐标、三角形、两处电线净距、新旧屋檐净距、最低冠层及澡堂托盘落点。此检查不代替客户端的移动、逆光与近远切换实拍。

## 材质及来源

树皮、针叶、阔叶、花穗、蕨类及草叶图案由 `paint.py` 和 `herbs.py` 就地绘制。主枝用分叉截面，末级叶层采用带弧度的枝梢，随每株树原朝向固定。透光叶片为双面裁切，阈值 0.32，透明边缘预填叶色用于缩小采样。地被和根土渐变层按 `WoodlandEarthMat`、`WoodlandEarthRoot` 排序。

花床和植株复用工程内 `commute/roads/planters.py`、`commute/nature` 的造型与绘制函数。已有通学路资产内的泥土、庭园叶片、草坪和陶砖贴图按编码原件提取。泥土沿用 Charlotte Baglioni、Amal Kumar 提供的项目土壤来源 [Dirt](https://polyhaven.com/a/dirt)，住宅绿篱叶脉为 ambientCG 的 [Leaf Set 018](https://ambientcg.com/view?id=LeafSet018)，两者沿用项目 CC0 1.0 来源。详见[通学路来源表](../../../docs/assets/life3d/commute-sources.txt)及[原自然层说明](../commute/nature/README.md)。未引入新的外部素材。

## 西街住宅区公共草坪

独立制作 `assets/life3d/ultra-lawns.glb`，归入西街住宅分区，沿用原地面、道路、树干、花槽和交互。只覆盖 x∈[−335, −242]、z∈[−206, −140] 的公共绿地。模型不移除旧物、不写入碰撞。地面上方 4 至 18 毫米的渐变草垫保留原绿地在边缘的颜色。28 处树位中，24 处草坪树下有地表色阶，另 4 处仍是原有夯实庭地。

先生成庭院、住宅和道路。输入为 `assets/life3d/` 下的 `plan.json`、`town.glb`、`ultra-paving.glb`、`ultra-home.glb`、`ultra-yards.glb`、`commute-homes.glb`、`commute-roads.glb` 及 `../commute/roads/outbuildings-walls.json`。核验时还要有河湾林地的 `ultra-woodland.glb`，用于对比内嵌贴图，以及项目本地的 Three.js。于项目根目录运行以下两步。

```powershell
python -B tools/town-art/woodland/lawns.py
python -B tools/town-art/woodland/verify_lawns.py
```

`lawns.py` 逐层转换住宅的父子节点和实例矩阵，按每米 32 格投影近地实物，分别处理树干和硬质铺装。原 `sandYard`、`FootwayApron`、门阶、工作间、花箱、树槽、车棚和侧门踏石均留空。树冠覆盖、踩踏及草坪刈剪的疏密共同决定草高和色相。沿街保留下压的小草，背阴处加入莎草、车前草和三叶草，开放区域少量白花和卷曲落叶。每个实例按实际最大横向半径缩至可用宽度。远近均用相同的空间位置、叶片和贴图坐标。

| 节点 | 材质 | 处理 |
| --- | --- | --- |
| `WoodlandEarthWest` | `WoodlandEarthMat` | 单面渐变草垫，BLEND，接收阴影，不投影 |
| `WestTurf0` 至 `WestTurf4` | `WoodlandFernSedge` | 双面草簇，MASK 0.32，背光透射 |
| `WestClover`、`WestSedge`、`WestPlantain`、`WestFleabane`、`WestFescue`、`WestFallenLeaf` | `Lawn blades` | 双面实体叶片和花序，保留叶脉、起伏与粗糙度 |

固定校验节点为 `WoodlandEarthWest`、`WestTurf0`、`WestClover`。三种材质共九张贴图，沿用本目录的草簇、通学路 `GardenLawn` 和项目自产的叶片角质层，与河湾林地内嵌贴图逐项同源、同字节。未加入外部素材。

`verify_lawns.py` 在每米 48 格的独立网格上核对草株顶点和面心、树根、范围与标高。贴地层的边缘取整疑点回查原始三角形及花槽投影。用 Pillow 实际解码贴图，按字节校验复用，用 Three.js 验证模型载入、名称和材质。当前草坪有 41,890 个复用实例，单份几何合计 211,497 个三角形，展开后共 2,759,516 个三角形。更新草坪后应随住宅分区重新生成射线索引。建议检查 `workroom`、`westRoot`、`roseBeds`、`sideRoad` 和 `homeStart` 的日景，另以实际移动视角确认近远采样和阴影稳定性。
