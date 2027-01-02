# 更新日志

> 中文为主版本；英文版见 [CHANGELOG.en.md](CHANGELOG.en.md)。

本文档记录 **Nori** 的全部重要变更。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.4.4] - 2027-01-02

> 本版本为 MSIX 渠道接入 Windows 11 新式文件夹右键菜单：独立 COM 扩展 `NoriContextMenu.dll` 随 MSIX 打包注入，不再依赖 HKCU 注册表菜单，Inno 与便携版保持原行为（#78）。

### 新增
- **MSIX 渠道 Windows 11 新式文件夹右键菜单（#78）**：新增独立 Rust COM 扩展 `ext/nori-context-menu`（`NoriContextMenu.dll`，实现 `IExplorerCommand` + `IObjectWithSite`，CLSID `7B3E2A6C-5D4F-4C8A-9E21-B6A0D83F4C71`，STA），支持 `Directory` 与 `Directory\Background`，菜单项为「在此处打开 Nori」，解析目标目录后以 `Nori.exe --cwd "<目录>"` 启动；DLL 内嵌 `<msix publisher="CN=Nori" packageName="io.github.tiramission.nori" applicationId="App">` 身份清单资源。
- **MSIX 打包注入与身份校验**：`scripts/build-windows.ps1` 改为生成未签名 MSIX → `makeappx unpack` → 注入 `NoriContextMenu.dll`、`windows.comServer`（`SurrogateServer`）与 `windows.fileExplorerContextMenus` 扩展节点 → 删除 `AppxBlockMap.xml` → `makeappx pack` → `signtool` 签名；构建时校验内嵌身份清单与 `nsh.json` 同步。`scripts/verify-local-packages.ps1` 校验 DLL、扩展节点与 `mt.exe` 提取的内嵌身份清单。
- **MSIX 下禁用 HKCU 注册表通道**：MSIX 运行时设置页「Windows 集成」卡片显示由应用清单提供（开关固定选中且禁用），命令面板不显示 HKCU 右键菜单项，`toggleExplorerMenu()` 与原生 `set_explorer_menu()` 均拒绝写注册表；Inno 与便携版行为不变。

### 测试与验证
- `ext/nori-context-menu`：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test` **4 passed**；`ext/nori-native`：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test` **108 passed / 0 failed / 1 ignored**；`nsh check` 通过，`App.test.tsx` **20 passed**。
- 本地 `build-windows.ps1`（含 Inno 编译）生成并签名三种安装包（MSIX 含 92 个文件）；`verify-local-packages.ps1` **9/9 通过**（含 MSIX 扩展节点、CLSID、DLL 内嵌身份清单；并将便携版 WM_CLOSE 检查更新为当前托盘语义：关闭主窗口隐藏到托盘且进程保持存活）。本机受自签名证书链信任与开发者模式限制，未执行 `Add-AppxPackage` 实装验证。

### 文档
- 同步更新 `README` / `README.en`、`CONTRIBUTING` / `CONTRIBUTING.en`、`STATUS` / `STATUS.en` 与官网首页的版本号和发布说明，版本号统一为 0.4.4（含 `ext/nori-context-menu` crate）。

## [0.4.3] - 2027-01-02

> 本版本修复 PowerShell 提示符集成脚本与加载方式的缺陷：提示符交回 PSReadLine 正常渲染，仅在完整输入提交后标记命令开始，退出码不再被陈旧 `$LASTEXITCODE` 污染，并在默认 `Restricted` 执行策略下可用（#74）。

### 修复
- **PowerShell 提示符集成脚本修复（#74）**：`nori-powershell.ps1` 的 `prompt` 改为返回含 `133;A`、原 prompt 文本与 `133;B` 的完整字符串交由 PSReadLine 渲染（不再直接写 `[Console]::Out` 并返回空串）；Enter 钩子仅安装于默认 `AcceptLine` 绑定（兼容 PSReadLine 2.0/2.4，不覆盖自定义 Enter），用 `Parser.ParseInput` 的 `IncompleteInput` 判断非空且完整的输入后才发 `133;C` 并记录 `$LASTEXITCODE` / `$Error[0]` 快照；仅提交过命令后的下一次提示符才发 `133;D;exit=<退出码>`，空 Enter/重绘不重复发 D，失败 cmdlet 不再被上一条原生命令的陈旧 `$LASTEXITCODE` 误报。启动参数改为 `try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本>') } catch { }`，在默认 `Restricted` 执行策略下也能加载且不修改执行策略；PSReadLine 优先从 `$PSHOME\Modules\PSReadLine` 或 Windows PowerShell 内置目录显式加载，避免被 PowerShell 7 污染的 `PSModulePath` 影响。Rust 新增脚本断言与 PowerShell 5.1（`-ExecutionPolicy Restricted`）/ PowerShell 7 实测回归。

### 文档
- 同步更新官网 Shell 集成、配置、功能与路线图指南（中英文）、`README` / `README.en`、`CONTRIBUTING` / `CONTRIBUTING.en`、`docs/ARCHITECTURE` 与 ADR-048。
- 重新生成设置页 Shell 集成实机截图 `14-shell-integration.png`（展示新的显式启动命令）并同步至官网 `website/public/screenshots/`。

### 测试与验证
- Rust `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过，`cargo test` **108 passed / 0 failed / 1 ignored**（新增 PowerShell 5.1 `-ExecutionPolicy Restricted` 与 PowerShell 7 的脚本加载、提示符 A/B/D、多行完整性与自定义 Enter 绑定回归）。
- `nsh check`、`nsh build` 通过；`App.test.tsx` **20 passed**、`NativeShot.test.tsx --target windows --headless` **8 passed**（仅设置页 `14-shell-integration.png` 更新并同步官网）。
- 官网 `npm --prefix website run build` 与 `node scripts/check-links.mjs` 通过（24 个 HTML 页面、1060 个 href/src 属性、562 个内部目标）。
- CI 全部必需检查通过（含 `windows-rust` 强制真实 ConPTY、`windows-nsh-check`、`windows-nsh-test` 真实 ConPTY UI 套件与 `docs`）；本机 `condrv` 不可用，本地 `App.test.tsx` 走管道回退。

## [0.4.2] - 2027-01-02

> 本版本收尾标题栏与侧栏的控件层级，统一标签目录名与侧栏状态，修正弹出菜单打开时的初始高亮，并重做全部 14 张实机截图的示例会话内容（#69、#70）。

### 界面
- **侧栏开关移到标题栏最左侧（#69）**：主窗口宽度 ≥ 860px 时，`toolbar-sidebar`（Lucide `panel-left` 纯图标按钮，活动态柔和强调底色，保留 tooltip「显示/隐藏工作区侧栏（Ctrl+Shift+B）」与无障碍标签）位于 20px 品牌图标与标签条之前，标题栏右侧动作区不再重复放置侧栏按钮；`src/Sidebar.tsx` 删除顶部 26px 标题行与 `sidebar-close` 按钮，列表从顶部直接开始，`paddingTop` 调整为 8。`Ctrl+Shift+B`、`sidebarVisible` 持久化以及设置/关于页、窄窗口与 Quake 自动隐藏规则不变。决策见 ADR-047。
- **标题栏标签实时 cwd（#69）**：`TabPill` 新增 `liveCwd()`，从焦点窗格元数据的 `cwd` 读取实时目录并回退 `t.cwd`，`label()` 与 `fullLabel()` 均改用它；后台标签 `cd` 后顶栏标签名立即与侧栏一致，不再停留在旧目录名。
- **实机截图示例会话重设计（#69）**：重写 `shot-hero` / `shot-splits`（6 个分屏场景）/ `shot-cjk` / `shot-logs` / `shot-narrow` / `nori-tui-demo`，新增干净 `git status` 背景的 `shot-paste`，删除 `shot-setup-repo`；全部 14 张真实 Direct2D 截图改用自然克制的工程会话内容（`git status`、`cargo test`、`cargo clippy`、`nsh check`、构建/文档/测试分屏、CJK 输入与架构文档、网关日志、快捷键速查、文件浏览器 TUI），移除海报式文案、彩虹色块、调试 marker 与串场内容；截图同步 `website/public/screenshots/` 与 `og-image.png`。
- **PopupMenu 打开不预选中（#70）**：`src/menu.ts` 新增共享 `popupMenuFocusIndex`（默认 `-1`），`openPopupMenu()` 与 `closePopupMenu()` 均重置为 `-1`；`src/PopupMenu.tsx` 的 keybinding effect 仅绑定 `Esc` / `↑` / `↓` / `Enter`，不再用定时器预选首个可用项，避免打开时第一项看似默认选中。鼠标悬停或方向键才高亮；从无选中按 `↓` 进入首个可用项、按 `↑` 进入最后一个可用项并循环，任意时刻至多一行高亮，关闭后重开不残留旧高亮。`App.test.tsx` 回归同步更新并覆盖以上行为。

### 测试与验证
- `nsh check` 通过（0 错误），`nsh build` 通过（`441.1 KB js`、`1.7 MB bytecode`、82 assets）；Rust `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过，`cargo test` **107 passed / 0 failed / 1 ignored**。
- `App.test.tsx` **20 passed**（新增侧栏按钮位于标签条左侧的布局断言，弹出菜单回归覆盖打开无高亮、`↓` 高亮首个可用项、悬停与键盘单高亮）；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；`NativeShot.test.tsx --target windows --headless` **8 passed**（1m22s，14 张实机截图重新生成）。
- 官网 `npm --prefix website run build`（7.63s）与 `node scripts/check-links.mjs` 通过：24 个 HTML 页面、1056 个 href/src 属性（562 个内部目标）全部校验。
- 稳定真实 ConPTY CI（#72）：`App.test.tsx` 键盘探针用例的 `READY` 等待窗口由 15s 放宽到 30s（用例超时 120s → 180s），超时错误附带缓冲区尾部诊断，保留全部按键字节校验断言。
- 本机 `condrv` 不可用，本地自动化走管道回退（`0x80070006`）；真实 ConPTY 路径由 CI Windows runner 覆盖。

## [0.4.1] - 2027-01-02

> 本版本针对界面文字噪音偏重的问题做了一轮视觉降噪：主窗口标题栏改为纯图标按钮，工作区侧栏改为更窄、更轻的单行导航结构，并刷新全部实机截图与官网资源。

### 界面
- **标题栏纯图标化**：移除标题栏品牌文字「Nori」与动作文字标签，保留 20px 品牌图标、标签条与窗口控制按钮；新建标签改为 `+` / `▾` 两个无边框图标按钮（去除外层胶囊容器与分隔线），新建按钮补充 tooltip。侧栏、分屏、命令、搜索、设置、关于统一为 30×28 纯图标 `ToolButton`（14px Lucide 图标、2px 间距、圆角 6），保留原有 `tooltip` 与 `accessibilityLabel`，活动态使用柔和 `accentSoft` 底色与强调色图标。
- **工作区侧栏降噪**：宽度 `232px → 208px`；移除「工作区」「标签与分屏」标题与顶部文案；标签行由 46px 双行卡片简化为 32px 单行（图标 + 短标签），窗格行简化为 26px（仅运行状态点 + 标签、缩进对齐），移除左侧强调条、边框、终端图标与右侧重复路径；标签/窗格标签统一优先显示短工作目录、主目录显示 Profile 名、SSH 显示主机名，完整标题、路径与 SSH 目标放入 tooltip。SSH 主机行由双行简化为 30px 单行名称（目标/备注放 tooltip），仅单分组时不再显示分组标题，空态与未安装 OpenSSH 提示收短；侧栏折叠按钮保留为顶部轻量图标（v0.4.2 起已移除，开关统一移至标题栏最左侧）。设置页「工作区侧栏」说明与 FAQ 同步更新。
- **实机截图与官网**：`NativeShot.test.tsx` 重新生成全部 **14 张** v0.4.1 真实 Direct2D 截图，同步 `website/public/screenshots/` 与 `og-image.png`；`features` / `faq` / `roadmap` 指南中英文同步。

