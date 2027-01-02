//! System integration: shell profile detection (pwsh / powershell / cmd / WSL),
//! per-user Explorer context menu (`HKCU` only), MSIX detection, version & diagnostics,
//! font stack probing and IME candidate window geometry. Never elevates, never posts
//! notifications, never modifies user trust stores.

use crate::config::Profile;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn last_ime_anchor_slot() -> &'static std::sync::Mutex<Option<[f32; 4]>> {
    static SLOT: std::sync::OnceLock<std::sync::Mutex<Option<[f32; 4]>>> =
        std::sync::OnceLock::new();
    SLOT.get_or_init(|| std::sync::Mutex::new(None))
}

fn anchor_json_value() -> serde_json::Value {
    let g = last_ime_anchor_slot()
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    match *g {
        Some([x, y, w, h]) => serde_json::json!({ "x": x, "y": y, "w": w, "h": h }),
        None => serde_json::Value::Null,
    }
}

#[cfg(windows)]
fn hidden_command(program: &str) -> std::process::Command {
    use std::os::windows::process::CommandExt;
    let mut cmd = std::process::Command::new(program);
    cmd.creation_flags(CREATE_NO_WINDOW)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());
    cmd
}

#[cfg(not(windows))]
fn hidden_command(program: &str) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    cmd.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());
    cmd
}

pub fn exe_path() -> PathBuf {
    std::env::current_exe().unwrap_or_else(|_| PathBuf::from("Nori.exe"))
}

pub fn exe_dir() -> PathBuf {
    exe_path()
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."))
}

fn find_on_path(exe: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        if dir.as_os_str().is_empty() {
            continue;
        }
        let candidate = dir.join(exe);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn path_str(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// Runs `wsl.exe -l -q` with strict process and pipe timeouts so missing-WSL stubs or inherited
/// pipe handles can never hang shell detection, startup or CI.
fn bounded_wsl_list_stdout() -> Option<Vec<u8>> {
    use std::io::Read;
    use std::process::Stdio;
    use std::time::Duration;

    let mut cmd = hidden_command("wsl.exe");
    cmd.args(["-l", "-q"]).stderr(Stdio::null());
    let mut child = cmd.spawn().ok()?;
    let pid = child.id();
    let mut out_pipe = child.stdout.take()?;
    let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
    std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = out_pipe.read_to_end(&mut buf);
        let _ = tx.send(buf);
    });

    let start = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                if !status.success() {
                    return None;
                }
                break;
            }
            Ok(None) => {
                if start.elapsed() > Duration::from_millis(1500) {
                    kill_tree_hidden(pid);
                    return None;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(_) => return None,
        }
    }
    rx.recv_timeout(Duration::from_millis(600)).ok()
}

#[cfg(windows)]
fn kill_tree_hidden(pid: u32) {
    let _ = hidden_command("taskkill.exe")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status();
}

#[cfg(not(windows))]
fn kill_tree_hidden(_pid: u32) {}

/// Pure profile probing: PowerShell 7 (`pwsh.exe`) first, Windows PowerShell, Command Prompt,
/// then installed WSL distributions via hidden `wsl.exe -l -q` (UTF-16LE output).
pub fn detect_profiles() -> Vec<Profile> {
    let mut profiles: Vec<Profile> = Vec::new();

    let mut pwsh_path: Option<String> = find_on_path("pwsh.exe").map(|p| path_str(&p));
    if pwsh_path.is_none() {
        let program_files =
            std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
        let candidates = [
            format!("{program_files}\\PowerShell\\7\\pwsh.exe"),
            format!("{program_files}\\PowerShell\\7-preview\\pwsh.exe"),
        ];
        for c in candidates {
            if Path::new(&c).is_file() {
                pwsh_path = Some(c);
                break;
            }
        }
    }
    if let Some(pwsh) = pwsh_path {
        profiles.push(Profile {
            id: "powershell-7".into(),
            name: "PowerShell 7".into(),
            command: pwsh,
            args: Vec::new(),
            cwd: None,
            env: BTreeMap::new(),
            encoding: "utf8".into(),
            icon: "powershell".into(),
        });
    }

    let winps = std::env::var("SystemRoot")
        .ok()
        .map(|root| format!("{root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"))
        .filter(|p| Path::new(p).is_file())
        .or_else(|| find_on_path("powershell.exe").map(|p| path_str(&p)));
    if let Some(winps_cmd) = winps {
        profiles.push(Profile {
            id: "powershell".into(),
            name: "Windows PowerShell".into(),
            command: winps_cmd,
            args: Vec::new(),
            cwd: None,
            env: BTreeMap::new(),
            encoding: "auto".into(),
            icon: "powershell".into(),
        });
    }

    let comspec = std::env::var("ComSpec")
        .ok()
        .filter(|p| Path::new(p).is_file())
        .or_else(|| find_on_path("cmd.exe").map(|p| path_str(&p)))
        .unwrap_or_else(|| "cmd.exe".to_string());
    profiles.push(Profile {
        id: "cmd".into(),
        name: "Command Prompt".into(),
        command: comspec,
        args: Vec::new(),
        cwd: None,
        env: BTreeMap::new(),
        encoding: "auto".into(),
        icon: "cmd".into(),
    });

    // WSL distributions (optional; wsl.exe may be missing or spawn stub children holding stdout open).
    // Bound both process lifetime and pipe-read lifetime so startup/tests never block on WSL stubs.
    let wsl_stdout = bounded_wsl_list_stdout();
    if let Some(bytes) = wsl_stdout
        && bytes.len() >= 4
    {
        let u16s: Vec<u16> = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        let decoded = String::from_utf16_lossy(&u16s);
        let mut seen: Vec<String> = Vec::new();
        for line in decoded.lines() {
            let distro = line.trim_matches(|c: char| c == '\0' || c.is_whitespace());
            if distro.is_empty()
                || distro.chars().any(|c| c.is_control())
                || distro.starts_with("Windows Subsystem")
                || distro.starts_with("适用于")
                || distro.contains("wsl.exe")
                || distro.contains("http")
            {
                continue;
            }
            if seen.iter().any(|s: &String| s.eq_ignore_ascii_case(distro)) || seen.len() >= 16 {
                continue;
            }
            seen.push(distro.to_string());
        }
        for d in seen {
            let slug: String = d
                .chars()
                .map(|c| {
                    if c.is_ascii_alphanumeric() {
                        c.to_ascii_lowercase()
                    } else {
                        '-'
                    }
                })
                .collect();
            profiles.push(Profile {
                id: format!("wsl-{slug}"),
                name: format!("WSL: {d}"),
                command: "wsl.exe".into(),
                args: vec!["-d".into(), d.clone()],
                cwd: None,
                env: BTreeMap::new(),
                encoding: "utf8".into(),
                icon: "wsl".into(),
            });
        }
    }

    profiles
}

