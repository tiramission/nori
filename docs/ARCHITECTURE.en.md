# Nori — Architecture (English)

> Secondary English edition. The primary Chinese document is [ARCHITECTURE.md](ARCHITECTURE.md).

## Overview
Nori is a native Windows terminal emulator built on **NSH 0.12.0 (Native backend)**:
- **Shell UI (TypeScript / TSX)**: `App.tsx` and `src/*.tsx` run in NSH's QuickJS runtime on the Win32 native host. No React, no DOM — NSH `signal` / `computed` / `effect` reactive graph and native Win32 controls (custom-drawn `<View>`, `<Text>`, `<Scroll>`, native `<Input>`/`<Button>` from `nsh/base`, native `Menu.popup` from `nsh/desktop`).
- **Core engine (Rust `nshm` extension)**: `ext/nori-native` compiles into the Windows runner and links directly with the Win32 app host. Responsible for ConPTY, VT parsing, screen grid, scrollback, encoding, key/mouse encoding, Direct2D terminal canvas rendering, configuration & path resolution, process-tree monitoring, Explorer context-menu registration and signed self-update.

## Module map
```text
App.tsx                        Entry mount + top-level layout (title bar, tabs, toolbar, status bar, empty/error states)
src/
  ui.tsx                       Design-system primitives: Btn / IconBtn / ToolButton / Badge / Kbd / ToggleSwitch
                               plus withAlpha, luminance, contrastRatio, contrastText, monoFont
  store.ts                     Global signals: tabs, active tab/pane, config, theme, overlays, session metadata,
                               commands, toast (semantic tone), settings tab and update state
  types.ts                     Types, shortcut display, encoding/args helpers, shortCwd
  PaneView.tsx                 TerminalSurface host: keyboard/mouse/IME proxy, pane header, exited placeholder card
  SplitTreeView.tsx            Recursive binary split renderer and draggable dividers
  Overlays.tsx                 Command palette, scrollback search bar, paste guard banner, close dialog, welcome card, toast
  SettingsView.tsx             Settings center: appearance & fonts (theme cards, typography, cursor), profiles
                               (segmented encoding control), terminal behavior, shortcuts JSON, system & updates
  AboutView.tsx                About page: hero version info, update state machine, transport diagnostics copy, licenses
  testBridge.ts                Test bridge (host channel + scoped loopback file bridge, test-only)
ext/nori-native/src/
  lib.rs                       native_module registration, .CRT$XCU early logger/path setup
  paths.rs                     AppPaths (portable vs standard), pure resolution logic
  config.rs                    AppConfig / Profile, defaults, corrupt-config recovery, atomic JSON save, sanitize
  palette.rs                   Built-in palettes + WCAG AA contrast unit tests
  grid.rs                      Cell, Row, Grid (primary/alt, scrollback ring, cursor, SGR, wide chars, reflow, selection, search, OSC 133 prompt marks, OSC 8 link table, DEC 2026 synchronized output)
  vt.rs                        Streaming VT/ANSI state machine (Ground/ESC/CSI/OSC/DCS...), OSC 0/2/7/9;9/52/8/133
  boxdraw.rs                   Vector rectangle geometry for U+2500–U+259F box/block elements
  links.rs                     Safe external URL validation (http/https/mailto only)
  encoding.rs                  UTF-8 streaming, GBK (CP936), Auto sliding-window scoring, input encoding
  keys.rs                      Keyboard & mouse escape sequence encoding (xterm modifiers, SGR mouse, DEC 1004 focus reports)
  pty.rs                       Windows ConPTY spawn/read/write/resize, fallback pipes, process tree snapshot & termination, profile detection
  engine.rs                    Session registry, reader threads, frame-batched dirty snapshots, search/selection/paste queue, paste preview formatting
  term.rs                      Term native module API (session creation, write, metadata, buffer export, etc.)
  split_tree.rs                Pure binary split tree operations + neighbor focus navigation
  surface.rs                   #[component] TerminalSurface: Direct2D canvas renderer + 16ms generation timer
  updater.rs                   Ed25519/SHA256 manifest + per-asset verification, download, per-channel apply (portable/Inno/MSIX)
  sys.rs                       HKCU Explorer context menu toggle, diagnostics, app version from app.json
```

