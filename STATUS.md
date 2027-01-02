# Nori 项目状态

最近更新：2027-01-02

本文件记录 **Nori 0.4.x** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑：v0.4.2 侧栏入口重排、菜单高亮与截图重设计（进行中）

- 跟踪 issue #69（侧栏按钮移至标题栏最左侧、标签实时 cwd、实机截图示例内容重设计）与 #70（PopupMenu 打开时不预选中第一项），里程碑 `v0.4.2`，分支 `feat/69-sidebar-toggle-and-screenshots`，基于已发布 `v0.4.1` 的 `main`。
- **标题栏与侧栏（`App.tsx`、`src/Sidebar.tsx`）**：主窗口宽度 ≥ 860px 时 `TitleBar` 左侧品牌区先渲染 `toolbar-sidebar`（`panel-left` 纯图标按钮，活动态 `sidebarVisible !== false`，调用 `toggleSidebar()`），再渲染 20px 品牌图标，位于标签条之前；右侧动作区移除重复的侧栏按钮（`toolbar-split` 阈值仍 ≥ 780）。侧栏删除顶部 26px 标题行与 `sidebar-close` 按钮，`paddingTop=8`，唯一开关为标题栏最左侧按钮；`Ctrl+Shift+B` 与 `sidebarVisible` 持久化不变。
- **标签页实时 cwd（`App.tsx`）**：`TabPill` 新增 `liveCwd()`，从 `collectLeaves(t.tree)[0]` 的窗格元数据 `cwd` 取值并回退 `t.cwd`，`label()` / `fullLabel()` 均使用它，后台标签 `cd` 后顶栏标签与侧栏一致。`App.test.tsx` Lucide 回归断言 `toolbar-sidebar` 位于 `tab-strip` 左侧。
- **PopupMenu 无预选中（`src/menu.ts`、`src/PopupMenu.tsx`、`App.test.tsx`）**：共享 `popupMenuFocusIndex`（默认 -1）由 `openPopupMenu()` / `closePopupMenu()` 重置；effect 只绑定 `Esc`/`↑`/`↓`/`Enter`，不再以定时器预选首个可用项；悬停或方向键才高亮，`↓` 进入首个可用项、`↑` 进入最后一个可用项，单高亮保持。回归覆盖打开无高亮、`↓` 高亮首项、悬停切换与键盘单高亮。
- **实机截图重设计（`NativeShot.test.tsx`、`tests/fixtures/`）**：重写 `shot-hero` / `shot-splits` / `shot-cjk` / `shot-logs` / `shot-narrow` / `nori-tui-demo`，新增 `shot-paste`，删除 `shot-setup-repo`；14 张 v0.4.2 实机截图重新生成并同步 `docs/screenshots/`、`website/public/screenshots/` 与 `og-image.png`（复用 `01-hero-dark.png`），`13-status-quick-menu.png` 已目视确认无预选中行。
- **文档与版本**：`README` / `README.en`、`CHANGELOG` / `CHANGELOG.en`、`CONTRIBUTING` / `CONTRIBUTING.en`、`docs/ARCHITECTURE` / `docs/ARCHITECTURE.en`、`docs/DECISIONS`（ADR-047）/ `docs/DECISIONS.en`、官网 `features` / `faq` / `roadmap` 中英文已同步；版本号统一为 0.4.2（`nsh.json`、`nsh.lock`、`ext/nori-native/Cargo.toml`、`Cargo.lock`、`src/store.ts`、`scripts/verify-local-packages.ps1`、`website/package.json`、`package-lock.json`、`LandingPage.vue`）。
- **本地验证**：`nsh check` 通过、`nsh build` 通过（441.1 KB js / 1.7 MB bytecode / 82 assets）；Rust `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过，`cargo test` **107 passed / 0 failed / 1 ignored**；`App.test.tsx` **20 passed**（4m13s）、`WorkspaceFeatures.test.tsx` 5 passed（18.5s）、`DesktopFeatures.test.tsx --target windows --headless` 3 passed（18.5s）、`NativeShot.test.tsx --target windows --headless` **8 passed**（1m22s）；官网构建与链接检查通过。本机 `condrv` 不可用，本地自动化走管道回退，真实 ConPTY 由 CI `NORI_REQUIRE_REAL_CONPTY=1` 覆盖。
- **CI 稳定性（#72）**：合并后 main `CI` 的真实 ConPTY 键盘探针用例偶发在 15s 内未等到 node 探针输出 `READY`（PR CI 同用例通过），已将等待窗口放宽到 30s、用例超时提高到 180s，并在超时错误中附带缓冲区尾部诊断；按键字节校验断言不变，待新 PR CI 与 main `CI` 全绿后继续发布。
- **发布验收**：待 PR 检查、合并、tag `v0.4.2`、Release 10 资产与 Pages 线上验收完成后补记。

## 里程碑：v0.4.1 标题栏纯图标与侧栏降噪（已发布）

- 跟踪 issue #67，里程碑 `v0.4.1`，分支 `feat/icon-titlebar-simplified-sidebar`，基线与已发布 `v0.4.0` 的 `main` 对齐。
- **标题栏纯图标（`src/ui.tsx`、`App.tsx`）**：`ToolButton` 移除 `hideLabel` 与可见文字，固定为 30×28 纯图标按钮（14px Lucide 图标、2px 间距、6 圆角），`label` 继续作为 `accessibilityLabel` 与 tooltip；`TitleBar` 移除 20px 品牌图标旁的「Nori」文字与竖分隔线，六个动作（侧栏/分屏/命令/搜索/设置/关于）改为纯图标；新建标签组去掉胶囊边框与分隔线，改为 `new-tab-btn`（`+`，28×28，带 tooltip）与始终可见的 `new-tab-menu-btn`（`▾`，20×28，菜单打开时高亮）。
- **侧栏降噪（`src/Sidebar.tsx` 重写）**：宽度 232px → 208px；移除「工作区」「标签与分屏」标题与 `SectionTitle`；标签行 46px 双行卡片 → 32px 单行（无左边框/强调条，按 Shell 显示 terminal / square-terminal / server 图标），分屏行 → 26px 缩进单行（状态圆点 + 短标签），SSH 主机行 → 30px 单行名称；短标签优先取 cwd 叶名、主目录取 Profile 名、SSH 取主机名，完整标题/路径/目标通过 tooltip 展示；仅单分组时不渲染分组标题；空态与 OpenSSH 缺失提示收短；所有既有 `testID` 保留。
- **回归与实机截图**：`App.test.tsx` 的 Lucide 回归扩展为断言 `new-tab-btn` / `new-tab-menu-btn` / `toolbar-*` 均无可见文字，并断言侧栏不包含「标签与分屏」标题；`NativeShot.test.tsx` 重新生成 14 张 v0.4.1 实机截图（`docs/screenshots/` 与 `website/public/screenshots/` 同步，`og-image.png` 复用 `01-hero-dark.png`）；`README`、`CHANGELOG`、`website` 的 features / faq / roadmap 与 `docs/ARCHITECTURE`、`docs/DECISIONS`（ADR-046）中英文同步，版本号统一为 0.4.1。
- **本地验证（2027-01-02）**：`nsh check` 通过；Rust `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过，`cargo test` **107 passed / 0 failed / 1 ignored**；`App.test.tsx` **20 passed**（4m28s）；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；`NativeShot.test.tsx --target windows --headless` **8 passed**（1m27s）；官网 `npm --prefix website run build` 与 `node scripts/check-links.mjs` 通过（24 页面 / 1052 属性 / 562 内部目标）。本机 `condrv` 不可用，本地自动化走管道回退，真实 ConPTY 由 CI `NORI_REQUIRE_REAL_CONPTY=1` 覆盖。
- **发布验收（2027-01-02 完成）**：PR `#68` 经全量必需检查通过后 squash 合并为 `1a58934`（`windows-rust` 2m17s 含 strict ConPTY、`windows-nsh-check` 2m39s、`windows-nsh-test` 8m51s 真实 ConPTY 全绿、`docs` 13s，合并提交 `main` 的 `CI` `53237487359` 与 `Release runner cache` `53237487342` 均成功）后再打 `v0.4.1` 标签。Release workflow `53239042623` 成功，GitHub Release `v0.4.1` 于 `2027-01-02T03:10:20Z` 发布，**10 个资产**齐全：`latest.json`（3721 B，version `0.4.1`）、`latest.json.sig`（88 B）、`Nori-0.4.1-setup.exe` / `Nori-setup.exe`（15,798,407 B）、`Nori-0.4.1-windows-x86_64.zip` / `Nori-portable.zip`（18,998,149 B）、`Nori-0.4.1-windows-x86_64.msix` / `Nori.msix`（43,996,229 B）、`Nori.cer`（969 B）、`SHA256SUMS.txt`（765 B）。Pages 镜像 `https://tiramission.github.io/nori/latest.json` 返回 200 且 version 为 `0.4.1`；Pages 部署 workflow `53237487327`（main push）与 `53240222599`（Release 触发）均成功；线上首页 `https://tiramission.github.io/nori/` 返回 200 且包含 `v0.4.1`，线上截图 `01-hero-dark.png`（170,704 B）、`02-splits-tabs.png`（253,012 B）、`13-status-quick-menu.png`（250,433 B）与 `og-image.png`（170,704 B）均返回 200 并与本地一致。issue `#67` 随 PR 关闭，里程碑 `v0.4.1` 随验收记录收尾关闭。

