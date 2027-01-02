//! Win32 ConPTY (pseudo console) session primitives with an honest pipe-transport fallback.
//!
//! Pure Rust + `windows` crate so this entire module is unit-testable with `cargo test`
//! without NSH macros or any visible window. ConPTY runs child consoles inside
//! `conhost.exe` headless mode, never on screen.
//!
//! Transport policy:
//! - Real Win32 `CreatePseudoConsole` is always tried first.
//! - If the OS ConPTY subsystem fails (for example a broken `condrv.sys` where
//!   `CreatePseudoConsole` returns `0x80070006`), Nori falls back to redirected pipes
//!   (`PipeFallback`) unless `NORI_REQUIRE_REAL_CONPTY=1` is set, which forces strict
//!   real-ConPTY failure (used by CI and real-ConPTY tests).

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, HANDLE, HANDLE_FLAG_INHERIT, SetHandleInformation};
#[cfg(windows)]
use windows::Win32::Security::SECURITY_ATTRIBUTES;
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::{ReadFile, WriteFile};
#[cfg(windows)]
use windows::Win32::System::Console::{
    COORD, ClosePseudoConsole, CreatePseudoConsole, HPCON, ResizePseudoConsole,
};
#[cfg(windows)]
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
#[cfg(windows)]
use windows::Win32::System::Pipes::{CreatePipe, PeekNamedPipe};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    CREATE_NO_WINDOW, CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
    EXTENDED_STARTUPINFO_PRESENT, GetExitCodeProcess, InitializeProcThreadAttributeList,
    OpenProcess, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
    PROCESS_INFORMATION, PROCESS_TERMINATE, STARTF_USESTDHANDLES, STARTUPINFOEXW, TerminateProcess,
    UpdateProcThreadAttribute,
};
#[cfg(windows)]
use windows::core::PCWSTR;

const STILL_ACTIVE_CODE: u32 = 259;

static FALLBACK_REASON: OnceLock<String> = OnceLock::new();

/// Whether the environment requires real ConPTY and forbids pipe fallback.
pub fn require_real_conpty() -> bool {
    std::env::var("NORI_REQUIRE_REAL_CONPTY")
        .map(|v| v == "1")
        .unwrap_or(false)
}

/// Returns the reason real ConPTY fell back to pipes on this machine, if it did.
pub fn conpty_fallback_reason() -> Option<&'static str> {
    FALLBACK_REASON.get().map(String::as_str)
}

/// Records fallback reason once and returns a display-friendly summary.
fn record_fallback_reason(reason: &str) {
    let _ = FALLBACK_REASON.set(reason.to_string());
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PtyTransport {
    ConPty,
    PipeFallback,
}

impl PtyTransport {
    pub fn as_str(self) -> &'static str {
        match self {
            PtyTransport::ConPty => "conpty",
            PtyTransport::PipeFallback => "pipe-fallback",
        }
    }
}

/// Pure CRLF normalization for line-oriented pipe stdin: turns bare `\r` into `\r\n`
/// without doubling `\r\n` (and leaves `\n` alone).
pub fn normalize_pipe_input(data: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(data.len() + 16);
    let mut i = 0;
    while i < data.len() {
        if data[i] == b'\r' {
            out.push(b'\r');
            out.push(b'\n');
            if i + 1 < data.len() && data[i + 1] == b'\n' {
                i += 1;
            }
        } else {
            out.push(data[i]);
        }
        i += 1;
    }
    out
}

