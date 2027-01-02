# Quick Start

Nori is a native Windows terminal emulator built on **NSH 0.12.0** (Longbridge Native Shell) using only the **Native** backend — Win32 windowing with Direct2D/DirectWrite rendering. The shell UI is written in TypeScript/TSX with `signal` / `computed` / `effect` reactivity, and the terminal engine (`ext/nori-native`) is Rust exposed through `nshm`.

## System requirements

- Windows 11 x64 (recommended), or Windows 10 version 1809+ (build 17763+) with ConPTY support.
- No administrator rights are required for any installation method.
- For PowerShell 7, install `pwsh.exe` from Microsoft. If `pwsh` is not found, Nori automatically falls back to Windows PowerShell (`powershell.exe`), and then to Command Prompt (`cmd.exe`).

## Three minutes from download to shell

1. Pick an installation flavor on the [Installation & Uninstall](./installation.html) page:
   - **Installer (`.exe`)** — recommended; per-user install, Start Menu entry, Explorer right-click integration and silent self-update.
   - **Portable (`.zip`)** — unzip anywhere, run `Nori.exe`; all state stays beside the executable.
   - **MSIX (`.msix`)** — sideloadable package signed with the project's self-signed certificate.
2. Launch **Nori** from the Start Menu or by running `Nori.exe`.
3. On first launch Nori opens a `PowerShell 7` (or Windows PowerShell) tab immediately, with a compact non-modal welcome card overlaying the workspace. Click **知道了** (Got it) or press any key in the terminal to dismiss it permanently.

## Built-in profiles

Nori probes available shells at startup and exposes them in the tab bar dropdown (`▾`), the command palette and **Settings → Profiles**:

| Profile ID | Name | Command | Default encoding |
| --- | --- | --- | --- |
| `powershell-7` | PowerShell 7 | `pwsh.exe` (resolved from standard install paths or `PATH`) | `utf8` |
| `powershell` | Windows PowerShell | `powershell.exe` | `auto` |
| `cmd` | Command Prompt | `%ComSpec%` / `cmd.exe` | `auto` |
| `wsl-<slug>` | One profile per detected WSL distribution | `wsl.exe -d <Distro>` | `utf8` |

WSL distributions are enumerated with a bounded timeout using UTF-16LE parsing of `wsl.exe --list --quiet` (or `wsl.exe -l -q`) output so a hung WSL service never blocks Nori's startup. Up to 16 distributions are listed.

## Everyday workflow

- **New tab:** `Ctrl+Shift+T` (uses your default profile), or click **`+`** in the tab bar.
- **Split right / split down:** `Ctrl+Shift+D` and `Alt+Shift+D`, or click **分屏** in the command bar. Drag the divider between panes to change the ratio; every pane is a fully independent PTY session with its own screen grid and scrollback.
- **Close pane / close tab:** `Ctrl+Shift+W` closes the focused pane; `Ctrl+Shift+F4` closes the active tab. If a foreground child process (such as `ping`, `ssh`, or a build command) is still running, Nori asks for confirmation before terminating it.
- **Command palette:** `Ctrl+Shift+P` opens a fuzzy-filtered list of actions. Type `split right`, `theme`, `font`, `profile` or `export` and press Enter.
- **Search scrollback:** `Ctrl+F` opens the search bar. Toggle case sensitivity with **Aa**, step with **↑ / ↓**, and press `Esc` or click **×** to close.
- **Status bar quick controls:** click the font size, theme, material and "More" controls on the right side of the bottom status bar to adjust font size, theme, window material/terminal overlay or jump to Settings.
- **PowerShell prompt integration:** off by default; enable it explicitly in **Settings → Shell Profiles** when you want OSC 133 prompt jumping and exit codes. Nori only appends arguments to local PowerShell sessions it spawns itself and never modifies `$PROFILE` (see [Shell & prompt integration](./shell-integration.html)).

## First customization

Open **设置 (Settings)** with `Ctrl+Alt+S` or the **设置** button in the top bar:

1. **Appearance:** choose one of 8 built-in themes (`nori-aurora`, `nori-paper`, `tokyo-night`, `dracula`, `catppuccin-mocha`, `solarized-dark`, `solarized-light`, `github-light`), or keep `system` to follow Windows light/dark mode automatically. Font size, theme, material and terminal overlay can also be changed straight from the bottom status bar's quick menus. Pick any installed font from the built-in font picker (searchable, DirectWrite-enumerated, automatic CJK fallback) or adjust font size and line height — changes apply to the grid immediately.
2. **Profiles:** set the default shell profile and its character encoding (`utf8`, `gbk`, `auto`), edit custom startup arguments or working directory, and optionally enable the explicit PowerShell prompt integration (off by default; it never edits `$PROFILE`).
3. **Terminal & Keys:** toggle multi-line paste confirmation, smart `Ctrl+C`/`Ctrl+V`, session restoration on startup, and automatic update checks.

Every change is written atomically to `config.json` and survives restarts. See the [Configuration Reference](./configuration.html) for exact paths and field names.

## Next steps

- Learn how the opt-in PowerShell prompt integration works and how to enable OSC 133 safely: [Shell Integration](./shell-integration.html).
- Learn how Nori handles multi-line paste safety, mouse reporting and buffer export: [Features Guide](./features.html).
