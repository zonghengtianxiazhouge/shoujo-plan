# 观察覆盖 · 正式小镇

按程序行动 ID 查[逐地点和道具明细](long-actions.json)。用 sequence、venue 两列对照[两分钟片段清单](decks.json)，查各场合抽到的动作名。地点计入所有角色可进入的地点和继承的设施；它们不是澪的访问权限表。

61 个行动；完整实现 59，通用动作回退 2，尚未实现 0，验证失败 0。265 条组合（包括 46 条有向路段和分段机位）。

完整实现指动作、道具与机位可表现该行动；回退指只演示部分内容的共用动作。烹调和用餐以同一份示意食材/餐食表现，不追踪具体菜谱；购买为手机付款姿态，不推断支付方式。步行显示实际路段和局部跟拍，隐私镜头只展示门外。

“实局”列标出在本次正式游戏记录里实际出现的行动。空白项验证了映射与动作本身，未在这些游戏轨迹中触发。所有 296 个动画均在网页检片室播放并核对道具。次要并行行动：坐着喝水有独立姿态，其余不能同播的喝水只作文字提示。同伴为占位人物。

| 行动 ID | 名称 | 逻辑设施 | 机位 | 动作 | 状态 | 实局 |
| --- | --- | --- | --- | --- | --- | --- |
| walk | 步行 | — | walkway | walk | 完整实现 | 有 |
| idle | 暂时歇一会儿 | — | default、living-room、desk、bench | breathe、sit、bench | 完整实现 | 有 |
| drink | 喝水 | water | water | drink | 完整实现 | 有 |
| sleep | 睡觉 | bed | bed | sleep | 完整实现 | 有 |
| rest | 靠在沙发上休息 | living-room | living-room | sit | 完整实现 | 有 |
| prepare | 在书桌前准备明天的课程 | desk | desk | write | 完整实现 | 有 |
| morning-reading | 参加晨读 | desk | desk | read、flip | 完整实现 | 有 |
| morning-class | 上上午的课 | desk | desk | lesson、write | 完整实现 | 有 |
| afternoon-class | 上下午的课 | desk | desk | lesson、write | 完整实现 | 有 |
| homework | 整理笔记和作业 | desk | desk | write | 完整实现 | 有 |
| library-study | 在图书馆补笔记 | desk | desk | write | 完整实现 |  |
| school-board | 看校门口的通知 | notice-board | notice-board | gaze | 完整实现 |  |
| team-project | 整理小组作业的分工记录 | desk | desk | write | 完整实现 |  |
| compare-roles | 一起核对小组作业的分工表 | desk | desk | lesson、talk_sit、listen_sit、write | 通用动作回退：以交谈与记笔记示意核对 |  |
| school-exam | 做一次阶段测验 | desk | desk | write | 完整实现 |  |
| library-read | 在图书馆读书并记几句 | shelves | desk | read、flip、write | 完整实现 | 有 |
| browse-books | 在书架之间挑书 | shelves | shelves | browse、choose | 完整实现 |  |
| buy-novel | 买一本小说 | counter | counter | buy | 完整实现 |  |
| read | 读推理小说 | desk | desk | read、flip | 完整实现 | 有 |
| sketch | 在速写本上画几笔 | desk | desk | draw | 完整实现 | 有 |
| listen-music | 戴着耳机听音乐 | living-room | living-room | music | 完整实现 |  |
| listen-rain | 在窗边听雨 | living-room | window | window | 完整实现 | 有 |
| balcony-view | 在阳台看会儿天色 | balcony | balcony | window | 完整实现 | 有 |
| tidy | 收拾房间和书桌 | living-room | tidy、bedding | tidy、make_bed | 完整实现 | 有 |
| wash | 简单洗漱 | bath | bath | wash | 完整实现 | 有 |
| shower | 洗澡并换上干净衣服 | bath | privacy | 关门 | 完整实现 | 有 |
| laundry | 把洗好的衣服晾到阳台 | balcony | laundry | laundry | 完整实现 |  |
| cups | 烧水并清洗餐具 | kitchen | sink | dishes | 完整实现 | 有 |
| cook | 煮一顿简易家常饭 | kitchen | prep、kitchen | cook_prep、cook | 完整实现 | 有 |
| cook-fresh | 用新鲜食材做饭 | kitchen | prep、kitchen | cook_prep、cook | 完整实现 |  |
| eat-home | 吃自己做的饭 | table | table | eat | 完整实现 | 有 |
| eat-lunch | 在食堂吃午餐 | table | table | eat | 完整实现 | 有 |
| eat-bento | 吃便利店便当 | table | table | eat | 完整实现 |  |
| buy-lunch | 在食堂买午餐 | counter | counter | buy | 完整实现 |  |
| buy-bento | 买一份便当 | counter | shelves、counter | choose、buy | 完整实现 |  |
| staples | 到超市买基础食材 | counter | shelves、counter | choose、buy | 完整实现 | 有 |
| fresh | 到超市挑点新鲜食材 | counter | produce、counter | choose、buy | 完整实现 |  |
| restock-soap | 补买洗漱用品 | counter | sundries、counter | choose、buy | 完整实现 |  |
| milk | 买草莓牛奶 | counter | drinks、counter | choose、buy | 完整实现 |  |
| pudding | 买布丁 | counter | drinks、counter | choose、buy | 完整实现 |  |
| drink-milk | 喝草莓牛奶 | — | default | drink_milk | 完整实现 |  |
| eat-pudding | 吃布丁 | — | default | pudding | 完整实现 |  |
| buy-coffee | 到咖啡厅点一杯饮品 | counter | counter | buy | 完整实现 |  |
| sit-cafe | 坐在咖啡厅慢慢喝饮品 | table | table | sip | 完整实现 |  |
| buy-ticket | 到电影院买一张电影票 | counter | counter | buy | 完整实现 |  |
| movie | 在电影院看一部片子 | screen | screen | movie | 完整实现 |  |
| street-walk | 沿着居民街道散步 | walkway | walkway | walk | 完整实现 |  |
| park-run | 在公园绕一圈慢跑 | track | track | jog | 完整实现 |  |
| track | 在操场练习跑步 | track | track | jog | 完整实现 |  |
| riverside | 沿河岸慢慢走一段 | walkway | walkway | walk | 完整实现 |  |
| rooftop | 在天台吹会儿风 | lookout | lookout | window | 完整实现 |  |
| park-bench | 在公园长椅上坐会儿 | bench | bench | bench | 完整实现 |  |
| store-note | 把旧便笺收进柜子 | cabinet | cabinet | put | 完整实现 | 有 |
| read-note | 从柜里取出旧便笺 | cabinet | cabinet | take | 完整实现 | 有 |
| teacher-talk | 和班主任谈谈最近的分组情况 | table | table | listen_sit、talk_sit、gaze_sit | 完整实现 |  |
| tutoring | 和老师一起补最近的课程 | table | table | listen_sit、write | 完整实现 |  |
| family-call | 打电话商量生活开支 | living-room | living-room | call | 完整实现 |  |
| make-budget | 在家比较下一周的伙食开支 | desk | desk | write | 完整实现 |  |
| talk-old-friend | 就疏远的事好好聊一次 | bench | bench | listen_sit、talk_sit、gaze_sit | 完整实现 | 有 |
| shared-reading | 一起交换阅读笔记 | table | table | read、talk_sit、listen_sit | 完整实现 | 有 |
| shop-display | 帮忙摆好几册新书 | shelves | shelves | sort | 通用动作回退：用一本书示意摆放 |  |

