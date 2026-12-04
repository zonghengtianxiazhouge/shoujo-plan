# 共用契约与系统边界

版本：1.0 · 本文是拟定接口，不是仓库现状。字段名可在保持语义时贴合现有类型；不得为套用本文另造第二个世界引擎。

# 1 同一人格档案与来源

持久状态分为下列不同域；可以引用现有表和事件日志，不要求全部复制到一个大 JSON：

| 域 | 内容 | 谁能写 |
| --- | --- | --- |
| authorCanon | 作者身份、初始经历、原始人格与语言材料 | 内容版本与明确的作者变更 |
| worldFacts | 实际发生的动作、交换、预约、结果 | 世界引擎已提交事务 |
| actorKnowledge | 本人亲历、目击、听说、自己的原话 | 观察/交付投影，带权限和来源 |
| currentState | 身体、情绪、心理负担、目标、当前行动 | 相应程序机制的合法结算 |
| relationships | 本人对某人的态度、本人推测对方的态度 | 本人评价与有界关系机制 |
| episodicMemory | 带原始锚点的情节及检索状态 | 记忆系统 |
| beliefsAndRules | 可能正确也可能错误的信念、有限经验规则 | R5/R6 受限演化事务 |
| voiceAndHabits | 原始语言锚点与经批准的新习惯 | 作者数据或受限演化事务 |
| generatedArtifacts | 实际送达对白、日记、反思产物 | 各输出的独立记录类型 |

事实真伪、本人是否知道、本人相信多少、来源是否可信是四个问题。不要用一个 confidence 字段代替全部。

同一个人对不同对象的关系是有方向的：A→B 与 B→A 分开；A 认为 B 如何看 A 又是一条推测。事件可以同时影响两人，但各自依据和幅度独立，不镜像拷贝。

每个任务编译时先冻结本人视角，再进行记忆检索；不能先向全世界检索，再靠一句“只用你知道的”过滤。

# 2 时间、版本和证据引用

```typescript
type SnapshotRef = {
  saveBranchId: string;
  virtualTime: number;
  eventCursor: number;        // 同一毫秒内也按实际入账顺序隔离
  worldVersion: number;
  actorDossierVersion: number;
  knowledgeVersion: number;
  capabilityVersion: number;
};

type EvidenceRef = {
  evidenceId: string;
  actorId: string;
  originSaveBranchId: string;
  causalRootIds: string[];    // 摘要可引用多个根，不获得新的独立性
  sourceKind: "experienced" | "witnessed" | "heard_claim"
    | "notified" | "inferred" | "own_delivered_words" | "authored_canon";
  sourceId: string;
  occurredAt: number | null;  // 不知道发生时间就保留未知
  availableAt: number;
  availableCursor: number;
  quoteAccess: "exact" | "gist" | "none";
  taskAccessPolicyId: string; // 由程序解析，不能由模型声明授权
  attribution?: string;
  confidence?: number;       // 本人的确信度，不是世界真值认证
  spans?: { start: number; end: number; unit: "unicode-codepoint" }[];
};
```

以上数值单位由仓库现有虚拟时钟定义；不得混用 wall time、tick 计数和毫秒。span 必须声明单位，不能 JavaScript UTF-16 截一半后冒充完整原文。

可进入任务的证据必须满足：本人有可验证的获知路径、availableAt/cursor 不晚于快照、来源与任务权限相容。允许当前分支及显式继承的共同祖先截止点以前的不可变证据，拒绝兄弟分支及分叉后的其他分支记录；不能用分支字符串不等就把继承历史清空。程序从权威观察、交付和实际完成记录重算来源根，不能相信模型自报 causalRootIds。未来事件、别人的私密反思、未送达模型草稿不属于本人记忆；作者材料也区分本人可知与仅作者可见。

“我曾经说过 X”只证明说过；“别人告诉我 X”只证明听过。编译时保留来源标签和时态。对话例句、作者语言范例显式标为虚构示例，不能参与世界事实与关系证据统计。

# 3 上下文和语言编译

## 3.1 输入

PersonaTaskView 由共享档案派生，至少含：

