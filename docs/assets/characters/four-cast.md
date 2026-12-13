# 四人 3D 运行资产
三位同伴的 GLB 取自项目所有者交付的「少女计划_四角色工程包」中各人的 `output/*/rigged.glb`，保留内嵌贴图、共享动作和两套服装部件。只入库游戏使用的资产，不重复入库 Tripo 原包、Blender 母版、渲染图、独立试玩和重复服装导出。保留原项目的非商业资产边界，不另行授权。

| 世界角色 | 运行目录 | GLB SHA-256 |
|---|---|---|
| 藤原千夏 | chinatsu | adc2d69de82eddfc7f83f2ba780696b5ef7c2e55652ddf20c59b86ce169bfbf3 |
| 水野莉奈 | rina | 598b54653f886bd0aaee9937207ae4025266b5460c3d5fefade20d491ecdddfc |
| 小林诗织 | new_friend（原资产名，运行时映射 shiori） | f339716fd425696f04558ed6d4653ddbba45584944b5a59699bcf18678025556 |

正式观察中，[澪](../mio-life/rig.md)穿原版校服，三位同伴穿各自的正装。三人只在引擎实际显示同场且有安全站位时出镜；浴室关门时不渲染。模型与镜头只消费观察投影，不写模拟状态。

在本机 `/cast.html` 检片室可逐人换装。澪的头发、身体与校服共用原版网格。[睡衣数据](../../../src/life3d/wardrobe-data.json)按其中 35,771 个顶点的顺序划分保留的头发和身体、上衣、长裤、拖鞋及纽扣。若改变顶点顺序，须重建这些索引。

相关验收：`npm run typecheck`、`npm run pack:3d`、`node tools/life3d/mio-browser.mjs`、`node tools/life3d/cast-browser.mjs`。前一项浏览器测试核对澪的网格、动作时长、表情与 13 段换装。后一项以正式引擎推进至第 1180 分钟生成的自然课堂档为输入。
