# Changelog

All notable changes to **Nori** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.2] - 2026-12-31

### Changed
- **Chinese-first documentation site**: the default site at `/nori/` now serves the Simplified Chinese home page and guides; the English site moved to `/nori/en/` and stays reachable from the nav language switcher. Legacy `/nori/zh/` bookmarks redirect to `/nori/`.
- **Chinese-first installer**: the Inno Setup wizard now bundles the official Inno Setup 6.5+ Simplified Chinese messages (`installer/ChineseSimplified.isl`) as its primary language, with English kept as the second language (`ShowLanguageDialog=auto`: Chinese Windows picks Chinese automatically, other system languages show the picker).
- **Website version single source**: the download heading and nav version badge are injected from `website/package.json` (`__NORI_VERSION__`) instead of hardcoded strings; release notes default version now comes from `nsh.json`, and Full Changelog links are derived from the previous CHANGELOG section.
- **Chinese-first runtime copy**: remaining English user-facing errors in the Rust core (corrupt-config warning, profile validation, session lookup, paste/export, PTY spawn/read/write errors) are localized. Status bar shows `ConPTY` / `管道后备` and `UTF-8` / `GBK`; every update state has a Chinese label; the exited-shell card shows the configured close-pane shortcut.
- **Website polish**: fixed `.nori-pillar` typography (markup uses `h3/p`, CSS targeted `strong/span`), added responsive breakpoints for download cards, shortcut grid, screenshot tabs and the hero on narrow/mobile widths; canonical and `hreflang` alternates (`zh-CN`, `en`, `x-default` → Chinese) are emitted for every page.

### Fixed
- **Settings keybinding list** rendered action ids (for example "Newtab") instead of the configured shortcuts; it now shows the real normalized binding or `未绑定`, and saving no longer shows a duplicate toast.
- **Shell launch failures no longer crash the UI**: failed `Term.createSession` during startup, new tab, split or restart is caught, reported via a Chinese toast, and a recoverable "没有可用的终端会话" empty state offers to create a tab or open Shell settings.
- **Exited shell card Enter-to-restart** now works as the card promises (previously only the restart button did); the card takes focus on click and Enter also restarts from the focused terminal input.
- **Terminal keyboard/IME focus** now lands on the interactive terminal input itself (`term-input`) instead of the outer pane, so hardware keys and OS IME composition reach the intended view; global shortcuts are bound with `when: "always"` in terminal view (and stay `notEditing` in settings/about and input overlays) so `Ctrl+F`, `Ctrl+Shift+T` and friends keep working there.
- **Reload config from disk** no longer always reports failure: the Rust reload command now returns `ok: true` and the UI reapplies the theme color scheme after reload; verified by the corrupt-config recovery test (banner + toast + reset).
- **Deterministic tests**: `App.test.tsx` resets persisted config in `beforeAll`/`afterAll`, and covers keybinding-display, corrupt-config reload banner, broken-shell launch failure and the no-session empty state.
- **Corrupt config warning** from Rust is now surfaced at boot (toast) and in Settings (notice banner) instead of being silently dropped; resetting defaults clears it.
- **Welcome card** shows the user's actual keybindings; font presets no longer duplicate `Microsoft YaHei`; closing the active tab focuses the tab that slid into its slot (or the previous one at the end); command-palette selection wraps within the 40 visible rows; the multi-line paste pillar copy no longer swallows the `ESC[201~` example as a control character.

## [0.1.1] - 2026-12-31

