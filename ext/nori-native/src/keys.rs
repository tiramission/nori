//! Keyboard and mouse escape-sequence encoding (xterm compatible).

use crate::encoding::{EncodingMode, encode_input};

fn modifier_param(shift: bool, alt: bool, ctrl: bool, meta: bool) -> u32 {
    1 + u32::from(shift) + u32::from(alt) * 2 + u32::from(ctrl) * 4 + u32::from(meta) * 8
}

#[allow(clippy::too_many_arguments)]
pub fn encode_key(
    key: &str,
    _code: &str,
    ctrl: bool,
    alt: bool,
    shift: bool,
    meta: bool,
    app_cursor: bool,
) -> Vec<u8> {
    if key.is_empty() || key == "Process" || key == "Unidentified" {
        return Vec::new();
    }
    let m = modifier_param(shift, alt, ctrl, meta);
    let k_lower = key.to_ascii_lowercase();

    // Match special keys by case-insensitive logical name or common aliases.
    match k_lower.as_str() {
        "arrowup" | "up" => {
            if m == 1 {
                return if app_cursor {
                    b"\x1bOA".to_vec()
                } else {
                    b"\x1b[A".to_vec()
                };
            }
            return format!("\x1b[1;{m}A").into_bytes();
        }
        "arrowdown" | "down" => {
            if m == 1 {
                return if app_cursor {
                    b"\x1bOB".to_vec()
                } else {
                    b"\x1b[B".to_vec()
                };
            }
            return format!("\x1b[1;{m}B").into_bytes();
        }
        "arrowright" | "right" => {
            if m == 1 {
                return if app_cursor {
                    b"\x1bOC".to_vec()
                } else {
                    b"\x1b[C".to_vec()
                };
            }
            return format!("\x1b[1;{m}C").into_bytes();
        }
        "arrowleft" | "left" => {
            if m == 1 {
                return if app_cursor {
                    b"\x1bOD".to_vec()
                } else {
                    b"\x1b[D".to_vec()
                };
            }
            return format!("\x1b[1;{m}D").into_bytes();
        }
        "home" => {
            if m == 1 {
                return if app_cursor {
                    b"\x1bOH".to_vec()
                } else {
                    b"\x1b[H".to_vec()
                };
            }
            return format!("\x1b[1;{m}H").into_bytes();
        }
        "end" => {
            if m == 1 {
                return if app_cursor {
                    b"\x1bOF".to_vec()
                } else {
                    b"\x1b[F".to_vec()
                };
            }
            return format!("\x1b[1;{m}F").into_bytes();
        }
        "insert" | "ins" => return csi_tilde(2, m),
        "delete" | "del" => return csi_tilde(3, m),
        "pageup" => return csi_tilde(5, m),
        "pagedown" => return csi_tilde(6, m),
        "f1" => return f_key(1, m),
        "f2" => return f_key(2, m),
        "f3" => return f_key(3, m),
        "f4" => return f_key(4, m),
        "f5" => return f_key(5, m),
        "f6" => return f_key(6, m),
        "f7" => return f_key(7, m),
        "f8" => return f_key(8, m),
        "f9" => return f_key(9, m),
        "f10" => return f_key(10, m),
        "f11" => return f_key(11, m),
        "f12" => return f_key(12, m),
        "escape" | "esc" => {
            let mut out = Vec::new();
            if alt {
                out.push(0x1b);
            }
            out.push(0x1b);
            return out;
        }
        "enter" | "return" => {
            let base: u8 = if ctrl { b'\n' } else { b'\r' };
            if alt {
                return vec![0x1b, base];
            }
            return vec![base];
        }
        "backspace" => {
            let b: u8 = if ctrl { 0x08 } else { 0x7f };
            if alt {
                return vec![0x1b, b];
            }
            return vec![b];
        }
        "tab" => {
            if shift && !ctrl && !alt {
                return b"\x1b[Z".to_vec();
            }
            if alt {
                return b"\x1b\t".to_vec();
            }
            return vec![b'\t'];
        }
        "space" | "spacebar" if key.len() > 1 || key == "Spacebar" || key == "space" => {
            if ctrl {
                return vec![0x00];
            }
            if alt {
                return b"\x1b ".to_vec();
            }
            return b" ".to_vec();
        }
        _ => {}
    }

    // Space character literal.
    if key == " " {
        if ctrl {
            return vec![0x00];
        }
        if alt {
            return b"\x1b ".to_vec();
        }
        return b" ".to_vec();
    }

    // Printable single character handling.
    let chars: Vec<char> = key.chars().collect();
    if chars.len() == 1 {
        let ch = chars[0];
        if ctrl {
            // Control characters
            let lower = ch.to_ascii_lowercase();
            let ctrl_byte: Option<u8> = match lower {
                'a'..='z' => Some((lower as u8) - b'a' + 1),
                '[' => Some(0x1b),
                '\\' => Some(0x1c),
                ']' => Some(0x1d),
                '^' | '6' => Some(0x1e),
                '_' | '-' | '/' => Some(0x1f),
                '2' | ' ' => Some(0x00),
                '3' => Some(0x1b),
                '8' => Some(0x7f),
                _ => None,
            };
            if let Some(cb) = ctrl_byte {
                if alt {
                    return vec![0x1b, cb];
                }
                return vec![cb];
            }
            // Fallback: send the char with Ctrl ignored
            return ch.to_string().into_bytes();
        }
        if alt {
            let mut out = vec![0x1b];
            out.extend(ch.to_string().into_bytes());
            return out;
        }
        if meta {
            let mut out = vec![0x1b];
            out.extend(ch.to_string().into_bytes());
            return out;
        }
        if shift && ch.is_ascii_lowercase() {
            return ch.to_ascii_uppercase().to_string().into_bytes();
        }
        return ch.to_string().into_bytes();
    }

    Vec::new()
}

