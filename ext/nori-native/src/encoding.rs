//! Streaming PTY output decoding (UTF-8 / GBK CP936 / Auto) and input encoding.
//!
//! Auto mode keeps a sliding window of recent output bytes and scores how well it parses as
//! UTF-8 versus GBK (valid sequence ratio, replacement/control penalties and common-character
//! heuristics) with hysteresis so a dominant encoding does not flap between chunks. Bytes that
//! are unambiguously valid in only one encoding still decode as that encoding, which preserves
//! mixed UTF-8 + GBK output such as PowerShell's legacy helper output.

use encoding_rs::{Decoder, GBK, UTF_8};
use std::collections::VecDeque;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EncodingMode {
    Utf8,
    Gbk,
    Auto,
}

impl EncodingMode {
    pub fn label(&self) -> &'static str {
        match self {
            EncodingMode::Utf8 => "utf-8",
            EncodingMode::Gbk => "gbk",
            EncodingMode::Auto => "auto",
        }
    }

    pub fn from_str_loose(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "gbk" | "gb2312" | "cp936" | "936" => Self::Gbk,
            "utf8" | "utf-8" | "65001" => Self::Utf8,
            _ => Self::Auto,
        }
    }
}

/// Number of trailing bytes sampled for Auto-mode encoding scores.
const AUTO_WINDOW: usize = 512;
/// Score advantage the challenger must beat the current primary encoding by before switching.
const SWITCH_MARGIN: f32 = 30.0;

#[derive(Debug, Clone, Copy, PartialEq)]
struct WindowScores {
    utf8: f32,
    gbk: f32,
}

/// Decodes a stream of bytes into clean UTF-8 bytes for the VT parser, handling
/// multi-byte characters split across ReadFile chunks and Auto-mode encoding detection.
pub struct StreamDecoder {
    mode: EncodingMode,
    utf8: Decoder,
    gbk: Decoder,
    pending: Vec<u8>,
    window: VecDeque<u8>,
    /// Primary encoding chosen by the sliding-window score (Auto mode only).
    auto_primary: EncodingMode,
}

impl StreamDecoder {
    pub fn new(mode: EncodingMode) -> Self {
        Self {
            mode,
            utf8: UTF_8.new_decoder_without_bom_handling(),
            gbk: GBK.new_decoder_without_bom_handling(),
            pending: Vec::with_capacity(8),
            window: VecDeque::with_capacity(AUTO_WINDOW),
            auto_primary: EncodingMode::Utf8,
        }
    }

    pub fn decode(&mut self, chunk: &[u8], end_of_stream: bool) -> Vec<u8> {
        if self.mode == EncodingMode::Auto {
            self.push_window(chunk);
        }
        let mut input = std::mem::take(&mut self.pending);
        input.extend_from_slice(chunk);
        match self.mode {
            EncodingMode::Utf8 => decode_with(&mut self.utf8, &input, end_of_stream),
            EncodingMode::Gbk => decode_with(&mut self.gbk, &input, end_of_stream),
            EncodingMode::Auto => self.decode_auto(&input, end_of_stream),
        }
    }

    fn push_window(&mut self, chunk: &[u8]) {
        if self.window.len() + chunk.len() > AUTO_WINDOW {
            let drop_n = (self.window.len() + chunk.len() - AUTO_WINDOW).min(self.window.len());
            self.window.drain(..drop_n);
        }
        self.window.extend(chunk);
        while self.window.len() > AUTO_WINDOW {
            self.window.pop_front();
        }
    }

    fn update_auto_primary(&mut self) -> WindowScores {
        let sample: Vec<u8> = self.window.iter().copied().collect();
        let scores = score_sample(&sample);
        match self.auto_primary {
            EncodingMode::Gbk => {
                if scores.utf8 > scores.gbk + SWITCH_MARGIN {
                    self.auto_primary = EncodingMode::Utf8;
                }
            }
            _ => {
                if scores.gbk > scores.utf8 + SWITCH_MARGIN {
                    self.auto_primary = EncodingMode::Gbk;
                }
            }
        }
        scores
    }

