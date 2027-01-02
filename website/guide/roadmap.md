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

## v0.1.3 — 恢复可靠性、设置一致性与粘贴安全（2026-12-31）

- 修复会话恢复后新建标签/分屏复用 `t1`/`p1` 标识的问题；保存的单个标签损坏时只跳过该标签，不再清空整个工作区。
- 重启 Shell 失败时保留原会话，不再把面板置为不可用；重载配置立即将新的回滚上限应用到运行中的会话，界面与 Rust 的范围限制完全一致。
- 设置页重置/重载后同步草稿，避免旧字号被再次写回；重复的成功提示不再覆盖错误或更准确的提示；快捷键保存前校验格式、未知动作与冲突，新增 Shell 配置支持引号参数与编码校验。
- 关闭确认框独占 Esc/Enter 且终端不泄漏按键；粘贴确认条标明目标 Shell，切换标签/分屏或关闭目标时取消待确认粘贴；搜索栏重开后恢复上次查询与高亮。
- 设置/关于页宽屏居中、标签栏多标签溢出裁剪、状态栏网格兜底；修正文档中导出扩展名、状态栏传输标签与配置字段说明。

## v0.1.4 — 视觉与交互体验升级、对比度守卫与中文优先文档（2026-12-31）

- 新增统一设计系统原语（`src/ui.tsx`）：按钮、图标按钮、标题栏动作、徽标、键帽与开关共享悬停/按下/键盘聚焦态；标签、主题卡片、编码分段控件与设置页签使用原生语义 `role`。
- 八套主题 UI 配色按 WCAG AA 调整并由 Rust 单测逐主题校验 16 组文字对比度；强调/危险按钮自动选择可读前景色。
- 工具栏改为中文动作名「分屏 / 命令 / 搜索 / 设置 / 关于」；状态栏升级为 26px / 11px 并显示家目录 `~`；命令面板打开重置选中项、键盘选择自动滚动并增加底部快捷键提示与结果计数；搜索栏固定计数宽度消除抖动；粘贴确认条重做为 680px 卡片并保留真实换行预览、总行数与目标 Shell 徽标；关闭确认框支持点击遮罩取消；设置页主题卡片 5+4 平衡网格、开关可键盘操作、编码改为三段直接切换、默认配置移除无效按钮；关于页按钮保持自然宽度并将传输通道诊断解析为中文信息块。
- 仓库文档、官网首页与指南、`scripts/make-release-notes.mjs` 与正式 Release Notes 全面中文优先，英文以 `*.en.md` 与详情折叠块作为清晰次要版本保留；官网补全截图切换 `tablist`/`tab`/`tabpanel` 语义与方向键切换、下载卡校验/证书链接、`:focus-visible` 焦点环与移动端按钮。
- 11 张真实 Direct2D 截图重新生成并同步官网 6 张截图与 `og-image.png`；App 测试新增命令面板查询清空/重开、编码分段控件断言，Rust 新增调色板对比度与粘贴预览断言。

## v0.2.0 — 终端兼容性与输入质量（2026-01-01）

0.2.x 首个里程碑，所有工作通过 GitHub issue、分支与 PR 完成（#3–#9、#25、#30）。

- **OSC 133 语义提示符（#3）**：解析 A/B/C/D 与退出码/`aid`，回滚、重排保留标记且备用屏隔离；命令面板与 `Ctrl+Shift+Up` / `Ctrl+Shift+Down` 在提示符间跳转，状态栏显示最近退出码。
- **OSC 8 超链接（#4）**：可见区超链接下划线、悬停自绘完整 URL 提示、`Ctrl+Click` 确认后经 `Term.openExternalUrl` 打开；仅允许 `http` / `https` / `mailto`，拒绝危险协议与畸形地址。
- **DEC 1004 焦点上报与 DEC 2026 同步输出（#5）**：按有效焦点发送 `ESC[I`/`ESC[O`；同步输出批次合并帧刷新并在 `CSI ? 2026 l` 或 150ms 超时后强制最终重绘。
- **框线与块元素矢量绘制（#6）**：新增 `boxdraw.rs`，U+2500–U+259F 以几何图元直接绘制，不依赖字体覆盖。
- **Auto 编码滑窗评分（#7）**：512 字节滑窗评分 UTF-8 与 GBK，带滞回防抖、跨块保留不完整前缀，非法字节替换为 U+FFFD。
- **全屏与 Windows 11 Snap Layouts（#8）**：标题栏窗口按钮改用 NSH `desktop={{ windowControl }}` 平台控件，最大化按钮支持系统 Snap Layouts 悬停；全屏隐藏标题栏与状态栏，可由 `Esc` 或“退出全屏”按钮退出。
- **OSC 52 剪贴板写入策略（#9）**：新增 `clipboardWrite`（`allow` 默认 / `deny`）与设置开关。
- **CI 流水线**：#25 拆分并行 `windows-nsh-check` / `windows-nsh-test`，改用 `dorny/paths-filter@v4`、`dtolnay/rust-toolchain@stable`、`hashFiles`，引入源文件 mtime 归一化与 v3 缓存（详见 ADR-036）；精确命中时 CI 约 4m54s。
- **验证与发布**：Rust 单测 86 项通过（1 ignored）、`App.test.tsx` 17 项通过、`NativeShot.test.tsx` 6 项通过并重新生成 12 张带 `0.2.0` 的真实 Direct2D 截图，同步官网 7 张截图与 `og-image.png`；ADR-035、ADR-036 与中英文文档同步。
- **手工检查项**：Windows 11 真机悬停最大化按钮确认 Snap Layouts 弹出、全屏 `Esc` / 按钮退出、OSC 8 确认框与危险协议拒绝（清单见 ADR-035）。

