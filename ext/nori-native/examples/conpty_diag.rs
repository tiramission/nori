//! Standalone Win32 ConPTY probe used in CI diagnostics to isolate child-exit behavior.
//! Runs several process-creation variants (env block, handle closing order, pipe inheritance)
//! and prints handle lifetimes, exit codes and raw bytes read. Never creates visible windows.

#[cfg(not(windows))]
fn main() {
    println!("conpty_diag is Windows-only");
}

#[cfg(windows)]
fn main() {
    run_all();
}

#[cfg(windows)]
fn run_all() {
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::{
        CloseHandle, HANDLE, HANDLE_FLAG_INHERIT, SetHandleInformation,
    };
    use windows::Win32::Security::SECURITY_ATTRIBUTES;
    use windows::Win32::Storage::FileSystem::{ReadFile, WriteFile};
    use windows::Win32::System::Console::{COORD, ClosePseudoConsole, CreatePseudoConsole};
    use windows::Win32::System::Pipes::{CreatePipe, PeekNamedPipe};
    use windows::Win32::System::Threading::{
        CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
        EXTENDED_STARTUPINFO_PRESENT, GetExitCodeProcess, InitializeProcThreadAttributeList,
        LPPROC_THREAD_ATTRIBUTE_LIST, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION,
        STARTUPINFOEXW, UpdateProcThreadAttribute,
    };
    use windows::core::PCWSTR;

    struct Variant {
        name: &'static str,
        env_block: bool,
        inherit_pipe_sa: bool,
        close_before_spawn: bool,
    }

    let variants = [
        Variant {
            name: "A-current-custom-env-close-before",
            env_block: true,
            inherit_pipe_sa: false,
            close_before_spawn: true,
        },
        Variant {
            name: "B-inherit-os-env-lpEnvironment-null",
            env_block: false,
            inherit_pipe_sa: false,
            close_before_spawn: true,
        },
        Variant {
            name: "C-close-pipe-ends-AFTER-CreateProcess",
            env_block: false,
            inherit_pipe_sa: false,
            close_before_spawn: false,
        },
        Variant {
            name: "D-inheritable-pipe-sa-os-env",
            env_block: false,
            inherit_pipe_sa: true,
            close_before_spawn: true,
        },
    ];

    for v in &variants {
        unsafe {
            println!("=== VARIANT {} ===", v.name);
            let sa = SECURITY_ATTRIBUTES {
                nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: std::ptr::null_mut(),
                bInheritHandle: v.inherit_pipe_sa.into(),
            };
            let sa_ptr: Option<*const SECURITY_ATTRIBUTES> = if v.inherit_pipe_sa {
                Some(&sa as *const SECURITY_ATTRIBUTES)
            } else {
                None
            };
            let mut h_in_read = HANDLE::default();
            let mut h_in_write = HANDLE::default();
            let mut h_out_read = HANDLE::default();
            let mut h_out_write = HANDLE::default();
            if CreatePipe(&mut h_in_read, &mut h_in_write, sa_ptr, 65536).is_err()
                || CreatePipe(&mut h_out_read, &mut h_out_write, sa_ptr, 65536).is_err()
            {
                println!("CreatePipe failed");
                continue;
            }
            let _ = SetHandleInformation(
                h_in_write,
                HANDLE_FLAG_INHERIT.0,
                windows::Win32::Foundation::HANDLE_FLAGS(0),
            );
            let _ = SetHandleInformation(
                h_out_read,
                HANDLE_FLAG_INHERIT.0,
                windows::Win32::Foundation::HANDLE_FLAGS(0),
            );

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
            println!(
                "CreatePseudoConsole OK hpc=0x{:x} h_in_write=0x{:x} h_out_read=0x{:x}",
                hpc.0, h_in_write.0 as isize, h_out_read.0 as isize
            );

            let conhost_before = conhost_pids();
            if v.close_before_spawn {
                let _ = CloseHandle(h_in_read);
                let _ = CloseHandle(h_out_write);
            }

            let mut attr_size: usize = 0;
            let _ = InitializeProcThreadAttributeList(None, 1, None, &mut attr_size);
            let words = attr_size.div_ceil(std::mem::size_of::<usize>()).max(16);
            let mut attr_buf = vec![0usize; words];
            let list =
                LPPROC_THREAD_ATTRIBUTE_LIST(attr_buf.as_mut_ptr() as *mut core::ffi::c_void);
            if InitializeProcThreadAttributeList(Some(list), 1, None, &mut attr_size).is_err() {
                println!("InitializeProcThreadAttributeList failed");
                continue;
            }
            let hpc_raw = hpc.0;
            let upd = UpdateProcThreadAttribute(
                list,
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                Some(hpc_raw as usize as *const core::ffi::c_void),
                std::mem::size_of::<isize>(),
                None,
                None,
            );
            println!(
                "UpdateProcThreadAttribute ok={} attr_size={}",
                upd.is_ok(),
                attr_size
            );

            let mut si: STARTUPINFOEXW = std::mem::zeroed();
            si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
            si.lpAttributeList = list;

            let mut cmdline: Vec<u16> =
                "cmd.exe".encode_utf16().chain(std::iter::once(0)).collect();

            let env_u16: Vec<u16> = if v.env_block {
                let mut pairs: Vec<String> = std::env::vars()
                    .map(|(k, val)| format!("{k}={val}"))
                    .collect();
                pairs.push("DIAG_VAR=hello".to_string());
                pairs.sort_by_key(|s| s.to_uppercase());
                let mut w: Vec<u16> = Vec::new();
                for p in pairs {
                    w.extend(p.encode_utf16());
                    w.push(0);
                }
                w.push(0);
                w
            } else {
                Vec::new()
            };
            let env_ptr = if v.env_block {
                Some(env_u16.as_ptr() as *const core::ffi::c_void)
            } else {
                None
            };
            let flags = if v.env_block {
                EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT
            } else {
                EXTENDED_STARTUPINFO_PRESENT
            };

            let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
            let created = CreateProcessW(
                PCWSTR::null(),
                Some(windows::core::PWSTR(cmdline.as_mut_ptr())),
                None,
                None,
                false,
                flags,
                env_ptr,
                PCWSTR::null(),
                &si.StartupInfo as *const _,
                &mut pi as *mut _,
            );
            println!(
                "CreateProcessW ok={} child_pid={} hProcess=0x{:x}",
                created.is_ok(),
                pi.dwProcessId,
                pi.hProcess.0 as isize
            );
            if !created.is_ok() {
                continue;
            }
            if !v.close_before_spawn {
                let _ = CloseHandle(h_in_read);
                let _ = CloseHandle(h_out_write);
            }
            let _ = CloseHandle(pi.hThread);

            let t0 = Instant::now();
            let mut next_poll_ms = 100u64;
            let mut wrote_input = false;
            let mut raw_all: Vec<u8> = Vec::new();
            let mut buf = vec![0u8; 8192];
            while t0.elapsed() < Duration::from_millis(3500) {
                let mut code: u32 = 0;
                let gec = GetExitCodeProcess(pi.hProcess, &mut code);
                let avail = {
                    let mut a: u32 = 0;
                    let pk = PeekNamedPipe(h_out_read, None, 0, None, Some(&mut a), None);
                    if pk.is_err() { u32::MAX } else { a }
                };
                let ms = t0.elapsed().as_millis();
                if ms >= next_poll_ms as u128 {
                    println!(
                        "t={ms}ms child_pid={} GetExitCodeProcess ok={} code={code} (259=active) peek_avail={avail}",
                        pi.dwProcessId,
                        gec.is_ok()
                    );
                    next_poll_ms = match next_poll_ms {
                        100 => 300,
                        300 => 600,
                        600 => 1200,
                        _ => 2500,
                    };
                }
                if !wrote_input && ms >= 600 {
                    wrote_input = true;
                    let mut wr = 0u32;
                    let wres = WriteFile(
                        h_in_write,
                        Some(b"echo DIAG_MARKER_99\r"),
                        Some(&mut wr),
                        None,
                    );
                    println!("t={ms}ms WriteFile stdin ok={} wr={wr}", wres.is_ok());
                }
                if avail != u32::MAX && avail > 0 {
                    let mut nread = 0u32;
                    let want = (avail as usize).min(buf.len());
                    if ReadFile(h_out_read, Some(&mut buf[..want]), Some(&mut nread), None).is_ok()
                    {
                        raw_all.extend_from_slice(&buf[..nread as usize]);
                    }
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            let conhost_after = conhost_pids();
            let new_conhosts: Vec<u32> = conhost_after
                .iter()
                .copied()
                .filter(|p| !conhost_before.contains(p))
                .collect();
            let mut code_end: u32 = 0;
            let _ = GetExitCodeProcess(pi.hProcess, &mut code_end);
            let escaped: String = raw_all
                .iter()
                .take(2500)
                .flat_map(|b| std::ascii::escape_default(*b))
                .map(char::from)
                .collect();
            println!(
                "END {} child_exit_code={code_end} total_raw_bytes={} new_conhosts={:?} raw=[{}]",
                v.name,
                raw_all.len(),
                new_conhosts,
                escaped
            );
            DeleteProcThreadAttributeList(list);
            let _ = CloseHandle(h_in_write);
            let _ = CloseHandle(h_out_read);
            let _ = CloseHandle(pi.hProcess);
            ClosePseudoConsole(hpc);
        }
    }
}

#[cfg(windows)]
fn conhost_pids() -> Vec<u32> {
    let mut out = Vec::new();
    unsafe {
        use windows::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
            TH32CS_SNAPPROCESS,
        };
        if let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
            let mut pe: PROCESSENTRY32W = std::mem::zeroed();
            pe.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            if Process32FirstW(snap, &mut pe).is_ok() {
                loop {
                    let len = pe
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(pe.szExeFile.len());
                    let name = String::from_utf16_lossy(&pe.szExeFile[..len]).to_lowercase();
                    if name == "conhost.exe" {
                        out.push(pe.th32ProcessID);
                    }
                    if Process32NextW(snap, &mut pe).is_err() {
                        break;
                    }
                }
            }
            let _ = windows::Win32::Foundation::CloseHandle(snap);
        }
    }
    out
}
