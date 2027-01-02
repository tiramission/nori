//! Application configuration and shell profiles with tolerant defaults,
//! corrupt-file fallback and atomic persistence.

use crate::ssh::SshHost;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    /// "utf8" | "gbk" | "auto"
    #[serde(default = "default_encoding")]
    pub encoding: String,
    /// Icon kind hint: "powershell" | "cmd" | "wsl" | "terminal"
    #[serde(default = "default_icon")]
    pub icon: String,
}

fn default_encoding() -> String {
    "utf8".into()
}
fn default_icon() -> String {
    "terminal".into()
}

fn default_font_family() -> String {
    "Cascadia Mono, JetBrains Mono, Consolas, Microsoft YaHei, Segoe UI Emoji, monospace".into()
}
fn default_font_size() -> f32 {
    14.0
}
fn default_line_height() -> f32 {
    1.25
}
fn default_theme() -> String {
    "system".into()
}
fn default_cursor_style() -> String {
    "block".into()
}
fn default_true() -> bool {
    true
}
fn default_scrollback() -> usize {
    10_000
}
fn default_update_channel() -> String {
    "stable".into()
}
fn default_opacity() -> f32 {
    1.0
}
fn default_window_backdrop() -> String {
    "solid".into()
}
fn default_material_overlay_opacity() -> f32 {
    0.5
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TemplateTab {
    #[serde(default)]
    pub profile_id: String,
    #[serde(default)]
    pub cwd: Option<String>,
    /// Number of panes laid out in this tab's split (1 = single pane).
    #[serde(default = "default_template_panes")]
    pub panes: usize,
    /// "row" | "column"
    #[serde(default = "default_template_direction")]
    pub direction: String,
}

fn default_template_panes() -> usize {
    1
}
fn default_template_direction() -> String {
    "row".into()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTemplate {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub tabs: Vec<TemplateTab>,
}

fn default_max_windows() -> usize {
    8
}
fn default_quake_hotkey() -> String {
    "Ctrl+`".into()
}
fn default_quake_height_percent() -> f32 {
    45.0
}
fn default_true_for_quake_width() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_font_size")]
    pub font_size: f32,
    #[serde(default = "default_line_height")]
    pub line_height: f32,
    /// "system" or palette id from themes/palettes.json.
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_cursor_style")]
    pub cursor_style: String,
    #[serde(default = "default_true")]
    pub cursor_blink: bool,
    #[serde(default)]
    pub profiles: Vec<Profile>,
    #[serde(default)]
    pub default_profile_id: String,
    #[serde(default = "default_scrollback")]
    pub scrollback_lines: usize,
    #[serde(default = "default_true")]
    pub confirm_close_active: bool,
    #[serde(default = "default_true")]
    pub paste_confirm_multiline: bool,
    #[serde(default = "default_true")]
    pub bracketed_paste: bool,
    #[serde(default = "default_true")]
    pub smart_ctrl_c: bool,
    #[serde(default = "default_true")]
    pub smart_ctrl_v: bool,
    #[serde(default = "default_true")]
    pub restore_session: bool,
    #[serde(default)]
    pub welcome_dismissed: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default = "default_update_channel")]
    pub update_channel: String,
    /// Optional GitHub download accelerator prefix (e.g. `https://ghproxy.net/`), `{url}` template,
    /// or complete `latest.json` mirror URL. Empty uses the built-in sources.
    #[serde(default)]
    pub update_mirror_url: String,
    /// Legacy compatibility field: NSH 0.12.0 exposes no numeric whole-window
    /// alpha, so this stays at `1.0`. Kept so older `config.json` files load unchanged.
    #[serde(default = "default_opacity")]
    pub window_opacity: f32,
    /// Window background material: `"solid"` (default), `"mica"` or `"mica-alt"`
    /// (Windows 11 build 22621+ system backdrops through NSH's `backdrop` attribute).
    #[serde(default = "default_window_backdrop")]
    pub window_backdrop: String,
    /// Opacity (0.0–1.0) of the theme's terminal background color layered over the
    /// window material while it is active. `0.0` = pure material, `1.0` = opaque
    /// terminal background (readability layer, default 0.5).
    #[serde(default = "default_material_overlay_opacity")]
    pub material_overlay_opacity: f32,
    /// OSC 52 clipboard write policy: `"allow"` (default, compatible) or `"deny"`.
    #[serde(default = "default_clipboard_write")]
    pub clipboard_write: String,
    #[serde(default = "default_keybindings")]
    pub keybindings: BTreeMap<String, String>,
    /// Maximum number of simultaneous Nori windows, main window included (clamped to 2..=12).
    #[serde(default = "default_max_windows")]
    pub max_windows: usize,
    /// Named workspace templates: each stores tabs and a split layout that can be launched later.
    #[serde(default)]
    pub workspace_templates: Vec<WorkspaceTemplate>,
    /// Quake-style dropdown window, opt-in (default off).
    #[serde(default)]
    pub quake_enabled: bool,
    #[serde(default = "default_quake_hotkey")]
    pub quake_hotkey: String,
    /// Dropdown height as a percentage of the display work area (25..=90).
    #[serde(default = "default_quake_height_percent")]
    pub quake_height_percent: f32,
    /// Span the full display width (default true); otherwise use 70% centered.
    #[serde(default = "default_true_for_quake_width")]
    pub quake_full_width: bool,
    /// Hide the dropdown when it loses focus.
    #[serde(default = "default_true")]
    pub quake_hide_on_blur: bool,
    /// Master window: show the workspace + remote-hosts sidebar (default true; narrow windows auto-hide).
    #[serde(default = "default_true")]
    pub sidebar_visible: bool,
    /// SSH host book (Phase 1: system OpenSSH client). Never stores passwords or key material.
    #[serde(default)]
    pub ssh_hosts: Vec<SshHost>,
    /// Opt-in PowerShell OSC 133 prompt integration. Default off; when enabled only
    /// Nori-started local PowerShell sessions get an extra startup command loading a
    /// Nori-owned script. Never modifies user $PROFILE files or registry AutoRun.
    #[serde(default)]
    pub shell_integration: bool,
}

