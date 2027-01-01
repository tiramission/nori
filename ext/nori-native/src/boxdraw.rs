//! Pure-Rust vector geometry for Unicode box drawing (U+2500..U+257F) and block elements
//! (U+2580..U+259F). Every function returns cell-local rectangles so it can be unit-tested
//! without a renderer; `surface.rs` scales them into device-independent pixels.

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Prim {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    /// 0..1 opacity multiplier (used by the shade blocks ░▒▓).
    pub alpha: f32,
}

fn prim(x: f32, y: f32, w: f32, h: f32) -> Prim {
    Prim {
        x,
        y,
        w: w.max(0.0),
        h: h.max(0.0),
        alpha: 1.0,
    }
}

pub fn is_box_cp(cp: u32) -> bool {
    (0x2500..=0x257F).contains(&cp) || (0x2580..=0x259F).contains(&cp)
}

pub fn is_box_char(text: &str) -> bool {
    let mut chars = text.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) => is_box_cp(c as u32),
        _ => false,
    }
}

/// Arm styles: 0 none, 1 light/single, 2 heavy, 3 double. Dash pattern: 0 solid, 2/3/4 dashes.
const BOX_ARMS: &[(u32, [u8; 4], u8)] = &[
    (0x2500, [0, 0, 1, 1], 0),
    (0x2501, [0, 0, 2, 2], 0),
    (0x2502, [1, 1, 0, 0], 0),
    (0x2503, [2, 2, 0, 0], 0),
    (0x2504, [0, 0, 1, 1], 3),
    (0x2505, [0, 0, 2, 2], 3),
    (0x2506, [1, 1, 0, 0], 3),
    (0x2507, [2, 2, 0, 0], 3),
    (0x2508, [0, 0, 1, 1], 4),
    (0x2509, [0, 0, 2, 2], 4),
    (0x250A, [1, 1, 0, 0], 4),
    (0x250B, [2, 2, 0, 0], 4),
    (0x250C, [0, 1, 0, 1], 0),
    (0x250D, [0, 1, 0, 2], 0),
    (0x250E, [0, 2, 0, 1], 0),
    (0x250F, [0, 2, 0, 2], 0),
    (0x2510, [0, 1, 1, 0], 0),
    (0x2511, [0, 1, 2, 0], 0),
    (0x2512, [0, 2, 1, 0], 0),
    (0x2513, [0, 2, 2, 0], 0),
    (0x2514, [1, 0, 0, 1], 0),
    (0x2515, [1, 0, 0, 2], 0),
    (0x2516, [2, 0, 0, 1], 0),
    (0x2517, [2, 0, 0, 2], 0),
    (0x2518, [1, 0, 1, 0], 0),
    (0x2519, [1, 0, 2, 0], 0),
    (0x251A, [2, 0, 1, 0], 0),
    (0x251B, [2, 0, 2, 0], 0),
    (0x251C, [1, 1, 0, 1], 0),
    (0x251D, [1, 1, 0, 2], 0),
    (0x251E, [2, 1, 0, 1], 0),
    (0x251F, [1, 2, 0, 1], 0),
    (0x2520, [2, 2, 0, 1], 0),
    (0x2521, [2, 1, 0, 2], 0),
    (0x2522, [1, 2, 0, 2], 0),
    (0x2523, [2, 2, 0, 2], 0),
    (0x2524, [1, 1, 1, 0], 0),
    (0x2525, [1, 1, 2, 0], 0),
    (0x2526, [2, 1, 1, 0], 0),
    (0x2527, [1, 2, 1, 0], 0),
    (0x2528, [2, 2, 1, 0], 0),
    (0x2529, [2, 1, 2, 0], 0),
    (0x252A, [1, 2, 2, 0], 0),
    (0x252B, [2, 2, 2, 0], 0),
    (0x252C, [0, 1, 1, 1], 0),
    (0x252D, [0, 1, 2, 1], 0),
    (0x252E, [0, 1, 1, 2], 0),
    (0x252F, [0, 1, 2, 2], 0),
    (0x2530, [0, 2, 1, 1], 0),
    (0x2531, [0, 2, 2, 1], 0),
    (0x2532, [0, 2, 1, 2], 0),
    (0x2533, [0, 2, 2, 2], 0),
    (0x2534, [1, 0, 1, 1], 0),
    (0x2535, [1, 0, 2, 1], 0),
    (0x2536, [1, 0, 1, 2], 0),
    (0x2537, [1, 0, 2, 2], 0),
    (0x2538, [2, 0, 1, 1], 0),
    (0x2539, [2, 0, 2, 1], 0),
    (0x253A, [2, 0, 1, 2], 0),
    (0x253B, [2, 0, 2, 2], 0),
    (0x253C, [1, 1, 1, 1], 0),
    (0x253D, [1, 1, 2, 1], 0),
    (0x253E, [1, 1, 1, 2], 0),
    (0x253F, [1, 1, 2, 2], 0),
    (0x2540, [2, 1, 1, 1], 0),
    (0x2541, [1, 2, 1, 1], 0),
    (0x2542, [2, 2, 1, 1], 0),
    (0x2543, [2, 1, 2, 1], 0),
    (0x2544, [2, 1, 1, 2], 0),
    (0x2545, [1, 2, 2, 1], 0),
    (0x2546, [1, 2, 1, 2], 0),
    (0x2547, [2, 1, 2, 2], 0),
    (0x2548, [1, 2, 2, 2], 0),
    (0x2549, [2, 2, 2, 1], 0),
    (0x254A, [2, 2, 1, 2], 0),
    (0x254B, [2, 2, 2, 2], 0),
    (0x254C, [0, 0, 1, 1], 2),
    (0x254D, [0, 0, 2, 2], 2),
    (0x254E, [1, 1, 0, 0], 2),
    (0x254F, [2, 2, 0, 0], 2),
    (0x2550, [0, 0, 3, 3], 0),
    (0x2551, [3, 3, 0, 0], 0),
    (0x2552, [0, 1, 0, 3], 0),
    (0x2553, [0, 3, 0, 1], 0),
    (0x2554, [0, 3, 0, 3], 0),
    (0x2555, [0, 1, 3, 0], 0),
    (0x2556, [0, 3, 1, 0], 0),
    (0x2557, [0, 3, 3, 0], 0),
    (0x2558, [1, 0, 0, 3], 0),
    (0x2559, [3, 0, 0, 1], 0),
    (0x255A, [3, 0, 0, 3], 0),
    (0x255B, [1, 0, 3, 0], 0),
    (0x255C, [3, 0, 1, 0], 0),
    (0x255D, [3, 0, 3, 0], 0),
    (0x255E, [1, 1, 0, 3], 0),
    (0x255F, [3, 3, 0, 1], 0),
    (0x2560, [3, 3, 0, 3], 0),
    (0x2561, [1, 1, 3, 0], 0),
    (0x2562, [3, 3, 1, 0], 0),
    (0x2563, [3, 3, 3, 0], 0),
    (0x2564, [0, 1, 3, 3], 0),
    (0x2565, [0, 3, 1, 1], 0),
    (0x2566, [0, 3, 3, 3], 0),
    (0x2567, [1, 0, 3, 3], 0),
    (0x2568, [3, 0, 1, 1], 0),
    (0x2569, [3, 0, 3, 3], 0),
    (0x256A, [1, 1, 3, 3], 0),
    (0x256B, [3, 3, 1, 1], 0),
    (0x256C, [3, 3, 3, 3], 0),
    // Half lines (U+2574..U+257F)
    (0x2574, [0, 0, 1, 0], 0),
    (0x2575, [1, 0, 0, 0], 0),
    (0x2576, [0, 0, 0, 1], 0),
    (0x2577, [0, 1, 0, 0], 0),
    (0x2578, [0, 0, 2, 0], 0),
    (0x2579, [2, 0, 0, 0], 0),
    (0x257A, [0, 0, 0, 2], 0),
    (0x257B, [0, 2, 0, 0], 0),
    (0x257C, [0, 0, 1, 2], 0),
    (0x257D, [1, 2, 0, 0], 0),
    (0x257E, [0, 0, 2, 1], 0),
    (0x257F, [2, 1, 0, 0], 0),
];