## Concurrency & backpressure model
1. Each PTY session owns a reader thread blocked on `ReadFile` of the ConPTY output pipe.
2. Each `ReadFile` batch (up to 64 KiB) is decoded via the profile's streaming decoder and passed through the VT parser into the `Grid` under a short `Mutex` lock. High-volume output is coalesced naturally: the UI never queues per-byte messages.
3. The grid stores a bounded scrollback (`VecDeque<Row>` capped at `scrollbackLines`, default 10,000), keeping memory bounded under 100,000+ line floods; reloading config applies the new limit to running sessions.
4. A monotonic `generation: AtomicU64` increments on any visual change. `TerminalSurface` runs a 16 ms interval (owner-scoped to the component lifetime) that repaints only when `generation` or cursor blink phase changes.
5. User keystrokes travel through a tiny proxy `<View>` → `Term.writeKey(...)` or `Term.writeText(...)` → immediate `WriteFile` on the PTY input pipe (serialized under a write mutex). Escape-sequence encoding for special keys happens in Rust (`keys.rs`).
6. TSX polls session metadata (`Term.getMetaJson(sessionId)`) on a 250 ms interval for **visible tabs only** to update tab labels and status bar.

## Rendering pipeline
- `TerminalSurface` mounts `canvas(painter)` filling its parent. `.on_layout` computes integer `cols` and `rows` from measured cell size and calls `ResizePseudoConsole` only when dimensions change.
- Each frame draws: solid terminal background; per-row background spans; search match and selection highlights; text runs grouped by (foreground, bold, italic) with DirectWrite font fallback for CJK/emoji (wide characters occupy 2 cells); underline/strikethrough, cursor (block/bar/underline, hollow when unfocused), underlined IME composition string and visual bell flash.

## Visual & interaction design system (v0.1.4)
- **Primitives**: `src/ui.tsx` centralizes buttons (primary / secondary / ghost / danger / dangerGhost), icon buttons, title-bar text buttons, badges, keycaps and switches, with hover/active/focusVisible states and `accessibilityLabel`.
- **Contrast guard**: UI colors of all eight themes in `themes/palettes.json` are enforced by the Rust test `every_palette_ui_meets_wcag_aa_text_contrast` (muted text ≥ 4.5:1, body text ≥ 7:1); `contrastText()` picks a readable foreground for accent/danger buttons automatically.
- **Keyboard reachability**: tab selection and tab close are sibling buttons (no nested buttons); tabs, theme cards, encoding segmented control and settings tabs use native `<Button role="tab|radio|option|switch">`; the command palette resets selection on open and scrolls with keyboard navigation; the paste guard supports `Esc`; the close dialog supports backdrop click to cancel.
- **Information hierarchy**: Chinese toolbar action names (分屏 / 命令 / 搜索 / 设置 / 关于); 26px status bar at 11px with `~` for the home directory; About parses `transportInfoJson` into Chinese diagnostics with badges; paste preview keeps real line breaks, total line count and target shell.

