# 青庭高等学校 · 校园外部

2026-12-30。青庭项目内原创。位置、校园布局、机关和文字取自当前工程 `assets/life3d/plan.json` 和 `town.glb`。产物为 `assets/life3d/ultra-campus.glb`。单位为米，世界坐标 Y 向上，模型根无变换。所有独立实例附带世界平移、四元数旋转、正尺度三项。

## 范围与衔接

- `../classroom/wing.py` 读取原 `schoolWing` 并按完整构件分组。室内保留三层结构板、隔墙、楼梯。校园侧负责 28,476 个原外围三角面所占的立面、入口和屋顶范围。结构板表面仍在 0.006、3.606、7.206 米，屋顶楼梯留口为 X 85.5 至 88.5、Z −95 至 −87。外部与室内一起启用。
- `campus_facade.py`、`campus_roof.py`、`campus_front.py` 和 `campus_mail.py` 重做 77 个窗洞、两层外墙、钟楼正反面和检修门、门厅顶棚、室外信箱、楼梯间外壳、围网与蓄水箱。校名与门牌字形只复用项目原模型中的字面。走时指针、体育馆滑门、玻璃门扇以及校门公告内容保留原逻辑。
- `campus_gate.py`、`campus_canopy.py`、`campus_ground.py` 和 `campus_seating.py` 处理校门、原围栏、侧门、停车架、连廊、铺地、树坑及停留处。十五片旧铺装先求并集，再分切石材、排水、校徽与树池，顶面为 0.012 米。贯通线沿原路线。门牌洗墙灯中心为 (51.262 或 60.738, 2.554, −36.098)。钟盘中心为 (56, 8.134, −82.536)，环形灯槽半径 1.352 米。
- `campus_planting.py`、`campus_trees.py`、`campus_beds.py` 和 `campus_lawn.py` 按地图原位置布置 81 棵树、4 组春樱、94 段绿篱、848 朵绣球花序、25 片伴生植物、8 个木花箱和 21 张长椅。包括馆前四棵树和操场外两排树。独立天台家具、体育场凳和灯塔另属室内或场馆。草坪沿原铺地扣除人行范围。公用花枝、草簇、树梢走 `EXT_mesh_gpu_instancing`。原照明、碰撞、路线和角色没有写入此模型。
- `src/life3d/walk/campus-layout.ts` 按原型、位置和标高筛选 1,398 条原记录，另处理 `grove.ts` 根据树干动态生成的 81 条 `distantTree`。仅在资源全部可用时隐藏匹配原件。双面 `CampusGlass` 与 `CampusCanopy` 由客户端处理透光，`CampusOpal` 为灯罩，`CampusLeaf` 为唯一遮罩叶片材质，阈值 0.32。实心花瓣、矮草及草地表面分别为 `CampusBud`、`CampusPetals`、`CampusLawn` 和 `CampusTurf`。

## 复现

从工程根目录执行。使用 Python 3.12.10、NumPy 2.5.3、Shapely 2.2.0、Pillow 12.3.0、OpenCV 5.0.0。须有本项目 `town.glb`、`commute.glb` 两份 Git LFS 实体。数值库使用单线程。检查模式构建几何与植物实例，跳过建筑贴图烘制和文件落盘。默认写正式 GLB，也可通过 `--output` 指定候选路径。

```powershell
python -B tools/town-art/campus/build.py --check
python -B tools/town-art/campus/build.py
```

`build.py` 校验窗位、门洞、七个通道、滑门扫过范围和钟面指针。`campus_clear.py` 校验实例属性、三角形面积和枝叶对通道、灯具、馆墙、外墙的净空。正式导出后按工程流程更新校园光线数据。从客户端查看校门、树池、门厅、北门、天台、二层走廊、钟楼检修面与操场，晴天和夜间分别检查。建模检查不代替实机验收。

## 素材出处

墙面、花岗石、玻璃、木作、金属、草垫等由本工程程序生成。公用工具来自 `../commute/roads/` 和 `../commute/nature/`。只从项目 `commute.glb` 读取两组既有扫描材质内嵌的颜色、OpenGL 法线与粗糙度，沿用 [R44f 原始来源与许可记录](../commute/nature/README.md)。

| 用途 | 作者、来源 | 许可 |
| --- | --- | --- |
| 树皮 | Charlotte Baglioni · [Japanese Zelkova Bark](https://polyhaven.com/a/japanese_zelkova_bark) | CC0 1.0 |
| 曲面叶片 | ambientCG · [Leaf Set 018](https://ambientcg.com/view?id=LeafSet018) | CC0 1.0 |

公开许可仅对应表中两组素材。项目设计、专有角色、文字、场景布局和原创几何沿用本工程许可。