/// Whether running inside an MSIX package container.
pub fn is_msix_package() -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
        let mut len: u32 = 0;
        let err = unsafe { GetCurrentPackageFullName(&mut len, None) };
        // ERROR_INSUFFICIENT_BUFFER (122) with non-zero length means a package identity exists.
        err.0 == 122 && len > 0
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Package family name when running with MSIX package identity (None outside a package).
pub fn package_family_name() -> Option<String> {
    #[cfg(windows)]
    {
        use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;
        use windows::core::PWSTR;
        unsafe {
            let mut len: u32 = 0;
            let err = GetCurrentPackageFamilyName(&mut len, None);
            if err.0 != 122 || len == 0 {
                return None;
            }
            let mut buf = vec![0u16; len as usize];
            let err = GetCurrentPackageFamilyName(&mut len, Some(PWSTR(buf.as_mut_ptr())));
            if err.0 != 0 {
                return None;
            }
            let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            String::from_utf16(&buf[..end]).ok()
        }
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Application version: `NORI_CURRENT_VERSION` test override, else `<exe>/nsh/app.json` `"version"`,
/// else Cargo package version.
pub fn app_version() -> String {
    if let Ok(v) = std::env::var("NORI_CURRENT_VERSION")
        && !v.trim().is_empty()
    {
        return v.trim().to_string();
    }
    let dir = exe_dir();
    for candidate in [dir.join("nsh").join("app.json"), dir.join("app.json")] {
        if let Ok(content) = std::fs::read_to_string(&candidate)
            && let Ok(v) = serde_json::from_str::<serde_json::Value>(&content)
            && let Some(ver) = v.get("version").and_then(|x| x.as_str())
            && !ver.trim().is_empty()
        {
            return ver.to_string();
        }
    }
    env!("CARGO_PKG_VERSION").to_string()
}

/// Windows build number from `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion`
/// (`CurrentBuildNumber`); `None` on non-Windows or if the value is unreadable.
pub fn windows_build_number() -> Option<u32> {
    #[cfg(windows)]
    {
        let s = regops::get_string(
            windows::Win32::System::Registry::HKEY_LOCAL_MACHINE,
            r"SOFTWARE\Microsoft\Windows NT\CurrentVersion",
            Some("CurrentBuildNumber"),
        )?;
        s.trim().parse::<u32>().ok()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// NSH's system window backdrop (`backdrop: "window" | "sidebar"` -> DWM
/// `DWMWA_SYSTEMBACKDROP_TYPE` Mica / Mica Alt) requires Windows 11 build 22621+.
/// Below that NSH leaves the window opaque, so the settings UI disables the
/// material choices instead of pretending they apply.
pub fn window_backdrop_supported() -> bool {
    windows_build_number().is_some_and(|b| b >= 22_621)
}

/// Parses `--cwd <dir>` or `--cwd=<dir>` from command-line arguments.
pub fn parse_launch_cwd_from<I: Iterator<Item = String>>(mut args: I) -> Option<String> {
    while let Some(arg) = args.next() {
        if arg == "--cwd" {
            if let Some(val) = args.next() {
                let p = val.trim().trim_matches('"');
                if !p.is_empty() && Path::new(p).is_dir() {
                    return Some(p.to_string());
                }
            }
        } else if let Some(val) = arg.strip_prefix("--cwd=") {
            let p = val.trim().trim_matches('"');
            if !p.is_empty() && Path::new(p).is_dir() {
                return Some(p.to_string());
            }
        }
    }
    None
}

pub fn initial_launch_cwd() -> Option<String> {
    parse_launch_cwd_from(std::env::args().skip(1))
}

// ---- HKCU Explorer "Open in Nori" context menu ----

const EXPLORER_MENU_KEYS: [&str; 3] = [
    "Software\\Classes\\Directory\\shell\\Nori",
    "Software\\Classes\\Directory\\Background\\shell\\Nori",
    "Software\\Classes\\Drive\\shell\\Nori",
];

#[cfg(windows)]
mod regops {
    use windows::Win32::System::Registry::*;
    use windows::core::PCWSTR;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn set_string(
        hkey: windows::Win32::System::Registry::HKEY,
        subkey: &str,
        value_name: Option<&str>,
        data: &str,
    ) -> Result<(), String> {
        let sk = wide(subkey);
        let mut out_h = windows::Win32::System::Registry::HKEY::default();
        let err = unsafe {
            RegCreateKeyExW(
                hkey,
                PCWSTR(sk.as_ptr()),
                None,
                PCWSTR::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                None,
                &mut out_h,
                None,
            )
        };
        if err.0 != 0 {
            return Err(format!("RegCreateKeyExW failed: {}", err.0));
        }
        let name_wide = value_name.map(wide);
        let name_ptr = match &name_wide {
            Some(n) => PCWSTR(n.as_ptr()),
            None => PCWSTR::null(),
        };
        let data_w = wide(data);
        let bytes: Vec<u8> = data_w.iter().flat_map(|u| u.to_le_bytes()).collect();
        let set_err = unsafe { RegSetValueExW(out_h, name_ptr, None, REG_SZ, Some(&bytes)) };
        unsafe {
            let _ = RegCloseKey(out_h);
        }
        if set_err.0 != 0 {
            Err(format!("RegSetValueExW failed: {}", set_err.0))
        } else {
            Ok(())
        }
    }

    pub fn get_string(
        hkey: windows::Win32::System::Registry::HKEY,
        subkey: &str,
        value_name: Option<&str>,
    ) -> Option<String> {
        let sk = wide(subkey);
        let mut h = windows::Win32::System::Registry::HKEY::default();
        let err = unsafe { RegOpenKeyExW(hkey, PCWSTR(sk.as_ptr()), None, KEY_READ, &mut h) };
        if err.0 != 0 {
            return None;
        }
        let name_wide = value_name.map(wide);
        let name_ptr = match &name_wide {
            Some(n) => PCWSTR(n.as_ptr()),
            None => PCWSTR::null(),
        };
        let mut size: u32 = 0;
        let q1 = unsafe { RegQueryValueExW(h, name_ptr, None, None, None, Some(&mut size)) };
        if q1.0 != 0 || size == 0 {
            unsafe {
                let _ = RegCloseKey(h);
            }
            return None;
        }
        let mut buf = vec![0u8; size as usize];
        let q2 = unsafe {
            RegQueryValueExW(
                h,
                name_ptr,
                None,
                None,
                Some(buf.as_mut_ptr()),
                Some(&mut size),
            )
        };
        unsafe {
            let _ = RegCloseKey(h);
        }
        if q2.0 != 0 {
            return None;
        }
        let u16s: Vec<u16> = buf
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        let s = String::from_utf16_lossy(&u16s);
        Some(s.trim_end_matches('\0').to_string())
    }

    pub fn delete_key_tree(
        hkey: windows::Win32::System::Registry::HKEY,
        subkey: &str,
    ) -> Result<(), String> {
        let cmd_sk = wide(&format!("{subkey}\\command"));
        unsafe {
            let _ = RegDeleteKeyW(hkey, PCWSTR(cmd_sk.as_ptr()));
        }
        let sk = wide(subkey);
        let err = unsafe { RegDeleteKeyW(hkey, PCWSTR(sk.as_ptr())) };
        if err.0 == 0 || err.0 == 2 {
            Ok(())
        } else {
            Err(format!("RegDeleteKeyW failed: {}", err.0))
        }
    }
}

pub fn explorer_menu_enabled() -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::System::Registry::HKEY_CURRENT_USER;
        let dir_ok = regops::get_string(
            HKEY_CURRENT_USER,
            "Software\\Classes\\Directory\\shell\\Nori\\command",
            None,
        )
        .is_some();
        let bg_ok = regops::get_string(
            HKEY_CURRENT_USER,
            "Software\\Classes\\Directory\\Background\\shell\\Nori\\command",
            None,
        )
        .is_some();
        dir_ok && bg_ok
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Enables/disables "Open in Nori" in Explorer's context menu under HKCU (no admin, no PATH changes).
pub fn set_explorer_menu(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::System::Registry::HKEY_CURRENT_USER;
        if is_msix_package() {
            return Err(
                "MSIX 包通过应用清单提供 Windows 11 新式右键菜单，不写入 HKCU 注册表".into(),
            );
        }
        if enabled {
            let exe = exe_path();
            let exe_quoted = format!("\"{}\"", exe.to_string_lossy());
            let icon_val = format!("{},0", exe_quoted);
            for (idx, key) in EXPLORER_MENU_KEYS.iter().enumerate() {
                let cmd = if idx == 1 {
                    format!("{exe_quoted} --cwd \"%V\"")
                } else {
                    format!("{exe_quoted} --cwd \"%1\"")
                };
                regops::set_string(HKEY_CURRENT_USER, key, None, "Open in Nori")?;
                regops::set_string(HKEY_CURRENT_USER, key, Some("Icon"), &icon_val)?;
                regops::set_string(HKEY_CURRENT_USER, &format!("{key}\\command"), None, &cmd)?;
            }
            Ok(())
        } else {
            for key in EXPLORER_MENU_KEYS {
                regops::delete_key_tree(HKEY_CURRENT_USER, key)?;
            }
            Ok(())
        }
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        Ok(())
    }
}

#[derive(Clone, Debug, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FontFamilyInfo {
    pub family: String,
    pub monospace: bool,
}

/// Pure font family filter for symbol / icon / music-notation families that make
/// poor terminal text faces (and confuse a font picker). Pure for cross-platform tests.
fn is_symbol_or_icon_family(name: &str) -> bool {
    let l = name.trim().to_ascii_lowercase();
    if l.is_empty() || name.trim_start().starts_with('@') {
        return true;
    }
    l.starts_with("wingdings")
        || l.starts_with("webdings")
        || l.starts_with("marlett")
        || l == "symbol"
        || l == "segoe ui symbol"
        || l == "bookshelf symbol 7"
        || l == "mt extra"
        || l.contains("icons")
        || l.contains("mdl2")
        || l.contains("font awesome")
        || l.contains("fontawesome")
        || l.contains("material symbols")
        || l.contains("material icons")
        || l.contains("octicons")
        || l.contains("codicons")
        || l.contains("glyphicons")
        || l.contains("devicons")
        || l.contains("dingbat")
        || l.contains("symbols nerd font")
        || l == "segoe ui emoji"
        || l.starts_with("noto music")
        || l.starts_with("noto sans symbols")
        || l.starts_with("noto serif symbols")
        || l.contains("bravura")
        || l.contains("brontide")
}

/// Name-based monospace hint complementing `IDWriteFont1::IsMonospacedFont`.
/// Token-based so `Monotype Corsiva` is NOT mistaken for a monospace font by `"mono"`.
fn has_monospace_family_name(name: &str) -> bool {
    let l = name.trim().to_ascii_lowercase();
    if matches!(
        l.as_str(),
        "simsun"
            | "nsimsun"
            | "simhei"
            | "ms gothic"
            | "ms mincho"
            | "mingliu"
            | "fixedsys"
            | "宋体"
            | "新宋体"
            | "黑体"
    ) {
        return true;
    }
    l.split(|c: char| !c.is_alphanumeric())
        .any(|tok| tok == "mono" || tok == "monospace" || tok == "fixed" || tok == "fixedsys")
}

fn preferred_mono_rank(name: &str) -> usize {
    const PREFERRED: [&str; 10] = [
        "cascadia mono",
        "consolas",
        "cascadia code",
        "jetbrains mono",
        "fira code",
        "source code pro",
        "sarasa mono sc",
        "maple mono",
        "courier new",
        "lucida console",
    ];
    let lower = name.to_ascii_lowercase();
    PREFERRED
        .iter()
        .position(|p| *p == lower)
        .unwrap_or(PREFERRED.len())
}

#[cfg(windows)]
fn localized_string(
    names: &windows::Win32::Graphics::DirectWrite::IDWriteLocalizedStrings,
    index: u32,
) -> Option<String> {
    unsafe {
        let len = names.GetStringLength(index).ok()? as usize;
        if len == 0 {
            return None;
        }
        let mut buf = vec![0u16; len + 1];
        names.GetString(index, &mut buf).ok()?;
        Some(String::from_utf16_lossy(&buf[..len]))
    }
}

/// Enumerates real installed font families (system + per-user) through DirectWrite,
/// preferring locale-independent `en-us` family names that `CreateTextFormat` resolves
/// across Windows display languages.
#[cfg(windows)]
fn directwrite_installed_fonts() -> Result<Vec<FontFamilyInfo>, String> {
    use windows::Win32::Graphics::DirectWrite::*;
    use windows::core::{Interface, PCWSTR};

    unsafe {
        let factory: IDWriteFactory =
            DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED).map_err(|e| e.to_string())?;
        let mut collection: Option<IDWriteFontCollection> = None;
        factory
            .GetSystemFontCollection(&mut collection, true)
            .map_err(|e| e.to_string())?;
        let collection = collection.ok_or_else(|| "empty system font collection".to_string())?;
        let count = collection.GetFontFamilyCount();
        let en_us: Vec<u16> = "en-us\0".encode_utf16().collect();
        let mut out: Vec<FontFamilyInfo> = Vec::with_capacity(count as usize);

        for i in 0..count {
            let Ok(family) = collection.GetFontFamily(i) else {
                continue;
            };
            let Ok(names) = family.GetFamilyNames() else {
                continue;
            };
            if names.GetCount() == 0 {
                continue;
            }
            let mut index = 0u32;
            let mut exists = windows::core::BOOL(0);
            let has_en = names
                .FindLocaleName(PCWSTR(en_us.as_ptr()), &mut index, &mut exists)
                .is_ok()
                && exists.as_bool();
            if !has_en {
                index = 0;
            }
            let Some(raw_name) = localized_string(&names, index) else {
                continue;
            };
            let name = raw_name.trim().to_string();
            if is_symbol_or_icon_family(&name) {
                continue;
            }

            let mut mono = false;
            let mut symbol_font = false;
            if family.GetFontCount() > 0
                && let Ok(font) = family.GetFont(0)
            {
                symbol_font = font.IsSymbolFont().as_bool();
                mono = font
                    .cast::<IDWriteFont1>()
                    .map(|f1| f1.IsMonospacedFont().as_bool())
                    .unwrap_or(false);
            }
            if symbol_font {
                continue;
            }
            let monospace = mono || has_monospace_family_name(&name);
            out.push(FontFamilyInfo {
                family: name,
                monospace,
            });
        }
        Ok(dedup_and_sort_fonts(out))
    }
}

#[cfg(windows)]
fn dedup_and_sort_fonts(list: Vec<FontFamilyInfo>) -> Vec<FontFamilyInfo> {
    let mut merged: BTreeMap<String, FontFamilyInfo> = BTreeMap::new();
    for item in list {
        let key = item.family.to_ascii_lowercase();
        merged
            .entry(key)
            .and_modify(|e| {
                e.monospace = e.monospace || item.monospace;
            })
            .or_insert(item);
    }
    let mut out: Vec<FontFamilyInfo> = merged.into_values().collect();
    out.sort_by(|a, b| {
        let la = a.family.to_lowercase();
        let lb = b.family.to_lowercase();
        la.cmp(&lb).then_with(|| a.family.cmp(&b.family))
    });
    out
}

/// Lists all selectable installed font families with their monospace flag, sorted
/// alphabetically (case-insensitive) and deduplicated. Falls back to the legacy
/// candidate registry probe only if DirectWrite is completely unavailable.
pub fn installed_fonts() -> Vec<FontFamilyInfo> {
    #[cfg(windows)]
    {
        if let Ok(list) = directwrite_installed_fonts()
            && !list.is_empty()
        {
            return list;
        }
        // Registry fallback (only candidate known families; registry value names include
        // face/style suffixes so they are matched against known candidates, not used raw).
        let reg = enum_font_registry_names();
        let fonts_dir = std::env::var("WINDIR")
            .map(|w| PathBuf::from(w).join("Fonts"))
            .unwrap_or_else(|_| PathBuf::from("C:\\Windows\\Fonts"));
        let candidates = [
            ("Consolas", "consola"),
            ("Cascadia Mono", "cascadiamono"),
            ("Courier New", "cour"),
            ("Arial", "arial"),
            ("Microsoft YaHei", "msyh"),
            ("SimSun", "simsun"),
        ];
        let mut out = Vec::new();
        for (name, key) in candidates {
            let reg_hit = reg.iter().any(|r| r.to_ascii_lowercase().contains(key));
            let file_hit = fonts_dir.join(format!("{key}.ttf")).is_file();
            if reg_hit || file_hit {
                out.push(FontFamilyInfo {
                    family: name.into(),
                    monospace: has_monospace_family_name(name),
                });
            }
        }
        if out.is_empty() {
            out.push(FontFamilyInfo {
                family: "Consolas".into(),
                monospace: true,
            });
        }
        dedup_and_sort_fonts(out)
    }
    #[cfg(not(windows))]
    {
        vec![FontFamilyInfo {
            family: "monospace".into(),
            monospace: true,
        }]
    }
}

/// Ordered monospace font families actually installed on the system (preferred
/// terminal faces first, then alphabetical; never invents uninstalled fonts).
pub fn available_monospace_fonts() -> Vec<String> {
    let mut all = installed_fonts();
    all.retain(|f| f.monospace);
    all.sort_by(|a, b| {
        let ra = preferred_mono_rank(&a.family);
        let rb = preferred_mono_rank(&b.family);
        ra.cmp(&rb)
            .then_with(|| a.family.to_lowercase().cmp(&b.family.to_lowercase()))
    });
    all.into_iter().map(|f| f.family).collect()
}

#[cfg(windows)]
fn enum_font_registry_names() -> Vec<String> {
    use windows::Win32::System::Registry::*;
    use windows::core::PCWSTR;
    let mut out = Vec::new();
    unsafe {
        let sub: Vec<u16> = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut h = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(sub.as_ptr()),
            None,
            KEY_READ,
            &mut h,
        )
        .0 != 0
        {
            return out;
        }
        for i in 0..4000u32 {
            let mut name_buf = [0u16; 512];
            let mut name_len = name_buf.len() as u32;
            let mut ty: u32 = 0;
            let r = RegEnumValueW(
                h,
                i,
                Some(windows::core::PWSTR(name_buf.as_mut_ptr())),
                &mut name_len,
                None,
                Some(&mut ty),
                None,
                None,
            );
            if r.0 != 0 {
                if r.0 == 259 {
                    break; // ERROR_NO_MORE_ITEMS
                }
                continue;
            }
            let s = String::from_utf16_lossy(&name_buf[..name_len.min(512) as usize]);
            out.push(s);
        }
        let _ = RegCloseKey(h);
    }
    out
}