- actorId、taskKind、SnapshotRef、编译器/内容版本和输入哈希。
- 作者身份和交流能力边界；本次完整自然正文候选将 V1.0 作者锚点标为必需材料，玩家渠道是外部声音时没有实体、共处和实物交接能力。
- 当前身体与心理状态；只有任务相关内容进入提示，但完整状态在日志中可核对。
- 当前目标、意图、与交谈对象的关系及未完成承诺。
- 本人实际听见的完整分句与顺序；近聊按 turnId、speaker、时间、delivery 及既有 speech-scope 权限读取。整条原文存入入口账本，只有现有授权的理解器可读全；L1 不把 outside、未获知的私聊或调试内容重新注入。
- 本人可见的情节与原始片段、必要的不确定性、语言范例及任务指令。

taskKind 为 dialogue、diary、proactive_social、reflection 等；共用人格版本和事实来源。日记可以有本人解读，不得把推测翻写为新历史。反思不必写给玩家；日记不因反思 no-op 而消失。

## 3.2 预算顺序

先保留本候选要求的完整作者正文、能力/来源契约、本人实际获准听见的完整当前分句、已承诺事项与当前任务事实；然后保留完整的有权限近聊、相关情节、长期概括及语言范例。按模型真实 token 计数器或明确标记的保守估算计算，不把字节数直接叫 token。短版作者视图只能另立候选、单独做消融和审批，不能以“最小身份”悄悄取代本次完整自然卡。

所有裁剪以完整 turn/证据段为单位；需要摘要时保留原件引用和具体删选原因。不给“每条统一前 90 字”设置新上限。预算足够时不得无理由删近聊；预算不足以容纳最低必需输入时，返回 context_insufficient，不偷偷截掉关键条件后继续答应。

近聊窗大小、召回 k 和预算为配置，并在消融对照中确定。不能把“更多全文”当唯一答案：长档案仍需任务选择与相关性去重，原件始终可追溯。

## 3.3 版本与交付

编译缓存键至少包含 saveBranchId、actorId、taskKind、dossierVersion、knowledgeVersion、eventCursor、对象、任务输入哈希和编译器版本。读旧档/切档后旧缓存不得复用；相同身份的另一个存档不是同一个当前人物。

模型完成后再核对影响结果的前置版本。地点、日程、对象同意、能力发生变化时重算；纯无关世界变更不必强制丢弃所有表达。具体版本粒度由现有引擎适配，但必须记录依赖集合。

# 4 通用意图与行动侧车

```typescript
// 程序签发，模型不能修改这些绑定。
type IntentionEnvelope = {
  proposalId: string;
  businessKey: string;        // 与技术重试 attemptId 分开
  actorId: string;
  snapshot: SnapshotRef;
  origin: "player_offer" | "npc_initiated" | "npc_response";
  allowedOfferRefs: string[];
  allowedActionChoiceIds: string[];
  allowedDecisions: string[];
  commitmentRef?: { id: string; revision: number }; // 改约/撤回必备
};

// 模型只能选择当前 envelope 许可的值，程序按 capability schema 收紧参数。
type IntentionProposal = {
  speechActs: ("answer" | "share" | "ask" | "avoid" | "decline" | "silence")[];
  decision: "accept" | "decline" | "undecided" | "none";
  offerRef?: string;
  actionChoiceId?: string;
  action?: {
    capabilityId: string;      // 已注册动作或组合动作
    targetActorIds: string[];
    timeWindow?: { earliest: number; latest: number };
    locationId?: string;
    parameters: Record<string, unknown>; // 每个 capability 有独立 schema
  };
  evidenceRefs: string[];
};
```

speechActs 可多选，不要求把一句话塞进唯一意图。decision 指本人意愿；feasibility 指世界是否允许，两个维度不能合并，另有 delivery/verification 状态区分技术延期。想去却排不进，和不想去是不同结果。语气副标签不能直接改关系数值。actor、branch、businessKey、快照及许可集由程序绑定；语义核对只验证含义，不能替任何人授予权限。

本文 schema 只示意公共信封，生产实现须由 capability registry 收紧 parameters，不接受任意对象或执行代码。NPC 可以先发出邀请消息；只有共同约定才要求另一方独立接受，不能让发邀请本身依赖对方事先同意。NPC 的接受不能由邀请者代签；他人的资源、位置和时间由独立决策及调度器验证。调度器可以读执行所需的私有状态，但给人物的失败说明只能包含本人能知道的原因。

## 4.1 语义一致性门

门控输入必须包含入站请求、自然草稿和侧车，不能只在 decision=accept 时核对。否则“正文答应、侧车 none/refuse”会漏过。