## 地点与入口

机位检查使用真实角色作尺度参照，不据此开放同伴私宅。各地点实景与发现的问题见[场景检查](scenes.md)。

| 地点 | 资源 | 机位数 | 实局 | 行为映射检查 |
| --- | --- | --- | --- | --- |
| 澪的公寓 · room | places/room.glb | 17 | 有 | 29 / 0 / 0 / 0 |
| 居民街道 · street | places/street.glb | 2 | 有 | 17 / 0 / 0 / 0 |
| 居住区 · residential | places/street.glb | 2 |  | 区域入口 |
| 操场 · field | places/field.glb | 3 |  | 5 / 0 / 0 / 0 |
| 学校正门 · school | places/field.glb | 4 | 有 | 18 / 0 / 0 / 0 |
| 教学楼天台 · rooftop | places/rooftop.glb | 4 |  | 5 / 0 / 0 / 0 |
| 小镇公园 · park | places/park.glb | 5 | 有 | 8 / 0 / 0 / 0 |
| 休闲区入口 · leisure | places/park.glb | 2 |  | 8 / 0 / 0 / 0 |
| 河岸步道 · river | places/river.glb | 3 |  | 7 / 0 / 0 / 0 |
| 高二教室 · classroom | places/classroom.glb | 4 | 有 | 12 / 1 / 0 / 0 |
| 学校图书馆 · library | places/library.glb | 5 | 有 | 16 / 0 / 0 / 0 |
| 学校食堂 · canteen | places/canteen.glb | 4 | 有 | 8 / 0 / 0 / 0 |
| 街角咖啡厅 · cafe | places/cafe.glb | 4 |  | 8 / 0 / 0 / 0 |
| 小镇电影院 · cinema | places/cinema.glb | 4 |  | 5 / 0 / 0 / 0 |
| 镇上书店 · bookstore | places/bookstore.glb | 4 |  | 5 / 1 / 0 / 0 |
| 街角便利店 · convenience | places/convenience.glb | 6 |  | 12 / 0 / 0 / 0 |
| 小镇超市 · supermarket | places/supermarket.glb | 5 | 有 | 9 / 0 / 0 / 0 |
| 千夏的家 · chinatsu-home | places/chinatsu-home.glb | 17 |  | 26 / 0 / 0 / 0 |
| 莉奈的家 · rina-home | places/rina-home.glb | 18 |  | 26 / 0 / 0 / 0 |
| 诗织的家 · shiori-home | places/shiori-home.glb | 18 |  | 26 / 0 / 0 / 0 |
| 商业街口 · commerce | places/street.glb | 2 | 有 | 13 / 0 / 0 / 0 |

四栏计数顺序：完整实现 / 通用动作回退 / 尚未实现 / 验证失败。