pub fn diagnostic_info_json() -> String {
    let paths = crate::paths::global();
    #[cfg(windows)]
    let console_cp = unsafe { windows::Win32::System::Console::GetConsoleCP() };
    #[cfg(not(windows))]
    let console_cp = 65001u32;
    let mode_str = match paths.mode {
        crate::paths::PathMode::Portable => "portable",
        crate::paths::PathMode::Standard => "standard",
    };
    serde_json::json!({
        "product": "Nori",
        "version": app_version(),
        "nshVersion": "0.12.0",
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "pid": std::process::id(),
        "mode": mode_str,
        "isMsix": is_msix_package(),
        "exe": exe_path().to_string_lossy(),
        "configPath": paths.config_file().to_string_lossy(),
        "logsDir": paths.logs_dir.to_string_lossy(),
        "dataDir": paths.data_dir.to_string_lossy(),
        "consoleCodepage": console_cp,
        "explorerContextMenu": explorer_menu_enabled(),
        "monospaceFonts": available_monospace_fonts(),
        "git": option_env!("NORI_GIT_HASH").unwrap_or("dev"),
    })
    .to_string()
}

/// Finds the top-level Nori window that owns IME input right now. Multi-window sessions must
/// target the foreground window of this process (each window has its own client origin and
/// possibly its own monitor DPI), never just the first visible window owned by the process.
#[cfg(windows)]
unsafe fn find_app_ime_window() -> windows::Win32::Foundation::HWND {
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    };
    use windows::core::BOOL;

    unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        unsafe {
            let pid = GetCurrentProcessId();
            let mut wpid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut wpid));
            if wpid == pid && IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() {
                *(lparam.0 as *mut HWND) = hwnd;
                return BOOL(0);
            }
        }
        BOOL(1)
    }

    unsafe {
        let fg = GetForegroundWindow();
        if !fg.0.is_null() {
            let mut wpid: u32 = 0;
            GetWindowThreadProcessId(fg, Some(&mut wpid));
            if wpid == GetCurrentProcessId() && IsWindowVisible(fg).as_bool() {
                return fg;
            }
        }
        let mut found = HWND::default();
        let _ = EnumWindows(Some(enum_cb), LPARAM(&mut found as *mut HWND as isize));
        found
    }
}

