# Nori 产品与工程决策记录

> 中文为主文档；英文版见 [DECISIONS.en.md](DECISIONS.en.md)。所有重大产品、命名、视觉与技术权衡均在授权范围内自主决策并记录于此。

## ADR-001 — 品牌名：**Nori**
- **决策**：产品名 **Nori**（`Nori.exe`），包标识 `io.github.tiramission.nori`，仓库 `tiramission/nori`。
- **理由**：四个字母，中英文语境都易记（海苔 / 极光之意），纯 ASCII 标识符，与极光视觉母题和"北极光"速度联想契合。名称在实现前确定，并统一用于窗口标题、`nsh.json`、安装器 AppId、MSIX 清单、更新器 User-Agent 与全部文档。

## ADR-002 — 品牌识别与视觉语言
- **Logo**：深石板圆角方块（`#0B1020` → `#131D33`），极光弧带（`#38BDF8` → `#2DD4BF` → `#818CF8`），几何 Shell 提示符 `>_`（`›` 折角 + 胶囊光标）；矢量源文件 `assets/icon.svg`。
- **界面表面**：干净利落的 Windows 11 Fluent 风格实色表面，不叠加半透明玻璃。默认深色主题使用石板色 `#0B1020`/`#111827`/`#1E293B` 配 `#38BDF8` 强调色；浅色主题使用 `#F8FAFC`/`#FFFFFF`/`#E2E8F0` 配 `#0284C7` 强调色。八套配色统一维护在 `themes/palettes.json`（Rust 内嵌 16 色 ANSI，TS 侧生成 UI 令牌）。
- **字体**：终端默认字体栈 `Cascadia Mono` → `JetBrains Mono` → `Consolas`，CJK 回退 `Microsoft YaHei`，emoji 回退 `Segoe UI Emoji`；界面使用系统 UI 字体栈（`Segoe UI Variable` / `Segoe UI` / `Microsoft YaHei UI`）。

## ADR-003 — TSX 外壳 + Rust 核心，原生 Direct2D 画布渲染
- **决策**：全部工作台界面（标签栏、分屏、命令面板、回滚搜索、设置中心、关于/更新视图、右键菜单、退出占位卡、错误边界）使用 TSX + NSH signals（`signal`/`computed`/`effect`/`mount`）；全部终端状态与绘制在 Rust（`nori-native`）中完成。
- **为何不逐格 `<View>`**：每面板数千单元格跨 JS 桥并实例化数千节点不可接受。单个 Rust `#[component] TerminalSurface` 通过 NSH `canvas(painter)` 记录 **Direct2D 绘制指令列表**，以 `IDWriteTextLayout` + `IDWriteFontFallback` 绘制（含 CJK 与彩色 emoji 回退）。Rust 后台线程读取 ConPTY、解析 VT、更新网格并递增代际计数；组件内 16ms 定时器仅在帧变化或光标闪烁相位变化时触发重绘。
- **输入与 IME**：位于光标像素坐标的 2px 可聚焦代理 `<View>` 接收 `onKeyDown`、`onTextInput` 与 `onCompositionChange`，使 Windows 原生 `ImmGetCompositionWindow` 候选窗跟随光标；组合串同时直接绘制在画布上。

