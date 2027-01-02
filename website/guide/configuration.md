# 配置文件参考

## 文件路径：标准模式与便携模式

配置文件和数据存放位置由启动时的运行模式决定（判断依据：exe 同级目录是否存在 `portable.flag`）：

| 文件 / 目录 | 标准模式（无 `portable.flag`） | 便携模式（有 `portable.flag`） |
| --- | --- | --- |
| 配置文件 | `%APPDATA%\Nori\config.json` | `<exe目录>\data\config.json` |
| 会话恢复状态 | `%APPDATA%\Nori\session.json` | `<exe目录>\data\session.json` |
| 数据目录 | `%APPDATA%\Nori` | `<exe目录>\data` |
| 日志目录 | `%LOCALAPPDATA%\Nori\logs` | `<exe目录>\data\logs` |
| 缓存目录 | `%LOCALAPPDATA%\Nori\cache` | `<exe目录>\data\cache` |

便携模式下，Nori **绝不向 `%APPDATA%\Nori` 或 `%LOCALAPPDATA%\Nori` 写入任何文件**。你也可以随时在软件内 **关于 → 诊断信息** 中查看当前生效的真实路径。

## 修改配置的方式与容错

- **内置 GUI 设置中心（`Ctrl+Alt+S`）：** 保存即写入磁盘并实时应用到运行中的会话（字号、行距、主题、光标样式、粘贴确认、快捷键等）。
- **手动编辑 `config.json`：** 用任意编辑器修改保存后，重启 Nori 或在设置页重新加载即可生效。
- **损坏配置容错：** 如果 `config.json` 不是合法 JSON，Nori **不会崩溃**，而是回退到默认配置，并在界面显示非阻断提示（`configNotice`）说明配置文件解析失败。磁盘上的损坏文件在你手动保存新配置之前不会被覆盖。

