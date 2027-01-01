//! Signed self-update engine (Ed25519 detached signature on `latest.json` + SHA-256 per asset).
//!
//! Channels:
//! - `portable`: download zip -> SHA256 + signature check -> safe extract (no `data/`) ->
//!   external hidden PowerShell swap (preserves `portable.flag` and `data/`, backup + rollback on failure).
//! - `inno`: download `setup.exe` -> verify -> external hidden `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` upgrade.
//! - `msix`: package update branch — verify `.msix` then apply it through the Windows
//!   `PackageManager` API in-process with `ForceTargetAppShutdown` + `RegisterApplicationRestart`
//!   (never overwrite sandbox exe files, never rely on a package-identity child process).
//!
//! Network sources: GitHub Releases `latest/download/latest.json` first, official Pages mirror fallback.
//! `NORI_UPDATE_MANIFEST_URL` override is restricted to `https://` or `http://127.0.0.1` / `http://localhost`
//! (for local E2E tests).

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const RELEASE_PUBLIC_KEY_B64: &str = include_str!("../../../keys/release.pub");
pub const PRIMARY_MANIFEST_URL: &str =
    "https://github.com/tiramission/nori/releases/latest/download/latest.json";
pub const MIRROR_MANIFEST_URL: &str = "https://tiramission.github.io/nori/latest.json";

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Optional file-based update E2E hook (`<dataDir>/e2e-update.json`). MSIX apps are launched
/// through the shell AppsFolder with a clean environment, so the installed real-update E2E
/// writes this file into the package's LocalCache data directory instead of relying on env.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct E2eUpdateSpec {
    manifest_url: Option<String>,
    mirror_url: Option<String>,
    sig_url: Option<String>,
    auto_apply: Option<bool>,
    marker_path: Option<String>,
    error_report_path: Option<String>,
    trace_path: Option<String>,
    exit_after_marker: Option<bool>,
}

fn parse_e2e_update_spec(text: &str) -> E2eUpdateSpec {
    serde_json::from_str(text).unwrap_or_default()
}

/// Appends a diagnostic line to the optional E2E trace file so CI can inspect the MSIX update
/// lifecycle even when the packaged process is terminated by Windows deployment.
fn e2e_trace(msg: &str) {
    let Some(path) = e2e_var("NORI_E2E_TRACE_PATH").filter(|s| !s.trim().is_empty()) else {
        return;
    };
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "[{}] {msg}", now_ms());
    }
}

fn e2e_update_spec() -> &'static E2eUpdateSpec {
    static SPEC: OnceLock<E2eUpdateSpec> = OnceLock::new();
    SPEC.get_or_init(|| {
        let path = crate::paths::global().data_dir.join("e2e-update.json");
        match fs::read_to_string(&path) {
            Ok(text) => parse_e2e_update_spec(&text),
            Err(_) => E2eUpdateSpec::default(),
        }
    })
}

