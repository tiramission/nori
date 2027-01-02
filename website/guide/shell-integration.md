# Shell 与提示符集成

Nori 会自动解析终端输出中的 **OSC 7** 获取当前工作目录，通过 **OSC 0 / OSC 2** 获取窗口标题，并显示在标签页、面板标题栏和会话恢复状态中。自 v0.2.0 起还支持 **OSC 133** 语义提示符（提示符标记与退出码，`Ctrl+Shift+Up` / `Ctrl+Shift+Down` 跳转，状态栏显示最近退出码）、**OSC 8** 超链接（悬停显示完整地址，`Ctrl+单击` 确认后打开，仅允许 http/https/mailto）、**DEC 1004** 焦点上报与 **DEC 2026** 同步输出；**OSC 52** 剪贴板写入默认允许，可在 设置 → 行为 中关闭。

## PowerShell 提示符集成（v0.4.0，默认关闭）

在 **设置 → Shell 配置 → Shell 提示符集成（PowerShell）** 中显式打开开关后，Nori 会为**新发起**的本地 PowerShell 7 / Windows PowerShell 会话追加启动参数，加载 Nori 数据目录下的自有脚本：

- **OSC 133 标记**：脚本在每次提示符返回包含 `133;A`（提示符开始）、原 prompt 文本与 `133;B`（命令输入开始）的字符串，由 PowerShell/PSReadLine 正常渲染（不直接写控制台，避免提示符宽度被算作 0）。PSReadLine 的 Enter 处理器只在输入非空且不是未完成的多行语句时输出 `133;C`，并记录命令执行前的 `$LASTEXITCODE` 与 `$Error[0]` 快照；下一次提示符仅在确实提交过命令时输出 `133;D;exit=<退出码>`（空 Enter 或提示符重绘不会重复发 D），失败 cmdlet 报 `1` 而不被上一条原生命令的陈旧 `$LASTEXITCODE` 干扰。若用户已自定义 Enter 键绑定（不是默认 `AcceptLine`），脚本不会覆盖它。标签页、提示符跳转与状态栏退出码依赖这些标记。
- **追加参数**：`-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本路径>') } catch { }"`（如果 Profile 的启动参数已包含 `-NoExit`，则只追加 `-Command ...`）。通过读取脚本内容并以 `Invoke-Expression` 加载，避免默认 `Restricted` 执行策略阻止 dot-source，同时不修改执行策略。设置页会逐项列出每个 PowerShell Profile 实际追加的参数与脚本完整路径。
- **不修改任何用户启动文件**：Nori 不会读取、创建或修改 `$PROFILE`、`Microsoft.PowerShell_profile.ps1`、`profile.ps1`，也不会写入或读取注册表 `AutoRun`。脚本仅位于 `<Nori 数据目录>\shell-integration\nori-powershell.ps1`（便携版在 `data\` 下）。
- **只影响 Nori 新发起的本地 PowerShell 会话**：已有会话不会被注入；`cmd`、WSL、SSH 以及自定义启动命令不受影响。若某个 PowerShell Profile 的启动参数里已有 `-Command`、`-c`、`-EncodedCommand`、`-enc`、`-File` 或 `-f`，Nori 会跳过该 Profile 并在设置页说明原因。
- **一键关闭**：关闭开关后，新会话立即恢复原始启动参数，不再加载集成脚本；已存在会话中如果自身输出了 OSC 133 仍会被正常识别。设置变化不会累积追加参数，重启 Shell 时始终基于原始 Profile 重新计算。

### 为什么默认关闭

自动向 Shell 注入启动参数会影响提示符行为，也会改变「Nori 只运行你配置的命令」的预期，因此 v0.4.0 选择**默认关闭、显式开启、参数完全可见、可一键关闭**。Nori 不需要也不建议你为了提示符集成而手动编辑 PowerShell 启动脚本。

### 手动使用（可选）

如果你更愿意自行管理 Shell 配置，也可以不开启该开关。Nori 始终识别任何终端程序（包括你 `$PROFILE` 里的钩子、Starship、Oh My Posh 或系统组件）发出的 OSC 133 标记；不过 Nori 不会替你修改这些文件。需要人工编写时请参考 PowerShell 的 [about_Prompts](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_prompts) 文档，并避免依赖 Nori 的内部实现。

## 在 pipe-fallback 下的说明

当系统 ConPTY 正常时，PowerShell 的 PSReadLine 会直接处理提示符与 ANSI 序列。若内核 `condrv` 异常导致 Nori 回退到 `pipe-fallback`（详见[常见问题 FAQ](./faq.html)），PowerShell 会由内置交互式引导循环驱动。开启 Shell 提示符集成后，引导循环同样会发射 OSC 133 A/B/C/D 标记（包括命令失败与 `$LASTEXITCODE`）；未开启时不会注入。

## WSL 发行版集成

Nori 会自动列出 `wsl.exe -l -q` 中检测到的每个 WSL 发行版，也可手动在 `config.json` 的 `profiles` 中添加自定义命令：

```json
{
  "profiles": [
    {
      "id": "wsl-ubuntu",
      "name": "Ubuntu (WSL)",
      "command": "wsl.exe",
      "args": ["-d", "Ubuntu"],
      "encoding": "utf8",
      "icon": "wsl"
    }
  ]
}
```

在 WSL 内，把下面片段加入 `~/.bashrc` 或 `~/.zshrc`，Nori 就能跟踪 Linux 内部的工作目录：

```bash
# Nori / OSC 7 cwd reporting for WSL
__nori_osc7() {
    local pwd_esc
    pwd_esc=$(printf '%s' "$PWD" | sed 's/ /%20/g')
    printf '\033]7;file://%s%s\033\\' "$(hostname)" "$pwd_esc"
}
PROMPT_COMMAND="__nori_osc7;${PROMPT_COMMAND:-}"
```

## SSH 远程会话

通过 `ssh user@host` 连接到远端时，如果远端 shell 配置里也加上了 OSC 7，Nori 会优先记录远端提示的路径。为避免本地“打开资源管理器/恢复本地目录”时误用 Linux 风格路径，Nori 在检测到远端路径不是本机盘符时会保留进程原始工作目录用于本地会话恢复。PowerShell 提示符集成只作用于本地 PowerShell，完全不会向 SSH 远程命令追加任何参数。
