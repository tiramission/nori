# Nori — Project Status (English)

Last updated: 2026-12-31

> Secondary English edition. The primary Chinese status report is [STATUS.md](STATUS.md).

This file tracks verified milestone and acceptance evidence for **Nori 0.1.5** (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, site `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

## Milestones

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: independent brand Nori (`assets/icon.svg`), `nsh.json` ID `io.github.tiramission.nori` (`0.1.5`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–026 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport, VT/ANSI parser, screen grid and 50k scrollback, CJK wide chars and combining marks, UTF-8/GBK/auto streaming decoder, key/mouse encoding, split-tree state machine, config persistence and `portable.flag`, structured logging, Ed25519 manifest + per-asset SHA-256 signed self-update across portable/Inno/MSIX channels with rollback. All user-facing Rust errors and corrupt-config warnings are localized to Chinese. 0.1.5 explicitly attaches the native OS TLS connector (Windows SChannel) to `ureq`, adds `updateMirrorUrl` config with mirror rewriting/multi-source fallback (`parse_update_mirror`, `validate_update_mirror_setting`, `build_manifest_urls`, `build_asset_urls`), and adds mirror unit tests plus a live HTTPS regression test.
- [x] **Phase 2 — TSX workbench shell**: title bar, tabs, recursive split panes with draggable dividers, terminal pane, command palette, search bar, multi-line paste guard, close dialog, settings center, About/updates page, welcome card, session restore and error fallback. 0.1.5 adds unified custom-drawn menus `src/menu.ts` + `src/PopupMenu.tsx` (Shell dropdown, tab and terminal context menus), vector-drawn window buttons with a fixed close flow (immediate when idle, window-level confirmation with a running foreground child), terminal padding with synchronized grid/mouse/IME coordinates, and About-page GitHub mirror input with save/clear/restore-official actions.

## Local verification (0.1.5)

- `nsh check`: **0 errors, 0 warnings**.
- `cargo fmt --all -- --check`: passed.
- `cargo clippy --all-targets -- -D warnings`: passed with 0 warnings.
- `cargo test` (`ext/nori-native`): **59 passed, 0 failed, 1 ignored** (including `update_mirror_settings_rewrite_manifest_and_assets_safely`, the palette WCAG AA contrast guard and existing VT/decoding/splits/update tests); running `cargo test live_https_fetch_uses_system_tls_backend -- --ignored` manually **passed** (system TLS fetched the Pages `latest.json`).
- `nsh test App.test.tsx --headless --reporter default`: **12 passed, 0 failed** (2m17s, pipe-fallback locally). New coverage: window close flow (idle reaches the test hook, a running foreground child opens confirmation, Esc cancels without closing, Enter confirms, terminates sessions and increments the close count once), custom-drawn terminal context menu (shows, closes on Esc, disabled item is inert, Settings item opens Settings), title-bar Shell dropdown and profile entries, tab right-click menu, and About mirror config (rejects `ftp://` with an error toast, saves and persists a valid prefix to config and disk, clear/restore official source). Existing restore, modal keyboard isolation, paste guard, settings validation/persistence, command palette, 100k-line throughput and narrow/About layout tests remain green.
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`: **5 tests passed, 0 failed** (58.8s), regenerating 11 real Direct2D screenshots (`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`); visually checked 01/02/04/08/09/10: `v0.1.5`, unified `+ 新建 ▾` button group and vector window buttons, terminal padding with correct split grid/status bar, About GitHub mirror card and input, hero self-check counts `59 项 Rust 单元测试 · 12 项 Native 端到端测试`. The 6 website screenshots and `og-image.png` were synced and verified byte-for-byte by SHA-256 (`01-hero-dark.png` / `og-image.png` SHA-256 `3af42460a23fccbd224eefc636f9eaff8f35da38a11fe6caf69a03f817dc50ff`).
- Chinese-first docs & release template: `README.md`, `STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md` are Chinese primary, with `*.en.md` secondary editions; ADR-026 records custom menus/window buttons/close flow/terminal padding/update TLS and mirrors. `node scripts/make-release-notes.mjs --version=0.1.5 --tag=v0.1.5` emits Chinese-first release notes (download table, SmartScreen/MSIX certificate notes, self-update and mirror sections, collapsed `English summary`) to `release-notes-0.1.5.md` (8,686 bytes).
- Website build & offline link check: `npm run build` passed; `node scripts/check-links.mjs` passed — **24 HTML pages, 966 href/src attributes (553 internal targets)**, canonical/hreflang/asset/anchor/version assertions green; Chinese home is `<html lang="zh-CN">`, title `Nori — Windows 原生终端`, contains `下载 Nori 0.1.5`; English home is `lang="en-US"`, title `Nori — Native Windows Terminal`, contains `Download Nori 0.1.5`.
- Local three-package build (`scripts/build-windows.ps1 -Version 0.1.5 -Build 1`) succeeded; local SHA-256 (CI rebuild hashes differ):

  | File | Bytes | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.5-setup.exe` | 12,243,553 | `771132a8f48bd464800134c68c8765490c7b6f01ed0a1aeda22c596234674261` |
  | `Nori-0.1.5-windows-x86_64.zip` | 14,278,273 | `1755a629079486207cc5dc196ef5c887ffd1cd11acc19e2c028107fa66466359` |
  | `Nori-0.1.5-windows-x86_64.msix` | 32,899,367 | `51271e469dfb231a7b88f16dc368e8b652709758fe19c3d6b8aedd5b6d90c7a9` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.5`: **`PACKAGE_CHECKS=6 FAILED=0`**, exit 0.
  1. Inno `/VERYSILENT` per-user no-UAC install: Start Menu, HKCU context-menu keys and optional desktop shortcut as expected;
  2. Standard mode (`portable=False`): config under roaming `Nori`, logs under local `Nori\logs`, version `0.1.5`;
  3. `/VERYSILENT` uninstall leaves no binary, Start Menu item, uninstall entry or HKCU context-menu keys;
  4. Portable zip (`portable.flag`): `dataDir` strictly `<exe-dir>\data`, zero `%APPDATA%` writes, 0 leftover processes;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.5.0`, `Nori.exe` and manifest-referenced icon assets present (3 PNG icons in the package);
  6. MSIX self-signed check: `Get-AuthenticodeSignature` thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`); `signtool` reports only the expected untrusted self-signed root; **no certificates imported into any Windows trust store and no local `Add-AppxPackage`**.
- `scripts/test-update-e2e.ps1 -Version010 0.1.4 -Version011 0.1.5`: **5/5 scenarios passed** (positive 0.1.4 → 0.1.5 update preserving `portable.flag` and `data/`; tampered zip rejected by SHA-256; forged Ed25519 signature rejected with all-sources-failed message; simulated copy failure rolls back old version and data; primary 404 falls back to mirror and updates to 0.1.5).

## Post-push & release acceptance

- **Commits & tag**: feature commit `9a662c546c5f8e5c0925050ce0c30f8d101181b3` (`release: Nori 0.1.5 自绘菜单与窗口按钮、终端留白、更新 HTTPS 与镜像配置、关闭流程修复`) and docs count fix `712e137fa9b526ed0fb0f346bd1141a1249dced4` pushed to `origin main`; annotated tag `v0.1.5` (tag object `abc4be11c56898b21190b9c7e020dc2ca8dfb48d`) points to `712e137` and was pushed; `v0.1.0`–`v0.1.4` tags and Releases are untouched.
- **CI / Pages**: main CI (run `52915279979`, head `712e137`) **success**, with cloud `windows-latest` passing real ConPTY tests and all 12 `App.test.tsx` cases under `NORI_REQUIRE_REAL_CONPTY=1`; main-triggered Pages run `52915209342` **success**.
- **Formal Release**: Release workflow (run `52917358396`, head `712e137`) **success**; [v0.1.5](https://github.com/tiramission/nori/releases/tag/v0.1.5) is formal (not draft, not prerelease) with **all 10 assets**: `Nori-0.1.5-setup.exe` (12,288,669 B, `29456aa1…57c2`), `Nori-0.1.5-windows-x86_64.zip` (14,320,053 B, `ce9a0773…b852`), `Nori-0.1.5-windows-x86_64.msix` (32,994,753 B, `7e723684…876d`), fixed aliases `Nori-setup.exe` / `Nori-portable.zip` / `Nori.msix`, `Nori.cer` (969 B, `7f2c25a1…08f1`), `latest.json` (5,222 B, `6da0a11d…288d`), `latest.json.sig` (88 B, `b768900a…02ab`) and `SHA256SUMS.txt` (765 B, `9712d27c…d2d3`, 9 entries verified). The Release body is byte-for-byte identical to the Chinese-first template generated by `make-release-notes.mjs` (8,685 characters).
- **Pages & online verification**: Release-triggered Pages run `52919580948` (head `712e137`) **success**; online verification **85/85 PASS** (`online-v0.1.5-all-verifications.json`, `online-verify-0.1.5.log`): primary and Pages-mirror `latest.json(.sig)` are byte-identical, the Ed25519 manifest signature and per-asset signatures verify and reject tampering, downloaded asset SHA-256/sizes match Release API digests, MSIX identity `io.github.tiramission.nori` / `CN=Nori` / `0.1.5.0` and the `Nori.cer` thumbprint match; the website's 24 pages, 10 Chinese + 10 English guide pages, 6 screenshots (byte-identical to local Direct2D shots) and `og-image.png` are all reachable. Full evidence: `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.5.md` (outside the repository).

## Known limitations (documented openly)

- No commercial EV/OV code-signing certificate: Inno installer and portable `.exe` may trigger Windows SmartScreen; MSIX sideloading requires manually trusting `Nori.cer` under `CurrentUser\TrustedPeople` as documented. Nori never modifies certificate trust stores.
- Window opacity is fixed at 100% because the NSH 0.12.0 Win32 host does not expose layered-window alpha configuration; Settings states this honestly instead of offering a no-op slider.
- The local development host has a broken `condrv` (`CreatePseudoConsole` returns `0x80070006`), so local CLI tests exercise `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and console-handle-dependent Win32 TUIs). Healthy Windows uses real ConPTY by default and cloud CI (`windows-latest`, `NORI_REQUIRE_REAL_CONPTY=1`) verifies real ConPTY tests and `App.test.tsx`. Screenshot `04-cjk-input.png` shows the built-in IME composition preview strip and cursor anchoring (generated programmatically via the test bridge, not by driving a global IME).
- Legacy `/nori/zh/` bookmarks redirect to `/nori/`; deep links under `/nori/zh/guide/*.html` are not individually redirected (ADR-023).
