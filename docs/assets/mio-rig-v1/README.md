# 朝仓澪 · 角色绑定 V1 资产归档索引

日期：2026-12-02  
角色设定：[朝仓澪](../../characters/asakura-mio.md)

## 当前归档范围

本提交仅包含归档索引与绑定测试说明。二进制模型、预览、完整包及包内脚本/报告尚未写入 GitHub；请勿将本提交视为完整模型入库或游戏集成完成。完整绑定测试包已在 ChatGPT 资料空间 `/少女计划/澪_角色绑定测试/` 保存，原始 Tripo ZIP 保留于项目对话上传中。

## 完整包与校验

本次归档前已读取实际 ZIP，CRC 校验通过；以下 SHA-256 为实际文件内容计算所得。

| 文件 | 字节数 | SHA-256 |
|---|---:|---|
| mio_rig_test_package.zip | 37689393 | 2725adc649a2f00017c18f4835da2458bb9dcc1791e941a45805b9c016805710 |
| tripo_convert_d8bd5f00-f165-42ab-a701-040274faf56e.zip | 10381361 | cbd09a669e20b40ca4a4ad1bd2e2b2f7851ae35f8127dc1d107801ce6e782d96 |
| character/mio_basic_rig.blend | 14180160 | 025f754ae98f9e03a088d7f075a4d1c242f1d9ab64cdd197ba244e5ea34fb9f0 |
| character/mio_basic_rig.glb | 11743916 | bdca44238dce3dd532def32d858c1c6d2dfd25fbe86a1d90f9acdad7becefcb0 |
| scene/mio_apartment_with_mio.blend | 12760362 | ff8125ab4caf4265c5883566fae83b1097b7ed66a96c424ffece5860b211e0ef |

资料空间已核实存在完整包、上述三个独立模型、README_zh.txt、站姿/动作/姿态检查三张 PNG。

完整包解压为 `mio_rig_delivery/`（28 个文件），包含：
- FILE_MANIFEST.json、README_zh.txt
- character/：独立 .blend 与 .glb
- scene/：带角色的 30㎡ 公寓 .blend
- previews/：站姿、动作、夜间、姿态检查及未通过坐姿的检查图
- reports/：网格、权重、结构、GLB 重导入、脚部接地、房间集成、源文件完整性等检查记录
- tools/：build_mio_rig.py、inspect_rig_delivery.py、integrate_room.py、reimport_glb_check.py、render_rig_review.py、validate_glb.py

原始 Tripo ZIP 内含 FBX 和同名 .fbm 目录中的 8192×8192 JPEG 贴图，未修改原文件。

## 使用与边界

角色高 1.510 m，32 根骨骼（31 根蒙皮骨），26,514 个源顶点，27,900 个多边形，三角化后 51,714 面。GLB 自带 8K JPEG、骨架、权重及 Mio_BodyCheck_3s 动画。上一轮 Blender 4.3.2 实测记录见 [绑定测试说明](README_zh.txt)。深坐姿穿裙、面部控制、独立指骨和物理模拟尚待完善。未接入游戏，未进行浏览器/移动端性能验证。

## 后续二进制入库

建议将完整包和原始 Tripo ZIP 归入独立资产目录（例如 `assets/characters/asakura-mio/rig-v1/`），按仓库实际资产策略使用 Git LFS 或私有发布资产；保留校验值并避免重复存储大文件。入库前核查 Tripo 输出使用权限，禁止公开私有资料。当前 GitHub 连接未提供可从工作环境直接传送这些大型二进制文件的通道，因此该步骤仍待执行。不要修改模拟引擎或把静态绑定测试当作已完成动画系统。
