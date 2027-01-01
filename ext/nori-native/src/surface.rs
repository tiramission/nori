//! `TerminalSurface` — native terminal grid canvas painted directly with NSH `Painter`
//! (Direct2D / DirectWrite on Windows), backed by Rust `engine::snapshot` snapshots.
//!
//! Zero per-cell cross-bridge serialization: TSX mounts `<TerminalSurface sessionId={...} />`
//! and PTY reads, VT parsing, grid updates and painting all stay inside Rust.

use nsh_core::canvas::{CanvasTextAlign, CanvasTextBaseline};
use nsh_core::prelude::*;
use std::cell::RefCell;
use std::rc::Rc;
use std::time::{Duration, Instant};

use crate::boxdraw;
use crate::engine;
use crate::grid::{
    CursorShape, FLAG_BLINK, FLAG_BOLD, FLAG_INVISIBLE, FLAG_ITALIC, FLAG_REVERSE, FLAG_UNDERLINE_2,
};
use crate::links::is_safe_external_url;
use crate::palette;

/// Props for the native terminal surface.
#[derive(Debug, Clone, PartialEq, Props)]
pub struct TerminalSurfaceProps {
    /// Session id in `engine`.
    pub session_id: u32,
    /// Font size in points (0 = use configured fontSize).
    #[prop(default)]
    pub font_size: Prop<f32>,
    /// Line-height multiplier (0 = use configured lineHeight).
    #[prop(default)]
    pub line_height: Prop<f32>,
    /// Comma-separated font family list ("" = use configured fontFamily).
    #[prop(default)]
    pub font_family: Prop<String>,
    /// Whether cursor blink animation is enabled.
    #[prop(default)]
    pub cursor_blink: Prop<bool>,
    /// Whether this terminal pane currently owns keyboard focus.
    #[prop(default)]
    pub focused: Prop<bool>,
    /// Let the window's system backdrop show through the terminal body
    /// (no opaque default-background fill). Used while a window material is active.
    #[prop(default)]
    pub transparent_background: Prop<bool>,
    /// Hovered hyperlink cell as `"row:col"` (screen row, column), empty when none.
    #[prop(default)]
    pub hover_link: Prop<String>,
}

fn primary_family(family: &str) -> &str {
    family
        .split(',')
        .next()
        .unwrap_or("Consolas")
        .trim()
        .trim_matches('"')
        .trim_matches('\'')
        .trim()
}

fn font_css(family: &str, size: f32, flags: u16) -> String {
    let fam = primary_family(family);
    let fam = if fam.is_empty() { "Consolas" } else { fam };
    let mut s = String::with_capacity(fam.len() + 28);
    if flags & FLAG_ITALIC != 0 {
        s.push_str("italic ");
    }
    if flags & FLAG_BOLD != 0 {
        s.push_str("bold ");
    }
    s.push_str(&format!("{size}px {fam}"));
    s
}

/// Measures `(cell_w, line_h, baseline)` for the active font, inside the component/canvas runtime.
fn compute_metrics(family: &str, fs: f32, line_mult: f32) -> (f32, f32, f32) {
    let line_h = (fs * line_mult).round().clamp(4.0, 200.0);
    let css = font_css(family, fs, 0);
    let measured = std::panic::catch_unwind(|| {
        let m = text_metrics(&css, "MMMMMMMMMM");
        let w: f32 = m.width.into();
        let a: f32 = m.ascent.into();
        let h: f32 = m.height.into();
        (w / 10.0, a, h)
    });
    match measured {
        Ok((avg_w, asc, mh)) if avg_w > 1.0 => {
            let baseline = if mh > 0.0 {
                ((line_h - mh).max(0.0) * 0.5 + asc).clamp(1.0, line_h)
            } else {
                (line_h * 0.78).min(line_h)
            };
            (avg_w, line_h, baseline)
        }
        _ => (fs * 0.6, line_h, line_h * 0.78),
    }
}