    fn decode_auto(&mut self, input: &[u8], end: bool) -> Vec<u8> {
        self.update_auto_primary();
        let primary_gbk = self.auto_primary == EncodingMode::Gbk;
        let mut out: Vec<u8> = Vec::with_capacity(input.len());
        let mut i = 0;
        while i < input.len() {
            let b = input[i];
            if b < 0x80 {
                out.push(b);
                i += 1;
                continue;
            }
            let u_len = utf8_expected_len(b);
            let remaining = input.len() - i;
            // Complete valid UTF-8 sequence?
            let utf8_char: Option<(usize, char)> = if u_len > 1 && remaining >= u_len {
                std::str::from_utf8(&input[i..i + u_len])
                    .ok()
                    .and_then(|s| s.chars().next().map(|ch| (u_len, ch)))
            } else {
                None
            };
            if let Some((len, ch)) = utf8_char {
                // Valid 3/4-byte UTF-8 (CJK, emoji, symbols) is too specific to be a random GBK
                // pairing: always decode as UTF-8.
                if len >= 3 {
                    out.extend_from_slice(ch.to_string().as_bytes());
                    i += len;
                    continue;
                }
                // Ambiguous 2-byte UTF-8 vs 2-byte GBK: the window primary decides, except that
                // C1 controls / private-use characters yield to a printable reading.
                if let Some(g_ch) = gbk_pair_char(b, input[i + 1]) {
                    let use_gbk = if char_is_control(ch) {
                        char_is_common(g_ch)
                    } else if primary_gbk {
                        !char_is_control(g_ch)
                    } else {
                        false
                    };
                    if use_gbk {
                        out.extend_from_slice(g_ch.to_string().as_bytes());
                        i += 2;
                    } else if char_is_control(ch) {
                        out.extend_from_slice("\u{FFFD}".as_bytes());
                        i += len;
                    } else {
                        out.extend_from_slice(ch.to_string().as_bytes());
                        i += len;
                    }
                    continue;
                }
                if char_is_control(ch) {
                    out.extend_from_slice("\u{FFFD}".as_bytes());
                } else {
                    out.extend_from_slice(ch.to_string().as_bytes());
                }
                i += len;
                continue;
            }

            // UTF-8 is incomplete at the tail: hold for the next chunk unless GBK is primary
            // and a complete valid GBK pair already exists here.
            if u_len > 1 && remaining < u_len && !end {
                if primary_gbk && remaining >= 2 && gbk_pair_char(b, input[i + 1]).is_some() {
                    let g_ch = gbk_pair_char(b, input[i + 1]).unwrap_or('\u{FFFD}');
                    out.extend_from_slice(g_ch.to_string().as_bytes());
                    i += 2;
                    continue;
                }
                self.pending = input[i..].to_vec();
                break;
            }

            // Not valid UTF-8: try a GBK double-byte character.
            if (0x81..=0xFE).contains(&b) {
                if remaining >= 2 {
                    match gbk_pair_char(b, input[i + 1]) {
                        Some(g_ch) => {
                            out.extend_from_slice(g_ch.to_string().as_bytes());
                            i += 2;
                            continue;
                        }
                        None => {
                            out.extend_from_slice("\u{FFFD}".as_bytes());
                            i += 1;
                            continue;
                        }
                    }
                }
                if !end {
                    self.pending = input[i..].to_vec();
                    break;
                }
            }
            out.extend_from_slice("\u{FFFD}".as_bytes());
            i += 1;
        }
        if end && !self.pending.is_empty() {
            let rest = std::mem::take(&mut self.pending);
            for b in rest {
                if b < 0x80 {
                    out.push(b);
                } else {
                    out.extend_from_slice("\u{FFFD}".as_bytes());
                }
            }
        }
        out
    }
}

fn decode_with(dec: &mut Decoder, input: &[u8], last: bool) -> Vec<u8> {
    let max_out = (input.len() * 3 + 16).max(32);
    let mut out = vec![0u8; max_out];
    let mut result: Vec<u8> = Vec::with_capacity(max_out / 2);
    let mut offset = 0;
    loop {
        let (res, read, written, _) = dec.decode_to_utf8(&input[offset..], &mut out[..], last);
        offset += read;
        result.extend_from_slice(&out[..written]);
        if res == encoding_rs::CoderResult::InputEmpty {
            break;
        }
        if offset >= input.len() {
            break;
        }
        // Output too small (shouldn't happen at 3x capacity) -> loop continues.
    }

    result
}

fn utf8_expected_len(b: u8) -> usize {
    match b {
        0x00..=0x7F => 1,
        0xC2..=0xDF => 2,
        0xE0..=0xEF => 3,
        0xF0..=0xF4 => 4,
        _ => 0,
    }
}

