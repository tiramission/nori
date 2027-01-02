# Roadmap

Nori follows a disciplined, honest release cadence: features land only when they work reliably on real Windows native windows and pass automated tests.

## v0.1.0 — Initial open-source release (2026-12-31)

- Native Win32 + Direct2D/DirectWrite terminal surface (Rust `nshm` custom component with Painter) and TSX shell UI.
- ConPTY sessions with automatic pipe-fallback on broken `condrv` kernels; UTF-8 wire contract on ConPTY and GBK/auto support on pipes.
- 24-bit truecolor, 256-color, bold/italic/underline/inverse, cursor shapes & modes, alternate screen, scroll regions, OSC 0/2 titles, OSC 7 CWD, BEL and bracketed paste.
- CJK width-2 cells and combining characters, system monospace font fallback stack, IME cursor anchor positioning and composition preview badge.
- Tabs, horizontal/vertical split trees with draggable dividers, neighbor focus shortcuts, close-active-process confirmation, exited-process restart card.
- Command palette (`Ctrl+Shift+P`), scrollback search (`Ctrl+F`) with case toggle and match highlighting, context menu, 20 customizable keybindings.
- Settings center with 8 color themes (`system` light/dark follow), profiles management, atomic JSON persistence, corruption fallback and session restore.
- Three Windows x64 distributions: per-user Inno Setup `.exe` (`PrivilegesRequired=lowest`, `HKCU` Explorer right-click, silent upgrade/uninstall), portable `.zip` (`portable.flag` + `data\`), and signed MSIX `.msix`.
- Ed25519-signed `latest.json` + per-asset SHA256/signature self-update with GitHub Pages mirror fallback and safe per-channel update/rollback.
- Bilingual English & Simplified Chinese documentation site on GitHub Pages.

## v0.1.1 — Brand & identity unified as Nori (2026-12-31)

- Repository renamed to `tiramission/nori`, official site moved to `https://tiramission.github.io/nori/` (`/nori/` base).
- App ID / MSIX identity unified to `io.github.tiramission.nori`; updater endpoints, release tooling, About links and local dev path all use `nori`.
- `TERM_PROGRAM_VERSION` and engine version diagnostics now derive from the Cargo package version.

## v0.1.2 — Chinese-first polish & product hardening (2026-12-31)

- Chinese-first documentation site: the default home and Chinese docs now live at `/`, English moved to `/en/` with a visible language switcher; legacy `/zh/` links redirect cleanly.
- The Inno installer bundles the official Simplified Chinese language file as its primary language (English remains selectable); the website download version now comes from a single source (`website/package.json`).
- Fixed the settings keybinding list showing action names instead of actual keys; shell spawn failures now show a Chinese toast and a recoverable empty state instead of throwing; the exited-shell card honours its promised Enter-to-restart; transport/encoding labels, update statuses and corrupt-config warnings are localized and surfaced.
- Offline link checks now also verify language routing, canonical/hreflang alternates and version consistency.

## v0.1.3 — Restore reliability, settings consistency & paste safety (2026-12-31)

- Fixed restored workspaces reusing `t1`/`p1` ids for the first new tab or split; a single malformed saved tab is now skipped instead of discarding the whole workspace.
- A failed shell restart keeps the existing shell alive instead of bricking the pane; reloading config applies the new scrollback limit to live sessions, and UI ranges now match Rust exactly.
- Settings drafts re-sync after reset or disk reload so stale values cannot be written back; unconditional success toasts no longer overwrite error or precise messages; shortcut saves validate syntax, unknown actions and duplicate bindings, and adding a profile supports quoted arguments and validates encodings.
- The close-confirmation dialog owns Escape/Enter without leaking keys to the shell; the paste guard names the target shell and cancels pending pastes when switching tabs/panes or closing the target; reopening search restores the previous query and highlights.
- Centered Settings/About columns on wide windows, clipped tab-strip overflow with many tabs, status-bar grid fallback; documentation fixes for buffer export extension, status-bar transport labels and config field ranges.

## v0.1.4 — Visual & interaction upgrade, WCAG AA contrast guard and Chinese-first docs (2026-12-31)

- Added unified design-system primitives (`src/ui.tsx`): buttons, icon buttons, toolbar actions, badges, keycaps and switches share hover/active/keyboard-focus states; tabs, theme cards, encoding segmented control and settings tabs use native semantic roles.
- UI colors of all eight themes adjusted for WCAG AA and enforced by a Rust unit test asserting 16 text contrast pairs per theme; accent/danger buttons pick readable foregrounds automatically.
- Toolbar uses clear Chinese action names (分屏 / 命令 / 搜索 / 设置 / 关于); status bar is 26px / 11px with `~` for the home directory; command palette resets selection on open, scrolls with keyboard navigation, shows result count and footer shortcut hints; search count has a fixed width; paste guard is a 680px card with real line breaks, total lines and target shell badges; close dialog cancels on backdrop click; settings theme cards use a balanced 5+4 grid, keyboard-operable switches, a three-way encoding segmented control and no useless default-profile button; About buttons keep natural width and parse transport diagnostics into Chinese blocks.
- Repository docs, website home/guides, `scripts/make-release-notes.mjs` and formal Release Notes are Chinese-first, with English `*.en.md` editions and a collapsed summary block as a clear secondary version; website adds `tablist`/`tab`/`tabpanel` semantics with arrow keys, checksum/certificate links per download card, `:focus-visible` rings and full-width mobile buttons.
- All 11 real Direct2D screenshots recaptured and synced to the website (6 screenshots + `og-image.png`); App tests cover palette query clearing/reopen and segmented encoding switching; Rust adds palette contrast and paste preview assertions.

## v0.2.0 — Terminal compatibility & input quality (2026-01-01)

The first 0.2.x milestone, delivered through GitHub issues, branches and PRs (#3–#9, #25, #30).

- **OSC 133 semantic prompts (#3)**: parse A/B/C/D marks with exit codes/`aid`, preserve marks across scrollback and reflow, isolate alt screen; command palette and `Ctrl+Shift+Up` / `Ctrl+Shift+Down` jump between prompts; the status bar shows the latest exit code.
- **OSC 8 hyperlinks (#4)**: visible links are underlined, hovering shows a self-drawn full-URL tooltip, and `Ctrl+Click` opens a confirmation dialog before calling `Term.openExternalUrl`; only `http` / `https` / `mailto` are allowed and dangerous or malformed URLs are rejected.
- **DEC 1004 focus reporting and DEC 2026 synchronized output (#5)**: sessions receive `ESC[I`/`ESC[O` based on effective focus; frames are coalesced during synchronized-output batches with a forced final repaint on `CSI ? 2026 l` or a 150 ms timeout.
- **Vector box/block drawing (#6)**: new `boxdraw.rs` renders U+2500–U+259F directly as geometry independent of terminal font coverage.
- **Auto encoding sliding-window scoring (#7)**: 512-byte windows score UTF-8 vs GBK with hysteresis, incomplete tails carry across chunks, and invalid bytes become U+FFFD.
- **Fullscreen and Windows 11 Snap Layouts (#8)**: title-bar window buttons use NSH `desktop={{ windowControl }}` platform controls so maximize triggers Snap Layouts on hover; fullscreen hides the title and status bars and exits via `Esc` or the “Exit fullscreen” button.
- **OSC 52 clipboard write policy (#9)**: new `clipboardWrite` config (`allow` default / `deny`) and Settings toggle.
- **CI pipeline**: #25 split parallel `windows-nsh-check` / `windows-nsh-test` jobs, adopted `dorny/paths-filter@v4`, `dtolnay/rust-toolchain@stable` and `hashFiles`, added source mtime normalization and v3 caches (see ADR-036); an exact-hit CI run takes about 4m54s.
- **Verification and release**: Rust unit tests 86 passing (1 ignored), `App.test.tsx` 17 passing, `NativeShot.test.tsx` 6 passing and regenerating 12 real Direct2D `0.2.0` screenshots synced to 7 website screenshots plus `og-image.png`; ADR-035/ADR-036 and bilingual docs updated.
- **Manual checklist**: on real Windows 11 hover maximize to confirm Snap Layouts, exit fullscreen via `Esc`/button, and verify the OSC 8 confirmation dialog and blocked protocols (checklist in ADR-035).

## v0.2.1 — Workspaces, multi-window & update verification (2027-01-01)

- **Per-window workspaces and session v2 (#10)**: window-level state moved into per-window `Workspace`; sessions upgrade to `{ version: 2, windows: [...] }` with automatic v1 migration; `maxWindows` defaults to 8 (2–12); closing one window disposes only its own sessions, and closing during MSIX `applying` exits directly to break update waits.
- **Tab drag and tear-out (#11)**: NSH native drag reorder with an insertion indicator; tab menu and command palette open in a new window or move the tab, keeping the running PTY session; quota or window-open failure rolls back; `SplitTreeView` renders null nodes safely.
- **Named workspace templates (#12)**: Settings -> Windows & Workspaces saves/renames/deletes/launches templates (up to 32 templates, 16 tabs, 16 panes per tab) with Rust config sanitization and corrupt-config recovery, plus foreground-child confirmation on launch.
- **Bounded MSIX update wait and relaunch fix (#13)**: deployment wait polls with a 150 ms bounded interval (default 120 s timeout, Chinese error surface), and after deployment the updater explicitly relaunches the updated MSIX package if the system does not bring it up automatically; the former MSIX Update E2E workflow and script were removed in v0.2.3.
- **Verification**: Rust unit tests 89 passed / 1 ignored; `App.test.tsx` 17 passed, `WorkspaceFeatures.test.tsx` 3 passed, `DesktopFeatures.test.tsx` on the real Windows target covers multi-window, tab tear-out, v2 restore and the Quake panel; see ADR-037.

## v0.2.2 — Input details & Quake (2027-01-01)

- **IME automation and anchor (#14)**: IME cursor anchoring is now computed per focused pane (page position + padding + cell size) and re-measured on focus, cursor, font, fullscreen and layout changes; the native layer matches the foreground window by PID, scales to physical pixels by DPI, and `imePositionsJson` returns `found/hwnd/himcOk/anchor` diagnostics. Limits and manual checklist are in `docs/IME.md`.
- **Quake drop-down hotkey window (#15)**: off by default; opens a `kind: "panel"` borderless panel via NSH `Window.open`, top-anchored full-width or 70%-wide centered on the focused display's `visibleBounds`; `GlobalShortcut.register` has a 2.5 s timeout and an `off/registering/registered/failed/unsupported` state machine; `Esc`, the hotkey again or blur hides it; excluded from normal workspaces and window quota, with Settings options, status badge and test button.
- **Verification**: `WorkspaceFeatures.test.tsx` 3 passed (split IME anchor and Quake state machine), `DesktopFeatures.test.tsx` on the real Windows target 3 passed (strict `registered` `Ctrl+Alt+Q`, top-anchored bounds, show/hide, normal-workspace exclusion and cleanup); real Microsoft Pinyin `WM_IME_COMPOSITION`/visual candidate placement and multi-monitor/keyboard conflicts remain manual acceptance items and are not claimed as automatically verified.

## v0.2.3 — Conditional spike conclusions (2027-01-01)

- **Sixel / Kitty graphics (#16, deferred to 0.3.x)**: NSH 0.12.0 `Painter` image APIs accept only URIs, with no pixel buffer/texture handle or synchronous RGBA upload; the Windows backend asynchronously decodes URI-keyed bitmaps, `vt.rs` discards DCS/APC payloads and the grid has no image-placement model. Per-frame re-encoding is unacceptable in latency, memory, scroll/crop and DPI sync. Evidence and 0.3.x prerequisites are in `docs/spike/16-sixel-kitty-painter-texture.md`.
- **Ligatures (#17, not enabled in 0.2.x, deferred to 0.3.x)**: `scripts/spike/ligature-probe.tsx` measured on real Canvas at 14px with Consolas / Cascadia Code / Cascadia Mono: cell 7.7px, `==`/`->`/`!=`/`&&` 15.4, `===`/`==>`/`:::` 23.1 — every sample has width ratio 1.0000. NSH has no `font-feature-settings` switch, `surface.rs` positions runs at fixed `start * cell_w`, and cursor/selection/search/IME all use cell coordinates; forcing ligatures would break alignment. Evidence is in `docs/spike/17-ligatures-grid-alignment.md`.
- **No half-finished delivery**: the VT parser and terminal painting path are untouched and no constrained experimental switch is added; both directions are re-evaluated in 0.3.x once upstream NSH exposes the required capabilities.

## v0.2.4 — Quake, global material and tray fixes (2027-01-01)

- **Quake hide and exit (#36, #37)**: the hide button toggles by visibility instead of requiring focus; when every shell in the Quake workspace exits, the panel closes and the workspace is cleaned up, and the next summon creates fresh shells.
- **Global Mica material (#38)**: material switches explicitly sync the native backdrop to the main window, Quake and all secondary windows; the terminal canvas repaints on `transparentBackground` so the terminal body reveals global material without stale frames or flicker when returning to solid.
- **Tray menu and single instance (#39)**: `nsh.json` enables `singleInstance`, so duplicate launches focus the existing main window; a Lucide-icon tray menu offers Show main window / Hide main window / New window / Settings / Quit Nori; closing the main window still quits, hiding to tray is explicit and keeps Quake hotkeys active.
- **Markdown release notes (#40)**: About renders Release Notes with NSH `TextView` Markdown mode (headings, lists, bold, code, links, tables), selectable and bounded in a scroll area.
- **Verification**: `App.test.tsx` 17 passed, `WorkspaceFeatures.test.tsx` 3 passed, `DesktopFeatures.test.tsx` on the real Windows target 3 passed (adding unfocused hide and Quake `exit` panel-close assertions); see ADR-040.

## v0.2.5 — Rounded box-drawing fix (2027-01-01)

- **Rounded box centerline fix (#44)**: `boxdraw::arc_prims()` now shares the cell centerline coordinate system (`cx = w/2`, `cy = h/2`) used by straight lines and square corners, clamping the corner radius inside `min(w,h)/2 - t/2`; horizontal/vertical arms of `╭ ╮ ╯ ╰` connect to cell edges on the centerlines, and denser overlapping arc samples eliminate gaps to adjacent `─` / `│` cells, fixing Rich's default rounded panels and table borders.
- **Verification**: `cargo test --lib` 90 passed / 1 ignored; new `rounded_corners_align_with_cell_centerlines` checks centerline arms, arc-to-arm overlap and gapless consecutive arc samples; decisions in ADR-041.

## v0.2.6 — Desktop feedback fixes (2027-01-01)

- **Quake hide race and ghost close icon (#46, #47)**: the Settings "Hide Quake window" action consumes the blur auto-hide caused by that click once, so hiding no longer bounces into a summon; the Quake pane header is opaque and no longer shows the hovered red close button of the main window underneath as a ghost X.
- **Tray icon and Quake system backdrop blur (#48, #49)**: the tray icon is a full-color PNG bitmap instead of an SVG tinted black as a monochrome template by NSH; when a material is active the Quake root view enables view-level `windows.backdrop.material: "blur"` (HostBackdropBrush) so the terminal body reveals real system backdrop blur; normal windows keep window-level Mica / Mica Alt.
- **Main-window close hides to tray (#50)**: `application.quitMode` is now `explicit` with `Application.setQuitMode("explicit")` at startup; the main window's X / Alt+F4 only hides to the tray and keeps sessions and the Quake hotkey alive, and only tray "Quit Nori" or forced-update exit ends the process explicitly.
- **Verification**: `App.test.tsx` 17 passed (the main-window close case covers hide-to-tray and explicit quit), `DesktopFeatures.test.tsx --target windows --headless` 3 passed (adding the Settings hide-race regression); decisions in ADR-042.

## v0.2.7 — Material reliability and terminal background overlay (2027-01-01)

- **Quake material permanently broken fix (#52)**: NSH 0.12.0 decides whether to create the WUC composition surface only at window creation; a `panel` Quake created in solid mode has `see_through=false`, so later Mica / Mica Alt switches only update DWM attributes and view-level blur never takes effect. `ensureQuakeWindow()` now always creates Quake with `transparent: true`; solid mode covers it with the opaque root view and material mode layers system blur plus the overlay, so a Quake opened under solid immediately shows blur after switching material.
- **Terminal background overlay (`materialOverlayOpacity`)**: while a material is active, the terminal body layers the active theme's `terminal.background` at a 0–1 opacity (default 0.5), fixing poor readability over busy wallpapers with pure material; Settings → Appearance & Fonts adds 0% / 25% / 50% / 75% / 100% presets and Rust `AppConfig` handles defaults, clamping and non-finite fallback.
- **Mica vs Mica Alt**: Mica tints the wallpaper lightly; Mica Alt (WinUI's Tabbed variant) layers a stronger tint for windows with tabbed layers and reads denser in Nori; Quake always uses view-level system backdrop blur.
- **Verification**: pixel-level checks on real Windows 11 build 26300 (Quake opaque `#0B1020` under solid; `#0F1420` with blur after switching to Mica; main window under Mica + 50% overlay `#121923` = 0.5 × `#0B1020` + 0.5 × `#1A2226`; 0% = `#1A2226`; 100% = `#0B1020`); `cargo test` 91 passed / 1 ignored and the `App.test.tsx` suite pass; decisions in ADR-043.

## v0.3.0 — Theme hot reload, workspace sidebar, snapshot export and SSH Phase 1 (2027-01-02)

- **Workspace sidebar (#56)**: on main windows ≥ 860px wide, a 232px sidebar appears left of the terminal, toggled by the title-bar Sidebar button or `Ctrl+Shift+B` (`sidebarVisible` persisted). "Tabs & splits" lists every tab and split pane for one-click switching/focusing, with a server icon and running dot on SSH tabs; "Remote hosts" lists saved SSH hosts by group with quick connect, manage, an empty-state action and a missing `ssh.exe` warning. Settings/About, narrow windows and the Quake panel hide the sidebar automatically.
- **Theme hot reload (#55)**: `palette.rs` is now a dynamic theme registry scanning `*.json` (object or array) under `themes/` next to config at startup and runtime, supporting `#RRGGBB` colors and `appearance: light|dark`; ids are lowercase ASCII letters/digits/`-_`, ≤64 chars, cannot override built-ins or duplicate. Broken files are isolated as `ThemeDiagnostic` without taking down other themes, low-contrast custom themes warn, a 1.8s fingerprint poll hot-reloads edits, and Settings → Appearance & Fonts offers open folder, reload, export current theme template and diagnostics. Removing or invalidating the active custom theme resets it to `system`.
- **Scrollback snapshot export (#57)**: the terminal context menu adds "Export scrollback snapshot" between Search and Restart; native `export_buffer_info` returns `{path, lines, bytes}` and the toast reports file name, line count and bytes.
- **SSH host book and one-click sessions (#58, system OpenSSH Phase 1)**: a host book (up to 64 hosts with name, host, user, port, identity file, ssh-config alias, group and note) built on the Windows optional feature "OpenSSH Client" (`ssh.exe`). Direct arguments `[-p port] [-i key] [user@]host` or `~/.ssh/config` alias mode; imports static `Host` blocks; quick connect parses `ssh://`/IPv6/ports; one-click opens SSH tabs or splits with a server icon and `host · SSH · target` label, session restore keeps SSH semantics and the pane menu shows "Reconnect SSH", plus open `.ssh` folder and copy public key. No passwords, passphrases or private keys are stored. Phase 2 plans SFTP, port-forwarding UI, key generation and a dedicated SSH status bar.
- **Fixes & verification**: fixes the `PopupMenuHost` keybinding effect subscribing to tabs/config and resetting highlight on background refreshes; Rust 99 passed / 1 ignored, `App.test.tsx` 17 passed, `WorkspaceFeatures.test.tsx` 5 passed, `DesktopFeatures.test.tsx` 3 passed; real Windows 11 host verification covered the sidebar, theme hot reload with broken-file isolation and delete reset, a real `ssh.exe` one-click SSH tab, export toast and Mica regression; decisions in ADR-044.

## v0.3.1 — Font zoom and grid refit fixes (2027-01-02)

- **`Ctrl+=` could not increase font size (#60)**: shortcut normalization mapped `=` to `equal`, which NSH's `keymap` rejects, so the default `zoomIn` binding was silently ignored; it now maps to canonical `plus` while still accepting `ctrl+equal` / `ctrl+=` / `ctrl+plus` from older configs.
- **Terminal content did not reach the bottom after shrinking the font (#61)**: after font size, line height or font family changes, `PaneView` derives the expected line height from the configured font and calls `fitGrid()` (immediately and again after the canvas repaints measured cell metrics); the row clamp was raised from 200 to 500, so the 8px floor refills the pane bottom and resizes the PTY in sync.
- **Verification**: new `App.test.tsx` regression (simulated `Ctrl+=` checks font size +1 and disk persistence; at 8px checks rows match the pane's usable height with less than one row left over); `App.test.tsx` 18 passed, `WorkspaceFeatures.test.tsx` 5 passed, `DesktopFeatures.test.tsx --target windows --headless` 3 passed; `cargo test` 99 passed / 1 ignored; verified on a real Windows 11 build 26300 host that the 8px grid refits from 118×36 to 207×65 and fills the bottom, with screenshot inspection.

## v0.4.0 — Status bar quick controls, PowerShell prompt integration and website redesign (2027-01-02)

- **Status bar quick controls (#65)**: the bottom status bar gains font-size, theme, material/overlay and "More" quick menus. The font menu keeps `-` / `+` / reset-to-14px open for repeated clicks; the theme menu covers Follow system plus every built-in/custom theme; the material menu offers Solid / Mica / Mica Alt and terminal overlay 0% / 25% / 50% / 75% / 100%; all changes apply immediately and persist to `config.json`, and an active menu consumes `Esc` first.
- **PowerShell prompt integration (#64, off by default)**: Settings → Shell Profiles adds the explicit `shellIntegration` toggle. When enabled, only local PowerShell sessions spawned by Nori receive `NORI_SHELL_INTEGRATION=1` and visible appended script arguments that load Nori's own OSC 133 script (PS 5.1/7 compatible, with exit codes); Profiles with custom `-Command/-File/-EncodedCommand` arguments are skipped with a visible reason; Nori never reads or writes `$PROFILE` / `Microsoft.PowerShell_profile.ps1` / the registry `AutoRun` value, and turning the toggle off restores normal behavior. Pipe fallback also supports OSC 133 and exit codes.
- **Website redesign and refreshed real captures**: the landing page is rebuilt around a centered hero, sticky category rail plus large capture showcase, hairline feature grid, download shelf, shortcuts and get-started band, fully adapted for Chinese/English, light/dark and mobile; `NativeShot.test.tsx` regenerates 14 v0.4.0 real captures (adding the status bar quick menu and Shell integration settings card), and the website syncs all 14 plus a new `og-image.png`; the `features` / `configuration` / `shell-integration` guides are updated in both languages.
- **Verification**: Rust `cargo test` 107 passed / 1 ignored, `App.test.tsx` 20 passed, `WorkspaceFeatures.test.tsx` 5 passed, `DesktopFeatures.test.tsx` 3 passed and `NativeShot.test.tsx` 8 passed; website build and link check pass (24 pages / 1048 attributes / 562 internal targets), with real-browser desktop, mobile and light/dark checks; decisions in ADR-045.

## v0.4.1 — Icon-only title bar and quieter sidebar (2027-01-02)

- **Icon-only title bar**: removed the "Nori" wordmark and visible action labels, keeping the 20px brand mark, tab strip and window controls; New Tab becomes a plain `+` / `▾` pair; Sidebar, Split, Command, Search, Settings and About become 30×28 icon-only buttons (tooltips and accessible labels preserved), with a soft accent fill for active state.
- **Sidebar noise reduction**: width `232px → 208px`; "工作区" and "Tabs & splits" headings plus card borders removed; 32px tab rows / 26px pane rows and 30px SSH host rows are single-line, single-group lists hide their group heading, and full paths, titles and SSH targets move into tooltips. Decisions in ADR-046.
- **Verification**: `nsh check`, `App.test.tsx` 20 passed, `WorkspaceFeatures.test.tsx` 5 passed, `DesktopFeatures.test.tsx` 3 passed and `NativeShot.test.tsx` 8 passed (14 real captures regenerated and synced to the website); website build and link check pass (24 pages / 1052 attributes / 562 internal targets).

## v0.4.2 — Sidebar entry, menu highlight and screenshot redesign (2027-01-02)

- **Sidebar toggle moved to the far left of the title bar (#69)**: at main-window width ≥ 860px, `toolbar-sidebar` (`panel-left` icon, soft active fill, tooltip and accessible label preserved) sits before the 20px brand mark and tab strip; `src/Sidebar.tsx` removes its header row and `sidebar-close` button so the list starts at the top. `Ctrl+Shift+B`, `sidebarVisible` persistence and auto-hide in narrow windows/Settings/Quake are unchanged. The `App.test.tsx` Lucide regression now asserts the sidebar button is left of the tab strip.
- **Live cwd in title-bar tabs (#69)**: `TabPill` gains `liveCwd()` reading the focused pane's live cwd metadata, so after a background tab `cd`s its title-bar label immediately matches the sidebar instead of staying on the old directory name.
- **Redesigned capture example sessions (#69)**: rewrote `shot-hero` / `shot-splits` (6 split scenes) / `shot-cjk` / `shot-logs` / `shot-narrow` / `nori-tui-demo`, added the clean-background `shot-paste`, removed `shot-setup-repo`; all 14 captures now show natural, restrained engineering sessions, the TUI fixture is a file browser (selected row, details, pinned footer, main screen restored on exit), and poster-style slogans, rainbow blocks and debug markers are gone; the website syncs all 14 captures plus `og-image.png`.
- **PopupMenu opens with no preselection (#70)**: `src/menu.ts` adds a shared `popupMenuFocusIndex`, `openPopupMenu` / `closePopupMenu` reset it to `-1`, and `PopupMenu.tsx` no longer preselects the first enabled entry with a timer in an effect; only hover or `↑`/`↓` highlights a row, always at most one; the `App.test.tsx` regression covers no highlight on open, `↓` selecting the first enabled entry, hover switching and keyboard movement. Decisions in ADR-047.
- **Verification**: `nsh check`, Rust `cargo fmt --check` / `cargo clippy --all-targets -- -D warnings` / `cargo test` (107 passed / 1 ignored), `App.test.tsx` 20 passed, `WorkspaceFeatures.test.tsx` 5 passed, `DesktopFeatures.test.tsx --target windows --headless` 3 passed, and `NativeShot.test.tsx --target windows --headless` 8 passed (1m22s, 14 real captures); Also stabilizes real-ConPTY CI (#72): the keyboard-probe case waits 15s → 30s for `READY`, its timeout rises 120s → 180s with the buffer tail in the error, and key-byte assertions are unchanged. `npm --prefix website run build` (24 HTML pages) and `node scripts/check-links.mjs` pass (1056 href/src attributes and 562 internal targets verified).

## v0.4.3 — PowerShell prompt integration fixes (2027-01-02)

- **Prompt and input (#74)**: `nori-powershell.ps1`'s `prompt` returns the full OSC 133 string for PSReadLine to render; the Enter hook uses `Parser.ParseInput`'s `IncompleteInput` to emit `133;C` only for non-empty, complete input and snapshots `$LASTEXITCODE` / `$Error[0]`; `133;D;exit=<code>` is emitted only on the next prompt after a submitted command, failed cmdlets report `1` while consecutive native commands keep real exit codes, empty Enter and redraws never duplicate D, and the hook is installed only on the default `AcceptLine` binding without overwriting custom bindings.
- **Loading and compatibility**: the startup argument becomes `try { Invoke-Expression (Get-Content -Raw -LiteralPath '<script>') } catch { }`, supporting the default `Restricted` execution policy without changing it; PSReadLine is imported from built-in module directories first to avoid a PowerShell 7-polluted `PSModulePath`. Nori still never reads or writes `$PROFILE`, `Microsoft.PowerShell_profile.ps1` or the registry `AutoRun` value; the feature remains off by default and explicit opt-in. Decisions in ADR-048.
- **Verification**: Rust `cargo test` 108 passed / 1 ignored (adds PowerShell 5.1 Restricted and PowerShell 7 regressions), `App.test.tsx` 20 passed, `NativeShot.test.tsx` 8 passed (`14-shell-integration.png` updated and synced to the website); `nsh check`, `nsh build`, website build/link checks and CI real-ConPTY suites pass.

## v0.4.4 — MSIX Windows 11 modern folder context menu (2027-01-02)

- **MSIX modern context menu (#78):** adds the standalone Rust COM extension `ext/nori-context-menu` (`NoriContextMenu.dll`, `IExplorerCommand` + `IObjectWithSite`, STA) registered through the MSIX manifest's `windows.comServer` and `windows.fileExplorerContextMenus` for `Directory` and `Directory\Background`; the "在此处打开 Nori" entry opens the target folder with `Nori.exe --cwd "<folder>"`, and the DLL embeds its MSIX identity manifest resource.
- **Packaging and verification:** `build-windows.ps1` injects the DLL and manifest extensions into an unsigned MSIX, repacks and signs with `signtool`; `verify-local-packages.ps1` checks the DLL, extension nodes and embedded identity manifest. Local signing and structural checks pass; real machine installation remains untested due to self-signed certificate trust/developer-mode restrictions.
- **HKCU isolation:** in MSIX the Settings toggle is checked and disabled, the command palette hides the HKCU item and native `set_explorer_menu()` refuses writes; Inno and portable behavior is unchanged.

## 0.2.x issue & PR workflow

- Each version uses a GitHub milestone with a `[Tracking]` issue; features and fixes are filed from templates with `p0` / `p1` / `p2` and area labels.
- Branches use `feat/`, `fix/`, `docs/` or `chore/` prefixes; PRs link issues with `Closes #N`, merge after required `windows-rust` and `windows-nsh` checks pass, and delete the head branch on merge.
- Version numbers are bumped together only in the release PR; releases keep the existing discipline: tests → three packages → local package checks & update E2E → Release → Pages → online verification.

## Mid-term — v0.4.x+

- **SSH Phase 2:** evaluate SFTP file browsing, port-forwarding UI, guided key generation (for example through `ssh-keygen`) and a dedicated SSH status bar on top of the Phase 1 host book and one-click sessions.
- **Graphics and ligature spikes:** re-evaluate Sixel / Kitty graphics and fixed-grid ligatures once NSH exposes synchronous texture upload or font-feature switches.
- **Plugin and desktop integration:** deeper workspace-template/sidebar linkage and richer session navigation.
- **Code signing improvements:** apply for open-source code-signing sponsorship (for example SignPath Foundation) if eligible so SmartScreen friction disappears without users needing to buy certificates themselves — MSIX certificate docs will be updated to reflect any future signing chain honestly.
- **ARM64 Windows native build:** add `aarch64-pc-windows-msvc` target to CI matrix once a clean GitHub-hosted or cross-compilation build pipeline is validated for `nsh` native runtime.

## Non-goals (deliberate product scope)

- **Not an Electron app:** we will not bundle Chromium or WebView2 to render terminal cells.
- **No cloud account or mandatory sync:** your settings and history stay on your machine. Export/import `config.json` manually or use any file-sync tool you trust.
- **No shell replacement:** Nori is a terminal *emulator* for PowerShell, cmd, WSL and other shells — it does not try to rewrite PowerShell's scripting language.

## v0.1.5 — Custom-drawn menus and window buttons, terminal padding, update HTTPS fix and custom mirrors (2026-12-31)

- Title-bar Shell dropdown, tab context menu and terminal context menu now share one custom-drawn `PopupMenu` overlay (icon tiles, command descriptions / "默认" badge, shortcut hints, danger tint, ↑/↓/Enter/Esc keyboard control, backdrop dismissal); title-bar `+` and `▾` form one rounded button group; minimize/maximize/close are vector-drawn.
- Fixed the non-working Close button: idle closes immediately after releasing sessions; a running foreground child opens the window-level confirmation, and confirming terminates sessions and closes while Esc cancels; `Window` close routes through `requestWindowClose()`.
- Terminal content gains padding (12/4/10/8 px left/right/top/bottom); grid rows/columns, mouse coordinates, IME anchor and preview position apply matching offsets.
- Fixed "Check for updates" failing with `no TLS backend is configured`: `http_agent()` explicitly attaches native OS TLS (Windows SChannel); About adds a "GitHub mirror" setting (prefix / `{url}` template / `latest.json` URL), with manifests and assets falling back official → custom mirror → official Pages mirror while keeping Ed25519 signature and SHA-256 verification.
- Regenerated 11 real Direct2D screenshots and synced 6 website screenshots plus `og-image.png`; App tests add window-close flow, custom menus and mirror validation/persistence, and Rust adds mirror unit tests plus a live HTTPS test.

## v0.1.6 — Lucide icons, native split dragging, installed-font picker and website alignment (2026-12-31)

- Bundled 78 official Lucide SVG icons locally (ISC license, `src/Icon.tsx` `<Image>` with `tintColor`), removing every character stand-in icon and menu first-letter tile across chrome, toolbars, menus and overlays.
- Fixed split resizing: replaced the collapsing `renderHandle` child with `ResizablePanelGroup`'s native wide hit-band handle (hover/drag accent indicator, arrow-key and double-click support); horizontal and vertical splits resize PTY grids live without respawning sessions.
- Added a DirectWrite-backed installed font picker in Settings (`FontPicker`): global search, mono/all filter, live specimen, refresh and clear search, automatic fallback chain and immediate persistence, with manual stack editing kept in a collapsible section; Rust adds three unit tests (62 total).
- Tooltips now use `nsh/base` `<Tooltip>` elements (no string tooltip warnings); toast banners set `pointerEvents: "none"` so they never intercept clicks.
- Website alignment fixes: three download buttons and link rows line up horizontally, concise link labels avoid overflow, ≤1024px no longer squeezes or orphans the third card, hero buttons share exact height. Screenshot tabs grow to 7 (`12-font-picker.png` added) from 12 real Direct2D captures, and App E2E tests grow to 13.

## v0.1.7 — Popup hover highlight, terminal arrow keys and website hero redesign (2026-12-31)

- Fixed popup menus (title-bar Shell dropdown, tab context menu, terminal context menu) lagging or missing hover highlight and leaving stale hover states under keyboard navigation: `hoverStyle` and inline backgrounds in `PopupMenu` now derive from one reactive highlight helper, keeping exactly one highlighted row across pointer and keyboard.
- Fixed arrow keys and Shift/Ctrl+arrow combinations being dropped in the terminal: key dispatch now accepts DOM spellings `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` (legacy aliases kept), with Rust encoding standard `ESC[A–D` and CSI `1;<mod>` sequences.
- Website home hero redesigned: duplicated VitePress `hero`/`features` removed and `LandingPage.vue` renders a two-column product header (badge, two-line gradient title, lead copy, three equal-height buttons, four fact chips and a real Direct2D screenshot card) on a full-bleed dotted gradient, with light/dark and Chinese/English variants; the full-width wrapper no longer relies on `100vw` negative margins, so there is no horizontal overflow under a real scrollbar.
- `App.test.tsx` grows to 15 tests (menu hover and arrow-key regressions added); 12 real Direct2D screenshots regenerated for `0.1.7`, 7 site screenshots plus `og-image.png` synced; ADR-029 and docs/guides updated.

## v0.1.8 — Cross-row terminal drag selection, in-process MSIX self-update and physical config paths (2026-12-31)

- Fixed terminal mouse drag selection freezing early: `PaneView` tracks `dragMoved`/`touchDragging`/`pageOrigin` with a unified `finishSelection()`, so `onPressUp` only finalizes a stationary click while real releases finalize via `onMouseUp`/`onTouchEnd`; mouse-type touch events are translated from page origin into terminal-local coordinates, and drags select complete multi-row text.
- Fixed MSIX self-update hanging in "updating": it now calls the Windows deployment API in-process (`PackageManager::AddPackageByUriAsync` with `ForceTargetAppShutdown`/`ForceAppShutdown`), registers `RegisterApplicationRestart` beforehand, reports deployment failures back as `error` with a reason on the About page, and percent-encodes `file:///` URIs.
- Fixed "Edit config.json" reporting a missing file in MSIX installs: `paths.rs` uses `GetCurrentPackageFamilyName` to resolve the physical `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori` paths explicitly (where Windows already virtualizes AppData), preserving legacy data and letting external Notepad open the real file.
- Rust unit tests grow to 64 (MSIX path mapping and `file:///` encoding), `App.test.tsx` grows to 16 (cross-row drag selection regression); 12 real Direct2D screenshots regenerated for `0.1.8` with 7 site screenshots and `og-image.png` synced; ADR-030 and docs/guides updated.

## v0.1.9 — Window backdrop material (Solid / Mica / Mica Alt) and corrected NSH transparency facts (2026-12-31)

- Research confirmed NSH 0.12.0 has no numeric whole-window alpha / layered-window dimming API, but publicly supports `transparent` composition and `backdrop` system materials (Windows 11 build 22621+ Mica / Mica Alt / Acrylic); ADR-013 and overly broad docs wording were corrected.
- Settings → Appearance & Fonts adds Solid / Mica / Mica Alt "Window backdrop material", persisted as `windowBackdrop` in `config.json` and applied live through `<Window backdrop>` DWM materials. In v0.1.9 terminal text, cards, menus and dialogs stayed solid; title bar, tab bar, status bar, pane headers, pane gaps and Settings/About canvases revealed the material.
- Rust reads the Windows build to gate 22621+ support, disabling material choices and falling back to solid on older systems; `windowOpacity` remains only as a legacy compatibility field.
- Rust unit tests grow to 66, `App.test.tsx` to 17; 12 real Direct2D `0.1.9` screenshots are regenerated and 7 site screenshots plus `og-image.png` synced; ADR-031 and bilingual docs/guides updated.

## v0.1.11 — MSIX self-update URI fix, global window material and flicker-free switching (2026-12-31)

- Fixed MSIX self-update reporting `MSIX 更新包地址无效 ... HRESULT 0x80070057` after a successful download and signature check: `fs::canonicalize()` returns `\\?\C:\...` verbatim paths on Windows, and the old `path_to_file_uri()` treated `?` as a UNC host and encoded it as `file://%3F/C:/...`. The encoder now strips `\\?\` (and maps `\\?\UNC\` back to `file://server/share/...`) while keeping percent-encoding for spaces, `#` and non-ASCII.
- **Global window backdrop material**: the material no longer stops at the chrome — `TerminalSurface` adds a `transparentBackground` prop (Rust `transparent_background`) that skips the opaque canvas background fill while a material is active, and the `term-input` host turns transparent too, so Mica / Mica Alt shows from the title bar all the way through the terminal body. Settings cards, menus, the command palette and dialogs stay solid for readability.
- **Fixed background flash when switching back to solid**: `store.ts` turns `materialActive` and `windowBackdropAttr` into controlled signals staged by `syncWindowBackdrop()` (attach the backdrop first then make surfaces translucent when entering a material; repaint opaque surfaces first then remove the backdrop 60 ms later when returning to solid; rapid switches cancel the pending timer and re-plan). This removes the black/underlying flash while NSH's composed window tears down its backdrop.
- **Fixed lingering Nori processes after closing the main window**: the main window's `Window.close()` is an application-level desktop command and was rejected by the core's access check because `nsh.json`'s `capabilities` lacked `"application": true` (the app log records `the application (...) is not granted`), so the `<Window>` root was never removed and the window was only hidden; NSH's JS app core also defaults `quitMode` to `explicit`, leaving the windowless event loop alive and accumulating `Nori.exe` processes. `nsh.json`'s `capabilities` now adds `"application": true` and `application.quitMode: "lastWindowClosed"`: closing the main window (title-bar close button, system `WM_CLOSE`, error-fallback close) cleans up sessions, removes the window root and emits `DesktopCommand::Quit`. `verify-local-packages.ps1` adds a real check: launch the portable build, post `WM_CLOSE`, assert exit within 5 seconds.
- Added a real `fs::canonicalize()` regression test plus `\\?\` / `\\?\UNC\` cases; Rust unit tests grow to 67; `App.test.tsx` stays at 17; 12 real Direct2D `0.1.11` screenshots are regenerated and 7 site screenshots plus `og-image.png` synced; ADR-032, ADR-033 and ADR-034 plus bilingual docs/guides updated.
- **MSIX 0.1.9 users must manually install 0.1.11 once**: the defect lives in the 0.1.9 updater itself; in-app self-update works normally afterwards. Inno installs and portable zips are unaffected.