fn arms_for(cp: u32) -> Option<([u8; 4], u8)> {
    BOX_ARMS
        .binary_search_by_key(&cp, |(c, _, _)| *c)
        .ok()
        .map(|i| {
            let (_, arms, pat) = BOX_ARMS[i];
            (arms, pat)
        })
}

fn dash_prims(horizontal: bool, style: u8, pattern: u8, w: f32, h: f32, t: f32) -> Vec<Prim> {
    let mut out = Vec::new();
    let k = pattern.max(2) as usize;
    let thick = if style >= 2 { t * 1.8 } else { t };
    if horizontal {
        let seg = w / (2 * k - 1) as f32;
        let y = (h - thick) * 0.5;
        for i in 0..k {
            out.push(prim(i as f32 * 2.0 * seg, y, seg, thick));
        }
    } else {
        let seg = h / (2 * k - 1) as f32;
        let x = (w - thick) * 0.5;
        for i in 0..k {
            out.push(prim(x, i as f32 * 2.0 * seg, thick, seg));
        }
    }
    out
}

fn double_v(x: f32, y0: f32, y1: f32, thick: f32) -> Prim {
    prim(x - thick * 0.5, y0, thick, y1 - y0)
}

fn box_line_prims(arms: [u8; 4], w: f32, h: f32, t: f32) -> Vec<Prim> {
    // arms: [up, down, left, right]
    let mut out = Vec::new();
    let cx = w * 0.5;
    let cy = h * 0.5;
    let heavy_t = (t * 1.9).max(t + 1.0);
    let dt = (t * 0.82).max(1.0);
    let dx = (w * 0.22).clamp(2.0, (w * 0.32).max(2.0));
    let dy = (h * 0.22).clamp(2.0, (h * 0.32).max(2.0));

    let [up, down, left, right] = arms;
    let both_v_double = up == 3 && down == 3;
    let both_h_double = left == 3 && right == 3;

    // Straight lines: a single prim for light/heavy, a pair of full-span prims for double.
    if up == 0 && down == 0 && left > 0 && left == right {
        let thick = if left == 2 { heavy_t } else { t };
        if left == 3 {
            out.push(prim(0.0, cy - dy - dt * 0.5, w, dt));
            out.push(prim(0.0, cy + dy - dt * 0.5, w, dt));
        } else {
            out.push(prim(0.0, cy - thick * 0.5, w, thick));
        }
        return out;
    }
    if left == 0 && right == 0 && up > 0 && up == down {
        let thick = if up == 2 { heavy_t } else { t };
        if up == 3 {
            out.push(double_v(cx - dx, 0.0, h, dt));
            out.push(double_v(cx + dx, 0.0, h, dt));
        } else {
            out.push(prim(cx - thick * 0.5, 0.0, thick, h));
        }
        return out;
    }

    // Fully double crossings/tees: trim arms to the outer pair of lines so corners connect.
    if both_v_double && both_h_double {
        out.push(double_v(cx - dx, 0.0, h, dt));
        out.push(double_v(cx + dx, 0.0, h, dt));
        out.push(prim(0.0, cy - dy - dt * 0.5, w, dt));
        out.push(prim(0.0, cy + dy - dt * 0.5, w, dt));
        return out;
    }
    if both_v_double && right == 3 && left == 0 {
        out.push(double_v(cx - dx, 0.0, h, dt));
        out.push(double_v(cx + dx, 0.0, h, dt));
        out.push(prim(cx + dx, cy - dy - dt * 0.5, w - (cx + dx), dt));
        out.push(prim(cx + dx, cy + dy - dt * 0.5, w - (cx + dx), dt));
        return out;
    }
    if both_v_double && left == 3 && right == 0 {
        out.push(double_v(cx - dx, 0.0, h, dt));
        out.push(double_v(cx + dx, 0.0, h, dt));
        out.push(prim(0.0, cy - dy - dt * 0.5, cx - dx, dt));
        out.push(prim(0.0, cy + dy - dt * 0.5, cx - dx, dt));
        return out;
    }
    if both_h_double && down == 3 && up == 0 {
        out.push(prim(0.0, cy - dy - dt * 0.5, w, dt));
        out.push(prim(0.0, cy + dy - dt * 0.5, w, dt));
        out.push(double_v(cx - dx, cy + dy, h, dt));
        out.push(double_v(cx + dx, cy + dy, h, dt));
        return out;
    }
    if both_h_double && up == 3 && down == 0 {
        out.push(prim(0.0, cy - dy - dt * 0.5, w, dt));
        out.push(prim(0.0, cy + dy - dt * 0.5, w, dt));
        out.push(double_v(cx - dx, 0.0, cy - dy, dt));
        out.push(double_v(cx + dx, 0.0, cy - dy, dt));
        return out;
    }
    // Double corner: one vertical and one horizontal arm, both double.
    let v_dir = if down == 3 {
        Some(true)
    } else if up == 3 {
        Some(false)
    } else {
        None
    };
    let h_dir = if right == 3 {
        Some(true)
    } else if left == 3 {
        Some(false)
    } else {
        None
    };
    if let (Some(v_down), Some(h_right)) = (v_dir, h_dir) {
        let outer_x = if h_right { cx - dx } else { cx + dx };
        let inner_x = if h_right { cx + dx } else { cx - dx };
        let outer_y = if v_down { cy - dy } else { cy + dy };
        let inner_y = if v_down { cy + dy } else { cy - dy };
        // Outer line reaches the outer corner; inner line stops at the inner corner.
        if v_down {
            out.push(double_v(outer_x, outer_y, h, dt));
            out.push(double_v(inner_x, inner_y, h, dt));
        } else {
            out.push(double_v(outer_x, 0.0, outer_y, dt));
            out.push(double_v(inner_x, 0.0, inner_y, dt));
        }
        let (x0, x1) = if h_right {
            (outer_x, w)
        } else {
            (0.0, outer_x)
        };
        let (ix0, ix1) = if h_right {
            (inner_x, w)
        } else {
            (0.0, inner_x)
        };
        if v_down {
            out.push(prim(x0, outer_y - dt * 0.5, x1 - x0, dt));
            out.push(prim(ix0, inner_y - dt * 0.5, ix1 - ix0, dt));
        } else {
            out.push(prim(ix0, inner_y - dt * 0.5, ix1 - ix0, dt));
            out.push(prim(x0, outer_y - dt * 0.5, x1 - x0, dt));
        }
        return out;
    }

    // Generic single/heavy/double arms from the cell center toward each edge.
    for (idx, arm) in [up, down, left, right].iter().enumerate() {
        if *arm == 0 {
            continue;
        }
        let thick = if *arm == 2 { heavy_t } else { t };
        match idx {
            0 => {
                // up
                if *arm == 3 {
                    out.push(double_v(cx - dx, 0.0, cy, dt));
                    out.push(double_v(cx + dx, 0.0, cy, dt));
                } else {
                    out.push(prim(cx - thick * 0.5, 0.0, thick, cy));
                }
            }
            1 => {
                // down
                if *arm == 3 {
                    out.push(double_v(cx - dx, cy, h, dt));
                    out.push(double_v(cx + dx, cy, h, dt));
                } else {
                    out.push(prim(cx - thick * 0.5, cy, thick, h - cy));
                }
            }
            2 => {
                // left
                if *arm == 3 {
                    out.push(prim(0.0, cy - dy - dt * 0.5, cx, dt));
                    out.push(prim(0.0, cy + dy - dt * 0.5, cx, dt));
                } else {
                    out.push(prim(0.0, cy - thick * 0.5, cx, thick));
                }
            }
            _ => {
                // right
                if *arm == 3 {
                    out.push(prim(cx, cy - dy - dt * 0.5, w - cx, dt));
                    out.push(prim(cx, cy + dy - dt * 0.5, w - cx, dt));
                } else {
                    out.push(prim(cx, cy - thick * 0.5, w - cx, thick));
                }
            }
        }
    }
    out
}

