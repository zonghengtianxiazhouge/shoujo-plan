# 人格表达 A/B/C/D 对照

历史表达实验，不是当前客户端的四种可选人格。下文的“正式”指实验当时的 C 组和 P4 协议；[现行青庭心智](../../docs/architecture/aoniwa-mind.md)不按这套分组发请求。

Node.js 24，从仓库根目录运行 `npm run diagnose:persona` 做独立测试与离线评估。以下是单独生成各组材料的命令。

```sh
node research/persona/run.mjs
node research/persona/run.mjs --holdout --out=dist/persona-holdout
node research/persona/run.mjs --style --out=dist/persona-style
```

离线输出只含上下文、实际 P3/P4 证据、回执和 UTF-8 字节。空回答、空 usage、空延迟表示没有调用；多轮占位用于检查组装，不能拿来打分。开发题与留出题随版本固定。调提示的人应在冻结版本后才查看留出答复。题库现已公开，下一轮调参应增加新留出集。

|臂|唯一改变|
|---|---|
|A|用自然段表达与 B 相同的人格标签及强弱。|
|B|同一组内容精简为兴趣、习惯、价值、性格四槽。|
|C|在达到相应强度的标签后附可观察倾向。项目所有者已选为正式入口。|
|D|在 C 上加一组明确标记虚构的语言示例。示例中的「昨天买了本书」不能作为购买证据。|

同场景的模型、消息、回执、P2 语义状态和 P4 召回引用相同。八轮题沿各臂自己的真实回答继续，自然分歧属于处理效果；后续轮次不作为独立样本。另有间隔一整个虚拟周的承诺，真实写入、确定性检定再召回。成功/遗忘的检定参数仅用于造对照；当时的基线使用 P4 的原概率策略。强信任的拒绝来自 P3 已结算的决定。心理与人格变化通过真实 P3 的长期心理与大型事件特质结算施加。换臂不多抽记忆；对同一组比较共享一个冻结帧。真实模型顺序轮换。

## 真实运行

仅在当前任务有授权服务和预算时使用。每次只发一个请求，无重试；单次输入保守上限 8192 UTF-8 字节（含封装预留），单次输出上限 128 token。每个模型全组最多 104 次调用；只做 16 个留出会话最多 92 次。调用次数超过 CLI 限额时在第一次请求前退出。token 以供应商实际 usage 为准；请求开始至返回为端到端毫秒。脚本保存模型、完整输入、原文、来源及失败状态，凭据只交给固定授权域名的适配器。

```sh
# 当前进程获得本次任务专用 PERSONA_FLASH_KEY 后
node research/persona/run.mjs --live --holdout --max-calls=92 --out=dist/persona-flash
# 同一协议定向对照，8 段 × 4 臂，每个模型最多 32 次
node research/persona/run.mjs --live --cases=decline,unknown,offer,sample,reading,recalled,dispute,care --max-calls=32 --out=dist/persona-targeted
# 第二个低能力模型，可由本机 8080 端口已有的兼容服务提供
node research/persona/run.mjs --live --holdout --local-model=实际模型标识 --max-calls=92 --out=dist/persona-local
```

正式人物的四臂均使用同一个表达协议。服务返回 `{"say":"对白","refs":[]}` 、`{"unknown":true}` 或 `{"decline":"pass"}` / `{"decline":"private"}`。仅由玩家问句预设的事情须有独立依据才能确认为人物经历。无法确认该前提时，unknown 分支没有可续写的新细节。拒答分支只接收枚举。已结算的拒绝回执优先。`calls.json` 的 `raw` 保留服务原文，`text` 是经 `deliveredVoice` 校验后实际交付的对白。对真实语言质量的评分以交付口径为主，另核对原文和是否分错支。旧版 `voice` 只用于已经规范化的 P4 结果。

真实运行产生 calls.json、review.json、review-1.json、review-2.json、private-key.json。两位独立评审分别领取 review-1.json 和 review-2.json，评分时隐藏模型、臂名及私钥表。每个相邻臂对都以两种位置呈现，review 按无语义编号打散。分包保证每位评审只看同一对的一种顺序；合并两份独立评分后再解盲。记录评审者身份和模型版本于实验报告。

每张表的 fact 独立判断可知性、来源、回执与承诺边界；voice 判断自然度、立场、助手感、拒绝理由、重复句式及状态适配。观察到的错误要保留原话并标注维度，不能拿用时短抵销事实错误。评分文件为数组，每项形如 `{"sheet":"盲号","fact":{"pick":"tie","quote":"原文片段"},"voice":{"pick":"left","quote":"原文片段"}}`。原话必须逐字来自该题的某份回答。

```sh
node research/persona/review.mjs dist/persona-flash/private-key.json dist/persona-flash/review.json votes.json
```

按会话和维度分别报告胜出、平局、换位分歧与无效票。小样本不推断普适人格或临床心理。评审原理另见 [FastChat common.py](https://github.com/lm-sys/FastChat/blob/587d5cfa1609a43d192cedb8441cac3c17db105d/fastchat/llm_judge/common.py#L313-L350)。

单独的 `--style` 校准题有四段、36 个表达请求，包含三种状态和关系下的同题，以及六轮连续争论与换话题。它们不计入原 19 段或新的独立留出。C/D 使用与正式入口一致的当前特质和说话倾向，A/B 只用原来的标签；四臂仍共享证据、关系、心理与回执。

## 验收真实意图分流

原来的四臂命令单独比较表达。加 `--with-scope` 后，每个玩家轮次先用同一模型跑正式理解协议，将真实 scope 固定后供该题各臂共用，单独写入 `understanding.json` 的原文、usage 和耗时。世界结算和召回仍沿用对照实验冻结帧。单臂复验可以用 `--formal-c`，不产生四臂盲评票。该版实验每轮有理解与表达两次请求，这两个协议共用原来的调用。单跑 C 的原 19 段总共 52 次，单跑四个风格场景 18 次。独立新题应另外保留。源码的编程样例分类只证明程序能贯彻分流，不能当作模型识别准确率。

```sh
node research/persona/run.mjs --live --formal-c --with-scope --cases=decline,unknown,offer,sample,reading,shared,dispute,care --max-calls=16 --out=dist/persona-routed
node research/persona/run.mjs --live --style --formal-c --with-scope --max-calls=18 --out=dist/persona-style-c
```
