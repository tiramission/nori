//! SSH host records (Phase 1) built on the system OpenSSH client (`ssh.exe`).
//!
//! Nori never stores passwords, passphrases or private key material. It builds an
//! argv array for `ssh.exe` and lets OpenSSH handle authentication, host-key
//! verification, 2FA, `~/.ssh/config`, agents and jump hosts natively.

use crate::config::Profile;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const MAX_SSH_HOSTS: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SshHost {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    /// Hostname / IP for direct connections (empty when `sshConfigAlias` is used).
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub user: String,
    #[serde(default = "default_port")]
    pub port: u32,
    #[serde(default)]
    pub identity_file: String,
    /// Alias declared in `~/.ssh/config`; when set, `ssh <alias>` is launched so OpenSSH
    /// resolves HostName/User/Port/ProxyJump/IdentityFile and other options itself.
    #[serde(default)]
    pub ssh_config_alias: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub note: String,
}

fn default_port() -> u32 {
    22
}

impl Default for SshHost {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            host: String::new(),
            user: String::new(),
            port: 22,
            identity_file: String::new(),
            ssh_config_alias: String::new(),
            group: String::new(),
            note: String::new(),
        }
    }
}

fn clean(value: &str, max_chars: usize) -> String {
    value
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(max_chars)
        .collect()
}

/// Values passed to `ssh.exe` as argv tokens must not look like options or contain whitespace.
fn valid_token(value: &str) -> bool {
    !value.is_empty()
        && !value.starts_with('-')
        && !value.chars().any(|c| c.is_whitespace() || c.is_control())
}

fn slug(value: &str, max_len: usize) -> String {
    let mut out = String::new();
    let mut last_dash = false;
    for ch in value.trim().chars() {
        let c = ch.to_ascii_lowercase();
        if c.is_ascii_alphanumeric() || c == '_' {
            out.push(c);
            last_dash = false;
        } else if !last_dash && !out.is_empty() {
            out.push('-');
            last_dash = true;
        }
        if out.len() >= max_len {
            break;
        }
    }
    out.trim_matches('-').to_string()
}

fn normalize_id(raw: &str, used: &HashSet<String>) -> String {
    let mut base = slug(raw, 40);
    if base.is_empty() {
        base = "host".into();
    }
    let mut id = format!("ssh-{base}");
    let mut n = 2;
    while used.contains(&id) {
        id = format!("ssh-{base}-{n}");
        n += 1;
    }
    id
}

/// Normalize user-editable SSH host fields, drop unusable entries and de-duplicate ids.
pub fn sanitize_hosts(raw: Vec<SshHost>) -> Vec<SshHost> {
    let mut out: Vec<SshHost> = Vec::new();
    let mut used: HashSet<String> = HashSet::new();
    for mut h in raw.into_iter().take(MAX_SSH_HOSTS) {
        h.id = clean(&h.id, 64);
        h.name = clean(&h.name, 64);
        h.host = clean(&h.host, 255);
        h.user = clean(&h.user, 64);
        h.identity_file = clean(&h.identity_file, 512);
        h.ssh_config_alias = clean(&h.ssh_config_alias, 128);
        h.group = clean(&h.group, 64);
        h.note = clean(&h.note, 200);
        if !(1..=65535).contains(&h.port) {
            h.port = 22;
        }
        if !h.ssh_config_alias.is_empty() && !valid_token(&h.ssh_config_alias) {
            h.ssh_config_alias.clear();
        }
        if !h.host.is_empty() && !valid_token(&h.host) {
            h.host.clear();
        }
        if !h.user.is_empty() && !valid_token(&h.user) {
            h.user.clear();
        }
        if h.host.is_empty() && h.ssh_config_alias.is_empty() {
            continue;
        }
        // Keep ids unique and safe for the `ssh:<id>` profile id namespace.
        let mut id = slug(&h.id, 48);
        if id.is_empty() || used.contains(&format!("ssh-{id}")) {
            id = normalize_id(&h.id, &used);
            h.id = id.clone();
        } else {
            h.id = id.clone();
        }
        used.insert(format!("ssh-{id}"));
        if h.name.is_empty() {
            h.name = if !h.ssh_config_alias.is_empty() {
                h.ssh_config_alias.clone()
            } else if !h.user.is_empty() {
                format!("{}@{}", h.user, h.host)
            } else {
                h.host.clone()
            };
        }
        out.push(h);
    }
    out
}

