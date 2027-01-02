# Features Guide

## Sidebar entry, menu highlight and screenshot redesign (v0.4.2)

- **Sidebar toggle at the far left of the title bar:** when the main window is at least 860px wide, the far-left title-bar button toggles the sidebar (Lucide `panel-left` icon, soft accent active fill, hover tooltip "显示/隐藏工作区侧栏（Ctrl+Shift+B）"), sitting right before the 20px Nori brand mark and ahead of the tab strip. The sidebar's duplicate header row and collapse button are removed, so the list of tabs/splits and remote hosts starts directly at the top. `Ctrl+Shift+B`, `sidebarVisible` persistence and auto-hide rules (Settings/About, narrow windows, Quake) are unchanged.
- **Tab labels stay in sync with the sidebar:** title-bar tabs prefer the focused pane's live working-directory name (profile name in the home directory, SSH host for SSH panes), so a background pane `cd` updates the label without switching tabs, matching the sidebar's tabs and splits list and fixing stale directory names in the title bar.
- **No preselected row when a custom menu opens:** the title-bar Shell dropdown, tab menu, terminal context menu and status-bar quick menus no longer highlight the first entry on open; hovering highlights the row under the pointer, `↑` / `↓` enter the last/first enabled entry from no selection and cycle, reopening stays unselected, and at most one row is highlighted at any time.
- **Redesigned capture example sessions:** all 14 real Direct2D captures use natural, restrained engineering sessions (`git status`, `cargo test`, `cargo clippy`, `nsh check`, split build/docs/tests panes, CJK input and architecture docs, gateway logs, shortcut reference) with a redone alternate-screen TUI file-browser fixture; poster-style slogans, debug markers and stray leftovers are gone, capture 05 uses a clean `git status` paste background, and capture 13 shows the status-bar theme menu with no highlighted row.

## Icon-only title bar and quieter sidebar (v0.4.1)

- **Icon-only title bar:** the main-window title bar drops the "Nori" wordmark and the visible Sidebar / Split / Command / Search / Settings / About labels, keeping only the 20px brand mark, the tab strip and 30×28 icon-only actions; every action keeps its hover tooltip and accessible label. New Tab is simplified to plain borderless `+` / `▾` icons (the outer pill container is gone), with a tooltip on the new-tab button. Window controls remain standalone icons.
- **Lighter workspace sidebar:** the fixed width narrows to `208px` and the "工作区" / "Tabs & splits" headings are removed. Tabs and splits become a single-line list: 32px tab rows (terminal/server icon + short label) and 26px pane rows (indented running dot + short label, no duplicate path or left border). Short labels prefer the working-directory name, the profile name in the home directory, or the SSH host; full paths, titles and targets live in tooltips. SSH hosts become 30px single-line names, single-group lists omit the group heading, empty and missing-OpenSSH states are shorter; the in-sidebar collapse control has been removed and the sidebar toggle lives at the far left of the title bar (since v0.4.2).

## Status bar quick controls and PowerShell prompt integration (v0.4.0)

