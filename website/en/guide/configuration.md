# Configuration Reference

## File locations

Where Nori stores its files depends on **Standard Mode** vs **Portable Mode**, decided once at startup by checking for `portable.flag` next to `Nori.exe`:

| File / folder | Standard Mode (no `portable.flag`) | Portable Mode (`portable.flag` present) |
| --- | --- | --- |
| Configuration file | `%APPDATA%\Nori\config.json` | `<exe-dir>\data\config.json` |
| Session restore state | `%APPDATA%\Nori\session.json` | `<exe-dir>\data\session.json` |
| Data directory | `%APPDATA%\Nori` | `<exe-dir>\data` |
| Logs directory | `%LOCALAPPDATA%\Nori\logs` | `<exe-dir>\data\logs` |
| Cache directory | `%LOCALAPPDATA%\Nori\cache` | `<exe-dir>\data\cache` |

In Portable Mode, Nori **never** writes any file to `%APPDATA%\Nori` or `%LOCALAPPDATA%\Nori`. You can also check exact active paths at runtime in **About → 诊断信息 (Diagnostic info)**.

## Editing configuration

- Use the built-in **Settings** GUI (`Ctrl+Alt+S`) — edits are saved immediately and applied live to running sessions (font size, line height, theme, cursor style, paste confirmation, keybindings).
- Or edit `config.json` directly in your favorite editor and restart Nori (or trigger config reload from the command palette / Settings).
- If `config.json` is malformed JSON, Nori **does not crash** — it falls back to defaults and displays a non-blocking notice (`configNotice`) in the UI explaining that the configuration file was invalid. The corrupted file on disk is left untouched until you save a new configuration.