## 顶层字段与默认值

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `fontFamily` | string | `"Cascadia Mono, JetBrains Mono, Consolas, Microsoft YaHei, Segoe UI Emoji, monospace"` | 逗号分隔字体栈；中文自动回退微软雅黑，emoji 回退 Segoe UI Emoji。可在「设置 → 外观与字体 → 字体」的本机字体选择器中搜索点选（自动补齐 Consolas / Cascadia Mono / 微软雅黑回退链），也可手动编辑 |
| `fontSize` | number | `14` | 等宽字体字号（范围 8–48 px，超出自动收敛到边界） |
| `lineHeight` | number | `1.25` | 行高倍数（范围 1.0–2.2，超出自动收敛到边界） |
| `theme` | string | `"system"` | `"system"`、8 款内置主题（`nori-aurora`、`nori-paper`、`tokyo-night`、`dracula`、`catppuccin-mocha`、`solarized-dark`、`solarized-light`、`github-light`），或 `themes/` 目录中自定义主题的 `id`；自定义主题文件被删除或失效时自动回退 `system` |
| `cursorStyle` | string | `"block"` | `"block"`、`"bar"` 或 `"underline"`（Shell 发来的 DECSCUSR 序列也可更新当前形状） |
| `cursorBlink` | boolean | `true` | 光标闪烁动画开关 |
| `profiles` | Profile[] | 自动探测（`powershell-7`、`powershell`、`cmd`、WSL） | 自定义 Profile 合并列表 |
| `defaultProfileId` | string | 自动（有 pwsh 则 `powershell-7`，否则首个可用项） | `Ctrl+Shift+T` 和启动默认使用的 Profile ID |
| `scrollbackLines` | number | `10000` | 每个会话最大保留的回滚行数（范围 100–200000；保存或重载配置后立即应用到当前所有会话与新建会话） |
| `confirmCloseActive` | boolean | `true` | 关闭有前台子进程运行的面板/标签前二次确认 |
| `pasteConfirmMultiline` | boolean | `true` | 多行粘贴前弹出内联确认条 |
| `bracketedPaste` | boolean | `true` | 在 ConPTY 上响应 DECSET 2004 bracketed paste 模式 |
| `smartCtrlC` | boolean | `true` | 有选中文本时 Ctrl+C 复制，无选中时发送中断 |
| `smartCtrlV` | boolean | `true` | Ctrl+V 粘贴 |
| `clipboardWrite` | string | `"allow"` | OSC 52 剪贴板写入策略：`"allow"` 允许（兼容 tmux/SSH）或 `"deny"` 忽略终端程序写入请求；可在 设置 → 行为 切换 |
| `restoreSession` | boolean | `true` | 启动时从 `session.json` 恢复上次标签与目录 |
| `welcomeDismissed` | boolean | `false` | 首次启动欢迎卡片是否已关闭 |
| `autoCheckUpdates` | boolean | `true` | 启动后在后台静默检查一次 GitHub Releases `latest.json` |
| `updateChannel` | string | `"stable"` | 更新通道标识（稳定版 `"stable"`） |
| `updateMirrorUrl` | string | `""` | 可选的自定义 GitHub 镜像源：`https://` 前缀（如 `https://ghproxy.net/`）、含 `{url}` 的模板，或完整 `latest.json` 地址；留空仅用官方源。可在关于页可视化配置，非法值会被拒绝保存 |
| `windowBackdrop` | string | `"solid"` | 窗口背景材质：`"solid"`（默认实色）、`"mica"`（Windows 11 云母，桌面壁纸材质·着色更轻）、`"mica-alt"`（标签页云母·着色更强）。NSH 0.12.0 不提供整窗数值 alpha，仅支持系统材质；主窗口与次级普通窗口的材质覆盖包括终端正文在内的整个窗口，Quake 面板使用系统背景模糊，卡片、菜单与弹窗保持实色；需要 Windows 11 build 22621+，旧系统自动回退 `solid`，可在 设置 → 外观与字体 可视化切换 |
| `materialOverlayOpacity` | number | `0.5` | 终端背景遮罩不透明度（0–1，钳制到该范围）：材质激活时把当前主题的终端背景色以该不透明度叠在材质之上，提升杂乱壁纸下的可读性；`0` 为纯材质、`1` 终端正文等同实色背景。仅作用于终端正文，标题栏/状态栏/设置页不受影响；`solid` 模式忽略。设置 → 外观与字体 与底部状态栏「材质」菜单都提供 0% / 25% / 50% / 75% / 100% 快捷选项（v0.4） |
| `windowOpacity` | number | `1` | 旧配置兼容字段；NSH 0.12.0 无整窗数值 alpha 调光接口，Nori 不再用它控制窗口 |
| `maxWindows` | number | `8` | 普通窗口数量上限（最小 2，最大 12，与 `nsh.json` 的 `windows.max` 一致）；Quake 窗口不占配额 |
| `workspaceTemplates` | object[] | `[]` | 命名工作区模板列表：最多 32 个模板，每个最多 16 个标签、每标签 1–16 个窗格；每项包含 `id`、`name`、`tabs`（`profileId`/`cwd`/`panes`/`direction` `"column"` 或 `"row"`）等字段，也可在 设置 → 窗口与工作区 可视化维护 |
| `quakeEnabled` | boolean | `false` | 是否启用 Quake 下拉终端（默认关闭，不影响普通启动行为） |
| `quakeHotkey` | string | Ctrl + 反引号键 | 全局展开/收起热键，保存前校验格式；设置页显示注册结果 |
| `quakeHeightPercent` | number | `45` | Quake 面板高度占显示器可见区域比例（钳制 25–90） |
| `quakeFullWidth` | boolean | `true` | `true` 贴顶满宽；`false` 时 70% 宽居中 |
| `quakeHideOnBlur` | boolean | `true` | Quake 面板失焦时自动隐藏 |
| `sidebarVisible` | boolean | `true` | 是否显示工作区侧栏（仅主窗口终端视图且宽度 ≥ 860px 时渲染，可用标题栏最左侧按钮或 `Ctrl+Shift+B` 切换） |
| `sshHosts` | SshHost[] | `[]` | SSH 主机簿（最多 64 台）。每项字段：`id`（由 Rust 清洗为小写 slug）、`name`、`host`、`user`、`port`（1–65535，默认 22）、`identityFile`（可选私钥路径）、`sshConfigAlias`（非空时以 `ssh <别名>` 启动并忽略直连地址）、`group`、`note`；`host` 与 `sshConfigAlias` 至少一项。由 Rust `sanitize_hosts` 去控制字符并拒绝以 `-` 开头或含空白的片段；Nori 不保存密码或私钥 |
| `shellIntegration` | boolean | `false` | 是否启用 PowerShell 提示符集成（OSC 133，v0.4）。默认关闭；开启后仅为 Nori 新发起的本地 PowerShell 7 / Windows PowerShell 会话追加 `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<数据目录>/shell-integration/nori-powershell.ps1') } catch { }"`，加载 Nori 自有脚本且不修改执行策略，绝不读取或修改 `$PROFILE`、`Microsoft.PowerShell_profile.ps1` 或注册表 `AutoRun`。详见[Shell 与提示符集成](./shell-integration.html) |
| `keybindings` | object | 23 个默认绑定 | 动作 ID → 按键组合字符串映射（见[快捷键](./keybindings.html)）；空字符串表示停用该绑定，保存前会校验未知动作、格式与重复绑定 |

