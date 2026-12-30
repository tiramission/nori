# Nori — Project Status

Last updated: 2026-12-31

This file tracks milestone progress and verified acceptance evidence for Nori 0.1.1 (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, website `https://tiramission.github.io/nori/`, local path `C:\dev\nori`).

## Milestone Progress

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: Independent brand (Nori, aurora prompt logo `assets/icon.svg`), `nsh.json` real ID `io.github.tiramission.nori` (`0.1.1`, build `1`), Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–021 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport (handle-list-isolated `CreateProcessW` stdio, ConPTY `STARTF_USESTDHANDLES` initialization), VT/ANSI parser (truecolor/256, cursor modes, alt screen, DECSTBM, insert/delete/scroll lines, bracketed paste, OSC 0/2/7/52/8, mouse modes), screen grid + 50k scrollback, CJK wide-char & combining marks, UTF-8/GBK/auto streaming decoder, keyboard/mouse encoding, split tree state machine, config persistence & `portable.flag` path resolution, structured logging, self-update (Ed25519 + SHA256 + portable backup/rollback + Inno/MSIX channels), 100k-line throughput batching.
- [x] **Phase 2 — TSX workbench shell**: Tab bar, recursive split panes with draggable dividers, command palette, scrollback search bar, right-click menu, multi-line paste guard banner, settings center (font/theme/cursor/profile/scrollback/keybindings/Explorer context menu), About & update UI, welcome card, session restore, error boundary.
- [x] **Code & automated tests**:
  - `nsh check --format json`: `{"ok":true,"errors":0,"warnings":0}`, exit 0.
  - `cargo fmt --all -- --check`: clean.
  - `cargo clippy --all-targets -- -D warnings`: exit 0, 0 warnings.
  - `cargo test` (`ext/nori-native`): 56 passed, 0 failed.
  - `nsh test App.test.tsx` headless: **9 passed, 0 failed** (locally on pipe-fallback; on GitHub Actions `windows-latest` under real ConPTY with `NORI_REQUIRE_REAL_CONPTY=1`).
- [x] **Real ConPTY verified in cloud CI**: Fixed `spawn_conpty` to set `si.StartupInfo.dwFlags |= STARTF_USESTDHANDLES` (ADR-020). Cloud CI runs `52821187521` and `52824738243` passed all 10 steps (`conclusion: success`), including strict `NORI_REQUIRE_REAL_CONPTY=1` Rust smoke tests (cmd/pwsh spawn, UTF-8 CJK, PSReadLine SGR colors, Ctrl+C interrupt of `ping.exe`, exit codes) and the 9-test headless `nsh test` suite on real ConPTY. Local Windows host lacks a working `condrv` (`CreatePseudoConsole` returns `0x80070006`) and exercises the pipe-fallback path; CI runners provide real ConPTY.
- [x] **Native Direct2D real screenshots**: 11/11 real Win32 Direct2D screenshots captured via `NativeShot.test.tsx` and individually reviewed (`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`); dark/light/700×500 narrow layouts verified without text overlap or clipping. Same files referenced by `README.md` and `website/public/screenshots/`.
- [x] **Open-source files & bilingual website build/link check**: MIT `LICENSE`, `README.md` / `README.zh-CN.md`, `CHANGELOG.md` (Keep a Changelog), `CONTRIBUTING.md`, `SECURITY.md` complete. VitePress bilingual site (English `/` + Chinese `/zh/`, `.html` URLs): local `npm run build` + `node scripts/check-links.mjs` passed (23 HTML pages, 871 href/src attributes, 552 internal targets, 0 broken links/anchors/images).
- [x] **Three distribution packages built & runtime-tested on final code (`a1f177b`)** (`scripts/build-windows.ps1` + `scripts/verify-local-packages.ps1`, `PACKAGE_CHECKS=6 FAILED=0`, exit 0):
  1. Inno per-user `/VERYSILENT` install without UAC into temp dir: HKCU Explorer context-menu keys, Start Menu shortcut present, desktop shortcut opt-in respected;
  2. Standard mode (`portable=False`): config in roaming `Nori`, logs in local `Nori\logs`;
  3. `/VERYSILENT` uninstall removes binary, Start Menu, uninstall entry and HKCU context-menu keys cleanly;
  4. Portable zip (`portable.flag`): `portable=True`, `dataDir` strictly `<exe-dir>\data`, zero `%APPDATA%` writes, 0 leftover processes after exit;
  5. MSIX unpack: `Name=io.github.tiramission.nori`, `Publisher=CN=Nori`, `Version=0.1.1.0`, `Nori.exe` and 5 image assets present;
  6. MSIX self-signed signature: `Get-AuthenticodeSignature` Thumbprint matches `496C979AA52EFE7804B83E9EDCFF459978F77774` (`CN=Nori`), `signtool` chain error expected (untrusted self-signed root); **zero certificates imported into any Windows trust store**, no `Add-AppxPackage` performed on the local machine.