## ADR-004 — 便携与标准数据路径，不触碰 NSH 内部存储
- **决策**：`Nori.exe` 同级存在 `portable.flag` 时进入**便携模式**，配置、会话与日志全部落在 `<exe_dir>\data\`；否则**标准模式**配置/会话在 `%APPDATA%\Nori`，日志在 `%LOCALAPPDATA%\Nori\logs`。
- **日志隔离**：`ext/nori-native` 通过 `.CRT$XCU` 预初始化在 NSH 默认日志前安装自有 logger，便携模式下不生成任何 `%APPDATA%` 目录；TSX 从不调用 NSH `Storage`，全部持久化经由 Rust `std::fs` 与 `AppPaths`。

## ADR-005 — 编码：先解码为 UTF-8 再进入 VT 解析
- **理由**：老式 Windows 工具（`cmd.exe` 的 `ipconfig`/`ping`）输出 CP936/GBK 字节，其尾字节（`0x40`–`0x7E`，含 `[`）若直接送入 VT 解析器会被误判为 ANSI CSI 序列。
- **决策**：读线程先按配置编码（`utf8`、`gbk` 或 `auto`：优先流式 UTF-8，遇到非法序列回退 GBK）解码为干净 UTF-8，再送入 VT 状态机；键入内容按配置反向编码为 UTF-8 或 GBK。

## ADR-006 — Rust 中的分屏树状态机
- **决策**：二叉分屏树操作（水平/垂直分屏与比例、关闭节点并折叠父节点、比例钳制 `[0.15, 0.85]`、方向相邻焦点查找、JSON 序列化/恢复）以纯 Rust 函数实现并单测，在 `Term` 上同步暴露（`splitTreeJson`、`closeSplitJson`、`setSplitRatioJson`、`splitNeighborJson`）。TSX 仅持有序列化树 signal 并渲染，保证跨标签一致且不变量可测。

## ADR-007 — 自更新：自托管 Ed25519 + SHA256 协议与分渠道策略
- **为何不直接用 NSH 内置更新器**：NSH 0.12.0 内置更新仅替换 `exe` 与 `app.json`，不保留 `portable.flag`/`data/`，也不支持 Inno `/VERYSILENT` 与 MSIX 包更新。
- **格式**：`latest.json` 含 `version`、`notes`、`channel`、`publishedAt`、`assets`（`portable`/`inno`/`msix` 各自 `url`、`sha256`、`size` 与 Ed25519 签名）；`latest.json.sig` 是对 `latest.json` 原始字节的标准 base64 **Ed25519** 分离签名（CI 用 Node `crypto` PKCS#8 签名，Rust 用 `ed25519-dalek` v2 验证）。
- **来源**：主源 `https://github.com/tiramission/nori/releases/latest/download/latest.json`（含 `.sig`），回退镜像 `https://tiramission.github.io/nori/latest.json`（含 `.sig`）。`NORI_UPDATE_MANIFEST_URL` 仅接受 `https://` 或 `http://127.0.0.1` / `localhost`，防止明文降级。
- **渠道**：
  - **便携 zip**：下载 → 校验 SHA256/签名 → 解压到临时暂存目录（剔除包内 `data/`/`portable.flag`）→ 隐藏窗口（`CREATE_NO_WINDOW`）PowerShell 助手等待旧进程退出 → 备份旧文件 → 换入新文件并**保留 `portable.flag` 与整个 `data/`** → 失败回滚并重启旧版。
  - **Inno 安装版**：下载并校验 `setup.exe` → 退出主程序后以 `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` 原地升级 → 助手等待退出码并重启。
  - **MSIX**：以 `GetCurrentPackageFullName()` 判断包身份，绝不覆盖沙盒内 exe；下载 `.msix` 后经用户确认由 Windows 包管理器（隐藏窗口 `Add-AppxPackage`）安装；命令构造有单测覆盖。

## ADR-008 — 发行包命名与官网下载链接
- **决策**：发布资产使用带版本号的规范文件名：`Nori-<ver>-setup.exe`、`Nori-<ver>-windows-x86_64.zip`（含 `Nori.exe`、`nsh/` 与 zip 根目录空 `portable.flag`）、`Nori-<ver>-windows-x86_64.msix`，并附 `Nori.cer`、`latest.json`、`latest.json.sig`、`SHA256SUMS.txt`。同时上传固定名别名 `Nori-setup.exe`、`Nori-portable.zip`、`Nori.msix`，保证 `releases/latest/download/<name>` 跨版本不失效；`latest.json` 内使用完整版本化 URL。官网下载按钮指向别名 URL，版本标签来自单一版本源。

## ADR-009 — 代码签名如实披露与隐私
- **决策**：不购买商业 EV/OV 代码签名证书。MSIX 使用自签名代码签名证书（`CN=Nori`），每个 Release 附 `Nori.cer`。官网与 Release Notes 明确说明 SmartScreen「更多信息 → 仍要运行」以及 MSIX 需用户手动 `Import-Certificate -FilePath .\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople`。自动化脚本**绝不**导入证书到系统信任库。**零遥测**：唯一外联是更新检查与下载（GitHub Releases 及官网镜像），且仅在用户启用或手动触发时发生。

## ADR-010 — ConPTY 回退传输与确定性管道 REPL 生命周期
- **背景**：优先使用 `CreatePseudoConsole`（ConPTY）；在部分沙箱/受限宿主上返回 `0x80070006`，此时自动回退重定向管道（`transport="pipe-fallback"`）。CI 以 `NORI_REQUIRE_REAL_CONPTY=1` 强制真实 ConPTY 冒烟测试，避免回退掩盖回归。
- **管道回退 Shell 循环**：PowerShell 配置以 `pwsh -NoLogo [-NoProfile] -Command <PIPE_PS_BOOTSTRAP>` 启动；引导循环跳过纯空白行、设置 UTF-8 输入输出编码、用 `$null | & { Invoke-Expression ... } 2>&1` 隔离子进程 stdin，避免 `ping`/`ssh`/Python 抢占后续 `ReadLine()` 输入，并将行尾规范为 `\r\n`；`exit [code]` 通过小型 C# `NtTerminateProcess` 以精确退出码立即终止。
- **管道回退 Ctrl+C**：字节 `0x03` 触发 `interrupt_child()`（仅终止会话 Shell 的非控制台后代进程，绝不碰 `conhost`/`openconsole`/`csrss`），并从写入 stdin 的字节中剥离 `0x03`（避免被 `ReadLine` 当作普通字符或行结束）。
- **读线程断管收尾（关键修复）**：所有退出路径（断管、子进程退出宽限、显式关闭）统一执行收尾：尽力排空残余管道字节、刷新流解码器、触碰网格、设置 `running = false`、`exit_code = pty.exit_code()`（断管时有界等待 400ms 让内核发布退出状态）与 `has_child = false`，避免会话永久停留在 `running: true`。

## ADR-011 — 原生 TerminalSurface 帧批处理与组件复用
- **决策**：终端绘制是单个 Rust `#[component] TerminalSurface`，在原生 Win32 Direct2D/DirectWrite 宿主上使用 `canvas(painter)`，绝不逐格 DOM/View。后台 ConPTY 读线程解析 VT 并递增每会话代际计数；16ms 定时器合并突发输出，渲染不超过 60fps。高吞吐读突发在 10ms 预算后主动让出（`sleep(500µs)`），避免 UI 锁饥饿（10 万行在 `nsh test` 中约 15 秒完成，含 Ctrl+C 中断与缓冲导出；纯引擎测试约 6 秒）。
- **IME**：可聚焦代理 `<View>` 跟踪光标单元格像素坐标并调用 Rust `set_ime_cursor_pos`（记录客户端锚点并在有 HIMC/窗口时调用 `ImmSetCompositionWindow`）；组合串以画布内联预览条绘制，无头测试与真实用户都可见反馈。

## ADR-012 — 签名更新清单 + 分离签名与镜像回退
- **决策**：`latest.json` 由 `latest.json.sig` 中的 base64 Ed25519 分离签名保护（覆盖精确原始字节），每个资产在清单内另带 `sha256`、`size` 与 Ed25519 `signature`。发布签名脚本（`scripts/make-manifest.mjs`，Node 内置 `crypto`）先核对私钥/公钥与内嵌 `keys/release.pub` 的对应关系并自验所有签名；客户端解析前先验 `latest.json.sig`，下载后验 SHA256 与资产签名，环境变量覆盖仅限 `https://` 或 `127.0.0.1`/`localhost`。
- **镜像与 CI 部署**：主源为 GitHub Releases，自动回退官网 Pages 镜像以改善中国大陆网络可达性；`pages.yml` 每次构建把 `latest.json`/`.sig` 镜像进 `website/public/`。由于 `GITHUB_TOKEN` 触发的 release 事件不会级联其他工作流，`release.yml` 在发布稳定版后通过 GitHub API 显式派发 `pages.yml`。

## ADR-013 — 如实披露 NSH 0.12 Win32 上的窗口透明度能力（2026-12-31 由 ADR-031 修正）
- **决策（修正后）**：NSH 0.12.0 Win32 宿主**不提供**公开的整窗数值 alpha / 分层窗口（`WS_EX_LAYERED` + `SetLayeredWindowAttributes`）调光接口，`WindowAttributes` 无 `opacity` 字段，`transparent` 仅可在创建时设为布尔值；因此 `AppConfig.windowOpacity` 保留为固定 `1` 的旧配置兼容字段，不提供 0–100% 滑块。但 NSH 0.12.0 **确实提供**窗口透明度相关能力：`transparent: true`（预乘 alpha 透明合成窗口）、`backdrop: "window" | "sidebar" | "popover" | "hud"`（Windows 11 build 22621+ 映射到 DWM Mica / Mica Alt / Acrylic 系统材质，支持运行时切换）以及视图级 `.windows_backdrop(...)` / ARGB 颜色 / `opacity` 样式。自 v0.1.9 起 Nori 采用官方 `backdrop` 能力提供「窗口背景材质」（实色 / Mica / Mica Alt），完整决策见 ADR-031。

## ADR-014 — 零私有预编译二进制、零专有 blob
- **决策**：Nori 仅依赖 crates.io Rust 依赖、NSH 0.12.0 官方发布/运行组件和 Windows 内置系统 API（`kernel32`、`advapi32`、`d2d1`、`dwrite` 等）。刻意不打包自定义 `conpty.dll`（`openconsole.exe`）或私有 `.lib`：`CreatePseudoConsole` 来自系统（Windows 11 / Windows 10 1809+），管道回退覆盖控制台驱动不可用的环境。全部构建在 `windows-latest` 上从干净源码编译。

## ADR-015 — 最小权限、测试桥与离屏 Direct2D 验证
- **决策**：`nsh.json` 仅申请最小权限：窗口 `kinds: ["normal"]`、`max: 4`、`clipboard: true`、宿主通道前缀 `"nori-*"`；不含 GPUI/TUI/web 组件，无超出应用数据目录的宽泛文件/网络权限。自动化测试包括：
  - 纯 Rust 单测覆盖 VT、宽字符、编码、配置/路径、分屏树、主题对比度与 Ed25519/SHA256 更新校验；
  - NSH 无头集成测试（`nsh test App.test.tsx --headless`）通过进程内宿主消息桥驱动真实终端会话与 TSX 动作，无需 `SendKeys`/`SendInput`，不抢焦点；
  - 真实 Direct2D 渲染截图由 NSH 离屏原生渲染器中的 `app.screenshot(...)` 生成（`docs/screenshots/*.png`），供 `README.md` 与官网原样复用，不弹出前台窗口。

## ADR-016 — 为 `--target windows` 测试提供受限 `${homeDir}/.nori-test-bridge` 文件通道
- **背景**：默认无头模式下 `app.host.send` ↔ `host.call` 可直接工作，但 `app.screenshot()` 只有在真实平台目标上才绘制真实像素。`nsh test --target windows --headless` 下应用运行在真实 Windows 宿主进程，`host.handlers` 与 `nori-native` Rust 方法无法从测试 VM 直接调用。
- **决策**：无头 `App.test.tsx` 继续使用 `host` 桥；为 `NativeShot.test.tsx` 增加小型原子文件桥：测试写 `req-<id>.tmp` 再改名为 `req-<id>.json`，应用每 25ms 轮询桥目录、执行与 `host.on` 相同的 `handle(msg)`、原子写回 `res-<id>.json`。
- **权限范围**：`nsh.json` 声明 `homeDir: true` 与 `fs` 读写仅限 `${homeDir}/.nori-test-bridge`；测试 VM 与应用进程同用户同机，自然解析到同一目录，不硬编码平台路径。JS/TSX 不获得网络权限，全部生产 I/O 仍在 Rust 扩展内。

## ADR-017 — PipeFallback 中的熟行本地回显
- **背景**：重定向管道没有 conhost 行编辑器。PowerShell `[Console]::In.ReadLine()` 循环下用户键入被缓冲在 `ReadLine()` 内，直到子进程输出才回显，导致输入"看不见"。本地伪造 Ctrl+C 还会让网格光标与 `ReadLine()` 缓冲状态失步。
- **决策**：`engine.rs` 在读线程按 VT 解析后的状态跟踪 `pipe_local_echo`：仅对非 ConPTY、非副屏、光标行去空白后以 `>` 结尾（PowerShell 提示符）时启用。仅可打印非转义输入（`write_input`、`write_key` 的可打印键与 Enter、已确认的 `paste`）经由 `pipe_local_echo_text`（草稿 `VtParser` 写入真实 `grid`，保证 CJK 宽字符换行/颜色/回滚一致）回显。Enter 回显 `\r\n` 并解除本地回显直至下一个提示符；Backspace 输出 `\x08 \x08`；Ctrl+C 不本地打印 `^C`，而是经 `pty.write` 触发 `interrupt_child()` 由子进程/引导产生提示符。管道回退下的左右方向键/历史仍为行式输入，完整行编辑由 ConPTY 下的 PSReadLine 提供。

## ADR-018 — 原生画布精确视口背景、批量字体/颜色操作与 ANSI 夹具纪律
- **背景**：原生 Direct2D 画布上逐字符调用 `.font(...)`/`.fill_color(...)` 或绘制超大背景矩形（32768px）会在离屏截图中产生残影；`PIPE_PS_BOOTSTRAP` 的管道输出经过 `... 2>&1 | Out-String -Stream | ForEach-Object { [Console]::Out.Write($_ + "\`r\`n") }`。
- **决策**：
  - `surface.rs` 以 `.on_layout` signal 记录画布宽高并精确填充 `(0, 0, vw, vh)` 终端背景；每帧仅预计算 4 种属性字体 CSS 字符串并缓存 `last_font`/`last_fg`，只在变化时调用 `.font()`/`.fill_color()`，`fill_rect`/`fill_text` 按 run/单元格执行。
  - 实测 PowerShell 5.1/7 的 `Out-String -Stream` 不按裸 LF 分行，且在 `Invoke-Expression` 内调用 `[Console]::Out.Write` 可能丢失字符串负载；夹具统一用 `Write-Output` 每行输出一个字符串（由 `ForEach-Object` 追加 `\r\n` 回到列 0，无需 `LNM`），以 `ESC[2J ESC[H` 清屏，`NativeShot.test.tsx` 调用 `tests/fixtures/` 相对短路径脚本，避免命令回显污染搜索或主界面截图。

## ADR-019 — PipeFallback 标准句柄隔离与 CI 严格 ConPTY 门禁
- **状态**：Accepted（2026-12-31）
- **背景**：GitHub Actions `windows-latest`（`10.0.26100`）上 `cargo test` 并发运行测试，进程 stdout 为 `libtest` 捕获的管道；早期 `spawn_pipe_fallback` 声明了 `STARTUPINFOEXW` 却未传 `EXTENDED_STARTUPINFO_PRESENT`，且 `bInheritHandles = TRUE` 未限制继承句柄列表，存在句柄串继承风险；CI 未设置 `NORI_REQUIRE_REAL_CONPTY=1` 导致 `conpty_*` 测试静默回退而掩盖真实 ConPTY 状态。
- **决策**：
  1. `spawn_pipe_fallback` 传入匹配的 `STARTUPINFOEXW` + `EXTENDED_STARTUPINFO_PRESENT`，并通过 `PROC_THREAD_ATTRIBUTE_HANDLE_LIST` 仅继承 `[h_in_read, h_out_write]`，父端管道句柄保持关闭 `HANDLE_FLAG_INHERIT`，避免并发会话串继承。
  2. 测试不修改进程全局 `NORI_REQUIRE_REAL_CONPTY`；`conpty_*` 测试在静态互斥锁上串行，并在失败时输出传输类型、回退原因、原始字节头与非空网格行。
  3. CI 第 6 步设置 `NORI_REQUIRE_REAL_CONPTY=1`，托管 runner 始终走真实 Win32 ConPTY，失败时暴露精确 `CreatePseudoConsole` HRESULT。
  4. `scripts/build-windows.ps1` 在 `nsh package --format msix --sign` 前把 Windows SDK `signtool.exe` 解析进进程级 `$env:PATH`（不修改用户/系统 PATH）。

## ADR-020 — ConPTY 子进程标准句柄绑定（Win11 24H2 `STARTF_USESTDHANDLES` 必需项）
- **状态**：Accepted（2026-12-31，经 GitHub Actions `windows-latest` 实机矩阵验证）
- **背景**：在 CI（Windows 11 10.0.26100.34034，真实 `CreatePseudoConsole` 成功）上，`cmd.exe` 与 `pwsh.exe` 输出约 85/96 字节 ConPTY 初始化序列后 100ms 内以退出码 0 退出，且 `cmd.exe` 提示符出现在父进程 stdout 上。独立探针 `tools/conpty-probe` 证实子进程已连接伪控制台窗口，但 `hStdInput`/`hStdOutput` 是父进程继承的管道句柄（`FILE_TYPE_PIPE`、`IsInputRedirected = true`），于是以非交互管道模式立即读到 EOF。
- **根因**：Windows 11 24H2 上 `PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE` 只负责附加伪控制台会话；当 `bInheritHandles = FALSE` 且未指定 `STARTF_USESTDHANDLES` 时，子进程标准句柄仍从父进程 PEB 拷贝。
- **决策**：`spawn_conpty` 的 `STARTUPINFOEXW` 显式设置 `STARTF_USESTDHANDLES`，并保持 `hStdInput`/`hStdOutput`/`hStdError` 为 `NULL`（零初始化），由系统填充为子进程所附控制台的 `CONIN$`/`CONOUT$`。对比测试中 `STARTF_USESTDHANDLES + NULL`（方案 A）输出完整、干净，优于 `INVALID_HANDLE_VALUE`（方案 B）。
- **附带约束**：PipeFallback 同样显式设置 `STARTF_USESTDHANDLES` + `PROC_THREAD_ATTRIBUTE_HANDLE_LIST`，与 ConPTY 分支互不干扰；CI 强制 `NORI_REQUIRE_REAL_CONPTY=1`。

## ADR-021 — 自更新发布脚本与 PowerShell 5.1 助手模块依赖解耦（本地 5 用例 E2E 实证修复）
- **状态**：Accepted（2026-12-31）
- **问题 1（`make-manifest.mjs` SPKI DER 前缀多 1 字节）**：原 `spkiPrefix` 末尾多一个 `00`，导致公钥 DER 错位、脚本自检拒绝自己刚签的资产签名。修复为 RFC 8410 Ed25519 SPKI 正确 12 字节头 `302a300506032b6570032100` + 32 字节公钥（共 44 字节），并同时自检 `--sign-file` detached 签名。
- **问题 2（更新助手 `powershell.exe` 继承宿主 `PSModulePath` 导致 `Get-FileHash` 不可用）**：`powershell.exe -NoProfile` 继承父进程 `PSModulePath` 时可能缺少 `System32\WindowsPowerShell\v1.0\Modules`，`Get-FileHash` 找不到。双保险修复：① `build_portable_script` 移除 `Get-FileHash` 依赖，改用纯 .NET `SHA256::Create()` + `IO.File::ReadAllBytes` 计算并比对哈希，并用正则校验替换后的 `nsh\app.json` 含合法语义化版本号；② `run_hidden_powershell` 固定使用 `$SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe` 绝对路径，并在子进程环境中把内置模块目录前插到 `PSModulePath`。
- **问题 3（E2E 脚本 Node `process.argv` 下标）**：`forge.cjs` 误把脚本自身路径当 JSON 路径、覆盖了 JSON；修正为读 `argv[2]` 写 `argv[3]`（`.sig`），确保客户端真正面对"JSON 合法但签名来自攻击者密钥"的场景。
- **E2E 可复现性**：`-SkipPackageBuild` 重跑时先把已构建的 `pkg010`/`pkg011` 移出 `$WorkDir` 暂存、清空旧用例目录后再移回，避免清理误删复用安装包。

## ADR-022 — 仓库、App ID、官网 base 与本地路径统一到 `nori`（0.1.1）
- **背景**：`v0.1.0` 首发时产品名为 Nori，但若干标识仍沿用脚手架名称：GitHub 仓库 `tiramission/myterm-nsh`、Pages base `/myterm-nsh/`、App ID / MSIX `identityName` `io.github.tiramission.mytermnsh`、更新端点与本地路径 `C:\dev\myterm-nsh`。
- **决策**：把全部在线标识统一为 `nori`：仓库重命名为 `tiramission/nori`（GitHub 保留旧仓库重定向）；官网 base `https://tiramission.github.io/nori/`（VitePress `base: '/nori/'`；Pages 项目 URL 不随仓库重命名重定向，旧客户端靠 GitHub Releases 主源 301 重定向，`ureq` 默认跟随最多 10 跳）；App ID 与 MSIX `identityName` 改为 `io.github.tiramission.nori`；更新主源/镜像、CI 环境变量、脚本与文档 URL 同步；本地检出迁移到 `C:\dev\nori` 并在 0.1.1 重截 11 张真实截图；`TERM_PROGRAM_VERSION` 与 `nativeEngineInfo()` 改用 `env!("CARGO_PKG_VERSION")`；版本升至 `0.1.1`（新 tag，不 force-push `v0.1.0`）。
- **MSIX 迁移后果**：更改 MSIX `Identity.Name` 会改变包族，Windows 将 `io.github.tiramission.nori` 与 `0.1.0` 的 `io.github.tiramission.mytermnsh` 视为两个包。文档、CHANGELOG 与 Release Notes 说明：先执行 `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage` 卸载旧包（保留 `%APPDATA%\Nori`）。Inno 与便携版不受影响。

## ADR-023 — 中文优先官网路由、内置 Inno 中文语言与 0.1.2 产品打磨
- **状态**：Accepted（2026-12-31）
- **背景**：`0.1.1` 官网默认首页为英文（`/` 英文、`/zh/` 中文），与中文优先定位相反；本机 Inno Setup 缺少 `ChineseSimplified.isl`；官网版本号硬编码；应用内仍有英文报错、快捷键回显错误、Shell 启动失败未捕获、退出占位卡 Enter 重启未实现、配置损坏警告未展示等问题。
- **决策**：
  - **官网中文优先**：中文站点迁至根 `/`（`website/index.md`、`website/guide/*`），英文迁至 `/en/`；`locales.root` 为 `zh-CN`、`link: /`，`en` 为 `en-US`、`link: /en/`；`transformHead` 为每页输出 `canonical` 与 `hreflang`（`zh-CN`/`en`/`x-default` → 中文）；`website/public/zh/index.html` 提供旧 `/nori/zh/` 静态跳转页。
  - **版本单一来源**：`config.mts` 读取 `website/package.json` 版本注入 `__NORI_VERSION__` 供 `LandingPage.vue` 与导航徽标使用；`scripts/check-links.mjs` 校验 `website/package.json` 与 `nsh.json` 一致。
  - **离线链接检查**：期望页面包括 `index.html`、`en/index.html`、中英 guide 共 20 页与 `zh/index.html` 跳转页；断言 `/` 为 `lang="zh-CN"` 且含“下载 Nori <version>”、`/en/` 为 `lang="en-US"` 且含“Download Nori <version>”，逐页 canonical/alternates 精确匹配，站内不出现旧 `/nori/zh/` 链接。
  - **安装器中文优先**：仓库内置 Inno Setup 官方简体中文语言文件 `installer/ChineseSimplified.isl`（来源与许可见 `installer/README.md`），作为 `[Languages]` 第一项，English 为第二项，`ShowLanguageDialog=auto`。
  - **应用产品打磨**：快捷键列表按实际配置回显；Shell 启动异常转为中文 toast，空会话态提供恢复入口；退出占位卡支持 Enter 重启；`configNotice` 中文化并展示；状态栏/更新/右键菜单文案中文化；欢迎卡按当前绑定渲染；关闭标签选中相邻标签；命令面板选择范围与可见 40 项一致。
  - **终端焦点与快捷键**：键盘/IME 焦点由内层 `term-input` 持有；全局快捷键在终端视图以 `when: "always"` 绑定，在设置/关于及输入浮层用 `notEditing`；退出占位卡可聚焦并按 Enter 重启。
  - **重载配置修复**：`reload_config_from_disk_json` 返回 `ok: true`，UI 重载后重新应用主题配色；测试前后重置持久化配置。
  - **文档与版本**：版本升至 `0.1.2`；`installer/README.md` 记录语言文件来源；中英文 README 与官网链接统一；`make-release-notes.mjs` 默认版本取自 `nsh.json`，Full Changelog 链接由上一版本生成。
- **后果与约束**：旧 `/nori/zh/guide/*.html` 深链不再逐一重定向（仅首页跳转）；安装器语言仅影响向导，不改 AppId、安装目录与注册表；身份、签名与更新机制保持不变。

## ADR-024 — 会话恢复标识、失败重启保护、设置草稿一致性与粘贴确认生命周期（0.1.3）
- **状态**：Accepted（2026-12-31）
- **背景**：`0.1.2` 发布后复核发现多处只在真实使用路径出现的问题：会话恢复未推进 `t1`/`p1` 计数器导致新标签/分屏复用 id；单个损坏保存标签让整个恢复循环抛错；`restart_session` 先移除旧会话再拉起新进程，失败时面板成为空壳；设置页重置/重载后草稿未同步；toast 覆盖真实结果；重载配置未把新回滚上限应用到运行中会话；关闭确认框无键盘处理；粘贴确认条未标目标且切换标签后仍可能送入后台会话；快捷键 JSON 接受未知动作/错误格式/重复绑定；新增 Shell 参数不支持引号且编码未校验。
- **决策**：
  - **恢复标识与容错**：`restoreWorkspaceFromSaved` 先扫描全部已保存标签键与 pane id 的最大数字后缀并推进计数器；重复/缺失 id 重新生成；每个标签独立 `try/catch`，失败时关闭其已创建的部分会话并跳过。
  - **失败重启保护**：`restart_session` 先 `spawn_live_session` 成功后再 `insert` 替换旧会话并 `shutdown` 旧进程；失败时旧 Shell 保持可用。
  - **配置净化与实时生效**：`AppConfig::sanitize` 清洗空命令/重复 id/非法编码（规范为 `utf8`/`gbk`/`auto`）与未知主题（回退 `system`）；重载与保存共用 `apply_scrollback_limit_to_live_sessions`；UI 与 Rust 范围统一为字号 8–48、行距 1.0–2.2、回滚 100–200000、缩放 8–48。
  - **设置一致性**：重置/重载后调用 `syncDraftsFromConfig()` 同步字体、字号、行距、回滚与快捷键草稿；保存/重置仅在实际成功时提示；`runCommand("theme:…")` 校验主题 id 与保存结果；快捷键保存前校验未知动作、格式与归一化后冲突，空字符串停用绑定；新增配置支持引号参数（`splitArgs`）并校验编码（`normalizeEncodingInput`）。
  - **模态与粘贴安全**：关闭确认框以 `when: "always"` 绑定 Escape/Enter，主快捷键降级，`PaneView` 在模态打开时不向 Shell 写键；粘贴确认条显示目标 Shell 名称，切换标签/分屏/拆分/关闭目标时取消并丢弃待确认内容；重新打开搜索重新应用上次查询并刷新计数，切换标签关闭搜索并清理高亮。
  - **视觉与文案**：设置与关于页内容列宽窗口居中；标签栏多标签裁剪；关于页主按钮按可应用更新状态集合判断；状态栏元数据缺尺寸显示 `—`；文档修正导出扩展名（`.txt`）、FAQ 状态栏文案。
  - **测试与版本**：新增 Rust `sanitize_cleans_profiles_encodings_and_unknown_theme`，App 测试覆盖恢复跳过损坏标签与 id 不复用、模态 Escape/Enter、粘贴确认切标签取消、快捷键校验与辅助函数、重置后草稿同步；版本升至 `0.1.3`。
- **后果与约束**：不改变 App ID、`Nori.exe`、`CN=Nori`、NSH 0.12.0 Native 架构与 Ed25519 签名更新机制；`resetWorkspaceSequencesForTest` 仅由测试桥调用。

## ADR-025 — v0.1.4 视觉与交互设计系统、WCAG AA 对比度守卫、键盘可达性与中文优先文档策略

- **状态**：Accepted（2026-12-31）
- **背景**：基于真实运行、旧版真实 Direct2D 截图与逐项走查的视觉/交互评审发现：多套主题的 `textMuted`/`accent`/`accentText` 及危险按钮文字对比度低于 WCAG AA；工具栏 `>_` 含义不清、关闭按钮悬停反损对比度、状态栏 10px 过小、多个标签页同名；关于页按钮被拉成整行、诊断直接暴露原始 JSON；粘贴确认条 80% 过宽且以 `⏎` 控制符拼接预览；命令面板重开未重置选中项且键盘选择不滚动；搜索计数宽度抖动；设置页主题卡无选中标记且高度/网格失衡、开关仅裸 View 不可键盘操作、编码只能循环切换、默认 profile 仍有无效"设为默认"按钮；Pane 标题栏 28px 偏挤、退出占位卡顶部通栏；缺少可复用组件；仓库文档、Release Notes 模板与官网为英文优先，且 `docs/ARCHITECTURE.md` 模块表已过时。
- **决策**：
  - **设计系统原语**：新增 `src/ui.tsx`，提供 `Btn`（primary/secondary/ghost/danger/dangerGhost，基于 `nsh/base` 的 `<Button>` 获得 Enter/Space 激活与 role）、`IconBtn`（悬停语义色、危险悬停自动对比色）、`ToolButton`、`Badge`（neutral/accent/success/warning/danger）、`Kbd`、`ToggleSwitch`（role switch、selected、focus/hover）以及 `withAlpha`/`luminance`/`contrastRatio`/`contrastText`/`monoFont`。标题栏、标签、状态栏、空态/错误兜底、浮层、设置、关于、面板统一复用。
  - **对比度与主题**：调整 `themes/palettes.json` 中八套主题的 UI 色值（不改变终端 ANSI 16 色），并在 `ext/nori-native/src/palette.rs` 新增 `every_palette_ui_meets_wcag_aa_text_contrast` 单测，对每个调色板断言 16 组前景/背景配对（正文 ≥ 7:1、弱化文字与语义色 ≥ 4.5:1）。`contrastText()` 自动为强调/危险按钮选择白或近黑前景色；主题卡片标题统一按背景亮度选色，选中态使用 2px accent 边框与对比色对勾。
  - **窗口/标题栏/标签/状态栏**：工具栏动作改为「分屏 / 命令 / 搜索 / 设置 / 关于」中文动作名并保留分隔线；标签选中区与关闭按钮拆为兄弟 `<Button>`（`role="tab"` / 关闭按钮），家目录标签显示 Shell 配置名、非家目录显示目录叶名；状态栏 26px、11px 字号、竖线分隔，窄窗口家目录显示 `~`，传输通道/编码/更新徽标均可读。
  - **面板、浮层与设置**：Pane 标题栏 30px，`管道后备` 改为 17px 警告色小徽标；IME 预览条增加 accent 圆点与「IME 输入中」标签；退出占位卡改为全遮罩居中卡片（420px，主按钮「重启 Shell」+「关闭面板」）；命令面板高 56px 行、打开重置选中项、键盘选择 `scrollTo` 跟随、底部快捷键提示与结果计数、空态引导；搜索栏固定计数宽 46 防抖、按钮 26px 带悬停/按下/可访问名称；粘贴确认条宽 680px、显示总行数与目标 Shell、真实换行预览（Rust `paste_preview` 保留 `\n`、tab 转空格、去尾随空行、220 字符截断加 `…`）、`Esc` 取消；关闭确认框支持点击遮罩取消并自动对比色危险按钮；toast 按语义（info/success/warning/error）着色并加圆点前缀；设置页主题卡片 176×92 统一 5+4 网格、`ToggleSwitch` 替代裸 View、编码改为 utf8/gbk/auto 三段 `role="radio"` 分段控件、默认配置不再渲染无效按钮、按钮 `SmallButton` 统一复用 `Btn`；关于页按钮保持自然宽度、`transportInfoJson` 解析为中文传输通道/回退说明并用 Badge 标示状态、更新状态按语义着色。
  - **中文优先文档与发布模板**：根目录 `README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 均以中文为主版本；英文版本以 `README.en.md`、`STATUS.en.md`、`docs/ARCHITECTURE.en.md`、`docs/DECISIONS.en.md`、`CHANGELOG.en.md`、`CONTRIBUTING.en.md`、`SECURITY.en.md` 保留为用户可切换的次要版本，互相在开头给出切换入口；`README.zh-CN.md` 保留为指向 `README.md` 的短指针；`scripts/make-release-notes.mjs` 默认输出中文 Release Notes（下载表、SmartScreen/MSIX 证书说明、自更新说明、校验命令均为中文优先），并在 `<details>` 中附由 `CHANGELOG.en.md` 生成的英文摘要；官网首页与指南保持中文根路径 `/nori/`、英文 `/nori/en/`，首页 `LandingPage.vue` 统一主/次按钮变量与 WCAG AA 对比、补齐 `role="tablist"/"tab"/"tabpanel"` 与方向键切换、下载卡片补充带版本号文件与 `SHA256SUMS.txt`/`Nori.cer` 链接、移动端按钮撑满并遵循 `prefers-reduced-motion`，文档正文补充 `:focus-visible` 与长链接换行。
  - **版本与验证**：版本升至 `0.1.4`（`nsh.json`、`nsh.lock`、`Cargo.toml`/`Cargo.lock`、`website/package.json`/lock、`src/store.ts` 回退版本、`scripts/verify-local-packages.ps1` 默认版本、截图夹具与文档）；App 测试新增命令面板关闭清空查询与重开空白、配置编码分段切换断言；Rust 新增调色板对比度测试与粘贴预览断言；全部 11 张真实 Direct2D 截图由 `NativeShot.test.tsx` 重截并同步官网 6 张与 `og-image.png`；`nori-aurora` 默认深色下需要重截的页面全部重新生成。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID `io.github.tiramission.nori`、`Nori.exe`、`CN=Nori`、Ed25519 密钥与签名更新机制；不新增任何网络、遥测或权限；`Btn` 的 `accessibilityLabel` 承担语义命名（NSH 的 `tooltip` 只接受元素，不向原生控件透传字符串 tooltip）；已发布 `v0.1.0`~`v0.1.3` tag 与 Release 不改写、不删除。

## ADR-026 — v0.1.5 自绘菜单与窗口按钮、终端留白、关闭流程修复、更新 HTTPS 与自定义 GitHub 镜像

- **状态**：Accepted（2026-12-31）
- **背景**：v0.1.4 发布后用户实机反馈四项问题：① 标题栏 `+`/`▾` 与工具动作、右侧最小化/最大化/关闭按钮比例与图标风格不统一，Shell 下拉仍是 NSH 原生白底纯文本菜单，且点击关闭按钮不生效；② 终端内容紧贴面板边框，缺少呼吸留白；③ 关于页检查更新持续失败，主源与 Pages 镜像均报 `Unknown Scheme: cannot make HTTPS request because no TLS backend is configured`；④ 终端右键菜单同样是原生白底菜单，与整体深色设计语言不协调。根因：关闭按钮依赖 `currentWindow()` 全局引用与 `Window` 默认关闭路径，`acceptCloseConfirm()` 的 window 分支只关闭会话而未关窗；`ureq 2.12` 的 `native-tls` feature 仅提供适配器，必须显式设置 `AgentBuilder::tls_connector`；原生 `Menu.popup` 无法自绘；`PaneView` 的 Direct2D 画布从 `(0,0)` 绘制且未预留边距。
- **决策**：
  - **统一自绘菜单**：新增 `src/menu.ts`（`PopupMenuState` 三来源：profile/tab/terminal）与 `src/PopupMenu.tsx`（`PopupMenuHost` 顶层浮层）。所有菜单项采用 22px 图标块 + 文案 + 描述/默认徽标/等宽快捷键提示，支持危险动作着色、禁用态、hover/active/focusVisible、↑↓ 循环、Enter 执行、Esc/遮罩/右键关闭、按窗口边界 clamp；终端菜单复制项按 `Term.hasSelection` 禁用；标题栏 `+` 与 `▾` 合并为统一圆角按钮组（窄窗口自适应）；标签页右键与终端右键全部迁移到自绘菜单，移除 `nsh/desktop` 的 `Menu` 依赖。
  - **窗口按钮与关闭可靠性**：`TitleBar` 内以几何 `View` 自绘最小化/最大化（还原）/关闭三键，关闭按钮悬停使用危险色与自动对比前景；`Window` 设置 `closeOnPress={false}` 并由 `onClosePress` 统一调用 `requestWindowClose()`；`requestWindowClose()` 在存在运行中子进程时进入窗口级确认框，否则直接 `closeWindowCleanly()`（先释放会话再 `w.close()`），存在 `running && hasChild` 会话时确认框提示「退出 Nori 并终止运行中的任务？」，确认后终止全部会话并关窗，Esc 取消；`registerMainWindow` 保留 ref 回退，测试用 `installTestWindowCloseHook()` 拦截真实关窗。
  - **终端内边距**：`term-input` 增加左 12 / 右 4 / 上 10 / 下 8 px 内边距；`fitGrid` 以扣除内边距及 8px 滚动条后的区域计算 `cols`/`rows`；`posToCell`、`updateImePosition`、IME 预览条同步偏移，保证选区、鼠标上报、分屏与候选框锚点一致。
  - **更新 TLS 修复与镜像配置**：`http_agent()` 显式挂载 `ureq::native_tls::TlsConnector`（系统 SChannel）；`AppConfig` 新增 `updateMirrorUrl`（默认空、`sanitize()` 去首尾空白，保存时由 `validate_update_mirror_setting` 校验并拒绝非法地址）；`parse_update_mirror` 支持 `https://` 前缀（自动补 `/`）、含 `{url}` 的模板（原 URL 百分号编码）与完整 `latest.json` 清单地址；`build_manifest_urls` 顺序 `[主源, 自定义镜像, 官网镜像]` 去重，`build_asset_urls` 顺序 `[清单内 URL, 镜像改写 URL]`，逐源下载到 `.part` 并校验 SHA-256/大小，失败清理临时文件并尝试下一源；关于页新增镜像输入、保存、清空/恢复官方源按钮及签名校验说明，新增 `updateMirrorUrl` 测试断言与 `#[ignore]` 真实 HTTPS 测试 `live_https_fetch_uses_system_tls_backend`。Ed25519 清单签名与资产哈希验证语义保持不变。
  - **测试与版本**：版本升至 `0.1.5`；App 测试新增窗口关闭确认流、自绘 Shell/标签/终端菜单与镜像配置校验/持久化用例；截图夹具更新版本与自检计数（59 项 Rust 单测）；由 `NativeShot.test.tsx` 重新生成全部真实 Direct2D 截图并同步官网与 `og-image.png`；文档与官网指南更新。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID `io.github.tiramission.nori`、`Nori.exe`、`CN=Nori`、Ed25519 密钥与签名更新机制；未新增遥测或常驻网络请求，仅在用户已启用的更新流程中按顺序尝试用户配置的镜像；已发布 `v0.1.0`~`v0.1.4` 的 tag 与 Release 不改写、不删除。

## ADR-027 — v0.1.6 专用矢量图标库、原生分屏拖拽手柄、DirectWrite 本机字体选择器与官网对齐

- **状态**：Accepted（2026-12-31）
- **背景**：v0.1.5 发布后用户实机与官网走查提出六项反馈：① 多处仍用字符（`+`、`×`、方向符号、圆点等）充当图标；② 纯文本/字符图标过多；③ 分屏窗格分隔条无法拖动调整大小；④ 下拉菜单与右键菜单把菜单文字的首字/首字母做成方块提示图标（如「复」配「复制」）；⑤ 设置里字体只能手动填写字体栈，不能直接挑选本机已安装字体；⑥ 官网首页排版存在对齐问题（下载三卡主按钮呈阶梯错位，见用户附件截图）。根因定位：分屏手柄此前放在 `ResizablePanelGroup` 的 `renderHandle` 自定义子节点中，NSH 0.12.0 把 `renderHandle` 返回值挂在无交叉轴尺寸约束的 `componentRender` holder 内（居中放进 1px 指示线占位符），子节点 `width/height: 100%` 与 `flex:1` 解析为 **0×0**，在渲染树中不可见且 `nsh-testing` 的 `Geometry::Drawn` 命中解析直接排除零尺寸节点；字符图标受字体回退影响风格粗细不一且混入可访问文本；菜单首字块语义重复；字体配置只有裸文本输入；官网下载卡按钮未压底对齐、次级英文链接过长，且 `max-width:1024px` 断点把 3 张下载卡排成 2 列导致第 3 张落单。
- **决策**：
  - **专用图标库单一入口**： vendored 78 个官方 Lucide SVG（ISC 许可，`assets/icons/lucide/LICENSE`）到仓库内 `assets/icons/lucide/`，离线打包不依赖外部 CDN；`src/Icon.tsx` 导出静态映射 `ICON_SOURCES`（构建期打包为本地资源 URL，不用字符串拼接动态路径以保证打包可靠）与 `<Icon>` 组件——内部使用 `<Image>`、`fadeDuration={0}`、`style.tintColor` 着色、`pointerEvents: "none"`，尺寸固定且 `flexShrink: 0`；图标本身不产出 `<Text>`，按钮宿主继续提供 `accessibilityLabel`。`profileVisual` 把 Shell 配置映射为语义图标与主题色（PowerShell/WSL/cmd/Python 等），`commandIcon` 把命令面板动作 ID 映射为矢量图标；窗口最小化/最大化/还原/关闭也统一走 `Icon`（分别为 `minus` / `square` / `copy`（Lucide 双方框叠影图形，表示还原窗口）/ `x`），移除全部字符图标与 `profileInitial` 首字块。`AboutView` 的 `LICENSES` 补充 Lucide ISC 许可条目。
  - **使用 NSH 原生分屏手柄宿主而非自建拖拽层**：`SplitTreeView.tsx` 删除 `renderHandle`，改为 `ResizablePanelGroup` 原生属性 `handleAccessibilityLabel={`拖动调整分屏 ${branch.id}`}`、`handleClass` 与 `handleThumbClass`。NSH `resize_handle.rs` 的原生 `band` 本身具备宽抓取区域（宽于视觉线，便于点击）、`role(Splitter)`、`claim_touches`/`keep_touches`、行列缩放光标、方向键步进、双击恢复初始比例与无障碍名称，是真实接收鼠标拖拽的稳定宿主。测试选择器使用 `label:拖动调整分屏 <branchId>`（NSH selector 仅按 `" >> "` 分段，中文与空格同属精确标签匹配），每个分屏分支 `id` 唯一因此同组选择器唯一。`onResize` 写回 `clamp(0.15, 0.85)` 比例，两个 `ResizablePanel` 以 `size={ratio*1000}` / `(1-ratio)*1000`、`minSize={56}` 保持权重同步；拖拽不关闭也不重建任何 PTY 会话。
  - **DirectWrite 本机字体枚举 + 可搜索选择器**：`ext/nori-native/src/sys.rs` 新增 `installed_fonts()`（Windows 优先 `IDWriteFactory::GetSystemFontCollection` 遍历字体家族：本地化英文优先名称回退首个名称、`IsSymbolFont` 与符号字体黑名单过滤、竖排 `@` 前缀过滤、`IDWriteFont1::IsMonospacedFont` 与已知 CJK/传统等宽字体名合并判 `monospace`，按小写去重并按字母序排列；DirectWrite 不可用时才回退候选注册表探测），通过 `nshm` 导出 `installedFontsJson()`。TSX `FontPicker.tsx` 用 `signal` 管理展开/查询/`mono|all` 模式与刷新计数：空查询按 `mono` 过滤或 `all`（`all` 模式等宽优先排序），非空查询始终跨全部字体子串匹配（保证 `Microsoft YaHei` 这类非等宽中文界面字体在默认 `mono` 模式下也能被直接搜到）；选中后 `buildFontStack` 去重拼接首选字体 + `Consolas, Cascadia Mono, Microsoft YaHei, monospace` 并立即 `onChange`；手动字体栈保留在折叠面板中。`FontPicker` 列表限制单次最多渲染 64 行以控制 TSX 节点数。
  - **Tooltip 与 Toast 的事件模型**：NSH `tooltip` 属性类型为 `JSX.Element`（传字符串触发 `host_values.rs` 警告且不显示），因此 `ui.tsx` 导出 `tip(text, placement)` 返回带 `ui().elevated` 卡片样式的 `<Tooltip>`，供所有原生 `<Button>` 与封装按钮共用。`ToastBanner` 仅作状态展示，容器与卡片均设 `style.pointerEvents: "none"`，避免浮动提示在底部 3.2s 停留期间拦截设置控件点击（NSH `screen.rs` 命中测试显式跳过 `PointerEvents::None`）。
  - **官网栅格与页脚对齐**：下载卡底部 `.nori-dl-foot` 以 `margin-top: auto` 压底，主按钮统一 42px 高度与 `width: 100%`，次级链接行固定 `height: 20px`、`white-space: nowrap` 并左对齐（`flex-start`），链接文案保持短标签（完整文件名放 `title`）。`@media (max-width: 1024px)` 只把 6 项特性支柱与快捷键网格切为 2 列；下载卡在 >1024px 保持 3 列、≤1024px 直接 1 列，彻底消除「2+1」落单卡片。Hero 三个按钮 `.VPButton` 固定 `height: 46px`、`margin: 0`（清除 VitePress 默认错位外边距），≤640px 纵向满宽堆叠。
  - **测试与截图同步**：Rust 单测覆盖等宽名称判定、符号字体过滤与去重排序/字体栈回退（总 62 项通过）；App 测试第 2 用例升级为横向+纵向分隔条 `app.drag` 严格断言（ratio 增大、对应轴网格 `cols`/`rows` 增大、所有 `sessionId` 不变且 `running` 为真），新增第 13 用例断言窗口/面板/新建按钮无字符文本、菜单无首字重复、FontPicker 跨库搜索/空态清空/手填高级栈/磁盘持久化；`NativeShot.test.tsx` 新增第 6 测试输出浅色设置页展开的 `12-font-picker.png`，官网截图同步为 7 张并复用 `01-hero-dark.png` 作 `og-image.png`。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID `io.github.tiramission.nori`、`Nori.exe`、`CN=Nori`、Ed25519 密钥与签名更新机制；图标全部本地化打包、零网络请求、零新增权限；本机字体枚举只读取系统字体集合元数据，不改动系统字体或注册表。注意 NSH `<View>` 的 `pointerEvents` 应写在 `style` 内（顶层 JSX prop 不在 View 属性表内会报 `unsupported prop` 警告），`<Icon>` 与 `ToastBanner` 均遵循此约定；已发布 `v0.1.0`~`v0.1.5` tag 与 Release 不改写、不删除。

## ADR-028 — CI/Release/Pages 工作流提速与 Node 24 action 升级（并行 job、分层缓存与 dry-run 演练）

- **状态**：Accepted（2026-12-31）
- **背景**：v0.1.6 发布后用户反馈 GitHub Actions 构建太慢且存在告警。实测 v0.1.6 的 CI 单次运行约 772s（12.9 分钟）、Release 约 1348s（22.5 分钟），每个 check-run 各带 1 条 Node.js 20 弃用告警。根因：① `actions/checkout@v4`、`actions/cache@v4`、`actions/setup-node@v4`、`actions/configure-pages@v5`、`actions/upload-pages-artifact@v3`（间接引入 `actions/upload-artifact@v4`）、`actions/deploy-pages@v4` 仍运行在 Node.js 20，`actions/cache@v4` 还打印 `punycode`/`url.parse()` 运行时告警；② CI 先恢复 `C:\mt\ext\nori-native\target` 缓存、随后 `Remove-Item C:\mt` + `robocopy`（排除 `target`）把恢复结果直接删掉，`cargo test`/`clippy` 每次冷编译（188s）；③ 缓存键 `hashFiles('**/Cargo.lock')` 在每次版本号升级时都会失效并新存一份 ~550MB 缓存，且保存步骤 `if: always()` 无条件打包上传（60s）；④ `nsh check`/`nsh test` 使用的根 `target\{debug,describe}` 与 `nsh package` 的 `[profile.runner]`（fat LTO、codegen-units=1）产物 `target\runner` 从未被缓存，Release 每次冷编译 release runner 15m39s、`nsh check` 冷编译约 4 分钟；⑤ Rust 质量门与 NSH 套件串行跑在同一 job；⑥ Pages 用 `npm install` 且无 npm 缓存（虽然本身仅约 40s）。
- **决策**：
  - **全部 action 升级到 Node 24 运行时**：`actions/checkout@v7`、`actions/cache/restore@v6` / `actions/cache/save@v6`、`actions/setup-node@v7`、`actions/configure-pages@v6`、`actions/upload-pages-artifact@v5`（内部 `actions/upload-artifact@v7`）、`actions/deploy-pages@v5`，保持既有主版本标签风格与全部既有输入语义不变。
  - **CI 拆为并行三 job**：`windows-rust`（`rustup component add rustfmt clippy`、`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test`、严格 ConPTY `cargo test --lib conpty_ -- --test-threads=1`，不再安装 NSH）、`windows-nsh`（`install-nsh.ps1 -Version 0.12.0 -Commit 7b4d3a7`，`nsh check --format json` 断言 `ok/errors=0/warnings=0`、`nsh build`、`nsh test App.test.tsx --reporter default`）、`windows-release-runner`（`if: github.event_name != 'pull_request'`，在与 Release 相同的 `C:\mt` 目录执行 `nsh package --target windows --app-version <nsh.json> --build <nsh.json> --id io.github.tiramission.nori --icon assets\icon.svg -o C:\mt\dist\release-runner-warm` 预热 `target\runner`）。三个 job 都把 `robocopy` 到 `C:\mt` 挪到缓存恢复之前，修复缓存被清空的时序 bug。
  - **归一化依赖哈希 + 分层缓存**：每个 job 先以 PowerShell 计算 `ext/nori-native/Cargo.lock` 的归一化 SHA-256（正则把 `nori-native` 自身的 `version` 行替换为 `*`，取十六进制前 24 位），依赖集合不变则版本升级不换键。缓存分三族，producer 与 consumer 的 `path` 文本逐字一致（`actions/cache` 的 cache version 由 path 列表哈希决定）：`nori-rust-v1-<os>-<hash>`（Cargo registry/git + `C:\mt\ext\nori-native\target`）、`nori-nsh-v1-nsh0.12.0-<os>-<hash>`（registry/git + TypeScript 7.1.2 + `C:\mt\target\debug`、`C:\mt\target\describe`）、`nori-runner-v1-nsh0.12.0-<os>-<hash>`（registry/git + `C:\mt\target\runner`）；NSH 版本写入键前缀，未来升级 NSH 自动隔离。保存步骤加 `steps.cache.outputs.cache-hit != 'true'` 条件，精确命中时跳过重复保存。工作流级设置 `NSH_RUSTC_CACHE=0` 与 `CARGO_INCREMENTAL=0`，关闭增量目录以缩小缓存并保持各流程指纹一致。
  - **Release 复用默认分支缓存并支持 dry-run**：Release 先 `robocopy` 到 `C:\mt`，再用 `actions/cache/restore@v6` 分别恢复上述 `nori-nsh` 与 `nori-runner` 两族缓存（GitHub Actions 允许 tag 触发的运行读取默认分支缓存，key 与 path 与 main 上 CI 保存的一致时命中；此处只读不存，main CI 负责保存），随后安装 NSH、落盘签名密钥、执行 `nsh check`/`nsh build` 与 `build-windows.ps1`（三包、MSIX 签名、`latest.json(.sig)`、`SHA256SUMS.txt`、Release Notes）。新增 `concurrency: release`（不取消进行中任务）与 `workflow_dispatch` 布尔输入 `dry_run`：完整构建、签名并暂存产物，但跳过发布步骤与 Pages 派发，用于发布前验证流水线。
  - **Pages 提速**：`actions/setup-node@v7` 开启 `cache: npm`（`cache-dependency-path: website/package-lock.json`），安装改为 `npm ci --no-audit --no-fund --registry=https://registry.npmjs.org`（lockfile 的 `resolved` 全为官方 npm 源；CLI 参数覆盖 `website/.npmrc` 里的 npmmirror 配置）。
  - **验证**：用 `actionlint` 校验三个工作流 0 错误；在 PR 与 `main` 上分别实测冷/热缓存 CI，核对零告警与各 job 耗时；`workflow_dispatch dry_run=true` 验证 Release 缓存恢复与全流程构建签名且不产生/修改 Release；合并后验证 Pages 构建部署与官网 `latest.json(.sig)` 镜像；确认旧前缀缓存清理后仓库缓存总量可控。
- **后果与约束**：不改变任何构建产物内容、版本号、App ID、`Nori.exe`、`CN=Nori`、Ed25519 密钥与签名机制，不改写已发布 tag/Release 与页面路由；缓存只含公开依赖与编译中间产物，不含任何密钥，Release 的签名临时文件仍在 `always()` 步骤清理；`windows-release-runner` 在 `main` 的首次运行需冷编译一次 release runner，其后均增量；旧前缀（`ci-nsh-cargo-*`、`release-nsh-cargo-*`）缓存将在新缓存生效后通过 API 清理，避免触达 GitHub 仓库 10GB 缓存上限。
- **补充修订（2027-01-01）——PR 触发分类与缓存归属**：用户反馈 PR 触发的工作流不合理：文档 PR（如 PR #22）也跑完整约 11 分钟的 Windows Rust/NSH 构建，PR 上还出现被跳过的 `windows-release-runner` 检查，且该 job 随每次 `main` push 运行、PR 上保存缓存又因 scope 无法被 `main`/tag 复用。现 `ci.yml`：① 触发限定为 `push main`、`pull_request`（`branches: [main]`，含 `opened/synchronize/reopened/ready_for_review`）与 `workflow_dispatch`，并加按 PR 号/ref 分组的 `concurrency` 取消旧运行；② 新增 Ubuntu `changes` job，按 diff 将改动分类为 docs（`website/*`、`docs/*`、`*.md`、`LICENSE`、Issue/PR 模板、`scripts/check-links.mjs`）与 code（其余，含 `.github/workflows/*`）；仅 docs 改动时跳过两个 Windows job，只跑 `docs` job（`npm ci` + VitePress 构建 + `check-links.mjs`，仅 PR、非 draft）；draft PR 跳过重型 job，标记 ready 后重新触发；`workflow_dispatch` 强制运行全部；③ 仅 `main` push（非 PR）在缓存未精确命中时保存缓存，PR 只恢复不保存；④ 重命名后的必需检查上下文 `windows-rust (...)` 与 `windows-nsh (...)` 保持不变，分支保护无需修改，skipped 的 job 对必需检查计为通过；⑤ 将 `windows-release-runner` 从 `ci.yml` 拆到独立 `.github/workflows/release-cache.yml`，仅在 `main` 上 `Cargo.toml`/`Cargo.lock`/`nsh.json`/`scripts/install-nsh.ps1`/发布相关 workflow 变更或手动触发时运行，缓存 key 与 path 保持与 Release 恢复端一致，tag 触发的 Release 仍可命中 `main` 缓存。


## ADR-029 — v0.1.7 浮层菜单悬停高亮、终端方向键投递与官网首屏自绘 Hero

- **状态**：Accepted（2026-12-31）
- **背景**：v0.1.6 发布后用户反馈三件事：① 自绘下拉/右键菜单鼠标悬浮在选项上时背景高亮不能及时变化；② 终端接收不到方向键等按键事件；③ 官网标题区（Hero）风格不好看，需要一并优化布局与内容。根因：① NSH 的 `hoverStyle` 会在 hover 状态覆盖内联 `style`，`PopupMenu` 行项同时写死透明 `hoverStyle` 与响应式内联 `backgroundColor`，指针进入新行时 `focusIndex` 已切走，导致新旧两行都没有高亮，移出鼠标后才显示；② `KeyEvent.key` 为 DOM 拼写（`ArrowUp` 等），`PaneView` 的 `SPECIAL_KEYS` 只认 `up` 等短别名，`encode_key` 虽已支持对应序列但 TSX 侧提前丢弃；③ 官网首页同时渲染 VitePress 默认 `hero`（渐变大字、居中 logo、3 个按钮）与 `features` 卡片，下方又接 `LandingPage.vue` 的 6 个支柱，内容重复且视觉风格割裂。
- **决策**：
  - **菜单高亮单一数据源**：`PopupMenu` 抽出 `highlightBg()`（危险项用 `withAlpha(danger, 0.13)`，普通项用 `withAlpha(accent, 0.11)`），`hoverStyle.backgroundColor` 与内联 `style.backgroundColor` 均取自 `hovered() ? highlightBg() : "transparent"`，由框架在响应式更新时重新应用 `hoverStyle`；`onMouseEnter` 只更新 `focusIndex`。诊断验证：悬停立即亮、旧行熄灭；键盘 ↓ 在指针停留时只保留键盘目标项高亮；Esc 正常关闭。
  - **按键分发补全 DOM 拼写**：`SPECIAL_KEYS` 加入 `arrowup`/`arrowdown`/`arrowleft`/`arrowright`，保留旧别名；不改变以 `Key`/`Digit` 开头的字母数字映射与其他功能键。回归测试通过临时 node 探针 profile 读取 raw stdin 十六进制输出，断言四个方向、Shift+Up、Ctrl+Up、Home、PageUp 各自产生非空且互不相同的转义序列。
  - **官网 Hero 自绘与去重**：删除 `index.md`/`en/index.md` 的 `hero:` 与 `features:` frontmatter，由 `LandingPage.vue` 的 `.nori-hero` 提供唯一首屏：品牌徽标、双行渐变标题、说明、三个等宽高按钮（安装版 / 便携 zip / 文档，内联 SVG 图标）、四条事实、右侧带实机截图与图注的卡片；页面顺序为 Hero → 下载三卡 → 截图 → 设计支柱 → 快捷键 → CTA。`.VPHome > .vp-doc.container` 改为全宽零内边距，各区块自行 `max-width: 1152px` 居中，不再使用 `calc(50% - 50vw)` 负边距，真实滚动条下无横向溢出。
  - **响应式断点**：`≥1240px` 两栏（1.05fr / 0.95fr，gap 44px）；`≤1239px` 单列居中（避免 1024/960 宽度下三个按钮折行与「零遥测」孤行）；`≤640px` 移动端标题 32px、按钮纵向满宽、截图内边距收紧；`prefers-reduced-motion` 关闭按钮位移与箭头动画。
  - **测试与截图同步**：`App.test.tsx` 新增 2 个回归用例（总数 15）；`NativeShot.test.tsx` 重新生成 12 张真实 Direct2D 截图（`0.1.7`，自检 `62 项 Rust 单元测试 · 15 项 Native 端到端测试`），官网 7 张截图与 `og-image.png` 逐一同步并比对 SHA-256；版本号同步 `nsh.json`/`nsh.lock`/`Cargo.toml`/`website/package.json` 等。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID `io.github.tiramission.nori`、`Nori.exe`、`CN=Nori`、Ed25519 密钥与签名更新机制；菜单修复仅影响样式与交互、不改变菜单项动作与键盘语义；按键修复不放宽任何快捷键冲突判定；官网首屏不新增第三方脚本或远程字体，全部图片与图标本地打包；已发布 `v0.1.0`~`v0.1.6` 的 tag 与 Release 不改写、不删除。

## ADR-030 — v0.1.8 终端鼠标拖拽选区修复、MSIX 进程内自更新与物理配置路径

- **状态**：Accepted（2026-12-31）
- **背景**：v0.1.7 发布后用户反馈三项实机问题：① 终端里鼠标拖拽无法完整选中文本（只能拖出极短片段）；② MSIX 渠道自更新一直停在「更新中」，应用未实际更新也未重启；③ MSIX 安装下设置 → 数据目录「编辑 config.json」提示打开的文件不存在。根因定位：① 真实 NSH Windows 宿主上，鼠标拖拽会同时派发 mouse 类型 touch 事件（`locationX/Y` 相对命中子 canvas，比终端输入视图局部坐标少左/上内边距）与 `onMouseMove(pressedButton="left")`，且拖拽超过 press slop 后 NSH 会先触发 `onPressUp`；原 `onPressUp` 无条件 `Term.selectionEnd()`，Rust `selection_end` 清空 `sel_anchor`，之后的 `selectionUpdate` 因锚点为空全部无效，选区因此冻结；② 原 MSIX 更新分支启动隐藏 PowerShell 子进程执行 `Add-AppxPackage` 后直接返回，子进程继承当前包身份被部署栈以「包正在使用」拒绝，主进程不等待也不读取结果，更新状态永久停留在 `applying`；③ MSIX 桌面桥对 `%APPDATA%\Nori`、`%LOCALAPPDATA%\Nori` 的写入被虚拟化重定向到 `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`，外部 `notepad.exe` 没有虚拟化视图，拿逻辑路径自然找不到文件。
- **决策**：
  - **选区状态机与坐标统一**：`src/PaneView.tsx` 新增 `dragMoved`、`touchDragging`、`pageOrigin`（`innerRef.measure()` 在初始化定时器与 `onLayout` 刷新）与 `touchToLocal()`（touch 事件用 `pageX - pageOrigin.x` 换算，回退 `locationX/Y`）；`finishSelection()` 仅在 `draggingSelect` 时调用 `Term.selectionEnd` 并清零标志。`onPressUp` 只在 `draggingSelect && !dragMoved`（未移动的普通点击）时收尾；`handleMouseUp`、`handleTouchEnd`/`onTouchCancel` 负责真实释放；`handleMouseMove` 在 `draggingSelect && pressedButton !== "left"` 时收尾（松开在视图外后再次进入）；`handleTouchMove` 在 `pointerType === "mouse"` 且正在拖选、非 mouse reporting 时置 `dragMoved = true` 并 `selectionUpdate`。双击/Shift 扩展会重置拖拽状态。`testBridge.ts` 增加 `selection`（返回 `selectionText`/`hasSelection`/`cellMetricsJson`）与 `clearSelection` 测试动作。
  - **MSIX 自更新改为进程内部署**：新增 `apply_msix_package_update()`（`#[cfg(windows)]`）：校验文件非空并规范化路径 → `path_to_file_uri()` 生成正确百分号编码的 `file:///` URI（纯函数，含单测）→ 当前线程 `CoInitializeEx(MTA)` → `RegisterApplicationRestart(null, 0)`（失败仅告警）→ `PackageManager::new()` + `AddPackageOptions::SetForceTargetAppShutdown(true)` / `SetForceAppShutdown(true)` / `SetRetainFilesOnFailure(false)` → `AddPackageByUriAsync(&uri, &opts).join()` → 读取 `DeploymentResult::ErrorText` 与 `ExtendedErrorCode`，负 HRESULT 或非空错误文本均返回中文错误。`run_download_and_apply` 的 MSIX 分支先置 `applying`（progress 100），部署后 `sleep 700ms` + `run_registered_exit_cleanup()` + `exit(0)`；失败由 `apply_update_async` 线程 `set_error` 写入 `error` 状态，关于页显示「更新失败：…」。删除 `build_msix_script`；`ext/nori-native/Cargo.toml` 为 `windows` 增加 `Foundation`、`Management_Deployment`、`Win32_System_Com`、`Win32_System_Recovery` 并添加 `windows-future = "0.3"`（`IAsyncOperationWithProgress::join`）。
  - **MSIX 物理路径显式化**：`sys.rs` 新增 `package_family_name()`（`GetCurrentPackageFamilyName` 两次调用，非包环境返回 `None`）；`paths.rs` 新增 `resolve_with_msix(exe_dir, appdata, localappdata, portable_flag_exists, pfn)`，原 `resolve()` 委托 pfn=None 保持全部既有测试与调用语义。非便携且 `pfn` 存在时：`data_dir = localappdata\Packages\<pfn>\LocalCache\Roaming\Nori`，`logs_dir`/`cache_dir = ...\LocalCache\Local\Nori\{logs,cache}`，`mode` 仍为 `Standard`。`detect_for_exe()` 传入 `sys::package_family_name().as_deref()`；便携标志仍优先。此物理路径正是 Windows 虚拟化原本的落盘位置，老用户配置无缝沿用，设置页显示真实路径，记事本、更新缓存与程序写入完全一致。
  - **关于页文案**：`applying` 改为「正在安装更新，应用将自动重启…」；`error` 前缀改为「更新失败：」。
  - **测试与截图**：Rust 新增 2 项单测（MSIX 物理路径映射与便携优先、`file:///` URI 编码）共 64 项通过；`App.test.tsx` 新增拖拽跨行选区回归（共 16 项）；`NativeShot.test.tsx` 重新生成 12 张 `0.1.8` 真实 Direct2D 截图（自检 `64 项 Rust 单元测试 · 16 项 Native 端到端测试`），官网同步 7 张截图与 `og-image.png`；`tests/fixtures/shot-hero.ps1`、`shot-narrow.ps1` 版本与计数同步。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID `io.github.tiramission.nori`、`Nori.exe`、`CN=Nori`、Ed25519 密钥/签名更新机制与 `UpdatePlan::MsixPackageUpdate` 不覆盖沙箱 exe 的契约；未新增遥测或常驻网络请求；本机按约束不执行 `Add-AppxPackage`、不导入证书，MSIX 安装与自更新链路由 Windows 官方部署 API 契约、Rust 单测与三包结构验证覆盖，真实包安装路径仍受本机不自签名导入/无管理员权限限制而无法本机实测；已发布 `v0.1.0`~`v0.1.7` 的 tag 与 Release 不改写、不删除。
## ADR-031 — v0.1.9 窗口背景材质（Solid / Mica / Mica Alt）与 NSH 透明度能力事实修正

- **状态**：Accepted（2026-12-31）
- **背景**：用户就设置页「窗口不透明度固定 100%」的说明提出核查：NSH 0.12.0 是否真的没有窗口透明度能力。核查 `nsh-core` 0.12.0 `WindowAttributes`、`nsh-platform-windows` 0.12.0 `app.rs` / `shell.rs` / `app_window.rs` 后确认：NSH 没有整窗数值 alpha 属性或运行时 setter（`WS_EX_LAYERED` 仅内部用于 click-through overlay 且 alpha 固定 255），原 ADR-013 中「无公开分层窗口 alpha 接口」成立；但 NSH 公开支持 `transparent: true` 透明合成窗口、`backdrop: none|window|sidebar|popover|hud` 系统背景材质（Windows 11 build 22621+ DWM `DWMWA_SYSTEMBACKDROP_TYPE` Mica / Mica Alt / Acrylic，可运行时切换）、视图级 `.windows_backdrop(...)`、ARGB 半透明色与子树 `opacity`。原文档暗示「NSH 完全没有透明度能力」不准确，设置页也只放了一条静态说明而没有可用能力。
- **决策**：
  - **配置**：`AppConfig` 新增 `windowBackdrop`（`"solid"` 默认 / `"mica"` / `"mica-alt"`），`sanitize()` 把大小写/下划线变体归一化、非法值回退 `solid`；旧 `windowOpacity` 字段保留以兼容旧 `config.json`（serde 默认 1.0，无运行时语义）。TS `AppConfig` / `ConfigState` 增加对应类型与 `backdropSupported`。
  - **系统能力检测**：Rust `sys::windows_build_number()`（读取 `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\CurrentBuildNumber`）与 `sys::window_backdrop_supported()`（>= 22621），`load_config_state_json()` 输出 `backdropSupported`；Windows 10 等旧系统上设置页禁用 Mica / Mica Alt 并显示回退说明。
  - **窗口驱动**：`store.ts` 导出 `windowBackdropChoice`、`backdropSupported`、`materialActive`、`windowBackdropAttr`；`App.tsx` 的 `<Window backdrop={windowBackdropAttr()}>` 将 `mica → "window"`、`mica-alt → "sidebar"`、`solid → "none"` 交给 NSH 原生属性。仅当 `materialActive()` 时窗口根容器与 `SettingsView`/`AboutView` 根背景切为透明，`ui.tsx` 的 `materialColor(hex, alpha)` 仅在材质激活时给颜色追加 alpha（实色模式输出与原来逐字节一致）。
  - **材质层次与可读性**：标题栏/状态栏 0.78 alpha、窗格标题 0.72–0.78 alpha、活动标签 0.58 alpha、悬停标签 0.55 alpha；工作区背景与窗格容器透明以在窗格间隙显示材质，v0.1.9 时终端原生画布、输入卡片、设置卡片、弹窗、菜单与命令面板保持实色，保证终端文字/表单对比度不受壁纸影响（v0.1.11 起终端正文也透出系统材质并采用两阶段切换防闪烁，见 ADR-033；设置卡片、弹窗、菜单与命令面板仍保持实色）。
  - **设置 UI**：设置 → 外观与字体在「配色主题」之后新增「窗口背景材质」卡片：实色 / Mica / Mica Alt 三张等宽 radio 卡片，每张含迷你可视预览（实色为纯色窗格，Mica/Mica Alt 为主题强调色/成功/警示色渐变叠加半透明窗格）、选中勾选圆标、禁用态与说明；点击即时 `savePatch({ windowBackdrop })` 并 toast 提示；移除系统页旧的静态「窗口不透明度」卡片。
  - **测试与截图**：Rust 新增配置与系统阈值 2 项单测（66 passed / 1 ignored）；`App.test.tsx` 新增窗口背景材质持久化与 UI 回归（17 passed）；`NativeShot.test.tsx` 重新生成 12 张 `0.1.9` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`。README/STATUS/ARCHITECTURE/CHANGELOG/官网特性/FAQ/配置指南中英文同步修正。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID `io.github.tiramission.nori`、`Nori.exe`、`CN=Nori`、Ed25519 密钥与签名更新机制；材质只在 Windows 11 build 22621+ 生效，旧系统回退实色；不引入整窗半透明文字（避免终端文字随壁纸降低对比度），也不使用未公开的 `WS_EX_LAYERED` hack；已发布 `v0.1.0`~`v0.1.8` 的 tag 与 Release 不改写、不删除。

## ADR-032 — v0.1.11 MSIX 自更新 `file:///` URI 的 Windows verbatim 路径修复

- **状态**：Accepted（2026-12-31）
- **背景**：0.1.9 发布后，MSIX 用户在应用内更新到 0.1.9 时关于页报错：`更新失败：MSIX 更新包地址无效: file:///%3F/C:/Users/.../Packages/io.github.tiramission.nori_.../LocalCache/Local/Nori/cache/updates/v0.1.9/Nori-0.1.9-windows-x86_64.msix 不是有效的绝对 URI。（HRESULT 0x80070057）`。下载、Ed25519 与 SHA-256 校验均已通过，失败发生在 `Uri::CreateUri`。根因是 `apply_msix_package_update()` 使用 `fs::canonicalize()`；Rust 在 Windows 上返回 `\\?\C:\...` 形式的 verbatim 扩展长度路径，旧 `path_to_file_uri()` 将反斜杠替换为 `/` 后得到 `//?/C:/...`，再按 UNC 规则把 `?` 视作 host 并百分号编码，输出 `file://%3F/C:/...`。现有单测只覆盖普通盘符与 UNC 路径，没有覆盖 `\\?\` 前缀与真实 `canonicalize()` 结果。
- **决策**：
  - `path_to_file_uri()` 在编码前规范化 verbatim 前缀：`\\?\C:\...` → `file:///C:/...`（保留盘符大小写、支持混合斜杠）；`\\?\UNC\server\share\...` → `file://server/share/...`（`UNC/` 大小写不敏感）。之后沿用原有百分号编码保留空格、`#`、非 ASCII 的合法性，不引入外部 crate、不改变 `apply_msix_package_update()` 的部署 API 调用。
  - **测试**：`msix_file_uri_encodes_local_paths` 扩充 `\\?\` 盘符、`\\?\UNC\`、小写盘符与空格/`#` 用例；新增 `canonicalized_windows_path_produces_valid_file_uri`，在 Windows 临时目录写入 `update #1.msix` 并真实调用 `fs::canonicalize()` 后断言 `path_to_file_uri` 以 `file:///` 开头、不含 `%3F` 且以 `/update%20%231.msix` 结尾。Rust 单测升至 67 项通过（1 项既有 ignored）；`App.test.tsx` 保持 17 项；自更新 E2E 覆盖 `0.1.9 → 0.1.11`。
  - **文档与升级**：CHANGELOG/README/STATUS/ARCHITECTURE/官网安装与路线图指南如实记录缺陷与修复；由于缺陷存在于 0.1.9 自身的更新器内，无法从 0.1.9 应用内自更新到 0.1.11，需手动安装一次 0.1.11（setup 或 MSIX），此后应用内自更新恢复。`v0.1.9` 的 tag 与 Release 保持原样，不重打、不覆盖。
- **后果与约束**：不改变 NSH 0.12.0 Native 架构、App ID、`Nori.exe`、`CN=Nori`、Ed25519 密钥/签名与 MSIX 进程内部署契约；继续遵守不导入证书、不在本机执行 `Add-AppxPackage` 的约束，因此 MSIX 真实安装→自更新→重启仍由 Windows 部署 API 契约、真实 `canonicalize()` 单测、三包结构与清单签名校验覆盖，未在本机实机点击验证；已发布 `v0.1.0`~`v0.1.9` 的 tag 与 Release 不改写、不删除。

## ADR-033 — v0.1.11 窗口材质全局化至终端正文与切换防闪烁

- **状态**：Accepted（2026-12-31）
- **背景**：v0.1.9 的窗口材质只覆盖标题栏、标签栏、状态栏、窗格标题与设置/关于页背景，终端正文画布仍是实色；用户认为材质应是全局性质的，终端正文也应透出材质。此外用户从 Mica / Mica Alt 切回「实色」时观察到背景闪烁。根因是 `materialActive()` 与 `windowBackdropAttr` 由同一个 computed 同步翻转：NSH 的合成窗口在 backdrop 被移除的同一帧把窗口清为不透明底色，而新的实色表面尚未完成重绘，于是闪出一帧未着色/黑底；进入材质时同理可能先显示透明表面再挂上 backdrop。
- **决策**：
  - **终端正文透明化**：`ext/nori-native/src/surface.rs` 的 `TerminalSurfaceProps` 新增 `transparent_background: Prop<bool>`（默认 false）；为 true 时跳过整幅画布的默认背景实色填充，仅保留非默认单元格底色、选区、光标与文字绘制。`src/PaneView.tsx` 将 `materialActive()` 传给 `transparentBackground`，并把 `term-input` 宿主背景在材质激活时切为透明；窗格容器、工作区、根容器与设置/关于页仍透明，使 Mica / Mica Alt 从标题栏一直透出到终端正文。设置卡片、菜单、命令面板与弹窗继续保持实色；实色模式下不进入跳过填充的分支，渲染与旧版一致。
  - **两阶段切换避免闪烁**：`src/store.ts` 把 `materialActive` 与 `windowBackdropAttr` 从纯 computed 改为受控 signal，`applyConfigState()` 调用 `syncWindowBackdrop()` 按目标材质分阶段更新：进入材质时先把 `<Window backdrop>` 设为 `window` / `sidebar`，待宿主完成绘制后（60ms 定时器）再把表面切为透明；切回实色时先把 `materialActive` 置 false 重绘不透明表面，60ms 后再把 backdrop 移除为 `none`；Mica ↔ Mica Alt 仅切换 backdrop 类型；快速连续切换会取消上一轮定时器并按当前目标重新编排，初始加载直接使用落盘配置不做过渡。
  - **测试与截图**：Rust 单测保持 67 项（`TerminalSurface` 新增布尔 prop 不改变现有用例）；`App.test.tsx` 保持 17 项并覆盖材质持久化与切换；`NativeShot.test.tsx` 重新生成 12 张带 `0.1.11` 的 Direct2D 截图；文档同步材质全局化、卡片/菜单/弹窗实色边界与防闪烁切换说明。
- **后果与约束**：终端文字直接叠在系统材质上，可读性依赖 Windows 11 Mica 主题明暗与调色板配色；不支持系统材质的旧系统仍回退为实色实心背景；不改变 config schema、App ID、签名更新机制；已发布 `v0.1.0`~`v0.1.9` 的 tag 与 Release 不改写、不删除。

## ADR-034 — v0.1.11 关闭主窗口后退出 Nori 进程

- **状态**：Accepted（2026-12-31）
- **背景**：用户实机反馈 Nori 关闭主窗口后进程未结束，多次打开/关闭后任务管理器中 Nori 进程越来越多。本机复现：启动便携版 `Nori.exe` 并等待主窗口稳定后发送 `WM_CLOSE`，窗口消失但 10 秒后进程仍存活（约 48 个线程、无主窗口）。应用日志给出直接原因：`js: the application (its main window, menu, tray, global shortcuts, quitting and restarting) is not granted: add "application": true to capabilities in nsh.json`。主窗口的 `WindowRef.close()` 是 application 级桌面命令，`nsh.json` 的 `capabilities` 未授予 `application` 时，`requestWindowClose()` → `w.close()` 被核心访问检查拒绝，`<Window>` 根节点从未被移除，窗口只是隐藏；同时 NSH JS 应用核心默认 `quitMode` 为 `explicit`，即使窗口移除，无窗口时核心事件循环也不自动退出。此前 `App.test.tsx` 用 `installTestWindowCloseHook()` 拦截真实关窗，掩盖了这两个问题。
- **决策**：
  - 在 `nsh.json` 的 `capabilities` 中声明 `"application": true`，授予主窗口与退出相关的 application 级命令权限，使 `Window.close()` 真正移除 `<Window>` 根节点，而不是被访问检查拒绝后静默留下隐藏窗口。
  - 在 `nsh.json` 顶层显式声明 `"application": { "quitMode": "lastWindowClosed" }`，由 NSH 核心在最后一个窗口关闭时发出 `DesktopCommand::Quit`，结束消息循环与进程；主窗口的标题栏关闭按钮、系统 `WM_CLOSE`、错误兜底页的关闭都走同一“最后窗口关闭”路径。
  - 保持 `store.requestWindowClose()` → `closeWindowCleanly()` 的顺序：先 `Term.closeAllSessions()` 释放 ConPTY/管道子进程，再 `w.close()`；`closeOnPress={false}` 与前台子进程确认框不变。
  - 验证：重新构建打包 0.1.11 后，用 `Start-Process` 启动便携版 `Nori.exe`，等待主窗口句柄，发送 `WM_CLOSE`，断言进程在 5 秒内退出、无残留 `Nori` 进程与窗口；`verify-local-packages.ps1` 新增 `portable-close-main-window-exits-process` 检查，自动启动解压后的便携版、等待主窗口、发送 `WM_CLOSE` 并断言 5 秒内退出，防止关窗退出语义回归。
- **后果与约束**：关闭唯一主窗口即终止整个 Nori 进程，不再需要任务管理器手动结束，也不影响“运行中前台子进程需确认”的交互；当前 Nori 没有托盘/多窗口常驻需求，未来若加入托盘常驻需重新评估 `quitMode`。由于 0.1.10 尚未发布（Release 工作流在发布前已取消，未创建 Release），本次清理未发布的 `v0.1.10` 标签并把 MSIX URI 修复、材质全局化、防闪烁切换与关窗退出统一并入 `v0.1.11`；已发布 `v0.1.0`~`v0.1.9` 的 tag 与 Release 不改写、不删除。

## ADR-035 — v0.2.0 P0 终端兼容性与交互增强

- **状态**：Accepted（2027-01-01）
- **背景**：v0.2.0 计划通过 GitHub Issue 推进，首批 P0（#3–#8）聚焦现代终端程序广泛依赖的协议与交互：shell 集成语义提示符（OSC 133）、可点击超链接（OSC 8）、焦点上报（DEC 1004）与同步输出（DEC 2026）、框线/块元素矢量绘制、自动编码切换稳定性，以及全屏与 Windows 11 Snap Layouts。v0.1.x 在 `docs/` 中已指导用户配置 OSC 133，但终端引擎此前未解析这些序列。
- **决策**：
  - **OSC 133（#3）**：`grid.rs` 为回滚与主屏行增加 `PromptMark`（A/B/C/D 标志、`exit` 退出码、`aid`），解析支持 `key=value` 与裸退出码，非法参数忽略；备用屏不写入标记；回滚裁剪与 resize/重排保留逻辑行首尾标记。引擎输出 `lastExitCode`/`synchronizedOutput` 到 `metaJson`，新增 `Term.promptsJson` 与 `Term.jumpPrompt`；默认快捷键 `Ctrl+Shift+Up` / `Ctrl+Shift+Down`（`previousPrompt` / `nextPrompt`，可在设置中改键），命令面板提供“跳转到上一个/下一个提示符”，状态栏显示最近退出码。
  - **OSC 8（#4）**：`grid.rs` 链接表按 URL 去重并 GC 未引用项，单元格保存 link id；`engine::snapshot` 按行合并可见超链接区间（`RenderFrame.links`）避免逐单元格跨桥；悬停时画布显示下划线/高亮并自绘完整 URL 提示，`Ctrl+单击` 弹出统一风格确认框，用户确认后才调用新桥 `Term.openExternalUrl`。`links.rs` 仅允许 `http`/`https`/`mailto`，拒绝控制字符、`file:`、`javascript:`、`ms-*:`、`data:`、UNC/盘符路径与畸形地址；非 Ctrl 点击仍交给 TUI 鼠标上报。
  - **DEC 1004 + DEC 2026（#5）**：`keys::encode_focus_report` 生成 `ESC[I`/`ESC[O`；`Term.setSessionFocus` 仅在会话启用 1004 且焦点实际变化时写入 PTY，窗口焦点、视图模式、弹窗与命令面板共同决定有效焦点。同步输出期间 `redraw_signature` 返回上一次已呈现签名以合并帧，超时 150ms 或 `CSI ? 2026 l` 后释放并标脏强制最终重绘；离开备用屏/重置时清理状态。
  - **框线/块元素（#6）**：新增纯 Rust `boxdraw.rs`，把 U+2500–U+259F 的框线、双线、圆角弧线、虚线、对角线、块元素、阴影与象限块转换为单元格内矩形图元；`surface.rs` 跳过字体文字绘制并直接以矢量几何绘制，光标块覆盖时重绘几何，不依赖字体是否包含这些字形。
  - **Auto 编码（#7）**：`encoding.rs` 的 Auto 模式在 512 字节滑窗上分别对 UTF-8 与 GBK 评分（有效字节率、字符质量、控制字符惩罚），带滞回阈值避免中文输出下抖动；跨块边界保持前缀字节，非法字节替换为 U+FFFD。
  - **全屏与 Snap Layouts（#8）**：`WindowButton` 改为携带 `desktop={{ windowControl: "minimize" | "maximize" | "close" }}` 的 NSH 平台窗口控件，由平台执行命中测试与动作，Win11 悬停最大化按钮可弹出 Snap Layouts；不再手写 `minimize()/setMode()` 避免双触发。全屏模式隐藏标题栏与状态栏并沉浸式展示终端，Esc（无弹窗/面板时，会占用终端 Esc，此为该模式下的约定退出键）与右上角“退出全屏”浮动按钮均可退出，Alt+Enter 快捷键保持一致。
  - **OSC 52 策略（#9）**：`AppConfig.clipboardWrite`（`allow` 默认保持兼容 / `deny`）经 sanitize 归一化；拒绝时引擎忽略 OSC 52 写入请求，设置 → 行为新增“允许 OSC 52 写入剪贴板”开关并持久化。
  - **验证与限制**：Rust 新增/扩展 `boxdraw`、`vt`、`grid`、`links`、`keys`、`encoding`、`config`、`engine` 单元测试（`cargo test --lib` 86 passed / 1 ignored，`clippy -D warnings` 通过）；`nsh check`/`nsh build` 通过。Win11 Snap Layouts 悬停弹层属于系统交互，headless 环境无法模拟真机鼠标悬停，需在 Windows 11 真机按“悬停最大化按钮 → 出现 Snap Layouts → 选择布局”步骤手工验收；其余布局与按钮行为已由构建与类型检查覆盖。
- **后果与约束**：不引入外部依赖或字体补丁，保持 NSH 0.12.0 Native 架构与既有更新/签名机制；全屏 Esc 退出为有意取舍并已写入文档；OSC 8 外链默认不自动打开，必须用户确认；已发布 tag/Release 不改写。

## ADR-036 — GitHub Actions 流水线拆分、公开 action 与精确缓存复用

- **状态**：Accepted（2027-01-01）
- **背景**：Issue #25 复盘了 2027-01-01 的实测耗时：PR #24 的 CI 约 8m00s（`windows-nsh` 7m44s，其中 `nsh test` 4m43s、`nsh check` 96s、缓存恢复 66s）；合并后的 `main` push 的 `windows-nsh` 约 9m49s（`nsh test` 6m08s）；`release-cache.yml` 约 11m38s，其中 `nsh package --target windows` 的 release runner 仍编译 8m05s；v0.1.11 Release 约 8m52s，其中 release runner 仍编译 4m06s。根因：① 缓存 key 只用归一化 `Cargo.lock` 哈希，精确命中时 `actions/cache/save` 被跳过，源码变化后新编译的产物永远不写回；同时全新 checkout 的源文件 mtime 晚于恢复的缓存产物，Cargo 判定第一方 crate 需要重编译，`nori-native`、headless runner 与 fat-LTO 的 release runner 每次重建（约 1m35s / 2m34s / 4–8m）；② `C:\mt\.nsh`（TypeScript 增量 `tsconfig.tsbuildinfo`、生成的原生类型与 describe 缓存）既被 robocopy 排除又不在缓存路径，`nsh check` 每个 job 都要冷做 TypeScript 检查（约 1m45s）；③ `windows-nsh` 串行跑 `nsh check` 与 `nsh test`；④ `changes` 使用自写 bash 分类，4 个 workflow 重复自写 Cargo 哈希脚本；⑤ `release-cache.yml` 触发路径不含 `ext/nori-native/**`，也不含 `nsh.json`/`nsh.lock`，key 不包含源内容，预热与实际 tag 提交可能不匹配。
- **决策**：
  - **分类改用公开 action**：`ci.yml` 的 `changes` job 用 `dorny/paths-filter@v4`（Node 24，`predicate-quantifier: some-with-excludes`）输出 `docs` 与 `code`；`docs` 覆盖 `website/**`、`docs/**`、根 `*.md`、`LICENSE`、Issue/PR 模板、`scripts/check-links.mjs`，`code` 用 `**` 排除这些路径；`workflow_dispatch` 由独立步骤强制两项为 `true`。必需检查名 `windows-rust (...)` 与 `windows-nsh (...)` 保持不变；纯文档 PR 仍只跑 `docs` job，draft PR 仍跳过重型 job；PR 只恢复缓存不保存。
  - **缓存 key 与 mtime 修正**：删除 4 份 PowerShell 归一化哈希，改用 `actions/cache` 内置 `hashFiles` 表达式——Rust 缓存 key `nori-rust-v2-<os>-hashFiles('ext/nori-native/**')`；NSH 与 runner 缓存 key `*-v3-nsh0.12.0-<os>-hashFiles('ext/nori-native/**','nsh.json','nsh.lock')`（保留 v2/v1 回退），producer/consumer 的 path 列表逐字一致。所有运行（冷建、精确命中、回退缓存）都调用本地组合 action `.github/actions/normalize-source-mtimes` 将全部受跟踪源文件 mtime 统一为 2000-01-01：既让 Cargo 复用已编译产物，也让 NSH `.nsh/describe-stat-cache.json` 按 mtime 记录的统计与恢复文件匹配（实测仅归一化 `ext/nori-native` 会使 `.nsh` 统计失效，`nsh check` 仍冷跑约 90s；统一归一化后本地二次 `nsh check` 从 74s 降至 <1s）。内容变化时 Cargo/NSH 按内容哈希判定失效，回退缓存同样安全。NSH 缓存路径加入 `C:\mt\.nsh`，恢复 TypeScript 增量与 describe 缓存。
  - **拆分 NSH 检查与测试**：`windows-nsh` 拆为两个并行 job：`windows-nsh-check`（`nsh check --format json` 断言零 error/warning + `nsh build`，缓存 `target\describe`）与 `windows-nsh-test`（`nsh test App.test.tsx --reporter default`，缓存 `target\debug`），各自带有独立前缀 `nori-nsh-check-v3` / `nori-nsh-test-v3`，避免一个 job 恢复/保存另一个任务的旧产物；保留名为 `windows-nsh (nsh check, nsh build, nsh test on real ConPTY)` 的门禁 job（`needs` 两个子 job，失败即失败）以维持原有必需检查上下文。`windows-rust` 仍为单 job 并采用 `dtolnay/rust-toolchain@stable` 安装 `rustfmt`/`clippy`；Release 仍为单 job 以保持签名、打包、发布原子性。
  - **Release 缓存与预热对齐**：`release-cache.yml` 触发路径增加 `ext/nori-native/**`、`nsh.json`、`nsh.lock`，runner 缓存升级为 `nori-runner-v3-nsh0.12.0-<os>-hashFiles(...)`（保留 v2/v1 回退），与 `release.yml` 恢复端一致；Release 恢复 NSH check 缓存（registry/git/TypeScript/`.nsh`/`target\describe`）与 runner 缓存后无条件归一化源 mtime。`release-cache.yml` 只在 `main` 上保存缓存，tag 触发时需先等该提交的 `main` CI 与 Release runner cache 预热完成再推 tag（已写入贡献指南）。
  - **保留的必要自写步骤**：短路径 `C:\mt` 的 robocopy、固定版本 NSH 安装校验脚本、统一源文件 mtime 归一化的本地组合 action、Windows 打包/签名/清单脚本仍保留，因为 GitHub 公开 action 无等价能力；其余尽量使用官方或流行 action（`actions/checkout@v7`、`actions/cache@v6`、`actions/setup-node@v7`、`actions/configure-pages@v6`、`actions/upload-pages-artifact@v5`、`actions/deploy-pages@v5`、`dorny/paths-filter@v4`、`dtolnay/rust-toolchain@stable`）。
- **后果与约束**：不改变产物内容、版本号、App ID、签名/更新密钥与已发布 tag/Release；缓存 v3 首次在 `main` 上需冷建一次，之后同源码的 PR/`main`/tag 可精确复用（版本号变更会改变 `hashFiles` 并生成新缓存，旧缓存由 GitHub 10GB 上限自动淘汰）；分支保护的必需状态名不变，新增 `windows-nsh-check`/`windows-nsh-test` 仅作为可见子状态；`windows-nsh` 门禁在 `changes` 失败时也会失败而不是静默跳过。

## ADR-037 — v0.2.1 多窗口工作区、标签拖拽/模板与真实 MSIX 更新 E2E

- **状态**：Accepted（2027-01-01）
- **背景**：v0.2.0 的 `store.ts` 仍是单窗口全局 signal，session v1 只保存一个窗口的 tabs；标签栏不支持拖拽排序/拖出；工作区模板缺失；MSIX 自更新只有单测与三包结构校验，缺少“真实安装旧包 → 应用内更新 → 自动重启”的自动化验证。
- **决策**：
  - **per-window 工作区与 session v2（#10）**：`src/store.ts` 以 `{ id, activeTabKey, tabs }` 表示每个窗口的 `Workspace`，用 `withWindow`/`boundSignal` 把窗口级状态绑定到当前或指定窗口，全局配置/主题/字体/会话注册表保持共享；`resolveWorkspaceId`、`openWindow`、`newWindow`、`closeWorkspaceWindow`、`requestWindowClose`、`requestCloseThisWindow`、窗口 ref/工厂注册、窗口配额 `maxWindows`（默认 8，范围 2–12）等统一管理多窗口生命周期。session 读写升级为 `{ version: 2, windows: [...] }`，仍兼容并自动迁移 v1（含无 `version` 裸对象）；保存保持原子写入，损坏/畸形标签容错跳过。`restoreWorkspaceFromSaved` 先恢复主窗口，再通过 `restoreSecondaryWindows()` 延迟恢复次级窗口。关闭单个窗口只清理该窗口的会话（`Term.closeSession`），不触碰其他窗口；最后一个普通窗口关闭时沿用 `lastWindowClosed` 退出语义；隐藏的 Quake 窗口不计入普通工作区列表也不占配额（见 ADR-038）。应用进入 MSIX `applying` 状态时关闭窗口直接清理并退出，避免更新部署与窗口关闭互相等待。`nsh.json` 的 `capabilities.windows` 声明 `{ kinds: ["normal", "panel"], max: 12 }`。
  - **标签拖拽排序、拖出与配额（#11）**：`TabPill` 改用 NSH 原生拖拽协议（`dragValue={{kind:"tab",key}}`、`canDrop`、`onDragOver` 计算 before/after 插入侧、`onDragLeave`、`onDrop`），标题栏渲染 `tab-drop-indicator` 插入指示线；`reorderTabAt(from, target, side)` 去重并保持活动标签，命令面板新增 `move-tab-left` / `move-tab-right` 作为键盘等价操作。右键菜单与命令面板提供“在新窗口打开”“新建窗口”；`moveTabToNewWindow` 按来源工作区查找标签，移动时复用同一会话 id 与运行中的 PTY/滚动缓冲，不重启 Shell；若 `Window.open` 失败（如达到配额）则回滚被移走的标签并持久化状态，给出中文提示。`SplitTreeView` 重写为 null-safe 渲染，防止标签移出窗口时旧分屏树/窗格回调读取空节点导致整窗崩溃。
  - **命名工作区模板（#12）**：`AppConfig` 新增 `workspaceTemplates`（最多 32 个模板；每个模板最多 16 个标签、每标签 1–16 个窗格；方向归一为 `column`/`row`），Rust `config.rs` 做去重、长度/数量上限与字段清洗，损坏 JSON 回退并备份；缺失字段和非法条目安全丢弃。设置 → 窗口与工作区支持保存当前工作区为模板、重命名、删除与启动；命令面板列出模板项；启动时复用会话创建路径，Profile 不存在回退默认 Profile 并给出非阻断提示；若当前存在前台子进程先弹统一确认框（`kind: "template"`），不保存回滚文本。
  - **真实 MSIX 自更新 E2E（#13）**：`ext/nori-native/src/updater.rs` 将 `IAsyncOperationWithProgress` 部署等待改为 150ms 有界轮询（`NORI_UPDATE_APPLY_TIMEOUT_MS` 默认 120000ms，钳制 5000–600000ms），超时/失败明确写入中文错误，不再无限停在“更新中”。新增文件式 E2E 钩子 `e2e-update.json`（位于应用数据目录，环境变量优先），可指定 manifest/mirror/sig URL、自动应用、marker 与错误报告路径；marker 写入 version/msix/pid。`scripts/test-msix-update-e2e.ps1` 生成临时 `CN=Nori` 测试证书（BasicConstraints CA=true、KeyUsage DigitalSignature|KeyCertSign|CrlSign、EKU CodeSigning），导入 `LocalMachine\TrustedPeople`（Windows App Installer 只检查计算机证书存储；脚本要求管理员权限并在结束时移除；签名证书为终端实体证书，不写入任何 Root 存储），构建并签名 0.2.101 / 0.2.102 两个 MSIX fixture，启动 127.0.0.1 HTTP 服务提供 Ed25519 签名的 `latest.json`，用 `Add-AppxPackage` 安装旧包并以 `shell:AppsFolder` 启动，验证应用内更新到新包、marker 版本与 pid 变化、自动重启且无错误报告；再用“签名正确但内容不是 MSIX”的负例验证错误回显且旧包/进程仍在。`.github/workflows/msix-update-e2e.yml` 仅在 tag `v*` 与手动触发时运行（不增加 PR 反馈时间），复用 `nori-runner-v3` 缓存并上传结果 JSON/错误/marker 作为构建产物。
  - **测试**：Rust 单测增至 **89 passed / 1 ignored**（新增配置模板清洗/上限/往返/损坏容错与 IME DPI 锚点测试），`cargo fmt --check`、`clippy --all-targets -- -D warnings`、`nsh check` 通过；`WorkspaceFeatures.test.tsx` **3 passed**（标签重排/隔离/配额/模板、Quake 布局与状态、分屏 IME 锚点）；`DesktopFeatures.test.tsx`（真实 Windows target）覆盖原生次级窗口、标签跨工作区移动与 v2 多窗口恢复；`App.test.tsx` 保持 **17 passed**；`testBridge.ts` 增加 `restoreSavedWorkspace` / `restoreSecondary` / 多窗口与模板动作供真实目标测试使用。
- **后果与约束**：session v2 只存布局、cwd 与配置引用，不存回滚文本；`.nsh`、App ID、签名/更新机制不变；工作区模板字段与既有 `config.json` 兼容；真实 MSIX E2E 需要打包签名与当前用户信任临时证书的权限，普通 PR 不运行，已知限制与手工回退清单记录于脚本注释与本文档。
- **更新（v0.2.3）**：用户判断 MSIX Update E2E 工作流没有存在必要，已删除 `scripts/test-msix-update-e2e.ps1` 与 `.github/workflows/msix-update-e2e.yml`；`updater.rs` 的有界轮询、超时中文报错和部署后的显式重启修复保留。

## ADR-038 — v0.2.2 IME 候选框锚点修正与 Quake 下拉终端

- **状态**：Accepted（2027-01-01）
- **背景**：v0.2.1 的 0.2.x 路线图中，IME 在中高分屏、多分屏与多窗口下的候选框锚点缺少针对性自动化验证；同时路线图规划默认关闭的 Quake 风格下拉热键窗口。Windows 托管 runner 无法可靠安装并驱动微软拼音/TSF 输入法，因此 IME 自动化需要走“原生钩子脚本化测试 + 手工验收清单”，而 Quake 需要在真实 Windows target 上验证窗口句柄与 `GlobalShortcut`。
- **决策**：
  - **IME 锚点（#14）**：`PaneView.updateImePosition` 用焦点终端宿主 `innerRef.measure().pagePosition` 加上终端内边距（左 12 / 上 10 px）与光标单元格尺寸计算锚点，仅在当前标签页焦点窗格更新，避免多分屏互相覆盖；焦点变化、光标行列变化、字体族/字号/行高变化、全屏与 `onLayout` 布局变化都会重新测量。Rust `sys::set_ime_cursor_pos` 优先按 `GetForegroundWindow()` 匹配当前进程 PID 的顶层窗口（多窗口不再误用第一个可见窗口），通过 `GetDpiForWindow` + `scale_ime_rect` 把逻辑点换算为物理像素后调用 `ImmSetCompositionWindow` / `ImmSetCandidateWindow`；非法/负值/过小单元格安全钳制。`imePositionsJson` 返回 `found/hwnd/himcOk/anchor` 等诊断字段，取代旧 RECT 输出；新增单测 `ime_anchor_scales_logical_points_by_window_dpi`、`WorkspaceFeatures.test.tsx` 分屏焦点切换锚点断言与 `App.test.tsx` 组合预览回归，详细支持边界与手工清单见 `docs/IME.md`。
  - **Quake 下拉终端（#15）**：`AppConfig` 新增 `quakeEnabled`（默认 `false`）、`quakeHotkey`（默认 `Ctrl+\``）、`quakeHeightPercent`（默认 45，钳制 25–90）、`quakeFullWidth`（默认 true）、`quakeHideOnBlur`（默认 true），Rust `sanitize()` 校验并归一化。`store.ts` 的 `ensureQuakeWindow` 通过 `Window.open` 以 `kind: "panel"`、隐藏标题栏、无边框、不可缩放/移动、不显示任务栏、非 `activate` 默认位置创建独立 Quake 窗口（工作区 id `"quake"`），其尺寸按当前聚焦窗口所在显示器（或主显示器）`visibleBounds` 计算：满宽贴顶或 70% 宽居中、高度按比例；不进入普通工作区列表也不占用 `maxWindows` 配额。`syncQuakeShortcut` 调用 NSH `GlobalShortcut.register/unregister`，状态扩展为 `off | registering | registered | failed | unsupported` 并带中文详情，注册加 2.5s 超时避免 headless/未支持环境悬挂；失败/超时自动 unregister。`showQuakeWindow`/`hideQuakeWindow`/`toggleQuakeWindow` 切换显隐并聚焦；`Esc`、可选失焦自动隐藏与再次触发热键收起。设置 → 窗口与工作区提供开关、热键、高度、铺满宽度、失焦隐藏、注册状态徽标与测试按钮；因 NSH 0.12.0 无 `globalShortcut` capability 字段，权限由 `application: true` 覆盖并通过 `nsh check`。
  - **验证与诚实边界**：`WorkspaceFeatures.test.tsx` 覆盖 Quake 目标 bounds 随配置/显示器变化与快捷键状态机（registered / failed 显式失败）；`DesktopFeatures.test.tsx` 真实 Windows target 用例 strict 断言 Quake 面板 `status === "registered"`（`Ctrl+Alt+Q`）、无边框面板贴顶且宽高匹配、显示/隐藏/切换、普通工作区列表不含 Quake、关闭 Quake 窗口正常清理（该用例在真实 Windows host 上通过，时间约 3.7s）。真实微软拼音的 `WM_IME_COMPOSITION`、候选框视觉位置，以及 Quake 多显示器/真实键盘冲突与失焦隐藏的桌面体验无法在本机无人值守环境中代替人工点击，保留在 `docs/IME.md` 与发布说明的手工验收清单中，不声称已自动验证。
- **后果与约束**：IME 支持边界保持“组合预览由应用浮层绘制、候选框位置交给系统输入法”；Quake 默认关闭，不改变普通用户默认启动行为与 `lastWindowClosed` 退出语义；NSH 0.12.0 不提供全局热键 capability 校验字段，相关调用由 `application` 权限覆盖。

## ADR-039 — v0.2.3 Sixel/Kitty 与连字条件项 spike 结论

- **状态**：Accepted（2027-01-01）
- **背景**：v0.2.3 只包含两个条件调研（#16 Sixel/Kitty 图形协议、#17 连字与固定网格），要求给出可复核证据与明确通过/不通过结论；不通过项后移 0.3.x，不在 0.2.x 交付半成品。
- **决策**：
  - **Sixel / Kitty 图形（#16，结论：需上游 NSH 支持，后移 0.3.x）**：审查 NSH 0.12.0 源码确认 `Painter::draw_image/draw_image_part` 只接受 URI 字符串，`CanvasImage { uri }` 无像素缓冲或纹理句柄；Windows 平台实现通过异步 `load_images -> image::load_bitmap -> ID2D1DeviceContext::DrawBitmap` 缓存位图，没有同步 RGBA 上传或可失效纹理接口，`Painter::render` 仅能离屏导出 PNG（且 headless 不支持）。同时 `vt.rs` 对 DCS/APC 载荷仅跳到 ST 丢弃，网格没有图像占位模型。若用“每帧编码 PNG → data URI/文件 → 异步解码”模拟，交互/动画延迟、内存上限、滚动裁剪与 DPI 同步都不可接受。完整证据、影响评估与 0.3.x 前置条件（同步纹理/位图上传 API 或可复用纹理句柄 + 同帧合成）见 `docs/spike/16-sixel-kitty-painter-texture.md`。
  - **连字与网格对齐（#17，结论：0.2.x 不启用，后移 0.3.x）**：用 `scripts/spike/ligature-probe.tsx` 在 NSH 0.12.0 真实 Canvas 上实测 Consolas / Cascadia Code / Cascadia Mono（及回退字体）14px 的 `measureText`：单格 7.7px，`==` 15.4、`===` 23.1、`->` 15.4、`==>` 23.1、`!=` 15.4、`&&` 15.4、`:::` 23.1，所有样本 `width / (单格 × 字符数)` 均为 **1.0000**；同时 NSH Canvas 字体 API 没有 `font-feature-settings` / `liga` / `calt` 开关，`surface.rs` 以固定 `start * cell_w` 定位 run，光标/选区/搜索/IME 也全部基于格坐标。强行按连字簇重排会破坏这些映射，且拆 run 会使同一文本随颜色/高亮漂移。详细数据表、备选方案与 0.3.x 前置条件见 `docs/spike/17-ligatures-grid-alignment.md`。
  - **不交付半成品**：本版本仅交付调研文档、测量脚本与 ADR，不修改 VT 解析器/终端绘制路径，也不新增看似可用实则受限的实验开关。
- **后果与约束**：两个方向都后移到 0.3.x，待上游 NSH 暴露所需能力后再评估；0.2.x 用户不会遇到“不完整图形/连字”导致的错位或崩溃风险。

## ADR-040 — v0.2.4 Quake 生命周期、全局材质、托盘单实例与更新说明 Markdown

- **状态**：Accepted（2027-01-01）
- **背景**：v0.2.4 集中修复用户反馈的六个问题（#36–#40，另 #41 已随 v0.2.3 关闭）：设置页收起 Quake 无效、Quake 内 `exit` 无法关闭面板、Mica 材质未在运行时全局生效（尤其终端正文）、重复启动导致 Quake 热键注册失败、关于页更新说明未渲染 Markdown。
- **决策**：
  - **Quake 收起（#36）**：`toggleQuakeWindow()` 只按可见性切换，不再要求 `st.focused`；只要面板可见就隐藏，即使焦点已在主窗口或其他窗口，避免设置页测试按钮点击后无法收起。
  - **Quake 退出即关闭（#37）**：`refreshMetas()` 在刷新元数据后检查 Quake 工作区，若至少有一个 leaf 且全部 `exists === false` 且非运行态，则调用 `closeQuakeAfterExit()`：关闭面板、移除 `windowRefs["quake"]` 与 `workspaces["quake"]` 并逐个 `Term.closeSession`；下次呼出时重新创建工作区与 Shell。
  - **Mica 全局材质（#38）**：运行时切材质时除更新响应式 signal 外，通过 `applyNativeBackdrop` / `setWindowBackdropAttr` 对 `windowRefs` 内的主窗口、Quake 与全部次级窗口显式调用 `WindowRef.set({ backdrop })`，并在 `registerWindowRef` 时为新建窗口补上当前材质；`TerminalSurface` 的 canvas 绘制闭包直接订阅 `transparentBackground`，材质在实色与透明间切换时重绘，跳过/恢复不透明底色填充；保留 60ms 两阶段过渡避免切回实色时闪烁。
  - **托盘与单实例（#39）**：`nsh.json` 启用 `singleInstance`；应用层监听 `Application.on("reopen" / "secondInstance")` 聚焦主窗口；新增 `src/tray.ts` 注册托盘图标与 Lucide 图标菜单（显示主窗口、隐藏主窗口、新建窗口、设置、分隔线、退出 Nori）。遵循用户此前“关闭主窗口要结束进程”的要求，不采用关闭即隐藏到托盘；托盘菜单「隐藏主窗口」仅隐藏窗口，因此 Quake 热键继续可用；「退出 Nori」清理托盘、Quake 与所有会话窗口后调用 `Application.quit()`。
  - **更新说明 Markdown（#40）**：关于页使用 NSH `TextView` 的 `markdown` 渲染 Release Notes（关闭 math/html，限定样式、可选中、滚动区最大高度 180），不再以纯文本/逐行文本显示。
  - **移除 MSIX Update E2E（#41）**：已在 v0.2.3 删除工作流与脚本并关闭 issue，本版本不再新增相关 CI。
- **后果与约束**：主窗口仍由 `lastWindowClosed` 语义管理，关闭主窗口即退出进程；托盘隐藏属于显式用户操作；Quake 退出检测依赖既有 1s 元数据刷新周期，最多约 1s 后自动关闭面板；真实 Mica 视觉与托盘点击仍需在 Windows 11 桌面手工确认，自动化测试覆盖了状态切换、Quake 收起/exit 关闭、单实例与更新说明渲染边界。

## ADR-041 — v0.2.5 自绘框线字符的中心线规范与圆角修复

- **状态**：Accepted（2027-01-01）
- **背景**：Nori 对 Unicode 框线字符（U+2500–257F）与块元素（U+2580–259F）采用自绘矢量图元而非字体字形，避免字体覆盖/fallback/DPI 导致断线；但 `boxdraw::arc_prims()` 将圆角 `╭ ╮ ╯ ╰` 的线臂放在单元格边缘，与按单元格中心线绘制的直线、直角不一致，导致 Rich 默认圆角面板和表格边框出现缺口（#44）。
- **决策**：
  - 保留自绘框线路线，不改为字体字形渲染；所有框线图元统一使用单元格中心线坐标系 `cx = w/2`、`cy = h/2`。
  - 重写 `arc_prims()`：圆角半径 `r = min(min(w,h)*0.35, min(cx,cy) - t/2)`，圆弧圆心按四个方向取 `(cx ± r, cy ± r)`；横/竖线臂分别沿 `cy` / `cx` 从弧线切点延伸到单元格边缘。
  - 圆弧用步长不超过 `0.35 * t` 的密集采样图元并保持相邻图元重叠，线宽 `s = t.max(1.0)`，确保低字号下无断点。
  - 新增 `rounded_corners_align_with_cell_centerlines` 单元测试，断言四个圆角的线臂位于中心线并抵达对应边缘、弧线与两臂重叠、相邻弧线采样无间隙；既有全字符越界/有效图元测试继续覆盖所有 U+2500–259F。
- **后果与约束**：不改变非圆角框线与块元素的行为；自绘方案在任意字体和 DPI 下表现一致，后续新增框线几何必须遵循同一中心线规范并在单测中校验衔接而非只校验边界。

## ADR-042 — v0.2.6 Quake 收起竞态、面板标题栏、托盘 PNG、视图级背景模糊与关闭到托盘

- **状态**：Accepted（2027-01-01）
- **背景**：v0.2.6 修复用户反馈的五个桌面问题（#46–#50）：设置页收起 Quake 无效、Quake 右上角透出主窗口关闭按钮、Windows 托盘图标变黑块、Quake 终端区域没有系统背景模糊、关闭主窗口直接结束进程。
- **决策**：
  - **Quake 收起竞态（#46）**：`hideQuakeWindow(reason)` 在 `reason: "blur"` 时记录 `quakeAutoHiddenAt`；设置页按钮改调 `toggleQuakeFromSettings()`：可见则隐藏；不可见且距上次失焦自动隐藏在 1.2s 内则视为本次点击的本意是收起（单次消费时间戳并保持隐藏）；否则呼出。`showQuakeWindow()` 与 `closeQuakeAfterExit()` 清空时间戳。
  - **Quake 面板标题栏不透明（#47）**：`PaneView` 中 `resolveWorkspaceId() === "quake"` 时标题栏使用不透明 `U().surfaceAlt`，其余窗口继续使用 `materialColor(...)` 半透明标题栏。原因：Quake 为半透明无边框面板并叠在主窗口上方，78% 标题栏会透出下层主窗口被悬停的红色关闭按钮与白色 X，形成错位重影。
  - **托盘图标改用 PNG（#48）**：NSH 0.12.0 Windows 托盘将 SVG 视为 `template` 图标并以任务栏文字颜色整体着色，导致彩色应用 SVG 变成纯黑圆角方块；新增 `assets/tray.png`（128×128、透明圆角、由应用图标高精度缩放导出），`src/tray.ts` 以 `import trayPng from "../assets/tray.png"` 传入。菜单项仍保留 Lucide SVG。
  - **Quake 视图级系统背景模糊（#49）**：窗口级 `backdrop: "window"` 的 DWM Mica 对 `kind: "panel"` + `frame: "none"` 的 Quake 不生效（半透明处只会透出未模糊的下层窗口）。材质激活时给 Quake 的 `app-root` 视图设置 `windows={{ backdrop: { material: "blur" } }}`（NSH `WindowsBackdrop` → `CompositionBackdropBrush` + `DWMWA_USE_HOSTBACKDROPBRUSH`，Win11 22000+），配合 `TerminalSurface` 的 `transparentBackground` 让终端正文显示真实背景模糊；主窗口与次级普通窗口仍使用窗口级 Mica / Mica Alt。此决策细化了 ADR-031/ADR-040 的材质实现，不改变用户的 `windowBackdrop` 配置值。
  - **关闭主窗口隐藏到托盘（#50）**：`nsh.json` 的 `application.quitMode` 由 `lastWindowClosed` 改为 `explicit`，并在 `App.tsx` 启动时调用 `Application.setQuitMode("explicit")` 双保险。`requestWindowClose("main")` 在非更新应用状态直接调用 `hideMainWindowToTray()`，不再弹退出确认、不关闭会话/次级窗口/Quake；托盘单击、`reopen`、`secondInstance` 仍通过 `focusMainWindow()` 显示并聚焦主窗口。`quitNori()` 与更新 `applying` 路径继续调用 `closeWindowCleanly("main")`，清理全部会话与窗口后显式 `Application.quit()`。此决策取代 ADR-034/ADR-040 中“关闭主窗口即退出进程”的旧约束。
- **后果与约束**：关闭主窗口不再退出进程，Nori 会驻留托盘并保持终端任务与 Quake 全局热键运行，用户需通过托盘「退出 Nori」显式退出；主窗口与次级普通窗口材质保持 Mica / Mica Alt 语义，Quake 面板使用 Acrylic 风格的系统背景模糊；托盘彩色 PNG 图标与真实桌面模糊效果仍需 Windows 11 实机视觉确认，自动化测试覆盖 Quake 收起竞态、主窗口隐藏/显式退出状态机与既有回归。

## ADR-043 — v0.2.7 Quake 始终创建合成表面与终端背景遮罩

- **状态**：Accepted（2027-01-01）
- **背景**：在真实 Windows 11（build 26300）上逐像素验证发现两点：① NSH 0.12.0 `app_window::open()` 只在创建窗口时决定一次 WUC 合成开关（`composed = compose_normal || see_through`），`panel` 类窗口不参与 `compose_normal`，若 Quake 在 `windowBackdrop=solid` 时创建，`see_through=false`，之后在设置里切到 Mica / Mica Alt 只更新 DWM 属性而不会重建合成表面，视图级 `windows.backdrop.material: "blur"` 也因没有合成表面而永久失效（实测终端区保持不透明 `#FFFFFF`）；② 材质激活时终端正文完全透出壁纸，背景杂乱时可读性明显下降，用户要求"材质与终端背景色同时配置"。
- **决策**：
  - **Quake 创建时始终请求透明合成**：`ensureQuakeWindow()` 的 `Window.open(...)` 始终传 `transparent: true`，使 `see_through=true`、窗口在创建时就建立 DWM/WUC 合成表面；实色模式由根视图不透明 `ui().bg` 覆盖，材质模式再由响应式 `windows={{ backdrop: { material: "blur" } }}` 与主题遮罩叠加。这修复了"实色状态下打开过 Quake，之后开启材质永远无效"的根因，不依赖 NSH 运行时重建合成。主窗口与次级普通窗口保持原有窗口级 Mica / Mica Alt 路径不变。
  - **终端背景遮罩（`materialOverlayOpacity`）**：Rust `AppConfig` 新增 `material_overlay_opacity: f32`（默认 `0.5`，`sanitize()` 钳制到 `0.0..=1.0`，非有限值回退默认），经 `config.json` 的 camelCase 字段 `materialOverlayOpacity` 持久化；TS 侧 `materialOverlayOpacity` computed 同步做 0–1 钳制。材质激活时 `PaneView` 的终端正文容器（`term-input-*`，主窗口与 Quake 共用）使用 `#RRGGBBAA` 叠加当前主题 `terminal.background`（`withAlpha(C().background, opacity)`），`TerminalSurface` 保持透明画布绘制非默认背景格/选区/光标/文字；`0%` 完全透明保持纯材质，`100%` 终端正文等同实色终端背景，标题栏/状态栏/设置页等其余材质表面不受影响。
  - **设置页选项与文案**：设置 → 外观与字体 → 窗口背景材质新增「终端背景遮罩」快捷选项（`0% 纯材质 / 25% / 50% / 75% / 100% 实色`，实色或系统不支持材质时禁用并提示）；Mica 描述改为"桌面壁纸云母材质 · 着色更轻"，Mica Alt 改为"标签页层次云母材质 · 着色更强"，副标题注明 Quake 面板使用系统背景模糊。
  - **测试桥与单测**：`testBridge` 的 `materialState` 增加 `overlayOpacity` 与 `terminalBg`；`App.test.tsx` 窗口材质用例覆盖 `materialOverlayOpacity` 默认值、0%/100%/50% 持久化与 `term-input` 背景 `#rrggbbaa` 归一化断言；Rust `config.rs` 增加默认值、camelCase 序列化与边界钳制单测。
- **后果与约束**：终端正文默认可读性提升（50% 主题背景遮罩），用户仍可在 0%–100% 间调整；遮罩只影响终端正文容器，设置页卡片、菜单、弹窗仍为实色。NSH 0.12.0 的窗口级合成只在创建时建立属于上游行为，后续若 NSH 支持运行时重建合成，可再评估移除 Quake 的 `transparent: true`；`transparent` 面板在实色模式下的边框/阴影表现依赖 NSH 对无边框透明窗口的现有处理，需在真实 Windows 11 实机逐像素验证。

## ADR-044 — v0.3.0 主题热加载、工作区侧栏、快照导出增强与 SSH Phase 1

- **状态**：Accepted（2027-01-02）
- **背景**：v0.3.x 规划了四项用户需求：#55 主题热加载（不改代码即可新增/调整主题）、#56 工作区侧栏（在标签、分屏与远程主机之间快速导航）、#57 回滚快照导出增强（明确导出结果）、#58 SSH 远程管理。SSH 方案评估了自研 `russh`/`libssh2` 与系统 OpenSSH 两条路线：自研需要重做认证（密钥/agent/密码/2FA）、known_hosts、ProxyJump、ssh_config、PTY 请求与终端 resize 链路，核心 PTY 层改造成本高且认证/安全责任重；随包捆绑 `ssh.exe` 又增加更新与分发负担。Windows 10 1809+ 自带可按需启用的 OpenSSH 客户端，因此 Phase 1 选择系统 OpenSSH。
- **决策**：
  - **动态主题注册表（`palette.rs`）**：`bundled()` 保留 8 款内置主题，`reload()` 扫描 `themes/*.json`（`themes_dir() = runtime_themes_dir()`，位于配置目录同级；便携版随 `data\` 隔离），支持单对象或数组、`#RRGGBB` 大写归一、`appearance: light|dark`。`id` 规则为小写字母数字 `-_`、≤64 字符，禁止覆盖内置主题或重复；损坏文件不阻断其他主题，转成 `ThemeDiagnostic {file, level, message}`；自定义主题按 WCAG 对比度给出低对比警告。`ThemeState` 暴露 `dir/builtinIds/themes/diagnostics` 与指纹；TS 侧 `allPalettes()` 读取响应式 `themeState()`，`refreshThemeRegistry()` 在重扫后校验当前 `config.theme`，失效时重置为 `system` 并写入 `themeReset`；后台每 1.8 秒 `pollThemesHotReload()` 比对指纹。设置页提供打开目录、重新加载、导出模板与诊断列表，内置主题标注“内置”且不可被覆盖。不引入文件系统 watcher 原生依赖，用低开销轮询换取跨平台稳定性与实现简洁。
  - **工作区侧栏（`src/Sidebar.tsx`）**：仅在主窗口 `viewMode === "terminal"`、宽度 ≥ 860px 且 `sidebarVisible !== false` 时渲染，232px 固定宽；「标签与分屏」直接复用 `selectTab`/`focusPane`，「远程主机」复用 `newTab("ssh:<id>")` 与 `sshHosts()`。`sidebarVisible` 默认 true 并持久化，`toggleSidebar` 默认绑定 `Ctrl+Shift+B`。窄窗口、设置/关于页与 Quake 自动不渲染，避免影响既有布局和 Quake 的窄面板体验。
  - **导出回滚快照（`engine::export_buffer_info`）**：保留 `export_buffer` 返回路径的旧契约，新增内部 `build_export_buffer` 并让 `export_buffer_info` 返回 `{path, lines, bytes}`；TS `exportCurrentBuffer` 优先解析该 JSON 并以 toast 展示「回滚已导出: 文件名 · N 行 / B」，旧宿主回退到 `exportBuffer`。终端右键菜单在搜索与重启之间加入入口。
  - **SSH Phase 1 使用系统 OpenSSH（`ext/nori-native/src/ssh.rs`）**：不内嵌 SSH 协议栈、不捆绑 `ssh.exe`。`resolve_ssh_exe()` 依次查找 `%SystemRoot%\System32\OpenSSH\ssh.exe`、`C:\Windows\System32\OpenSSH\ssh.exe` 与 PATH；缺失时使用明确的中文提示引导启用 Windows 可选功能。`SshHost`（camelCase 持久化）最多 64 条，`sanitize_hosts` 清洗控制字符/长度、端口钳制到 1..65535、生成去重 slug `id`，直连参数拒绝以 `-` 开头的 token 与空白字符以防 argv 注入；有 `sshConfigAlias` 时只传别名，否则 `[-p port] [-i expandedKey] [user@]host`。一键会话把主机解析为临时 `Profile{id:"ssh:<host.id>", icon:"server"}` 并以 Profile JSON 启动 `ssh.exe`（`create_session` 已支持 `{` 开头的 Profile JSON），不继承本地 cwd；缺失主机或无 `ssh.exe` 时回退默认本地 Shell 并 toast 提示。`~/.ssh/config` 导入只解析静态 `Host` 块（跳过通配符与 `Match`），快速连接支持 `ssh://` 前缀、IPv6 与端口校验，解析一律由 Rust 完成后再 sanitize。Nori 只保存主机记录与启动参数，不保存密码、口令或私钥；主机指纹校验、2FA、ProxyJump 交给 OpenSSH。
- **后果与约束**：SSH 的无密码/密钥登录、代理与端口转发行为完全取决于本机 OpenSSH 与 `~/.ssh/config`；未安装 OpenSSH 客户端时 SSH 功能不可用（界面明确提示）。SSH 标签页在本地管道回退环境（本机 `condrv` 不可用）下 `ssh.exe` 会提示不分配伪终端，真实 ConPTY 下由 OpenSSH 正常请求 PTY。主题热加载只监听配置同级的 `themes/` 目录，不递归子目录；轮询间隔 1.8 秒，编辑保存后最多约 2 秒生效。SFTP 文件浏览、端口转发 UI、内置密钥生成器与 SSH 会话专用状态栏留待 Phase 2。

## ADR-045 — v0.4.0 状态栏快捷设置、显式 PowerShell 提示符集成与官网重设计

- **状态**：Accepted（2027-01-02）
- **背景**：底部状态栏已显示字号、主题与材质等状态，但调整它们必须进入设置页，日常操作路径偏长；同时 PowerShell 用户希望开箱获得 OSC 133 提示符跳转与退出码，但用户明确提出不得隐式修改 PowerShell 启动脚本。官网首页视觉与截图也已较长时间未更新。
- **决策**：
  - **状态栏快捷菜单**：在状态栏右侧提供 `status-theme` / `status-font-size-label` / `status-material` / `status-more` 四个入口，通过 `ViewRef.measure()` 实时锚定到状态栏上方。字号菜单将 `-`、`+`、重置 14px 作为单个菜单内的 keepOpen 操作项，连续点击不关闭并即时写盘；主题菜单列出跟随系统与全部内置/自定义主题；材质菜单提供实色 / Mica / Mica Alt（仅系统支持时可用）以及终端遮罩 0% / 25% / 50% / 75% / 100%；更多跳转设置页对应分区。`PopupMenu` 在 keepOpen 模式下通过 getter 读取条目，避免字号变化后标题与禁用态陈旧；活动菜单优先消费 `Esc`。
  - **显式、可撤销的 PowerShell 提示符集成（#64）**：`shellIntegration` 默认 `false`，仅在设置 → Shell 配置的开关显式开启后生效。Nori 只对自身新发起的本地 PowerShell 会话注入环境变量 `NORI_SHELL_INTEGRATION=1` 并追加可见参数 `-NoExit -Command "try { . '<脚本路径>' } catch { }"`，加载 Nori 自有脚本 `<data_dir>/shell-integration/nori-powershell.ps1`（而非用户配置目录中的启动脚本）。脚本仅发送 OSC 133 `A/B/C/D` 与退出码，兼容 PowerShell 5.1/7，不发送 OSC 7。已有 `-Command/-c/-EncodedCommand/-enc/-File/-f` 等自定义命令参数的 Profile 跳过注入，并在 `shellIntegrationInfo` 与设置页说明原因。`profileFilesTouched` 恒为 `false`：Nori 绝不读写 `$PROFILE`、`Microsoft.PowerShell_profile.ps1` 或注册表 `AutoRun`；关闭开关只影响后续新会话，不修改既有会话。`LiveSession.profile` 保留原始 Profile，避免恢复/重启时累积追加参数。
  - **管道回退一致性**：`pty.rs` 的管道回退 bootstrap 在 `NORI_SHELL_INTEGRATION=1` 时同样发出 OSC 133 标记，并以 `$Error.Count` 增量与 `$LASTEXITCODE`/失败 cmdlet 判定命令退出码，修正 `cmd /c exit 3` 显示 0 的问题。
  - **官网重设计与实机截图**：`LandingPage.vue` 与 `custom.css` 重写为居中 Hero、截图展示分类、hairline 特性网格、下载 shelf、快捷键与底部 CTA，保持中英文、浅/深色、移动端与 reduced-motion 适配；截图资源不再使用原生 lazy 加载，避免切换展示页签时出现空白。`NativeShot.test.tsx` 使用真实 Direct2D 宿主生成 14 张 v0.4.0 截图并同步官网，`og-image.png` 复用新主截图。
- **后果与约束**：状态栏菜单让常用外观设置一步可达，但菜单项需要与设置页/config.json 保持同一状态源；新增 PowerShell 集成权限边界清晰、可一键关闭，不触碰用户启动文件，代价是若用户的 Profile 自带 `-Command`/`-File` 等自定义参数则不会注入，需改用普通 Profile 或手动加载脚本。管道回退可验证 OSC 133 与退出码，真实 PSReadLine 在 ConPTY 下的交互仍由 CI Windows runner 覆盖。

## ADR-046 — v0.4.1 标题栏纯图标与侧栏降噪

- **状态**：Accepted（2027-01-02）
- **背景**：v0.4.0 重设计后，主窗口标题栏同时出现品牌文字「Nori」、新建标签文字「新建」与「侧栏 / 分屏 / 命令 / 搜索 / 设置 / 关于」六个动作文字，侧栏又叠加「工作区」「标签与分屏」标题、双行卡片与重复路径，界面文字噪音偏重。用户明确要求「文字太多，噪音太重，标题栏改为纯图标按钮，侧栏也需要优化简化」。
- **决策**：
  - **标题栏纯图标**：`ToolButton` 去掉 `hideLabel` 与可见文字，统一 30×28 纯图标（14px Lucide 图标），`label` 继续作为 `accessibilityLabel` 与悬停 tooltip；删除品牌文字与竖分隔线，仅保留 20px 品牌图标；新建标签改为 `+`（28×28）+ 始终可见的 `▾`（20×28）无边框图标组，取消胶囊外框。动作可发现性通过悬停 tooltip、无障碍标签与命令面板保留。
  - **侧栏降噪而非砍功能**：宽度由 232px 收到 208px；移除「工作区」「标签与分屏」标题与 46px 双行卡片，标签行 32px、分屏行 26px（缩进 + 状态点）、SSH 主机行 30px，全部为无边框单行；主标签优先显示短 cwd / Profile / SSH 主机名，完整路径与目标放 tooltip，避免丢失信息；单分组列表不显示分组头；空态与 OpenSSH 缺失提示收短；所有既有 `testID` 与交互入口保持不变。
  - **回归守护**：`App.test.tsx` 的 Lucide 回归扩展为断言标题栏新建/菜单按钮与全部 `toolbar-*` 按钮没有可见文字，同时断言侧栏不再出现「标签与分屏」标题。
- **后果与约束**：界面视觉噪音显著降低，终端与标签重新成为视觉焦点；代价是首次使用的用户需要依赖 tooltip 或既有快捷键认识纯图标动作，因此 tooltip 与 `accessibilityLabel` 必须与动作保持一致。侧栏在单目录多分屏场景下短标签可能重复，通过图标/圆点层级与 tooltip 区分，不额外引入第二条路径。后续若发现可发现性不足，优先在引导卡或命令面板补充说明，不恢复常驻文字标签。

## ADR-047 — v0.4.2 侧栏入口重排、菜单初始高亮与截图示例内容重设计

- **状态**：Accepted（2027-01-02）
- **背景**：v0.4.1 之后用户反馈三点：① 侧栏开关放在标题栏右侧动作区不够直觉，且侧栏内部仍保留一行重复的收起按钮，希望把侧栏按钮放到标题栏最左部；② 实机截图里的示例会话内容不美观协调，噪音重、像海报文案；③ 自绘 `PopupMenu` 打开时第一项就处于高亮状态，看起来像默认选中。另外观察到后台标签 `cd` 后顶栏标签仍显示旧目录名，与侧栏不一致（#69、#70）。
- **决策**：
  - **侧栏入口唯一化**：`toolbar-sidebar` 移到标题栏左侧品牌区最前（20px 品牌图标与标签条之前，仅主窗口宽度 ≥ 860px 渲染），右侧动作区不再放侧栏按钮；侧栏内部删除顶部标题行与 `sidebar-close`，由标题栏最左侧按钮作为唯一可见开关。保留 `Ctrl+Shift+B`、`sidebarVisible` 持久化、`toolbar-sidebar` testID 与原有 tooltip/无障碍标签。
  - **标签名共享实时 cwd**：`TabPill` 的 `liveCwd()` 读取焦点窗格元数据 `cwd`（回退 `t.cwd`），供 `label()` / `fullLabel()` 使用，使顶栏、侧栏与状态栏目录名同源；不改变会话恢复语义与主目录/SSH 的命名规则。
  - **菜单打开不预选中**：将高亮索引提升为 `src/menu.ts` 的 `popupMenuFocusIndex`，在 `openPopupMenu()` 与 `closePopupMenu()` 中重置为 `-1`；`PopupMenuHost` 的 effect 仅绑定键盘，不再用定时器预选首个可用项。悬停或 `↑`/`↓` 才产生高亮，`↓` 从无选中进入首个可用项、`↑` 进入最后一个可用项；保持单高亮不变。重置发生在事件入口而非 effect，避免 NSH “effect 写 signal” 警告与重开菜单时旧高亮闪现。
  - **截图示例内容工程化**：全部截图 fixture 改为自然、克制的工程会话（`git status`、`cargo test`、`cargo clippy`、`nsh check`、构建/文档/测试分屏、CJK 输入与架构文档、网关日志、快捷键速查、文件浏览器 TUI）；删除 `shot-setup-repo`，新增干净 `git status` 背景的 `shot-paste`；不再使用海报式口号、彩虹色块、调试 marker 与重复日志。`NativeShot.test.tsx` 的断言 marker 同步更新。
  - **回归守护**：`App.test.tsx` Lucide 回归断言 `toolbar-sidebar` 位于 `tab-strip` 左侧；弹出菜单回归断言打开无高亮、`↓` 高亮首个可用项、悬停与键盘始终单高亮、重新打开不残留旧高亮；`NativeShot` 用例校验标签名与分屏/TUI 内容。
- **后果与约束**：侧栏开关位置固定且唯一，降低重复控件与误触；标签名与侧栏同源后不再出现状态不一致。菜单首次按键需要先按 `↓`/`↑` 定位（打开后直接按 Enter 不再触发首项），换取打开时没有“看似默认选中”的视觉误导；纯鼠标操作不受影响。截图 fixture 与真实项目状态更贴近，但仍属于演示数据，不能替代真实用户环境验收；后续新增截图继续沿用统一配色与真实工程语气，避免再次引入装饰性内容。

## ADR-048 — PowerShell 提示符集成脚本修复（2027-01-02）

- **状态**：Accepted（2027-01-02）
- **背景**：v0.4.0 内置的 `nori-powershell.ps1` 存在多处缺陷：`prompt` 直接写 `[Console]::Out` 并返回空串，绕过 PSReadLine 的提示符宽度/重绘模型；退出码直接取 `$LASTEXITCODE`，上一条原生命令的陈旧非零值会污染后续失败 cmdlet；每次提示符都发 `133;D`（含空 Enter/重绘）；Enter 钩子只检查非空行，未完成多行输入提前发 `133;C`，并无条件覆盖用户 Enter 绑定；启动参数用 `. '<脚本>'` dot-source，在默认 `Restricted` 执行策略下被拒绝且被空 `catch` 吞掉，导致集成静默失效（#74）。
- **决策**：
  - **提示符交还 PSReadLine 渲染**：`prompt` 按 Windows Terminal 教程的约定返回包含 `133;A`、原 prompt 文本、`133;B` 的完整字符串；不再在 `prompt` 内直接写 Console（`__NoriWriteOsc` 仅用于 Enter 钩子的 `133;C`）。
  - **精确的提交与退出码状态机**：`__NoriOnEnter` 仅在 `Parser.ParseInput` 没有 `IncompleteInput` 错误且输入非空时记录 `$LASTEXITCODE` / `$Error[0]` 快照、置 `__NoriAwaitingPromptEnd` 并发 `133;C`；`prompt` 仅在 `AwaitingPromptEnd` 为真时发 `133;D;exit=<code>` 并清除标志。退出码通过 `$ok`、退出码是否相对快照改变、以及 `$Error[0]` 是否新增 ErrorRecord 判定失败 cmdlet（`1`）与原生退出码，不再依赖交互历史。
  - **不覆盖自定义 Enter 并兼容 PSReadLine 2.0/2.4**：用两个版本都支持的 `Get-PSReadLineKeyHandler -Bound | Where-Object { $_.Key -eq 'Enter' }` 查询现有绑定，仅当 `Function -eq 'AcceptLine'` 时安装带 `-Description 'Nori OSC 133 command start'` 的包装钩子；否则跳过 C 钩子，保留用户的 Enter 行为（A/B/D 仍可用）。PSReadLine 加载优先使用 `$PSHOME\Modules\PSReadLine` 与 Windows PowerShell 内置模块目录，再回退 `Import-Module PSReadLine`，避免被 PowerShell 7 污染的 `PSModulePath` 导致 Windows PowerShell 5.1 加载失败。
  - **兼容默认 Restricted 执行策略且不改策略**：启动命令改为 `try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本路径>') } catch { }`，通过读取 Nori 自有脚本内容并 `Invoke-Expression` 执行；不触碰 `$PROFILE`/`AutoRun`，也不传 `-ExecutionPolicy Bypass`。`INTEGRATION_COMMAND_PREFIX`、`strip_integration_args` 与 `info_json` 同步更新。
  - **回归守护**：Rust 新增脚本内容断言与 Windows 实测用例：分别用 Windows PowerShell 5.1（显式 `-ExecutionPolicy Restricted`）与 PowerShell 7 加载集成命令，验证 `133;A/B/C/D`、`cmd /c exit 3` 后失败 cmdlet 报 `exit=1`、无 Awaiting 标志不发 D、`IncompleteInput` 判定（未完成返回 false、语法错误行可提交、空行 false）、默认安装 Nori Enter 钩子以及自定义 Enter 绑定不被覆盖。
- **后果与约束**：提示符由 PowerShell/PSReadLine 正常计算宽度与重绘，多行/长行编辑和窗口缩放不再因零宽度提示符错位；退出码语义与真实 PowerShell 一致，空 Enter 不冲掉上一条命令状态。如果用户自定义了 Enter 绑定或 PSReadLine 不可用，`133;C/D` 标记可能缺失，A/B 仍有效；脚本通过 `Invoke-Expression` 执行自有文件以兼容 `Restricted`，这意味着 `AllSigned` 等策略也不会阻止该自有脚本加载（用户在设置中显式开启后才生效）。

## ADR-049 — MSIX 渠道 Windows 11 新式文件夹右键菜单（2027-01-02）

- **状态**：Accepted（2027-01-02）
- **背景**：Inno 安装版与绿色标准模式通过 `HKCU\Software\Classes\Directory...\shell\Nori` 注册经典右键菜单；MSIX 包不应写注册表，且 Windows 11 的经典菜单默认折叠在「显示更多选项」中。用户要求为 MSIX 渠道实现 Windows 11 新式文件夹右键菜单（#78）。
- **决策**：
  - **独立 COM 扩展**：新增 `ext/nori-context-menu` Rust crate（`cdylib`，输出 `nori_context_menu.dll`，打包命名 `NoriContextMenu.dll`），实现 `IExplorerCommand` + `IObjectWithSite`（STA），CLSID `7B3E2A6C-5D4F-4C8A-9E21-B6A0D83F4C71`，导出 `DllGetClassObject` / `DllCanUnloadNow`。菜单标题为「在此处打开 Nori」；`GetState` 仅对多选返回 `ECS_HIDDEN`，不在菜单构建阶段访问文件系统；`Invoke` 解析目标目录后以 `ShellExecuteExW` 启动同目录 `Nori.exe --cwd "<quoted>"`，参数按 `CommandLineToArgvW` 规则转义。
  - **目标目录解析**：`Directory` 从 `IShellItemArray` 取唯一 `IShellItem` 的 `SIGDN_FILESYSPATH`（校验 `SFGAO_FOLDER|SFGAO_FILESYSTEM`）；`Directory\Background` 或空/不可用项数组回退到 `IObjectWithSite` site → `IServiceProvider::QueryService(IID_IFolderView)` → `IFolderView::GetFolder()`；模块路径使用 `GetModuleHandleExW(FROM_ADDRESS)`，避免 surrogate 中 `GetModuleFileNameW(NULL)` 指向代理进程。
  - **PE 内嵌 MSIX 身份**：DLL 资源（`nori-context-menu.rc`，资源 ID 1 / RT_MANIFEST）内嵌 `nori-context-menu.manifest` 的 `<msix publisher="CN=Nori" packageName="io.github.tiramission.nori" applicationId="App">`；`build.rs` 在 Windows 下调用 SDK `rc.exe` 编译并以 `cargo:rustc-link-arg` 链接，Explorer 依此身份资源加载包内 COM 类。
  - **打包注入而非运行时注册**：`scripts/build-windows.ps1` 先用 `nsh package --format msix` 生成未签名包，`makeappx unpack` 后注入 DLL 与 `AppxManifest.xml` 的 `com:Extension windows.comServer`（`SurrogateServer`/`com:Class`，STA）以及 `desktop4:Extension windows.fileExplorerContextMenus`（`desktop5:ItemType` `Directory` 与 `Directory\Background` 各一条 Verb），删除 `AppxBlockMap.xml` 后 `makeappx pack`，最后按 `-PfxPath` 用 `signtool` 签名。构建时校验内嵌身份清单与 `nsh.json` 同步；`verify-local-packages.ps1` 新增 DLL、扩展节点和 `mt.exe` 内嵌身份校验。Inno 与便携版保持现有 HKCU 注册表菜单不变。
  - **MSIX 下禁用注册表通道**：`src/SettingsView.tsx` 在 MSIX 下将「Windows 集成」卡片显示为应用清单提供（开关固定选中并禁用），`src/store.ts` 的 `toggleExplorerMenu()` 直接提示并返回、命令面板过滤该 HKCU 项，`ext/nori-native/src/sys.rs` 的 `set_explorer_menu()` 同样拒绝 MSIX 写注册表。
  - **CI**：`ci.yml` 的 `windows-rust` 增加 context-menu crate 的 fmt/clippy/test；`release.yml` 版本校验覆盖 `ext/nori-context-menu/Cargo.toml`。
- **后果与约束**：MSIX 渠道无需写 HKCU 即可在 Windows 11 新式右键菜单显示「在此处打开 Nori」，卸载包即消失；Windows 10 不显示新式菜单（请用 Inno 安装版或便携版标准模式）。后续若修改包身份或 CLSID，必须同步 `nori-context-menu.manifest`、`.rc`、`src/lib.rs`、`build-windows.ps1` 与 `verify-local-packages.ps1`。受本机自签名证书链信任与开发者模式限制，本机未通过 `Add-AppxPackage` 安装测试；已完成真实打包、开发证书签名及结构/内嵌身份校验，实机 Explorer 菜单需在安装受信任签名包的 Windows 11 环境验收。