### 测试与验证
- `nsh check` 通过。
- `App.test.tsx` **20 passed**（Lucide 图标回归扩展为检查标题栏 `new-tab-btn`、`new-tab-menu-btn`、`toolbar-*` 全部无可见文字，并校验侧栏已移除「标签与分屏」标题）；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；`NativeShot.test.tsx --target windows --headless` **8 passed**（1m25s，14 张实机截图）。
- 官网 `npm --prefix website run build` 与 `node scripts/check-links.mjs` 通过（24 个 HTML 页面、1052 个 href/src 属性（562 个内部目标））。
- 本机 `condrv` 不可用，本地自动化走管道回退；真实 ConPTY 路径由 CI Windows runner 覆盖。

## [0.4.0] - 2027-01-02

> 本版本聚焦日常可发现性与 Shell 体验：底部状态栏支持直接速调字号、主题、材质与终端遮罩（#65）；新增默认关闭、显式开启且绝不修改 `$PROFILE` 的 PowerShell 提示符集成（#64）；同时重新设计官网首页并刷新全部实机截图。

### 新增
- **底部状态栏快捷设置（#65）**：状态栏新增字号、主题、材质/遮罩与「更多」快捷入口。字号菜单可连续 `-` / `+` / 重置到 14px，菜单保持展开并即时生效写盘；主题菜单包含跟随系统与全部内置/自定义主题；材质菜单提供实色 / Mica / Mica Alt（仅系统支持材质时可用）与终端遮罩 `0% / 25% / 50% / 75% / 100%`；「更多」跳转设置页对应分区。菜单使用实时条目 getter 读取标题与禁用态，避免字号变化后标题陈旧；打开时独占 `Esc` 先关闭菜单。
- **PowerShell 提示符集成（#64，默认关闭）**：设置 → Shell 配置新增「Shell 提示符集成（PowerShell）」卡片与显式开关 `shellIntegration`（默认 `false`）。开启后 Nori 仅对自身新发起的本地 PowerShell 会话注入环境变量 `NORI_SHELL_INTEGRATION=1` 并追加可见参数 `-NoExit -Command "try { . '<脚本路径>' } catch { }"`，加载 Nori 自有的 `shell-integration/nori-powershell.ps1`（标准安装位于 `%APPDATA%\Nori\shell-integration\`，便携版位于 `data\shell-integration\`）。脚本只发送 OSC 133 `A/B/C/D` 提示符标记（兼容 PowerShell 5.1/7，含退出码），不发送 OSC 7；已有自定义 `-Command/-File/-EncodedCommand` 等参数的 Profile 会被跳过并在设置页说明原因；Nori 从不读写 `$PROFILE`、`Microsoft.PowerShell_profile.ps1` 或注册表 `AutoRun`（`profileFilesTouched: false`），关闭开关后仅影响后续新会话。管道回退传输同样支持 OSC 133，并修正 `cmd /c exit 3` 等场景退出码显示为 0 的问题。
- **官网首页重设计与截图刷新**：`website/.vitepress/theme/LandingPage.vue` 与 `custom.css` 全量重写为居中 Hero、玻璃外框主截图、左侧粘性分类与右侧大图说明的产品展示区（6 个截图主题，支持键盘方向键/Home/End）、hairline 特性网格、安装版/便携版/MSIX 下载 shelf、三列快捷键与底部开始使用区；中英文、浅/深色与移动端完整适配，图片改为即时加载避免页签切换空白。`NativeShot.test.tsx` 重新生成 **14 张** v0.4.0 实机截图（新增 `13-status-quick-menu.png` 与 `14-shell-integration.png`，fixtures 通过 `Set-Location` 与 OSC 7 统一展示 `C:\dev\nori` 工作区），官网同步 14 张并刷新 `og-image.png`；官网 `features` / `configuration` / `shell-integration` 指南与中英文版本同步更新。

### 测试与验证
- Rust：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过；`cargo test` **107 passed / 0 failed / 1 ignored**（新增 `shell_integration.rs` 参数注入/剥离/跳过自定义参数/脚本路径与单引号转义、`pipe_pwsh_repl_emits_osc133_when_shell_integration_enabled` 等）。
- NSH：`nsh check` 通过；`App.test.tsx` **20 passed**（新增状态栏快捷菜单与 PowerShell 集成回归：验证字号/主题/材质遮罩持久化，以及 profile 文件哈希探针、开启后 `cmd /c exit 3` 退出码、关闭后新会话不再有 OSC 133）；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；`NativeShot.test.tsx --target windows --headless` **8 passed**。
- 官网：`npm --prefix website run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、1048 个 href/src 属性（562 个内部目标）**；真实浏览器预览验证桌面/移动端、浅/深色、截图页签切换与移动端横向分类条。
- 环境说明：本机 `condrv` 不可用，本地自动化走管道回退（`0x80070006`）；真实 ConPTY 路径由 CI Windows runner 的 `NORI_REQUIRE_REAL_CONPTY=1` 覆盖。

## [0.3.1] - 2027-01-02

> 本版本修复字号缩放的两处问题：`Ctrl+=` 无法放大字体，以及字体缩小后终端网格未重新适配导致底部留白。

### 修复
- **`Ctrl+=` 无法放大字体（#60）**：`App.tsx` 的快捷键归一化把 `=` 映射成了 NSH `keymap` 不认识的 `equal`，`keymap.label/bind("ctrl+equal")` 抛错后被静默忽略，默认 `zoomIn` 绑定从未注册。现统一映射为 NSH 规范键名 `plus`，并兼容旧配置里的 `ctrl+equal` / `ctrl+=` / `ctrl+plus` 写法；`Ctrl+=` 每次 +1 放大字号并持久化。
- **字体缩小后终端内容无法到达底部（#61）**：`PaneView` 在字号/行高/字体族变化后重新计算行高并调用 `fitGrid()` 重排网格（立即一次 + 画布刷新实测单元格宽度后再一次），并按配置字号与行高计算期望行高，避免使用画布尚未重绘的旧单元格度量。字号缩到 8px 时行数自动增加填满窗格底部，PTY 同步 resize；行数上限由 200 提高到 500，覆盖超大窗口与极小字号组合。

### 测试与验证
- 新增 `App.test.tsx` 端到端回归用例：模拟 `Ctrl+=` 验证字号 +1 与落盘；设置 8px 验证网格行数增长、与窗格可用高度计算的期望行数一致且底部剩余不足一行；`App.test.tsx` **18 passed**。
- `cargo test` **99 passed / 0 failed / 1 ignored**；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`nsh check` 通过；`WorkspaceFeatures.test.tsx` 5 passed、`DesktopFeatures.test.tsx --target windows --headless` 3 passed。
- 真实 Windows 11 build 26300 宿主（`nsh run . -v` + 文件桥）验证 8px 字号下网格由 118×36 自动重排为 207×65 并截图核对底部填满；`Ctrl+=` 键位缩放由 NSH 键盘事件回归测试覆盖；官网 `npm --prefix website run build` 与 `node scripts/check-links.mjs` 通过。

## [0.3.0] - 2027-01-02

> 本版本是 v0.3.x 的首个里程碑：新增工作区侧栏、主题目录热加载与回滚快照导出增强，并接入系统 OpenSSH 的 SSH 主机管理与一键会话（Phase 1）。

### 新增
- **工作区侧栏（#56）**：主窗口宽度 ≥ 860px 时在终端左侧显示 232px 工作区侧栏（标题栏「侧栏」按钮或 `Ctrl+Shift+B` 开关，`sidebarVisible` 持久化）。「标签与分屏」区列出所有标签及其分屏窗格，点击即可切换标签或聚焦窗格，SSH 窗格显示服务器图标与运行状态点；「远程主机」区按分组列出自定义 SSH 主机，支持快速连接、管理主机、空态引导与未检测到 `ssh.exe` 提示。侧栏在设置/关于页、窄窗口或 Quake 面板自动隐藏，不挤占终端空间。
- **主题热加载与自定义主题（#55）**：`palette.rs` 改为动态主题注册表，启动与运行时扫描 `config.json` 同级的 `themes/` 目录（`%APPDATA%\Nori\themes`，便携版位于 `data\themes`）下的 `*.json`（单主题对象或数组）。支持 `#RRGGBB` 颜色、`appearance: light|dark`；`id` 仅允许小写字母数字 `-_`、≤64 字符且不能覆盖内置主题或重复；损坏文件隔离为 `ThemeDiagnostic`，不拖垮其他主题，并对低对比度自定义主题给出警告。设置 → 外观与字体新增自定义主题工具区：打开主题目录、重新加载、导出当前主题模板，以及主题诊断列表；后台每 1.8 秒比对指纹自动热重载。若正在使用的自定义主题被删除或改为无效，配置自动回退为 `system` 并提示。内置主题固定为 8 款并带不可覆盖标识。
- **回滚快照导出增强（#57）**：终端右键菜单在「搜索」与「重启」之间新增「导出回滚快照」，通过原生 `export_buffer_info` 导出当前面板可见回滚并返回 `{path, lines, bytes}`，toast 显示文件名、行数与字节数；保留 `exportBuffer` 兼容旧调用。
- **SSH 主机管理与一键会话（#58，系统 OpenSSH Phase 1）**：新增 Rust 模块 `ssh.rs` 与设置 → SSH 主机面板。主机簿保存名称/主机/用户/端口/私钥/SSH 配置别名/分组/备注（最多 64 台，Rust `sanitize_hosts` 清洗控制符、限制端口并生成安全 slug；拒绝以 `-` 开头或含空白的 argv 片段）。自动定位系统 `ssh.exe`（`%SystemRoot%\System32\OpenSSH\ssh.exe` 或 PATH），未启用 OpenSSH 客户端时给出明确启用指引。支持直连参数 `[-p 端口] [-i 私钥] [user@]host` 或 `~/.ssh/config` 别名模式；解析并导入 `~/.ssh/config` 中静态 `Host` 条目（跳过通配符与 `Match` 块）；快速连接输入框支持 `[ssh://]user@host[:port]`、IPv6 与校验；支持打开 `~/.ssh` 目录与复制公钥（优先 `id_ed25519.pub`）。侧栏、右键 Shell 菜单、命令面板均可一键打开 SSH 标签页（显示服务器图标、`主机 · SSH · target` 标签与主机名图标），会话恢复保留 SSH 语义，重启菜单显示「重新连接 SSH」；本地不保存任何密码、口令或私钥。
- **测试与验证**：Rust 单测 99 项通过（新增主题注册表、SSH sanitize/参数/配置解析/目标解析等用例）；`WorkspaceFeatures.test.tsx` 新增 v0.3.0 端到端用例（侧栏开关、主题热加载/损坏隔离/删除回退、快照导出结构化结果、SSH 主机保存/非法拒绝/Profile 构建/缺失主机回退），修复 `PopupMenu` 键盘监听 effect 误订阅 tabs/config 导致后台刷新重置高亮的问题；真实 Windows 11 宿主验证侧栏、主题热加载、SSH 设置/真实 `ssh.exe` 一键会话、导出 toast 与 Mica 回归，并在发布 PR 中同步版本号、文档与官网。

### 修复
- **弹窗菜单高亮被后台刷新重置**：`PopupMenuHost` 的键盘绑定 effect 不再同步读取依赖 tabs/config 的条目列表，改为在初始化定时器回调中读取，避免标题/工作目录轮询等后台信号变化重跑 effect 并把键盘高亮重置回第一项。

## [0.2.7] - 2027-01-01

> 本版本修复 Quake 在实色状态下创建后切到 Mica / Mica Alt 材质永久失效的问题，并新增终端背景遮罩，让材质与终端背景色可以同时配置，提升杂乱壁纸下的文字可读性。

### 修复
- **Quake 材质永久失效（#52）**：NSH 0.12.0 只在 `Window.open()` 创建窗口时计算一次是否建立 WUC 合成表面（`composed = compose_normal || see_through`），`panel` 类的 Quake 不参与 `compose_normal`；若 Quake 在 `windowBackdrop=solid` 时创建过，`see_through=false`，之后在设置里切到 Mica / Mica Alt 只更新 DWM 属性而不会重建合成表面，视图级 `windows.backdrop.material: "blur"` 也就永远不生效（实机像素采样终端区停在不透明 `#FFFFFF`）。现在 `ensureQuakeWindow()` 始终以 `transparent: true` 创建 Quake，窗口创建即建立合成表面；实色模式由不透明根视图覆盖，材质模式由系统背景模糊叠加终端遮罩。实色下打开过的 Quake 切到材质后立即恢复模糊，无需重启或重建窗口。
- **材质描述与说明文案**：设置页与文档明确区分 Mica（桌面壁纸云母材质 · 着色更轻）与 Mica Alt（标签页层次云母材质 · 着色更强，即 WinUI 的 Tabbed 变体）；设置页副标题说明 Quake 面板使用系统背景模糊。

