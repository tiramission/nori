# Nori Project Status

Last updated: 2026-12-31

This file tracks verified milestone and acceptance evidence for **Nori 0.1.8** (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, site `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

> Chinese is the primary edition; see [STATUS.md](STATUS.md).

## Milestones

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: independent brand Nori (`assets/icon.svg`), `nsh.json` ID `io.github.tiramission.nori` (`0.1.8`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–030 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport, VT/ANSI parser, screen grid and 50k scrollback, CJK wide chars and combining marks, UTF-8/GBK/auto streaming decoder, key/mouse encoding, split-tree state machine, config persistence and `portable.flag`, structured logging, Ed25519 manifest + per-asset SHA-256 signed self-update with rollback, explicit Windows SChannel TLS connector on `ureq`, `updateMirrorUrl` mirror rewriting/multi-source fallback, and DirectWrite installed-font enumeration (`installed_fonts_json()` / `font_install`). 0.1.8 fixes MSIX self-update (in-process `PackageManager::AddPackageByUriAsync` + `ForceTargetAppShutdown`/`ForceAppShutdown`, `RegisterApplicationRestart` beforehand, failures written to the `error` state, `path_to_file_uri` percent-encoding with unit tests) and MSIX config physical paths (`GetCurrentPackageFamilyName` → `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`, `resolve_with_msix` with unit tests).
- [x] **Phase 2 — TSX workbench shell**: title bar, tabs, recursive split panes with draggable dividers, terminal pane, command palette, search bar, paste guard, close dialog, settings center, About/updates page, welcome card, session restore and error fallback. 0.1.5 added custom-drawn menus, vector window buttons, terminal padding and About mirror settings; 0.1.6 added Lucide icons, native split handles, the installed-font picker, element tooltips and click-through toasts; 0.1.7 fixed popup hover highlighting and DOM-spelled arrow-key delivery and redesigned the website home hero; 0.1.8 fixes terminal mouse drag selection freezing (`PaneView` tracks `dragMoved`/`touchDragging`/`pageOrigin` with a unified `finishSelection()`; `onPressUp` only finalizes a stationary click while `onMouseUp`/`onTouchEnd`/`onTouchCancel` finalize real releases) and updates About update-status copy.

## Local verification (0.1.8)

- `nsh check`: **passed, 0 errors, 0 warnings** (exit 0).
- `cargo fmt --all -- --check`: passed (exit 0).
- `cargo clippy --all-targets -- -D warnings`: passed with 0 warnings (exit 0).
- `cargo test` (`ext/nori-native`): **64 passed, 0 failed, 1 ignored** (exit 0). New in 0.1.8: `paths::tests::msix_mode_resolves_physical_localcache_paths` and `updater::tests::msix_file_uri_encodes_local_paths`.
- `nsh test App.test.tsx --reporter default`: **16 passed, 0 failed** (3m 6s, local pipe-fallback). New regression test:
  - cross-row terminal drag selection: after PowerShell prints 45 `ROWxx-ABC…` lines, a real drag on the terminal pane produces a selection containing at least 3 complete 36-character rows (before the fix press-up froze the selection), and Escape clears it.
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`: **6 tests passed, 0 failed**, regenerating 12 real Direct2D screenshots (`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`). Visually inspected 01/09: hero shows `Nori 0.1.8` and `64 项 Rust 单元测试 · 16 项 Native 端到端测试`, About shows `版本 0.1.8 · build 1` and `nori-native 0.1.8 (NSH 0.12.0 native win32 Direct2D/DirectWrite)`, status bar shows `v0.1.8`. The 7 website screenshots and `og-image.png` were synced and SHA-256 verified byte-identical: `01-hero-dark.png` / `og-image.png` `fec92739e85921bcbd595f07261af6ffb96f3a1866fff04e849f096e2209f976`, `02-splits-tabs.png` `ae9fde79fbe0056dc2ef0deb2e17204c275d489a54b13e33c002ddf74d7ec9c8`, `05-paste-confirm.png` `113349d8d1b51edfdac34aa92e8d26d1d1fca0d9e4b12b5ab9eec023c8b13e65`, `07-command-palette.png` `57fd3836a9f7e1644c96c848872b11f9098dffe718ffdbe23fed53684b73005c`, `08-settings-light.png` `ce9d6c9abf92cd61622da95864f1590c9a6efc43b5fa87cdef4568da0541c8fe`, `10-narrow-700x500.png` `5c51c905f1999eaa26aa68a1934c2dd7b49e10716124d4097cd8196dc3427a49`, `12-font-picker.png` `27a3624df21644eee793965aa8962d7974e805655ee45d5fabd04ef421940521`.
- Chinese-first docs & release template: `README.md`, `STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `CHANGELOG.md` are Chinese primary with `*.en.md` secondary editions; ADR-030 records the selection state machine and coordinate unification, in-process MSIX self-update and physical `LocalCache` paths. `node scripts/make-release-notes.mjs --version=0.1.8 --tag=v0.1.8` emits Chinese-first release notes (9,658 JS characters / 12,925 UTF-8 bytes) to `dist/release-notes.md`.
- Website build & offline link check: `npm run build` passed; `node scripts/check-links.mjs` passed — **24 HTML pages, 974 href/src attributes (553 internal targets)**, canonical/hreflang/asset/anchor/version assertions green; Chinese home contains `下载 Nori 0.1.8`, English home contains `Download Nori 0.1.8`.
- Local three-package build (`scripts/build-windows.ps1 -Version 0.1.8 -Build 1`) succeeded; local SHA-256 (CI rebuild hashes differ):

  | File | Bytes | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.8-setup.exe` | 12,447,812 | `c217a56bb2603f2aba37c1b178a03ce5eae1fd2de11b36218e0bf82440dc8233` |
  | `Nori-0.1.8-windows-x86_64.zip` | 14,614,034 | `2c79a572f39ad492fbcc66a889b173083b530bdf24858275532dc61cec958ac8` |
  | `Nori-0.1.8-windows-x86_64.msix` | 33,795,820 | `1916b8de4ba64a9230f80c71a8a3ac9511f34d8428b165002a98e70bc2b71596` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.8`: **`PACKAGE_CHECKS=6 FAILED=0`**, exit 0.
  1. Inno `/VERYSILENT` per-user install without UAC: Start Menu, HKCU context menu and opt-in desktop shortcut behave as expected;
  2. Standard mode (`portable=False`): config under roaming `Nori`, logs under local `Nori\logs`, version `0.1.8`;
  3. `/VERYSILENT` uninstall is clean: program, Start Menu, uninstall entry and HKCU context menu removed;
  4. Portable zip (`portable.flag`): `dataDir` is exactly `<exe-dir>\data`, zero `%APPDATA%` writes, zero leftover processes;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.8.0`, `Nori.exe` present with manifest-referenced image assets (83 image assets);
  6. MSIX self-signed signature: `Get-AuthenticodeSignature` thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`); `signtool` only reports the expected untrusted self-signed root; **no certificate was imported into any Windows trust store and `Add-AppxPackage` was not run**. Post-test audit found zero leftover uninstall entries, Start Menu folders, desktop shortcuts or Nori processes.
- `scripts/test-update-e2e.ps1 -Version010 0.1.7 -Version011 0.1.8`: **`TOTAL=5 FAILED=0` (5/5 scenarios passed, exit 0)** (legacy scenario slot names such as `portable-0.1.0-to-0.1.1` are kept; actual binaries tested are `0.1.7` and `0.1.8`): positive `0.1.7 → 0.1.8` update preserving `portable.flag` and `data/` with clean old-process exit; tampered zip rejected by SHA-256; forged Ed25519 signature rejected with all-sources-failed message; simulated copy failure rolls back to `0.1.7` with data intact; primary 404 falls back to mirror and updates to `0.1.8`.
- MSIX self-update and config path boundary: following local constraints (no certificate imports, no `Add-AppxPackage`), the real MSIX "install → in-app self-update → auto restart" flow and opening `config.json` in Notepad from a packaged MSIX process could not be executed end-to-end on this machine; they are covered by the documented non-Store MSIX deployment API contract, Rust unit tests (physical path mapping / portable precedence / `file:///` URI encoding) and the three-package structure and manifest signature checks.

## Publication & release acceptance

The commit SHA, annotated `v0.1.8` tag target, main CI (cloud real ConPTY) / Release / Pages workflow run IDs, all 10 published Release asset hashes, primary-vs-Pages `latest.json(.sig)` mirror comparison and full online verification results for 0.1.8 are recorded in full after publication in `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.8.md` and `online-v0.1.8-all-verifications.json`. We deliberately avoid post-tag documentation commits on `main` so that `main`, the tag target and the CI-green commit are strictly the same commit. Historical tags and Releases `v0.1.0`–`v0.1.7` are never modified.

## Known limitations (disclosed)

- No commercial EV/OV code-signing certificate: `setup.exe` and portable `Nori.exe` may trigger SmartScreen; MSIX sideloading requires explicitly trusting the bundled `Nori.cer` in `CurrentUser\TrustedPeople`. Nori never modifies certificate trust stores itself.
- Window opacity is fixed at 100%: the NSH 0.12.0 Win32 host exposes no whole-window alpha, so Settings explains this honestly instead of offering a no-op slider.
- On this development host `condrv` is unavailable (`CreatePseudoConsole` returns `0x80070006`), so local CLI tests use `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and Win32 Console-API TUIs). Healthy Windows defaults to real ConPTY, and cloud CI verifies real ConPTY tests and `App.test.tsx` on `windows-latest` with `NORI_REQUIRE_REAL_CONPTY=1`. Screenshot `04-cjk-input.png` shows the built-in IME composition preview and cursor anchoring generated programmatically via the test bridge (no global IME driving).
- Old `/nori/zh/` bookmarks redirect to `/nori/`; deep legacy `/nori/zh/guide/*.html` links are not redirected page-by-page (see ADR-023).
