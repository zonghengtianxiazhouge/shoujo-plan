# 通学路的荒地、街树和庭院

`assets/life3d/commute.glb` 只提供自然景物。运行时由极致档通学路加载器按坐标替换原树、花球和绿篱。房屋、道路和庭院底面分别制作。原地图、导航、碰撞、花箱、盆器、路灯、电线和人物都不在这个文件内。

## 取材和定位

- 荒地沿用 R44f 的四棵实树、三组灌木枝架、317 个枝梢位置、117 株林下植物、落物分布和 R45b 原作的覆盖场、草根与弯曲步径。四棵小树在各自根点生长，转枝、倾斜幅度和高度各异。扁平化只发生在场景的渲染投影，步行面保持客户端原值。
- 新草、开花草本、落叶、石屑、树池和十棵行道树使用本项目自制几何。五棵近景树的原点见 `wood.STATIONS`，后排两棵与东段三棵见 `transition.BACK_ROW`，对应 `src/life3d/walk/commute-layout.ts` 中的十组树位。上部枝梢避开通学路电线和照明设施。地块内侧边界按 R46 路缘采样，路缘变化时须同时检查 `soil.east_kerb` 和 `soil.north_kerb`。
- 后排原 `tree3` 和 `tree0` 的中心为 `(-203.77710,-137.08065)` 与 `(-196.77634,-137.01110)`。两树共用前排行道树的叶片、树皮和根部材质，分别生成高挑的偏冠和较低的圆冠。独立布点和随机种子使原有近景不随之变化。
- 东段三棵树依次位于 `(-181.59639,-146.82903)`、`(-166.02766,-149.49070)`、`(-164.44935,-163.70263)`。中层细枝从不同高度的主枝分出，枝梢沿用四组叶片实例。弯道中间那棵在树冠侧面多分几束短枝，留出下层视线。调整后检查两栋一号住宅的外廊、窗、檐下和电线。
- 空地的高草按 R44f 与 R45b 根点成片倾伏，间隙补短叶和匍匐叶。沿通行小径压低并稀释，中心保留裸土。根下遮光写入地表贴图，草根按低丘高度接地。`herbage.py` 与 `meadow.py` 提供共用的高草、匍匐叶和剪短的草叶。草尖、表皮凹槽和隆起的叶中脉分别写入叶片颜色、法线和粗糙度。小径边缘有伏倒的叶鞘、车前草与三叶草，落物沿用原始分布。两处草地按各自的种植位置独立出件。
- 步行面按 221 × 453 个采样点起伏，沿原土径压出脚下平缓的一带。1984 × 4096 的连续地表贴图复用 R44f 土壤与稀疏草甸的明暗、法线和粗糙度。压痕、蓬松草垫、草结接地与干湿色差随原地块变化。树冠的大片投影由客户端计算，地表只保留近根接触色。
- 小径四棵树保留每片原叶从叶柄到叶尖的九道截面。十棵街树和住宅绿篱按原叶图的三组扫描轮廓塑造不同叶肩，透明边缘扩色时不改变覆盖率。绣球花每朵有四片沿叶脉内凹的萼片、内层花托和独立花蕊。
- 住宅用 `plan.json` 中的中心和旋转。两处主住宅替换 40 处花序和 6 处绿篱，原机位前景的两座临街花槽另替换 26 处花序和 4 处绿篱。前景花槽沿用原 9 毫米土面、原边框和旧矮草，不动原宅与盆器。
- 住宅前庭和转角使用 `../beds.json` 的 30 处花床。道路模型负责土面，`planting.py` 负责矮杜鹃、玉簪、麦冬和矮草。两边要按同一组中心、长短轴与朝向导出。两处主住宅的 `herbBed` 和 `fernFence` 种植高度分别按 0.100 米与 0.335 米，西侧信箱上方留空。
- 作者空间用米，XY 平面，Z 向上。导出到客户端的坐标为 `(-223.3 + x, z, -145.2 - y)`。所有颜色图、OpenGL 法线、粗糙度和几何均内嵌，复用的植株和分枝使用 `EXT_mesh_gpu_instancing`。

## 作者侧重建

在工程根目录执行。输入取自已核对的 R44f 原模型与 R45c 作者增量，不需要重算原光场，也不需要启动客户端。以下命令只读取 Blender 原件，临时提取物写入忽略的 `dist` 目录，先输出独立候选文件。已用 Blender 5.3.1、Python 3.12.10、NumPy 2.5.3、OpenCV 5.0.0、Pillow 12.3.0。