/// Native terminal canvas rendering the VT screen grid with NSH Painter.
#[component]
pub fn TerminalSurface(props: TerminalSurfaceProps) -> impl IntoElement {
    let tick = signal(0u64);
    let sid = props.session_id;
    let cursor_blink_prop = props.cursor_blink;

    // Coalesce PTY bursts: poll a cheap scalar signature at ~120 Hz and only redraw when
    // grid output, cursor movement, selection, search jump or blink phase actually changes.
    let last_sig = Rc::new(RefCell::new(0u64));
    let last_blink_toggle = Rc::new(RefCell::new(Instant::now()));
    let blink_on = Rc::new(RefCell::new(true));
    let blink_for_timer = std::rc::Rc::clone(&blink_on);

    set_interval(Duration::from_millis(8), move || {
        let cur = engine::redraw_signature(sid);
        let mut prev = last_sig.borrow_mut();
        let mut blink_ref = last_blink_toggle.borrow_mut();
        let mut bo = blink_for_timer.borrow_mut();
        if cur != *prev {
            *prev = cur;
            *bo = true;
            *blink_ref = Instant::now();
            tick.update(|t| *t = t.wrapping_add(1));
        } else if blink_ref.elapsed() >= Duration::from_millis(530) {
            *blink_ref = Instant::now();
            let enabled = untracked(|| cursor_blink_prop.get());
            if enabled && !engine::redraw_held(sid) {
                *bo = !*bo;
                tick.update(|t| *t = t.wrapping_add(1));
            }
        }
    });
    // Force a repaint when the window material switches between solid and
    // translucent: the canvas background fill is skipped or restored depending
    // on this prop, and a prop change alone must not leave a stale opaque frame.
    let transparent_prop = props.transparent_background;
    effect(move || {
        let _ = transparent_prop.get();
        tick.update(|t| *t = t.wrapping_add(1));
    });

    let canvas_w = signal(0.0_f32);
    let canvas_h = signal(0.0_f32);
    view().w_full().h_full().overflow_hidden().child(
        canvas(move || -> Painter {
            tick.get(); // reactive subscription to redraw ticks
            // Track canvas layout size so recording runs once size is known and on resize.
            let _cw = canvas_w.get();
            let _ch = canvas_h.get();
            let cfg = engine::app_config();
            let fs_prop = props.font_size.get();
            let fs = if fs_prop > 0.5 {
                fs_prop
            } else {
                cfg.font_size
            };
            let lh_prop = props.line_height.get();
            let lh_mult = if lh_prop > 0.1 {
                lh_prop
            } else {
                cfg.line_height
            };
            let fam_prop = props.font_family.get();
            let family = if fam_prop.trim().is_empty() {
                cfg.font_family.clone()
            } else {
                fam_prop
            };
            let focused = props.focused.get();
            let blink_prop_on = props.cursor_blink.get();
            let blink_on_now = *blink_on.borrow();

            let (cell_w, line_h, baseline) = compute_metrics(&family, fs, lh_mult);
            engine::set_cell_metrics(cell_w, line_h, baseline);

            let pal = engine::resolved_palette();
            let vw = _cw.max(1.0);
            let vh = _ch.max(1.0);
            let mut p = Painter::new()
                .text_align(CanvasTextAlign::Left)
                .text_baseline(CanvasTextBaseline::Alphabetic);
            if !props.transparent_background.get() {
                p = p
                    .fill_color(rgb(palette::hex_to_u32(&pal.terminal.background)))
                    .fill_rect(0.0, 0.0, vw, vh);
            }

            let Some(frame) = engine::snapshot(sid) else {
                // Session gone: paint empty surface background.
                return p;
            };

            let bg_default = palette::hex_to_u32(&pal.terminal.background);
            let sel_color = palette::hex_to_u32(&pal.terminal.selection);
            let link_color = palette::hex_to_u32(&pal.terminal.bright_blue);
            let hover_cell = parse_hover_cell(&props.hover_link.get());

            for (r_idx, row) in frame.view_rows.iter().enumerate() {
                let y = r_idx as f32 * line_h;
                let cols = frame.cols.min(row.cells.len());

                // 1) Non-default background runs.
                let mut col = 0usize;
                while col < cols {
                    let c0 = &row.cells[col];
                    let (fg0, bg0) = engine::resolve_fg_bg(c0.fg, c0.bg, c0.flags, false, pal);
                    let _ = fg0;
                    let needs_bg = !c0.bg.is_default() || (c0.flags & FLAG_REVERSE != 0);
                    if !needs_bg || bg0 == bg_default && (c0.flags & FLAG_REVERSE == 0) {
                        col += 1;
                        continue;
                    }
                    let start_col = col;
                    col += 1;
                    while col < cols {
                        let cn = &row.cells[col];
                        let (_, bgn) = engine::resolve_fg_bg(cn.fg, cn.bg, cn.flags, false, pal);
                        let nb = !cn.bg.is_default() || (cn.flags & FLAG_REVERSE != 0);
                        if !nb || bgn != bg0 {
                            break;
                        }
                        col += 1;
                    }
                    p = p.fill_color(rgb(bg0)).fill_rect(
                        start_col as f32 * cell_w,
                        y,
                        (col - start_col) as f32 * cell_w,
                        line_h + 0.5,
                    );
                }

                // 2) Search match highlights.
                if !frame.matches.is_empty() {
                    let abs_line = frame.first_abs_line + r_idx;
                    for (m, is_active) in &frame.matches {
                        if abs_line < m.start_line || abs_line > m.end_line {
                            continue;
                        }
                        let (cs, ce) = if m.start_line == m.end_line {
                            (m.start_col, m.end_col)
                        } else if abs_line == m.start_line {
                            (m.start_col, cols)
                        } else if abs_line == m.end_line {
                            (0usize, m.end_col.min(cols))
                        } else {
                            (0usize, cols)
                        };
                        if ce > cs {
                            let rect_w = (ce - cs) as f32 * cell_w;
                            p = p
                                .global_alpha(if *is_active { 0.62 } else { 0.30 })
                                .fill_color(if *is_active {
                                    rgb(0xF59E0B)
                                } else {
                                    rgb(0xEAB308)
                                })
                                .fill_rect(cs as f32 * cell_w, y, rect_w, line_h)
                                .global_alpha(1.0);
                        }
                    }
                }

                // 3) Selection highlight overlay (semi-transparent for legibility).
                if let Some(sel) = &frame.selection {
                    let ((sl, sc), (el, ec)) = sel.ordered();
                    let abs_line = frame.first_abs_line + r_idx;
                    if abs_line >= sl && abs_line <= el {
                        let (cs, ce) = if sel.rectangular {
                            (sc.min(ec), sc.max(ec) + 1)
                        } else if sl == el {
                            (sc, ec + 1)
                        } else if abs_line == sl {
                            (sc, cols)
                        } else if abs_line == el {
                            (0usize, (ec + 1).min(cols))
                        } else {
                            (0usize, cols)
                        };
                        if ce > cs {
                            p = p
                                .global_alpha(0.42)
                                .fill_color(rgb(sel_color))
                                .fill_rect(cs as f32 * cell_w, y, (ce - cs) as f32 * cell_w, line_h)
                                .global_alpha(1.0);
                        }
                    }
                }

                // 3b) OSC 8 hyperlink affordances: subtle underline for safe links,
                //     stronger accent underline + tint on the hovered link run.
                for span in frame.links.iter().filter(|s| s.row == r_idx) {
                    if !is_safe_external_url(&span.url) || span.col_end <= span.col_start {
                        continue;
                    }
                    let hovered = hover_cell.is_some_and(|(hr, hc)| {
                        hr == r_idx && hc >= span.col_start && hc < span.col_end
                    });
                    let x0 = span.col_start as f32 * cell_w;
                    let lw = (span.col_end - span.col_start) as f32 * cell_w;
                    if hovered {
                        p = p
                            .global_alpha(0.16)
                            .fill_color(rgb(link_color))
                            .fill_rect(x0, y, lw, line_h)
                            .global_alpha(1.0)
                            .fill_color(rgb(link_color))
                            .fill_rect(x0, y + line_h - 2.0, lw, 2.0);
                    } else {
                        p = p
                            .global_alpha(0.55)
                            .fill_color(rgb(link_color))
                            .fill_rect(x0, y + line_h - 1.5, lw, 1.0)
                            .global_alpha(1.0);
                    }
                }

                // Precompute 4 font variants and only emit .font/.fill_color when state changes.
                let fonts = [
                    font_css(&family, fs, 0),
                    font_css(&family, fs, FLAG_BOLD),
                    font_css(&family, fs, FLAG_ITALIC),
                    font_css(&family, fs, FLAG_BOLD | FLAG_ITALIC),
                ];
                let font_idx = |flags: u16| -> usize {
                    (if flags & FLAG_BOLD != 0 { 1 } else { 0 })
                        | (if flags & FLAG_ITALIC != 0 { 2 } else { 0 })
                };
                let mut last_font = usize::MAX;
                let mut last_fg = u32::MAX;

                // 4) Text runs (single loop per row, after bg/highlight passes).
                let mut run_col = 0usize;
                while run_col < cols {
                    let c0 = &row.cells[run_col];
                    if c0.width == 0 || c0.ch.is_empty() {
                        run_col += 1;
                        continue;
                    }
                    if boxdraw::is_box_char(&c0.ch) {
                        // Drawn as vector geometry in the dedicated pass below.
                        run_col += 1;
                        continue;
                    }
                    let flags0 = c0.flags & (FLAG_BOLD | FLAG_ITALIC | FLAG_REVERSE);
                    let blink_hidden =
                        (c0.flags & FLAG_BLINK != 0) && blink_prop_on && !blink_on_now;
                    let (fg0, _) = engine::resolve_fg_bg(c0.fg, c0.bg, c0.flags, false, pal);
                    let single_narrow = c0.width == 1 && c0.ch.chars().count() == 1;

                    if single_narrow {
                        let start = run_col;
                        let mut txt = String::with_capacity(64);
                        txt.push_str(&c0.ch);
                        let mut end = run_col + 1;
                        while end < cols && txt.len() < 160 {
                            let cn = &row.cells[end];
                            let cn_flags = cn.flags & (FLAG_BOLD | FLAG_ITALIC | FLAG_REVERSE);
                            if cn.width != 1
                                || cn.ch.chars().count() != 1
                                || boxdraw::is_box_char(&cn.ch)
                                || cn_flags != flags0
                                || engine::resolve_fg_bg(cn.fg, cn.bg, cn.flags, false, pal).0
                                    != fg0
                                || (cn.flags & FLAG_BLINK != 0) != (c0.flags & FLAG_BLINK != 0)
                            {
                                break;
                            }
                            txt.push_str(&cn.ch);
                            end += 1;
                        }
                        if !blink_hidden && flags0 & FLAG_INVISIBLE == 0 {
                            let fi = font_idx(flags0);
                            if last_font != fi {
                                p = p.font(&fonts[fi]);
                                last_font = fi;
                            }
                            if last_fg != fg0 {
                                p = p.fill_color(rgb(fg0));
                                last_fg = fg0;
                            }
                            p = p.fill_text(&txt, start as f32 * cell_w, y + baseline);
                        }
                        run_col = end;
                    } else {
                        // Wide char (CJK/emoji) or multi-codepoint grapheme cluster.
                        if !blink_hidden && (flags0 & FLAG_INVISIBLE == 0) {
                            let fi = font_idx(flags0);
                            if last_font != fi {
                                p = p.font(&fonts[fi]);
                                last_font = fi;
                            }
                            if last_fg != fg0 {
                                p = p.fill_color(rgb(fg0));
                                last_fg = fg0;
                            }
                            p = p.fill_text(&c0.ch, run_col as f32 * cell_w, y + baseline);
                        }
                        let adv = (c0.width as usize).max(1);
                        run_col += adv;
                    }

                    // 5) Per-column underline / double-underline / strikethrough geometry.
                    //    (batched contiguously per row below via a simple scan)
                }

                // 4b) Vector geometry for box-drawing and block-element characters.
                for (bc, cell) in row.cells.iter().enumerate().take(cols) {
                    if cell.width == 0 || !boxdraw::is_box_char(&cell.ch) {
                        continue;
                    }
                    let blink_hidden =
                        (cell.flags & FLAG_BLINK != 0) && blink_prop_on && !blink_on_now;
                    if blink_hidden || cell.flags & FLAG_INVISIBLE != 0 {
                        continue;
                    }
                    let (fg_c, _) = engine::resolve_fg_bg(cell.fg, cell.bg, cell.flags, false, pal);
                    p = draw_box_geometry(
                        p,
                        &cell.ch,
                        bc as f32 * cell_w,
                        y,
                        cell_w * (cell.width.max(1) as f32),
                        line_h,
                        fg_c,
                    );
                }

                // Decorations (underline/double/strike) scanned cleanly per row span.
                let mut dc = 0usize;
                while dc < cols {
                    let c0 = &row.cells[dc];
                    let u = engine::cell_needs_underline(c0.flags);
                    let dbl = (c0.flags & FLAG_UNDERLINE_2) != 0;
                    let s = engine::cell_needs_strike(c0.flags);
                    if !u && !s {
                        dc += 1;
                        continue;
                    }
                    let start = dc;
                    let fg_c = engine::resolve_fg_bg(c0.fg, c0.bg, c0.flags, false, pal).0;
                    while dc < cols {
                        let cn = &row.cells[dc];
                        if engine::cell_needs_underline(cn.flags) != u
                            || engine::cell_needs_strike(cn.flags) != s
                            || ((cn.flags & FLAG_UNDERLINE_2) != 0) != dbl
                            || engine::resolve_fg_bg(cn.fg, cn.bg, cn.flags, false, pal).0 != fg_c
                        {
                            break;
                        }
                        dc += 1;
                    }
                    let x0 = start as f32 * cell_w;
                    let w = (dc - start) as f32 * cell_w;
                    let th = if fs >= 18.0 { 1.5 } else { 1.0 };
                    if u {
                        if dbl {
                            let yy = y + line_h - 4.5;
                            p = p.fill_color(rgb(fg_c)).fill_rect(x0, yy, w, th).fill_rect(
                                x0,
                                yy - 2.5,
                                w,
                                th,
                            );
                        } else {
                            p = p
                                .fill_color(rgb(fg_c))
                                .fill_rect(x0, y + line_h - 2.5, w, th);
                        }
                    }
                    if s {
                        p = p
                            .fill_color(rgb(fg_c))
                            .fill_rect(x0, y + baseline * 0.82, w, th);
                    }
                }
            }

            // 6) Cursor (block / bar / underline; hollow outline when unfocused).
            if frame.cursor_visible
                && frame.cursor_screen_row >= 0
                && (frame.cursor_screen_row as usize) < frame.view_rows.len()
            {
                let cx = (frame.cursor_col as f32).min((frame.cols.max(1) - 1) as f32) * cell_w;
                let cy = frame.cursor_screen_row as f32 * line_h;
                let cursor_hex = palette::hex_to_u32(&pal.terminal.cursor);
                let show_solid = focused && (blink_on_now || !blink_prop_on);

                match frame.cursor_shape {
                    CursorShape::Bar => {
                        if show_solid {
                            p = p.fill_color(rgb(cursor_hex)).fill_rect(cx, cy, 2.0, line_h);
                        } else {
                            p = draw_hollow_cursor(p, cx, cy, cell_w, line_h, cursor_hex);
                        }
                    }
                    CursorShape::Underline => {
                        if show_solid {
                            p = p.fill_color(rgb(cursor_hex)).fill_rect(
                                cx,
                                cy + line_h - 3.0,
                                cell_w,
                                3.0,
                            );
                        } else {
                            p = draw_hollow_cursor(p, cx, cy, cell_w, line_h, cursor_hex);
                        }
                    }
                    CursorShape::Block => {
                        if show_solid {
                            p = p
                                .fill_color(rgb(cursor_hex))
                                .fill_rect(cx, cy, cell_w, line_h);
                            // Re-draw character under cursor in cursorText color.
                            if let Some(row) = frame.view_rows.get(frame.cursor_screen_row as usize)
                                && let Some(cell) = row.cells.get(frame.cursor_col)
                                && !cell.ch.is_empty()
                                && cell.width > 0
                            {
                                let ct = palette::hex_to_u32(&pal.terminal.cursor_text);
                                if boxdraw::is_box_char(&cell.ch) {
                                    p = draw_box_geometry(
                                        p,
                                        &cell.ch,
                                        cx,
                                        cy,
                                        cell_w * (cell.width.max(1) as f32),
                                        line_h,
                                        ct,
                                    );
                                } else {
                                    let css = font_css(&family, fs, cell.flags);
                                    p = p.font(&css).fill_color(rgb(ct)).fill_text(
                                        &cell.ch,
                                        cx,
                                        cy + baseline,
                                    );
                                }
                            }
                        } else {
                            p = draw_hollow_cursor(p, cx, cy, cell_w, line_h, cursor_hex);
                        }
                    }
                }
            }

            p
        })
        .w_full()
        .h_full()
        .on_layout(move |frame: &Bounds<Points>| {
            canvas_w.set(frame.size.width.0);
            canvas_h.set(frame.size.height.0);
        }),
    )
}

