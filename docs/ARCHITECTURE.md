# Nori — Architecture

## Overview
Nori is a native Windows terminal emulator built on **NSH 0.12.0 (Native backend)**:
- **Shell UI (TypeScript / TSX)**: `App.tsx` and `src/*.tsx` run in NSH's QuickJS runtime on the Win32 native host. No React, no DOM — NSH `signal` / `computed` / `effect` reactive graph and native Win32 controls (custom-drawn `<View>`, `<Text>`, `<Scroll>`, native `<Input>` from `nsh/base`, native `Menu.popup` from `nsh/desktop`).
- **Core engine (Rust `nshm` extension)**: `ext/nori-native` compiles into the Windows runner and links directly with the Win32 app host. Responsible for ConPTY, VT parsing, screen grid, scrollback, encoding, key/mouse encoding, Direct2D terminal canvas rendering, configuration & path resolution, process-tree monitoring, Explorer context-menu registration and signed self-update.

## Module map
```
App.tsx                        Thin entry: <Window id="main"> -> <NoriApp/>
src/
  store.ts                     Global signals: tabs, activeTab, panes, config, theme, overlays, sessions
  theme.ts                     UI design tokens + theme resolution (system/light/dark + 8 palettes)
  actions.ts                   Commands invoked by palette, shortcuts, menus and buttons
  components.tsx               Reusable primitives (Btn, IconBtn, Toggle, Slider, Pill, ModalCard)
  TabBar.tsx                   Custom title-bar tabs, new/split buttons, window controls, update badge
  SplitPanes.tsx               Recursive binary split renderer, draggable dividers, terminal panes + IME proxy
  TerminalPane.tsx             TerminalSurface + invisible IME/key proxy + exit overlay + paste bar + search bar
  Overlays.tsx                 Command palette, Settings center, About & Updates modal, Welcome card, Confirm dialog
  bridge.ts                    Test/automation bridge (enabled only when bridge env/path is present)
ext/nori-native/src/
  lib.rs                       native_module registration, .CRT$XCU early logger/path setup
  paths.rs                     AppPaths (portable vs standard), pure resolution logic
  config.rs                    AppConfig, Profile, defaults, corrupt-config recovery, atomic JSON save
  grid.rs                      Cell, Row, Grid (primary/alt, scrollback ring, cursor, SGR, wide chars, resize reflow, selection, search)
  vt.rs                        Streaming VT/ANSI state machine (Ground/ESC/CSI/OSC/DCS...), OSC 7 / OSC 9;9 / OSC 52
  encoding.rs                  UTF-8 streaming, GBK (CP936), Auto detection, input encoding
  keys.rs                      Keyboard & mouse escape sequence encoding (xterm modifiers, SGR mouse)
  pty.rs                       Windows ConPTY spawn/read/write/resize, process tree snapshot & termination, profile detection
  session.rs                   Session registry, frame metadata, scroll offset, paste queue, search/selection ops
  split_tree.rs                Pure binary split tree operations + neighbor focus navigation
  surface.rs                   #[component] TerminalSurface: Direct2D canvas renderer + 16ms generation timer
  updater.rs                   Ed25519/SHA256 manifest verification, download, staging, per-channel apply
  sys.rs                       HKCU Explorer context menu toggle, diagnostics, app version from app.json
```

## Concurrency & backpressure model
1. Each PTY session owns a reader thread blocked on `ReadFile` of the ConPTY output pipe.
2. Each `ReadFile` batch (up to 64 KiB) is decoded via the profile's streaming decoder and passed through the VT parser into the `Grid` under a short `Mutex` lock. High-volume output is coalesced naturally: the UI never queues per-byte messages.
3. The grid stores a bounded scrollback (`VecDeque<Row>` capped at `scrollbackLines`, default 10,000), keeping memory bounded under 100,000+ line floods.
4. A monotonic `generation: AtomicU64` increments on any visual change. `TerminalSurface` runs a 16 ms `set_interval` (owner-scoped to the component lifetime) that repaints only when `generation` or cursor blink phase changes.
5. User keystrokes travel through a tiny proxy `<View>` → `Term.writeKey(...)` or `Term.writeText(...)` → immediate `WriteFile` on the PTY input pipe (serialized under a write mutex). Escape-sequence encoding for special keys happens in Rust (`keys.rs`).
6. TSX polls session metadata (`Term.getMetaJson(sessionId)`: title, cwd, foreground process, running state, exit code) on a 250 ms interval for **visible tabs only** to update tab labels and status bar.

## Rendering pipeline
- `TerminalSurface` mounts `canvas(painter)` filling its parent. `.on_layout` computes integer `cols` and `rows` from measured cell size and calls `ResizePseudoConsole` (debounced by dimension change check).
- Each frame draws:
  1. Solid terminal background.
  2. Per-row background spans (grouping adjacent cells with identical resolved background colors).
  3. Search match highlights and active selection highlight.
  4. Text runs grouped by (foreground, bold, italic) — drawn at exact `col * cellWidth` x-positions using CSS font shorthand with weight/style modifiers, allowing DirectWrite font fallback for CJK and emoji. Wide characters occupy 2 cells (`width = 2` lead cell + `width = 0` continuation cell).
  5. Underline / strikethrough strokes, cursor (block / bar / underline, hollow when unfocused), inline IME composition string with underline, visual bell flash.

## Verification & test strategy
- **Pure Rust unit tests** (`cargo test` in `ext/nori-native`): VT sequences, 24-bit/256-color SGR, CJK width and combining marks, scroll regions, alternate screen, reflow, GBK/UTF-8 split-chunk decoding, keys/mouse encoding, split tree invariants, config corrupt recovery, portable path resolution, Ed25519 + SHA256 positive and negative verification, per-channel update plan builders.
- **NSH headless tests** (`nsh test`): Rust crate tests + TSX unit tests (pure logic helpers, split tree integration via `Term` module in non-`--target` runner).
- **Windows offscreen Native E2E** (`nsh test --target windows --headless`):
  - App runs on real Win32 host with real `nori-native` and real Direct2D composition (window kept offscreen and unfocused — never disturbs the user).
  - Test script communicates with the running app through an explicit file-bridge directory passed via `NORI_TEST_BRIDGE` env: test writes command JSON, app's Rust-side bridge handler executes real `Term` operations and writes result JSON.
  - `app.screenshot("docs/screenshots/...")` captures real Direct2D-rendered frames (dark, light, narrow 700×500, splits, palette, search, settings, about, paste confirmation, TUI).
- **Packaging & self-update E2E scripts** (`scripts/`):
  - Portable `.zip` extracted into `C:\dev\...` run with `portable.flag` to assert `%APPDATA%` untouched and `data\` used.
  - Inno installer installed into temp dir with `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=...`, run, HKCU registry verified, then uninstalled `/VERYSILENT` and registry/shortcuts checked clean.
  - Local `127.0.0.1` HTTP server hosts signed `0.1.1` manifest and packages; `0.1.0` portable updates and restarts into `0.1.1` with `data/` preserved; byte-flipped package and bad signature rejected without modifying original.