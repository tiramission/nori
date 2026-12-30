# Nori — Project Status

Last updated: 2026-12-31

This file tracks milestone progress and verified acceptance evidence for Nori 0.1.0.

## Milestone Progress

- [x] **Phase 0 — Foundation, brand, architecture & native probe**: Independent brand (Nori, aurora prompt logo `assets/icon.svg`), `nsh.json` real ID `io.github.tiramission.mytermnsh`, Native-only Win32 + Direct2D configuration, minimal capabilities, `docs/ARCHITECTURE.md`, ADRs 001–015 in `docs/DECISIONS.md`.
- [x] **Phase 1 — Rust terminal core (`ext/nori-native`)**: ConPTY + pipe-fallback transport, VT/ANSI parser (truecolor/256, cursor modes, alt screen, DECSTBM, bracketed paste, OSC 0/2/7/52/8, mouse modes), screen grid + 50k scrollback, CJK wide-char & combining marks, UTF-8/GBK/auto streaming decoder, keyboard/mouse encoding, split tree state machine, config persistence & `portable.flag` path resolution, structured logging, self-update (Ed25519 + SHA256 + portable backup/rollback + Inno/MSIX channels), 100k-line throughput batching.
- [x] **Phase 2 — TSX workbench shell**: Tab bar, recursive split panes with draggable dividers, command palette, scrollback search bar, right-click menu, multi-line paste guard banner, settings center (font/theme/cursor/profile/scrollback/keybindings/Explorer context menu), About & update UI, welcome card, session restore, error boundary.
- [x] **Local core verification (pipe-fallback host, Windows 11)**:
  - `nsh check --format json`: `{"ok":true,"errors":0,"warnings":0}`, exit 0.
  - `cargo clippy --all-targets -- -D warnings`: exit 0, 0 warnings.
  - `cargo test` (`ext/nori-native`): 56 passed, 0 failed.
  - `nsh test App.test.tsx --reporter default`: **9 passed, 0 failed** (1m 35s total, including 100k throughput in 15.7s and shell exit/restart in 13.6s).
- [ ] **Native Direct2D real screenshots**: in progress (`docs/screenshots/`).
- [ ] **Three distribution packages local build & runtime tests**: pending.
- [ ] **Self-update local end-to-end (0.1.0 → 0.1.1 + negative & rollback & mirror cases)**: pending.
- [ ] **Open-source READMEs + bilingual website build & link check**: pending.
- [ ] **GitHub Actions CI green on `main` + formal `v0.1.0` Release + live GitHub Pages verification**: in progress (repo public, description/homepage/topics/Pages workflow mode/secrets configured).