pub fn home_dir() -> PathBuf {
    if let Ok(p) = std::env::var("USERPROFILE")
        && !p.trim().is_empty()
    {
        return PathBuf::from(p);
    }
    if let Ok(p) = std::env::var("HOME")
        && !p.trim().is_empty()
    {
        return PathBuf::from(p);
    }
    std::env::temp_dir()
}

pub fn ssh_dir() -> PathBuf {
    home_dir().join(".ssh")
}

pub fn ssh_config_path() -> PathBuf {
    ssh_dir().join("config")
}

pub fn expand_tilde(path: &str) -> String {
    let trimmed = path.trim();
    if trimmed == "~" {
        return home_dir().to_string_lossy().to_string();
    }
    if let Some(rest) = trimmed
        .strip_prefix("~/")
        .or_else(|| trimmed.strip_prefix("~\\"))
    {
        return home_dir().join(rest).to_string_lossy().to_string();
    }
    trimmed.to_string()
}

/// Locate the Windows built-in OpenSSH client, falling back to `ssh.exe` on PATH.
pub fn resolve_ssh_exe() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(root) = std::env::var("SystemRoot") {
        candidates.push(
            PathBuf::from(root)
                .join("System32")
                .join("OpenSSH")
                .join("ssh.exe"),
        );
    }
    candidates.push(PathBuf::from(r"C:\Windows\System32\OpenSSH\ssh.exe"));
    for cand in candidates {
        if cand.is_file() {
            return Some(cand);
        }
    }
    let exe = if cfg!(windows) { "ssh.exe" } else { "ssh" };
    std::env::var_os("PATH").and_then(|path| {
        std::env::split_paths(&path)
            .map(|dir| dir.join(exe))
            .find(|cand| cand.is_file())
    })
}

/// Build the argv array passed to `ssh.exe` (never a shell command string).
pub fn build_ssh_args(host: &SshHost) -> Result<Vec<String>, String> {
    if !host.ssh_config_alias.is_empty() {
        if !valid_token(&host.ssh_config_alias) {
            return Err("SSH 配置别名无效：不能以 - 开头，也不能包含空白或控制字符".into());
        }
        return Ok(vec![host.ssh_config_alias.clone()]);
    }
    if !valid_token(&host.host) {
        return Err("SSH 主机地址无效：不能为空、不能以 - 开头，也不能包含空白或控制字符".into());
    }
    if !host.user.is_empty() && !valid_token(&host.user) {
        return Err("SSH 用户名无效：不能以 - 开头，也不能包含空白或控制字符".into());
    }
    let target = if host.user.is_empty() {
        host.host.clone()
    } else {
        format!("{}@{}", host.user, host.host)
    };
    let mut args: Vec<String> = Vec::new();
    if host.port != 22 {
        args.push("-p".into());
        args.push(host.port.to_string());
    }
    if !host.identity_file.is_empty() {
        args.push("-i".into());
        args.push(expand_tilde(&host.identity_file));
    }
    args.push(target);
    Ok(args)
}

pub fn host_display_label(host: &SshHost) -> String {
    if !host.name.is_empty() {
        return host.name.clone();
    }
    if !host.ssh_config_alias.is_empty() {
        return host.ssh_config_alias.clone();
    }
    if !host.user.is_empty() {
        format!("{}@{}", host.user, host.host)
    } else {
        host.host.clone()
    }
}

/// Construct the ephemeral `Profile` used to spawn an SSH session through the existing PTY engine.
pub fn build_profile_with_exe(host: &SshHost, ssh_exe: &str) -> Result<Profile, String> {
    let args = build_ssh_args(host)?;
    let id = if host.id.trim().is_empty() {
        "ssh:quick".to_string()
    } else {
        format!("ssh:{}", host.id.trim())
    };
    Ok(Profile {
        id,
        name: host_display_label(host),
        command: ssh_exe.to_string(),
        args,
        cwd: None,
        env: Default::default(),
        encoding: "utf8".into(),
        icon: "server".into(),
    })
}

