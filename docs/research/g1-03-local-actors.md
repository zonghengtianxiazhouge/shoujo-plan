# G1-03 演出演员 · 后续集成说明

这是依赖 G1-01/02/04 的独立代码切片。不开启世界演出、正式游戏开关和 Windows 打包资源；不触碰 R 系列、存档或模拟。**已有澪/莉奈 GLB 与真正 Live2D 不是同一件事**：GLB 是过渡演出，真实模型仍须原创分层、绑定、导出和实机验收。

## GLB

`createGltfPreviewCast` 使用当前仓库原资源键 `life3d/mio.glb` 与 `life3d/characters/rina/rigged.glb`，无需再存一份。数据声明 `renderer: "gltf"`，预览选择适配器并将告警回传界面。适配器只读取可信映射里的资源，拒绝额外网络依赖、LFS 指针。语义动作映射到已存在的骨骼动画；无声台词不处理口型。澪可映射现有六情绪，包括中性；莉奈没有脸部形态键，只支持身体动作。未知动作保留已有有效姿态，缺失模型显示姓名并继续对白。两人图层及手机构图为开发预览，不代表正式美术。

## Cubism

`createLive2DPreviewCast` 不依赖 SDK；若无已配置的私有 SDK 和批准形象则回退到姓名。 `cubism-r5-runtime.mjs` 是运行桥，由独立的试验构建注入。 `createPinnedCubismReader` 只读取当前已锁定的演员资源，并检查实际字节长度、SHA-256。桥在创建 WebGL 或 Cubism 模型前，逐演员核对完整 catalog、场景 pin 和相对路径映射，并对实际 model3 应用 G1-01 的 `assertCubismModelFiles`。所有被 model3 引用的文件、包括展示元数据和本幕未用的表情/动作，都验证实际字节；内存只留本幕会用的部分（单演员预览上限 128 MiB、16 张纹理）。脚本不能指定协议、磁盘路径或跨演员依赖。作者仍只写语义名称。角色的 Model3/MOC3、纹理、表情、动作、物理/姿势语义映射和已同意的来源另入资产清单，不在本方案中默认假定存在。口型没有实现配音同步。

**私有开发者准备：** 匹配官方 Web SDK `CubismSdkForWeb-5-r.5.zip`，由已授权者从原站取得并解压到仓库外。2026-12-05 的验证用的是项目所有者接受官方协议后取得的官方 R5，仅用于内部测试。运行 `node tools/presentation/cubism-r5-provision.mjs <SDK-私有解压目录> <SDK-官方ZIP文件>`。工具只读，拒绝缺失文件、错误版本、漂移校验、指定目录中的符号链接；同时校验官方 ZIP、Core、59 个 Framework 源码、13 个着色器。正常构建不运行此步骤，也不下载 SDK。完整散列写于 `CUBISM_R5`。另有独立验证使用官方 Samples `ed1e0b714826d92469b9e51cacc3346f4e393f03`、Framework `d4da0aa07e47d2c1e4f5fa7ea6047861ea5e5d0b`。

开发预览 build 使用 `prepareCubismR5(...).plugin` 把原桥打入自己的独立预览 bundle。宿主从同一校验结果提供固定 Core 脚本和且仅有的 13 条 `/g1-cubism-local/shaders/<固定文件名>`；仅可信预览文档可以加载，普通游戏不引用。Framework R5 着色器无逐 GL 上下文剔除 API；桥只在这个精确锁版中调用官方 getter 释放编译对象，并移除该上下文表项，避免演员离开又重入时保留旧 GPU 资源。关闭演员同时清理 R5 offscreen pool，否则真实复现了重播首次绘制引用已删除 framebuffer 的 1282 错误。每一帧使用官样的 start/end/offscreen 清理次序。每演员拥有独立画布与运行时；场景会话拥有取消信号，宿主拥有时钟并在离场、重播、切出与取消时释放。实测单演员存活期间三项计数（活动模型、着色器上下文、离屏上下文）保持 1/1/1，退出或中止异步载入后为 0/0/0。取消实验在真实官方纹理解码后主动阻塞递交：确认已有 SDK 运行实例与其 shader 上下文，然后退出并让解码任务继续；最终连实际 ImageBitmap 也释放，不发生迟到绘制。未登记元数据、借另一演员资源替换依赖，以及已登记但没有实际字节的资源，都在创建 WebGL 前失败。

## 集成要求与边界

- G1-02 预览挂载入口已接入 `setScene`、`setPaused`、`setReducedMotion`；回顾、设置、后台切换和减少动态都会通知演员。 `createNativePreviewCast` 只供独立开发夹具、按当前预览场景的可信模型键和资源散列选择适配器。未配置或不匹配时降级为登记立绘/姓名。默认作者静态 HTML 和正式客户端不变；未验证混合美术效果。
- 正式 Electron 协议当前可通过白名单读取标准角色资源，但不会默认服从 `/g1-cubism-local` 的 Core JS 与 13 个着色器；本切片**未**改协议、开 IPC、放宽 CSP 或装包。后续只批准固定开发入口、固定 Core/Bundle 哈希与固定着色器条目，并跑真实 Windows ZIP 双击离线验收。不要发给普通玩家或启用全局动态加载。
- SDK、Framework 构建物、着色器、官方样例与其截图仅在授权的私有开发验证保留。本切片不包含这些文件或许可原文；不授予第三方资源发布权。是否发行需要单独核定适合的产品/SDK/角色素材许可。
- GLB：现有可信字节在 Chromium 141 + SwiftShader 断网运行，测实双人骨骼、语义动作、近景、停帧、移动尺寸、退出重开、缺失或取消加载和资源释放。Cubism：同一环境的官方 Ren 样例实测动作、表情参数与像素变化，以及真实重复装载、解绑、释放后无演员像素；它不是澪，也不是 Windows Electron 完成凭据。

## 复验入口

`node --test tests/presentation-schema.test.ts tests/presentation-playback.test.ts tests/presentation-cubism-boundary.test.ts` 不需艺术资源。

私有条件具备时运行：

```sh
node tools/presentation/verify-native-preview.mjs --mode gltf --assets <私有作者包的prototype/assets目录> \
  --chromium <本机Chromium> --out <仓库外的私有证据目录>
node tools/presentation/verify-native-preview.mjs --mode live2d --assets <官方Ren样例目录> \
  --sdk <私有SDK解压目录> --archive <官方SDK压缩包> \
  --chromium <本机Chromium> --out <另一私有证据目录>
```

演出剧本是短测试夹具，不是 G2-01 剧情。浏览器确实断网，按固定本地白名单双重验证资源、测试实际播放器字幕和画布；两种适配器都测了菜单/减少动态/恢复、近景/下场/重开和静态回退。私有运行输出不提交。
