# SeatMark 前端设计规范（v3 · 清透工具蓝 × 极简扁平精密体系）

SeatMark 全站（Marketing 官网内容站 + Studio / Seating / Banquet 沉浸工作台）的唯一视觉真相源。
所有令牌集中定义于 `src/assets/main.css` 的三层结构（Primitive → Semantic → Component），业务组件禁止手写裸十六进制、裸阴影（`shadow-sm`/`shadow-xs`/`shadow-[...]`）或非规范边框透明度。

---

## 1. 基础主线规范（Foundations）

### 1.1 设计原则

- **作品至上**：实体 A4/A5/A3 纸张与标签模板永远是视觉主角，界面壳层保持明亮、克制、零视觉噪声。
- **极致扁平，边界清晰**：常规按钮、输入框、勾选框一律**零投影**，仅靠清晰细边框、背景明度差与精准色彩区分层级；阴影严格只保留给卡片、悬浮控件、下拉弹层、模态窗与实体纸张。
- **全站秩序一致**：同一类控件在任意页面必须拥有完全一致的高度、圆角、边框透明度、悬停反馈与焦点环。
- **准确与克制**：文案以事实和任务为中心（尺寸、数量、流程），禁用空洞营销腔。

### 1.2 色彩与表面阶梯

| 语义层级 | Token | 色值 | 唯一用途 |
|---|---|---|---|
| **页面底面** | `--bg-page` | `#fafbfc` | 全局 `body` 底色、交替浅色区块 |
| **纯白载体** | `--bg-surface` | `#ffffff` | 卡片、弹窗、顶栏、侧栏面板、输入框与次按钮底色 |
| **画廊展台** | `--bg-subtle` (`--color-stage`) | `#f4f5f7` | 模板画廊托盘、次级说明底块 |
| **工坊桌面** | `--bg-canvas` (`--color-canvas`) | `#eaeef3` | 工坊/排座/排桌画布冷灰底面（托出纯白实体纸张） |
| **品牌主色** | `--accent-primary` (`--color-brand-600`) | `#2563eb` | 当前视图唯一主按钮、激活态、焦点环、强调链接 |

- **语义反馈色**（仅用于状态反馈）：成功 `emerald-600 / emerald-50`、警告 `amber-600 / amber-50`、危险 `red-600 / red-50`。

### 1.3 间距与控件高度（4px 基准网格）

间距严格使用 `4 / 8 / 12 / 16 / 20 / 24 / 32 / 48 / 64px` 序列。

**交互控件高度全站锁定 4 档**，保证同行按钮、输入框、下拉选择器严格像素齐平：

| 档位 | Token | 高度 | 字号 | 水平内边距 | 用途 |
|---|---|---|---|---|---|
| `xs` | `--control-h-xs` | `28px` (`h-7`) | `12px` | `10px` | 浮条内微按钮、Toast 动作键、关闭图标键 |
| `sm` | `--control-h-sm` | `32px` (`h-8`) | `12px` | `12px` | 工坊顶栏/侧栏按钮、紧凑输入框与下拉 |
| `md` | `--control-h-md` | `36px` (`h-9`) | `14px` | `16px` | 全站默认按钮、标准输入框、弹窗底部操作键 |
| `lg` | `--control-h-lg` | `44px` (`h-11`) | `15px` | `24px` | 营销页主 CTA、移动端最低触控热区 |

> 移动端（`<768px`）核心导航与图标触控热区须满足 `≥44×44px`（外层 `min-h-11 min-w-11`，内层保持利落视觉尺寸）。

### 1.4 同心圆角阶梯

全站只使用 **3 个主圆角档位 + 2 个受限特例**，满足同心关系（外圆角 ≈ 内圆角 + 内边距）：

