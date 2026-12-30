//! Standalone diagnostic probe for Win32 ConPTY child std-handle attachment.
//! Tests which STARTUPINFO std-handle configuration makes `PSEUDOCONSOLE` children
//! get real console handles on `CONIN$`/`CONOUT$` so interactive shells stay alive
//! and communicate through the ConPTY pipes instead of parent stdio pipes.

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
    struct Variant {
        name: &'static str,
        use_std_handles: bool,
        std_val: isize,
    }

    let variants = [
        Variant {
            name: "A_STARTF_USESTDHANDLES_NULL",
            use_std_handles: true,
            std_val: 0,
        },
        Variant {
            name: "B_STARTF_USESTDHANDLES_INVALID",
            use_std_handles: true,
            std_val: -1,
        },
        Variant {
            name: "C_NO_FLAGS_NULL_HANDLES",
            use_std_handles: false,
            std_val: 0,
        },
    ];

    for v in &variants {
        println!("=== PROBE {} ===", v.name);
        run_one_impl(v.name, v.use_std_handles, v.std_val, "cmd.exe", &[]);
        run_one_impl(
            v.name,
            v.use_std_handles,
            v.std_val,
            "pwsh.exe",
            &["-NoLogo", "-NoProfile"],
        );
    }
}

#[cfg(windows)]
fn run_one_impl(
    name: &str,
    use_std_handles: bool,
    std_val: isize,
    prog: &str,
    extra_args: &[&str],
) {
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Storage::FileSystem::{ReadFile, WriteFile};
    use windows::Win32::System::Console::{COORD, ClosePseudoConsole, CreatePseudoConsole};
    use windows::Win32::System::Pipes::{CreatePipe, PeekNamedPipe};
    use windows::Win32::System::Threading::{
        CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
        EXTENDED_STARTUPINFO_PRESENT, GetExitCodeProcess, InitializeProcThreadAttributeList,
        LPPROC_THREAD_ATTRIBUTE_LIST, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION,
        STARTF_USESTDHANDLES, STARTUPINFOEXW, UpdateProcThreadAttribute,
    };
    use windows::core::PCWSTR;

    unsafe {
        let mut h_in_read = HANDLE::default();
        let mut h_in_write = HANDLE::default();
        let mut h_out_read = HANDLE::default();
        let mut h_out_write = HANDLE::default();
        CreatePipe(&mut h_in_read, &mut h_in_write, None, 65536).unwrap();
        CreatePipe(&mut h_out_read, &mut h_out_write, None, 65536).unwrap();

        let hpc = match CreatePseudoConsole(COORD { X: 100, Y: 30 }, h_in_read, h_out_write, 0) {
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
                return;
            }
        };
        CloseHandle(h_in_read).unwrap();
        CloseHandle(h_out_write).unwrap();

        let mut attr_size: usize = 0;
        let _ = InitializeProcThreadAttributeList(None, 1, None, &mut attr_size);
        let words = attr_size.div_ceil(std::mem::size_of::<usize>()).max(16);
        let mut attr_buf = vec![0usize; words];
        let list = LPPROC_THREAD_ATTRIBUTE_LIST(attr_buf.as_mut_ptr() as *mut core::ffi::c_void);
        InitializeProcThreadAttributeList(Some(list), 1, None, &mut attr_size).unwrap();
        UpdateProcThreadAttribute(
            list,
            0,
            PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
            Some(hpc.0 as usize as *const core::ffi::c_void),
            std::mem::size_of::<isize>(),
            None,
            None,
        )
        .unwrap();

        let mut si: STARTUPINFOEXW = std::mem::zeroed();
        si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
        si.lpAttributeList = list;
        if use_std_handles {
            si.StartupInfo.dwFlags |= STARTF_USESTDHANDLES.0;
            si.StartupInfo.hStdInput = HANDLE(std_val as *mut core::ffi::c_void);
            si.StartupInfo.hStdOutput = HANDLE(std_val as *mut core::ffi::c_void);
            si.StartupInfo.hStdError = HANDLE(std_val as *mut core::ffi::c_void);
        }

        let mut parts = vec![prog.to_string()];
        for a in extra_args {
            parts.push(a.to_string());
        }
        let cmd_str = parts.join(" ");
        let mut cmdline: Vec<u16> = cmd_str.encode_utf16().chain(std::iter::once(0)).collect();

        let mut pairs: Vec<String> = std::env::vars()
            .map(|(k, val)| format!("{k}={val}"))
            .collect();
        pairs.sort_by_key(|s| s.to_uppercase());
        let mut env_u16: Vec<u16> = Vec::new();
        for p in pairs {
            env_u16.extend(p.encode_utf16());
            env_u16.push(0);
        }
        env_u16.push(0);

        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        CreateProcessW(
            PCWSTR::null(),
            Some(windows::core::PWSTR(cmdline.as_mut_ptr())),
            None,
            None,
            false,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT,
            Some(env_u16.as_ptr() as *const core::ffi::c_void),
            PCWSTR::null(),
            &si.StartupInfo as *const _,
            &mut pi as *mut _,
        )
        .unwrap();
        CloseHandle(pi.hThread).unwrap();

        let t0 = Instant::now();
        let mut raw = Vec::new();
        let mut wrote_cmd = false;
        let mut wrote_exit = false;
        let mut buf = [0u8; 8192];
        while t0.elapsed() < Duration::from_millis(6000) {
            let ms = t0.elapsed().as_millis();
            if !wrote_cmd && ms >= 1800 {
                wrote_cmd = true;
                let mut wr = 0u32;
                let payload = if prog == "cmd.exe" {
                    b"echo PROBE_CMD_OK_123 & chcp 65001\r".to_vec()
                } else {
                    "$OutputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::OutputEncoding=[Text.Encoding]::UTF8; Write-Output ('PROBE_PW_OK_' + (77+1))\r".as_bytes().to_vec()
                };
                let w = WriteFile(h_in_write, Some(&payload), Some(&mut wr), None);
                println!("t={ms}ms write_cmd ok={} wr={wr}", w.is_ok());
            }
            if !wrote_exit && ms >= 4200 {
                wrote_exit = true;
                let mut wr = 0u32;
                let _ = WriteFile(h_in_write, Some(b"exit\r"), Some(&mut wr), None);
            }
            let mut avail = 0u32;
            if PeekNamedPipe(h_out_read, None, 0, None, Some(&mut avail), None).is_ok() && avail > 0
            {
                let want = (avail as usize).min(buf.len());
                let mut nread = 0u32;
                if ReadFile(h_out_read, Some(&mut buf[..want]), Some(&mut nread), None).is_ok() {
                    raw.extend_from_slice(&buf[..nread as usize]);
                }
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        let mut code_end = 0u32;
        GetExitCodeProcess(pi.hProcess, &mut code_end).unwrap();
        let text = String::from_utf8_lossy(&raw);
        let has_ok = text.contains("PROBE_CMD_OK_123") || text.contains("PROBE_PW_OK_78");
        println!(
            "RESULT {} prog={} final_exit={} total_bytes={} got_banner_or_prompt={} got_cmd_output={} pty_still_alive_at_end={}",
            name,
            prog,
            code_end,
            raw.len(),
            raw.len() > 200 || text.contains("PS "),
            has_ok,
            code_end == 259
        );
        let escaped: String = raw
            .iter()
            .take(1800)
            .flat_map(|b| std::ascii::escape_default(*b))
            .map(char::from)
            .collect();
        println!("RAW: [{}]", escaped);

        let _ = CloseHandle(h_in_write);
        let _ = CloseHandle(h_out_read);
        ClosePseudoConsole(hpc);
        std::thread::sleep(Duration::from_millis(200));
        let _ = CloseHandle(pi.hProcess);
        DeleteProcThreadAttributeList(list);
    }
}