## 里程碑：v0.4.0 状态栏快捷设置、PowerShell 提示符集成与官网重设计（已发布）

- 跟踪 issue #63（Tracking）、#65（底部状态栏快捷设置）与 #64（PowerShell 提示符集成），里程碑 `v0.4.0`，分支 `feat/64-65-status-shell-integration`。
- **#65 状态栏快捷设置**：`src/menu.ts` 新增 `status-font` / `status-theme` / `status-material` / `status-more`；`PopupMenu.tsx` 支持 `keepOpen`、实时 getter 标题/禁用态以及字号、主题、材质/遮罩、更多四类菜单项（字号 `-`/`+`/重置 14px、主题含跟随系统与全部主题、材质 实色/Mica/Mica Alt 仅 `backdropSupported()` 可用 + 终端遮罩 0/25/50/75/100%）；`App.tsx` 的 `StatusBar()` 使用 `ViewRef.measure()` 锚定菜单，保留 `status-bar` / `status-cols-rows` / `status-font-size` 并新增 `status-theme` / `status-material` / `status-more` / `status-font-size-label`；`store.ts` 修正 `Ctrl+=` 显示；`PopupMenu` 键盘绑定 `overFocused:true`，`App.tsx` 的 Escape 处理优先关闭活动菜单；`testBridge.ts` snapshot 增加 `backdropSupported`。
- **#64 PowerShell 提示符集成**：新增 `ext/nori-native/src/shell_integration.rs`，内置 Nori 自有 OSC 133 PowerShell 脚本（兼容 PS 5.1/7，含退出码、不发送 OSC 7）、`is_powershell_command` / `has_custom_command_args` / `integration_args` / `strip_integration_args` / `ensure_script` / `prepare_profile` / `info_json`。`config.rs` 新增默认 `false` 的 `shell_integration`；`engine.rs` 只对 Nori 新发起的本地 PowerShell 会话注入 `NORI_SHELL_INTEGRATION=1` 并追加 `-NoExit -Command "try { . '<script>' } catch { }"`，已有自定义命令参数的 Profile 跳过并说明原因；`shellIntegrationInfo` 返回 `profileFilesTouched: false`，绝不读写 `$PROFILE` / `Microsoft.PowerShell_profile.ps1` / 注册表 `AutoRun`。脚本写入 `<data_dir>/shell-integration/nori-powershell.ps1`（便携版 `data\`，标准安装 `%APPDATA%\Nori\`）；`pty.rs` 的管道回退 bootstrap 在启用时同样发送 OSC 133 并正确传递 `$LASTEXITCODE`/失败 cmdlet 的退出码；关闭开关仅影响后续新会话。
- **PowerShell 提示符设置界面**：`SettingsView.tsx` 的 Shell 配置页签顶部新增 `ShellIntegrationSection`（`toggle-shell-integration`、`shell-integration-info`、`shell-integration-status`、`shell-integration-profile-*`、`shell-integration-script-path`），展示开关、状态、各 PowerShell Profile 的「追加参数」及不修改启动文件的说明。
- **官网重设计与实机截图**：重写 `website/.vitepress/theme/LandingPage.vue` 与 `custom.css`（居中 Hero + 玻璃外框主截图、6 项截图展示 tab 与键盘导航、hairline 特性网格、安装版/便携版/MSIX 下载 shelf、三列快捷键、底部开始使用区；中英文、浅/深色、移动端与 `prefers-reduced-motion` 适配）；`NativeShot.test.tsx` 新增 shot 13（状态栏主题菜单）与 shot 14（Shell 提示符集成设置卡），并让 hero/splits fixtures 统一 `Set-Location C:\dev\nori` 与 OSC 7，**14 张**截图全部重新生成；官网同步 14 张并更新 `og-image.png`；`features` / `configuration` / `shell-integration` 指南中英文同步。
- **本地验证**：Rust `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过；`cargo test` **107 passed / 0 failed / 1 ignored**；`nsh check` 通过；`App.test.tsx` **20 passed**（含状态栏快捷菜单与 PowerShell 集成两条回归，验证 profile 文件哈希未变、`cmd /c exit 3` 退出码、关闭后新会话无 OSC 133）；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；`NativeShot.test.tsx --target windows --headless` **8 passed**（1m21s，14 张实机截图）；官网 `npm --prefix website run build` 与 `node scripts/check-links.mjs` 通过（24 页面 / 1048 属性 / 562 内部目标）；真实浏览器预览验证桌面 1280、移动 390、浅/深色与截图页签切换。本机 `condrv` 不可用，本地自动化走管道回退，真实 ConPTY 由 CI `NORI_REQUIRE_REAL_CONPTY=1` 覆盖。
- **发布验收（2027-01-02 完成）**：PR `#66` 经全量必需检查通过后 squash 合并为 `eb10ed5`（`windows-rust` 2m6s 含 strict ConPTY、`windows-nsh-check` 2m41s、`windows-nsh-test` 9m15s 真实 ConPTY 全绿、`docs` 18s）；合并提交 `main` 的 `CI` 与 `Release runner cache` 均成功后再打 `v0.4.0` 标签。Release workflow `53232841754` 成功，GitHub Release `v0.4.0` 于 `2027-01-02T02:10:28Z` 发布，**10 个资产**齐全：`latest.json`（5253 B，version `0.4.0`）、`latest.json.sig`、`Nori-0.4.0-setup.exe` / `Nori-setup.exe`（15,801,441 B）、`Nori-0.4.0-windows-x86_64.zip` / `Nori-portable.zip`（18,999,150 B）、`Nori-0.4.0-windows-x86_64.msix` / `Nori.msix`（43,999,786 B）、`Nori.cer`、`SHA256SUMS.txt`（覆盖其余 9 个产物）。Pages 镜像 `https://tiramission.github.io/nori/latest.json` 返回 200 且 version 为 `0.4.0`；官网部署 workflow `53230902023` 成功，线上首页 `https://tiramission.github.io/nori/` 返回 200 且包含 `Nori v0.4.0`，新增截图 `13-status-quick-menu.png`（276,994 B）、`14-shell-integration.png`（361,791 B）与新 `og-image.png`（188,526 B）均返回 200。issue `#64`、`#65` 已随 PR 关闭，跟踪 issue `#63` 与里程碑 `v0.4.0` 随验收记录收尾关闭。

