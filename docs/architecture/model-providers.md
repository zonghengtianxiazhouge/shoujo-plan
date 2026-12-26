# 模型接入 · 多服务商与按任务选择

**2026-12-26 · 项目所有者指令：正式游戏开局前必须选好模型，取消桌面二次连接确认。** Windows 新局、续玩使用同一个普通模型入口。项目所有者后续确认（05）：标题「自由探索」例外，直接进入独立探索，不使用连接权限、不验证或写入生活进度。标题页「备份本机进度」只读取并校验已有进度，按手动存档格式导出，不补算或联网。只看标题、翻阅故事、修改表单不请求模型；点获取列表只读取该项服务的型号。已记住的单服务可一键连接，多服务先显示设置。必须选择服务商并填写默认模型 ID（各任务都已单独填写型号时可不填默认 ID），校验确实启用的线路；自定义和本机服务可按需免密钥。验证、跨日补算和后续模型调用按用量规则执行。许愿规划不随开局连接。神谕页可明确选择本次沿用澪已验证的表达服务，或另接独立服务；选择沿用本身不联网，断开交流、更换服务或读档后失效。让同学自主交谈须在标题连接卡或游戏设置中另行选择，参加记录不代替本次授权。

验证只取存档的游戏日和本次适用的学校范围，不构造模拟、不发存档内容。每条不同的有效线路验证一次，成功后把同一个连接交给实际会话。失败停在设置页；新局翻完五屏才创建世界。以前按程序推进的离开时段仍按程序补算。手动读档仍断开，不暗中重连。程序模拟和开发用旧入口组件夹具可以独立运行，不作为正式游戏的跳过入口。

在「设置 → 模型」展开「高级设置 · 预算与用量」查看任务、预算和账本，详见[模型管理中心](model-center.md)。Windows 可选择记住凭证，重开仍须手动连接；下述不持久化密钥说明针对 Web。

正式小镇可分别配置「交流与日记」和「神谕服务」。高级设置保留分项配置。青庭町把原「候选故事」显示为「备用线路」：仅当启用的任务借用它时才按实际任务验证。旧局保留原用途。每项都能继承默认连接、模型和思考等级，也能单独指定服务与密钥。更换服务先断开原连接，不把旧服务的密钥自动交给新地址。

## 使用

1. 选择预设，或选择「自定义」并填写基础地址及请求格式。支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages。兼容服务可使用 HTTPS，本地服务可使用 HTTP 回环地址。
2. 在相应服务填入 API Key（无需密钥的本机服务可以留空）。点击「获取模型列表」读取该地址的模型，或手动填模型 ID。若接口未提供标准的模型列表，例如某些方舟接入点，手动输入服务商给出的模型或接入点 ID。列表包含服务商公布的模型，不保证每个模型都支持所选请求格式。
3. 服务连接和任务设置按所选服务与型号提供相同的可用档位。例如 Ollama 的 GPT-OSS 可选 `default / low / medium / high`。各任务不勾选「单独设置思考等级」时使用对应组的档位，换任务服务不会改变这个设置。勾选后可单独选择；`default` 不发思考参数，由服务商决定（例如 DeepSeek 默认会开思考）。各模型支持的档位不同，已知不支持的组合在请求前提示，不自动降档。例如只支持开关的预设可用 `high` 开启，或选 `default`；Anthropic 非默认档需要支持相应自适应思考的型号。其他兼容网关和模型可能拒绝或忽略参数。
4. 「验证并连接」会发最小 JSON 请求，可能产生费用；失败保留设置，不会换成其他服务。旧局候选故事留空仍用本地规则。许愿复核仍仅在原先规则需要时触发，能被程序精确核对的愿望不会额外调用模型。

预设：DeepSeek、OpenAI、Anthropic / Claude、Kimi、GLM、通义千问、Gemini（OpenAI 兼容接口）、OpenRouter、硅基流动、火山方舟、Ollama 和 LM Studio。预设是地址和协议模板，不承诺可用账户、余额或模型权限。OpenAI 预设使用 API Key，不接入 ChatGPT 订阅登录。

小镇可选[语义联想与个人回顾](voice-chapters.md)。例如「交流与日记」用官方 OpenAI Responses 的 `gpt-6.3-astra` / `low`，在高级设置里展开「交流与日记 · 分项设置 → 理解」，点**填入推荐的理解模型**（`gpt-6.1-terra` / `medium`），表达和日记继续继承。这只改输入框，不替你换服务、复制密钥或连接。若整组不是 OpenAI，可以在「理解」单独选 OpenAI，再填该服务的密钥。确认后再「验证并连接」。`default` 不等于中档。

理解会收到澪可知的近期对话和候选旧事，日记可同时整理她未公开的片段。她在回顾中选留的短句会随片段提供给后续回顾和理解，想起时也会发给表达模型。只用实际听见的部分。请按这些数据的实际去向决定是否连接。只把组默认模型改成 Terra 不会额外发送候选；此前使用官方 `gpt-6-luna` 的路径保留。没有常驻的第二个助手或每轮额外请求。桌面只接受对应官方端点、型号与固定的结构；不能自行提交任意输出模式。详见[方案对照与限制](../research/voice-boundaries-2026-12-15.md)。

## 跨域与本机转发

有些服务拒绝浏览器发出的跨域请求。项目内先运行 `npm run build:3d`，再运行 `npm run serve:town`，打开 [本机入口](http://127.0.0.1:4176/life.html)。旧的 `/town` 地址会带着原查询参数跳转到同一个 3D 入口。官方预设允许使用本机转发；自定义基础地址须由操作者在启动前显式放进 `SHOUJO_MODEL_BASES`，逗号分隔。不同地区的服务可选「自定义」，不要把 API Key 放进 URL。

本机转发只监听回环网卡，只处理同源页面请求，按预置基础地址和固定 API 路径放行，不跟随重定向。直开版不会隐式使用在线代理。密钥只在当前页面里使用，不写入存档、运行缓存、外观配置或日志；刷新和读档后需重新连接。模型仍只收到现有任务获准读取的材料，世界结算和神权权限检查不变。

协议文档：[OpenAI](https://developers.openai.com/api/reference/chat-completions/overview/) · [Anthropic](https://platform.claude.com/docs/en/build-with-claude/adaptive-thinking) · [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/) · [Kimi](https://platform.kimi.com/docs/api/models-overview) · [GLM](https://docs.bigmodel.cn/cn/api/introduction) · [百炼](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/base-url) · [Gemini](https://ai.google.dev/gemini-api/docs/openai) · [OpenRouter](https://openrouter.ai/docs/api/reference/overview) · [硅基流动](https://docs.siliconflow.cn/docs/userguide/quickstart) · [方舟](https://docs.volcengine.com/docs/ark/chat-api?lang=zh) · [Ollama](https://docs.ollama.com/api/openai-compatibility) · [LM Studio](https://lmstudio.ai/docs/developer/openai-compat)。

验证：`npm run check`、`npm run test:browser`。浏览器用受控 HTTP 替身验证三种协议、列表读取、手动回退、六项路由、思考参数和真实玩家入口；本机转发由独立服务替身验证。以上不等于已登录并向每家真实服务发起付费调用。
