
# R1 源码研究：用本人视角评价，不复制整套情绪引擎

研究日期：2026-12-03。少女计划实现基线为最新 main
[`57ad362`](https://github.com/zonghengtianxiazhouge/shoujo-plan/commit/57ad362e42354b2a5311ba119dc1dc52cedd5bf8)，
不是前置研究的 `df4dd09`。已读
[动态人格架构 v0.2](https://chatgpt.com/space/page_f2398e91999c8191948782012de1671a) 和
[源码复用清单](https://chatgpt.com/space/page_1db8917792cc8191858f87f7c8047df4)。

## FAtiMA：从事件、知识条件到个人感受

核查版本：[GAIPS/FAtiMA-Toolkit@56b7cbd](https://github.com/GAIPS/FAtiMA-Toolkit/tree/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f)。
根 [License.txt](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/License.txt)
为 Apache-2.0，署名 GAIPS/INESC-ID。下面是对源码行为的概括。

| 源码 | 实际机制 | R1 取舍 |
|---|---|---|
| [EmotionalAppraisalAsset.cs L94–138、L223–234](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/EmotionalAppraisalAsset.cs#L94-L138) | 逐条登记事件；属性变化类可以更新知识库；用当次事件和视角创建评价帧，再派生情绪。 | 采用“一次角色感知 → 一份评价 → 一次结算”。听到玩家声称某事，不更新世界知识。 |
| [ReactiveAppraisalDerivator.cs L38–108、L155–185](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/AppraisalRules/ReactiveAppraisalDerivator.cs#L38-L108)、[AppraisalRule.cs](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/AppraisalRules/AppraisalRule.cs)、[AppraisalVariables.cs](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/AppraisalVariables.cs) | 用事件模板匹配，按接收者视角统一变量与知识条件，再落实目标和数值。变量容器只是可序列化 DTO 列表。源码对不确定信念仍留有 TODO。 | 只传已听见的原话、分句、本人当时状态和目标；不移植符号统一器或额外知识库。 |
| [InternalAppraisalFrame.cs L12–57](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/InternalAppraisalFrame.cs#L12-L57)、[OCCAffectDerivationComponent.cs L13–128、L134–235](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/OCCModel/OCCAffectDerivationComponent.cs#L134-L235) | 同名变量后写覆盖，缺项读零。Desirability 的符号派生 Joy/Distress；与 Praiseworthiness 组合派生归因情绪；对他人利害、喜恶、目标可能性另有分支。目标概率分支会推进目标似然。 | 借“有利/不利”和“社会态度”分开、随后再合成的办法。保留好意、责备、施压三个值，不用后写覆盖，不把目标被提到当作进度或完成。 |
| [ConcreteEmotionalState.cs L61–176](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/ConcreteEmotionalState.cs#L61-L176)、[EmotionDisposition.cs](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/EmotionDisposition.cs)、[ActiveEmotion.cs L71–146](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/ActiveEmotion.cs#L71-L146)、[Mood.cs L28–91](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalAppraisal/Mood.cs#L28-L91) | 先由心境修正潜势，再由情绪类型的倾向阈值入池，强度为潜势减阈值；重评同一 cause 不再更新心境。情绪和心境分别按 tick 指数衰减；情绪衰减指数还乘 disposition 的 decay，过弱出池。当前 AddEmotion 移除旧同类条目后新建，没有调用 ActiveEmotion 的 log-sum-exp 强化方法。 | 独立实现“带符号潜势、阈值扣减、同证据不二次作用”。实际即时心境和半衰期继续由本项目管理，不增加情绪池、不重写衰减。 |
| [EmotionalDecisionMakingAsset.cs L46–89](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/EmotionalDecisionMaking/EmotionalDecisionMakingAsset.cs#L46-L89)、[SocialImportanceAsset.cs L80–146](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Assets/SocialImportance/SocialImportanceAsset.cs#L80-L146) | 决策按 layer、本人 KB 条件过滤并生成候选，不替宿主执行。社会重要性从视角到目标，匹配归因规则后求和、最低 1，并按视角/目标缓存。 | 保持现有议程、行为评分、信任和依赖。信任只从接收者方向读取；愿不愿意赴约仍由原故事分支判断。 |

**测试核查。**
[EAAssetTests.cs L162–289](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Tests/Tests.EmotionalAppraisal/EAAssetTests.cs#L162-L289)
覆盖规则/条件/倾向登记。AppraiseEvent 用 Matt、Sarah 和 Praiseworthiness=5 走入口，但断言的是默认 disposition 存在，不能拿它当情绪数值验证。
[SerializationTests.cs](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Tests/Tests.EmotionalAppraisal/SerializationTests.cs)
核查序列化路径；[EDMTests.cs](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Tests/Tests.EmotionalDecisionMaking/EDMTests.cs)
重点在规则和条件编辑；
[SIAssetTests.cs L113–129](https://github.com/GAIPS/FAtiMA-Toolkit/blob/56b7cbd992f953cfe21a7b12cb1a0e6cdf6ccf9f/Tests/Tests.SocialImportance/SIAssetTests.cs#L113-L129)
明确断言 Matt/Diego 的两个方向为 19 和 20。未在相关上游用例中发现覆盖衰减时序的数值断言。
本机只有 .NET 运行时，没有 SDK，且上游测试目标为 `netcoreapp3.0`；因此核查了源码和测试断言，没有执行 NUnit。也没有引入 C#、上游代码、资源、包或数据；TypeScript 权重与场景均由本项目独立编写，未变更仓库许可。

## 本项目已有机制及 R1 接点

| 现有入口 | 继续由谁负责 |
|---|---|
| `life/types.ts`、`attributes.ts`、`runtime.ts` | 原有属性、行动影响、即时心境、指数衰减、需求曲线；评价只产生有界的请求变化。 |
| `life/decision.ts`、`story/settlement.ts` | 行动评分、动机条件、情节授权及因果；评价本身不替角色选择。 |
| `interaction/conversation.ts`、`relationship.ts` | 在 `settleHeard` 调一次纯评价，再由原事务结算；依赖仍只由实际倾听与已完成的自愿支持改变。 |
| `interaction/persona.ts`、`context.ts`、`memory.ts` | 沿用既有气质、目标投影、冻结上下文、带角色域和时间域的召回；不为评价再抽一次记忆或重新解释正式人设。 |
| `core/engine.ts`、`interaction/work.ts`、`interaction/restore.ts` | 同一虚拟时刻、随机流和工作票；重复提交无效果；异常回滚；恢复只读已结算记录。 |

R1 只作用于普通来话。完整 OCC 情绪池、基于事实的独立信念强度、前景概率和长期倾向生长都不属于这轮。
