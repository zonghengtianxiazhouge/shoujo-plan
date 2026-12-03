# R2 源码取舍：把风格示例与角色记忆分开

核查日期：2026-12-03。工程起点是已经合入 R1 #52 的
[main @ de081b5](https://github.com/zonghengtianxiazhouge/shoujo-plan/commit/de081b5a09d219f936e65f54040be407fc3e4edf)。
设计依据：[动态人格架构 v0.2](https://chatgpt.com/space/page_f2398e91999c8191948782012de1671a)、
[复用清单](https://chatgpt.com/space/page_1db8917792cc8191858f87f7c8047df4)、
[朝仓澪文学原案 v0.1](https://chatgpt.com/space/page_d6b639fb1dcc8191b993c094d9fb6179)。

## SillyTavern：先分区，再为每区决定顺序和费用

固定版 [82b64a4 / release](https://github.com/SillyTavern/SillyTavern/tree/82b64a45c34facbc98ff4b9f33c067d3ccab6a17)，根许可证
[AGPL-3.0](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/LICENSE)。

| 阅读入口 | 源码所见 | 对本项目的取舍 |
|---|---|---|
| [world-info.js：扫描和预算](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/world-info.js#L4709-L4750)、[激活与递归](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/world-info.js#L4996-L5106) | 从对话和获准参与扫描的注入材料找条目；有角色过滤、触发概率、分组、递归和按上下文比例限制的世界书预算。结果按前置、后置、深度、例句等槽位分发。 | 借用“过滤→排序→预算→装槽”。角色有权知道比关键词命中更早；例句不递归激活情报，不导入正则、宏或概率检查。 |
| [PromptManager.js](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/PromptManager.js)、[openai.js：提示词组装](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/openai.js#L1185-L1262)、[整组例句](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/openai.js#L1095-L1133) | 容量先为控制提示预留；角色描述、人格、场景、历史各有槽位；整组对白放不下就不插入。 | 保留系统约束、人格核心、来话和事实回执；语料独占虚构槽位，不作为真实对话消息或证据编号发送。 |
| [memory/index.js：形成摘要](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/extensions/memory/index.js#L681-L825)、[摘要注入](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/extensions/memory/index.js#L947-L971)、[vectors/index.js：索引前可摘要](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/extensions/vectors/index.js#L440-L486) | 聊天扩展按摘要窗口压缩历史，结果按所选深度/角色注入；向量模块还可在索引前单独摘要。 | 摘要适合节省窗口，但摘要文本不能晋升为世界事实。继续使用 P4 本人召回和日记摘要的来源锚点，本轮不加摘要模型调用。 |

## RisuAI：检索次序可以和实际注入次序不同

固定版 [600e4b4 / main](https://github.com/kwaroran/RisuAI/tree/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb)，根许可证
[GPL-3.0](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/LICENSE)。

| 阅读入口 | 源码所见 | 对本项目的取舍 |
|---|---|---|
| [characterCards.ts：卡片导入](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/characterCards.ts#L1020-L1108)、[exampleMessages.ts](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/exampleMessages.ts)、[index.svelte.ts：计入样例费用](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/index.svelte.ts#L819-L846) | 把描述、人格、样例、历史后指令和世界书映射到内部字段；样例解析为角色消息，计入预算后放在真实历史之前。 | 保留作者档案与运行时结构的区分；样例只做数据，不复刻外部消息、角色标签替换或可执行模板。 |
| [lorebook.svelte.ts：扫描](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/lorebook.svelte.ts#L75-L149)、[预算与注入](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/lorebook.svelte.ts#L573-L652)、[提示词最终组装](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/index.svelte.ts#L1464-L1528) | 候选可由模式词/修饰符或递归触发；先按优先级选取能放进预算的整条，再按注入顺序排列，并在最终包装时测总 token。 | R2 先按人物、关系和情绪过滤，再按意图/场景排序；沿用发送副本的总预算，例句先删，不能挤走角色核心。 |
| [hypav3.ts：压缩窗口](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/memory/hypav3.ts#L1020-L1067)、[摘要选择](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/memory/hypav3.ts#L1223-L1296)、[来源失效](https://github.com/kwaroran/RisuAI/blob/600e4b40bd8a6fb09fbcc6ee569c758c35e959eb/src/ts/process/memory/hypav3.ts#L1639-L1666) | 为记忆预留一段窗口，超限再按批压缩并留近期消息；可选重要、近期、相似等摘要，每条保留源消息 memo，源消息消失则移除摘要。 | 可追溯来源值得保留；不搬入第二套压缩、向量索引或随机抽样。P4 已有角色、时间线、回忆检定和证据边界。 |

## Character Card V2 / V3：交换格式不等于角色的认知权限

- [V2 @ 8083fb3](https://github.com/malfoyslastname/character-card-spec-v2/blob/8083fb388615ccbce768e97cbbd49d2b3214632c/spec_v2.md#L31-L111)：从基本人物字段扩展出作者说明、系统提示、历史后指令、替代开场和内嵌世界书。世界书区分触发词、启用、插入顺序和可选预算等。固定树未见独立许可证文件，本项目不携带规范正文或类型定义。
- [V3 @ f3a86af](https://github.com/kwaroran/character-card-spec-v3/blob/f3a86af019fbd99f788f7a1155f399655b34ab35/SPEC_V3.md#L72-L125)（[MIT](https://github.com/kwaroran/character-card-spec-v3/blob/f3a86af019fbd99f788f7a1155f399655b34ab35/LICENSE)）：延续人格、场景、示例和世界书，增加资产、群组问候、来源及本地化作者说明等。世界书规范允许[预算与优先级裁剪](https://github.com/kwaroran/character-card-spec-v3/blob/f3a86af019fbd99f788f7a1155f399655b34ab35/SPEC_V3.md#L267-L294)和[深度装饰符](https://github.com/kwaroran/character-card-spec-v3/blob/f3a86af019fbd99f788f7a1155f399655b34ab35/SPEC_V3.md#L391-L450)。R2 仅借字段分层：外卡系统指令、宏、世界书脚本和声称的历史都没有运行权限。

以上只依据固定源码与规范做机制对照。运行时没有引入两项目的代码、依赖、文件或例句。真实成本与人物效果由[本项目对照](../../research/r2/README.md)验证。
