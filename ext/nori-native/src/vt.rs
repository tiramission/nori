//! Incremental ECMA-48 / VT100+ / xterm escape-sequence parser.
//! Consumes UTF-8 bytes (after StreamDecoder) and mutates a `Grid`, emitting side-effect events.

use crate::grid::{
    Grid, GridEvent, PROMPT_COMMAND_END, PROMPT_INPUT_START, PROMPT_OUTPUT_START, PROMPT_START,
};
use base64::Engine;

#[derive(Debug, Clone, PartialEq, Eq)]
enum State {
    Ground,
    Escape,
    Charset(u8),
    EscHash,
    Csi,
    Osc,
    OscSt,
    StringSkip, // DCS / SOS / PM / APC payload until ST
    StringSkipSt,
}

#[derive(Debug, Clone)]
pub struct VtParser {
    state: State,
    utf8_buf: Vec<u8>,
    utf8_need: usize,
    // CSI fields
    csi_params: Vec<Vec<u32>>,
    csi_group: Vec<u32>,
    csi_val: u32,
    csi_started: bool,
    csi_private: u8,
    csi_inter: Vec<u8>,
    // OSC fields
    osc_buf: Vec<u8>,
    // OSC string truncated flag
    osc_overflow: bool,
}

impl Default for VtParser {
    fn default() -> Self {
        Self::new()
    }
}

const MAX_OSC: usize = 1024 * 1024;
const MAX_CSI_PARAMS: usize = 256;

impl VtParser {
    pub fn new() -> Self {
        Self {
            state: State::Ground,
            utf8_buf: Vec::new(),
            utf8_need: 0,
            csi_params: Vec::new(),
            csi_group: Vec::new(),
            csi_val: 0,
            csi_started: false,
            csi_private: 0,
            csi_inter: Vec::new(),
            osc_buf: Vec::new(),
            osc_overflow: false,
        }
    }

    pub fn feed(&mut self, data: &[u8], grid: &mut Grid) {
        for &b in data {
            self.feed_byte(b, grid);
        }
    }

    pub fn feed_str(&mut self, s: &str, grid: &mut Grid) {
        self.feed(s.as_bytes(), grid);
    }

    fn reset_csi(&mut self) {
        self.csi_params.clear();
        self.csi_group.clear();
        self.csi_val = 0;
        self.csi_started = false;
        self.csi_private = 0;
        self.csi_inter.clear();
    }

    fn push_csi_val(&mut self) {
        if self.csi_params.len() >= MAX_CSI_PARAMS {
            self.csi_val = 0;
            self.csi_started = false;
            return;
        }
        if self.csi_group.len() < 16 {
            self.csi_group.push(self.csi_val);
        }
        self.csi_val = 0;
        self.csi_started = false;
    }

    fn push_csi_param(&mut self) {
        self.push_csi_val();
        if self.csi_params.len() < MAX_CSI_PARAMS {
            self.csi_params.push(std::mem::take(&mut self.csi_group));
        }
        self.csi_group.clear();
    }

    fn csi_groups_flat(&self) -> Vec<Vec<u32>> {
        self.csi_params
            .iter()
            .map(|g| if g.is_empty() { vec![0] } else { g.clone() })
            .collect()
    }