/// Embedded interactive REPL bootstrap for PowerShell running over redirected pipes
/// (no ConPTY available). Uses only single quotes so command-line quoting is trivial.
pub const PIPE_PS_BOOTSTRAP: &str = r#"[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
if ($PSStyle) { $PSStyle.OutputRendering = 'ANSI' }
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class NoriPipeExit { [DllImport("ntdll.dll")] static extern int NtTerminateProcess(IntPtr hProcess, uint uExitCode); [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess(); public static void Kill(int code) { NtTerminateProcess(GetCurrentProcess(), (uint)code); } }'
Write-Host ('PowerShell ' + $PSVersionTable.PSVersion.ToString() + ' - pipe session')
$noriInteg = ($env:NORI_SHELL_INTEGRATION -eq '1')
$noriEsc = [char]27
$noriBel = [char]7
$noriAwaitingResult = $false
$noriExit = 0
$global:__noriExit = 0
while ($true) {
  try {
    if ($noriInteg) {
      if ($noriAwaitingResult) {
        [Console]::Out.Write("$noriEsc]133;D;exit=$noriExit$noriBel")
        $noriAwaitingResult = $false
      }
      [Console]::Out.Write("$noriEsc]133;A$noriBel")
    }
    [Console]::Out.Write('PS ' + (Get-Location).ProviderPath + '> ')
    if ($noriInteg) { [Console]::Out.Write("$noriEsc]133;B$noriBel") }
    [Console]::Out.Flush()
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { [NoriPipeExit]::Kill(0); break }
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    if ($line -match '^\s*exit(\s+(\d+))?\s*$') { $c = 0; if ($Matches.Count -gt 2 -and $Matches[2]) { $c = [int]$Matches[2] }; [NoriPipeExit]::Kill($c); break }
    if ($noriInteg) {
      [Console]::Out.Write("$noriEsc]133;C$noriBel")
      [Console]::Out.Flush()
      $noriAwaitingResult = $true
    }
    # Isolate native child stdin from our control pipe ($null pipeline item) to avoid stdin pump contention.
    $null | & {
      $global:LASTEXITCODE = $null
      $noriErrorsBefore = $Error.Count
      $noriFailed = $false
      try { Invoke-Expression -Command $line } catch { $noriFailed = $true; Write-Output ($_.Exception.Message) }
      $noriCode = $LASTEXITCODE
      if ($null -ne $noriCode -and [int]$noriCode -ne 0) { $global:__noriExit = [int]$noriCode }
      elseif ($noriFailed -or $Error.Count -gt $noriErrorsBefore) { $global:__noriExit = 1 }
      else { $global:__noriExit = 0 }
    } 2>&1 | Out-String -Stream | ForEach-Object { [Console]::Out.Write($_ + "`r`n") }
    if ($noriInteg) { $noriExit = [int]$global:__noriExit }
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.Write(($_.Exception.Message) + "`r`n")
    if ($noriInteg) { $noriExit = 1 }
    [Console]::Out.Flush()
  }
}"#;

/// Builds `(command, args)` adjustments for pipe-transport mode.
pub fn pipe_spawn_args(command: &str, args: &[String]) -> (String, Vec<String>) {
    let base = Path::new(command)
        .file_stem()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if base == "pwsh" || base == "powershell" {
        let has_cmd = args.iter().any(|a| {
            matches!(
                a.to_ascii_lowercase().as_str(),
                "-command" | "-c" | "-encodedcommand" | "-enc"
            )
        });
        let has_file = args
            .iter()
            .any(|a| matches!(a.to_ascii_lowercase().as_str(), "-file" | "-f"));
        if !has_cmd && !has_file {
            // Preserve benign startup flags (-NoProfile, -MTA, -STA, ...) but drive our own
            // UTF-8 interactive REPL loop so line input/output/ANSI and Ctrl+C behave predictably
            // over anonymous pipes. Drop -NoExit/-NoLogo duplicates; bootstrap handles `exit`.
            let mut clean: Vec<String> = Vec::new();
            for a in args {
                let l = a.to_ascii_lowercase();
                if matches!(l.as_str(), "-noexit" | "-no-logo") || l == "-nologo" {
                    continue;
                }
                clean.push(a.clone());
            }
            let mut final_args = vec!["-NoLogo".to_string()];
            final_args.extend(clean);
            final_args.push("-Command".to_string());
            final_args.push(PIPE_PS_BOOTSTRAP.to_string());
            return (command.to_string(), final_args);
        }
    }
    (command.to_string(), args.to_vec())
}

fn quote_arg(arg: &str) -> String {
    if arg.is_empty() {
        return "\"\"".to_string();
    }
    if !arg.contains(' ') && !arg.contains('\t') && !arg.contains('"') && !arg.contains('\n') {
        return arg.to_string();
    }
    let mut out = String::with_capacity(arg.len() + 2);
    out.push('"');
    let mut backslashes = 0usize;
    for ch in arg.chars() {
        if ch == '\\' {
            backslashes += 1;
        } else if ch == '"' {
            for _ in 0..(backslashes * 2 + 1) {
                out.push('\\');
            }
            out.push('"');
            backslashes = 0;
        } else {
            for _ in 0..backslashes {
                out.push('\\');
            }
            backslashes = 0;
            out.push(ch);
        }
    }
    for _ in 0..(backslashes * 2) {
        out.push('\\');
    }
    out.push('"');
    out
}

pub fn build_command_line(command: &str, args: &[String]) -> String {
    let mut parts = Vec::with_capacity(args.len() + 1);
    parts.push(quote_arg(command));
    for a in args {
        parts.push(quote_arg(a));
    }
    parts.join(" ")
}

fn build_env_block(extra: &BTreeMap<String, String>) -> Vec<u16> {
    let mut merged: HashMap<String, (String, String)> = HashMap::new();
    for (k, v) in std::env::vars() {
        merged.insert(k.to_uppercase(), (k, v));
    }
    let defaults = [
        ("COLORTERM", "truecolor"),
        ("TERM", "xterm-256color"),
        ("TERM_PROGRAM", "Nori"),
        ("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION")),
    ];
    for (k, v) in defaults {
        let key = k.to_string();
        if !extra.keys().any(|ek| ek.eq_ignore_ascii_case(k)) {
            merged
                .entry(k.to_string())
                .or_insert_with(|| (key, v.to_string()));
        }
    }
    for (k, v) in extra {
        merged.insert(k.to_uppercase(), (k.clone(), v.clone()));
    }
    let mut entries: Vec<(String, String)> = merged
        .into_values()
        .map(|(k, v)| {
            let clean_key = k.replace(['=', '\0'], "");
            let clean_val = v.replace('\0', "");
            (clean_key, clean_val)
        })
        .filter(|(k, _)| !k.is_empty())
        .collect();
    entries.sort_by_key(|(k, _)| k.to_uppercase());
    let mut out = Vec::with_capacity(4096);
    for (k, v) in entries {
        let pair = format!("{k}={v}");
        out.extend(pair.encode_utf16());
        out.push(0);
    }
    out.push(0);
    out
}

