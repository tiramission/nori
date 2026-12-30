# Nori — Product & Engineering Decision Log

Every major product, naming, visual and technical trade-off is made autonomously (unattended mandate) and recorded here.

## ADR-001 — Brand name: **Nori**
- **Decision**: Product name **Nori** (`Nori.exe`), bundle/package id `io.github.tiramission.mytermnsh`, executable repository `tiramission/myterm-nsh`.
- **Rationale**: 4 letters, memorable in both English and Chinese contexts (海苔 / 极光之美谐音联想), clean ASCII identifier, pairs naturally with the aurora visual motif and "northern light" speed associations. Name chosen *before* implementation and applied consistently across window title, `nsh.json`, installer AppId, MSIX manifest, updater user-agent and docs.

## ADR-002 — Brand identity & visual language
- **Logo**: Deep slate rounded-square (`#0B1020` → `#131D33`), aurora light-curtain arc (`#38BDF8` → `#2DD4BF` → `#818CF8`), geometric shell prompt `>_` (`›` chevron + pill cursor). Vector source in `assets/icon.svg`.
- **Surfaces**: Solid, crisp, Windows 11 Fluent-aligned solid surfaces — no stacked translucent glass. Dark default theme uses slate `#0B1020`/`#111827`/`#1E293B` with `#38BDF8` accent; light theme uses `#F8FAFC`/`#FFFFFF`/`#E2E8F0` with `#0284C7` accent. 8 curated color schemes bundled from a single source of truth `themes/palettes.json` (embedded by Rust for the 16 ANSI colors and code-generated into TS for UI chrome tokens).
- **Typography**: Terminal defaults to detected monospace stack (`Cascadia Mono` → `JetBrains Mono` → `Consolas`) plus `Microsoft YaHei` for CJK and `Segoe UI Emoji` for emoji. UI uses system UI stack (`Segoe UI Variable` / `Segoe UI` / `Microsoft YaHei UI`).

## ADR-003 — TSX shell + Rust core, native Direct2D Canvas rendering
- **Decision**: All workbench chrome (tab strip, split panes, command palette, scrollback search bar, settings view, about/update modal, context menus, exit overlay, error boundary) is written in TSX using NSH signals (`signal`/`computed`/`effect`/`mount`). All terminal state and drawing runs in Rust (`nori-native`).
- **Why not DOM `<View>` grid per cell**: Thousands of cells per pane would cross the JS bridge and instantiate thousands of nodes. Instead, a single Rust `#[component] TerminalSurface` renders the grid directly via NSH `canvas(painter)` which records a **Direct2D command list** drawn with `IDWriteTextLayout` + `IDWriteFontFallback` (CJK and color emoji fallback included). Rust reads ConPTY on background threads, parses VT, updates the grid, and bumps a generation counter; a 16 ms owner-scoped timer inside Rust triggers canvas repaint only when the frame changed or cursor blink toggled.
- **Input & IME**: A 2px-wide focusable proxy `<View>` positioned at the cursor's pixel coordinates receives `onKeyDown` (via `captureKeys` list so IME `VK_PROCESSKEY` and non-captured text stay distinct), `onTextInput` and `onCompositionChange`. Positioning this proxy at `(col*cellWidth, row*lineHeight)` causes Windows' native `ImmGetCompositionWindow` / candidate list placement to track the cursor. Inline composition text is also drawn directly on the canvas.