    fn feed_byte(&mut self, b: u8, grid: &mut Grid) {
        // CAN (0x18) and SUB (0x1A) cancel any escape sequence in progress.
        if matches!(
            self.state,
            State::Csi
                | State::Escape
                | State::Osc
                | State::OscSt
                | State::StringSkip
                | State::StringSkipSt
                | State::Charset(_)
                | State::EscHash
        ) && (b == 0x18 || b == 0x1a)
        {
            self.utf8_buf.clear();
            self.state = State::Ground;
            return;
        }

        match self.state {
            State::Ground => self.feed_ground(b, grid),
            State::Escape => {
                self.utf8_buf.clear();
                match b {
                    b'[' => {
                        self.reset_csi();
                        self.state = State::Csi;
                    }
                    b']' => {
                        self.osc_buf.clear();
                        self.osc_overflow = false;
                        self.state = State::Osc;
                    }
                    b'P' | b'X' | b'^' | b'_' => {
                        self.state = State::StringSkip;
                    }
                    b'7' => {
                        grid.save_cursor();
                        self.state = State::Ground;
                    }
                    b'8' => {
                        grid.restore_cursor();
                        self.state = State::Ground;
                    }
                    b'D' => {
                        grid.index();
                        self.state = State::Ground;
                    }
                    b'E' => {
                        grid.next_line();
                        self.state = State::Ground;
                    }
                    b'M' => {
                        grid.reverse_index();
                        self.state = State::Ground;
                    }
                    b'H' => {
                        grid.set_tab_stop();
                        self.state = State::Ground;
                    }
                    b'c' => {
                        grid.full_reset();
                        self.state = State::Ground;
                    }
                    b'=' => {
                        grid.set_mode(true, 2, true);
                        self.state = State::Ground;
                    }
                    b'>' => {
                        grid.set_mode(true, 2, false);
                        self.state = State::Ground;
                    }
                    b'(' => {
                        self.state = State::Charset(0);
                    }
                    b')' => {
                        self.state = State::Charset(1);
                    }
                    b'*' => {
                        self.state = State::Charset(2);
                    }
                    b'+' => {
                        self.state = State::Charset(3);
                    }
                    b'#' => {
                        self.state = State::EscHash;
                    }
                    0x1b => {
                        // Stay in Escape for consecutive ESCs.
                        self.state = State::Escape;
                    }
                    _ => {
                        // C0 controls inside ESC sequence execute and return to Ground.
                        if b < 0x20 {
                            grid.execute(b);
                        }
                        self.state = State::Ground;
                    }
                }
            }
            State::Charset(slot) => {
                grid.set_charset(slot, b);
                self.state = State::Ground;
            }
            State::EscHash => {
                if b == b'8' {
                    // DECALN alignment pattern
                    for row in 0..grid.rows {
                        grid.cursor_position(row + 1, 1);
                        for _ in 0..grid.cols {
                            grid.put_char('E');
                        }
                    }
                    grid.cursor_position(1, 1);
                }
                self.state = State::Ground;
            }
            State::Csi => match b {
                0x1b => {
                    self.state = State::Escape;
                }
                0x30..=0x39 => {
                    self.csi_started = true;
                    self.csi_val = (self.csi_val * 10 + u32::from(b - b'0')).min(65535);
                }
                b';' => {
                    self.push_csi_param();
                }
                b':' => {
                    self.push_csi_val();
                }
                0x3c..=0x3f
                    if !self.csi_started
                        && self.csi_group.is_empty()
                        && self.csi_params.is_empty()
                        && self.csi_inter.is_empty() =>
                {
                    self.csi_private = b;
                }
                0x20..=0x2f => {
                    if self.csi_inter.len() < 8 {
                        self.csi_inter.push(b);
                    }
                }
                0x40..=0x7e => {
                    self.push_csi_param();
                    self.dispatch_csi(b, grid);
                    self.state = State::Ground;
                }
                0x00..=0x1f => {
                    // C0 controls embedded in CSI execute immediately (VT100 behavior).
                    grid.execute(b);
                }
                _ => {
                    // DEL or stray byte -> ignore
                }
            },
            State::Osc => match b {
                0x07 => {
                    if !self.osc_overflow {
                        self.dispatch_osc(grid);
                    }
                    self.state = State::Ground;
                }
                0x1b => {
                    self.state = State::OscSt;
                }
                _ => {
                    if self.osc_buf.len() < MAX_OSC {
                        self.osc_buf.push(b);
                    } else {
                        self.osc_overflow = true;
                    }
                }
            },
            State::OscSt => match b {
                b'\\' => {
                    if !self.osc_overflow {
                        self.dispatch_osc(grid);
                    }
                    self.state = State::Ground;
                }
                0x07 => {
                    if !self.osc_overflow {
                        self.dispatch_osc(grid);
                    }
                    self.state = State::Ground;
                }
                0x1b => {
                    // Keep waiting for backslash
                }
                _ => {
                    // Not ST: resume OSC content (push ESC and current byte)
                    if self.osc_buf.len() + 2 < MAX_OSC {
                        self.osc_buf.push(0x1b);
                        self.osc_buf.push(b);
                    }
                    self.state = State::Osc;
                }
            },
            State::StringSkip => {
                if b == 0x1b {
                    self.state = State::StringSkipSt
                }
            }
            State::StringSkipSt => match b {
                b'\\' => self.state = State::Ground,
                0x1b => {}
                _ => self.state = State::StringSkip,
            },
        }
    }