- [x] **Self-update local end-to-end** (`scripts/test-update-e2e.ps1` against `127.0.0.1` HTTP server hosting freshly built 0.1.0 and 0.1.1 packages, `TOTAL=5 FAILED=0`, exit 0):
  1. `portable-0.1.0-to-0.1.1`: signed manifest verified, download + asset signature + SHA256 verified, swap + restart into 0.1.1, `portable.flag` and `data/` preserved byte-for-byte;
  2. `negative-tampered-zip-sha256`: 1-byte tampered zip rejected by SHA256, old version untouched and still running;
  3. `negative-forged-signature`: forged signature rejected by Ed25519 verification (`Ed25519 签名验证失败`), old version untouched;
  4. `rollback-on-copy-failure`: forced swap failure rolls back from backup and restores working 0.1.0 with `data/` intact;
  5. `mirror-fallback-positive`: primary manifest URL failing → automatic fallback to mirror URL succeeds.
  - Fixes uncovered & landed by E2E (ADR-021): RFC 8410 12-byte SPKI DER prefix in `scripts/make-manifest.mjs`; removed `Get-FileHash` cmdlet dependency in the PowerShell 5.1 helper in favor of pure .NET `SHA256` hashing + explicit `PSModulePath` hygiene so helpers work when launched from PowerShell 7/VS Code.
- [x] **GitHub configuration**: Public repository `tiramission/nori`, description, homepage `https://tiramission.github.io/nori/`, topics (`terminal`, `terminal-emulator`, `windows`, `conpty`, `nsh`, `rust`, `tsx`, `native`) configured. Pages `build_type: workflow`. Actions Secrets configured: `NORI_UPDATE_SIGNING_KEY`, `MSIX_CERT_PFX_BASE64`, `MSIX_CERT_PASSWORD` (private key kept outside the repo at `C:\Users\jaign\.nsh-keys\`, never committed).

## Post-push / Release Verification

- GitHub Actions `CI` on the latest `main` commit and the formal non-draft `v0.1.1` GitHub Release (`Nori-0.1.1-setup.exe`, `Nori-setup.exe`, `Nori-0.1.1-windows-x86_64.zip`, `Nori-portable.zip`, `Nori-0.1.1-windows-x86_64.msix`, `Nori.msix`, `Nori.cer`, `latest.json`, `latest.json.sig`, `SHA256SUMS.txt`) are verified via `gh run` / `gh release view` after pushing this file; signed `latest.json` is also mirrored to `https://tiramission.github.io/nori/latest.json` by the Pages deployment triggered after release.

## Known Limitations (documented openly)

- No commercial EV/OV code-signing certificate: Inno installer / portable `.exe` may show Windows SmartScreen ("More info → Run anyway"); MSIX sideloading requires manual user trust of `Nori.cer` under `CurrentUser\TrustedPeople`. Nori never modifies certificate trust stores itself.
- Window opacity is fixed at 100% (NSH 0.12.0 Win32 host does not expose layered-window alpha configuration).
- Local development host used for CLI runs has a broken `condrv` (`0x80070006`) and therefore exercises `pipe-fallback` (line-oriented PowerShell, cooked prompt echo, limited PSReadLine shortcuts and console-handle-coupled Win32 TUIs). Real ConPTY is the default on healthy Windows hosts and is verified end-to-end in cloud CI. Screenshot `04-cjk-input.png` shows the built-in IME composition preview bar and cursor anchoring (captured programmatically without driving global IME input).
