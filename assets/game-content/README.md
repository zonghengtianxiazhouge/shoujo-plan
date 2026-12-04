# 桌面游戏内容目录（G0）

这是独立按需资源约定，不是第二套模拟或剧情系统。已有正式四人和场景保留在 `assets/life3d/`，不要复制模型到这里。需要时才创建分类目录；没有内容不需要占位文件。

|子目录|用途|
|---|---|
|models / animations / textures|模型、骨骼动画、贴图|
|portraits / backgrounds / cg|立绘及表情差分、背景、CG|
|bgm / sound / voice|音乐、音效、语音|
|live2d|预留模型、贴图、JSON；本期不含 Live2D 运行时|
|story / config|数据脚本及内容配置，只接受 JSON，不执行代码|

构建从明确允许的分类和扩展名生成资源清单，包含相对键、类型、尺寸和 SHA-256，渲染层用 `contentAsset(family,file)`、`fetchGameAsset(key)` 按需读取。大型二进制用此目录自己的 Git LFS 属性；正式存档和模型密钥都不属于游戏内容，不得放入。授权未确认的第三方美术不得入库。Web 原直开包继续只包含目前其构建器明确打包的内容。
