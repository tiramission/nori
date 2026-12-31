//! Bundled color palettes (single source of truth: `themes/palettes.json`).

use serde::{Deserialize, Serialize};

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

const PALETTES_JSON: &str = include_str!("../../../themes/palettes.json");

pub fn all() -> &'static [Palette] {
    static LIST: std::sync::OnceLock<Vec<Palette>> = std::sync::OnceLock::new();
    LIST.get_or_init(|| serde_json::from_str(PALETTES_JSON).expect("valid bundled palettes"))
        .as_slice()
}

pub fn by_id(id: &str) -> Option<&'static Palette> {
    all().iter().find(|p| p.id == id)
}

/// Resolve configured theme setting (`"system"`, or a palette id) + current system dark flag.
pub fn resolve(setting: &str, system_dark: bool) -> &'static Palette {
    if setting == "system" || setting.is_empty() {
        if system_dark {
            by_id("nori-aurora").unwrap()
        } else {
            by_id("nori-paper").unwrap()
        }
    } else {
        by_id(setting).unwrap_or_else(|| by_id("nori-aurora").unwrap())
    }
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

    #[test]
    fn all_eight_palettes_load_and_resolve() {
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
}
