# Nori — Project Status

Last updated: 2026-12-31

This file tracks milestone progress and verified acceptance evidence for Nori 0.1.0.

## Milestone Progress

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: Independent brand (Nori, aurora prompt logo `assets/icon.svg`), `nsh.json` real ID `io.github.tiramission.mytermnsh`, Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–019 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport (handle-list-isolated `CreateProcessW` stdio), VT/ANSI parser (truecolor/256, cursor modes, alt screen, DECSTBM, bracketed paste, OSC 0/2/7/52/8, mouse modes), screen grid + 50k scrollback, CJK wide-char & combining marks, UTF-8/GBK/auto streaming decoder, keyboard/mouse encoding, split tree state machine, config persistence & `portable.flag` path resolution, structured logging, self-update (Ed25519 + SHA256 + portable backup/rollback + Inno/MSIX channels), 100k-line throughput batching.
- [x] **Phase 2 — TSX workbench shell**: Tab bar, recursive split panes with draggable dividers, command palette, scrollback search bar, right-click menu, multi-line paste guard banner, settings center (font/theme/cursor/profile/scrollback/keybindings/Explorer context menu), About & update UI, welcome card, session restore, error boundary.
- [x] **Local core verification (pipe-fallback host, Windows 11)**:
  - `nsh check --format json`: `{"ok":true,"errors":0,"warnings":0}`, exit 0.
  - `cargo fmt --all -- --check`: clean.
  - `cargo clippy --all-targets -- -D warnings`: exit 0, 0 warnings.
  - `cargo test` (`ext/nori-native`): 56 passed, 0 failed (3.19s).
  - `nsh test App.test.tsx --reporter default`: **9 passed, 0 failed**.
- [x] **Native Direct2D real screenshots**: 11/11 real Win32 Direct2D screenshots captured via `NativeShot.test.tsx` and individually reviewed (`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`); dark/light/700×500 narrow layouts verified without text overlap or clipping. Referenced by `README.md` and the website.
- [x] **Open-source READMEs + bilingual website build & link check**: MIT `LICENSE`, `README.md` / `README.zh-CN.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md` complete. VitePress bilingual site (English `/` + Chinese `/zh/`, 23 built HTML pages, 871 attributes / 552 internal links checked, 0 broken links/anchors). GitHub Pages configured with `build_type: workflow`; https://tiramission.github.io/myterm-nsh/ and `/zh/` and doc `.html` pages verified HTTP 200 via `curl.exe` (Pages run `52811970604` success).
- [ ] **Three distribution packages local build & runtime tests**: Inno `Nori-0.1.0-setup.exe` (custom `.iss`, per-user HKCU, Explorer context menu) and portable zip with `portable.flag` built locally; MSIX package generation verified, adding Windows SDK `signtool` PATH resolution for signing; runtime verification (`scripts/verify-local-packages.ps1`) and final-code rebuild in progress.
- [ ] **Self-update local end-to-end (0.1.0 → 0.1.1 + negative & rollback & mirror cases)**: pending local run of `scripts/test-update-e2e.ps1` after package verification (sequential target-dir discipline).
- [ ] **GitHub Actions CI green on `main` + formal `v0.1.0` Release + live GitHub Pages verification**: in progress. Initial CI run `52811970324` exposed pipe-fallback std-handle inheritance issue on multi-threaded runner `cargo test` (`ci.yml` step 6 lacked `NORI_REQUIRE_REAL_CONPTY=1`); fixed `spawn_pipe_fallback` attribute list (`EXTENDED_STARTUPINFO_PRESENT` + `PROC_THREAD_ATTRIBUTE_HANDLE_LIST`), removed test env mutation, added raw-head diagnostics, enabled strict ConPTY in CI step 6. Formal `v0.1.0` tag/Release pending green CI and local verification.