### 新增
- **终端背景遮罩（`materialOverlayOpacity`）**：材质激活时，终端正文容器按所选不透明度把当前主题的 `terminal.background` 以 `#RRGGBBAA` 叠在材质之上，解决“只有材质时壁纸杂乱、文字难读”的问题：`0%` 为纯材质，`100%` 等同实色终端背景，默认 `50%`。仅作用于终端正文（主窗口与 Quake 共用），标题栏、状态栏、设置页与卡片保持纯材质或实色不变；`solid` 模式忽略该值。
- **设置页「终端背景遮罩」选项**：设置 → 外观与字体在窗口背景材质下方新增 `0% 纯材质 / 25% / 50% / 75% / 100% 实色` 快捷选项，立即生效并写入 `config.json`；实色模式或系统不支持材质时禁用。Rust `AppConfig` 新增 `material_overlay_opacity: f32`（默认 0.5，`sanitize()` 钳制 0.0–1.0、非有限值回退 0.5），TS 侧 `materialOverlayOpacity` computed 同步钳制。
- **测试桥与诊断**：`testBridge` 的 `materialState` 与 `setConfig` 返回 `overlayOpacity` 与 `terminalBg`，便于真实宿主与自动化测试读取当前材质与遮罩状态。

### 测试与验证
- Rust（`ext/nori-native`）：`cargo test` **91 passed / 0 failed / 1 ignored**（包含新增 `material_overlay_opacity_defaults_clamps_and_serializes_camel_case`：旧配置缺字段默认 0.5、camelCase 序列化 `materialOverlayOpacity`、NaN→0.5、-0.4→0、2.5→1）；`cargo clippy --all-targets -- -D warnings` 通过。
- `nsh check` 通过；`App.test.tsx --headless`：**17 passed**（窗口材质用例新增 `materialOverlayOpacity` 默认值、0%/100%/50% 设置项持久化与 `term-input-*` 背景 `#rrggbbaa` 精确色值断言）；`WorkspaceFeatures.test.tsx`：**3 passed**；`DesktopFeatures.test.tsx --target windows --headless`：**3 passed**。
- 真实 Windows 11（build 26300，NSH 0.12.0）逐像素验证：暗色 Nori Aurora 实色模式下创建 Quake，终端区为不透明 `#0B1020`；设置页切到 Mica 并重新呼出同一 Quake 后终端区为 `#0F1420` 左右并可见桌面背景模糊（修复前为 `#FFFFFF`）；主窗口 Mica + 50% 遮罩测得 `#121923`，精确等于 0.5×`#0B1020` + 0.5×Mica `#1A2226`；0% 为 `#1A2226`、100% 为 `#0B1020`；切回实色后 Quake 为不透明 `#0B1020`；`config.json` 正确写入 `materialOverlayOpacity`。

## [0.2.6] - 2027-01-01

> 本版本修复桌面端五项反馈：Quake 收起按钮竞态、Quake 右上角重影关闭图标、托盘图标变黑、Quake 终端无系统背景模糊、关闭主窗口直接退出进程。

### 修复
- **设置页「收起 Quake 窗口」竞态（#46）**：点击主窗口按钮会先让 Quake 失焦并触发自动隐藏，随后 `onPress` 的可见性切换又把窗口重新呼出。新增 `toggleQuakeFromSettings()` 记录失焦自动隐藏时间戳并在 1.2s 窗口内单次消费，使这次点击保持收起，下一次点击才呼出。
- **Quake 右上角重影关闭图标（#47）**：Quake 面板标题栏改为不透明 `surfaceAlt`，不再透出下层主窗口右上角被悬停的红色关闭按钮（此前 78% 透明度叠出淡粉底白色 X，和面板自身灰色 X 错位重叠）。
- **托盘图标黑块（#48）**：NSH Windows 托盘把 SVG 当单色模板按任务栏文字颜色整体着色；新增彩色位图 `assets/tray.png`（128×128、透明圆角，由应用图标导出），`src/tray.ts` 改用 PNG，菜单项仍用 Lucide 线性图标。
- **Quake 终端无系统背景模糊（#49）**：Quake 是 `panel` + `frame: "none"` 无边框窗口，DWM 窗口级 Mica 不生效；改为在材质激活时给 Quake 根视图启用 NSH 视图级 `windows={{ backdrop: { material: "blur" } }}`（HostBackdropBrush，Win11 22000+），配合终端 canvas 的 `transparentBackground` 让终端正文透出真实系统背景模糊。主窗口与次级普通窗口继续使用窗口级 Mica / Mica Alt。
- **关闭主窗口退出进程（#50）**：`nsh.json` 改为 `application.quitMode: "explicit"` 并在启动时调用 `Application.setQuitMode("explicit")`；主窗口关闭按钮 / Alt+F4 改为隐藏到托盘，保留全部终端会话、次级窗口与 Quake 热键且不弹退出确认；托盘「退出 Nori」与更新强制退出路径继续清理全部会话与窗口并显式 `Application.quit()`，`closeWindowCleanly("main")` 在显式模式下也主动结束进程。

### 测试与验证
- `App.test.tsx`：**17 passed**，主窗口关闭用例改为验证「空闲/有前台子进程时均只隐藏到托盘、不关窗不杀任务；显式 `quitNori` 才关窗并终止会话」。
- `DesktopFeatures.test.tsx --target windows --headless`：**3 passed**，Quake 用例新增失焦自动隐藏后设置页收起保持隐藏、再次点击重新呼出的回归断言。
- `nsh check` 通过；`DesktopFeatures` 使用真实 Windows 宿主验证 Quake 窗口与桥接调用无回归。

## [0.2.5] - 2027-01-01

> 本版本修复自绘圆角框线字符的中心线坐标错误，恢复 Rich 等工具默认圆角面板与表格边框的完整显示。

### 修复
- **圆角框线字符几何（#44）**：`ext/nori-native/src/boxdraw.rs` 的 `arc_prims()` 改为与 `box_line_prims()` 共享单元格中心线基准（`cx = w/2`、`cy = h/2`），圆角半径钳制在 `min(w,h)/2 - t/2` 内；`╭ ╮ ╯ ╰` 的横/竖线臂在中心线上与单元格边缘衔接，弧线端点精确落在两臂端点并加密采样、相邻图元重叠，消除与相邻 `─` / `│` 之间的断点与缺口。

### 验证
- `cargo test --lib`：**90 passed / 1 ignored**，新增 `rounded_corners_align_with_cell_centerlines` 校验四角线臂位于单元格中心线、弧线与两臂重叠且相邻弧线采样无间隙；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过。
- 原有框线/块元素覆盖测试保持通过，非圆角字符行为不变；截图沿用 v0.2.2 资源（本版本未重新生成截图）。

## [0.2.4] - 2027-01-01

> 本版本修复 Quake 下拉终端与窗口材质的交互问题，补齐托盘与单实例进程管理，并将关于页更新说明改为 Markdown 渲染。

### 修复
- **Quake 收起按钮（#36）**：`toggleQuakeWindow()` 改为仅按 Quake 窗口可见性切换，不再要求窗口同时处于聚焦状态；在设置页点击「收起 Quake 窗口」或焦点已回到主窗口时仍能收起可见的 Quake。
- **Quake 内 `exit` 关闭面板（#37）**：元数据刷新检测到 Quake 工作区内全部 Shell 已退出时，关闭面板并清理会话与工作区记录；再次呼出会重新创建干净的工作区与 Shell，不再停留在“进程已退出”占位层。
- **Mica 材质全局生效（#38）**：切换窗口背景材质时通过 `WindowRef.set({ backdrop })` 显式同步主窗口、Quake 面板与所有次级窗口的原生 backdrop，避免仅依赖响应式属性导致运行时切换不生效；`TerminalSurface` 的 canvas 直接订阅 `transparentBackground`，材质在实色与透明之间切换时立即重绘，终端正文也会透出全局材质且不残留旧帧；保留两阶段过渡避免实色切换闪烁。

### 新增
- **托盘菜单与单实例（#39）**：`nsh.json` 启用 `singleInstance`，重复启动时由 `Application` 的 `reopen` / `secondInstance` 事件唤起并聚焦已有主窗口；主窗口托盘图标菜单提供「显示主窗口 / 隐藏主窗口 / 新建窗口 / 设置 / 退出 Nori」，图标使用 Lucide 资源；隐藏到托盘不是关闭窗口，Quake 全局热键保持可用；退出时清理所有终端会话、次级窗口与 Quake 面板并结束进程。
- **更新说明 Markdown 渲染（#40）**：关于页使用 NSH `TextView` 的 Markdown 模式渲染 Release Notes（标题、列表、粗体、行内代码与代码块、链接、表格），支持选中复制并限制滚动区域高度。

### 验证与发布
- `nsh check` 通过（`nori-native` 编译与类型检查无错误）。
- `App.test.tsx` **17 passed**、`WorkspaceFeatures.test.tsx` **3 passed**、`DesktopFeatures.test.tsx --target windows` **3 passed**；Quake 用例补充验证失焦状态下可收起、Quake 内执行 `exit` 后面板关闭且可重新呼出。
- 截图沿用 v0.2.2 版本资源（本版本未重新生成截图）；ADR-040 记录本轮决策。

## [0.2.3] - 2027-01-01

> 本版本收口 v0.2.3 两个条件调研（#16、#17）并发布调研文档与结论；调研脚本、文档与基础代码已随 v0.2.1 进入仓库，本版本完成里程碑验收、路线图更新与版本发布。

### 调研结论
- **Sixel / Kitty 图形协议（#16）：暂不可行，后移 0.3.x。** 审查 NSH 0.12.0 源码确认 `Painter::draw_image/draw_image_part` 只接受 URI，`CanvasImage { uri }` 无像素缓冲或纹理句柄；Windows 后端通过异步 `load_images -> image::load_bitmap -> ID2D1DeviceContext::DrawBitmap` 缓存位图，没有同步 RGBA 上传或可失效纹理接口，`Painter::render` 仅支持离屏 PNG（headless 不可用）；`vt.rs` 对 DCS/APC 载荷直接丢弃，网格没有图像占位模型。以每帧重编码 PNG/data URI 的方式模拟在延迟、内存、滚动裁剪与 DPI 同步上均不可接受。完整证据、影响评估与 0.3.x 前置条件见 `docs/spike/16-sixel-kitty-painter-texture.md`。
- **连字与固定字符网格（#17）：0.2.x 不启用，后移 0.3.x。** 新增 `scripts/spike/ligature-probe.tsx` 在 NSH 0.12.0 真实 Canvas 上实测 Consolas / Cascadia Code / Cascadia Mono（14px）的 `measureText`：单格 7.7px，`==` 15.4、`===` 23.1、`->` 15.4、`==>` 23.1、`!=` 15.4、`&&` 15.4、`:::` 23.1，所有样本 `width / (单格 × 字符数)` 均为 **1.0000**；NSH Canvas 字体 API 没有 `font-feature-settings` / `liga` / `calt` 开关，`surface.rs` 固定按 `start * cell_w` 定位 run，光标/选区/搜索/IME 全部基于格坐标。强行按连字簇重排会破坏这些映射，按颜色/高亮拆 run 还会让同一文本漂移。详细数据表、备选方案与 0.3.x 前置条件见 `docs/spike/17-ligatures-grid-alignment.md`。
- **不交付半成品**：本版本不修改 VT 解析器与终端绘制路径，不新增受限的实验开关；两个方向均后移到 0.3.x，待上游 NSH 暴露所需能力后再评估。

### 修复
- **MSIX 自更新应用重启**：更新部署完成后若系统未自动唤起新包进程，更新器显式重启更新后的 MSIX 包，避免停在“正在安装更新”。部署等待仍保持有界轮询与超时中文报错，不无限卡在“更新中”。

### 移除
- **MSIX Update E2E 工作流与脚本**：删除 `.github/workflows/msix-update-e2e.yml` 与 `scripts/test-msix-update-e2e.ps1`，并清理 README / STATUS / 路线图中的相关说明；MSIX 应用内自更新实现与签名校验保留。

