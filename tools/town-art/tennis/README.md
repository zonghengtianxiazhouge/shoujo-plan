# 青庭高校网球部

2026-12-30。依据本工程 `../aoniwa/schoolSports.py`、`assets/life3d/plan.json` 和 `town.glb` 定位。只生成 `assets/life3d/ultra-tennis.glb`。按现有 Y 向上世界坐标加载，不用再平移或旋转。节点 `UltraTennis` 承载两场的连续地表，材质名是 `TennisAcrylic`。树冠使用带位移、旋转和缩放的 `EXT_mesh_gpu_instancing`。

## 边界与位置

西场中心 (16.42, −142.42)，东场中心 (36.42, −142.42)。西场原双打边道有树木和既存碰撞，保留原单打线和场地中轴，改为单打训练场。东场单打线和双打线均保留。两个球网、两架裁判椅、四张长凳和四个门洞保持在原占地。场边 12 颗球按原型网格两极的 X、Z 坐标重建，球底压平落在新地坪上。对局未开始，翻分牌两边都留空档。

`src/life3d/walk/tennis-layout.ts` 的 `replacesTennis(name,x,z,y)` 精确命中当前地图 49 条静态记录，含 2 个球场、36 片围网、4 张长凳、3 棵树和对应的 3 个树冠、1 组花簇。另排除这 3 棵树对应的远树记录。图书馆前的绿化、相邻校楼、泳池、原学校围栏与西侧通行门均不替换。保留原地面采样、人物、访问点和全部碰撞数据。

## 重新制作与检查

在工程根目录执行以下命令。第一条仅校验几何和通行，第二条同时生成材质并写入单个模型。沿用校园与道路的 Python 3.12、NumPy、OpenCV、Pillow、Shapely 环境。生成器限制为单线程。

```powershell
python -B tools/town-art/tennis/build.py --check
python -B tools/town-art/tennis/build.py
```

- `tennis_surface.py` 把边线、发球区、缓冲区和鞋底摩痕划在同一层连续几何上。面层高度 19–20.38 毫米。西侧既有校园石板最高 12 毫米。两场之间的槽宽 259 毫米，中心盖板宽 157 毫米。树池格栅齐平，落花留在西侧缓冲区。
- `tennis_mats.py` 生成原始丙烯酸砂粒、底涂、粗糙度、切线法线、针织、球网、围网与排水盖。网线在透明区仍保留绳芯颜色。使用双面 `BLEND`、线性缩小和 mipmap，分别以 `TennisNet` 和 `TennisFence` 精确识别。保留透明度，不写深度，不让整幅网面产生实心阴影。网绳边带、柱、锚座、手摇收线器和门框使用不透明材质。
- `tennis_mesh.py` 和 `tennis_fence.py` 实作球网垂度、两侧紧固、中心束带、拉线器、底脚、四扇双开门与校名及编号牌。网眼在低分辨率下收敛到其实际覆盖率。正式生成会检测缩小到 8×8 后的平均覆盖率和波动范围。
- `tennis_props.py` 和 `tennis_green.py` 负责裁判椅、场边器材、四张木椅、毛毡球和三个原位树冠。
- `build.py` 核对 44 个既有硬质碰撞范围、4 个入口、原访问点、12 个球的接地、地坪面积、零面积面、重面、法线及纹理坐标。根据实际导出的实例变换检查叶片净高和后网避让。游戏内应另验从南口进入、两场底线、球网侧视、长凳及树池近景和移动时的网孔稳定性。

## 来源

新球场几何、细节、字形和表面纹理均为项目原创。校园长凳与五金沿用 `../campus/` 和 `../commute/roads/` 中的本项目建模工具与材质配方。树冠复用 `../campus/campus_trees.py` 和 `../commute/nature/` 的枝、叶和花瓣构件。树皮和叶片的颜色、法线与粗糙度从本工程既有 `commute.glb` 按名称读取，保留 [R44f 来源及授权记录](../commute/nature/README.md)。

| 素材 | 来源与作者 | 许可 |
| --- | --- | --- |
| 树皮 | Charlotte Baglioni · [Japanese Zelkova Bark](https://polyhaven.com/a/japanese_zelkova_bark) | CC0 1.0 |
| 叶片 | ambientCG · [Leaf Set 018](https://ambientcg.com/view?id=LeafSet018) | CC0 1.0 |

这两项公开许可仅适用于各自素材。校名、布局、其他原创设计和工程文件均沿用项目许可。
