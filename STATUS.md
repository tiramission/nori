# Nori — Engineering Status

> Live milestone ledger. Updated and committed at every verified milestone.

## Current phase
**Phase 0 → Phase 1 transition** — foundation, brand, architecture decisions and native Rust core.

## Environment baseline
- Target: Windows 11 x64, NSH `0.12.0` (`7b4d3a7`), Native backend only (Win32 + Direct2D/DirectWrite).
- App identity: `Nori`, ID `io.github.tiramission.mytermnsh`, version `0.1.0` (build `1`).
- Local repository: `C:\dev\myterm-nsh` (short path required by NSH rustc wrapper).
- Public repository: https://github.com/tiramission/myterm-nsh
- Official website target: https://tiramission.github.io/myterm-nsh/

## Definition of Done checklist
- [ ] `nsh check` passes with exit code 0 (no TypeScript errors)
- [ ] `ext/nori-native` `cargo clippy --all-targets -- -D warnings` clean
- [ ] `ext/nori-native` `cargo test` all pass (VT, CJK, scrollback, colors, GBK/UTF-8, split tree, config, portable paths, Ed25519/SHA256 update verification)
- [ ] `nsh test` (native Rust + headless TSX) and `nsh test --target windows --headless` pass
- [ ] Real Native Direct2D verification & screenshots in `docs/screenshots/` (PowerShell + CJK + colors, 3 tabs + splits, TUI vim/less alt-screen, IME, multi-line paste confirm, search, command palette, 100k lines throughput, settings persistence, shell exit overlay, light/dark/narrow 700×500)
- [ ] Inno installer silent install/uninstall to temporary dir verified, HKCU context menu & shortcuts verified and cleaned up
- [ ] Portable `.zip` with `portable.flag` writes only to sibling `data\` and `data\logs\`, never `%APPDATA%`
- [ ] MSIX `.msix` built, self-signed, unpacked and `AppxManifest.xml`/exe/resources/signature verified
- [ ] Self-update local `127.0.0.1` end-to-end `0.1.0 → 0.1.1` preserves `data/`, tampered package rejected
- [ ] Public GitHub repo with complete open-source files, topics, Actions Secrets, Pages enabled
- [ ] GitHub Actions `CI` green (`conclusion == success`) on `main` latest commit
- [ ] Public non-draft, non-prerelease Release `v0.1.0` with setup `.exe`, portable `.zip`, `.msix`, `.cer`, `latest.json`, `latest.json.sig`, `SHA256SUMS.txt`
- [ ] GitHub Pages bilingual site (`/` English, `/zh/` 简体中文) returns HTTP 200 and passes link/anchor/asset checks

## Known limitations / notes
- Code signing uses a self-signed certificate (`CN=Nori`), not commercial OV/EV. SmartScreen shows a prompt for `.exe`/`.zip`; MSIX requires importing `Nori.cer` into `CurrentUser\TrustedPeople` by the user.
- Window background opacity is platform-limited under DirectComposition; opacity setting is exposed as best-effort or marked unsupported in UI after direct verification (see `docs/DECISIONS.md`).