### 验证与发布
- 调研探针 `scripts/spike/ligature-probe.test.tsx` 在真实 Windows target 上通过（约 3m7s，输出实测 JSON 并转写到 `docs/spike/17-ligatures-grid-alignment.md`）。
- 回归基线保持：Rust 单测 89 passed / 1 ignored；`App.test.tsx` 17 passed、`WorkspaceFeatures.test.tsx` 3 passed、`DesktopFeatures.test.tsx` 真实 Windows target 3 passed。
- 官网路线图、README 与 STATUS 更新到 v0.2.3 里程碑；截图沿用 v0.2.2 版本资源（本版本未重新生成截图）。
- ADR-039 记录两个条件项结论；手工验收边界沿用 0.2.2（真实微软拼音 `WM_IME_COMPOSITION`/候选框视觉位置、多显示器与真实键盘冲突、失焦隐藏桌面交互保留手工清单）。

## [0.2.2] - 2027-01-01

> 本版本正式交付并记录 IME 候选框锚点修正（#14）与 Quake 下拉终端（#15）；相关代码基础已随 v0.2.1 进入稳定通道（Quake 默认关闭），本版本补齐功能文档、验收记录与版本说明。

### 新增
- **IME 候选框锚点与多窗口输入（#14）**：
  - 仅当前标签页焦点窗格计算并上报 IME 光标锚点；焦点切换、光标行列变化、字体族/字号/行高变化、全屏与 `onLayout` 布局变化均重新测量，锚点计入终端内边距与单元格尺寸，避免多分屏互相覆盖。
  - Rust 原生层按 `GetForegroundWindow()` 匹配当前进程 PID 的顶层窗口（多窗口不再误用第一个可见窗口），通过 `GetDpiForWindow` + `scale_ime_rect` 将逻辑点换算为物理像素后调用 `ImmSetCompositionWindow` / `ImmSetCandidateWindow`。
  - `imePositionsJson` 诊断接口返回 `found/hwnd/himcOk/anchor` 字段，便于排查输入法定位问题；新增支持边界与手工验收清单 `docs/IME.md`。
- **Quake 下拉终端（#15，默认关闭）**：
  - 设置 → 窗口与工作区新增 Quake 配置：开关（`quakeEnabled`，默认 `false`）、全局热键（`quakeHotkey`，默认 `Ctrl+反引号`）、高度比例（`quakeHeightPercent`，默认 45，范围 25–90）、铺满宽度（`quakeFullWidth`，默认开启）、失焦自动隐藏（`quakeHideOnBlur`，默认开启），并显示全局热键注册状态徽标与测试按钮。
  - 通过 NSH `Window.open` 创建 `kind: "panel"` 无边框面板窗口（隐藏标题栏、不显示任务栏按钮、不占普通工作区列表与 `maxWindows` 配额），按当前聚焦窗口所在显示器（或主显示器）的 `visibleBounds` 定位：满宽贴顶，或 70% 宽居中，高度按比例。
  - `GlobalShortcut.register/unregister` 状态机覆盖 `off / registering / registered / failed / unsupported`，注册带 2.5s 超时并在失败/超时后清理；再次触发热键、`Esc` 或失焦（开启自动隐藏时）收起面板并返回原焦点窗口。
  - 设置页配置经 Rust `sanitize()` 校验与钳制，非法/越界值安全回退。

### 测试与验收
- **Rust**：`cargo test --lib` **89 passed / 1 ignored**，包含 `ime_anchor_scales_logical_points_by_window_dpi` 与配置 Quake 字段清洗测试；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`nsh check` 通过。
- **TSX**：`WorkspaceFeatures.test.tsx` **3 passed**（含 Quake 目标 bounds 随配置/显示器变化与快捷键状态机、分屏 IME 焦点锚点）；`DesktopFeatures.test.tsx --target windows --headless` **3 passed**，其中真实 Windows target 用例 strict 断言 Quake 面板注册成功（`Ctrl+Alt+Q`）、贴顶且宽高匹配、切换显示/隐藏、不进入普通工作区列表、关闭后正常清理；`App.test.tsx` 17 passed。
- **手工验收边界（如实披露）**：真实微软拼音/TSF 的 `WM_IME_COMPOSITION` 与候选框视觉位置、多显示器与真实键盘热键冲突、失焦隐藏的桌面交互无法由当前自动化/无人值守环境代替人工点击，清单见 `docs/IME.md` 与 ADR-038，不声称已自动验证。

## [0.2.1] - 2027-01-01

### 新增
- **per-window 工作区与 session v2（#10）**：窗口级状态改为按窗口隔离的 `Workspace`（tabs / activeTab / 分屏树），全局配置/主题/字体/会话注册表保持共享；session 升级为 `{ version: 2, windows: [...] }` 并兼容迁移 v1；多窗口配额 `maxWindows`（默认 8，范围 2–12）与 `nsh.json` 窗口能力声明同步；关闭单个窗口只清理该窗口的会话，主窗口关闭仍遵循 `lastWindowClosed` 退出语义，MSIX `applying` 状态关窗直接收尾以打破更新等待。
- **标签拖拽排序与拖出（#11）**：标签栏改用 NSH 原生拖拽协议并显示插入指示线；命令面板新增左移/右移当前标签、在新窗口打开、新建窗口；`moveTabToNewWindow` 复用同一会话 id 与运行中的 PTY/滚动缓冲，达到窗口配额或 `Window.open` 失败时回滚并给出中文提示；`SplitTreeView` 改为 null-safe，修复标签移出时旧窗格回调导致的空节点崩溃。
- **命名工作区模板（#12）**：`config.json` 新增 `workspaceTemplates`（最多 32 个模板、每模板 16 个标签、每标签 1–16 个窗格），Rust 校验/去重/清洗并容错损坏配置；设置 → 窗口与工作区支持保存、重命名、删除与一键打开模板，命令面板列出模板项；缺失 Profile 回退默认并给出非阻断提示，存在前台子进程时先确认。
- **Quake 下拉终端与 IME 锚点基础（#14/#15，详见 0.2.2 说明与 ADR-038）**：Quake 默认关闭，配置/窗口/快捷键状态机与设置项随本版本进入稳定通道；IME 锚点修正与诊断接口一并纳入。
- **Windows 与工作区设置页签**：新增“窗口与工作区”页签，集中管理最大窗口数、新建窗口、移动当前标签、工作区模板与 Quake 设置。

### 修复
- **MSIX 自更新可能长期停在“更新中”**：`updater.rs` 对 `IAsyncOperationWithProgress` 的等待改为 150ms 有界轮询，超时（默认 120s，环境变量可调）或失败会写入明确中文错误并回显到关于页。
- **多窗口下共享状态串扰与标签移出崩溃**：`moveTabToNewWindow` 按来源工作区查找标签，失败时回滚状态并持久化；`SplitTreeView` 空节点安全渲染。

### 测试与 CI
- **Rust**：`cargo test --lib` **89 passed / 0 failed / 1 ignored**（新增工作区模板清洗/上限/往返/损坏容错、IME DPI 锚点等单测）；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`nsh check`（0 error / 0 warning）通过。
- **TSX / Windows target**：`App.test.tsx` **17 passed**；`WorkspaceFeatures.test.tsx` **3 passed**（标签重排/隔离/配额/模板、Quake 布局与快捷键状态、分屏 IME 锚点）；`DesktopFeatures.test.tsx` 在真实 Windows target 覆盖原生次级窗口、跨窗口移标签、v2 多窗口恢复与 Quake 面板。
- **真实 MSIX 自更新 E2E（#13）**：新增 `scripts/test-msix-update-e2e.ps1` 与 `.github/workflows/msix-update-e2e.yml`（仅在 `v*` tag 与手动触发运行，不占 PR 时间）：生成临时 `CN=Nori` 测试签名证书并仅在 `LocalMachine\TrustedPeople` 信任后清理，构建 0.2.101/0.2.102 MSIX fixture，在 127.0.0.1 提供 Ed25519 签名的 `latest.json`，验证“安装旧包 → 应用内自更新 → 自动重启”正例与“签名正确但包非法时回显错误、不卡更新中”的负例。该脚本需要管理员权限（Windows App Installer 只检查 LocalMachine 证书存储），本机非管理员会话无法完成真实 `Add-AppxPackage` 信任步骤，脚本会明确报出管理员权限要求；GitHub `windows-latest` 上由 tag workflow 执行，结果 JSON/错误/marker 作为构建产物上传。（该 E2E 工作流与脚本已在 v0.2.3 移除，应用内自更新修复保留。）
## [0.2.0] - 2026-01-01

### 新增
- **OSC 133 语义提示符（#3）**：解析 A/B/C/D 标记与退出码/`aid`，回滚与重排保留标记，备用屏隔离；命令面板与 `Ctrl+Shift+Up` / `Ctrl+Shift+Down`（`previousPrompt` / `nextPrompt`，可改键）在提示符间跳转，状态栏显示最近退出码。
- **OSC 8 超链接（#4）**：可见区超链接下划线、悬停自绘完整 URL 提示、`Ctrl+单击` 确认后经 `Term.openExternalUrl` 打开；仅允许 `http`/`https`/`mailto`，拒绝危险协议与畸形地址；普通点击保持 TUI 鼠标上报。
- **DEC 1004 焦点上报与 DEC 2026 同步输出（#5）**：会话按有效焦点发送 `ESC[I`/`ESC[O`；同步输出批次期间合并帧刷新，`CSI ? 2026 l` 或 150ms 超时后强制最终重绘，备用屏/重置清理状态。
- **框线/块元素矢量绘制（#6）**：新增 `boxdraw.rs`，U+2500–U+259F 以矢量几何直接绘制，不依赖终端字体覆盖。
- **OSC 52 剪贴板写入策略（#9）**：新增 `clipboardWrite`（`allow` 默认 / `deny`）及设置 → 行为开关，拒绝时忽略终端程序写入剪贴板请求。

### 变更
- **Auto 编码滑窗评分（#7）**：512 字节滑窗分别评分 UTF-8 与 GBK，带滞回防抖，跨块保持不完整前缀，非法字节替换为 U+FFFD。
- **全屏与 Windows 11 Snap Layouts（#8）**：标题栏窗口按钮改用 NSH `desktop={{ windowControl }}` 平台控件，最大化按钮支持系统 Snap Layouts 悬停；全屏隐藏标题栏与状态栏，`Esc`（全屏且无弹窗时会占用终端 Esc）或右上角“退出全屏”按钮退出。
- **文档**：新增 ADR-035（中英文）记录上述决策与手工验收步骤；官网指南与配置说明同步。
- **CI 触发与缓存策略修正**：PR 现在仅针对 `base=main`、非 draft 触发并取消旧运行；新增轻量 `changes` job 按改动路径分类，纯文档/官网 PR 跳过 Windows Rust/NSH 构建，只跑 Ubuntu 的 VitePress 构建与死链检查。PR 只恢复缓存不再保存，缓存仅由 `main` 上的代码运行写入；release runner 缓存预热从 `ci.yml` 拆到独立的 `release-cache.yml`（仅在依赖、打包、发布工作流变更 push 到 `main` 或手动触发），PR 不再出现被跳过的 job，tag 触发的 Release 仍按相同 key 恢复 `main` 缓存。必需检查名称保持不变。
- **CI 流水线提速与拆分（#25）**：`changes` 改用 `dorny/paths-filter@v4`，`windows-rust` 改用 `dtolnay/rust-toolchain@stable`，删除 4 处重复的 PowerShell Cargo 哈希脚本，缓存 key 改用 `hashFiles` 纳入 Rust 源码（`ext/nori-native/**`）与 `nsh.json`/`nsh.lock`；冷/热运行统一由本地组合 action `.github/actions/normalize-source-mtimes` 将全部受跟踪源文件 mtime 归一化为 2000-01-01，使 Cargo 复用已编译产物，并让 `.nsh` 的 describe/TypeScript 统计缓存与恢复文件匹配（本地二次 `nsh check` 由 74s 降至 <1s）；NSH 缓存加入 `.nsh` 恢复 TypeScript 增量与 describe 缓存。`windows-nsh` 拆为并行的 `windows-nsh-check`（`nsh check` + `nsh build`，缓存 `target\describe`）与 `windows-nsh-test`（`nsh test`，缓存 `target\debug`），并以同名门禁 job 保留 `windows-nsh (nsh check, nsh build, nsh test on real ConPTY)` 必需检查；`release-cache.yml` 触发路径覆盖 `ext/nori-native/**`/`nsh.json`/`nsh.lock`，缓存升级为 v3（保留 v2/v1 回退），runner 缓存 key 与 Release 恢复端对齐。详见 ADR-036。

