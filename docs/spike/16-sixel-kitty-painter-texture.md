# Spike #16: Sixel / Kitty 图形协议与 NSH Painter 纹理路径

- 日期：2027-01-01
- 时间盒：1 天（只做可行性验证，不合并核心实现）
- 环境：NSH 0.12.0（`7b4d3a7`），Windows 平台后端，`nori-native` 的 `<TerminalSurface>` 自定义组件（`ext/nori-native/src/surface.rs`）
- 结论：**需上游 NSH 支持 / 后移 0.3.x**；0.2.3 不落地 Sixel 或 Kitty 图形协议。

## 现有协议状态

- `ext/nori-native/src/vt.rs` 对 DCS（Sixel 的 `ESC P ... q`）和 APC（Kitty graphics 的 `ESC _ G ...`）载荷只跳到 ST 并丢弃，未保存任何图像数据或单元格占位符。
- 终端网格模型是纯文本 `Cell` 数组，滚动回放只保存文本行；没有图像对象、图像 ID、删除/裁剪/滚动同步语义。

## NSH 0.12.0 可用能力与限制证据

查看本地 cargo registry 中 NSH 0.12.0 源码（`nsh-core-0.12.0`、`nsh-platform-windows-0.12.0`）：

1. **Painter 能画图像，但入口只接受 URI 字符串**
   - `nsh-core-0.12.0/src/element/host.rs:3058` `Painter::draw_image(self, uri: &str, dest: Bounds<Points>)`
   - `host.rs:3064` `Painter::draw_image_part(self, uri: &str, source: Option<Bounds<ScaledPixels>>, dest: Bounds<Points>)`
   - `nsh-core-0.12.0/src/canvas.rs:811` `CanvasImage { uri: Arc<str> }`：没有像素缓冲区、纹理句柄或版本号字段。
2. **图像加载是异步解码 + 缓存位图，不是同步上传 RGBA 纹理**
   - `nsh-platform-windows-0.12.0/src/canvas.rs:264` `set()` 对每个新 URI 插入 `None` 并调用 `load_images`；
   - `canvas.rs:341` `load_images` 调用 `image::load_bitmap(surface, &uri, scale, callback)`，回调后才把 `CanvasBitmap` 填回 `images` 表并重绘；
   - `canvas.rs:2607` `bitmap(uri)` 只能查已加载表；`DrawImage` 最终用 `ID2D1DeviceContext::DrawBitmap` 绘制。
   - 支持来源（`nsh-platform-windows-0.12.0/src/image.rs:1308` 注释与 `fetch`）：`https://`、`asset:/`、文件路径、`data:` URI（base64 或百分号编码）、SVG（DPI 变化时重新栅格化）。
3. **没有公开的“直接提交像素/纹理”接口**
   - 在 `Painter`、`CanvasOp`、`CanvasImage` 中未找到 `image_rgba` / `texture` / `upload` / 像素帧更新方法；
   - `Painter::render`（`host.rs:2433`）只能把一个 Drawing 离屏渲染成 PNG 字节（且 headless 平台不支持），不能反向注入位图给主画布。
   - 因此最小可行路径只能把 Sixel/Kitty 帧编码成 PNG（`data:` URI 或临时文件）再 `draw_image`；每一帧都是新的 URI，需要重新解码/上传，且新帧在异步加载完成前不可见。

## 对 Sixel / Kitty 的具体影响评估

| 维度 | 用 `draw_image(uri)` 模拟 | 结论 |
| --- | --- | --- |
| 帧延迟 | 编码 PNG → data URI/文件 → 异步解码 → D2D 上传 → 下一次绘制 | 交互/动画明显滞后；单帧也要等待回调；高频 Sixel 动画会持续闪烁或掉帧 |
| 内存 | 每个图像一份 PNG 字节 + 解码后的位图（如 800×600 RGBA 约 1.9 MiB）+ NSH 图像缓存 | 滚动缓冲保留多张 Sixel 时线性增长；需要自建图像数量/像素上限与 LRU，但释放依赖 `images.retain`（仅当 URI 不再出现在 Drawing 中） |
| 滚动/裁剪 | `draw_image_part` 支持源/目标矩形，可做视口裁剪与滚动偏移 | Painter 每次重绘整 grid 时都要重新构造 DrawImage op；需要把图像锚定到“缓冲区行”并与 alt-screen/scrollback 重排同步，复杂度高但理论可行 |
| DPI 缩放 | SVG 会按 DPI 重栅格化；PNG/位图按 `DrawImage` 缩放插值 | 需在 100%/125%/150%/200% 下验证像素对齐；Sixel 通常像素级 1:1，缩放会模糊或需按 scale 预乘 |
| 输入/渲染管线 | 需要给 VT 解析器加 DCS/APC 状态机（六进制解码、Sixel 调色板/重复计数、Kitty chunk/base64/zlib）；网格模型加 image cell；原生 surface 合成 | 工作量远超 0.2.x 时间盒；且 URI 异步特性决定无法做到与文本网格同帧无闪烁合成 |

## 结论与后续

- **0.2.x 不实现 Sixel/Kitty 图形协议**；不修改 VT 解析器为半成品，避免用户误以为可用。
- 后移到 0.3.x 评估，前置条件（需上游 NSH 支持或替代渲染层）：
  1. Painter / CanvasOp 暴露同步或可复用的位图上传/更新 API（如接受 RGBA 缓冲、共享纹理句柄或可失效的 `CanvasImage` 注册表），无需重新编码 PNG 和异步解码；
  2. 支持一次提交多帧或明确损坏/重绘通知，保证终端重绘与图像同帧合成；
  3. 若不改上游，则只能在 WebView/自绘 GPU 层重做终端表面（成本高，不推荐仅为本协议切换渲染栈）。
- 若上游提供纹理 API，下一步返回本 spike 增量验证 Sixel（DCS 六进制 + 调色板）作为首个协议，再加入 Kitty graphics 的 base64/zlib 分块与动画帧状态机。

## 可复现证据

- 源码位置均来自本机 `%USERPROFILE%\.cargo\registry\src\rsproxy.cn-e3de039b2554c837\` 下的 NSH 0.12.0 crate；可 grep：
  - `rg "pub fn draw_image" nsh-core-0.12.0/src/element/host.rs`
  - `rg "struct CanvasImage" nsh-core-0.12.0/src/canvas.rs`
  - `rg "fn load_bitmap|fn bitmap|CanvasOp::DrawImage" nsh-platform-windows-0.12.0/src/canvas.rs`
- 本环境无头/离屏平台不支持 `Painter::render`，因此“最小可运行 spike”无法作为可交付图像输出；按 issue 验收口径以明确 API 限制证据 + 后移结论记录。
