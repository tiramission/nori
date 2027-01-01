# Spike #17 — 连字（Ligature）与固定字符网格对齐

- **结论**：**0.2.x 不启用连字，保持固定等宽网格与现有文字/几何绘制路径；后移到 0.3.x 再评估**。当前 NSH 0.12.0 Native 的 Canvas 文本路径没有开放字体特性（`font-feature-settings` / `liga` / `calt`）控制，实测即使系统已安装 Cascadia Code，`measureText` 仍按每个字符的固定等宽 advance 相加（`->` 宽度 = 2 × 单格 7.7px），没有量到任何连字收缩；强行在现有 `surface.rs` 上做连字只会破坏光标、选区、搜索命中与 IME 的格坐标映射。
- **时间盒**：2027-01-01，本地 Windows 实测 + 源码审查（未修改终端绘制实现）。

## 1. 现状与源码证据

| 位置 | 事实 |
| --- | --- |
| `ext/nori-native/src/surface.rs` 约 280–390 行 | 终端把连续单宽 ASCII 合并为 160 字节 run，以固定格宽/基线调用 `Canvas::fill_text(&txt, start*cell_w, y+baseline)`；`font_css()` 只生成 `italic/bold {size}px {family}`，没有字体特性语法入口。 |
| `ext/nori-native/src/surface.rs` run 边界 | 按前景色/背景色/flags/宽字符/框线字符拆分 run；同一个 `->` 在普通文本、不同颜色、选区/搜索高亮或折行处会被拆成不同 run，是否形成连字会随样式变化，造成同一行文字宽度不一致。 |
| 鼠标/触摸、光标、选区、搜索、IME | `PaneView.tsx` + `surface.rs` 的命中测试全部用固定 `cell_w/cell_h` 与列/行坐标；连字收缩后字符视觉占宽不再等于 `len*cell_w`，现有 `col -> 像素 x` 映射失效。 |
| NSH 0.12.0 Canvas 字体 API | `CanvasFont::parse` 仅解析 style/variant/weight/family（无 `font-feature-settings`）；`Painter` 仅提供 `font_variant_numeric` 等数字 tag，无法按 run 开关 `liga`/`calt`。 |
| Windows 平台实现 | `nsh-platform-windows-0.12.0/src/canvas.rs` 使用 DirectWrite `IDWriteTextLayout`，但 NSH 的 Canvas 文本接口与字体描述符没有暴露 OpenType feature 参数；`apply_canvas_presentation` 只处理 emoji/变体选择符，不改 `liga`/`calt`。 |

## 2. 测量结果（`scripts/spike/ligature-probe.tsx`）

探针在 NSH 0.12.0 headless 真实 Canvas 上调用 `cx.measureText`，字体大小 14px；系统字体表确认已安装 `Consolas`、`Cascadia Code`、`Cascadia Mono`（JetBrains Mono 未安装，由系统等宽回退代替）。输出（`C:/dev/nori-spike-ligature.json`）核心数据：

| 字体（14px） | 单格 `=` | `->` | `==>` | `!=` | `&&` | `:::` | 所有样本 `width / (单格 × 字符数)` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Consolas | 7.7 | 15.4 | 23.1 | 15.4 | 15.4 | 23.1 | 1.0000 |
| Cascadia Code | 7.7 | 15.4 | 23.1 | 15.4 | 15.4 | 23.1 | 1.0000 |
| Cascadia Mono | 7.7 | 15.4 | 23.1 | 15.4 | 15.4 | 23.1 | 1.0000 |
| JetBrains Mono（回退） | 7.7 | 15.4 | 23.1 | 15.4 | 15.4 | 23.1 | 1.0000 |

- 所有字体（含真实安装的 Cascadia Code）的 `measureText` 输出都等于 `字符数 × 7.7`，比值为 1.0000；即当前 NSH Canvas 文本测量/绘制路径没有对 `->`、`==>`、`!=`、`&&`、`:::` 等连字样例产生宽度收缩。
- 即便未来 DirectWrite shaping 在 `fill_text` 中产生连字，`surface.rs` 仍以 `start*cell_w` 定位后续 run 与叠加选区/高亮/光标，连字会与固定网格冲突。
- 探针结果同时说明：如果只在字体栈里把 `Cascadia Code` 放到前面，当前版本也不会有连字效果；不会带来“看起来对齐、实际错位”的隐性风险，但也不应宣称支持连字。

## 3. 备选方案与评估

| 方案 | 对齐/光标 | 性能 | 依赖 | 结论 |
| --- | --- | --- | --- | --- |
| 维持固定网格，不做连字（现状） | 完全对齐，选区/搜索/IME 准确 | 现有 120Hz 签名重绘路径不变 | 无 | **采纳** |
| 按 run 启用 `liga`/`calt` 并在 TS/Rust 层按连字簇重算列宽 | 需要重写行布局、命中测试、光标/选区/搜索/IME 全套映射；同一文本因颜色/高亮拆 run 会导致连字漂移 | 需要每帧 shaping 缓存与 run 合并，滚动/搜索高亮重排代价高 | 需 NSH 暴露 canvas font feature | 0.2.x 拒绝；0.3.x 需上游能力后再设计 |
| TSX 层用单独文本视图叠在终端上 | 与 Canvas 鼠标/触摸、选区叠加层不同步 | 高（叠加视图数量与光标刷新） | 需要额外组件树/合成 | 拒绝 |

## 4. 决策与后续

- 0.2.x 不默认启用、也不提供实验性连字开关，保持 `surface.rs` 的文字/框线几何与固定 `cell_w` 网格；`docs/DECISIONS.md` ADR-039 记录此结论。
- 后续 0.3.x 的前置条件：NSH 为 `Canvas` 文本暴露按 run 的 OpenType feature 控制，或提供可测量连字簇宽度的 shaping API；同时需要终端行模型保存 `(run, cluster)` 级列映射并在鼠标/选区/搜索/IME 中复用。
- 如未来接入，应提供“等宽网格优先”的安全默认值（仅对 ASCII 符号、同一 run 内、且列宽仍按格对齐的连字簇启用），并把探测脚本 `scripts/spike/ligature-probe.tsx` 纳入回归。
