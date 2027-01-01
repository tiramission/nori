//! Bundled color palettes + hot-loaded user themes (`<data dir>/themes/*.json`).
//!
//! Bundled palettes are the single source of truth in `themes/palettes.json`.
//! User theme files use the same schema (single object or array) and are validated
//! defensively: bad files/themes are isolated with diagnostics and never crash or
//! override bundled ids.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct TerminalColors {
    pub background: String,
    pub foreground: String,
    pub cursor: String,
    #[serde(rename = "cursorText")]
    pub cursor_text: String,
    pub selection: String,
    pub black: String,
    pub red: String,
    pub green: String,
    pub yellow: String,
    pub blue: String,
    pub magenta: String,
    pub cyan: String,
    pub white: String,
    #[serde(rename = "brightBlack")]
    pub bright_black: String,
    #[serde(rename = "brightRed")]
    pub bright_red: String,
    #[serde(rename = "brightGreen")]
    pub bright_green: String,
    #[serde(rename = "brightYellow")]
    pub bright_yellow: String,
    #[serde(rename = "brightBlue")]
    pub bright_blue: String,
    #[serde(rename = "brightMagenta")]
    pub bright_magenta: String,
    #[serde(rename = "brightCyan")]
    pub bright_cyan: String,
    #[serde(rename = "brightWhite")]
    pub bright_white: String,
}

