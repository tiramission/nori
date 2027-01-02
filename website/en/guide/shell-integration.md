# Shell Integration

Nori automatically extracts the current working directory from **OSC 7** escape sequences and window titles from **OSC 0 / OSC 2**, showing them in tab labels, pane headers and session restore. Since v0.2.0 it also supports **OSC 133** semantic prompts (prompt marks and exit codes, `Ctrl+Shift+Up` / `Ctrl+Shift+Down` jumping and a status-bar exit-code indicator), **OSC 8** hyperlinks (hover shows the full URL; `Ctrl+Click` asks for confirmation and only http/https/mailto are allowed), **DEC 1004** focus reporting and **DEC 2026** synchronized output; **OSC 52** clipboard writes are allowed by default and can be disabled in Settings → Behavior.

## PowerShell prompt integration (v0.4.0, off by default)

Turn on **Settings → Shell → Shell prompt integration (PowerShell)** and Nori appends startup arguments to **newly launched** local PowerShell 7 / Windows PowerShell sessions so they load a Nori-owned script from the Nori data directory:

- **OSC 133 marks**: on every prompt the script returns a string containing `133;A` (prompt start), the original prompt text and `133;B` (command input start), rendered normally by PowerShell/PSReadLine instead of writing to the console directly (so PSReadLine no longer counts the prompt width as zero). The PSReadLine Enter handler emits `133;C` only for non-empty, complete input (not for incomplete multiline input) and snapshots `$LASTEXITCODE` and `$Error[0]` before execution; the next prompt emits `133;D;exit=<code>` only after a command was actually submitted (empty Enter or prompt redraws never emit a duplicate D), and a failed cmdlet reports `1` instead of a stale `$LASTEXITCODE` from an earlier native command. Custom Enter bindings are left untouched unless the handler is the default `AcceptLine`. Prompt jumping and the status-bar exit code rely on these marks.
- **Arguments appended**: `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<script path>') } catch { }"` (if the profile already passes `-NoExit`, only `-Command ...` is added). Loading the script content through `Invoke-Expression` avoids dot-source being blocked by the default `Restricted` execution policy without changing the policy. Settings lists every PowerShell profile with the exact arguments added and the full script path.
- **No user startup files touched**: Nori never reads, creates or edits `$PROFILE`, `Microsoft.PowerShell_profile.ps1`, `profile.ps1`, or the registry `AutoRun` value. The script lives only at `<Nori data directory>\shell-integration\nori-powershell.ps1` (under `data\` in portable mode).
- **Scoped to new local PowerShell sessions started by Nori**: existing sessions are never injected; `cmd`, WSL, SSH and custom commands are untouched. If a PowerShell profile already passes `-Command`, `-c`, `-EncodedCommand`, `-enc`, `-File` or `-f`, that profile is skipped and Settings explains why.
- **One-click off**: disabling the toggle immediately restores original arguments for new sessions and stops loading the script. Existing sessions that emit OSC 133 on their own are still recognized. Restarting a shell always recomputes arguments from the original profile, so they never accumulate.

### Why it is off by default

Injecting startup arguments changes shell behavior and the expectation that "Nori runs exactly the command you configured". v0.4.0 therefore keeps it **off by default, explicitly opt-in, fully visible, and reversible**. Nori does not require or recommend editing your PowerShell profile to enable prompt integration.

### Manual setup (optional)

If you prefer to manage shell configuration yourself, leave the toggle off. Nori still recognizes OSC 133 emitted by any terminal program (your own `$PROFILE` hook, Starship, Oh My Posh, OS components), but Nori will never modify those files. See PowerShell [about_Prompts](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_prompts) for manual prompt customization.

## Under pipe fallback

When ConPTY works normally, PowerShell's PSReadLine handles prompts and ANSI sequences directly. If the kernel `condrv` driver fails and Nori falls back to redirected pipes (see [FAQ](./faq.html)), PowerShell runs inside Nori's interactive bootstrap loop. When Shell prompt integration is enabled, that loop also emits OSC 133 A/B/C/D marks (including failed commands and `$LASTEXITCODE`); when disabled, nothing is injected.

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

## SSH sessions

When connected with `ssh user@host`, if the remote shell emits OSC 7 Nori prefers the remote path for display. To avoid reusing Linux-style paths for local "Open in Explorer" actions or local session restore, Nori keeps the original local working directory when the reported path is not a local drive. PowerShell prompt integration applies only to local PowerShell and never appends arguments to SSH remote commands.