pub fn ssh_profile_json(host_json: &str) -> Result<String, String> {
    let host: SshHost =
        serde_json::from_str(host_json).map_err(|e| format!("SSH 主机配置 JSON 无效：{e}"))?;
    let host = sanitize_hosts(vec![host])
        .pop()
        .ok_or_else(|| "SSH 主机配置无效：主机地址或 SSH 配置别名不能为空".to_string())?;
    let exe = resolve_ssh_exe().ok_or_else(|| {
        "未找到系统 OpenSSH 客户端 ssh.exe，请在「设置 → 应用 → 可选功能」中启用「OpenSSH 客户端」后重试".to_string()
    })?;
    let profile = build_profile_with_exe(&host, &exe.to_string_lossy())?;
    serde_json::to_string(&profile).map_err(|e| format!("序列化 SSH 配置失败：{e}"))
}

/// Parse `~/.ssh/config` Host aliases into host records. Only a safe, useful subset of
/// directives is captured; the connection itself still uses `ssh <alias>` so OpenSSH
/// resolves the rest (Include/Match/ProxyJump/certificates) natively.
pub fn parse_ssh_config(text: &str) -> Vec<SshHost> {
    let mut out: Vec<SshHost> = Vec::new();
    let mut active: Vec<usize> = Vec::new();
    let mut used: HashSet<String> = HashSet::new();
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut pieces = line.splitn(2, char::is_whitespace);
        let key = pieces.next().unwrap_or("").to_ascii_lowercase();
        let value = pieces.next().unwrap_or("").trim();
        match key.as_str() {
            "host" => {
                active.clear();
                for alias in value.split_whitespace() {
                    if alias.starts_with('#') {
                        break;
                    }
                    if alias.starts_with('!') || alias.contains('*') || alias.contains('?') {
                        continue;
                    }
                    let base = slug(alias, 32);
                    let mut id = format!("cfg-{}", if base.is_empty() { "host" } else { &base });
                    let mut n = 2;
                    while used.contains(&id) {
                        id = format!("cfg-{}-{n}", if base.is_empty() { "host" } else { &base });
                        n += 1;
                    }
                    used.insert(id.clone());
                    let alias_clean = clean(alias, 128);
                    out.push(SshHost {
                        id,
                        name: alias_clean.clone(),
                        host: alias_clean.clone(),
                        user: String::new(),
                        port: 22,
                        identity_file: String::new(),
                        ssh_config_alias: alias_clean,
                        group: "SSH Config".into(),
                        note: String::new(),
                    });
                    active.push(out.len() - 1);
                }
            }
            "match" => active.clear(),
            "hostname" if !active.is_empty() => {
                let v = clean(value, 255);
                if !v.is_empty() {
                    for &i in &active {
                        out[i].host = v.clone();
                    }
                }
            }
            "user" if !active.is_empty() => {
                let v = clean(value, 64);
                if !v.is_empty() {
                    for &i in &active {
                        out[i].user = v.clone();
                    }
                }
            }
            "port" if !active.is_empty() => {
                if let Ok(port) = value.split_whitespace().next().unwrap_or("").parse::<u32>()
                    && (1..=65535).contains(&port)
                {
                    for &i in &active {
                        out[i].port = port;
                    }
                }
            }
            "identityfile" if !active.is_empty() => {
                let v = value
                    .trim()
                    .trim_matches('"')
                    .trim_matches('\'')
                    .to_string();
                if !v.is_empty() {
                    let v = clean(&v, 512);
                    for &i in &active {
                        if out[i].identity_file.is_empty() {
                            out[i].identity_file = v.clone();
                        }
                    }
                }
            }
            _ => {}
        }
    }
    sanitize_hosts(out)
}

pub fn import_ssh_config_json() -> Result<String, String> {
    let path = ssh_config_path();
    let text = fs::read_to_string(&path)
        .map_err(|_| format!("未找到 SSH 配置文件：{}", path.display()))?;
    let hosts = parse_ssh_config(&text);
    serde_json::to_string(&hosts).map_err(|e| format!("序列化导入结果失败：{e}"))
}