### Changed
- **Unified brand name everywhere**: GitHub repository renamed from `tiramission/myterm-nsh` to [`tiramission/nori`](https://github.com/tiramission/nori), official website moved to `https://tiramission.github.io/nori/` (VitePress base `/nori/`), application / MSIX identity unified to `io.github.tiramission.nori` (`nsh.json` `id` and `windows.identityName`), local development path documented as `C:\dev\nori`.
- **Updater & release tooling endpoints**: Primary manifest URL is now `https://github.com/tiramission/nori/releases/latest/download/latest.json`, mirror fallback is `https://tiramission.github.io/nori/latest.json`, and release manifest / release notes / release workflow URLs point to `tiramission/nori`.
- **Version strings sourced dynamically**: `TERM_PROGRAM_VERSION` and `nativeEngineInfo()` now use Rust `CARGO_PKG_VERSION` so they never drift from the package version.
- **Release notes links**: Fixed the Full Changelog link template; releases now link to a valid compare or tag URL.

### Migration notes
- **MSIX identity change**: `0.1.0` MSIX used `io.github.tiramission.mytermnsh`; `0.1.1` uses `io.github.tiramission.nori`. If you installed the `0.1.0` MSIX, run `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage` once before installing the `0.1.1` MSIX. Your `%APPDATA%\Nori` settings are preserved.
- **Existing `0.1.0` portable / Inno installs**: They check the old `myterm-nsh` manifest URL, which GitHub automatically redirects to `tiramission/nori`; after upgrading to `0.1.1`, the client natively uses the `nori` repository and `/nori/` mirror endpoints.

## [0.1.0] - 2026-12-31

### Added
- **Native Windows terminal core (NSH 0.12.0 Native backend)**: Win32 + Direct2D/DirectWrite rendering via a Rust `#[component] TerminalSurface` canvas — no web view DOM grid, no GPUI/TUI fallback targets.
- **ConPTY with automatic pipe fallback**: Uses Windows ConPTY when available; automatically falls back to redirected Win32 pipes with a managed PowerShell REPL bootstrap when the OS console driver is unavailable. Supports `pwsh` (PowerShell 7), `powershell.exe`, `cmd.exe` and auto-detected WSL distributions, plus custom shell profiles (command, args, working directory, environment overrides).
- **VT / ANSI engine in Rust**: 16/256/truecolor (`38;2` / `48;2`) colors, bold/italic/underline/reverse/dim/blink/strikethrough, cursor shapes & visibility (DECSCUSR), application cursor/keypad modes, bracketed paste (`2004`), alternate screen (`1049`/`47`), scroll regions (`DECSTBM`), scrollback ring buffer, OSC 0/2 window title, OSC 7 current working directory, OSC 52 clipboard, OSC 8 hyperlinks, DSR/DA replies, SGR mouse reporting (click/drag/wheel).
- **Encoding & CJK handling**: UTF-8, GBK/CP936 and `auto` (UTF-8 first with GBK fallback) decoding before VT parsing so legacy `cmd` tools (`ipconfig`, `ping`) render cleanly; wide CJK cell widths, combining characters, monospace font stack with Microsoft YaHei / Segoe UI Emoji fallback.
- **Workbench UI (TSX + signals)**:
  - Multi-tab workspace (`Ctrl+Shift+T`, `Ctrl+Tab`, `Ctrl+Shift+Tab`) with live title/cwd display and active child close confirmation.
  - Horizontal (`Ctrl+Shift+D`) and vertical (`Alt+Shift+D`) recursive split panes with draggable dividers, binary split tree in Rust, and pane focus navigation (`Alt+Arrow`).
  - Command palette (`Ctrl+Shift+P`) with fuzzy filtering over all workbench actions and profiles.
  - Scrollback search (`Ctrl+F`) with case sensitivity toggle, next/previous match navigation and highlight painting.
  - Right-click context menu (copy, paste, paste selection, select all, clear screen, split, close, settings).
  - Selection & clipboard: drag selection with smart trailing-space trimming, double-click word selection, `Ctrl+Shift+C`/`Ctrl+Shift+V`, smart `Ctrl+C` (copies selection or sends `^C`) and smart `Ctrl+V`.
  - Multi-line paste safety guard with inline confirmation bar (preview, confirm or cancel), plus bracketed paste support on ConPTY.
  - Settings center (`Ctrl+Alt+S`): font family/size/line height, 8 curated color themes (dark/light/system), cursor style & blink, default profile, scrollback limit, paste confirmations, keybinding editor, Explorer right-click menu toggle, auto-update toggle; instant apply and JSON persistence with corrupted-file recovery.
  - Session restore (tabs, split layout, working directory, profile), first-run welcome card, About page with build info, open-source license list, diagnostics copy and update checker, structured file logging, and global error boundary with recovery actions.
- **Profiles & encoding helpers**: Automatic shell detection (`pwsh`, Windows PowerShell, `cmd`, WSL distros via bounded UTF-16LE `wsl.exe -l -q` probing).
- **Distribution & Windows integration**: Three package formats (per-user Inno Setup installer with zero UAC and HKCU Explorer context menu, portable `.zip` with `portable.flag` data isolation, and self-signed MSIX), shell exit placeholder with Enter-to-restart, `--cwd` command-line support.
- **Self-update**: Ed25519-signed `latest.json` + detached `latest.json.sig` and per-asset SHA256 + signature checks; portable in-place swap with `data/` and `portable.flag` preservation, automatic backup and rollback on failure; Inno silent upgrade channel; MSIX package-aware update flow; GitHub Releases primary source with GitHub Pages mirror fallback and optional startup auto-check.
- **Website & docs**: Bilingual (English / 简体中文) official site and documentation built with VitePress and deployed to GitHub Pages.

### Known limitations
- No commercial EV/OV code-signing certificate is used: Windows SmartScreen may show a warning on the Inno installer / portable exe ("More info → Run anyway"), and MSIX sideloading requires trusting the provided `Nori.cer` under `CurrentUser\TrustedPeople` (manual user action).
- Window-level opacity adjustment is fixed at 100% because NSH 0.12.0's Win32 host does not expose layered-window alpha configuration to apps.
- When the OS console driver is unavailable and Nori falls back to `pipe-fallback` (line-oriented `ReadLine()` loop with cooked prompt-line local echo), full line-editor navigation/history shortcuts from PSReadLine and Win32 console-handle-coupled native TUI apps (`vim.exe`, `less.exe` without ANSI mode) are limited; ANSI alternate-screen TUI applications and standard shell pipelines work normally. On healthy Windows 10/11 hosts and CI runners real ConPTY is used.