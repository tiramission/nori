//! Terminal screen grid: primary/alternate screens, bounded scrollback, cursor, modes,
//! SGR attributes, wide & combining characters, soft-wrap reflow, selection and search.

use std::collections::{HashMap, HashSet, VecDeque};
use std::time::{Duration, Instant};
use unicode_width::UnicodeWidthChar;

pub const FLAG_BOLD: u16 = 1 << 0;
pub const FLAG_ITALIC: u16 = 1 << 1;
pub const FLAG_UNDERLINE: u16 = 1 << 2;
pub const FLAG_REVERSE: u16 = 1 << 3;
pub const FLAG_BLINK: u16 = 1 << 4;
pub const FLAG_FAINT: u16 = 1 << 5;
pub const FLAG_INVISIBLE: u16 = 1 << 6;
pub const FLAG_STRIKE: u16 = 1 << 7;
pub const FLAG_UNDERLINE_2: u16 = 1 << 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Color {
    Default,
    Ansi(u8),
    Rgb(u8, u8, u8),
}

impl Color {
    pub fn is_default(&self) -> bool {
        matches!(self, Color::Default)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CursorShape {
    Block,
    Bar,
    Underline,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Cell {
    /// Grapheme cluster text (base char + combining marks), or "" for width-0 continuation cells.
    pub ch: String,
    pub width: u8,
    pub fg: Color,
    pub bg: Color,
    pub flags: u16,
    pub link: u32,
}

impl Cell {
    pub fn blank(bg: Color) -> Self {
        Self {
            ch: String::new(),
            width: 1,
            fg: Color::Default,
            bg,
            flags: 0,
            link: 0,
        }
    }

    pub fn continuation(bg: Color, fg: Color, flags: u16) -> Self {
        Self {
            ch: String::new(),
            width: 0,
            fg,
            bg,
            flags,
            link: 0,
        }
    }

    pub fn is_blank_bg(&self, bg: Color) -> bool {
        (self.ch == " " || self.ch.is_empty()) && self.bg == bg
    }
}

pub const PROMPT_START: u8 = 1 << 0;
pub const PROMPT_INPUT_START: u8 = 1 << 1;
pub const PROMPT_OUTPUT_START: u8 = 1 << 2;
pub const PROMPT_COMMAND_END: u8 = 1 << 3;

/// OSC 133 semantic prompt marker attached to a primary-buffer row.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PromptMark {
    pub flags: u8,
    pub exit_code: Option<i32>,
    pub aid: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub cells: Vec<Cell>,
    pub wrapped: bool,
    pub prompt: Option<Box<PromptMark>>,
}

impl Row {
    pub fn new_blank(cols: usize, bg: Color) -> Self {
        Self {
            cells: vec![Cell::blank(bg); cols],
            wrapped: false,
            prompt: None,
        }
    }

    pub fn prompt_flag(&self, flag: u8) -> bool {
        self.prompt.as_ref().is_some_and(|p| p.flags & flag != 0)
    }

    pub fn resize(&mut self, cols: usize, bg: Color) {
        self.cells.resize_with(cols, || Cell::blank(bg));
        // Repair wide char cut at right edge: convert lead width-2 with continuation cut into blank.
        if cols > 0 && self.cells[cols - 1].width == 2 {
            self.cells[cols - 1] = Cell::blank(bg);
        }
        if cols > 1 && self.cells[cols - 1].width == 0 && self.cells[cols - 2].width != 2 {
            self.cells[cols - 1] = Cell::blank(bg);
        }
    }

    pub fn text_trimmed(&self) -> String {
        let mut s = String::new();
        for c in &self.cells {
            if c.width == 0 {
                continue;
            }
            if c.flags & FLAG_INVISIBLE != 0 || c.ch.is_empty() {
                s.push(' ');
            } else {
                s.push_str(&c.ch);
            }
        }
        s.trim_end().to_string()
    }

    pub fn text_raw(&self) -> String {
        let mut s = String::new();
        for c in &self.cells {
            if c.width == 0 {
                continue;
            }
            if c.flags & FLAG_INVISIBLE != 0 || c.ch.is_empty() {
                s.push(' ');
            } else {
                s.push_str(&c.ch);
            }
        }
        s
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Modes {
    pub application_cursor: bool,
    pub application_keypad: bool,
    pub bracketed_paste: bool,
    pub autowrap: bool,
    pub insert_mode: bool,
    pub origin_mode: bool,
    pub cursor_visible: bool,
    pub cursor_blink: bool,
    pub reverse_video: bool,
    pub mouse_click: bool,
    pub mouse_button_motion: bool,
    pub mouse_any_motion: bool,
    pub mouse_sgr: bool,
    pub focus_reporting: bool,
    pub synchronized_output: bool,
    pub lnm: bool,
}

impl Default for Modes {
    fn default() -> Self {
        Self {
            application_cursor: false,
            application_keypad: false,
            bracketed_paste: false,
            autowrap: true,
            insert_mode: false,
            origin_mode: false,
            cursor_visible: true,
            cursor_blink: true,
            reverse_video: false,
            mouse_click: false,
            mouse_button_motion: false,
            mouse_any_motion: false,
            mouse_sgr: false,
            focus_reporting: false,
            synchronized_output: false,
            lnm: false,
        }
    }
}

#[derive(Debug, Clone)]
pub struct CursorState {
    pub x: usize,
    pub y: usize,
    pub pending_wrap: bool,
    pub fg: Color,
    pub bg: Color,
    pub flags: u16,
    pub link: u32,
    pub origin_mode: bool,
    pub autowrap: bool,
    pub cursor_shape: CursorShape,
    pub cursor_visible: bool,
    pub cursor_blink: bool,
    pub g0_ld: bool,
    pub g1_ld: bool,
    pub shift_out: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GridEvent {
    /// Bytes to write back to PTY (DSR cursor report, DA response, OSC 52 read).
    Reply(Vec<u8>),
    ClipboardCopy(String),
    TitleChanged(String),
    CwdChanged(String),
    Bell,
    FocusReport(bool),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Selection {
    /// Absolute buffer line (0 = oldest retained scrollback line).
    pub start_line: usize,
    pub start_col: usize,
    pub end_line: usize,
    pub end_col: usize,
    pub rectangular: bool,
}

impl Selection {
    pub fn ordered(&self) -> ((usize, usize), (usize, usize)) {
        let a = (self.start_line, self.start_col);
        let b = (self.end_line, self.end_col);
        if a <= b { (a, b) } else { (b, a) }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchSpan {
    pub start_line: usize,
    pub start_col: usize,
    pub end_line: usize,
    pub end_col: usize,
}

#[derive(Debug, Clone)]
pub struct Grid {
    pub cols: usize,
    pub rows: usize,
    pub max_scrollback: usize,
    scrollback: VecDeque<Row>,
    primary: Vec<Row>,
    alt: Vec<Row>,
    pub using_alt: bool,
    pub cx: usize,
    pub cy: usize,
    pub pending_wrap: bool,
    pub fg: Color,
    pub bg: Color,
    pub flags: u16,
    pub current_link: u32,
    pub links: HashMap<u32, String>,
    next_link_id: u32,
    pub scroll_top: usize,
    pub scroll_bottom: usize,
    tabs: Vec<bool>,
    pub modes: Modes,
    pub cursor_shape: CursorShape,
    saved_primary: Option<CursorState>,
    saved_alt: Option<CursorState>,
    pub g0_ld: bool,
    pub g1_ld: bool,
    pub shift_out: bool,
    pub title: String,
    pub cwd: String,
    last_printed: Option<char>,
    join_next: bool,
    pub bell_count: u64,
    pub last_bell: Option<Instant>,
    pub events: Vec<GridEvent>,
    pub generation: u64,
    /// Start of the current synchronized-output (DEC 2026) batch, if enabled.
    sync_since: Option<Instant>,
    /// Last OSC 133 `D` exit status observed in the primary buffer.
    pub last_command_exit: Option<i32>,
}

/// How long CSI ? 2026 h may postpone a repaint before the engine forces one.
pub const SYNC_OUTPUT_TIMEOUT: Duration = Duration::from_millis(150);
/// Upper bound on retained OSC 8 link entries before unused ids are collected.
const MAX_LINK_ENTRIES: usize = 2048;

fn is_ascii_ld_char(c: char) -> char {
    match c {
        '`' => '◆',
        'a' => '▒',
        'b' => ' ',
        'f' => '°',
        'g' => '±',
        'h' => '␤',
        'j' => '┘',
        'k' => '┐',
        'l' => '┌',
        'm' => '└',
        'n' => '┼',
        'o' => '⎺',
        'p' => '⎻',
        'q' => '─',
        'r' => '⎼',
        's' => '⎽',
        't' => '├',
        'u' => '┴',
        'v' => '┤',
        'w' => '┬',
        'x' => '│',
        'y' => '≤',
        'z' => '≥',
        '{' => 'π',
        '|' => '≠',
        '}' => '£',
        '~' => '·',
        _ => c,
    }
}

/// Standard xterm 256-color palette RGB for index 16..=255.
pub fn xterm_256_rgb(n: u8) -> (u8, u8, u8) {
    let n = n as usize;
    match n {
        16..=231 => {
            let idx = n - 16;
            let r = idx / 36;
            let g = (idx % 36) / 6;
            let b = idx % 6;
            let level = |v: usize| -> u8 { if v == 0 { 0 } else { (55 + v * 40) as u8 } };
            (level(r), level(g), level(b))
        }
        232..=255 => {
            let v = (8 + (n - 232) * 10) as u8;
            (v, v, v)
        }
        _ => (0, 0, 0),
    }
}

fn merge_prompt_marks(
    a: Option<Box<PromptMark>>,
    b: Option<Box<PromptMark>>,
) -> Option<Box<PromptMark>> {
    match (a, b) {
        (None, None) => None,
        (Some(x), None) => Some(x),
        (None, Some(y)) => Some(y),
        (Some(mut x), Some(y)) => {
            x.flags |= y.flags;
            if y.exit_code.is_some() {
                x.exit_code = y.exit_code;
            }
            if y.aid.is_some() {
                x.aid = y.aid;
            }
            Some(x)
        }
    }
}

impl Grid {
    pub fn new(cols: usize, rows: usize, max_scrollback: usize) -> Self {
        let cols = cols.max(2);
        let rows = rows.max(1);
        Self {
            cols,
            rows,
            max_scrollback: max_scrollback.max(100),
            scrollback: VecDeque::new(),
            primary: vec![Row::new_blank(cols, Color::Default); rows],
            alt: vec![Row::new_blank(cols, Color::Default); rows],
            using_alt: false,
            cx: 0,
            cy: 0,
            pending_wrap: false,
            fg: Color::Default,
            bg: Color::Default,
            flags: 0,
            current_link: 0,
            links: HashMap::new(),
            next_link_id: 1,
            scroll_top: 0,
            scroll_bottom: rows - 1,
            tabs: default_tabs(cols),
            modes: Modes::default(),
            cursor_shape: CursorShape::Block,
            saved_primary: None,
            saved_alt: None,
            g0_ld: false,
            g1_ld: false,
            shift_out: false,
            title: String::new(),
            cwd: String::new(),
            last_printed: None,
            join_next: false,
            bell_count: 0,
            last_bell: None,
            events: Vec::new(),
            generation: 1,
            sync_since: None,
            last_command_exit: None,
        }
    }

    pub fn touch(&mut self) {
        self.generation = self.generation.wrapping_add(1);
    }

    pub fn set_scrollback_limit(&mut self, limit: usize) {
        self.max_scrollback = limit.max(100);
        while self.scrollback.len() > self.max_scrollback {
            self.scrollback.pop_front();
        }
        self.touch();
    }

    pub fn scrollback_len(&self) -> usize {
        self.scrollback.len()
    }

    pub fn total_lines(&self) -> usize {
        self.scrollback.len() + self.rows
    }

    pub fn active_rows(&self) -> &[Row] {
        if self.using_alt {
            &self.alt[..]
        } else {
            &self.primary[..]
        }
    }

    fn active_rows_mut(&mut self) -> &mut Vec<Row> {
        if self.using_alt {
            &mut self.alt
        } else {
            &mut self.primary
        }
    }

    pub fn row_at_abs(&self, abs: usize) -> Option<&Row> {
        let sb = self.scrollback.len();
        if abs < sb {
            self.scrollback.get(abs)
        } else {
            self.active_rows().get(abs - sb)
        }
    }

    pub fn cursor_abs(&self) -> (usize, usize) {
        (self.scrollback.len() + self.cy, self.cx)
    }

    fn blank(&self) -> Cell {
        Cell::blank(self.bg)
    }

    fn active_ld(&self) -> bool {
        if self.shift_out {
            self.g1_ld
        } else {
            self.g0_ld
        }
    }

    pub fn put_char(&mut self, c: char) {
        if self.active_ld() && c.is_ascii() && ('`'..='~').contains(&c) {
            self.put_cluster(is_ascii_ld_char(c).to_string(), 1);
            self.last_printed = Some(c);
            self.touch();
            return;
        }
        if c == '\u{200D}' || (c != '\u{FE0F}' && self.join_next) {
            self.append_combining(c);
            if c == '\u{200D}' || self.join_next {
                self.join_next = true;
            }
            self.touch();
            return;
        }
        let w = UnicodeWidthChar::width(c).unwrap_or(0);
        if w == 0 {
            self.append_combining(c);
            self.touch();
            return;
        }
        self.put_cluster(c.to_string(), w);
        self.last_printed = Some(c);
        self.join_next = false;
        self.touch();
    }

    fn append_combining(&mut self, c: char) {
        let col = if self.cx > 0 { self.cx - 1 } else { 0 };
        let target_col = if self.pending_wrap {
            // Cursor logically after last column -> last cell is cols-1 (or cols-2 if wide).
            let last = self.cols - 1;
            if self.active_rows()[self.cy].cells[last].width == 0 && last > 0 {
                last - 1
            } else {
                last
            }
        } else if col > 0 && self.active_rows()[self.cy].cells[col].width == 0 {
            col - 1
        } else {
            col
        };
        let target_col = target_col.min(self.cols - 1);
        let mut s = self.active_rows()[self.cy].cells[target_col].ch.clone();
        if s.is_empty() {
            s.push(' ');
        }
        s.push(c);
        let cy = self.cy;
        self.active_rows_mut()[cy].cells[target_col].ch = s;
    }

    /// Fast ASCII byte printing reusing existing cell String buffers (high-throughput path).
    pub fn put_ascii_byte(&mut self, b: u8, ld: bool) {
        debug_assert!(b.is_ascii());
        let ch = if ld && (b'`'..=b'~').contains(&b) {
            is_ascii_ld_char(b as char)
        } else {
            b as char
        };
        if ld && ch != (b as char) {
            self.put_cluster(ch.to_string(), 1);
            self.last_printed = Some(ch);
            self.touch();
            return;
        }
        let width = 1usize;
        let cy = self.cy;
        let cols = self.cols;
        let autowrap = self.modes.autowrap;
        if self.pending_wrap {
            if autowrap {
                self.active_rows_mut()[cy].wrapped = true;
                self.linefeed_no_wrap_mark();
                self.cx = 0;
                self.pending_wrap = false;
            } else {
                self.pending_wrap = false;
            }
        }
        if self.modes.insert_mode {
            self.insert_cells_at_cy(1);
        }
        let fg = self.fg;
        let bg = self.bg;
        let flags = self.flags;
        let link = self.current_link;
        let cx = self.cx.min(cols - 1);
        let cy = self.cy;
        let row = &mut self.active_rows_mut()[cy];
        Self::clear_wide_at_in(row, cx, bg);
        let cell = &mut row.cells[cx];
        cell.ch.clear();
        cell.ch.push(ch);
        cell.width = 1;
        cell.fg = fg;
        cell.bg = bg;
        cell.flags = flags;
        cell.link = link;
        self.last_printed = Some(ch);
        let _ = width;
        if self.cx + 1 >= cols {
            if self.modes.autowrap {
                self.cx = self.cols - 1;
                self.pending_wrap = true;
            } else {
                self.cx = self.cols - 1;
            }
        } else {
            self.cx += 1;
        }
    }

    fn put_cluster(&mut self, text: String, mut width: usize) {
        if self.cols < 2 && width > 1 {
            width = 1;
        }
        // Deferred wrap: previous char filled last column.
        let cy = self.cy;
        let cols = self.cols;
        let autowrap = self.modes.autowrap;
        if self.pending_wrap {
            if autowrap {
                self.active_rows_mut()[cy].wrapped = true;
                self.linefeed_no_wrap_mark();
                self.cx = 0;
                self.pending_wrap = false;
            } else {
                self.pending_wrap = false;
            }
        }
        // Wide char needs 2 cells at current column.
        if width == 2 && self.cx + 1 >= cols {
            if autowrap {
                self.active_rows_mut()[cy].wrapped = true;
                self.linefeed_no_wrap_mark();
                self.cx = 0;
            } else {
                width = 1;
            }
        }

        if self.modes.insert_mode {
            self.insert_cells_at_cy(width);
        }

        let fg = self.fg;
        let bg = self.bg;
        let flags = self.flags;
        let link = self.current_link;
        let cx = self.cx.min(cols - 1);
        let cy = self.cy;
        let row = &mut self.active_rows_mut()[cy];
        Self::clear_wide_at_in(row, cx, bg);
        if width == 2 && cx + 1 < cols {
            Self::clear_wide_at_in(row, cx + 1, bg);
        }
        row.cells[cx].ch.clear();
        row.cells[cx].ch.push_str(&text);
        row.cells[cx].width = width as u8;
        row.cells[cx].fg = fg;
        row.cells[cx].bg = bg;
        row.cells[cx].flags = flags;
        row.cells[cx].link = link;
        if width == 2 && cx + 1 < cols {
            row.cells[cx + 1] = Cell::continuation(bg, fg, flags);
        }

        self.cx += width;
        if self.cx >= cols {
            if autowrap {
                self.cx = cols - 1;
                self.pending_wrap = true;
            } else {
                self.cx = cols - 1;
                self.pending_wrap = false;
            }
        }
    }

    fn clear_wide_at_in(row: &mut Row, col: usize, bg: Color) {
        if col >= row.cells.len() {
            return;
        }
        let w = row.cells[col].width;
        if w == 0 {
            if col > 0 && row.cells[col - 1].width == 2 {
                row.cells[col - 1] = Cell::blank(bg);
            }
            row.cells[col] = Cell::blank(bg);
        } else if w == 2 {
            row.cells[col] = Cell::blank(bg);
            if col + 1 < row.cells.len() && row.cells[col + 1].width == 0 {
                row.cells[col + 1] = Cell::blank(bg);
            }
        }
    }

    fn insert_cells_at_cy(&mut self, n: usize) {
        let cols = self.cols;
        let cy = self.cy;
        let bg = self.bg;
        let cx = self.cx.min(cols.saturating_sub(1));
        let n = n.min(cols.saturating_sub(cx));
        let row = &mut self.active_rows_mut()[cy];
        for _ in 0..n {
            row.cells.insert(cx, Cell::blank(bg));
            row.cells.pop();
        }
        Self::repair_row_wide_boundaries(row, bg);
    }

    fn repair_row_wide_boundaries(row: &mut Row, bg: Color) {
        let mut i = 0;
        while i < row.cells.len() {
            let w = row.cells[i].width;
            if w == 0 {
                if i == 0 || row.cells[i - 1].width != 2 {
                    row.cells[i] = Cell::blank(bg);
                }
                i += 1;
            } else if w == 2 {
                if i + 1 >= row.cells.len() || row.cells[i + 1].width != 0 {
                    row.cells[i] = Cell::blank(bg);
                    i += 1;
                } else {
                    i += 2;
                }
            } else {
                i += 1;
            }
        }
    }

    pub fn execute(&mut self, byte: u8) {
        self.join_next = false;
        match byte {
            0x07 => {
                self.bell_count += 1;
                self.last_bell = Some(Instant::now());
                self.events.push(GridEvent::Bell);
                self.touch();
            }
            0x08 => {
                self.cx = self.cx.saturating_sub(1);
                // Never leave cursor on continuation cell.
                if self.active_rows()[self.cy].cells[self.cx].width == 0 && self.cx > 0 {
                    self.cx -= 1;
                }
                self.pending_wrap = false;
                self.touch();
            }
            0x09 => self.tab_forward(1),
            0x0A..=0x0C => {
                if self.modes.lnm {
                    self.cx = 0;
                }
                self.linefeed_no_wrap_mark();
                self.touch();
            }
            0x0D => {
                self.cx = 0;
                self.pending_wrap = false;
                self.touch();
            }
            0x0E => {
                self.shift_out = true;
            }
            0x0F => {
                self.shift_out = false;
            }
            _ => {}
        }
    }

    pub fn tab_forward(&mut self, count: usize) {
        let mut remaining = count.max(1);
        while remaining > 0 {
            let mut next = self.cx + 1;
            while next < self.cols && !self.tabs.get(next).copied().unwrap_or(false) {
                next += 1;
            }
            if next >= self.cols {
                self.cx = self.cols - 1;
                return;
            }
            self.cx = next;
            remaining -= 1;
        }
        self.pending_wrap = false;
        self.touch();
    }

    pub fn tab_backward(&mut self, count: usize) {
        let mut remaining = count.max(1);
        while remaining > 0 {
            if self.cx == 0 {
                return;
            }
            let mut prev = self.cx - 1;
            while prev > 0 && !self.tabs.get(prev).copied().unwrap_or(false) {
                prev -= 1;
            }
            self.cx = prev;
            remaining -= 1;
        }
        self.pending_wrap = false;
        self.touch();
    }

    pub fn set_tab_stop(&mut self) {
        if self.cx < self.tabs.len() {
            self.tabs[self.cx] = true;
        }
    }

    pub fn clear_tab(&mut self, mode: u16) {
        if mode == 0 {
            if self.cx < self.tabs.len() {
                self.tabs[self.cx] = false;
            }
        } else if mode == 3 {
            self.tabs.iter_mut().for_each(|t| *t = false);
        }
    }

    fn linefeed_no_wrap_mark(&mut self) {
        self.pending_wrap = false;
        if self.cy == self.scroll_bottom {
            self.scroll_up_region(1);
        } else if self.cy + 1 < self.rows {
            self.cy += 1;
        }
    }

    pub fn index(&mut self) {
        if self.cy == self.scroll_bottom {
            self.scroll_up_region(1);
        } else if self.cy + 1 < self.rows {
            self.cy += 1;
        }
        self.pending_wrap = false;
        self.touch();
    }

    pub fn linefeed_or_index_for_test(&mut self) {
        self.index();
    }

    pub fn repeat_last(&mut self, n: usize) {
        if let Some(ch) = self.last_printed {
            for _ in 0..n.clamp(1, 10000) {
                if ch.is_ascii() {
                    self.put_ascii_byte(ch as u8, self.active_ld());
                } else {
                    self.put_char(ch);
                }
            }
        }
    }

    pub fn next_line(&mut self) {
        self.cx = 0;
        self.index();
    }

    pub fn reverse_index(&mut self) {
        if self.cy == self.scroll_top {
            self.scroll_down_region(1);
        } else {
            self.cy = self.cy.saturating_sub(1);
        }
        self.pending_wrap = false;
        self.touch();
    }

    pub fn scroll_up_region(&mut self, n: usize) {
        let top = self.scroll_top.min(self.rows - 1);
        let bottom = self.scroll_bottom.min(self.rows - 1).max(top);
        let height = bottom - top + 1;
        let n = n.min(height).max(1);
        let cols = self.cols;
        let bg = self.bg;
        let blanks: Vec<Row> = (0..n).map(|_| Row::new_blank(cols, bg)).collect();
        let insert_at = bottom + 1 - n;
        let mut removed: Vec<Row> = Vec::new();
        {
            let rows = self.active_rows_mut();
            removed.extend(rows.splice(top..top + n, std::iter::empty()));
            rows.splice(insert_at..insert_at, blanks);
        }
        if !self.using_alt && top == 0 {
            for r in removed.drain(..) {
                self.push_scrollback(r);
            }
        }
        self.touch();
    }

    pub fn scroll_down_region(&mut self, n: usize) {
        let top = self.scroll_top.min(self.rows - 1);
        let bottom = self.scroll_bottom.min(self.rows - 1).max(top);
        let height = bottom - top + 1;
        let n = n.min(height).max(1);
        let cols = self.cols;
        let bg = self.bg;
        let rows = self.active_rows_mut();
        rows.drain((bottom + 1 - n)..=bottom);
        for _ in 0..n {
            rows.insert(top, Row::new_blank(cols, bg));
        }
        self.touch();
    }

    fn push_scrollback(&mut self, row: Row) {
        if self.max_scrollback == 0 {
            return;
        }
        self.scrollback.push_back(row);
        while self.scrollback.len() > self.max_scrollback {
            self.scrollback.pop_front();
        }
    }

    pub fn set_scroll_region(&mut self, top1: usize, bottom1: usize) {
        let top = if top1 == 0 { 0 } else { top1 - 1 }.min(self.rows - 1);
        let bottom = if bottom1 == 0 {
            self.rows - 1
        } else {
            (bottom1 - 1).min(self.rows - 1)
        };
        if bottom > top {
            self.scroll_top = top;
            self.scroll_bottom = bottom;
            self.cy = if self.modes.origin_mode {
                self.scroll_top
            } else {
                0
            };
            self.cx = 0;
            self.pending_wrap = false;
            self.touch();
        }
    }

    pub fn cursor_position(&mut self, row1: usize, col1: usize) {
        let top = if self.modes.origin_mode {
            self.scroll_top
        } else {
            0
        };
        let bottom = if self.modes.origin_mode {
            self.scroll_bottom
        } else {
            self.rows - 1
        };
        let r = row1.max(1) - 1;
        let c = col1.max(1) - 1;
        self.cy = (top + r).min(bottom);
        self.cx = c.min(self.cols - 1);
        self.pending_wrap = false;
        self.touch();
    }

    pub fn cursor_up(&mut self, n: usize) {
        let n = n.max(1);
        let limit = if self.cy >= self.scroll_top {
            self.scroll_top
        } else {
            0
        };
        self.cy = self.cy.saturating_sub(n).max(limit);
        self.pending_wrap = false;
        self.touch();
    }

    pub fn cursor_down(&mut self, n: usize) {
        let n = n.max(1);
        let limit = if self.cy <= self.scroll_bottom {
            self.scroll_bottom
        } else {
            self.rows - 1
        };
        self.cy = (self.cy + n).min(limit);
        self.pending_wrap = false;
        self.touch();
    }

    pub fn cursor_forward(&mut self, n: usize) {
        self.cx = (self.cx + n.max(1)).min(self.cols - 1);
        self.pending_wrap = false;
        self.touch();
    }

    pub fn cursor_back(&mut self, n: usize) {
        self.cx = self.cx.saturating_sub(n.max(1));
        self.pending_wrap = false;
        self.touch();
    }

    pub fn cursor_col(&mut self, col1: usize) {
        self.cx = col1.max(1).saturating_sub(1).min(self.cols - 1);
        self.pending_wrap = false;
        self.touch();
    }

    pub fn cursor_row(&mut self, row1: usize) {
        let top = if self.modes.origin_mode {
            self.scroll_top
        } else {
            0
        };
        let bottom = if self.modes.origin_mode {
            self.scroll_bottom
        } else {
            self.rows - 1
        };
        self.cy = (top + row1.max(1).saturating_sub(1)).min(bottom);
        self.pending_wrap = false;
        self.touch();
    }

    pub fn erase_display(&mut self, mode: u16) {
        let cols = self.cols;
        let rows = self.rows;
        let cy = self.cy;
        let cx = self.cx;
        let blank = self.blank();
        let bg = self.bg;
        let target = self.active_rows_mut();
        match mode {
            0 => {
                for cell in target[cy]
                    .cells
                    .iter_mut()
                    .skip(cx)
                    .take(cols.saturating_sub(cx))
                {
                    *cell = blank.clone();
                }
                Self::repair_row_wide(target);
                for row in target.iter_mut().take(rows).skip(cy + 1) {
                    *row = Row::new_blank(cols, bg);
                    row.wrapped = false;
                }
            }
            1 => {
                for row in target.iter_mut().take(cy) {
                    *row = Row::new_blank(cols, bg);
                    row.wrapped = false;
                }
                for cell in target[cy].cells.iter_mut().take(cx.min(cols - 1) + 1) {
                    *cell = blank.clone();
                }
                Self::repair_row_wide(target);
            }
            2 => {
                for r in target.iter_mut() {
                    *r = Row::new_blank(cols, bg);
                }
            }
            3 => {
                // Handled after dropping `target` borrow below.
            }
            _ => {}
        }
        if mode == 3 {
            self.scrollback.clear();
        }
        self.touch();
    }

    fn repair_row_wide(target: &mut [Row]) {
        for r in target.iter_mut() {
            Self::repair_row_wide_boundary(r, Color::Default);
        }
    }

    fn repair_row_wide_boundary(row: &mut Row, fallback_bg: Color) {
        let bg = if row.cells.first().map(|c| c.bg).unwrap_or(Color::Default) == Color::Default {
            fallback_bg
        } else {
            row.cells[0].bg
        };
        Self::repair_row_wide_boundaries(row, bg);
    }

    pub fn erase_line(&mut self, mode: u16) {
        let cy = self.cy;
        let bg = self.bg;
        let cols = self.cols;
        let cx = self.cx.min(cols - 1);
        let blank = self.blank();
        let row = &mut self.active_rows_mut()[cy];
        match mode {
            0 => {
                for cell in row.cells.iter_mut().skip(cx).take(cols - cx) {
                    *cell = blank.clone();
                }
            }
            1 => {
                for cell in row.cells.iter_mut().take(cx + 1) {
                    *cell = blank.clone();
                }
            }
            2 => {
                row.cells.iter_mut().for_each(|c| *c = blank.clone());
            }
            _ => {}
        }
        Self::repair_row_wide_boundaries(row, bg);
        self.touch();
    }

    pub fn erase_chars(&mut self, n: usize) {
        let blank = self.blank();
        let cy = self.cy;
        let bg = self.bg;
        let cx = self.cx;
        let cols = self.cols;
        let row = &mut self.active_rows_mut()[cy];
        for cell in row.cells.iter_mut().take((cx + n).min(cols)).skip(cx) {
            *cell = blank.clone();
        }
        Self::repair_row_wide_boundaries(row, bg);
        self.touch();
    }

    pub fn insert_chars(&mut self, n: usize) {
        let cy = self.cy;
        let bg = self.bg;
        let cols = self.cols;
        let cx = self.cx;
        let n = n.min(cols.saturating_sub(cx)).max(1);
        let blank = self.blank();
        let row = &mut self.active_rows_mut()[cy];
        for _ in 0..n {
            row.cells.insert(cx, blank.clone());
            row.cells.pop();
        }
        Self::repair_row_wide_boundaries(row, bg);
        self.touch();
    }

    pub fn delete_chars(&mut self, n: usize) {
        let cy = self.cy;
        let bg = self.bg;
        let cols = self.cols;
        let cx = self.cx;
        let n = n.min(cols.saturating_sub(cx)).max(1);
        let blank = self.blank();
        let row = &mut self.active_rows_mut()[cy];
        row.cells.drain(cx..(cx + n).min(cols));
        for _ in 0..n {
            row.cells.push(blank.clone());
        }
        Self::repair_row_wide_boundaries(row, bg);
        self.touch();
    }

    pub fn insert_lines(&mut self, n: usize) {
        if self.cy < self.scroll_top || self.cy > self.scroll_bottom {
            return;
        }
        let bottom = self.scroll_bottom;
        let cy = self.cy;
        let n = n.max(1).min(bottom - cy + 1);
        let cols = self.cols;
        let bg = self.bg;
        for _ in 0..n {
            self.active_rows_mut().remove(bottom);
            self.active_rows_mut().insert(cy, Row::new_blank(cols, bg));
        }
        self.pending_wrap = false;
        self.touch();
    }

    pub fn delete_lines(&mut self, n: usize) {
        if self.cy < self.scroll_top || self.cy > self.scroll_bottom {
            return;
        }
        let bottom = self.scroll_bottom;
        let cy = self.cy;
        let n = n.max(1).min(bottom - cy + 1);
        let cols = self.cols;
        let bg = self.bg;
        for _ in 0..n {
            self.active_rows_mut().remove(cy);
            self.active_rows_mut()
                .insert(bottom, Row::new_blank(cols, bg));
        }
        self.pending_wrap = false;
        self.touch();
    }

    pub fn sgr(&mut self, groups: &[Vec<u32>]) {
        if groups.is_empty() {
            self.fg = Color::Default;
            self.bg = Color::Default;
            self.flags = 0;
            self.touch();
            return;
        }
        let flat: Vec<Vec<u32>> = groups
            .iter()
            .map(|g| if g.is_empty() { vec![0] } else { g.clone() })
            .collect();
        let mut i = 0;
        while i < flat.len() {
            let g = &flat[i];
            let code = g.first().copied().unwrap_or(0);
            match code {
                0 => {
                    self.fg = Color::Default;
                    self.bg = Color::Default;
                    self.flags = 0;
                }
                1 => self.flags |= FLAG_BOLD,
                2 => self.flags |= FLAG_FAINT,
                3 => self.flags |= FLAG_ITALIC,
                4 => {
                    self.flags &= !FLAG_UNDERLINE_2;
                    self.flags |= FLAG_UNDERLINE;
                }
                5 => self.flags |= FLAG_BLINK,
                7 => self.flags |= FLAG_REVERSE,
                8 => self.flags |= FLAG_INVISIBLE,
                9 => self.flags |= FLAG_STRIKE,
                21 => {
                    self.flags &= !FLAG_UNDERLINE;
                    self.flags |= FLAG_UNDERLINE_2;
                }
                22 => self.flags &= !(FLAG_BOLD | FLAG_FAINT),
                23 => self.flags &= !FLAG_ITALIC,
                24 => self.flags &= !(FLAG_UNDERLINE | FLAG_UNDERLINE_2),
                25 => self.flags &= !FLAG_BLINK,
                27 => self.flags &= !FLAG_REVERSE,
                28 => self.flags &= !FLAG_INVISIBLE,
                29 => self.flags &= !FLAG_STRIKE,
                30..=37 => self.fg = Color::Ansi((code - 30) as u8),
                38 => {
                    if let Some((color, consumed)) = parse_extended_color(&flat, i) {
                        self.fg = color;
                        i += consumed;
                    }
                }
                39 => self.fg = Color::Default,
                40..=47 => self.bg = Color::Ansi((code - 40) as u8),
                48 => {
                    if let Some((color, consumed)) = parse_extended_color(&flat, i) {
                        self.bg = color;
                        i += consumed;
                    }
                }
                49 => self.bg = Color::Default,
                90..=97 => self.fg = Color::Ansi((code - 90 + 8) as u8),
                100..=107 => self.bg = Color::Ansi((code - 100 + 8) as u8),
                _ => {}
            }
            i += 1;
        }
        self.touch();
    }

    pub fn set_link(&mut self, url: &str) {
        if url.is_empty() {
            self.current_link = 0;
            return;
        }
        // Reuse an id for the same URL so repeated OSC 8 sequences do not grow the table.
        if let Some((&id, _)) = self.links.iter().find(|(_, u)| u.as_str() == url) {
            self.current_link = id;
            return;
        }
        if self.links.len() >= MAX_LINK_ENTRIES {
            self.gc_links();
        }
        let id = self.next_link_id;
        self.next_link_id = self.next_link_id.wrapping_add(1).max(1);
        self.links.insert(id, url.to_string());
        self.current_link = id;
    }

    fn gc_links(&mut self) {
        let mut used: HashSet<u32> = HashSet::new();
        if self.current_link != 0 {
            used.insert(self.current_link);
        }
        for row in self
            .scrollback
            .iter()
            .chain(self.primary.iter())
            .chain(self.alt.iter())
        {
            for cell in &row.cells {
                if cell.link != 0 {
                    used.insert(cell.link);
                }
            }
        }
        self.links.retain(|id, _| used.contains(id));
        if self.links.len() >= MAX_LINK_ENTRIES {
            // Pathological stream of live distinct links: drop the table rather than grow forever.
            self.links.clear();
            self.current_link = 0;
        }
    }

    /// The OSC 8 URI active on a primary/active-buffer cell, if any.
    pub fn link_at(&self, abs_line: usize, col: usize) -> Option<&str> {
        let row = self.row_at_abs(abs_line)?;
        let cell = row.cells.get(col)?;
        let mut link = cell.link;
        if link == 0 && cell.width == 0 && col > 0 {
            link = row.cells[col - 1].link;
        }
        if link == 0 {
            return None;
        }
        self.links.get(&link).map(String::as_str)
    }

    /// Applies an OSC 133 prompt mark to the cursor row of the primary buffer.
    /// Alt-screen output never pollutes primary prompt metadata.
    pub fn mark_prompt(&mut self, flag: u8, exit_code: Option<i32>, aid: Option<String>) {
        if self.using_alt {
            return;
        }
        let cy = self.cy.min(self.primary.len().saturating_sub(1));
        let mark = self.primary[cy]
            .prompt
            .get_or_insert_with(|| Box::new(PromptMark::default()));
        mark.flags |= flag;
        if let Some(aid) = aid
            && !aid.is_empty()
        {
            mark.aid = Some(aid.chars().take(128).collect());
        }
        if flag & PROMPT_COMMAND_END != 0 {
            let code = exit_code.unwrap_or(0);
            mark.exit_code = Some(code);
            self.last_command_exit = Some(code);
        }
        self.touch();
    }

    /// Absolute primary-buffer lines that start a shell prompt (OSC 133 A, else B).
    pub fn prompt_lines(&self) -> Vec<usize> {
        let mut starts = Vec::new();
        let mut inputs = Vec::new();
        for (i, row) in self
            .scrollback
            .iter()
            .chain(self.primary.iter())
            .enumerate()
        {
            if row.prompt_flag(PROMPT_START) {
                starts.push(i);
            } else if row.prompt_flag(PROMPT_INPUT_START) {
                inputs.push(i);
            }
        }
        if starts.is_empty() { inputs } else { starts }
    }

    /// Whether synchronized output (DEC 2026) is still holding paints at `now`.
    pub fn sync_output_held(&self, now: Instant) -> bool {
        self.modes.synchronized_output
            && self
                .sync_since
                .is_some_and(|t| now.saturating_duration_since(t) < SYNC_OUTPUT_TIMEOUT)
    }

    /// Whether a synchronized-output batch has exceeded its timeout.
    pub fn sync_output_expired(&self, now: Instant) -> bool {
        self.modes.synchronized_output
            && self
                .sync_since
                .is_some_and(|t| now.saturating_duration_since(t) >= SYNC_OUTPUT_TIMEOUT)
    }

    /// Ends a synchronized-output batch (release or timeout) and marks the frame dirty.
    pub fn finish_synchronized_output(&mut self) {
        if self.modes.synchronized_output || self.sync_since.is_some() {
            self.modes.synchronized_output = false;
            self.sync_since = None;
            self.touch();
        }
    }

    pub fn set_mode(&mut self, private: bool, mode: u16, on: bool) {
        if private {
            match mode {
                1 => self.modes.application_cursor = on,
                2 => self.modes.application_keypad = on,
                3 => {
                    // DECCOLM: switch between 132 and 80 columns (standard xterm resets margins & screen).
                    if self.cols == 132 && !on || self.cols == 80 && on {
                        let target = if on { 132 } else { 80 };
                        self.resize(target, self.rows);
                        self.erase_display(2);
                    }
                }
                5 => self.modes.reverse_video = on,
                6 => {
                    self.modes.origin_mode = on;
                    self.cy = if on { self.scroll_top } else { 0 };
                    self.cx = 0;
                    self.pending_wrap = false;
                }
                7 => {
                    self.modes.autowrap = on;
                    if !on {
                        self.pending_wrap = false;
                    }
                }
                9 => {
                    self.modes.mouse_click = on;
                    self.modes.mouse_button_motion = false;
                    self.modes.mouse_any_motion = false;
                }
                12 => self.modes.cursor_blink = on,
                25 => self.modes.cursor_visible = on,
                47 => {
                    if on {
                        self.enter_alt(false);
                    } else {
                        self.leave_alt(false);
                    }
                }
                1000 => {
                    self.modes.mouse_click = on;
                    if !on {
                        self.modes.mouse_button_motion = false;
                        self.modes.mouse_any_motion = false;
                    }
                }
                1002 => self.modes.mouse_button_motion = on,
                1003 => self.modes.mouse_any_motion = on,
                1004 => self.modes.focus_reporting = on,
                1006 => self.modes.mouse_sgr = on,
                2026 => {
                    self.modes.synchronized_output = on;
                    if on {
                        if self.sync_since.is_none() {
                            self.sync_since = Some(Instant::now());
                        }
                    } else {
                        self.sync_since = None;
                    }
                }
                1047 => {
                    if on {
                        self.enter_alt(true);
                    } else {
                        self.leave_alt(false);
                    }
                }
                1048 => {
                    if on {
                        self.save_cursor();
                    } else {
                        self.restore_cursor();
                    }
                }
                1049 => {
                    if on {
                        self.enter_alt(true);
                    } else {
                        self.leave_alt(true);
                    }
                }
                2004 => self.modes.bracketed_paste = on,
                _ => {}
            }
        } else {
            match mode {
                4 => self.modes.insert_mode = on,
                20 => self.modes.lnm = on,
                _ => {}
            }
        }
        self.touch();
    }

    pub fn mouse_reporting_enabled(&self) -> bool {
        self.modes.mouse_click || self.modes.mouse_button_motion || self.modes.mouse_any_motion
    }

    fn enter_alt(&mut self, clear_and_save: bool) {
        if clear_and_save {
            if !self.using_alt {
                self.saved_alt = Some(self.snapshot_cursor());
            }
            self.using_alt = true;
            self.alt = vec![Row::new_blank(self.cols, Color::Default); self.rows];
            self.cx = 0;
            self.cy = 0;
            self.pending_wrap = false;
            self.scroll_top = 0;
            self.scroll_bottom = self.rows - 1;
        } else if !self.using_alt {
            self.using_alt = true;
            self.cx = self.cx.min(self.cols - 1);
            self.cy = self.cy.min(self.rows - 1);
        }
        self.touch();
    }

    fn leave_alt(&mut self, restore_cursor: bool) {
        if !self.using_alt {
            return;
        }
        self.using_alt = false;
        self.cx = self.cx.min(self.cols - 1);
        self.cy = self.cy.min(self.rows - 1);
        self.scroll_top = 0;
        self.scroll_bottom = self.rows - 1;
        // A TUI leaving the alternate screen must not leave a pending synchronized-output batch behind.
        if self.modes.synchronized_output || self.sync_since.is_some() {
            self.modes.synchronized_output = false;
            self.sync_since = None;
        }
        if restore_cursor
            && self.saved_alt.is_some()
            && let Some(saved) = self.saved_alt.take()
        {
            self.apply_cursor_state(&saved);
        }
        self.touch();
    }

    fn snapshot_cursor(&self) -> CursorState {
        CursorState {
            x: self.cx,
            y: self.cy,
            pending_wrap: self.pending_wrap,
            fg: self.fg,
            bg: self.bg,
            flags: self.flags,
            link: self.current_link,
            origin_mode: self.modes.origin_mode,
            autowrap: self.modes.autowrap,
            cursor_shape: self.cursor_shape,
            cursor_visible: self.modes.cursor_visible,
            cursor_blink: self.modes.cursor_blink,
            g0_ld: self.g0_ld,
            g1_ld: self.g1_ld,
            shift_out: self.shift_out,
        }
    }

    fn apply_cursor_state(&mut self, s: &CursorState) {
        self.cx = s.x.min(self.cols - 1);
        self.cy = s.y.min(self.rows - 1);
        self.pending_wrap = s.pending_wrap && self.modes.autowrap;
        self.fg = s.fg;
        self.bg = s.bg;
        self.flags = s.flags;
        self.current_link = s.link;
        self.modes.origin_mode = s.origin_mode;
        self.modes.autowrap = s.autowrap;
        self.cursor_shape = s.cursor_shape;
        self.modes.cursor_visible = s.cursor_visible;
        self.modes.cursor_blink = s.cursor_blink;
        self.g0_ld = s.g0_ld;
        self.g1_ld = s.g1_ld;
        self.shift_out = s.shift_out;
    }

    pub fn save_cursor(&mut self) {
        let snap = self.snapshot_cursor();
        if self.using_alt {
            self.saved_alt = Some(snap);
        } else {
            self.saved_primary = Some(snap);
        }
    }

    pub fn restore_cursor(&mut self) {
        let snap = if self.using_alt {
            self.saved_alt.clone()
        } else {
            self.saved_primary.clone()
        };
        if let Some(s) = snap {
            self.apply_cursor_state(&s);
        }
        self.touch();
    }

    pub fn set_cursor_shape(&mut self, p: u16) {
        match p {
            0 | 1 => {
                self.cursor_shape = CursorShape::Block;
                self.modes.cursor_blink = true;
            }
            2 => {
                self.cursor_shape = CursorShape::Block;
                self.modes.cursor_blink = false;
            }
            3 => {
                self.cursor_shape = CursorShape::Underline;
                self.modes.cursor_blink = true;
            }
            4 => {
                self.cursor_shape = CursorShape::Underline;
                self.modes.cursor_blink = false;
            }
            5 => {
                self.cursor_shape = CursorShape::Bar;
                self.modes.cursor_blink = true;
            }
            6 => {
                self.cursor_shape = CursorShape::Bar;
                self.modes.cursor_blink = false;
            }
            _ => {}
        }
        self.touch();
    }

    pub fn set_charset(&mut self, slot: u8, ch: u8) {
        let ld = ch == b'0';
        if slot == 0 {
            self.g0_ld = ld;
        } else if slot == 1 {
            self.g1_ld = ld;
        }
    }

    pub fn soft_reset(&mut self) {
        self.fg = Color::Default;
        self.bg = Color::Default;
        self.flags = 0;
        self.current_link = 0;
        self.modes.insert_mode = false;
        self.modes.origin_mode = false;
        self.modes.autowrap = true;
        self.modes.cursor_visible = true;
        self.modes.application_cursor = false;
        self.modes.synchronized_output = false;
        self.sync_since = None;
        self.scroll_top = 0;
        self.scroll_bottom = self.rows - 1;
        self.pending_wrap = false;
        self.g0_ld = false;
        self.g1_ld = false;
        self.shift_out = false;
        self.cursor_shape = CursorShape::Block;
        self.touch();
    }

    pub fn full_reset(&mut self) {
        let cols = self.cols;
        let rows = self.rows;
        let sb = self.max_scrollback;
        *self = Grid::new(cols, rows, sb);
        self.touch();
    }

    pub fn report_cursor_position(&mut self) {
        let r = if self.modes.origin_mode {
            self.cy - self.scroll_top + 1
        } else {
            self.cy + 1
        };
        self.events.push(GridEvent::Reply(
            format!("\x1b[{r};{}R", self.cx + 1).into_bytes(),
        ));
    }

    pub fn set_title(&mut self, title: String, is_icon: bool) {
        if !is_icon {
            self.title = title.clone();
        }
        self.events.push(GridEvent::TitleChanged(title));
        self.touch();
    }

    pub fn set_cwd(&mut self, cwd: String) {
        if !cwd.is_empty() {
            self.cwd = cwd.clone();
            self.events.push(GridEvent::CwdChanged(cwd));
            self.touch();
        }
    }

    /// Resizes screen with soft-wrap reflow on primary buffer (scrollback included) and clean resize on alt buffer.
    pub fn resize(&mut self, new_cols: usize, new_rows: usize) {
        let new_cols = new_cols.max(2);
        let new_rows = new_rows.max(1);
        if new_cols == self.cols && new_rows == self.rows {
            return;
        }

        // Resize tab stops.
        let old_tabs = self.tabs.clone();
        let mut new_tabs = vec![false; new_cols];
        for i in 0..new_cols {
            if i == 0 {
                new_tabs[i] = false;
            } else if i < old_tabs.len() {
                new_tabs[i] = old_tabs[i];
            } else {
                new_tabs[i] = i % 8 == 0;
            }
        }
        self.tabs = new_tabs;

        // Resize primary + scrollback with reflow of soft-wrapped logical lines.
        let old_cols = self.cols;
        let old_primary_len = self.primary.len();
        let mut all_rows: Vec<Row> = std::mem::take(&mut self.scrollback).into_iter().collect();
        all_rows.append(&mut self.primary);
        // Clamp cursor snapshot to old dims.
        let old_cx = self.cx.min(old_cols.saturating_sub(1));
        let old_cy = self.cy.min(old_primary_len.saturating_sub(1));

        // Logical line groups: indices [start_row_idx .. end_row_idx].
        let mut new_all: Vec<Row> =
            Vec::with_capacity(new_rows.max(all_rows.len() / new_cols * old_cols + new_rows));
        let mut cursor_new_pos: Option<(usize, usize)> = None;

        let primary_start_idx = all_rows.len().saturating_sub(old_primary_len);
        let mut r = 0usize;
        while r < all_rows.len() {
            let start = r;
            let mut end = r;
            while end + 1 < all_rows.len() && all_rows[end].wrapped {
                end += 1;
            }
            // Reflow rows start..=end.
            // Build concatenated non-continuation cells plus mapping to (abs_old_row, col).
            let mut cells: Vec<Cell> = Vec::new();
            for row in all_rows.iter().take(end + 1).skip(start) {
                for cell in row.cells.iter() {
                    if cell.width == 0 {
                        continue;
                    }
                    // Trim trailing blank cells of intermediate wrapped rows beyond actual text?
                    // Keep intermediate wrapped rows' full cells except excess trailing spaces is non-standard;
                    // xterm reflows all cells including spaces of wrapped rows.
                    cells.push(cell.clone());
                }
            }

            // Strip trailing unwritten blank cells at the hard end of this logical line so
            // trailing padding does not spawn extra wrapped rows after reflow.
            while let Some(last) = cells.last() {
                if last.width != 2 && (last.ch.is_empty() || last.ch == " ") {
                    cells.pop();
                } else {
                    break;
                }
            }

            // Determine target cursor mapping: count non-cont cells up to (old_cy_global, old_cx).
            let cursor_global_row = primary_start_idx + old_cy;
            let cursor_offset_in_cells: Option<usize> =
                if cursor_global_row >= start && cursor_global_row <= end {
                    let mut count = 0usize;
                    for row in all_rows.iter().take(cursor_global_row).skip(start) {
                        for cell in &row.cells {
                            if cell.width != 0 {
                                count += 1;
                            }
                        }
                    }
                    // Add non-cont cells in cursor row before old_cx:
                    for cell in all_rows[cursor_global_row]
                        .cells
                        .iter()
                        .take(old_cx.min(old_cols))
                    {
                        if cell.width != 0 {
                            count += 1;
                        }
                    }
                    Some(count)
                } else {
                    None
                };

            // Emit rows of width new_cols.
            let first_new_row_of_logical = new_all.len();
            if cells.is_empty() {
                new_all.push(Row::new_blank(new_cols, Color::Default));
            } else {
                let mut pos = 0usize;
                while pos < cells.len() {
                    let row_start_index = new_all.len();
                    let mut row_out = Row::new_blank(new_cols, Color::Default);
                    let mut out_col = 0usize;
                    let mut last_used_end = 0usize;
                    while out_col < new_cols && pos < cells.len() {
                        let w = (cells[pos].width as usize).max(1);
                        if out_col + w > new_cols && out_col > 0 {
                            // Wide char won't fit at end of row -> leave remaining cell blank & wrap before it.
                            break;
                        }
                        let bg = cells[pos].bg;
                        let fg = cells[pos].fg;
                        let flags = cells[pos].flags;
                        row_out.cells[out_col] = cells[pos].clone();
                        if w == 2 && out_col + 1 < new_cols {
                            row_out.cells[out_col + 1] = Cell::continuation(bg, fg, flags);
                        }
                        out_col += w;
                        pos += 1;
                        last_used_end = out_col;
                    }
                    row_out.wrapped = pos < cells.len();
                    let _ = last_used_end;
                    let _ = row_start_index;
                    new_all.push(row_out);
                }
            }
            let produced_rows = new_all.len() - first_new_row_of_logical;
            // Carry OSC 133 row marks across reflow: the logical line's start marker stays on its
            // first produced row and its command-end marker on its last produced row.
            let first_mark = all_rows[start].prompt.clone();
            let last_mark = all_rows[end].prompt.clone();
            if produced_rows > 0 {
                let first_idx = first_new_row_of_logical;
                let last_idx = first_new_row_of_logical + produced_rows - 1;
                if first_idx == last_idx {
                    new_all[first_idx].prompt = merge_prompt_marks(first_mark, last_mark);
                } else {
                    new_all[first_idx].prompt = first_mark;
                    new_all[last_idx].prompt = last_mark;
                }
            }

            if let Some(offset) = cursor_offset_in_cells {
                // Map offset (# of non-cont cells before cursor) to (row_offset, col).
                let mut seen = 0usize;
                let mut found = None;
                'outer: for ro in 0..produced_rows {
                    let row_ref = &new_all[first_new_row_of_logical + ro];
                    for (c, cell) in row_ref.cells.iter().enumerate().take(new_cols) {
                        if cell.width == 0 {
                            continue;
                        }
                        if seen == offset {
                            found = Some((ro, c));
                            break 'outer;
                        }
                        seen += 1;
                    }
                }
                let (ro, col) = found.unwrap_or_else(|| {
                    let last_ro = produced_rows.saturating_sub(1);
                    (last_ro, new_cols - 1)
                });
                cursor_new_pos = Some((first_new_row_of_logical + ro, col));
            }
            r = end + 1;
        }

        // Cursor new position in new_all coordinates (bottom-aligned viewport).
        let (cursor_row_global, cursor_col_new) = cursor_new_pos.unwrap_or((0, 0));
        let keep_end = new_all.len().max(new_rows);
        let start = keep_end - new_rows;

        let mut scroll_part: VecDeque<Row> = new_all.drain(..start.min(new_all.len())).collect();
        while scroll_part.len() > self.max_scrollback {
            scroll_part.pop_front();
        }
        self.scrollback = scroll_part;
        self.primary = new_all;
        while self.primary.len() < new_rows {
            self.primary.push(Row::new_blank(new_cols, Color::Default));
        }
        self.primary.truncate(new_rows);
        self.cx = cursor_col_new.min(new_cols - 1);
        self.cy = cursor_row_global.saturating_sub(start).min(new_rows - 1);
        // Resize alt screen without reflow.
        for r in self.alt.iter_mut() {
            r.resize(new_cols, Color::Default);
            r.wrapped = false;
        }
        self.alt
            .resize_with(new_rows, || Row::new_blank(new_cols, Color::Default));
        self.alt.truncate(new_rows);

        self.cols = new_cols;
        self.rows = new_rows;
        self.scroll_top = 0;
        self.scroll_bottom = new_rows - 1;
        self.pending_wrap = false;
        self.touch();
    }

    // ---- Selection & Search ----

    pub fn selection_text(&self, sel: &Selection) -> String {
        let (start, end) = sel.ordered();
        if start.0 >= self.total_lines() {
            return String::new();
        }
        let end = if end.0 >= self.total_lines() {
            (
                self.total_lines().saturating_sub(1),
                self.cols.saturating_sub(1),
            )
        } else {
            end
        };
        let mut out = String::new();
        if sel.rectangular {
            let (c1, c2) = (start.1.min(end.1), start.1.max(end.1));
            for line_idx in start.0..=end.0 {
                if let Some(row) = self.row_at_abs(line_idx) {
                    out.push_str(&slice_row_cells(row, c1, c2 + 1, true));
                }
                if line_idx < end.0 {
                    out.push('\n');
                }
            }
            return out;
        }

        let last_line = end.0;
        for line_idx in start.0..=last_line {
            let Some(row) = self.row_at_abs(line_idx) else {
                break;
            };
            let c1 = if line_idx == start.0 {
                start.1.min(self.cols - 1)
            } else {
                0
            };
            let c2 = if line_idx == end.0 {
                end.1.saturating_add(1).min(self.cols)
            } else {
                self.cols
            };
            out.push_str(&slice_row_cells(row, c1, c2, false));
            if line_idx < last_line {
                if row.wrapped {
                    // Soft-wrapped line joins without newline; strip trailing whitespace at wrap boundary.
                    while out.ends_with(' ') {
                        out.pop();
                    }
                } else {
                    while out.ends_with(' ') {
                        out.pop();
                    }
                    out.push('\n');
                }
            }
        }
        out.trim_end_matches('\n').to_string()
    }

    pub fn select_word_at(&self, abs_line: usize, col: usize) -> Option<Selection> {
        let row = self.row_at_abs(abs_line)?;
        // Snap col onto non-continuation cell.
        let mut c = col.min(self.cols.saturating_sub(1));
        if row.cells[c].width == 0 && c > 0 {
            c -= 1;
        }
        let is_word = |cell: &Cell| -> bool {
            if cell.ch == " " || cell.ch.is_empty() {
                return false;
            }
            let ch = cell.ch.chars().next().unwrap_or(' ');
            if ch.is_whitespace() {
                return false;
            }
            // Delimiters break words, but keep path/identifier characters together.
            !matches!(
                ch,
                '"' | '\'' | '`' | '(' | ')' | '[' | ']' | '{' | '}' | '<' | '>' | '|' | ';'
            )
        };
        if !is_word(&row.cells[c]) {
            // Select the punctuation run of 1 char.
            return Some(Selection {
                start_line: abs_line,
                start_col: c,
                end_line: abs_line,
                end_col: c,
                rectangular: false,
            });
        }
        let mut left = c;
        while left > 0 && is_word(&row.cells[left - 1]) {
            left -= 1;
        }
        let mut right = c;
        while right + 1 < self.cols {
            let next = &row.cells[right + 1];
            if next.width == 0 {
                // Continuation of wide char -> advance over it.
                right += 1;
                continue;
            }
            if !is_word(next) {
                break;
            }
            right += 1;
        }
        Some(Selection {
            start_line: abs_line,
            start_col: left,
            end_line: abs_line,
            end_col: right,
            rectangular: false,
        })
    }

    /// Logical lines with char-position -> (abs_line, col) mapping, joining soft-wrapped lines.
    fn logical_lines_for_search(&self) -> Vec<(String, Vec<(usize, usize)>)> {
        let mut result = Vec::new();
        let total = self.total_lines();
        let mut i = 0usize;
        while i < total {
            let mut end = i;
            while end + 1 < total {
                let wrapped = self.row_at_abs(end).map(|r| r.wrapped).unwrap_or(false);
                if wrapped {
                    end += 1;
                } else {
                    break;
                }
            }
            let mut text = String::new();
            let mut map: Vec<(usize, usize)> = Vec::new();
            for li in i..=end {
                if let Some(row) = self.row_at_abs(li) {
                    for (ci, cell) in row.cells.iter().enumerate() {
                        if cell.width == 0 {
                            continue;
                        }
                        let s = if cell.flags & FLAG_INVISIBLE != 0 || cell.ch.is_empty() {
                            " "
                        } else {
                            cell.ch.as_str()
                        };
                        for ch in s.chars() {
                            text.push(ch);
                            map.push((li, ci));
                        }
                    }
                }
            }
            // Keep raw trailing spaces in map (needed for offsets) but match query against trimmed length.
            result.push((text, map));
            i = end + 1;
        }
        result
    }

    pub fn search(&self, query: &str, case_sensitive: bool) -> Vec<MatchSpan> {
        if query.is_empty() {
            return Vec::new();
        }
        let mut out = Vec::new();
        for (text, map) in self.logical_lines_for_search() {
            let (hay, needle) = if case_sensitive {
                (text.clone(), query.to_string())
            } else {
                (text.to_lowercase(), query.to_lowercase())
            };
            let hay_chars: Vec<char> = hay.chars().collect();
            let needle_chars: Vec<char> = needle.chars().collect();
            if needle_chars.is_empty() || needle_chars.len() > hay_chars.len() {
                continue;
            }
            let n = needle_chars.len();
            let mut start = 0usize;
            while start + n <= hay_chars.len() {
                if hay_chars[start..start + n] == needle_chars[..] {
                    let (sl, sc) = map[start.min(map.len() - 1)];
                    let last_idx = start + n - 1;
                    let (el, ec_col) = map[last_idx.min(map.len() - 1)];
                    // Compute end column width (for 2-cell wide last char include both cells).
                    let last_w = self
                        .row_at_abs(el)
                        .and_then(|r| r.cells.get(ec_col))
                        .map(|c| c.width as usize)
                        .unwrap_or(1)
                        .max(1);
                    out.push(MatchSpan {
                        start_line: sl,
                        start_col: sc,
                        end_line: el,
                        end_col: (ec_col + last_w).min(self.cols),
                    });
                    start += n;
                } else {
                    start += 1;
                }
            }
        }
        out
    }
}

fn slice_row_cells(row: &Row, c1: usize, c2: usize, trim: bool) -> String {
    let mut s = String::new();
    let lo = c1.min(row.cells.len());
    let hi = c2.min(row.cells.len());
    for cell in row.cells.iter().take(hi).skip(lo) {
        if cell.width == 0 {
            continue;
        }
        if cell.flags & FLAG_INVISIBLE != 0 || cell.ch.is_empty() {
            s.push(' ');
        } else {
            s.push_str(&cell.ch);
        }
    }
    if trim {
        // Only trim right end of block line for cleaner copy.
        while s.ends_with(' ') {
            s.pop();
        }
    }
    s
}

fn default_tabs(cols: usize) -> Vec<bool> {
    (0..cols).map(|i| i > 0 && i % 8 == 0).collect()
}

/// Parses extended color arguments starting at `flat[i]` (38 or 48).
/// Returns (Color, extra_groups_consumed) so caller adds consumed to `i`.
fn parse_extended_color(flat: &[Vec<u32>], i: usize) -> Option<(Color, usize)> {
    let g = flat.get(i)?;
    if g.len() >= 2 {
        // Colon subparameter form, e.g. [38, 2, r, g, b] or [38, 5, n].
        match g[1] {
            5 if g.len() >= 3 => return Some((Color::Ansi(g[2] as u8), 0)),
            2 if g.len() >= 5 => {
                let n = g.len();
                return Some((
                    Color::Rgb(g[n - 3] as u8, g[n - 2] as u8, g[n - 1] as u8),
                    0,
                ));
            }
            _ => return None,
        }
    }
    // Semicolon separated form: flat[i] = [38], flat[i+1] = [mode], ...
    let mode_group = flat.get(i + 1)?;
    let mode = mode_group.first().copied().unwrap_or(0);
    match mode {
        5 => {
            let n = flat
                .get(i + 2)
                .and_then(|v| v.first())
                .copied()
                .unwrap_or(0);
            Some((Color::Ansi(n.min(255) as u8), 2))
        }
        2 => {
            let r = flat
                .get(i + 2)
                .and_then(|v| v.first())
                .copied()
                .unwrap_or(0);
            let gg = flat
                .get(i + 3)
                .and_then(|v| v.first())
                .copied()
                .unwrap_or(0);
            let b = flat
                .get(i + 4)
                .and_then(|v| v.first())
                .copied()
                .unwrap_or(0);
            Some((
                Color::Rgb(r.min(255) as u8, gg.min(255) as u8, b.min(255) as u8),
                4,
            ))
        }
        _ => None,
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ansi_256_and_true_color_sgr_semicolon_and_colon() {
        let mut g = Grid::new(40, 5, 100);
        g.sgr(&[vec![1], vec![31], vec![48, 5, 100]]); // colon subgroup accidentally? no, separate groups:
        assert_eq!(g.fg, Color::Ansi(1));
        assert_eq!(g.bg, Color::Ansi(100));
        assert_ne!(g.flags & FLAG_BOLD, 0);

        g.sgr(&[vec![38], vec![2], vec![12], vec![34], vec![56]]);
        assert_eq!(g.fg, Color::Rgb(12, 34, 56));
        g.sgr(&[vec![48], vec![2], vec![100], vec![110], vec![120]]);
        assert_eq!(g.bg, Color::Rgb(100, 110, 120));
        g.sgr(&[vec![38], vec![5], vec![208]]);
        assert_eq!(g.fg, Color::Ansi(208));

        // Colon subparameter forms
        g.sgr(&[vec![38, 2, 1, 2, 3]]);
        assert_eq!(g.fg, Color::Rgb(1, 2, 3));
        g.sgr(&[vec![48, 2, 0, 7, 8, 9]]); // colorspace-id omitted/0 -> last three channels
        assert_eq!(g.bg, Color::Rgb(7, 8, 9));
        g.sgr(&[vec![38, 5, 99]]);
        assert_eq!(g.fg, Color::Ansi(99));

        g.sgr(&[vec![91], vec![102]]);
        assert_eq!(g.fg, Color::Ansi(9));
        assert_eq!(g.bg, Color::Ansi(10));

        g.sgr(&[vec![0]]);
        assert_eq!(g.fg, Color::Default);
        assert_eq!(g.bg, Color::Default);
        assert_eq!(g.flags, 0);

        assert_eq!(xterm_256_rgb(16), (0, 0, 0));
        assert_eq!(xterm_256_rgb(196), (255, 0, 0));
        assert_eq!(xterm_256_rgb(231), (255, 255, 255));
        assert_eq!(xterm_256_rgb(232), (8, 8, 8));
    }

    #[test]
    fn wide_chars_combining_and_overwrite_repair() {
        let mut g = Grid::new(10, 3, 100);
        for c in "你好".chars() {
            g.put_char(c);
        }
        assert_eq!(g.cx, 4);
        let row = &g.active_rows()[0];
        assert_eq!(row.cells[0].ch, "你");
        assert_eq!(row.cells[0].width, 2);
        assert_eq!(row.cells[1].width, 0, "continuation cell width must be 0");
        assert_eq!(row.cells[2].ch, "好");

        // Overwrite the continuation half of "你" with ASCII 'x' -> clears the lead half too.
        g.cursor_position(1, 2); // 1-based col 2 = index 1 (continuation)
        g.put_char('x');
        let row = &g.active_rows()[0];
        assert!(row.cells[0].ch.is_empty() || row.cells[0].ch == " ");
        assert_eq!(row.cells[1].ch, "x");
        assert_eq!(row.cells[1].width, 1);

        // Combining accent attaches to preceding char.
        g.cursor_position(1, 5);
        g.put_char('e');
        g.put_char('\u{301}');
        assert_eq!(g.cx, 5, "combining char must not advance cursor");
        assert_eq!(g.active_rows()[0].cells[4].ch, "e\u{301}");

        // Emoji ZWJ sequence stays one 2-column cluster.
        g.cursor_position(2, 1);
        for ch in "👩"
            .chars()
            .chain(std::iter::once('\u{200D}'))
            .chain("💻".chars())
        {
            g.put_char(ch);
        }
        assert_eq!(g.active_rows()[1].cells[0].width, 2);
        assert_eq!(g.active_rows()[1].cells[0].ch, "👩\u{200D}💻");
        assert_eq!(g.active_rows()[1].cells[1].width, 0);
        assert_eq!(g.cx, 2);
    }

    #[test]
    fn deferred_wrap_autowrap_and_scrollback_cap() {
        let mut g = Grid::new(5, 2, 105); // configured cap >= floor is respected
        assert_eq!(g.max_scrollback, 105);
        let small = Grid::new(5, 2, 0);
        assert_eq!(
            small.max_scrollback, 100,
            "minimum floor of 100 applies below 100"
        );
        for i in 0..6 {
            g.cursor_position(i + 1, 1);
            for c in "abcde".chars() {
                g.put_char(c);
            }
            // 5th char leaves pending_wrap=true and cx=4 until next printable.
            assert!(g.pending_wrap);
            assert_eq!(g.cy, i.min(1));
        }
        assert_eq!(small.scrollback_len(), 0);
        // Fill more lines via newline to push into scrollback.
        for _ in 0..20 {
            g.linefeed_or_index_for_test();
        }
        assert!(g.scrollback_len() <= g.max_scrollback);
        assert!(g.scrollback_len() > 0);
    }

    #[test]
    fn alt_screen_restores_primary_and_cursor() {
        let mut g = Grid::new(20, 5, 100);
        for c in "hello".chars() {
            g.put_char(c);
        }
        assert_eq!(g.cx, 5);
        g.set_mode(true, 1049, true);
        assert!(g.using_alt);
        assert_eq!((g.cx, g.cy), (0, 0));
        for c in "TUI".chars() {
            g.put_char(c);
        }
        assert_eq!(g.active_rows()[0].text_trimmed(), "TUI");
        assert_eq!(g.scrollback_len(), 0, "alt screen never enters scrollback");
        g.set_mode(true, 1049, false);
        assert!(!g.using_alt);
        assert_eq!((g.cx, g.cy), (5, 0));
        assert_eq!(g.active_rows()[0].text_trimmed(), "hello");
    }

    #[test]
    fn scroll_region_and_ri_and_ed_el() {
        let mut g = Grid::new(10, 5, 100);
        for r in 1..=5 {
            g.cursor_position(r, 1);
            for c in format!("L{r}").chars() {
                g.put_char(c);
            }
        }
        g.set_scroll_region(2, 4);
        assert_eq!((g.scroll_top, g.scroll_bottom), (1, 3));
        g.cursor_position(4, 3); // bottom margin of region (row 4 -> index 3)
        g.linefeed_or_index_for_test();
        // Region scrolled up by 1: old row 3 "L3" is now at index 1, blank at index 3; row 0 and row 4 untouched.
        assert_eq!(g.active_rows()[0].text_trimmed(), "L1");
        assert_eq!(g.active_rows()[1].text_trimmed(), "L3");
        assert_eq!(g.active_rows()[2].text_trimmed(), "L4");
        assert_eq!(g.active_rows()[3].text_trimmed(), "");
        assert_eq!(g.active_rows()[4].text_trimmed(), "L5");

        // RI at top margin of region scrolls down within region.
        g.cursor_position(2, 1);
        g.reverse_index();
        assert_eq!(g.active_rows()[1].text_trimmed(), "");
        assert_eq!(g.active_rows()[2].text_trimmed(), "L3");
    }

    #[test]
    fn reflow_preserves_wrapped_lines_and_cursor_position() {
        let mut g = Grid::new(10, 4, 100);
        let text = "abcdefghij0123456789ABCDEFGHIJ"; // 30 chars -> 3 wrapped rows of 10
        for c in text.chars() {
            g.put_char(c);
        }
        assert_eq!((g.cy, g.cx), (2, 9)); // after 30th char fills row 2: pending_wrap at cx=9
        g.put_char('K'); // 31st char -> row 3 col 0
        assert_eq!((g.cy, g.cx), (3, 1));
        g.cursor_position(1, 5); // cursor on first wrapped row, col index 4 ('e')

        g.resize(6, 5);
        assert_eq!((g.cols, g.rows), (6, 5));
        // Logical line 1 "abcdefghij0123456789ABCDEFGHIJ" wraps at 6 into 5 rows, plus "K" = 6 rows.
        // Bottom-aligned in 5-row viewport pushes "abcdef" into scrollback, keeping all 6 rows lossless:
        assert!(g.scrollback_len() >= 1);
        assert_eq!(
            g.row_at_abs(g.scrollback_len() - 1).unwrap().text_trimmed(),
            "abcdef"
        );
        assert_eq!(g.active_rows()[0].text_trimmed(), "ghij01");
        assert_eq!(g.active_rows()[4].text_trimmed(), "K");
        // Wide char reflow doesn't split wide char across rows.
        let mut wg = Grid::new(5, 4, 100);
        for c in "a中文b".chars() {
            wg.put_char(c);
        }
        wg.resize(4, 4);
        for r in wg.active_rows() {
            for i in 0..r.cells.len() {
                if r.cells[i].width == 0 {
                    assert!(
                        i > 0 && r.cells[i - 1].width == 2,
                        "continuation must follow width-2 lead"
                    );
                }
            }
        }
    }

    #[test]
    fn selection_trims_trailing_spaces_joins_soft_wrap_and_block_and_words() {
        let mut g = Grid::new(24, 8, 100);
        for c in "abcdefghijklmnopqrstuvwx1234".chars() {
            g.put_char(c);
        } // row 0: "abcdefghijklmnopqrstuvwx" (wrapped), row 1: "1234"
        g.cursor_position(3, 1);
        for c in "C:\\dev\\nori file".chars() {
            g.put_char(c);
        } // row 2 (line 2): 15 chars fit in 24 cols without wrapping
        g.cursor_position(4, 1);
        for c in "hello world".chars() {
            g.put_char(c);
        } // row 3 (line 3): fits on line 3, no screen scroll
        let sel = Selection {
            start_line: 0,
            start_col: 0,
            end_line: 1,
            end_col: 3,
            rectangular: false,
        };
        assert_eq!(g.selection_text(&sel), "abcdefghijklmnopqrstuvwx1234");

        // Block selection inclusive cols 3..=6 on lines 2 and 3.
        let block = Selection {
            start_line: 2,
            start_col: 3,
            end_line: 3,
            end_col: 6,
            rectangular: true,
        };
        let bt = g.selection_text(&block);
        let lines: Vec<&str> = bt.split('\n').collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0], "dev\\");
        assert_eq!(lines[1], "lo w");
        // Double-click word keeps path characters together.
        let wsel = g.select_word_at(2, 4).unwrap(); // inside path
        assert_eq!(g.selection_text(&wsel), "C:\\dev\\nori");
    }

    #[test]
    fn search_case_and_cross_wrap_and_cjk() {
        let mut g = Grid::new(8, 5, 100);
        for c in "helloWorld".chars() {
            g.put_char(c);
        } // wraps "helloWor" (wrapped) + "ld"
        g.cursor_position(3, 1);
        for c in "中文测试中文".chars() {
            g.put_char(c);
        }
        let m = g.search("oworld", false);
        assert_eq!(m.len(), 1);
        assert_eq!((m[0].start_line, m[0].start_col), (0, 4));
        assert_eq!((m[0].end_line, m[0].end_col), (1, 2));
        assert_eq!(g.search("OWORLD", false).len(), 1);
        assert_eq!(g.search("oworld", true).len(), 0);
        let cm = g.search("中文", false);
        assert_eq!(cm.len(), 2);
        assert_eq!(
            cm[0].end_col - cm[0].start_col,
            4,
            "CJK match spans 4 columns"
        );
    }

    #[test]
    fn dec_line_drawing_and_decscusr_and_cursor_report() {
        let mut g = Grid::new(10, 3, 100);
        g.set_charset(0, b'0');
        for c in "lqkx".chars() {
            g.put_char(c);
        }
        assert_eq!(g.active_rows()[0].text_trimmed(), "┌─┐│");
        g.set_charset(0, b'B');
        for c in "q".chars() {
            g.put_char(c);
        }
        assert_eq!(g.active_rows()[0].cells[4].ch, "q");

        g.set_cursor_shape(4);
        assert_eq!(g.cursor_shape, CursorShape::Underline);
        assert!(!g.modes.cursor_blink);
        g.set_cursor_shape(6);
        assert_eq!(g.cursor_shape, CursorShape::Bar);
        assert!(!g.modes.cursor_blink);
        g.set_cursor_shape(1);
        assert_eq!(g.cursor_shape, CursorShape::Block);
        assert!(g.modes.cursor_blink);

        g.cursor_position(2, 4);
        g.report_cursor_position();
        match g.events.last() {
            Some(GridEvent::Reply(bytes)) => assert_eq!(bytes, b"\x1b[2;4R"),
            other => panic!("expected cursor report reply, got {other:?}"),
        }
    }

    #[test]
    fn osc133_prompt_marks_follow_scrollback_alt_and_reflow() {
        let mut g = Grid::new(10, 3, 100);
        // Prompt on row 0, command output scrolls it into scrollback.
        g.mark_prompt(PROMPT_START, None, Some("aid-1".into()));
        g.put_char('$');
        g.mark_prompt(PROMPT_INPUT_START, None, None);
        g.put_char(' ');
        g.put_char('e');
        g.put_char('c');
        g.put_char('h');
        g.put_char('o');
        g.put_char(' ');
        g.put_char('x');
        g.index();
        g.cx = 0;
        g.mark_prompt(PROMPT_OUTPUT_START, None, None);
        for _ in 0..3 {
            g.put_char('o');
            g.index();
            g.cx = 0;
        }
        g.mark_prompt(PROMPT_COMMAND_END, Some(7), Some("aid-1".into()));
        assert_eq!(g.last_command_exit, Some(7));
        assert_eq!(g.prompt_lines(), vec![0]);
        assert_eq!(
            g.scrollback[0].prompt.as_ref().unwrap().aid.as_deref(),
            Some("aid-1")
        );
        assert!(g.scrollback[0].prompt_flag(PROMPT_START | PROMPT_INPUT_START));

        // Alt screen marks are ignored and primary metadata survives.
        let before = g.scrollback[0].prompt.clone();
        g.set_mode(true, 1049, true);
        g.cursor_position(1, 1);
        g.mark_prompt(PROMPT_START, None, None);
        assert!(g.active_rows()[0].prompt.is_none());
        assert!(g.alt.iter().all(|r| r.prompt.is_none()));
        g.set_mode(true, 1049, false);
        assert_eq!(g.scrollback[0].prompt, before);

        // Reflow keeps the prompt-start marker on the first wrapped row.
        let mut g2 = Grid::new(8, 3, 100);
        g2.mark_prompt(PROMPT_START, None, None);
        for c in "abcdefghij".chars() {
            g2.put_char(c);
        }
        g2.resize(4, 4);
        let prompts = g2.prompt_lines();
        assert_eq!(prompts, vec![0]);
        assert!(g2.row_at_abs(0).unwrap().prompt_flag(PROMPT_START));
    }

    #[test]
    fn synchronized_output_tracks_timeout_and_alt_screen() {
        let mut g = Grid::new(10, 3, 100);
        g.set_mode(true, 2026, true);
        let now = Instant::now();
        assert!(g.sync_output_held(now));
        assert!(!g.sync_output_expired(now));
        let old = now.checked_sub(SYNC_OUTPUT_TIMEOUT + Duration::from_millis(5));
        if let Some(old) = old {
            g.sync_since = Some(old);
            assert!(g.sync_output_expired(now));
            assert!(!g.sync_output_held(now));
            g.finish_synchronized_output();
            assert!(!g.modes.synchronized_output);
            assert!(g.sync_since.is_none());
        }
        // Re-enable, then leave alt screen: the batch state is cleared.
        g.set_mode(true, 2026, true);
        g.set_mode(true, 1049, true);
        g.set_mode(true, 1049, false);
        assert!(!g.modes.synchronized_output);
        assert!(g.sync_since.is_none());
        // Explicitly disabling clears it as well.
        g.set_mode(true, 2026, true);
        g.set_mode(true, 2026, false);
        assert!(!g.modes.synchronized_output);
    }

    #[test]
    fn hyperlinks_are_deduped_garbage_collected_and_addressable() {
        let mut g = Grid::new(20, 2, 100);
        g.set_link("https://example.com/a");
        let id1 = g.current_link;
        g.set_link("https://example.com/b");
        assert_ne!(id1, g.current_link);
        let id2 = g.current_link;
        g.set_link("https://example.com/a");
        assert_eq!(g.current_link, id1, "same URL reuses its id");
        g.set_link("");
        assert_eq!(g.current_link, 0);
        g.cursor_position(1, 1);
        g.set_link("https://example.com/a");
        g.put_char('x');
        g.set_link("");
        assert_eq!(
            g.link_at(g.cursor_abs().0, 0),
            Some("https://example.com/a")
        );
        assert_eq!(g.link_at(g.cursor_abs().0, 1), None);
        // id2 is unreferenced; filling past the cap collects it while keeping the live link.
        for i in 0..MAX_LINK_ENTRIES + 10 {
            g.set_link(&format!("https://example.com/{i}"));
            g.set_link("");
        }
        assert!(g.links.len() <= MAX_LINK_ENTRIES);
        assert!(g.links.contains_key(&id1));
        assert!(!g.links.contains_key(&id2));
    }
}
