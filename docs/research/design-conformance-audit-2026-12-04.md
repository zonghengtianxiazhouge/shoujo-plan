# 全模块设计符合性审查 · 2026-12-04

> **归档说明（2026-12-07）：** 本文保留 2026-12-04 的审查或研究计划快照，不是当前开发优先级或验收结论。下文“当前优先”等措辞均指当时。[#54 的真实口语 A/D 补测](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/54)此后已合并；[#78](https://github.com/zonghengtianxiazhouge/shoujo-plan/pull/78)仅纳入暂停前已验收的工程成果，不表示研究重启，也未切换游戏正式默认。

状态：静态审查与后续研究清单。用户确认所有研究事项后续均须完成，当前优先 R2。不是已修复报告。
审查基线： [main@de081b5](https://github.com/zonghengtianxiazhouge/shoujo-plan/commit/de081b5a09d219f936e65f54040be407fc3e4edf)。归档时主分支已更新为 [fe82172](https://github.com/zonghengtianxiazhouge/shoujo-plan/commit/fe82172cf88da7cb09325fc1068ff4a3626d049e)，R2 #53 已合并但仍为实验。以下除明确说明外均是原基线的源码观察；未在新基线上复跑所有测试。P0/P1/P2 是本报告的重要程度，不是历史开发阶段。

## 审查原则

以 V0.2 完整设计基线、V0.3 P2、V0.4 P3、V0.5 P4、V0.6 P5 及 12 月 3 日最新玩家体验、四权和人格研究决策为依据。区分已定需求、待定参数、刻意缩小的实验范围与真正未完成的能力。不能因为存在字段、模块或测试就判定体验达标，也不能把待定建议当作已定缺陷。核心事实、权限、因果、时间、随机、存档和模型证据边界继续保留。

## A. 心理、人格、关系、自主意愿

| ID | 优先级 | 发现与证据 | 预期及后续 |
| --- | --- | --- | --- |
| A01 | P0 | [attributes.ts](../../src/life/attributes.ts)、[life-lab.ts](../../src/content/life-lab.ts)、[town/life.ts](../../src/content/town/life.ts)、[simulation.ts](../../src/content/town/simulation.ts)：长期心理、常态和即时层已经存在，但主要是 ease/joy；日结使用少数困境与恢复量的固定公式。 | R3：形成更有区分度的主观心理与事件累积机制；维度及参数须研究，不机械增加字段。 |
| A02 | P0 | [decision.ts](../../src/life/decision.ts)：效用、需求、人格、目标、惯性、环境筛选存在；通用行为选择没有直接消费近期主观评价和本人记忆。 | R4：相同外部事件在不同主观认知下产生不同选择，且保持可解释、可复现和资源约束。 |
| A03 | P0 | [relationship.ts](../../src/interaction/relationship.ts)、[interaction-lab.ts](../../src/content/interaction-lab.ts)：依赖增长限于预设倾听措辞与受控帮助完成，缺少一般经历的正负向评价。 | R3：信任与依赖分别演化，不以登录频率或单纯刷好感驱动。 |
| A04 | P0 | [daily.ts](../../src/interaction/daily.ts)：每天固定检查主动交流，话题主要为倾诉和分享收到的消息。 | R2 验证表达意图；R4 完成由经历、处境、意愿驱动的主动时机，离线只保存意图并重新判定。 |
| A05 | P0 | [conversation.ts](../../src/interaction/conversation.ts)、[work.ts](../../src/interaction/work.ts)：原正式流程收到来话后安排理解、表达。R2 已提供实验沉默和意图，但未接正式入口。 | R2：区分沉默、拒绝、延迟、正常回复及故障，并验证自然语言人格。 |
| A06 | P1 | [goals.ts](../../src/life/goals.ts)、[town/goals.ts](../../src/content/town/goals.ts)、[reflection.ts](../../src/interaction/reflection.ts)：每人三个动态目标候选，日记可提名，另有开局固定目标。 | R6：从经历和需求产生有意义的新目标；复用 P3，目标可调整或放弃而非强制行为。 |
| A07 | P0 | [persona.ts](../../src/interaction/persona.ts)、[goals.ts](../../src/life/goals.ts)、[settlement.ts](../../src/story/settlement.ts)：特质、习惯和兴趣已能变化，但限预注册特质和特定成长证据；R2 的作者档案/编译不等同完整人格演化。 | R2、R3、R5：区分长期人格、临时状态与信念形成，建立证据和可演化接口；正式设定不由实验数值替代。 |
| A08 | P0 | [r1-event-appraisal.md](../archive/r1-event-appraisal.md)、[r2-language-personality.md](../archive/r2-language-personality.md)、[player/runtime.ts](../../src/player/runtime.ts)：R1/R2 已合并的试验切片不等于正式玩家入口启用。 | 各 R 阶段必须另有正式集成门槛，不能仅以 PR 合并宣告完成。 |

## B. 动态故事与事件

| ID | 优先级 | 发现与证据 | 预期及后续 |
| --- | --- | --- | --- |
| B01 | P0 | [town/story-planner.ts](../../src/content/town/story-planner.ts)：模型菜单 10 项活动、5 条条件、2 类检定、2 项效果，图最多 6 节点、3 天。引擎能力不等于内容丰富度。 | R6：扩大可验证的语义组合与衍生事件，避免模型只是拼日程；不开放任意代码或事实写入。 |
| B02 | P0 | [story/runtime.ts](../../src/story/runtime.ts) register 先校验图、容量、因果引用，后续开启节点才作实际预约与选择；[queries.ts](../../src/story/queries.ts) 已有冲突处理。 | R4/R6：新事件注册时尽可能评估本人意愿、当前安排与确定的未来冲突；无法提前确认的延至适当时机，保留拒绝与改约。 |
| B03 | P0 | [graph.ts](../../src/story/graph.ts)：选择评分主要是基础分、单项特质、关系、预约冲突成本。 | R4：让本人对邀请及参与者的评价、相关经历、目标、心境参与，而非单项数值决定。 |
| B04 | P1 | [proposal.ts](../../src/interaction/proposal.ts)、[interaction/story-planner.ts](../../src/interaction/story-planner.ts)：模型可注册图、取消或延期特定未开始自建链；复杂修订、衍生与链间互动有限。 | R6：显式研究链间因果、合并/替换、变化后的重新规划，不能篡改历史或绕过正式危机保护。 |
| B05 | P1 | 现有因果账本和一次性检定已经实现，日结规划取有限事实和计划快照。 | R6：让有限且可信的历史用于后续故事演化；保留属性检定、种子、日志及客观事实与主观表达隔离。 |

## C. 长期记忆与认知

| ID | 优先级 | 发现与证据 | 预期及后续 |
| --- | --- | --- | --- |
| C01 | P0 | [memory.ts](../../src/interaction/memory.ts)：中文相邻双字、词与手工别名加权；缺乏对不同措辞同一概念的稳健语义检索。 | R5：比较语义检索与现有算法，优先低成本，禁止越权检索。 |
| C02 | P1 | 已有重要度、时间半衰、概率回忆和强化，但原文本条目不分模糊、沉睡、真正遗忘等认知状态。 | R5：研究部分记忆、线索唤醒、真正遗忘与长期印象的独立机制；具体分类原设计暂定，须验证。 |
| C03 | P0 | [daily.ts](../../src/interaction/daily.ts)、[work.ts](../../src/interaction/work.ts)、[speaker-knowledge.ts](../../src/interaction/speaker-knowledge.ts)：保存原话、经历、观察、摘要及说话者知情过滤，但持续演化的主观印象/信念不足。 | R5：主观认知档案，区分客观事实、转述、个人推断及信念；不能将推断升级成事实。 |
| C04 | P0 | [context.ts](../../src/interaction/context.ts)：成功召回主要进入表达冻结帧，决策与关系系统未普遍消费相关主观认知。 | R3/R4/R5：共享受权限约束的认知证据，避免重复随机抽样和重复结算。 |
| C05 | P1 | [town/diary.ts](../../src/content/town/diary.ts)、[round2-offline-diary.md](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/5b2e27013de1ee9839ce92272dc9474f9d05439b/docs/architecture/round2-offline-diary.md)：本地日记通常组合一两件预写素材，不产生主观记忆摘要；这是第二轮明确选择的离线方案而非违反该方案。 | R5：改善覆盖与主观发展，离线不调用网络、不补造经历，不破坏旧日记。 |

## D. 小镇、NPC、日常生活

| ID | 优先级 | 发现与证据 | 预期及后续 |
| --- | --- | --- | --- |
| D01 | P1 | [cast.ts](../../src/content/town/cast.ts)、[life.ts](../../src/content/town/life.ts)：四名核心角色共用大量生活行为，差异主要由特质、初值、兴趣、局部日程提供。 | R4/R6：个体目标、经历与不同生活处境产生有辨识度的行动，不增加无意义模型轮询。 |
| D02 | P0 | [simulation.ts](../../src/content/town/simulation.ts)：校园排挤有 .64 抽样；特定成功会面产生固定关系增减，如千夏 +8/+7。已有真实到场/活动约束，不是完全固定剧情。 | R3/R4：角色之间的一般互动评价与关系成长；固定作者事件仍可存在。 |
| D03 | P1 | [cast.ts](../../src/content/town/cast.ts) 周课表主要是晨读、上午课、下午课。 | 内容及生活系统：按用户要求设计逐日具体课程、课间与变化；不直接写死尚未确认的正式课表。 |
| D04 | P1 | [town/life.ts](../../src/content/town/life.ts)：饱腹、水分、精力、体质等存在；疾病、健康状态、医疗及其经济影响尚不完整。 | R4/生活内容：在全年龄抽象机制内补足健康及医疗需求，不以虚构参数作现实医学推断。 |
| D05 | P1 | 洗澡、洗衣、清扫等由固定时窗与冷却（洗澡三日）主导，并未充分利用需要和习惯。 | R4：用真实状态、习惯和设施驱动生活行为，冷却可作防重复约束而非唯一意愿。 |

## E. 交互、调度、时间与终局

| ID | 优先级 | 发现与证据 | 预期及后续 |
| --- | --- | --- | --- |
| E01 | P0 | [conversation.ts](../../src/interaction/conversation.ts)、[interaction-lab.ts](../../src/content/interaction-lab.ts)：自然语言可识别建议类，但落实为普通行动机会主要依靠固定句式和读书模板。 | R4/R6：扩展可验证建议的语义映射，意愿和世界约束独立裁决；普通对话不可转神权。 |
| E02 | P1 | [app/mio-session.ts](../../src/app/mio-session.ts)、[player/runtime.ts](../../src/player/runtime.ts)：纯程序离线逐日生成本地日记，不做模型故事规划及主观摘要，在线与离线发展有差别。 | R5/R6：明确模式能力差异，研究程序补偿；保留用户离线选择与不调用模型的承诺。 |
| E03 | P2 | [daily.ts](../../src/interaction/daily.ts)：四人各一日记任务，另设故事任务。合并日结调用仍未验证。 | 模型调度：比较批处理质量、成本和故障边界；人物知情隔离不能为省调用牺牲。 |
| E04 | 待确认 | [player/runtime.ts](../../src/player/runtime.ts)、[town-session.ts](../../src/app/town-session.ts)、[simulation.ts](../../src/content/town/simulation.ts)：正式小镇固定 2026-12-06 傍晚开局，而早期 V0.2 规定同步现实时间。 | 需确认是否为作者开场的正式变更；不得擅自移动已发生故事。 |
| E05 | P1 | [simulation.ts](../../src/content/town/simulation.ts)、[p1-crises.md](../architecture/p1-crises.md)：四条危机具备路线及终局证据，但终局类别目前只有 good/bad，BAD 的实际表现为离开小镇。 | R6/正式剧情：独立多终局与路线效果按后续作者设计扩展，不能用固定好感或离线惩罚替代因果。 |
| E06 | 内容待开发 | 重大事件路线及终局已有文字/日记/档案索引，尚未完成对应 CG 演出。 | 正式内容：为重大事件及各自结局配置 CG 与可见触发，不凭空显示未发生情节。 |

## 继续保留的底座

统一虚拟时钟、确定性随机、事务、事件生命周期、通道冲突、地点条件、因果追踪、版本化存档、手动存读档、文字/3D 共用模拟及明确神权网关，均有实质代码与历史测试证据。不主张推翻重写。首批四权之外未开放内容符合近期范围决定。线上速度上限的修改及七日离线上限不属于本轮缺陷。

## 验证边界

本轮读取源码、设计与历史 PR，未重新运行本地游戏、浏览器或真实 API；发现为静态设计差距，不宣称全部实机复现。归档时检查 R2 合并状态，但未重新审阅新基线全部模块。后续需以真实玩家入口、固定种子、对照实验、存档重放、实际成本及角色体验进行验收。