## Profile 对象字段

`profiles` 数组中每一项支持：

| 字段 | 类型 | 示例 | 含义 |
| --- | --- | --- | --- |
| `id` | string | `"cmd"` 或 `"powershell-7"` | 唯一 Profile 标识 |
| `name` | string | `"命令提示符"` | 标签栏、命令面板和设置中显示的名称 |
| `command` | string | `"cmd.exe"` | 可执行文件路径或名称（通过 `PATH` 解析） |
| `args` | string[] | `["/k", "chcp 65001"]` | 启动参数数组（设置页添加配置时支持用单/双引号包裹含空格的参数） |
| `cwd` | string | `"C:\\Users\\jaign\\Codes"` | 启动工作目录（留空则使用默认/当前目录） |
| `encoding` | string | `"utf8"`、`"gbk"`、`"auto"` | 管道回退模式下的解码与输入编码；ConPTY 通道恒按 UTF-8。加载配置时别名会规范化（`utf-8` → `utf8`，`gb2312`/`cp936` → `gbk`），无法识别的值回退为 `auto` |
| `icon` | string | `"powershell"`、`"cmd"`、`"wsl"` | 面板标题栏图标标识 |

## 可直接复制使用的完整示例 `config.json`

```json
{
  "fontFamily": "JetBrains Mono, Cascadia Mono, Consolas, Microsoft YaHei, Segoe UI Emoji, monospace",
  "fontSize": 15,
  "lineHeight": 1.3,
  "theme": "nori-aurora",
  "cursorStyle": "bar",
  "cursorBlink": true,
  "defaultProfileId": "powershell-7",
  "scrollbackLines": 20000,
  "confirmCloseActive": true,
  "pasteConfirmMultiline": true,
  "bracketedPaste": true,
  "smartCtrlC": true,
  "smartCtrlV": true,
  "clipboardWrite": "allow",
  "restoreSession": true,
  "welcomeDismissed": true,
  "autoCheckUpdates": true,
  "updateChannel": "stable",
  "updateMirrorUrl": "",
  "windowBackdrop": "solid",
  "materialOverlayOpacity": 0.5,
  "windowOpacity": 1,
  "sidebarVisible": true,
  "sshHosts": [],
  "shellIntegration": false,
  "profiles": [
    {
      "id": "powershell-7",
      "name": "PowerShell 7",
      "command": "pwsh.exe",
      "args": ["-NoLogo"],
      "cwd": "C:\\Users\\jaign",
      "encoding": "utf8",
      "icon": "powershell"
    },
    {
      "id": "cmd-utf8",
      "name": "CMD (UTF-8)",
      "command": "cmd.exe",
      "args": ["/k", "chcp 65001>nul"],
      "cwd": "C:\\dev",
      "encoding": "utf8",
      "icon": "cmd"
    }
  ],
  "keybindings": {
    "newTab": "ctrl+shift+t",
    "closePane": "ctrl+shift+w",
    "closeTab": "ctrl+shift+f4",
    "splitRight": "ctrl+shift+d",
    "splitDown": "alt+shift+d",
    "commandPalette": "ctrl+shift+p",
    "search": "ctrl+f",
    "copy": "ctrl+shift+c",
    "paste": "ctrl+shift+v",
    "nextTab": "ctrl+tab",
    "prevTab": "ctrl+shift+tab",
    "focusLeft": "alt+left",
    "focusRight": "alt+right",
    "focusUp": "alt+up",
    "focusDown": "alt+down",
    "settings": "ctrl+alt+s",
    "zoomIn": "ctrl+equal",
    "zoomOut": "ctrl+minus",
    "zoomReset": "ctrl+0",
    "toggleFullscreen": "alt+enter",
    "toggleSidebar": "ctrl+shift+b"
  }
}
```