| 档位 | Token | 值 | Tailwind | 唯一适用对象 |
|---|---|---|---|---|
| **微元素**（特例） | `--radius-xs` | `4px–5px` | `rounded` / `rounded-[5px]` | 实体纸张预览角、勾选框方块、内嵌步进器、行内微徽标 |
| **控件档** | `--radius-control` | `8px` | `rounded-lg` | **所有按钮、输入框、下拉触发器与选项、分段开关容器** |
| **容器档** | `--radius-surface` | `12px` | `rounded-xl` | **所有卡片、模板展台卡、定价卡、下拉菜单/Popover、Toast 卡片** |
| **大浮层档** | `--radius-overlay` | `16px` | `rounded-2xl` | **模态框（`ModalDialog` / 反馈弹窗 / 加载遮罩卡）、底部抽屉、大型专题容器** |
| **全圆**（白名单） | `--radius-full` | `9999px` | `rounded-full` | **仅限**：圆形头像、状态圆点、分类筛选 Chips、画布悬浮控制条、边缘圆形反馈球 |

### 1.5 边框透明度阶梯

使用 4 档半透明深墨线替代实色 `border-slate-200/300` 与零散透明度：

| 语义 | Token | 值 | 用途 |
|---|---|---|---|
| **发丝分割** | `--border-hairline` | `rgba(15, 23, 42, 0.06)` | 区块边界、顶栏/页脚分割线、面板头部分割线 |
| **容器默认** | `--border-subtle` | `rgba(15, 23, 42, 0.09)` | 卡片、面板、下拉菜单、弹窗外边框 |
| **控件默认** | `--border-control` | `rgba(15, 23, 42, 0.14)` | 次按钮、输入框、下拉框、未选勾选框默认边框 |
| **控件悬停** | `--border-control-hover` | `rgba(15, 23, 42, 0.24)` | 次按钮、输入框、下拉框 hover 边框 |

### 1.6 阴影层级（严格仅用于悬浮与层级分离）

常规按钮、输入框、勾选框一律**零阴影**；全站只允许以下 5 个语义阴影令牌：

| 令牌 | 用途 |
|---|---|
| `shadow-card` | 常驻卡片极轻贴面层次（仅 `0 1px 2px rgba(15,23,42,0.04)`） |
| `shadow-card-hover` | 仅可点击交互卡片悬停时抬升 |
| `shadow-float` | **边缘悬浮与浮层统一投影**（自带 `1px` 细外圈防发糊）：下拉菜单、Popover、画布底部悬浮条、Toast、边缘反馈球 |
| `shadow-pop` | 模态弹窗（`ModalDialog` / 反馈弹窗 / 加载弹窗）强层级投影 |
| `shadow-paper` | 实体纸张预览（A4/A5/A3 画布与缩略图多层物理投影） |

### 1.7 排版与动效

- **字体栈**：系统无衬线优先（`PingFang SC` / `Hiragino Sans GB` / `Microsoft YaHei`），品牌字标使用自托管 `Lexend Bold`。
- **数字铁律**：全站 `mm` 尺寸、页码、数量、价格、配额统一 `tabular-nums`。
- **统一动效**：`150ms` 控件态 / `200ms` 卡片态，统一 `--ease-standard: cubic-bezier(0.4, 0, 0.2, 1)`，点击微压 `active:scale-[0.985]`，尊重 `prefers-reduced-motion`。
- **统一焦点环**：`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500`。

---

## 2. 三层 Token 架构

定义位于 `src/assets/main.css`：

1. **Primitive 层（`@theme`）**：清透工具蓝色阶 `--color-brand-50..950`（主色 `600: #2563eb`）、基础表面 `--color-canvas` / `--color-stage`、阴影令牌 `--shadow-card/card-hover/float/pop/paper`、缓动 `--ease-standard`、字体栈。
2. **Semantic 层（`:root`）**：`--bg-page/surface/subtle/canvas`、`--border-hairline/subtle/control/control-hover`、`--ring-focus/focus-soft`、`--radius-control/surface/overlay`、`--control-h-xs/sm/md/lg`、`--sm-header-h`。
3. **Component 层（`:root` + `@layer components`）**：`.btn` / `.btn-xs|sm|md|lg` / `.btn-primary|secondary|ghost|danger` / `.btn-icon` / `.input-field` / `.input-field-sm` / `.panel-card` / `.surface-popover` / `.surface-modal`。

