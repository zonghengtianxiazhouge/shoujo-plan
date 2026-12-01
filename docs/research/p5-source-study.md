# P5.1 · 定向源码研究

2026-12-01。以下引用固定到实际读取的提交。实现采用本仓库的 TypeScript、P2 事务和 P3 图，无新增运行依赖或上游代码副本。

| 来源与许可 | 源码机制与适用条件 | P5 采用方式与对照 |
| --- | --- | --- |
| Vercel AI SDK，Apache-2.0。[解析与有限修复](https://github.com/vercel/ai/blob/e36f82b2c6ab47b40ae909d3216ef652a07261e6/packages/ai/src/generate-text/parse-tool-call.ts#L55-L105) · [按 schema 解析](https://github.com/vercel/ai/blob/e36f82b2c6ab47b40ae909d3216ef652a07261e6/packages/ai/src/generate-text/parse-tool-call.ts#L235-L265) · [许可](https://github.com/vercel/ai/blob/e36f82b2c6ab47b40ae909d3216ef652a07261e6/LICENSE) | 工具名、输入解析与修复有各自的失败出口。修复产物再次经过解析。 | 模型只请求有界的只读查询，规划、修复与核对结果均过白名单。对照非法首次回复、持续非法、模型超时与失效回包。 |
| Kubernetes v1.34.0，Apache-2.0。[RBAC 规则匹配](https://github.com/kubernetes/kubernetes/blob/f28b4c9efbca5c5c0af716d9f2d5702667ee8a45/plugin/pkg/auth/authorizer/rbac/rbac.go#L168-L194) · [许可](https://github.com/kubernetes/kubernetes/blob/f28b4c9efbca5c5c0af716d9f2d5702667ee8a45/LICENSE) | 在一次判定中同时匹配动作、资源、子资源、资源名。适用于已知且可枚举的权能。 | 阶段授予具名能力，受保护的字段另须精确注册。对照同一操作在未解锁、已解锁和含越权嵌套效果时的结果。 |
| Luanti 5.12.0，Lua 引擎代码 LGPL-2.1-or-later。[注册名与类型](https://github.com/luanti-org/luanti/blob/8f0838506a83c108ff85f18050ced4f00a51950b/builtin/game/register.lua#L234-L253) · [分类注册与共用入口](https://github.com/luanti-org/luanti/blob/8f0838506a83c108ff85f18050ced4f00a51950b/builtin/game/register.lua#L295-L324) · [许可与资产例外](https://github.com/luanti-org/luanti/blob/8f0838506a83c108ff85f18050ced4f00a51950b/LICENSE.txt) | 注册时统一校验名字，把定义纳入游戏真正查询的类型表。适用于运行时内容增量。 | 新地点参与 P2 寻路，新物品参与库存校验，新活动参与 P3 邀约及 P2 执行。对照注册前后与读档恢复，拒绝重名、未知引用及附加脚本。 |
| Django 5.2，BSD-3-Clause。[同一唯一键的查找、原子创建与冲突恢复](https://github.com/django/django/blob/9e7cc2b628fe8fd3895986af9b7fc9525034c1b0/django/db/models/query.py#L936-L959) · [许可](https://github.com/django/django/blob/9e7cc2b628fe8fd3895986af9b7fc9525034c1b0/LICENSE) | 先按唯一身份读，创建在事务内完成；竞争后读取既有结果。上游依赖数据库唯一性约束。 | 单线程 P2 事务以请求 ID 将能力变更和接纳回执一起提交。对照重复投递、切档迟到与尾操作失败，逐字比较拒绝前后的完整快照。 |

修复后仍然非法、返包过期和并发乱序的对照在 [许愿故障测试](../../tests/divine-wishes.test.ts)。具名授权、嵌套资源写入、动态目录恢复及旧档损坏的对照在 [生命周期测试](../../tests/divine-lifecycle.test.ts)。完整事务拒绝和真实跨日活动结算在 [世界测试](../../tests/divine-world.test.ts)。测得的结果与运行记录见 [P5 验收记录](../architecture/p5-test-report.md)。
