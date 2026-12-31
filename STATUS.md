# Nori — Project Status

Last updated: 2026-12-31

This file tracks milestone progress and verified acceptance evidence for Nori 0.1.2 (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, website `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

## Milestone Progress

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: Independent brand (Nori, aurora prompt logo `assets/icon.svg`), `nsh.json` real ID `io.github.tiramission.nori` (`0.1.2`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–023 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport (handle-list-isolated `CreateProcessW` stdio, ConPTY `STARTF_USESTDHANDLES` initialization), VT/ANSI parser (truecolor/256, cursor modes, alt screen, DECSTBM, insert/delete/scroll lines, bracketed paste, OSC 0/2/7/52/8, mouse modes), screen grid + 50k scrollback, CJK wide-char & combining marks, UTF-8/GBK/auto streaming decoder, keyboard/mouse encoding, split tree state machine, config persistence & `portable.flag` path resolution, structured logging, self-update (Ed25519 + SHA256 + portable backup/rollback + Inno/MSIX channels), 100k-line throughput batching. All user-facing Rust errors and the corrupt-config warning are localized to Chinese (ADR-023).
- [x] **Phase 2 — TSX workbench shell**: Tab bar, recursive split panes with draggable dividers, command palette, scrollback search bar, right-click menu, multi-line paste guard banner, settings center (font/theme/cursor/profile/scrollback/keybindings/Explorer context menu), About & update UI (all update states in Chinese), welcome card, session restore, error boundary. The interactive terminal input (`term-input`) holds keyboard/IME focus; global shortcuts are bound with `when: "always"` in terminal view so they keep working while text focus is in the terminal.
- [x] **Code & automated tests**:
  - `nsh check`: 0 errors, 0 warnings, exit 0.
  - `cargo fmt --all -- --check`: clean.
  - `cargo clippy --all-targets -- -D warnings`: exit 0, 0 warnings.
  - `cargo test` (`ext/nori-native`): 56 passed, 0 failed.
  - `nsh test App.test.tsx` headless: **9 passed, 0 failed** (locally on pipe-fallback; on GitHub Actions `windows-latest` under real ConPTY with `NORI_REQUIRE_REAL_CONPTY=1`). New coverage: keybinding list shows configured shortcuts, corrupt-config reload banner + toast + reset clears it, broken Shell profile shows a Chinese toast and keeps tabs, closing the last tab on a broken default profile lands on the recoverable "没有可用的终端会话" empty state, exited card Enter restarts.
- [x] **Real ConPTY verified in cloud CI**: Fixed `spawn_conpty` to set `si.StartupInfo.dwFlags |= STARTF_USESTDHANDLES` (ADR-020). CI on `windows-latest` runs strict `NORI_REQUIRE_REAL_CONPTY=1` Rust smoke tests (cmd/pwsh spawn, UTF-8 CJK, PSReadLine SGR colors, Ctrl+C interrupt of `ping.exe`, exit codes) and the 9-test headless `nsh test` suite on real ConPTY. Local Windows host lacks a working `condrv` (`CreatePseudoConsole` returns `0x80070006`) and exercises the pipe-fallback path; CI runners provide real ConPTY.
- [x] **Native Direct2D real screenshots**: 11/11 real Win32 Direct2D screenshots re-captured via `NativeShot.test.tsx` for 0.1.2 and reviewed (`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`); dark/light/700×500 narrow layouts verified without text overlap or clipping; status bar shows `管道后备` / `UTF-8`, version `v0.1.2`, and the exited card shows `按 Enter 重启 Shell，或 Ctrl+Shift+W 关闭当前面板。`. The 6 website screenshots and `og-image.png` are the same 0.1.2 captures.
- [x] **Chinese-first open-source website build/link check**: VitePress site with Chinese at `/nori/` (root locale `zh-CN`), English at `/nori/en/` (`en-US`), legacy `/nori/zh/` redirect page, nav language switcher, canonical + `hreflang` (`zh-CN`, `en`, `x-default` → Chinese), version injected from `website/package.json` (`0.1.2`). Local `npm run build` + `node scripts/check-links.mjs` passed: **24 HTML pages, 946 href/src attributes, 553 internal targets**, all canonical/alternate/version assertions green. Home titles: `Nori — Windows 原生终端` / `Nori — Native Windows Terminal`.
- [x] **Three distribution packages built & runtime-tested on 0.1.2** (`scripts/build-windows.ps1` + `scripts/verify-local-packages.ps1`, `PACKAGE_CHECKS=6 FAILED=0`, exit 0). Inno Setup 6.7.4 compiled the installer with bundled official `installer/ChineseSimplified.isl` as the primary wizard language and English as the second language:
  1. Inno per-user `/VERYSILENT` install without UAC into temp dir: HKCU Explorer context-menu keys, Start Menu shortcut present, desktop shortcut opt-in respected;
  2. Standard mode (`portable=False`): config in roaming `Nori`, logs in local `Nori\logs`, version `0.1.2`;
  3. `/VERYSILENT` uninstall removes binary, Start Menu, uninstall entry and HKCU context-menu keys cleanly;
  4. Portable zip (`portable.flag`): `portable=True`, `dataDir` strictly `<exe-dir>\data`, zero `%APPDATA%` writes, 0 leftover processes after exit;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.2.0`, `Nori.exe` and 5 image assets present;
  6. MSIX self-signed signature: `Get-AuthenticodeSignature` Thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`), `signtool` chain error expected (untrusted self-signed root); **zero certificates imported into any Windows trust store**, no `Add-AppxPackage` performed on the local machine.
  - SHA256SUMS.txt for 0.1.2:
    - `Nori-0.1.2-setup.exe`: `4052103260e1801fb7fae60be79b047faa118027f046fb05e0fc7736c3b6c38d`
    - `Nori-0.1.2-windows-x86_64.msix`: `002f7751fd29953db3559f659877fc500c846d8cde81cd92576f66bf6c0f9569`
    - `Nori-0.1.2-windows-x86_64.zip`: `d8dbab74442c56f8edf335870de2f75062b1256eb8be267d2b7ac0c385503614`
    - `Nori.cer`: `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1`
- [x] **Self-update local end-to-end** (`scripts/test-update-e2e.ps1` against `127.0.0.1` HTTP server hosting freshly built 0.1.1 and 0.1.2 portable packages, `TOTAL=5 FAILED=0`, exit 0):
  1. `portable-0.1.0-to-0.1.1` (0.1.1 → 0.1.2): signed manifest verified, download + asset signature + SHA256 verified, swap + restart into 0.1.2, `portable.flag` and `data/` preserved byte-for-byte;
  2. `negative-tampered-zip-sha256`: 1-byte tampered zip rejected by SHA256, old version untouched and still running;
  3. `negative-forged-signature`: forged signature rejected by Ed25519 verification (`Ed25519 签名验证失败`), old version untouched;
  4. `rollback-on-copy-failure`: forced swap failure rolls back from backup and restores working 0.1.1 with `data/` intact;
  5. `mirror-fallback-positive`: primary manifest URL failing → automatic fallback to mirror URL succeeds.
- [x] **GitHub configuration**: Public repository `tiramission/nori`, description, homepage `https://tiramission.github.io/nori/`, topics (`terminal`, `terminal-emulator`, `windows`, `conpty`, `nsh`, `rust`, `tsx`, `native`) configured. Pages `build_type: workflow`. Actions Secrets configured: `NORI_UPDATE_SIGNING_KEY`, `MSIX_CERT_PFX_BASE64`, `MSIX_CERT_PASSWORD` (private key kept outside the repo at `C:\Users\jaign\.nsh-keys\`, never committed).

## Post-push / Release Verification

- GitHub Actions `CI` on the latest `main` commit and the formal non-draft, non-prerelease `v0.1.2` GitHub Release (`Nori-0.1.2-setup.exe`, `Nori-setup.exe`, `Nori-0.1.2-windows-x86_64.zip`, `Nori-portable.zip`, `Nori-0.1.2-windows-x86_64.msix`, `Nori.msix`, `Nori.cer`, `latest.json`, `latest.json.sig`, `SHA256SUMS.txt` — 10 assets) are verified via `gh run` / `gh release view` after pushing this file; signed `latest.json` is mirrored to `https://tiramission.github.io/nori/latest.json` by the Pages deployment triggered after release, matching the GitHub release asset byte-for-byte with a valid Ed25519 signature. `/nori/` serves Simplified Chinese (`lang="zh-CN"`, `下载 Nori 0.1.2`), `/nori/en/` serves English (`lang="en-US"`, `Download Nori 0.1.2`), `/nori/zh/` is the redirect page, and `/nori/guide/*.html` + `/nori/en/guide/*.html` return 200.

## Known Limitations (documented openly)

- No commercial EV/OV code-signing certificate: Inno installer / portable `.exe` may show Windows SmartScreen ("More info → Run anyway"); MSIX sideloading requires manual user trust of `Nori.cer` under `CurrentUser\TrustedPeople`. Nori never modifies certificate trust stores itself.
- Window opacity is fixed at 100% (NSH 0.12.0 Win32 host does not expose layered-window alpha configuration).
- Local development host used for CLI runs has a broken `condrv` (`0x80070006`) and therefore exercises `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and console-handle-coupled Win32 TUIs). Real ConPTY is the default on healthy Windows hosts and is verified end-to-end in cloud CI. Screenshot `04-cjk-input.png` shows the built-in IME composition preview bar and cursor anchoring (captured programmatically without driving global IME input).
- Legacy `/nori/zh/` bookmark redirects to `/nori/`; deep links under the old `/nori/zh/guide/*.html` path are not individually redirected (documented in ADR-023).