## v0.2.1 — 工作区、多窗口与更新验证（2027-01-01）

- **per-window 工作区与 session v2（#10）**：窗口级状态拆为 per-window `Workspace`，session 升级为 `{ version: 2, windows: [...] }` 并自动迁移 v1；`maxWindows` 默认 8（2–12），关闭单个窗口只清理自身会话，MSIX `applying` 时关窗直接退出打破等待。
- **标签拖拽与拖出（#11）**：NSH 原生拖拽排序 + 插入指示线，右键菜单与命令面板支持在新窗口打开/移动标签，复用会话不重建 PTY，配额或开窗失败自动回滚；`SplitTreeView` 空节点安全渲染。
- **命名工作区模板（#12）**：设置 → 窗口与工作区 保存/重命名/删除/启动模板（上限 32 模板、16 标签、每标签 16 窗格），Rust 配置清洗与损坏容错，启动前子进程确认。
- **MSIX 自更新防卡死与重启修复（#13）**：更新部署等待改为 150ms 有界轮询（默认 120s 超时、中文错误回显），部署完成后若系统未自动拉起新包则显式重启更新后的 MSIX 包；原 MSIX Update E2E 工作流与脚本已在 v0.2.3 移除。
- **验证**：Rust 单测 89 passed / 1 ignored；`App.test.tsx` 17 passed、`WorkspaceFeatures.test.tsx` 3 passed、`DesktopFeatures.test.tsx` 真实 Windows target 覆盖多窗口/标签移出/v2 恢复/Quake 面板；详见 ADR-037。

## v0.2.2 — 输入细节与 Quake（2027-01-01）

- **IME 自动化与锚点（#14）**：IME 光标锚点改为焦点窗格级计算（页面位置 + 内边距 + 单元格尺寸），焦点、光标、字体、全屏与布局变化重新测量；原生层按前台窗口 PID 匹配窗口并按 DPI 换算物理像素，`imePositionsJson` 返回 `found/hwnd/himcOk/anchor` 诊断字段；支持边界与手工清单见 `docs/IME.md`。
- **Quake 下拉热键窗口（#15）**：默认关闭；通过 NSH `Window.open` 创建 `kind: "panel"` 无边框面板，按聚焦显示器 `visibleBounds` 贴顶满宽或 70% 宽居中；`GlobalShortcut.register` 带 2.5s 超时与 `off/registering/registered/failed/unsupported` 状态机，`Esc`/再次热键/失焦隐藏；不占普通工作区与窗口配额，设置页提供配置、状态徽标与测试按钮。
- **验证**：`WorkspaceFeatures.test.tsx` 3 passed（含分屏 IME 锚点与 Quake 状态机），`DesktopFeatures.test.tsx` 真实 Windows target 3 passed（Quake 面板严格断言 `registered` `Ctrl+Alt+Q`、贴顶尺寸、显示/隐藏、普通工作区隔离与清理）；真实微软拼音 `WM_IME_COMPOSITION`/候选框视觉位置与多显示器/键盘冲突保留为手工验收项，不声称自动验证。

## v0.2.3 — 条件项调研结论（2027-01-01）

- **Sixel / Kitty 图形（#16，后移 0.3.x）**：NSH 0.12.0 的 `Painter` 图片接口只接受 URI，无像素缓冲/纹理句柄或同步 RGBA 上传，Windows 实现按 URI 异步解码位图，`vt.rs` 丢弃 DCS/APC 载荷且网格无图像占位模型；每帧重编码模拟在延迟、内存、滚动裁剪和 DPI 同步上不可接受。完整证据与 0.3.x 前置条件见 `docs/spike/16-sixel-kitty-painter-texture.md`。
- **连字（#17，0.2.x 不启用，后移 0.3.x）**：`scripts/spike/ligature-probe.tsx` 在真实 Canvas 实测 Consolas / Cascadia Code / Cascadia Mono 14px 下单格 7.7px，`==`/`->`/`!=`/`&&` 均为 15.4，`===`/`==>`/`:::` 均为 23.1，全部样本宽度比为 1.0000；NSH 无 `font-feature-settings` 开关，`surface.rs` 固定按 `start * cell_w` 定位 run，光标/选区/搜索/IME 全用格坐标，强行启用会破坏对齐。证据见 `docs/spike/17-ligatures-grid-alignment.md`。
- **不交付半成品**：不修改 VT 解析器与终端绘制路径，不新增受限实验开关；两个方向待上游 NSH 暴露所需能力后在 0.3.x 重新评估。

## v0.2.4 — Quake、全局材质与托盘修复（2027-01-01）