> **提示：** 从 GUI 保存配置时 Nori 会把补丁合并到已有配置对象中，因此你在 `config.json` 里写的自定义额外字段不会被清空。`config.json` 使用 UTF-8 无 BOM 编码（Windows 11 自带记事本默认保存格式即符合要求）。

## 自定义主题目录（`themes/`）

标准模式位于 `%APPDATA%\Nori\themes\`，便携模式位于 `<exe目录>\data\themes\`。在该目录放入一个 `.json` 文件（单个主题对象）或 `.json` 数组（多个主题），Nori 启动时加载、运行时每 1.8 秒比对一次目录指纹自动热重载，无需重启。也可在 设置 → 外观与字体 点击「导出当前主题模板」生成 `custom-theme.json` 作为起点。

```json
{
  "id": "ocean-dusk",
  "name": "Ocean Dusk",
  "appearance": "dark",
  "terminal": {
    "background": "#0F1B24", "foreground": "#D7E3EA", "cursor": "#5CC8FF", "cursorText": "#0F1B24", "selection": "#264A5E",
    "black": "#0B131A", "red": "#E06C75", "green": "#98C379", "yellow": "#E5C07B", "blue": "#61AFEF", "magenta": "#C678DD", "cyan": "#56B6C2", "white": "#D7E3EA",
    "brightBlack": "#5C6370", "brightRed": "#FF7B86", "brightGreen": "#B5E890", "brightYellow": "#FFD68A", "brightBlue": "#82C7FF", "brightMagenta": "#DE9BFF", "brightCyan": "#7CD4E0", "brightWhite": "#FFFFFF"
  },
  "ui": {
    "bg": "#0F1B24", "surface": "#152734", "surfaceAlt": "#1A2F3F", "elevated": "#203847", "hover": "#28475A",
    "border": "#2B4A5D", "text": "#E3EDF3", "textSecondary": "#A9BCC9", "textMuted": "#8CA3B2",
    "accent": "#5CC8FF", "accentText": "#06202B", "accentSoft": "#17394B",
    "danger": "#E06C75", "warning": "#E5C07B", "success": "#98C379"
  }
}
```

- 顶层字段为 `id`、`name`、`appearance`、`terminal` 与 `ui`；`terminal` 与 `ui` 都必须是完整对象（缺少任一颜色字段会被判为无效主题）。
- `id` 仅允许小写字母、数字、`-` 与 `_`，长度 ≤ 64，不能与 8 款内置主题重名，也不能同目录内重复；不合规文件会被忽略并在诊断列表报错。
- 颜色必须为 `#RRGGBB`（16 进制 6 位），保存为大写；`appearance` 取 `light` 或 `dark`（用于图标与 `system` 主题选择）。实际字段以「导出当前主题模板」生成的完整 JSON 为准（包含全部语义色与终端色）。
- 主题列表读取 `themes/` 下的顶层 `*.json`（不递归子目录）。损坏的 JSON 只影响该文件并生成诊断信息，其余主题照常加载；自定义主题文字对比度不足时会给出警告。设置页的「重新加载」按钮可手动触发立即重扫，后台轮询负责自动发现修改。

