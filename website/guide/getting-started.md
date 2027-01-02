# 快速开始

Nori 是一款基于 **NSH 0.12.0**（Longbridge Native Shell）打造的 Windows 原生终端模拟器，**只使用 Native 后端**——Win32 原生窗口与 Direct2D/DirectWrite 绘制。壳层 UI 用 TypeScript/TSX 编写（`signal` / `computed` / `effect` 响应式体系），终端核心引擎（`ext/nori-native`）是 Rust，通过 `nshm` 暴露给界面层。

## 系统要求

- Windows 11 x64（推荐），或 Windows 10 1809（build 17763）及以上（带 ConPTY 支持）。
- 所有安装方式均**不需要管理员权限**。
- 推荐安装 PowerShell 7（`pwsh.exe`）。未安装 `pwsh` 时，Nori 自动回退到 Windows PowerShell（`powershell.exe`），再回退到命令提示符（`cmd.exe`）。

## 三分钟从下载到上手

1. 在 [安装与卸载](./installation.html) 页面选择适合你的包：
   - **安装版（`.exe`）**——推荐；按用户安装、开始菜单入口、资源管理器右键集成与静默自更新。
   - **绿色便携版（`.zip`）**——任意位置解压，双击 `Nori.exe`，所有数据留在 exe 同级 `data\`。
   - **MSIX 包（`.msix`）**——使用项目自签名证书签名的侧载包。
2. 从开始菜单启动 **Nori**，或直接运行 `Nori.exe`。
3. 首次启动会立即打开一个 `PowerShell 7`（或 Windows PowerShell）标签页，并在工作区上方浮出一张紧凑的非模态欢迎卡片。点击 **知道了** 或在终端里输入任意字符即可永久关闭。

## 内置 Shell 配置（Profiles）

Nori 启动时自动探测可用 Shell，并在标签栏下拉（`▾`）、命令面板和 **设置 → Profiles（Shell 配置）** 中展示：

| Profile ID | 名称 | 命令 | 默认编码 |
| --- | --- | --- | --- |
| `powershell-7` | PowerShell 7 | `pwsh.exe`（从标准安装路径或 `PATH` 解析） | `utf8` |
| `powershell` | Windows PowerShell | `powershell.exe` | `auto` |
| `cmd` | 命令提示符 | `%ComSpec%` / `cmd.exe` | `auto` |
| `wsl-<slug>` | 每个探测到的 WSL 发行版一个 | `wsl.exe -d <Distro>` | `utf8` |

WSL 发行版通过 `wsl.exe --list --quiet`（或 `wsl.exe -l -q`）的有界超时执行与 UTF-16LE 解码枚举，最多列出 16 个，即使 WSL 服务异常也不会卡死 Nori 启动。

## 日常工作流

- **新建标签页：** `Ctrl+Shift+T`（使用默认 Profile），或点击标签栏 **`+`**。
- **水平/垂直分屏：** `Ctrl+Shift+D`（向右分屏）、`Alt+Shift+D`（向下分屏），也可点命令栏 **分屏**。拖动分隔条可调整比例；每个面板都是独立 PTY 会话，各自拥有独立的屏幕网格与回滚区，绝不串流。
- **关闭面板 / 标签：** `Ctrl+Shift+W` 关闭当前焦点面板，`Ctrl+Shift+F4` 关闭当前标签。若面板内还有正在运行的前台子进程（如 `ping`、`ssh`、编译命令），Nori 会先弹出确认框。
- **命令面板：** `Ctrl+Shift+P` 打开模糊过滤动作列表。输入 `split`（分屏）、`theme`（主题）、`profile`（配置）或 `export`（导出）后按回车执行。
- **回滚搜索：** `Ctrl+F` 打开搜索条，点击 **Aa** 切换大小写敏感，按 **↑ / ↓** 或回车跳转匹配，按 `Esc` 或点 **×** 关闭。
- **状态栏快捷设置：** 直接点击底部状态栏右侧的字号、主题、材质与「更多」即可速调字号、配色主题、窗口材质/终端遮罩或跳转设置页。
- **PowerShell 提示符集成：** 默认关闭；需要 OSC 133 提示符跳转与退出码时，可在 **设置 → Shell 配置** 显式开启。Nori 只对自身新发起的本地 PowerShell 会话追加参数，绝不修改 `$PROFILE`（详见 [Shell 与提示符集成](./shell-integration.html)）。

## 中文输入与显示体验

- 等宽字体栈默认优先尝试 `Cascadia Mono` → `JetBrains Mono` → `Consolas`，中文回退到 `Microsoft YaHei`（微软雅黑），emoji 回退到 `Segoe UI Emoji`。也可以在 **设置 → 外观与字体 → 字体** 打开本机字体选择器，直接搜索并点选本机已安装的字体（自动补齐回退链、立即生效并保存）。
- 中日韩宽字符按 **2 列宽** 排布，组合字符（例如 `e` + 组合重音符号）附着在前一个基字符上，不会把网格列推错位。
- 输入法候选窗锚点跟随光标在屏幕网格中的行列位置更新。部分 Windows 系统输入法在独立桌面或受保护候选弹窗场景下的外观由系统决定，Nori 同时在终端内绘制**非干扰 IME 组合预览条**，组合未上屏时也能看见正在输入的拼音或候选文本。

## 会话恢复

默认开启 `restoreSession`：关闭 Nori 后再次启动，会恢复上次的标签页、分屏结构和工作目录。新开的会话进程是全新启动的（Nori 不伪造旧进程仍在运行），当前工作目录取自上次退出时通过 OSC 7 或进程句柄探测到的目录。在 **设置 → 会话** 可关闭此行为。

继续阅读：[安装与卸载](./installation.html) · [Shell 与提示符集成](./shell-integration.html) · [快捷键](./keybindings.html)。