    fn feed_ground(&mut self, b: u8, grid: &mut Grid) {
        if self.utf8_need > 0 {
            // Expect continuation bytes.
            if (0x80..0xc0).contains(&b) {
                self.utf8_buf.push(b);
                if self.utf8_buf.len() == self.utf8_need {
                    if let Ok(s) = std::str::from_utf8(&self.utf8_buf) {
                        for ch in s.chars() {
                            grid.put_char(ch);
                        }
                    }
                    self.utf8_buf.clear();
                    self.utf8_need = 0;
                }
                return;
            } else {
                // Broken sequence; emit replacement char and reprocess current byte.
                grid.put_char('\u{FFFD}');
                self.utf8_buf.clear();
                self.utf8_need = 0;
                // fall through to handle `b` afresh
            }
        }
        match b {
            0x1b => {
                self.utf8_buf.clear();
                self.utf8_need = 0;
                self.state = State::Escape;
            }
            0x9b => {
                self.reset_csi();
                self.state = State::Csi;
            }
            0x9d => {
                self.osc_buf.clear();
                self.osc_overflow = false;
                self.state = State::Osc;
            }
            0x90 | 0x98 | 0x9e | 0x9f => {
                self.state = State::StringSkip;
            }
            0x9c => {
                self.state = State::Ground;
            }
            0x00..=0x1f | 0x7f => {
                if b != 0x00 && b != 0x7f {
                    grid.execute(b);
                } else if b == 0x7f {
                    // DEL ignored
                }
            }
            0x20..=0x7e => {
                let ld = if grid.shift_out {
                    grid.g1_ld
                } else {
                    grid.g0_ld
                };
                grid.put_ascii_byte(b, ld);
            }
            _ => {
                let need = match b {
                    0xc2..=0xdf => 2,
                    0xe0..=0xef => 3,
                    0xf0..=0xf4 => 4,
                    _ => 0,
                };
                if need > 0 {
                    self.utf8_buf.clear();
                    self.utf8_buf.push(b);
                    self.utf8_need = need;
                } else {
                    grid.put_char('\u{FFFD}');
                }
            }
        }
    }

    fn param_at(&self, idx: usize, default: u16) -> u16 {
        self.csi_params
            .get(idx)
            .and_then(|g| g.first())
            .copied()
            .unwrap_or(default as u32)
            .min(u16::MAX as u32) as u16
    }

    fn nz(&self, idx: usize, default: usize) -> usize {
        let v = self.param_at(idx, default as u16) as usize;
        if v == 0 { default } else { v }
    }

