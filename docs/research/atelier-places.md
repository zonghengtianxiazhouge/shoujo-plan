# 汐风日记 · 公寓、沿街与校园

在游戏的「镜头与画面」选 **增强光影**。高清、流畅仍用原始资产。最适合先看澪在家预习的傍晚，再比较夜晚的书桌、窗边、商业街和学校。独立看景入口不读取游戏存档，随时可暂停、切换天气或比较画质。

## 本次取舍

基于 `codex/street-modeling-handoff` 的 `8fe93f7`。按项目所有者要求重新设计澪的房间；加强生活痕迹、逆光和时间感，保留可交互物件的坐标与动作。目标是能在日常镜头里持续成立的动画电影质感。外景只用模型，不用生成图、全景底图或面向相机的景片。室内的相片、书脊、手帐和宣传栏仍使用 `tools/town-art/atelier/media` 中的印刷材质。

| 物理文件名 | 对应游戏空间及变化 |
| --- | --- |
| room | 澪的公寓：新窗墙、阳台、书桌与椅、床架、灯具、木地面和厨房细节；沿用动态寝具、浴室、原有操作点和部分起居设施。 |
| street | 住宅路、商业街共用。青庭写真馆取代对街第六处立面，调整近侧咖啡店、自动售货机和花木。未新增可进入的店内地图。 |
| classroom / library / canteen | 教室、图书室、食堂的窗景、书籍、社团宣传与布置。 |
| field / rooftop | 南门、操场和天台。保留校门开合和跑道，增加花木、看台细节、天台花箱。 |

### 青庭湾和街景的建模约束

- `tools/town-art/atelier/bay.py` 在 Blender 里建出坡地街区、港口、悬索桥、灯塔、船、树、远山、海面和积云。五个临海场景分别放置同一套透视压缩的微缩模型，不是新增的可步行地图。积云在 Blender 中合并体素、平滑并减面。沿街和操场另有一圈积云。
- 海湾六类网格用顶点色，不带 UV 或图片；`src/life3d/atelier-bay.ts` 在真实表面上计算日照、夜灯、雾、反光和浪花，云随风移动。天空只作天光、星点和日轮。增强档下不再叠加普通档的程序云。
- `lettering.py` 生成招牌的铸字、徽标和橱窗小浮雕。街道、操场和天台的增强 GLB 不得包含任何图片。导出时校验图片数量、海湾分组、顶点色和三轴范围。外景制作使用本机日文字体 `C:/Windows/Fonts/YuGothB.ttc`，也可以设置 `ATELIER_FONT` 指向支持日文的字体；运行时无需字体。
- 检查视差：在看景版选「青庭湾 → 阳台左端」，暂停后按右箭头换到「阳台右端」。两镜同一时刻、同一朝向，沿 X 平移 2.99 米。对照电线、树枝、岛上鸟居与远山的相对位置。

七个 `assets/life3d/places/*-art.glb` 合计约 224 MiB，由 `src/life3d/atelier-list.ts` 同时供游戏、桌面清单和打包工具读取。它们是与基础模型成对使用的可替换场景层。运行时一次只挂载当前场景的增强层；`atelier-lot.ts` 只裁剪渲染副本，退出时恢复。桌面、地面和书桌背墙的近场遮蔽从静态模型投射半球射线生成。桌边轮廓光、窗光、泛光、风、雨和动态阴影由 Three.js 绘制。高动态泛光和光束依赖 WebGL 2 浮点颜色缓冲。增强档的模型与绘制成本较高；没有承诺最低帧率。

## 继续制作

从仓库根目录执行。Node.js 24 和已有依赖可直接启动。使用 Git LFS 的检出需先取得完整资源。生成和导出分别用新的 Blender 后台进程，实测 5.3.1。以房间为例：

```text
blender -b --factory-startup --python-exit-code 1 -P tools/town-art/atelier/build.py -- room
blender -b --factory-startup ../模型/room.blend --python-exit-code 1 -P tools/town-art/atelier/export.py
```

第一条按同名 Python 脚本**重新生成**可编辑工程，默认写到仓库上级的「模型」，本次用 `ATELIER_OUT` 指向「立体外景/模型」，复用时将第二条路径相应更换；手改后直接执行第二条，不再运行第一条。保留工程名，导出按工程名写入对应的增强 GLB。保留需导出的对象的 `atelier` 自定义标记，定位参照层不重复导出。修改静态布局时应同步更新遮蔽图和冲突区域。坐标按游戏米制 X・Y 高・Z，制作层转为 Blender 的 (X, −Z, Y)。美术修改不改变导航和人物绑定。

## 检片与打包

```text
node tools/life3d/atelier-pack.mjs
node tools/life3d/atelier-smoke.mjs
node tools/life3d/atelier-inspect.mjs 实拍 1920 sunset wide window left right pan panRight panNight night kitchen studio2 cafe class library roof
node tools/build.mjs --3d
node tools/life3d/pack.mjs
```

- 看景工具：`dist/汐风日记/看场景.html`，与同级「画面」目录一起使用，可指定自定义输出目录。暂停时换时刻或天气保留人物动作进度。按 H 清屏；拖动旋转，滚轮缩放，双击复位。看景版中「看原版」切到**高清**，镜头保持一致。全景及写真馆特写为检片机位，不改正式生活路径。
- 检查脚本需要 Playwright Chromium。实拍脚本输出至仓库上一级指定目录，附带相机、动作及渲染诊断 JSON；`ATELIER_BEFORE=1` 对比基础高清。对比旧分支的增强光影则需使用旧版引擎和相同相机参数，不能把高清当作旧分支增强光影。
- 游戏包：`dist/少女计划/打开3D.html`。已在隔离的 Chromium 会话中从开始进入增强模式，看到澪在公寓书桌预习。看景版实测暂停、同机位高清/增强、夜景、雨天、阳台平移、跨地图返回及恢复播放；另检查了做饭、整理床铺、睡觉和隐私机位。已跑 TypeScript 两个工程、Web 构建、打包和桌面资源清单；未构建 Windows 安装程序。浏览器报告原页面 CSP 的 IPv6 本地地址条目无效，不影响本次离线读取。