## Top-level fields and defaults

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `fontFamily` | string | `"Cascadia Mono, JetBrains Mono, Consolas, Microsoft YaHei, Segoe UI Emoji, monospace"` | Comma-separated font stack; CJK characters fall back to Microsoft YaHei and emoji to Segoe UI Emoji. Pick an installed font in **设置 → 外观与字体 → 字体** (auto-appends Consolas/Cascadia Mono/Microsoft YaHei fallbacks) or edit manually |
| `fontSize` | number | `14` | Monospace point size (clamped to 8–48 px) |
| `lineHeight` | number | `1.25` | Line-height multiplier (clamped to 1.0–2.2) |
| `theme` | string | `"system"` | `"system"`, the eight built-in themes (`nori-aurora`, `nori-paper`, `tokyo-night`, `dracula`, `catppuccin-mocha`, `solarized-dark`, `solarized-light`, `github-light`), or the `id` of a custom theme in `themes/`; removing or breaking the active custom theme resets it to `system` |
| `cursorStyle` | string | `"block"` | `"block"`, `"bar"` or `"underline"` (DECSCUSR sequences from shells can also update shape per session) |
| `cursorBlink` | boolean | `true` | Cursor blink animation |
| `profiles` | Profile[] | auto-detected (`powershell-7`, `powershell`, `cmd`, WSL distros) | Merged custom profile definitions |
| `defaultProfileId` | string | auto (`powershell-7` if found, else first available) | Profile id used by `Ctrl+Shift+T` and startup |
| `scrollbackLines` | number | `10000` | Maximum retained scrollback lines per session (clamped to 100–200000; saving or reloading config applies the new limit to live sessions and future ones immediately) |
| `confirmCloseActive` | boolean | `true` | Ask before closing a pane/tab with a running foreground child |
| `pasteConfirmMultiline` | boolean | `true` | Ask before sending multi-line pastes |
| `bracketedPaste` | boolean | `true` | Honor DECSET 2004 bracketed paste on ConPTY |
| `smartCtrlC` | boolean | `true` | Copy on Ctrl+C when selection exists, otherwise interrupt |
| `smartCtrlV` | boolean | `true` | Paste on Ctrl+V |
| `clipboardWrite` | string | `"allow"` | OSC 52 clipboard write policy: `"allow"` (compatible with tmux/SSH) or `"deny"` (ignore terminal clipboard write requests); switchable in Settings → Behavior |
| `restoreSession` | boolean | `true` | Restore tabs and working directories from `session.json` on startup |
| `welcomeDismissed` | boolean | `false` | Whether the first-launch welcome card has been dismissed |
| `autoCheckUpdates` | boolean | `true` | Check GitHub Releases `latest.json` once in background after startup |
| `updateChannel` | string | `"stable"` | Update channel tag (`"stable"`) |
| `updateMirrorUrl` | string | `""` | Optional custom GitHub mirror: `https://` prefix (e.g. `https://ghproxy.net/`), a template containing `{url}`, or a full `latest.json` URL; empty uses official sources only. Editable on the About page; invalid values are rejected on save |
| `windowBackdrop` | string | `"solid"` | Window backdrop material: `"solid"` (default), `"mica"` (Windows 11 Mica, desktop-wallpaper material with lighter tint) or `"mica-alt"` (Mica Alt, stronger tabbed-layer tint). NSH 0.12.0 has no numeric whole-window alpha, only system materials; main and secondary normal windows apply the material across the whole window including the terminal body, the Quake panel uses system backdrop blur, and cards, menus and dialogs stay solid; requires Windows 11 build 22621+ and falls back to `solid` on older builds. Switchable in Settings → Appearance & Fonts |
| `materialOverlayOpacity` | number | `0.5` | Terminal background overlay opacity (0–1, clamped): while a material is active, the current theme's terminal background is layered onto the material at this opacity to keep text readable over busy wallpapers; `0` is pure material and `1` makes the terminal body match the solid theme background. Affects only the terminal body — title bar, status bar and Settings keep the plain material; ignored in `solid` mode. Both Settings → Appearance & Fonts and the status-bar Material menu offer 0% / 25% / 50% / 75% / 100% presets (v0.4) |
| `windowOpacity` | number | `1` | Legacy compatibility field; NSH 0.12.0 has no numeric whole-window alpha dimming API and Nori no longer uses it to control the window |
| `maxWindows` | number | `8` | Maximum number of normal windows (2–12, matching `windows.max: 12` in `nsh.json`); the Quake window does not count toward this quota |
| `workspaceTemplates` | object[] | `[]` | Named workspace templates: at most 32 templates, 16 tabs per template, 1–16 panes per tab; entries include `id`, `name`, `tabs` (`profileId`/`cwd`/`panes`/`direction` `"column"` or `"row"`), also editable in Settings -> Windows & Workspaces |
| `quakeEnabled` | boolean | `false` | Enable the Quake drop-down terminal (default off; ordinary startup behavior is unchanged) |
| `quakeHotkey` | string | Ctrl + backtick | Global show/hide hotkey, validated on save; Settings shows the registration result |
| `quakeHeightPercent` | number | `45` | Quake panel height as a percentage of the display work area (clamped 25–90) |
| `quakeFullWidth` | boolean | `true` | `true` anchors full width at the top; `false` centers at 70% width |
| `quakeHideOnBlur` | boolean | `true` | Hide the Quake panel when it loses focus |
| `sidebarVisible` | boolean | `true` | Whether the workspace sidebar is shown (rendered only for the main window terminal view at width ≥ 860px; toggled by the far-left title-bar button or `Ctrl+Shift+B`) |
| `sshHosts` | SshHost[] | `[]` | SSH host book (up to 64). Each entry has `id` (sanitized to a lowercase slug by Rust), `name`, `host`, `user`, `port` (1–65535, default 22), `identityFile` (optional private key path), `sshConfigAlias` (when set, launches `ssh <alias>` and ignores the direct address), `group` and `note`; at least one of `host` / `sshConfigAlias` is required. Rust `sanitize_hosts` strips control characters and rejects tokens starting with `-` or containing whitespace. Nori stores no passwords or private keys |
| `shellIntegration` | boolean | `false` | Enables PowerShell prompt integration (OSC 133, v0.4). Off by default; when enabled, only new local PowerShell 7 / Windows PowerShell sessions started by Nori receive `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<data dir>/shell-integration/nori-powershell.ps1') } catch { }"`, loading Nori's own script without changing the execution policy; Nori never reads or edits `$PROFILE`, `Microsoft.PowerShell_profile.ps1` or the registry `AutoRun` key. See [Shell Integration](./shell-integration.html) |
| `keybindings` | object | 23 defaults | Map of action id → key chord string (see [Keyboard Shortcuts](./keybindings.html)); an empty string disables a binding; unknown actions, malformed chords and duplicate bindings are rejected on save |

## Profile object fields

Each item in `profiles` supports:

| Field | Type | Example | Meaning |
| --- | --- | --- | --- |
| `id` | string | `"cmd"` or `"powershell-7"` | Unique profile identifier |
| `name` | string | `"Command Prompt"` | Display name in tab bar, palette and Settings |
| `command` | string | `"cmd.exe"` or `"C:\\Program Files\\PowerShell\\7\\pwsh.exe"` | Executable path or name resolved via `PATH` |
| `args` | string[] | `["/k", "chcp 65001"]` | Command-line arguments (the Settings "add profile" form accepts single/double quoted values containing spaces) |
| `cwd` | string | `"C:\\Users\\jaign\\Codes"` | Working directory at startup (empty = user home or inherited cwd) |
| `encoding` | string | `"utf8"`, `"gbk"`, `"auto"` | Pipe-mode decoding & input encoding; ConPTY transport always uses UTF-8 per Windows contract. Aliases are normalized when config loads (`utf-8` → `utf8`, `gb2312`/`cp936` → `gbk`), unknown values fall back to `auto` |
| `icon` | string | `"powershell"`, `"cmd"`, `"wsl"` | Icon key used by the shell tab header |

