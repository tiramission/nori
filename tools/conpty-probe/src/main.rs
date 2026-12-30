//! Standalone diagnostic probe for Win32 ConPTY behavior on CI/dev machines.
//! Spawns `pwsh.exe -EncodedCommand ...` attached to a pseudoconsole; the child writes
//! a JSON report of its own console handle facts directly to disk (bypassing pipes),
//! while the parent records PTY pipe bytes and process lifetime. No windows shown.

#[cfg(not(windows))]
fn main() {
    println!("conpty-probe runs on Windows only");
}

#[cfg(windows)]
fn main() {
    run();
}

#[cfg(windows)]
fn run() {
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Storage::FileSystem::ReadFile;
    use windows::Win32::System::Console::{
        COORD, ClosePseudoConsole, CreatePseudoConsole, GetConsoleCP, GetConsoleWindow,
    };
    use windows::Win32::System::Pipes::{CreatePipe, PeekNamedPipe};
    use windows::Win32::System::Threading::{
        CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
        EXTENDED_STARTUPINFO_PRESENT, GetCurrentProcessId, GetExitCodeProcess,
        InitializeProcThreadAttributeList, LPPROC_THREAD_ATTRIBUTE_LIST,
        PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION, STARTUPINFOEXW,
        UpdateProcThreadAttribute,
    };
    use windows::core::PCWSTR;

    unsafe {
        println!(
            "PARENT pid={} GetConsoleCP={} GetConsoleWindow=0x{:x}",
            GetCurrentProcessId(),
            GetConsoleCP(),
            GetConsoleWindow().0 as isize
        );
    }

    println!("CONHOSTS BEFORE:\n{}", dump_conhosts());

    let child_ps = r#"
$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class NK {
  [DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int n);
  [DllImport("kernel32.dll")] public static extern uint GetFileType(IntPtr h);
  [DllImport("kernel32.dll")] public static extern bool GetConsoleMode(IntPtr h, out uint m);
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  [DllImport("kernel32.dll")] public static extern uint GetConsoleCP();
  [DllImport("kernel32.dll")] public static extern uint GetConsoleProcessList(uint[] l, uint c);
  [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
}
'@
$inH = [NK]::GetStdHandle(-10)
$outH = [NK]::GetStdHandle(-11)
$errH = [NK]::GetStdHandle(-12)
$m1 = [uint32]0
$m2 = [uint32]0
$inModeOk = [NK]::GetConsoleMode($inH, [ref]$m1)
$outModeOk = [NK]::GetConsoleMode($outH, [ref]$m2)
$arr = New-Object 'uint32[]' 16
$cnt = [NK]::GetConsoleProcessList($arr, 16)
$pids = @()
if ($cnt -gt 0) { $n = [Math]::Min([int]$cnt, 16); $pids = @($arr[0..($n-1)]) }
$o = [ordered]@{
  pid = $PID
  inFileType = [NK]::GetFileType($inH)
  outFileType = [NK]::GetFileType($outH)
  errFileType = [NK]::GetFileType($errH)
  inModeOk = $inModeOk
  outModeOk = $outModeOk
  inMode = $m1
  outMode = $m2
  consoleHwnd = [NK]::GetConsoleWindow().ToInt64()
  consoleCP = [NK]::GetConsoleCP()
  consoleProcCount = $cnt
  consolePids = $pids
  isInputRedirected = [Console]::IsInputRedirected
  isOutputRedirected = [Console]::IsOutputRedirected
  cwd = (Get-Location).Path
}
$o | ConvertTo-Json -Compress | Set-Content -LiteralPath '__OUT_JSON__' -Encoding UTF8
Start-Sleep -Milliseconds 1500
"#;

    struct Variant {
        name: &'static str,
        env_block: bool,
        hpc_by_ptr: bool,
        inherit_sa: bool,
    }

    let variants = [
        Variant {
            name: "V1_base_env_custom_hpc_val",
            env_block: true,
            hpc_by_ptr: false,
            inherit_sa: false,
        },
        Variant {
            name: "V2_env_null_hpc_val",
            env_block: false,
            hpc_by_ptr: false,
            inherit_sa: false,
        },
        Variant {
            name: "V3_env_null_hpc_ptr",
            env_block: false,
            hpc_by_ptr: true,
            inherit_sa: false,
        },
        Variant {
            name: "V4_env_null_inherit_sa",
            env_block: false,
            hpc_by_ptr: false,
            inherit_sa: true,
        },
    ];

    let out_dir = std::env::temp_dir();
    println!("PROBE TEMP DIR: {}", out_dir.display());

    for v in &variants {
        unsafe {
            println!("=== PROBE {} ===", v.name);
            let json_path = out_dir.join(format!("conpty-probe-{}.json", v.name));
            let _ = std::fs::remove_file(&json_path);
            let script = child_ps.replace(
                "__OUT_JSON__",
                &json_path.to_string_lossy().replace('\\', "\\\\"),
            );
            let enc = encode_utf16le_base64(&script);
            let args = [
                "-NoLogo".to_string(),
                "-NoProfile".to_string(),
                "-EncodedCommand".to_string(),
                enc,
            ];

            use windows::Win32::Security::SECURITY_ATTRIBUTES;
            let sa = SECURITY_ATTRIBUTES {
                nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: std::ptr::null_mut(),
                bInheritHandle: v.inherit_sa.into(),
            };
            let sa_ptr: Option<*const SECURITY_ATTRIBUTES> = if v.inherit_sa {
                Some(&sa as *const SECURITY_ATTRIBUTES)
            } else {
                None
            };
            let mut h_in_read = HANDLE::default();
            let mut h_in_write = HANDLE::default();
            let mut h_out_read = HANDLE::default();
            let mut h_out_write = HANDLE::default();
            CreatePipe(&mut h_in_read, &mut h_in_write, sa_ptr, 65536).unwrap();
            CreatePipe(&mut h_out_read, &mut h_out_write, sa_ptr, 65536).unwrap();

            let hpc = match CreatePseudoConsole(COORD { X: 100, Y: 30 }, h_in_read, h_out_write, 0)
            {
                Ok(pc) => pc,
                Err(e) => {
                    println!(
                        "CreatePseudoConsole FAILED: {e} (0x{:08X})",
                        e.code().0 as u32
                    );
                    let _ = CloseHandle(h_in_read);
                    let _ = CloseHandle(h_in_write);
                    let _ = CloseHandle(h_out_read);
                    let _ = CloseHandle(h_out_write);
                    continue;
                }
            };
            CloseHandle(h_in_read).unwrap();
            CloseHandle(h_out_write).unwrap();

            let mut attr_size: usize = 0;
            let _ = InitializeProcThreadAttributeList(None, 1, None, &mut attr_size);
            let words = attr_size.div_ceil(std::mem::size_of::<usize>()).max(16);
            let mut attr_buf = vec![0usize; words];
            let list =
                LPPROC_THREAD_ATTRIBUTE_LIST(attr_buf.as_mut_ptr() as *mut core::ffi::c_void);
            InitializeProcThreadAttributeList(Some(list), 1, None, &mut attr_size).unwrap();
            let hpc_val = hpc.0;
            let lp_val: *const core::ffi::c_void = if v.hpc_by_ptr {
                &hpc_val as *const isize as *const core::ffi::c_void
            } else {
                hpc_val as usize as *const core::ffi::c_void
            };
            UpdateProcThreadAttribute(
                list,
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                Some(lp_val),
                std::mem::size_of::<isize>(),
                None,
                None,
            )
            .unwrap();

            let mut si: STARTUPINFOEXW = std::mem::zeroed();
            si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
            si.lpAttributeList = list;

            let cmd_str = format!("pwsh.exe {}", args.join(" "));
            let mut cmdline: Vec<u16> = cmd_str.encode_utf16().chain(std::iter::once(0)).collect();

            let mut env_u16: Vec<u16> = Vec::new();
            if v.env_block {
                let mut pairs: Vec<String> = std::env::vars()
                    .map(|(k, val)| format!("{k}={val}"))
                    .collect();
                pairs.sort_by_key(|s| s.to_uppercase());
                for p in pairs {
                    env_u16.extend(p.encode_utf16());
                    env_u16.push(0);
                }
                env_u16.push(0);
            }

            let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
            CreateProcessW(
                PCWSTR::null(),
                Some(windows::core::PWSTR(cmdline.as_mut_ptr())),
                None,
                None,
                false,
                if v.env_block {
                    EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT
                } else {
                    EXTENDED_STARTUPINFO_PRESENT
                },
                if v.env_block {
                    Some(env_u16.as_ptr() as *const core::ffi::c_void)
                } else {
                    None
                },
                PCWSTR::null(),
                &si.StartupInfo as *const _,
                &mut pi as *mut _,
            )
            .unwrap();
            CloseHandle(pi.hThread).unwrap();

            println!(
                "Spawned child_pid={} hpc=0x{:x} json_target={}",
                pi.dwProcessId,
                hpc.0,
                json_path.display()
            );

            let t0 = Instant::now();
            let mut raw = Vec::new();
            let mut last_log_ms = 0u128;
            let mut json_printed = false;
            let mut buf = [0u8; 8192];
            while t0.elapsed() < Duration::from_millis(8000) {
                let mut avail = 0u32;
                if PeekNamedPipe(h_out_read, None, 0, None, Some(&mut avail), None).is_ok()
                    && avail > 0
                {
                    let want = (avail as usize).min(buf.len());
                    let mut nread = 0u32;
                    if ReadFile(h_out_read, Some(&mut buf[..want]), Some(&mut nread), None).is_ok()
                    {
                        raw.extend_from_slice(&buf[..nread as usize]);
                    }
                }
                let ms = t0.elapsed().as_millis();
                if ms - last_log_ms >= 250 {
                    last_log_ms = ms;
                    let mut code = 0u32;
                    let gec = GetExitCodeProcess(pi.hProcess, &mut code);
                    println!(
                        "t={ms}ms exit_ok={} code={code} (259=active) total_bytes={}",
                        gec.is_ok(),
                        raw.len()
                    );
                }
                if !json_printed && json_path.exists() {
                    json_printed = true;
                    if let Ok(s) = std::fs::read_to_string(&json_path) {
                        println!("CHILD JSON REPORT ({v}): {s}", v = v.name);
                    }
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            let escaped: String = raw
                .iter()
                .take(2000)
                .flat_map(|b| std::ascii::escape_default(*b))
                .map(char::from)
                .collect();
            println!("PTY RAW ({} bytes): [{}]", raw.len(), escaped);
            println!("CONHOSTS DURING AFTER LOOP:\n{}", dump_conhosts());

            let _ = CloseHandle(h_in_write);
            let _ = CloseHandle(h_out_read);
            ClosePseudoConsole(hpc);
            std::thread::sleep(Duration::from_millis(300));
            let _ = CloseHandle(pi.hProcess);
            DeleteProcThreadAttributeList(list);
        }
    }
}

#[cfg(windows)]
fn dump_conhosts() -> String {
    let out = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-Command",
            "Get-CimInstance Win32_Process -Filter \"Name='conhost.exe' or Name='pwsh.exe'\" | ForEach-Object { \"$($_.ProcessId) ppid=$($_.ParentProcessId) $($_.Name) :: $($_.CommandLine)\" }",
        ])
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .output();
    match out {
        Ok(o) => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        Err(e) => format!("powershell failed: {e}"),
    }
}

#[cfg(windows)]
fn encode_utf16le_base64(s: &str) -> String {
    let mut bytes = Vec::new();
    for u in s.encode_utf16() {
        bytes.push((u & 0xff) as u8);
        bytes.push((u >> 8) as u8);
    }
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let v = (b0 << 16) | (b1 << 8) | b2;
        out.push(T[((v >> 18) & 0x3f) as usize] as char);
        out.push(T[((v >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            T[((v >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            T[(v & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}
