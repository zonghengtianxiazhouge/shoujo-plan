# 朝仓澪 · 角色绑定 V1 资产归档索引

角色设定：[朝仓澪](../../characters/asakura-mio.md)
资产目录：[`assets/characters/asakura-mio/rig-v1/`](../../../assets/characters/asakura-mio/rig-v1/)
原交付说明：[README_zh.txt](../../../assets/characters/asakura-mio/rig-v1/README_zh.txt)

## 归档内容

- `character/mio_basic_rig.blend`：可编辑的 Blender 角色骨骼工程。
- `character/mio_basic_rig.glb`：带内嵌贴图、蒙皮和 `Mio_BodyCheck_3s` 动画的 glTF 2.0 资产。
- `scene/mio_apartment_with_mio.blend`：已放入澪的 30㎡ 公寓场景，保留日间和夜间场景。
- `previews/`：站姿、动作、夜间、姿态检查与未通过的深坐姿对照。
- `tools/`、`reports/`：原交付的构建工具与检查记录。
- `source/tripo_convert_d8bd5f00-f165-42ab-a701-040274faf56e.zip`：未修改的 Tripo 源包，含 FBX 和 8192×8192 JPEG。
- `FILE_MANIFEST.json`、`SHA256SUMS`：包内原始清单与归档校验值。Git LFS 跟踪范围只限本目录的 `.blend`、`.glb` 和原始 ZIP。

交付包 `mio_rig_test_package.zip` 保留在资料空间 `少女计划/澪_角色绑定测试/`，Git 仅归档完整解包内容，不再重复存储交付 ZIP。原交付说明也保留原样。

| 关键文件 | 字节数 | SHA-256 |
|---|---:|---|
| mio_rig_test_package.zip（资料空间，未重复入库） | 37689393 | 2725adc649a2f00017c18f4835da2458bb9dcc1791e941a45805b9c016805710 |
| Tripo 原始 ZIP | 10381361 | cbd09a669e20b40ca4a4ad1bd2e2b2f7851ae35f8127dc1d107801ce6e782d96 |
| character/mio_basic_rig.blend | 14180160 | 025f754ae98f9e03a088d7f075a4d1c242f1d9ab64cdd197ba244e5ea34fb9f0 |
| character/mio_basic_rig.glb | 11743916 | bdca44238dce3dd532def32d858c1c6d2dfd25fbe86a1d90f9acdad7becefcb0 |
| scene/mio_apartment_with_mio.blend | 12760362 | ff8125ab4caf4265c5883566fae83b1097b7ed66a96c424ffece5860b211e0ef |

## 获取与核验

使用带 Git LFS 的 Git 客户端检出仓库后执行 `git lfs pull`。确认下载的是实体文件，再于本资产目录运行 `sha256sum -c SHA256SUMS`。打开两份 Blender 文件或导入 GLB 即可检查，不必先运行归档里的脚本。

归档比对了两份 ZIP 的 CRC、交付包全部 28 项及其中 27 份原始清单条目的长度和 SHA-256，并以 Blender 后台打开两个工程、独立检查 GLB 的 32 个关节、贴图和动画。

## 使用边界

这是基础身体绑定资产，不是最终成品。角色高 1.510 m，32 根骨骼（31 根用于蒙皮）；27,900 个多边形。深坐姿、脸部表情和口型、独立指骨、头发与服装物理尚未完成；未接入游戏逻辑，未做浏览器或移动设备性能测试。原始资产维持私有范围，不在此归档中声明额外分发权利。