- **Quake 收起与退出（#36、#37）**：收起按钮按窗口可见性切换，不再要求 Quake 同时持有焦点；Quake 工作区内全部 Shell 退出后自动关闭面板并清理工作区，再次呼出重建全新 Shell。
- **Mica 全局材质（#38）**：切换窗口背景材质时显式向主窗口、Quake 与所有次级窗口同步原生 backdrop，终端 canvas 随 `transparentBackground` 重绘，终端正文也透出全局材质且切回实色不残留旧帧、不闪烁。
- **托盘菜单与单实例（#39）**：`nsh.json` 启用 `singleInstance`，重复启动时唤起并聚焦已有主窗口；托盘 Lucide 图标菜单提供显示主窗口 / 隐藏主窗口 / 新建窗口 / 设置 / 退出 Nori；关闭主窗口仍退出进程，隐藏到托盘为显式操作并保持 Quake 热键可用。
- **更新说明 Markdown（#40）**：关于页使用 NSH `TextView` Markdown 模式渲染 Release Notes（标题、列表、粗体、代码、链接、表格），可选中复制并限制滚动高度。
- **验证**：`App.test.tsx` 17 passed、`WorkspaceFeatures.test.tsx` 3 passed、`DesktopFeatures.test.tsx` 真实 Windows target 3 passed（补充失焦收起与 Quake 内 `exit` 关闭面板断言）；详见 ADR-040。

## v0.2.5 — 圆角框线字符修复（2027-01-01）

- **圆角框线中心线修复（#44）**：`boxdraw::arc_prims()` 改为与直线/直角一致的单元格中心线坐标系（`cx = w/2`、`cy = h/2`），圆角半径钳制在 `min(w,h)/2 - t/2` 内，四角 `╭ ╮ ╯ ╰` 的横/竖线臂在中心线与单元格边缘衔接；弧线采样加密并重叠，消除与相邻 `─` / `│` 之间的缺口，修复 Rich 默认圆角面板与表格边框断裂。
- **验证**：`cargo test --lib` 90 passed / 1 ignored，新增 `rounded_corners_align_with_cell_centerlines` 校验中心线线臂、弧线与两臂重叠、相邻弧线采样无间隙；决策见 ADR-041。

## v0.2.6 — 桌面反馈修复（2027-01-01）

- **Quake 收起竞态与重影关闭图标（#46、#47）**：设置页「收起 Quake 窗口」单次消费本次点击触发的失焦自动隐藏，不再收起变呼出；Quake 面板标题栏改为不透明，不再透出下层主窗口悬停的红色关闭按钮形成重影 X。
- **托盘图标与 Quake 系统背景模糊（#48、#49）**：托盘图标改用彩色 PNG 位图，避免 NSH 把 SVG 当单色模板染黑；Quake 根视图在材质激活时启用视图级 `windows.backdrop.material: "blur"`（HostBackdropBrush），终端正文透出真实系统背景模糊；普通窗口继续使用窗口级 Mica / Mica Alt。
- **关闭主窗口隐藏到托盘（#50）**：`application.quitMode` 改为 `explicit` 并在启动时调用 `Application.setQuitMode("explicit")`；主窗口 X / Alt+F4 仅隐藏到托盘并保留会话与 Quake 热键，仅托盘「退出 Nori」或强制更新退出显式结束进程。
- **验证**：`App.test.tsx` 17 passed（主窗口关闭用例覆盖隐藏到托盘与显式退出）、`DesktopFeatures.test.tsx --target windows --headless` 3 passed（新增设置页收起竞态回归）；决策见 ADR-042。

## v0.2.7 — 材质可靠性与终端背景遮罩（2027-01-01）

- **Quake 材质永久失效修复（#52）**：NSH 0.12.0 仅在窗口创建时决定是否建立 WUC 合成表面，`panel` 类的 Quake 在实色状态下创建后 `see_through=false`，之后切到 Mica / Mica Alt 只更新 DWM 属性，视图级 blur 永远不生效；`ensureQuakeWindow()` 现在始终以 `transparent: true` 创建 Quake，实色由不透明根视图覆盖，材质由系统模糊 + 遮罩叠加，实色下打开过的 Quake 切材质后立即恢复模糊。
- **终端背景遮罩（`materialOverlayOpacity`）**：材质激活时终端正文按 0–1 不透明度叠加当前主题 `terminal.background`（默认 0.5），解决纯材质下壁纸杂乱导致文字可读性差的问题；设置 → 外观与字体新增 0% / 25% / 50% / 75% / 100% 选项，Rust `AppConfig` 负责默认值、范围钳制与非有限值回退。
- **Mica 与 Mica Alt**：Mica 以桌面壁纸取色、着色更轻；Mica Alt（WinUI 的 Tabbed 变体）叠加更强着色，用于带标签页层次的窗口，Nori 中表现为更浓的材质底色；Quake 统一使用视图级系统背景模糊。
- **验证**：真实 Windows 11 build 26300 逐像素验证（实色下 Quake `#0B1020` 不透明；切 Mica 后 `#0F1420` 带模糊；主窗口 Mica + 50% 遮罩 `#121923` = 0.5×`#0B1020` + 0.5×`#1A2226`；0% 为 `#1A2226`；100% 为 `#0B1020`）；`cargo test` 91 passed / 1 ignored、`App.test.tsx` 等自动化测试全部通过；决策见 ADR-043。