fn default_clipboard_write() -> String {
    "allow".into()
}

pub fn default_keybindings() -> BTreeMap<String, String> {
    let pairs: [(&str, &str); 23] = [
        ("newTab", "ctrl+shift+t"),
        ("closePane", "ctrl+shift+w"),
        ("closeTab", "ctrl+shift+f4"),
        ("splitRight", "ctrl+shift+d"),
        ("splitDown", "alt+shift+d"),
        ("commandPalette", "ctrl+shift+p"),
        ("search", "ctrl+f"),
        ("copy", "ctrl+shift+c"),
        ("paste", "ctrl+shift+v"),
        ("nextTab", "ctrl+tab"),
        ("prevTab", "ctrl+shift+tab"),
        ("focusLeft", "alt+left"),
        ("focusRight", "alt+right"),
        ("focusUp", "alt+up"),
        ("focusDown", "alt+down"),
        ("settings", "ctrl+alt+s"),
        ("zoomIn", "ctrl+equal"),
        ("zoomOut", "ctrl+minus"),
        ("zoomReset", "ctrl+0"),
        ("toggleFullscreen", "alt+enter"),
        ("toggleSidebar", "ctrl+shift+b"),
        ("previousPrompt", "ctrl+shift+up"),
        ("nextPrompt", "ctrl+shift+down"),
    ];
    pairs
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

impl AppConfig {
    pub fn with_profiles(profiles: Vec<Profile>) -> Self {
        let default_id = profiles
            .first()
            .map(|p| p.id.clone())
            .unwrap_or_else(|| "powershell".into());
        Self {
            font_family: default_font_family(),
            font_size: default_font_size(),
            line_height: default_line_height(),
            theme: default_theme(),
            cursor_style: default_cursor_style(),
            cursor_blink: true,
            profiles,
            default_profile_id: default_id,
            scrollback_lines: default_scrollback(),
            confirm_close_active: true,
            paste_confirm_multiline: true,
            bracketed_paste: true,
            smart_ctrl_c: true,
            smart_ctrl_v: true,
            restore_session: true,
            welcome_dismissed: false,
            auto_check_updates: true,
            update_channel: default_update_channel(),
            update_mirror_url: String::new(),
            window_opacity: default_opacity(),
            window_backdrop: default_window_backdrop(),
            material_overlay_opacity: default_material_overlay_opacity(),
            clipboard_write: default_clipboard_write(),
            keybindings: default_keybindings(),
            max_windows: default_max_windows(),
            workspace_templates: Vec::new(),
            quake_enabled: false,
            quake_hotkey: default_quake_hotkey(),
            quake_height_percent: default_quake_height_percent(),
            quake_full_width: true,
            quake_hide_on_blur: true,
            sidebar_visible: true,
            ssh_hosts: Vec::new(),
            shell_integration: false,
        }
    }

    pub fn default_with_detected() -> Self {
        Self::with_profiles(crate::sys::detect_profiles())
    }

    pub fn sanitize(&mut self) {
        if !(self.font_size.is_finite()) {
            self.font_size = default_font_size();
        }
        self.font_size = self.font_size.clamp(8.0, 48.0);
        if !self.line_height.is_finite() {
            self.line_height = default_line_height();
        }
        self.line_height = self.line_height.clamp(1.0, 2.2);
        if !self.window_opacity.is_finite() {
            self.window_opacity = 1.0;
        }
        self.window_opacity = self.window_opacity.clamp(0.5, 1.0);
        self.window_backdrop = match self.window_backdrop.trim().to_ascii_lowercase().as_str() {
            "mica" => "mica",
            "mica-alt" | "mica_alt" | "micaalt" => "mica-alt",
            _ => "solid",
        }
        .into();
        if !self.material_overlay_opacity.is_finite() {
            self.material_overlay_opacity = default_material_overlay_opacity();
        }
        self.material_overlay_opacity = self.material_overlay_opacity.clamp(0.0, 1.0);
        self.clipboard_write = match self.clipboard_write.trim().to_ascii_lowercase().as_str() {
            "deny" | "off" | "block" | "false" => "deny",
            _ => "allow",
        }
        .into();
        self.scrollback_lines = self.scrollback_lines.clamp(100, 200_000);
        if !matches!(self.cursor_style.as_str(), "block" | "bar" | "underline") {
            self.cursor_style = "block".into();
        }
        // Normalize user-editable profile fields: trim, drop unusable entries, de-duplicate ids
        // and canonicalize encodings so the UI cycle button always reflects the effective mode.
        let mut cleaned: Vec<Profile> = Vec::with_capacity(self.profiles.len());
        for mut p in self.profiles.drain(..) {
            p.id = p.id.trim().to_string();
            p.name = p.name.trim().to_string();
            p.command = p.command.trim().to_string();
            if p.id.is_empty() || p.command.is_empty() {
                continue;
            }
            if cleaned.iter().any(|x| x.id == p.id) {
                continue;
            }
            if p.name.is_empty() {
                p.name = p.command.clone();
            }
            p.encoding = match p.encoding.trim().to_ascii_lowercase().as_str() {
                "utf8" | "utf-8" | "65001" => "utf8",
                "gbk" | "gb2312" | "cp936" | "936" => "gbk",
                _ => "auto",
            }
            .into();
            cleaned.push(p);
        }
        if cleaned.is_empty() {
            cleaned = crate::sys::detect_profiles();
        }
        if cleaned.is_empty() {
            cleaned.push(fallback_powershell_profile());
        }
        self.profiles = cleaned;
        self.default_profile_id = self.default_profile_id.trim().to_string();
        if !self
            .profiles
            .iter()
            .any(|p| p.id == self.default_profile_id)
        {
            self.default_profile_id = self.profiles[0].id.clone();
        }
        let theme = self.theme.trim().to_string();
        self.theme = if theme == "system" || crate::palette::by_id(&theme).is_some() {
            theme
        } else {
            default_theme()
        };
        self.update_channel = match self.update_channel.trim().to_ascii_lowercase().as_str() {
            "beta" => "beta".into(),
            _ => default_update_channel(),
        };
        self.update_mirror_url = self.update_mirror_url.trim().to_string();
        for (k, def) in default_keybindings() {
            self.keybindings.entry(k).or_insert(def);
        }
        self.max_windows = self.max_windows.clamp(2, 12);
        if !self.quake_height_percent.is_finite() {
            self.quake_height_percent = default_quake_height_percent();
        }
        self.quake_height_percent = self.quake_height_percent.clamp(25.0, 90.0);
        self.quake_hotkey = self.quake_hotkey.trim().to_string();
        if self.quake_hotkey.is_empty()
            || self.quake_hotkey.len() > 64
            || self.quake_hotkey.chars().any(|c| c.is_control())
        {
            self.quake_hotkey = default_quake_hotkey();
        }
        let mut tpls: Vec<WorkspaceTemplate> = Vec::new();
        for mut tpl in self.workspace_templates.drain(..).take(32) {
            tpl.id = tpl.id.trim().to_string();
            tpl.name = tpl.name.trim().to_string();
            if tpl.name.is_empty() || tpl.name.chars().count() > 64 {
                continue;
            }
            if tpl.id.is_empty() || tpls.iter().any(|x| x.id == tpl.id) {
                let mut n = tpls.len() + 1;
                while tpls.iter().any(|x| x.id == format!("wt-{n}")) {
                    n += 1;
                }
                tpl.id = format!("wt-{n}");
            }
            let mut tabs: Vec<TemplateTab> = Vec::new();
            for mut tab in tpl.tabs.into_iter().take(16) {
                tab.panes = tab.panes.clamp(1, 16);
                tab.direction = match tab.direction.trim().to_ascii_lowercase().as_str() {
                    "column" | "col" | "vertical" => "column",
                    _ => "row",
                }
                .into();
                tab.cwd = tab.cwd.and_then(|c| {
                    let c = c.trim().to_string();
                    if c.is_empty() { None } else { Some(c) }
                });
                tabs.push(tab);
            }
            if tabs.is_empty() {
                continue;
            }
            tpl.tabs = tabs;
            tpls.push(tpl);
        }
        self.workspace_templates = tpls;
        self.ssh_hosts = crate::ssh::sanitize_hosts(std::mem::take(&mut self.ssh_hosts));
    }

    pub fn default_profile(&self) -> Profile {
        self.profiles
            .iter()
            .find(|p| p.id == self.default_profile_id)
            .cloned()
            .unwrap_or_else(|| {
                self.profiles
                    .first()
                    .cloned()
                    .unwrap_or_else(fallback_powershell_profile)
            })
    }

    pub fn profile_by_id(&self, id: &str) -> Option<Profile> {
        self.profiles.iter().find(|p| p.id == id).cloned()
    }
}

pub fn fallback_powershell_profile() -> Profile {
    Profile {
        id: "powershell".into(),
        name: "Windows PowerShell".into(),
        command: "powershell.exe".into(),
        args: vec!["-NoLogo".into()],
        cwd: None,
        env: BTreeMap::new(),
        encoding: "utf8".into(),
        icon: "powershell".into(),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadReport {
    pub config: AppConfig,
    pub warning: Option<String>,
    pub loaded_from_disk: bool,
}

pub fn load_from_file(path: &Path, detected_profiles: Vec<Profile>) -> LoadReport {
    match fs::read_to_string(path) {
        Err(_) => {
            let mut cfg = AppConfig::with_profiles(detected_profiles);
            cfg.sanitize();
            LoadReport {
                config: cfg,
                warning: None,
                loaded_from_disk: false,
            }
        }
        Ok(text) => match serde_json::from_str::<AppConfig>(&text) {
            Ok(mut cfg) => {
                // Merge any missing runtime-detected profiles only if user file has none,
                // otherwise respect user's curated profile list.
                if cfg.profiles.is_empty() {
                    cfg.profiles = detected_profiles;
                }
                cfg.sanitize();
                LoadReport {
                    config: cfg,
                    warning: None,
                    loaded_from_disk: true,
                }
            }
            Err(err) => {
                // Back up corrupt file once so user can inspect/recover it.
                let mut bak = path.as_os_str().to_owned();
                bak.push(".corrupt");
                let bak = PathBuf::from(bak);
                let _ = fs::copy(path, &bak);
                let mut cfg = AppConfig::with_profiles(detected_profiles);
                cfg.sanitize();
                LoadReport {
                    config: cfg,
                    warning: Some(format!(
                        "配置文件格式无效，已备份原文件（{}）并恢复默认设置。解析错误：{err}",
                        bak.display()
                    )),
                    loaded_from_disk: false,
                }
            }
        },
    }
}

pub fn load_global(detected_profiles: Vec<Profile>) -> LoadReport {
    load_from_file(&crate::paths::global().config_file(), detected_profiles)
}

pub fn save_to_file(path: &Path, cfg: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建配置目录失败：{e}"))?;
    }
    let json = serde_json::to_string_pretty(cfg).map_err(|e| format!("序列化配置失败：{e}"))?;
    atomic_write(path, json.as_bytes())
}

pub fn save_global(cfg: &AppConfig) -> Result<(), String> {
    save_to_file(&crate::paths::global().config_file(), cfg)
}

pub fn load_session_text() -> Option<String> {
    fs::read_to_string(crate::paths::global().session_file()).ok()
}

pub fn save_session_text(text: &str) -> Result<(), String> {
    atomic_write(&crate::paths::global().session_file(), text.as_bytes())
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建父目录失败：{e}"))?;
    }
    let mut tmp_os = path.as_os_str().to_owned();
    tmp_os.push(format!(".tmp.{}", std::process::id()));
    let tmp = PathBuf::from(tmp_os);
    fs::write(&tmp, bytes).map_err(|e| format!("写入临时文件失败：{e}"))?;
    match replace_file(&tmp, path) {
        Ok(()) => Ok(()),
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            Err(format!("替换目标文件失败：{e}"))
        }
    }
}