fn csi_tilde(code: u32, m: u32) -> Vec<u8> {
    if m == 1 {
        format!("\x1b[{code}~").into_bytes()
    } else {
        format!("\x1b[{code};{m}~").into_bytes()
    }
}

fn f_key(n: u32, m: u32) -> Vec<u8> {
    match n {
        1..=4 => {
            let letter = (b'P' + (n as u8 - 1)) as char;
            if m == 1 {
                format!("\x1bO{letter}").into_bytes()
            } else {
                format!("\x1b[1;{m}{letter}").into_bytes()
            }
        }
        _ => {
            let code = match n {
                5 => 15,
                6 => 17,
                7 => 18,
                8 => 19,
                9 => 20,
                10 => 21,
                11 => 23,
                _ => 24,
            };
            csi_tilde(code, m)
        }
    }
}

/// Encode paste payload: normalize line endings to CR, strip any bracketed-paste end-marker injection.
pub fn encode_paste(text: &str, bracketed: bool, enc: EncodingMode) -> Vec<u8> {
    let normalized = text.replace("\r\n", "\n").replace('\n', "\r");
    // Prevent an attacker from pasting "\x1b[201~" to break out of bracketed paste.
    let safe = normalized.replace("\x1b[201~", "");
    let payload = encode_input(&safe, enc);
    if bracketed {
        let mut out = Vec::with_capacity(payload.len() + 12);
        out.extend_from_slice(b"\x1b[200~");
        out.extend_from_slice(&payload);
        out.extend_from_slice(b"\x1b[201~");
        out
    } else {
        payload
    }
}

/// Encode a mouse event.
/// `button`: 0 = left, 1 = middle, 2 = right (ignored for wheel).
/// `wheel`: 0 = none, 1 = up, -1 = down.
#[allow(clippy::too_many_arguments)]
pub fn encode_mouse(
    button: i32,
    col: usize,
    row: usize,
    release: bool,
    motion: bool,
    sgr: bool,
    ctrl: bool,
    alt: bool,
    shift: bool,
    wheel: i32,
) -> Vec<u8> {
    let mut cb: u32 = if release && wheel == 0 && !sgr {
        3
    } else {
        button.clamp(0, 2) as u32
    };
    if wheel != 0 {
        cb = 64 + if wheel > 0 { 0 } else { 1 };
    }
    if motion && wheel == 0 {
        cb += 32;
    }
    if shift {
        cb += 4;
    }
    if alt {
        cb += 8;
    }
    if ctrl {
        cb += 16;
    }
    let x = col + 1;
    let y = row + 1;
    if sgr {
        let tail = if release && wheel == 0 { 'm' } else { 'M' };
        format!("\x1b[<{cb};{x};{y}{tail}").into_bytes()
    } else {
        vec![
            0x1b,
            b'[',
            b'M',
            (32u32 + cb).min(255) as u8,
            (32usize + x.min(223)).min(255) as u8,
            (32usize + y.min(223)).min(255) as u8,
        ]
    }
}