fn arc_prims(cp: u32, w: f32, h: f32, t: f32) -> Vec<Prim> {
    // Which cell corner carries the rounded bend: ╭ top-left, ╮ top-right, ╯ bottom-right, ╰ bottom-left.
    let (down, right) = match cp {
        0x256D => (true, true),
        0x256E => (true, false),
        0x256F => (false, false),
        _ => (false, true),
    };
    // All box-drawing geometry lives on the cell centerlines: straight lines,
    // square corners and rounded corners must meet at the same (cx, cy) so
    // adjacent `─`/`│` cells connect seamlessly.
    let cx = w * 0.5;
    let cy = h * 0.5;
    let max_r = (cx.min(cy) - t * 0.5).max(0.0);
    let r = (w.min(h) * 0.35).min(max_r);
    let ccx = if right { cx + r } else { cx - r };
    let ccy = if down { cy + r } else { cy - r };
    let mut out = Vec::new();
    // Straight arms from the arc's tangent points to the cell edges.
    let (vy0, vy1) = if down { (cy + r, h) } else { (0.0, cy - r) };
    out.push(prim(cx - t * 0.5, vy0, t, (vy1 - vy0).max(0.0)));
    let (hx0, hx1) = if right { (cx + r, w) } else { (0.0, cx - r) };
    out.push(prim(hx0, cy - t * 0.5, (hx1 - hx0).max(0.0), t));
    // Quarter-circle arc sampled densely enough that adjacent squares overlap
    // (spacing <= 0.35 * t), avoiding gaps from sparse point sampling.
    let (a0, a1): (f32, f32) = match (down, right) {
        (true, true) => (-std::f32::consts::FRAC_PI_2, -std::f32::consts::PI),
        (true, false) => (-std::f32::consts::FRAC_PI_2, 0.0),
        (false, false) => (0.0, std::f32::consts::FRAC_PI_2),
        (false, true) => (std::f32::consts::FRAC_PI_2, std::f32::consts::PI),
    };
    let s = t.max(1.0);
    let arc_len = r * (a1 - a0).abs();
    let steps = ((arc_len / (s * 0.35)).ceil() as usize).clamp(8, 64);
    for i in 0..=steps {
        let tt = i as f32 / steps as f32;
        let ang = a0 + (a1 - a0) * tt;
        let px = (ccx + r * ang.cos()).clamp(s * 0.5, (w - s * 0.5).max(s * 0.5));
        let py = (ccy + r * ang.sin()).clamp(s * 0.5, (h - s * 0.5).max(s * 0.5));
        out.push(prim(px - s * 0.5, py - s * 0.5, s, s));
    }
    out
}