## 里程碑：v0.3.1 字号缩放与网格重排修复（已发布）

- 跟踪 issue #60（`Ctrl+=` 无法放大字体）与 #61（字体缩到最小时终端内容无法到达底部），里程碑 `v0.3.1`，分支 `fix/60-61-zoom-refit`。
- **#60 快捷键归一化**：`App.tsx` 的 `normalizeKeymapStroke()` 将 `=` / `+` / `equal` / `plus` 统一映射为 NSH `keymap` 规范键名 `plus`，`-` / `minus` → `minus`，`esc` → `escape`；旧配置里的 `ctrl+equal` 继续兼容，默认 `zoomIn` 绑定不再因非法 keystroke 被静默忽略。
- **#61 网格重排**：`src/PaneView.tsx` 的 `cellSize()` 按配置字号与行高计算期望行高，仅当原生 `Term.cellMetricsJson()` 行高匹配时才采用其实测单元格宽度，否则以 `fontSize * 0.6` 估算；字号/行高/字体族/全屏变化 effect 在 0ms 与 80ms 各调用一次 `fitGrid()` 重排网格并刷新分页原点/IME 锚点，`fitGrid()` 行数上限由 200 提高到 500。
- **本地验证**：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`nsh check` 通过；`cargo test` 99 passed / 0 failed / 1 ignored；`App.test.tsx` 新增回归用例并 18 passed；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；真实 Windows 11 build 26300 宿主（`nsh run . -v` + 文件桥）在 8px 字号下验证网格由 118×36 自动重排为 207×65、底部填满并截图核对；官网 `npm --prefix website run build` 与 `node scripts/check-links.mjs` 通过。
- **发布验收**：PR #62（`https://github.com/tiramission/nori/pull/62`）CI 全绿（run `53219751450`：`changes`、`windows-rust`、`windows-nsh-check`、`windows-nsh-test`、`docs` 与聚合 `windows-nsh`）后 squash 合并为 `07bd906`，Issue #60、#61 自动关闭；annotated tag `v0.3.1` 的 Release 工作流 run `53220740962` 成功，`gh release view v0.3.1` 确认已发布且 10 个资产齐全（`latest.json`、`latest.json.sig`、`Nori-0.3.1-setup.exe`、`Nori-0.3.1-windows-x86_64.msix`、`Nori-0.3.1-windows-x86_64.zip`、`Nori-portable.zip`、`Nori-setup.exe`、`Nori.cer`、`Nori.msix`、`SHA256SUMS.txt`）；线上 `latest.json` 解析版本 `0.3.1`；Pages run `53220722851`（main push）与 `53222133337`（Release 触发）均部署成功，线上 roadmap / features 已含 v0.3.1 与 `Ctrl+=` 字号缩放修复。