## SSH 主机簿与系统 OpenSSH

- Phase 1 不内嵌 SSH 协议，调用系统 OpenSSH 客户端：`%SystemRoot%\System32\OpenSSH\ssh.exe`（或 `PATH` 中的 `ssh.exe`）。若提示未找到，请在 Windows「设置 → 应用 → 可选功能」中启用「OpenSSH 客户端」。
- `sshHosts` 中每台主机：
  - 直连模式：`host` 必填、`user` 可选、`port` 默认 22、`identityFile` 可选（支持 `~` 展开），生成 `ssh.exe [-p 端口] [-i 私钥] [user@]host`。
  - 别名模式：填写 `sshConfigAlias` 后忽略直连地址，直接执行 `ssh.exe <别名>`，HostName/User/Port/IdentityFile/ProxyJump 等全部沿用 `~/.ssh/config`。
  - 快捷导入：设置 → SSH 主机 →「从 ~/.ssh/config 导入」只解析静态 `Host` 块（跳过含 `*`/`?`/`!` 的通配与 `Match` 块），按 `sshConfigAlias` 去重并追加为可再编辑的主机记录。
  - 快速连接输入框支持 `user@host`、`ssh://user@host:port`、`[ipv6]:port` 或裸 IPv6；主机或参数以 `-` 开头、包含空白、端口超出 1–65535 会被拒绝。
- 一键会话：侧栏主机列表、Shell 右键菜单、命令面板与设置页「连接」都会打开 `ssh:<主机 id>` 标签页（或分屏），标签显示「主机名 · SSH · target」；SSH 标签不继承本地当前目录，会话恢复时按主机记录重新解析。Nori 只保存主机记录与启动参数，不保存密码、口令或私钥，主机指纹校验、2FA、ProxyJump 与认证由 OpenSSH 原生负责。

## Shell 提示符集成（`shellIntegration`）

- 默认 `false`。在 设置 → Shell 配置 打开开关后，会写入 Nori 数据目录下的自有脚本 `<数据目录>\shell-integration\nori-powershell.ps1`（标准模式 `%APPDATA%\Nori\shell-integration\`，便携模式 `<exe>\data\shell-integration\`）。
- 仅对 Nori 新发起、命令为 `pwsh.exe` / `powershell.exe` 的本地 Profile 生效：为启动参数追加 `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本路径>') } catch { }"`（若已包含 `-NoExit` 仅追加 `-Command`）；通过读取脚本内容执行以兼容默认 `Restricted` 执行策略，不修改执行策略；已有 `-Command`、`-c`、`-EncodedCommand`、`-enc`、`-File`、`-f` 的 Profile 会跳过并在设置页显示原因。
- 脚本只在默认 `AcceptLine` Enter 绑定上安装 `133;C` 钩子，不覆盖自定义 Enter；未完成的多行输入、空 Enter 不会误发 `133;C` / `133;D`；失败 cmdlet 与原生程序退出码分别正确上报。
- 绝不读取、创建或修改 `$PROFILE`、`Microsoft.PowerShell_profile.ps1`、`profile.ps1`，也不写入注册表 `AutoRun`。关闭开关后新会话恢复原始参数；修改只影响新会话，不影响已运行会话。

## 命令行参数

- `Nori.exe` — 正常启动（若 `restoreSession` 开启则恢复上次会话布局）。
- `Nori.exe --cwd "C:\path\to\folder"` — 在指定工作目录下启动会话（资源管理器“在此处打开 Nori”右键菜单就是用这个参数传递目标文件夹的）。