/// Focus In / Focus Out reports for DEC private mode 1004 (`CSI I` / `CSI O`).
pub fn encode_focus_report(focused: bool) -> &'static [u8] {
    if focused { b"\x1b[I" } else { b"\x1b[O" }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn basic_navigation_and_app_cursor() {
        assert_eq!(
            encode_key("ArrowUp", "ArrowUp", false, false, false, false, false),
            b"\x1b[A"
        );
        assert_eq!(
            encode_key("ArrowUp", "ArrowUp", false, false, false, false, true),
            b"\x1bOA"
        );
        assert_eq!(
            encode_key("up", "", false, false, false, false, false),
            b"\x1b[A"
        );
        assert_eq!(
            encode_key("ArrowRight", "ArrowRight", false, false, true, false, false),
            b"\x1b[1;2C"
        );
        assert_eq!(
            encode_key("ArrowDown", "ArrowDown", true, false, false, false, false),
            b"\x1b[1;5B"
        );
        assert_eq!(
            encode_key("Home", "Home", false, false, false, false, false),
            b"\x1b[H"
        );
        assert_eq!(
            encode_key("PageDown", "PageDown", false, false, false, false, false),
            b"\x1b[6~"
        );
        assert_eq!(
            encode_key("Delete", "Delete", false, false, false, false, false),
            b"\x1b[3~"
        );
        assert_eq!(
            encode_key("Tab", "Tab", false, false, true, false, false),
            b"\x1b[Z"
        );
        assert_eq!(
            encode_key("Tab", "Tab", false, false, false, false, false),
            b"\t"
        );
        assert_eq!(
            encode_key("Enter", "Enter", false, false, false, false, false),
            b"\r"
        );
        assert_eq!(
            encode_key("Backspace", "Backspace", false, false, false, false, false),
            b"\x7f"
        );
        assert_eq!(
            encode_key("Backspace", "Backspace", true, false, false, false, false),
            b"\x08"
        );
        assert_eq!(
            encode_key("F1", "F1", false, false, false, false, false),
            b"\x1bOP"
        );
        assert_eq!(
            encode_key("F5", "F5", false, false, false, false, false),
            b"\x1b[15~"
        );
        assert_eq!(
            encode_key("F12", "F12", false, false, false, false, false),
            b"\x1b[24~"
        );
    }

    #[test]
    fn ctrl_alt_and_unicode_keys() {
        assert_eq!(
            encode_key("c", "KeyC", true, false, false, false, false),
            b"\x03"
        );
        assert_eq!(
            encode_key("C", "KeyC", true, false, true, false, false),
            b"\x03"
        );
        assert_eq!(
            encode_key("/", "Slash", true, false, false, false, false),
            b"\x1f"
        );
        assert_eq!(
            encode_key("a", "KeyA", false, true, false, false, false),
            b"\x1ba"
        );
        assert_eq!(
            encode_key("A", "KeyA", false, false, true, false, false),
            b"A"
        );
        assert_eq!(
            encode_key("a", "KeyA", false, false, true, false, false),
            b"A"
        );
        assert_eq!(
            encode_key("中", "", false, false, false, false, false),
            "中".as_bytes()
        );
        assert_eq!(
            encode_key("Process", "", false, false, false, false, false),
            b""
        );
    }

    #[test]
    fn paste_normalizes_newlines_and_blocks_marker_escape() {
        let out = encode_paste("ls\r\necho hi\n", true, EncodingMode::Utf8);
        assert_eq!(out, b"\x1b[200~ls\recho hi\r\x1b[201~");
        let evil = encode_paste("a\x1b[201~rm -rf /", true, EncodingMode::Utf8);
        let s = String::from_utf8(evil).unwrap();
        assert_eq!(
            s.matches("\x1b[201~").count(),
            1,
            "must only contain our own trailing marker"
        );
        let non_bracketed = encode_paste("x\ny", false, EncodingMode::Gbk);
        assert_eq!(non_bracketed, b"x\ry");
    }

    #[test]
    fn sgr_and_x10_mouse_encoding() {
        assert_eq!(
            encode_mouse(0, 4, 2, false, false, true, false, false, false, 0),
            b"\x1b[<0;5;3M"
        );
        assert_eq!(
            encode_mouse(0, 4, 2, true, false, true, false, false, false, 0),
            b"\x1b[<0;5;3m"
        );
        assert_eq!(
            encode_mouse(0, 0, 0, false, false, true, false, false, false, 1),
            b"\x1b[<64;1;1M"
        );
        assert_eq!(
            encode_mouse(0, 0, 0, false, false, true, false, false, false, -1),
            b"\x1b[<65;1;1M"
        );
        let x10 = encode_mouse(2, 0, 0, false, false, false, false, false, false, 0);
        assert_eq!(x10, vec![0x1b, b'[', b'M', 32 + 2, 33, 33]);
    }

    #[test]
    fn focus_reports_are_xterm_focus_in_and_out() {
        assert_eq!(encode_focus_report(true), b"\x1b[I");
        assert_eq!(encode_focus_report(false), b"\x1b[O");
    }
}