impl TerminalColors {
    pub fn ansi(&self) -> [u32; 16] {
        [
            hex_to_u32(&self.black),
            hex_to_u32(&self.red),
            hex_to_u32(&self.green),
            hex_to_u32(&self.yellow),
            hex_to_u32(&self.blue),
            hex_to_u32(&self.magenta),
            hex_to_u32(&self.cyan),
            hex_to_u32(&self.white),
            hex_to_u32(&self.bright_black),
            hex_to_u32(&self.bright_red),
            hex_to_u32(&self.bright_green),
            hex_to_u32(&self.bright_yellow),
            hex_to_u32(&self.bright_blue),
            hex_to_u32(&self.bright_magenta),
            hex_to_u32(&self.bright_cyan),
            hex_to_u32(&self.bright_white),
        ]
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct UiColors {
    pub bg: String,
    pub surface: String,
    #[serde(rename = "surfaceAlt")]
    pub surface_alt: String,
    pub elevated: String,
    pub hover: String,
    pub border: String,
    pub text: String,
    #[serde(rename = "textSecondary")]
    pub text_secondary: String,
    #[serde(rename = "textMuted")]
    pub text_muted: String,
    pub accent: String,
    #[serde(rename = "accentText")]
    pub accent_text: String,
    #[serde(rename = "accentSoft")]
    pub accent_soft: String,
    pub danger: String,
    pub warning: String,
    pub success: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct Palette {
    pub id: String,
    pub name: String,
    pub appearance: String,
    pub terminal: TerminalColors,
    pub ui: UiColors,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeDiagnostic {
    pub file: String,
    /// `"error"` or `"warning"`.
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeState {
    pub dir: String,
    pub builtin_ids: Vec<String>,
    pub themes: Vec<Palette>,
    pub diagnostics: Vec<ThemeDiagnostic>,
}

#[derive(Debug, Clone, Default)]
pub struct Registry {
    pub themes: Vec<Palette>,
    pub diagnostics: Vec<ThemeDiagnostic>,
}

const PALETTES_JSON: &str = include_str!("../../../themes/palettes.json");

/// The eight built-in, read-only palettes compiled into Nori.
pub fn bundled() -> &'static [Palette] {
    static LIST: OnceLock<Vec<Palette>> = OnceLock::new();
    LIST.get_or_init(|| serde_json::from_str(PALETTES_JSON).expect("valid bundled palettes"))
        .as_slice()
}

fn registry_slot() -> &'static RwLock<Registry> {
    static REGISTRY: OnceLock<RwLock<Registry>> = OnceLock::new();
    REGISTRY.get_or_init(|| RwLock::new(build_registry(&themes_dir())))
}

/// Directory where user theme JSON files are hot-loaded from.
pub fn themes_dir() -> PathBuf {
    crate::engine::runtime_themes_dir()
}

/// All palettes (bundled first, then valid user themes).
pub fn all() -> Vec<Palette> {
    registry_slot()
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .themes
        .clone()
}

/// Find a palette by id (bundled or custom).
pub fn by_id(id: &str) -> Option<Palette> {
    registry_slot()
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .themes
        .iter()
        .find(|p| p.id == id)
        .cloned()
}

pub fn is_known(id: &str) -> bool {
    registry_slot()
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .themes
        .iter()
        .any(|p| p.id == id)
}

/// Resolve configured theme setting (`"system"`, or a palette id) + current system dark flag.
pub fn resolve(setting: &str, system_dark: bool) -> Palette {
    if setting == "system" || setting.is_empty() {
        let id = if system_dark {
            "nori-aurora"
        } else {
            "nori-paper"
        };
        bundled()
            .iter()
            .find(|p| p.id == id)
            .cloned()
            .unwrap_or_else(|| bundled()[0].clone())
    } else {
        by_id(setting).unwrap_or_else(|| {
            bundled()
                .iter()
                .find(|p| p.id == "nori-aurora")
                .cloned()
                .unwrap_or_else(|| bundled()[0].clone())
        })
    }
}

/// Re-scan the themes directory and swap the live registry.
pub fn reload() {
    let next = build_registry(&themes_dir());
    let mut slot = registry_slot().write().unwrap_or_else(|e| e.into_inner());
    *slot = next;
}

pub fn state() -> ThemeState {
    let slot = registry_slot().read().unwrap_or_else(|e| e.into_inner());
    ThemeState {
        dir: themes_dir().to_string_lossy().to_string(),
        builtin_ids: bundled().iter().map(|p| p.id.clone()).collect(),
        themes: slot.themes.clone(),
        diagnostics: slot.diagnostics.clone(),
    }
}

/// Cheap directory fingerprint so the UI can hot-reload when files appear/change.
pub fn fingerprint() -> String {
    let dir = themes_dir();
    let entries = match fs::read_dir(&dir) {
        Ok(rd) => rd,
        Err(_) => return "missing".into(),
    };
    let mut parts: Vec<String> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.to_ascii_lowercase().ends_with(".json") {
            continue;
        }
        let md = entry.metadata().ok();
        let len = md.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified = md
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis())
            .unwrap_or(0);
        parts.push(format!("{name}|{len}|{modified}"));
    }
    parts.sort();
    parts.join(";")
}

fn build_registry(dir: &Path) -> Registry {
    let bundled_list = bundled().to_vec();
    load_registry_from_dir(dir, &bundled_list)
}

/// Parse and validate `*.json` theme files from `dir`, layered on top of bundled palettes.
pub fn load_registry_from_dir(dir: &Path, builtin: &[Palette]) -> Registry {
    let mut themes: Vec<Palette> = builtin.to_vec();
    let mut diagnostics: Vec<ThemeDiagnostic> = Vec::new();
    let mut files: Vec<PathBuf> = match fs::read_dir(dir) {
        Ok(rd) => rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_file()
                    && p.extension()
                        .and_then(|x| x.to_str())
                        .map(|x| x.eq_ignore_ascii_case("json"))
                        .unwrap_or(false)
            })
            .collect(),
        Err(_) => {
            return Registry {
                themes,
                diagnostics,
            };
        }
    };
    files.sort();
    for path in files {
        let file_name = path
            .file_name()
            .map(|x| x.to_string_lossy().to_string())
            .unwrap_or_else(|| "?".into());
        let text = match fs::read_to_string(&path) {
            Ok(t) => t,
            Err(e) => {
                diagnostics.push(ThemeDiagnostic {
                    file: file_name,
                    level: "error".into(),
                    message: format!("无法读取主题文件：{e}"),
                });
                continue;
            }
        };
        let value: serde_json::Value = match serde_json::from_str(&text) {
            Ok(v) => v,
            Err(e) => {
                diagnostics.push(ThemeDiagnostic {
                    file: file_name,
                    level: "error".into(),
                    message: format!("JSON 解析失败：{e}"),
                });
                continue;
            }
        };
        let candidates: Vec<Palette> = if value.is_array() {
            match serde_json::from_value::<Vec<Palette>>(value) {
                Ok(v) => v,
                Err(e) => {
                    diagnostics.push(ThemeDiagnostic {
                        file: file_name,
                        level: "error".into(),
                        message: format!("主题数组格式无效：{e}"),
                    });
                    continue;
                }
            }
        } else {
            match serde_json::from_value::<Palette>(value) {
                Ok(v) => vec![v],
                Err(e) => {
                    diagnostics.push(ThemeDiagnostic {
                        file: file_name,
                        level: "error".into(),
                        message: format!("主题格式无效：{e}"),
                    });
                    continue;
                }
            }
        };
        for mut pal in candidates {
            match normalize_custom(&mut pal) {
                Err(msg) => diagnostics.push(ThemeDiagnostic {
                    file: file_name.clone(),
                    level: "error".into(),
                    message: msg,
                }),
                Ok(()) => {
                    if themes.iter().any(|x| x.id == pal.id) {
                        diagnostics.push(ThemeDiagnostic {
                            file: file_name.clone(),
                            level: "error".into(),
                            message: format!("主题 id「{}」已被占用，已跳过", pal.id),
                        });
                        continue;
                    }
                    for warning in contrast_warnings(&pal) {
                        diagnostics.push(ThemeDiagnostic {
                            file: file_name.clone(),
                            level: "warning".into(),
                            message: format!("主题「{}」：{warning}", pal.name),
                        });
                    }
                    themes.push(pal);
                }
            }
        }
    }
    Registry {
        themes,
        diagnostics,
    }
}