pub struct ConPty {
    hpc: AtomicIsize,
    h_in_write: AtomicIsize,
    h_process: AtomicIsize,
    pub child_pid: u32,
    transport: PtyTransport,
    io_lock: Mutex<()>,
    io_closed: AtomicBool,
}

unsafe impl Send for ConPty {}
unsafe impl Sync for ConPty {}

fn handle_from_isize(v: isize) -> HANDLE {
    HANDLE(v as _)
}

#[cfg(windows)]
fn close_raw_handle(h: HANDLE) {
    unsafe {
        let _ = CloseHandle(h);
    }
}

#[cfg(windows)]
impl ConPty {
    /// Spawns `command args...`. Tries real Win32 ConPTY first; only when ConPTY creation
    /// fails and `NORI_REQUIRE_REAL_CONPTY` is not `"1"`, uses redirected pipes.
    /// Returns the shared `ConPty` plus the raw parent read-pipe handle (`isize`), whose
    /// ownership moves to the caller (reader thread closes it once on exit).
    pub fn spawn(
        command: &str,
        args: &[String],
        cwd: Option<&str>,
        env: &BTreeMap<String, String>,
        cols: u16,
        rows: u16,
    ) -> Result<(Arc<Self>, isize), String> {
        match Self::spawn_conpty(command, args, cwd, env, cols, rows) {
            Ok(pair) => Ok(pair),
            Err(e) => {
                if require_real_conpty() {
                    return Err(format!(
                        "Real ConPTY required (NORI_REQUIRE_REAL_CONPTY=1) but failed: {e}"
                    ));
                }
                record_fallback_reason(&e);
                log::warn!(
                    "Real ConPTY unavailable ({e}); falling back to redirected pipe transport"
                );
                Self::spawn_pipe_fallback(command, args, cwd, env, cols, rows)
            }
        }
    }

    fn spawn_conpty(
        command: &str,
        args: &[String],
        cwd: Option<&str>,
        env: &BTreeMap<String, String>,
        cols: u16,
        rows: u16,
    ) -> Result<(Arc<Self>, isize), String> {
        unsafe {
            let mut h_in_read = HANDLE::default();
            let mut h_in_write = HANDLE::default();
            let mut h_out_read = HANDLE::default();
            let mut h_out_write = HANDLE::default();

            if CreatePipe(&mut h_in_read, &mut h_in_write, None, 65536).is_err() {
                return Err("创建输入管道失败".to_string());
            }
            if CreatePipe(&mut h_out_read, &mut h_out_write, None, 65536).is_err() {
                close_raw_handle(h_in_read);
                close_raw_handle(h_in_write);
                return Err("创建输出管道失败".to_string());
            }

            let size = COORD {
                X: (cols as i32).clamp(2, 1000) as i16,
                Y: (rows as i32).clamp(1, 1000) as i16,
            };
            let hpc = match CreatePseudoConsole(size, h_in_read, h_out_write, 0) {
                Ok(pc) => pc,
                Err(e) => {
                    close_raw_handle(h_in_read);
                    close_raw_handle(h_in_write);
                    close_raw_handle(h_out_read);
                    close_raw_handle(h_out_write);
                    // `windows::core::Error` already renders the Win32 code (e.g. `(0x80070006)`),
                    // so do not append it a second time.
                    return Err(format!("创建伪控制台失败：{e}"));
                }
            };

            close_raw_handle(h_in_read);
            close_raw_handle(h_out_write);

            let cleanup_all = || {
                close_raw_handle(h_in_write);
                close_raw_handle(h_out_read);
                ClosePseudoConsole(hpc);
            };

            let mut attr_size: usize = 0;
            let _ = InitializeProcThreadAttributeList(None, 1, None, &mut attr_size);
            if attr_size == 0 {
                cleanup_all();
                return Err("初始化进程属性列表（大小查询）失败".to_string());
            }
            let words = attr_size.div_ceil(std::mem::size_of::<usize>());
            let mut attr_buf = vec![0usize; words.max(16)];
            let list = windows::Win32::System::Threading::LPPROC_THREAD_ATTRIBUTE_LIST(
                attr_buf.as_mut_ptr() as *mut core::ffi::c_void,
            );
            if InitializeProcThreadAttributeList(Some(list), 1, None, &mut attr_size).is_err() {
                cleanup_all();
                return Err("初始化进程属性列表失败".to_string());
            }

            let hpc_raw = hpc.0;
            if UpdateProcThreadAttribute(
                list,
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                Some(hpc_raw as usize as *const core::ffi::c_void),
                std::mem::size_of::<isize>(),
                None,
                None,
            )
            .is_err()
            {
                DeleteProcThreadAttributeList(list);
                cleanup_all();
                return Err("绑定伪控制台属性失败".to_string());
            }

            let cmdline = build_command_line(command, args);
            let mut cmd_wide: Vec<u16> = cmdline.encode_utf16().chain(std::iter::once(0)).collect();
            let env_wide = build_env_block(env);

            let cwd_wide: Vec<u16> = match cwd {
                Some(d) if !d.trim().is_empty() && Path::new(d).is_dir() => {
                    d.encode_utf16().chain(std::iter::once(0)).collect()
                }
                _ => Vec::new(),
            };
            let cwd_pcwstr = if cwd_wide.is_empty() {
                PCWSTR::null()
            } else {
                PCWSTR(cwd_wide.as_ptr())
            };

            let mut si: STARTUPINFOEXW = std::mem::zeroed();
            si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
            // On Win11 24H2 `PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE` attaches the child to the
            // pseudoconsole but leaves parent's std handles (often redirected pipes) in place
            // unless STARTF_USESTDHANDLES is set explicitly. Passing STARTF_USESTDHANDLES with
            // NULL handles makes CreateProcess fill them with the child's console CONIN$/CONOUT$.
            si.StartupInfo.dwFlags |= STARTF_USESTDHANDLES;
            si.lpAttributeList = list;

            let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
            let created = CreateProcessW(
                PCWSTR::null(),
                Some(windows::core::PWSTR(cmd_wide.as_mut_ptr())),
                None,
                None,
                false,
                EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT,
                Some(env_wide.as_ptr() as *const core::ffi::c_void),
                cwd_pcwstr,
                &si.StartupInfo as *const _,
                &mut pi as *mut _,
            );

            DeleteProcThreadAttributeList(list);
            drop(attr_buf);

            match created {
                Ok(()) => {
                    close_raw_handle(pi.hThread);
                    Ok((
                        Arc::new(Self {
                            hpc: AtomicIsize::new(hpc.0),
                            h_in_write: AtomicIsize::new(h_in_write.0 as isize),
                            h_process: AtomicIsize::new(pi.hProcess.0 as isize),
                            child_pid: pi.dwProcessId,
                            transport: PtyTransport::ConPty,
                            io_lock: Mutex::new(()),
                            io_closed: AtomicBool::new(false),
                        }),
                        h_out_read.0 as isize,
                    ))
                }
                Err(e) => {
                    cleanup_all();
                    close_raw_handle(h_out_read);
                    Err(format!("启动进程失败（{command}）：{e}"))
                }
            }
        }
    }