## v0.1.5 interaction and update reliability hardening
- **Custom-drawn overlay menus (`src/menu.ts` + `src/PopupMenu.tsx`)**: the title-bar Shell dropdown, tab context menu and terminal pane context menu share one `PopupMenuState` (`profile` / `tab` / `terminal`) and `PopupMenuHost` renderer mounted at the top of `MainShell`, clamped to window bounds, with `role="menu"`/`role="menuitem"`, backdrop click/right-click dismissal, ↑/↓ wrap navigation, Enter activation and Esc close; Copy is disabled based on `Term.hasSelection`, danger actions are tinted; resizing the window closes the overlay.
- **Title-bar window buttons**: minimize / maximize (restore) / close are vector-drawn buttons with focus rings; Close turns danger-tinted on hover with contrast text; `onModeChange` keeps maximize/restore in sync. Window closing goes through `store.requestWindowClose()`: with no foreground child process it releases sessions and calls `w.close()`; with any `running && hasChild` session it opens the window-level close confirmation, and confirming routes through `acceptCloseConfirm()` → `closeWindowCleanly()` while Esc cancels; tests intercept `w.close()` via `installTestWindowCloseHook()`.
- **Terminal padding and coordinate mapping (`src/PaneView.tsx`)**: `term-input` uses 12/4/10/8 px left/right/top/bottom padding; `fitGrid` computes `cols`/`rows` from the usable area after padding and scrollbar, and `posToCell`, `updateImePosition` and the IME preview apply the same offsets so selection, mouse reports and IME anchoring stay aligned with Direct2D text.
- **Update HTTPS and mirrors (`updater.rs`, `config.rs`, `engine.rs`, `src/AboutView.tsx`)**: `http_agent()` explicitly attaches a `ureq::native_tls::TlsConnector` (Windows SChannel), fixing "no TLS backend is configured" caused by `ureq 2.x`'s `native-tls` feature only shipping the adapter. `AppConfig.update_mirror_url` (`updateMirrorUrl`) accepts an `https://` prefix (trailing `/` added), a template containing `{url}` (percent-encoded original URL), or a full `latest.json` manifest URL; `validate_update_mirror_setting` rejects invalid values on save with a Chinese message. Manifest candidates are `[primary, custom mirror, official Pages]` deduplicated; asset candidates are `[manifest URL, mirror-rewritten URL]`, each verified for SHA-256/size with failed temporary files removed; Ed25519 manifest signature and asset hash verification semantics are unchanged. About adds mirror input, save and clear/restore buttons with explanatory copy; saved values persist and take effect on the next update check.

## v0.1.6 icon system, split dragging, installed-font picker and feedback polish

- **Vector icon layer (`src/Icon.tsx` + `assets/icons/lucide/`)**: 78 official Lucide SVGs statically imported and rendered via `<Image>` with `tintColor` and `style.pointerEvents: "none"` (no text nodes; button `accessibilityLabel` carries semantics). `profileVisual` and `commandIcon` centralize mappings; all popup menus use a 26px icon column with no first-letter tiles, and window buttons use `minus`/`square`/`copy`/`x`.
- **Native split handles (`src/SplitTreeView.tsx`)**: replaces percentage-sized children inside `renderHandle` (which collapsed to 0×0) with `ResizablePanelGroup`'s native band configured via `handleAccessibilityLabel`, `handleClass` and `handleThumbClass`. Ratios clamp to 0.15–0.85, `minSize={56}` prevents tiny panes, double-click resets to initial ratio, and PTY sessions are never recreated during drag.
- **DirectWrite fonts and `FontPicker`**: Rust enumerates system font families with monospace metadata (filtering symbol/icon fonts and `@` aliases), exposed as `Term.installedFontsJson()`. `FontPicker` defaults to monospace filtering, searches all installed fonts when a query is non-empty, and appends a deduplicated Latin/CJK fallback stack on selection.
- **Tooltips and toast hit-testing**: `tip()` supplies `nsh/base` `<Tooltip>` elements; `ToastBanner` uses `style.pointerEvents: "none"` so status banners never swallow clicks.
- **Website consistency**: pinned download card footers, short nowrap link labels, 3-column download grid above 900px (1 column at ≤900px, no 2+1 orphan), and 7 synced screenshots including `12-font-picker.png` plus `og-image.png`.

## v0.1.8 selection drag state machine, in-process MSIX update and physical config paths

