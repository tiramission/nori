# Shell Integration

Nori automatically extracts the current working directory from **OSC 7** escape sequences and window titles from **OSC 0 / OSC 2**, showing them in tab labels, the pane header and session restore. Adding a small prompt hook makes working-directory tracking and shell prompts noticeably cleaner.

Since v0.2.0 Nori also supports **OSC 133** semantic prompts (prompt markers and command exit codes, with `Ctrl+Shift+Up` / `Ctrl+Shift+Down` jumping and a status-bar exit-code indicator), **OSC 8** hyperlinks (hover shows the full URL; `Ctrl+Click` opens after confirmation and only http/https/mailto are allowed), **DEC 1004** focus reporting and **DEC 2026** synchronized output; **OSC 52** clipboard writes are allowed by default and can be disabled in Settings → Behavior.

## PowerShell 7 / Windows PowerShell `$PROFILE`

Open your PowerShell profile in an editor:

```powershell
if (-not (Test-Path $PROFILE.CurrentUserAllHosts)) {
    New-Item -ItemType File -Path $PROFILE.CurrentUserAllHosts -Force | Out-Null
}
notepad $PROFILE.CurrentUserAllHosts
```

Append the Nori integration snippet below. It emits OSC 7 (`ESC ] 7 ; file://HOST/C:/path ST`) on every prompt and OSC 133 semantic prompt marks (`A` = prompt start, `B` = command start, `C` = pre-execution, `D;exitCode` = command finished), while keeping `$LastExitCode` behavior intact and using UTF-8 without BOM:

```powershell
# --- Nori shell integration (OSC 7 cwd + OSC 133 prompt marks) ---
if ($env:NORI_SHELL_INTEGRATION_DISABLED -ne '1') {
    $global:__NoriOriginalPrompt = $function:prompt

    function global:prompt {
        $loc = $executionContext.SessionState.Path.CurrentLocation
        if ($loc.Provider.Name -eq 'FileSystem') {
            $p = $loc.ProviderPath -replace '\\', '/'
            if ($p -notmatch '^/') { $p = '/' + $p }
            # OSC 7: report current working directory (URL-encode spaces minimally)
            $pEsc = $p -replace ' ', '%20'
            [Console]::Write("$([char]27)]7;file://$env:COMPUTERNAME$pEsc$([char]27)\\")
        }

        $esc = [char]27
        # OSC 133 A: start of prompt
        [Console]::Write("$esc]133;A$esc\\")

        $prevPrompt = & $global:__NoriOriginalPrompt
        # Insert OSC 133 B right after the prompt string ends so PSReadLine cursor math sees plain text
        if ($null -eq $prevPrompt) { $prevPrompt = 'PS> ' }
        return "$prevPrompt$esc]133;B$esc\\"
    }

    # OSC 133 C (pre-exec) & D (exit status) around Enter
    if (Get-Module -ListAvailable PSReadLine) {
        try {
            $esc = [char]27
            Set-PSReadLineKeyHandler -Key Enter -ScriptBlock {
                $line = $null
                [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$null)
                if (-not [string]::IsNullOrWhiteSpace($line)) {
                    [Console]::Write("$esc]133;C$esc\\")
                }
                [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
            }
        } catch {
            # Non-interactive or restricted hosts: ignore PSReadLine hook errors safely
        }
    }
}
```

::: tip Windows path format
Nori parses `file:///C:/Users/name/...` and `file://localhost/C:/...` URIs emitted by OSC 7, decodes percent-encoding, and uses the resulting path for **New Tab in same directory**, tab tooltips and session restoration. Paths under non-filesystem PowerShell providers (registry, certificates) are safely ignored.
:::

## WSL integration

When WSL is installed, Nori lists each installed distribution as its own profile (for example `Ubuntu` → `wsl.exe -d Ubuntu`). Inside your Linux distribution's shell, OSC 7 works out of the box on most modern distros — add this to `~/.bashrc` if your prompt does not already emit it:

```bash
__nori_cwd_report() {
    local p
    p=$(printf '%s' "$PWD" | sed 's/ /%20/g')
    printf '\033]7;file://%s%s\033\\' "${WSL_DISTRO_NAME:-wsl}" "/mnt/c${p}" 2>/dev/null || \
    printf '\033]7;file://%s%s\033\\' "$(hostname)" "$p"
}
PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND; }__nori_cwd_report"
```

Because WSL is launched through `wsl.exe` inside ConPTY on supported Windows builds, TUI applications inside WSL (`vim`, `top`, `htop`, `tmux`) render with full alternate-screen and color support.

## Traditional `cmd.exe` and GBK output

In legacy Windows locales, `cmd.exe` (code page 936) and built-in utilities like `ipconfig` and `ping` write GBK-encoded text. When attached to a real ConPTY, Windows converts console UTF-16 text into UTF-8 VT bytes automatically — Nori decodes ConPTY streams strictly as UTF-8.

In `pipe-fallback` transport (when the OS `condrv` driver fails to create a pseudoconsole), Nori reads raw pipe bytes from the child process and applies the profile's encoding mode:

- `auto` (default for `powershell.exe` and `cmd`): accepts UTF-8 and falls back to GBK for non-UTF-8 byte sequences, so `ipconfig` / `ping` output stays legible.
- `gbk`: decodes CP936 bytes explicitly — ideal for `cmd` on Chinese Windows when output mixes GBK native tools and UTF-8 scripts.
- `utf8` (default for PowerShell 7): decodes UTF-8 without heuristic switching.

You can also run `chcp 65001` inside `cmd` to switch `cmd` itself to UTF-8 code page.

## Disabling integration

Set `NORI_SHELL_INTEGRATION_DISABLED=1` in the environment variables of your custom profile, or remove the snippet from `$PROFILE` to revert to stock prompts.
