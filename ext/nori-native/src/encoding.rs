//! Streaming PTY output decoding (UTF-8 / GBK CP936 / Auto) and input encoding.

use encoding_rs::{Decoder, GBK, UTF_8};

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

/// Decodes a stream of bytes into clean UTF-8 bytes for the VT parser, handling
/// multi-byte characters split across ReadFile chunks via encoding_rs incremental decoders.
pub struct StreamDecoder {
    mode: EncodingMode,
    utf8: Decoder,
    gbk: Decoder,
    pending: Vec<u8>,
}

impl StreamDecoder {
    pub fn new(mode: EncodingMode) -> Self {
        Self {
            mode,
            utf8: UTF_8.new_decoder_without_bom_handling(),
            gbk: GBK.new_decoder_without_bom_handling(),
            pending: Vec::with_capacity(8),
        }
    }

    pub fn decode(&mut self, chunk: &[u8], end_of_stream: bool) -> Vec<u8> {
        let mut input = std::mem::take(&mut self.pending);
        input.extend_from_slice(chunk);
        match self.mode {
            EncodingMode::Utf8 => decode_with(&mut self.utf8, &input, end_of_stream),
            EncodingMode::Gbk => decode_with(&mut self.gbk, &input, end_of_stream),
            EncodingMode::Auto => self.decode_auto(&input, end_of_stream),
        }
    }

    fn decode_auto(&mut self, input: &[u8], end: bool) -> Vec<u8> {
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
            if u_len > 1 {
                if i + u_len <= input.len() {
                    if let Ok(s) = std::str::from_utf8(&input[i..i + u_len]) {
                        out.extend_from_slice(s.as_bytes());
                        i += u_len;
                        continue;
                    }
                    // Not valid UTF-8 sequence of full expected length -> try GBK character.
                    if !self.emit_gbk_char(input, &mut i, &mut out, end) {
                        i += 1;
                    }
                    continue;
                } else if !end {
                    // Incomplete at tail. Could it be a complete 2-byte GBK char that starts like 3-byte UTF-8?
                    // E.g. GBK lead 0xD6 (UTF-8 2-byte expected) + trail 0xD0 -> u_len=2, len sufficient, falls above.
                    // Only 3/4-byte UTF-8 lead at tail holds. Hold to next chunk for UTF-8 completion.
                    self.pending = input[i..].to_vec();
                    break;
                }
            }
            // Lead is not valid UTF-8 start (0x80..0xC1 or 0xF5..0xFF): definitely GBK or invalid byte.
            if !self.emit_gbk_char(input, &mut i, &mut out, end) {
                out.extend_from_slice("\u{FFFD}".as_bytes());
                i += 1;
            }
        }
        if end && !self.pending.is_empty() {
            let rest = std::mem::take(&mut self.pending);
            let (s, _) = UTF_8.decode_without_bom_handling(&rest);
            out.extend_from_slice(s.as_bytes());
        }
        out
    }

    /// Emits one GBK character at `*i` into `out`, advancing `*i` by consumed bytes.
    /// Returns false if there aren't enough bytes yet (caller may hold pending) or byte isn't valid GBK lead.
    fn emit_gbk_char(&mut self, input: &[u8], i: &mut usize, out: &mut Vec<u8>, end: bool) -> bool {
        let b = input[*i];
        if !(0x81..=0xFE).contains(&b) {
            return false;
        }
        if *i + 1 >= input.len() {
            if !end {
                self.pending = input[*i..].to_vec();
                *i = input.len();
                return true;
            }
            return false;
        }
        let pair = [input[*i], input[*i + 1]];
        let (s, had_err) = GBK.decode_without_bom_handling(&pair);
        if had_err {
            return false;
        }
        out.extend_from_slice(s.as_bytes());
        *i += 2;
        true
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
