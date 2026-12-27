# 模型接入 · 多服务商与按任务选择

> **历史记录** · 以下规则、包名和命令只对应当时版本。开发与验收请用[现行入口](../../README.md#设计与开发文档)。

**2026-12-27 · Windows 客户端。** 先填默认模型，再按需要展开「高级配置」选任务。只有两层配置；服务复用、任务开关、神谕授权与输入输出统计见[模型设置](model-center.md)。

正式新局和继续游戏使用同一个入口。只看标题、翻故事、自由探索、备份本机进度或编辑表单均不请求模型；点获取列表只读取所选服务的型号。连接只验证已启用的线路，不发送存档。手动读档会断开连接，关窗或休眠时不补算。

## 使用

1. 选择预设，或选择「自定义」并填写基础地址及请求格式。支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages。兼容服务可使用 HTTPS，本地服务可使用 HTTP 回环地址。
2. 在相应服务填入 API Key（无需密钥的本机服务可以留空）。点击「获取模型列表」读取该地址的模型，或手动填模型 ID。若接口未提供标准的模型列表，例如某些方舟接入点，手动输入服务商给出的模型或接入点 ID。列表包含服务商公布的模型，不保证每个模型都支持所选请求格式。
3. 服务连接和任务设置按所选服务与型号提供相同的可用档位。例如 Ollama 的 GPT-OSS 可选 `default / low / medium / high`。不勾选「单独设置思考等级」时，同一默认服务沿用其档位；另选服务时使用服务默认。勾选后可单独选择；`default` 不发思考参数，由服务商决定（例如 DeepSeek 默认会开思考）。各模型支持的档位不同，已知不支持的组合在请求前提示，不自动降档。例如只支持开关的预设可用 `high` 开启，或选 `default`；Anthropic 非默认档需要支持相应自适应思考的型号。其他兼容网关和模型可能拒绝或忽略参数。
4. 「验证并连接」会发最小 JSON 请求，可能产生费用；失败保留设置，不会换成其他服务。许愿复核仍仅在原先规则需要时触发，能被程序精确核对的愿望不会额外调用模型。

预设：DeepSeek、OpenAI、Anthropic / Claude、Kimi、GLM、通义千问、Gemini（OpenAI 兼容接口）、OpenRouter、硅基流动、火山方舟、Ollama 和 LM Studio。预设是地址和协议模板，不承诺可用账户、余额或模型权限。OpenAI 预设使用 API Key，不接入 ChatGPT 订阅登录。

## 历史研究入口（非当前客户端）

以下是早期的[语义联想与个人回顾](voice-chapters.md)、[对照与限制](../research/voice-boundaries-2026-12-15.md)及 Web 本机转发记录。历史版本对「理解」与角色的拆配已不适用于当前青庭町。

### 跨域与本机转发

有些服务拒绝浏览器发出的跨域请求。项目内先运行 `npm run build:3d`，再运行 `npm run serve:town`，打开 [本机入口](http://127.0.0.1:4176/life.html)。旧的 `/town` 地址会带着原查询参数跳转到同一个 3D 入口。官方预设允许使用本机转发；自定义基础地址须由操作者在启动前显式放进 `SHOUJO_MODEL_BASES`，逗号分隔。不同地区的服务可选「自定义」，不要把 API Key 放进 URL。

本机转发只监听回环网卡，只处理同源页面请求，按预置基础地址和固定 API 路径放行，不跟随重定向。直开版不会隐式使用在线代理。密钥只在当前页面里使用，不写入存档、运行缓存、外观配置或日志；刷新和读档后需重新连接。模型仍只收到现有任务获准读取的材料，世界结算和神权权限检查不变。

协议文档：[OpenAI](https://developers.openai.com/api/reference/chat-completions/overview/) · [Anthropic](https://platform.claude.com/docs/en/build-with-claude/adaptive-thinking) · [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/) · [Kimi](https://platform.kimi.com/docs/api/models-overview) · [GLM](https://docs.bigmodel.cn/cn/api/introduction) · [百炼](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/base-url) · [Gemini](https://ai.google.dev/gemini-api/docs/openai) · [OpenRouter](https://openrouter.ai/docs/api/reference/overview) · [硅基流动](https://docs.siliconflow.cn/docs/userguide/quickstart) · [方舟](https://docs.volcengine.com/docs/ark/chat-api?lang=zh) · [Ollama](https://docs.ollama.com/api/openai-compatibility) · [LM Studio](https://lmstudio.ai/docs/developer/openai-compat)。

验证：`npm run check`、`npm run test:browser`。浏览器用受控 HTTP 替身验证三种协议、列表读取、手动回退、六项路由、思考参数和真实玩家入口；本机转发由独立服务替身验证。以上不等于已登录并向每家真实服务发起付费调用。