## ADR-004 — Portable & standard data paths without touching NSH internal storage
- **Decision**: `portable.flag` next to `Nori.exe` selects **Portable Mode**: all config, session state and logs live under `<exe_dir>\data\` (`data\config.json`, `data\session.json`, `data\logs\`). Without `portable.flag`, **Standard Mode** uses `%APPDATA%\Nori` for config/session and `%LOCALAPPDATA%\Nori\logs` for logs.
- **Logger isolation**: NSH's default logger writes to `%APPDATA%\<app_id>\logs\app.log` unless the app installs its own logger first. `ext/nori-native` registers a pre-`main` CRT initializer (`.CRT$XCU` function pointer section) that calls `nsh_engine::logging::install` with `LogOptions { directory: Some(resolved_logs_dir), .. }`. Since NSH's logger is a `OnceLock`, ours wins and NSH itself never creates an `%APPDATA%` folder in portable mode. TSX never calls NSH `Storage` (`storage` / `storage.json`); all persistence goes through Rust `std::fs` using resolved `AppPaths`.

## ADR-005 — Encoding: decode to UTF-8 before VT parsing
- **Rationale**: Legacy Windows tools (`cmd.exe` running `ipconfig` or `ping`) emit CP936/GBK bytes whose trail bytes (`0x40`–`0x7E`, including `[`) would be misread as ANSI CSI sequences if fed raw into a VT parser.
- **Decision**: Reader thread decodes raw PTY bytes through a streaming profile encoding (`utf8`, `gbk`, or `auto` which tries streaming UTF-8 and falls back to GBK on invalid sequences) into clean UTF-8 bytes, then feeds the VT state machine. Input typed into the terminal is encoded back to UTF-8 or GBK according to profile setting.

## ADR-006 — Split tree state machine in Rust
- **Decision**: Binary split tree operations (split leaf horizontally/vertically with ratio, close node and collapse parent into sibling, clamp ratio `[0.15, 0.85]`, directional neighbor focus lookup, serialize/restore JSON) are implemented as pure Rust functions with unit tests and exposed synchronously on `Term` (`splitTreeJson`, `closeSplitJson`, `setSplitRatioJson`, `splitNeighborJson`). TSX holds the serialized tree in a `signal` and renders it. This keeps tree invariants testable in pure Rust and identical across tabs.

## ADR-007 — Self-update: self-hosted Ed25519 + SHA256 protocol and per-channel strategies
- **Why not rely solely on NSH built-in updater**: NSH 0.12.0's built-in updater replaces only `exe` + `app.json` from a zip and does not preserve `portable.flag`/`data/`, nor handle Inno `/VERYSILENT` or MSIX package updates. Prompt explicitly permits self-implementing on/around the official protocol.
- **Format**: `latest.json` contains `version`, `notes`, `channel`, `publishedAt` and `assets` (`portable`, `inno`, `msix` entries with `url`, `sha256`, `size`). `latest.json.sig` is a standard base64 **Ed25519** signature over the exact raw bytes of `latest.json` (generated by `nsh keygen` keypair, signed in CI via Node `crypto` PKCS#8 Ed25519, verified in Rust via `ed25519-dalek` v2).
- **Sources**: Primary `https://github.com/tiramission/myterm-nsh/releases/latest/download/latest.json` (+ `.sig`), fallback mirror `https://tiramission.github.io/myterm-nsh/latest.json` (+ `.sig`). Local override env `NORI_UPDATE_MANIFEST_URL` is accepted **only** for `https://` or `http://127.0.0.1` / `http://localhost` (loopback testing) to prevent HTTP downgrade attacks.
- **Channels**:
  - **Portable zip**: Download → SHA256 check → extract to temp staging dir → strip any `data/` or `portable.flag` inside zip → spawn hidden (`CREATE_NO_WINDOW`) PowerShell helper script that waits for old PID to exit, backs up existing files to temp backup dir, moves staged files in, explicitly preserves `portable.flag` and `data/`, launches new exe; on failure restores backup and launches old exe.
  - **Inno installer**: Download `setup.exe` → SHA256 verify → launch `setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART` (`CREATE_NO_WINDOW` not needed for installer GUI itself, flags suppress all UI) after app exit; helper script waits for installer exit code and relaunches app.
  - **MSIX**: Detect MSIX packaging via `GetCurrentPackageFullName()` (error `APPMODEL_ERROR_NO_PACKAGE` = unpackaged). Never overwrite exe inside MSIX sandbox. Download `.msix` and offer install via Windows package manager (`Add-AppxPackage` script in `CREATE_NO_WINDOW` powershell after user confirmation). Logic and command construction unit-tested.

## ADR-008 — Distribution naming & website download links
- **Decision**: Release assets carry versioned canonical names:
  - `Nori-<ver>-setup.exe`
  - `Nori-<ver>-windows-x86_64.zip` (contains `Nori.exe`, `nsh/`, and empty `portable.flag` at zip root)
  - `Nori-<ver>-windows-x86_64.msix`
  - `Nori.cer` (public certificate for MSIX sideload trust), `latest.json`, `latest.json.sig`, `SHA256SUMS.txt`
  - Fixed-name convenience aliases `Nori-setup.exe`, `Nori-portable.zip`, `Nori.msix` are uploaded alongside versioned files so `releases/latest/download/<name>` links never break across versions. `latest.json` uses full versioned `releases/download/v<ver>/...` URLs. Website download buttons point to `releases/latest/download/` alias URLs (verified live) and also read version from `latest.json` for labels.

## ADR-009 — Code signing honesty & privacy
- **Decision**: No commercial EV/OV code-signing certificate is purchased. MSIX packages are signed with a self-signed code-signing certificate (`CN=Nori`), `.cer` attached to each release. Website and release notes explicitly explain SmartScreen "More info → Run anyway" for installer/portable and `Import-Certificate -FilePath .\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople` for MSIX. Automated scripts **never** import certificates into the user's machine trust store. **Zero telemetry** is collected; the only outbound network requests are update checks/downloads to GitHub (and mirror Pages host), and only when enabled or manually triggered.