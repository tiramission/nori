#!/usr/bin/env node
/**
 * Build GitHub Release notes from CHANGELOG.md section for the version, plus installation,
 * SmartScreen / MSIX certificate trust, self-update, and checksum verification instructions.
 *
 * Usage: node scripts/make-release-notes.mjs --version=0.1.0 --tag=v0.1.0 --out=release-notes.md
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = {};
for (const a of process.argv.slice(2)) {
  const m = /^--([^=]+)=(.*)$/.exec(a);
  if (m) args[m[1]] = m[2];
}

const pkgVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "nsh.json"), "utf8")).version;
const version = args.version || pkgVersion;
const tag = args.tag || `v${version}`;
const outPath = path.resolve(args.out || path.join(repoRoot, "dist", "release-notes.md"));

const changelog = fs.readFileSync(path.join(repoRoot, "CHANGELOG.md"), "utf8");
const re = new RegExp(`(^|\\n)##\\s+\\[?${version.replace(/\./g, "\\.")}\\]?[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s+\\[|$)`);
const m = re.exec(changelog);
const section = m ? m[2].trim() : `Initial public release of Nori ${version}.`;

// Build the compare link from the next (older) changelog version, if any.
const headingRe = /^##\s+\[?(\d+\.\d+\.\d+)\]?/gm;
const versions = [];
let hm;
while ((hm = headingRe.exec(changelog)) !== null) versions.push(hm[1]);
const prevVersion = versions[versions.indexOf(version) + 1] || "";
const changelogLink = prevVersion
  ? `https://github.com/tiramission/nori/compare/v${prevVersion}...${tag}`
  : `https://github.com/tiramission/nori/releases/tag/${tag}`;

const text = `## Nori ${version}

Nori is a native Windows terminal built with **NSH 0.12.0 (Win32 + Direct2D/DirectWrite)**, a TypeScript (TSX) shell UI, and a high-performance **Rust** core (VT parser, screen grid, ConPTY / pipe transport, signed self-update). Open source under MIT, zero telemetry.

### What's Changed

${section}

---

### Downloads

| Package | File | Best for |
| --- | --- | --- |
| **Installer (recommended)** | \`Nori-${version}-setup.exe\` | Per-user Inno Setup installer (Chinese-first wizard, English selectable). Installs to \`%LOCALAPPDATA%\\Programs\\Nori\` with **no administrator prompt**, Start Menu shortcut, Explorer "在此处打开 Nori" right-click menu, self-update support. |
| **Portable (green)** | \`Nori-${version}-windows-x86_64.zip\` | Unzip anywhere and run \`Nori.exe\`. Ships with \`portable.flag\`: config, logs, and cache stay in \`data\` folder next to the exe — nothing written to \`%APPDATA%\` or the registry. |
| **MSIX package** | \`Nori-${version}-windows-x86_64.msix\` + \`Nori.cer\` | Windows app package for sideloading with self-signed certificate trust. |
| Update metadata | \`latest.json\`, \`latest.json.sig\`, \`SHA256SUMS.txt\` | Signed update manifest (Ed25519 detached signature), per-asset SHA-256 hashes. |

Fixed-name aliases (\`Nori-setup.exe\`, \`Nori-portable.zip\`, \`Nori.msix\`) are also attached for stable direct links.

### SmartScreen notice (please read)

Nori is an independent open-source project and has **not purchased a commercial EV/OV Authenticode code-signing certificate**. Windows SmartScreen may therefore show a blue "Windows protected your PC" prompt for \`setup.exe\` or \`Nori.exe\` on first run. To proceed after verifying the SHA-256 hash below: click **More info (更多信息)** → **Run anyway (仍要运行)**. MSIX packages have a stricter signature check and require trusting the public certificate below.

### Installing the MSIX self-signed certificate

Download both \`Nori-${version}-windows-x86_64.msix\` and the **public certificate** \`Nori.cer\` into the same folder. In PowerShell (**run for yourself; never disables Windows security** — imports into your current user's trusted people store only, or ask an admin for \`LocalMachine\\TrustedPeople\`):

\`\`\`powershell
# Per-user trust (no admin needed on many Windows 11 builds for TrustedPeople; otherwise open elevated PowerShell):
Import-Certificate -FilePath .\\Nori.cer -CertStoreLocation Cert:\\CurrentUser\\TrustedPeople

# Optional — machine-wide trust (requires an elevated PowerShell session):
# Import-Certificate -FilePath .\\Nori.cer -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople

Add-AppxPackage -Path .\\Nori-${version}-windows-x86_64.msix
\`\`\`

To remove trust later: \`Get-ChildItem Cert:\\CurrentUser\\TrustedPeople | Where-Object Subject -eq "CN=Nori" | Remove-Item\`. Nori itself never modifies your certificate stores, registry policies, or system PATH.

### Self-update

- **Portable (zip)** and **Installer (setup.exe)** builds check \`latest.json\` on startup (configurable, can be disabled in Settings → System) and verify **Ed25519 manifest signature + per-asset SHA-256 + per-asset detached signature** before touching any file. Portable updates preserve \`portable.flag\` and the entire \`data\` folder, back up existing binaries, and roll back automatically on failure.
- **MSIX** compares package versions and updates through the Windows package manager (\`Add-AppxPackage\`), never overwriting sandboxed files directly.

### Verifying downloads

\`\`\`powershell
Get-FileHash -Algorithm SHA256 .\\Nori-${version}-setup.exe
# Compare with SHA256SUMS.txt from this release.
\`\`\`

${version === "0.1.1" ? `### Upgrade note (MSIX package identity)\n\nStarting with \`0.1.1\`, Nori's App ID / MSIX identity is \`io.github.tiramission.nori\` (previously \`io.github.tiramission.mytermnsh\`). If you installed the \`0.1.0\` MSIX package, run \`Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage\` once before installing the \`0.1.1\` MSIX. Your \`%APPDATA%\\\\Nori\` settings are preserved. Portable \`.zip\` and Inno \`setup.exe\` in-place self-updates work across repositories via GitHub's automatic redirects (and future versions read the new \`nori\` endpoints directly).\n\n` : ""}**Full Changelog**: ${changelogLink}
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, text, "utf8");
console.log(`Wrote release notes: ${outPath} (${text.length} bytes)`);