struct ParsedTarget {
    host: String,
    user: String,
    port: u32,
}

fn parse_ssh_target(input: &str) -> Result<ParsedTarget, String> {
    let mut s = input.trim();
    if s.is_empty() {
        return Err("请输入 SSH 目标，例如 user@example.com:22".into());
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("ssh://") {
        s = &s[6..];
    }
    s = s.trim_end_matches('/');
    if s.is_empty() || s.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("SSH 目标不能包含空白或控制字符".into());
    }
    let (user, rest) = match s.rfind('@') {
        Some(idx) => (s[..idx].trim(), &s[idx + 1..]),
        None => ("", s),
    };
    if !user.is_empty() && !valid_token(user) {
        return Err("SSH 用户名无效：不能以 - 开头或包含非法字符".into());
    }
    let (host, port) = if let Some(after_open) = rest.strip_prefix('[') {
        let Some(close) = after_open.find(']') else {
            return Err("IPv6 地址缺少右方括号 ]".into());
        };
        let host = &after_open[..close];
        let tail = &after_open[close + 1..];
        let port = if tail.is_empty() {
            22
        } else if let Some(p) = tail.strip_prefix(':') {
            parse_port(p)?
        } else {
            return Err("IPv6 地址后面的端口格式无效".into());
        };
        (host.to_string(), port)
    } else if rest.matches(':').count() == 1 {
        let (host, p) = rest.split_once(':').unwrap();
        (host.to_string(), parse_port(p)?)
    } else {
        (rest.to_string(), 22)
    };
    if host.is_empty() || !valid_token(&host) {
        return Err("SSH 主机地址无效：不能为空、不能以 - 开头或包含空白".into());
    }
    if host.len() > 255 {
        return Err("SSH 主机地址过长".into());
    }
    Ok(ParsedTarget {
        host,
        user: user.to_string(),
        port,
    })
}

fn parse_port(value: &str) -> Result<u32, String> {
    let port: u32 = value
        .parse()
        .map_err(|_| format!("端口「{value}」不是有效数字"))?;
    if !(1..=65535).contains(&port) {
        return Err("端口必须在 1-65535 之间".into());
    }
    Ok(port)
}

pub fn parse_ssh_target_json(input: &str) -> String {
    match parse_ssh_target(input) {
        Ok(t) => json!({"ok": true, "host": t.host, "user": t.user, "port": t.port}).to_string(),
        Err(e) => json!({"ok": false, "error": e}).to_string(),
    }
}

pub fn ssh_state_json() -> String {
    let exe = resolve_ssh_exe();
    let dir = ssh_dir();
    let config = ssh_config_path();
    let known_hosts = dir.join("known_hosts");
    let mut public_keys: Vec<String> = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for entry in rd.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.to_ascii_lowercase().ends_with(".pub") && entry.path().is_file() {
                public_keys.push(name);
            }
        }
    }
    public_keys.sort();
    json!({
        "available": exe.is_some(),
        "sshExe": exe.map(|p| p.to_string_lossy().to_string()).unwrap_or_default(),
        "sshDir": dir.to_string_lossy().to_string(),
        "configPath": config.to_string_lossy().to_string(),
        "configExists": config.is_file(),
        "knownHostsExists": known_hosts.is_file(),
        "publicKeys": public_keys,
    })
    .to_string()
}

/// Text of the most common user public key (`id_ed25519.pub` → `id_ecdsa.pub` → `id_rsa.pub` → any `.pub`).
pub fn ssh_public_key_text() -> String {
    let dir = ssh_dir();
    let preferred = ["id_ed25519.pub", "id_ecdsa.pub", "id_rsa.pub"];
    for name in preferred {
        if let Ok(text) = fs::read_to_string(dir.join(name)) {
            let t = text.trim().to_string();
            if !t.is_empty() {
                return t;
            }
        }
    }
    if let Ok(rd) = fs::read_dir(&dir) {
        let mut pubs: Vec<PathBuf> = rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_file()
                    && p.extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.eq_ignore_ascii_case("pub"))
                        .unwrap_or(false)
            })
            .collect();
        pubs.sort();
        if let Some(path) = pubs.first()
            && let Ok(text) = fs::read_to_string(path)
        {
            return text.trim().to_string();
        }
    }
    String::new()
}