/// Reads an updater/E2E setting from the environment first, then from `e2e-update.json`.
pub fn e2e_var(key: &str) -> Option<String> {
    if let Ok(v) = std::env::var(key) {
        return Some(v);
    }
    let spec = e2e_update_spec();
    match key {
        "NORI_UPDATE_MANIFEST_URL" => spec.manifest_url.clone(),
        "NORI_UPDATE_MIRROR_URL" => spec.mirror_url.clone(),
        "NORI_UPDATE_SIG_URL" => spec.sig_url.clone(),
        "NORI_UPDATE_AUTO_APPLY" => spec
            .auto_apply
            .map(|b| if b { "1" } else { "0" }.to_string()),
        "NORI_E2E_MARKER_PATH" => spec.marker_path.clone(),
        "NORI_E2E_ERROR_REPORT_PATH" => spec.error_report_path.clone(),
        "NORI_E2E_TRACE_PATH" => spec.trace_path.clone(),
        "NORI_E2E_EXIT_AFTER_MARKER" => spec
            .exit_after_marker
            .map(|b| if b { "1" } else { "0" }.to_string()),
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Portable,
    Inno,
    Msix,
}

impl UpdateChannel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Portable => "portable",
            Self::Inno => "inno",
            Self::Msix => "msix",
        }
    }

    pub fn from_asset_key(s: &str) -> Self {
        match s {
            "inno" => Self::Inno,
            "msix" => Self::Msix,
            _ => Self::Portable,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpdatePlan {
    PortableSwap {
        preserve_flag: bool,
        preserve_data_dir: bool,
    },
    InnoSilentUpgrade {
        args: Vec<String>,
        allow_dir_override: bool,
    },
    MsixPackageUpdate {
        allow_raw_exe_overwrite: bool,
        uses_add_appx_package: bool,
    },
}

/// Pure decision describing how an update is applied on a given channel.
pub fn update_plan_for(channel: UpdateChannel) -> UpdatePlan {
    match channel {
        UpdateChannel::Portable => UpdatePlan::PortableSwap {
            preserve_flag: true,
            preserve_data_dir: true,
        },
        UpdateChannel::Inno => UpdatePlan::InnoSilentUpgrade {
            args: vec![
                "/VERYSILENT".into(),
                "/SUPPRESSMSGBOXES".into(),
                "/NORESTART".into(),
                "/CLOSEAPPLICATIONS".into(),
            ],
            allow_dir_override: true,
        },
        UpdateChannel::Msix => UpdatePlan::MsixPackageUpdate {
            allow_raw_exe_overwrite: false,
            uses_add_appx_package: true,
        },
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestAsset {
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub size: u64,
    #[serde(default)]
    pub signature: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateAssets {
    pub portable: ManifestAsset,
    pub inno: ManifestAsset,
    pub msix: ManifestAsset,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateManifest {
    pub version: String,
    #[serde(default = "default_channel")]
    pub channel: String,
    #[serde(default, rename = "publishedAt")]
    pub published_at: String,
    #[serde(default)]
    pub notes: String,
    pub assets: UpdateAssets,
}

fn default_channel() -> String {
    "stable".into()
}

impl UpdateManifest {
    pub fn parse(json_bytes: &[u8]) -> Result<Self, String> {
        let m: UpdateManifest =
            serde_json::from_slice(json_bytes).map_err(|e| format!("latest.json 格式无效: {e}"))?;
        if parse_version(&m.version).is_none() {
            return Err(format!("更新清单版本号无效: {}", m.version));
        }
        for (k, a) in [
            ("portable", &m.assets.portable),
            ("inno", &m.assets.inno),
            ("msix", &m.assets.msix),
        ] {
            if a.url.trim().is_empty() {
                return Err(format!("更新清单缺少 {k} 下载地址"));
            }
            normalize_sha256(&a.sha256)?;
        }
        Ok(m)
    }

    pub fn asset_for(&self, channel: UpdateChannel) -> &ManifestAsset {
        match channel {
            UpdateChannel::Portable => &self.assets.portable,
            UpdateChannel::Inno => &self.assets.inno,
            UpdateChannel::Msix => &self.assets.msix,
        }
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn normalize_sha256(s: &str) -> Result<String, String> {
    let t = s.trim().trim_start_matches("sha256:").to_ascii_lowercase();
    if t.len() != 64 || !t.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("SHA256 格式无效（应为 64 位十六进制）".into());
    }
    Ok(t)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

pub fn parse_key_32(s: &str) -> Result<[u8; 32], String> {
    let t = s.trim().trim_start_matches("ed25519:");
    if t.len() == 64 && t.bytes().all(|b| b.is_ascii_hexdigit()) {
        let mut out = [0u8; 32];
        for (i, chunk) in t.as_bytes().as_chunks::<2>().0.iter().enumerate() {
            let hi = (chunk[0] as char).to_digit(16).unwrap() as u8;
            let lo = (chunk[1] as char).to_digit(16).unwrap() as u8;
            out[i] = (hi << 4) | lo;
        }
        return Ok(out);
    }
    let bytes = B64
        .decode(t.as_bytes())
        .map_err(|e| format!("公钥 base64 解码失败: {e}"))?;
    if bytes.len() != 32 {
        return Err(format!("公钥长度错误: 期望 32 字节，实际 {}", bytes.len()));
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Ok(out)
}

pub fn release_verifying_key() -> Result<VerifyingKey, String> {
    let raw = parse_key_32(RELEASE_PUBLIC_KEY_B64)?;
    VerifyingKey::from_bytes(&raw).map_err(|e| format!("无效发布公钥: {e}"))
}

pub fn verifying_key_from_str(s: &str) -> Result<VerifyingKey, String> {
    let raw = parse_key_32(s)?;
    VerifyingKey::from_bytes(&raw).map_err(|e| format!("无效公钥: {e}"))
}

/// Verify detached base64 Ed25519 signature over `message` with public key (base64/hex).
pub fn verify_detached_b64(pubkey: &str, message: &[u8], sig_b64: &str) -> Result<(), String> {
    let key = verifying_key_from_str(pubkey)?;
    verify_detached_key(&key, message, sig_b64)
}

pub fn verify_detached_key(
    key: &VerifyingKey,
    message: &[u8],
    sig_b64: &str,
) -> Result<(), String> {
    let sig_bytes = B64
        .decode(sig_b64.trim().as_bytes())
        .map_err(|e| format!("签名 base64 解码失败: {e}"))?;
    let sig = Signature::from_slice(&sig_bytes).map_err(|e| format!("签名格式无效: {e}"))?;
    key.verify(message, &sig)
        .map_err(|_| "Ed25519 签名验证失败：更新包或清单不可信".to_string())
}

/// Numeric semver-ish comparison: 0.1.0 < 0.1.1 < 0.1.0-beta? Standard: prerelease < release.
/// Returns `Some(Ordering)` comparing `a` vs `b`, `None` if malformed.
pub fn compare_versions(a: &str, b: &str) -> Option<std::cmp::Ordering> {
    let pa = parse_version(a)?;
    let pb = parse_version(b)?;
    match pa.0.cmp(&pb.0) {
        std::cmp::Ordering::Equal => match (pa.1.as_str(), pb.1.as_str()) {
            ("", "") => Some(std::cmp::Ordering::Equal),
            ("", _) => Some(std::cmp::Ordering::Greater),
            (_, "") => Some(std::cmp::Ordering::Less),
            (x, y) => Some(x.cmp(y)),
        },
        o => Some(o),
    }
}

fn parse_version(v: &str) -> Option<([u64; 4], String)> {
    let v = v.trim().trim_start_matches('v');
    let (core, pre) = match v.split_once('-') {
        Some((c, p)) => (c, p.split('+').next().unwrap_or(p)),
        None => (v, ""),
    };
    let mut nums = [0u64; 4];
    let parts: Vec<&str> = core.split('.').collect();
    if parts.len() < 2 || parts.len() > 4 {
        return None;
    }
    for (i, p) in parts.iter().enumerate() {
        if p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        nums[i] = p.parse().ok()?;
    }
    Some((nums, pre.to_string()))
}

pub fn is_portable_dir(exe_dir: &Path) -> bool {
    exe_dir.join("portable.flag").exists()
}

/// Determine update channel from environment and directory layout.
pub fn channel_for(exe_dir: &Path, is_msix: bool, portable_flag: bool) -> UpdateChannel {
    if is_msix {
        UpdateChannel::Msix
    } else if portable_flag || is_portable_dir(exe_dir) {
        UpdateChannel::Portable
    } else if exe_dir.join("unins000.exe").is_file() {
        UpdateChannel::Inno
    } else {
        // Unpackaged development folder: zip directory replacement is non-destructive.
        UpdateChannel::Portable
    }
}

pub fn current_channel() -> UpdateChannel {
    channel_for(&crate::sys::exe_dir(), crate::sys::is_msix_package(), false)
}

/// User-configurable GitHub download accelerator / mirror.
///
/// Accepted forms (persisted as `updateMirrorUrl` in config.json):
/// - URL prefix, e.g. `https://ghproxy.net/` → `<prefix>https://github.com/...`
/// - URL template containing `{url}`, e.g. `https://mirror.example/proxy?url={url}`
/// - Complete manifest URL ending in `.json` (served together with its `.json.sig`)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpdateMirror {
    Prefix(String),
    Template(String),
    Manifest(String),
}

impl UpdateMirror {
    /// Returns a URL that fetches `original` through this mirror, if it can be rewritten.
    pub fn rewrite(&self, original: &str) -> Option<String> {
        match self {
            Self::Prefix(prefix) => Some(format!("{prefix}{original}")),
            Self::Template(template) => {
                Some(template.replace("{url}", &url_encode_component(original)))
            }
            Self::Manifest(_) => None,
        }
    }
}

/// Parse and validate a persisted `updateMirrorUrl` value. Empty input means "disabled".
pub fn parse_update_mirror(raw: &str) -> Result<Option<UpdateMirror>, String> {
    let value = raw.trim();
    if value.is_empty() {
        return Ok(None);
    }
    if value.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("更新镜像地址不能包含空白或控制字符".into());
    }
    if value.contains("{url}") {
        validate_manifest_url(&value.replace("{url}", "https://github.com/tiramission/nori"))?;
        return Ok(Some(UpdateMirror::Template(value.to_string())));
    }
    let without_query = value.split(['?', '#']).next().unwrap_or(value);
    if without_query.to_ascii_lowercase().ends_with(".json") {
        validate_manifest_url(value)?;
        return Ok(Some(UpdateMirror::Manifest(value.to_string())));
    }
    let prefix = if value.ends_with('/') {
        value.to_string()
    } else {
        format!("{value}/")
    };
    validate_manifest_url(&format!("{prefix}https://github.com/tiramission/nori"))?;
    Ok(Some(UpdateMirror::Prefix(prefix)))
}

/// Public validation entry used by config saving and the UI bridge.
pub fn validate_update_mirror_setting(raw: &str) -> Result<(), String> {
    parse_update_mirror(raw).map(|_| ())
}

fn url_encode_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 3 / 2);
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// Effective mirror from `NORI_UPDATE_MIRROR_URL` (tests/override) or persisted config.
fn configured_mirror() -> Result<Option<UpdateMirror>, String> {
    if let Some(env_mirror) = e2e_var("NORI_UPDATE_MIRROR_URL") {
        let trimmed = env_mirror.trim();
        if !trimmed.is_empty() {
            validate_manifest_url(trimmed)?;
            // Environment override keeps its historical meaning: a complete manifest URL.
            return Ok(Some(UpdateMirror::Manifest(trimmed.to_string())));
        }
    }
    let report = crate::config::load_from_file(&crate::engine::runtime_config_path(), Vec::new());
    parse_update_mirror(&report.config.update_mirror_url)
}

/// Given a base candidate list (for pure tests), build the deduplicated source order.
fn build_manifest_urls(
    primary: &str,
    official_mirror: &str,
    mirror: Option<&UpdateMirror>,
) -> Vec<String> {
    let mut urls = vec![primary.to_string()];
    if let Some(m) = mirror {
        let candidate = match m {
            UpdateMirror::Manifest(u) => Some(u.clone()),
            other => other.rewrite(primary),
        };
        if let Some(c) = candidate {
            urls.push(c);
        }
    }
    urls.push(official_mirror.to_string());
    let mut seen = std::collections::BTreeSet::new();
    urls.retain(|u| seen.insert(u.clone()));
    urls
}

/// Candidate URLs for downloading a manifest asset: official URL first, then configured mirror.
fn build_asset_urls(asset_url: &str, mirror: Option<&UpdateMirror>) -> Vec<String> {
    let mut urls = vec![asset_url.to_string()];
    if let Some(m) = mirror
        && let Some(rewritten) = m.rewrite(asset_url)
        && rewritten != asset_url
    {
        urls.push(rewritten);
    }
    urls
}

pub fn manifest_urls() -> Result<Vec<String>, String> {
    if let Some(custom) = e2e_var("NORI_UPDATE_MANIFEST_URL") {
        let u = custom.trim().to_string();
        if u.is_empty() {
            return Err("NORI_UPDATE_MANIFEST_URL 为空".into());
        }
        validate_manifest_url(&u)?;
        let mirror_override = e2e_var("NORI_UPDATE_MIRROR_URL")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let mut urls = vec![u];
        if let Some(m) = mirror_override {
            validate_manifest_url(&m)?;
            urls.push(m);
        }
        return Ok(urls);
    }
    let mirror = match configured_mirror() {
        Ok(m) => m,
        Err(e) => {
            log::warn!("忽略无效的更新镜像配置: {e}");
            None
        }
    };
    Ok(build_manifest_urls(
        PRIMARY_MANIFEST_URL,
        MIRROR_MANIFEST_URL,
        mirror.as_ref(),
    ))
}

pub fn validate_manifest_url(url: &str) -> Result<(), String> {
    let u = url.trim();
    if u.starts_with("https://") {
        return Ok(());
    }
    if u.starts_with("http://127.0.0.1:") || u.starts_with("http://localhost:") {
        return Ok(());
    }
    Err(format!(
        "更新源 URL 必须使用 HTTPS（或本地回环 HTTP 测试地址）: {u}"
    ))
}

fn sig_url_for(manifest_url: &str) -> String {
    if let Some(explicit) = e2e_var("NORI_UPDATE_SIG_URL")
        && !explicit.trim().is_empty()
    {
        return explicit.trim().to_string();
    }
    if let Some(stripped) = manifest_url.strip_suffix(".json") {
        format!("{stripped}.json.sig")
    } else {
        format!("{manifest_url}.sig")
    }
}

fn http_agent() -> ureq::Agent {
    let builder = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout(Duration::from_secs(180))
        .user_agent("Nori-Updater/0.1 (https://github.com/tiramission/nori)");
    // ureq 2.x's `native-tls` feature only provides the adapter; without explicitly attaching a
    // connector every https:// request fails with "no TLS backend is configured". Use the OS
    // TLS stack (SChannel on Windows) so system certificate updates and enterprise roots work.
    match ureq::native_tls::TlsConnector::builder().build() {
        Ok(connector) => builder
            .tls_connector(std::sync::Arc::new(connector))
            .build(),
        Err(e) => {
            log::error!("初始化系统 TLS 失败，更新请求可能无法通过 HTTPS 完成: {e}");
            builder.build()
        }
    }
}

fn fetch_bytes(url: &str) -> Result<Vec<u8>, String> {
    validate_manifest_url(url)?;
    let resp = http_agent()
        .get(url)
        .call()
        .map_err(|e| format!("请求 {url} 失败: {e}"))?;
    let mut buf = Vec::new();
    resp.into_reader()
        .take(16 * 1024 * 1024)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取 {url} 响应失败: {e}"))?;
    Ok(buf)
}

/// Fetch and verify manifest (`latest.json` + `.sig` Ed25519 signature), falling back from primary to mirror.
pub fn fetch_verified_manifest() -> Result<UpdateManifest, String> {
    fetch_verified_manifest_with_key(&release_verifying_key()?)
}

pub fn fetch_verified_manifest_with_key(key: &VerifyingKey) -> Result<UpdateManifest, String> {
    let urls = manifest_urls()?;
    let mut errors: Vec<String> = Vec::new();
    for base in urls {
        let attempt = (|| -> Result<UpdateManifest, String> {
            let json_bytes = fetch_bytes(&base)?;
            let sig_url = sig_url_for(&base);
            let sig_text = String::from_utf8(fetch_bytes(&sig_url)?)
                .map_err(|_| "latest.json.sig 不是 UTF-8 文本".to_string())?;
            verify_detached_key(key, &json_bytes, &sig_text)?;
            UpdateManifest::parse(&json_bytes)
        })();
        match attempt {
            Ok(m) => return Ok(m),
            Err(e) => errors.push(format!("{base}: {e}")),
        }
    }
    Err(format!(
        "所有更新源检查失败（主源与镜像均已回退尝试）：{}",
        errors.join("；")
    ))
}

pub fn download_asset(
    asset: &ManifestAsset,
    dest: &Path,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<(), String> {
    validate_manifest_url(&asset.url)?;
    let expected_sha = normalize_sha256(&asset.sha256)?;
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建下载目录失败: {e}"))?;
    }
    let mirror = match configured_mirror() {
        Ok(m) => m,
        Err(e) => {
            log::warn!("忽略无效的更新镜像配置: {e}");
            None
        }
    };
    let candidates = build_asset_urls(&asset.url, mirror.as_ref());
    let tmp = dest.with_extension("part");
    let mut errors: Vec<String> = Vec::new();
    for candidate in &candidates {
        validate_manifest_url(candidate)?;
        let result = (|| -> Result<(), String> {
            let resp = http_agent()
                .get(candidate)
                .call()
                .map_err(|e| format!("下载更新包失败: {e}"))?;
            let total = resp
                .header("Content-Length")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(asset.size);
            let mut reader = resp.into_reader();
            let mut file =
                fs::File::create(&tmp).map_err(|e| format!("创建临时下载文件失败: {e}"))?;
            let mut hasher = Sha256::new();
            let mut buf = vec![0u8; 128 * 1024];
            let mut received: u64 = 0;
            loop {
                let n = reader
                    .read(&mut buf)
                    .map_err(|e| format!("读取下载流失败: {e}"))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
                file.write_all(&buf[..n])
                    .map_err(|e| format!("写入更新包失败: {e}"))?;
                received += n as u64;
                on_progress(received, total.max(received));
            }
            file.sync_all().ok();
            drop(file);
            let digest = hasher.finalize();
            let got_hex = {
                let mut s = String::with_capacity(64);
                for b in digest {
                    s.push_str(&format!("{b:02x}"));
                }
                s
            };
            if got_hex != expected_sha {
                return Err(format!(
                    "更新包 SHA256 校验失败（期望 {expected_sha}，实际 {got_hex}），已拒绝更新"
                ));
            }
            if asset.size > 0 && received != asset.size {
                return Err(format!(
                    "更新包大小不一致（期望 {}，实际 {received}）",
                    asset.size
                ));
            }
            Ok(())
        })();
        match result {
            Ok(()) => {
                let _ = fs::remove_file(dest);
                fs::rename(&tmp, dest).map_err(|e| format!("保存下载包失败: {e}"))?;
                return Ok(());
            }
            Err(e) => {
                let _ = fs::remove_file(&tmp);
                errors.push(format!("{candidate}: {e}"));
            }
        }
    }
    Err(if candidates.len() > 1 {
        format!(
            "所有下载源均失败（已尝试官方源与镜像）：{}",
            errors.join("；")
        )
    } else {
        errors.join("；")
    })
}

fn is_user_data_rel(rel: &Path) -> bool {
    for comp in rel.components() {
        if let Component::Normal(os) = comp {
            let s = os.to_string_lossy();
            if s.eq_ignore_ascii_case("data") {
                return true;
            }
        }
    }
    if let Some(name) = rel.file_name().map(|s| s.to_string_lossy())
        && name.eq_ignore_ascii_case("portable.flag")
    {
        return true;
    }
    false
}

/// Extract a portable release zip safely into `dest_dir`, refusing `..` / absolute traversal
/// and never extracting `data/` or `portable.flag` from the archive.
pub fn extract_portable_zip(zip_path: &Path, dest_dir: &Path) -> Result<PathBuf, String> {
    if dest_dir.exists() {
        fs::remove_dir_all(dest_dir).map_err(|e| format!("清理旧解压目录失败: {e}"))?;
    }
    fs::create_dir_all(dest_dir).map_err(|e| format!("创建解压目录失败: {e}"))?;
    let file = fs::File::open(zip_path).map_err(|e| format!("无法打开更新 zip: {e}"))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| format!("更新 zip 无法解析（文件可能损坏或被篡改）: {e}"))?;
    if archive.is_empty() {
        return Err("更新 zip 为空".into());
    }
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("读取 zip 条目 {i} 失败: {e}"))?;
        let rel = entry
            .enclosed_name()
            .ok_or_else(|| format!("zip 包含不安全的相对路径，已拒绝解压: {}", entry.name()))?;
        // Reject Windows drive prefixes too (C:\...).
        if rel.components().any(|c| {
            matches!(
                c,
                Component::Prefix(_) | Component::RootDir | Component::ParentDir
            )
        }) {
            return Err(format!(
                "zip 包含非法路径前缀，已拒绝解压: {}",
                entry.name()
            ));
        }
        if is_user_data_rel(&rel) {
            continue;
        }
        let out_path = dest_dir.join(&rel);
        if entry.is_dir() || entry.name().ends_with('/') {
            fs::create_dir_all(&out_path).map_err(|e| format!("创建目录失败: {e}"))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建父目录失败: {e}"))?;
            }
            let mut out_file =
                fs::File::create(&out_path).map_err(|e| format!("创建解压文件失败: {e}"))?;
            io::copy(&mut entry, &mut out_file).map_err(|e| format!("解压写入失败: {e}"))?;
        }
    }
    // Locate payload root: either dest_dir directly (Nori.exe at zip root) or a single wrapper folder.
    if dest_dir.join("Nori.exe").is_file() {
        let flag = dest_dir.join("portable.flag");
        if !flag.exists() {
            fs::File::create(&flag).map_err(|e| format!("无法创建便携标识文件: {e}"))?;
        }
        return Ok(dest_dir.to_path_buf());
    }
    let mut subdirs_with_exe = Vec::new();
    if let Ok(rd) = fs::read_dir(dest_dir) {
        for ent in rd.flatten() {
            let p = ent.path();
            if p.is_dir() && p.join("Nori.exe").is_file() {
                subdirs_with_exe.push(p);
            }
        }
    }
    if subdirs_with_exe.len() == 1 {
        let p = &subdirs_with_exe[0];
        let flag = p.join("portable.flag");
        if !flag.exists() {
            fs::File::create(&flag).map_err(|e| format!("无法创建便携标识文件: {e}"))?;
        }
        return Ok(p.clone());
    }
    Err("更新压缩包根目录中未找到 Nori.exe".into())
}

fn ps_single(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// PowerShell script for portable swap: preserves `data/` and `portable.flag`, backs up old files,
/// verifies post-copy `Nori.exe` hash against staged payload, rolls back on any error, writes `done.json`.
pub fn build_portable_script(
    target_dir: &Path,
    payload_dir: &Path,
    old_pid: u32,
    restart_exe: &Path,
    done_path: &Path,
) -> String {
    let target = ps_single(&target_dir.to_string_lossy());
    let payload = ps_single(&payload_dir.to_string_lossy());
    let restart = ps_single(&restart_exe.to_string_lossy());
    let done = ps_single(&done_path.to_string_lossy());
    let marker_env_set = std::env::var("NORI_E2E_MARKER_PATH").is_ok();
    let e2e_env_block = if marker_env_set {
        "$env:NORI_E2E_EXIT_AFTER_MARKER = '1'\n  $env:NORI_UPDATE_AUTO_APPLY = '0'\n"
    } else {
        "$env:NORI_UPDATE_AUTO_APPLY = '0'\n"
    };
    format!(
        r#"$ErrorActionPreference = 'Stop'
$TargetDir = {target}
$NewDir = {payload}
$OldPid = {old_pid}
$RestartExe = {restart}
$DonePath = {done}
$BackupDir = Join-Path ([System.IO.Path]::GetTempPath()) ("nori-update-backup-" + [guid]::NewGuid().ToString("N"))

function Write-Done($ok, $message) {{
    $obj = @{{ ok = [bool]$ok; message = [string]$message; at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }}
    $obj | ConvertTo-Json -Compress | Set-Content -LiteralPath $DonePath -Encoding UTF8
}}

try {{
    # Wait for the old app process to exit (max 45s).
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {{
        $p = Get-Process -Id $OldPid -ErrorAction SilentlyContinue
        if (-not $p) {{ break }}
        Start-Sleep -Milliseconds 200
    }}
    Start-Sleep -Milliseconds 400

    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    # Backup current app files (never user data).
    robocopy $TargetDir $BackupDir /E /XD data /XF portable.flag | Out-Null
    if ($LASTEXITCODE -ge 8) {{ throw "Backup robocopy failed ($LASTEXITCODE)" }}

    $swapped = $false
    try {{
        robocopy $NewDir $TargetDir /E /XD data /XF portable.flag | Out-Null
        if ($LASTEXITCODE -ge 8) {{ throw "Update robocopy failed ($LASTEXITCODE)" }}
        if ($env:NORI_UPDATE_SIMULATE_COPY_FAIL -eq '1') {{ throw "Simulated copy failure for rollback test" }}
        # Pure .NET SHA256 + raw JSON version check: do not depend on Get-FileHash, which is a
        # script-module cmdlet that disappears when the host app inherits a custom PSModulePath
        # (e.g. from PowerShell 7, VS Code or CI shells).
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try {{
            $newHash = [System.BitConverter]::ToString($sha.ComputeHash([System.IO.File]::ReadAllBytes((Join-Path $NewDir 'Nori.exe'))))
            $curHash = [System.BitConverter]::ToString($sha.ComputeHash([System.IO.File]::ReadAllBytes((Join-Path $TargetDir 'Nori.exe'))))
        }} finally {{
            $sha.Dispose()
        }}
        if ($newHash -ne $curHash) {{ throw "Post-swap Nori.exe hash mismatch" }}
        $appJsonText = [System.IO.File]::ReadAllText((Join-Path $TargetDir 'nsh\app.json'))
        if ($appJsonText -notmatch '"version"\s*:\s*"[0-9]+\.[0-9]+\.[0-9]+"') {{ throw "Post-swap nsh/app.json version check failed" }}
        if (-not (Test-Path -LiteralPath (Join-Path $TargetDir 'portable.flag'))) {{
            New-Item -ItemType File -Force -Path (Join-Path $TargetDir 'portable.flag') | Out-Null
        }}
        $swapped = $true
    }} catch {{
        # Roll back from backup.
        robocopy $BackupDir $TargetDir /E /XD data /XF portable.flag | Out-Null
        Write-Done $false ("更新替换失败，已回滚到原版本: " + $_.Exception.Message)
        {e2e_env_block}
        Start-Process -FilePath $RestartExe -WorkingDirectory $TargetDir
        Remove-Item -LiteralPath $BackupDir -Recurse -Force -ErrorAction SilentlyContinue
        exit 1
    }}

    if ($swapped) {{
        Write-Done $true "Updated successfully"
        {e2e_env_block}
        Start-Process -FilePath $RestartExe -WorkingDirectory $TargetDir
    }}
    Remove-Item -LiteralPath $BackupDir -Recurse -Force -ErrorAction SilentlyContinue
    exit 0
}} catch {{
    Write-Done $false ("更新过程出错: " + $_.Exception.Message)
    exit 2
}}
"#,
    )
}

pub fn build_inno_script(
    setup_exe: &Path,
    old_pid: u32,
    restart_exe: &Path,
    dir_override: Option<&str>,
    done_path: &Path,
) -> String {
    let setup = ps_single(&setup_exe.to_string_lossy());
    let restart = ps_single(&restart_exe.to_string_lossy());
    let done = ps_single(&done_path.to_string_lossy());
    let dir_lit = dir_override.map(ps_single).unwrap_or_else(|| "''".into());
    let dir_args = match dir_override {
        Some(d) if !d.trim().is_empty() => ", ('/DIR=' + $DirOverride)".to_string(),
        _ => String::new(),
    };
    format!(
        r#"$ErrorActionPreference = 'Stop'
$SetupExe = {setup}
$OldPid = {old_pid}
$RestartExe = {restart}
$DonePath = {done}
$DirOverride = {dir_lit}
function Write-Done($ok, $message) {{
    $obj = @{{ ok = [bool]$ok; message = [string]$message; at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }}
    $obj | ConvertTo-Json -Compress | Set-Content -LiteralPath $DonePath -Encoding UTF8
}}
try {{
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {{
        $p = Get-Process -Id $OldPid -ErrorAction SilentlyContinue
        if (-not $p) {{ break }}
        Start-Sleep -Milliseconds 200
    }}
    Start-Sleep -Milliseconds 500
    $args = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS'){dir_args}
    $proc = Start-Process -FilePath $SetupExe -ArgumentList $args -PassThru
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) {{
        Write-Done $false ("Inno 静默升级退出码: " + $proc.ExitCode)
        exit $proc.ExitCode
    }}
    Write-Done $true "Inno silent upgrade completed"
    $targetExe = $RestartExe
    if ($DirOverride -and (Test-Path -LiteralPath (Join-Path $DirOverride 'Nori.exe'))) {{
        $targetExe = Join-Path $DirOverride 'Nori.exe'
    }}
    Start-Process -FilePath $targetExe -WorkingDirectory (Split-Path -Parent $targetExe)
    exit 0
}} catch {{
    Write-Done $false ("Inno 升级异常: " + $_.Exception.Message)
    exit 2
}}
"#,
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateState {
    pub status: String, // idle | checking | available | upToDate | downloading | staging | readyToApply | applying | error
    #[serde(rename = "currentVersion")]
    pub current_version: String,
    #[serde(rename = "latestVersion")]
    pub latest_version: String,
    pub notes: String,
    pub progress: f32,
    pub error: String,
    #[serde(rename = "checkedAtMs")]
    pub checked_at_ms: u64,
    pub channel: String,
    #[serde(rename = "stagedPath")]
    pub staged_path: String,
    pub manual: bool,
}

impl UpdateState {
    pub fn new() -> Self {
        Self {
            status: "idle".into(),
            current_version: crate::sys::app_version(),
            latest_version: String::new(),
            notes: String::new(),
            progress: 0.0,
            error: String::new(),
            checked_at_ms: 0,
            channel: current_channel().as_str().into(),
            staged_path: String::new(),
            manual: false,
        }
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_else(|_| "{}".into())
    }
}

impl Default for UpdateState {
    fn default() -> Self {
        Self::new()
    }
}

static UPDATE_STATE: OnceLock<Mutex<UpdateState>> = OnceLock::new();

pub fn state_mutex() -> &'static Mutex<UpdateState> {
    UPDATE_STATE.get_or_init(|| Mutex::new(UpdateState::new()))
}

static EXIT_CLEANUP_HOOK: OnceLock<fn()> = OnceLock::new();

pub fn register_exit_cleanup_hook(hook: fn()) {
    let _ = EXIT_CLEANUP_HOOK.set(hook);
}

fn run_registered_exit_cleanup() {
    if let Some(h) = EXIT_CLEANUP_HOOK.get() {
        h();
    }
}
pub fn update_state_json() -> String {
    match state_mutex().lock() {
        Ok(s) => s.to_json(),
        Err(poisoned) => poisoned.into_inner().to_json(),
    }
}

pub fn reset_idle() {
    if let Ok(mut s) = state_mutex().lock() {
        *s = UpdateState::new();
    }
}

fn set_state<F: FnOnce(&mut UpdateState)>(f: F) {
    if let Ok(mut s) = state_mutex().lock() {
        f(&mut s);
    }
}

fn set_error(msg: &str) {
    e2e_trace(&format!("set_error: {msg}"));
    set_state(|s| {
        s.status = "error".into();
        s.error = msg.to_string();
        s.progress = 0.0;
    });
    let report_path = e2e_var("NORI_E2E_ERROR_REPORT_PATH");
    if let Some(p) = report_path.as_deref()
        && !p.trim().is_empty()
    {
        let _ = fs::write(p, msg.as_bytes());
    }
}

fn with_updates_root() -> PathBuf {
    crate::paths::global().cache_dir.join("updates")
}

/// Background check for updates (deduplicates concurrent checks/downloads).
pub fn check_for_updates_async(manual: bool) {
    {
        if let Ok(s) = state_mutex().lock()
            && matches!(
                s.status.as_str(),
                "checking" | "downloading" | "staging" | "applying"
            )
        {
            return;
        }
    }
    set_state(|s| {
        s.status = "checking".into();
        s.error.clear();
        s.manual = manual;
        s.progress = 0.0;
        s.channel = current_channel().as_str().into();
    });
    let _ = std::thread::Builder::new()
        .name("nori-update-check".into())
        .spawn(move || {
            let cur = crate::sys::app_version();
            match fetch_verified_manifest() {
                Ok(m) => {
                    let newer = compare_versions(&cur, &m.version)
                        .map(|o| o == std::cmp::Ordering::Less)
                        .unwrap_or(false);
                    set_state(|s| {
                        s.latest_version = m.version.clone();
                        s.notes = m.notes.clone();
                        s.checked_at_ms = now_ms();
                        s.progress = 100.0;
                        s.status = if newer {
                            "available".into()
                        } else {
                            "upToDate".into()
                        };
                    });
                    if newer && e2e_var("NORI_UPDATE_AUTO_APPLY").as_deref() == Some("1") {
                        apply_update_async();
                    }
                }
                Err(e) => {
                    set_state(|s| s.checked_at_ms = now_ms());
                    set_error(&e);
                }
            }
        });
}

/// Download, verify and stage/apply the available update asynchronously.
pub fn apply_update_async() {
    {
        if let Ok(s) = state_mutex().lock()
            && matches!(s.status.as_str(), "downloading" | "staging" | "applying")
        {
            return;
        }
    }
    set_state(|s| {
        s.status = "downloading".into();
        s.progress = 0.0;
        s.error.clear();
    });
    let _ = std::thread::Builder::new()
        .name("nori-update-apply".into())
        .spawn(move || {
            if let Err(e) = run_download_and_apply() {
                set_error(&e);
            }
        });
}

fn run_download_and_apply() -> Result<(), String> {
    let channel = current_channel();
    let manifest = fetch_verified_manifest()?;
    let cur = crate::sys::app_version();
    if compare_versions(&cur, &manifest.version)
        .map(|o| o != std::cmp::Ordering::Less)
        .unwrap_or(true)
    {
        set_state(|s| {
            s.status = "upToDate".into();
            s.latest_version = manifest.version.clone();
        });
        return Ok(());
    }
    let asset = manifest.asset_for(channel).clone();
    let work_dir = with_updates_root().join(format!("v{}", manifest.version));
    if work_dir.exists() {
        let _ = fs::remove_dir_all(&work_dir);
    }
    fs::create_dir_all(&work_dir).map_err(|e| format!("创建更新工作目录失败: {e}"))?;
    let file_name = asset
        .url
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or(match channel {
            UpdateChannel::Portable => "update.zip",
            UpdateChannel::Inno => "setup.exe",
            UpdateChannel::Msix => "update.msix",
        });
    let dest = work_dir.join(file_name);
    download_asset(&asset, &dest, |got, total| {
        let pct = if total > 0 {
            (got as f64 * 100.0 / total as f64) as f32
        } else {
            0.0
        };
        set_state(|s| s.progress = pct.clamp(0.0, 100.0));
    })?;

    // Optional per-asset detached signature (if manifest supplies one).
    if let Some(sig) = asset.signature.as_ref().filter(|s| !s.trim().is_empty()) {
        let bytes = fs::read(&dest).map_err(|e| format!("读取已下载包失败: {e}"))?;
        let key = release_verifying_key()?;
        verify_detached_key(&key, &bytes, sig)?;
    }

    let done_path = work_dir.join("done.json");
    let exe = crate::sys::exe_path();
    let exe_dir = crate::sys::exe_dir();
    let old_pid = std::process::id();

    set_state(|s| {
        s.status = "staging".into();
        s.progress = 100.0;
        s.staged_path = dest.to_string_lossy().into_owned();
    });

    let script_path = match channel {
        UpdateChannel::Portable => {
            let payload_parent = work_dir.join("extracted");
            let payload = extract_portable_zip(&dest, &payload_parent)?;
            let script = build_portable_script(&exe_dir, &payload, old_pid, &exe, &done_path);
            write_ps1_utf8_bom(&work_dir.join("apply-update.ps1"), &script)?
        }
        UpdateChannel::Inno => {
            let dir_override = std::env::var("NORI_UPDATE_INNO_DIR").ok();
            let script =
                build_inno_script(&dest, old_pid, &exe, dir_override.as_deref(), &done_path);
            write_ps1_utf8_bom(&work_dir.join("apply-update.ps1"), &script)?
        }
        UpdateChannel::Msix => {
            // MSIX branch: never touch sandbox exe files. Apply in-process via the documented
            // Windows PackageManager API (ForceTargetAppShutdown + RegisterApplicationRestart).
            // A child powershell/Add-AppxPackage would inherit this package's identity, making
            // deployment reject the package as in use while the UI stayed in "applying" forever.
            set_state(|s| {
                s.status = "applying".into();
                s.progress = 100.0;
                s.staged_path = dest.to_string_lossy().into_owned();
            });
            apply_msix_package_update(&dest)?;
            e2e_trace("apply_msix_package_update returned Ok; waiting for OS shutdown/relaunch");
            // Deployment normally terminates this process before returning (and the restart
            // registration relaunches the new build). If deployment completed while this process
            // is still alive, give Windows a short moment to shut it down; otherwise explicitly
            // relaunch the newly installed package and exit so the update never strands the user
            // on a closed app.
            std::thread::sleep(Duration::from_millis(1500));
            e2e_trace("still alive after 1500ms; invoking explicit package relaunch");
            relaunch_current_package_after_update();
            std::thread::sleep(Duration::from_millis(500));
            e2e_trace(&format!(
                "exiting old process (pid={}) after explicit relaunch",
                std::process::id()
            ));
            run_registered_exit_cleanup();
            std::process::exit(0);
        }
    };

    run_hidden_powershell(&script_path)?;
    set_state(|s| {
        s.status = "applying".into();
        s.progress = 100.0;
    });

    // Give UI time to paint the applying state, close all child shells cleanly, then exit.
    std::thread::sleep(Duration::from_millis(450));
    run_registered_exit_cleanup();
    std::process::exit(0);
}

fn write_ps1_utf8_bom(path: &Path, script: &str) -> Result<PathBuf, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建脚本目录失败: {e}"))?;
    }
    let mut out = Vec::with_capacity(script.len() + 3);
    out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    out.extend_from_slice(script.as_bytes());
    fs::write(path, &out).map_err(|e| format!("写入更新脚本失败: {e}"))?;
    Ok(path.to_path_buf())
}

/// Builds a `file:///` URI from a local filesystem path, percent-encoding bytes that are not
/// valid in a URI path (spaces, `#`, non-ASCII, ...). Windows `Uri` rejects unescaped paths.
fn path_to_file_uri(path: &Path) -> String {
    fn encode(s: &str) -> String {
        let mut out = String::with_capacity(s.len() + 16);
        for &b in s.as_bytes() {
            if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~' | b'/' | b':') {
                out.push(b as char);
            } else {
                out.push_str(&format!("%{b:02X}"));
            }
        }
        out
    }
    let normalized = path.to_string_lossy().replace('\\', "/");
    // `fs::canonicalize` on Windows returns a verbatim extended-length path such as
    // `\\?\C:\...` or `\\?\UNC\server\share\...`. Encoding the `?` would produce an
    // invalid host (`file://%3F/C:/...`), so strip the verbatim prefix before encoding.
    let normalized = if let Some(rest) = normalized.strip_prefix("//?/") {
        if rest
            .get(..4)
            .is_some_and(|p| p.eq_ignore_ascii_case("UNC/"))
        {
            format!("//{}", &rest[4..])
        } else {
            rest.to_string()
        }
    } else {
        normalized
    };
    if let Some(rest) = normalized.strip_prefix("//") {
        let (host, tail) = rest.split_once('/').unwrap_or((rest, ""));
        return format!("file://{}/{}", encode(host), encode(tail));
    }
    let stripped = normalized.strip_prefix('/').unwrap_or(&normalized);
    format!("file:///{}", encode(stripped))
}