1. 程序先做 schema、来源权限、已知能力、版本、资源与日程核验。
2. 涉及邀请、改约、交换、传递物品、未来承诺，或正文出现相关承诺风险时，启动受限语义比对。后续追问中“刚已见面、读完、转告”等具体完成断言也须与本人证据及时态一致；不以没有新邀约/侧车 none 跳过。
3. 语义比对只给 verdict、冲突类别、涉及的文本片段/动作字段，不索取长思维链。
4. 判断需覆盖否定、假设、转述、玩笑和含糊意向；“要是能去就好了”不自动成为承诺。
5. 可确定的已知世界矛盾拒绝入账；主观评价、误会与不确定推测允许存在，按原样标注归属。
6. 一致才提交；不一致最多一次带具体反馈的重生成，原稿与修复稿均保留。不能反复抽样直到成功，也不静默代写角色语气。

语义核对不是已知完美判定器，须通过同义改写、否定与误报反例验收。确定矛盾记 semantic_conflict，无法判定记 semantic_unknown，技术原因未获得裁决记 technical_deferred，分别统计。含危险承诺或虚报完成的草稿在上述情况均不得显示，也不提交动作。若当前 provider 不支持或预算不足，保守推迟，不伪造角色拒绝。假设、转述、本人猜测可依据真实来源自然表达，不能因为没有动作就一律拦截。

## 4.2 承诺状态机

| 当前状态 | 合法后继及条件 |
| --- | --- |
| proposed | declined、undecided、withdrawn、expired；或本人愿意且条件通过后进入 scheduled |
| 私人愿意但尚未排程 | 单独记录 willingness=accept，不宣告共同约定成立；可行性不足为 infeasible，不等于拒绝 |
| scheduled | started；或因真实撤回 canceled、过期 expired、条件失效 failed；可进入有 revision 的改约流程 |
| 改约 | 记录旧约、版本、改动及通知；在原同意范围内沿原规则，超出范围重新取得有关各方同意；失败保留旧约的合法结果 |
| started | completed、interrupted、failed；按实际已消耗资源结算 |
| interrupted | 条件恢复且规则许可时 recovered→started，否则 failed/canceled |
| completed/failed/canceled/expired | 终态不可由迟到回包复活；新提议使用新业务键 |

对玩家发送明确“已经约好”的话与排程、占用、收据必须原子提交并满足第 5 节持久化门，不能先发强承诺再尝试预约。proposed 不给完成奖励；只有 completed 按实际结果产生相应生活事实。canceled/expired/failed 有不同原因，不能全部写成“她反悔”。

# 5 原子结算、幂等和失败

一次入站评价与一次出站行动各有稳定业务键，例如 saveBranchId/actorId/sourceTurnId/effectKind。attemptId 是网络尝试 ID，不能作为副作用去重依据。

提交的最小原子集合为：

- 已验证的最终自然回复、消息来源和逻辑送达记录；
- 对应的决策/行动收据、日程更新及本次允许的副作用；
- 幂等业务键、引用的快照版本、因果关系及审计条目。

任一前置条件失败，整组不提交。先查已提交业务键：相同键/相同规范载荷即使原票已过期仍返回原收据；相同键/不同载荷返回 idempotency_conflict。只有新键才继续校验当前许可、快照和期限。禁止第二次扣资源或增加关系。

现有核心事务首先是内存事务，运行缓存另有异步写入/CAS，不可把“内存原子”宣称为“耐久原子”。强承诺必须等待权威缓存/日志的条件写成功再对玩家可见，或采用持久待交付队列并用恢复协议实现相同保证。磁盘满、只读、条件写冲突时保持明确未提交/待恢复状态，不显示成功、不污染旧档。注入崩溃到“排程前、内存后、持久前、持久后/UI前”各位置，验证重启只恢复一个收据。运行缓存/审计日志不改变现有玩家手动存档政策。

R1 对真实入站事件的评价先前若已合法结算，出站文本失败不撤销这件真实发生的事，也不能再结算一次。后续新事件可以改变心情，但必须有新因果 ID。

| 情况 | 记录 | 能否进角色原话/学习证据 |
| --- | --- | --- |
| 原始模型草稿 | candidate | 否 |
| 通过并写入可恢复角色消息流 | delivered_character | 可以，仍仅证明她说过 |
| 程序错误/排程通知 | delivered_system | 不算角色原话 |
| 自主选择沉默 | intentional_silence | 可记决策，不虚构一句话 |
| 超时、预算、缺失裁决 | technical_not_delivered | 不算拒绝或自主沉默 |
| 已裁决的语义矛盾或未知 | semantic_conflict / semantic_unknown | 草稿未送达，不算角色原话 |
| UI 重新呈现已有消息 | replay_render | 不再形成新事件 |
| 实际行动完成 | world_action_completed | 可形成本人经历，按观察权限传播 |