## 里程碑：v0.3.0 主题热加载、工作区侧栏、快照导出与 SSH Phase 1（已发布）

- 跟踪 issue #54（Tracking）与子 issue #55–#58，里程碑 `v0.3.0`，分支 `feat/54-v0.3.0`；ADR-044 记录本轮决策。
- **#55 主题热加载**：`ext/nori-native/src/palette.rs` 改为动态主题注册表（`bundled()` / `all()` / `by_id()` / `reload()` / `state()` / `fingerprint()`），启动与运行时扫描 `themes/` 目录（`runtime_themes_dir() = runtime_root_dir()/themes`，标准安装 `%APPDATA%\Nori\themes`，便携版随 `data\`）下的 `*.json` 单对象或数组；颜色 `#RRGGBB` 大写归一、`appearance: light|dark`、`id` 规则小写字母数字 `-_`、≤64 字符、禁止覆盖 8 款内置主题或重复；损坏文件隔离为 `ThemeDiagnostic {file, level, message}`，自定义主题低对比度警告。`engine.rs`/`term.rs` 暴露 `themes_state_json`、`themes_fingerprint`、`reload_themes_json`（当前主题失效时重置 `system` 并返回 `themeReset`）、`open_themes_dir`、`export_theme_template`；`store.ts` 以响应式 `themeState` 取代旧静态缓存，提供 `refreshThemeRegistry`、`pollThemesHotReload`（每 1.8 秒比对指纹）、`openThemesDirectory`、`exportThemeTemplate`、`isBuiltinTheme`。`SettingsView.tsx` 外观页显示「自定义」徽标、主题目录说明、打开目录/重新加载/导出模板按钮与诊断列表。
- **#56 工作区侧栏**：新增 `src/Sidebar.tsx`（232px，`sidebarVisible` 默认 true），「标签与分屏」列出所有标签与分屏窗格（点击 `selectTab`/`focusPane`，SSH 行显示 server 图标与运行状态点），「远程主机」按分组列出 SSH 主机（快速连接、管理主机、空态添加、`ssh.exe` 缺失提示）。`App.tsx` 仅在主窗口终端视图且宽度 ≥ 860px 时渲染侧栏，标题栏新增「侧栏」按钮；`config.rs` 新增 `sidebar_visible` 与默认快捷键 `toggleSidebar = ctrl+shift+b`（23 项）；命令面板新增 `toggle-sidebar` 等命令。
- **#57 回滚快照导出增强**：`engine.rs` 新增 `export_buffer_info(id, dest)` 返回 `{path, lines, bytes}`（内部共享 `build_export_buffer`，`export_buffer` 保持路径返回兼容）；`term.rs` 暴露 `exportBufferInfo`；`store.ts` `exportCurrentBuffer` 优先解析结构化结果，toast 显示「回滚已导出: 文件名 · N 行 / B」，回退 `exportBuffer`；`PopupMenu.tsx` 终端菜单在搜索与重启之间新增「导出回滚快照」。同时修复 `PopupMenuHost` 键盘绑定 effect 误订阅 tabs/config 导致后台刷新重置高亮的问题。
- **#58 SSH 主机管理与一键会话（系统 OpenSSH Phase 1）**：新增 `ext/nori-native/src/ssh.rs`（`sanitize_hosts` 最多 64 台并清洗/去重/clamp 端口、`resolve_ssh_exe` 定位系统 `ssh.exe`、`build_ssh_args`/`build_profile_with_exe` 生成 `Profile{id:"ssh:<id>", icon:"server"}`、`parse_ssh_config` 导入静态 `Host` 块、`parse_ssh_target` 解析 `ssh://`/IPv6/端口并拒绝危险 token、`ssh_public_key_text` 优先 `id_ed25519.pub`、`open_folder_in_explorer`）；`config.rs` 新增 `ssh_hosts` 并通过 `sanitize()` 清洗，`term.rs` 暴露对应桥方法。`store.ts` 新增 `sshHosts`/`transientSshHosts`/`resolveLaunchProfile`/`connectSshHost`/`saveSshHost`/`deleteSshHost`/`openSshDirectory`/`copySshPublicKey`，`makeTab`/`splitPane`/`launchWorkspaceTemplate`/`remapTreeSessions` 统一解析 SSH Profile，不继承本地 cwd，缺失主机或无 `ssh.exe` 时回退默认本地 Shell。`SettingsView.tsx` 新增「SSH 主机」页签（状态卡、快速连接、导入 `~/.ssh/config`、打开目录、复制公钥、搜索、主机列表、新增/编辑表单）；`Overlays.tsx` 新增快速连接弹窗；`Sidebar.tsx`、Shell 菜单与命令面板提供一键连接；会话恢复保留 SSH 语义，重启菜单显示「重新连接 SSH」。
- **本地验证**：Rust `cargo test` 99 passed / 0 failed / 1 ignored；`nsh check` 0 error；`App.test.tsx` 17 passed；`WorkspaceFeatures.test.tsx` 5 passed；`DesktopFeatures.test.tsx --target windows --headless` 3 passed；真实 Windows 11 build 26300 宿主验证侧栏开关、主题热加载（写入/损坏隔离/删除回退 `system`）、SSH 设置页与真实 `ssh.exe` 一键 SSH 标签（本地回环连接被拒绝后显示退出码 255）、导出 toast（「回滚已导出: … · 36 行 / 84 B」）与 Mica 回归，验证后已清理临时主机/标签/主题/导出文件。
- **发布验收**：PR #59（`https://github.com/tiramission/nori/pull/59`）CI 全绿（run `53175947431`：`windows-rust`、`windows-nsh-check`、`windows-nsh-test`、`docs` 与聚合 `windows-nsh`）后 squash 合并为 `ed62464`，Issue #54–#58 全部自动关闭；annotated tag `v0.3.0` 的 Release 工作流 run `53176993534` 成功，`gh release view v0.3.0` 确认已发布且 10 个资产齐全（`latest.json`、`latest.json.sig`、`Nori-0.3.0-setup.exe`、`Nori-0.3.0-windows-x86_64.msix`、`Nori-0.3.0-windows-x86_64.zip`、`Nori-portable.zip`、`Nori-setup.exe`、`Nori.cer`、`Nori.msix`、`SHA256SUMS.txt`）；线上 `latest.json` 解析版本 `0.3.0`；Pages run `53176960686`（main push）与 `53178292840`（Release 触发）均部署成功，线上 roadmap / features 已含 v0.3.0 与 SSH 主机管理。

