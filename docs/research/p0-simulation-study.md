# P0 三项补齐：定向参考

查阅日期：2026-12-02。目标是补齐逐日模型调度、可分支的候选故事、独立依赖值；不更换现有模拟核心。下面是机制借鉴，不是代码移植。

## 1. Temporal：把外部结果和恢复进度分开保存

固定源码版本：[temporalio/sdk-typescript @ 7d12004a23c2ea8ceb5770b2a13e710a5230e8a3](https://github.com/temporalio/sdk-typescript/tree/7d12004a23c2ea8ceb5770b2a13e710a5230e8a3)。[MIT 许可](https://github.com/temporalio/sdk-typescript/blob/7d12004a23c2ea8ceb5770b2a13e710a5230e8a3/LICENSE)。核对 `packages/workflow/src/workflow.ts` 第 202–270 行：活动超时校验、稳定 activityId、取消作用域、调度命令和完成记录。

[官方工作流说明](https://docs.temporal.io/workflows)和[事件历史说明](https://docs.temporal.io/encyclopedia/event-history)强调：外部调用结果先进入历史，恢复使用已经记录的结果；工作流内部的随机、时间和外部请求必须服从可重放规则。

采用的思路：离线补算保留目标时刻及进度；到日边界先处理该日模型结果，再进入下一日；已完成的模型结果不重新索取；取消和切档时旧结果不能写入新世界。测试应重现中断、恢复、重复投递和模型失效。

不采用：Temporal 服务端、Worker 部署和 SDK。项目需要本地 HTML 直开；现有事件队列、事务和输入历史已经提供基础能力，新增分日协调器即可。

## 2. Generative Agents：规划必须接上实际经历

固定源码版本：[joonspk-research/generative_agents @ fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4](https://github.com/joonspk-research/generative_agents/tree/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4)。[Apache-2.0 许可](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/LICENSE)。核对 `reverie/backend_server/persona/cognitive_modules/plan.py` 第 407–455 行的近期经历检索与日计划，第 704–790 行的反应前置检查。

采用的思路：模型得到刚结束一天的材料、明确的行动目录与时间信息，再生成后续候选；实际反应仍需要检查当前活动、交流占用和条件。故事规划和人物表达使用不同的信息视图。

不采用：让模型自由生成并直接替换人物生活日程，或照搬模型驱动的全部行为决策。少女计划已有统一时钟、角色自主选择、资源结算和认知边界；候选图只能组合已注册机制，不能靠一句叙述制造已经发生的事实。

## 3. 对本次实现的约束

- 外部 JSON 既要结构合法，也要检查引用、时窗、角色、效果权限和容量；“能解析”不等于“能执行”。
- 同一候选图可以接受、拒绝、受阻或过期；分支必须由真实世界决定。
- 独立依赖值来自已经确定的本项目设计，不从上述项目照抄心理公式。数值仅作为可调整的虚构游戏参数。
- 没有新增第三方运行时依赖，没有复制上游代码或资产。真实子代理生成、确定性测试适配器、故意构造的坏输入分别统计。
