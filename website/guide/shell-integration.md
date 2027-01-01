# Shell 与提示符集成

Nori 会自动解析终端输出中的 **OSC 7** 序列获取当前工作目录，通过 **OSC 0 / OSC 2** 获取窗口标题，并显示在标签页标题、面板标题栏和会话恢复状态中。添加一小段提示符钩子（Prompt Hook）可以让目录跟踪与提示符显示更准确。

v0.2.0 起同时支持：**OSC 133** 语义提示符（记录提示符标记与命令退出码，支持 `Ctrl+Shift+Up` / `Ctrl+Shift+Down` 跳转，状态栏显示最近退出码）、**OSC 8** 超链接（悬停显示完整地址，`Ctrl+单击` 确认后打开，仅允许 http/https/mailto）、**DEC 1004** 焦点上报与 **DEC 2026** 同步输出；**OSC 52** 剪贴板写入默认允许，可在 设置 → 行为 中关闭。

## PowerShell 7 / Windows PowerShell `$PROFILE`

打开你的 PowerShell 配置文件：

```powershell
if (-not (Test-Path $PROFILE.CurrentUserAllHosts)) {
    New-Item -ItemType File -Path $PROFILE.CurrentUserAllHosts -Force | Out-Null
}
notepad $PROFILE.CurrentUserAllHosts
```

在文件末尾加入以下代码。它在每次提示符输出时发送 OSC 7（`ESC ] 7 ; file://HOST/C:/path ST`）和 OSC 133 语义提示符标记（`A` = 提示符开始，`B` = 提示符结束/命令开始，`C` = 预执行，`D;退出码` = 命令结束），并保持 `$LastExitCode` 语义不变，文件以 UTF-8 无 BOM 保存：

```powershell
# --- Nori shell integration (OSC 7 cwd + OSC 133 prompt marks) ---
if ($env:NORI_SHELL_INTEGRATION_DISABLED -ne '1') {
    $global:__NoriOriginalPrompt = $function:prompt

    function global:prompt {
        $esc = [char]27
        $loc = $executionContext.SessionState.Path.CurrentLocation
        if ($loc.Provider.Name -eq 'FileSystem') {
            $p = $loc.ProviderPath -replace '\\', '/'
            if ($p -notmatch '^/') { $p = '/' + $p }
            $pEsc = $p -replace ' ', '%20'
            [Console]::Write("$esc]7;file://$env:COMPUTERNAME$pEsc$esc\")
        }
        [Console]::Write("$esc]133;A$esc\")
        $prevPrompt = & $global:__NoriOriginalPrompt
        if ($null -eq $prevPrompt) { $prevPrompt = 'PS> ' }
        return "$prevPrompt$esc]133;B$esc\"
    }

    if (Get-Module -ListAvailable PSReadLine) {
        try {
            $esc = [char]27
            Set-PSReadLineKeyHandler -Key Enter -ScriptBlock {
                $line = $null
                [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$null)
                if (-not [string]::IsNullOrWhiteSpace($line)) {
                    [Microsoft.PowerShell.PSConsoleReadLine]::Insert('')
                    [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
                } else {
                    [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
                }
            }
        } catch {}
    }
}
# --- end Nori integration ---
```

> 上面用 `[char]27` 拼接 ESC 字符和反斜杠 ST 终止符（`ESC \`），兼容 Windows PowerShell 5.1 与 PowerShell 7，不依赖源码里的裸 ESC 控制字符。

重新加载 Profile（开一个新标签页或执行 `. $PROFILE`）后，标签页会随 `cd` 实时更新当前目录名。

## 在 pipe-fallback 下的说明

当系统 ConPTY 正常时，PowerShell 的 PSReadLine 会直接处理提示符与 ANSI 序列。若内核 `condrv` 异常导致 Nori 回退到 `pipe-fallback`（详见[常见问题 FAQ](./faq.html)），PowerShell 会由内置交互式引导循环驱动。OSC 0/2/7 若由子进程主动输出也会被解析，OSC 133 钩子不是必须的。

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

通过 `ssh user@host` 连接到远端时，如果远端 shell 配置里也加上了 OSC 7，Nori 会优先记录远端提示的路径。为避免本地“打开资源管理器/恢复本地目录”时误用 Linux 风格路径，Nori 在检测到远端路径不是本机盘符时会保留进程原始工作目录用于本地会话恢复。