    fn spawn_pipe_fallback(
        command: &str,
        args: &[String],
        cwd: Option<&str>,
        env: &BTreeMap<String, String>,
        _cols: u16,
        _rows: u16,
    ) -> Result<(Arc<Self>, isize), String> {
        unsafe {
            let sa = SECURITY_ATTRIBUTES {
                nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: std::ptr::null_mut(),
                bInheritHandle: true.into(),
            };
            let mut h_in_read = HANDLE::default();
            let mut h_in_write = HANDLE::default();
            let mut h_out_read = HANDLE::default();
            let mut h_out_write = HANDLE::default();

            CreatePipe(&mut h_in_read, &mut h_in_write, Some(&sa), 65536)
                .map_err(|e| format!("管道模式创建标准输入管道失败：{e}"))?;
            if let Err(e) = CreatePipe(&mut h_out_read, &mut h_out_write, Some(&sa), 65536) {
                close_raw_handle(h_in_read);
                close_raw_handle(h_in_write);
                return Err(format!("管道模式创建标准输出管道失败：{e}"));
            }

            // Child inherits h_in_read and h_out_write ONLY.
            let _ = SetHandleInformation(h_in_write, HANDLE_FLAG_INHERIT.0, Default::default());
            let _ = SetHandleInformation(h_out_read, HANDLE_FLAG_INHERIT.0, Default::default());

            let integration_enabled = env
                .get(crate::shell_integration::INTEGRATION_ENV)
                .is_some_and(|v| v == "1");
            let args_for_pipe = if integration_enabled
                && crate::shell_integration::is_powershell_command(command)
            {
                crate::shell_integration::strip_integration_args(args)
            } else {
                args.to_vec()
            };
            let (cmd, final_args) = pipe_spawn_args(command, &args_for_pipe);
            let cmdline = build_command_line(&cmd, &final_args);
            let mut cmd_wide: Vec<u16> = cmdline.encode_utf16().chain(std::iter::once(0)).collect();
            let mut extra_env = env.clone();
            extra_env
                .entry("FORCE_COLOR".into())
                .or_insert_with(|| "1".into());
            extra_env
                .entry("NORI_PIPE_TRANSPORT".into())
                .or_insert_with(|| "1".into());
            let env_wide = build_env_block(&extra_env);

            let cwd_wide: Vec<u16> = match cwd {
                Some(d) if !d.trim().is_empty() && Path::new(d).is_dir() => {
                    d.encode_utf16().chain(std::iter::once(0)).collect()
                }
                _ => Vec::new(),
            };
            let cwd_pcwstr = if cwd_wide.is_empty() {
                PCWSTR::null()
            } else {
                PCWSTR(cwd_wide.as_ptr())
            };

            let mut si: STARTUPINFOEXW = std::mem::zeroed();
            si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
            si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
            si.StartupInfo.hStdInput = h_in_read;
            si.StartupInfo.hStdOutput = h_out_write;
            si.StartupInfo.hStdError = h_out_write;

            // Pass EXTENDED_STARTUPINFO_PRESENT consistently with STARTUPINFOEXW and restrict
            // inheritance via PROC_THREAD_ATTRIBUTE_HANDLE_LIST to only our two pipe ends so
            // concurrent child processes never inherit each other's pipes (EOF/cross-talk).
            let cleanup_pipes = || {
                close_raw_handle(h_in_read);
                close_raw_handle(h_in_write);
                close_raw_handle(h_out_read);
                close_raw_handle(h_out_write);
            };
            let mut attr_size: usize = 0;
            let _ = InitializeProcThreadAttributeList(None, 1, None, &mut attr_size);
            if attr_size == 0 {
                cleanup_pipes();
                return Err("管道模式初始化进程属性列表（大小查询）失败".into());
            }
            let words = attr_size.div_ceil(std::mem::size_of::<usize>());
            let mut attr_buf = vec![0usize; words.max(16)];
            let list = windows::Win32::System::Threading::LPPROC_THREAD_ATTRIBUTE_LIST(
                attr_buf.as_mut_ptr() as *mut core::ffi::c_void,
            );
            if InitializeProcThreadAttributeList(Some(list), 1, None, &mut attr_size).is_err() {
                cleanup_pipes();
                return Err("管道模式初始化进程属性列表失败".into());
            }
            let handle_list: Vec<HANDLE> = vec![h_in_read, h_out_write];
            if UpdateProcThreadAttribute(
                list,
                0,
                PROC_THREAD_ATTRIBUTE_HANDLE_LIST as usize,
                Some(handle_list.as_ptr() as *const core::ffi::c_void),
                handle_list.len() * std::mem::size_of::<HANDLE>(),
                None,
                None,
            )
            .is_err()
            {
                DeleteProcThreadAttributeList(list);
                cleanup_pipes();
                return Err("管道模式绑定句柄继承列表失败".into());
            }

            let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
            let created = CreateProcessW(
                PCWSTR::null(),
                Some(windows::core::PWSTR(cmd_wide.as_mut_ptr())),
                None,
                None,
                true,
                EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW,
                Some(env_wide.as_ptr() as *const core::ffi::c_void),
                cwd_pcwstr,
                &si.StartupInfo as *const _,
                &mut pi as *mut _,
            );
            DeleteProcThreadAttributeList(list);
            drop(attr_buf);

            // Parent closes the child's pipe ends immediately so EOF works.
            close_raw_handle(h_in_read);
            close_raw_handle(h_out_write);

            match created {
                Ok(()) => {
                    close_raw_handle(pi.hThread);
                    Ok((
                        Arc::new(Self {
                            hpc: AtomicIsize::new(0),
                            h_in_write: AtomicIsize::new(h_in_write.0 as isize),
                            h_process: AtomicIsize::new(pi.hProcess.0 as isize),
                            child_pid: pi.dwProcessId,
                            transport: PtyTransport::PipeFallback,
                            io_lock: Mutex::new(()),
                            io_closed: AtomicBool::new(false),
                        }),
                        h_out_read.0 as isize,
                    ))
                }
                Err(e) => {
                    close_raw_handle(h_in_write);
                    close_raw_handle(h_out_read);
                    Err(format!("管道模式启动进程失败（{command}）：{e}"))
                }
            }
        }
    }

