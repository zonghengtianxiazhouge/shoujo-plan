# 四个项目里，哪些机制适合少女计划？

**优先复用思路，不接入四套运行时。** RP-Hub 解决“这段回忆从哪里来”，SillyTavern 解决“提示词装不下时先留什么”，RisuAI 解决“什么时候值得压缩”，Mem0 解决“先查谁的记忆，再怎样排序”。四者都不能替 P3 决定“小弦当时是否知道”。本次实验只向 OpenAI 发送虚构校园样本，没有安装或运行第三方项目。

## RP-Hub：回忆要能翻回原话

- [固定卡的实际构造](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/built-in-content.js#L59-L86)只拼名字和人格；用户偏好与开场信息边界另有独立提示。这给了 A 一个公平的起点：不是空系统提示，而是可用的角色卡。B 以后再追加世界生成的状态块，不把每次心情变化写回人格设定。
- [摘要任务与来源绑定](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/app.js#L4991-L5064)：目标轮和最多三轮背景一起送给摘要模型，但只总结目标轮；任务带角色、故事分支、源消息 ID、抽取代次。旧轮插入背景可以消解“它”指什么，但不应被当成又发生一次。我们可把角色、时间线、来源和获知时刻固定在派生记忆上，纠正旧话时回查原句，不覆盖 P3 事实。
- [增强召回](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/app.js#L5375-L5463)先匹配当前嵌入配置，为摘要批量建索引；运行时以最新用户句算向量，先按余弦阈值筛，再按相似度取有限条，最后按对话顺序交给表达层。[注入片段](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/data-services.js#L389-L413)包含原用户句、摘要与记忆号。分支与抽取代次在异步返回时重查，避免切线后旧结果串进来。相似度能定位片段，不能证明内容真实。
- [按需查原话](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/app.js#L5475-L5560)不一定用向量：按关键词和整句命中排序，排除系统消息与记忆注入，只返回带轮次、说话者的有限节选。适合当作“程序没找准时查一下”的对照，而不是让模型浏览整个存档。[用量收集](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/api-utils.js#L247-L307)与[按任务记录](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/assets/js/app.js#L1385-L1395)提醒我们把表达、摘要和查询的成本分开算。
- [许可：CC BY-NC 4.0](https://github.com/STA1N156/RP-Hub/blob/9124647ff45842e55c95048d34433ec54485e6da/LICENSE)。只借鉴设计；不搬角色卡、提示词、素材或实现。

## SillyTavern：先给必需信息留位置，再装历史

- [角色与场景的槽位](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/openai.js#L1367-L1409)将人格、描述、场景、世界信息分别组装；[预算分配](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/openai.js#L1185-L1244)先留控制提示空间，[工具与历史](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/openai.js#L1040-L1077)把调用和结果视为一组，装不下就不能只留半段。对本项目，身份、这轮用户原话、已经结算的回执优先；旧对话最后竞争空间。槽位优先级不能替代可见性检查。
- [世界书扫描](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/world-info.js#L4709-L4744)按上下文比例算预算，还能设绝对上限。适合根据当前谈话激活设定，不适合拿关键词命中作为“人物知道秘密”的条件。
- [主模型摘要写回前的检查](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/extensions/memory/index.js#L707-L752)记住最后覆盖的消息位置，生成期间上下文变了就不写；[写回位置](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/extensions/memory/index.js#L964-L995)与消息关联。我们应按角色新增经历取增量，并把摘要看作可丢弃、可追溯的派生文本，不另存一份世界。
- [许可：AGPL v3](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/LICENSE)。不引入其前端、预设或服务端。

## RisuAI：把摘要的成本和记忆槽的成本分开

- [HypaV3 的压缩触发](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/hypav3.ts#L210-L299)扣除已被摘要覆盖的聊天；有摘要或超窗才预留记忆空间。超过上限后压到比上限更低的目标，避免每多一句就再压一次，并保留最近的查询消息。若连最低保留量都装不下，代码显式返回错误。[子模型调用](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/hypav3.ts#L1685-L1759)能与聊天模型分配不同；[批任务限速](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/hypav3.ts#L384-L423)区分并发和每分钟请求。一次推理看似省 Token，别漏掉形成摘要本身的调用。
- [选入顺序](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/hypav3.ts#L506-L558)先给标为重要的摘要扣实测 Token，再给近期与相关片段划份额；[余量随机抽取](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/hypav3.ts#L811-L855)不适合直接搬进确定性模拟。少女计划可让 P3 单人日结提供锚点，保留相关原句和既有承诺，不用随机旧事凑满配额。
- [孤儿摘要清理](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/hypav3.ts#L1647-L1665)按该摘要的来源是否仍是当前聊天的一部分来判断；[向量缓存键](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/src/ts/process/memory/contextualEmbeddingCache.ts#L9-L34)含供应商后缀、版本与分块位置。日期相同、文本相同，都不足以跨角色或跨读档分支共享主观记忆。
- [许可：GPL v3](https://github.com/kwaroran/RisuAI/blob/edcd687e2f9371cf59d717ce308e6f50dc3a201b/LICENSE)。不引入其记忆运行时、向量模型或界面。

## Mem0：范围在搜索前限定，写入和“说已写入”分开

- 固定版本的同步 Python OSS 路径不等于旧教程里的通用“增删改”循环。[实际写入](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L920-L961)读取会话近十条和范围内最多十条旧候选，给模型局部短编号，执行一次增量抽取；随后[批内/已有去重及持久化](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L1007-L1097)只把存储层真正确认的新增记录写入返回结果及历史。适合提取可追溯的主观印象；剧情结算仍应由 P2/P3 处理。
- [搜索范围校验](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L1453-L1476)至少要求用户、代理、运行实例中的一种；[混合检索](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L1642-L1701)先在过滤范围内向量过采样（候选数至少 60），结合后端支持的关键词分数与实体加权再排名；[可选重排](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L1509-L1523)是额外步骤。本项目需要的范围更严格：时间线 **且** 角色 **且** 当时可知。先限定再选；全世界检索后删名字仍可能让秘密影响顺序。
- [模型、嵌入、存储与重排适配器](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/utils/factory.py#L35-L86)及[分立工厂](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/utils/factory.py#L152-L247)让搜索策略与服务商分离。我们的试验只需“生成”和本地“搜已知片段”两个入口。短原话和专名先用本地词面基线；只有同义改写造成真实漏召回，再花额度试向量或重排。
- [许可：Apache 2.0](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/LICENSE)。本轮没有复制代码，也没有把 Python 服务作为离线 HTML 的前置条件。

## 这些发现怎样进实验

固定卡是最小基线。动态卡只从同一校园运行取状态；无遮蔽的世界简报仅作泄漏对照。记忆用同一批虚构对话比较原文、摘要、程序检索和模型查原话；“知道是谁告诉我的”“知道停课”“知道为何停课”分开出题。具体效果与不成立的假设见[真实模型实验与架构建议](p4-expression-memory.md)。