核心不承诺跨外部网络恰好一次。上面的本地耐久门是本计划要求新增并验证的性质；参考小样只演示内存契约。外部适配器以后另做 outbox、ack、超时和补偿协议。历史 mock 标记同时可能指合法程序对白与代说通知，不得全量重标或删除旧记忆；仅在旧回执足以证明时增加只读来源标注，否则记 legacy_unknown，保留原文。

# 6 R4/R5/R6 演化信封

```typescript
// 模型只提出候选；根证据、状态和版本由程序生成。
type EvolutionProposal = {
  proposalId: string;
  domain: "memory" | "belief" | "cognitive_rule" | "skill"
    | "personality_entry" | "habit" | "relationship" | "language";
  targetId: string;
  operation: string;          // 域内允许的枚举；不能是任意 JSON patch
  scope: { contexts: string[]; expiresAt?: number };
  conditions: string[];       // 登记条件引用，不是可执行表达式
  exceptions: string[];
  observablePrediction: { outcomeRef: string; window: number };
  actionRefs: string[];
  evidenceRefs: string[];
  counterEvidenceRefs: string[];
  expectedBenefit: string;
  reversibleBy: string;
};

type EvolutionDecision = {
  actorId: string; saveBranchId: string; proposalId: string;
  baseDossierVersion: number; targetRevision: number;
  verifiedEpisodeRoots: string[]; policyVersion: string;
  effectiveAt: number; transactionId: string;
  status: "candidate" | "shadow" | "active" | "weakened"
    | "quarantined" | "revoked" | "rejected";
};
```

反思先产候选。程序验证证据可见性、独立根、时间、允许域与幅度；影子阶段不影响正式角色行动。检验后由既定政策激活低风险候选，高风险身份/历史改写一律拒绝并交作者数据流程。这里的“批准”可以是有审计的程序政策，不要求用户每条手动点确认。

同一事件的原始观察、摘要、日记、再次想起必须共享因果根。召回次数和模型确信度不能增加独立证据数。多个角色对同一事件的证词可以增加解释信息，但不能假装本人亲历了多个事件。同一长故事链里不同时日、各有真实完成的两次练习，可以是独立 episode；程序解析器不能只按整条故事链粗暴去重。

R4 另冻结 recallEpisodeId、细节权限、抽样版本和本次提取结果。同一触发的对白、日记、模型重试只读同一回执，不反复抽到“想起”为止；一次成功召回只强化一次。审计者可回原件不代表人物可以绕过遗忘读取原件。当前本人实际收到的近聊按会话权限使用，历史记忆按提取级别使用。

撤回规则只影响之后的决策和当前语义投影。不得擦掉它过去导致的真实行动、已送达对白或玩家见过的日记。需要检验反事实时，复制隔离存档分支重放并明确标为反事实。受污染的派生规则可以 quarantine；既成世界事实不能级联删除。

# 7 回放、保存与预算

- 单一虚拟时钟和现有 RNG；模型输出、路由、预算拒绝、调用失败都入追踪。回放读已记录结果，不再次调用模型。
- 世界/人格/预算/候选池同版本保存，迁移与恢复不增生事实。手动玩家存档政策保留；开发检查点和审计记录不等于新增产品自动存档。
- 常速与快进使用相同虚拟事件顺序和预算窗口。异步不同完成顺序不得把未来知识穿透到旧任务。
- 每个虚拟日的预算包括后台自主表达、反思与重试；预算耗尽记录延期原因，不能变成某人的性格。
- 任务失败或 provider 故障不会触发无限自动循环。调用次数、token、时间、花费估算分别记录，价格未知则为 null，不捏造金额。
- 暂停和旧离开补算按总计划第 6 节兼容；无背景进程偷偷推进人生。

# 8 小样和生产实现的边界

reference/demo.mjs 只演示：视角过滤、完整近聊引用、业务键幂等、快照冲突、动作能力、其他人同意、自然草稿与动作收据的一致性接口、证据根去重及版本撤回。

语义判读由人工编写 fixture 提供，来源明确标注；小样没有自然语言理解器，没有真实模型，没有四人生活调度器，没有持久化数据库，不能据此勾选 R1–R6 产品验收。Codex 应把不变量移植到现有 TypeScript 接口，不把小样当新引擎复制上线。

