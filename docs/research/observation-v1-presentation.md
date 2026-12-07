# 观察主界面：同一场景里的三种演出

普通日常继续使用正式模拟给出的当前动作与实际送达的消息；本模块没有写世界或伪造对白的接口。重要互动只是短暂拉近同一个镜头；兼容时沿用角色现有的动作反馈，不能动时保留原姿；不扫描消息词义来猜事件是否重要，不修改倍率或角色意愿。

**试玩：** 在可观察的三维场景中打开设置 → 高级 → 《放学后的分工》剧情试演。它使用现有 G1 导演而非另一个游戏或 HTML 窗口：实际模型、教室、分镜、对白、音轨、插图、回顾、跳过和退出均为本地资源。两位角色之间的已有作者对白不需要、也不接受玩家代为决定；此入口明确是演示，不是“她们在当前世界真的见了面”。回顾只含本次已经读过的句子。不会补播离线剧情。

## 可复用接口和授权边界

`mountSceneExperience(observationNode, () => runtime.acquirePresentationHold("story"))` 返回：

- `important()`：仅表示已有批准的呈现信号。保留当前镜头状态，短时加强画面；私密、未显示、文字模式都不启动。
- `playSample()`：显式的独立试演，没有事实 ID 或结算权限。游戏保存不写试演的选择与结果。
- `present(record, catalog, isCurrent)`：供游戏中的**已注册**剧情使用；入口核对素材清单、剧本哈希与来源，游戏端以 `isCurrent(timeline, factIds)` 确认当前时间线内全部来源已实际发生并允许观察；加载完再检查一次。同一结果本次会话只播一次，拒绝 replay 模式。主线没有经批准的“某次相遇必然上演这篇校验剧本”映射，本次不新增。例句、传闻、玩家打字或普通 journaling 都不能发起正式演出。
- `dismiss()/dispose()`：取消未完加载，释放 GLB/材质/纹理、音轨、Blob URL、显示层和本次世界暂停令牌；不调用恢复速度、不改手动暂停。读档/离开/切模式/销毁走此接口。正式播放器的分支与任意跳句选择器不向玩家显示。
- `shoujo-observation-performance`：同步通知观察渲染器是否临时被覆盖，以免普通世界与剧情同时占用 GPU；不是游戏事件。

## 出处与版本

11 句文本逐字来自主线 `tests/fixtures/presentation/agreed.json` 的公开固定 NPC 分支（哈希校验另有测试），不是私有 Cubism 版本的 14 句。动作/脸部使用 `schoolGltfActors` 已经注册的能力；澪有形态键，莉奈这版 GLB 没有表情形态键，使用其真实已绑定的身体动作，不假装做出了面部变化。该入口展示游戏原有的三维原创演员，不宣称是 Live2D 验收。私有原稿、Cubism SDK/Core、未公开剧本都不在此变更中。

背景拍自本项目原教室 GLB，插图为单独布置和拍摄的分工表道具。音轨是自制的 21 秒琴音动机和 0.76 秒翻纸声；没有人声、第三方音乐、录音素材、外部网络或新依赖。四件小素材全部通过既有资源清单、MIME、SHA256 和离线校验，演员使用同包原 GLB，不重复存储。截图/声音是已存在于包内的艺术资源；样例不会向正式世界添加物品、笔记或生活事实。

## 验证和复现

```sh
node --test tests/observation-presentation.test.ts tests/presentation-playback.test.ts tests/presentation-schema.test.ts
node tools/presentation/verify-observation-stage.mjs <已解包的game-assets> <Chromium可执行文件> <输出目录>
```

浏览器验收读取两份真 GLB 并验证真实绘制和音频 playing、作者文本、取消/完成、权限以及资源销毁；受控的 hold 端口只用于验证调用契约，不代表原生 Windows、Cubism 或正式游戏虚拟时间均已验收。完整虚拟时钟和 Windows 仍以整合包对应记录为准。

可选美术重建：从根目录用 `node tools/presentation/art/render.mjs <life3d目录> <Chromium路径>` 和 `python tools/presentation/art/sound.py`（需要 ffmpeg）重建画面、声音。不同图形/音频编码环境可能改变字节摘要；发布新素材必须重新审阅视觉效果并更新清单，不能复用旧哈希。
