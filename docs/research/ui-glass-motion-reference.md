# Fabric 顶部导航的玻璃与横向换页

Fabric 的正式标题栏把当前页交给 TRM-UI 的 `SegmentControl`。页面容器沿用 `PageHost` 默认的横轴。先前研究提到的纵向推页来自 TRM 的侧栏示例。这次以正式标题栏为参照，源码固定到 Fabric `e2b41f37` 和它锁定的 TRM-UI `44d6e482`。[应用依赖](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/package.json#L19-L25) · [正式标题栏](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src/components/TitleBar.tsx#L149-L161) · [应用页面容器](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src/components/PageHost.tsx#L20-L33) · [默认轴向](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/PageHost.tsx#L76-L80)

## 可以从源码复核的表现

| 观察点 | 上游行为与出处 |
| --- | --- |
| 选中块在标签间移动 | 整条导航共用一枚胶囊。点击当帧选页，胶囊从当前的位置和速度弹向新按钮。按住胶囊可以拖动，途中宽度随相邻按钮插值。松手按最近速度向前估计 160 ms 选落点，停住超过 80 ms 再松手时按当前位置落下。[输入与捕获](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L80-L118) · [点击](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L168-L175) · [松手与宽度](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L334-L369) · [参数](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L237-L244) |
| 文字经过镜片 | 胶囊裁出一份跟原标签对齐的文字。内层沿反方向平移，只放大镜片下的字，静止为 1.08 倍，按住为 1.16 倍。速度控制胶囊的拉伸与压扁，文字层补偿形变。上缘的亮线、下缘的暗线和接触阴影在纯色轨道上仍能辨认。启用壁纸后才增加背景模糊与饱和度。[镜片与绘制](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L189-L234) · [材质](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/styles/components.css#L52-L66) |
| 页面随导航水平推移 | 相邻两页首尾相接，共用水平位移。中途改向先读屏幕当前的 `transform`，再驱动下一段 WAAPI 动画。420 ms 的换页曲线停在目标页边缘，轻微回弹留给胶囊。该版本的导航拖动在松手时提交页面，窄至 520 px 的 Fabric 使用静态紧凑控件。[页面接续](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/PageHost.tsx#L122-L148) · [时长](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/motion.tsx#L22-L26) · [曲线](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/styles/tokens.css#L65-L75) · [窄屏条件](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/app/src/App.tsx#L441-L446) · [紧凑形态](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L176-L192) |

## 《少女计划》的原生实现建议

- **胶囊与页面共用一次手势进度。** 在既有页面容器上读起点、视口宽度和相邻页方向。横向意图明确后，让两张页面按手指的实际位移平移，让胶囊在两个按钮中心之间同步插值。松手后才提交目标或回到起点。连续点击可复用现有容器的中断和滚动保留机制。原生 Pointer Events、`requestAnimationFrame` 和 Web Animations 足以实现，无需增加 React 依赖。
- **把视觉深度留在内容周围。** 外壳用面积较大的圆角，内部内容区用稍小的圆角，胶囊用全圆角。在纸面和控件下铺可透见的色差，亮边与窄投影区分前后层。桌面首屏可把澪此刻的位置、正在做的事和近期已发生的事实放进相邻阅读区。小屏按阅读次序叠放。较大的圆角和小镇内容编排是本作的选择，上游卡片与按钮的基础半径分别为 14 px、8 px。[上游尺寸](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/styles/tokens.css#L61-L65)
- **保留阅读、缩放与控件原有交互。** 横向手势区域可声明 `touch-action: pan-y pinch-zoom`。纵向滚动、多指缩放、文字选区、表单和内层横向滚动优先。浏览器接管时会发出 `pointercancel`，应恢复已选页。保留按钮的焦点与键盘路径，装饰镜片设 `aria-hidden`。减弱动效时直接对齐目标，缺少 WAAPI 时仍可换页。[W3C 指针手势](https://www.w3.org/TR/pointerevents3/#the-touch-action-css-property) · [WAI 页签键盘约定](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
- **玻璃应能在关闭模糊的条件下辨认。** `backdrop-filter` 采样到最近的背景根为止，父层设了透明度或滤镜，子控件可能无法采到远处的壁纸。用半透明底色、边缘高光、接触阴影作基础，浏览器支持时再增强模糊。文字透镜只需要 CSS 裁切与位移，移动期间才启用合成提示。[浏览器背景采样说明](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter#backdrop_root) · [上游静止时的处理](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/src/trm/components/SegmentControl.tsx#L216-L234)

## 许可

这里记录交互观察与独立实现建议。TRM-UI 采用 MIT，署名为 2026 Turing Mirror Software / 图灵镜，分发其源码副本或实质部分时需附上版权和许可声明。Fabric README 将项目源码列为 MIT，模型、角色包和第三方资源分别遵循原许可。本次取材限于导航与页面控件的行为。[TRM-UI 许可](https://github.com/Turing-Mirror/TRM-UI/blob/44d6e48228bf0e9626837aa10d7ecf4c03a65585/LICENSE#L1-L15) · [Fabric 许可说明](https://github.com/Turing-Mirror/GPT-SoVITS-Fabric/blob/e2b41f37c644d777ef09f6fcfba2535b54801182/README.md#L101-L105)