## 里程碑：v0.2.1 多窗口与工作区（已发布）

- 通过 GitHub Issue、分支与 PR 推进：#10–#13，跟踪 issue #19，PR #33（已 squash 合并）；发布 tag `v0.2.1`，Release 已发布。
- **#10 多窗口与 session v2**：`src/store.ts` 改为按窗口隔离的 `Workspace`，session v2 自动迁移 v1 shell session；窗口配额 `maxWindows`（默认 8，范围 2–12，可在「设置 → 窗口与工作区」调整）；`nsh.json` 声明 `capabilities.windows { kinds: ["normal", "panel"], max: 12 }`。
- **#11 标签拖拽、移出与配额**：标签原生拖拽排序、拖到标签栏外移出为新窗口、跨窗口移动、关闭确认遵循配额；原生 DnD 与 `tab-drop-indicator` 反馈。
- **#12 工作区模板**：命名工作区模板（`workspaceTemplates`），可保存当前布局并按模板新建工作区；配置经 Rust `sanitize()` 校验。
- **#13 MSIX 自更新防卡死与重启修复**：`ext/nori-native/src/updater.rs` 增加有界轮询部署等待（150ms，`NORI_UPDATE_APPLY_TIMEOUT_MS` 默认 120s，钳制 5–600s），部署完成后若系统未自动拉起新包则显式重启更新后的 MSIX 包；v0.2.3 移除了 `scripts/test-msix-update-e2e.ps1` 与 `.github/workflows/msix-update-e2e.yml`。决策见 ADR-037。

## 里程碑：v0.2.2 IME 与 Quake 下拉终端（已发布）

- 通过 GitHub Issue、分支与 PR 推进：#14–#15，跟踪 issue #20，PR #34（已 squash 合并）；发布 tag `v0.2.2`。
- **#14 IME 候选框锚点**：仅当前标签页焦点窗格计算并上报 IME 光标锚点，焦点切换、光标行列、字体/字号/行高、全屏与 `onLayout` 变化均重新测量，锚点计入终端内边距与单元格尺寸；Rust 原生层按 `GetForegroundWindow()` 匹配当前进程 PID 的顶层窗口，用 `GetDpiForWindow` + `scale_ime_rect` 换算物理像素后调用 `ImmSetCompositionWindow` / `ImmSetCandidateWindow`；`imePositionsJson` 返回 `found/hwnd/himcOk/anchor` 诊断字段。支持边界与手工验收清单见 `docs/IME.md`。
- **#15 Quake 下拉终端（默认关闭）**：设置 → 窗口与工作区提供开关（`quakeEnabled`）、全局热键（`quakeHotkey`，默认 Ctrl+反引号）、高度比例（`quakeHeightPercent`，默认 45，25–90）、铺满宽度（`quakeFullWidth`）、失焦自动隐藏（`quakeHideOnBlur`），显示全局热键注册状态徽标与测试按钮；通过 NSH `Window.open` 创建 `kind: "panel"` 无边框面板，按聚焦窗口所在显示器 `visibleBounds` 定位（满宽贴顶或 70% 宽居中），不占普通工作区与 `maxWindows` 配额；`GlobalShortcut` 状态机覆盖 `off / registering / registered / failed / unsupported`，带 2.5s 注册超时与清理。决策见 ADR-038。

## 里程碑：v0.2.3 条件项调研（Sixel/Kitty 与连字）