/// Open a folder in Windows Explorer (creating it first). Returns the absolute path.
pub fn open_folder_in_explorer(dir: &Path) -> Result<String, String> {
    fs::create_dir_all(dir).map_err(|e| format!("创建目录失败：{e}"))?;
    let path_str = dir.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        Command::new("explorer.exe")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("打开资源管理器失败：{e}"))?;
    }
    Ok(path_str)
}

pub fn open_ssh_dir() -> Result<String, String> {
    open_folder_in_explorer(&ssh_dir())
}

/// Helper exported for the JS layer to inspect a parsed target as a JSON object.
pub fn quick_host_json(user: &str, host: &str, port: u32) -> String {
    let mut h = SshHost {
        id: "quick".into(),
        name: String::new(),
        host: host.trim().to_string(),
        user: user.trim().to_string(),
        port,
        ..SshHost::default()
    };
    if h.host.is_empty() {
        return json!({"ok": false, "error": "主机地址不能为空"}).to_string();
    }
    if h.name.is_empty() {
        h.name = host_display_label(&h);
    }
    let mut hosts = sanitize_hosts(vec![h]);
    let Some(h) = hosts.pop() else {
        return json!({"ok": false, "error": "SSH 目标无效"}).to_string();
    };
    json!({"ok": true, "host": h}).to_string()
}