#[cfg(windows)]
fn msix_error_text(err: &windows::core::Error) -> String {
    let code = err.code().0 as u32;
    let msg = err.message();
    if msg.trim().is_empty() {
        format!("HRESULT 0x{code:08X}")
    } else {
        format!("{msg} (HRESULT 0x{code:08X})")
    }
}

/// Applies a verified `.msix` in-process with the Windows deployment API. Registers for restart
/// first (required for non-UWP packaged apps) and forces the target app to shut down so the
/// running package is not reported as "in use". Returns an error instead of hanging if Windows
/// rejects the deployment, so the UI can show the failure and let the user retry.
#[cfg(windows)]
fn apply_msix_package_update(msix_path: &Path) -> Result<(), String> {
    use windows::Foundation::Uri;
    use windows::Management::Deployment::{AddPackageOptions, PackageManager};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    use windows::Win32::System::Recovery::{
        REGISTER_APPLICATION_RESTART_FLAGS, RegisterApplicationRestart,
    };
    use windows::core::{HSTRING, PCWSTR};
    use windows_future::AsyncStatus;

    let meta = fs::metadata(msix_path).map_err(|e| format!("更新包不存在或不可读: {e}"))?;
    if meta.len() == 0 {
        return Err("MSIX 更新包为空，已拒绝安装".into());
    }
    let abs = fs::canonicalize(msix_path).map_err(|e| format!("解析更新包路径失败: {e}"))?;
    let uri_text = path_to_file_uri(&abs);

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    // For non-UWP MSIX apps, RegisterApplicationRestart must be called before deployment starts
    // so Windows relaunches the app after the forced shutdown + package update.
    e2e_trace(&format!("apply_msix start path={uri_text}"));
    unsafe {
        match RegisterApplicationRestart(PCWSTR::null(), REGISTER_APPLICATION_RESTART_FLAGS(0)) {
            Ok(()) => {
                log::info!("已注册 MSIX 更新后自动重启 (RegisterApplicationRestart=Ok)");
                e2e_trace("RegisterApplicationRestart=Ok");
            }
            Err(e) => {
                log::warn!("注册 MSIX 更新后自动重启失败: {}", msix_error_text(&e));
                e2e_trace(&format!(
                    "RegisterApplicationRestart=Err {}",
                    msix_error_text(&e)
                ));
            }
        }
    }

    let uri = Uri::CreateUri(&HSTRING::from(uri_text.as_str()))
        .map_err(|e| format!("MSIX 更新包地址无效: {}", msix_error_text(&e)))?;
    log::info!(
        "开始 MSIX 自更新部署: uri={uri_text} currentPid={}",
        std::process::id()
    );
    let pm = PackageManager::new()
        .map_err(|e| format!("无法连接 Windows 包管理器: {}", msix_error_text(&e)))?;
    let opts = AddPackageOptions::new()
        .map_err(|e| format!("初始化 MSIX 安装选项失败: {}", msix_error_text(&e)))?;
    opts.SetForceTargetAppShutdown(true)
        .map_err(|e| format!("设置 MSIX 更新选项失败: {}", msix_error_text(&e)))?;
    let _ = opts.SetForceAppShutdown(true);
    let _ = opts.SetRetainFilesOnFailure(false);

    let op = pm
        .AddPackageByUriAsync(&uri, &opts)
        .map_err(|e| format!("启动 MSIX 更新失败: {}", msix_error_text(&e)))?;
    e2e_trace("AddPackageByUriAsync started");
    // ForceTargetAppShutdown asks Windows to close this very process before deployment can
    // finish. Wait with a bounded poll instead of an unbounded join: during a successful
    // update the deployment service terminates us and this loop never returns, while a
    // rejected or wedged deployment surfaces as an error instead of a forever-"applying" UI.
    let timeout_ms = std::env::var("NORI_UPDATE_APPLY_TIMEOUT_MS")
        .ok()
        .and_then(|v| v.trim().parse::<u64>().ok())
        .unwrap_or(120_000)
        .clamp(5_000, 600_000);
    let started = Instant::now();
    let final_status = loop {
        let status = op
            .Status()
            .map_err(|e| format!("查询 MSIX 更新状态失败: {}", msix_error_text(&e)))?;
        if status != AsyncStatus::Started {
            break status;
        }
        if started.elapsed() >= Duration::from_millis(timeout_ms) {
            return Err(format!(
                "MSIX 更新超时（{} 秒内 Windows 未完成部署）。请确认已退出其他 Nori 窗口后重试，或手动安装下载的更新包。",
                timeout_ms / 1000
            ));
        }
        std::thread::sleep(Duration::from_millis(150));
    };
    e2e_trace(&format!(
        "AddPackageByUriAsync completed: status={final_status:?} elapsedMs={}",
        started.elapsed().as_millis()
    ));
    let result = op
        .GetResults()
        .map_err(|e| format!("MSIX 更新被 Windows 拒绝: {}", msix_error_text(&e)))?;
    let err_text = result
        .ErrorText()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let ext = result.ExtendedErrorCode().map(|hr| hr.0).unwrap_or(0);
    log::info!(
        "MSIX 自更新部署操作完成: elapsedMs={} ext=0x{:08X} err={:?}",
        started.elapsed().as_millis(),
        ext as u32,
        err_text
    );
    e2e_trace(&format!(
        "GetResults: elapsedMs={} ext=0x{:08X} err={:?}",
        started.elapsed().as_millis(),
        ext as u32,
        err_text
    ));
    if ext < 0 || !err_text.trim().is_empty() {
        return Err(if !err_text.trim().is_empty() {
            format!("MSIX 更新失败: {}", err_text.trim())
        } else {
            format!("MSIX 更新失败（HRESULT 0x{:08X}）", ext as u32)
        });
    }
    log::info!("MSIX 自更新部署已提交: {uri_text}");
    Ok(())
}

