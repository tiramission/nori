# IME 输入法与候选框锚点支持说明

状态：对应 issue #14（v0.2.2）。Windows 平台，微软拼音等 IMM32 输入法。

## 支持方式

- **组合预览**：终端窗格通过 NSH `View.onCompositionChange` 获取组合中文本，由 `imeState` 驱动预览浮层显示在当前焦点窗格的光标处；`onTextInput` 提交后按会话编码写入 PTY。不走原生 RichEdit 内联组合。
- **候选框锚点**：
  1. JS 侧 `PaneView.updateImePosition` 用 `innerRef.measure().pagePosition` 计算焦点终端宿主在 NSH 页面坐标系中的原点，加上终端内边距（左 12 px / 上 10 px）与 `cursorCol * cellWidth`、`cursorRow * lineHeight`，调用 `Term.setImeCursorPos(x, y, cw, lh)`。
  2. 原生侧 `sys::set_ime_cursor_pos` 定位**本进程前台顶层窗口**（多窗口下不再盲目取第一个可见窗口），按该窗口 DPI 将逻辑点换算为物理客户区像素（`scale_ime_rect`），再调用 `ImmSetCompositionWindow`（CFS_RECT，覆盖当前单元格）与 `ImmSetCandidateWindow`（CFS_CANDIDATEPOS，光标下方 +2px）。
  3. 触发时机：焦点变化、光标位置/行列变化、字体族/字号/行高变化、全屏/窗口尺寸或分屏布局变化（`onLayout` + 布局 effect）、切换焦点窗格。只有当前标签页处于焦点的窗格会更新锚点，避免多个分屏互相覆盖。

## 已修复的锚点偏移点

- **多分屏**：按每个窗格自身宿主 View 的 `pagePosition` 计算，分屏位置/内边距均计入；非焦点窗格不再写全局 IME 锚点。
- **全屏/窗口缩放/字体变化**：布局或字体度量变化后重新测量并更新锚点，不再等下一次 PTY 元数据轮询。
- **多窗口**：原生侧优先 `GetForegroundWindow()` 且 PID 匹配当前进程的顶层窗口，避免把副窗口/下拉终端坐标发给主窗口。
- **高 DPI**：统一通过 `GetDpiForWindow` + `scale_ime_rect` 换算（96→100%，120→125%，144→150%，192→200%），非法坐标安全钳制。
- **终端内边距**：锚点从含 padding 的宿主 border-box 原点偏移一个 padding，而非直接使用宿主左上角。

## 自动化验证路径

本仓库在 Windows GitHub runner 上无法可靠安装并驱动微软拼音（runner 为非交互服务会话，无法保证 TSF/IMM 输入法与虚拟桌面注入 `WM_IME_COMPOSITION`），因此采用“原生钩子脚本化测试 + 手工验收清单”：

1. `WorkspaceFeatures.test.tsx` → `IME candidate anchor follows the focused pane across split layouts and respects terminal padding`：在 headless NSH 测试中把主标签分成左右两个窗格，交替聚焦两个窗格，通过 `Term.imePositionsJson()` 的持久化锚点断言：
   - 锚点从宿主左/上内边距（12 / 10 px）开始，位于宿主范围内；
   - 焦点换到右窗格后锚点 x 随窗格布局右移（>50 px），换回左窗格后恢复。
2. `App.test.tsx` → `IME composition preview and cursor anchor position tracking work with CJK text`：验证组合预览浮层、提交清理、CJK/emoji/组合字符输出以及 `Term.setImeCursorPos` 锚点落盘。
3. Rust 单元测试 `sys::tests::ime_anchor_scales_logical_points_by_window_dpi`：验证 96/120/144/192 DPI 换算及 NaN/负值/过小单元格钳制。
4. `Term.imePositionsJson()` 在真实 Windows 窗口上可返回当前前台进程窗口的 `COMPOSITIONFORM` / `CANDIDATEFORM` 屏幕坐标（`found: true`，供手工/诊断脚本使用）。

## 手工验收清单（Windows 11 + 微软拼音）

建议在 100% 与 150% 缩放下各执行一次：

- [ ] 单窗格 PowerShell：输入拼音（如 `nihao`）候选框出现在终端光标下方，组合预览随光标移动；按空格/数字提交后正确输出中文。
- [ ] 左右、上下分屏：分别点击/快捷键切换焦点到各窗格，运行会移动光标的命令（`ls`、换行、多行输出）后再输入拼音，候选框始终贴近**当前焦点窗格**的光标，不出现在另一窗格或旧位置。
- [ ] 调整窗口大小、最大化/还原、进入/退出全屏（`F11`/应用全屏模式）后立刻输入拼音，候选框位置同步更新。
- [ ] 多窗口：通过命令面板新建窗口并在副窗口终端输入拼音，候选框跟随副窗口；切回主窗口再输入，候选框回到主窗口对应光标。
- [ ] 高 DPI：系统缩放 150%（或不同显示器不同缩放）下重复单窗格/分屏输入，候选框与光标单元格水平对齐、垂直位于光标下方，无成倍偏移。
- [ ] 终端靠近屏幕右下角时，候选框由 Windows 自动翻到可见区域，属系统行为；光标锚点仍跟随单元格。
- [ ] 关闭正在组合的输入（Esc/切换窗口）后无残留预览浮层。

## 已知边界

- 候选框的最终屏幕位置由输入法/Windows 决定（屏幕边缘自动翻转、不同 IME 皮肤高度不同）；应用只负责提供正确的光标单元格锚点。
- 组合文本显示在应用自绘浮层，而非画布内联；与原生 RichEdit 的内联组合外观可能略有差异。
- 自动化测试无法模拟真实 TSF 输入法按键序列；上述脚本化测试覆盖坐标计算、DPI 换算、预览管道与分屏跟随，真实微软拼音行为由手工清单验收。