- 通过 GitHub Issue 与 PR 推进：#16、#17，跟踪 issue #21；ADRs 见 ADR-039。
- **#16 Sixel / Kitty 图形（后移 0.3.x）**：审查 NSH 0.12.0 源码确认 `Painter::draw_image/draw_image_part` 只接受 URI，`CanvasImage { uri }` 无像素缓冲或纹理句柄；Windows 后端通过异步解码位图并 `DrawBitmap`，没有同步 RGBA 上传或可失效纹理接口；`vt.rs` 对 DCS/APC 载荷直接丢弃，网格没有图像占位模型。以每帧重编码 PNG/data URI 模拟在延迟、内存、滚动裁剪与 DPI 同步上不可接受。证据与 0.3.x 前置条件见 `docs/spike/16-sixel-kitty-painter-texture.md`。
- **#17 连字与固定字符网格（0.2.x 不启用，后移 0.3.x）**：`scripts/spike/ligature-probe.tsx` 在真实 Canvas 实测 Consolas / Cascadia Code / Cascadia Mono（14px）：单格 7.7px，`==` 15.4、`===` 23.1、`->` 15.4、`==>` 23.1、`!=` 15.4、`&&` 15.4、`:::` 23.1，所有样本宽度比 1.0000；NSH Canvas 字体 API 无 `font-feature-settings` / `liga` / `calt` 开关，`surface.rs` 固定按 `start * cell_w` 定位 run，光标/选区/搜索/IME 全部基于格坐标。测量数据、备选方案与 0.3.x 前置条件见 `docs/spike/17-ligatures-grid-alignment.md`。
- **不交付半成品**：不修改 VT 解析器与终端绘制路径，不新增受限实验开关。

## 里程碑：v0.2.4 Quake 与全局材质修复、托盘单实例、Markdown 更新说明（已发布）

- 通过 GitHub Issue 与 PR 推进：#36–#40（#41 已随 v0.2.3 关闭）；ADR-040。
- **#36 Quake 收起按钮**：`toggleQuakeWindow()` 按可见性切换，不再要求 Quake 同时持有焦点；设置页测试按钮或焦点在主窗口时也能收起可见面板。真实 Windows target 用例增加失焦后可收起断言。
- **#37 Quake 内 `exit` 关闭面板**：`refreshMetas()` 发现 Quake 工作区全部 leaf 已退出且非运行态时关闭面板、清理会话与工作区；下次呼出重新创建工作区与 Shell。真实 Windows target 用例执行 `exit` 验证面板关闭并可重新呼出。
- **#38 Mica 全局材质**：运行时切换材质显式对主窗口、Quake 与全部次级窗口调用 `WindowRef.set({ backdrop })`，新窗口注册时补上当前材质；`TerminalSurface` canvas 订阅 `transparentBackground` 并重绘，终端正文透出全局材质且切回实色不残留旧帧。
- **#39 托盘菜单与单实例**：`nsh.json` 启用 `singleInstance`，`reopen`/`secondInstance` 聚焦已有主窗口；`src/tray.ts` 提供 Lucide 图标托盘菜单（显示主窗口 / 隐藏主窗口 / 新建窗口 / 设置 / 退出 Nori）；关闭主窗口仍按 `lastWindowClosed` 退出进程，隐藏到托盘为显式操作且保持 Quake 热键可用。
- **#40 更新说明 Markdown**：关于页使用 NSH `TextView` Markdown 模式渲染 Release Notes（标题、列表、粗体、代码、链接、表格），可选中复制并限制滚动高度。
## 里程碑：v0.2.5 圆角框线字符修复（已发布）

- 通过 GitHub Issue #44 与 PR 推进；ADR-041 记录自绘框线字符的中心线规范。
- **#44 圆角框线几何修复**：`ext/nori-native/src/boxdraw.rs` 的 `arc_prims()` 改为与 `box_line_prims()` 共享 `cx = w/2`、`cy = h/2` 单元格中心线，圆角半径钳制在 `min(w,h)/2 - t/2` 内；`╭ ╮ ╯ ╰` 的横/竖线臂在中心线与单元格边缘衔接，弧线加密采样并重叠，修复 Rich 默认圆角面板与表格边框断裂。
- 新增 `rounded_corners_align_with_cell_centerlines` 单测：校验四角线臂位于中心线、弧线与两臂重叠、相邻弧线采样无间隙。
- **发布验收**：PR #45（`https://github.com/tiramission/nori/pull/45`）CI 全绿后 squash 合并为 `37a52f6`，Issue #44 已关闭；annotated tag `v0.2.5` 的 Release 工作流 run `53145996282` 成功，`gh release view v0.2.5` 确认已发布且 10 个资产齐全；线上 `latest.json` 解析版本 `0.2.5`；Pages run `53145984059` 部署成功。

## 里程碑：v0.2.6 桌面反馈修复（已发布）

- 通过 GitHub Issue #46–#50 与 PR #51 推进；ADR-042 记录本轮五项决策。
- **#46 设置页「收起 Quake 窗口」竞态**：`hideQuakeWindow("blur")` 记录 `quakeAutoHiddenAt`；设置页按钮改用 `toggleQuakeFromSettings()`，若刚被本次点击的失焦自动隐藏则单次消费时间戳并保持收起，下一次点击才呼出。
- **#47 Quake 右上角重影关闭图标**：Quake 工作区的面板标题栏改为不透明 `U().surfaceAlt`，不再透出下层主窗口被悬停的红色关闭按钮与白色 X。
- **#48 托盘图标黑块**：NSH Windows 托盘将 SVG 当单色模板着色，新增 `assets/tray.png`（128×128 彩色位图）并让 `src/tray.ts` 改用 PNG，菜单图标继续用 Lucide SVG。
- **#49 Quake 终端无系统背景模糊**：Quake（`panel` + `frame: "none"`）窗口级 Mica 不生效，材质激活时给 Quake 根视图启用视图级 `windows={{ backdrop: { material: "blur" } }}`（HostBackdropBrush），配合 `TerminalSurface` 透明背景显示真实模糊；主窗口与次级普通窗口保持窗口级 Mica / Mica Alt。
- **#50 关闭主窗口直接退出进程**：`nsh.json` 的 `application.quitMode` 改为 `explicit`，启动时调用 `Application.setQuitMode("explicit")`；主窗口关闭/Alt+F4 改为隐藏到托盘，保留全部会话、次级窗口与 Quake 热键且不弹退出确认；托盘「退出 Nori」与更新强制退出路径继续清理全部会话/窗口并显式 `Application.quit()`。
- **发布验收**：PR #51（`https://github.com/tiramission/nori/pull/51`）CI 全绿（run `53149888467`：`windows-rust`、`windows-nsh-check`、`windows-nsh-test` 与聚合 `windows-nsh`）后 squash 合并为 `e2e6635`，Issue #46–#50 全部自动关闭；annotated tag `v0.2.6` 的 Release 工作流 run `53150980923` 成功，`gh release view v0.2.6` 确认已发布且 10 个资产齐全（`latest.json`、`latest.json.sig`、`Nori-0.2.6-setup.exe`、`Nori-0.2.6-windows-x86_64.msix`、`Nori-0.2.6-windows-x86_64.zip`、`Nori-portable.zip`、`Nori-setup.exe`、`Nori.cer`、`Nori.msix`、`SHA256SUMS.txt`）；线上 `latest.json` 解析版本 `0.2.6`；Pages run `53152172030` 部署成功且官网导航/roadmap 已含 v0.2.6。