## v0.3.0 — 主题热加载、工作区侧栏、快照导出与 SSH Phase 1（2027-01-02）

- **工作区侧栏（#56）**：主窗口宽度 ≥ 860px 时在终端左侧显示 232px 工作区侧栏，可用标题栏「侧栏」按钮或 `Ctrl+Shift+B` 开关（`sidebarVisible` 持久化）；「标签与分屏」列出全部标签与分屏窗格并支持一键切换/聚焦，SSH 标签显示服务器图标与运行状态点；「远程主机」按分组列出自定义 SSH 主机、快速连接、管理入口、空态引导与 `ssh.exe` 缺失提示。设置/关于页、窄窗口与 Quake 面板自动隐藏侧栏。
- **主题热加载（#55）**：`palette.rs` 改为动态主题注册表，启动与运行时扫描配置同级 `themes/` 目录的 `*.json`（对象或数组），支持 `#RRGGBB` 颜色与 `appearance: light|dark`，`id` 仅限小写字母数字 `-_` 且 ≤64 字符、禁止覆盖内置主题或重复；损坏文件隔离为 `ThemeDiagnostic` 不拖垮其他主题，低对比度自定义主题警告；后台每 1.8 秒比对指纹热重载，设置 → 外观与字体提供打开主题目录、重新加载、导出当前主题模板与诊断列表，当前主题被删除或失效时自动回退 `system`。
- **回滚快照导出增强（#57）**：终端右键菜单在搜索与重启之间新增「导出回滚快照」，原生 `export_buffer_info` 返回 `{path, lines, bytes}`，toast 显示文件名、行数与字节数。
- **SSH 主机管理与一键会话（#58，系统 OpenSSH Phase 1）**：基于 Windows 可选功能「OpenSSH 客户端」（`ssh.exe`）的主机簿，最多 64 台主机，字段含名称、主机、用户、端口、私钥、SSH 配置别名、分组与备注；支持直连参数 `[-p 端口] [-i 私钥] [user@]host` 或 `~/.ssh/config` 别名模式，导入 `~/.ssh/config` 静态 `Host` 块，快速连接支持 `ssh://`/IPv6/端口校验，一键打开 SSH 标签或分屏（服务器图标与 `主机 · SSH · target` 标签，会话恢复保留 SSH 语义，重启菜单显示「重新连接 SSH」），另提供打开 `.ssh` 目录与复制公钥；不保存密码、口令或私钥。Phase 2 规划 SFTP、端口转发 UI、密钥生成与 SSH 专用状态栏。
- **修复与验证**：修复 `PopupMenuHost` 键盘绑定 effect 误订阅 tabs/config 导致后台刷新重置高亮的问题；Rust 单测 99 passed / 1 ignored，`App.test.tsx` 17 passed、`WorkspaceFeatures.test.tsx` 5 passed、`DesktopFeatures.test.tsx` 3 passed；真实 Windows 11 宿主验证侧栏、主题热加载与损坏隔离/删除回退、真实 `ssh.exe` 一键 SSH 标签、导出 toast 与 Mica 回归；决策见 ADR-044。

## v0.3.1 — 字号缩放与网格重排修复（2027-01-02）

- **`Ctrl+=` 无法放大字体（#60）**：`App.tsx` 的快捷键归一化曾把 `=` 映射成 NSH `keymap` 不识别的 `equal`，导致默认 `zoomIn` 绑定被静默忽略；现统一映射为规范键名 `plus`，并兼容旧配置的 `ctrl+equal` / `ctrl+=` / `ctrl+plus` 写法。
- **字体缩小后终端内容无法到达底部（#61）**：`PaneView` 在字号、行高或字体族变化后按新字号计算期望行高并调用 `fitGrid()` 重排网格（立即一次 + 画布重绘实测单元格宽度后一次），行数上限由 200 提高到 500；8px 最小字号下网格行数自动填满窗格底部并同步 PTY resize。
- **验证**：`App.test.tsx` 新增回归用例（模拟 `Ctrl+=` 验证字号 +1 与落盘，8px 下校验行数与窗格可用高度匹配且底部余量小于一行），`App.test.tsx` 18 passed、`WorkspaceFeatures.test.tsx` 5 passed、`DesktopFeatures.test.tsx --target windows --headless` 3 passed；`cargo test` 99 passed / 1 ignored；真实 Windows 11 build 26300 宿主验证 8px 下网格由 118×36 自动重排为 207×65 并截图核对底部填满。

## v0.4.0 — 状态栏快捷设置、PowerShell 提示符集成与官网重设计（2027-01-02）