fn gbk_pair_char(b1: u8, b2: u8) -> Option<char> {
    if !(0x81..=0xFE).contains(&b1) || !(0x40..=0xFE).contains(&b2) || b2 == 0x7F {
        return None;
    }
    let pair = [b1, b2];
    let (s, had_err) = GBK.decode_without_bom_handling(&pair);
    if had_err {
        return None;
    }
    let mut chars = s.chars();
    let ch = chars.next()?;
    if chars.next().is_some() || ch == '\u{FFFD}' {
        return None;
    }
    Some(ch)
}

fn char_is_control(ch: char) -> bool {
    let cp = ch as u32;
    ch.is_control() || (0x80..=0x9F).contains(&cp) || (0xE000..=0xF8FF).contains(&cp)
}

/// Common-character heuristic: CJK ideographs and CJK/fullwidth punctuation are typical in
/// terminal output; C1 controls and private-use code points are penalized.
fn char_quality(ch: char) -> f32 {
    let cp = ch as u32;
    if cp == 0xFFFD || ch.is_control() {
        return -4.0;
    }
    if (0xE000..=0xF8FF).contains(&cp) {
        return -2.0;
    }
    if (0x4E00..=0x9FFF).contains(&cp) || (0x3400..=0x4DBF).contains(&cp) {
        return 2.0;
    }
    if (0x3000..=0x303F).contains(&cp) || (0xFF00..=0xFFEF).contains(&cp) {
        return 1.5;
    }
    if (0x2500..=0x259F).contains(&cp) {
        return 0.8;
    }
    if (0x80..=0x9F).contains(&cp) {
        return -4.0;
    }
    if (0xA0..=0x7FF).contains(&cp) {
        return 0.6;
    }
    if cp >= 0x1F000 {
        return 1.0;
    }
    0.8
}

fn char_is_common(ch: char) -> bool {
    char_quality(ch) >= 0.6
}

/// Scores a raw byte sample independently as UTF-8 and as GBK:
/// `100 * valid_byte_ratio + 8 * average_char_quality - 80 * control_unit_ratio`.
fn score_sample(sample: &[u8]) -> WindowScores {
    if sample.is_empty() {
        return WindowScores {
            utf8: 0.0,
            gbk: 0.0,
        };
    }
    let total = sample.len() as f32;

    let mut u_valid_bytes = 0usize;
    let mut u_units = 0usize;
    let mut u_qual = 0.0f32;
    let mut u_control = 0usize;
    let mut i = 0usize;
    while i < sample.len() {
        let b = sample[i];
        if b < 0x80 {
            u_valid_bytes += 1;
            u_units += 1;
            u_qual += 0.5;
            i += 1;
            continue;
        }
        let u_len = utf8_expected_len(b);
        if u_len > 1
            && i + u_len <= sample.len()
            && let Ok(s) = std::str::from_utf8(&sample[i..i + u_len])
            && let Some(ch) = s.chars().next()
        {
            u_valid_bytes += u_len;
            u_units += 1;
            if char_is_control(ch) {
                u_control += 1;
            } else {
                u_qual += char_quality(ch);
            }
            i += u_len;
            continue;
        }
        i += 1;
    }

    let mut g_valid_bytes = 0usize;
    let mut g_units = 0usize;
    let mut g_qual = 0.0f32;
    let mut g_control = 0usize;
    let mut j = 0usize;
    while j < sample.len() {
        let b = sample[j];
        if b < 0x80 {
            g_valid_bytes += 1;
            g_units += 1;
            g_qual += 0.5;
            j += 1;
            continue;
        }
        if j + 1 < sample.len()
            && let Some(ch) = gbk_pair_char(b, sample[j + 1])
        {
            g_valid_bytes += 2;
            g_units += 1;
            if char_is_control(ch) {
                g_control += 1;
            } else {
                g_qual += char_quality(ch);
            }
            j += 2;
            continue;
        }
        j += 1;
    }

    let u_common = u_qual / u_units.max(1) as f32;
    let g_common = g_qual / g_units.max(1) as f32;
    let u_control_ratio = u_control as f32 / u_units.max(1) as f32;
    let g_control_ratio = g_control as f32 / g_units.max(1) as f32;
    WindowScores {
        utf8: 100.0 * (u_valid_bytes as f32 / total) + 8.0 * u_common - 80.0 * u_control_ratio,
        gbk: 100.0 * (g_valid_bytes as f32 / total) + 8.0 * g_common - 80.0 * g_control_ratio,
    }
}