fn normalize_hex(input: &str) -> Result<String, ()> {
    let trimmed = input.trim();
    let hex = trimmed.strip_prefix('#').ok_or(())?;
    if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(());
    }
    Ok(format!("#{}", hex.to_ascii_uppercase()))
}

fn normalize_custom(pal: &mut Palette) -> Result<(), String> {
    let id = pal.id.trim().to_ascii_lowercase();
    if id.is_empty() || id.len() > 64 {
        return Err("主题 id 不能为空且不能超过 64 个字符".into());
    }
    if !id
        .chars()
        .next()
        .map(|c| c.is_ascii_alphanumeric())
        .unwrap_or(false)
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(format!(
            "主题 id「{id}」格式无效（仅允许字母、数字、- 和 _，且以字母或数字开头）"
        ));
    }
    pal.id = id;
    pal.name = pal.name.trim().chars().take(64).collect();
    if pal.name.is_empty() {
        pal.name = pal.id.clone();
    }
    let appearance = pal.appearance.trim().to_ascii_lowercase();
    if appearance != "light" && appearance != "dark" {
        return Err(format!(
            "主题「{}」的 appearance 必须是 light 或 dark（当前为「{}」）",
            pal.name, pal.appearance
        ));
    }
    pal.appearance = appearance;
    validate_colors(pal)?;
    Ok(())
}

fn validate_colors(pal: &mut Palette) -> Result<(), String> {
    let term = &mut pal.terminal;
    let ui = &mut pal.ui;
    let fields: Vec<(&str, &mut String)> = vec![
        ("terminal.background", &mut term.background),
        ("terminal.foreground", &mut term.foreground),
        ("terminal.cursor", &mut term.cursor),
        ("terminal.cursorText", &mut term.cursor_text),
        ("terminal.selection", &mut term.selection),
        ("terminal.black", &mut term.black),
        ("terminal.red", &mut term.red),
        ("terminal.green", &mut term.green),
        ("terminal.yellow", &mut term.yellow),
        ("terminal.blue", &mut term.blue),
        ("terminal.magenta", &mut term.magenta),
        ("terminal.cyan", &mut term.cyan),
        ("terminal.white", &mut term.white),
        ("terminal.brightBlack", &mut term.bright_black),
        ("terminal.brightRed", &mut term.bright_red),
        ("terminal.brightGreen", &mut term.bright_green),
        ("terminal.brightYellow", &mut term.bright_yellow),
        ("terminal.brightBlue", &mut term.bright_blue),
        ("terminal.brightMagenta", &mut term.bright_magenta),
        ("terminal.brightCyan", &mut term.bright_cyan),
        ("terminal.brightWhite", &mut term.bright_white),
        ("ui.bg", &mut ui.bg),
        ("ui.surface", &mut ui.surface),
        ("ui.surfaceAlt", &mut ui.surface_alt),
        ("ui.elevated", &mut ui.elevated),
        ("ui.hover", &mut ui.hover),
        ("ui.border", &mut ui.border),
        ("ui.text", &mut ui.text),
        ("ui.textSecondary", &mut ui.text_secondary),
        ("ui.textMuted", &mut ui.text_muted),
        ("ui.accent", &mut ui.accent),
        ("ui.accentText", &mut ui.accent_text),
        ("ui.accentSoft", &mut ui.accent_soft),
        ("ui.danger", &mut ui.danger),
        ("ui.warning", &mut ui.warning),
        ("ui.success", &mut ui.success),
    ];
    for (path, value) in fields {
        match normalize_hex(value) {
            Ok(fixed) => *value = fixed,
            Err(()) => {
                return Err(format!(
                    "字段 {path} 颜色格式无效：「{}」（应为 #RRGGBB）",
                    value
                ));
            }
        }
    }
    Ok(())
}