/// Converts NSH logical layout points into physical client pixels for ImmSetCompositionWindow /
/// ImmSetCandidateWindow using the target window's DPI (96 = 100%, 120 = 125%, 144 = 150%...).
fn scale_ime_rect(
    client_x: f32,
    client_y: f32,
    cell_w: f32,
    cell_h: f32,
    dpi: u32,
) -> (i32, i32, i32, i32) {
    let scale = if dpi > 0 { dpi as f32 / 96.0 } else { 1.0 };
    let sx = |v: f32| if v.is_finite() { v.max(0.0) } else { 0.0 };
    let x = (sx(client_x) * scale).round() as i32;
    let y = (sx(client_y) * scale).round() as i32;
    let w = (sx(cell_w) * scale).max(8.0).round() as i32;
    let h = (sx(cell_h) * scale).max(8.0).round() as i32;
    (x, y, w, h)
}

/// Queries the current process's IME composition/candidate window screen coordinates (for testing cursor tracking).
#[cfg(windows)]
pub fn ime_positions_json() -> String {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::UI::Input::Ime::{
        ImmGetCandidateWindow, ImmGetCompositionWindow, ImmGetContext,
    };

    unsafe {
        let found = find_app_ime_window();
        if found.0.is_null() {
            return serde_json::json!({"found": false, "anchor": anchor_json_value()}).to_string();
        }
        let himc = ImmGetContext(found);
        let mut comp: windows::Win32::UI::Input::Ime::COMPOSITIONFORM = std::mem::zeroed();
        let mut cand: windows::Win32::UI::Input::Ime::CANDIDATEFORM = std::mem::zeroed();
        let comp_ok = if himc.0.is_null() {
            false
        } else {
            ImmGetCompositionWindow(himc, &mut comp).as_bool()
        };
        let cand_ok = if himc.0.is_null() {
            false
        } else {
            ImmGetCandidateWindow(himc, 0, &mut cand).as_bool()
        };
        let mut comp_pt = if comp_ok {
            comp.ptCurrentPos
        } else {
            POINT { x: 0, y: 0 }
        };
        let mut cand_pt = if cand_ok {
            cand.ptCurrentPos
        } else {
            POINT { x: 0, y: 0 }
        };
        if !comp_ok {
            comp_pt = POINT { x: -1, y: -1 };
        }
        if !cand_ok {
            cand_pt = POINT { x: -1, y: -1 };
        }
        if comp_ok {
            let _ = ClientToScreen(found, &mut comp_pt);
        }
        if cand_ok {
            let _ = ClientToScreen(found, &mut cand_pt);
        }
        let hwnd_ok = !himc.0.is_null();
        if himc.0.is_null() {
            // still report search details; context may be null when no IME is active
        }
        serde_json::json!({
            "found": true,
            "hwnd": format!("{:?}", found.0),
            "himcOk": hwnd_ok,
            "compStyle": if comp_ok { comp.dwStyle } else { 0 },
            "compX": comp_pt.x,
            "compY": comp_pt.y,
            "candStyle": if cand_ok { cand.dwStyle } else { 0 },
            "candX": cand_pt.x,
            "candY": cand_pt.y,
            "anchor": anchor_json_value(),
        })
        .to_string()
    }
}