/// Encode UTF-8 text (typed by user or pasted) into PTY input bytes for profile encoding.
pub fn encode_input(text: &str, mode: EncodingMode) -> Vec<u8> {
    match mode {
        EncodingMode::Utf8 | EncodingMode::Auto => text.as_bytes().to_vec(),
        EncodingMode::Gbk => {
            let (cow, _, _) = GBK.encode(text);
            cow.into_owned()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gbk_bytes(text: &str) -> Vec<u8> {
        let (cow, _, _) = GBK.encode(text);
        cow.into_owned()
    }

    #[test]
    fn utf8_split_across_chunks_preserves_cjk() {
        let mut d = StreamDecoder::new(EncodingMode::Utf8);
        let bytes = "你好世界".as_bytes();
        let mut out = Vec::new();
        for b in bytes {
            out.extend(d.decode(&[*b], false));
        }
        out.extend(d.decode(&[], true));
        assert_eq!(String::from_utf8(out).unwrap(), "你好世界");
    }

    #[test]
    fn gbk_cp936_split_and_labels_decode_correctly() {
        let gbk_bytes = [0xD6, 0xD0, 0xCE, 0xC4, 0xB2, 0xE2, 0xCA, 0xD4]; // 中文测试
        let mut d = StreamDecoder::new(EncodingMode::Gbk);
        let mut all = Vec::new();
        for b in &gbk_bytes {
            all.extend(d.decode(&[*b], false));
        }
        all.extend(d.decode(&[], true));
        assert_eq!(String::from_utf8(all).unwrap(), "中文测试");

        let mask_gbk = [0xD7, 0xD3, 0xCD, 0xF8, 0xD1, 0xDA, 0xC2, 0xEB];
        let mut d2 = StreamDecoder::new(EncodingMode::Gbk);
        let out = d2.decode(&mask_gbk, false);
        assert_eq!(String::from_utf8(out).unwrap(), "子网掩码");
    }

    #[test]
    fn gbk_trail_byte_with_csi_like_value_never_leaks_to_vt() {
        let mut found: Option<[u8; 2]> = None;
        for hi in 0x81u8..=0xFE {
            for lo in [0x5B_u8, 0x40, 0x7E] {
                let pair = [hi, lo];
                let (s, _, had_err) = GBK.decode(&pair);
                if !had_err && !s.starts_with('\u{FFFD}') {
                    found = Some(pair);
                    break;
                }
            }
            if found.is_some() {
                break;
            }
        }
        let pair = found.expect("some GBK pair has trail 0x5B");
        let mut d = StreamDecoder::new(EncodingMode::Gbk);
        let out = d.decode(&pair, true);
        let s = String::from_utf8(out).unwrap();
        assert!(
            !s.contains('['),
            "GBK trail byte leaked '[' into UTF-8 stream: {s:?}"
        );
        assert_eq!(s.chars().count(), 1);
    }

    #[test]
    fn auto_mode_handles_mixed_utf8_and_gbk() {
        let mut d = StreamDecoder::new(EncodingMode::Auto);
        let mut bytes = b"PS C:\\> ".to_vec();
        bytes.extend("中文".as_bytes());
        bytes.extend_from_slice(&[0xD7, 0xD3, 0xCD, 0xF8]);
        let out = d.decode(&bytes, true);
        let s = String::from_utf8(out).unwrap();
        assert!(s.contains("PS C:\\> "), "got {s:?}");
        assert!(s.contains("中文"), "got {s:?}");
        assert!(s.contains("子网"), "got {s:?}");
    }

    #[test]
    fn auto_window_scores_pure_gbk_and_utf8_streams() {
        let text = "中文测试：子网掩码与路由表，第一行输出。";
        let mut gbk = StreamDecoder::new(EncodingMode::Auto);
        let bytes = gbk_bytes(text);
        let mut out = Vec::new();
        for chunk in bytes.chunks(3) {
            out.extend(gbk.decode(chunk, false));
        }
        out.extend(gbk.decode(&[], true));
        assert_eq!(String::from_utf8(out).unwrap(), text);
        assert_eq!(gbk.auto_primary, EncodingMode::Gbk);

        let mut utf8 = StreamDecoder::new(EncodingMode::Auto);
        let utf8_text = "café naïve — 中文输出 ✨";
        let bytes = utf8_text.as_bytes();
        let mut out = Vec::new();
        for chunk in bytes.chunks(2) {
            out.extend(utf8.decode(chunk, false));
        }
        out.extend(utf8.decode(&[], true));
        assert_eq!(String::from_utf8(out).unwrap(), utf8_text);
        assert_eq!(utf8.auto_primary, EncodingMode::Utf8);
    }

    #[test]
    fn auto_ambiguous_pair_follows_window_primary() {
        // U+4E2D U+6587 + the GBK pair 0xC2 0xA1 (隆) in a GBK-dominated stream.
        let mut gbk = StreamDecoder::new(EncodingMode::Auto);
        let mut bytes = gbk_bytes("中文");
        bytes.extend_from_slice(&[0xC2, 0xA1]);
        bytes.extend(gbk_bytes("测试"));
        let out = gbk.decode(&bytes, true);
        assert_eq!(String::from_utf8(out).unwrap(), "中文隆测试");
        assert_eq!(gbk.auto_primary, EncodingMode::Gbk);

        // Same ambiguous bytes after UTF-8 Chinese text stay UTF-8 (¡).
        let mut utf8 = StreamDecoder::new(EncodingMode::Auto);
        let mut bytes = "中文".as_bytes().to_vec();
        bytes.extend_from_slice(&[0xC2, 0xA1]);
        bytes.extend("输出".as_bytes());
        let out = utf8.decode(&bytes, true);
        assert_eq!(String::from_utf8(out).unwrap(), "中文¡输出");
        assert_eq!(utf8.auto_primary, EncodingMode::Utf8);
    }

    #[test]
    fn auto_mixed_output_is_chunk_boundary_independent() {
        let mut bytes = b"PS C:\\> ".to_vec();
        bytes.extend("中文".as_bytes());
        bytes.extend(gbk_bytes("子网"));
        bytes.extend("混合".as_bytes());
        bytes.extend(gbk_bytes("测试"));
        let expected = {
            let mut d = StreamDecoder::new(EncodingMode::Auto);
            String::from_utf8(d.decode(&bytes, true)).unwrap()
        };
        for size in [1usize, 2, 3, 5, 7, 11] {
            let mut d = StreamDecoder::new(EncodingMode::Auto);
            let mut out = Vec::new();
            for chunk in bytes.chunks(size) {
                out.extend(d.decode(chunk, false));
            }
            out.extend(d.decode(&[], true));
            assert_eq!(
                String::from_utf8(out).unwrap(),
                expected,
                "chunk size {size}"
            );
        }
        assert!(expected.contains("中文"));
        assert!(expected.contains("子网"));
        assert!(expected.contains("混合"));
        assert!(expected.contains("测试"));
    }

    #[test]
    fn auto_primary_does_not_flap_on_long_gbk_and_invalid_bytes_are_replaced() {
        let text = "终端输出：第一行、第二行、第三行、第四行。".repeat(40);
        let bytes = gbk_bytes(&text);
        let mut d = StreamDecoder::new(EncodingMode::Auto);
        let mut transitions = 0usize;
        let mut last = d.auto_primary;
        let mut out = Vec::new();
        for chunk in bytes.chunks(4) {
            out.extend(d.decode(chunk, false));
            if d.auto_primary != last {
                transitions += 1;
                last = d.auto_primary;
            }
        }
        out.extend(d.decode(&[], true));
        assert_eq!(String::from_utf8(out).unwrap(), text);
        assert_eq!(last, EncodingMode::Gbk);
        assert!(transitions <= 1, "primary flapped {transitions} times");

        let mut bad = StreamDecoder::new(EncodingMode::Auto);
        let out = bad.decode(&[b'A', 0xFF, 0x80, b'B'], true);
        let s = String::from_utf8(out.clone()).unwrap();
        assert!(s.contains('A') && s.contains('B'), "got {s:?}");
        assert!(out.windows(3).any(|w| w == "\u{FFFD}".as_bytes()));
    }

    #[test]
    fn encode_input_gbk_and_utf8() {
        assert_eq!(encode_input("ab", EncodingMode::Utf8), b"ab");
        let gbk = encode_input("中", EncodingMode::Gbk);
        assert_eq!(gbk, vec![0xD6, 0xD0]);
        assert_eq!(
            encode_input("中", EncodingMode::Utf8),
            "中".as_bytes().to_vec()
        );
    }
}