fn draw_hollow_cursor(p: Painter, x: f32, y: f32, w: f32, h: f32, color: u32) -> Painter {
    let t = 1.2;
    p.fill_color(rgb(color))
        .fill_rect(x, y, w, t)
        .fill_rect(x, y + h - t, w, t)
        .fill_rect(x, y, t, h)
        .fill_rect(x + w - t, y, t, h)
}

fn parse_hover_cell(raw: &str) -> Option<(usize, usize)> {
    let (r, c) = raw.trim().split_once(':')?;
    Some((r.parse().ok()?, c.parse().ok()?))
}

/// Paints a box-drawing/block character as cell-local vector rectangles (foreground colour).
fn draw_box_geometry(
    mut p: Painter,
    ch: &str,
    x: f32,
    y: f32,
    cell_w: f32,
    line_h: f32,
    color: u32,
) -> Painter {
    let Some(prims) = boxdraw::shapes(ch, 0.0, 0.0, cell_w, line_h) else {
        return p;
    };
    p = p.fill_color(rgb(color));
    for prim in prims {
        if (prim.alpha - 1.0).abs() > 0.001 {
            p = p
                .global_alpha(prim.alpha)
                .fill_rect(x + prim.x, y + prim.y, prim.w, prim.h)
                .global_alpha(1.0);
        } else {
            p = p.fill_rect(x + prim.x, y + prim.y, prim.w, prim.h);
        }
    }
    p
}
