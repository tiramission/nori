# Security Policy (English)

> Secondary English edition. The primary Chinese document is [SECURITY.md](SECURITY.md).

## Supported Versions

Only the latest stable release published on [GitHub Releases](https://github.com/tiramission/nori/releases) receives security fixes.

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |

## Reporting a Vulnerability

Please **do not** open public GitHub Issues for security vulnerabilities.

Report vulnerabilities privately using [GitHub Private Vulnerability Reporting](https://github.com/tiramission/nori/security/advisories/new) on this repository (Security → Advisories → Report a vulnerability).

Include:
- Affected version and package type (Inno installer, portable `.zip`, MSIX).
- Windows version and whether ConPTY (`transport` in session info) or pipe fallback was active.
- Clear reproduction steps, proof-of-concept bytes/scripts (especially VT escape sequences, OSC sequences or update manifest payloads), and expected vs. actual impact.

We aim to acknowledge reports within 72 hours and publish a fix or mitigation as quickly as feasible.

## Scope & Trust Model Highlights

- **Terminal escape sequences & OSC**: Terminal content comes from child processes and is treated as untrusted input. OSC 52 clipboard writes and similar capabilities are handled conservatively.
- **Paste protection**: Multi-line paste content is blocked behind an explicit confirmation prompt by default to prevent paste-jacking attacks.
- **Self-update trust**: Update manifests and payloads must pass Ed25519 signature verification against the public key embedded in Nori (`keys/release.pub`) and SHA256/size checks. Network sources default to HTTPS GitHub Releases plus an HTTPS Pages mirror; loopback HTTP override is only accepted for `127.0.0.1`/`localhost` for testing.
- **No telemetry**: Nori collects zero telemetry. The only outbound network connections initiated by Nori are update checks/downloads (when enabled or manually requested).
- **JS/TSX sandbox least privilege**: TSX has no network capability. Its only `fs` grant is `${homeDir}/.nori-test-bridge` (read/write), used exclusively by the automated test bridge (`src/testBridge.ts`) during `nsh test` runs. Production PTY, config, registry and updater I/O all execute inside the Rust extension.