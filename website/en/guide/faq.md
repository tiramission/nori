# FAQ

### Does Nori use a web view or Electron?

No. Nori uses **NSH 0.12.0's Native backend exclusively**: real Win32 windows, native NSH UI views and native `TerminalSurface` custom component painting via **Direct2D/DirectWrite** (Painter API). There is no Electron, no Chromium Embedded Framework and no webview2 app shell. TSX components run on embedded QuickJS with `signal`/`computed`/`effect` reactivity and cross into Rust `nshm` only for batched snapshots and commands — never character-by-character per frame.

### Why does the status bar say `管道后备` (pipe fallback) instead of `ConPTY`?

Nori tries Windows ConPTY (`CreatePseudoConsole`) first. On healthy Windows 10/11 machines it uses ConPTY. On some virtual machines, sandboxes, or kernels with a broken `condrv` driver, `CreatePseudoConsole` fails with `0x80070006` (invalid handle). Rather than failing to start a shell at all, Nori logs a warning and automatically spawns your shell over redirected pipes (transport id `pipe-fallback`) with an embedded interactive PowerShell loop (for `pwsh`/`powershell`) so commands, ANSI colors, UTF-8 Chinese text and `Ctrl+C` still work. The status bar shows `管道后备` honestly whenever this happens.

On healthy `conpty` transport, Nori also avoids legacy-encoding mojibake by always decoding the ConPTY VT byte stream as UTF-8 (ConPTY converts Windows console UTF-16 into UTF-8 by design, even when a child `cmd.exe` runs under CP936).

### Why did `ipconfig` or `ping` output look garbled?

- In pipe-fallback transport with a profile encoding set to `utf8` (the default for the `powershell-7` profile), native GBK tools that bypass PowerShell string conversion can emit raw GBK bytes. Switch that profile's encoding to `auto` or `gbk` in **Settings → Shell 配置 (Profiles)**, or run `chcp 65001` inside `cmd`.
- On `conpty` transport, byte streams are always UTF-8 by Windows contract, so Chinese `ipconfig`/`ping` output is decoded as UTF-8 and renders cleanly.

### Why did multi-line paste insert text without running the last line on real ConPTY?

That's standard terminal safety and bracketed-paste behavior: in PSReadLine/readline with bracketed paste enabled, pasted newlines enter the editor's multi-line buffer so you can review what you're about to run and press **Enter** yourself. Nori intentionally does **not** append an Enter on ConPTY so pastes never execute blindly. When `pasteConfirmMultiline` is enabled, Nori still asks for confirmation before sending the text at all. On pipe fallback (`ReadLine()` loop without line editor), pastes are newline-terminated so every line completes cleanly.

### MSIX won't install — "This app package's publisher certificate could not be verified" (`0x800B0109` / CERT_E_UNTRUSTEDROOT)

You must import the release's `Nori.cer` into **TrustedPeople** for your current user before installing the `.msix` (or double-clicking `Nori.cer` → Install Certificate → Current User → Place all certificates in → **Trusted People**). Without that step Windows does not trust self-signed certificates for MSIX sideloading. Do **not** import it into **Trusted Root Certification Authorities (Root)**. Full commands are on the [Installation & Uninstall](./installation.html) page.

### Windows SmartScreen says "Windows protected your PC"

Nori is an open-source project without a paid commercial EV/OV code-signing certificate, so new releases do not have SmartScreen reputation built up yet. Verify the SHA256 checksum against `SHA256SUMS.txt` on the release page, then click **More info → Run anyway**. Nori will never ask you to disable Windows Defender or SmartScreen globally.

### Does Nori support window background transparency?

