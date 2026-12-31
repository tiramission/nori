# 路线图

Nori 遵循务实、诚实的发布节奏：只有功能在真实 Windows 原生窗口上稳定运行并通过自动化测试后，才会合并并发布，不画空洞的大饼。

## v0.1.0 — 首个开源正式版（2026-12-31）

- Win32 原生窗口 + Direct2D/DirectWrite 终端画面（Rust `nshm` 自定义组件基于 Painter 绘制）与 TSX 壳层 UI。
- ConPTY 会话 + 内核 `condrv` 异常时自动管道回退；ConPTY 恒 UTF-8 线路编码，管道模式支持 UTF-8 / GBK / auto。
- 24 位真彩色、256 色、粗体/斜体/下划线/反色、光标形状与显隐、application cursor 模式、bracketed paste、Alt 屏幕、滚动区域、OSC 0/2 窗口标题、OSC 7 当前目录、BEL。
- CJK 宽字符（宽度 2）与组合字符处理、等宽字体回退栈、IME 光标锚点跟踪与组合预览浮条。
- 多标签页、水平/垂直分屏树与可拖拽分隔条、相邻面板焦点快捷键、活跃进程关闭确认、Shell 退出占位重启卡。
- 命令面板（`Ctrl+Shift+P`）、回滚搜索（`Ctrl+F`，大小写开关与匹配高亮）、右键菜单、20 组可配置快捷键。
- 设置中心（8 套主题、`system` 自动跟随 Windows 亮暗模式、Profile 管理、原子 JSON 持久化与损坏容错、会话恢复）。
- 三种 Windows x64 分发形态：按用户 Inno 安装版（免 UAC、HKCU 右键菜单、静默安装卸载）、绿色便携 `.zip`（`portable.flag` + `data\`）以及自签名 MSIX。
- Ed25519 签名 `latest.json` + 资产级 SHA256/签名自更新，GitHub Pages 镜像回退与分渠道安全更新/回滚。
- GitHub Pages 中英文全量双语官网与文档中心。

## v0.1.1 — 品牌与标识全面统一为 Nori（2026-12-31）

- GitHub 仓库更名为 `tiramission/nori`，官网迁移至 `https://tiramission.github.io/nori/`（base `/nori/`）。
- 应用 / MSIX 包标识统一为 `io.github.tiramission.nori`；自更新源、发布脚本、关于页链接与本地开发路径全部统一为 `nori`。
- `TERM_PROGRAM_VERSION` 与引擎诊断版本号改为直接读取 Cargo 包版本，杜绝版本号漂移。

## v0.1.2 — 中文优先与产品打磨（2026-12-31）

- 官网改为中文优先：默认首页与中文文档位于 `/`，英文版位于 `/en/` 并在导航栏提供语言切换；旧 `/zh/` 链接通过跳转页兼容。
- Inno 安装器内置官方简体中文语言文件并作为第一语言（English 保留为第二语言）；官网下载区的版本号改为从 `website/package.json` 单一来源读取，避免文案漂移。
- 修复设置中心快捷键列表回显为动作名而非实际按键的问题；Shell 启动失败改为中文提示与可恢复的空态引导；Shell 退出占位卡兑现 Enter 重启；状态栏传输/编码标签、更新状态与配置文件损坏警告统一为中文并显式提示。
- 补充语言路由、canonical/hreflang 与版本一致性的离线链接检查，文案与真实安装器/界面行为保持一致。

## 近期计划 — v0.2.x

- **ConPTY 可靠性与输入细节：**
  - 优化 `Alt+Enter` 全屏与 Windows 11 Snap Layouts 原生窗口贴靠体验。
  - 改进管道模式下 GBK 与 UTF-8 混合输出的启发式编码识别（基于样本概率而非简单分块回退）。
  - 扩展 IME 自动化测试：在虚拟桌面测试环境中模拟原生 `WM_IME_COMPOSITION` 事件，自动验证微软拼音等输入法候选框真实锚点。
- **终端绘制与协议增强：**
  - Unicode 框线字符（`┌─┐│`）用几何矩形直接绘制替代字形轮廓，消除低 DPI 下的细线接缝。
  - 评估在保持字符网格对齐前提下的连字（Ligature）支持。
  - 调研 Sixel 或 Kitty 图形协议与 NSH Painter 纹理绘制能力的结合可行性。
  - 超链接识别：优先支持 OSC 8 显式超链接，普通 URL 正则高亮需 `Ctrl+Click` 且默认弹确认防误跳钓鱼链接。
- **工作区与标签页：**
  - 标签页拖拽排序，以及拖出为新窗口（在窗口 `max` 能力配额内或适当放宽上限）。
  - 命名工作区模板：保存多组标签/分屏布局、各自 Profile 和启动目录，一键打开整套开发环境。
  - 可选的 Quake 风格下拉热键窗口（默认关闭，显式开启后使用 `RegisterHotKey` 并处理按键冲突）。

## 中期规划 — v0.3.x

- **主题生态：** 支持从用户目录热加载主题 JSON（`themes/*.json`），社区调色板无需重新编译即可分享。
- **会话恢复增强：** 用户主动触发的回滚内容快照保存，以及标签/分屏树侧栏导航视图。
- **代码签名改善：** 如果符合资格，申请开源代码签名赞助（例如 SignPath Foundation 等公益计划），尽量消除 SmartScreen 拦截体验；届时会同步、如实地更新 MSIX 与安装包签名链说明。
- **Windows ARM64 原生构建：** 在确认 `nsh` 原生运行时 ARM64 构建链稳定后，在 CI 矩阵中加入 `aarch64-pc-windows-msvc` 目标。

## 明确不做的方向（Non-goals）

- **不做 Electron 套壳：** 不引入 Chromium 或 WebView2 来绘制终端格子。
- **不做强制云账号与同步：** 你的配置与历史只属于本机。需要同步时自己拷贝或同步 `config.json` 文件即可。
- **不替代 Shell 本身：** Nori 是终端**模拟器**（为 PowerShell、cmd、WSL 等提供终端环境），不重写 Shell 的脚本语言与生态。