---

## 3. 核心基础组件契约

- **按钮（全扁平、无影、统一 `8px` 圆角）**：
  - `.btn-primary`：`brand-600` 白字，hover `brand-700`，active `brand-800`；同一视图最多 1 个。
  - `.btn-secondary`：白底 + `--border-control`，hover `slate-50` + `--border-control-hover`。
  - `.btn-ghost`：透明无边，hover `slate-900/[0.05]` + `slate-900`。
  - `.btn-danger`：白底红字 + `red-200` 边，hover `red-50` + `red-300` 边。
  - `.btn-icon`：方形 `28/32px` 图标操作键，hover 背景 `slate-900/[0.05]`、文字深至 `slate-900`。
- **表单控件（与同档按钮像素等高、无影、`8px` 圆角）**：
  - `.input-field`（`36px`）与 `.btn-md`（`36px`）齐平；`.input-field-sm`（`32px`）与 `.btn-sm`（`32px`）齐平；`textarea.input-field` 高度自适应。
  - `SelectField` 下拉层统一 `rounded-xl` + `--border-subtle` + `shadow-float`。
  - `NumberField` 内嵌步进器与 `CheckboxField` / `ColorField` 色块均零阴影、统一 `--border-subtle / --border-control`。
- **弹窗与浮层（全站一套标准）**：
  - 所有模态窗（`ModalDialog`、`FeedbackButton` 表单、`LoadingOverlay`）统一遮罩 `bg-slate-900/45 backdrop-blur-[2px]`、容器 `rounded-2xl` + `--border-subtle` + `shadow-pop`。
  - 所有下拉菜单 / Popover / Toast / 边缘反馈球统一 `shadow-float`。

---

## 4. 整体布局规范（双壳层 + Z-Index 阶梯）

### 4.1 双壳层边界

- **Marketing Shell**（首页 / 模板库 / 纸型 / 教程 / 定价 / 关于）：自然滚动；内容宽锁定 3 档（`max-w-6xl` 主页、`max-w-3xl` 正文/FAQ、`max-w-md` 窄表单）；大区块统一 `py-12 sm:py-16`，区头到正文 `mt-8`，网格 `gap-5`。
- **App Shell**（工坊 / 排座 / 排桌 / 设计器）：锁定 `100dvh`；桌面顶栏 `48px` + 左侧 `68px` 步骤轨 + `300–364px` 单步面板（内部 `.panel-card` 自动去框去影）+ 居中画布；移动端切 5 段顶部切换栏 + 吸底预览导出条；微信短视口（高 `≤700px`）自动压缩 `--sm-header-h` 至 `44px`。

### 4.2 Z-Index 严格阶梯

| 层级 | 值 | 归属 |
|---|---|---|
| 画布内层 | `z-1` / `z-10` | 裁切线、水印、画布行内标记 |
| 页内吸顶条 | `z-20` | 筛选吸顶栏、工坊预览顶栏、画布底部悬浮条 |
| 局部浮层 | `z-30` | `SelectField` 下拉、单张覆写提示、`NextStepBar` |
| 全局顶栏 | `z-40` | `AppHeader`、工具栏显示选项面板 |
| 顶栏菜单与边缘悬浮 | `z-50` | 顶栏下拉/移动抽屉、右下角 `FeedbackButton`、`TemplateDesigner` |
| 模态弹窗 | `z-[60]` / `z-[61]` | `ModalDialog`、反馈表单弹窗 |
| 全局提示 | `z-[70]` | `ToastHost`、跨弹窗固定筛选菜单 |
| 阻塞加载 | `z-[80]` | `LoadingOverlay` |
| 全屏引导 | `z-[90]` | `WeChatGuideOverlay` |

---

## 5. 例外声明

`.sheet-page` / `.label-*` 等打印渲染样式服务于物理毫米打印精度（`mm` 单位、十六进制颜色、`forced-color-adjust: none`），不受上述界面令牌约束，修改时始终以实际打印成品为准。