    pub fn transport(&self) -> PtyTransport {
        self.transport
    }

    pub fn transport_kind(&self) -> &'static str {
        self.transport.as_str()
    }

    pub fn write(&self, data: &[u8]) -> Result<(), String> {
        if data.is_empty() {
            return Ok(());
        }
        let has_interrupt = self.transport == PtyTransport::PipeFallback && data.contains(&0x03);
        if has_interrupt {
            self.interrupt_child();
        }
        let payload: std::borrow::Cow<'_, [u8]> = if self.transport == PtyTransport::PipeFallback {
            // Remove ETX (\x03) bytes: Ctrl+C already terminated foreground descendants via
            // interrupt_child(), and a raw 0x03 byte inside a pipe ReadLine() buffer corrupts
            // the next PowerShell REPL input line.
            let filtered: Vec<u8> = data.iter().copied().filter(|&b| b != 0x03).collect();
            std::borrow::Cow::Owned(normalize_pipe_input(&filtered))
        } else {
            std::borrow::Cow::Borrowed(data)
        };
        if payload.is_empty() {
            return Ok(());
        }
        let _guard = self.io_lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.io_closed.load(Ordering::Relaxed) {
            return Err("会话已关闭".to_string());
        }
        let h = self.h_in_write.load(Ordering::Relaxed);
        if h == 0 {
            return Err("输入管道已关闭".to_string());
        }
        let handle = handle_from_isize(h);
        let mut offset = 0usize;
        while offset < payload.len() {
            let end = (offset + 1024 * 1024).min(payload.len());
            let chunk = &payload[offset..end];
            let mut written: u32 = 0;
            unsafe {
                WriteFile(handle, Some(chunk), Some(&mut written), None)
                    .map_err(|e| format!("写入终端失败：{e}"))?;
            }
            if written == 0 {
                return Err("写入终端失败：写入了 0 字节".to_string());
            }
            offset += written as usize;
        }
        Ok(())
    }

    fn interrupt_child(&self) {
        // Terminate running descendant processes (ping, build scripts, etc.) while
        // keeping the interactive shell itself alive, then submit a fresh line.
        let kids = descendant_pids(self.child_pid);
        let mut sorted = kids;
        sorted.reverse();
        for pid in sorted {
            unsafe {
                if let Ok(hp) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                    let _ = TerminateProcess(hp, 1);
                    close_raw_handle(hp);
                }
            }
        }
        // Give the shell process a brief moment to reap its child and return to ReadLine.
        std::thread::sleep(std::time::Duration::from_millis(80));
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), String> {
        let _guard = self.io_lock.lock().unwrap_or_else(|e| e.into_inner());
        if self.io_closed.load(Ordering::Relaxed) {
            return Ok(());
        }
        let h = self.hpc.load(Ordering::Relaxed);
        if h == 0 {
            return Ok(());
        }
        let coord = COORD {
            X: (cols as i32).clamp(2, 1000) as i16,
            Y: (rows as i32).clamp(1, 1000) as i16,
        };
        unsafe { ResizePseudoConsole(HPCON(h), coord) }
            .map_err(|e| format!("调整终端尺寸失败：{e}"))
    }

    pub fn is_running(&self) -> bool {
        let h = self.h_process.load(Ordering::Relaxed);
        if h == 0 {
            return false;
        }
        let mut code: u32 = 0;
        unsafe { GetExitCodeProcess(handle_from_isize(h), &mut code) }.is_ok()
            && code == STILL_ACTIVE_CODE
    }

    pub fn exit_code(&self) -> Option<u32> {
        let h = self.h_process.load(Ordering::Relaxed);
        if h == 0 {
            return None;
        }
        let mut code: u32 = 0;
        unsafe { GetExitCodeProcess(handle_from_isize(h), &mut code) }
            .ok()
            .and({
                if code == STILL_ACTIVE_CODE {
                    None
                } else {
                    Some(code)
                }
            })
    }

    pub fn kill_tree(&self) {
        let kids = descendant_pids(self.child_pid);
        let mut sorted = kids;
        sorted.reverse();
        for pid in sorted {
            unsafe {
                if let Ok(hp) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                    let _ = TerminateProcess(hp, 1);
                    close_raw_handle(hp);
                }
            }
        }
        let h = self.h_process.load(Ordering::Relaxed);
        if h != 0 {
            unsafe {
                let _ = TerminateProcess(handle_from_isize(h), 1);
            }
        }
    }

    pub fn close_io(&self) {
        if self.io_closed.swap(true, Ordering::AcqRel) {
            return;
        }
        let _guard = self.io_lock.lock().unwrap_or_else(|e| e.into_inner());
        let w = self.h_in_write.swap(0, Ordering::AcqRel);
        if w != 0 {
            close_raw_handle(handle_from_isize(w));
        }
        let pc = self.hpc.swap(0, Ordering::AcqRel);
        if pc != 0 {
            unsafe { ClosePseudoConsole(HPCON(pc)) };
        }
    }

    pub fn process_handle_value(&self) -> isize {
        self.h_process.load(Ordering::Relaxed)
    }
}