- **状态栏快捷设置（#65）**：底部状态栏新增字号、主题、材质/遮罩与「更多」快捷菜单。字号菜单可持续 `-` / `+` / 重置 14px 而不关闭；主题菜单覆盖跟随系统与全部内置/自定义主题；材质菜单提供实色 / Mica / Mica Alt 与终端遮罩 0% / 25% / 50% / 75% / 100%；所有调整即时生效并写入 `config.json`，活动菜单优先响应 `Esc` 关闭。
- **PowerShell 提示符集成（#64，默认关闭）**：设置 → Shell 配置新增显式开关 `shellIntegration`。开启后仅对 Nori 新发起的本地 PowerShell 会话注入 `NORI_SHELL_INTEGRATION=1` 并追加可见脚本参数，加载 Nori 自有的 OSC 133 脚本（兼容 PS 5.1/7、含退出码）；已有自定义 `-Command/-File/-EncodedCommand` 参数的 Profile 自动跳过并说明原因；绝不读写 `$PROFILE` / `Microsoft.PowerShell_profile.ps1` / 注册表 `AutoRun`，关闭即恢复。管道回退同样支持 OSC 133 与退出码。
- **官网重设计与实机截图刷新**：首页重做为居中 Hero、粘性分类+大图展示、hairline 特性网格、下载 shelf、快捷键与开始使用区，完整适配中英文/浅色深色/移动端；`NativeShot.test.tsx` 重新生成 14 张 v0.4.0 实机截图（新增状态栏速调菜单与 Shell 集成设置卡），官网同步 14 张与新的 `og-image.png`；`features` / `configuration` / `shell-integration` 指南中英文同步。
- **验证**：Rust `cargo test` 107 passed / 1 ignored、`App.test.tsx` 20 passed、`WorkspaceFeatures.test.tsx` 5 passed、`DesktopFeatures.test.tsx` 3 passed、`NativeShot.test.tsx` 8 passed；官网构建与链接检查通过（24 页面 / 1048 属性 / 562 内部目标），并在真实浏览器验证桌面、移动端与浅/深色；决策见 ADR-045。

## v0.4.1 — 标题栏纯图标与侧栏降噪（2027-01-02）

- **标题栏纯图标化**：移除「Nori」品牌文字与动作文字标签，保留 20px 品牌图标、标签条与窗口控制按钮；新建标签改为 `+` / `▾` 无边框图标组；侧栏、分屏、命令、搜索、设置、关于改为 30×28 纯图标按钮（保留 tooltip 与无障碍标签），活动态使用柔和强调底色。
- **侧栏降噪**：宽度 `232px → 208px`，移除「工作区」「标签与分屏」标题与卡片边框；标签 32px / 分屏 26px 单行列表，SSH 主机 30px 单行显示，单分组隐藏分组标题；完整路径、标题与 SSH 目标移入 tooltip。决策见 ADR-046。
- **验证**：`nsh check`、`App.test.tsx` 20 passed、`WorkspaceFeatures.test.tsx` 5 passed、`DesktopFeatures.test.tsx` 3 passed、`NativeShot.test.tsx` 8 passed（14 张实机截图重新生成并同步官网）；官网构建与链接检查通过（24 页面 / 1052 属性 / 562 内部目标）。

## v0.4.2 — 侧栏入口重排、菜单高亮与实机截图重设计（2027-01-02）

- **侧栏开关移至标题栏最左侧（#69）**：主窗口 ≥ 860px 时 `toolbar-sidebar`（`panel-left` 图标、活动态强调底色、tooltip 与无障碍标签保留）位于 20px 品牌图标与标签条之前；`src/Sidebar.tsx` 删除顶部标题行与 `sidebar-close` 按钮，列表从顶部直接开始；`Ctrl+Shift+B`、`sidebarVisible` 持久化与窄窗口/设置页/Quake 自动隐藏不变。`App.test.tsx` Lucide 回归新增断言：侧栏按钮位于标签条左侧。
- **标题栏标签实时 cwd（#69）**：`TabPill` 新增 `liveCwd()`，从焦点窗格元数据读取实时 cwd，后台标签 `cd` 后顶栏标签名立即与侧栏一致，不再停留在旧目录名。
- **实机截图示例会话重设计（#69）**：重写 `shot-hero` / `shot-splits`（6 个分屏场景）/ `shot-cjk` / `shot-logs` / `shot-narrow` / `nori-tui-demo`，新增 `shot-paste` 干净背景，删除 `shot-setup-repo`；全部 14 张截图改为自然克制的工程会话内容，TUI fixture 重做为文件浏览器（选中行、详情、钉底 footer，退出后恢复主屏），移除海报式文案、彩虹块与调试标记；同步官网 14 张截图与 `og-image.png`。
- **PopupMenu 打开不预选中（#70）**：`src/menu.ts` 新增共享 `popupMenuFocusIndex`，`openPopupMenu` / `closePopupMenu` 将其重置为 `-1`，`PopupMenu.tsx` 不再在 effect 中用定时器预选首个可用项；鼠标悬停与 `↑`/`↓` 才高亮，且任意时刻保持单高亮；`App.test.tsx` 回归覆盖打开无高亮、`↓` 进入首项、悬停切换与键盘移动。决策见 ADR-047。
- **验证**：`nsh check`、Rust `cargo fmt --check` / `cargo clippy --all-targets -- -D warnings` / `cargo test`（107 passed / 1 ignored）、`App.test.tsx` 20 passed、`WorkspaceFeatures.test.tsx` 5 passed、`DesktopFeatures.test.tsx --target windows --headless` 3 passed、`NativeShot.test.tsx --target windows --headless` 8 passed（1m22s，14 张实机截图）；另稳定真实 ConPTY CI（#72）：键盘探针用例 `READY` 等待窗口 15s → 30s、超时 120s → 180s 并附缓冲区尾部诊断，按键字节断言不变。官网 `npm --prefix website run build`（24 个 HTML 页面）与 `node scripts/check-links.mjs` 通过（1056 个 href/src 属性、562 个内部目标全部校验）。

