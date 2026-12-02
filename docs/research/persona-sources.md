# 人格卡源码对照

基线为主线 0cb9d5e。P4 已验证的来源、召回与增量日记沿用[原研究](p4-implementation-sources.md)；本轮研究聚焦交换格式、表现层和评测。下表依据 Dot 的独立源码阅读及 P4 已核查的固定提交。没有引入第三方运行依赖、角色文本或提示模板。

|项目与版本（链接固定提交）|许可|源码中的机制|本项目取舍|
|---|---|---|---|
|[CCv2 · 2.0](https://github.com/malfoyslastname/character-card-spec-v2/blob/8083fb388615ccbce768e97cbbd49d2b3214632c/spec_v2.md#L122-L165)|该版本根目录未见独立许可|作者注释与模型字段分区；卡可覆盖系统及历史后指令，激活世界书|借字段分区。外卡没有系统消息和知情授权。|
|[CCv3 · 3.0](https://github.com/kwaroran/character-card-spec-v3/blob/f3a86af019fbd99f788f7a1155f399655b34ab35/SPEC_V3.md)|MIT|版本、昵称、来源、素材、群组问候分字段|来源属作者元数据。素材来源不能授权使用，问候不能充作共同经历。|
|[SillyTavern · 1.19.1](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/openai.js#L1101-L1133)|AGPL-3.0|示例对话整组计费和插入|成组裁减，给实际输入、处置与身份留预算。关键词命中不能打开秘密。|
|[RisuAI · 导入](https://github.com/kwaroran/Risuai/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/characterCards.ts#L1024-L1056) / [组装](https://github.com/kwaroran/Risuai/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/index.svelte.ts#L831-L852)|GPL-3.0|交换层解析多类资料，生成时再按位置组织|语言演示独立成组。禁止世界书、宏、脚本与历史后提示参与运行。|
|[RP-Hub · 内置内容](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/built-in-content.js#L59-L86)|CC BY-NC 4.0|作者工作台生成固定卡，摘要有单独的消息来源与分支|取作者档案与运行帧的边界，不做逐轮模型摘要。|
|[Generative Agents · 反思来源](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/reverie/backend_server/persona/cognitive_modules/reflect.py#L37-L58)|Apache-2.0|聚合若干记忆节点，保留支持推断的引用|证据来自角色实际经历。反思推断不能自行成为特质或事实。|
|[CharacterEval · 按样本展开维度](https://github.com/morecry/CharacterEval/blob/c3d44a6fc1790cc8c4b2fd7c01f0c72930655e0c/transform_format.py)|MIT（代码）|用样本 ID 选适用指标，一次输出可参与多个评测维度|分别记录事实错误与表达质量；同一输出的多项评分不能增加样本数。保留整段原话，避免截去后半句后遗漏越界。|
|[InCharacter · 采访与评审](https://github.com/Neph0s/InCharacter/blob/f554202a94d4a83dc5407245bb18981899e872e6/code/personality_tests.py#L187-L227)|MIT（代码）|先保存开放式回答，再由独立评审处理|用具体情境测立场，保留原话和位置交换；不引入心理诊断、原角色文本或权重。|
|[FastChat · 双向成对判断](https://github.com/lm-sys/FastChat/blob/587d5cfa1609a43d192cedb8441cac3c17db105d/fastchat/llm_judge/common.py#L313-L350)|Apache-2.0|同一对回复交换位置并保存两次判断|两份独立匿名表，分别合并事实和语气维度；换位分歧单列，不强行裁出赢家。|

## 可检验的推论

短卡能否降低助手感、例句能否帮助弱模型，都需要本项目的真实答复。A/B 共享相同内容，B/C 只改变是否给可观察的表达倾向，C/D 只改变是否给虚构例句。低信任对比高信任的自主拒绝、旧事遗忘与成功召回、长期压力与当下愉快各有成对题。实时聊天只取当前 P2 状态和本次 P4 帧。示例只用于实验 D，不能写入记忆或成为可引用证据。