fn relative_luminance(hex: &str) -> f64 {
    let c = hex_to_u32(hex);
    let channel = |shift: u32| {
        let s = ((c >> shift) & 0xFF) as f64 / 255.0;
        if s <= 0.03928 {
            s / 12.92
        } else {
            ((s + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
}

fn contrast_ratio(a: &str, b: &str) -> f64 {
    let la = relative_luminance(a);
    let lb = relative_luminance(b);
    (la.max(lb) + 0.05) / (la.min(lb) + 0.05)
}

fn contrast_warnings(p: &Palette) -> Vec<String> {
    let mut out = Vec::new();
    let checks: [(&str, &str, &str, f64); 4] = [
        (
            "终端文字与背景",
            &p.terminal.foreground,
            &p.terminal.background,
            4.5,
        ),
        ("界面文字与背景", &p.ui.text, &p.ui.bg, 4.5),
        (
            "界面次要文字与表面",
            &p.ui.text_secondary,
            &p.ui.surface,
            4.5,
        ),
        ("强调色与表面", &p.ui.accent, &p.ui.surface, 3.0),
    ];
    for (label, fg, bg, min) in checks {
        let ratio = contrast_ratio(fg, bg);
        if ratio < min {
            out.push(format!(
                "{label}对比度 {ratio:.2} 低于建议值 {min:.1}（可读性可能不足）"
            ));
        }
    }
    out
}

pub fn hex_to_u32(hex: &str) -> u32 {
    let s = hex.trim().trim_start_matches('#');
    u32::from_str_radix(s, 16).unwrap_or(0)
}

pub fn u32_to_hex(c: u32) -> String {
    format!("#{:06X}", c & 0xFF_FFFF)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir =
            std::env::temp_dir().join(format!("nori-palette-{tag}-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&dir).expect("temp dir");
        dir
    }

    fn sample_custom(id: &str) -> String {
        let mut p = bundled()[0].clone();
        p.id = id.into();
        p.name = format!("Custom {id}");
        serde_json::to_string_pretty(&p).expect("serialize")
    }

    #[test]
    fn all_eight_palettes_load_and_resolve() {
        assert_eq!(bundled().len(), 8);
        assert_eq!(all().len(), 8);
        for p in all() {
            assert_eq!(p.terminal.ansi().len(), 16);
            assert!(p.terminal.background.starts_with('#'));
            assert!(p.ui.bg.starts_with('#'));
        }
        assert_eq!(resolve("system", true).id, "nori-aurora");
        assert_eq!(resolve("system", false).id, "nori-paper");
        assert_eq!(resolve("dracula", false).id, "dracula");
        assert_eq!(resolve("unknown-id", true).id, "nori-aurora");
        assert_eq!(hex_to_u32("#38BDF8"), 0x38BDF8);
        assert_eq!(u32_to_hex(0x2DD4BF), "#2DD4BF");
    }

    #[test]
    fn every_palette_ui_meets_wcag_aa_text_contrast() {
        for p in all() {
            let u = &p.ui;
            let pairs: [(&str, &str, f64, &str); 16] = [
                (&u.text, &u.surface, 7.0, "text on surface"),
                (&u.text, &u.elevated, 7.0, "text on elevated"),
                (&u.text, &u.hover, 7.0, "text on hover"),
                (
                    &u.text_secondary,
                    &u.surface,
                    4.5,
                    "textSecondary on surface",
                ),
                (&u.text_secondary, &u.bg, 4.5, "textSecondary on bg"),
                (&u.text_muted, &u.surface, 4.5, "textMuted on surface"),
                (&u.text_muted, &u.bg, 4.5, "textMuted on bg"),
                (&u.text_muted, &u.elevated, 4.5, "textMuted on elevated"),
                (&u.accent, &u.surface, 4.5, "accent on surface"),
                (&u.accent, &u.bg, 4.5, "accent on bg"),
                (&u.accent, &u.accent_soft, 4.5, "accent on accentSoft"),
                (&u.accent_text, &u.accent, 4.5, "accentText on accent"),
                (&u.danger, &u.surface, 4.5, "danger on surface"),
                (&u.warning, &u.surface, 4.5, "warning on surface"),
                (&u.success, &u.surface, 4.5, "success on surface"),
                (
                    &u.text_secondary,
                    &u.surface_alt,
                    4.5,
                    "textSecondary on surfaceAlt",
                ),
            ];
            for (fg, bg, min, label) in pairs {
                let ratio = contrast_ratio(fg, bg);
                assert!(
                    ratio >= min,
                    "palette {} fails WCAG contrast: {} ({} on {}) = {:.2} < {:.1}",
                    p.id,
                    label,
                    fg,
                    bg,
                    ratio,
                    min
                );
            }
        }
    }

    #[test]
    fn custom_theme_loader_accepts_single_and_array_and_isolates_bad_files() {
        let dir = temp_dir("load");
        fs::write(dir.join("a-demo.json"), sample_custom("custom-demo")).unwrap();
        let mut arr_theme = bundled()[1].clone();
        arr_theme.id = "custom-array".into();
        arr_theme.name = "Custom Array".into();
        fs::write(
            dir.join("b-array.json"),
            serde_json::to_string(&vec![arr_theme]).unwrap(),
        )
        .unwrap();
        fs::write(dir.join("c-broken.json"), "{ not json").unwrap();
        let mut duplicate = bundled()[0].clone();
        duplicate.id = "custom-demo".into();
        fs::write(
            dir.join("d-duplicate.json"),
            serde_json::to_string(&duplicate).unwrap(),
        )
        .unwrap();
        let mut conflict = bundled()[0].clone();
        conflict.id = "nori-aurora".into();
        fs::write(
            dir.join("e-builtin.json"),
            serde_json::to_string(&conflict).unwrap(),
        )
        .unwrap();
        let mut bad_color = bundled()[0].clone();
        bad_color.id = "bad-color".into();
        bad_color.terminal.red = "red".into();
        fs::write(
            dir.join("f-badcolor.json"),
            serde_json::to_string(&bad_color).unwrap(),
        )
        .unwrap();
        let mut bad_id = bundled()[0].clone();
        bad_id.id = "Bad Theme!".into();
        fs::write(
            dir.join("g-badid.json"),
            serde_json::to_string(&bad_id).unwrap(),
        )
        .unwrap();
        fs::write(dir.join("ignored.txt"), "not a theme").unwrap();

        let reg = load_registry_from_dir(&dir, bundled());
        let ids: Vec<&str> = reg.themes.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(reg.themes.len(), 10, "8 bundled + 2 valid custom: {ids:?}");
        assert!(ids.contains(&"custom-demo"));
        assert!(ids.contains(&"custom-array"));
        assert!(
            reg.diagnostics
                .iter()
                .any(|d| d.file == "c-broken.json" && d.level == "error")
        );
        assert!(
            reg.diagnostics
                .iter()
                .any(|d| d.file == "d-duplicate.json" && d.message.contains("已被占用"))
        );
        assert!(
            reg.diagnostics
                .iter()
                .any(|d| d.file == "e-builtin.json" && d.message.contains("已被占用"))
        );
        assert!(
            reg.diagnostics
                .iter()
                .any(|d| d.file == "f-badcolor.json" && d.message.contains("terminal.red"))
        );
        assert!(
            reg.diagnostics
                .iter()
                .any(|d| d.file == "g-badid.json" && d.message.contains("格式无效"))
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn custom_theme_loader_normalizes_colors_and_warns_on_low_contrast() {
        let dir = temp_dir("warn");
        let mut p = bundled()[0].clone();
        p.id = "low-contrast".into();
        p.name = "Low Contrast".into();
        p.terminal.background = "#000000".into();
        p.terminal.foreground = "#101010".into();
        p.terminal.red = "#abcdef".into();
        p.ui.bg = "#000000".into();
        p.ui.text = "#111111".into();
        fs::write(dir.join("low.json"), serde_json::to_string(&p).unwrap()).unwrap();
        let reg = load_registry_from_dir(&dir, bundled());
        let loaded = reg
            .themes
            .iter()
            .find(|x| x.id == "low-contrast")
            .expect("custom theme loaded");
        assert_eq!(loaded.terminal.red, "#ABCDEF");
        let warnings: Vec<&ThemeDiagnostic> = reg
            .diagnostics
            .iter()
            .filter(|d| d.level == "warning")
            .collect();
        assert!(!warnings.is_empty());
        assert!(
            warnings
                .iter()
                .any(|d| d.message.contains("终端文字与背景"))
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
