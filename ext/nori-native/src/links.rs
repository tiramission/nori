//! External hyperlink policy for OSC 8 links (opened only after explicit Ctrl+Click confirmation).

pub const MAX_EXTERNAL_URL_LEN: usize = 2048;

fn has_forbidden_chars(s: &str) -> bool {
    s.chars().any(|c| {
        c.is_control() || c.is_whitespace() || matches!(c, '\u{7f}' | '"' | '<' | '>' | '`')
    })
}

/// Validates a URL before handing it to the OS browser/mail client.
/// Only absolute `http://`, `https://` and `mailto:` links are accepted.
pub fn validate_external_url(raw: &str) -> Result<(), String> {
    let url = raw.trim();
    if url.is_empty() {
        return Err("链接为空".into());
    }
    if url.len() > MAX_EXTERNAL_URL_LEN {
        return Err("链接过长（超过 2048 字节）".into());
    }
    if url.chars().any(|c| c.is_control() || c == '\u{7f}') {
        return Err("链接包含控制字符".into());
    }
    if url.starts_with("//") || url.starts_with("\\\\") {
        return Err("不支持打开网络路径或 UNC 路径".into());
    }
    let Some((scheme, rest)) = url.split_once(':') else {
        return Err("链接缺少协议（仅允许 http、https、mailto）".into());
    };
    let scheme_lower = scheme.to_ascii_lowercase();
    match scheme_lower.as_str() {
        "http" | "https" => {
            let Some(after) = rest.strip_prefix("//") else {
                return Err("http(s) 链接缺少 // 与主机名".into());
            };
            let authority = after.split(['/', '?', '#']).next().unwrap_or("");
            if authority.is_empty() || authority.contains('\\') || has_forbidden_chars(authority) {
                return Err("链接缺少有效的主机名".into());
            }
            let host_port = authority.rsplit('@').next().unwrap_or(authority);
            if host_port.is_empty() || host_port.starts_with(':') {
                return Err("链接缺少有效的主机名".into());
            }
            if host_port.starts_with('[') {
                let Some(end) = host_port.find(']') else {
                    return Err("IPv6 主机名格式无效".into());
                };
                if end <= 1 {
                    return Err("IPv6 主机名格式无效".into());
                }
            } else {
                let host = host_port.split(':').next().unwrap_or("");
                if host.is_empty() || host.starts_with('.') || host.ends_with('.') {
                    return Err("链接缺少有效的主机名".into());
                }
            }
            if has_forbidden_chars(&rest[2..]) {
                return Err("链接包含空白或非法字符".into());
            }
            Ok(())
        }
        "mailto" => {
            if has_forbidden_chars(rest) {
                return Err("邮件链接包含空白或非法字符".into());
            }
            let address = rest.split('?').next().unwrap_or("");
            if address.is_empty() || address.starts_with("//") {
                return Err("邮件链接缺少收件地址".into());
            }
            let Some((local, domain)) = address.rsplit_once('@') else {
                return Err("邮件链接缺少 @ 与域名".into());
            };
            if local.is_empty() || domain.is_empty() || domain.contains('/') {
                return Err("邮件地址格式无效".into());
            }
            Ok(())
        }
        _ => Err(format!(
            "不支持打开 {scheme_lower}: 链接（仅允许 http、https、mailto）"
        )),
    }
}

pub fn is_safe_external_url(raw: &str) -> bool {
    validate_external_url(raw).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_http_https_and_mailto() {
        assert!(is_safe_external_url("https://example.com/path?q=1#frag"));
        assert!(is_safe_external_url("http://localhost:8080/a"));
        assert!(is_safe_external_url("https://[::1]:443/x"));
        assert!(is_safe_external_url("https://user:pass@example.com/"));
        assert!(is_safe_external_url(
            "mailto:dev@example.com?subject=Hello%20Nori"
        ));
    }

    #[test]
    fn rejects_dangerous_or_malformed_urls() {
        for bad in [
            "",
            "file:///C:/Windows/System32/calc.exe",
            "javascript:alert(1)",
            "ms-settings:privacy",
            "ms-msdt:/id",
            "\\\\server\\share\\a.exe",
            "//example.com/x",
            "https://",
            "https:///path",
            "https://exa mple.com/",
            "https://example.com/a\nb",
            "mailto:",
            "mailto://x",
            "mailto:no-at-sign",
            "data:text/html,hi",
            "C:\\Windows\\notepad.exe",
        ] {
            assert!(!is_safe_external_url(bad), "must reject {bad:?}");
        }
        let long = format!("https://example.com/{}", "a".repeat(MAX_EXTERNAL_URL_LEN));
        assert!(!is_safe_external_url(&long));
    }
}