fn diagonal_prims(cp: u32, w: f32, h: f32, t: f32) -> Vec<Prim> {
    let mut out = Vec::new();
    let s = (t * 1.4).max(1.2);
    let steps = 11;
    let mut add = |x0: f32, y0: f32, x1: f32, y1: f32| {
        for i in 0..=steps {
            let tt = i as f32 / steps as f32;
            let px = (x0 + (x1 - x0) * tt).clamp(s * 0.5, w - s * 0.5);
            let py = (y0 + (y1 - y0) * tt).clamp(s * 0.5, h - s * 0.5);
            out.push(prim(px - s * 0.5, py - s * 0.5, s, s));
        }
    };
    if cp == 0x2571 || cp == 0x2573 {
        // upper right -> lower left
        add(w, 0.0, 0.0, h);
    }
    if cp == 0x2572 || cp == 0x2573 {
        // upper left -> lower right
        add(0.0, 0.0, w, h);
    }
    out
}

fn block_prims(cp: u32, w: f32, h: f32) -> Vec<Prim> {
    match cp {
        0x2580 => vec![prim(0.0, 0.0, w, h * 0.5)],
        0x2581..=0x2587 => {
            let n = (cp - 0x2580) as f32; // 1..7 eighths at the bottom
            let bh = h * n / 8.0;
            vec![prim(0.0, h - bh, w, bh)]
        }
        0x2588 => vec![prim(0.0, 0.0, w, h)],
        0x2589..=0x258F => {
            let n = (0x2590 - cp) as f32; // 7..1 eighths from the left
            vec![prim(0.0, 0.0, w * n / 8.0, h)]
        }
        0x2590 => vec![prim(w * 0.5, 0.0, w * 0.5, h)],
        0x2591..=0x2593 => {
            let alpha = match cp {
                0x2591 => 0.25,
                0x2592 => 0.5,
                _ => 0.75,
            };
            let mut p = prim(0.0, 0.0, w, h);
            p.alpha = alpha;
            vec![p]
        }
        0x2594 => vec![prim(0.0, 0.0, w, h / 8.0)],
        0x2595 => vec![prim(w * 7.0 / 8.0, 0.0, w / 8.0, h)],
        0x2596..=0x259F => {
            // Quadrants: bits 1=upper-left, 2=upper-right, 4=lower-left, 8=lower-right.
            let mask: u8 = match cp {
                0x2596 => 4,
                0x2597 => 8,
                0x2598 => 1,
                0x2599 => 1 | 4 | 8,
                0x259A => 1 | 8,
                0x259B => 1 | 2 | 4,
                0x259C => 1 | 2 | 8,
                0x259D => 2,
                0x259E => 2 | 4,
                _ => 2 | 4 | 8,
            };
            let hw = w * 0.5;
            let hh = h * 0.5;
            let mut out = Vec::new();
            if mask & 1 != 0 {
                out.push(prim(0.0, 0.0, hw, hh));
            }
            if mask & 2 != 0 {
                out.push(prim(hw, 0.0, hw, hh));
            }
            if mask & 4 != 0 {
                out.push(prim(0.0, hh, hw, hh));
            }
            if mask & 8 != 0 {
                out.push(prim(hw, hh, hw, hh));
            }
            out
        }
        _ => Vec::new(),
    }
}