## 里程碑：v0.2.7 材质可靠性与终端背景遮罩（已发布）

- 通过 GitHub Issue #52 与 PR #53 推进；ADR-043 记录本轮决策。
- **#52 Quake 材质永久失效修复**：NSH 0.12.0 `app_window::open()` 只在创建窗口时计算 `composed = compose_normal || see_through`，`panel` 类 Quake 不参与 `compose_normal`；在 `windowBackdrop=solid` 时创建的 Quake `see_through=false`，之后切到 Mica / Mica Alt 只更新 DWM 属性而不重建 WUC 合成表面，视图级 `windows.backdrop.material: "blur"` 永远不生效（真实 Windows 11 build 26300 实测终端区停在 `#FFFFFF`）。`ensureQuakeWindow()` 的 `Window.open(...)` 现在始终传 `transparent: true`，实色由不透明根视图 `ui().bg` 覆盖，材质模式由系统背景模糊 + 终端遮罩叠加。
- **#52 终端背景遮罩（`materialOverlayOpacity`）**：Rust `AppConfig` 新增 `material_overlay_opacity: f32`（默认 0.5，`sanitize()` 钳制到 0.0–1.0、非有限值回退 0.5，camelCase 序列化为 `materialOverlayOpacity`），新增单测 `material_overlay_opacity_defaults_clamps_and_serializes_camel_case`；TS 侧 `materialOverlayOpacity` computed 同步钳制。材质激活时 `PaneView` 的 `term-input-*` 容器以 `#RRGGBBAA` 叠加当前主题 `terminal.background`（0% 纯材质、100% 等同实色终端背景，默认 50%），`TerminalSurface` 透明画布不变；设置 → 外观与字体新增「终端背景遮罩」0% / 25% / 50% / 75% / 100% 快捷选项，实色或系统不支持材质时禁用；Mica / Mica Alt 描述改为「桌面壁纸云母材质 · 着色更轻」「标签页层次云母材质 · 着色更强」；`testBridge` 的 `materialState` 与 `setConfig` 增加 `overlayOpacity` 与 `terminalBg`。
- **发布验收**：PR #53（`https://github.com/tiramission/nori/pull/53`）CI 全绿（run `53163618431`：`windows-rust`、`windows-nsh-check`、`windows-nsh-test`、`docs` 与聚合 `windows-nsh`）后 squash 合并为 `126b0ce`，Issue #52 自动关闭；annotated tag `v0.2.7` 的 Release 工作流 run `53166744611` 成功，`gh release view v0.2.7` 确认已发布且 10 个资产齐全（`latest.json`、`latest.json.sig`、`Nori-0.2.7-setup.exe`、`Nori-0.2.7-windows-x86_64.msix`、`Nori-0.2.7-windows-x86_64.zip`、`Nori-portable.zip`、`Nori-setup.exe`、`Nori.cer`、`Nori.msix`、`SHA256SUMS.txt`）；线上 `latest.json` 解析版本 `0.2.7`；Pages run `53164500863`（main push）与 `53168072914`（Release 触发）均部署成功，线上 roadmap / features 已含 v0.2.7 与 `materialOverlayOpacity`。

## 本地验证（0.2.1–0.2.7）

- Rust（`ext/nori-native`）：`cargo test --lib` **91 passed / 0 failed / 1 ignored**（含 v0.2.5 圆角框线中心线单测与 v0.2.7 遮罩配置默认值/钳制/camelCase 单测）；`cargo fmt --all -- --check` 通过；`cargo clippy --all-targets -- -D warnings` 通过（0 warning）。
- `nsh check --format json`：`ok=true`、`errors=0`、`warnings=0`。
- `nsh test App.test.tsx --headless`：**17 passed**（窗口材质用例新增 v0.2.7 `materialOverlayOpacity` 默认值、0%/100%/50% 设置项持久化与 `term-input-*` 背景 `#rrggbbaa` 精确断言）；`WorkspaceFeatures.test.tsx`：**3 passed**；`DesktopFeatures.test.tsx --target windows --headless`：**3 passed**（次级窗口/跨窗口移标签、Quake 面板含失焦收起、exit 关闭重建、设置页收起竞态、v2 多窗口恢复与关闭隔离）。
- 真实 Windows 11 build 26300（NSH 0.12.0，`nsh run . -v`）逐像素验证：暗色 Nori Aurora 实色模式下创建 Quake 终端区为不透明 `#0B1020`；设置页切到 Mica 并重新呼出同一 Quake 后终端区约 `#0F1420` 且可见桌面背景模糊（修复前该路径为 `#FFFFFF`）；主窗口 Mica + 50% 遮罩实测 `#121923` = 0.5×`#0B1020` + 0.5×Mica `#1A2226`；0% 为 `#1A2226`；100% 为 `#0B1020`；切回实色后 Quake 为不透明 `#0B1020`；`config.json` 正确持久化 `materialOverlayOpacity`；设置页 0% / 100% / 50% 选项点击均即时生效。
- 官网：`npm --prefix website run build` 通过（构建 8.43s）；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、1008 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过。
- 截图：沿用 v0.2.2 版本的官网截图与 `og-image.png`（v0.2.5/v0.2.6/v0.2.7 未重新生成截图）。
- 版本号在发布 PR 统一更新为 `0.2.7`：`nsh.json`、`ext/nori-native/Cargo.toml`、`ext/nori-native/Cargo.lock`、`nsh.lock`、`website/package.json`、`website/package-lock.json`、`src/store.ts`、`scripts/verify-local-packages.ps1` 与截图 fixtures。

