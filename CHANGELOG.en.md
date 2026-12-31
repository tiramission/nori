# Changelog (English)

> Secondary English edition. The primary Chinese changelog is [CHANGELOG.md](CHANGELOG.md).

All notable changes to **Nori** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.9] - 2026-12-31

### Added
- **Window backdrop material (Solid / Mica / Mica Alt)**: research confirmed that NSH 0.12.0 has no numeric whole-window alpha / layered-window dimming API, but it does expose `WindowAttributes.backdrop` (`"window"` → DWM `DWMSBT_MAINWINDOW` Mica; `"sidebar"` → `DWMSBT_TABBEDWINDOW` Mica Alt) and `transparent` composition windows. Settings → Appearance & Fonts gains a three-card "Window backdrop material" control with previews, selected state and an honest Windows 11 build 22621+ note. `AppConfig.windowBackdrop` (`"solid"` default / `"mica"` / `"mica-alt"`, normalized by Rust `sanitize()`) drives the reactive `<Window backdrop={windowBackdropAttr()}>` NSH attribute. While a material is active the window root becomes transparent and only title bar, tab bar, status bar, pane headers, pane gaps and Settings/About canvases reveal the system material at 0.72–0.78 alpha; terminal text canvases, input cards and dialogs stay opaque for legibility and contrast. The legacy `windowOpacity` field stays in `config.json` for compatibility but no longer has adjustable semantics. `ext/nori-native` adds `sys::windows_build_number()` / `sys::window_backdrop_supported()` (reads `CurrentBuildNumber` under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion`, threshold 22621) and exposes `backdropSupported` in the config-state JSON; older Windows builds fall back to solid and disable the Mica choices instead of showing a no-op switch. Switching applies immediately, atomically writes `config.json` and raises a toast.

### Documentation and review corrections
- **Accurate NSH transparency wording**: ADR-013, README/STATUS and the website features/FAQ/configuration guides previously implied that NSH has no window transparency at all. They now state precisely that NSH 0.12.0 lacks numeric 0–100% whole-window alpha, while offering `transparent` boolean composition, `backdrop` system materials (Mica / Mica Alt / Acrylic) and view-level translucency/`opacity`; Nori uses the official `backdrop` capability for its window material and removes the old fixed 100% static note from the System tab.

### Tests and screenshots
- **Rust**: new `window_backdrop_defaults_sanitizes_and_keeps_legacy_opacity_field` config test (legacy `windowOpacity`-only config still loads, invalid materials normalize to `solid`) and `windows_backdrop_support_follows_22621_build_threshold`; **66 passed / 0 failed / 1 ignored**.
- **Native E2E**: `App.test.tsx` adds `window backdrop setting persists, updates the settings UI and resets to solid` (default `solid`, three material cards present, old static opacity note gone from the System tab, `mica-alt` and `solid` persist to disk); **17 passed / 0 failed**.
- **Real Direct2D screenshots**: `NativeShot.test.tsx` regenerates 12 screenshots with `0.1.9` and `66 Rust unit tests · 17 Native E2E tests` (including `08-settings-light.png` showing the new window backdrop card together with theme cards and the start of typography); 7 screenshots plus `og-image.png` are synced to the website; ADR-031 added and bilingual README/STATUS/ARCHITECTURE/DECISIONS/website guides updated.

## [0.1.8] - 2026-12-31

### Fixed
- **Mouse drag could not select full terminal text**: `src/PaneView.tsx` treated `onPressDown`/`onPressUp` as the whole selection lifecycle, but on the real NSH host a mouse drag also emits mouse-type touch events (`onTouchStart/Move/End`, with coordinates relative to the hit child canvas) and `onMouseMove` (`pressedButton="left"`), and NSH fires `onPressUp` early once the drag passes the press slop. The old `onPressUp` unconditionally called `Term.selectionEnd()`, which clears `sel_anchor` in Rust, so every later `selectionUpdate` was ignored — the selection froze after a few characters and could never span rows. The pane now tracks `dragMoved`, `touchDragging`, a measured `pageOrigin` (converting touch `pageX/pageY` into terminal-local coordinates) and a single `finishSelection()`: `onPressUp` only finalizes a plain click without movement, while real releases finalize via `onMouseUp` / `onTouchEnd` / `onTouchCancel`; `onMouseMove` also finalizes when the view is re-entered with no button held after a release outside the view. Double-click word selection and Shift extension reset the drag state. A headless regression test drags across several rows, asserts complete 36-character rows and checks Escape clears the selection.
- **MSIX self-update stuck in "updating" without installing**: the MSIX branch in `ext/nori-native/src/updater.rs` launched a hidden PowerShell child to run `Add-AppxPackage -Path <staged>.msix` and returned immediately. The child inherits the current package identity, so Windows deployment rejects the package as in use, while the main process neither waited for a result nor exited — the UI stayed in `applying` ("Installing update…") forever. Following Microsoft's non-Store MSIX update guidance, the app now calls the deployment API in-process: `RegisterApplicationRestart(null, 0)` first (required for non-UWP packaged apps to relaunch after a forced shutdown), then `PackageManager::AddPackageByUriAsync` with `AddPackageOptions` (`ForceTargetAppShutdown` / `ForceAppShutdown`) to install the verified local `.msix` (`path_to_file_uri` percent-encodes spaces, `#`, non-ASCII bytes and handles UNC paths), synchronously waits on the `IAsyncOperationWithProgress` and inspects `DeploymentResult.ErrorText/ExtendedErrorCode`. Any failure is written to the update state as `error` and shown on the About page (`更新失败：…`) instead of hanging; success exits through the existing cleanup path (or Windows terminates and restarts the app). `build_msix_script` is removed and the `UpdatePlan::MsixPackageUpdate` contract is unchanged.
- **"Edit config.json" reported a missing file in MSIX installs**: packaged desktop-bridge apps have `%APPDATA%\Nori` / `%LOCALAPPDATA%\Nori` writes transparently virtualized into `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`, but Settings passed the logical `%APPDATA%\Nori\config.json` path to external `notepad.exe`, which has no virtualized view and therefore cannot find the real file. `ext/nori-native/src/paths.rs` adds `resolve_with_msix()` and `sys::package_family_name()` (`GetCurrentPackageFamilyName`): when non-portable and running with package identity, config/session, logs and cache resolve directly to those physical `LocalCache` paths. Settings shows the real path and Notepad opens the same file as the packaged app; unpackaged standard and portable resolution is unchanged, and legacy MSIX data already lives at the same physical location so it is reused seamlessly.

### Changed
- **Update status copy**: the About page's `applying` text is now "正在安装更新，应用将自动重启…" and the `error` prefix is the more general "更新失败：" (covering deployment rejection and download/verification failures).
- **Tests and screenshots**: two new Rust unit tests (`paths::tests::msix_mode_resolves_physical_localcache_paths`, `updater::tests::msix_file_uri_encodes_local_paths`; **64 passing**, 1 pre-existing ignored); `App.test.tsx` adds the "mouse drag selects text across multiple terminal rows and Escape clears it" regression (**16 Native E2E tests**); `testBridge.ts` adds `selection` / `clearSelection` test actions. `NativeShot.test.tsx` regenerates 12 real Direct2D screenshots with `0.1.8` and the `64 Rust unit tests · 16 Native E2E tests` self-check line; 7 screenshots plus `og-image.png` are synced to the website; ADR-030 and docs/guides updated.

## [0.1.7] - 2026-12-31

### Fixed
- **Popup menu hover highlight lag**: the shared `PopupMenu` (`src/PopupMenu.tsx`) for the title-bar Shell dropdown, tab context menu and terminal context menu wrote a dynamic inline `backgroundColor` alongside a fixed `hoverStyle={{ backgroundColor: "transparent" }}`. NSH applies `hoverStyle` over inline styles: on pointer enter `onMouseEnter` moved `focusIndex`, the previous row lost its inline highlight, and the new row was covered by the transparent `hoverStyle` — no row appeared highlighted while the pointer rested on it, and keyboard ↑/↓ navigation left stale hover states. A single `highlightBg()` (accent for normal items, danger for destructive ones) now drives both `hoverStyle` and inline `style`; hover highlights immediately and clears the previous row, and pointer/keyboard always share exactly one highlighted row.
- **Terminal ignored arrow keys**: `SPECIAL_KEYS` in `src/PaneView.tsx` only listed short aliases (`"up"`, `"down"`, `"left"`, `"right"`), while NSH `KeyEvent.key` uses DOM spellings (`"ArrowUp"`, `"ArrowDown"`, `"ArrowLeft"`, `"ArrowRight"`). Arrow keys (including Shift/Ctrl combinations) were silently dropped. The four DOM spellings are now included while keeping the legacy aliases; Rust `encode_key` emits `ESC[A/B/D/C` and CSI `1;<mod> A` sequences for modified arrows. Home/End/PageUp/PageDown/Insert/Delete/F1–F12 paths are unchanged.

### Changed
- **Website home hero redesign**: `website/index.md` and `website/en/index.md` drop the duplicated VitePress default `hero` / `features` frontmatter, and `LandingPage.vue` renders a complete product header: a version badge, a two-line gradient headline, a value proposition, three equal-height aligned action buttons (Windows installer, portable `.zip`, documentation) and four fact chips on the left; a real Direct2D screenshot (`01-hero-dark.png`) with caption on the right. Full-bleed dotted gradient background, dedicated light/dark palettes and Chinese/English copy; two columns at ≥1240px with buttons aligned to the title on one baseline, centered single column at ≤1239px, full-width stacked buttons at ≤640px. The home content wrapper is now full-width so sections own their max width, eliminating the 8px horizontal overflow caused by `100vw` negative margins under a real scrollbar.
- **Tests and screenshots**: `App.test.tsx` grows to **15 Native E2E tests** (two new regressions: immediate popup hover highlight with a single highlight under keyboard navigation; arrow keys and Shift/Ctrl combinations delivered as correct escape sequences). `NativeShot.test.tsx` keeps 6 tests and regenerates 12 real Direct2D screenshots with `0.1.7` and the `15 Native E2E tests` self-check line; 7 screenshots plus `og-image.png` are synced to the website. ADR-029 and docs/guides updated.

## [0.1.6] - 2026-12-31

### Added
- **Dedicated vector icon set (Lucide, ISC license)**: 78 official Lucide SVGs vendored in `assets/icons/lucide/` (with `LICENSE`) and rendered by a single `src/Icon.tsx` `<Image>` component with theme `tintColor` (no text nodes; accessible names stay on host buttons). Replaces every character/text stand-in across the title bar, toolbar, tabs, pane headers, command palette, search bar, paste/close dialogs, toast status glyphs, About back/update states, settings tabs/themes/presets/actions and menu items. Menu items use real icons in a 26px icon column instead of first-letter blocks from label text.
- **Installed-font picker (`src/FontPicker.tsx`)**: Settings → Appearance adds a visual font selector backed by DirectWrite system font collection enumeration in Rust (`Term.installedFontsJson()` returning `{ family, monospace }`). Symbol/icon fonts and vertical `@` aliases are filtered out; monospace detection combines `IDWriteFont1::IsMonospacedFont` with known CJK fixed-width families. Supports live search (non-empty queries search all installed fonts regardless of the mono filter), mono/all toggle, live specimen preview, refresh, clear-search, empty state, and a 64-row render cap. Picking a family appends the Latin/CJK fallback chain (`Consolas, Cascadia Mono, Microsoft YaHei, monospace`), applies immediately to all panes and persists to `config.json`. Presets stay one click away and manual font-stack editing moves into a collapsible "Advanced" section. Three Rust unit tests added (62 passing total).
- **Element tooltips**: `tip(text, placement)` in `src/ui.tsx` wraps hints in `nsh/base` `<Tooltip>` elements for window buttons, toolbar, pane headers, search bar and font controls — eliminating string-`tooltip` runtime warnings.

### Changed
- **Draggable split dividers**: `src/SplitTreeView.tsx` drops the custom `renderHandle` percentage-sized child `View` (mounted inside a holder with no cross-axis size constraint, collapsing to 0×0 and becoming unfindable/unreliable to grab) and uses `ResizablePanelGroup`'s native handle band via `handleAccessibilityLabel`, `handleClass` and `handleThumbClass` (a 3px accent indicator appearing on hover/drag). The native band provides a wide hit area, `role="splitter"`, touch capture, resize cursors, arrow-key stepping and double-click reset. `onResize` writes clamped ratios (0.15–0.85) through `Term.splitTreeRatio` into the split tree, resizes grids/PTYs live and persists the workspace without respawning shells. E2E covers real mouse drags in both `row` and `column` directions with strict ratio and `cols`/`rows` growth assertions.
- **Menus and popovers**: shell profiles map to semantic Lucide icons via `profileVisual` (PowerShell/WSL/cmd/Python/etc.) instead of first-character tiles; menu item labels stay pure text.
- **Non-blocking toasts**: `ToastBanner` sets `pointerEvents: "none"` on both its positioning wrapper and card while keeping `role="status"`, so bottom toasts never intercept clicks on settings controls underneath.
- **Website layout alignment**: download card footers pin to the bottom (`margin-top: auto`) so all three primary download buttons and secondary link rows line up horizontally regardless of description line counts; English secondary links use concise labels with full filenames in `title` to prevent nowrap overflow; at ≤1024px download cards collapse straight from 3 columns to one clean column (no orphaned 2+1 wrap and no cramped secondary links), while 6-item feature pillars and shortcut grids use 2 columns at ≤1024px; hero buttons share an exact 46px height and stack full-width on phones. A 7th screenshot tab shows `12-font-picker.png`, and feature/pillar copy reflects Lucide icons, split dragging and the font picker.
- **Tests and screenshots**: `App.test.tsx` grows to **13 Native E2E tests** (stricter bidirectional split-drag assertions plus an icon/menu/FontPicker test); `NativeShot.test.tsx` grows to **6 tests and 12 real Direct2D screenshots** (including `12-font-picker.png`), with 7 screenshots plus `og-image.png` synced to the website. Docs and ADR-027 updated.

### Fixed
- Fixed split dividers failing to resize panes because the custom handle collapsed to 0×0.
- Fixed `` `tooltip` takes an element `` warnings and missing hover hints caused by string tooltips.
- Fixed bottom toast banners intercepting clicks on settings controls.
- Fixed the orphaned third download card at 901–1024px and stair-stepped download buttons on desktop.

## [0.1.5] - 2026-12-31

### Added
- **Unified custom-drawn popup menus** (`src/menu.ts`, `src/PopupMenu.tsx`): the title-bar Shell dropdown, tab context menu and terminal pane context menu share one `PopupMenuHost` overlay with rounded card, icon tiles, shell command descriptions / "默认" badge, shortcut hints, danger tint, disabled states and hover/active/focusVisible feedback; supports ↑/↓ wrap navigation, Enter activation, Esc / backdrop click / right-click dismissal, and clamps to window bounds. Copy is disabled when there is no selection. Removes `nsh/desktop` `Menu.popup` usage so no native white menu appears in dark themes.
- **Custom GitHub mirror on the About page**: new `updateMirrorUrl` setting (`src/types.ts`, `ext/nori-native/src/config.rs`) with an About-page input plus save / clear / restore-official buttons. Accepts an `https://` mirror prefix (e.g. `https://ghproxy.net/`, trailing `/` added automatically), a URL template containing `{url}` (original URL percent-encoded), or a full `latest.json` manifest URL. Invalid values are rejected on save with a Chinese message; explanatory copy notes signature verification and that changes apply on the next update check.
- **Live HTTPS regression test**: Rust test `updater::tests::live_https_fetch_uses_system_tls_backend` (`#[ignore]`, run manually to verify system TLS and the Pages manifest).

### Changed
- **Title bar and window buttons**: `+` and the dropdown arrow now form one rounded button group ("新建" text and arrow hide on narrow windows); minimize / maximize (restore) / close are vector-drawn geometry buttons with consistent hover and keyboard focus feedback; Close is danger-tinted on hover with contrast text; maximize/restore icon follows window mode.
- **Window close flow**: `Window` sets `closeOnPress={false}` and routes `onClosePress` → `requestWindowClose()`. When idle it releases sessions then calls `w.close()`; when a foreground child process is running it opens the window-level confirmation ("退出 Nori 并终止运行中的任务？") — cancel keeps processes alive, confirm releases sessions and closes the window. `registerMainWindow()` keeps the main window reference so close callbacks no longer depend on `currentWindow()`.
- **Terminal breathing room**: `term-input` adds 12/4/10/8 px left/right/top/bottom padding so Direct2D text no longer touches pane borders; `fitGrid` computes rows/columns from the padded area minus scrollbar width, and `posToCell`, `updateImePosition` and the IME preview apply the same offsets.
- **TLS backend for update requests**: `http_agent()` explicitly attaches a `ureq::native_tls::TlsConnector` (Windows SChannel), fixing `Unknown Scheme: cannot make HTTPS request because no TLS backend is configured` caused by `ureq 2.x`'s `native-tls` feature shipping only the adapter.
- **Multi-source update fallback**: manifests are tried in order official primary → custom mirror → official Pages mirror (deduplicated); assets are tried in order manifest URL → custom mirror rewritten URL. Each source downloads to `.part` and verifies size and SHA-256; failures remove temp files and record reasons, and all-failed errors aggregate Chinese messages. Ed25519 manifest signature and asset hash semantics are unchanged.
- **Docs**: README, architecture, ADR-026, configuration reference and the Updates & Privacy guide (Chinese and English) describe custom menus, terminal padding, TLS fix and mirror forms.

### Fixed
- Fixed the title-bar Close button doing nothing (previously relied on `currentWindow()` and the default `Window` close path; the confirmation dialog's window branch closed sessions but never the window).
- Fixed "Check for updates" always failing with `no TLS backend is configured` for both primary and Pages mirrors.
- Fixed terminal text touching the top/left pane borders in light and dark themes.
- Fixed inconsistent title-bar `+`/`▾`, Chinese toolbar actions and window button proportions/icons, and native white Shell dropdown / terminal context menus.

## [0.1.4] - 2026-12-31

### Added
- **Unified design-system primitives** (`src/ui.tsx`): `Btn` (primary / secondary / ghost / danger / dangerGhost), `IconBtn`, `ToolButton`, `Badge`, `Kbd`, `ToggleSwitch`, plus `withAlpha`, `luminance`, `contrastRatio`, `contrastText` helpers. Buttons, theme cards, settings tabs, tabs, switches and overlays share hover/active/`focusVisible` states and accessible labels with Enter/Space activation.
- **WCAG AA contrast guard**: adjusted UI colors of all eight themes in `themes/palettes.json` and added the Rust test `every_palette_ui_meets_wcag_aa_text_contrast` asserting 16 foreground/background pairs per theme (body text ≥ 7:1, muted & semantic colors ≥ 4.5:1); `contrastText()` picks accent/danger button foregrounds automatically.
- **Diagnostics & semantic status**: About parses raw `transportInfoJson` into Chinese transport/fallback blocks with badges; update states are tinted by meaning; config notice gets warning tint and accent bar; toasts carry info/success/warning/error tones with a dot prefix.
- **Chinese-first docs & release template**: `README.md`, `STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md` are now Chinese primary with secondary `*.en.md` editions cross-linked at the top; `scripts/make-release-notes.mjs` emits Chinese-first release notes with a collapsed English summary from `CHANGELOG.en.md`; added ADR-025.

### Changed
- **Title bar, toolbar & status bar**: toolbar actions renamed from `>_` to clear Chinese labels (分屏 / 命令 / 搜索 / 设置 / 关于) with dividers; icon buttons with hover feedback and contrasting close-button hover; tab selection and close are sibling buttons; home-directory tabs show profile name, others show directory leaf; status bar 26px at 11px with separators and `~` for home in narrow windows.
- **Command palette**: resets selection on every open, scrolls the selected row into view during keyboard navigation, 56px rows, result count, footer shortcut hints, empty-state guidance, query cleared on close.
- **Search bar**: fixed 46px count column (danger tint at zero results), 26px buttons with hover/active states and accessible labels, separator.
- **Paste guard**: centered 680px card with total lines and target shell badges, 3-line preview with real line breaks (`paste_preview` keeps `\n`, expands tabs, trims trailing blank lines, caps at 220 chars with `…`), `Esc` hint.
- **Close confirmation dialog**: backdrop click cancels; automatic contrast on danger button.
- **Welcome card**: keycap grid for four shortcut groups; dismiss button retained.
- **Settings**: 176×92 theme cards with `role="radio"`, 5+4 grid, 2px accent selection border and contrast check, contrast-safe card titles, WCAG note; `ToggleSwitch` replaces bare View; profile encoding becomes utf8 / gbk / auto segmented control; default profile no longer renders a useless "set default" button; inset add-profile card; design-system buttons with focus/hover/active states.
- **About**: re-laid-out cards and hero; buttons keep natural width; three inset diagnostic blocks; repository and website links added.
- **Panes & splits**: 30px pane header, 17px warning badge for pipe fallback; IME strip with accent dot and label; exited placeholder is a full-overlay centered 420px card with exit-code badge, "重启 Shell" primary and "关闭面板" buttons; 2px divider grip line.
- **Empty/error states**: 500px no-session card with badge and primary/secondary buttons; error fallback uses focusable design-system buttons.
- **Website**: unified CTA contrast variables and `:focus-visible` rings; proper `tablist`/`tab`/`tabpanel` semantics with arrow/Home/End keys; versioned asset, `SHA256SUMS.txt` and `Nori.cer` links per download card; full-width mobile buttons and `prefers-reduced-motion`; doc links focus rings and wrapping.

### Fixed
- Close button hover no longer drops icon contrast on red background.
- Theme card height/selection consistency and title contrast on Solarized Light / Tokyo Night.
- About buttons no longer stretched to full row and raw JSON no longer exposed.
- Command palette selection leaking across opens; search count jitter; missing `focusVisibleStyle` on custom buttons.
- About fallback reason no longer repeats the Win32 error code (`windows::core::Error` already renders `(0x…)`).

## [0.1.3] - 2026-12-31

### Changed
- **Session restore reliability**: restored tabs and split panes now reserve fresh `tN`/`pN` ids (previously the first new tab reused `t1` and could collide with restored keys/pane ids), duplicate restored ids are re-generated, and each saved tab is restored independently so one malformed or unspawnable tab is skipped (with its partial sessions closed) instead of discarding the whole workspace.
- **Scrollback limit applies live everywhere**: reloading config from disk now updates the scrollback limit of already-running sessions, matching the immediate-apply behavior of the Settings button and of saving config; UI ranges now match Rust exactly (font 8–48 px, line height 1.0–2.2, scrollback 100–200000, zoom 8–48).
- **Config sanitization**: `AppConfig::sanitize` trims profile fields, drops empty commands/duplicate ids, falls back to auto-detection when all profiles are invalid, canonicalizes encoding aliases (`UTF-8`/`GB2312`/`cp936` → `utf8`/`gbk`/`auto`), and resets unknown theme ids to `system`.
- **Settings polish**: Settings and About content columns are centered on wide windows; "立即检查更新" opens the About/update page instead of only showing a toast; About promotes the correct apply-update action; title-bar tabs clip cleanly instead of overlapping the toolbar when many tabs are open.
- **Keybinding validation**: the shortcuts JSON editor now rejects unknown actions, malformed strokes (for example `crtl+shift+t`) and duplicate bindings with a specific inline error; an empty string disables a binding; saving normalizes the draft back to the persisted config.
- **Profile creation**: startup arguments support single/double quotes and backslash escapes (quoted values stay one argument); encodings are validated and normalized (`utf8`/`gbk`/`auto` aliases accepted, unsupported values rejected); non-ASCII profile names get a safe `custom-shell-…` id.
- **Paste guard safety**: the confirmation bar names the target shell, switching tabs/panes, splitting or closing the target cancels and discards the pending paste, and a new paste supersedes an older pending confirmation instead of leaving content buffered.
- **Search bar state**: reopening search re-applies the previous query and count instead of leaving stale results; switching tabs closes the bar and clears highlights properly.
- **Docs accuracy**: fixed scrollback export extension (`.txt`), status-bar transport labels in FAQ (`管道后备` / `ConPTY`), documented new UI ranges, quoted args, binding validation and paste-guard context cancellation.

### Fixed
- **Failed shell restart no longer bricks a pane**: the replacement process is spawned before replacing the live session, so if the profile/executable fails the current shell stays alive and usable.
- **Settings toasts**: reset/reload/apply-display/default-profile/add-profile no longer overwrite error or accurate messages with a second unconditional success toast; appearance/keybinding drafts re-sync after reset or disk reload so a later "apply" cannot write stale values back.
- **Close-confirmation modal keyboard trap**: Escape cancels and Enter confirms while the terminal has keyboard focus; terminal key presses are no longer leaked to the shell and global shortcuts are suspended while the modal is open.
- **Minor reliability**: status bar shows `—` instead of `undefined×undefined` when metadata lacks grid size; unknown `theme:` command-palette ids are rejected with a Chinese toast instead of saving an unknown theme.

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