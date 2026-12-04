# R2.1 模型补测｜c03 的两种位置都能回答；两项补测仍被授权门槛拦住

[先打开 c03 匿名盲稿](evidence/blind-c03-placement.md) · [评后揭晓](evidence/c03-placement-key.json) · [完整请求、原文和实际送达](evidence/ef-context-sol-low.jsonl)

## 已完成：只移动偏好的 c03 配对

复用[事先冻结的两份出站材料](evidence/ef-context-audit.json)，逐字段确认实发请求完全一致。两边来自同一个可重放快照、同一份理解；只把「较为喜欢推理小说；较为喜欢用速写本画生活小事」从文学卡后的系统行移到结构化 `tendency` 字段。两份都没有示例、没有新增理解请求。官方 Responses API 两次均返回 `gpt-6.2-sol`，请求 `reasoning.effort=low`，两条原文均通过解码并经引擎实际送达。

| 位置 | 输入 token | 输出 token | 思考 token | API 耗时 |
|---|---:|---:|---:|---:|
| 系统提示中的静态行 | 563 | 54 | 0 | 3.061 秒 |
| 编译后的 `tendency` 字段 | 563 | 54 | 0 | 2.307 秒 |

两条都答了推理小说，也都追问了玩家新买的书。这个配对说明，原 c03 不必靠动态编译才能答出偏好：把同一事实放进静态材料，它也答出来了。单次配对不能判断哪种写法更自然，也不能把两次延迟差当成固定成本。原 E/F 整套对照不改不重跑；这两条交给人工单独评。

## 阻塞与范围：不把旧输出、离线回放或接口错误算作新结果

- **Sol medium：`l12/F`、`l49/C`，只比较两次表达。** 原始 Sol low 已在 [51 轮记录](evidence/sol-long/) 中保留；冻结重放逐项核对原请求、理解与送达。收到 Dot 转来的项目所有者确认后，以原定命令申请执行。进程启动前再次被拒：授权仅出现在工具转述中，需要用户在当前 Codex 对话直接确认，不能据此向 Sol medium 外发项目上下文。两条都没发出，也没有改用其它入口。
- **Nano：原定五组、51 轮连续轨迹，暂不重试。** 指定 `gpt-5.4-nano-2026-03-17` / `none`，旧批次 [116 次请求](evidence/nano-long/calls.jsonl)保留：76 次表达因 HTTP 400 拒收，原因为 `Response input messages must contain the word 'json' in some form to use 'text.format' of type 'json_object'.` 其余 40 次 HTTP 200 中，37 次结构校验通过、3 次不合规，不能构成完整对照。现有表达格式已经修正；先前 Nano 外发审批也要求用户直接确认，当前未尝试绕行。补跑时只复用完整且请求完全相同的成功记录，其余另存，覆盖这 51 轮而不是把 64 条独立来话拼接。

已执行的 Luna high / Sol low 口语与跨日实验不重跑。正式默认 A 不变。

```powershell
# c03 诊断与两份受控参数：离线，只写新文件。
node research/r21/ef-context-audit.mjs research/r21/local-ef-audit.json
```