/// Geometry for a single box-drawing/block character inside a cell at `(x, y)` of size `(w, h)`.
pub fn shapes(text: &str, x: f32, y: f32, w: f32, h: f32) -> Option<Vec<Prim>> {
    let mut chars = text.chars();
    let ch = chars.next()?;
    if chars.next().is_some() {
        return None;
    }
    let cp = ch as u32;
    if !is_box_cp(cp) {
        return None;
    }
    let w = w.max(1.0);
    let h = h.max(1.0);
    let local: Vec<Prim> = if (0x2580..=0x259F).contains(&cp) {
        block_prims(cp, w, h)
    } else if (0x256D..=0x2570).contains(&cp) {
        let t = (w.min(h) * 0.09).round().max(1.0);
        arc_prims(cp, w, h, t)
    } else if (0x2571..=0x2573).contains(&cp) {
        let t = (w.min(h) * 0.09).round().max(1.0);
        diagonal_prims(cp, w, h, t)
    } else {
        let (arms, pattern) = arms_for(cp).unwrap_or(([0, 0, 0, 0], 0));
        let t = (w.min(h) * 0.09).round().max(1.0);
        if pattern > 0 {
            let horizontal = arms[2] != 0 || arms[3] != 0;
            let style = if horizontal { arms[2] } else { arms[0] };
            dash_prims(horizontal, style, pattern, w, h, t)
        } else {
            box_line_prims(arms, w, h, t)
        }
    };
    Some(
        local
            .into_iter()
            .map(|p| Prim {
                x: p.x + x,
                y: p.y + y,
                ..p
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bounds(prims: &[Prim]) -> (f32, f32, f32, f32) {
        let min_x = prims.iter().map(|p| p.x).fold(f32::MAX, f32::min);
        let min_y = prims.iter().map(|p| p.y).fold(f32::MAX, f32::min);
        let max_x = prims.iter().map(|p| p.x + p.w).fold(0.0, f32::max);
        let max_y = prims.iter().map(|p| p.y + p.h).fold(0.0, f32::max);
        (min_x, min_y, max_x, max_y)
    }

    #[test]
    fn covers_every_box_and_block_codepoint() {
        assert!(is_box_char("─"));
        assert!(is_box_char("╬"));
        assert!(is_box_char("█"));
        assert!(is_box_char("░"));
        assert!(!is_box_char("A"));
        assert!(!is_box_char(""));
        assert!(!is_box_char("─A"));
        for cp in 0x2500..=0x259F {
            let ch = char::from_u32(cp).unwrap().to_string();
            let prims = shapes(&ch, 0.0, 0.0, 8.0, 16.0)
                .unwrap_or_else(|| panic!("no shapes for U+{cp:04X}"));
            assert!(!prims.is_empty(), "empty shapes for U+{cp:04X}");
            for p in &prims {
                assert!(
                    p.w > 0.0 && p.h > 0.0,
                    "degenerate prim for U+{cp:04X}: {p:?} in {prims:?}"
                );
                assert!(p.x >= -0.01 && p.y >= -0.01, "out of cell for U+{cp:04X}");
                assert!(
                    p.x + p.w <= 8.01 && p.y + p.h <= 16.01,
                    "out of cell for U+{cp:04X}"
                );
            }
        }
    }

    #[test]
    fn line_thickness_and_edge_coverage() {
        let l = shapes("─", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!(
            (l[0].x, l[0].w),
            (0.0, 8.0),
            "horizontal line spans the cell"
        );
        let h = shapes("━", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert!(h[0].h > l[0].h, "heavy line is thicker");
        let v = shapes("│", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(
            (v[0].y, v[0].h),
            (0.0, 16.0),
            "vertical line spans the cell"
        );
        let cross = shapes("┼", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert!(cross.len() >= 4);
        let (_, _, mx, _) = bounds(&cross);
        assert!((mx - 8.0).abs() < 0.01);
    }

    #[test]
    fn double_lines_dashes_and_corners() {
        let dbl = shapes("═", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(dbl.len(), 2);
        assert_eq!(dbl[0].w, 8.0);
        assert_eq!(dbl[1].w, 8.0);
        assert!(dbl[1].y > dbl[0].y);
        let corner = shapes("╔", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert!(corner.len() >= 4);
        assert!(bounds(&corner).2 <= 8.01);
        let dashes = shapes("┄", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(dashes.len(), 3);
        let dd = shapes("╌", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(dd.len(), 2);
    }

    #[test]
    fn blocks_quadrants_and_shades() {
        let full = shapes("█", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(full.len(), 1);
        assert_eq!((full[0].w, full[0].h), (8.0, 16.0));
        let upper = shapes("▀", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!((upper[0].y, upper[0].h), (0.0, 8.0));
        let left3 = shapes("▍", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert!((left3[0].w - 3.0).abs() < 0.01, "3/8 left block");
        let shade = shapes("░", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(shade.len(), 1);
        assert!((shade[0].alpha - 0.25).abs() < 0.001);
        let quad = shapes("▚", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(quad.len(), 2);
        let quad3 = shapes("▙", 0.0, 0.0, 8.0, 16.0).unwrap();
        assert_eq!(quad3.len(), 3);
    }

    #[test]
    fn arcs_and_diagonals_produce_geometry() {
        for ch in ["╭", "╮", "╯", "╰", "╱", "╲", "╳"] {
            let prims = shapes(ch, 0.0, 0.0, 8.0, 16.0).unwrap();
            assert!(prims.len() >= 4, "{ch} geometry");
        }
    }

    #[test]
    fn rounded_corners_align_with_cell_centerlines() {
        let (w, h, t) = (8.0_f32, 16.0_f32, 1.0_f32);
        let (cx, cy) = (w * 0.5, h * 0.5);
        // char, vertical arm goes down?, horizontal arm goes right?
        let cases = [
            ("╭", true, true),
            ("╮", true, false),
            ("╯", false, false),
            ("╰", false, true),
        ];
        let overlaps = |a: &Prim, b: &Prim| {
            a.x < b.x + b.w + 0.001
                && b.x < a.x + a.w + 0.001
                && a.y < b.y + b.h + 0.001
                && b.y < a.y + a.h + 0.001
        };
        for (ch, down, right) in cases {
            let prims = shapes(ch, 0.0, 0.0, w, h).unwrap();
            let vi = prims
                .iter()
                .position(|p| {
                    (p.x + p.w * 0.5 - cx).abs() < 0.01
                        && (p.w - t).abs() < 0.01
                        && (p.h - t).abs() > 0.05
                        && if down {
                            (p.y + p.h - h).abs() < 0.01
                        } else {
                            p.y.abs() < 0.01
                        }
                })
                .unwrap_or_else(|| {
                    panic!("{ch}: vertical arm must sit on x = w/2 and reach cell edge")
                });
            let hi = prims
                .iter()
                .position(|p| {
                    (p.y + p.h * 0.5 - cy).abs() < 0.01
                        && (p.h - t).abs() < 0.01
                        && (p.w - t).abs() > 0.05
                        && if right {
                            (p.x + p.w - w).abs() < 0.01
                        } else {
                            p.x.abs() < 0.01
                        }
                })
                .unwrap_or_else(|| {
                    panic!("{ch}: horizontal arm must sit on y = h/2 and reach cell edge")
                });
            let v = &prims[vi];
            let hp = &prims[hi];
            // The arc samples must overlap both arm tangent ends and each
            // other; otherwise a visible gap appears between the rounded
            // corner and adjacent cells.
            let mut meets_v = false;
            let mut meets_h = false;
            let mut arc_indices = Vec::new();
            for (i, prim) in prims.iter().enumerate() {
                if i == vi || i == hi {
                    continue;
                }
                arc_indices.push(i);
                if overlaps(prim, v) {
                    meets_v = true;
                }
                if overlaps(prim, hp) {
                    meets_h = true;
                }
            }
            assert!(meets_v, "{ch}: arc does not meet vertical centerline arm");
            assert!(meets_h, "{ch}: arc does not meet horizontal centerline arm");
            for pair in arc_indices.windows(2) {
                assert!(
                    overlaps(&prims[pair[0]], &prims[pair[1]]),
                    "{ch}: arc samples {} and {} leave a gap",
                    pair[0],
                    pair[1]
                );
            }
        }
    }
}