## v0.4.3 — PowerShell 提示符集成修复（2027-01-02）

- **提示符与输入（#74）**：`nori-powershell.ps1` 的 `prompt` 返回完整 OSC 133 字符串交 PSReadLine 渲染；Enter 钩子用 `Parser.ParseInput` 的 `IncompleteInput` 判断，仅在非空且完整输入提交后发 `133;C` 并记录 `$LASTEXITCODE` / `$Error[0]` 快照；仅在提交过命令后的下一次提示符发 `133;D;exit=<退出码>`，失败 cmdlet 报 `1`、连续原生命令保留真实退出码，空 Enter 与重绘不重复发 D；只在默认 `AcceptLine` Enter 绑定安装钩子，不覆盖自定义绑定。
- **加载与兼容**：启动参数改为 `try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本>') } catch { }`，兼容默认 `Restricted` 执行策略且不修改执行策略；PSReadLine 优先从内置模块目录加载，避免 PowerShell 7 污染的 `PSModulePath`。仍不读写 `$PROFILE`、`Microsoft.PowerShell_profile.ps1` 或注册表 `AutoRun`，默认关闭且需显式开启；决策见 ADR-048。
- **验证**：Rust `cargo test` 108 passed / 1 ignored（新增 PowerShell 5.1 Restricted 与 PowerShell 7 回归）、`App.test.tsx` 20 passed、`NativeShot.test.tsx` 8 passed（`14-shell-integration.png` 更新并同步官网）；`nsh check`、`nsh build` 与官网构建/链接检查通过，CI 真实 ConPTY 套件通过。

## v0.4.4 — MSIX Windows 11 新式文件夹右键菜单（2027-01-02）

- **MSIX 新式右键菜单（#78）**：新增独立 Rust COM 扩展 `ext/nori-context-menu`（`NoriContextMenu.dll`，`IExplorerCommand` + `IObjectWithSite`，STA），通过 MSIX 应用清单的 `windows.comServer` 与 `windows.fileExplorerContextMenus` 注册 `Directory` 与 `Directory\Background`；菜单项「在此处打开 Nori」以 `Nori.exe --cwd "<目录>"` 打开目标目录，DLL 内嵌 MSIX 身份清单资源。
- **打包与验证**：`build-windows.ps1` 在生成未签名 MSIX 后注入 DLL 与清单扩展、重打包并用 `signtool` 签名；`verify-local-packages.ps1` 校验 DLL、扩展节点与内嵌身份清单。本机完成打包签名与结构校验，实机安装受自签名证书信任/开发者模式限制待验。
- **HKCU 隔离**：MSIX 下设置页开关固定禁用、命令面板隐藏 HKCU 项、原生 `set_explorer_menu()` 拒绝写入；Inno 与便携版保持原行为。

## 0.2.x issue 与 PR 流程

- 每个版本使用 GitHub milestone 管理，里程碑内设 `[Tracking]` issue；功能/修复按模板创建 issue，并打上 `p0` / `p1` / `p2` 与领域标签。
- 工作分支使用 `feat/`、`fix/`、`docs/`、`chore/` 前缀；PR 描述通过 `Closes #N` 关联 issue，通过 `windows-rust` 与 `windows-nsh` 必需检查后合并，合并后自动删除分支。
- 版本号只在发布 PR 中同步更新；发布仍遵守“测试 → 三包构建 → 本地包检查与更新 E2E → Release → Pages → 线上验收”的既有纪律。

## 中期规划 — v0.4.x+

- **SSH Phase 2：** 在 Phase 1 主机簿与一键会话基础上评估 SFTP 文件浏览、端口转发 UI、内置密钥生成（如 `ssh-keygen` 引导）与 SSH 专用状态栏。
- **图形与连字调研落地：** 待 NSH 暴露同步纹理上传或字体特性开关后，重新评估 Sixel / Kitty 图形与固定网格连字。
- **插件与桌面整合：** 工作区模板/侧栏进一步联动，以及更丰富的会话导航体验。
- **代码签名改善：** 如果符合资格，申请开源代码签名赞助（例如 SignPath Foundation 等公益计划），尽量消除 SmartScreen 拦截体验；届时会同步、如实地更新 MSIX 与安装包签名链说明。
- **Windows ARM64 原生构建：** 在确认 `nsh` 原生运行时 ARM64 构建链稳定后，在 CI 矩阵中加入 `aarch64-pc-windows-msvc` 目标。

## 明确不做的方向（Non-goals）

- **不做 Electron 套壳：** 不引入 Chromium 或 WebView2 来绘制终端格子。
- **不做强制云账号与同步：** 你的配置与历史只属于本机。需要同步时自己拷贝或同步 `config.json` 文件即可。
- **不替代 Shell 本身：** Nori 是终端**模拟器**（为 PowerShell、cmd、WSL 等提供终端环境），不重写 Shell 的脚本语言与生态。