impl Drop for ConPty {
    fn drop(&mut self) {
        self.io_closed.store(true, Ordering::Relaxed);
        let w = self.h_in_write.swap(0, Ordering::Relaxed);
        let pc = self.hpc.swap(0, Ordering::Relaxed);
        let ph = self.h_process.swap(0, Ordering::Relaxed);
        #[cfg(windows)]
        unsafe {
            if w != 0 {
                close_raw_handle(handle_from_isize(w));
            }
            if pc != 0 {
                ClosePseudoConsole(HPCON(pc));
            }
            if ph != 0 {
                close_raw_handle(handle_from_isize(ph));
            }
        }
        let _ = (w, pc, ph);
    }
}

/// Non-blocking read on PTY output pipe using `PeekNamedPipe` polls.
#[cfg(windows)]
pub fn read_available_chunk(h_out_read: isize, buf: &mut [u8]) -> Result<usize, String> {
    unsafe {
        let h = handle_from_isize(h_out_read);
        let mut avail: u32 = 0;
        PeekNamedPipe(h, None, 0, None, Some(&mut avail), None)
            .map_err(|e| format!("读取终端输出失败（PeekNamedPipe）：{e}"))?;
        if avail == 0 {
            return Ok(0);
        }
        let want = (avail as usize).min(buf.len()).max(1);
        let mut nread: u32 = 0;
        ReadFile(h, Some(&mut buf[..want]), Some(&mut nread), None)
            .map_err(|e| format!("读取终端输出失败（ReadFile）：{e}"))?;
        Ok(nread as usize)
    }
}

#[cfg(windows)]
pub fn close_read_pipe(h_out_read: isize) {
    if h_out_read != 0 {
        close_raw_handle(handle_from_isize(h_out_read));
    }
}

#[cfg(windows)]
fn process_snapshot() -> Vec<(u32, u32, String)> {
    let mut out = Vec::with_capacity(512);
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return out;
        };
        let mut pe: PROCESSENTRY32W = std::mem::zeroed();
        pe.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut pe).is_ok() {
            loop {
                let len = pe
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(pe.szExeFile.len());
                let name = String::from_utf16_lossy(&pe.szExeFile[..len]);
                out.push((pe.th32ProcessID, pe.th32ParentProcessID, name));
                if Process32NextW(snap, &mut pe).is_err() {
                    break;
                }
            }
        }
        close_raw_handle(snap);
    }
    out
}

