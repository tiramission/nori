# Nori Project Status

Last updated: 2026-12-31

This file tracks verified milestone and acceptance evidence for **Nori 0.1.7** (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, site `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

> Chinese is the primary edition; see [STATUS.md](STATUS.md).

## Milestones

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: independent brand Nori (`assets/icon.svg`), `nsh.json` ID `io.github.tiramission.nori` (`0.1.7`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–029 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport, VT/ANSI parser, screen grid and 50k scrollback, CJK wide chars and combining marks, UTF-8/GBK/auto streaming decoder, key/mouse encoding, split-tree state machine, config persistence and `portable.flag`, structured logging, Ed25519 manifest + per-asset SHA-256 signed self-update with rollback, explicit Windows SChannel TLS connector on `ureq`, `updateMirrorUrl` mirror rewriting/multi-source fallback, and DirectWrite installed-font enumeration (`installed_fonts_json()` / `font_install`). 0.1.7 makes no Rust product-logic changes (version bump only); arrow keys reuse existing `keys.rs::encode_key` support for `arrowup`/`arrowdown`/`arrowleft`/`arrowright`.
- [x] **Phase 2 — TSX workbench shell**: title bar, tabs, recursive split panes with draggable dividers, terminal pane, command palette, search bar, paste guard, close dialog, settings center, About/updates page, welcome card, session restore and error fallback. 0.1.5 added custom-drawn menus, vector window buttons, terminal padding and About mirror settings; 0.1.6 added Lucide icons, native split handles, the installed-font picker, element tooltips and click-through toasts; 0.1.7 fixes popup hover highlighting (single reactive highlight helper driving both `hoverStyle` and inline backgrounds, so pointer and keyboard always share exactly one highlighted row) and DOM-spelled arrow-key delivery (`ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`), and redesigns the website home hero as a custom two-column header (duplicated VitePress default `hero`/`features` removed; full-width wrapper no longer overflows horizontally).

## Local verification (0.1.7)

- `nsh check --format json`: **`ok: true, errors: 0, warnings: 0`**, exit 0.
- `cargo fmt --all -- --check`: passed (exit 0).
- `cargo clippy --all-targets -- -D warnings`: passed with 0 warnings (exit 0).
- `cargo test` (`ext/nori-native`): **62 passed, 0 failed, 1 ignored** (exit 0).
- `nsh test App.test.tsx --reporter default`: **15 passed, 0 failed** (3m 18s, local pipe-fallback). Two new regression tests:
  - popup hover highlight: in the title-bar Shell dropdown and terminal context menu, hovering a row highlights it immediately and clears the previous row; pressing ↓ while the pointer stays over another row keeps only the keyboard target highlighted; Esc closes normally;
  - arrow keys: a temporary raw-stdin node probe profile observed distinct non-empty escape sequences for ↑/↓/←/→, Shift+↑, Ctrl+↑, Home and PageUp (`1b5b41`/`1b5b42`/`1b5b44`/`1b5b43`, `1b5b313b3241`, `1b5b313b3541`, `1b5b48`, `1b5b357e`).
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`: **6 tests passed, 0 failed** (1m 58s), regenerating 12 real Direct2D screenshots (`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`). Visually inspected 01/09/10/12: hero shows `Nori 0.1.7` and `62 项 Rust 单元测试 · 15 项 Native 端到端测试`, About shows `版本 0.1.7 · build 1` and `nori-native 0.1.7`, narrow window shows `Nori 0.1.7`, FontPicker renders correctly. The 7 website screenshots and `og-image.png` were synced and SHA-256 verified byte-identical: `01-hero-dark.png` / `og-image.png` `b3744adeb4d4166d9b23791580e5bc41e49706b21bba952db77ab32ebfe792be`, `02-splits-tabs.png` `142f17aa76f1eb2b83aa7d63fd14e3a6dbbde5d7010a95cd9dcf825da194c341`, `05-paste-confirm.png` `34784fb69ce2b1b05e5da8699570d767dd3badfdf7e4a110c256639241b51b2d`, `07-command-palette.png` `edee3404b8ea0aa7f8ca2bebc20215b3762d685c81e25105339cc68af23593c3`, `08-settings-light.png` `6ddf55c9c4eb2dde1ca8b1c7f0002b758184c5311d38a3677e3426a97f48cab6`, `10-narrow-700x500.png` `cc2f70c5a8a69014392b217c1a08b033c50b01c3ab4f5b994fa30a71cfe723ea`, `12-font-picker.png` `e17a68bd600d514cc61760706f4e8b73b1baef0752d2b584215e1f98affd778b`.
- Chinese-first docs & release template: `README.md`, `STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `CHANGELOG.md` are Chinese primary with `*.en.md` secondary editions; ADR-029 records the single-source menu highlight, DOM key-name dispatch and the custom hero/breakpoint/full-width design. `node scripts/make-release-notes.mjs --version=0.1.7 --tag=v0.1.7` emits Chinese-first release notes (7,149 JS characters / 9,983 UTF-8 bytes; the script log reports JS string length, not bytes) to `release-notes-0.1.7.md`.
- Website build & offline link check: `npm run build` passed; `node scripts/check-links.mjs` passed — **24 HTML pages, 972 href/src attributes (553 internal targets)**, canonical/hreflang/asset/anchor/version assertions green; Chinese home contains `下载 Nori 0.1.7`, English home contains `Download Nori 0.1.7`.
- Headless Edge CDP pixel-level geometry verification (`C:\dev\nori-local-verification-evidence\verify-website-layout-0.1.7.mjs`, `--headless=new`, cleaned up after run): **`WEBSITE_LAYOUT_CHECKS=537 FAILED=0`** across Chinese/English × 9 widths (1440/1280/1240/1239/1200/1024/960/640/390) with real scrollbars preserved: no horizontal overflow (`docScrollW == clientWidth`), full-bleed custom hero, no duplicated default hero/features, single h1, hero screenshot really loaded, three 46px buttons aligned to the title on one row at ≥1240px, centered single column at ≤1239px with no wrapped buttons above 640px, stacked equal-width buttons full-width at ≤640px, fact chips on one row, download cards 3 columns above 1024px with aligned buttons/link rows and single column at ≤1024px (no 2+1 orphan), all 7 screenshot tabs load. Manual review covered 1440px zh/en light/dark hero, 1024px single column, 390px mobile and download cards.
- Local three-package build (`scripts/build-windows.ps1 -Version 0.1.7 -Build 1`) succeeded; local SHA-256 (CI rebuild hashes differ):

  | File | Bytes | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.7-setup.exe` | 12,436,689 | `096683240bf042a9ffc8806fe3636e5d8e72c7678f7d53c5c503182c31a88f5e` |
  | `Nori-0.1.7-windows-x86_64.zip` | 14,606,073 | `ea27ccce4d46ae821ef85a4d633294db04233cbcd5b8b88e7d7fc4c1cfff37ff` |
  | `Nori-0.1.7-windows-x86_64.msix` | 33,772,160 | `8e8f6e17c3a9c5e2c3cffa0189d200dc45ba3cd41ba84beb3db8b2da8861d2d5` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.7`: **`PACKAGE_CHECKS=6 FAILED=0`**, exit 0.
  1. Inno `/VERYSILENT` per-user install without UAC: Start Menu, HKCU context menu and opt-in desktop shortcut behave as expected;
  2. Standard mode (`portable=False`): config under roaming `Nori`, logs under local `Nori\logs`, version `0.1.7`;
  3. `/VERYSILENT` uninstall is clean: program, Start Menu, uninstall entry and HKCU context menu removed;
  4. Portable zip (`portable.flag`): `dataDir` is exactly `<exe-dir>\data`, zero `%APPDATA%` writes, zero leftover processes;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.7.0`, `Nori.exe` present with manifest-referenced image assets (83 image assets);
  6. MSIX self-signed signature: `Get-AuthenticodeSignature` thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`); `signtool` only reports the expected untrusted self-signed root; **no certificate was imported into any Windows trust store and `Add-AppxPackage` was not run**. Post-test audit found zero leftover uninstall entries, Start Menu folders, desktop shortcuts or Nori processes.
- `scripts/test-update-e2e.ps1 -Version010 0.1.6 -Version011 0.1.7`: **`TOTAL=5 FAILED=0` (5/5 scenarios passed, exit 0)** (legacy scenario slot names such as `portable-0.1.0-to-0.1.1` are kept; actual binaries tested are `0.1.6` and `0.1.7`): positive `0.1.6 → 0.1.7` update preserving `portable.flag` and `data/` with clean old-process exit; tampered zip rejected by SHA-256; forged Ed25519 signature rejected with all-sources-failed message; simulated copy failure rolls back to `0.1.6` with data intact; primary 404 falls back to mirror and updates to `0.1.7`.

## Publication & release acceptance

The commit SHA, annotated `v0.1.7` tag target, main CI (cloud real ConPTY) / Release / Pages workflow run IDs, all 10 published Release asset hashes, primary-vs-Pages `latest.json(.sig)` mirror comparison and full online verification results for 0.1.7 are recorded in full after publication in `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.7.md` and `online-v0.1.7-all-verifications.json`. We deliberately avoid post-tag documentation commits on `main` so that `main`, the tag target and the CI-green commit are strictly the same commit. Historical tags and Releases `v0.1.0`–`v0.1.6` are never modified.

## Known limitations (disclosed)

- No commercial EV/OV code-signing certificate: `setup.exe` and portable `Nori.exe` may trigger SmartScreen; MSIX sideloading requires explicitly trusting the bundled `Nori.cer` in `CurrentUser\TrustedPeople`. Nori never modifies certificate trust stores itself.
- Window opacity is fixed at 100%: the NSH 0.12.0 Win32 host exposes no whole-window alpha, so Settings explains this honestly instead of offering a no-op slider.
- On this development host `condrv` is unavailable (`CreatePseudoConsole` returns `0x80070006`), so local CLI tests use `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and Win32 Console-API TUIs). Healthy Windows defaults to real ConPTY, and cloud CI verifies real ConPTY tests and `App.test.tsx` on `windows-latest` with `NORI_REQUIRE_REAL_CONPTY=1`. Screenshot `04-cjk-input.png` shows the built-in IME composition preview and cursor anchoring generated programmatically via the test bridge (no global IME driving).
- Old `/nori/zh/` bookmarks redirect to `/nori/`; deep legacy `/nori/zh/guide/*.html` links are not redirected page-by-page (see ADR-023).