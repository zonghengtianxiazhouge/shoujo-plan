# 模型接入 · 多服务商与按任务选择

正式小镇的「设置 → 模型」默认是离线示例。联网可分别配置「交流与日记」和「许愿规划」两组默认服务。两组下的「单独配置各任务」支持理解、表达、日记与整理、候选故事、许愿规划和许愿复核六项。每项都能继承默认连接、模型和思考等级，也能单独指定服务与密钥。更换服务先断开原连接，不把旧服务的密钥自动交给新地址。

## 使用

1. 选择预设，或选择「自定义」并填写基础地址及请求格式。支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages。兼容服务可使用 HTTPS，本地服务可使用 HTTP 回环地址。
2. 在相应服务填入 API Key（无需密钥的本机服务可以留空）。点击「获取模型列表」读取该地址的模型，或手动填模型 ID。若接口未提供标准的模型列表，例如某些方舟接入点，手动输入服务商给出的模型或接入点 ID。列表包含服务商公布的模型，不保证每个模型都支持所选请求格式。
3. 按需选择思考级别。单独换服务不会丢掉「沿用默认等级」；若想让该服务自行选择，明确选「服务默认」。服务默认不发送思考参数；DeepSeek 主配置预选「关闭」以延续原来的低成本行为，选「服务默认」则使用 DeepSeek 的当前默认，不强制关闭。已知只支持开关的预设用「关闭」与「高」表示关闭与开启。已知不支持的组合（例如 Gemini 3/4 或 Ollama 的 GPT-OSS 选择关闭）会在发请求前提示，不自动降档；其他兼容网关和模型可能拒绝或忽略参数。Anthropic 非默认思考档使用支持自适应思考的型号；具体覆盖取决于服务商和型号。
4. 「验证并连接」会发最小 JSON 请求，可能产生费用；失败不会切走当前离线模式。候选故事留空仍用本地规则。许愿复核仍仅在原先规则需要时触发，能被程序精确核对的愿望不会额外调用模型。

预设：DeepSeek、OpenAI、Anthropic / Claude、Kimi、GLM、通义千问、Gemini（OpenAI 兼容接口）、OpenRouter、硅基流动、火山方舟、Ollama 和 LM Studio。预设是地址和协议模板，不承诺可用账户、余额或模型权限。OpenAI 预设使用 API Key，不接入 ChatGPT 订阅登录。

## 跨域与本机转发

有些服务拒绝浏览器发出的跨域请求。项目内先运行 `npm run build`，再运行 `npm run serve:town`，打开 [本机入口](http://127.0.0.1:4176/town)。官方预设允许使用本机转发；自定义基础地址须由操作者在启动前显式放进 `SHOUJO_MODEL_BASES`，逗号分隔。不同地区的服务可选「自定义」，不要把 API Key 放进 URL。

本机转发只监听回环网卡，只处理同源页面请求，按预置基础地址和固定 API 路径放行，不跟随重定向。直开版不会隐式使用在线代理。密钥只在当前页面里使用，不写入存档、运行缓存、外观配置或日志；刷新和读档后需重新连接。模型仍只收到现有任务获准读取的材料，世界结算和神权权限检查不变。

协议文档：[OpenAI](https://developers.openai.com/api/reference/chat-completions/overview/) · [Anthropic](https://platform.claude.com/docs/en/build-with-claude/adaptive-thinking) · [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/) · [Kimi](https://platform.kimi.com/docs/api/models-overview) · [GLM](https://docs.bigmodel.cn/cn/api/introduction) · [百炼](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/base-url) · [Gemini](https://ai.google.dev/gemini-api/docs/openai) · [OpenRouter](https://openrouter.ai/docs/api/reference/overview) · [硅基流动](https://docs.siliconflow.cn/docs/userguide/quickstart) · [方舟](https://docs.volcengine.com/docs/ark/chat-api?lang=zh) · [Ollama](https://docs.ollama.com/api/openai-compatibility) · [LM Studio](https://lmstudio.ai/docs/developer/openai-compat)。

验证：`npm run check`、`npm run test:browser`。浏览器用受控 HTTP 替身验证三种协议、列表读取、手动回退、六项路由、思考参数和真实玩家入口；本机转发由独立服务替身验证。以上不等于已登录并向每家真实服务发起付费调用。