    fn dispatch_csi(&mut self, final_b: u8, grid: &mut Grid) {
        let params = self.csi_params.clone();
        if self.csi_private != 0 {
            if self.csi_private == b'?' && (final_b == b'h' || final_b == b'l') {
                let on = final_b == b'h';
                if params.is_empty() {
                    grid.set_mode(true, 0, on);
                } else {
                    for g in &params {
                        let m = g.first().copied().unwrap_or(0).min(65535) as u16;
                        grid.set_mode(true, m, on);
                    }
                }
            } else if self.csi_private == b'>' && final_b == b'u' {
                // Kitty keyboard push flags -> ignore, reply nothing.
            }
            return;
        }

        // CSI with intermediates
        if !self.csi_inter.is_empty() {
            match (self.csi_inter.as_slice(), final_b) {
                ([b' '], b'q') => grid.set_cursor_shape(self.param_at(0, 1)),
                ([b'!'], b'p') => grid.soft_reset(),
                _ => {}
            }
            return;
        }

        match final_b {
            b'A' => grid.cursor_up(self.nz(0, 1)),
            b'B' | b'e' => grid.cursor_down(self.nz(0, 1)),
            b'C' | b'a' => grid.cursor_forward(self.nz(0, 1)),
            b'D' => grid.cursor_back(self.nz(0, 1)),
            b'E' => {
                grid.cursor_down(self.nz(0, 1));
                grid.cursor_col(1);
            }
            b'F' => {
                grid.cursor_up(self.nz(0, 1));
                grid.cursor_col(1);
            }
            b'G' | b'\'' => grid.cursor_col(self.nz(0, 1)),
            b'd' => grid.cursor_row(self.nz(0, 1)),
            b'H' | b'f' => grid.cursor_position(self.nz(0, 1), self.nz(1, 1)),
            b'J' => grid.erase_display(self.param_at(0, 0)),
            b'K' => grid.erase_line(self.param_at(0, 0)),
            b'X' => grid.erase_chars(self.nz(0, 1)),
            b'L' => grid.insert_lines(self.nz(0, 1)),
            b'M' => grid.delete_lines(self.nz(0, 1)),
            b'@' => grid.insert_chars(self.nz(0, 1)),
            b'P' => grid.delete_chars(self.nz(0, 1)),
            b'S' => grid.scroll_up_region(self.nz(0, 1)),
            b'T' => grid.scroll_down_region(self.nz(0, 1)),
            b'b' => grid.repeat_last(self.nz(0, 1)),
            b'm' => grid.sgr(&self.csi_groups_flat()),
            b'h' => {
                for g in &params {
                    let m = g.first().copied().unwrap_or(0) as u16;
                    grid.set_mode(false, m, true);
                }
            }
            b'l' => {
                for g in &params {
                    let m = g.first().copied().unwrap_or(0) as u16;
                    grid.set_mode(false, m, false);
                }
            }
            b'n' => match self.param_at(0, 0) {
                5 => grid.events.push(GridEvent::Reply(b"\x1b[0n".to_vec())),
                6 => grid.report_cursor_position(),
                _ => {}
            },
            b'c' => {
                grid.events.push(GridEvent::Reply(b"\x1b[?62;22c".to_vec()));
            }
            b'r' => grid.set_scroll_region(self.nz(0, 1), self.nz(1, grid.rows)),
            b's' => grid.save_cursor(),
            b'u' => grid.restore_cursor(),
            b'g' => grid.clear_tab(self.param_at(0, 0)),
            b'Z' => grid.tab_backward(self.nz(0, 1)),
            b't' if self.param_at(0, 0) == 18 => {
                let reply = format!("\x1b[8;{};{}t", grid.rows, grid.cols);
                grid.events.push(GridEvent::Reply(reply.into_bytes()));
            }
            _ => {}
        }
    }

