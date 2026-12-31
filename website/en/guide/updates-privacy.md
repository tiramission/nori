# Self-Update & Privacy

## How self-update works

Nori implements **real in-app self-update**, not just a link to a download page. You can trigger it manually from **About → 检查更新 (Check for updates)**, **Settings → Updates**, or the **命令面板 (Command Palette)**. If `autoCheckUpdates` is `true` (default), Nori also performs **one silent check in the background after startup** and shows only a non-intrusive banner/badge when a newer version exists — it never pops a modal or steals focus on launch.

### Update sources and mirror fallback

1. **Primary source (GitHub Releases):**
   `https://github.com/tiramission/nori/releases/latest/download/latest.json`
2. **Mirror source (GitHub Pages):**
   `https://tiramission.github.io/nori/latest.json`

If fetching or parsing from the primary URL fails (for example on networks where `github.com` is unreachable but `*.github.io` works), Nori automatically retries against the mirror URL. Detached signature files (`latest.json.sig`) are fetched from the same host that supplied the manifest. HTTPS requests use the native OS TLS backend (Windows SChannel), so no extra certificate bundle is required.

### Custom GitHub mirror

Go to **About → Software Update → GitHub mirror** and enter your own accelerator URL (stored as `updateMirrorUrl`; leave empty to use only official sources). Nori tries sources in the order **official → custom mirror → official Pages mirror**, moving on only when a source fails; anything a mirror serves must still pass Ed25519 signature and SHA-256 verification. Three forms are accepted:

| Form | Example | Scope |
| --- | --- | --- |
| Prefix | `https://ghproxy.net/` | Rewrites manifests and release assets to `<prefix><original GitHub URL>` (a trailing `/` is added automatically) |
| Template | `https://mirror.example/fetch?url={url}` | `{url}` is replaced with the percent-encoded original GitHub URL |
| Manifest URL | `https://mirror.example/nori/latest.json` | Used only as an extra manifest candidate; assets still download from the official URLs inside the manifest |

The URL must start with `https://`; invalid values are rejected with a reason. `NORI_UPDATE_MIRROR_URL` remains available for local testing (takes precedence over the setting and is treated as a manifest URL).

### Cryptographic verification

- **Detached Ed25519 signature on the manifest:** CI signs the canonical `latest.json` bytes with an Ed25519 release key and publishes the base64 signature as `latest.json.sig`. The public key (`keys/release.pub`) is embedded inside `Nori.exe` at build time. If `latest.json` fails signature verification, it is rejected immediately — even if it was served from a compromised mirror.
- **Per-asset SHA256 and signature:** `latest.json` contains `assets.portable`, `assets.inno` and `assets.msix`, each with `{ url, sha256, size, signature? }` and a `notes` field containing the extracted changelog section for that release.
- After downloading the selected package, Nori verifies **file size**, **SHA256 hash** and **asset signature** before presenting "Restart & Update" (or installing). A single modified byte in the package causes hash/signature mismatch and **aborts the update**, leaving the running installation completely untouched.

### Per-channel update strategy

Nori detects how the current process was launched and chooses a strategy that never corrupts its install model:

- **Portable `.zip` channel (`portable.flag` present):**
  1. Downloads the portable `.zip` in the background (with progress reported in the update banner/modal).
  2. Verifies SHA256 + Ed25519 signature.
  3. When you click **Restart & Update**, Nori extracts to a staging directory and launches a hidden helper process (no console window, no UAC).
  4. The helper waits for the old `Nori.exe` process to exit, backs up the old program files to a temporary rollback directory, and copies the new files over the installation folder **excluding `data\` and `portable.flag`** — so your settings, logs, cache and session state are preserved 100%.
  5. It launches the new `Nori.exe`. If copying fails (for example a file lock — `NORI_UPDATE_SIMULATE_COPY_FAIL` is used in automated tests to simulate this), it **rolls back** the backup and relaunches your original version.

- **Inno Setup installer channel (standard mode):**
  1. Downloads `Nori-<version>-setup.exe`, verifies SHA256 + signature.
  2. On confirmation, exits Nori and runs the installer with `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` targeting the current installation directory. Because the installer is `PrivilegesRequired=lowest` into `%LOCALAPPDATA%\Programs\Nori`, this upgrade runs **without UAC**.

- **MSIX channel (`isMsix` runtime detection):**
  1. Downloads the new `.msix` package, verifies SHA256 + signature, and compares the package version.
  2. Launches Windows package installation for that `.msix` (sideloading requires `Nori.cer` to remain trusted in `TrustedPeople`, see [Installation](./installation.html)). Nori **never** attempts to overwrite `.exe` files inside an MSIX sandboxed package folder.

### Testing update URLs on localhost

For local end-to-end QA only, Nori honors environment variable overrides (`NORI_UPDATE_MANIFEST_URL`, `NORI_UPDATE_MIRROR_URL`, `NORI_UPDATE_SIG_URL`). Only `https://` URLs or loopback `http://127.0.0.1` / `http://localhost` URLs are accepted; plain HTTP to remote hosts is refused to prevent network downgrade attacks.

## Privacy

Nori is designed to collect **nothing** about you:

- **Zero telemetry:** no usage analytics, feature counters, session duration reports, keyboard logging, command tracking, or device fingerprinting.
- **Zero crash uploads:** panics or errors stay on your machine in local log files. You can manually copy diagnostics from the **About** page to paste into a GitHub issue yourself.
- **Only one outbound network endpoint family in normal use:** when update checking is enabled, Nori makes an HTTPS GET request for `latest.json` to `github.com` (and only on failure to `tiramission.github.io`) and downloads release assets from `github.com` when you choose to update. Set `autoCheckUpdates` to `false` to disable automatic checks entirely; then no network requests are made by Nori itself unless you click "Check for updates".
- **Shell child processes:** your shell (`pwsh`, `cmd`, `wsl`) and the programs you run inside it make their own network connections subject to their own policies — that's inherent to being a terminal emulator, not telemetry from Nori.
- **Local data stays local:** configuration, session state, exported buffers and structured logs are plain files on your disk in the paths listed in [Configuration Reference](./configuration.html). Portable Mode keeps every byte inside `<exe-dir>\data\`.
