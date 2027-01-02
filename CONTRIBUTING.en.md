# Contributing to Nori (English)

> Secondary English edition. The primary Chinese document is [CONTRIBUTING.md](CONTRIBUTING.md).

Thanks for your interest in Nori! Nori is an independent open-source Windows native terminal built on **NSH 0.12.0 (Native Win32 + Direct2D/DirectWrite only)**, with a **TSX** workbench shell and a **Rust `nshm` core** (`ext/nori-native`).

## Ground Rules

1. **Native only**: Keep NSH on its Native backend (`nsh dev` / `nsh run` / `nsh test` on Windows, `nsh package --target windows`). Do **not** add or use `gpui`, `tui` or `web` targets, React/React-DOM APIs (`useState`, `useEffect`), or DOM-style component trees for terminal cells. TSX uses NSH signals (`signal`, `computed`, `effect`, `mount`), and text inside `<View>` must be wrapped in `<Text>`.
2. **Clean dependencies**: All dependencies must resolve from crates.io, public Git sources, official NSH release artifacts or this repository's own source. Never commit private precompiled `.lib`/`.dll` files, `*.secret`, `*.pfx`, `*.cer` or absolute local paths.
3. **Performance boundary**: Never pass per-character or per-cell state over the JS bridge. ConPTY I/O, VT parsing, grid/scrollback and frame generation belong in Rust.
4. **No UAC or global settings mutations**: Per-user (`HKCU`, `%LOCALAPPDATA%\Programs\Nori`) installation only; never touch machine PATH or system trust stores in scripts or product code.

## Local Prerequisites (Windows)

- Windows 10 (1809+) or Windows 11 x64.
- Rust stable MSVC toolchain (`stable-x86_64-pc-windows-msvc`) with `rustfmt` and `clippy`.
- Visual Studio 2022 Build Tools (MSVC + Windows 10/11 SDK, providing `makeappx.exe` and `signtool.exe`).
- NSH CLI **0.12.0** (`7b4d3a7`) with component `windows-linker` installed (CI helper: `scripts/install-nsh.ps1` — intended for clean runners/VMs; on a machine with an existing NSH install do not run it over your live installation).
- Inno Setup 6 (optional for installer builds; `ISCC.exe`).
- Node.js 22+ (for `scripts/*.mjs` and `website/`).
- `libclang.dll` available via `LIBCLANG_PATH` (needed by some Rust `-sys` crates).

## Short Path & Build Discipline

NSH compiles native Rust runners into deep `target\debug\build\...` trees. Build in a short root path such as `C:\dev\nori` (or `C:\mt` in CI) to avoid Windows' 32,767-character command-line limit.

Never run multiple concurrent `cargo` / `nsh` builds in the same working copy — they serialize on target directory locks and look hung. For Rust-only work, use `ext/nori-native`'s standalone Cargo target directory.

## Common Commands

Run from the repository root (PowerShell 7):

```powershell
# Fast pure-Rust loop (VT, encoding, grid, config, paths, updater, split tree, keys)
$env:APPDATA = "C:\dev\nori-cargo-test-appdata"   # optional isolation
cargo test --manifest-path ext/nori-native/Cargo.toml
cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/nori-native/Cargo.toml -- --check

# Type checking and native build
$env:NSH_RUSTC_CACHE = "0"   # avoids long -L wrapper paths on Windows
nsh check --format json
nsh build

# Headless UI + PTY integration tests
$env:APPDATA = "C:\dev\nori-test-appdata"
nsh test App.test.tsx --reporter default

# Strict ConPTY-only unit smoke tests (fail if ConPTY falls back to pipes)
$env:NORI_REQUIRE_REAL_CONPTY = "1"
cargo test --manifest-path ext/nori-native/Cargo.toml --lib conpty_
```

## Packaging & Release Scripts

