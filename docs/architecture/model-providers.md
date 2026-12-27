# 模型接入 · 多服务商与按任务选择

**2026-12-27 · Windows 客户端。** 先填默认模型，再按需要展开「高级配置」选任务。只有两层配置；服务复用、任务开关、神谕授权与输入输出统计见[模型设置](model-center.md)。

正式新局和继续游戏使用同一个入口。只看标题、翻故事、自由探索、备份本机进度或编辑表单均不请求模型；点获取列表只读取所选服务的型号。连接只验证已启用的线路，不发送存档。手动读档会断开连接，关窗或休眠时不补算。

## 使用

1. 选择预设，或选择「自定义」并填写基础地址及请求格式。支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages。兼容服务可使用 HTTPS，本地服务可使用 HTTP 回环地址。
2. 在相应服务填入 API Key（无需密钥的本机服务可以留空）。点击「获取模型列表」读取该地址的模型，或手动填模型 ID。若接口未提供标准的模型列表，例如某些方舟接入点，手动输入服务商给出的模型或接入点 ID。列表包含服务商公布的模型，不保证每个模型都支持所选请求格式。
3. 服务连接和任务设置按所选服务与型号提供相同的可用档位。例如 Ollama 的 GPT-OSS 可选 `default / low / medium / high`。不勾选「单独设置思考等级」时，同一默认服务沿用其档位；另选服务时使用服务默认。勾选后可单独选择；`default` 不发思考参数，由服务商决定（例如 DeepSeek 默认会开思考）。各模型支持的档位不同，已知不支持的组合在请求前提示，不自动降档。例如只支持开关的预设可用 `high` 开启，或选 `default`；Anthropic 非默认档需要支持相应自适应思考的型号。其他兼容网关和模型可能拒绝或忽略参数。
4. 「验证并连接」会发最小 JSON 请求，可能产生费用；失败保留设置，不会换成其他服务。许愿复核仍仅在原先规则需要时触发，能被程序精确核对的愿望不会额外调用模型。

预设：DeepSeek、OpenAI、Anthropic / Claude、Kimi、GLM、通义千问、Gemini（OpenAI 兼容接口）、OpenRouter、硅基流动、火山方舟、Ollama 和 LM Studio。预设是地址和协议模板，不承诺可用账户、余额或模型权限。OpenAI 预设使用 API Key，不接入 ChatGPT 订阅登录。

## 连接与验证

Windows 由受信任的游戏窗口声明本次所选服务，主进程按地址、协议和型号核准请求。加密记住、读档断开和忘记配置见[桌面模型设置](g0-desktop.md#windows-本机模型设置)。不需要另开网页或转发服务；不要把 API Key 写进地址。

本机替身回归见 `tests/provider-api.test.ts`、`tests/model-entry.test.ts`、`tests/model-off.test.ts` 及 [Windows 专项](../../desktop/verify/README.md)。协议验证与真实服务商的可用性、角色表现分开判断。

协议文档：[OpenAI](https://developers.openai.com/api/reference/chat-completions/overview/) · [Anthropic](https://platform.claude.com/docs/en/build-with-claude/adaptive-thinking) · [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/) · [Kimi](https://platform.kimi.com/docs/api/models-overview) · [GLM](https://docs.bigmodel.cn/cn/api/introduction) · [百炼](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/base-url) · [Gemini](https://ai.google.dev/gemini-api/docs/openai) · [OpenRouter](https://openrouter.ai/docs/api/reference/overview) · [硅基流动](https://docs.siliconflow.cn/docs/userguide/quickstart) · [方舟](https://docs.volcengine.com/docs/ark/chat-api?lang=zh) · [Ollama](https://docs.ollama.com/api/openai-compatibility) · [LM Studio](https://lmstudio.ai/docs/developer/openai-compat)。

历史[语义联想与个人回顾](voice-chapters.md)、[对照与限制](../research/voice-boundaries-2026-12-15.md)中的「理解」和逐角色拆配只用于解读当时的试验。