## v0.1.5 — 自绘菜单与窗口按钮、终端留白、更新 HTTPS 修复与自定义镜像（2026-12-31）

- 标题栏 Shell 下拉、标签页右键与终端右键统一为自绘 `PopupMenu` 浮层（图标块、命令描述/「默认」徽标、快捷键提示、危险色、键盘 ↑↓/Enter/Esc、点击遮罩关闭）；标题栏 `+` 与 `▾` 合并为统一圆角按钮组，最小化/最大化/关闭改为矢量自绘。
- 修复关闭按钮不生效：空闲时直接释放会话并关窗，存在前台子进程时弹出窗口级确认，确认后终止会话并关窗、Esc 取消；`Window` 关闭统一经 `requestWindowClose()`。
- 终端内容四周增加内边距（左 12 / 右 4 / 上 10 / 下 8 px），网格行列、鼠标坐标、IME 候选锚点与预览位置同步换算。
- 修复检查更新报 `no TLS backend is configured`：`http_agent()` 显式挂载系统原生 TLS（Windows SChannel）；关于页新增「GitHub 镜像源（可选）」配置（前缀 / `{url}` 模板 / `latest.json` 地址），清单与资产按「官方源 → 自定义镜像 → 官网镜像」顺序回退并保持 Ed25519 签名与 SHA-256 校验。
- 重新生成 11 张真实 Direct2D 截图并同步官网 6 张与 `og-image.png`；App 测试补窗口关闭流、自绘菜单、镜像校验与持久化，Rust 新增镜像单测与真实 HTTPS 测试。

## v0.1.6 — 专用矢量图标、原生分屏拖拽、本机字体选择器与官网对齐（2026-12-31）

- 引入 78 个本地打包的官方 Lucide SVG 图标（ISC 许可，`src/Icon.tsx` 统一 `<Image>` + `tintColor` 着色），彻底清除 `+`、`×` 等字符图标与菜单内容首字方块图标，Shell 下拉、标签右键、终端右键按 Shell 类型与动作语义配图。
- 修复分屏分隔条无法拖动调整大小：移除会塌缩成 0×0 的自定义 `renderHandle` 子节点，改用 `ResizablePanelGroup` 原生宽抓取带手柄（悬停/拖动强调色指示、方向键与双击复位），横向与纵向分屏比例实时写回并同步 PTY 网格行列，全程不重启会话。
- 设置新增 DirectWrite 本机已安装字体选择器 `FontPicker`：搜索跨全部字体、等宽/全部筛选、实时样张、刷新与一键清空、自动补齐回退链并立即写盘，手填字体栈保留在折叠高级区；Rust 新增 3 项字体单测（共 62 项）。
- 统一使用 `<Tooltip>` 元素的悬停气泡，消除字符串 `tooltip` 警告；Toast 提示条设 `pointerEvents: "none"`，不再拦截设置控件点击。
- 官网对齐修复：下载三卡主按钮与链接行严格水平对齐、链接短标签防溢出、修复 901–1024px 下载卡换行/链接挤压问题、Hero 按钮等高对齐；截图预览扩至 7 个页签（新增 `12-font-picker.png`），真实 Direct2D 截图共 12 张，App 端到端测试扩至 13 项。

## v0.1.7 — 浮层菜单悬停高亮、终端方向键投递与官网首屏重做（2026-12-31）