### 测试
- Rust：`cargo test --lib` **86 passed / 0 failed / 1 ignored**；`cargo clippy --all-targets -- -D warnings` 通过；`nsh check` / `nsh build` 通过。`nsh test App.test.tsx --reporter default` **17 passed / 0 failed**（4m 23s，本机 pipe-fallback）；`nsh test NativeShot.test.tsx --target windows --headless` **6 passed / 0 failed**（4m 22s），重新生成 12 张 `0.2.0` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`；官网 `npm run build` 与 `node scripts/check-links.mjs`（24 页、986 个属性、553 个内部目标）通过。Win11 Snap Layouts 悬停弹层需真机手工验收。
- 提示符导航默认键位定为 `Ctrl+Shift+Up` / `Ctrl+Shift+Down`，避免占用终端程序需要的 `Ctrl+Up` / `Ctrl+Down` 按键输入。

## [0.1.11] - 2026-12-31

### 修复
- **MSIX 自更新报「更新包地址无效（HRESULT 0x80070057）」**：`apply_msix_package_update` 在 Windows 上调用 `fs::canonicalize()` 解析本地更新包路径，Rust 标准库返回的是带 `\\?\` 前缀的扩展长度路径（例如 `\\?\C:\Users\...\LocalCache\Local\Nori\cache\updates\v0.1.9\Nori-0.1.9-windows-x86_64.msix`）。旧 `path_to_file_uri()` 仅把反斜杠换成 `/`，得到 `//?/C:/...`；随后按 UNC 路径规则把第一段 `?` 当作主机名做百分号编码，生成了非法的 `file://%3F/C:/Users/...`。Windows `Uri::CreateUri` 拒绝该地址并返回 `0x80070057`，导致 MSIX 更新在下载与校验成功后仍无法安装。现改为在编码前识别并剥离 verbatim 前缀：`\\?\C:\...` → `file:///C:/...`，`\\?\UNC\server\share\...` → `file://server/share/...`，同时保留空格、`#`、非 ASCII 字符的 URI 百分号编码；关于页与日志中的失败提示仍保留原始 HRESULT 便于排查。
- **切回实色时窗口背景闪烁**：此前 `materialActive()` 与 `windowBackdropAttr` 由同一个 computed 同步翻转；当 backdrop 被移除时 NSH 合成窗口会立即改用不透明底色清屏，而新的实色表面尚未重绘，于是闪出一帧未着色底色。现 `store.ts` 将两者改为受控 signal 并由 `syncWindowBackdrop()` 两阶段切换：进入材质时先把 `<Window backdrop>` 设为 `window` / `sidebar`，待宿主完成绘制（60ms）后再让表面透明；切回实色时先重绘不透明表面，60ms 后再把 backdrop 移除为 `none`；Mica ↔ Mica Alt 仅切换 backdrop 类型；快速连续切换会取消旧定时器并按最新目标重新编排，初始加载直接应用落盘配置。
- **关闭主窗口后进程不退出、多次开关累积 Nori 进程**：直接原因是主窗口的 `Window.close()` 属于 application 级桌面命令，而 `nsh.json` 的 `capabilities` 未授予 `application`，`w.close()` 被核心访问检查拒绝（应用日志记录 `the application (...) is not granted`），`<Window>` 根节点从未移除，窗口只是隐藏；同时 NSH 的 JS 应用核心默认 `quitMode` 为 `explicit`，无窗口后事件循环也不会自行退出，导致每次开关都留下一个无窗口 `Nori.exe`。现在 `nsh.json` 的 `capabilities` 增加 `"application": true`，并保留顶层 `"application": { "quitMode": "lastWindowClosed" }`：主窗口关闭（标题栏关闭键、系统 `WM_CLOSE`、错误兜底页关闭）时先 `Term.closeAllSessions()` 再 `w.close()` 移除窗口根节点，核心发出 `DesktopCommand::Quit` 结束进程。`verify-local-packages.ps1` 新增 `portable-close-main-window-exits-process` 检查，以解压后的便携版实测启动 → 等待主窗口稳定 → 发送 `WM_CLOSE` → 5 秒内进程退出。

### 变更
- **窗口背景材质全局化到终端正文**：材质不再止步于外壳。`TerminalSurface`（`ext/nori-native/src/surface.rs`）新增 `transparent_background` 属性（TSX 传 `transparentBackground={materialActive()}`），材质激活时跳过终端画布整幅默认背景的实色填充，仅绘制非默认单元格底色、选区、光标与文字；`PaneView` 的 `term-input` 宿主背景在材质模式下同步切为透明。Mica / Mica Alt 从标题栏、标签栏、状态栏、窗格标题一直透出到终端正文；设置卡片、菜单、命令面板与弹窗仍保持实色以确保可读性。实色模式下终端渲染与旧版一致。设置页材质说明同步更新。

### 升级说明
- **MSIX 0.1.9 用户需手动安装一次 0.1.11**：该路径缺陷位于 `0.1.9` 自身的更新器内，无法由 `0.1.11` 从应用内自动替换；请下载 `Nori-0.1.11-windows-x86_64.msix`（或 `Nori-setup.exe` / 绿色 zip）手动安装一次，之后的应用内自更新恢复正常。Inno 安装版与便携 zip 不受影响，自更新端到端测试（`0.1.9 → 0.1.11`）5 项全部通过。

### 测试与截图
- **Rust**：`updater::tests::msix_file_uri_encodes_local_paths` 增加 `\\?\` 盘符路径、`\\?\UNC\` 网络路径与小写盘符断言；新增 `canonicalized_windows_path_produces_valid_file_uri`，在临时文件上真实调用 `fs::canonicalize()` 验证结果以 `file:///` 开头且不含 `%3F`；合计 **67 passed / 0 failed / 1 ignored**。
- **Native 端到端与截图**：`App.test.tsx` 仍为 **17 passed / 0 failed**；`NativeShot.test.tsx` 重新生成 12 张带 `0.1.11` 版本号与 `67 项 Rust 单元测试 · 17 项 Native 端到端测试` 自检文案的真实 Direct2D 截图，并同步官网 7 张截图与 `og-image.png`；新增 ADR-032（MSIX URI 修复）、ADR-033（材质全局化与防闪烁切换）与 ADR-034（关窗退出进程），并同步中英文文档与官网指南。另以打包后的 0.1.11 便携版 `Nori.exe` 实测启动 → 主窗口 `WM_CLOSE` → 进程退出，验证关窗退出修复（记录于 `VERIFICATION-0.1.11.md`）。

## [0.1.9] - 2026-12-31

### 新增
- **窗口背景材质（实色 / Mica / Mica Alt）**：调研确认 NSH 0.12.0 虽不提供整窗数值 alpha / 分层窗口调光接口，但公开支持 `WindowAttributes.backdrop`（`"window"` → DWM `DWMSBT_MAINWINDOW` 云母；`"sidebar"` → `DWMSBT_TABBEDWINDOW` 标签页云母）与 `transparent` 透明合成窗口。Nori 在设置 → 外观与字体新增「窗口背景材质」三选一卡片（带材质预览与选中态，说明文案如实写明 Windows 11 build 22621+ 要求），`AppConfig` 新增 `windowBackdrop`（`"solid"` 默认 / `"mica"` / `"mica-alt"`，Rust `sanitize()` 归一化非法值），通过 `<Window backdrop={windowBackdropAttr()}>` 响应式驱动 NSH 原生系统材质。材质激活时窗口根容器清为透明，仅标题栏、标签栏、状态栏、窗格标题、窗格间隙与设置/关于页背景按 0.72–0.78 alpha 透出系统材质，终端正文画布、输入卡片与弹窗保持实色以保证可读性与对比度；`config.json` 中旧字段 `windowOpacity` 保留以兼容既有配置但不再有可调语义。`ext/nori-native` 新增 `sys::windows_build_number()` / `sys::window_backdrop_supported()`（读取 `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\CurrentBuildNumber`，阈值 22621），并在配置状态 JSON 输出 `backdropSupported`；旧版 Windows 上自动回退实色并禁用 Mica 选项，避免出现看似生效实则空转的开关。切换即时生效、原子写入 `config.json` 并弹出 toast 反馈。

### 文档与评审修正
- **如实修正 NSH 透明度能力描述**：原 ADR-013、README/STATUS、官网特性/FAQ/配置指南把「NSH 0.12.0 未开放整窗分层窗口 alpha 接口」写成了隐含「NSH 无任何窗口透明度能力」。现已统一改为准确表述：NSH 0.12.0 不提供整窗 0–100% 数值 alpha，但提供 `transparent` 布尔透明合成、`backdrop` 系统材质（Mica / Mica Alt / Acrylic）与视图级半透明/`opacity`；Nori 采用其中官方支持的 `backdrop` 实现窗口背景材质，并移除系统页原先那条固定 100% 的静态说明。

### 测试与截图
- **Rust**：配置新增 `window_backdrop_defaults_sanitizes_and_keeps_legacy_opacity_field` 单测（覆盖旧 `config.json` 仅含 `windowOpacity` 的兼容加载与非法材质值归一化），系统模块新增 `windows_backdrop_support_follows_22621_build_threshold`；合计 **66 passed / 0 failed / 1 ignored**。
- **Native 端到端**：`App.test.tsx` 新增 `window backdrop setting persists, updates the settings UI and resets to solid`（校验默认 `solid`、设置页三张材质卡存在、系统页不再出现旧静态不透明度提示、切换 `mica-alt` 与 `solid` 即时持久化到磁盘）；合计 **17 passed / 0 failed**。
- **真实 Direct2D 截图**：`NativeShot.test.tsx` 重新生成 12 张带 `0.1.9` 版本号与 `66 项 Rust 单元测试 · 17 项 Native 端到端测试` 自检文案的截图（`08-settings-light.png` 展示新的窗口背景材质卡片，单屏含配色主题 + 背景材质 + 字体与排版开头），官网同步 7 张截图与 `og-image.png`；新增 ADR-031 并同步中英文 README/STATUS/ARCHITECTURE/DECISIONS/官网指南。

## [0.1.8] - 2026-12-31

