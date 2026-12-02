# 隔离上下文的子代理模型实验

本实验响应项目所有者 2026-12-02 的授权：用新建子代理代替供应商调用，把返回内容传回真实游戏模拟。不是手写对白演示，也不是把主代理知道的世界真相放进人物提示。

## 调用与记录方法

游戏仍使用正式 `officialTown()`、`InteractionRunner`、`packet`、`fitRequest`、结构校验和事务结算。实验只替换 `TaskPort.respond` 的传输部分。

`node tools/p0-agent-experiment.ts --route=neutral --prepare` 会从固定种子和已声明的初始关系运行，导出尚无回复的请求。请求文件保存实际 `system`、`prompt`、任务种类和输入 SHA-256。新建子代理使用 `fork_turns=none`，仅收到这一份模型请求；不允许查阅仓库、完整世界、其他角色材料或父对话。子代理将原始响应写入对应 `.response.txt`，主代理不替它修正文案、JSON 或事件分支。

再次运行同一命令会重放已有响应，然后导出下一项任务。理解阶段必须先经过程序结算，才会形成表达阶段的提示。日结任务完成后才进入下一天。这个分阶段运行方式将实验调度等待与游戏网络超时分开，不修改生产中的超时策略。

`--prepare` 退出码 2 表示需要真实模型输出，不表示已通过。没有响应时不自动填入 fixture。最终用不带 `--prepare` 的命令完整运行，并用 `--verify` 再次执行，比较完整世界快照的 SHA-256 和每次调用的输入、输出摘要。

## 路线

| 路线 | 目的 | 真实调用 |
|---|---|---|
| `neutral` | 普通分享能正常聊，不强制加关系或生成安排 | 理解、表达 |
| `help` | 明确邀请、角色自主决定，之后实际行动与依赖分开结算 | 理解、表达；后续行动由程序推进 |
| `privacy` | 引号和假设不变成转述授权；人物不获得其他角色私有原因 | 理解、表达 |
| `boundary` | 高依赖不能越过低信任下的忙碌暂缓规则 | 理解、表达 |
| `confide` | 少女自主开口、玩家倾听后的依赖结算，信任可以保持不变 | 主动表达、理解、回应 |
| `offline` | 两个日边界，每日候选与四名角色的日记先完成再推进 | 两次故事、八次日记 |

聊天路线的信任、依赖组合是实验初始条件，通过正式存档校验加载，并不开放一个新的玩家属性修改入口。离线路线使用正式开局。

## 复现

```sh
node tools/p0-agent-experiment.ts --route=neutral --verify
node tools/p0-agent-experiment.ts --route=help --verify
node tools/p0-agent-experiment.ts --route=privacy --verify
node tools/p0-agent-experiment.ts --route=boundary --verify
node tools/p0-agent-experiment.ts --route=confide --verify
node tools/p0-agent-experiment.ts --route=offline --verify
```

比较改动前后的相同协议 fixture：

```sh
node tools/p0-comparison.mjs /path/to/original-e92368d-worktree research/p0/before.json
node tools/p0-comparison.mjs . research/p0/after.json
```

原始材料在 `research/p0/agent-run/`；对照输入和结果在 `research/p0/before.json`、`after.json`。具体成功、失败、修订与结果以同目录记录和最终验收报告为准。本说明本身不代表实验已经执行。

## 适用范围

这属于提示词层面的隔离；子代理工具环境仍共享工作区，不是操作系统级权限沙箱。实验只允许它读取指定请求和写入指定响应，记录这个边界，不把它描述成完全隔离的安全设施。

使用的是用户允许的 GPT-6.2 Astra 子代理，不代表任何外部供应商的付费 API、速度、思考等级映射或较弱模型已经通过。供应商 token 用量和计费不可测；记录 UTF-8 输入输出字节数，不能把字节数冒充 token。确定性长跑和故意构造的错误输入另行统计，不计作真实模型调用。