## Copy-pasteable example `config.json`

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

> **Tip:** Nori deep-merges patches into the existing config when saving from the GUI, so unknown extra fields in your `config.json` are preserved rather than wiped out. Also note that `config.json` is UTF-8 without BOM — Windows Notepad in Windows 11 saves UTF-8 without BOM by default.

## Custom theme directory (`themes/`)

In Standard Mode the folder is `%APPDATA%\Nori\themes\`; in Portable Mode it is `<exe-dir>\data\themes\`. Place a `.json` file containing one theme object (or an array of theme objects) there. Nori loads the folder at startup, compares a directory fingerprint every 1.8 seconds and hot-reloads edits without restarting. Settings → Appearance & Fonts → "Export current theme template" writes `custom-theme.json` as a ready-to-edit starting point.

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

- Top-level fields are `id`, `name`, `appearance`, `terminal` and `ui`; both `terminal` and `ui` must be complete objects (a missing color field makes the theme invalid).
- `id` allows only lowercase ASCII letters, digits, `-` and `_`, ≤64 chars, cannot duplicate one of the eight built-in ids or another theme in the folder; invalid files are skipped and reported in the diagnostics list.
- Colors must be `#RRGGBB` six-digit hex (normalized to uppercase); `appearance` is `light` or `dark`. The authoritative full schema is the JSON produced by "Export current theme template" (it includes every semantic and terminal color).
- Only top-level `*.json` files in `themes/` are read (subdirectories are not scanned). A broken JSON file only affects that file and yields a diagnostic; other themes load normally. Custom themes with insufficient text contrast receive a warning. The Settings "Reload" button triggers an immediate rescan while the background poll discovers edits automatically.

## SSH host book and system OpenSSH

- Phase 1 embeds no SSH protocol code and calls the system OpenSSH client: `%SystemRoot%\System32\OpenSSH\ssh.exe` (or `ssh.exe` on PATH). If it is missing, enable "OpenSSH Client" in Windows Settings → Apps → Optional features.
- Each entry in `sshHosts`:
  - Direct mode: `host` required, `user` optional, `port` defaults to 22, `identityFile` optional (supports `~` expansion); builds `ssh.exe [-p port] [-i key] [user@]host`.
  - Alias mode: when `sshConfigAlias` is set the direct address is ignored and `ssh.exe <alias>` runs, keeping HostName/User/Port/IdentityFile/ProxyJump from `~/.ssh/config`.
  - Import: Settings → SSH Hosts → "Import from ~/.ssh/config" parses only static `Host` blocks (skipping wildcard entries containing `*`/`?`/`!` and `Match` blocks), deduplicates by `sshConfigAlias` and appends editable host records.
  - Quick connect accepts `user@host`, `ssh://user@host:port`, `[ipv6]:port` or bare IPv6; hosts or arguments starting with `-`, containing whitespace, or ports outside 1–65535 are rejected.
- One-click sessions: the sidebar host list, Shell context menu, command palette and Settings "Connect" button open an `ssh:<host-id>` tab (or split) labelled `host · SSH · target`. SSH tabs do not inherit the local working directory and are re-resolved from the host record on session restore. Nori stores only host records and launch arguments — never passwords, passphrases or private keys; host-key verification, 2FA, ProxyJump and authentication are handled natively by OpenSSH.

## Shell prompt integration (`shellIntegration`)

- Defaults to `false`. Enabling the toggle in Settings → Shell writes Nori's own script to `<data dir>\shell-integration\nori-powershell.ps1` (`%APPDATA%\Nori\shell-integration\` in standard mode, `<exe>\data\shell-integration\` in portable mode).
- Applies only to new local profiles whose command is `pwsh.exe` or `powershell.exe`: startup args receive `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<script path>') } catch { }"` (only `-Command` is added when `-NoExit` is already present); reading the script through `Invoke-Expression` works under the default `Restricted` execution policy without changing that policy. Profiles already using `-Command`, `-c`, `-EncodedCommand`, `-enc`, `-File` or `-f` are skipped with a visible reason in Settings.
- The script installs the `133;C` hook only on the default `AcceptLine` Enter binding and never overwrites a custom Enter handler; incomplete multiline input and empty Enter never emit stray `133;C` / `133;D` marks, and failed cmdlets versus native exit codes are reported accurately.
- Never reads, creates or edits `$PROFILE`, `Microsoft.PowerShell_profile.ps1`, `profile.ps1`, or the registry `AutoRun` key. Turning the toggle off restores original arguments for new sessions; changes apply to new sessions only.

## Command-line arguments

- `Nori.exe` — launch normally (restores previous session if `restoreSession` is enabled).
- `Nori.exe --cwd "C:\path\to\folder"` — start a terminal session in the specified working directory (this is the flag used by the Explorer "Open in Nori" context menu).
