# 看见澪的日常

开局是周日 18:00。澪会在书桌前准备第二天的课。点「手部」看她握笔、落笔和抬笔；切回「陪伴」能看见她和窗外的天色。你仍然可以发消息、调整时间，或干脆只开着画面。镜头不会给澪下命令。

## 打开游戏

完整试玩包：先解压，再双击 **启动3D.cmd**。需要 Node.js 24 和支持 WebGL 2 的桌面浏览器。不需要安装 Blender，也不用下载贴图、登录或填写密钥。游戏期间保留启动窗口。若浏览器没有自动打开，访问 [本机生活观察](http://127.0.0.1:4176/life.html)。其他系统在解压目录执行 `node tools/serve-town-model.mjs --3d`。

- 「3D / 文字」切换的是同一局。右上可全屏、切换高清与流畅。流畅模式降低分辨率和缓存，关闭动态阴影、景深和真实倒影。没有 WebGL 时可以切文字。
- 同场名单只列实际在场者，临时人物没有正式外貌。浴室隐私镜头只看关着的门。
- 「设置 → 存档」可导入以前的正式手动档。直接打开 `dist/index.html` 仍是不依赖服务的单文件文字游戏。`file://` 和本机网址缓存分开，搬进度用手动档。相同端口的本机游戏只开一个标签页。
- [动作检片室](http://127.0.0.1:4176/studio.html)不读档。默认看「两分钟片段」，点「换一组」重新抽取，或切到「单个动作」。暂停后拖动时间条可以检查手指和笔尖；拖动画面转动视角，滚轮缩放。其他三人的家只在检片室用澪量尺度。

从仓库准备离线包：安装 Git LFS、Node.js 24，获取完整资源后执行以下命令。拷走整个 `dist/少女计划` 即可；源代码和 node_modules 不用随包带走。

```
git lfs pull --include="assets/life3d/**"
npm ci
npm run pack:3d
```

## 修改角色、环境和映射

- [角色绑定和表情](../assets/mio-life/rig.md) · [动作、精度和道具](../assets/mio-life/motions.md) · [V3 环境与导出](../assets/town-v3/export.md)。编辑角色需另取 `assets/source/mio.blend`；仅重新生成场景才需要 [V2 总工程](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/28)。
- [实时资源](../../assets/life3d/)：角色动作清单 `motions.json` 版本 2，场景清单 `places.json` 版本 1。单位米，+Y 向上，角色默认朝 +Z，转角为绕 Y 轴的弧度。地点别名共享 GLB 和缓存；每个锚点有脚点、朝向、相机位置、目标、视角，步道附路径，互动位可有同伴座位。
- [只读接口](../../src/observation/town.ts)从模拟器复制行动 ID、序号、起点、当前段起点、继续执行时的截止、进度、设施、同伴和路段。公开观察数据含时间和天气，不含决定理由、背包、未来计划。物件、分组及情绪仍由正式引擎决定。
- [动作选择](../../src/life3d/catalog.ts)按真实 ID 匹配，文字只负责显示。[两分钟编排](../../src/life3d/routine.ts)以人物、行动、开始时刻、序号、地点和轮次抽取一组手势，不使用模拟器的随机数。分钟级路线取局部跟拍段，长段可重复；步幅与脚步按真实秒同步。
- [播放](../../src/life3d/playback.ts)只显示当前行动。被喝水等动作短暂打断后，上一段可原位续播；回档或大幅快进按实际进度定位首轮，不保存动画时钟。60× 及以上略过起坐等过渡。行动结束即换片段，不会为了播满两分钟拖慢游戏。
- 玩家页面只注入一个观察组件。模拟器、存档格式和单文件文字包不依赖 Three.js。采用 [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) 以直接读取现有蒙皮、形态键、关键帧和道具，无需在浏览器运行 Blender；按地点加载，切走时释放过期资源。Three.js、类型包及开发依赖按 lockfile 固定。Three.js 的 MIT 声明随包附上。

## 查看实测

[长动作、游戏原速录像与更新后的性能](../assets/life3d/longform.md)

首版 3D 的场景与整夜运行记录：

[游戏与动作录像、测试记录](../assets/life3d/validation.md) · [17 个场景逐项检查](../assets/life3d/scenes.md) · [行动覆盖与回退](../assets/life3d/coverage.md) · [帧率、载入和内存](../assets/life3d/performance.md)

资产供项目内部非商业使用。角色来源于 [PR #25](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/25) 的用户 Tripo 模型，后续加工未改变原授权边界。动作、道具、视频银幕、纸物、招牌和商品包装为项目制作；没有使用第三方动作包、品牌图或商业影片，也没有分发字体文件。
