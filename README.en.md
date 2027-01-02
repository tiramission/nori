<div align="center">

<img src="assets/icon.svg" width="96" height="96" alt="Nori logo" />

# Nori

**A fast, native Chinese-first Windows terminal built on NSH 0.12.0 (Win32 · Direct2D / DirectWrite)**

TypeScript (TSX) workbench shell · Rust terminal core · ConPTY with automatic pipe fallback · Built-in self-update

[简体中文（主文档）](README.md) · [中文官网](https://tiramission.github.io/nori/) · [English Website](https://tiramission.github.io/nori/en/) · [Releases](https://github.com/tiramission/nori/releases/latest)

[![CI](https://github.com/tiramission/nori/actions/workflows/ci.yml/badge.svg)](https://github.com/tiramission/nori/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/tiramission/nori)](https://github.com/tiramission/nori/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

---

> This is the secondary English edition. The primary Chinese README is [README.md](README.md).

## Screenshots

All images below are genuine runtime captures of the Windows native host (Win32 + Direct2D/DirectWrite), saved in `docs/screenshots/` and shared verbatim with the [official website](https://tiramission.github.io/nori/).

![Nori dark workspace](docs/screenshots/01-hero-dark.png)

| Multi-tab & 2×2 splits | Command palette |
| --- | --- |
| ![Tabs and splits](docs/screenshots/02-splits-tabs.png) | ![Command palette](docs/screenshots/07-command-palette.png) |

| Light theme & settings | Multi-line paste guard |
| --- | --- |
| ![Light settings](docs/screenshots/08-settings-light.png) | ![Paste guard](docs/screenshots/05-paste-confirm.png) |

| Compact 700×500 window | Full-screen ANSI TUI (alternate screen) |
| --- | --- |
| ![Narrow window](docs/screenshots/10-narrow-700x500.png) | ![Full-screen TUI](docs/screenshots/03-tui-alt-screen.png) |

| Installed font picker (DirectWrite) | Shell exit card & one-click restart |
| --- | --- |
| ![Font picker](docs/screenshots/12-font-picker.png) | ![Shell exited](docs/screenshots/11-exited-restart.png) |

| Status bar quick controls (v0.4.0) | PowerShell prompt integration (v0.4.0) |
| --- | --- |
| ![Status bar quick menu](docs/screenshots/13-status-quick-menu.png) | ![PowerShell prompt integration](docs/screenshots/14-shell-integration.png) |

## What is Nori?

Nori is an independent, open-source Windows terminal emulator written from scratch on **Longbridge Native Shell (NSH) 0.12.0**, using **only the native Windows backend** (Win32 windowing, Direct2D/DirectWrite rendering). It is not a GPUI wrapper, not a TUI, and not a web view:

- **TSX owns the workbench**: tab bar, split layout containers, command palette, scrollback search bar, settings center, welcome card, context menu, close-confirmation dialog and About/update view are written in TSX with NSH's `signal` / `computed` / `effect` / `mount` reactive system (not React DOM, not `useState`), reusing the shared design-system primitives in `src/ui.tsx` (buttons, icon buttons, badges, keycaps, toggle switch, contrast helpers).
- **Rust `nshm` owns the terminal core** (`ext/nori-native`, crate `nori-native`): ConPTY creation (automatic redirected-pipe fallback when `CreatePseudoConsole` fails with `0x80070006`), VT500/xterm parser, screen grid, scrollback, dirty-row batching, wide-character handling, GBK/CP936 ↔ UTF-8 decoding, input encoding, search and paste preview run natively on background threads.
- **Batch rendering bridge, no per-character JS chatter**: the Rust reader thread parses output off the UI thread and coalesces updates on a frame budget; grid snapshots and per-cell style runs are painted by the `TerminalSurface` native component (`src/surface.rs` + `src/engine.rs`).
- **v0.2.0 P0 terminal protocols**: OSC 133 semantic prompts with exit-code indicator and prompt jumping, OSC 8 hyperlinks with hover tooltip and `Ctrl+Click` confirmation, DEC 1004 focus reporting and DEC 2026 synchronized output, vector box/block drawing, auto-encoding sliding-window scoring, NSH `windowControl` buttons with Windows 11 Snap Layouts, immersive fullscreen, and OSC 52 clipboard write policy (see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-035).
- **v0.2.1 multi-window workspaces and templates**: per-window workspaces with session v2 (automatic v1 migration), native tab drag reorder/detach and window quota, named workspace templates, the Settings -> Windows & Workspaces tab, plus bounded MSIX self-update waiting and relaunch fixes (see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-037).
- **v0.2.2 IME candidate anchoring and Quake drop-down terminal**: focused-pane IME cursor anchoring (padding/DPI/foreground-window matching across multiple windows) with native diagnostics verified on the real Windows target; a default-off Quake borderless drop-down terminal (Ctrl + backtick global hotkey, top-anchored full-width or centered layout, hide-on-blur, excluded from the normal window quota, settings status badge and test button), see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-038.
- **v0.4.4 Windows 11 modern folder context menu for MSIX**: the MSIX channel ships a standalone Rust COM extension `NoriContextMenu.dll` (`IExplorerCommand` + `IObjectWithSite`, STA) that adds "在此处打开 Nori" to the Windows 11 modern context menu for folders and folder backgrounds without writing HKCU; Inno and portable builds keep their existing HKCU menu; see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-049 (#78).
- **v0.4.3 PowerShell prompt integration fixes**: `nori-powershell.ps1` returns the full OSC 133 prompt string for PSReadLine to render; `133;C` is emitted only for non-empty, complete input so empty Enter and redraws never duplicate marks; exit codes distinguish failed cmdlets from real native exit codes, custom Enter bindings are preserved, and the startup command uses `Invoke-Expression (Get-Content -Raw ...)` so it works under the default `Restricted` policy; still never reads or writes `$PROFILE`, `Microsoft.PowerShell_profile.ps1` or the registry `AutoRun` value (#74).
- **v0.4.2 sidebar entry, menu highlight and screenshot redesign**: the sidebar toggle moves to the far left of the title bar and the duplicate collapse row inside the sidebar is removed; title-bar tab labels now read the focused pane's live working directory so they match the sidebar after a background `cd`; all 14 real captures get redone example sessions and TUI fixtures; the custom `PopupMenu` opens with no preselected row (#69, #70).
- **v0.4.0 status bar quick controls and PowerShell prompt integration**: the status bar adjusts font size (continuous −/+ / reset to 14px), theme, window material and terminal background overlay directly (#65); Settings → Shell Profiles adds an explicit, default-off PowerShell prompt integration (#64) that only appends visible script arguments to local PowerShell sessions spawned by Nori and loads Nori's own OSC 133 script — never reading or writing `$PROFILE`, `Microsoft.PowerShell_profile.ps1` or the registry `AutoRun` value — with exit-code and pipe-fallback support; the website landing page is redesigned with 14 refreshed real captures; see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-045.
- **v0.3.1 font zoom fixes**: fixes `Ctrl+=` not increasing the font size (shortcut normalization now maps to NSH's canonical `plus` key while accepting `ctrl+equal` / `ctrl+=` / `ctrl+plus`) and the blank band at the terminal bottom after shrinking to 8px (line height and grid are refitted after font size, line height or font family changes, with the row clamp raised to 500); see [CHANGELOG.en.md](CHANGELOG.en.md) (#60, #61).
- **v0.3.0 theme hot reload, workspace sidebar, snapshot export and SSH Phase 1**: main windows ≥860px wide show a collapsible workspace sidebar (tab/split/remote-host navigation, `Ctrl+Shift+B`, persisted as `sidebarVisible`, #56); `themes/` JSON custom themes load through a dynamic registry with broken-file isolation and a 1.8s hot-reload poll, with open-folder/reload/export-template/diagnostics tools in Settings (#55); terminal context-menu "Export scrollback snapshot" reports file name, line count and bytes in a toast (#57); a system-OpenSSH SSH host book with `~/.ssh/config` import, quick connect and one-click SSH tabs/splits using either an ssh-config alias or `-p/-i/[user@]host` arguments (#58); see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-044.
- **v0.2.7 material reliability and terminal background overlay**: fixes a Quake created under solid mode never showing material after switching to Mica / Mica Alt (`ensureQuakeWindow()` now always opens Quake with `transparent: true` so its composition surface exists from creation; solid mode covers it with the opaque root view); adds the terminal background overlay `materialOverlayOpacity` (default 0.5, 0% pure material / 100% equal to the solid terminal background) so while a material is active the active theme's `terminal.background` is layered as `#RRGGBBAA` onto the material, with 0%–100% presets in Settings → Appearance & Fonts (#52); see [CHANGELOG](CHANGELOG.en.md) and ADR-043.
- **v0.2.6 desktop feedback fixes**: the Settings "Hide Quake window" button no longer flips into a summon because of the blur auto-hide race (#46); the Quake pane header is opaque so a hovered main-window close button no longer bleeds through as a ghost X (#47); the tray icon is a full-color PNG instead of an SVG rendered as a black monochrome template (#48); the Quake root view uses NSH's view-level system backdrop blur (`windows.backdrop.material: "blur"`) so the terminal body reveals real Acrylic blur while normal windows keep window-level Mica / Mica Alt (#49); `quitMode` is now `explicit`, closing the main window hides to the tray and keeps sessions plus the Quake hotkey alive, and only tray "Quit Nori" / forced-update exit ends the process (#50); see [CHANGELOG](CHANGELOG.en.md) and ADR-042.
- **v0.2.5 rounded box-drawing fix**: `boxdraw::arc_prims()` now uses the same cell-centerline baseline as straight lines and square corners with denser arc sampling, so `╭ ╮ ╯ ╰` join adjacent `─` / `│` seamlessly and Rich's default rounded panels/table borders no longer break (#44); adds centerline/arc-connection unit tests.
- **v0.2.4 Quake and global material fixes, tray and release notes**: the Quake hide button toggles by visibility (works even unfocused, #36) and `exit` inside Quake closes the panel and resets the workspace for a clean next summon (#37); material switches explicitly sync to the main window, Quake and all secondary windows while the terminal canvas repaints on `transparentBackground`, so the terminal body reveals global Mica (#38); `singleInstance` plus a tray menu (show/hide main window, new window, settings, quit) stops duplicate processes from stealing Quake hotkeys (#39); About release notes render as Markdown (#40); MSIX Update E2E removed (#41); see [CHANGELOG](CHANGELOG.en.md) and ADR-040.
- **v0.2.3 conditional spikes (Sixel/Kitty and ligatures)**: NSH 0.12.0 Painter supports only URI images and has no synchronous texture upload, so Sixel/Kitty graphics are deferred to 0.3.x; real Canvas measureText measured every ligature sample at a 1.0000 width ratio for Consolas/Cascadia Code at 14px with no font-feature switch, so ligatures stay disabled on the fixed grid and move to 0.3.x; evidence and prerequisites are in docs/spike/ and ADR-039.

## Features

- **Shell profiles**: auto-detects PowerShell 7 (`pwsh.exe`), falls back to Windows PowerShell 5.1 and `cmd.exe`, lists installed WSL distributions when present, plus custom command/cwd/environment profiles. On `cmd` with CP936/GBK, `ipconfig` and `ping` Chinese output is decoded with automatic UTF-8 / GBK fallback.
- **Full VT / ANSI**: 24-bit truecolor, 256 colors, bold/italic/underline/inverse/blink, cursor shapes and visibility, application cursor/keypad modes, bracketed paste, alternate screen (`1049`), scroll regions, OSC 0/2 window titles, OSC 7 current working directory, BEL handling.
- **CJK & emoji friendly**: Unicode East Asian width (width-2 wide cells + continuation cells), combining characters, font fallback stack (Cascadia Mono → JetBrains Mono / Consolas → Microsoft YaHei / Segoe UI Emoji).
- **Unified custom-drawn menus & Lucide icon set**: the title-bar Shell dropdown, tab context menu and terminal pane context menu all share one custom-drawn `PopupMenu` (rounded overlay, 26px Lucide icon column instead of first-letter blocks, descriptions/shortcuts badge, danger-tinted actions, ↑/↓/Enter/Esc keyboard control, click-outside dismissal). 78 official Lucide SVG icons (`assets/icons/lucide/`, ISC license) render via `<Image>` with theme `tintColor` (`src/Icon.tsx`) across window controls, toolbar, tabs, pane headers, command palette and settings — zero character stand-ins. Close no longer exits directly when idle or when a foreground child is running: closing the main window (X / Alt+F4) hides it to the tray and keeps every session, secondary window and the Quake hotkey alive without an exit prompt. `nsh.json` grants `capabilities.application: true` and sets `application.quitMode: "explicit"` (also applied at startup with `Application.setQuitMode("explicit")`); only tray "Quit Nori" or the forced-update exit path tears down all sessions/windows and calls `Application.quit()` explicitly, leaving no residual background process.
- **Installed font picker**: Settings → Appearance embeds a DirectWrite-backed font picker (`src/FontPicker.tsx`) with live search across all installed fonts, mono/all filter, live specimen preview, presets and refresh. Picking a family appends Latin/CJK fallback families, applies immediately and persists atomically; manual stack editing stays available under an advanced collapsible.
- **Terminal breathing room**: the Direct2D text canvas keeps padding (12/4/10/8 px left/right/top/bottom) so content no longer touches the pane border; grid rows/columns, mouse selection, splits and IME candidate anchoring all account for the same offsets.
- **Tabs & splits**: multiple tabs (`Ctrl+Tab` / `Ctrl+Shift+Tab`), horizontal (`Ctrl+Shift+D`) and vertical (`Alt+Shift+D`) splits, native wide-band draggable dividers (real-time ratio updates and PTY grid resize, hover accent indicator, double-click reset, no session respawn), `Alt` + arrow-key pane focus navigation, close-confirmation when closing an active pane/tab.
- **Productivity**: fuzzy command palette (`Ctrl+Shift+P`, resets selection on open and keeps the selected row visible while navigating), scrollback search with match count and prev/next (`Ctrl+F`), custom-drawn right-click context menu, smart `Ctrl+C` (copies selection or sends `^C`) and `Ctrl+V`, mouse wheel and mouse event reporting for TUI apps.
- **Security-minded paste**: multi-line clipboard pastes preview in an inline banner (real line breaks, total line count and target shell shown) before anything is written to the shell; `Esc` cancels.
- **Product-grade visual system & accessibility**: the far-left title-bar button toggles the sidebar, while the remaining actions are 30×28 icon-only buttons (keeping hover tooltips and accessible labels: Sidebar / Split / Command / Search / Settings / About), and New Tab is a plain ghost `+` / `▾` icon pair; unified hover/active/keyboard-focus states for buttons, tabs, theme cards, encoding segmented controls and switches, and eight built-in themes checked against WCAG AA text contrast.
- **Workbench polish**: light/dark/system appearance, font family / size / line-height, cursor style, scrollback size, keybinding table with JSON editing, session/workspace restore, Welcome card with keycap hints, About page with transport diagnostics copy and third-party licenses, structured local logs, and graceful shell-exit card (`Enter` / button to restart).
- **v0.3.0 workbench additions**: a collapsible workspace sidebar (tabs, splits, SSH hosts and running state), hot-reloaded `themes/` JSON custom themes with diagnostics, structured scrollback snapshot export, and a system-OpenSSH SSH host book / `~/.ssh/config` import / quick connect / one-click SSH tab and split sessions (Phase 1, no stored passwords or private keys).
- **v0.4.4 MSIX Explorer modern menu**: `NoriContextMenu.dll` is injected into the MSIX package with embedded-identity verification and supports `Directory` and `Directory\Background`; the MSIX Windows integration toggle is fixed to the manifest-provided state, the command palette omits the registry entry, and Inno / portable behavior is unchanged.
- **v0.4.3 PowerShell prompt integration fixes**: prompts return the complete OSC 133 string for PSReadLine to render; multiline completeness uses `Parser.ParseInput`'s `IncompleteInput` so empty Enter or redraws never emit stray marks; failed cmdlets report `1` while native commands keep their real exit codes, and the Enter hook is installed only on the default `AcceptLine` binding; `Invoke-Expression` reads the script under the default `Restricted` policy without touching `$PROFILE` or `AutoRun`.
- **v0.4.2 interface details and capture consistency**: the far-left title-bar button toggles the sidebar (`Ctrl+Shift+B` unchanged) and the sidebar no longer keeps a duplicate collapse row; title-bar tab labels share the focused pane's live cwd with the sidebar; all 14 real captures get redesigned example sessions; the custom `PopupMenu` opens without preselecting any row until hover or `↑`/`↓`.
- **v0.4.1 interface noise reduction**: the title bar drops the brand wordmark and visible action labels for an icon-only action group (New Tab is a plain `+` / `▾` pair); the workspace sidebar narrows to 208px with single-line tab / pane / SSH host rows, full paths and targets moved into tooltips, and single-group lists omit their group heading; 14 real captures are refreshed.
- **v0.4.0 status bar quick menus & explicit shell integration**: click the right side of the status bar to change font size, theme, material (Solid / Mica / Mica Alt) and the 0–100% terminal overlay without opening Settings; PowerShell prompt integration is off by default, only affects local PowerShell sessions spawned by Nori when explicitly enabled, never edits startup files, and can be turned off again at any time (see [CHANGELOG.en.md](CHANGELOG.en.md) and ADR-045).
- **v0.3.1 font zoom & grid refit**: `Ctrl+=` increases the font size (`Ctrl+-` decreases, `Ctrl+0` resets); font changes immediately refit the terminal grid and sync the PTY size, so even the 8px floor fills the pane bottom.
- **Reliable signed self-update with custom mirrors**: update requests explicitly attach the native OS TLS backend (Windows SChannel), fixing "no TLS backend is configured" failures. The About page accepts a custom GitHub mirror (`https://` prefix such as `https://ghproxy.net/`, a template containing `{url}`, or a full `latest.json` URL); manifests and assets are tried in order official → custom mirror → official Pages mirror, invalid addresses are rejected on save, and every source still has to pass Ed25519 manifest signature and SHA-256 verification.
- **Explorer integration**: "在此处打开 Nori" on directory and background right-click menus. Inno installs and Standard mode write per-user `HKCU\Software\Classes\...` keys (zero admin; toggleable in Settings for portable builds), while the MSIX package provides the Windows 11 modern folder context menu through its package manifest (`NoriContextMenu.dll`) without touching the registry — the HKCU toggle and command-palette entry are disabled automatically in MSIX.

## Download & Install (Windows x64)

Get the latest packages (currently v0.4.4) from [GitHub Releases](https://github.com/tiramission/nori/releases/latest):

| Package | Release asset | Stable alias | Recommended for |
| --- | --- | --- | --- |
| **Inno Setup installer** | `Nori-0.4.4-setup.exe` | `Nori-setup.exe` | Daily use: per-user install to `%LOCALAPPDATA%\Programs\Nori`, Start Menu entry, Explorer right-click menu, silent upgrades. |
| **Portable `.zip`** | `Nori-0.4.4-windows-x86_64.zip` | `Nori-portable.zip` | USB drive / zero-footprint: unzip anywhere and run `Nori.exe`. Config/logs stay in `data\` next to the exe. |
| **MSIX package** | `Nori-0.4.4-windows-x86_64.msix` (+ `Nori.cer`) | `Nori.msix` | Sideloading with package identity and versioned updates. |

### Code signing disclosure (read before installing)

Nori is an open-source community release and **has not purchased a commercial EV/OV Authenticode certificate**.

- **`.exe` installer (SmartScreen)**: Windows SmartScreen may show a blue "Windows protected your PC" prompt. Verify the SHA256 against `SHA256SUMS.txt`, then click **More info → Run anyway**.
- **`.msix` (self-signed certificate)**: Windows only installs MSIX packages signed by a certificate trusted on the machine. The public certificate `Nori.cer` is attached to every release. Review it, then explicitly trust it for your current user (no admin required for `CurrentUser\TrustedPeople` on Windows 10/11, subject to local policy):

  ```powershell
  # Verify hash first (compare with SHA256SUMS.txt from the release page)
  Get-FileHash .\Nori.cer, .\Nori-0.4.4-windows-x86_64.msix -Algorithm SHA256

  # Explicit user action — trust the public cert for sideloading
  Import-Certificate -FilePath .\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople

  # Install the package (do not extract or overwrite its files manually)
  Add-AppxPackage -Path .\Nori-0.4.4-windows-x86_64.msix
  ```

> **Upgrading from a `0.1.0` MSIX install?** `0.1.1` unifies the package identity to `io.github.tiramission.nori` (`0.1.0` used `io.github.tiramission.mytermnsh`). If you installed the `0.1.0` MSIX, remove it once with `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage` before installing `0.2.0`. Your `%APPDATA%\Nori` settings are not deleted. Portable `.zip` and Inno `setup.exe` upgrades are unaffected.

  Nori itself **never** imports certificates into your trust store. To remove the trust later: `Get-ChildItem Cert:\CurrentUser\TrustedPeople | Where-Object Subject -eq 'CN=Nori' | Remove-Item`.

### Portable mode vs. standard mode

Nori resolves paths in Rust at startup by checking for an empty `portable.flag` file next to `Nori.exe`:

| Mode | Trigger | Config & session state | Logs |
| --- | --- | --- | --- |
| **Portable** | `portable.flag` exists next to `Nori.exe` (already included in the portable zip) | `<exe-dir>\data\` | `<exe-dir>\data\logs\` — **nothing is written to `%APPDATA%`** |
| **Standard** | Installed by Inno Setup (no `portable.flag`) | `%APPDATA%\Nori\` | `%LOCALAPPDATA%\Nori\logs\` |
| **MSIX packaged** | Running with package identity (`GetCurrentPackageFamilyName`; `portable.flag` still wins) | `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Roaming\Nori\` (where Windows virtualizes `%APPDATA%\Nori`) | `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Local\Nori\{logs,cache}\` |

> Since `0.1.8` the MSIX build resolves those physical `LocalCache` paths explicitly: Settings shows the real path, "Edit config.json" opens the same file in external Notepad, and legacy MSIX data already lives at this physical location so it carries over seamlessly.

Uninstalling the Inno package leaves `%APPDATA%\Nori` intact by default (an interactive uninstall asks if you want to delete it; silent uninstall never touches it). To force portable mode for an unpackaged build, drop an empty `portable.flag` next to `Nori.exe`.

## Self-update

Nori ships a real, signed self-update pipeline implemented in Rust (`updater.rs`) with TSX progress/notification UI:

1. **Check sources**: primary `https://github.com/tiramission/nori/releases/latest/download/latest.json`; automatic fallback to the mirror `https://tiramission.github.io/nori/latest.json` if GitHub is unreachable.
2. **Verification**: `latest.json` must carry a valid detached **Ed25519** signature (`latest.json.sig`) matching the public key embedded in the binary (`keys/release.pub`). Downloads are additionally checked against per-asset **Ed25519 signatures**, **SHA-256** and **byte size**. Any mismatch aborts before touching application files.
3. **Per-channel apply**:
   - **Portable zip**: downloads and verifies in background, then a hidden helper script waits for exit, backs up old files to a temporary directory, swaps in the new build while **preserving `portable.flag` and the entire `data\` directory**, verifies post-swap hashes, rolls back on failure, and restarts `Nori.exe`.
   - **Inno installed**: downloads and verifies `Nori-setup.exe`, exits and runs `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` in-place upgrade, then relaunches.
   - **MSIX**: applies the verified `.msix` in-process through the Windows deployment API (`PackageManager::AddPackageByUriAsync` with `AddPackageOptions` `ForceTargetAppShutdown`/`ForceAppShutdown`), registering `RegisterApplicationRestart` beforehand so the app relaunches after the forced shutdown; deployment failures are surfaced on the About page instead of hanging on "updating". Never overwrites files inside an MSIX sandbox directly, and no longer relies on a package-identity child `Add-AppxPackage` process.
4. **Non-intrusive UX**: on startup Nori silently checks once in the background (configurable in Settings) and only surfaces a small banner when a newer version is available.

## Build from source

Prerequisites (all public, no private prebuilt libraries):

- Windows 10 (1809+) / Windows 11 x64
- **NSH CLI 0.12.0** (`nsh` with `windows-linker` component; see `scripts/install-nsh.ps1` for pinned installation into `%LOCALAPPDATA%\nsh` — do not run `nsh upgrade` while targeting `0.12.0`)
- Rust stable MSVC toolchain (1.101+), Visual Studio 2022 Build Tools (MSVC + Windows 10/11 SDK), `libclang`
- Inno Setup 6 (`ISCC.exe`) for `.exe` installers; `makeappx.exe` + `signtool.exe` from the Windows SDK for MSIX
- Node.js 22 for manifest signing scripts and the documentation site

```powershell
# Clone to a SHORT path (NSH Rust build scripts emit -L paths; deep paths exceed cmdline limits)
git clone https://github.com/tiramission/nori.git C:\dev\nori
Set-Location C:\dev\nori

# Type check TSX + generated native module bindings (0 errors, 0 warnings)
nsh check

# Rust unit tests, clippy, formatting
cargo test --manifest-path ext/nori-native/Cargo.toml
cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/nori-native/Cargo.toml --all -- --check

# Headless TSX integration suite (18 scenarios: PTY/pipe sessions, horizontal/vertical split dragging, VT, IME bridge, paste guard, close confirmation, menus and arrow keys, cross-row terminal drag selection, window backdrop material, mirror persistence, command palette, throughput, layout, font picker and icons, font zoom and grid refit)
$env:NSH_RUSTC_CACHE = "0"
nsh test App.test.tsx --headless --reporter default

# Build Win32 native runner
nsh build
```

### Build all three distribution packages

```powershell
# 1. Generate a local self-signed code-signing cert + Ed25519 release key pair (never committed to git)
.\scripts\new-dev-cert.ps1 -OutDir $env:USERPROFILE\.nsh-keys\msix
# Store Ed25519 secret outside the repo (see scripts/make-manifest.mjs); public key lives in keys/release.pub.

# 2. Build Inno setup.exe + portable zip + signed MSIX in one reproducible script
.\scripts\build-windows.ps1 `
  -Version 0.4.4 -Build 1 `
  -OutDir C:\dev\nori\dist\windows `
  -PfxPath $env:USERPROFILE\.nsh-keys\msix\nori-dev.pfx `
  -CerPath $env:USERPROFILE\.nsh-keys\msix\nori.cer `
  -MsixPassword (Get-Content $env:USERPROFILE\.nsh-keys\msix\cert-password.txt -Raw).Trim()
```

### Run local end-to-end self-update tests

```powershell
# Spins up a 127.0.0.1 HTTP server with 0.1.11 + locally built 0.4.4 packages (-Version010 0.1.11 -Version011 0.4.4) and runs 5 scenarios
# (positive swap preserving data/, tampered zip SHA256 reject, forged Ed25519 sig reject,
#  simulated swap failure rollback, primary-404 mirror fallback).
pwsh -NoProfile -File .\scripts\test-update-e2e.ps1 -WorkDir C:\dev\nori-update-e2e -Version010 0.1.11 -Version011 0.4.4
```

## Repository layout

```text
App.tsx                       Entry mount + top-level layout (title bar / tabs / status bar / empty & error states)
App.test.tsx                  20 end-to-end headless integration tests
NativeShot.test.tsx           Offscreen real Win32 Direct2D screenshot & TUI verification suite
src/
  ui.tsx                      Design-system primitives (buttons, icon buttons, badges, keycaps, switch, contrast helpers)
  store.ts                    signal-based state, keybindings, commands, config persistence, toast tones
  Sidebar.tsx                 Workspace sidebar (tab/split navigation, SSH remote host list and quick actions)
  types.ts                    Types, formatting and encoding/argument helpers
  PaneView.tsx                Terminal pane, keyboard/mouse/IME handlers, exited placeholder card
  SplitTreeView.tsx           Binary split layout + draggable dividers
  Overlays.tsx                Command palette, search bar, paste guard, dialogs, welcome card, toast
  SettingsView.tsx            Settings center UI
  AboutView.tsx               About, licenses, update controls, diagnostics copy
  testBridge.ts               In-process test bridge (host channel + scoped loopback file bridge)
ext/nori-native/              Rust nshm extension (crate nori-native)
  src/pty.rs                  ConPTY + fallback pipe bootstrap, process tree & exit codes
  src/vt.rs, grid.rs          VT/OSC parser, cell grid, scrollback, wide chars, selection
  src/encoding.rs             UTF-8 / GBK (CP936) incremental decoding
  src/engine.rs               Session threads, frame-batched dirty snapshots, search, input, paste preview
  src/surface.rs              Native Direct2D / DirectWrite grid painting component
  src/palette.rs              Built-in themes, dynamic themes/ registry, diagnostics and WCAG AA contrast tests
  src/ssh.rs                  System OpenSSH lookup, host sanitizing, argument building, ~/.ssh/config import and quick-connect parsing
  src/config.rs, paths.rs     Config validation/atomic persistence, portable.flag and MSIX LocalCache physical path resolution
  src/updater.rs              Manifest verification, SHA256, downloader, swap/rollback & Inno/in-process MSIX deployment flows
scripts/                      Packaging, cert/key/manifest signing, CI NSH installer, link checker, E2E tests
.github/workflows/            ci.yml, release.yml, pages.yml, release-cache.yml
website/                      VitePress Chinese-first bilingual site (Chinese at /, English at /en/, base /nori/)
docs/                         ARCHITECTURE.md, DECISIONS.md (ADRs), screenshots/, local verification notes
```

## Documentation index

- [STATUS.md](STATUS.md) — current milestone and acceptance evidence (Chinese primary; English: [STATUS.en.md](STATUS.en.md))
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture and modules (English: [docs/ARCHITECTURE.en.md](docs/ARCHITECTURE.en.md))
- [docs/DECISIONS.md](docs/DECISIONS.md) — ADR-001 to ADR-049 (English: [docs/DECISIONS.en.md](docs/DECISIONS.en.md))
- [CHANGELOG.md](CHANGELOG.md) — release history (English: [CHANGELOG.en.md](CHANGELOG.en.md))
- [CONTRIBUTING.md](CONTRIBUTING.md) — contribution guide (English: [CONTRIBUTING.en.md](CONTRIBUTING.en.md))
- [SECURITY.md](SECURITY.md) — security policy (English: [SECURITY.en.md](SECURITY.en.md))

## CI & Release

- **CI** (`.github/workflows/ci.yml`): PRs (only those targeting `main`, non-draft; new pushes cancel superseded runs) and pushes to `main` first run a lightweight `changes` job that classifies changed paths. Documentation/website-only changes (`*.md`, `docs/`, `website/`, issue/PR templates, etc.) skip Windows builds and only run the Ubuntu `docs` job (VitePress build + link check); code or workflow changes run `windows-rust` (`cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`, strict real-ConPTY tests with `NORI_REQUIRE_REAL_CONPTY=1`) and `windows-nsh` (installs pinned NSH 0.12.0 + `windows-linker` from official release archives with SHA-256 verification — never `install.ps1` or `nsh upgrade` — runs `nsh check` with 0 errors / 0 warnings, `nsh build`, and `nsh test App.test.tsx` on real ConPTY) in parallel. Each Windows job copies the tree to short path `C:\mt` before restoring layered caches keyed by a version-normalized dependency hash (`actions/cache` v6 on the Node 24 runtime); PRs only restore caches and never save them, so caches are written only by code runs on `main`, while `workflow_dispatch` forces all jobs. `release-cache.yml` separately warms the release runner cache on `main` pushes touching dependency/packaging/release workflow files or manual dispatch, removing the skipped job from PRs while tag-triggered Release runs still restore the `main` caches with identical keys. No Chinese package mirrors are used in GitHub Actions.
- **Release** (`.github/workflows/release.yml`, tag `v*` or manual dispatch with a tag and optional `dry_run`): restores the NSH and release-runner caches from `main`, validates version parity across tag, `nsh.json` and `Cargo.toml`, builds Inno setup, portable zip (with `portable.flag`) and signed MSIX (plus `Nori.cer`), signs `latest.json` with the release Ed25519 key from GitHub Actions Secrets, writes `SHA256SUMS.txt` and Chinese-first release notes generated from `CHANGELOG.md` (with a collapsed English summary), publishes a non-draft release, and triggers Pages redeployment.

## Honest limitations in v0.4.4

- **SSH Phase 1 depends on the system OpenSSH client**: Nori neither embeds an SSH stack nor bundles `ssh.exe`; enable "OpenSSH Client" in Windows Settings → Apps → Optional features (included since Windows 10 1809). Authentication, host-key checks, 2FA and ProxyJump are handled by OpenSSH and `~/.ssh/config`; Nori stores only host records and launch arguments. SFTP browsing, port-forwarding UI, built-in key generation and a dedicated SSH status bar are not part of Phase 1. On the local pipe-fallback host (`condrv` unavailable) `ssh.exe` does not allocate a pseudo-terminal; real ConPTY hosts are unaffected.
- **Custom theme scope**: only top-level `*.json` files in `themes/` next to config are watched (not recursive), polled every 1.8s, so saved edits apply within roughly 2 seconds; the theme format covers Nori palette fields, not layouts, fonts or icons.
- **Code signing**: no commercial EV/OV certificate; expect SmartScreen prompts on `.exe` and manual `TrustedPeople` trust for self-signed `.msix`.
- **MSIX modern menu platform and acceptance limits**: the modern folder context menu is provided only by the MSIX channel on Windows 11; on Windows 10 use the Inno installer's HKCU menu. The MSIX channel offers no registry toggle to disable the modern menu. Local `Add-AppxPackage` installation could not run on the development machine due to self-signed certificate trust/developer-mode restrictions, so the menu's display and click must be confirmed on a real Windows 11 machine with the trusted signed v0.4.4 MSIX from the Release.
- **MSIX self-update and config path**: `0.1.8` switches MSIX self-update to the in-process Windows deployment API and resolves config paths to explicit `LocalCache` physical locations; `0.1.11` fixes `0.1.9` encoding the `\\?\` verbatim path returned by `fs::canonicalize` as an invalid `file://%3F/...` URI during self-update (`MSIX 更新包地址无效 ... HRESULT 0x80070057`). Because the defect lives inside the `0.1.9` updater itself, **MSIX 0.1.9 users must manually install `0.2.0` once (setup or MSIX)**; in-app self-update works normally afterwards. Deployment waiting keeps 150 ms bounded polling with localized timeout errors; if the system does not bring up the updated package automatically, the updater explicitly relaunches it. The former MSIX Update E2E workflow and script were removed in v0.2.3 and no longer run on releases.
- **Window backdrop material**: NSH 0.12.0 exposes no numeric whole-window alpha / layered-window dimming API, but it does provide `transparent` composition windows, window-level `backdrop` system materials (Mica / Mica Alt, Windows 11 build 22621+) and view-level `windows.backdrop.material: "blur"` (HostBackdropBrush, Windows 11 build 22000+). Settings → Appearance & Fonts offers Solid / Mica / Mica Alt, persisted as `windowBackdrop`: Mica tints the desktop wallpaper lightly, Mica Alt (WinUI's tabbed-layer variant) layers a stronger tint; the main and secondary normal windows use window-level Mica / Mica Alt across the whole window, while Quake is a borderless `panel` with `frame: "none"` where window-level DWM Mica does not apply — it is always created with `transparent: true` (v0.2.7) so its composition surface exists from creation, and when a material is active its root view switches to view-level system backdrop blur so the terminal body reveals real blur, with the Quake pane header staying opaque so lower-window controls cannot show through. While a material is active the terminal body layers a 50% theme background overlay by default (`materialOverlayOpacity`, clamped 0–1; 0% pure material, 100% equal to the solid terminal background; Settings → Appearance & Fonts offers 0% / 25% / 50% / 75% / 100% presets), affecting only the terminal body while cards, menus and dialogs stay solid for readability. Material changes use a two-phase transition (attach the native backdrop before making surfaces translucent; repaint opaque surfaces before removing the backdrop) so switching never flashes. `windowOpacity` remains only as a legacy compatibility field. Older Windows builds fall back to solid and disable the material choices. The full-color PNG tray icon and real desktop backdrop blur in Quake (v0.2.6) remain manual Windows 11 visual checks.
- **ConPTY vs pipe fallback**: on systems where `CreatePseudoConsole` fails (for example `0x80070006` from a restricted/sandboxed console subsystem), Nori automatically falls back to redirected pipes with a PowerShell bootstrap loop. In pipe fallback, Win32 console-coupled third-party TUI programs that require an attached Win32 console may behave differently than under real ConPTY; ANSI alternate-screen applications (`1049h`/`1049l`) work. On healthy Windows hosts and GitHub `windows-latest`, real ConPTY is used and verified by `NORI_REQUIRE_REAL_CONPTY=1`.

## Privacy

Nori has **zero telemetry**, no analytics SDKs and no crash-report upload. The only network requests Nori makes are update checks and update downloads to GitHub Releases (or the official Pages mirror). Terminal history stays in process memory and your local scrollback export files unless you explicitly enable session restore (which saves tab layouts and working directories, not scrollback text).

## License & acknowledgements

MIT License — see [LICENSE](LICENSE).

- Built on [Native Shell (NSH)](https://nsh.dev) by Longbridge (`nsh`, `nsh-core` 0.12.0) — TSX reactive UI runtime, native Win32 host and Direct2D rendering pipeline.
- ConPTY on Windows (`kernel32!CreatePseudoConsole`), Direct2D/DirectWrite, and Rust ecosystem crates (`serde`, `serde_json`, `ed25519-dalek`, `sha2`, `zip`, `unicode-width`, `encoding_rs`, `ureq`, `windows-sys` — see `ext/nori-native/Cargo.toml` and the in-app About → Open-source licenses list).