## CI 与发布验收

- PR CI：#33（v0.2.1，run 53106506607）、#34（v0.2.2，run 53107482139）、#42（v0.2.4，run 53139581393）、#45（v0.2.5）、#51（v0.2.6，run 53149888467）、#53（v0.2.7，run 53163618431）与 #59（v0.3.0，run 53175947431）全部检查通过（`windows-rust`、`windows-nsh-check`、`windows-nsh-test` 与聚合 `windows-nsh`）；#42 以 squash 合并为 `0e79052`，#45 合并为 `37a52f6`，#51 合并为 `e2e6635`，#53 合并为 `126b0ce`，#59 合并为 `ed62464`。
- Release：tag `v0.2.1` 触发的 Release 工作流（run 53107187644）成功，`gh release view v0.2.1` 确认已发布且 10 个资产齐全（`latest.json`、`latest.json.sig`、`Nori-0.2.1-setup.exe`、`Nori-0.2.1-windows-x86_64.msix`、`Nori-0.2.1-windows-x86_64.zip`、`Nori-portable.zip`、`Nori-setup.exe`、`Nori.cer`、`Nori.msix`、`SHA256SUMS.txt`）；tag `v0.2.2` 的 Release 工作流（run 53108140840）同样成功，`gh release view v0.2.2` 确认已发布且 10 个资产齐全；tag `v0.2.3` 的 Release 工作流（run 53114485218）、`v0.2.4`（run 53140394634）、`v0.2.5`（run 53145996282）、`v0.2.6`（run 53150980923）、`v0.2.7`（run 53166744611）与 `v0.3.0`（run 53176993534）均成功，`gh release view v0.2.4` / `v0.2.5` / `v0.2.6` / `v0.2.7` / `v0.3.0` 确认已发布且各 10 个资产齐全；线上 `latest.json` 依次解析为 `0.2.4`、`0.2.5`、`0.2.6`、`0.2.7`、`0.3.0`，Pages 部署成功且官网 roadmap 已含对应版本。历史 tag 与 Release 不做任何改写。
- **MSIX 更新验证边界（如实披露）**：原 MSIX Update E2E 工作流与脚本已在 v0.2.3 移除；本机非管理员会话仍无法执行真实 `Add-AppxPackage` 信任步骤。应用内自更新依赖 Windows 官方部署 API 与签名校验，发布说明如实标注本机未完成真实 MSIX 安装验收。
- 手工验收边界沿用 0.2.2：真实微软拼音 `WM_IME_COMPOSITION` 与候选框视觉位置、多显示器与真实键盘热键冲突、失焦隐藏桌面交互无法由无人值守自动化替代人工点击，清单见 `docs/IME.md` 与 ADR-038，不声称已自动验证；v0.2.4 真实 Windows 11 Mica 视觉与托盘点击同样保留为手工验收项。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- MSIX 0.1.9 自更新缺陷：`0.1.9` 在自更新时把 `fs::canonicalize()` 返回的 `\\?\` 扩展长度路径编码成非法的 `file://%3F/...`，导致下载与校验通过后仍报 `HRESULT 0x80070057`；`0.1.11` 已修复。若仍在使用 MSIX 0.1.9，请手动安装一次新版本后再使用应用内自更新。
- 窗口背景材质：NSH 0.12.0 的 Win32 宿主不提供整窗数值 Alpha（0–100% 不透明度）接口；可用的系统级能力是创建期 `transparent`、可运行时切换的窗口级 `backdrop`（Win11 build 22621+ 映射 DWM Mica / Mica Alt / Acrylic）以及视图级 `windows.backdrop.material: "blur"`（HostBackdropBrush，Win11 22000+）。主窗口与次级普通窗口使用窗口级 Mica / Mica Alt（Mica 以桌面壁纸取色、着色更轻；Mica Alt 为 WinUI 的 Tabbed 变体、着色更强），材质覆盖包括终端正文在内的整个窗口；Quake 无边框面板在创建时始终请求 `transparent: true` 以建立合成表面（v0.2.7 修复实色下创建后材质永久失效），改用视图级系统背景模糊，面板标题栏保持不透明。材质激活时终端正文默认叠加 50% 主题背景遮罩（`materialOverlayOpacity`，0–1 钳制；0% 纯材质、100% 等同实色终端背景），仅作用于终端正文；设置卡片、菜单、命令面板与弹窗保持实色；切换采用两阶段过渡避免闪烁。`windowOpacity` 仅为兼容旧 `config.json` 保留。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），本地 CLI 测试走 `pipe-fallback`；健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证。
- SSH Phase 1（v0.3.0）依赖 Windows 可选功能「OpenSSH 客户端」，不内嵌 SSH 协议栈也不捆绑 `ssh.exe`；Nori 只保存主机记录与启动参数，认证/主机指纹/2FA/ProxyJump 由 OpenSSH 与 `~/.ssh/config` 处理；SFTP、端口转发 UI、密钥生成与 SSH 专用状态栏不在 Phase 1 范围。本机管道回退下 `ssh.exe` 不分配伪终端，真实 ConPTY 主机正常。
- 主题热加载（v0.3.0）仅监听配置同级 `themes/` 顶层 `*.json`（不递归），1.8 秒轮询指纹，保存后最多约 2 秒生效。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。