### 修复
- **鼠标无法完整选中终端文本**：`src/PaneView.tsx` 此前只把 `onPressDown`/`onPressUp` 当作选区生命周期，但 NSH 在真实 mouse 拖拽时同时派发 mouse 类型的 touch 事件（`onTouchStart/Move/End`，坐标为命中子视图相对值）与 `onMouseMove`（`pressedButton="left"`），并且拖拽超过 press slop 后会提前触发 `onPressUp`。原 `onPressUp` 无条件调用 `Term.selectionEnd()`，Rust 侧随即清空 `sel_anchor`，导致后续 `selectionUpdate` 全部失效——用户刚拖出一小段选区就被冻结，无法跨行完整选中。现引入 `dragMoved` / `touchDragging` / `pageOrigin`（由 `innerRef.measure()` 获取页面原点，将 touch 的 `pageX/pageY` 换算为终端局部坐标）与统一的 `finishSelection()`：`onPressUp` 仅在「按下后未移动」的普通点击时收尾，真实松开由 `onMouseUp` / `onTouchEnd` / `onTouchCancel` 最终确定；`onMouseMove` 在拖拽结束且指针回到视图（`pressedButton !== "left"`）时也会收尾，避免松开在视图外导致选区悬空。双击选词与 Shift 扩展选区会重置拖拽状态。回归测试在无头环境拖拽跨多行并校验完整 36 字符行内容与 Escape 清空选区。
- **MSIX 自更新卡在「更新中」且未实际更新**：原 `ext/nori-native/src/updater.rs` 的 MSIX 分支通过隐藏 PowerShell 子进程执行 `Add-AppxPackage -Path <staged>.msix`，随即直接返回。子进程继承当前包身份，Windows 部署栈会以「包正在使用」拒绝安装，而主进程既不等待也不读取结果，UI 状态永远停留在 `applying`（「正在安装更新…」），应用也不会重启。现按微软非商店 MSIX 自更新文档改为进程内调用 Windows 部署 API：先 `RegisterApplicationRestart(null, 0)`（非 UWP 包更新后自动重启的前提），再通过 `PackageManager::AddPackageByUriAsync` + `AddPackageOptions`（`ForceTargetAppShutdown` / `ForceAppShutdown`）安装已验证的本地 `.msix`（`path_to_file_uri` 正确百分号编码空格、`#`、非 ASCII 与 UNC 路径），同步等待 `IAsyncOperationWithProgress` 完成并检查 `DeploymentResult.ErrorText/ExtendedErrorCode`；任何失败都会回写到更新状态 `error` 并在关于页显示具体原因（`更新失败：…`），不再无限卡住。部署成功（或在部署触发关闭后由系统重启）自动退出并复用既有退出清理；移除 `build_msix_script`。`UpdatePlan::MsixPackageUpdate` 契约保持不变（不覆盖沙箱 exe、走系统包管理部署）。
- **MSIX 安装下「编辑 config.json」提示文件不存在**：MSIX 桌面桥应用对 `%APPDATA%\Nori`、`%LOCALAPPDATA%\Nori` 的写入会被系统透明重定向到 `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`；而设置页把逻辑路径 `%APPDATA%\Nori\config.json` 传给外部 `notepad.exe`，记事本不是打包进程、没有虚拟化视图，因此找不到真实文件。`ext/nori-native/src/paths.rs` 新增 `resolve_with_msix()` 与 `sys::package_family_name()`（`GetCurrentPackageFamilyName`）：非便携且具备包身份时直接把配置/会话、日志与缓存解析为上述 `LocalCache` 物理路径并写入 `AppPaths`，设置页显示真实路径，记事本与打包应用看到同一份文件；未打包的标准版与便携版路径解析保持不变，老 MSIX 用户此前被虚拟化写入的数据位于同一物理位置，可无缝沿用。

### 变更
- **更新状态文案**：关于页 `applying` 状态改为「正在安装更新，应用将自动重启…」，`error` 前缀由「更新检查失败：」改为更通用的「更新失败：」（MSIX 部署被拒绝、下载/校验失败均使用同一状态位）。
- **测试与截图**：Rust 单测新增 `paths::tests::msix_mode_resolves_physical_localcache_paths`、`updater::tests::msix_file_uri_encodes_local_paths`（共 **64 项**通过、1 项既有 ignored）；`App.test.tsx` 新增「mouse drag selects text across multiple terminal rows and Escape clears it」回归用例（共 **16 项** Native 端到端测试）；`testBridge.ts` 新增 `selection` / `clearSelection` 测试动作。`NativeShot.test.tsx` 重新生成 12 张带 `0.1.8` 与 `64 项 Rust 单元测试 · 16 项 Native 端到端测试` 自检文案的真实 Direct2D 截图，官网同步 7 张截图与 `og-image.png`；新增 ADR-030 并同步文档与官网指南。

## [0.1.7] - 2026-12-31

### 修复
- **浮层菜单悬停高亮不及时**：标题栏 Shell 下拉、标签页右键与终端面板右键共用的 `PopupMenu`（`src/PopupMenu.tsx`）此前同时写动态内联 `backgroundColor` 与固定 `hoverStyle={{ backgroundColor: "transparent" }}`。NSH 的 `hoverStyle` 会覆盖内联样式：指针进入某一行时 `onMouseEnter` 把 `focusIndex` 切到新行，旧行失去内联高亮，新行又被 `hoverStyle` 的透明背景盖住，导致「鼠标停在选项上整张菜单没有高亮、移出后才亮」；键盘 ↑↓ 导航时旧行还会残留悬停态。现抽出统一 `highlightBg()`（强调色 / 危险色按主题派生），`hoverStyle` 与内联 `style` 使用同一响应式条件——鼠标悬停立即高亮并熄灭旧行，键盘导航始终保持唯一高亮项，危险项使用危险色高亮。
- **终端收不到方向键等按键事件**：`src/PaneView.tsx` 的 `SPECIAL_KEYS` 只列了 `"up"`/`"down"`/`"left"`/`"right"` 短别名，而 NSH `KeyEvent.key` 使用 DOM 拼写（`"ArrowUp"`、`"ArrowDown"`、`"ArrowLeft"`、`"ArrowRight"`），`e.key.toLowerCase()` 不在集合内且 `e.code` 不以 `Key` 开头，方向键（含 Shift/Ctrl+方向键）被静默丢弃。现将四种 DOM 拼写加入 `SPECIAL_KEYS` 并保留旧短别名，Rust `encode_key` 按终端惯例输出 `ESC[A/B/D/C`，带修饰键时输出 CSI `1;<mod> A` 序列；Home/End/PageUp/PageDown/Insert/Delete/F1–F12 等原有投递路径保持不变。

### 变更
- **官网首页标题区（Hero）重做**：`website/index.md` 与 `website/en/index.md` 移除与 `LandingPage.vue` 重复的 VitePress 默认 `hero` / `features` frontmatter，改由 `LandingPage.vue` 顶部自绘完整产品头图——左侧品牌徽标（`v{版本} · 开源 Windows 原生终端`）、双行大标题（第二行主题渐变）、一段价值说明、三个等高对齐的行动按钮（下载 Windows 安装版、绿色便携版 `.zip`、阅读中文文档）、四条事实清单（Windows 10/11 x64、免管理员安装、MIT 开源、零遥测）；右侧为带圆角边框与柔光阴影的真实 Direct2D 实机截图（`01-hero-dark.png`）及图注。全宽点阵渐变背景、浅色/深色主题各自配色、中英文案完整；`≥1240px` 两栏布局（按钮与标题左缘对齐、同一水平线），`≤1239px` 单列居中并改用整块布局避免按钮折行与孤立元信息，`≤640px` 移动端按钮纵向满宽。首页内容区容器改为全宽、由各区块自行约束最大宽度，彻底避免 `100vw` 负外边距在真实滚动条下产生 8px 横向溢出。
- **测试与截图**：`App.test.tsx` 扩至 **15 个 Native 端到端测试**（新增「浮层菜单鼠标悬停立即高亮且键盘导航保持单一高亮」「终端方向键及 Shift/Ctrl 组合以正确转义序列投递」两个回归用例）；`NativeShot.test.tsx` 保持 6 个测试，重新生成 12 张带 `0.1.7` 版本号与 `15 项 Native 端到端测试` 自检文案的真实 Direct2D 截图，官网同步 7 张截图与 `og-image.png`；新增 ADR-029 并同步文档与官网指南。

## [0.1.6] - 2026-12-31

### 新增
- **专用矢量图标库（Lucide，ISC 许可）**：引入 78 个官方 Lucide SVG 到 `assets/icons/lucide/`（附 `LICENSE`），新增 `src/Icon.tsx` 统一组件（`<Image>` 渲染 + `tintColor` 按主题着色、不产生文本节点、按钮宿主保留 `accessibilityLabel`）。全面替换界面中的字符/文字符号：标题栏新建按钮与窗口三键、工具栏（分屏/命令/搜索/设置/关于）、标签页 Shell 类型图标与关闭按钮、面板头部分屏/菜单/关闭、命令面板动作图标、搜索栏与粘贴/关闭确认图标、Toast 状态图标、关于页返回与更新状态图标、设置页签/主题/预设/操作按钮与终端菜单项图标；不再使用文字字符充当图标，也不再把菜单内容的首字/首字母方块当提示图标。
- **本机已安装字体选择器（`src/FontPicker.tsx`）**：设置 → 外观与字体新增可视化字体选择卡。Rust 通过 DirectWrite `GetSystemFontCollection` 枚举系统全部字体家族（过滤 `@` 竖排别名、Wingdings/Webdings/Symbol/Marlett/Segoe UI Symbol/MDL2/Font Awesome/Material 等符号图标字体名与 `IsSymbolFont` 字库，用 `IDWriteFont1::IsMonospacedFont` 结合中英文等宽字体名判定等宽），导出 `Term.installedFontsJson()`。选择器支持搜索（非空关键字跨全部本机字体匹配，不受等宽筛选限制）、「等宽 / 全部」切换、实时样张预览（`Aa 0123 {} => 中文终端 ABC`）、刷新与一键清空搜索、无匹配空态（单次最多渲染 64 行），点选后自动补齐拉丁/CJK 回退链（`Consolas, Cascadia Mono, Microsoft YaHei, monospace`）并立即应用到所有窗格、原子写入 `config.json`；常用等宽预设一键选用，手动输入字体栈折叠在「手动输入字体栈（高级）」中。Rust 新增 3 个字体枚举/过滤/回退单测（共 **62 项**通过）。
- **元素级悬停提示**：新增 `src/ui.tsx` 的 `tip(text, placement)`，统一用 `nsh/base` `<Tooltip>` 元素承载悬停气泡（标题栏窗口按钮、工具栏、面板头按钮、搜索栏按钮、字体选择器按钮等），不再出现字符串传给 `tooltip` 的运行时警告。

### 变更
- **分屏窗格拖拽调整大小**：`src/SplitTreeView.tsx` 移除放在 `renderHandle` 里的百分比子 `View`（该自定义节点挂载于无确定交叉轴尺寸的 holder 中，`width/height: 100%` 与 `flex:1` 会解析为 0×0，导致手柄在渲染树与测试命中树中都不可见/找不到），改用 `ResizablePanelGroup` 原生手柄宿主：设置 `handleAccessibilityLabel`（`拖动调整分屏 <分支id>`）、`handleClass`（悬停/拖动/键盘聚焦时强调色轨道高亮）与 `handleThumbClass`（20×3px 圆角指示条，悬停/拖动时显现）。原生手柄宿主自带宽抓取带、`role="splitter"`、拖拽触摸捕获、行列缩放光标、方向键步进与双击恢复初始比例；`onResize` 比例经 `0.15–0.85` 夹紧后由 `Term.splitTreeRatio` 写回二叉分屏树、实时同步 ConPTY/屏幕网格行列并持久化工作区，拖动全程不重建 Shell 会话。端到端测试覆盖同一标签内横向（row）与纵向（column）两个方向分隔条的真实鼠标拖拽与 `cols`/`rows` 同步增大断言。
- **浮层菜单视觉统一**：`src/PopupMenu.tsx` 改为 26px Lucide 矢量图标列 + 文案 + 命令描述/「默认」徽标/等宽快捷键提示；Shell 配置不再用名称首字母/首字方块作为图标，PowerShell/WSL/cmd/Python 等由 `profileVisual` 映射矢量图标与主题色；菜单项文本干净，不再混入图标字符。
- **Toast 不再拦截点击**：`src/Overlays.tsx` 的 `ToastBanner` 外层定位容器与卡片均设 `pointerEvents: "none"`（纯视觉状态反馈，`role="status"` 保留读屏播报），底部弹出的「终端字体已切换」等提示不再遮挡或吞掉设置页控件的鼠标点击。
- **官网排版与对齐**：下载三卡底部操作区用 `margin-top: auto` 压到底部并对齐，三个主下载按钮与次级链接行在不同说明文字行数下严格水平对齐；英文次级链接改用短文案（完整文件名放 `title`），避免单行不换行溢出；`901–1024px` 区间 VitePress 内容区变窄，3 张下载卡直接纵向单列展示（下载卡 >1024px 保持整齐 3 列、≤1024px 单列；特性支柱与快捷键网格在 ≤1024px 为整齐 2 列）；Hero 三个动作按钮固定 46px 同高并在手机窄屏纵向满宽对齐；官网截图预览新增第 7 个页签展示 `12-font-picker.png`（本机字体选择器展开态），首页 feature 与特性支柱文案同步图标体系、分屏拖拽与字体选择器。
- **测试与截图**：`App.test.tsx` 扩至 **13 个 Native 端到端测试**（分屏用例强化为横+纵双方向拖拽断言；新增图标/菜单/FontPicker 综合断言用例）；`NativeShot.test.tsx` 扩至 **6 个测试、12 张真实 Direct2D 截图**（更新 shot 02 拖拽选择器与断言，新增 `12-font-picker.png`），官网同步 7 张截图与 `og-image.png`；新增 ADR-027 并同步 README、架构文档与官网中英文指南。

