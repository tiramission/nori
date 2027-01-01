# Development & Contributing

Contributions of every size — bug reports with diagnostics, documentation fixes, theme palettes, VT edge-case tests, or core engine improvements — are welcome. Please read the [Contributing guide](https://github.com/tiramission/nori/blob/main/CONTRIBUTING.md) on GitHub as well.

## Architecture overview

Nori is a clean-slate NSH **Native** application with a strict **"TSX owns the shell, Rust owns the terminal"** boundary:

```
┌─────────────────────────────────────────────────────────────┐
│ TSX / QuickJS shell (App.tsx, src/*.tsx, store.ts)           │
│ • Custom hidden-titlebar command bar, tabs, split containers │
│ • Settings center, command palette, search bar, About modal  │
│ • Multi-line paste banner, exit cards, close confirmations   │
│ • Signals/computed/effects; writes config & spawns actions    │
└──────────────────────┬──────────────────────────────────────┘
                       │ nshm module calls (batched snapshots, commands)
┌──────────────────────▼──────────────────────────────────────┐
│ Rust nshm extension (ext/nori-native)                        │
│ • engine.rs : session registry, reader threads, 60fps budget │
│ • pty.rs    : Win32 ConPTY (CreatePseudoConsole + PTY pipes)  │
│               + automatic PipeFallback transport             │
│ • grid.rs   : Screen grid, alternate screen, scroll region,  │
│               24-bit/256 colors, wide CJK + combining marks  │
│ • vt.rs     : Incremental VT/ANSI state machine (CSI/OSC/DCS)│
│ • encoding.rs : Streaming UTF-8 / GBK(CP936) / auto decoder   │
│ • keys.rs   : Key/mouse/paste encoding, bracketed-paste guard│
│ • config.rs : JSON config, keybindings, schema defaults       │
│ • paths.rs  : portable.flag vs %APPDATA% path resolution     │
│ • updater.rs: Ed25519 + SHA256 verify, mirror fallback,      │
│               channel-specific safe update & rollback        │
│ • sys.rs    : Profile/WSL discovery, HKCU Explorer menu,     │
│               diagnostics, structured local logging          │
│ • TerminalSurface (Painter): Direct2D/DirectWrite grid draw  │
└─────────────────────────────────────────────────────────────┘
```

### Hard rules

- **Native only:** never target GPUI, TUI or Web for Nori. Build/run with `nsh dev`, `nsh build`, `nsh test --target windows --headless`, and package with `nsh package --target windows`.
- **No per-cell JS bridging:** Rust reads and parses PTY output on background threads, merges bursts under a frame budget, and pushes dirty-row/visible snapshots to the native Painter surface. TSX never renders 10,000 `<Text>` cells.
- **Public crates only:** dependencies come from crates.io / public git and repository source. Never check in or reference private prebuilt `.lib` or machine-local DLL paths.

## Local development environment

Verified toolchain:

- **NSH CLI 0.12.0 (`7b4d3a7`)** with `windows-linker` component installed (`%LOCALAPPDATA%\nsh`).
- **Rust stable MSVC** (built and tested on Rust 1.101.0, `x86_64-pc-windows-msvc`) with `rustfmt` and `clippy`.
- **Visual Studio Build Tools 2022** with MSVC 14.44 and Windows SDK 10.0.26100 (or newer). Plain PowerShell works — `cargo build` finds MSVC automatically, no `vcvars` needed.
- **libclang** available (`LIBCLANG_PATH` pointing to its folder).
- **Inno Setup 6.7+** (`ISCC.exe`) for building the Setup installer.
- **Node.js 22+** for building the docs website and running release manifest scripts.

### Important Windows path-length rule

Use a **short local path** such as `C:\dev\nori` or `C:\mt`. NSH's native crate build emits many `target/debug/build/<crate>/<hash>/out` `-L` flags; deeply nested project paths push the linker command line past Windows' 32,767-character `CreateProcess` limit and cause `nsh rustc-cache: failed to run rustc ... (os error 2)`.

## Common commands

Run from the repository root (`C:\dev\nori`):

```powershell
# 1. Fast Rust unit tests (55+ tests: VT parser, grid, wide chars, encoding, scrollback,
#    split tree, config, portable paths, updater signatures, rollback & mirror logic)
cargo test --manifest-path ext/nori-native/Cargo.toml
cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/nori-native/Cargo.toml --all -- --check

# 2. TypeScript/TSX type check (uses cached TypeScript 7.1.2 offline)
$env:NSH_RUSTC_CACHE = "0"   # avoids rustc wrapper path quirks on Windows
nsh check --format json

# 3. Build the native host binary without packaging
nsh build

# 4. Run headless native integration tests (serial Windows target, real ConPTY/pipes,
#    app.press / app.keyboard.press / app.drag / app.compose, isolated APPDATA)
$env:APPDATA = "C:\dev\nori-test-appdata"
$env:NORI_UPDATE_MIRROR_URL = ""
nsh test App.test.tsx --reporter default

# 5. Real ConPTY verification on healthy Windows kernels (skips or fails if ConPTY broken)
$env:NORI_REQUIRE_REAL_CONPTY = "1"
cargo test --manifest-path ext/nori-native/Cargo.toml --lib conpty_ -- --test-threads=1
```

> **Do not run concurrent `cargo` or `nsh` builds in the same working tree** — Cargo locks `target/` and parallel invocations just block each other. `nsh test` first compile can take 4–10 minutes; subsequent incremental runs are much faster. Setting `NSH_RUSTC_CACHE=0` avoids rustc-cache wrapper issues.

## Packaging locally

Generate a development self-signed certificate into your user certificate store (`Cert:\CurrentUser\My` only, no trust-store changes, output files outside the repo):

```powershell
.\scripts\new-dev-cert.ps1
```

Build all three packages (Inno Setup `.exe` + portable `.zip` + MSIX `.msix`):

```powershell
.\scripts\build-windows.ps1 -OutDir "C:\dev\nori\dist\windows"
```

Or portable only (much faster for updater E2E):

```powershell
.\scripts\build-windows.ps1 -OnlyPortable -OutDir "C:\dev\nori\dist\windows"
```

To run the local `127.0.0.1` HTTP self-update end-to-end test (`e.g. 0.1.11 → 0.2.0` positive update preserving `data/`, plus tampered zip, forged signature, copy-failure rollback and mirror fallback negative tests):

```powershell
.\scripts\test-update-e2e.ps1
```

## Project layout

```
C:\dev\nori
├── App.tsx                     # Root TSX component
├── App.test.tsx                # Headless native E2E test suite (17 scenarios)
├── nsh.json                    # NSH app manifest (id, version, capabilities, windows)
├── ext/nori-native/            # Rust nshm native extension
│   └── src/                    # engine, pty, vt, grid, encoding, keys, config, paths, updater, sys, term, render
├── src/                        # TSX UI: PaneView, SettingsView, Overlays, About, store, ui.tsx design primitives, testBridge
├── assets/                     # SVG icon source & brand assets
├── themes/                     # Palette definitions
├── keys/release.pub            # Public Ed25519 update verification key (public!)
├── scripts/                    # Build, packaging, manifest signing, cert & E2E scripts
├── docs/                       # ARCHITECTURE.md, DECISIONS.md (ADRs), STATUS.md, screenshots/
├── .github/workflows/          # ci.yml, release.yml, pages.yml, release-cache.yml
└── website/                    # VitePress bilingual site (base /nori/)
```

## Sandboxing & capabilities

`nsh.json` declares explicit least-privilege `capabilities` for JS/TSX:

```json
{
  "windows": { "kinds": ["normal"], "max": 4 },
  "clipboard": true,
  "homeDir": true,
  "fs": { "read": ["${homeDir}/.nori-test-bridge"], "write": ["${homeDir}/.nori-test-bridge"] },
  "host": ["nori-*"]
}
```

Production file I/O, network downloads, registry `HKCU` keys and process spawning happen inside the native Rust extension, not inside the JS sandbox (JS/TSX has **no** network capability). The single narrow filesystem grant `${homeDir}/.nori-test-bridge` exists solely for the cross-process test bridge: headless `App.test.tsx` uses `host.on("nori-test", ...)`, while `NativeShot.test.tsx` running under `nsh test --target windows --headless` uses atomic JSON request/reply files in that directory to drive the offscreen Direct2D app (`host.handlers` is not available on platform targets). A production launch never sends requests to the bridge.

## CI and release process

- **CI (`.github/workflows/ci.yml`):** PRs (only those targeting `main`, non-draft; new pushes cancel superseded runs) and pushes to `main` first run a lightweight `changes` job that classifies changed paths. Documentation/website-only changes (`*.md`, `docs/`, `website/`, issue/PR templates, etc.) skip Windows builds and only run the Ubuntu `docs` job (VitePress build + link check); code or workflow changes run `windows-rust` (`cargo fmt --check`, `clippy -D warnings`, `cargo test`, strict real-ConPTY tests) and `windows-nsh` (installs fixed NSH 0.12.0 + `windows-linker` via `scripts/install-nsh.ps1` after SHA256 verification — never runs `install.ps1` or `nsh upgrade` — then runs `nsh check` asserting 0 errors/0 warnings, `nsh build` and `nsh test App.test.tsx`) in parallel on `windows-latest`; `workflow_dispatch` forces all jobs. Every Windows job copies the repo to the short path `C:\mt` before restoring caches (`actions/cache` v6; all actions run on the Node 24 runtime). Cache keys use a normalized hash of `ext/nori-native/Cargo.lock` with the workspace crate's own version stripped (stable across version bumps, changes only when dependencies change) and cache Cargo registry, `ext/nori-native/target`, root `target\{debug,describe,runner}` and TypeScript 7.1.2 in separate families; exact hits skip redundant saves. PRs only restore caches and never save them, so caches are written only by code runs on `main`; release runner cache warming lives in `.github/workflows/release-cache.yml` (triggered by `main` pushes touching dependency/packaging/release workflow files or manual dispatch), removing the skipped job from PRs while tag-triggered Release runs still restore the same `main` caches. No Chinese mirrors are configured in CI so crates.io and npmjs official registries are used directly.
- **Release (`.github/workflows/release.yml`):** pushing a `v*` tag (or manual dispatch with a tag, optionally `dry_run: true` to build, sign and stage `latest.json(.sig)` and release notes without publishing) verifies tag version matches `nsh.json` and `ext/nori-native/Cargo.toml`, restores the NSH and release-runner caches from the default branch (`main`), builds all three packages, signs MSIX using `MSIX_CERT_PFX_BASE64` + `MSIX_CERT_PASSWORD` secrets, generates `latest.json` / `latest.json.sig` with `NORI_UPDATE_SIGNING_KEY` and `SHA256SUMS.txt`, generates Chinese-first release notes via `scripts/make-release-notes.mjs` (with a collapsed English summary) and publishes a non-draft Release with both versioned and stable alias assets. Publishing the Release triggers `pages.yml` to mirror `latest.json` and redeploy GitHub Pages.
- **Pages (`.github/workflows/pages.yml`):** on pushes to `main` touching website paths, Release publication or manual dispatch, installs dependencies with `actions/setup-node@v7` npm caching and `npm ci` (official npm registry), mirrors `latest.json(.sig)`, builds VitePress, verifies internal links/anchors/assets via `scripts/check-links.mjs`, then uploads and deploys GitHub Pages.

For design trade-offs and past architectural decisions, see [`docs/DECISIONS.md`](https://github.com/tiramission/nori/blob/main/docs/DECISIONS.md).