- 修复标题栏 Shell 下拉、标签页右键与终端右键菜单鼠标悬浮时高亮不及时、移出才亮以及键盘导航残留悬停态的问题：`PopupMenu` 的 `hoverStyle` 与内联背景统一由同一个响应式高亮函数驱动，鼠标与键盘始终只有唯一高亮项。
- 修复终端收不到方向键与 Shift/Ctrl+方向键：按键分发补齐 DOM 拼写 `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`（保留旧短别名），Rust 侧按终端惯例输出 `ESC[A–D` 与 CSI `1;<mod>` 转义序列。
- 官网首页标题区重做：移除与 VitePress 默认 `hero`/`features` 重复的内容，由 `LandingPage.vue` 自绘两栏首屏（徽标、双行渐变标题、说明、三个等高按钮、四条事实与真实 Direct2D 实机截图卡片），全宽点阵渐变背景，浅/深色与中英文完整适配；全宽容器不再依赖 `100vw` 负边距，真实滚动条下零横向溢出。
- `App.test.tsx` 扩至 15 项（新增菜单悬停与方向键两个回归用例）；重新生成 12 张 `0.1.7` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`；ADR-029 及文档/指南同步。

## v0.1.8 — 终端跨行拖拽选区、MSIX 进程内自更新与配置物理路径（2026-12-31）

- 修复终端鼠标拖拽选区被提前冻结的问题：`PaneView` 新增 `dragMoved`/`touchDragging`/`pageOrigin` 与统一 `finishSelection()`，`onPressUp` 仅收尾未移动的点击，真实释放由 `onMouseUp`/`onTouchEnd` 完成，mouse 类型 touch 事件按页面原点换算到终端局部坐标，拖拽可完整跨多行选中。
- 修复 MSIX 自更新一直卡在「更新中」：改为进程内调用 Windows 部署 API（`PackageManager::AddPackageByUriAsync` + `ForceTargetAppShutdown`/`ForceAppShutdown`），部署前 `RegisterApplicationRestart` 注册自动重启，失败回写 `error` 并在关于页显示原因；`file:///` 路径按 URI 规则编码。
- 修复 MSIX 下「编辑 config.json」找不到文件：`paths.rs` 通过 `GetCurrentPackageFamilyName` 显式解析 `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori` 物理路径，与 Windows 虚拟化原本的落盘位置一致，旧数据无缝沿用，外部记事本可打开真实文件。
- Rust 单测扩至 64 项（新增 MSIX 路径映射与 `file:///` 编码）、`App.test.tsx` 扩至 16 项（新增跨行拖拽选区回归）；重新生成 12 张 `0.1.8` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`；新增 ADR-030 并同步文档与指南。

## v0.1.9 — 窗口背景材质（Solid / Mica / Mica Alt）与 NSH 透明度事实修正（2026-12-31）

- 调研确认 NSH 0.12.0 无整窗数值 alpha / 分层窗口调光接口，但公开支持 `transparent` 透明合成与 `backdrop` 系统材质（Windows 11 build 22621+ 的 Mica / Mica Alt / Acrylic），修正 ADR-013 与文档中过于笼统的表述。
- 设置 → 外观与字体新增「窗口背景材质」三选一（实色 / Mica / Mica Alt），写入 `config.json` 的 `windowBackdrop`，通过 `<Window backdrop>` 即时驱动 DWM 系统材质；v0.1.9 时终端正文、卡片、菜单与弹窗保持实色，标题栏/标签栏/状态栏/窗格标题/窗格间隙与设置/关于页背景透出材质。
- Rust 读取 Windows build 判断 22621+ 支持并在旧系统禁用材质选项、自动回退实色；`windowOpacity` 仅保留为旧配置兼容字段。
- Rust 单测扩至 66 项、`App.test.tsx` 扩至 17 项；重新生成 12 张 `0.1.9` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`；新增 ADR-031 并同步中英文文档与官网指南。

## v0.1.11 — MSIX 自更新 URI 修复、窗口材质全局化与防闪烁切换（2026-12-31）

- 修复 MSIX 自更新在下载与签名校验成功后报 `MSIX 更新包地址无效 ... HRESULT 0x80070057`：`fs::canonicalize()` 在 Windows 上返回 `\\?\C:\...` verbatim 路径，旧 `path_to_file_uri()` 把 `?` 当作 UNC 主机名编码成了 `file://%3F/C:/...`；现编码前剥离 `\\?\`（并将 `\\?\UNC\` 还原为 `file://server/share/...`），保留空格、`#`、非 ASCII 的百分号编码。
- **窗口背景材质全局化**：材质不再止步于外壳——`TerminalSurface` 新增 `transparentBackground` 属性（对应 Rust `transparent_background`），材质激活时跳过终端画布的实色背景填充，`term-input` 宿主同步透明，Mica / Mica Alt 从标题栏一直透出到终端正文；设置卡片、菜单、命令面板与弹窗仍保持实色以确保可读性。
- **修复切回实色时背景闪烁**：`store.ts` 将 `materialActive` 与 `windowBackdropAttr` 改为受控 signal 并由 `syncWindowBackdrop()` 两阶段切换（进入材质先挂 backdrop 再透明化表面；切回实色先重绘不透明表面再移除 backdrop，间隔 60ms；快速连续切换会取消旧定时器并按最新目标重排），消除 NSH 合成窗口在 backdrop 拆装瞬间的黑帧/底色闪烁。
- **修复关闭主窗口后进程残留**：主窗口的 `Window.close()` 是 application 级桌面命令，`nsh.json` 的 `capabilities` 缺少 `"application": true` 时被核心访问检查拒绝（应用日志记录 `the application (...) is not granted`），`<Window>` 根节点未移除、窗口仅隐藏；同时 NSH JS 应用核心默认 `quitMode` 为 `explicit`，无窗口事件循环不退出，导致多次开关累积 `Nori.exe` 进程。现 `nsh.json` 的 `capabilities` 增加 `"application": true` 并配置 `application.quitMode: "lastWindowClosed"`，主窗口关闭（标题栏关闭键、系统 `WM_CLOSE`、错误兜底页）后先清理会话、移除窗口根节点并发出 `DesktopCommand::Quit`；`verify-local-packages.ps1` 新增便携版启动 → `WM_CLOSE` → 5 秒内退出的真实检查。
- 新增真实 `fs::canonicalize()` 回归测试与 `\\?\` / `\\?\UNC\` 用例，Rust 单测扩至 67 项；`App.test.tsx` 保持 17 项；重新生成 12 张 `0.1.11` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`；新增 ADR-032、ADR-033 与 ADR-034 并同步中英文文档与指南。
- **MSIX 0.1.9 用户需手动安装一次 0.1.11**：该缺陷位于 0.1.9 更新器自身，安装后应用内自更新恢复正常；Inno 安装版与便携版不受影响。
