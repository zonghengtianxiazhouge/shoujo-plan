# P6 定向源码对照

P6 的实际缺口是：有开放时间和私人边界的步行点，四个人互不跟随的日程，可对账的饮食商品，以及既有 P3 事件经过同一时钟仍能成行。以下参考只用于选择机制，没有复制代码或增加运行依赖。

| 来源与许可 | 查到的机制 | 在正式小镇中的选择 |
| --- | --- | --- |
| [Cataclysm-DDA 0.H：`item.cpp`](https://github.com/CleverRaven/Cataclysm-DDA/blob/5d069f2eaccd125d22b53617ba73ce7fab157a9f/src/item.cpp#L7862-L7888)，[CC BY-SA 3.0](https://github.com/CleverRaven/Cataclysm-DDA/blob/5d069f2eaccd125d22b53617ba73ce7fab157a9f/LICENSE.txt) | 保质期属于物品种类，腐败程度属于该件物品的经历；不能只按商品 ID 表示新鲜度。 | 只保留按过期时间分组的库存批次，不引入温度、口袋、食材营养系统。对照：同一批便当在 14 小时后从 15 元变 10 元、18 小时后不能购买；真实结账同时消耗批次，搬动食物保留原过期时间。 |
| [Evennia v5.0.0：`LockHandler.check`](https://github.com/evennia/evennia/blob/8cd49c9ac30ac8efeb5b78eb5cd4a7f51a8f0208/evennia/locks/lockhandler.py#L523-L573)，[BSD-3-Clause](https://github.com/evennia/evennia/blob/8cd49c9ac30ac8efeb5b78eb5cd4a7f51a8f0208/LICENSE.txt) | 访问判断拿到执行的主体及目标，目标可见不等于可以交互。 | 只给地点附上开放时段和住户 ID，P2 移动及 P3 预约复用同一检查。不引入权限脚本语言。对照：诗织能走回自己家，不能通过公开街道进入澪的家；停课时能走出校园，外面的人不能走进已关地点。 |
| [OpenTTD 15.1：`CYapfDestinationTileRoadT`](https://github.com/OpenTTD/OpenTTD/blob/119d71ae952bbf03f9d07f0c3bcfa9bee7e38234/src/pathfinder/yapf/yapf_road.cpp#L223-L304)，[GPL v2](https://github.com/OpenTTD/OpenTTD/blob/119d71ae952bbf03f9d07f0c3bcfa9bee7e38234/COPYING.md) | 路径代价和可到达的目标分开，路网规模大时才值得为几何距离和路段估值做专门优化。 | 本镇没有可靠坐标，也只有十几个常用节点，保留原有 P2 按分钟的最短路。用六条正式参考路线及关门、私宅、离开封闭区域的小对照验证，没有引入 A* 或交通网络依赖。 |
| 仓库已有 [P3 转移与恢复](../design/v0.3/01_P3_转移与恢复约束.md) 与 [P3 因果和日结](../design/v0.3/02_P3_因果认知与故事筛选.md) | XState 风格的先算后结算，Viv 对照后的角色可知与客观事实分账。已有图、节点、预约、带因果的事实及日结筛选。 | 四条危机和持续的子故事沿用 P3。小镇的事件从真到课、餐食、营业、交谈和收支产生。发现赴约途中能到但到后马上离开的失败后，只在已同意赴约且到达等开始时留住身体通道；没空、拒绝、关门仍可失败。 |

运行 `node --test tests/town.test.ts` 检查路径、报价、原子账目、日期、自然拒绝与因果。长跑对照见 [P6 实验报告](../architecture/p6-test-report.md)。
