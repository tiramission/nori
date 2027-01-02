<div align="center">

<img src="assets/icon.svg" width="96" height="96" alt="Nori 图标" />

# Nori

**基于 NSH 0.12.0（Win32 · Direct2D / DirectWrite）打造的快速原生中文 Windows 终端**

TSX 工作台外壳 · Rust 终端核心 · ConPTY 自动回退管道 · 内建签名自更新

[English](README.en.md) · [中文官网](https://tiramission.github.io/nori/) · [English Website](https://tiramission.github.io/nori/en/) · [正式版本](https://github.com/tiramission/nori/releases/latest)

[![CI](https://github.com/tiramission/nori/actions/workflows/ci.yml/badge.svg)](https://github.com/tiramission/nori/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/tiramission/nori)](https://github.com/tiramission/nori/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

---

> 本文件为中文主版本。英文说明见 [README.en.md](README.en.md)。

## 实机截图

以下图片全部来自 Windows 原生宿主（Win32 + Direct2D/DirectWrite）的真实运行截屏，保存在 `docs/screenshots/`，并与[官网](https://tiramission.github.io/nori/)同源。

![Nori 深色主界面](docs/screenshots/01-hero-dark.png)

| 多标签与 2×2 分屏 | 命令面板 |
| --- | --- |
| ![标签与分屏](docs/screenshots/02-splits-tabs.png) | ![命令面板](docs/screenshots/07-command-palette.png) |

| 浅色主题与设置中心 | 多行粘贴保护 |
| --- | --- |
| ![浅色与设置](docs/screenshots/08-settings-light.png) | ![粘贴保护](docs/screenshots/05-paste-confirm.png) |

| 700×500 窄窗口自适应 | 全屏 ANSI TUI（alternate screen） |
| --- | --- |
| ![窄窗口](docs/screenshots/10-narrow-700x500.png) | ![全屏 TUI](docs/screenshots/03-tui-alt-screen.png) |

| 本机字体选择器（DirectWrite 枚举） | Shell 退出占位与一键重启 |
| --- | --- |
| ![本机字体选择器](docs/screenshots/12-font-picker.png) | ![Shell 退出重启](docs/screenshots/11-exited-restart.png) |

| 状态栏快捷设置（v0.4.0） | PowerShell 提示符集成（v0.4.0） |
| --- | --- |
| ![状态栏快捷菜单](docs/screenshots/13-status-quick-menu.png) | ![PowerShell 提示符集成](docs/screenshots/14-shell-integration.png) |

## 产品定位

Nori 是一个从零编写的独立开源 Windows 终端模拟器，基于 **Longbridge Native Shell（NSH）0.12.0**，**仅使用 Windows 原生后端**（Win32 窗口 + Direct2D/DirectWrite 渲染）。它不是 GPUI 封装、不是 TUI、也不是套壳 WebView：

- **TSX 负责壳**：标签栏、分屏容器、命令面板、回滚搜索栏、设置中心、欢迎卡片、右键菜单、关闭确认框、关于/更新视图全部用 TSX + NSH 的 `signal` / `computed` / `effect` / `mount` 编写（不是 React DOM，不写 `useState`），并统一复用 `src/ui.tsx` 中的按钮、图标按钮、徽标、键帽、开关与对比度工具。
- **Rust `nshm` 负责核**（`ext/nori-native`，crate `nori-native`）：ConPTY（`CreatePseudoConsole` 返回 `0x80070006` 等失败时自动回退重定向管道）、VT500/xterm 解析、屏幕网格、回滚缓冲、脏行合并、宽字符处理、GBK/CP936 ↔ UTF-8 编解码、键盘/鼠标输入编码与缓冲搜索全部在原生线程完成。
- **批量快照渲染**：Rust 读线程在后台解析输出并按帧预算合并刷新，`TerminalSurface` 原生组件绘制网格文本与属性，不做逐字符跨 JS 桥通信。
- **v0.2.0 P0 终端协议**：OSC 133 语义提示符与退出码/提示符跳转、OSC 8 超链接悬停与 `Ctrl+单击` 确认打开、DEC 1004 焦点上报与 DEC 2026 同步输出、框线/块元素矢量绘制、Auto 编码滑窗评分、NSH `windowControl` 窗口按钮与 Win11 Snap Layouts、全屏沉浸模式、OSC 52 剪贴板写入策略（详见 [CHANGELOG](CHANGELOG.md) 与 ADR-035）。
- **v0.2.1 多窗口与工作区模板**：按窗口隔离的工作区与 session v2（自动迁移 v1）、标签原生拖拽排序/拖入/拖出与窗口配额、命名工作区模板、设置中的「窗口与工作区」页签，以及 MSIX 自更新有界等待与重启修复（详见 [CHANGELOG](CHANGELOG.md) 与 ADR-037）。
- **v0.2.2 IME 候选框锚点与 Quake 下拉终端**：焦点窗格级 IME 光标锚点（内边距/DPI/多窗口前台窗口匹配）、真实 Windows target 验证的 IME 诊断接口；默认关闭的 Quake 无边框下拉终端（Ctrl+反引号 全局热键、贴顶满宽或居中、失焦隐藏、不占普通窗口配额、设置页状态徽标与测试按钮），详见 [CHANGELOG](CHANGELOG.md) 与 ADR-038。
- **v0.4.4 MSIX Windows 11 新式文件夹右键菜单**：MSIX 渠道通过独立 Rust COM 扩展 `NoriContextMenu.dll`（`IExplorerCommand` + `IObjectWithSite`，STA）接入资源管理器新式右键菜单，为文件夹与文件夹背景提供「在此处打开 Nori」，不写 HKCU 注册表；Inno 与便携版继续使用原有 HKCU 菜单；详见 [CHANGELOG](CHANGELOG.md) 与 ADR-049（#78）。
- **v0.4.3 PowerShell 提示符集成修复**：`nori-powershell.ps1` 的提示符改由 PSReadLine 正常渲染；仅在非空且完整输入提交后发送 `133;C`，空 Enter/重绘不重复发 `133;D`；退出码区分失败 cmdlet 与真实原生命令退出码，不覆盖自定义 Enter 绑定；启动参数改用 `Invoke-Expression (Get-Content -Raw ...)` 兼容默认 `Restricted` 执行策略；仍不读写 `$PROFILE` / `Microsoft.PowerShell_profile.ps1` / 注册表 `AutoRun`（#74）。
- **v0.4.2 侧栏入口重排、菜单高亮与截图重设计**：侧栏开关移到标题栏最左侧并移除侧栏内部重复的收起按钮；标题栏标签实时读取焦点窗格工作目录，后台 `cd` 后与侧栏保持一致；重写全部 14 张实机截图的示例会话与 TUI fixture；自绘 `PopupMenu` 打开时不再预选中第一项（#69、#70）。
- **v0.4.0 状态栏快捷设置与 PowerShell 提示符集成**：状态栏直接速调字号（连续加减/重置 14px）、主题、窗口材质与终端背景遮罩（#65）；设置 → Shell 配置新增默认关闭、显式开启的 PowerShell 提示符集成（#64），仅对 Nori 新发起的本地 PowerShell 会话追加可见参数并加载 Nori 自有 OSC 133 脚本，绝不读写 `$PROFILE` / `Microsoft.PowerShell_profile.ps1` / 注册表 `AutoRun`，支持退出码与管道回退；官网首页重设计并刷新 14 张实机截图；详见 [CHANGELOG](CHANGELOG.md) 与 ADR-045。
- **v0.3.1 字号缩放修复**：修复 `Ctrl+=` 无法放大字体（快捷键归一化为 NSH 规范键名 `plus`，兼容 `ctrl+equal` / `ctrl+=` / `ctrl+plus`）与字体缩小到 8px 后终端底部留白（字号/行高/字体族变化后重新计算并重排网格，行数上限提至 500）；详见 [CHANGELOG](CHANGELOG.md)（#60、#61）。
- **v0.3.0 主题热加载、工作区侧栏、快照导出与 SSH Phase 1**：主窗口 ≥860px 时左侧显示可折叠工作区侧栏（标签、分屏窗格与远程主机快速导航，`Ctrl+Shift+B`，`sidebarVisible` 持久化，#56）；`themes/` 目录 JSON 主题动态注册、损坏隔离与 1.8 秒热重载，设置页支持打开目录/重新加载/导出模板/诊断列表（#55）；终端右键「导出回滚快照」返回文件名、行数与字节数 toast（#57）；基于系统 OpenSSH 的 SSH 主机簿、`~/.ssh/config` 导入、快速连接与一键 SSH 标签/分屏会话，支持 SSH 配置别名直连或 `-p/-i/user@host` 参数（#58）；详见 [CHANGELOG](CHANGELOG.md) 与 ADR-044。
- **v0.2.7 材质可靠性与终端背景遮罩**：修复实色状态下创建过的 Quake 在切到 Mica / Mica Alt 后材质永久失效（`ensureQuakeWindow()` 始终以 `transparent: true` 创建 Quake，使其一开始就建立合成表面，实色由不透明根视图覆盖）；新增终端背景遮罩 `materialOverlayOpacity`（默认 0.5，0% 纯材质 / 100% 等同实色终端背景），材质激活时把当前主题 `terminal.background` 以 `#RRGGBBAA` 叠在材质之上，设置 → 外观与字体提供 0%–100% 快捷选项（#52）；详见 [CHANGELOG](CHANGELOG.md) 与 ADR-043。
- **v0.2.6 桌面反馈修复**：设置页「收起 Quake 窗口」不再被失焦自动隐藏竞态反转为呼出（#46）；Quake 面板标题栏改为不透明，不再透出主窗口悬停的关闭按钮形成重影 X（#47）；托盘图标改用彩色 PNG，避免 NSH 把 SVG 当单色模板渲染成黑块（#48）；Quake 根视图启用 NSH 视图级系统背景模糊（`windows.backdrop.material: "blur"`），终端正文真正透出 Acrylic 模糊，普通窗口继续使用窗口级 Mica / Mica Alt（#49）；`quitMode` 改为 `explicit`，关闭主窗口隐藏到托盘并保留会话与 Quake 热键，仅托盘「退出 Nori」/ 强制更新退出显式结束进程（#50）；详见 [CHANGELOG](CHANGELOG.md) 与 ADR-042。
- **v0.2.5 圆角框线字符修复**：`boxdraw::arc_prims()` 改用与直线/直角一致的单元格中心线基准并加密弧线采样，`╭ ╮ ╯ ╰` 与相邻 `─` / `│` 无缝衔接，修复 Rich 等工具默认圆角面板与表格边框断裂（#44）；新增中心线与弧线衔接单元测试。
- **v0.2.4 Quake 与全局材质修复、托盘与更新说明**：Quake 收起按钮按可见性切换（失焦也能收起，#36），Quake 内 `exit` 关闭面板并清理工作区、下次呼出重建 Shell（#37）；窗口材质切换显式同步到主窗口/Quake/全部次级窗口并让终端 canvas 随 `transparentBackground` 重绘，终端正文也透出全局 Mica（#38）；`singleInstance` 单实例加托盘菜单（显示/隐藏主窗口、新建窗口、设置、退出 Nori）避免重复进程抢占 Quake 热键（#39）；关于页更新说明改为 Markdown 渲染（#40）；MSIX Update E2E 已移除（#41）；详见 [CHANGELOG](CHANGELOG.md) 与 ADR-040。
- **v0.2.3 条件调研（Sixel/Kitty 与连字）**：NSH 0.12.0 的 Painter 仅支持 URI 图片、缺少同步纹理上传能力，Sixel/Kitty 图形后移 0.3.x；真实 Canvas measureText 实测 Consolas/Cascadia Code 14px 下所有连字样本宽度比均为 1.0000 且无 font-feature 开关，连字在固定网格下不启用、后移 0.3.x；证据与前置条件见 docs/spike/ 与 ADR-039。

## 核心特性

- **Shell 配置与启动**：自动探测 PowerShell 7 (`pwsh.exe`)，回退 Windows PowerShell 5.1 / `cmd.exe`，检测到 WSL 自动列出发行版，支持自定义命令行、启动目录与环境变量；`cmd` 默认 GBK/CP936 下 `ipconfig`、`ping` 中文输出不乱码（UTF-8 优先 + GBK 回退）。
- **完整 VT/ANSI**：24-bit 真彩色、256 色、粗体/斜体/下划线/反色/闪烁、光标形状与可见性、application cursor/keypad、bracketed paste、alternate screen (`1049`)、滚动区域、OSC 0/2 标题、OSC 7 工作目录、BEL。
- **统一自绘菜单与专用矢量图标**：标题栏 Shell 下拉、标签页右键、终端面板右键全部使用同一套自绘 `PopupMenu`（圆角浮层、Lucide 矢量图标、说明/快捷键/「默认」徽标、危险动作着色、键盘 ↑↓ / Enter / Esc、点击遮罩关闭），不再弹出系统白底菜单，也不再拿菜单文字首字当图标；全局引入 78 个官方 Lucide SVG 图标（`assets/icons/lucide/`，ISC 许可，`src/Icon.tsx` 按主题 `tintColor` 着色），最小化 / 最大化（还原）/ 关闭按钮与工具栏、标签页、面板头部、命令面板、设置页全部使用矢量图标，零字符图标。关闭按钮在空闲或仅有前台子进程时都不再直接退出：主窗口关闭（X / Alt+F4）会隐藏到托盘并保留全部会话、次级窗口与 Quake 热键，不弹退出确认；`nsh.json` 在 `capabilities` 中授予 `application: true` 并配置 `application.quitMode: "explicit"`，启动时再调用 `Application.setQuitMode("explicit")`，只有托盘「退出 Nori」或更新强制退出路径会清理全部会话/窗口并显式 `Application.quit()`，不残留也无常驻空进程。
- **本机字体选择器**：设置 → 外观与字体内置 `FontPicker`（Rust 通过 DirectWrite 枚举本机已安装字体并过滤符号字体），支持搜索（搜索时跨全部本机字体）、等宽/全部筛选、实时样张预览、常用预设一键选择与刷新；选中自动补齐 CJK/拉丁回退链并即时应用与写盘，无需手动敲字体名，手填字体栈仍可在「高级」折叠区编辑。
- **终端留白与对齐**：Direct2D 文本画布四周保留内边距（左 12 / 右 4 / 上 10 / 下 8 px），终端内容不再紧贴面板边框；网格行列、鼠标选区、分屏与 IME 候选锚点同步按内边距换算。
- **中文与宽字符**：中日韩宽字符宽度 2 与组合字符处理，字体回退链（首选字体 → Cascadia Mono / Consolas → 微软雅黑，emoji 由 DirectWrite 回退）。
- **标签与分屏**：多标签切换（`Ctrl+Tab` / `Ctrl+Shift+Tab`）、左右分屏（`Ctrl+Shift+D`）、上下分屏（`Alt+Shift+D`）、原生宽抓取带分隔条拖拽（横向与纵向比例实时调整并同步 PTY 网格行列、悬停显示强调色指示条、双击恢复初始比例，不重建会话）、`Alt`+方向键切焦点、活跃前台进程关闭二次确认。
- **效率工具**：模糊搜索命令面板（`Ctrl+Shift+P`，打开即重置选中项、键盘选择自动滚动跟随）、回滚搜索高亮与上下跳转（`Ctrl+F`）、自绘终端右键菜单、智能 `Ctrl+C`（有选中复制、无选中发 `^C`）与 `Ctrl+V`、鼠标滚轮与鼠标事件上报。
- **多行粘贴保护**：含换行的剪贴板内容默认先在内联横幅预览，预览保留真实换行、展示总行数与目标 Shell，确认后才送入 Shell，也可按 `Esc` 取消。
- **产品级视觉与可访问性**：标题栏最左侧为侧栏开关，右侧动作使用 30×28 纯图标按钮（保留悬停 tooltip 与无障碍标签：侧栏 / 分屏 / 命令 / 搜索 / 设置 / 关于），新建标签为 `+` / `▾` 无边框图标组；统一按钮、标签页、主题卡片、编码分段控件与开关的悬停、按下和键盘聚焦态；八款内置主题全部通过 WCAG AA 文字对比度校验（含 `Nori Aurora` 深色、`Nori Paper` 浅色与跟随系统）。
- **工作台体验**：字体/字号/行距、光标样式、回滚行数、快捷键表与 JSON 编辑、工作区恢复、首次欢迎卡（键帽化快捷键提示）、关于页（版本、构建信息、开源许可、传输通道诊断、检查更新）、结构化本地日志、Shell 退出占位卡片一键重启；窄窗口（700×500）与高 DPI 下保持完整对齐。
- **v0.3.0 工作台增强**：可折叠工作区侧栏（标签、分屏、SSH 主机与运行状态）、`themes/` 自定义主题 JSON 热加载与诊断、结构化回滚快照导出，以及基于系统 OpenSSH 的 SSH 主机簿 / `~/.ssh/config` 导入 / 快速连接 / 一键 SSH 标签与分屏会话（Phase 1，不保存密码或私钥）。
- **v0.4.4 MSIX 资源管理器新式右键菜单**：`NoriContextMenu.dll` 随 MSIX 打包注入并校验内嵌身份清单，支持 `Directory` 与 `Directory\Background`；MSIX 设置页的 Windows 集成开关固定为清单提供状态，命令面板不再提供注册表项，Inno / 便携版行为不变。
- **v0.4.3 PowerShell 提示符集成修复**：提示符返回完整 OSC 133 字符串交 PSReadLine 渲染；多行完整性基于 `Parser.ParseInput` 的 `IncompleteInput`，空 Enter/重绘不误发标记；失败 cmdlet 报 `1`、原生命令保留真实退出码，仅默认 `AcceptLine` 安装 Enter 钩子；`Invoke-Expression` 读取脚本兼容默认 `Restricted` 策略，仍不读写 `$PROFILE` 或 `AutoRun`。
- **v0.4.2 界面细节与截图一致性**：标题栏最左侧为侧栏开关（`Ctrl+Shift+B` 不变），侧栏内部不再保留重复的顶部收起行；标题栏标签与侧栏共享焦点窗格实时 cwd；全部 14 张实机截图的示例会话重做；自绘 `PopupMenu` 打开时不预选任何选项，悬停或 `↑`/`↓` 才高亮。
- **v0.4.1 界面降噪**：标题栏移除品牌文字与动作文字标签、改为纯图标按钮组（新建标签为 `+` / `▾`）；工作区侧栏收窄到 208px，标签/窗格/SSH 主机改为单行轻量列表，完整路径与目标放入 tooltip，单分组不显示分组标题；14 张实机截图同步刷新。
- **v0.4.0 状态栏快捷菜单与显式 Shell 集成**：点击状态栏右侧即可切换字号、主题、材质（实色 / Mica / Mica Alt）与终端遮罩 0–100%，无需进入设置；PowerShell 提示符集成默认关闭，开启后仅影响 Nori 新发起的本地 PowerShell 会话、绝不修改任何启动脚本，关闭开关即恢复（详见 [CHANGELOG](CHANGELOG.md) 与 ADR-045）。
- **v0.3.1 字号缩放与自动重排**：`Ctrl+=` 放大字体（`Ctrl+-` 缩小、`Ctrl+0` 重置），字号变化后终端网格立即按新字号重排并同步 PTY 尺寸，缩到 8px 也会填满窗格底部。
- **可靠的签名自更新与自定义镜像**：更新请求显式接入系统原生 TLS 后端（Windows SChannel），修复「未配置 TLS 后端」导致检查更新失败的问题；关于页可配置自定义 GitHub 镜像（`https://` 前缀如 `https://ghproxy.net/`、含 `{url}` 的模板，或完整 `latest.json` 地址），检查更新与下载资产按「官方源 → 自定义镜像 → 官网镜像」依次尝试，非法地址拒绝保存，所有来源仍须通过 Ed25519 清单签名与 SHA-256 校验。
- **资源管理器集成**：目录与背景右键“在此处打开 Nori”。Inno 安装版写入 `HKCU\Software\Classes\...`（免管理员），绿色版在标准模式（无 `portable.flag`）可在设置一键开关；MSIX 包在 Windows 11 通过应用清单提供新式文件夹右键菜单（`NoriContextMenu.dll`），不写入注册表，设置页与命令面板中的 HKCU 开关自动禁用。

## 下载与安装（Windows x64）

从 [GitHub Releases](https://github.com/tiramission/nori/releases/latest) 下载最新版本（当前 v0.4.4）：

| 形态 | 带版本号资产 | 固定名别名 | 适用人群 |
| --- | --- | --- | --- |
| **Inno 安装版** | `Nori-0.4.4-setup.exe` | `Nori-setup.exe` | 主力日常使用：安装到 `%LOCALAPPDATA%\Programs\Nori`（免管理员）、开始菜单项、资源管理器右键菜单、静默原地升级。 |
| **绿色便携版 `.zip`** | `Nori-0.4.4-windows-x86_64.zip` | `Nori-portable.zip` | 零足迹 / 随身 U 盘：解压即运行 `Nori.exe`，配置和日志全部留在同级 `data\`。 |
| **MSIX 包** | `Nori-0.4.4-windows-x86_64.msix`（附 `Nori.cer`） | `Nori.msix` | 需要包标识与系统包管理侧载的用户。 |

### 代码签名如实说明（安装前请阅读）

Nori 是开源社区项目，**未购买商业 EV/OV 代码签名证书**。

- **`.exe` 安装版（SmartScreen）**：首次运行可能弹出蓝色“Windows 已保护你的电脑”。先对照 `SHA256SUMS.txt` 核对文件哈希，再点击 **“更多信息” → “仍要运行”**。
- **`.msix`（自签名证书）**：Windows 只安装签名证书受信任的 MSIX 包。每个 Release 都会附带公开证书 `Nori.cer`（不含私钥）。确认哈希后，由你**显式手动**信任到当前用户的 `TrustedPeople`：

  ```powershell
  # 先核对哈希（与 Release 页面的 SHA256SUMS.txt 对照）
  Get-FileHash .\Nori.cer, .\Nori-0.4.4-windows-x86_64.msix -Algorithm SHA256

  # 显式手动导入当前用户受信任人证书库（侧载所需；不需要管理员权限导入 CurrentUser）
  Import-Certificate -FilePath .\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople

  # 安装 MSIX（请勿手工覆盖 MSIX 沙盒目录内文件）
  Add-AppxPackage -Path .\Nori-0.4.4-windows-x86_64.msix
  ```

> **从 `0.1.0` MSIX 升级请注意**：`0.1.1` 起包标识统一为 `io.github.tiramission.nori`（`0.1.0` 为 `io.github.tiramission.mytermnsh`）。若你安装过 `0.1.0` MSIX，请先执行 `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage` 卸载旧包，再安装 `0.2.0`。不会删除 `%APPDATA%\Nori` 配置；绿色版与 Inno 安装版原地升级不受影响。

  Nori 自身**绝不**擅自导入证书或修改系统信任库。如需撤销信任：`Get-ChildItem Cert:\CurrentUser\TrustedPeople | Where-Object Subject -eq 'CN=Nori' | Remove-Item`。

### 绿色便携模式 vs 标准模式

程序启动时在 Rust 路径解析层检测 `Nori.exe` 同级是否存在空文件 `portable.flag`：

| 模式 | 触发条件 | 配置与工作区会话 | 日志目录 |
| --- | --- | --- | --- |
| **Portable 便携** | `Nori.exe` 同级有 `portable.flag`（便携 zip 已内置） | `<exe目录>\data\` | `<exe目录>\data\logs\` — **绝不向 `%APPDATA%` 写任何文件** |
| **Standard 标准** | Inno 安装（无 `portable.flag`） | `%APPDATA%\Nori\` | `%LOCALAPPDATA%\Nori\logs\` |
| **MSIX 打包** | 带包身份运行（由 `GetCurrentPackageFamilyName` 识别，`portable.flag` 仍优先） | `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Roaming\Nori\`（Windows 对 `%APPDATA%\Nori` 的虚拟化落盘位置） | `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Local\Nori\{logs,cache}\` |

> `0.1.8` 起 MSIX 版显式解析上述 `LocalCache` 物理路径：设置页显示真实路径，「编辑 config.json」交给外部记事本也能打开同一份文件，老 MSIX 用户之前虚拟化写入的数据位于同一位置可无缝沿用。

Inno 卸载默认保留 `%APPDATA%\Nori` 用户配置（非静默卸载弹窗询问是否一并删除；静默卸载不动配置）。资源管理器右键菜单绿色版可在设置页一键开启/关闭（只写 `HKCU`，不改 `PATH`、不写系统注册表）。

## 自更新（真实可用，非跳转链接）

由 Rust 模块 `updater.rs` 实现，TSX 负责进度条与更新横幅：

1. **检查源**：主源 `https://github.com/tiramission/nori/releases/latest/download/latest.json`，主源不可达时自动回退官网镜像 `https://tiramission.github.io/nori/latest.json`（`.sig` 同步镜像）。
2. **签名校验**：`latest.json` 必须通过内嵌公钥（`keys/release.pub`）的 **Ed25519** 分离签名（`latest.json.sig`）验签；下载完成后还逐资产校验 **Ed25519 资产签名**、**SHA-256** 与字节大小。任一不符立即拒绝，原文件不动。
3. **分渠道执行**：
   - **绿色 zip**：后台下载验签后，由隐藏窗口辅助脚本等待旧进程退出 → 备份旧文件到临时目录 → 替换文件但**完整保留 `portable.flag` 与整个 `data\` 目录** → 校验新文件哈希 → 失败自动回滚备份并重启旧版。
   - **Inno 安装版**：下载验签 `setup.exe` → 退出主程序并以 `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` 原地升级 → 拉起新版。
   - **MSIX**：当前进程内直接调用 Windows 部署 API（`PackageManager::AddPackageByUriAsync` + `AddPackageOptions` 的 `ForceTargetAppShutdown`/`ForceAppShutdown`），更新前先 `RegisterApplicationRestart` 注册更新后自动重启，部署失败会把原因显示在关于页而不卡在「更新中」；**绝不裸覆盖 MSIX 沙盒内文件**，也不再通过继承包身份的子进程 `Add-AppxPackage` 安装。
4. **非打扰体验**：启动后后台静默检查一次（设置可关闭自动检查），只有发现新版才显示小横幅/角标；关于页与设置页均可手动“检查更新”。

## 从源码构建

所有依赖均来自 crates.io、NSH 官方发布包或本仓库源码，无私有预编译 `.lib`/`.dll` 路径依赖：

- Windows 10 (1809+) / Windows 11 x64
- **NSH CLI 0.12.0**（含 `windows-linker` 组件；安装脚本见 `scripts/install-nsh.ps1`，不要对 0.12.0 执行 `nsh upgrade`）
- Rust MSVC 稳定版（1.101+）、VS 2022 Build Tools（MSVC + Windows SDK）、`libclang`
- Inno Setup 6（`ISCC.exe`）用于安装版；Windows SDK 的 `makeappx.exe` 和 `signtool.exe` 用于 MSIX
- Node.js 22 用于清单签名脚本与官网构建

```powershell
# 务必克隆到短路径（深层路径会触发 Windows 32767 字符命令行上限）
git clone https://github.com/tiramission/nori.git C:\dev\nori
Set-Location C:\dev\nori

# TSX 与原生绑定类型检查（0 error, 0 warning）
nsh check

# Rust 单测、clippy、格式检查
cargo test --manifest-path ext/nori-native/Cargo.toml
cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/nori-native/Cargo.toml --all -- --check

# 无头 TSX 端到端集成测试（18 个场景：PTY/管道会话、横纵分屏拖拽、VT、IME 桥、粘贴保护、关闭确认、菜单与方向键、终端跨行拖拽选区、窗口背景材质、镜像持久化、命令面板、吞吐、布局、字体选择与图标、字号缩放与网格重排）
$env:NSH_RUSTC_CACHE = "0"
nsh test App.test.tsx --headless --reporter default

# 构建 Win32 原生运行包
nsh build
```

### 一键构建三种发行包

```powershell
# 1. 生成本地自签名证书与发布密钥（均在仓库外，.gitignore 排除）
.\scripts\new-dev-cert.ps1 -OutDir $env:USERPROFILE\.nsh-keys\msix

# 2. 构建 Inno setup.exe + 便携 zip + 签名 MSIX
.\scripts\build-windows.ps1 `
  -Version 0.4.4 -Build 1 `
  -OutDir C:\dev\nori\dist\windows `
  -PfxPath $env:USERPROFILE\.nsh-keys\msix\nori-dev.pfx `
  -CerPath $env:USERPROFILE\.nsh-keys\msix\nori.cer `
  -MsixPassword (Get-Content $env:USERPROFILE\.nsh-keys\msix\cert-password.txt -Raw).Trim()
```

### 本地端到端自更新测试

```powershell
# 使用 0.1.11 与本地 0.4.4 便携包（-Version010 0.1.11 -Version011 0.4.4），在 127.0.0.1 临时 HTTP 服务器上跑 5 个用例：
# 正常更新保留 data/、篡改 zip 拒更、伪造 Ed25519 签名拒更、替换失败回滚、主源 404 回退镜像。
pwsh -NoProfile -File .\scripts\test-update-e2e.ps1 -WorkDir C:\dev\nori-update-e2e -Version010 0.1.11 -Version011 0.4.4
```

## 仓库结构

```text
App.tsx                       入口挂载与顶层布局（标题栏 / 标签栏 / 状态栏 / 空态 / 错误兜底）
App.test.tsx                  20 个端到端无头集成测试
NativeShot.test.tsx           离屏真实 Win32 Direct2D 截图与全屏 TUI 验证测试
src/
  ui.tsx                      设计系统原语（按钮、图标按钮、徽标、键帽、开关、对比度工具）
  store.ts                    signal 响应式状态、快捷键、命令面板、配置持久化、toast 语义
  Sidebar.tsx                 工作区侧栏（标签/分屏导航、SSH 远程主机列表与快速操作）
  types.ts                    类型、格式化与编码/参数辅助
  PaneView.tsx                终端面板、键盘/鼠标/IME 处理、退出占位卡片
  SplitTreeView.tsx           二叉分屏树渲染与分隔条拖拽
  Overlays.tsx                命令面板、搜索栏、粘贴保护条、关闭确认框、欢迎卡、toast
  SettingsView.tsx            设置中心 GUI（主题卡片、字体排版、Shell 配置、行为、快捷键、系统）
  AboutView.tsx               关于、许可、更新入口、传输通道诊断复制
  testBridge.ts               测试桥（无头 host 通道 + 受限目录原子文件桥）
ext/nori-native/              Rust nshm 扩展（crate nori-native）
  src/pty.rs                  ConPTY / 回退管道启动、进程树与退出码处理
  src/vt.rs, grid.rs          VT/OSC 解析、屏幕网格、回滚、宽字符、选区
  src/encoding.rs             UTF-8 / GBK (CP936) 增量解码
  src/engine.rs               会话线程、帧预算脏行快照、搜索、输入与粘贴预览
  src/surface.rs              Direct2D / DirectWrite 原生网格绘制组件
  src/palette.rs              内置主题、themes/ 动态注册表、诊断与 WCAG AA 对比度校验
  src/ssh.rs                  系统 OpenSSH 定位、主机清洗、参数构建、~/.ssh/config 导入与快速连接解析
  src/config.rs, paths.rs     配置校验/原子落盘、portable.flag 与 MSIX LocalCache 物理路径解析
  src/updater.rs              清单验签、SHA256、下载器、替换/回滚与 Inno/进程内 MSIX 部署流程
scripts/                      打包、证书/密钥/清单签名、CI 版 NSH 安装、死链检查、E2E 测试
.github/workflows/            ci.yml、release.yml、pages.yml、release-cache.yml
website/                      VitePress 中文优先双语官网（默认中文在 `/`，英文在 `/en/`，base `/nori/`）
docs/                         ARCHITECTURE.md、DECISIONS.md（ADR）、screenshots/、验收记录
```

## 文档索引（中文优先）

- [STATUS.md](STATUS.md) — 当前版本里程碑、验收数据与发布证据（英文版：[STATUS.en.md](STATUS.en.md)）
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 架构与模块职责（英文版：[docs/ARCHITECTURE.en.md](docs/ARCHITECTURE.en.md)）
- [docs/DECISIONS.md](docs/DECISIONS.md) — 架构决策记录 ADR-001 ~ ADR-049（英文版：[docs/DECISIONS.en.md](docs/DECISIONS.en.md)）
- [CHANGELOG.md](CHANGELOG.md) — 版本变更记录（英文版：[CHANGELOG.en.md](CHANGELOG.en.md)）
- [CONTRIBUTING.md](CONTRIBUTING.md) — 贡献指南（英文版：[CONTRIBUTING.en.md](CONTRIBUTING.en.md)）
- [SECURITY.md](SECURITY.md) — 安全策略与漏洞报告（英文版：[SECURITY.en.md](SECURITY.en.md)）

## CI 与发布流水线

- **CI**（`.github/workflows/ci.yml`）：PR（仅 `base=main`、非 draft，新提交自动取消旧运行）与 `main` push 先由轻量 `changes` job 按改动路径分类。仅文档/官网改动（`*.md`、`docs/`、`website/`、Issue/PR 模板等）跳过 Windows 构建，只运行 Ubuntu 上的 `docs` job（VitePress 构建 + 死链检查）；涉及代码或工作流时才并行运行 `windows-rust`（`cargo fmt --check`、`cargo clippy -D warnings`、`cargo test`、强制真实 ConPTY 测试 `NORI_REQUIRE_REAL_CONPTY=1`）与 `windows-nsh`（从官方 Release 下载固定 NSH 0.12.0 与 `windows-linker` 并校验 SHA-256，不执行 `install.ps1` 或 `nsh upgrade`，运行 `nsh check`（0 错误 0 警告）、`nsh build` 与真实 ConPTY 下的 `nsh test App.test.tsx`）。各 Windows job 先复制到短路径 `C:\mt` 再恢复按依赖哈希归一化的分层缓存（`actions/cache` v6，Node 24 运行时）；PR 只读缓存、不保存缓存，缓存仅由 `main` 上的代码运行写入，`workflow_dispatch` 可强制运行全部 job。`release-cache.yml` 独立负责在依赖/打包/发布工作流变更 push 到 `main` 或手动触发时预热 release runner 缓存，PR 不再出现被跳过的 job，tag 触发的 Release 仍按相同 key 恢复 `main` 缓存。CI 不使用任何国内镜像。
- **Release**（`.github/workflows/release.yml`，推送 `v*` tag 或 `workflow_dispatch` 指定 tag 并可选 `dry_run` 演练）：从 `main` 恢复 NSH 与 release-runner 缓存，校验 tag、`nsh.json`、`Cargo.toml` 三者版本一致，构建安装版、绿色 zip（含 `portable.flag`）、签名 MSIX（附 `Nori.cer`），用 Secrets 中的 Ed25519 私钥签名 `latest.json`，生成 `SHA256SUMS.txt` 与中文优先的 Release Notes（由 `CHANGELOG.md` 生成，附英文折叠摘要），发布正式（非 draft、非 prerelease）Release，并触发 Pages 重新部署镜像 `latest.json`。

## v0.4.4 已知限制（如实披露）

- **SSH Phase 1 依赖系统 OpenSSH 客户端**：Nori 不内嵌 SSH 协议栈也不捆绑 `ssh.exe`；需在 Windows「设置 → 应用 → 可选功能」启用「OpenSSH 客户端」（Windows 10 1809+ 自带）。认证、主机指纹校验、2FA 与 ProxyJump 全部由 OpenSSH 与 `~/.ssh/config` 处理，Nori 只保存主机记录与启动参数。SFTP 文件管理、端口转发 UI、内置密钥生成与 SSH 专用状态栏不在 Phase 1 范围。本机 `condrv` 不可用走管道回退时 `ssh.exe` 不会分配伪终端；真实 ConPTY 主机不受影响。
- **自定义主题范围**：仅监听配置同级 `themes/` 目录的顶层 `*.json`（不递归），后台每 1.8 秒比对一次指纹，修改保存后最多约 2 秒生效；主题格式限于 Nori 调色板字段，不改变终端布局、字体或图标。
- **无商业代码签名证书**：安装版有 SmartScreen 提示；MSIX 为自签名，需要用户显式导入 `TrustedPeople`。
- **MSIX 新式右键菜单的系统与验收边界**：新式文件夹右键菜单仅在 Windows 11 的 MSIX 渠道提供，Windows 10 请使用 Inno 安装版的 HKCU 菜单；MSIX 不提供关闭该菜单的注册表开关。本地开发机因自签名证书链信任与开发者模式限制未能执行 `Add-AppxPackage` 实装，Explorer 中菜单的显示与点击需以 Release 的受信任签名 v0.4.4 MSIX 在 Windows 11 实机确认。
- **IME 与 Quake 的手工验证边界**：Quake 默认关闭；真实微软拼音/TSF 的 \WM_IME_COMPOSITION\ 与候选框视觉位置、多显示器与真实键盘热键冲突、失焦隐藏的桌面体验无法由当前无人值守自动化替代，需按 \docs/IME.md\ 清单手工确认；v0.2.6 的托盘彩色 PNG 图标与 Quake 真实桌面背景模糊同样属于 Windows 11 实机视觉验收项。IME 锚点逻辑、Quake 窗口布局/显示隐藏/普通工作区隔离/关闭清理与快捷键注册状态机已由 \WorkspaceFeatures.test.tsx\ 与真实 Windows target 的 \DesktopFeatures.test.tsx\ 覆盖。
- **MSIX 自更新与配置路径**：`0.1.8` 的 MSIX 自更新改为进程内 Windows 部署 API，配置路径改为显式 `LocalCache` 物理路径；`0.1.11` 修复了 `0.1.9` 在自更新时把 `fs::canonicalize` 返回的 `\\?\` 扩展长度路径编码为 `file://%3F/...` 无效 URI 的问题（错误 `MSIX 更新包地址无效 ... HRESULT 0x80070057`）。该缺陷位于 `0.1.9` 自身的更新器内，若仍在使用 MSIX 0.1.9，请手动安装一次 `0.2.0`（安装包或 MSIX），此后可正常应用内自更新。更新部署等待保持 150ms 有界轮询与超时中文报错；部署完成后若系统未自动拉起新包，更新器会显式重启更新后的 MSIX 包。原 MSIX Update E2E 工作流与脚本已在 v0.2.3 移除，不随发布运行。
- **窗口背景材质**：NSH 0.12.0 不提供整窗数值 alpha / 分层窗口调光接口，但提供 `transparent` 透明合成窗口、窗口级 `backdrop` 系统材质（Mica / Mica Alt，Windows 11 build 22621+）与视图级 `windows.backdrop.material: "blur"`（HostBackdropBrush，Windows 11 build 22000+）。设置 → 外观与字体提供「窗口背景材质」三选一（实色 / Mica / Mica Alt），写入 `windowBackdrop`：Mica 以桌面壁纸取色、着色更轻，Mica Alt（WinUI 的标签页层次变体）叠加更强着色；主窗口与次级普通窗口使用窗口级 Mica / Mica Alt 覆盖整个窗口，Quake 是 `panel` + `frame: "none"` 无边框窗口，DWM 窗口级 Mica 不生效，因此创建时始终请求 `transparent: true` 建立合成表面（v0.2.7），材质激活时其根视图改用视图级系统背景模糊让终端正文透出真实模糊，面板标题栏保持不透明避免下层窗口控件透出。材质激活时终端正文默认叠加 50% 主题背景遮罩（`materialOverlayOpacity`，0–1 钳制；0% 纯材质，100% 等同实色终端背景；设置 → 外观与字体提供 0% / 25% / 50% / 75% / 100% 选项），仅作用于终端正文，卡片、菜单与弹窗保持实色以确保可读性。切换采用两阶段过渡（进入材质先挂载原生 backdrop 再透明化表面，切回实色先重绘不透明表面再移除 backdrop），避免切换时背景闪烁；`windowOpacity` 仅保留为旧配置兼容字段。旧版 Windows 不支持系统材质时自动回退为实色并禁用材质选项。
- **ConPTY 与 PipeFallback 边界**：本机若 `CreatePseudoConsole` 失败（例如受限沙箱内核的 `condrv` 返回 `0x80070006`），会自动回退到重定向管道加 PowerShell 引导循环。在 PipeFallback 下，依赖 Win32 控制台句柄的第三方原生 TUI（例如不经 ANSI 而直接调用 Win32 Console API 的程序）表现可能与真实 ConPTY 不同；标准 ANSI alternate screen（`1049h`/`1049l`）全屏 TUI 正常。健康 Windows 主机与 GitHub `windows-latest` 上走真实 ConPTY 并由 `NORI_REQUIRE_REAL_CONPTY=1` 测试验证。

## 隐私

Nori **零遥测**、无统计 SDK、不上传崩溃报告。唯一的网络请求是更新检查和更新包下载（GitHub Releases 或官网 Pages 镜像）。终端回滚内容只存在于内存与你自己导出的文件中；开启会话恢复时仅保存标签分屏结构和工作目录，不保存回滚文本。

## 许可证与致谢

MIT License，见 [LICENSE](LICENSE)。

- 基于 Longbridge 开源的 [Native Shell（NSH）](https://nsh.dev)（`nsh`、`nsh-core` 0.12.0）。
- Windows 内建 ConPTY、Direct2D/DirectWrite，以及 Rust 生态依赖（`serde`、`ed25519-dalek`、`sha2`、`zip`、`unicode-width`、`encoding_rs`、`ureq`、`windows-sys` 等，完整清单见 `ext/nori-native/Cargo.toml` 与应用内“关于 → 开源许可”）。