- `scripts/build-windows.ps1 -OutDir dist/windows [-PfxPath ... -CerPath ... -MsixPassword ...]` builds the portable `.zip` (with `portable.flag`), customized Inno Setup `.iss` + `setup.exe`, MSIX and `SHA256SUMS.txt`.
- `scripts/new-dev-cert.ps1` generates a local self-signed MSIX code-signing certificate (kept outside the repo; never imported into trusted root stores).
- `scripts/make-manifest.mjs` signs `latest.json` (Ed25519) and writes `latest.json.sig` using Node's built-in `crypto`.
- `scripts/test-update-e2e.ps1` runs five local end-to-end update scenarios over `http://127.0.0.1` (success with `data/` preservation, tampered zip rejection, forged signature rejection, simulated copy failure rollback, mirror fallback).
- `website/` contains the bilingual VitePress documentation and landing page (`npm run build` inside `website/`, then `node scripts/check-links.mjs`).

## Issue & PR Management (starting with 0.2.x)

Starting with 0.2.x, every feature, fix, investigation and release preparation is tracked by an issue first, and merged into `main` through a branch and Pull Request. Do not push feature commits directly to `main`.

- **Milestones**: `v0.2.0` (terminal compatibility & input quality), `v0.2.1` (workspaces, multi-window & update verification), `v0.2.2` (IME details & Quake), `v0.2.3` (conditional Sixel/Kitty & ligature spikes), `v0.2.4` (Quake/global material fixes, tray single instance, Markdown release notes), `v0.2.5` (rounded box-drawing centerline fix), `v0.2.6` (Quake hide race, opaque header, PNG tray icon, view-level backdrop blur, close-to-tray), `v0.2.7` (always-composed Quake fixing permanently broken material + terminal background overlay), `v0.3.0` (theme hot reload, workspace sidebar, scrollback snapshot export, system OpenSSH Phase 1), `v0.3.1` (`Ctrl+=` font zoom and grid refit after font changes fixes), `v0.4.0` (status bar quick controls + explicit PowerShell prompt integration + website redesign and refreshed real captures), `v0.4.1` (icon-only title bar + 208px single-line sidebar noise reduction + 14 refreshed real captures), `v0.4.2` (sidebar toggle moved to the far left of the title bar + redesigned capture example sessions + PopupMenu opens with no preselection), `v0.4.3` (PowerShell prompt integration fixes: PSReadLine prompt rendering, complete-input and exit-code handling, `Restricted` policy loading), `v0.4.4` (Windows 11 modern folder context menu for the MSIX channel: standalone COM extension, packaging injection and identity verification, HKCU registry channel disabled in MSIX). Each milestone has a `[Tracking]` issue summarizing scope and release exit criteria.
- **Labels**: priorities `p0` / `p1` / `p2`; areas `terminal` / `workspace` / `input` / `ci` / `docs` / `security`; types reuse `bug` / `enhancement` / `documentation`; investigations add `spike`. Create new issues from the templates and attach the matching milestone.
- **Branch names**: `feat/<issue-or-topic>`, `fix/<issue-or-topic>`, `docs/<topic>`, `chore/<topic>`. Keep one branch focused on one thing and commit in small steps.
- **Pull Requests**: fill in the PR template summary, `Closes #N` (or `Refs #N`) links and verification results. Issues are closed automatically when the PR merges. PRs merge after the required `windows-rust` and `windows-nsh` checks pass, and the head branch is deleted on merge.
- **Versions & releases**: version numbers (`nsh.json`, `Cargo.toml`, `website/package.json`) are bumped together only in the release PR; a `vX.Y.Z` tag triggers the Release workflow. Feature PRs never modify already-published tags/Releases. Before pushing the tag, wait for the release commit's `main` `CI` (`windows-nsh-check` / `windows-nsh-test`) and `Release runner cache` runs to succeed so the tag Release hits the exact v3 caches; if the warm-up is not done yet, Release falls back to rebuilding with identical artifacts but longer runtime.

## Pull Requests

- Keep changes focused and well-tested. Update `CHANGELOG.md` (`Unreleased` section for changes after the latest release) and sync `CHANGELOG.en.md`.
- Ensure `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `nsh check`, `nsh build`, and `nsh test App.test.tsx --headless` all pass before requesting review.
- Document non-obvious architectural decisions as new ADRs in `docs/DECISIONS.md` (and sync `docs/DECISIONS.en.md`).
- UI changes require regenerating real screenshots with `NativeShot.test.tsx` and syncing `website/public/screenshots/` and `website/public/og-image.png`; never fake or hand-edit screenshots.