#[cfg(not(windows))]
pub fn ime_positions_json() -> String {
    serde_json::json!({ "found": false, "anchor": anchor_json_value() }).to_string()
}

#[cfg(windows)]
pub fn set_ime_cursor_pos(client_x: f32, client_y: f32, cell_w: f32, cell_h: f32) -> bool {
    use windows::Win32::Foundation::{POINT, RECT};
    use windows::Win32::UI::HiDpi::GetDpiForWindow;
    use windows::Win32::UI::Input::Ime::{
        CANDIDATEFORM, COMPOSITIONFORM, ImmGetContext, ImmReleaseContext, ImmSetCandidateWindow,
        ImmSetCompositionWindow,
    };

    *last_ime_anchor_slot()
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some([client_x, client_y, cell_w, cell_h]);

    unsafe {
        let found = find_app_ime_window();
        if found.0.is_null() {
            // Headless/offscreen window: anchor is tracked for preview and applied to IMM once visible.
            return true;
        }
        let dpi = GetDpiForWindow(found);
        let (x, y, w, h) = scale_ime_rect(client_x, client_y, cell_w, cell_h, dpi);
        let himc = ImmGetContext(found);
        if himc.0.is_null() {
            return true;
        }
        let comp = COMPOSITIONFORM {
            dwStyle: 0x0001, // CFS_RECT
            ptCurrentPos: POINT { x, y },
            rcArea: RECT {
                left: x,
                top: y,
                right: x + w,
                bottom: y + h,
            },
        };
        let _ = ImmSetCompositionWindow(himc, &comp);
        let cand = CANDIDATEFORM {
            dwIndex: 0,
            dwStyle: 0x0001, // CFS_CANDIDATEPOS
            ptCurrentPos: POINT { x, y: y + h + 2 },
            rcArea: RECT {
                left: x,
                top: y,
                right: x + w,
                bottom: y + h,
            },
        };
        let _ = ImmSetCandidateWindow(himc, &cand);
        let _ = ImmReleaseContext(found, himc);
        true
    }
}

