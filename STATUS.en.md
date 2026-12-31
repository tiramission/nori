# Nori — Project Status (English)

Last updated: 2026-12-31

> Secondary English edition. The primary Chinese status report is [STATUS.md](STATUS.md).

This file tracks verified milestone and acceptance evidence for **Nori 0.1.4** (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, site `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

## Milestones

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: independent brand Nori (`assets/icon.svg`), `nsh.json` ID `io.github.tiramission.nori` (`0.1.4`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–025 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport, VT/ANSI parser, screen grid and 50k scrollback, CJK wide chars and combining marks, UTF-8/GBK/auto streaming decoder, key/mouse encoding, split-tree state machine, config persistence and `portable.flag`, structured logging, Ed25519 manifest + per-asset SHA-256 signed self-update across portable/Inno/MSIX channels with rollback. All user-facing Rust errors and corrupt-config warnings are localized to Chinese. 0.1.4 recalibrates UI colors of all eight themes for WCAG AA, adds a per-theme contrast unit test and paste preview formatting, and removes a duplicated Win32 error code in About diagnostics.
- [x] **Phase 2 — TSX workbench shell**: title bar, tabs, recursive split panes with draggable dividers, terminal pane, command palette, search bar, multi-line paste guard, close dialog, settings center, About/updates page, welcome card, session restore and error fallback. 0.1.4 adds shared design-system primitives `src/ui.tsx` (buttons, icon buttons, toolbar actions, badges, keycaps, switches, contrast helpers), restyles the title bar and Chinese toolbar actions, status bar, command palette, search bar, paste guard, close dialog, settings theme grid and encoding segmented control, and About diagnostic blocks while preserving existing safety and reliability contracts.

## Local verification (0.1.4)

- `nsh check`: **0 errors, 0 warnings**.
- `cargo fmt --all -- --check`: passed.
- `cargo clippy --all-targets -- -D warnings`: passed with 0 warnings.
- `cargo test` (`ext/nori-native`): **58 passed, 0 failed** (including `every_palette_ui_meets_wcag_aa_text_contrast`, paste preview assertions and existing VT/decoding/splits/update tests).
- `nsh test App.test.tsx --headless --reporter default`: **10 passed, 0 failed** (2m15s, pipe-fallback locally). New coverage: command palette Escape clears query so reopening starts empty, and settings Shell-profile encoding segmented control switches `gbk` → `utf8`; existing restore, modal keyboard isolation, paste guard, settings validation/persistence, About layout and 100k-line throughput tests still pass.
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`: **5 tests passed, 0 failed** (1m21s), regenerating 11 real Direct2D screenshots (`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`); visually checked 01/07/08/09/10: `v0.1.4`, balanced 5+4 theme-card grid, narrow status bar `~`, deduplicated About fallback diagnostic, hero self-check counts `58 项 Rust 单元测试 · 10 项 Native 端到端测试`. The 6 website screenshots and `og-image.png` were synced and verified byte-for-byte by SHA-256.
- Chinese-first docs & release template: `README.md`, `STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md` are Chinese primary, with `*.en.md` secondary editions; all 59 relative Markdown links across root and `docs/` resolve. `node scripts/make-release-notes.mjs --version=0.1.4 --tag=v0.1.4` emits Chinese-first release notes (download table, SmartScreen/MSIX certificate notes, self-update and verification sections, collapsed `English summary`) to `release-notes-0.1.4.md`.
- Website build & offline link check: `npm run build` passed; `node scripts/check-links.mjs` passed — **24 HTML pages, 962 href/src attributes (553 internal targets)**, canonical/hreflang/asset/anchor/version assertions green; Chinese home is `<html lang="zh-CN">`, title `Nori — Windows 原生终端`, contains `下载 Nori 0.1.4`; English home is `lang="en-US"`, title `Nori — Native Windows Terminal`, contains `Download Nori 0.1.4`; `og:locale` values `zh_CN` / `en_US` cross-reference alternates.
- Local three-package build (`scripts/build-windows.ps1 -Version 0.1.4 -Build 1`) succeeded; local SHA-256 (CI rebuild hashes differ):

  | File | Bytes | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.4-setup.exe` | 12,237,171 | `fe9d4aa466806504c14eb15daf7cc254db169ebec9fff71d2d2bb6cd18c11a8e` |
  | `Nori-0.1.4-windows-x86_64.zip` | 14,256,372 | `abb9e6389dec983e4dc12e6ac83a4f997b21e14d599d4ccaa08bf3111e6b2e9a` |
  | `Nori-0.1.4-windows-x86_64.msix` | 32,829,174 | `95373aa170be82cd8ca092a1b9153b09da12b7e23ec6e4957f88ae1a35460150` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.4`: **`PACKAGE_CHECKS=6 FAILED=0`**, exit 0.
  1. Inno `/VERYSILENT` per-user no-UAC install: Start Menu, HKCU context-menu keys and optional desktop shortcut as expected;
  2. Standard mode (`portable=False`): config under roaming `Nori`, logs under local `Nori\logs`, version `0.1.4`;
  3. `/VERYSILENT` uninstall leaves no binary, Start Menu item, uninstall entry or HKCU context-menu keys;
  4. Portable zip (`portable.flag`): `dataDir` strictly `<exe-dir>\data`, zero `%APPDATA%` writes, 0 leftover processes;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.4.0`, `Nori.exe` and 5 image assets present;
  6. MSIX self-signed check: `Get-AuthenticodeSignature` thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`); `signtool` reports only the expected untrusted self-signed root; **no certificates imported into any Windows trust store and no local `Add-AppxPackage`**.
- `scripts/test-update-e2e.ps1 -Version010 0.1.3 -Version011 0.1.4`: **5/5 scenarios passed** (positive 0.1.3 → 0.1.4 update preserving `portable.flag` and `data/`; tampered zip rejected by SHA-256; forged Ed25519 signature rejected; simulated copy failure rolls back old version and data; primary manifest failure falls back to mirror).

## Post-push & release acceptance

_To be updated after pushing to `main`, CI, formal Release, Pages deployment and online verification._

## Known limitations (documented openly)

- No commercial EV/OV code-signing certificate: Inno installer and portable `.exe` may trigger Windows SmartScreen; MSIX sideloading requires manually trusting `Nori.cer` under `CurrentUser\TrustedPeople` as documented. Nori never modifies certificate trust stores.
- Window opacity is fixed at 100% because the NSH 0.12.0 Win32 host does not expose layered-window alpha configuration; Settings states this honestly instead of offering a no-op slider.
- The local development host has a broken `condrv` (`CreatePseudoConsole` returns `0x80070006`), so local CLI tests exercise `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and console-handle-dependent Win32 TUIs). Healthy Windows uses real ConPTY by default and cloud CI (`windows-latest`, `NORI_REQUIRE_REAL_CONPTY=1`) verifies real ConPTY tests and `App.test.tsx`. Screenshot `04-cjk-input.png` shows the built-in IME composition preview strip and cursor anchoring (generated programmatically via the test bridge, not by driving a global IME).
- Legacy `/nori/zh/` bookmarks redirect to `/nori/`; deep links under `/nori/zh/guide/*.html` are not individually redirected (ADR-023).