### 修复
- 修复分屏分隔条自定义手柄在 NSH 渲染树中尺寸塌缩为 0×0、无法正常拖动调整分屏大小的问题。
- 修复字符串 `tooltip` 打印 `` `tooltip` takes an element `` 警告且悬停不显示提示的问题。
- 修复底部 Toast 提示条覆盖设置面板控件导致鼠标点击被拦截的问题。
- 修复官网 `901–1024px` 宽度下第三张 MSIX 下载卡孤立换行，以及桌面端三卡主下载按钮因文案行数不同呈阶梯错位的问题。

## [0.1.5] - 2026-12-31

### 新增
- **统一自绘浮层菜单（`src/menu.ts`、`src/PopupMenu.tsx`）**：标题栏 Shell 下拉、标签页右键与终端面板右键共享同一套 `PopupMenuHost` 浮层——圆角卡片、图标块、Shell 命令描述/「默认」徽标、快捷键提示、危险动作着色、禁用态与 hover/active/键盘焦点态；支持 `↑`/`↓` 循环选择、`Enter` 执行、`Esc`/点击遮罩/右键关闭，并按窗口边界自动 clamp；终端菜单「复制」按是否有选区禁用。移除对 NSH 原生 `Menu.popup` 的依赖，不再出现与深色主题割裂的原生白底菜单。
- **关于页自定义 GitHub 镜像源**：新增配置项 `updateMirrorUrl`（`src/types.ts`、`ext/nori-native/src/config.rs`）与关于页「GitHub 镜像源（可选）」输入框、保存/清空/恢复官方源按钮；支持 `https://` 镜像前缀（如 `https://ghproxy.net/`，自动补尾 `/`）、含 `{url}` 的 URL 模板（原地址百分号编码）与完整 `latest.json` 清单地址。保存时由 Rust 后端校验并拒绝非法地址（中文错误提示），关于页同步显示下次检查更新生效的签名校验说明。
- **真实 HTTPS 回归测试**：Rust 新增 `updater::tests::live_https_fetch_uses_system_tls_backend`（`#[ignore]`，可手动运行验证系统 TLS 与 Pages 清单可达）。

### 变更
- **标题栏与窗口按钮**：`+` 与下拉箭头合并为同一圆角按钮组（窄窗口自动隐藏「新建」文字与箭头），最小化 / 最大化（还原）/ 关闭改为几何矢量自绘按钮，悬停与键盘聚焦反馈统一，关闭按钮悬停使用危险色并自动选择对比前景；最大化/还原图标随窗口模式切换保持同步。
- **窗口关闭流程**：`Window` 设置 `closeOnPress={false}` 并统一由 `onClosePress` → `requestWindowClose()` 处理；空闲时先释放全部会话再 `w.close()`；存在运行中的前台子进程时弹出窗口级关闭确认框（「退出 Nori 并终止运行中的任务？」），取消不终止任何进程，确认后释放会话并关窗。`registerMainWindow()` 保存主窗口引用，避免关闭回调中 `currentWindow()` 失效。
- **终端内容留白**：`term-input` 容器增加左 12 / 右 4 / 上 10 / 下 8 px 内边距，Direct2D 文本不再紧贴面板边框；`fitGrid` 按扣除内边距与滚动条宽度后的区域计算行列，`posToCell`、`updateImePosition` 与 IME 预览位置同步偏移，选区与候选框锚点保持准确。
- **更新请求 TLS 后端**：`updater.rs` 的 `http_agent()` 显式挂载 `ureq::native_tls::TlsConnector`（Windows 走系统 SChannel），修复 `ureq 2.x` 的 `native-tls` feature 仅提供适配器而导致的 `Unknown Scheme: cannot make HTTPS request because no TLS backend is configured`。
- **多源更新回退**：清单按「官方主源 → 自定义镜像 → 官网 Pages 镜像」顺序去重尝试，资产按「清单内官方 URL → 自定义镜像改写 URL」逐个尝试；每个源独立下载到 `.part` 并校验大小与 SHA-256，失败清理临时文件并记录原因，全部失败时汇总中文错误；Ed25519 清单签名与资产哈希验证语义保持不变。
- **文档同步**：README、架构文档、ADR-026、配置参考与「自更新与隐私」指南（中英文）同步自绘菜单、终端留白、更新 TLS 修复与自定义镜像写法。

### 修复
- 修复点击标题栏关闭按钮无响应的问题（此前依赖 `currentWindow()` 与 `Window` 默认关闭路径，确认框的 window 分支只关闭会话未关窗）。
- 修复「检查更新」始终失败并提示 `no TLS backend is configured` 的问题（主源与 Pages 镜像均受影响）。
- 修复浅色/深色主题下终端首行与左侧文本紧贴面板边框的问题。
- 修复标题栏 `+`/`▾` 与中文工具动作、窗口三键比例和图标风格不统一，以及 Shell 下拉与终端右键菜单为原生白底菜单的问题。

## [0.1.4] - 2026-12-31

### 新增
- **统一设计系统原语**（`src/ui.tsx`）：新增 `Btn`（primary / secondary / ghost / danger / dangerGhost）、`IconBtn`、`ToolButton`、`Badge`、`Kbd`、`ToggleSwitch`，以及 `withAlpha`、`luminance`、`contrastRatio`、`contrastText` 对比度工具；全部按钮、主题卡片、设置页签、标签页、开关与浮层操作复用同一套悬停/按下/键盘聚焦态（`focusVisible`）与语义名称，Enter/Space 可激活。
- **WCAG AA 文字对比度守卫**：调整 `themes/palettes.json` 中八套主题的 UI 配色（正文、次级、弱化文字、强调色、强调底色、语义色与按钮文字），并在 Rust `palette.rs` 新增 `every_palette_ui_meets_wcag_aa_text_contrast` 单测，逐主题断言 16 组前景/背景配对（正文 ≥ 7:1、弱化文字与语义色 ≥ 4.5:1）；强调/危险按钮文字由 `contrastText()` 自动选色。
- **局部说明与状态徽标**：关于页将原始 `transportInfoJson` 解析为「传输通道 / 回退原因」中文信息块，并用「原生 ConPTY / 兼容模式 / 运行信息」徽标标示；更新状态按语义着色；设置页配置提示条改为警告色并加左侧强调线；toast 增加 info / success / warning / error 语义色调与圆点前缀。
- **中文优先文档与发布模板**：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 全部以中文为主版本，英文版保留为 `*.en.md` 次要版本并在文首互链；`README.zh-CN.md` 保留为指向 `README.md` 的短指针；`scripts/make-release-notes.mjs` 改为生成中文优先 Release Notes（下载表、SmartScreen 与 MSIX 证书说明、自更新说明、校验命令），并以 `<details>` 附英文摘要；新增 ADR-025 记录本轮设计系统与中文优先策略。

### 变更
- **标题栏、工具栏与状态栏**：工具栏动作由 `>_` 改为清晰的中文名称「分屏 / 命令 / 搜索 / 设置 / 关于」并补充分隔线；`+`、下拉、最小化/最大化/关闭改为带悬停反馈的图标按钮，关闭按钮悬停时自动切换为可读对比色；标签页选中区与关闭按钮拆为兄弟按钮（避免嵌套），家目录标签显示 Shell 配置名、非家目录显示目录叶名；状态栏增至 26px、统一 11px 字号与竖线分隔，窄窗口家目录显示 `~`。
- **命令面板**：每次打开重置选中项；键盘上下移动时列表自动滚动保持选中行可见；行高 56px，头部显示结果计数，底部新增「↑↓ 选择 / Enter 执行 / Esc 关闭」快捷键提示；空态提供搜索图标与引导文案；关闭时统一清空查询。
- **搜索栏**：计数区域固定 46px 宽并右对齐（0 结果使用危险色），消除输入抖动；`Aa`/上一个/下一个/关闭改为 26px 带悬停/按下反馈的按钮并补充可访问名称；增加分隔线。
- **多行粘贴确认条**：重做为居中 680px 卡片，显示「共 N 行」与「目标：<Shell 名>」徽标、内容预览（最多 3 行）与 `Esc` 取消提示；Rust `paste_preview` 保留真实换行、tab 转空格、去尾随空行、220 字符截断加 `…`，不再用 `⏎` 控制符拼接。
- **关闭确认框**：支持点击遮罩判断为取消；Esc 取消 / Enter 仍关闭；危险按钮使用自动对比色前景。
- **欢迎卡片**：四组快捷键改为 `Kbd` 键帽 + 文案两列网格，不再挤在 11px 单行；保留「知道了」与自动收起行为。
- **设置中心**：主题区改为 176×92 卡片与 `role="radio"` 语义，统一 5+4 网格并显示选中 2px 边框与对比色对勾，卡片标题按终端背景亮度选色；说明文案注明内置主题均通过 WCAG AA 校验；开关改为 `ToggleSwitch`（role switch、可聚焦）；Shell 配置编码改为 utf8 / gbk / auto 三段分段控件直接切换；默认配置不再渲染无意义的「设为默认」按钮；添加配置区改为内嵌卡片；按钮统一使用设计系统按钮（含 focus/hover/active）；字体/字号与回滚范围提示保持与 Rust 一致。
- **关于页**：卡片与 Hero 重新排版，右上角徽标与装饰圆统一；按钮恢复自然宽度不再整行拉伸；诊断信息改为三个内嵌信息块（数据目录 / 日志目录 / 终端传输通道）并显示回退原因；项目仓库与官网链接补齐。
- **面板与分屏**：面板标题栏增至 30px，「管道后备」改为 17px 警告色小徽标；IME 预览条加强调色圆点与「IME 输入中」标签；退出占位由顶部通栏改为全遮罩居中卡片（420px），提供「重启 Shell」主按钮与「关闭面板」按钮并显示退出码徽标；分隔条拖拽线加粗至 2px 便于辨认。
- **空态与错误兜底**：无会话空态卡片宽度 500px，使用 Badge 与主/次按钮；错误兜底按钮统一为可聚焦设计系统按钮。
- **官网首页与样式**：首页主/次按钮统一对比度变量并补齐 `:focus-visible` 焦点环；截图切换补全 `role="tablist" / "tab" / "tabpanel"` 与左右方向键/Home/End 切换；每张下载卡片补带版本号文件、`SHA256SUMS.txt` 与 `Nori.cer` 链接；移动端按钮撑满、截图切换动画遵循 `prefers-reduced-motion`；文档页补充链接焦点环与长链接换行；截图说明同步「八款主题通过 WCAG AA 校验」。

### 修复
- 修复关闭按钮悬停红底时文字/图标仍为弱化色导致对比度下降的问题。
- 修复设置页主题卡片高度/选中态不一致、主题卡标题在 Solarized Light / Tokyo Night 等主题下对比度不足的问题。
- 修复关于页按钮被列布局拉伸成整行、原始 JSON 直接暴露给用户的问题。
- 修复命令面板重开后仍保留上次选中项的问题。
- 修复搜索栏计数变化导致输入框/按钮抖动的问题。
- 修复自定义按钮缺少键盘聚焦样式（`focusVisibleStyle`）的问题。
- 修复关于页「回退说明」重复显示 Win32 错误码的问题（`windows::core::Error` 已自带 `(0x…)` 错误码，不再二次拼接）。

## [0.1.3] - 2026-12-31