#[cfg(not(windows))]
pub fn set_ime_cursor_pos(client_x: f32, client_y: f32, cell_w: f32, cell_h: f32) -> bool {
    *last_ime_anchor_slot()
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some([client_x, client_y, cell_w, cell_h]);
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ime_anchor_scales_logical_points_by_window_dpi() {
        assert_eq!(
            scale_ime_rect(240.0, 320.0, 8.0, 18.0, 96),
            (240, 320, 8, 18)
        );
        assert_eq!(
            scale_ime_rect(240.0, 320.0, 8.0, 18.0, 120),
            (300, 400, 10, 23)
        );
        assert_eq!(
            scale_ime_rect(240.0, 320.0, 8.0, 18.0, 144),
            (360, 480, 12, 27)
        );
        assert_eq!(
            scale_ime_rect(240.0, 320.0, 8.0, 18.0, 192),
            (480, 640, 16, 36)
        );
        // Absent/invalid DPI falls back to 100%; invalid coordinates clamp safely.
        assert_eq!(
            scale_ime_rect(240.0, 320.0, 8.0, 18.0, 0),
            (240, 320, 8, 18)
        );
        assert_eq!(scale_ime_rect(f32::NAN, -5.0, 0.0, 0.0, 96), (0, 0, 8, 8));
    }

    #[test]
    fn windows_backdrop_support_follows_22621_build_threshold() {
        #[cfg(windows)]
        {
            let build = windows_build_number().expect("Windows build number must be readable");
            assert!(build >= 10_240, "unexpected Windows build {build}");
            assert_eq!(window_backdrop_supported(), build >= 22_621);
        }
        #[cfg(not(windows))]
        assert!(!window_backdrop_supported());
    }

    #[test]
    fn detects_pwsh_and_cmd_profiles_without_recursion() {
        let profiles = detect_profiles();
        assert!(!profiles.is_empty(), "at least cmd profile must exist");
        assert!(
            profiles.iter().any(|p| p.id == "cmd"),
            "cmd profile expected"
        );
        // If pwsh is installed it should come first and be default-worthy.
        if profiles.iter().any(|p| p.id == "powershell-7") {
            assert_eq!(profiles[0].id, "powershell-7");
        }
        let ids: std::collections::BTreeSet<&str> =
            profiles.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(ids.len(), profiles.len(), "profile ids must be unique");
    }

    #[test]
    fn parse_cwd_args_handles_space_and_eq_forms() {
        let tmp = std::env::temp_dir();
        let tmp_s = tmp.to_string_lossy().into_owned();
        let got1 = parse_launch_cwd_from(vec!["--cwd".into(), tmp_s.clone()].into_iter());
        assert!(got1.is_some());
        let got2 = parse_launch_cwd_from(vec![format!("--cwd={tmp_s}")].into_iter());
        assert!(got2.is_some());
        let got3 = parse_launch_cwd_from(
            vec!["--cwd".into(), "C:\\nonexistent-dir-xyz-123".into()].into_iter(),
        );
        assert!(got3.is_none());
    }

    #[test]
    fn symbol_and_icon_families_are_filtered_from_font_picker() {
        for bad in [
            "Wingdings",
            "Webdings",
            "Marlett",
            "Symbol",
            "Segoe UI Symbol",
            "Segoe Fluent Icons",
            "Segoe MDL2 Assets",
            "Font Awesome 6 Free",
            "Material Symbols Outlined",
            "Symbols Nerd Font",
            "@Microsoft YaHei",
            "Segoe UI Emoji",
            "Noto Music",
        ] {
            assert!(
                is_symbol_or_icon_family(bad),
                "{bad} should be filtered out"
            );
        }
        for good in [
            "Cascadia Mono",
            "Consolas",
            "Microsoft YaHei",
            "SimSun",
            "JetBrains Mono",
            "CaskaydiaCove Nerd Font",
            "Arial",
        ] {
            assert!(
                !is_symbol_or_icon_family(good),
                "{good} must remain selectable"
            );
        }
    }

    #[test]
    fn monospace_name_heuristics_do_not_misclassify_monotype_or_proportional_cjk() {
        for mono in [
            "Cascadia Mono",
            "JetBrains Mono",
            "NSimSun",
            "SimHei",
            "MS Gothic",
            "Fixedsys",
            "LXGW WenKai Mono TC",
        ] {
            assert!(
                has_monospace_family_name(mono),
                "{mono} should match name heuristic"
            );
        }
        for prop in [
            "Monotype Corsiva",
            "PMingLiU",
            "Arial",
            "Calibri",
            "Segoe UI",
        ] {
            assert!(
                !has_monospace_family_name(prop),
                "{prop} must not match name heuristic"
            );
        }
    }

    #[cfg(windows)]
    #[test]
    fn directwrite_enumerates_real_installed_fonts_with_monospace_flags() {
        let fonts = installed_fonts();
        assert!(
            fonts.len() >= 15,
            "expected real installed font collection, got {}",
            fonts.len()
        );
        let consolas = fonts
            .iter()
            .find(|f| f.family.eq_ignore_ascii_case("Consolas"));
        assert!(
            consolas.is_some(),
            "Consolas must be present on Windows: {} families",
            fonts.len()
        );
        assert!(
            consolas.unwrap().monospace,
            "Consolas must be flagged monospace"
        );

        // Sorted case-insensitively, deduplicated, free of vertical `@` names and symbol fonts.
        for pair in fonts.windows(2) {
            assert!(
                pair[0].family.to_lowercase() <= pair[1].family.to_lowercase(),
                "font list must be sorted case-insensitively"
            );
            assert_ne!(
                pair[0].family.to_ascii_lowercase(),
                pair[1].family.to_ascii_lowercase(),
                "duplicate font family"
            );
        }
        for f in &fonts {
            assert!(!f.family.starts_with('@'));
            assert!(!is_symbol_or_icon_family(&f.family));
        }

        // available_monospace_fonts must only report installed families flagged monospace.
        let mono = available_monospace_fonts();
        assert!(!mono.is_empty());
        for m in &mono {
            assert!(
                fonts.iter().any(|f| f.monospace && f.family == *m),
                "{m} listed as monospace but not installed"
            );
        }
        let json = crate::engine::installed_fonts_json();
        let parsed: Vec<serde_json::Value> = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.len(), fonts.len());
        assert!(parsed[0].get("family").is_some() && parsed[0].get("monospace").is_some());
    }

    #[test]
    fn msix_and_version_and_diagnostics_shape() {
        // Test binary is not an MSIX package.
        assert!(!is_msix_package());
        let ver = app_version();
        assert!(!ver.is_empty());
        let d: serde_json::Value = serde_json::from_str(&diagnostic_info_json()).unwrap();
        assert_eq!(d["product"], "Nori");
        assert!(d.get("configPath").is_some());
    }
}
