# 文字前端参考研究

本次对照 GPT-SoVITS Fabric 的 `e2b41f37c644d777ef09f6fcfba2535b54801182` 和 TRM-UI 的 `44d6e48228bf0e9626837aa10d7ecf4c03a65585`。前者的应用依赖固定指向后者的这个提交。上游结论来自源码，浏览器实测对象是《少女计划》的原生 TypeScript 模块。[Fabric 依赖清单](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/package.json#L24)

| 关注点 | 参考项目中的做法 | 本次适配 |
| --- | --- | --- |
| 切换方向与时长 | TRM 按导航顺序移动相邻两页，侧栏示例沿纵轴。整页推移使用 420 ms 和 `cubic-bezier(.32,.72,0,1)`。[侧栏示例](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/App.tsx#L182-L185) · [时长](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/motion.tsx#L22-L26) · [曲线](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/styles/tokens.css#L69-L73) | 纵向平移一页用 260 ms，曲线为 `cubic-bezier(.22,.72,.18,1)`。返回已经露出的页面时按剩余距离缩短时长。 |
| 连续点击与减弱动效 | TRM 读取正在显示的位移，取消旧动画，再从该位置前往新目标。系统切换到减弱动效时立即收起旧页。[中断处理](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/PageHost.tsx#L89-L148) | 读取浏览器动画已完成的位移，保留当前画面里各页的边缘。第三页从可见区域外接入，最后点击的页面立即接管交互。系统减弱动效、外观设置减弱动效或标签进入后台时直接停在目标页。[页面模块](../../src/player/page-host.ts) |
| 输入、阅读位置与世界时间 | Fabric 保留页面输入、筛选和滚动，区分继续运行与暂停页面监听两种策略。TRM 在启动动画前恢复滚动，并把离场页设为 `inert` 和 `aria-hidden`。[Fabric 页面策略](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src/components/PageHost.tsx#L13-L27) · [滚动恢复](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/PageHost.tsx#L111-L120) · [离场页](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/PageHost.tsx#L219-L236) | 沿用每页原有 DOM，记住独立滚动位置，离场内容立即退出键盘与辅助技术导航。世界时钟由应用统一推进。刷新世界数据与用户换页分别调用各自的入口。[应用外壳](../../src/player/text-shell.ts) |
| 设置分栏与动态布局 | Fabric 把分类控件置于切换区外，切换内容时由容器适应高度。TRM 的工作区在默认 900 px 断点切换列表与详情，设置行在容器宽度小于 560 px 时把控件移至标签下方。[Fabric 设置](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src/pages/SettingsPage.tsx#L116-L155) · [Fabric 切换容器](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src/components/CatalogTransition.tsx#L12-L23) · [内容高度](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/motion.tsx#L63-L101) · [工作区](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/Workbench.tsx#L43-L115) · [设置行](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/styles/components.css#L968-L985) | 桌面分类在左，表单在右。视口宽度至 760 px 时分类改为横向标签，至 420 px 时普通文本字段纵向排列。每个分类保留表单节点和阅读位置。[设置布局](../../src/player/settings.css) · [分类切换](../../src/player/player-settings.ts) |

## 许可与复用范围

TRM-UI 的 MIT 文件署名为 2026 Turing Mirror Software / 图灵镜。Fabric 的 README 将项目源码标为 MIT，所链许可文件列出 2023 年的 liujing04、源文雨、Ftps。模型权重、角色包与第三方资源各有许可。本轮借鉴以上交互行为，页面模块、样式和测试均独立实现。若再分发上游代码的副本或实质部分，应随附该来源的版权与许可声明。[TRM-UI 许可](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/LICENSE) · [Fabric 许可说明](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/README.md#L101-L105) · [Fabric 所链的 MIT 文件](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src-tauri/engine-payload/LICENSE)

## 重跑页面切换验收

安装仓库开发依赖后，运行 `node tools/page-host-browser.mjs`。脚本使用 Playwright Chromium，也支持用 `BROWSER_EXECUTABLE` 指定本机浏览器。esbuild 将实际页面模块编入临时测试页，浏览器以本地文件打开。通过后的实测坐标、浏览器版本与草稿状态记录在 `dist/frontend-evidence/page-host.json`，临时页面随即清理。[验收脚本](../../tools/page-host-browser.mjs)

Chromium 141.0.7390.37 实测覆盖三次中途改向。脚本在指定动画进度读取真实页面坐标，同一帧重新定向后，可见页的纵坐标变化最大为 0.000031 CSS 像素，验收上限为 0.51。另验证连续 101 次导航后选中最后指定页、中文草稿与选区、两页各自的 214 / 547 像素滚动位置、离场页键盘状态、系统与应用减弱动效、缺少动画 API 时的回退，以及销毁后的清理。后台场景由测试页模拟可见性事件。