- **Terminal drag selection (`src/PaneView.tsx`)**: the real host emits mouse-type touch events alongside `onMouseMove` and fires `onPressUp` once the drag exceeds press slop. `dragMoved`, `touchDragging`, `pageOrigin`, `touchToLocal()` and `finishSelection()` now make `onPressUp` finalize only a stationary click, while `onMouseUp` / `onTouchEnd` / `onTouchCancel` finalize real releases (with `onMouseMove` finalizing re-entry after an out-of-view release). `testBridge.ts` adds `selection` and `clearSelection` test actions; `App.test.tsx` adds a cross-row drag selection regression (16 tests total).
- **MSIX self-update (`ext/nori-native/src/updater.rs`)**: replaces the hidden PowerShell `Add-AppxPackage` child with in-process `PackageManager::AddPackageByUriAsync` + `AddPackageOptions` (`ForceTargetAppShutdown` / `ForceAppShutdown`), registers `RegisterApplicationRestart(null, 0)` first, waits on the operation and maps `DeploymentResult` failures to the `error` state. `path_to_file_uri()` percent-encodes local and UNC paths into valid `file:///` URIs.
- **MSIX physical paths (`ext/nori-native/src/sys.rs`, `paths.rs`)**: `package_family_name()` reads `GetCurrentPackageFamilyName`; `AppPaths::resolve_with_msix()` resolves config/session, logs and cache under `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori` for non-portable packaged runs, matching where Windows virtualization already stores data so Settings shows the real path and Notepad opens the file. Unpackaged and portable resolution is unchanged. 64 Rust unit tests pass (1 pre-existing ignored).
- **About copy and screenshots**: `applying` says "正在安装更新，应用将自动重启…" and `error` uses the general "更新失败：" prefix; `NativeShot.test.tsx` regenerates 12 real Direct2D screenshots for `0.1.8` and syncs 7 site screenshots plus `og-image.png`.

## v0.1.11 MSIX self-update URI fix for Windows verbatim paths

- **Root cause (`ext/nori-native/src/updater.rs`)**: `apply_msix_package_update()` resolved the update package with `fs::canonicalize()`, which on Windows returns a verbatim extended-length path with a `\\?\` prefix (the MSIX cache lives under the deep `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\...` tree). The old `path_to_file_uri()` only replaced `\` with `/` and then parsed `//host/tail`, treating `?` as a host name and percent-encoding it as `%3F`, producing `file://%3F/C:/...`; Windows `Uri::CreateUri` rejected it with `0x80070057`.
- **Fix**: `path_to_file_uri()` now strips the verbatim prefix before encoding: `\\?\C:\...` (any drive-letter case / mixed slashes) becomes `file:///C:/...`, and `\\?\UNC\server\share\...` (case-insensitive UNC marker) becomes `file://server/share/...`; all other paths keep the existing percent-encoding for spaces, `#` and non-ASCII bytes. Logs and errors from `apply_msix_package_update()` still include the URI and raw HRESULT.
- **Tests**: `msix_file_uri_encodes_local_paths` adds assertions for `\\?\` drive paths, `\\?\UNC\`, lowercase drives and spaces/`#`; new `canonicalized_windows_path_produces_valid_file_uri` runs `fs::canonicalize()` on a real temporary `.msix` file on Windows and asserts the URI starts with `file:///` and contains no `%3F`. Rust unit tests total 67 passing (1 pre-existing ignored); self-update E2E regresses `0.1.9 → 0.1.11`.
- **Upgrade path**: because the defect lives inside the `0.1.9` updater, MSIX 0.1.9 must install 0.1.11 manually once before in-app self-update recovers; Inno installs and portable zips are unaffected.
- **Process exit on main-window close (`nsh.json`, `src/store.ts`)**: NSH's JS app core defaults `quitMode` to `explicit` (see `nsh-core` `core/config.rs`), and the main window's `WindowRef.close()` is an application-level desktop command that the access check rejects unless `"application": true` is granted in `capabilities` (the app log records `the application (...) is not granted`). Without that grant, title-bar close / `WM_CLOSE` → `requestWindowClose()` → `w.close()` only hid the window and never removed the `<Window>` root, so the event loop kept running windowless and repeated open/close accumulated processes. `nsh.json` now declares both `"capabilities": { "application": true, ... }` and `"application": { "quitMode": "lastWindowClosed" }`: closing the last window makes the core emit `DesktopCommand::Quit` after `Term.closeAllSessions()` + `w.close()`, and the process exits with the removed window root. `verify-local-packages.ps1`'s `portable-close-main-window-exits-process` check launches the extracted portable build, lets the window settle, posts `WM_CLOSE` and asserts the process exits within 5 seconds.

## v0.1.9 window backdrop material and NSH backdrop wiring

