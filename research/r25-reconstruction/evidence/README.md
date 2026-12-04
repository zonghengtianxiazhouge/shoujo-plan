# 本轮程序验证与复现

固定目标：`zonghengtianxiazhouge/shoujo-plan` 的 `41af5dff9558e315ccf82d450450a642a427abba`（R2.4 PR #62）。执行环境 Node `v24.22.3`。所有输入/模型回包由研究者手写，未请求真实 Luna，未运行浏览器 UI。脚本不能估计实际模型错误率或自然度。

## 三组证据

| 脚本与结果 | 实际做了什么 | 不能推出什么 |
| --- | --- | --- |
| `legacy-gate-probe.mjs` / `legacy-gate-results.json` | 16 条作者定向函数测试，调用原 `deliveredVoice` 与回忆判断；6 条作者标为合法的被拒，4 条标为缺据的被放；其余 6 条符合预期 | 不能算产品误拒率；合成最小输入不等同完整编译后的游戏场景 |
| `authority-r24-probe.mjs` / `authority-r24-probe.json` | 真实 `personaTown → BEGIN → InteractionRunner → WORK` 流程，手写服务回包；7 轮新输入加 1 次表达重试，确认虚构转述送达/进入后续候选、历史来源翻转、两类正常表达拒交、真实约定在表达失败后保留且重试幂等 | 不是 Luna 采样、不是网页已渲染；“送达”指写入玩家可见的交互状态 |
| `redteam-r24-probe.mjs` / `redteam-r24-probe.json` | 直接调用历史投影及主动倾诉资格函数；确认来源翻转、混合句裁切、同义拒答匹配资格不同 | 没执行后续依赖值增加，也没执行人格演化 |

集成脚本验证固定源码依赖集合的 103 个 Git blob，其排序摘要为 `c16f8cffd4903dfa4ba30c9a45bb23a4fe5ab8552181c16dbf5531ac3d424b71`。另两脚本核对它们直接关注的固定文件 blob。源码版本不符则先报错，不将新版本结果冒充旧版复现。

函数探针的 `expected` 只针对该例提供材料下的断言边界，不是全人物、全权限合规认证。例如 R03 的“你自己跟她说吧”只用于测试拒绝措辞，不作为外部神明玩家确能直接找千夏传话的作者范例。完整语境的作者候选另见 `actor-materials.md`。

本轮还由事务研究子代理执行原版 `node --test tests/r24-expression.test.ts`，6 项通过。原回归通过与这些新增反例同时成立。本文件不提供未运行的新架构测试成绩。

## 怎样复现

在单独工作树检出上述固定提交。保留本研究目录在另一份工作树，向脚本显式传入固定源码目录；不要在新 main 上直接假定存在 R2.4 的导出函数。Windows 检出须保留 LF，以免文件 blob 变化；不要跳过版本校验去伪装同版。

```bash
node research/r25-reconstruction/evidence/legacy-gate-probe.mjs /absolute/path/to/pinned-checkout
node research/r25-reconstruction/evidence/authority-r24-probe.mjs /absolute/path/to/pinned-checkout
node research/r25-reconstruction/evidence/redteam-r24-probe.mjs /absolute/path/to/pinned-checkout
```

脚本只向标准输出写 JSON，调用目标目录的原函数，不修改原仓库、真实游戏档或远端。结果文件是本轮记录；复跑时保存到新的研究输出位置，比较语义结果，不覆盖原件冒充新证据。集成探针使用现有隔离 fixture 和 mock 配置；不需要 API 密钥。

如果后续修复让反例不再重现，这是新版本的期望变化。应在新版本的回归中断言正确结果，不能要求新程序继续通过这份“旧缺陷存在”的探针。程序探针不是正式测试套件，不进入一般产品 CI 的必过条件。

## 与真实 R2.4 语料的区别

343/432、22/36 是 R2.4 作者报告的真实实验送达计数。本目录没有那些未上传的原始请求/响应，不能重新给实际自然度打分。后续需运行者提供脱敏的 manifest、知情包、原稿、裁定、终稿和终态表，才能对失败分布和体验重新评审。

本目录所有台词与攻击方式已经暴露，全部属于开发集。真隐藏题应由独立保管者保存，同源改写仍不能充当新题。
