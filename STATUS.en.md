# Nori Project Status

Last updated: 2027-01-01

This file tracks verified milestone and acceptance evidence for **Nori 0.2.0** (repository `tiramission/nori`, App ID `io.github.tiramission.nori`, site `https://tiramission.github.io/nori/` — Simplified Chinese first, English at `/nori/en/`, local path `C:\dev\nori`).

> Chinese is the primary edition; see [STATUS.md](STATUS.md).

## Milestone: v0.2.0 Terminal compatibility & input quality (released)

- Delivered through GitHub issues, milestones, branches and PRs: #3–#9, #2, #25 and release issue #30; tracking issue #18 (`v0.2.0` milestone).
- **P0 terminal protocol and input quality**: OSC 133 semantic prompts with exit-code indicator and prompt jumping (#3); OSC 8 hyperlinks with hover tooltip and `Ctrl+Click` confirmation (#4); DEC 1004 focus reporting and DEC 2026 synchronized output (#5); `boxdraw.rs` vector box/block drawing (#6); auto-encoding 512-byte sliding-window scoring (#7); NSH `windowControl` buttons, Windows 11 Snap Layouts, fullscreen hiding title/status bars with exit button (#8); OSC 52 clipboard write policy and Settings toggle (#9). Decisions in ADR-035.
- **Docs and workflow**: issue/PR workflow introduced (#2); bilingual CHANGELOG, README, ADR-035 and website installation/features/FAQ/configuration/development/roadmap guides updated.
- **CI pipeline (#25)**: split parallel `windows-nsh-check` and `windows-nsh-test` jobs while keeping the required check context; `changes` moved to `dorny/paths-filter@v4`, Rust toolchain to `dtolnay/rust-toolchain@stable`, cache keys to `hashFiles`; added `.github/actions/normalize-source-mtimes` to normalize tracked source mtimes; NSH check/test/runner caches moved to v3 (v2/v1 fallbacks retained) and `release-cache.yml` now triggers on `ext/nori-native/**`, `nsh.json`, `nsh.lock` and `.github/actions/**`. Exact-hit CI takes about 4m54s; the remaining cost is the cold Rust `cargo check` inside `nsh check` and the single `App.test.tsx` suite. Decisions in ADR-036.

## Local verification (0.2.0)

- `nsh check`: passed (0 errors, 0 warnings, exit 0); `nsh build`: passed (exit 0).
- `cargo fmt --all -- --check`: passed (exit 0).
- `cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings`: passed with 0 warnings (exit 0).
- `cargo test --manifest-path ext/nori-native/Cargo.toml --lib`: **86 passed / 0 failed / 1 ignored** (exit 0).
- `nsh test App.test.tsx --headless --reporter default`: **17 passed / 0 failed** (4m 23s, local pipe-fallback; recorded on the feature branch and re-verified by PR CI on real ConPTY on `windows-latest`).
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`: **6 tests passed / 0 failed** (4m 22s first run including a 2m 50s development-host rebuild; 1m 17s rerun after updating the self-check count), regenerating 12 real Direct2D screenshots with `Nori 0.2.0` and the `86 项 Rust 单元测试 · 17 项 Native 端到端测试` self-check line (`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`); `10`/`11`/`12` were captured in independent fresh app processes at their target initial viewport (avoiding an NSH headless limitation where DOM/surface presentation does not refresh after `setViewport`).
- The 7 website screenshots and `og-image.png` were synced and SHA-256 verified byte-identical: `01-hero-dark.png` / `og-image.png` `9222259b5eba4d84021fed1db43bfd49ec2a67fe491149c6b54c8239b401487c`, `02-splits-tabs.png` `ed9a5c7671d0db74f63f4bddeee0bc5801203ccd5fa0beda39dbdb053aa824ec`, `05-paste-confirm.png` `f2669b64199ec0e2a5f07d255ea017dbb1f6cf35abe0ea2496a3224064982906`, `07-command-palette.png` `b359672b63d0136bcd7fe8995a25cf42ea96582ca03151c5973909addf0a4ec8`, `08-settings-light.png` `16e9c40d3c55a1d315ac9db98e79f3177f0c0d14c3e84dbf792f966cf5a401c8`, `10-narrow-700x500.png` `E0AD9EA54995D7EE5BC0E3CF43A8A1F35D1CE77A19204054E3774BD4E637D97B`, `12-font-picker.png` `4AF16660E4D97ABFA3A86EB3518397C2F9C5166ED4C4FDD761D4FBE80FFB9375`.
- Website build & offline link check: `npm run build` passed (12.09s); `node scripts/check-links.mjs` passed — **24 HTML pages, 986 href/src attributes (553 internal targets)**, canonical/hreflang/asset/anchor/version assertions green.
- `node scripts/make-release-notes.mjs --version=0.2.0 --tag=v0.2.0`: generates Chinese-first release notes (English summary collapsed in `<details>`) to `dist/release-notes.md`.
- Version numbers are bumped together in this release PR: `nsh.json`, `ext/nori-native/Cargo.toml`, `ext/nori-native/Cargo.lock`, `nsh.lock`, `website/package.json`, `src/store.ts` and screenshot fixtures are all `0.2.0`.
- Manual checklist (see ADR-035; not automatable under this headless host): on real Windows 11 hover maximize to confirm the Snap Layouts flyout, exit fullscreen via `Esc`/top-right button, and verify the OSC 8 confirmation dialog and blocked protocols. Snap Layouts platform-control mapping, fullscreen hide/restore and button behavior are covered by automated tests.

## Publication & release acceptance

The commit SHA, annotated `v0.2.0` tag target, main CI (cloud real ConPTY) / Release / Pages workflow run IDs, all published Release asset hashes, primary-vs-Pages `latest.json(.sig)` mirror comparison and full online verification results for 0.2.0 are recorded in full after publication in `C:\dev\nori-local-verification-evidence\VERIFICATION-0.2.0.md` and `online-v0.2.0-all-verifications.json`. We deliberately avoid post-tag documentation commits on `main` so that `main`, the tag target and the CI-green commit are strictly the same commit. Historical tags and Releases are never modified.

## Known limitations (disclosed)

- No commercial EV/OV code-signing certificate: `setup.exe` and portable `Nori.exe` may trigger SmartScreen; MSIX sideloading requires explicitly trusting the bundled `Nori.cer` in `CurrentUser\TrustedPeople`. Nori never modifies certificate trust stores itself.
- MSIX 0.1.9 self-update defect: `0.1.9` encoded the `\\?\` extended-length path returned by `fs::canonicalize()` as an invalid `file://%3F/...` URI during self-update, failing with `HRESULT 0x80070057` after download and verification succeeded; fixed in `0.1.11`. If you are still on MSIX 0.1.9, install `0.2.0` manually once (setup or MSIX) before using in-app self-update.
- Window background material: the NSH 0.12.0 Win32 host provides no whole-window numeric alpha (0–100% opacity) API; the available system-level capability is creation-time `transparent` plus runtime-switchable `backdrop` (Windows 11 build 22621+ maps to DWM Mica / Mica Alt / Acrylic). Nori offers Solid / Mica / Mica Alt in Settings and falls back to solid on older systems; the material applies globally including the terminal body, while Settings cards, menus, the command palette and dialogs stay solid; a two-phase transition avoids flashes. `windowOpacity` remains only for legacy `config.json` compatibility.
- On this development host `condrv` is unavailable (`CreatePseudoConsole` returns `0x80070006`), so local CLI tests use `pipe-fallback`; healthy Windows defaults to real ConPTY, and cloud CI verifies real ConPTY tests on `windows-latest` with `NORI_REQUIRE_REAL_CONPTY=1`. Screenshot `04-cjk-input.png` shows the built-in IME composition preview and cursor anchoring generated programmatically via the test bridge (no global IME driving).
- Old `/nori/zh/` bookmarks redirect to `/nori/`; deep legacy `/nori/zh/guide/*.html` links are not redirected page-by-page (see ADR-023).