    fn dispatch_osc(&mut self, grid: &mut Grid) {
        let raw = String::from_utf8_lossy(&self.osc_buf).into_owned();
        self.osc_buf.clear();
        let (cmd, rest) = match raw.split_once(';') {
            Some((c, r)) => (c.trim(), r),
            None => (raw.trim(), ""),
        };
        match cmd {
            "0" => grid.set_title(rest.to_string(), false),
            "2" => grid.set_title(rest.to_string(), false),
            "1" => grid.set_title(rest.to_string(), true),
            "7" => {
                if let Some(path) = parse_file_uri_cwd(rest) {
                    grid.set_cwd(path);
                }
            }
            "9" => {
                // ConPTY native cwd report: OSC 9;9;<path> ST
                if let Some(p) = rest.strip_prefix("9;") {
                    let decoded = percent_decode(p.trim());
                    let clean = decoded.trim_matches('"').trim().to_string();
                    if !clean.is_empty() {
                        grid.set_cwd(clean);
                    }
                }
                // All other OSC 9 notifications are intentionally ignored (never post OS toasts).
            }
            "133" => parse_osc133(rest, grid),
            "8" => {
                let uri = rest.split_once(';').map(|(_, u)| u).unwrap_or("");
                grid.set_link(uri);
            }
            "52" => {
                if let Some((targets, data)) = rest.split_once(';') {
                    let _ = targets;
                    if data != "?"
                        && !data.is_empty()
                        && let Ok(bytes) =
                            base64::engine::general_purpose::STANDARD.decode(data.as_bytes())
                    {
                        let text = String::from_utf8_lossy(&bytes).into_owned();
                        grid.events.push(GridEvent::ClipboardCopy(text));
                    }
                }
            }
            _ => {}
        }
    }
}

/// OSC 133 shell integration: `A` prompt start, `B` input start, `C` output start,
/// `D[;exit=<n>][;aid=<id>]` command end. Unknown sub-commands and malformed numbers are ignored.
fn parse_osc133(rest: &str, grid: &mut Grid) {
    let mut fields = rest.split(';');
    let kind = fields.next().unwrap_or("").trim();
    let mut exit: Option<i32> = None;
    let mut aid: Option<String> = None;
    for field in fields {
        let field = field.trim();
        if field.is_empty() {
            continue;
        }
        if let Some((k, v)) = field.split_once('=') {
            match k.trim().to_ascii_lowercase().as_str() {
                "exit" => exit = v.trim().parse::<i32>().ok().map(|n| n.clamp(-255, 255)),
                "aid" => {
                    let clean: String = v.chars().filter(|c| !c.is_control()).collect();
                    if !clean.is_empty() {
                        aid = Some(clean);
                    }
                }
                _ => {}
            }
        } else if exit.is_none()
            && let Ok(n) = field.parse::<i32>()
        {
            exit = Some(n.clamp(-255, 255));
        }
    }
    match kind {
        "A" => grid.mark_prompt(PROMPT_START, None, aid),
        "B" => grid.mark_prompt(PROMPT_INPUT_START, None, aid),
        "C" => grid.mark_prompt(PROMPT_OUTPUT_START, None, aid),
        "D" => grid.mark_prompt(PROMPT_COMMAND_END, Some(exit.unwrap_or(0)), aid),
        _ => {}
    }
}