### 变更
- **会话恢复可靠性**：恢复的标签与分屏面板改用全新的 `tN`/`pN` 标识（此前首个新标签会复用 `t1`，可能与已恢复的 key/pane id 冲突）；重复的已恢复 id 会重新生成；每个保存的标签独立恢复，单个损坏或无法启动的标签会被跳过（并关闭其已创建的部分会话），而不是丢弃整个工作区。
- **回滚上限在所有入口即时生效**：从磁盘重载配置时同步更新已运行会话的回滚上限，与设置页按钮及保存配置的即时生效行为一致；UI 范围与 Rust 完全一致（字号 8–48 px、行距 1.0–2.2、回滚 100–200000、缩放 8–48）。
- **配置净化**：`AppConfig::sanitize` 清理 Shell 配置字段、丢弃空命令与重复 id、所有配置非法时回退自动探测、规范化编码别名（`UTF-8`/`GB2312`/`cp936` → `utf8`/`gbk`/`auto`），未知主题 id 重置为 `system`。
- **设置页打磨**：设置与关于页内容列在宽窗口居中；「立即检查更新」改为打开关于/更新页而非仅弹 toast；关于页按可应用更新状态集合突出主按钮；标题栏多标签时安全裁剪不再压到工具栏。
- **快捷键校验**：快捷键 JSON 编辑器拒绝未知动作、格式错误的组合（如 `crtl+shift+t`）与重复绑定并给出具体内联错误；空字符串表示停用绑定；保存后草稿归一化回持久化配置。
- **新建 Shell 配置**：启动参数支持单/双引号与反斜杠转义（带引号的值保持为一个参数）；编码校验并规范化（接受 `utf8`/`gbk`/`auto` 别名，拒绝不支持的值）；非 ASCII 配置名生成安全的 `custom-shell-…` id。
- **粘贴保护安全性**：确认条标出目标 Shell 名称；切换标签/面板、分屏或关闭目标时取消并丢弃待确认粘贴；新的粘贴会取代旧的待确认项，不再残留缓冲内容。
- **搜索栏状态**：重新打开搜索会重新应用上次查询与计数，不再显示过期结果；切换标签会关闭搜索栏并正确清理高亮。
- **文档准确性**：修正回滚导出扩展名（`.txt`）、FAQ 状态栏传输标签（`管道后备` / `ConPTY`），补充 UI 范围、引号参数、绑定校验与粘贴确认上下文取消说明。

### 修复
- **重启 Shell 失败不再毁掉面板**：先成功拉起替换进程再替换活跃会话，因此配置/可执行文件出错时原 Shell 保持存活可用。
- **设置页 toast**：重置/重载/应用显示/设默认/添加配置不再用无条件成功 toast 覆盖错误或准确提示；重置或磁盘重载后外观/快捷键草稿会重新同步，避免之后「应用」把旧值写回。
- **关闭确认框键盘陷阱**：终端持有焦点时 Escape 取消、Enter 确认；模态打开期间不再向 Shell 泄漏按键，全局快捷键暂停。
- **其他可靠性**：元数据缺网格尺寸时状态栏显示 `—` 而非 `undefined×undefined`；命令面板未知 `theme:` id 以中文 toast 拒绝而非保存未知主题。

## [0.1.2] - 2026-12-31

### 变更
- **中文优先文档官网**：默认站点 `/nori/` 提供简体中文首页与指南；英文站点迁至 `/nori/en/` 并保留导航语言切换；旧 `/nori/zh/` 书签重定向到 `/nori/`。
- **中文优先安装器**：Inno Setup 向导内置官方 Inno Setup 6.5+ 简体中文消息文件（`installer/ChineseSimplified.isl`）作为首选语言，英文为第二语言（`ShowLanguageDialog=auto`：中文 Windows 自动中文，其他系统语言弹出选择）。
- **官网版本单一来源**：下载标题与导航版本徽标由 `website/package.json` 注入（`__NORI_VERSION__`）而非硬编码；发布说明默认版本取自 `nsh.json`，Full Changelog 链接由上一个 CHANGELOG 节推导。
- **中文优先运行时文案**：Rust 核心剩余英文用户错误（配置损坏警告、配置校验、会话查找、粘贴/导出、PTY 启动/读写错误）中文化。状态栏显示 `ConPTY` / `管道后备` 与 `UTF-8` / `GBK`；所有更新状态均有中文标签；退出占位卡显示配置的关闭面板快捷键。
- **官网打磨**：修复 `.nori-pillar` 排版（标记使用 `h3/p`，CSS 却原指向 `strong/span`），为下载卡、快捷键网格、截图标签与 Hero 增加窄屏/移动端断点；每页输出 canonical 与 `hreflang`（`zh-CN`、`en`、`x-default` → 中文）。

### 修复
- **设置快捷键列表**显示配置的真实快捷键或「未绑定」，不再显示动作 id（如 "Newtab"）；保存不再重复弹 toast。
- **Shell 启动失败不再崩溃 UI**：启动、新建标签、分屏或重启时 `Term.createSession` 失败会被捕获，以中文 toast 提示，并展示可恢复的「没有可用的终端会话」空态（可新建标签或打开 Shell 设置）。
- **退出占位卡 Enter 重启**按承诺工作（此前仅按钮有效）；点击卡片可聚焦，聚焦的终端输入按 Enter 也能重启。
- **终端键盘/IME 焦点**落在交互输入 `term-input` 上而非外层 pane，使硬件按键与系统 IME 组合到达目标视图；终端视图全局快捷键以 `when: "always"` 绑定（设置/关于与输入浮层为 `notEditing`），`Ctrl+F`、`Ctrl+Shift+T` 等保持有效。
- **从磁盘重载配置**不再总是报失败：Rust 重载命令返回 `ok: true`，UI 重载后重新应用主题配色；由损坏配置恢复测试（横幅 + toast + 重置）验证。
- **确定性测试**：`App.test.tsx` 在 `beforeAll`/`afterAll` 重置持久化配置，并覆盖快捷键显示、损坏配置重载横幅、损坏 Shell 启动失败与无会话空态。
- **配置损坏警告**在启动时（toast）和设置页（提示横幅）展示，不再被静默丢弃；重置默认后清除。
- **欢迎卡片**显示用户实际快捷键；字体预设不再重复 `Microsoft YaHei`；关闭活动标签后聚焦滑入原位置的标签（末尾则前一个）；命令面板选择在 40 个可见行内环绕；多行粘贴说明文案不再把 `ESC[201~` 示例吞成控制字符。

## [0.1.1] - 2026-12-31

### 变更
- **全链路统一品牌名**：GitHub 仓库由 `tiramission/myterm-nsh` 更名为 [`tiramission/nori`](https://github.com/tiramission/nori)，官网迁至 `https://tiramission.github.io/nori/`（VitePress base `/nori/`），应用 / MSIX 标识统一为 `io.github.tiramission.nori`（`nsh.json` 的 `id` 与 `windows.identityName`），本地开发路径文档统一为 `C:\dev\nori`。
- **更新器与发布工具端点**：主清单 URL 改为 `https://github.com/tiramission/nori/releases/latest/download/latest.json`，回退镜像为 `https://tiramission.github.io/nori/latest.json`，清单/发布说明/发布工作流 URL 全部指向 `tiramission/nori`。
- **版本号动态来源**：`TERM_PROGRAM_VERSION` 与 `nativeEngineInfo()` 改用 Rust `CARGO_PKG_VERSION`，不再与包版本漂移。
- **发布说明链接**：修正 Full Changelog 链接模板；现在指向有效的 compare 或 tag URL。

### 迁移说明
- **MSIX 标识变更**：`0.1.0` MSIX 使用 `io.github.tiramission.mytermnsh`；`0.1.1` 起为 `io.github.tiramission.nori`。若安装过 `0.1.0` MSIX，请在安装 `0.1.1` 前执行一次 `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage`。`%APPDATA%\Nori` 配置保留。
- **既有 `0.1.0` 便携/Inno 安装**：它们检查旧 `myterm-nsh` 清单 URL，GitHub 会自动重定向到 `tiramission/nori`；升级到 `0.1.1` 后客户端直接使用新的 `nori` 仓库与 `/nori/` 镜像端点。

## [0.1.0] - 2026-12-31

### 新增
- **原生 Windows 终端核心（NSH 0.12.0 Native 后端）**：通过 Rust `#[component] TerminalSurface` 画布以 Win32 + Direct2D/DirectWrite 渲染——没有 WebView DOM 网格，也没有 GPUI/TUI 回退目标。
- **ConPTY 与自动管道回退**：可用时使用 Windows ConPTY；OS 控制台驱动不可用时自动回退到重定向 Win32 管道并托管 PowerShell REPL 引导。支持 `pwsh`（PowerShell 7）、`powershell.exe`、`cmd.exe` 与自动探测的 WSL 发行版，以及自定义 Shell 配置（命令、参数、工作目录、环境变量覆盖）。
- **Rust VT / ANSI 引擎**：16/256/真彩色（`38;2` / `48;2`）、粗体/斜体/下划线/反色/暗化/闪烁/删除线、光标形状与可见性（DECSCUSR）、application cursor/keypad、bracketed paste（`2004`）、副屏（`1049`/`47`）、滚动区域（`DECSTBM`）、回滚环形缓冲、OSC 0/2 窗口标题、OSC 7 工作目录、OSC 52 剪贴板、OSC 8 超链接、DSR/DA 应答、SGR 鼠标上报（点击/拖拽/滚轮）。
- **编码与 CJK 处理**：UTF-8、GBK/CP936 与 `auto`（UTF-8 优先、GBK 回退）在 VT 解析前解码，老旧 `cmd` 工具（`ipconfig`、`ping`）清晰显示；CJK 宽字符单元格、组合字符、含微软雅黑 / Segoe UI Emoji 回退的等宽字体栈。
- **工作台界面（TSX + signals）**：
  - 多标签工作区（`Ctrl+Shift+T`、`Ctrl+Tab`、`Ctrl+Shift+Tab`），实时标题/cwd，关闭活跃子进程二次确认。
  - 水平（`Ctrl+Shift+D`）与垂直（`Alt+Shift+D`）递归分屏，可拖拽分隔条，Rust 二叉分屏树，方向键焦点切换（`Alt+方向键`）。
  - 命令面板（`Ctrl+Shift+P`），对所有工作台动作与配置模糊过滤。
  - 回滚搜索（`Ctrl+F`），区分大小写、上/下一个匹配与高亮绘制。
  - 右键上下文菜单（复制、粘贴、粘贴选区、全选、清屏、分屏、关闭、设置）。
  - 选区与剪贴板：拖拽选择并智能裁剪尾部空白、双击选词、`Ctrl+Shift+C`/`Ctrl+Shift+V`、智能 `Ctrl+C`（有选中复制、无选中发 `^C`）与智能 `Ctrl+V`。
  - 多行粘贴保护：内联确认条（预览、确认或取消），ConPTY 支持 bracketed paste。
  - 设置中心（`Ctrl+Alt+S`）：字体/字号/行距、8 套主题（深/浅/跟随系统）、光标样式与闪烁、默认配置、回滚上限、粘贴确认、快捷键编辑、资源管理器右键菜单开关、自动更新开关；即时生效与 JSON 持久化，损坏配置自动恢复。
  - 会话恢复（标签、分屏布局、工作目录、配置）、首次欢迎卡、关于页（构建信息、开源许可清单、诊断复制、更新检查）、结构化文件日志、全局错误边界与恢复动作。
- **配置与编码辅助**：自动探测 Shell（`pwsh`、Windows PowerShell、`cmd`、WSL 发行版）。
- **分发与 Windows 集成**：三种包格式（免 UAC 的每用户 Inno Setup 安装版与 HKCU 资源管理器右键菜单、带 `portable.flag` 数据隔离的绿色 `.zip`、自签名 MSIX）、Shell 退出占位卡 Enter 重启、`--cwd` 命令行支持。
- **自更新**：Ed25519 签名 `latest.json` + 分离 `latest.json.sig` 与逐资产 SHA256 + 签名校验；便携版原地替换保留 `data/` 与 `portable.flag`，失败自动备份回滚；Inno 静默升级通道；MSIX 包感知更新流程；GitHub Releases 主源 + GitHub Pages 镜像回退与可选启动自动检查。
- **官网与文档**：基于 VitePress 的中英双语官网并部署到 GitHub Pages。

### 已知限制
- 不使用商业 EV/OV 代码签名证书：Inno 安装版/便携 exe 可能出现 SmartScreen 提示（“更多信息 → 仍要运行”），MSIX 侧载需要用户在 `CurrentUser\TrustedPeople` 手动信任 `Nori.cer`。
- 窗口级不透明度固定为 100%，因为 NSH 0.12.0 Win32 宿主未向应用暴露分层窗口 alpha 配置。
- 当 OS 控制台驱动不可用而回退到 `pipe-fallback`（行式 `ReadLine()` 循环加熟行本地回显）时，PSReadLine 的完整行编辑/历史快捷键与依赖 Win32 控制台句柄的原生 TUI 程序（`vim.exe`、无 ANSI 模式的 `less.exe`）受限；ANSI alternate-screen TUI 与标准 Shell 管道正常。健康 Windows 10/11 主机与 CI runner 上使用真实 ConPTY。
