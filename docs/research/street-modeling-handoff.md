# 对街建模交接：原商业街六栋

这一分支接入的是已在正式 3D 入口实跑的对街六栋，不是把独立试玩的 HTML 塞回游戏。原街道 GLB、道路和绿化、近处咖啡店、澪、路线、天气逻辑与存档都不变。「增强光影」下才显示新增的橱窗、招牌、楼上窗和退台、两处后排屋面与一小段后院高差。后院只是景物，不新增入口或路径。

## 从哪里接手

| 路径 | 用来改什么 |
| --- | --- |
| `tools/life3d/facades/build-night.py` | 六店陈列、招牌和店名、退台、后院及后排；六个原地块中心 x = −12、−3、6、15、24、33 m，门面朝 −Z。 |
| `tools/life3d/facades/build-facades.py` / `far_survey.py` | 原 R10d 基础立面、窗槽、屋顶锚点与真实 GLB 校对。通常只改前面一项。 |
| `src/life3d/far-street-facade.ts` | 局部材质、受光和原雾衔接。店招横坐标沿 −X，从街面看才正读。 |
| `src/life3d/packed-facades.ts` | 生成后的地图补件。约 0.5 MB 普通文本，勿直接手改。 |
| `src/life3d/stage.ts` | 挂载与销毁。独立的渲染装饰，不进原场景模型的碰撞、拾取和路线根；仅增强光影且非隐私镜头启用。 |

已接入的是 9,300 条装饰三角形，包含旧 5,914 三角的底层。较早的「便利店街角 R2」偏近景材质与澪同框；Amaoto「坡道小镇」是画风、雨地和屋顶研究。两者都是独立样板，不是此分支的底图或后续整套替换项。

## 重建与试玩

1. 用 Node 24，恢复当前工程的真实资产，不能把 Git LFS 指针当 GLB：

   ```sh
   git lfs pull --include="assets/life3d/**,assets/game-content/**"
   npm ci
   npm run typecheck
   npm run pack:3d
   ```

2. 双击 `dist/少女计划/打开3D.html`，或在独立本机浏览器配置下用包内 `启动3D.cmd` / `node tools/serve-town-model.mjs --3d` 进入主游戏。澪到商业街后，在游戏画面的「镜头与画面」切 **增强光影 → 自由观察**；在咖啡店外沿向右旋转，可见对街。高清和流畅保持原画面。分支不含试玩专用 Windows 隔离包装；正式 Electron 构建测试请使用独立资料目录，不拿原自动存档当测试档。
3. 要继续建模，生成器需要 Python 3、NumPy（验收 2.3.5）、Pillow（验收 13.0.0）及 Noto Sans/Serif CJK Bold 两份 TTC。Debian 可用系统 Noto CJK 字体，其他系统传 `--fonts-dir`。先 `--check` 对照目前提交；修改陈列后用 `--output` 输出到新文件，人工审过再替换 TS。只有确实修改了更早的基础立面代码才传 `--edit-base`；原 GLB 的 SHA 仍然强制校验。

   ```sh
   python3 tools/life3d/facades/rebuild.py --check
   python3 tools/life3d/facades/rebuild.py --output /tmp/packed-facades.review.ts
   ```

   已知生成锚点：`street.glb` SHA-256 `176970f459fa241863b6a4fa23147e3a7cf4179f742c1bed2c2c767de7279133`；当前生成 TS（LF）SHA-256 `fcba26fea3abd8cfe81489f3b1e3076495060e1ffbe168e7147cf781997e6029`。不同 TTC 字体版本会改变招牌蒙版，不能混用后声称逐字节重现。

## 已验证的边界

在正式主线 `ecb19b1ea47a409c74477d86970f0564db44ede2` 上，标准 3D 浏览器实际晴雨帧、原高清与流畅回归、同一世界/时钟/日志手动存档往返、地图来回及 1× 步行到原超市均已测试。Windows x64 曾完成构建并核对 PE、入口与内嵌资源，**没有在 Windows 实机启动，也没有独显帧率实测**。这里不存传输截图、试玩压缩包、个人档、依赖或另两套街景的模型。
