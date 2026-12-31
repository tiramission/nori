# Nori — Project Status

Last updated: 2026-12-31

This file tracks milestone progress and verified acceptance evidence for Nori 0.1.3 (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, website `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

## Milestone Progress

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: Independent brand (Nori, aurora prompt logo `assets/icon.svg`), `nsh.json` real ID `io.github.tiramission.nori` (`0.1.3`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–024 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport (handle-list-isolated `CreateProcessW` stdio, ConPTY `STARTF_USESTDHANDLES` initialization), VT/ANSI parser (truecolor/256, cursor modes, alt screen, DECSTBM, insert/delete/scroll lines, bracketed paste, OSC 0/2/7/52/8, mouse modes), screen grid + 50k scrollback, CJK wide-char & combining marks, UTF-8/GBK/auto streaming decoder, keyboard/mouse encoding, split tree state machine, config persistence & `portable.flag` path resolution, structured logging, self-update (Ed25519 + SHA256 + portable backup/rollback + Inno/MSIX channels), 100k-line throughput batching. All user-facing Rust errors and the corrupt-config warning are localized to Chinese (ADR-023). 0.1.3 adds config sanitization (profiles/encodings/theme), live scrollback-limit application on config reload/save, and spawn-before-replace `restart_session` (ADR-024).
- [x] **Phase 2 — TSX workbench shell**: Tab bar, recursive split panes with draggable dividers, command palette, scrollback search bar, right-click menu, multi-line paste guard banner, settings center (font/theme/cursor/profile/scrollback/keybindings/Explorer context menu), About & update UI (all update states in Chinese), welcome card, session restore, error boundary. 0.1.3 adds collision-free session-restore ids with per-tab fault isolation, synced settings drafts and precise toasts, validated keybindings/profile inputs, modal-owned Esc/Enter, target-aware paste guard with context cancellation, search state restore, centered Settings/About columns and clipped multi-tab strips.
- [x] **Code & automated tests**:
  - `nsh check`: 0 errors, 0 warnings, exit 0.
  - `cargo fmt --all -- --check`: clean.
  - `cargo clippy --all-targets -- -D warnings`: exit 0, 0 warnings.
  - `cargo test` (`ext/nori-native`): 57 passed, 0 failed (includes new `sanitize_cleans_profiles_encodings_and_unknown_theme`).
  - `nsh test App.test.tsx` headless: **10 passed, 0 failed** (2m10s, locally on pipe-fallback; on GitHub Actions `windows-latest` under real ConPTY with `NORI_REQUIRE_REAL_CONPTY=1`). New coverage: workspace restore skips malformed tabs and never reuses restored tab/pane ids; close-confirm modal Escape cancels and Enter confirms without leaking keys to the shell; switching tabs cancels a pending multi-line paste; settings shortcut validation/arg parsing/encoding normalization and draft sync after reset.
- [x] **Real ConPTY verified in cloud CI**: Fixed `spawn_conpty` to set `si.StartupInfo.dwFlags |= STARTF_USESTDHANDLES` (ADR-020). CI on `windows-latest` runs strict `NORI_REQUIRE_REAL_CONPTY=1` Rust smoke tests (cmd/pwsh spawn, UTF-8 CJK, PSReadLine SGR colors, Ctrl+C interrupt of `ping.exe`, exit codes) and the 10-test headless `nsh test` suite on real ConPTY. Local Windows host lacks a working `condrv` (`CreatePseudoConsole` returns `0x80070006`) and exercises the pipe-fallback path; CI runners provide real ConPTY.
- [x] **Native Direct2D real screenshots**: 11/11 real Win32 Direct2D screenshots re-captured via `NativeShot.test.tsx` for 0.1.3 and reviewed (`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`); Settings and About columns are centered on wide windows, the paste guard names its target shell (`目标: PowerShell 7`), status bar shows `管道后备` / `UTF-8` and `v0.1.3`, narrow 700×500 layout stays inside the viewport. The 6 website screenshots and `og-image.png` are the same 0.1.3 captures.
- [x] **Chinese-first open-source website build/link check**: VitePress site with Chinese at `/nori/` (root locale `zh-CN`), English at `/nori/en/` (`en-US`), legacy `/nori/zh/` redirect page, nav language switcher, canonical + `hreflang` (`zh-CN`, `en`, `x-default` → Chinese), version injected from `website/package.json` (`0.1.3`). Local `npm run build` + `node scripts/check-links.mjs` passed: **24 HTML pages, 948 href/src attributes, 553 internal targets**, all canonical/alternate/version assertions green. Home titles: `Nori — Windows 原生终端` / `Nori — Native Windows Terminal`.
- [x] **Three distribution packages built & runtime-tested on 0.1.3** (`scripts/build-windows.ps1` + `scripts/verify-local-packages.ps1`, `PACKAGE_CHECKS=6 FAILED=0`, exit 0). Inno Setup 6.7.4 compiled the installer with bundled official `installer/ChineseSimplified.isl` as the primary wizard language and English as the second language:
  1. Inno per-user `/VERYSILENT` install without UAC into temp dir: HKCU Explorer context-menu keys, Start Menu shortcut present, desktop shortcut opt-in respected;
  2. Standard mode (`portable=False`): config in roaming `Nori`, logs in local `Nori\logs`, version `0.1.3`;
  3. `/VERYSILENT` uninstall removes binary, Start Menu, uninstall entry and HKCU context-menu keys cleanly;
  4. Portable zip (`portable.flag`): `portable=True`, `dataDir` strictly `<exe-dir>\data`, zero `%APPDATA%` writes, 0 leftover processes after exit;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.3.0`, `Nori.exe` and 5 image assets present;
  6. MSIX self-signed signature: `Get-AuthenticodeSignature` Thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`), `signtool` chain error expected (untrusted self-signed root); **zero certificates imported into any Windows trust store**, no `Add-AppxPackage` performed on the local machine.
  - Local build SHA256SUMS.txt for 0.1.3 (CI rebuild hashes differ by design):
    - `Nori-0.1.3-setup.exe`: `88551f2d686dce6bf13586824f15b89c30828d59a51a008620bb3fd6e5e5ad9d`
    - `Nori-0.1.3-windows-x86_64.msix`: `8fc8310c2a96b5f22b363ba24fe921767a79e8a75386e2c7a107c1d123aac0a6`
    - `Nori-0.1.3-windows-x86_64.zip`: `574685ea8bc37791e980f65b823f3b40e9efa072b2ae517c8df294cba5dd682e`
    - `Nori.cer`: `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1`
- [x] **Self-update local end-to-end** (`scripts/test-update-e2e.ps1` against `127.0.0.1` HTTP server hosting freshly built 0.1.2 and 0.1.3 portable packages, `TOTAL=5 FAILED=0`, exit 0):
  1. `portable-0.1.0-to-0.1.1` (0.1.2 → 0.1.3): signed manifest verified, download + asset signature + SHA256 verified, swap + restart into 0.1.3, `portable.flag` and `data/` preserved byte-for-byte;
  2. `negative-tampered-zip-sha256`: 1-byte tampered zip rejected by SHA256, old version untouched and still running;
  3. `negative-forged-signature`: forged signature rejected by Ed25519 verification (`Ed25519 签名验证失败`), old version untouched;
  4. `rollback-on-copy-failure`: forced swap failure rolls back from backup and restores working old version with `data/` intact;
  5. `mirror-fallback-positive`: primary manifest URL failing → automatic fallback to mirror URL succeeds.
- [x] **GitHub configuration**: Public repository `tiramission/nori`, description, homepage `https://tiramission.github.io/nori/`, topics (`terminal`, `terminal-emulator`, `windows`, `conpty`, `nsh`, `rust`, `tsx`, `native`) configured. Pages `build_type: workflow`. Actions Secrets configured: `NORI_UPDATE_SIGNING_KEY`, `MSIX_CERT_PFX_BASE64`, `MSIX_CERT_PASSWORD` (private key kept outside the repo at `C:\Users\jaign\.nsh-keys\`, never committed).

## Post-push / Release Verification

- GitHub Actions `CI` on the `main` commit `9536532747cb90c9e19d3c7083d00d9bbdba2c08` (run `52890154760`): **success**, including strict real ConPTY `NORI_REQUIRE_REAL_CONPTY=1` Rust tests and the 10-test headless `nsh test` suite on real ConPTY.
- Formal non-draft, non-prerelease **`v0.1.3`** GitHub Release (annotated tag `v0.1.3` on the same commit; Release workflow run `52891790241` **success**): **10 assets** — `Nori-0.1.3-setup.exe`, `Nori-setup.exe`, `Nori-0.1.3-windows-x86_64.zip`, `Nori-portable.zip`, `Nori-0.1.3-windows-x86_64.msix`, `Nori.msix`, `Nori.cer`, `latest.json`, `latest.json.sig`, `SHA256SUMS.txt`.
- Pages deployments: main run `52890154809` **success** and release-triggered run `52893594904` **success**; signed `latest.json` is mirrored to `https://tiramission.github.io/nori/latest.json`, matching the GitHub release asset byte-for-byte with a valid Ed25519 signature (online signature report **35/35 PASS**, site report **44/44 PASS**).
- Online downloaded artifact hashes:
  - `Nori-0.1.3-setup.exe`: `523f2a7972d94942bf6e031c993aed478205625409ee4f827b365096af5dbbc0` (12,254,942 B)
  - `Nori-0.1.3-windows-x86_64.zip`: `a01e0fb4c0bc452f55ded2269d0005f473054ab5e4264eb04b11b9643a253526` (14,280,132 B)
  - `Nori-0.1.3-windows-x86_64.msix`: `a60c3297c76f583e3e61d325f744a2d30fe9f264ef06b3b01a672d4dae54ee1c` (32,893,741 B)
  - `Nori.cer`: `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` (969 B)
  - `latest.json`: `79a42ee00f243f078c34e52b405ba99b35d1cfb8efe9477f6c36bc064de18584` (4,744 B); `latest.json.sig`: `fd5e7b5f6afcf829acf00741be573e2e69f9ff222a5df460d21a19f0f146a63a`
  - Portable zip `nsh/app.json` → `id=io.github.tiramission.nori`, `version=0.1.3`; `Nori.exe` and `portable.flag` present. MSIX `AppxManifest.xml` → `Identity Name="io.github.tiramission.nori" Publisher="CN=Nori" Version="0.1.3.0" ProcessorArchitecture="x64"`.
- Website: `/nori/` serves Simplified Chinese (`lang="zh-CN"`, `下载 Nori 0.1.3`), `/nori/en/` serves English (`lang="en-US"`, `Download Nori 0.1.3`), `/nori/zh/` is the redirect page, all 10 Chinese and 10 English guide pages return 200 with matching canonical/hreflang, and the 6 screenshots + `og-image.png` match local real Direct2D captures byte-for-byte.

## Known Limitations (documented openly)

- No commercial EV/OV code-signing certificate: Inno installer / portable `.exe` may show Windows SmartScreen ("More info → Run anyway"); MSIX sideloading requires manual user trust of `Nori.cer` under `CurrentUser\TrustedPeople`. Nori never modifies certificate trust stores itself.
- Window opacity is fixed at 100% (NSH 0.12.0 Win32 host does not expose layered-window alpha configuration).
- Local development host used for CLI runs has a broken `condrv` (`0x80070006`) and therefore exercises `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and console-handle-coupled Win32 TUIs). Real ConPTY is the default on healthy Windows hosts and is verified end-to-end in cloud CI. Screenshot `04-cjk-input.png` shows the built-in IME composition preview bar and cursor anchoring (captured programmatically without driving global IME input).
- Legacy `/nori/zh/` bookmark redirects to `/nori/`; deep links under the old `/nori/zh/guide/*.html` path are not individually redirected (documented in ADR-023).