#[cfg(windows)]
pub fn descendant_pids(root_pid: u32) -> Vec<u32> {
    if root_pid == 0 {
        return Vec::new();
    }
    let procs = process_snapshot();
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    for (pid, ppid, name) in procs {
        // Exclude Windows console-host infrastructure processes which sit under the shell's
        // parent PID in toolhelp snapshots even though they are never user foreground commands
        // (and must never receive Ctrl+C TerminateProcess in pipe-fallback mode).
        let lower = name.to_ascii_lowercase();
        if lower == "conhost.exe" || lower == "openconsole.exe" || lower == "csrss.exe" {
            continue;
        }
        if pid != ppid {
            children.entry(ppid).or_default().push(pid);
        }
    }
    let mut out = Vec::new();
    let mut queue: VecDeque<u32> = VecDeque::from([root_pid]);
    while let Some(cur) = queue.pop_front() {
        if let Some(kids) = children.get(&cur) {
            for &k in kids {
                out.push(k);
                queue.push_back(k);
            }
        }
    }
    out
}

#[cfg(windows)]
pub fn has_child_processes(root_pid: u32) -> bool {
    !descendant_pids(root_pid).is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn normalize_pipe_input_handles_cr_crlf_and_lf() {
        assert_eq!(
            normalize_pipe_input(b"a\rb\r\nc\nd"),
            b"a\r\nb\r\nc\nd".to_vec()
        );
        assert_eq!(normalize_pipe_input(b""), Vec::<u8>::new());
    }

    #[test]
    fn pipe_spawn_args_wraps_plain_powershell_and_keeps_cmd() {
        let (c, a) = pipe_spawn_args("C:\\Program Files\\PowerShell\\7\\pwsh.exe", &[]);
        assert_eq!(c, "C:\\Program Files\\PowerShell\\7\\pwsh.exe");
        assert!(a.iter().any(|x| x == "-Command"));
        let (c2, a2) = pipe_spawn_args("cmd.exe", &["/k".to_string(), "echo hi".to_string()]);
        assert_eq!(c2, "cmd.exe");
        assert_eq!(a2, vec!["/k".to_string(), "echo hi".to_string()]);
    }

    #[test]
    fn build_command_line_quotes_spaces_and_backslashes() {
        let s = build_command_line(
            "C:\\Program Files\\app.exe",
            &["hello world".into(), "plain".into()],
        );
        assert_eq!(s, "\"C:\\Program Files\\app.exe\" \"hello world\" plain");
    }

    #[cfg(windows)]
    #[test]
    fn pipe_fallback_transport_spawns_cmd_and_preserves_exit_code() {
        let mut extra = BTreeMap::new();
        extra.insert("NORI_TEST_FLAG".to_string(), "42".to_string());
        // Direct fallback unit test (works regardless of host ConPTY health and does not mutate global env).
        let pair = ConPty::spawn_pipe_fallback("cmd.exe", &[], None, &extra, 80, 24);
        let (pty, h_out) = pair.expect("pipe fallback spawn should succeed");
        assert_eq!(pty.transport(), PtyTransport::PipeFallback);
        assert_eq!(pty.transport_kind(), "pipe-fallback");
        std::thread::sleep(Duration::from_millis(400));
        assert!(
            pty.write("echo pipe_ok_%NORI_TEST_FLAG%\r".as_bytes())
                .is_ok()
        );
        std::thread::sleep(Duration::from_millis(600));
        let mut buf = vec![0u8; 8192];
        let mut all = Vec::new();
        for _ in 0..20 {
            match read_available_chunk(h_out, &mut buf) {
                Ok(n) if n > 0 => all.extend_from_slice(&buf[..n]),
                _ => std::thread::sleep(Duration::from_millis(50)),
            }
        }
        let text = String::from_utf8_lossy(&all).to_string();
        assert!(
            text.contains("pipe_ok_42"),
            "expected env var expansion in pipe output, got: {text}"
        );
        let _ = pty.write(b"exit 5\r");
        std::thread::sleep(Duration::from_millis(800));
        assert!(!pty.is_running(), "cmd exit 5 must stop running");
        assert_eq!(pty.exit_code(), Some(5));
        pty.close_io();
        close_read_pipe(h_out);
    }

    #[cfg(windows)]
    #[test]
    fn pipe_pwsh_repl_handles_blank_line_and_immediate_post_ctrlc_exit() {
        let pair = ConPty::spawn_pipe_fallback(
            "pwsh.exe",
            &["-NoProfile".into()],
            None,
            &BTreeMap::new(),
            120,
            30,
        );
        let Ok((pty, h_out)) = pair else { return };
        assert_eq!(pty.transport(), PtyTransport::PipeFallback);
        let out: std::sync::Arc<std::sync::Mutex<String>> =
            std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let out2 = out.clone();
        let reader = std::thread::spawn(move || {
            let mut buf = vec![0u8; 16 * 1024];
            loop {
                match read_available_chunk(h_out, &mut buf) {
                    Ok(n) if n > 0 => {
                        out2.lock()
                            .unwrap()
                            .push_str(&String::from_utf8_lossy(&buf[..n]));
                    }
                    Ok(_) => std::thread::sleep(Duration::from_millis(5)),
                    Err(_) => break,
                }
            }
        });
        // Cold runners compile the Add-Type helper on first launch (can take 3-8s):
        // poll up to 15s for the banner instead of assuming a fixed sleep.
        let banner_deadline = std::time::Instant::now() + Duration::from_secs(15);
        while std::time::Instant::now() < banner_deadline {
            if out.lock().unwrap().contains("pipe session") {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        // Empty Enter must be a clean no-op, not Invoke-Expression binding error.
        let _ = pty.write(b"\r");
        std::thread::sleep(Duration::from_millis(800));
        {
            let s = out.lock().unwrap();
            assert!(
                !s.contains("Cannot bind argument"),
                "blank line errored: {s}"
            );
            assert!(s.contains("pipe session"), "expected REPL banner: {s}");
        }
        // Start ping, Ctrl+C, and immediately exit 7 as soon as child is observed gone.
        let _ = pty.write(b"ping -n 60 127.0.0.1\r");
        let t0 = std::time::Instant::now();
        while t0.elapsed() < Duration::from_secs(10) {
            if !descendant_pids(pty.child_pid).is_empty() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(
            !descendant_pids(pty.child_pid).is_empty(),
            "ping child never started"
        );
        std::thread::sleep(Duration::from_millis(900));
        let _ = pty.write(b"\x03");
        let t1 = std::time::Instant::now();
        while t1.elapsed() < Duration::from_secs(5) {
            if descendant_pids(pty.child_pid).is_empty() {
                break;
            }
            std::thread::sleep(Duration::from_millis(40));
        }
        assert!(
            descendant_pids(pty.child_pid).is_empty(),
            "ping child not killed by Ctrl+C"
        );
        assert!(
            pty.is_running(),
            "shell itself must survive child interrupt"
        );
        assert!(pty.write(b"exit 7\r").is_ok());
        let t2 = std::time::Instant::now();
        while t2.elapsed() < Duration::from_secs(12) && pty.is_running() {
            std::thread::sleep(Duration::from_millis(80));
        }
        assert!(
            !pty.is_running(),
            "shell must exit on immediate post-Ctrl+C exit 7"
        );
        assert_eq!(pty.exit_code(), Some(7));
        pty.close_io();
        let _ = reader.join();
    }

    #[cfg(windows)]
    #[test]
    fn pipe_pwsh_repl_emits_osc133_when_shell_integration_enabled() {
        let script = std::env::temp_dir().join("nori-test-shell-integration.ps1");
        let base = vec!["-NoProfile".to_string()];
        let mut args = base.clone();
        args.extend(crate::shell_integration::integration_args(&base, &script));
        let mut env = BTreeMap::new();
        env.insert(
            crate::shell_integration::INTEGRATION_ENV.to_string(),
            "1".to_string(),
        );
        let pair = ConPty::spawn_pipe_fallback("pwsh.exe", &args, None, &env, 120, 30);
        let Ok((pty, h_out)) = pair else { return };
        assert_eq!(pty.transport(), PtyTransport::PipeFallback);
        let out: std::sync::Arc<std::sync::Mutex<String>> =
            std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let out2 = out.clone();
        let reader = std::thread::spawn(move || {
            let mut buf = vec![0u8; 16 * 1024];
            loop {
                match read_available_chunk(h_out, &mut buf) {
                    Ok(n) if n > 0 => {
                        out2.lock()
                            .unwrap()
                            .push_str(&String::from_utf8_lossy(&buf[..n]));
                    }
                    Ok(_) => std::thread::sleep(Duration::from_millis(5)),
                    Err(_) => break,
                }
            }
        });
        let prompt_deadline = std::time::Instant::now() + Duration::from_secs(15);
        while std::time::Instant::now() < prompt_deadline {
            let s = out.lock().unwrap().clone();
            if s.contains("\x1b]133;A\x07") && s.contains("\x1b]133;B\x07") {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        {
            let s = out.lock().unwrap();
            assert!(
                s.contains("\x1b]133;A\x07") && s.contains("\x1b]133;B\x07"),
                "initial OSC 133 prompt marks missing: {s:?}"
            );
        }
        assert!(pty.write(b"cmd /c exit 3\r").is_ok());
        let done_deadline = std::time::Instant::now() + Duration::from_secs(15);
        while std::time::Instant::now() < done_deadline {
            if out.lock().unwrap().contains("\x1b]133;D;exit=3\x07") {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        {
            let s = out.lock().unwrap();
            assert!(
                s.contains("\x1b]133;C\x07"),
                "command start mark missing: {s:?}"
            );
            assert!(
                s.contains("\x1b]133;D;exit=3\x07"),
                "exit status mark missing: {s:?}"
            );
            assert!(
                s.matches("\x1b]133;A\x07").count() >= 2,
                "next prompt mark missing after command: {s:?}"
            );
        }
        assert!(
            pty.write(b"Get-Item C:\\definitely-missing-nori-xyz\r")
                .is_ok()
        );
        let err_deadline = std::time::Instant::now() + Duration::from_secs(10);
        while std::time::Instant::now() < err_deadline {
            if out.lock().unwrap().contains("\x1b]133;D;exit=1\x07") {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        assert!(
            out.lock().unwrap().contains("\x1b]133;D;exit=1\x07"),
            "failed cmdlet should report exit=1: {:?}",
            out.lock().unwrap()
        );
        let _ = pty.write(b"exit 0\r");
        let t = std::time::Instant::now();
        while t.elapsed() < Duration::from_secs(5) && pty.is_running() {
            std::thread::sleep(Duration::from_millis(50));
        }
        pty.close_io();
        let _ = reader.join();
    }
}