/// Validate a raw `SshHost` JSON patch from the UI (used by tests and quick-connect).
pub fn sanitize_host_json(host_json: &str) -> Value {
    match serde_json::from_str::<SshHost>(host_json) {
        Ok(h) => match sanitize_hosts(vec![h]).pop() {
            Some(h) => json!({"ok": true, "host": h}),
            None => json!({"ok": false, "error": "主机地址或 SSH 配置别名不能为空"}),
        },
        Err(e) => json!({"ok": false, "error": format!("JSON 无效：{e}")}),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn host(id: &str, host: &str) -> SshHost {
        SshHost {
            id: id.into(),
            name: String::new(),
            host: host.into(),
            user: "alice".into(),
            port: 22,
            identity_file: String::new(),
            ssh_config_alias: String::new(),
            group: String::new(),
            note: String::new(),
        }
    }

    #[test]
    fn sanitize_hosts_trims_dedupes_and_drops_invalid_entries() {
        let mut a = host("web", " example.com ");
        a.user = " alice ".into();
        a.port = 0;
        a.name = "  ".into();
        let mut b = host("web", "other.example.com"); // duplicate id
        b.port = 70000;
        let mut bad = host("bad", "-oProxyCommand=evil");
        bad.user.clear();
        let alias_only = SshHost {
            id: "prod".into(),
            ssh_config_alias: "prod-bastion".into(),
            ..SshHost::default()
        };
        let out = sanitize_hosts(vec![a, b, bad, alias_only]);
        assert_eq!(out.len(), 3);
        assert_eq!(out[0].host, "example.com");
        assert_eq!(out[0].user, "alice");
        assert_eq!(out[0].port, 22);
        assert_eq!(out[0].name, "alice@example.com");
        assert_eq!(out[1].id, "ssh-web-2");
        assert_eq!(out[1].port, 22);
        assert_eq!(out[2].id, "prod");
        assert_eq!(out[2].name, "prod-bastion");
        assert!(out.iter().all(|h| h.id != "bad"));
    }

    #[test]
    fn sanitize_hosts_caps_count() {
        let many: Vec<SshHost> = (0..100)
            .map(|i| host(&format!("h{i}"), "example.com"))
            .collect();
        assert_eq!(sanitize_hosts(many).len(), MAX_SSH_HOSTS);
    }

    #[test]
    fn build_ssh_args_supports_direct_and_alias_modes() {
        let mut h = host("h1", "example.com");
        h.port = 2222;
        h.identity_file = "C:/keys/id_ed25519".into();
        let args = build_ssh_args(&h).unwrap();
        assert_eq!(
            args,
            vec![
                "-p".to_string(),
                "2222".to_string(),
                "-i".to_string(),
                "C:/keys/id_ed25519".to_string(),
                "alice@example.com".to_string()
            ]
        );

        let mut default_port = host("h2", "example.com");
        default_port.user.clear();
        assert_eq!(build_ssh_args(&default_port).unwrap(), vec!["example.com"]);

        let alias = SshHost {
            ssh_config_alias: "prod-bastion".into(),
            ..SshHost::default()
        };
        assert_eq!(build_ssh_args(&alias).unwrap(), vec!["prod-bastion"]);

        let mut bad = host("bad", "example.com");
        bad.host = "-oProxyCommand=calc".into();
        assert!(build_ssh_args(&bad).is_err());
        bad.host = "example.com".into();
        bad.user = "a b".into();
        assert!(build_ssh_args(&bad).is_err());
    }

    #[test]
    fn build_profile_uses_ssh_prefix_and_server_icon() {
        let mut h = host("box", "example.com");
        h.name = "生产服务器".into();
        let p = build_profile_with_exe(&h, r"C:\Windows\System32\OpenSSH\ssh.exe").unwrap();
        assert_eq!(p.id, "ssh:box");
        assert_eq!(p.name, "生产服务器");
        assert_eq!(p.command, r"C:\Windows\System32\OpenSSH\ssh.exe");
        assert_eq!(p.args, vec!["alice@example.com"]);
        assert_eq!(p.encoding, "utf8");
        assert_eq!(p.icon, "server");
    }

    #[test]
    fn parse_ssh_config_reads_aliases_and_common_directives() {
        let text = r#"
# global
ServerAliveInterval 30
Host web
  HostName web.example.com
  User deploy
  Port 2200
  IdentityFile "~/.ssh/id_ed25519"
Host db staging
  HostName db.internal
  User root
Host *.corp
  User wildcard-ignored
Match host foo
  User ignored
"#;
        let hosts = parse_ssh_config(text);
        let names: Vec<&str> = hosts.iter().map(|h| h.ssh_config_alias.as_str()).collect();
        assert_eq!(names, vec!["web", "db", "staging"]);
        let web = &hosts[0];
        assert_eq!(web.host, "web.example.com");
        assert_eq!(web.user, "deploy");
        assert_eq!(web.port, 2200);
        assert!(web.identity_file.ends_with("id_ed25519"));
        let staging = &hosts[2];
        assert_eq!(staging.host, "db.internal");
        assert_eq!(staging.user, "root");
        assert!(hosts.iter().all(|h| h.ssh_config_alias != "*.corp"));
    }

    #[test]
    fn parse_ssh_target_supports_common_forms() {
        let a = parse_ssh_target("ssh://alice@example.com:2222").unwrap();
        assert_eq!(
            (a.user.as_str(), a.host.as_str(), a.port),
            ("alice", "example.com", 2222)
        );
        let b = parse_ssh_target("bob@host.example").unwrap();
        assert_eq!(
            (b.user.as_str(), b.host.as_str(), b.port),
            ("bob", "host.example", 22)
        );
        let c = parse_ssh_target("host.example").unwrap();
        assert_eq!(
            (c.user.as_str(), c.host.as_str(), c.port),
            ("", "host.example", 22)
        );
        let d = parse_ssh_target("[::1]:2200").unwrap();
        assert_eq!(
            (d.user.as_str(), d.host.as_str(), d.port),
            ("", "::1", 2200)
        );
        let e = parse_ssh_target("::1").unwrap();
        assert_eq!((e.host.as_str(), e.port), ("::1", 22));
        assert!(parse_ssh_target("").is_err());
        assert!(parse_ssh_target("user@host:99999").is_err());
        assert!(parse_ssh_target("-oProxyCommand=x").is_err());
        assert!(parse_ssh_target("user @host").is_err());
        let ok = parse_ssh_target_json("alice@example.com");
        assert!(ok.contains("\"ok\":true"));
    }
}
