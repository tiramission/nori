# Nori Project Status

Last updated: 2027-01-01

This file tracks verified milestone and acceptance evidence for **Nori 0.2.x** (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, site `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

> Chinese is the primary edition; see [STATUS.md](STATUS.md).

## Milestone: v0.2.1 multi-window & workspaces (released)

- Delivered through GitHub issues, branches and PRs: #10–#13, tracking issue #19, PR #33 (squash merged); tag `v0.2.1` pushed and Release published.
- **#10 multi-window & session v2**: `src/store.ts` now keeps per-window `Workspace` state with session v2 and automatic v1 shell-session migration; window quota `maxWindows` (default 8, range 2–12, adjustable in Settings → Windows & Workspaces); `nsh.json` declares `capabilities.windows { kinds: ["normal", "panel"], max: 12 }`.
- **#11 tab drag, detach & quota**: native tab drag reordering, dragging out of the tab bar detaches into a new window, cross-window moves and close confirmation honor the quota, with native DnD and `tab-drop-indicator` feedback.
- **#12 workspace templates**: named workspace templates (`workspaceTemplates`) save the current layout and create new workspaces from a template; config is sanitized in Rust.
- **#13 MSIX self-update hang fix and relaunch**: `ext/nori-native/src/updater.rs` adds bounded polling for deployment (150ms, `NORI_UPDATE_APPLY_TIMEOUT_MS` default 120s, clamped 5–600s) and explicitly relaunches the updated MSIX package when the system does not bring it up automatically; v0.2.3 removed `scripts/test-msix-update-e2e.ps1` and `.github/workflows/msix-update-e2e.yml`. Decisions in ADR-037.

## Milestone: v0.2.2 IME & Quake drop-down terminal (released)

- Delivered through GitHub issues, branches and PRs: #14–#15, tracking issue #20, PR #34 (squash merged); tag `v0.2.2` pushed.
- **#14 IME candidate anchoring**: only the focused pane of the active tab computes and reports the IME cursor anchor; focus changes, cursor cell, font family/size/line-height, fullscreen and `onLayout` changes re-measure, including terminal padding and cell size; the Rust native layer matches the top-level window of the current process PID via `GetForegroundWindow()`, scales logical points to physical pixels with `GetDpiForWindow` + `scale_ime_rect` and calls `ImmSetCompositionWindow` / `ImmSetCandidateWindow`; `imePositionsJson` returns `found/hwnd/himcOk/anchor` diagnostics. Supported boundaries and manual checklist in `docs/IME.md`.
- **#15 Quake drop-down terminal (default off)**: Settings → Windows & Workspaces exposes enable (`quakeEnabled`), global hotkey (`quakeHotkey`, default Ctrl+backtick), height percent (`quakeHeightPercent`, default 45, 25–90), full width (`quakeFullWidth`) and hide-on-blur (`quakeHideOnBlur`), with a hotkey registration status badge and test button; opens a `kind: "panel"` borderless NSH `Window.open` panel positioned from the focused window's display `visibleBounds` (top-anchored full width or centered 70% width), excluded from normal workspaces and the `maxWindows` quota; `GlobalShortcut` state machine covers `off / registering / registered / failed / unsupported` with a 2.5s registration timeout and cleanup. Decisions in ADR-038.

## Milestone: v0.2.3 conditional spikes (Sixel/Kitty & ligatures)

- Tracked via GitHub issues and a PR: #16, #17, tracking issue #21; ADR-039.
- **#16 Sixel / Kitty graphics (deferred to 0.3.x)**: NSH 0.12.0 source review confirms `Painter::draw_image/draw_image_part` accept only URIs, `CanvasImage { uri }` has no pixel buffer or texture handle; the Windows backend asynchronously decodes bitmaps and calls `DrawBitmap`, with no synchronous RGBA upload or invalidatable texture API; `vt.rs` discards DCS/APC payloads and the grid has no image-placement model. Per-frame PNG/data-URI re-encoding is unacceptable in latency, memory, scroll/crop and DPI sync. Evidence and 0.3.x prerequisites in `docs/spike/16-sixel-kitty-painter-texture.md`.
- **#17 Ligatures on the fixed character grid (not enabled in 0.2.x, deferred to 0.3.x)**: `scripts/spike/ligature-probe.tsx` measured on real Canvas at 14px with Consolas / Cascadia Code / Cascadia Mono: cell 7.7px, `==` 15.4, `===` 23.1, `->` 15.4, `==>` 23.1, `!=` 15.4, `&&` 15.4, `:::` 23.1 — every sample width ratio 1.0000; NSH Canvas font APIs expose no `font-feature-settings` / `liga` / `calt` switch, `surface.rs` positions runs at fixed `start * cell_w`, and cursor/selection/search/IME all use cell coordinates. Measurements, alternatives and 0.3.x prerequisites in `docs/spike/17-ligatures-grid-alignment.md`.
- **No half-finished delivery**: the VT parser and terminal painting path are untouched and no constrained experimental switch is added.

## Milestone: v0.2.4 Quake and global material fixes, tray single instance, Markdown release notes (released)

- Tracked via GitHub Issues and PRs: #36–#40 (#41 was closed with v0.2.3); ADR-040.
- **#36 Quake hide button**: `toggleQuakeWindow()` toggles by visibility without requiring focus; the Settings test button or focus on the main window can hide a visible panel. The real Windows target case asserts hiding while unfocused.
- **#37 Quake `exit` closes the panel**: when `refreshMetas()` sees every leaf in the Quake workspace has exited and is not running, it closes the panel and cleans sessions/workspace; the next summon creates a fresh workspace and shell. The real Windows target case runs `exit`, verifies the panel closes and can be summoned again.
- **#38 global Mica material**: runtime material changes explicitly call `WindowRef.set({ backdrop })` on the main window, Quake and all secondary windows, and new windows receive the current material on registration; the `TerminalSurface` canvas subscribes to `transparentBackground` and repaints so the terminal body reveals global material without stale frames when switching back to solid.
- **#39 tray menu and single instance**: `nsh.json` enables `singleInstance`; `reopen`/`secondInstance` focus the existing main window; `src/tray.ts` provides a Lucide-icon tray menu (Show main window / Hide main window / New window / Settings / Quit Nori); closing the main window still quits via `lastWindowClosed`, hiding to tray is explicit and keeps Quake hotkeys active.
- **#40 Markdown release notes**: About renders Release Notes with NSH `TextView` Markdown mode (headings, lists, bold, code, links, tables), selectable/copyable with a bounded scroll height.
## Milestone: v0.2.5 rounded box-drawing fix (released)

- Tracked via GitHub Issue #44 and a PR; ADR-041 records the centerline rules for self-drawn box characters.
- **#44 rounded box geometry fix**: `arc_prims()` in `ext/nori-native/src/boxdraw.rs` now shares the `cx = w/2`, `cy = h/2` cell centerlines with `box_line_prims()`, clamping the corner radius inside `min(w,h)/2 - t/2`; horizontal/vertical arms of `╭ ╮ ╯ ╰` connect to cell edges on the centerlines, and denser overlapping arc samples fix broken Rich rounded panels and table borders.
- New `rounded_corners_align_with_cell_centerlines` unit test checks arms sit on centerlines, arcs overlap both arms and consecutive arc samples leave no gaps.
- **Release acceptance**: PR #45 (`https://github.com/tiramission/nori/pull/45`) passed CI and squash-merged as `37a52f6`, closing Issue #44; the annotated tag `v0.2.5` Release workflow run `53145996282` succeeded, `gh release view v0.2.5` confirms published with 10 assets, online `latest.json` resolves version `0.2.5`, and Pages run `53145984059` deployed successfully.

## Milestone: v0.2.6 desktop feedback fixes (pending release)

- Tracked via GitHub Issues #46–#50 and a PR; ADR-042 records the five decisions.
- **#46 Settings "Hide Quake window" race**: `hideQuakeWindow("blur")` records `quakeAutoHiddenAt`; the Settings button calls `toggleQuakeFromSettings()`, which consumes that timestamp once when this click's blur auto-hidden Quake and stays hidden, so the next click opens it.
- **#47 ghost close icon in Quake's top-right corner**: the pane header in the Quake workspace now uses opaque `U().surfaceAlt`, so the hovered red close button and white X of the main window behind no longer show through.
- **#48 black tray icon**: NSH on Windows tints SVG tray icons as monochrome templates; added `assets/tray.png` (128×128 full-color bitmap) and switched `src/tray.ts` to the PNG while menu icons keep Lucide SVG.
- **#49 Quake terminal without system backdrop blur**: Quake (`panel` + `frame: "none"`) does not get window-level DWM Mica; when a material is active its root view enables view-level `windows={{ backdrop: { material: "blur" } }}` (HostBackdropBrush), and `TerminalSurface`'s transparent background reveals real blur; main and secondary normal windows keep window-level Mica / Mica Alt.
- **#50 closing the main window quit the process**: `application.quitMode` in `nsh.json` is now `explicit`, with `Application.setQuitMode("explicit")` at startup; closing/Alt+F4 hides the main window to the tray and keeps all sessions, secondary windows and the Quake hotkey alive without an exit prompt; tray "Quit Nori" and forced-update exit still tear down sessions/windows and call `Application.quit()` explicitly.
## Local verification (0.2.1–0.2.6)

- Rust (`ext/nori-native`): `cargo test --lib` **90 passed / 0 failed / 1 ignored** (including the v0.2.5 rounded-corner centerline test); `cargo fmt --all -- --check` passed; `cargo clippy --all-targets -- -D warnings` passed with 0 warnings.
- `nsh check --format json`: `ok=true`, `errors=0`, `warnings=0`.
- `nsh test App.test.tsx --headless`: **17 passed** (the main-window close case covers v0.2.6 hide-to-tray / explicit quit); `WorkspaceFeatures.test.tsx`: **3 passed**; `DesktopFeatures.test.tsx --target windows --headless`: **3 passed** (secondary window/cross-window tab move, Quake panel with v0.2.4 unfocused-hide, `exit` close/recreate, v0.2.6 blur-auto-hide-then-Settings-collapse keeping hidden and second-click summon assertions, v2 multi-window restore and close isolation).
- Probe `scripts/spike/ligature-probe.test.tsx`: passed on the real Windows target and emitted measured JSON (about 3m7s).
- Screenshots: website screenshots and `og-image.png` remain the v0.2.2 assets (not regenerated for v0.2.5/v0.2.6).
- Website: `npm --prefix website run build` passed (6.28s for v0.2.6); `node scripts/check-links.mjs` passed — **24 HTML pages, 1004 href/src attributes (553 internal targets)**, canonical/hreflang/asset/anchor/version assertions green.
- Version numbers in the release PR are bumped together to `0.2.6`: `nsh.json`, `ext/nori-native/Cargo.toml`, `ext/nori-native/Cargo.lock`, `nsh.lock`, `website/package.json`, `website/package-lock.json`, `src/store.ts`, `scripts/verify-local-packages.ps1` and screenshot fixtures.

## CI & release acceptance

- PR CI: #33 (v0.2.1, run 53106506607), #34 (v0.2.2, run 53107482139) and #42 (v0.2.4, run 53139581393) all checks passed (`windows-rust`, `windows-nsh-check`, `windows-nsh-test` and aggregate `windows-nsh`); #42 squash-merged as `0e79052`.
- Release: tag `v0.2.1` Release workflow (run 53107187644) succeeded; `gh release view v0.2.1` confirms published with 10 assets (`latest.json`, `latest.json.sig`, `Nori-0.2.1-setup.exe`, `Nori-0.2.1-windows-x86_64.msix`, `Nori-0.2.1-windows-x86_64.zip`, `Nori-portable.zip`, `Nori-setup.exe`, `Nori.cer`, `Nori.msix`, `SHA256SUMS.txt`); tag `v0.2.2` Release workflow (run 53108140840) also succeeded and `gh release view v0.2.2` confirms published with 10 assets; tag `v0.2.3` Release workflow (run 53114485218), tag `v0.2.4` Release workflow (run 53140394634) and tag `v0.2.5` Release workflow (run 53145996282) succeeded; `gh release view v0.2.4` / `v0.2.5` confirm published with 10 assets each, online `latest.json` resolved to `0.2.4` and then `0.2.5`, Pages deployments succeeded and the website roadmap includes each version. Historical tags and Releases are never modified.
- **MSIX update verification boundary (disclosed)**: the former MSIX Update E2E workflow and script were removed in v0.2.3; this local non-elevated session still cannot complete the real `Add-AppxPackage` trust step. In-app self-update relies on the Windows deployment API and signature verification; release notes disclose that local real-install acceptance was not completed.
- Manual boundaries follow 0.2.2: real Microsoft Pinyin `WM_IME_COMPOSITION` and visual candidate position, multi-monitor and real keyboard hotkey conflicts, and hide-on-blur desktop interaction cannot be replaced by unattended automation; checklist in `docs/IME.md` and ADR-038, not claimed as automatically verified; real Windows 11 Mica visuals and tray clicks in v0.2.4 plus the full-color PNG tray icon and real desktop backdrop blur in v0.2.6 also remain manual acceptance items.

## Known limitations (disclosed)

- No commercial EV/OV code-signing certificate: `setup.exe` and portable `Nori.exe` may trigger SmartScreen; MSIX sideloading requires explicitly trusting the bundled `Nori.cer`. Nori never modifies certificate trust stores itself.
- MSIX 0.1.9 self-update defect: `0.1.9` encoded the `\\?\` extended-length path returned by `fs::canonicalize()` as an invalid `file://%3F/...` URI during self-update, failing with `HRESULT 0x80070057` after download and verification succeeded; fixed in `0.1.11`. If you are still on MSIX 0.1.9, install a current version manually once before using in-app self-update.
- Window background material: the NSH 0.12.0 Win32 host provides no whole-window numeric alpha (0–100% opacity) API; the available system-level capabilities are creation-time `transparent`, runtime-switchable window-level `backdrop` (Windows 11 build 22621+ maps to DWM Mica / Mica Alt / Acrylic) and view-level `windows.backdrop.material: "blur"` (HostBackdropBrush, Windows 11 22000+). Main and secondary normal windows use window-level Mica / Mica Alt covering the whole window including the terminal body; the borderless Quake panel switches to view-level system backdrop blur and keeps its pane header opaque; Settings cards, menus, the command palette and dialogs stay solid; a two-phase transition avoids flashes. `windowOpacity` remains only for legacy `config.json` compatibility.
- On this development host `condrv` is unavailable (`CreatePseudoConsole` returns `0x80070006`), so local CLI tests use `pipe-fallback`; healthy Windows defaults to real ConPTY, and cloud CI verifies real ConPTY tests on `windows-latest` with `NORI_REQUIRE_REAL_CONPTY=1`.
- Old `/nori/zh/` bookmarks redirect to `/nori/`; deep legacy `/nori/zh/guide/*.html` links are not redirected page-by-page (see ADR-023).