In two parts. **Numeric 0–100% whole-window dimming: no** — NSH 0.12's Win32 host exposes no layered-window alpha / whole-window opacity API, so Nori ships no misleading opacity slider; `windowOpacity` stays only as a legacy config field. **System backdrop materials: yes** — NSH 0.12.0 publicly supports Windows 11 DWM system backdrops (build 22621+), and Nori offers **Solid (default) / Mica / Mica Alt** in Settings → Appearance & Fonts (`windowBackdrop` in `config.json`): **Mica** tints the desktop wallpaper lightly and works well as a whole-window background; **Mica Alt** (formerly Tabbed) layers a stronger tint over the same wallpaper — WinUI uses it to separate tabbed layers, and in Nori it reads as a denser material base with stronger contrast. The material covers the title bar, tab bar, status bar, pane headers, the terminal body and Settings/About backgrounds of main and secondary normal windows; Quake is a borderless `panel`, so when a material is active it uses view-level system backdrop blur instead. Settings cards, menus and dialogs stay solid for readability. The terminal body also supports a **Terminal background overlay** (`materialOverlayOpacity`, default 50%): the active theme's terminal background is layered onto the material at the chosen opacity, where 0% is pure material and 100% equals the solid terminal background — keeping text readable over busy wallpapers. A two-phase transition keeps switching back to solid flicker-free. Older Windows builds fall back to solid.

### How do I add a custom theme?

Drop a `.json` file containing one theme object or an array of themes into `themes/` next to config (`%APPDATA%\Nori\themes`; `<exe-dir>\data\themes` in Portable Mode). The easiest start is Settings → Appearance & Fonts → Custom themes → "Export current theme template", then edit `id`, `name` and colors in the generated `custom-theme.json`; `id` may only use lowercase letters, digits, `-` and `_` and cannot duplicate a built-in theme. After saving, a 1.8-second background poll hot-reloads the change, or press "Reload" for an immediate rescan. Format errors are reported in the diagnostics list without affecting other themes. If the active custom theme is removed or broken, Nori falls back to the `system` theme.

### What does SSH require, and why not embed an SSH stack?

Nori's SSH Phase 1 uses the Windows optional feature "OpenSSH Client" (`ssh.exe`, included since Windows 10 1809); enable it in Settings → Apps → Optional features. Nori embeds no SSH stack and bundles no `ssh.exe`: building its own would require reimplementing authentication, known_hosts, 2FA, ProxyJump, ssh_config and PTY/resize handling with a large security and maintenance burden, while the system OpenSSH client provides them natively. Nori stores only host records and launch arguments, never passwords, passphrases or private keys. If `ssh.exe` is reported missing, confirm that optional feature is enabled.

### How do I hide the sidebar, and what is its shortcut?

When the main window is at least 860px wide, the workspace sidebar is shown by default. Click the sidebar icon button at the far left of the title bar (tooltip "显示/隐藏工作区侧栏（Ctrl+Shift+B）") or press `Ctrl+Shift+B` to toggle it; the state persists as `sidebarVisible` in `config.json`. It lists tabs and split panes as single-line rows, followed by the "Remote hosts" list. Narrow windows, Settings/About and the Quake panel hide it automatically to keep terminal space.

### How do I open Nori from Windows File Explorer?

If you installed via the Inno Setup installer, right-click any folder in Explorer (or inside an open folder's background) and choose **Open in Nori**. With the MSIX package on Windows 11, **Open in Nori** is provided by the bundled `NoriContextMenu.dll` and the package manifest in the Explorer right-click menu (including "Show more options"), with no HKCU toggle; use the Inno installer on Windows 10. If you use Portable Mode or turned off registry integration, enable **Windows 资源管理器右键菜单 (Explorer context menu)** in **Settings** — Standard mode writes only `HKCU` keys and never requires admin elevation. Portable mode intentionally never touches the registry.

### Where are logs and how do I report a bug?

Logs are written as local text files in `%LOCALAPPDATA%\Nori\logs` (Standard Mode) or `<exe-dir>\data\logs` (Portable Mode). Open **关于 (About)** in the top bar and click **复制诊断信息 (Copy diagnostics)** — it copies app version, build, OS, transport channel, paths, font settings and session metadata to your clipboard. Open an issue at [tiramission/nori](https://github.com/tiramission/nori/issues) with that info. Nothing is uploaded automatically.