| 放置到工作槽的文件 | SHA-256 |
| --- | --- |
| `dist/r46/parcel.blend` | `9056e16f3529a963c5af38fef3839c1fa7366beb78e7c8d6e66bbc52e0823dc8` |
| `dist/r46/refine_parcel_b.py` | `4a28fd962b17a790c21b0754fff013c9b1179de992aee97e71059657c01519d2` |

```powershell
blender -b --factory-startup --disable-autoexec -t 3 dist/r46/parcel.blend --python-exit-code 1 -P tools/town-art/commute/extract.py -- dist/r46 dist/r46/nature/source
python -B tools/town-art/commute/bake.py dist/r46/nature/source dist/r46/nature/preview.glb
```

第二条命令从原始提取物、`plan.json` 和 `beds.json` 生成空地、十棵行道树、花床和花槽植株，最后生成后排及东段的五棵树，不需要旧版 GLB。确认候选图像及运行时替换范围后，可将第二条命令的输出改为 `assets/life3d/commute.glb`。提取时只运行已核对的原作布点段，不保存原场景。若更换 Blender 版本，需重新核对布点和网格简化结果。

## 住宅草坪和院内植被

住宅草垫由 `../roads/frontage.py` 和 `../roads/garden.py` 随道路输出。庭院的立体草株、庭木与绿篱随 `commute-gardens.glb` 输出。两者共享草坪三角面，草高和倒伏方向随路缘、踩压与地面湿润程度变化。庭院贴图中的草面、裸土和石板还用作草株的分布依据。道路与庭院铺装有改动时先更新相应地面，再导出含草株的庭院文件。石板间的裸土和检修通道要留出来。

先按道路与住宅的制作说明生成 `commute-roads.glb`、`commute-courts.glb` 和 `commute-cycle.glb`。保留当前镇的 `town.glb`、`plan.json` 和上一步的提取物。在工程根目录运行以下命令，更新庭院模型及 `gardens-walls.json`。

```powershell
python -B tools/town-art/commute/backyards.py dist/r46/nature/source assets/life3d/commute-gardens.glb
```

- `backyards.py` 先种七棵庭木与十八段绿篱，再调用 `nature.lawn.lawn(asset)`。草坪只采样 `GardenLawn`、`GardenLawnCourt` 和 `GardenEdge`，按各三角面插值得出根部高度，避开新铺装、花床土丘、院墙、车棚和楼体。
- 原镇的 `flagstones` 石板到 3.533 米处结束，部分门径还通过 `roadSheet_apron` 延至路缘。修改道路或门径后要重新生成庭院，检查两栋一号住宅、蓝车车棚右侧入口和弯道后门。若新铺装采用新的材质名，须将其补入 `lawn.PAVING`，并检查草叶尖端与铺装的间距。

## 公共来源

下列扫描均沿用 R44f 原包保存的 CC0 1.0 许可与作者来源，仅覆盖所列公共采集素材。游戏的原有设计、地块布局和新建几何仍遵循项目原许可。

| 使用部位 | 作者与原始来源 |
| --- | --- |
| 土壤与稀疏草甸 | Charlotte Baglioni、Amal Kumar，[Dirt](https://polyhaven.com/a/dirt)、[Sparse Grass](https://polyhaven.com/a/sparse_grass) |
| 树皮 | Charlotte Baglioni，[Japanese Zelkova Bark](https://polyhaven.com/a/japanese_zelkova_bark) |
| 叶脉、轮廓和表皮 | ambientCG，[Leaf Set 018](https://ambientcg.com/view?id=LeafSet018) |
| 蕨、荨麻 | Rob Tuytel、Rico Cilliers，[Fern 02](https://polyhaven.com/a/fern_02)、[Nettle Plant](https://polyhaven.com/a/nettle_plant) |
| 林下草本、夏季灌木枝梢测量 | Rico Cilliers，[Shrub 03](https://polyhaven.com/a/shrub_03)、[Shrub 04](https://polyhaven.com/a/shrub_04) |

许可原文见 [Poly Haven](https://polyhaven.com/license) 和 [ambientCG](https://docs.ambientcg.com/license/)。当前版本的[随附来源表](../../../../docs/assets/life3d/commute-sources.txt)与桌面资源一起交付。原作者交付包中的历史索引为 `docs/assets/vacant-ecology-r43-sources.md`、`docs/assets/vacant-woodland-r44b-sources.md` 及 `docs/assets/R44C-PILOT-ECOTONE-CREDITS.md`。