#[cfg(windows)]
fn replace_file(tmp: &Path, dest: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Storage::FileSystem::{
        MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH, MoveFileExW,
    };
    use windows::core::PCWSTR;
    let src: Vec<u16> = tmp
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let dst: Vec<u16> = dest
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        MoveFileExW(
            PCWSTR(src.as_ptr()),
            PCWSTR(dst.as_ptr()),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
        .map_err(|e| std::io::Error::from_raw_os_error(e.code().0))
    }
}

#[cfg(not(windows))]
fn replace_file(tmp: &Path, dest: &Path) -> std::io::Result<()> {
    fs::rename(tmp, dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_profiles() -> Vec<Profile> {
        vec![
            Profile {
                id: "powershell7".into(),
                name: "PowerShell 7".into(),
                command: "pwsh.exe".into(),
                args: vec!["-NoLogo".into()],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "utf8".into(),
                icon: "powershell".into(),
            },
            Profile {
                id: "cmd".into(),
                name: "Command Prompt".into(),
                command: "cmd.exe".into(),
                args: vec![],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "gbk".into(),
                icon: "cmd".into(),
            },
        ]
    }

    #[test]
    fn config_roundtrip_overwrites_atomically() {
        let dir = std::env::temp_dir().join(format!("nori-cfg-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("config.json");
        let mut cfg = AppConfig::with_profiles(sample_profiles());
        cfg.font_size = 17.5;
        cfg.theme = "tokyo-night".into();
        save_to_file(&p, &cfg).unwrap();

        cfg.font_size = 19.0;
        save_to_file(&p, &cfg).unwrap(); // overwrite existing file must succeed on Windows
        let loaded = load_from_file(&p, sample_profiles());
        assert_eq!(loaded.warning, None);
        assert!(loaded.loaded_from_disk);
        assert_eq!(loaded.config.font_size, 19.0);
        assert_eq!(loaded.config.theme, "tokyo-night");
        assert_eq!(loaded.config.profiles.len(), 2);
        // Temp file removed
        let leftovers: Vec<_> = fs::read_dir(&dir).unwrap().collect();
        assert_eq!(leftovers.len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn corrupt_config_recovers_defaults_and_writes_backup() {
        let dir = std::env::temp_dir().join(format!("nori-cfg-corrupt-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("config.json");
        fs::write(&p, b"{ not valid json !!! ").unwrap();
        let r = load_from_file(&p, sample_profiles());
        assert!(r.warning.is_some());
        assert!(!r.loaded_from_disk);
        assert_eq!(r.config.font_size, 14.0);
        assert!(dir.join("config.json.corrupt").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sanitize_cleans_profiles_encodings_and_unknown_theme() {
        let mut cfg = AppConfig::with_profiles(vec![
            Profile {
                id: "  dup  ".into(),
                name: "  ".into(),
                command: " pwsh.exe ".into(),
                args: vec![],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "UTF-8".into(),
                icon: "powershell".into(),
            },
            Profile {
                id: "dup".into(),
                name: "Duplicate".into(),
                command: "cmd.exe".into(),
                args: vec![],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "cp936".into(),
                icon: "cmd".into(),
            },
            Profile {
                id: "empty-cmd".into(),
                name: "Broken".into(),
                command: "   ".into(),
                args: vec![],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "bogus".into(),
                icon: "cmd".into(),
            },
            Profile {
                id: "git".into(),
                name: "Git Bash".into(),
                command: "bash.exe".into(),
                args: vec![],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "GB2312".into(),
                icon: "terminal".into(),
            },
        ]);
        cfg.theme = "not-a-theme".into();
        cfg.default_profile_id = "missing".into();
        cfg.sanitize();
        assert_eq!(cfg.profiles.len(), 2);
        assert_eq!(cfg.profiles[0].id, "dup");
        assert_eq!(
            cfg.profiles[0].name, "pwsh.exe",
            "blank name falls back to command"
        );
        assert_eq!(cfg.profiles[0].encoding, "utf8");
        assert_eq!(cfg.profiles[1].id, "git");
        assert_eq!(cfg.profiles[1].encoding, "gbk");
        assert_eq!(cfg.profiles[0].command, "pwsh.exe");
        assert_eq!(cfg.default_profile_id, "dup");
        assert_eq!(cfg.theme, "system");

        // All-invalid profiles fall back to auto-detection / a built-in fallback, never an empty list.
        let mut empty = AppConfig::with_profiles(vec![Profile {
            id: "".into(),
            name: "".into(),
            command: "".into(),
            args: vec![],
            cwd: None,
            env: BTreeMap::new(),
            encoding: "".into(),
            icon: "terminal".into(),
        }]);
        empty.sanitize();
        assert!(!empty.profiles.is_empty());
        assert!(!empty.default_profile_id.is_empty());
    }

    #[test]
    fn clipboard_write_policy_defaults_allows_and_sanitizes() {
        let mut cfg = AppConfig::with_profiles(sample_profiles());
        assert_eq!(cfg.clipboard_write, "allow");
        assert_eq!(
            cfg.keybindings.get("previousPrompt").map(String::as_str),
            Some("ctrl+shift+up")
        );
        assert_eq!(
            cfg.keybindings.get("nextPrompt").map(String::as_str),
            Some("ctrl+shift+down")
        );
        cfg.clipboard_write = " deny ".into();
        cfg.sanitize();
        assert_eq!(cfg.clipboard_write, "deny");
        cfg.clipboard_write = "bogus".into();
        cfg.sanitize();
        assert_eq!(cfg.clipboard_write, "allow");
    }

    #[test]
    fn partial_json_uses_defaults_for_missing_fields_and_clamps_ranges() {
        let dir = std::env::temp_dir().join(format!("nori-cfg-partial-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("config.json");
        fs::write(
            &p,
            r#"{"fontSize": 999, "lineHeight": 0.2, "cursorStyle": "weird"}"#,
        )
        .unwrap();
        let r = load_from_file(&p, sample_profiles());
        assert_eq!(r.warning, None);
        assert_eq!(r.config.font_size, 48.0);
        assert_eq!(r.config.line_height, 1.0);
        assert_eq!(r.config.cursor_style, "block");
        assert_eq!(r.config.scrollback_lines, 10_000);
        assert_eq!(r.config.profiles.len(), 2);
        assert_eq!(r.config.default_profile_id, "powershell7");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn window_backdrop_defaults_sanitizes_and_keeps_legacy_opacity_field() {
        let dir = std::env::temp_dir().join(format!("nori-cfg-backdrop-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("config.json");

        // Older config.json with only windowOpacity still loads; backdrop defaults to solid.
        fs::write(&p, r#"{"windowOpacity": 0.85}"#).unwrap();
        let r = load_from_file(&p, sample_profiles());
        assert_eq!(r.warning, None);
        assert_eq!(r.config.window_opacity, 0.85);
        assert_eq!(r.config.window_backdrop, "solid");

        let mut cfg = AppConfig::with_profiles(sample_profiles());
        for (raw, want) in [
            ("  Mica ", "mica"),
            ("mica-alt", "mica-alt"),
            ("mica_alt", "mica-alt"),
            ("micaAlt", "mica-alt"),
            ("acrylic", "solid"),
            ("", "solid"),
        ] {
            cfg.window_backdrop = raw.into();
            cfg.sanitize();
            assert_eq!(cfg.window_backdrop, want, "input {raw:?}");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn material_overlay_opacity_defaults_clamps_and_serializes_camel_case() {
        let dir = std::env::temp_dir().join(format!("nori-cfg-overlay-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("config.json");

        // Older config.json without the field loads with the readable 50% default.
        fs::write(&p, r#"{"windowBackdrop": "mica"}"#).unwrap();
        let r = load_from_file(&p, sample_profiles());
        assert_eq!(r.warning, None);
        assert_eq!(r.config.material_overlay_opacity, 0.5);
        let raw = serde_json::to_value(&r.config).unwrap();
        assert_eq!(raw["materialOverlayOpacity"], serde_json::json!(0.5));

        let mut cfg = AppConfig::with_profiles(sample_profiles());
        for (raw, want) in [
            (f32::NAN, 0.5),
            (-0.4, 0.0),
            (0.25, 0.25),
            (0.75, 0.75),
            (2.5, 1.0),
        ] {
            cfg.material_overlay_opacity = raw;
            cfg.sanitize();
            assert_eq!(cfg.material_overlay_opacity, want, "input {raw:?}");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    fn sample_template(id: &str, name: &str, tabs: Vec<TemplateTab>) -> WorkspaceTemplate {
        WorkspaceTemplate {
            id: id.into(),
            name: name.into(),
            tabs,
        }
    }

    fn sample_template_tab(profile: &str) -> TemplateTab {
        TemplateTab {
            profile_id: profile.into(),
            cwd: Some("  C:\\work  ".into()),
            panes: 9,
            direction: "vertical".into(),
        }
    }

    #[test]
    fn workspace_templates_sanitize_limits_dedupe_and_tolerate_bad_entries() {
        let mut cfg = AppConfig::with_profiles(sample_profiles());
        cfg.max_windows = 99;
        cfg.quake_height_percent = f32::NAN;
        cfg.quake_hotkey = "   ".into();
        cfg.sanitize();
        assert_eq!(cfg.max_windows, 12);
        assert_eq!(cfg.quake_height_percent, 45.0);
        assert_eq!(cfg.quake_hotkey, "Ctrl+`");

        // Invalid templates are dropped; the valid one is normalized and clamped.
        let mut big_tabs = Vec::new();
        for i in 0..20 {
            let mut t = sample_template_tab("powershell7");
            t.panes = if i == 0 { 0 } else { 99 };
            t.direction = if i == 0 {
                "weird".into()
            } else {
                " COL ".into()
            };
            t.cwd = Some("   ".into());
            big_tabs.push(t);
        }
        cfg.workspace_templates = vec![
            sample_template("blank", "   ", vec![sample_template_tab("cmd")]),
            sample_template("empty", "Empty", vec![]),
            sample_template("long", &"长".repeat(65), vec![sample_template_tab("cmd")]),
            sample_template("many-tabs", "Many", big_tabs),
        ];
        cfg.sanitize();
        assert_eq!(cfg.workspace_templates.len(), 1);
        let many = &cfg.workspace_templates[0];
        assert_eq!(many.id, "many-tabs");
        assert_eq!(many.tabs.len(), 16, "tab count capped at 16");
        assert_eq!(many.tabs[0].panes, 1);
        assert_eq!(many.tabs[0].direction, "row");
        assert_eq!(many.tabs[0].cwd, None);
        assert_eq!(many.tabs[1].panes, 16);
        assert_eq!(many.tabs[1].direction, "column");
        assert_eq!(many.tabs[1].cwd, None);

        // More than 32 templates: the list is capped and duplicate/blank ids are regenerated uniquely.
        let mut tpls = Vec::new();
        for i in 0..34 {
            tpls.push(sample_template(
                if i == 0 { "" } else { "dup" },
                &format!("T{i}"),
                vec![sample_template_tab("powershell7")],
            ));
        }
        cfg.workspace_templates = tpls;
        cfg.sanitize();
        assert_eq!(cfg.workspace_templates.len(), 32);
        let ids: Vec<&str> = cfg
            .workspace_templates
            .iter()
            .map(|t| t.id.as_str())
            .collect();
        let mut unique = ids.clone();
        unique.sort_unstable();
        unique.dedup();
        assert_eq!(unique.len(), ids.len(), "template ids stay unique: {ids:?}");
        assert!(ids.iter().all(|id| !id.trim().is_empty()));
    }

    #[test]
    fn workspace_templates_roundtrip_partial_and_corrupt_json() {
        let dir = std::env::temp_dir().join(format!("nori-cfg-tpl-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("config.json");

        let mut cfg = AppConfig::with_profiles(sample_profiles());
        cfg.max_windows = 10;
        cfg.quake_enabled = true;
        cfg.quake_hotkey = "Alt+Space".into();
        cfg.quake_height_percent = 60.0;
        cfg.workspace_templates = vec![sample_template(
            "wt-dev",
            "开发环境",
            vec![sample_template_tab("powershell7")],
        )];
        save_to_file(&p, &cfg).unwrap();
        let loaded = load_from_file(&p, sample_profiles());
        assert_eq!(loaded.warning, None);
        assert!(loaded.loaded_from_disk);
        assert_eq!(loaded.config.max_windows, 10);
        assert!(loaded.config.quake_enabled);
        assert_eq!(loaded.config.quake_hotkey, "Alt+Space");
        assert_eq!(loaded.config.quake_height_percent, 60.0);
        assert_eq!(loaded.config.workspace_templates.len(), 1);
        assert_eq!(loaded.config.workspace_templates[0].name, "开发环境");
        assert_eq!(loaded.config.workspace_templates[0].tabs[0].panes, 9);
        assert_eq!(
            loaded.config.workspace_templates[0].tabs[0].direction,
            "column"
        );

        // Missing template/tab fields fall back to defaults; out-of-range numbers clamp.
        fs::write(
            &p,
            r#"{"maxWindows": 99, "quakeHeightPercent": 2, "workspaceTemplates": [{"name": " Bare "}, {"name": "One", "tabs": [{}]}]}"#,
        )
        .unwrap();
        let partial = load_from_file(&p, sample_profiles());
        assert_eq!(partial.warning, None);
        assert_eq!(partial.config.max_windows, 12);
        assert_eq!(partial.config.quake_height_percent, 25.0);
        assert_eq!(partial.config.workspace_templates.len(), 1);
        assert_eq!(partial.config.workspace_templates[0].name, "One");
        assert_eq!(partial.config.workspace_templates[0].id, "wt-1");
        assert_eq!(partial.config.workspace_templates[0].tabs.len(), 1);
        assert_eq!(partial.config.workspace_templates[0].tabs[0].panes, 1);
        assert_eq!(
            partial.config.workspace_templates[0].tabs[0].direction,
            "row"
        );
        assert_eq!(partial.config.workspace_templates[0].tabs[0].cwd, None);
        assert_eq!(partial.config.workspace_templates[0].tabs[0].profile_id, "");

        // Corrupt JSON does not brick startup: defaults are returned and the bad file is backed up.
        fs::write(&p, r#"{"workspaceTemplates": {"not": "an array"}"#).unwrap();
        let corrupt = load_from_file(&p, sample_profiles());
        assert!(corrupt.warning.is_some());
        assert!(!corrupt.loaded_from_disk);
        assert!(corrupt.config.workspace_templates.is_empty());
        assert!(dir.join("config.json.corrupt").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
