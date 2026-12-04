# 少女计划 R 系列 Codex 交接包

版本 1.0 · 2026-12-05 · 本包是完整规划与隔离契约小样，游戏实现交给后续 Codex。

[资料空间总入口](https://chatgpt.com/space/page_963fe4d438108191a7ee199907bba838) · [完整执行提示词](https://chatgpt.com/space/page_04d9cdcf4cf88191847496aee95a0712)

## 从哪里开始

先读 06-codex-prompt.md，将完整提示词交给 Codex；执行者按 00-master-plan.md、01-contracts.md、各 R 分册和 05-codex-runbook.md 接手。执行工作的顺序由 backlog.json 的 22 个任务和 acceptance-cases.json 的 40 个用例约束。所有生产验收均未执行。

| 文件 | 用途 |
| --- | --- |
| 00-master-plan.md | 最终目标、R1–R6 原编号、事实基线、顺序与边界 |
| 01-contracts.md | 本人知情、同一档案、意图、耐久交付、演化权限 |
| 02-r1-r3.md | 主观评价、自由承诺和四人自主生活 |
| 03-r2-evaluation.md | 自然表达、日记、A/B/C 和个人体验门 |
| 04-r4-r6.md | 主动联想、可反证规则、统一演化与长期验收 |
| 05-codex-runbook.md | 自主推进、预算、失败、分支、证据与中断恢复 |
| 06-codex-prompt.md | 可直接复制的完整执行提示词 |
| 07-execution-board.md | 22 项任务和 40 项验收的可读全文 |
| 08-reference.md | 小样代码、说明和实际运行结果 |
| backlog.json | 任务依赖、实现逻辑、交付、适用门与未执行初值 |
| acceptance-cases.json | 前提、输入、预期、失败与证据要求 |
| baseline-lock.json | 规划时版本；executionBaseline 等待开工填写 |
| SOURCES.md | 固定提交与原设计、历史报告的证据索引 |
| decision-log.md | 本次整合解决的关键冲突 |
| space-index.json | 对应的真实资料页链接 |
| reference/ | 无依赖 Node 小样和实际 JSON 报告 |
| evidence/ | 规划数据与页面回读的验证记录 |
| manifest.json | 包内各文件的 SHA-256 校验 |

## 小样怎样运行

在包目录运行：

```sh
node --check reference/demo.mjs
node reference/demo.mjs
```

本次 Node v24.22.3 实跑 19/19 通过，模型调用 0，真人评分 0。语义标签是人工 fixture；只演示内存及来源契约，不证明自然表达、四人生活、耐久存储或完整 R5 学习准入。

## 怎样核对包完整

用 Python 运行以下命令。它只校验文件完整性，不运行游戏测试。

```sh
python3 - <<'PY'
import hashlib, json
from pathlib import Path
root=Path('.')
manifest=json.loads((root/'manifest.json').read_text())
for entry in manifest['files']:
    data=(root/entry['path']).read_bytes()
    assert hashlib.sha256(data).hexdigest()==entry['sha256'],entry['path']
print('All package files match manifest')
PY
```

## 接续规则

不假定本地 Codex 能直接登录私人资料页；本包已经包含完整正文与机读文件。进入实际仓库后重新核对最新 main、PR 和权限。无需逐个任务再问方向；只有真实缺少的人测、额度、凭证或超出既定产品范围的决定才形成外部阻塞。保存可以审阅和恢复的结果，继续无阻塞工作。

完整目标的核心门不能省略。所有者本人 24 个匿名配对情境的体验是个人版人测；可选 24 人人群扩验另列。Codex 提交 PR，由 Dot 独立审查处理正式默认和合并。

