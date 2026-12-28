# 玻璃导航与横向换页

> **历史记录** · 以下规则、包名和命令只对应当时版本。开发与验收请用[现行入口](../../README.md#设计与开发文档)。

2026-12-02，根据本轮界面反馈实现；基于已合入三项 P0 与手动读档修复的 `main`（`64ca8023`）。本说明补充并更新[上一版纯文本前端](text-frontend.md)的视觉与切页行为，世界运行方式沿用主分支。

桌面保留左侧玻璃导航。窄屏把它排成常驻横条，可以左右滚动，再用原有菜单按钮展开全部入口。宽屏观察页将澪的地点、活动和正文放在主栏，旁边列出同场人物、最近三条公开足迹与最近一篇日记的摘录。窄屏按阅读顺序叠放。日记尚未生成时，页面显示等候状态。[外壳](../../src/player/text-shell.ts) · [观察页与数据来源](../../src/player/reading-pages.ts) · [响应式布局](../../src/player/text-shell.css)

## 胶囊怎样跟着页面走

主导航和设置分类各自复用一枚选中胶囊。点击时，胶囊从屏幕上的当前位置滑到目标按钮，中途略微拉长，到位时收回。正文横拖时，页面容器按手指位移推开当前页，露出相邻页，把同一进度交给导航的 `preview`。松手后依据距离与速度前进或归位。整页点击切换用 420 ms，手指已推过一段时，只补完剩余距离。[胶囊](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/src/player/liquid-navigation.ts) · [手势](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/src/player/navigation-gesture.ts) · [页面容器](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/src/player/page-host.ts)

页面沿用原有 DOM，各自记住滚动位置，切回时保留输入草稿。离场页设为 `inert` 和 `aria-hidden`。文本选择、按钮、表单和纵向滚动沿用原有操作。开启系统或游戏内的减弱动效后，选页直接就位。浏览器缺少 Web Animations API 时也可以点击换页。[页面状态](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/src/player/page-host.ts) · [外观和输入监听](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/src/player/navigation-gesture.ts)

## 玻璃的实现范围

主要面板采用约 24–32 px 圆角。半透明底色透出背后的色差，上沿亮线、下沿阴影和接触投影交代厚度，正文使用实底保证阅读。支持 `backdrop-filter` 时再叠加背景模糊。原生 TypeScript、CSS 与 Web Animations API 就能完成这种材质和位移，单文件 HTML 仍可离线打开。此处用表面着色和轻微形变近似玻璃观感，逐像素偏折背景的光学折射超出本轮实现范围。[材质样式](../../src/player/text-shell.css) · [Fabric 固定版本源码研究](../research/ui-glass-motion-reference.md)

实现难度中等，主要工作在快速改向、拖拽取消、动画途中接手，以及手势与正常阅读的协调。已有的页面保留机制可以继续使用，本轮没有增加运行时依赖。移动端标签条超出屏幕宽度时，让它保留浏览器原生横滚；正文仍可横拖换页。

## 验收命令

在 Node.js 24、已安装开发依赖的环境中运行以下命令。浏览器脚本使用 Playwright Chromium，也可用 `BROWSER_EXECUTABLE` 指向本机 Chromium。

```sh
npm run typecheck
npm run build
node tools/page-host-browser.mjs
node tools/ui-glass-browser.mjs
```

## 本地验收结果

在上述主分支基础上，使用 Node.js 24.22.3 与 Chromium 141.0.7390.37 运行：

| 验收 | 实际结果 |
| --- | --- |
| `npm run check` | 通过；181 项单元测试无失败，类型检查、模拟检查、构建及离线人格评测完成 |
| `npm run test:browser` | 通过；包含正式前端、页面容器、玻璃导航及本轮整页手势测试 |
| `npm run test:p0-browser` | 通过；离线日结、模型连接入口、手动读档后的继续结算及凭证隔离保持正常 |
| 触摸跟手 | 480 px 容器内拖动 105 px，两页位置为 −105 / 375 px，预览进度为 0.21875；未提前提交切页 |
| 中途接手与改向 | 点击动画途中接手、反向拖动和取消均通过，页面与胶囊保持连续位置 |
| 响应式与主题 | 1920×1080、1440×900、1280×720、768×1024、390×844、320×568 的观察、小镇、模型设置页无横向溢出；另检查浅色、深色与两处胶囊定位 |
| 状态保留 | 草稿、选区、独立滚动、中文输入与键盘交互通过；暂停世界在界面操作前后导出的存档逐字节一致 |
| 离线与回退 | 本轮界面检查无 HTTP(S) 请求及页面异常；系统／游戏内减弱动效、无 WAAPI 回退通过 |

详细数据由测试生成到 `dist/frontend-evidence/page-host.json` 和 `dist/frontend-evidence/glass-motion/verification.json`，同目录含桌面、手机、深色、设置页与拖拽中途截图。CI 的 `shoujo-frontend-evidence` 附件会收集这些文件，不再另发文字游戏。[整页验证脚本](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/tools/ui-glass-browser.mjs) · [页面容器测试](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/tools/page-host-browser.mjs) · [胶囊测试](https://github.com/zonghengtianxiazhouge/shoujo-plan/blob/e5557170905f554024c4940359c2b099a261f512/tools/liquid-navigation-browser.mjs)

本轮浏览器验收使用 Chromium 的鼠标与真实触摸输入事件。iOS Safari、Firefox 和低性能手机实机的帧率尚未测量。
