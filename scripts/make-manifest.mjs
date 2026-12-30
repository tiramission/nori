#!/usr/bin/env node
/**
 * Generate and self-verify signed update manifest (latest.json + detached latest.json.sig)
 * using Node 22 built-in crypto (Ed25519). Zero external npm dependencies.
 *
 * Environment / flags (flags use --name=value):
 *   --version=0.1.0                Release version (required unless --tag given)
 *   --tag=v0.1.0                   Release tag (default: v<version>)
 *   --base-url=<url>               Download URL prefix (default: GitHub release download/<tag>)
 *   --assets-dir=<dir>             Directory holding the three built packages (default: dist/windows)
 *   --out-dir=<dir>                Directory to write latest.json and latest.json.sig (default: assets-dir)
 *   --key-file=<path>              Path to base64 secret key file (default: env NORI_UPDATE_SIGNING_KEY content or path)
 *   --pub-file=<path>              Path to base64 public key file (default: keys/release.pub)
 *   --changelog=<path>             CHANGELOG.md path (default: CHANGELOG.md)
 *   --portable-name=<filename>     Override portable asset file name
 *   --inno-name=<filename>         Override Inno setup asset file name
 *   --msix-name=<filename>         Override MSIX asset file name
 *   --channel=stable               Update channel (default: stable)
 *
 * Produces an UpdateManifest matching ext/nori-native/src/updater.rs:
 *   { version, channel, publishedAt, notes, assets: { portable: {url, sha256, size, signature}, inno, msix } }
 * and verifies both keypair correspondence with keys/release.pub and every signature it writes.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    const m = /^--([^=]+)=(.*)$/.exec(arg);
    if (m) out[m[1]] = m[2];
    else if (arg.startsWith("--")) out[arg.slice(2)] = "true";
  }
  return out;
}

const flags = parseArgs(process.argv.slice(2));

function extractChangelogNotes(changelogPath, version) {
  if (!changelogPath || !fs.existsSync(changelogPath)) {
    return `Nori ${version}\n\nSee https://github.com/tiramission/myterm-nsh/releases/tag/v${version}`;
  }
  const text = fs.readFileSync(changelogPath, "utf8");
  const re = new RegExp(`(^|\\n)##\\s+\\[?${version.replace(/\./g, "\\.")}\\]?[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s+\\[|$)`);
  const m = re.exec(text);
  if (!m) return `Nori ${version}\n\nSee CHANGELOG.md for full release notes.`;
  const body = m[2].trim();
  return `## Nori ${version}\n\n${body}`;
}

function loadKeyMaterial() {
  const keyFile = flags["key-file"] || process.env.NORI_UPDATE_KEY_FILE || "";
  let rawSecret = "";
  if (flags["key-value"]) {
    rawSecret = String(flags["key-value"]).trim();
  } else if (process.env.NORI_UPDATE_SIGNING_KEY && !keyFile) {
    const v = process.env.NORI_UPDATE_SIGNING_KEY.trim();
    // Support both literal base64/hex secret and file path in secret env.
    if (fs.existsSync(v) && fs.statSync(v).isFile()) rawSecret = fs.readFileSync(v, "utf8").trim();
    else rawSecret = v;
  } else if (keyFile) {
    rawSecret = fs.readFileSync(path.resolve(keyFile), "utf8").trim();
  } else {
    throw new Error("Signing key missing: set NORI_UPDATE_SIGNING_KEY or pass --key-file=<path>.");
  }

  rawSecret = rawSecret.replace(/^ed25519:/, "").trim();
  let seed;
  if (/^[0-9a-fA-F]{64}$/.test(rawSecret)) {
    seed = Buffer.from(rawSecret, "hex");
  } else {
    seed = Buffer.from(rawSecret, "base64");
  }
  if (seed.length !== 32) {
    throw new Error(`Signing key must decode to 32-byte Ed25519 seed, got ${seed.length} bytes.`);
  }

  const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
  const privKey = crypto.createPrivateKey({
    key: Buffer.concat([pkcs8Prefix, seed]),
    format: "der",
    type: "pkcs8",
  });
  return { seed, privKey };
}

function loadPublicKey(expectedPath) {
  const pubPath = path.resolve(expectedPath || path.join(repoRoot, "keys", "release.pub"));
  const rawPub = fs.readFileSync(pubPath, "utf8").trim().replace(/^ed25519:/, "");
  const pubBytes = Buffer.from(rawPub, "base64");
  if (pubBytes.length !== 32) throw new Error("release.pub must contain 32-byte Ed25519 public key in base64.");
  // RFC 8410 SPKI DER for Ed25519: SEQUENCE { SEQUENCE { OID 1.3.101.112 }, BIT STRING { 0x00 || 32-byte key } }
  // 12-byte header (30 2a 30 05 06 03 2b 65 70 03 21 00) + 32-byte key = 44 bytes total.
  const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
  const pubKey = crypto.createPublicKey({
    key: Buffer.concat([spkiPrefix, pubBytes]),
    format: "der",
    type: "spki",
  });
  return { pubKey, pubBytes, rawPubBase64: pubBytes.toString("base64") };
}

function main() {
  if (flags["sign-file"]) {
    const { privKey } = loadKeyMaterial();
    const { pubKey, rawPubBase64 } = loadPublicKey(flags["pub-file"]);
    if (flags["skip-pub-check"] !== "1") {
      const derivedSpki = crypto.createPublicKey(privKey).export({ format: "der", type: "spki" });
      const derivedRawB64 = derivedSpki.subarray(derivedSpki.length - 32).toString("base64");
      if (derivedRawB64 !== rawPubBase64) throw new Error("Signing key does not match release.pub");
    }
    const filePath = path.resolve(flags["sign-file"]);
    const bytes = fs.readFileSync(filePath);
    const sigB64 = crypto.sign(null, bytes, privKey).toString("base64");
    if (!crypto.verify(null, bytes, pubKey, Buffer.from(sigB64, "base64"))) {
      throw new Error("sign-file signature verification failed");
    }
    const sigOut = flags["sig-out"]
      ? path.resolve(flags["sig-out"])
      : path.join(path.dirname(filePath), path.basename(filePath, ".json") + ".json.sig");
    fs.writeFileSync(sigOut, Buffer.from(sigB64, "utf8"));
    console.log(`Signed ${filePath} -> ${sigOut}`);
    return;
  }

  const tag = flags.tag || (flags.version ? `v${flags.version}` : "");
  const version = flags.version || (tag ? tag.replace(/^v/, "") : "");
  if (!version || !tag) throw new Error("Either --version or --tag is required.");

  const baseUrl = (flags["base-url"] || `https://github.com/tiramission/myterm-nsh/releases/download/${tag}`).replace(/\/+$/, "");
  const assetsDir = path.resolve(flags["assets-dir"] || path.join(repoRoot, "dist", "windows"));
  const outDir = path.resolve(flags["out-dir"] || assetsDir);
  fs.mkdirSync(outDir, { recursive: true });

  const { privKey } = loadKeyMaterial();
  const { pubKey, rawPubBase64 } = loadPublicKey(flags["pub-file"]);

  // Verify private key matches the embedded public key (unless --skip-pub-check=1 for isolated key unit tests).
  if (flags["skip-pub-check"] !== "1") {
    const derivedSpki = crypto.createPublicKey(privKey).export({ format: "der", type: "spki" });
    const derivedRawB64 = derivedSpki.subarray(derivedSpki.length - 32).toString("base64");
    if (derivedRawB64 !== rawPubBase64) {
      throw new Error("Signing private key does NOT match the public key in keys/release.pub (refusing to publish unverifiable manifest).");
    }
  }

  const portableName = flags["portable-name"] || `Nori-${version}-windows-x86_64.zip`;
  const innoName = flags["inno-name"] || `Nori-${version}-setup.exe`;
  const msixName = flags["msix-name"] || `Nori-${version}-windows-x86_64.msix`;

  function buildAsset(fileName) {
    const fp = path.join(assetsDir, fileName);
    if (!fs.existsSync(fp)) throw new Error(`Asset file missing: ${fp}`);
    const buf = fs.readFileSync(fp);
    if (buf.length === 0) throw new Error(`Asset file is empty: ${fp}`);
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const signature = crypto.sign(null, buf, privKey).toString("base64");
    // Immediate self-verify
    if (!crypto.verify(null, buf, pubKey, Buffer.from(signature, "base64"))) {
      throw new Error(`Self-verification of asset signature failed for ${fileName}`);
    }
    return {
      url: `${baseUrl}/${fileName}`,
      sha256,
      size: buf.length,
      signature,
    };
  }

  const notes = extractChangelogNotes(flags.changelog || path.join(repoRoot, "CHANGELOG.md"), version);

  const manifest = {
    version,
    channel: flags.channel || "stable",
    publishedAt: new Date().toISOString(),
    notes,
    assets: {
      portable: buildAsset(portableName),
      inno: buildAsset(innoName),
      msix: buildAsset(msixName),
    },
  };

  const jsonText = JSON.stringify(manifest, null, 2);
  const jsonBytes = Buffer.from(jsonText, "utf8");
  const detachedSigB64 = crypto.sign(null, jsonBytes, privKey).toString("base64");

  if (!crypto.verify(null, jsonBytes, pubKey, Buffer.from(detachedSigB64, "base64"))) {
    throw new Error("Detached latest.json.sig verification failed during self-check.");
  }

  const manifestOut = path.join(outDir, "latest.json");
  const sigOut = path.join(outDir, "latest.json.sig");
  fs.writeFileSync(manifestOut, jsonBytes);
  fs.writeFileSync(sigOut, Buffer.from(detachedSigB64, "utf8"));

  console.log(`Wrote signed manifest: ${manifestOut}`);
  console.log(`Wrote detached signature: ${sigOut}`);
  console.log(`version=${version} tag=${tag} baseUrl=${baseUrl}`);
}

main();
