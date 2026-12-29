# 通学路住宅原稿

2026-12-29，青庭项目内制作。以 `assets/life3d/plan.json` 的宅地、挂点和朝向为准，沿用 `tools/town-art/aoniwa/houses.py` 的宽深、层高和屋脊位置。R45c 只用作取景参考。窗、屋面、室内近景、五金、花架和设备均由本目录的几何原稿生成。木纹、抹灰、混凝土、釉面及金属微表面使用固定种子的周期场生成，未引入外部图片、模型、字体或网络素材。

## 复现

在仓库根目录运行。已核对的环境为 Windows、Python 3.12.10、NumPy 2.5.3 和 Pillow 12.3.0。

```powershell
python -B tools/town-art/commute/homes/build.py
python -B tools/town-art/commute/homes/build.py --check
```

第一条命令只在 `dist/r46/homes/commute-homes.glb` 写预览。第二条命令在内存中重建，并与 `assets/life3d/commute-homes.glb` 逐字节比较。两条命令都检查建筑锚点、关键挂件、三角面朝向和每片玻璃的索引顺序。PNG 编码库版本变化可能导致文件字节差异。

确认修改后使用 `python -B tools/town-art/commute/homes/build.py --publish`，只替换上述住宅 GLB。此处不导出原镇、碰撞、任务或光场。

## 原稿分工

| 位置 | 原型和立面 | 主要文件 |
| --- | --- | --- |
| 地块旁 | Home1 平顶灰白住宅，木格遮阳与出挑窗套 | build.py、frontage.py |
| 路口对面 | Home7 单层青瓦木屋，窗外百叶与收纳式木雨户 | build.py、frontage.py、roofs.py |
| 转角 | Home10 双层暖色住宅，悬窗、圆形阁楼风口和木栏阳台 | build.py、frontage.py、roofs.py |
| 回望路口 | Home5 米黄山墙、跨层采光窗和木格楼梯间 | street_end.py、roofs.py |
| 回望右侧 | Home3 青绿色四坡屋顶、挑檐和窗间木墙 | street_end.py、roofs.py |
| 蓝车后方 | Home11 三层平顶双阳台、竖向格栅和隐私屏 | street_end.py、roofs.py |

每户原点在正门墙线中央的地面。长度用米，Y 向上，局部正 Z 朝门外。四个立面从正面开始沿正 Y 轴旋转，每个立面以外侧观察者的右手为正 X。墙体按实际洞口分割，窗扇、收口、窗台、遮阳叶片和室内有各自的深度。窗帘、陶器和设备曲面用连续法线。室内只制作从窗外能看到的范围。

- `envelope.py` 负责洞口、墙脚、栏杆、阳台和雨水管。
- `openings.py` 负责门窗、叶片弧面、盒体、侧导轨、布带及拉绳。
- `rooms.py` 负责帘布、和纸、家具和室内灯具。
- `fittings.py` 负责门徽、热水器、接到檐沟立管的蓄水罐，以及 Home7 正门和 Home3 后墙可见的两台空调外机。
- `planters.py` 负责托架、带内壁的陶制或烤漆花箱、排水盘、土层和枝叶。主枝、侧芽与悬垂枝按丛分布，弧形叶片共用一张 128 像素的叶脉灰度纹理。近地窗补足花苞、花心和花瓣的弧度。按整丛的包围范围调整宽深，避免穿过玻璃、盆沿与邻近设备。Home11 顶层同一花架上放置两个独立小盆。
- `model.py` 负责几何、纹理和自含式 glTF 2.0 二进制写入。每户按材质合批，六户共享十种材质和十五张内嵌 PNG。

## 与客户端的约定

`src/life3d/walk/commute-layout.ts` 按具体世界坐标登记替换。六户分别替换原主体、远景、同址热水器和全部 18 处窗台或阳台花箱。Home1、Home5、Home11 另替换蓄水罐，Home3、Home11 另替换穿过露台板的低位晾衣杆，Home7 正面和 Home3 背面另换两台空调外机。Home1 二楼花箱移至空调左侧，Home10 二楼花箱连托板向左让出空间。其余原有挂件保留原位置。门前两级台阶最外轮廓宽 1.72 米、深 1.197 米。

`HomeGlass` 的每片平面玻璃按两个连续三角面导出，保留同一立面的共面关系，供客户端归组反射。`HomeEnamel` 为低金属度的哑光烤漆，减少倾斜叶片成排反射阳光。`HomeFoliage` 是双面、不透明的薄叶和花瓣，可单独接入透光。`HomeLight` 通过自带的发光贴图控制灯罩、和纸与窗帘的亮度分布，昼夜强度由客户端统一处理。修改时应在极致档复看近处侧窗、门前、对街回望及黄昏，尤其留意同排百叶高光、后墙花箱落点和晾衣架净空。