- **Capability probe (`ext/nori-native/src/sys.rs`, `engine.rs`)**: `windows_build_number()` reads `CurrentBuildNumber` under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion`; `window_backdrop_supported()` uses the 22621 threshold (matching NSH `nsh-platform-windows`, which enables Mica / Mica Alt system backdrops only on Windows 11 build 22621+). `load_config_state_json()` emits `backdropSupported`; Settings disables material choices and shows the fallback note on older builds.
- **Config and state (`src/config.rs`, `src/store.ts`, `src/types.ts`)**: `AppConfig.windowBackdrop` (`solid` default / `mica` / `mica-alt`) is normalized by Rust `sanitize()`; `windowOpacity` remains only as a legacy `config.json` compatibility field with no window effect. `store.ts` derives `windowBackdropChoice` and `backdropSupported`, and stages the native `windowBackdropAttr` (`mica → "window"`, `mica-alt → "sidebar"`, `solid → "none"`) and `materialActive` surface state through `syncWindowBackdrop()`: entering a material attaches the native backdrop first and makes surfaces translucent once the host has painted it; returning to solid repaints opaque surfaces first and removes the backdrop afterwards, so NSH's composed window never flashes a black/underlying clear frame while the backdrop is torn down or attached.
- **Window and material tinting (`App.tsx`, `src/ui.tsx`, `src/PaneView.tsx`, `src/SettingsView.tsx`, `src/AboutView.tsx`, `ext/nori-native/src/surface.rs`)**: `<Window backdrop={windowBackdropAttr()}>` delegates to NSH's native DWM system backdrop (Windows 11 build 22621+). Only while `materialActive()` does the window root, Settings/About roots, work area, terminal input host and native terminal canvas turn transparent (`TerminalSurface` adds a `transparentBackground` prop that skips the opaque default-background fill, letting the system backdrop show through the terminal body), while `materialColor(hex, alpha)` appends alpha to title/status bars (0.78), pane headers (0.72–0.78) and active/hover tabs (0.58/0.55). Settings cards, dialogs, menus and the command palette stay opaque so form and overlay contrast never depend on the wallpaper; solid mode emits byte-identical colors to before.
- **Settings UI**: Appearance & Fonts adds a three-card "Window backdrop material" radio group after theme presets (Solid / Mica / Mica Alt, with miniature material previews, check badge, disabled state and note); the old fixed-100% static card is removed from the System tab.
- **Tests and screenshots**: Rust 66 tests (two new: config normalization/legacy-field compatibility and OS build threshold); `App.test.tsx` 17 tests (new backdrop persistence/UI regression); `NativeShot.test.tsx` regenerates 12 real Direct2D `0.1.9` screenshots and syncs 7 site screenshots plus `og-image.png`.

## Verification & test strategy
- **Pure Rust unit tests** (`cargo test` in `ext/nori-native`): VT sequences, SGR colors, CJK width and combining marks, scroll regions, alternate screen, reflow, GBK/UTF-8 split-chunk decoding, keys/mouse encoding, split tree invariants, config corrupt recovery, window backdrop normalization and legacy opacity compatibility, portable/MSIX physical path resolution, palette WCAG AA contrast, Ed25519 + SHA256 verification, per-channel update plan builders, MSIX `file:///` URI encoding (including Windows `\\?\` verbatim and `\\?\UNC\` regressions), paste preview formatting.
- **NSH headless tests** (`nsh test App.test.tsx --headless`): 17 end-to-end cases covering PTY/pipe sessions, bidirectional split divider dragging, VT, IME bridge, paste guard, close flow, menu/mirror persistence, command palette, throughput, narrow-window/About layout, Lucide icons / FontPicker persistence, window backdrop persistence and terminal cross-row drag selection.
- **Real offscreen native screenshots** (`nsh test NativeShot.test.tsx --target windows --headless`): the app runs on the real Win32 host with real `nori-native` and Direct2D composition; `app.screenshot(...)` produces 12 genuine captures in `docs/screenshots/`, seven of which are synced to the website (with `01-hero-dark.png` also used as `og-image.png`).
- **Packaging & self-update E2E** (`scripts/`): `verify-local-packages.ps1` checks portable isolation, silent Inno install/uninstall and HKCU cleanup, MSIX identity `io.github.tiramission.nori`; `test-update-e2e.ps1` runs five local update scenarios over `127.0.0.1`.