- **Status bar quick menus (#65):** four clickable entries on the right of the status bar open font size, theme, material and more menus. Font controls zoom in/out or reset to 14px, stay open across repeated clicks and persist to `config.json` immediately; Theme lists system plus all 8 built-in and custom themes; Material offers Solid / Mica / Mica Alt and 0% / 25% / 50% / 75% / 100% terminal background overlay (material rows require Windows 11 22H1+, overlay rows are disabled in Solid mode); More jumps to the command palette, Appearance, Shell, Behavior and Keybindings settings. `Esc` closes any menu, and existing `status-bar`, `status-cols-rows` and `status-font-size` test IDs and accessibility remain intact.
- **PowerShell prompt integration (#64, off by default):** a "Shell prompt integration (PowerShell)" card sits at the top of Settings → Shell. Off by default; when explicitly enabled, only new local PowerShell 7 / Windows PowerShell sessions started by Nori receive `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<Nori data dir>/shell-integration/nori-powershell.ps1') } catch { }"` (only `-Command` is added if `-NoExit` is already present), loading the script through `Invoke-Expression` so the default `Restricted` execution policy works without changing it, and emitting OSC 133 A/B/C/D prompt and exit-code marks. Prompts are rendered normally by PSReadLine; empty Enter and incomplete multiline input never emit stray marks, custom Enter bindings are not overwritten, and failed cmdlets versus native exit codes are reported accurately. Profiles with custom startup commands (`-Command`, `-File`, `-EncodedCommand`, etc.) are skipped with a visible reason; Settings lists each profile's effective arguments and script path. **It never reads or edits `$PROFILE`, `Microsoft.PowerShell_profile.ps1` or the registry `AutoRun` key**, and turning the toggle off restores original arguments for new sessions immediately. The pipe-fallback bootstrap supports the same integration with accurate `$LASTEXITCODE` / failed-command exit codes.

## Font zoom and grid refit (v0.3.1)

- **Zoom shortcuts:** `Ctrl+=` increases font size, `Ctrl+-` decreases it and `Ctrl+0` resets to the default 14; shortcut normalization uses NSH canonical key names (`plus` / `minus`), while historical `ctrl+equal` config values remain valid.
- **Automatic grid refit on font changes:** after changing font size, line height or font family, the terminal immediately recalculates columns and rows from the new line height and resizes the PTY; at the 8px floor rows grow to fill the pane bottom, up to 500 rows.

## Workspace sidebar, theme hot reload and SSH (v0.3.0)

- **Workspace sidebar:** main windows ≥ 860px wide show a 208px sidebar to the left of the terminal, toggled by the far-left title-bar sidebar icon button (since v0.4.2) or `Ctrl+Shift+B` (`sidebarVisible` persisted). The sidebar lists every tab and its split panes as single-line rows for one-click switching or focusing, with a server icon on SSH tabs and a running dot on pane rows; "Remote hosts" lists saved SSH hosts with quick-connect and manage icons, an empty "未配置 SSH 主机 / 添加主机" state and a compact warning when `ssh.exe` is missing. Settings/About, narrow windows and the Quake panel hide the sidebar automatically.
- **Theme hot reload & custom themes:** drop theme JSON files into `themes/` next to config (`%APPDATA%\Nori\themes`; `data\themes` for portable builds), either one object or an array. Colors use `#RRGGBB`, `appearance` is `light` or `dark`, and ids allow only lowercase ASCII letters/digits/`-_`, ≤64 chars, cannot override the eight built-ins and must be unique. Broken JSON is isolated and listed in diagnostics without affecting other themes; low-contrast custom themes warn. Settings → Appearance & Fonts offers "Open themes folder", "Reload", "Export current theme template" and a diagnostics list; a 1.8s fingerprint poll hot-reloads edits. Removing or breaking the active custom theme resets `theme` to `system` with a notice.
- **Richer scrollback export:** the terminal context menu adds "Export scrollback snapshot" between Search and Restart and shows a toast with file name, line count and size; the command palette "Export Buffer" entry remains.
- **SSH host book & one-click sessions (system OpenSSH Phase 1):** Settings → SSH Hosts lets you add, edit and delete hosts (name, host address, user, port, identity file, ssh-config alias, group, note; up to 64), search, import static `Host` entries from `~/.ssh/config`, open the `.ssh` folder and copy the public key (preferring `id_ed25519.pub`). Direct mode runs `ssh.exe [-p port] [-i key] [user@]host`; an ssh-config alias runs `ssh <alias>` and keeps HostName/User/Port/ProxyJump from `~/.ssh/config`. Quick connect accepts `ssh://user@host:port`, IPv6 and validates ports. Sidebar, Shell context menu or command palette opens SSH tabs with a server icon and `host · SSH · target` label without inheriting the local cwd; session restore keeps SSH semantics and the pane menu shows "Reconnect SSH". Nori stores only host records and launch arguments, never passwords, passphrases or private keys; host-key verification, 2FA and ProxyJump stay with OpenSSH. Requires the Windows optional feature "OpenSSH Client".

## Tabs and split panes

Nori models tabs and panes as a binary **split tree** (`leaf` with `sessionId` + `paneId`, or `split` with direction `row`/`column`, a `ratio`, and two children).

- **Tabs:** create with `Ctrl+Shift+T` or **`+`**, close with `Ctrl+Shift+F4` or the tab's **×** button, cycle with `Ctrl+Tab` / `Ctrl+Shift+Tab`.
- **Splits:** `Ctrl+Shift+D` splits horizontally (right), `Alt+Shift+D` splits vertically (down). Each new pane starts its own independent shell process — output and environment changes never cross-contaminate panes.
- **Resize:** drag the divider between panes. Dividers have a wide hit band with an accent indicator on hover/drag, plus arrow-key stepping and double-click reset. Both horizontal (`row`) and vertical (`column`) dividers resize the UI ratio and the underlying PTY grid (`ResizePseudoConsole` plus grid resize) live. Ratios clamp to `0.15–0.85` (minimum 56px panel size) and shell sessions are never respawned during resizing.
- **Focus movement:** `Alt+Left` / `Alt+Right` / `Alt+Up` / `Alt+Down` focus the geometrically adjacent pane.
- **Close confirmation:** when a pane has an active foreground child process (tracked natively via process tree inspection), closing the tab or pane shows a confirmation dialog. Disable this with `confirmCloseActive: false`.
- **Exited process placeholder:** when a shell exits (for example `exit 7`), Nori keeps the pane open and overlays a centered full-pane card showing **进程已退出**, an exit-code badge, explanation text, and **重启 Shell** / **关闭面板** buttons. Pressing `Enter` in the pane or clicking **重启 Shell** restarts the shell cleanly in place.

## Multi-window and workspaces

- **Multiple windows:** the command palette (`Ctrl+Shift+P`) offers "New Window" and "Open in New Window", and the tab context menu can create a window or move the current tab into a new one. Up to 8 normal windows by default (`maxWindows`, configurable 2–12, bounded by `windows.max: 12` in `nsh.json`). Each window owns its tab and split workspace while global theme/fonts/profiles/keybindings stay shared.
- **Session v2 restoration:** layout is written atomically to `session.json` as `{ version: 2, windows: [...] }`; on startup the main window restores first and secondary windows are recreated as needed, with automatic v1 migration. Closing one window disposes only its sessions and leaves other windows untouched.
- **Tab drag and tear-out:** drag tabs within the tab bar to reorder them with an accent insertion indicator; use the tab menu or command palette to move the current tab to a new window. Moving keeps the same session id and running shell (no PTY respawn, scrollback preserved). Reaching the window quota or a failed `Window.open` rolls back with a Chinese message. The command palette also offers move-tab-left/right as keyboard equivalents.
- **Workspace templates:** Settings -> Windows & Workspaces saves the current window's tabs, split tree, profiles and working directories as a named template, with rename, delete and one-click launch. Up to 32 templates, 16 tabs per template and 16 panes per tab. Templates never store scrollback; a missing profile falls back to the default with a notice, and launching asks for confirmation if the current window has foreground child processes.

## Tray, material and release notes (v0.2.4)

- **Tray menu and single instance:** Nori enables `singleInstance`, so launching it again surfaces and focuses the existing main window instead of spawning another process that steals the Quake hotkey. The tray icon (a full-color PNG bitmap since v0.2.6) menu offers Show main window / Hide main window / New window / Settings / Quit Nori with Lucide icons. Since v0.2.6 `quitMode: "explicit"` applies: closing the main window (X / Alt+F4) hides it to the tray, keeps every terminal session and the Quake hotkey alive, and no longer shows an exit prompt; tray "Hide main window" likewise keeps Quake hotkeys active, while "Quit Nori" cleans up all terminal sessions, secondary windows and the Quake panel and quits explicitly.
- **Quake hide and exit:** the Settings hide button toggles by visibility without requiring Quake to hold focus, and records the blur auto-hide timestamp so clicking "Hide Quake window" cannot bounce into a summon; running `exit` in Quake so every shell exits automatically closes the panel and clears its workspace, and the next summon creates fresh shells.
- **Global Mica material and Quake blur:** the main and secondary normal windows use window-level Mica / Mica Alt (`backdrop: "window" | "sidebar"`), so title bar, tab bar, status bar, pane headers and the terminal body reveal the system material. Quake is a borderless `panel` with `frame: "none"` where window-level Mica does not apply; when a material is active its root view enables NSH's view-level `windows.backdrop.material: "blur"` (HostBackdropBrush), letting the terminal body reveal real desktop blur while the pane header stays opaque so lower-window controls cannot show through. Since v0.2.7 Quake requests a transparent composition surface on creation (`transparent: true`), so even a Quake opened earlier in solid mode shows blur after switching to Mica / Mica Alt; while a material is active the terminal body layers a 50% theme background overlay by default (adjustable 0%–100% in Settings). Material switching keeps the flicker-free two-stage transition.
- **Markdown release notes:** About renders release notes as Markdown headings, lists, bold text, inline code/code blocks, links and tables, selectable/copyable inside a bounded scroll area.
## IME and Quake drop-down terminal

- **IME candidate anchor:** only the focused pane of the active tab computes and reports the IME cursor anchor, derived from the focused terminal host's page position, terminal padding (12 left / 10 top px) and cursor cell size. Focus changes, cursor row/column changes, font family/size/line-height changes, fullscreen and layout changes re-measure it, so split panes never overwrite each other. The native layer matches a top-level window owned by this process via the current foreground window (multi-window no longer misuses the first window), scales logical points to physical pixels using the window DPI, then calls `ImmSetCompositionWindow` / `ImmSetCandidateWindow`. Composition preview is drawn by the app overlay and candidate placement is delegated to the system IME; `imePositionsJson` diagnostics expose `found/hwnd/himcOk/anchor`. Support boundaries and the manual checklist are in `docs/IME.md`.
- **Quake drop-down terminal (default off):** enable it in Settings -> Windows & Workspaces and configure the global hotkey (default Ctrl + backtick), height percentage (25–90%, default 45%), full width (default on) and hide-on-blur (default on). The panel is created via NSH `Window.open` with `kind: "panel"`, hidden title bar, no taskbar button, and is excluded from normal workspaces and the `maxWindows` quota; full width anchors to the top, otherwise 70% width is centered, positioned on the focused window's display (or primary display) `visibleBounds`. Shortcut registration shows `off / registering / registered / failed / unsupported`; registration times out after 2.5 s and cleans up. Pressing the hotkey again, `Esc`, or losing focus (when hide-on-blur is on) hides the panel.
- **Manual acceptance boundary:** real Microsoft Pinyin/TSF `WM_IME_COMPOSITION` and visual candidate placement, multi-monitor/real keyboard conflicts and blur-hide desktop behavior cannot be replaced by unattended automation and follow the checklist in `docs/IME.md`; all other layout, window and shortcut state-machine behavior is covered by real Windows target automation.
## Box-drawing rendering (v0.2.5)

- **Self-drawn box characters:** Nori renders Unicode box drawing (`U+2500–257F`) and block elements (`U+2580–259F`) as vector primitives instead of relying on font coverage or fallback, staying consistent across fonts and DPI scaling.
- **Cell centerline rules:** straight lines, square corners, double lines, crossings and rounded corners (`╭ ╮ ╯ ╰`) share the cell centerlines `cx = w/2`, `cy = h/2`; corner radii are clamped to the cell, and densely overlapping arc samples join the horizontal/vertical arms so rounded panels and table borders from Rich and similar tools render without gaps next to `─` / `│`.

## Desktop experience fixes (v0.2.6)

- **Quake hide race and ghost close icon:** the Settings "Hide Quake window" action consumes the blur auto-hide caused by that click once, so it no longer bounces into a summon; the Quake pane header is opaque and no longer shows the hovered red close button of the main window underneath.
- **Tray icon and system backdrop blur:** the tray icon is now a full-color PNG bitmap (no longer tinted black as an SVG template by NSH); when a material is active the Quake root view enables view-level `windows.backdrop.material: "blur"`, so the terminal body reveals real system backdrop blur.
- **Main-window close hides to tray:** `application.quitMode` is now `"explicit"`; the main window's X / Alt+F4 only hides it to the tray and keeps every session and the Quake hotkey alive. Only tray "Quit Nori" or the forced-update exit quits explicitly.

## Material reliability and terminal background overlay (v0.2.7)

- **Quake material permanently broken fix:** NSH 0.12.0 decides whether to create the WUC composition surface only once at window creation. A Quake (`panel`) created while solid never composes, so switching to Mica / Mica Alt later only updates DWM attributes and view-level blur never takes effect (measured terminal area stuck at `#FFFFFF`). `ensureQuakeWindow()` now always passes `transparent: true` when opening Quake: solid mode covers it with the opaque root view, material mode layers system blur and the overlay, and a Quake created in solid mode shows blur immediately after switching to a material.
- **Terminal background overlay (`materialOverlayOpacity`):** materials and a terminal background color can now be configured together: while a material is active the terminal body container layers the active theme's `terminal.background` at the chosen opacity (0% pure material, 50% default, 100% equal to the solid terminal background); title bar, status bar and Settings keep the plain material. Settings → Appearance & Fonts adds 0% / 25% / 50% / 75% / 100% presets persisted in `config.json`; the Rust side clamps the value to 0–1 and falls back to 0.5 for non-finite values.
- **Mica vs Mica Alt:** Mica tints the desktop wallpaper lightly and suits a whole-window background; Mica Alt (formerly Tabbed) layers a stronger tint — WinUI's variant for windows with tabbed layers — and reads as a denser material base in Nori. The Quake panel uses view-level system backdrop blur under both materials.
- **Real Windows 11 pixel verification:** on Windows 11 build 26300: Quake created under solid had an opaque `#0B1020` terminal area; after switching to Mica and reopening it showed about `#0F1420` with visible backdrop blur; the main window under Mica with 50% overlay measured `#121923` (exactly 0.5 × `#0B1020` + 0.5 × Mica `#1A2226`), 0% measured `#1A2226`, and 100% measured `#0B1020`. Decisions in ADR-043.

## Graphics protocols and ligatures (v0.2.3 spike conclusions)

- **Sixel / Kitty graphics:** not viable on NSH 0.12.0 yet and deferred to 0.3.x. `Painter` image APIs accept only URIs with no synchronous texture upload or reusable texture handle, and `vt.rs` does not parse/retain DCS/APC payloads. Evidence and 0.3.x prerequisites are in `docs/spike/16-sixel-kitty-painter-texture.md`.
- **Ligatures:** not enabled in 0.2.x and deferred to 0.3.x. In real Canvas font measurements, ligature sequences for Consolas / Cascadia Code still measure exactly chars x cell width (all samples ratio 1.0000), and NSH exposes no `font-feature-settings` switch; the fixed grid, cursor, selection, search and IME all address cell coordinates, so forced ligature layout would break alignment. Measurements and alternatives are in `docs/spike/17-ligatures-grid-alignment.md`.
## Selection, clipboard and mouse reporting

- **Mouse drag selection:** click and drag over the grid to select across lines. Trailing padding spaces on non-wrapped lines are trimmed automatically when copying. Block (rectangular) selection is supported through `selectionBegin(..., rectangular=true)`.
- **Double-click:** selects the word under the pointer (CJK characters are treated as word constituents).
- **Copy & paste:**
  - `Ctrl+Shift+C` always copies.
  - `Ctrl+Shift+V` always pastes (subject to multi-line paste protection).
  - **Smart `Ctrl+C`** (default on): if text is selected, `Ctrl+C` copies and clears the selection; if nothing is selected, `Ctrl+C` sends `^C` to interrupt the foreground process.
  - **Smart `Ctrl+V`** (default on): `Ctrl+V` pastes into the terminal just like a Linux terminal. Turn it off to pass control-V to readline-style tools.
- **Custom-drawn context menu:** right-clicking inside the terminal opens a theme-consistent rounded overlay menu with Copy (disabled without a selection), Paste, Select All, Scroll to Bottom, Split Right / Down, Search Scrollback, Export Scrollback Snapshot, Restart Shell (Reconnect SSH on SSH panes), Close Pane and Open Settings. Every row uses a 26px dedicated vector icon (never the first character of its label) plus monospace shortcut hints; navigate with ↑/↓, activate with Enter, dismiss with Esc or by clicking the backdrop. The title-bar Shell dropdown and tab context menu share the same menu, with icons matched to shell type (PowerShell, WSL, cmd, Python, etc.).
- **Terminal padding and drawn window buttons:** terminal text keeps padding from pane borders; minimize / maximize (restore) / close are vector-drawn buttons with danger hover on Close. Since v0.2.6 closing the main window hides it to the tray and keeps sessions alive (`capabilities.application: true` + `application.quitMode: "explicit"`); only tray "Quit Nori" or the forced-update exit path quits explicitly, so an accidental close no longer interrupts running tasks.
- **Mouse reporting:** when a TUI program enables mouse tracking (DECSET 1000/1002/1003 and SGR 1006 encoding), clicks and wheel events are sent to the program as escape sequences — `vim` click-to-position, `less` wheel scrolling and `btop` mouse clicks work. Hold `Shift` while clicking or scrolling to override mouse reporting and use Nori's native selection/scrollback instead.

## Multi-line paste protection

Pasting text from a web page into a terminal can silently execute commands if the text contains newlines. Nori guards against clipboard injection:

1. When `pasteConfirmMultiline` is `true` (default) and the text to paste contains **more than one logical line**, nothing is sent to the shell immediately.
2. An inline confirmation card appears above the bottom of the terminal, showing **共 N 行** (total lines) and **目标：Shell** (target shell name) badges plus a preview keeping real line breaks (up to 3 lines; trimmed to 220 characters with `…`, tabs shown as spaces).
3. Click **确认粘贴** to send it, or **取消** / press `Esc` to discard it. Cancelling clears both the UI banner and the engine's pending buffer so a cancelled paste can never be sent later by accident.
4. **Escape-sequence injection hardening:** regardless of confirmation, paste encoding strips literal `ESC[201~` sequences from pasted text so a malicious payload cannot break out of a bracketed-paste block early.
5. **Transport behavior:**
   - On **ConPTY** (`conpty`), paste follows standard terminal conventions: with bracketed paste enabled the payload is wrapped in `ESC[200~ … ESC[201~` so your shell's line editor inserts it into the edit buffer for review; without bracketed paste, embedded newlines are sent as `CR` and the final line is left on the prompt for you to confirm with Enter.
   - On **pipe fallback** (`pipe-fallback`, used when ConPTY is unavailable and Nori drives a line-oriented PowerShell `ReadLine` loop or `cmd` pipe), non-bracketed pastes are terminated with a final newline so every line of the pasted script executes cleanly instead of leaving the last line dangling and merging with your next command.

## Scrollback and search

- Scrollback size is configurable via `scrollbackLines` (default **10,000** lines, stored in a bounded ring buffer so 100,000-line floods never grow memory unboundedly).
- Scroll with the mouse wheel, trackpad two-finger scroll, or `PageUp`/`PageDown`. Typing or pressing a navigation key jumps back to the live bottom (`scrollOffset = 0`).
- Press `Ctrl+F` to open the search bar:
  - Searches across scrollback and the active screen.
  - Toggle **Aa** for case-sensitive matching; the match counter has a fixed width and turns danger-tinted at zero results.
  - Step matches with **↑ / ↓** or `Enter` — the viewport scrolls directly to the active match and highlights matches in the grid; `×` or `Esc` closes search.
- Export the retained buffer to a timestamped `.txt` file via the command palette (**导出回滚缓冲 / Export Buffer**) or the terminal context menu's **Export scrollback snapshot**, whose toast reports file name, line count and bytes. In Standard mode exports are written under `exports/` in your data directory; in Portable mode they go inside `<exe-dir>\data\`.

## Command palette

Press `Ctrl+Shift+P` to open the command palette. It fuzzy-matches command names, descriptions and keywords:

- New tab (PowerShell 7, Windows PowerShell, cmd, or any detected WSL distribution)
- Split right / Split down / Close pane
- Switch color theme (any of the 8 built-in themes)
- Open Settings / Open About & Updates
- Toggle Explorer context menu (Standard mode)
- Export scrollback buffer / Copy diagnostic information
- Check for updates

Type part of an action name (English or Chinese), navigate with `↑`/`↓` (the list scrolls to keep the selected row visible), and press `Enter` to run or `Esc` to dismiss. Every open resets to the first result; the header shows the result count, the footer keeps shortcut hints, and an empty state guides you when nothing matches.

## Installed fonts and vector icons

- **Installed font picker:** open **设置 → 外观与字体 → 字体 (Settings → Appearance → Font)** and click the font selector to expand fonts enumerated live via DirectWrite (symbol/icon fonts such as Wingdings, Symbol, MDL2 and vertical `@` aliases are filtered out).
  - Defaults to the **monospace** list; switch to **全部 (All)** to browse every family. Typing any query searches **all** installed fonts (for example `Microsoft YaHei` is found even in mono mode).
  - A live specimen (`Aa 0123 {} => 中文终端 ABC`) previews glyphs. Picking a family appends `Consolas, Cascadia Mono, Microsoft YaHei, monospace` fallbacks, applies to every pane immediately and writes `config.json` — no restart needed.
  - Includes a font-list refresh button (handy after installing fonts), one-click clear search and an empty state. Presets apply in one click, and a collapsible "手动输入字体栈（高级）" section still allows typing a raw comma-separated stack.
- **Dedicated vector icons:** window controls, toolbar, tabs, pane actions, menus, command palette, search bar, settings and status icons all come from the bundled **Lucide SVG icon set** (78 icons shipped locally under ISC license), tinted to the active theme. Nori never uses `+`, `×` or other text characters as icons; buttons show themed hover tooltips, and bottom toast banners never intercept mouse clicks.

## Themes and appearance

Nori ships eight carefully tuned color palettes with ANSI 0–15 mappings, bright ANSI variants, cursor color, selection color and UI surface tokens. All built-in themes pass **WCAG AA** text contrast checks for body, secondary, muted, accent and semantic UI colors, guarded by a Rust unit test per theme:

| Theme ID | Appearance | Background | Accent |
| --- | --- | --- | --- |
| `nori-aurora` | Dark | `#0B1020` | `#38BDF8` |
| `nori-paper` | Light | `#FAFBFD` | `#0369A1` |
| `tokyo-night` | Dark | Tokyo Night inspired palette | Cyan/blue |
| `dracula` | Dark | Dracula inspired palette | Purple/pink |
| `catppuccin-mocha` | Dark | Mocha warm pastel dark | Mauve |
| `solarized-dark` | Dark | Solarized dark base | Blue |
| `solarized-light` | Light | Solarized light base | Blue |
| `github-light` | Light | GitHub light inspired | Blue |

`theme: "system"` (the default) follows Windows' light/dark app-mode setting and switches Nori's chrome and terminal palette automatically. In the default **Solid** mode all surfaces use solid, high-contrast native fills so text stays crisp on Windows ClearType; choose a **Window backdrop material** in Settings → Appearance & Fonts to reveal the desktop wallpaper.

> **Window backdrop material note:** NSH 0.12.0 exposes no numeric 0–100% whole-window alpha / layered-window dimming API, but it does provide `transparent` composition, window-level `backdrop` system materials (Mica / Mica Alt, Windows 11 build 22621+) and view-level `windows.backdrop.material: "blur"` (HostBackdropBrush, Windows 11 build 22000+). Nori offers **Solid (default) / Mica / Mica Alt**, persisted as `windowBackdrop` in `config.json`: Mica tints the desktop wallpaper lightly while Mica Alt (WinUI's tabbed-layer variant) layers a stronger tint; the main and secondary normal windows reveal window-level system material across title bar, tab bar, status bar, pane headers, the terminal body and Settings/About backgrounds; the borderless Quake panel cannot use window-level Mica, so when a material is active its root view switches to view-level system backdrop blur while its pane header stays opaque to block lower-window controls; Settings cards, menus and dialogs stay solid so forms and overlays remain readable. The terminal body also has a **Terminal background overlay** (`materialOverlayOpacity`, default 0.5): the active theme's terminal background is layered onto the material at that opacity (0% pure material, 100% equals the solid terminal background) so text stays readable over busy wallpapers, with 0% / 25% / 50% / 75% / 100% presets in Settings → Appearance & Fonts. Material changes use a two-phase transition (attach the native backdrop before making surfaces translucent; repaint opaque surfaces before removing the backdrop) so switching never flashes. `windowOpacity` remains only as a legacy compatibility field. Older Windows builds fall back to solid and disable the material choices.