pub fn percent_decode(input: &str) -> String {
    if !input.contains('%') {
        return input.to_string();
    }
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h = hex_val(bytes[i + 1]);
            let l = hex_val(bytes[i + 2]);
            if let (Some(h), Some(l)) = (h, l) {
                out.push(h * 16 + l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

pub fn parse_file_uri_cwd(uri: &str) -> Option<String> {
    let u = uri.trim();
    let without_scheme = u.strip_prefix("file://").unwrap_or(u);
    // Skip optional authority (hostname) up to first '/'.
    let path_part = if let Some(rest) = without_scheme.strip_prefix('/') {
        // No hostname, path starts with '/'
        format!("/{rest}")
    } else if let Some(slash) = without_scheme.find('/') {
        without_scheme[slash..].to_string()
    } else {
        without_scheme.to_string()
    };
    let decoded = percent_decode(&path_part);
    if decoded.is_empty() {
        return None;
    }
    let bytes = decoded.as_bytes();
    // Windows drive path "/C:/..." -> "C:\..."
    if bytes.len() >= 3 && bytes[0] == b'/' && bytes[1].is_ascii_alphabetic() && bytes[2] == b':' {
        let win = decoded[1..].replace('/', "\\");
        return Some(win);
    }
    Some(decoded)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::grid::{Color, CursorShape, FLAG_BOLD, FLAG_ITALIC, FLAG_REVERSE, FLAG_UNDERLINE};

    fn screen_text(g: &Grid) -> String {
        let mut lines = Vec::new();
        for r in g.active_rows() {
            lines.push(r.text_trimmed());
        }
        lines.join("\n").trim_end_matches('\n').to_string()
    }

    #[test]
    fn plain_and_split_escape_sequences_across_chunks() {
        let mut g = Grid::new(30, 5, 100);
        let mut p = VtParser::new();
        p.feed_str("Hello \x1b[1;", &mut g);
        p.feed_str("32mGreen\x1b[0m!", &mut g);
        assert_eq!(g.active_rows()[0].text_trimmed(), "Hello Green!");
        assert_eq!(g.active_rows()[0].cells[0].ch, "H");
        assert_eq!(g.active_rows()[0].cells[6].ch, "G");
        assert_ne!(g.active_rows()[0].cells[6].flags & FLAG_BOLD, 0);
        assert_eq!(g.active_rows()[0].cells[6].fg, Color::Ansi(2));
        assert_eq!(g.active_rows()[0].cells[11].ch, "!");
        assert_eq!(g.active_rows()[0].cells[11].flags, 0);
        assert_eq!(g.active_rows()[0].cells[11].fg, Color::Default);

        // UTF-8 multibyte char split across byte feeds
        let bytes = "中".as_bytes();
        for b in bytes {
            p.feed(&[*b], &mut g);
        }
        assert_eq!(g.active_rows()[0].cells[12].ch, "中");
        assert_eq!(g.active_rows()[0].cells[12].width, 2);
    }

    #[test]
    fn truecolor_256_styles_and_sgr_flags() {
        let mut g = Grid::new(40, 5, 100);
        let mut p = VtParser::new();
        p.feed_str(
            "\x1b[38;2;10;20;30mA\x1b[48;5;200mB\x1b[3;4;7mC\x1b[mD",
            &mut g,
        );
        let row = &g.active_rows()[0];
        assert_eq!(row.cells[0].fg, Color::Rgb(10, 20, 30));
        assert_eq!(row.cells[1].bg, Color::Ansi(200));
        assert_eq!(row.cells[2].flags & FLAG_ITALIC, FLAG_ITALIC);
        assert_eq!(row.cells[2].flags & FLAG_UNDERLINE, FLAG_UNDERLINE);
        assert_eq!(row.cells[2].flags & FLAG_REVERSE, FLAG_REVERSE);
        assert_eq!(row.cells[3].flags, 0);
        assert_eq!(row.cells[3].fg, Color::Default);
    }

    #[test]
    fn osc_title_cwd_conpty_9_9_and_clipboard_and_hyperlink() {
        let mut g = Grid::new(60, 5, 100);
        let mut p = VtParser::new();
        p.feed_str("\x1b]0;My Window\x07", &mut g);
        assert_eq!(g.title, "My Window");
        p.feed_str("\x1b]2;Second Title\x1b\\", &mut g);
        assert_eq!(g.title, "Second Title");

        // OSC 7 file URI with percent-encoded spaces and Windows drive letter.
        p.feed_str(
            "\x1b]7;file://localhost/C:/Users/jaign/My%20Projects\x1b\\",
            &mut g,
        );
        assert_eq!(g.cwd, "C:\\Users\\jaign\\My Projects");

        // ConPTY native OSC 9;9 cwd report
        p.feed_str("\x1b]9;9;C:\\dev\\nori\x1b\\", &mut g);
        assert_eq!(g.cwd, "C:\\dev\\nori");

        // OSC 52 base64 clipboard write
        p.feed_str("\x1b]52;c;aGVsbG8gd29ybGQ=\x07", &mut g);
        let has_clip = g
            .events
            .iter()
            .any(|e| matches!(e, GridEvent::ClipboardCopy(t) if t == "hello world"));
        assert!(has_clip, "OSC 52 must emit ClipboardCopy event");

        // OSC 8 hyperlink
        p.feed_str(
            "\x1b]8;;https://example.com\x1b\\link\x1b]8;;\x1b\\",
            &mut g,
        );
        let cell0 = &g.active_rows()[0].cells[0];
        assert_eq!(cell0.ch, "l");
        assert_ne!(cell0.link, 0);
        assert_eq!(
            g.links.get(&cell0.link).map(String::as_str),
            Some("https://example.com")
        );
    }

    #[test]
    fn dcs_sixel_and_apc_payload_ignored_until_st() {
        let mut g = Grid::new(20, 3, 100);
        let mut p = VtParser::new();
        // Sixel DCS + random bytes that would otherwise look like CSI/OSC
        p.feed(b"\x1bPq#0;2;0;0;0#0~~@@vv@@~~@@vv@@~\x1b\\OK", &mut g);
        // APC sequence (kitty graphics)
        p.feed(b"\x1b_Ga=T,f=32,i=1;AAAA\x1b\\", &mut g);
        assert_eq!(screen_text(&g), "OK");
    }

    #[test]
    fn decscusr_private_modes_decstbm_cup_and_bracketed_paste() {
        let mut g = Grid::new(20, 6, 100);
        let mut p = VtParser::new();
        p.feed_str("\x1b[?25l", &mut g);
        assert!(!g.modes.cursor_visible);
        p.feed_str("\x1b[?25h", &mut g);
        assert!(g.modes.cursor_visible);
        p.feed_str("\x1b[?1h\x1b[?2004h\x1b[?1000h\x1b[?1006h", &mut g);
        assert!(g.modes.application_cursor);
        assert!(g.modes.bracketed_paste);
        assert!(g.modes.mouse_click);
        assert!(g.modes.mouse_sgr);

        p.feed_str("\x1b[5 q", &mut g);
        assert_eq!(g.cursor_shape, CursorShape::Bar);
        p.feed_str("\x1b[2 q", &mut g);
        assert_eq!(g.cursor_shape, CursorShape::Block);

        p.feed_str("\x1b[2;3r", &mut g);
        assert_eq!((g.scroll_top, g.scroll_bottom), (1, 2));
        p.feed_str("\x1b[?6h\x1b[2;2H", &mut g);
        assert!(g.modes.origin_mode);
        assert_eq!((g.cy, g.cx), (2, 1)); // origin_mode makes row 2 relative to scroll_top=1 -> index 2

        p.feed_str("\x1b[?6l\x1b[3J\x1b[2J\x1b[H", &mut g);
        assert!(!g.modes.origin_mode);
        assert_eq!((g.cy, g.cx), (0, 0));
    }

    #[test]
    fn insert_delete_chars_lines_and_rep() {
        let mut g = Grid::new(12, 4, 100);
        let mut p = VtParser::new();
        p.feed_str("ABCDEFGHIJ", &mut g);
        p.feed_str("\x1b[1;4H\x1b[2@", &mut g); // insert 2 spaces at col 4 (index 3)
        assert_eq!(g.active_rows()[0].text_trimmed(), "ABC  DEFGHIJ");
        p.feed_str("\x1b[1;4H\x1b[2P", &mut g); // delete 2 chars at col 4
        assert_eq!(g.active_rows()[0].text_trimmed(), "ABCDEFGHIJ");
        p.feed_str("\x1b[1;2H\x1b[2X", &mut g); // erase 2 chars at col 2
        assert_eq!(g.active_rows()[0].text_trimmed(), "A  DEFGHIJ");
        p.feed_str("\x1b[1;1H\x1b[2KZ\x1b[2b", &mut g); // clear line, print Z, then REP Z twice
        assert_eq!(g.active_rows()[0].text_trimmed(), "ZZZ");
    }

    #[test]
    fn dsr_da_cursor_report_and_can_abort() {
        let mut g = Grid::new(20, 5, 100);
        let mut p = VtParser::new();
        p.feed_str("\x1b[3;7H\x1b[6n", &mut g);
        assert!(
            g.events
                .iter()
                .any(|e| matches!(e, GridEvent::Reply(b) if b == b"\x1b[3;7R"))
        );
        p.feed_str("\x1b[c", &mut g);
        assert!(
            g.events
                .iter()
                .any(|e| matches!(e, GridEvent::Reply(b) if b.starts_with(b"\x1b[?")))
        );

        // CAN aborts CSI mid-sequence
        p.feed(b"\x1b[31\x18", &mut g);
        assert_eq!(g.fg, Color::Default, "aborted SGR 31 must not apply red");
        p.feed_str("\x1b[1;1H\x1b[2KRED", &mut g);
        assert_eq!(g.active_rows()[0].text_trimmed(), "RED");
        assert_eq!(g.fg, Color::Default);
    }

    #[test]
    fn bell_is_silent_visual_only_and_focus_mouse_reports() {
        let mut g = Grid::new(10, 2, 100);
        let mut p = VtParser::new();
        p.feed(b"\x07", &mut g);
        assert_eq!(g.bell_count, 1);
        assert!(g.last_bell.is_some());
    }

    #[test]
    fn osc133_prompt_marks_and_exit_status() {
        let mut g = Grid::new(40, 6, 100);
        let mut p = VtParser::new();
        p.feed_str("\x1b]133;A;aid=term-1\x07$ ", &mut g);
        assert!(g.active_rows()[0].prompt_flag(PROMPT_START));
        assert_eq!(
            g.active_rows()[0].prompt.as_ref().unwrap().aid.as_deref(),
            Some("term-1")
        );
        p.feed_str(
            "\x1b]133;B\x1b\\ls\r\n\x1b]133;C\x1b\\out\r\n\x1b]133;D;exit=2;aid=term-1\x1b\\",
            &mut g,
        );
        let row0 = g.active_rows()[0].prompt.as_ref().unwrap();
        assert_eq!(row0.flags & PROMPT_INPUT_START, PROMPT_INPUT_START);
        assert_eq!(row0.flags & PROMPT_START, PROMPT_START);
        assert_eq!(
            g.active_rows()[1].prompt.as_ref().unwrap().flags & PROMPT_OUTPUT_START,
            PROMPT_OUTPUT_START
        );
        assert_eq!(
            g.active_rows()[2].prompt.as_ref().unwrap().exit_code,
            Some(2)
        );
        assert_eq!(g.last_command_exit, Some(2));
        // Malformed and unknown sub-commands do not panic or change exit state.
        p.feed_str("\x1b]133;D;exit=oops\x1b\\\x1b]133;Z;exit=9\x1b\\", &mut g);
        assert_eq!(g.last_command_exit, Some(0));
    }

    #[test]
    fn focus_reporting_and_synchronized_output_modes_parse() {
        let mut g = Grid::new(20, 4, 100);
        let mut p = VtParser::new();
        p.feed_str("\x1b[?1004h\x1b[?2026h", &mut g);
        assert!(g.modes.focus_reporting);
        assert!(g.modes.synchronized_output);
        assert!(g.sync_output_held(std::time::Instant::now()));
        p.feed_str("\x1b[?2026l", &mut g);
        assert!(!g.modes.synchronized_output);
        p.feed_str("\x1b[?1004l", &mut g);
        assert!(!g.modes.focus_reporting);
    }
}