/// Launches the freshly installed package through Explorer's AppsFolder activation, which runs
/// outside this process's package identity and therefore always resolves the new package version.
#[cfg(windows)]
fn relaunch_current_package_after_update() {
    let Some(pfn) = crate::sys::package_family_name() else {
        e2e_trace("relaunch skipped: no package family name");
        return;
    };
    let aumid = format!("shell:AppsFolder\\{pfn}!App");
    match std::process::Command::new("explorer.exe")
        .arg(&aumid)
        .spawn()
    {
        Ok(_) => {
            log::info!("已请求重新启动更新后的 MSIX 应用: {aumid}");
            e2e_trace(&format!("relaunch spawned: {aumid}"));
        }
        Err(e) => {
            log::warn!("重新启动更新后的 MSIX 应用失败: {e}");
            e2e_trace(&format!("relaunch spawn failed: {e}"));
        }
    }
}

#[cfg(not(windows))]
fn relaunch_current_package_after_update() {}

#[cfg(not(windows))]
fn apply_msix_package_update(_msix_path: &Path) -> Result<(), String> {
    Err("MSIX 更新仅支持 Windows".into())
}

fn run_hidden_powershell(script_path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Pin Windows PowerShell 5.1 executable from SystemRoot (avoids PATH shadowing) and
        // ensure its built-in system modules are on PSModulePath even when parent is PowerShell 7.
        let sysroot = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let ps_exe = format!(r"{sysroot}\System32\WindowsPowerShell\v1.0\powershell.exe");
        let ps_exe = if Path::new(&ps_exe).is_file() {
            ps_exe
        } else {
            "powershell.exe".to_string()
        };
        let builtin_mods = format!(r"{sysroot}\System32\WindowsPowerShell\v1.0\Modules");
        let mut mods = builtin_mods;
        if let Ok(pf) = std::env::var("ProgramFiles") {
            let pf_mods = format!(r"{pf}\WindowsPowerShell\Modules");
            mods.push(';');
            mods.push_str(&pf_mods);
        }
        if let Ok(existing) = std::env::var("PSModulePath")
            && !existing.trim().is_empty()
        {
            mods.push(';');
            mods.push_str(&existing);
        }
        std::process::Command::new(&ps_exe)
            .env("PSModulePath", mods)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-WindowStyle",
                "Hidden",
            ])
            .arg("-File")
            .arg(script_path)
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .map_err(|e| format!("启动隐藏更新助手失败: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = script_path;
        Err("当前平台不支持 Windows 自更新助手".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RFC8032_PUB_HEX: &str =
        "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
    const RFC8032_EMPTY_SIG_HEX: &str = "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b";

    fn hex_to_bytes(h: &str) -> Vec<u8> {
        (0..h.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&h[i..i + 2], 16).unwrap())
            .collect()
    }

    #[test]
    fn rfc8032_ed25519_positive_and_tamper_negative() {
        let sig_b64 = B64.encode(hex_to_bytes(RFC8032_EMPTY_SIG_HEX));
        verify_detached_b64(RFC8032_PUB_HEX, b"", &sig_b64).expect("RFC 8032 vector must verify");

        // Tampered message rejected.
        assert!(verify_detached_b64(RFC8032_PUB_HEX, b"tampered", &sig_b64).is_err());
        // Bit-flipped signature rejected.
        let mut bad = hex_to_bytes(RFC8032_EMPTY_SIG_HEX);
        bad[0] ^= 0x01;
        assert!(verify_detached_b64(RFC8032_PUB_HEX, b"", &B64.encode(bad)).is_err());
        // Wrong key rejected.
        assert!(
            verify_detached_b64(
                "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                b"",
                &sig_b64
            )
            .is_err()
        );
    }

    #[test]
    fn bundled_release_public_key_is_valid_and_matches_manifest_signature_shape() {
        let key = release_verifying_key()
            .expect("bundled release public key must be valid 32-byte Ed25519 key");
        // Generate a signature with an ephemeral SigningKey and verify with verifying key API.
        use ed25519_dalek::{Signer, SigningKey};
        let sk = SigningKey::from_bytes(&[7u8; 32]);
        let vk = sk.verifying_key();
        let msg = b"{\"version\":\"0.1.1\"}";
        let sig = sk.sign(msg);
        verify_detached_key(&vk, msg, &B64.encode(sig.to_bytes())).expect("sign/verify roundtrip");
        assert_eq!(key.to_bytes().len(), 32);
    }

    #[test]
    fn sha256_and_key_parsing() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert!(
            normalize_sha256("E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855")
                .is_ok()
        );
        assert!(normalize_sha256("not-a-hash").is_err());
        assert_eq!(parse_key_32(RFC8032_PUB_HEX).unwrap().len(), 32);
    }

    #[test]
    fn version_compare_semantics() {
        assert_eq!(
            compare_versions("0.1.0", "0.1.1"),
            Some(std::cmp::Ordering::Less)
        );
        assert_eq!(
            compare_versions("v0.1.0", "0.1.0"),
            Some(std::cmp::Ordering::Equal)
        );
        assert_eq!(
            compare_versions("1.0.0-beta.1", "1.0.0"),
            Some(std::cmp::Ordering::Less)
        );
        assert_eq!(
            compare_versions("0.2.0", "0.1.9"),
            Some(std::cmp::Ordering::Greater)
        );
        assert_eq!(compare_versions("bad", "0.1.0"), None);
    }

    #[test]
    fn manifest_parse_and_validation_and_urls() {
        let json = br#"{
            "version": "0.1.1",
            "channel": "stable",
            "notes": "Test release",
            "assets": {
                "portable": {"url": "http://127.0.0.1:8080/a.zip", "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "size": 10},
                "inno": {"url": "http://127.0.0.1:8080/a.exe", "sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "size": 20},
                "msix": {"url": "http://127.0.0.1:8080/a.msix", "sha256": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc", "size": 30}
            }
        }"#;
        let m = UpdateManifest::parse(json).unwrap();
        assert_eq!(m.version, "0.1.1");
        assert_eq!(m.asset_for(UpdateChannel::Inno).size, 20);
        assert!(UpdateManifest::parse(b"{bad json").is_err());

        assert!(validate_manifest_url("https://github.com/x/y").is_ok());
        assert!(validate_manifest_url("http://127.0.0.1:9999/latest.json").is_ok());
        assert!(validate_manifest_url("http://evil.example.com/latest.json").is_err());
        assert!(validate_manifest_url("file:///C:/x.json").is_err());
    }

    #[test]
    fn msix_file_uri_encodes_local_paths() {
        assert_eq!(
            path_to_file_uri(Path::new(
                r"C:\Users\Alice Smith\AppData\Local\Nori\cache\updates\v0.1.8\update #1.msix"
            )),
            "file:///C:/Users/Alice%20Smith/AppData/Local/Nori/cache/updates/v0.1.8/update%20%231.msix"
        );
        assert_eq!(
            path_to_file_uri(Path::new(r"C:\dev\nori\更新.msix")),
            "file:///C:/dev/nori/%E6%9B%B4%E6%96%B0.msix"
        );
        assert_eq!(
            path_to_file_uri(Path::new(r"\\server\share\dir\a.msix")),
            "file://server/share/dir/a.msix"
        );
        // `fs::canonicalize` returns verbatim paths; the `\\?\` prefix must not leak into the URI.
        assert_eq!(
            path_to_file_uri(Path::new(
                r"\\?\C:\Users\Alice Smith\AppData\Local\Nori\cache\updates\v0.1.9\update #1.msix"
            )),
            "file:///C:/Users/Alice%20Smith/AppData/Local/Nori/cache/updates/v0.1.9/update%20%231.msix"
        );
        assert_eq!(
            path_to_file_uri(Path::new(r"\\?\UNC\server\share\dir\a.msix")),
            "file://server/share/dir/a.msix"
        );
        assert_eq!(
            path_to_file_uri(Path::new(r"\\?\c:\dev\nori\更新.msix")),
            "file:///c:/dev/nori/%E6%9B%B4%E6%96%B0.msix"
        );
    }

    #[cfg(windows)]
    #[test]
    fn canonicalized_windows_path_produces_valid_file_uri() {
        let dir = std::env::temp_dir().join(format!("nori-uri-test-{}", std::process::id()));
        fs::create_dir_all(&dir).expect("create temp dir");
        let file = dir.join("update #1.msix");
        fs::write(&file, b"x").expect("write temp msix");
        let abs = fs::canonicalize(&file).expect("canonicalize temp msix");
        let uri = path_to_file_uri(&abs);
        assert!(uri.starts_with("file:///"), "unexpected uri: {uri}");
        assert!(!uri.contains("%3F"), "verbatim prefix leaked: {uri}");
        assert!(
            uri.ends_with("/update%20%231.msix"),
            "unexpected uri: {uri}"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn update_mirror_settings_rewrite_manifest_and_assets_safely() {
        let primary = "https://github.com/tiramission/nori/releases/latest/download/latest.json";
        let asset =
            "https://github.com/tiramission/nori/releases/download/v0.1.5/Nori-0.1.5-setup.exe";
        let official = "https://tiramission.github.io/nori/latest.json";

        // Empty disables the custom mirror.
        assert_eq!(parse_update_mirror("   ").unwrap(), None);
        assert!(
            parse_update_mirror("http://evil.example.com/").is_err(),
            "plain HTTP mirrors must be rejected"
        );
        assert!(parse_update_mirror("ftp://mirror.example/").is_err());
        assert!(parse_update_mirror("https://bad.example/a b").is_err());

        // Prefix form: trailing slash is added automatically and official sources stay in order.
        let prefix = parse_update_mirror("https://ghproxy.net").unwrap().unwrap();
        assert_eq!(prefix, UpdateMirror::Prefix("https://ghproxy.net/".into()));
        let urls = build_manifest_urls(primary, official, Some(&prefix));
        assert_eq!(
            urls,
            vec![
                primary.to_string(),
                format!("https://ghproxy.net/{primary}"),
                official.to_string()
            ]
        );
        assert_eq!(
            build_asset_urls(asset, Some(&prefix)),
            vec![asset.to_string(), format!("https://ghproxy.net/{asset}")]
        );

        // Template form percent-encodes the original URL.
        let template = parse_update_mirror("https://mirror.example/proxy?url={url}")
            .unwrap()
            .unwrap();
        let rewritten = template.rewrite(asset).unwrap();
        assert!(
            rewritten.starts_with("https://mirror.example/proxy?url=https%3A%2F%2Fgithub.com%2F")
        );
        assert!(!rewritten.contains("https://github.com/tiramission"));

        // Complete manifest URL form is used as a sibling source without rewriting assets.
        let manifest = parse_update_mirror("https://mirror.example/nori/latest.json")
            .unwrap()
            .unwrap();
        assert_eq!(
            manifest,
            UpdateMirror::Manifest("https://mirror.example/nori/latest.json".into())
        );
        let urls = build_manifest_urls(primary, official, Some(&manifest));
        assert_eq!(
            urls,
            vec![
                primary.to_string(),
                "https://mirror.example/nori/latest.json".to_string(),
                official.to_string()
            ]
        );
        assert_eq!(
            build_asset_urls(asset, Some(&manifest)),
            vec![asset.to_string()]
        );

        // Duplicate sources are removed when a mirror points at an official URL.
        let duplicate = UpdateMirror::Manifest(primary.to_string());
        assert_eq!(
            build_manifest_urls(primary, official, Some(&duplicate)),
            vec![primary.to_string(), official.to_string()]
        );
    }

    #[test]
    #[ignore = "requires internet access; run manually to confirm HTTPS TLS backend"]
    fn live_https_fetch_uses_system_tls_backend() {
        let bytes = fetch_bytes("https://tiramission.github.io/nori/latest.json")
            .expect("HTTPS fetch must work once the native-tls connector is attached");
        assert!(bytes.starts_with(b"{"));
    }

    #[test]
    fn channel_detection_and_plans_cover_all_three_branches() {
        assert_eq!(
            channel_for(Path::new("C:\\a"), true, false),
            UpdateChannel::Msix
        );
        assert_eq!(
            channel_for(Path::new("C:\\a"), false, true),
            UpdateChannel::Portable
        );
        assert_eq!(
            channel_for(Path::new("C:\\a"), false, false),
            UpdateChannel::Portable
        );

        let tmp = std::env::temp_dir().join(format!("nori-upd-ch-test-{}", std::process::id()));
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("unins000.exe"), b"uninstaller").unwrap();
        assert_eq!(channel_for(&tmp, false, false), UpdateChannel::Inno);
        fs::write(tmp.join("portable.flag"), b"").unwrap();
        assert_eq!(channel_for(&tmp, false, false), UpdateChannel::Portable);
        let _ = fs::remove_dir_all(&tmp);

        match update_plan_for(UpdateChannel::Portable) {
            UpdatePlan::PortableSwap {
                preserve_flag,
                preserve_data_dir,
            } => {
                assert!(preserve_flag && preserve_data_dir);
            }
            _ => panic!("expected portable swap"),
        }
        match update_plan_for(UpdateChannel::Inno) {
            UpdatePlan::InnoSilentUpgrade { args, .. } => {
                assert!(args.iter().any(|a| a == "/VERYSILENT"));
                assert!(args.iter().any(|a| a == "/NORESTART"));
            }
            _ => panic!("expected inno silent upgrade"),
        }
        match update_plan_for(UpdateChannel::Msix) {
            UpdatePlan::MsixPackageUpdate {
                allow_raw_exe_overwrite,
                uses_add_appx_package,
            } => {
                assert!(!allow_raw_exe_overwrite && uses_add_appx_package);
            }
            _ => panic!("expected msix package update"),
        }
    }

    #[test]
    fn portable_zip_extraction_preserves_data_and_blocks_zip_slip() {
        use std::io::Write as _;
        let tmp = std::env::temp_dir().join(format!("nori-zip-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let zip_path = tmp.join("good.zip");
        {
            let f = fs::File::create(&zip_path).unwrap();
            let mut w = zip::ZipWriter::new(f);
            let opts = zip::write::SimpleFileOptions::default();
            w.start_file("Nori.exe", opts).unwrap();
            w.write_all(b"MZ-new-binary").unwrap();
            w.start_file("nsh/app.json", opts).unwrap();
            w.write_all(b"{\"version\":\"0.1.1\"}").unwrap();
            // Malicious data/ payload inside archive must be skipped, not overwrite user data.
            w.start_file("data/nori-config.json", opts).unwrap();
            w.write_all(b"{\"evil\":true}").unwrap();
            w.finish().unwrap();
        }
        let out = tmp.join("extracted");
        let root = extract_portable_zip(&zip_path, &out).unwrap();
        assert_eq!(fs::read(root.join("Nori.exe")).unwrap(), b"MZ-new-binary");
        assert!(root.join("portable.flag").exists(), "portable.flag ensured");
        assert!(
            !root.join("data").exists(),
            "archive data/ must not be extracted into staging root"
        );

        // Zip-slip archive must be rejected and not write outside dest.
        let bad_zip = tmp.join("evil.zip");
        {
            let f = fs::File::create(&bad_zip).unwrap();
            let mut w = zip::ZipWriter::new(f);
            let opts = zip::write::SimpleFileOptions::default();
            w.start_file("../evil-escaped.txt", opts).unwrap();
            w.write_all(b"escape").unwrap();
            w.finish().unwrap();
        }
        let evil_out = tmp.join("evil_out");
        assert!(extract_portable_zip(&bad_zip, &evil_out).is_err());
        assert!(!tmp.join("evil-escaped.txt").exists());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn portable_and_inno_scripts_preserve_data_and_handle_failures() {
        let target = Path::new("C:\\portable\\Nori");
        let payload = Path::new("C:\\cache\\updates\\v0.1.1\\extracted");
        let restart = target.join("Nori.exe");
        let done = Path::new("C:\\cache\\updates\\v0.1.1\\done.json");
        let ps = build_portable_script(target, payload, 12345, &restart, done);
        assert!(ps.contains("/XD data /XF portable.flag"));
        assert!(ps.contains("robocopy $BackupDir $TargetDir"));
        assert!(ps.contains("Post-swap Nori.exe hash mismatch"));
        assert!(ps.contains("ComputeHash"));
        assert!(!ps.contains("Get-FileHash -LiteralPath"));
        assert!(ps.contains("app.json"));
        assert!(ps.contains("Write-Done"));

        let ps_inno = build_inno_script(
            Path::new("C:\\dl\\setup.exe"),
            999,
            &restart,
            Some("C:\\tmp\\inno-test"),
            done,
        );
        assert!(
            ps_inno.contains("/VERYSILENT")
                && ps_inno.contains("/SUPPRESSMSGBOXES")
                && ps_inno.contains("/NORESTART")
        );
        assert!(ps_inno.contains("/DIR="));
    }
}
