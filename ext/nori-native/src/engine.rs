//! Pure-Rust session engine: ConPTY lifecycle, VT/Grid processing, input encoding,
//! selection, search, scrollback, configuration & persistence, and render snapshots.
//!
//! Zero `nsh-core` macro dependencies so it compiles and runs unit tests in seconds with
//! plain `cargo test`. `term.rs` (`#[module]`) and `surface.rs` (`#[component]`) wrap it.

use crate::config::{self, AppConfig, Profile};
use crate::encoding::{EncodingMode, StreamDecoder, encode_input};
use crate::grid::{
    Color, CursorShape, FLAG_BOLD, FLAG_FAINT, FLAG_INVISIBLE, FLAG_ITALIC, FLAG_REVERSE,
    FLAG_STRIKE, FLAG_UNDERLINE, FLAG_UNDERLINE_2, Grid, GridEvent, MatchSpan, Row, Selection,
};
use crate::keys;
use crate::palette::{self, Palette};
use crate::paths::{self, AppPaths};
use crate::pty::{self, ConPty};
use crate::split_tree;
use crate::sys;
use crate::updater;
use crate::vt::VtParser;
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

// ---- Runtime paths (isolated under cargo test, exact app paths in real runs) ----

fn runtime_root_dir() -> PathBuf {
    if cfg!(test) {
        std::env::temp_dir().join(format!("nori-eng-test-{}", std::process::id()))
    } else {
        paths::global().data_dir.clone()
    }
}

pub fn runtime_config_path() -> PathBuf {
    runtime_root_dir().join("config.json")
}

/// User theme directory hot-loaded by `palette` (`<data dir>/themes`).
pub fn runtime_themes_dir() -> PathBuf {
    runtime_root_dir().join("themes")
}

pub fn runtime_session_path() -> PathBuf {
    runtime_root_dir().join("session.json")
}

pub fn runtime_logs_dir() -> PathBuf {
    if cfg!(test) {
        runtime_root_dir().join("logs")
    } else {
        paths::global().logs_dir.clone()
    }
}

pub fn effective_paths() -> AppPaths {
    paths::global().clone()
}

// ---- System dark-mode detection ----

pub fn system_is_dark() -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RegGetValueW};
        use windows::core::PCWSTR;
        let sub: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let val: Vec<u16> = "AppsUseLightTheme"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut dword: u32 = 1;
        let mut cb = 4u32;
        let err = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                PCWSTR(sub.as_ptr()),
                PCWSTR(val.as_ptr()),
                RRF_RT_REG_DWORD,
                None,
                Some(&mut dword as *mut u32 as *mut core::ffi::c_void),
                Some(&mut cb as *mut u32),
            )
        };
        if err.is_ok() {
            return dword == 0;
        }
    }
    true
}

// ---- Global live config ----

static LIVE_CONFIG: OnceLock<RwLock<AppConfig>> = OnceLock::new();
static CONFIG_WARNING: OnceLock<Mutex<Option<String>>> = OnceLock::new();
static INIT_ONCE: OnceLock<()> = OnceLock::new();

pub fn config_warning_slot() -> &'static Mutex<Option<String>> {
    CONFIG_WARNING.get_or_init(|| Mutex::new(None))
}

pub fn ensure_init() {
    INIT_ONCE.get_or_init(|| {
        let report = config::load_from_file(&runtime_config_path(), sys::detect_profiles());
        if let Some(w) = &report.warning {
            log::warn!("Nori config load warning: {w}");
        }
        let auto_check = report.config.auto_check_updates;
        LIVE_CONFIG.get_or_init(|| RwLock::new(report.config));
        *lock(config_warning_slot()) = report.warning;
        updater::register_exit_cleanup_hook(close_all_sessions);

        // Auto-update startup check: background thread (never blocks UI or tests).
        let allow_auto = !cfg!(test)
            && std::env::var("NORI_DISABLE_AUTO_UPDATE_CHECK")
                .ok()
                .as_deref()
                != Some("1");
        if allow_auto
            && (auto_check || std::env::var("NORI_UPDATE_AUTO_APPLY").ok().as_deref() == Some("1"))
        {
            std::thread::Builder::new()
                .name("nori-update-init".into())
                .spawn(|| {
                    std::thread::sleep(Duration::from_millis(2500));
                    updater::check_for_updates_async(false);
                })
                .ok();
        }
    });
}

pub fn app_config() -> AppConfig {
    ensure_init();
    LIVE_CONFIG
        .get()
        .map(|l| l.read().unwrap_or_else(|e| e.into_inner()).clone())
        .unwrap_or_else(AppConfig::default_with_detected)
}

pub fn resolved_palette() -> Palette {
    let cfg = app_config();
    palette::resolve(&cfg.theme, system_is_dark())
}

// ---- Session shared state & LiveSession ----

pub struct SessionShared {
    pub grid: Grid,
    pub running: bool,
    pub exit_code: Option<u32>,
    pub has_child: bool,
    pub scroll_offset: usize,
    pub selection: Option<Selection>,
    pub sel_anchor: Option<(usize, usize)>,
    pub pending_clipboard: VecDeque<String>,
    pub pending_paste: Option<String>,
    pub search_query: String,
    pub search_case: bool,
    pub search_matches: Vec<MatchSpan>,
    pub search_active: usize,
    pub output_bytes: u64,
    pub started_ms: u64,
    /// PipeFallback has no console line editor: echo user input into the grid locally
    /// while sitting at a shell line prompt (like a tty in cooked ECHO mode).
    pub pipe_local_echo: bool,
    /// Bounded first-chunk raw byte capture (<=8KB) for transport diagnostics.
    pub raw_head: Vec<u8>,
    /// Last focus state delivered to this session (for deduping DEC 1004 reports).
    pub focused: bool,
    /// Last redraw signature handed to the native canvas (frozen during synchronized output).
    pub presented_sig: u64,
}

pub struct LiveSession {
    pub id: u32,
    pub profile: Profile,
    pub encoding: EncodingMode,
    pub pty: Arc<ConPty>,
    pub state: Arc<Mutex<SessionShared>>,
    pub closed: Arc<AtomicBool>,
}

impl LiveSession {
    /// Effective byte-stream encoding on the PTY transport: real ConPTY master pipes carry
    /// UTF-8 VT streams by Windows contract, while PipeFallback carries the child process's
    /// native pipe codepage (for example CP936/GBK from cmd.exe on Chinese Windows).
    pub fn wire_encoding(&self) -> EncodingMode {
        if self.pty.transport_kind() == "conpty" {
            EncodingMode::Utf8
        } else {
            self.encoding
        }
    }

    pub fn shutdown(&self) {
        if !self.closed.swap(true, Ordering::AcqRel) {
            self.pty.kill_tree();
            self.pty.close_io();
            let mut s = lock(&self.state);
            s.running = false;
            s.has_child = false;
            if s.exit_code.is_none() {
                s.exit_code = Some(1);
            }
        }
    }
}

impl Drop for LiveSession {
    fn drop(&mut self) {
        self.shutdown();
    }
}

struct EngineState {
    sessions: HashMap<u32, Arc<LiveSession>>,
}

static ENGINE: OnceLock<Mutex<EngineState>> = OnceLock::new();
static NEXT_SESSION_ID: AtomicU32 = AtomicU32::new(1);

fn engine() -> &'static Mutex<EngineState> {
    ENGINE.get_or_init(|| {
        Mutex::new(EngineState {
            sessions: HashMap::new(),
        })
    })
}

fn get_session(id: u32) -> Option<Arc<LiveSession>> {
    ensure_init();
    lock(engine()).sessions.get(&id).cloned()
}

fn spawn_live_session(
    id: u32,
    profile: Profile,
    cwd: &str,
    encoding: EncodingMode,
    cols: usize,
    rows: usize,
    scrollback_limit: usize,
) -> Result<Arc<LiveSession>, String> {
    let cols_c = cols.clamp(2, 1000) as u16;
    let rows_c = rows.clamp(1, 1000) as u16;
    // Opt-in PowerShell prompt integration is applied only to this spawn; the
    // stored LiveSession keeps the original profile so a restart follows the
    // current setting instead of accumulating startup arguments.
    let spawn_profile =
        crate::shell_integration::prepare_profile(&profile, app_config().shell_integration);
    let (pty, h_out_read) = ConPty::spawn(
        &spawn_profile.command,
        &spawn_profile.args,
        cwd_opt(cwd),
        &spawn_profile.env,
        cols_c,
        rows_c,
    )
    .map_err(|e| format!("启动 {} 失败: {e}", profile.name))?;

    let mut grid = Grid::new(cols_c as usize, rows_c as usize, scrollback_limit);
    grid.title = profile.name.clone();
    grid.cwd = cwd.to_string();
    grid.touch();

    let state = Arc::new(Mutex::new(SessionShared {
        grid,
        running: true,
        exit_code: None,
        has_child: false,
        scroll_offset: 0,
        selection: None,
        sel_anchor: None,
        pending_clipboard: VecDeque::new(),
        pending_paste: None,
        search_query: String::new(),
        search_case: false,
        search_matches: Vec::new(),
        search_active: 0,
        output_bytes: 0,
        started_ms: now_ms(),
        pipe_local_echo: false,
        raw_head: Vec::new(),
        focused: false,
        presented_sig: 0,
    }));
    let closed = Arc::new(AtomicBool::new(false));

    let thread_state = Arc::clone(&state);
    let thread_pty = Arc::clone(&pty);
    let thread_closed = Arc::clone(&closed);
    std::thread::Builder::new()
        .name(format!("nori-pty-reader-{id}"))
        .spawn(move || {
            reader_loop(
                id,
                h_out_read,
                thread_pty,
                thread_state,
                thread_closed,
                encoding,
            );
        })
        .map_err(|e| format!("无法启动会话读取线程: {e}"))?;

    Ok(Arc::new(LiveSession {
        id,
        profile,
        encoding,
        pty,
        state,
        closed,
    }))
}

fn cwd_opt(cwd: &str) -> Option<&str> {
    let t = cwd.trim();
    if t.is_empty() || !Path::new(t).is_dir() {
        None
    } else {
        Some(t)
    }
}

fn fallback_cwd() -> String {
    if let Ok(up) = std::env::var("USERPROFILE")
        && Path::new(&up).is_dir()
    {
        return up;
    }
    std::env::temp_dir().to_string_lossy().to_string()
}

fn resolve_cwd(cwd_arg: &str, profile: &Profile) -> String {
    for cand in [cwd_arg, profile.cwd.as_deref().unwrap_or("")] {
        if cwd_opt(cand).is_some() {
            return cand.to_string();
        }
    }
    if let Some(lc) = sys::initial_launch_cwd()
        && cwd_opt(&lc).is_some()
    {
        return lc;
    }
    fallback_cwd()
}

fn reader_loop(
    _id: u32,
    h_out_read: isize,
    pty: Arc<ConPty>,
    state: Arc<Mutex<SessionShared>>,
    closed: Arc<AtomicBool>,
    encoding: EncodingMode,
) {
    let wire_enc = if pty.transport_kind() == "conpty" {
        EncodingMode::Utf8
    } else {
        encoding
    };
    let mut decoder = StreamDecoder::new(wire_enc);
    let mut parser = VtParser::new();
    let mut buf = vec![0u8; 64 * 1024];
    let mut last_child_check = Instant::now() - Duration::from_secs(2);
    let mut exited_empty_ticks = 0u32;

    let mut exited_gracefully = false;
    let mut pipe_broken = false;

    'outer: while !closed.load(Ordering::Relaxed) {
        let burst_start = Instant::now();
        let mut did_read_any = false;
        loop {
            if closed.load(Ordering::Relaxed) {
                break 'outer;
            }
            let n = match pty::read_available_chunk(h_out_read, &mut buf) {
                Ok(n) => n,
                Err(_) => {
                    pipe_broken = true;
                    break 'outer;
                }
            };
            if n == 0 {
                break;
            }
            did_read_any = true;
            let chunk = &buf[..n];
            let utf8 = decoder.decode(chunk, false);
            let mut replies: Vec<Vec<u8>> = Vec::new();
            let mut copies: Vec<String> = Vec::new();
            {
                let mut s = lock(&state);
                s.output_bytes += n as u64;
                if s.raw_head.len() < 8192 {
                    let take = (8192 - s.raw_head.len()).min(chunk.len());
                    s.raw_head.extend_from_slice(&chunk[..take]);
                }
                parser.feed(&utf8, &mut s.grid);
                if pty.transport_kind() != "conpty" {
                    s.pipe_local_echo = !s.grid.using_alt && {
                        let cy = s.grid.cy.min(s.grid.rows.saturating_sub(1));
                        s.grid
                            .active_rows()
                            .get(cy)
                            .map(|r| r.text_raw().trim_end().ends_with('>'))
                            .unwrap_or(false)
                    };
                }
                for ev in s.grid.events.drain(..) {
                    match ev {
                        GridEvent::Reply(b) => replies.push(b),
                        GridEvent::ClipboardCopy(text) => copies.push(text),
                        _ => {}
                    }
                }
                for text in copies {
                    if clipboard_write_allowed(&app_config().clipboard_write)
                        && s.pending_clipboard.len() < 16
                    {
                        s.pending_clipboard.push_back(text);
                    }
                }
            }
            for r in replies {
                let _ = pty.write(&r);
            }
            if burst_start.elapsed() > Duration::from_millis(10) {
                // Yield so render/meta lock holders get immediate access during heavy floods.
                std::thread::sleep(Duration::from_micros(500));
                break;
            }
        }

        if !did_read_any {
            if !pty.is_running() {
                exited_empty_ticks += 1;
                if exited_empty_ticks >= 4 {
                    exited_gracefully = true;
                    break 'outer;
                }
            } else {
                exited_empty_ticks = 0;
            }
            std::thread::sleep(Duration::from_millis(4));
        }

        if last_child_check.elapsed() >= Duration::from_secs(1) {
            last_child_check = Instant::now();
            if !closed.load(Ordering::Relaxed) {
                let hc = pty.is_running() && pty::has_child_processes(pty.child_pid);
                lock(&state).has_child = hc;
            }
        }
    }

    // Unified finalization on EVERY exit path (broken pipe EOF, process exit, or explicit close).
    // Without this, a PeekNamedPipe broken-pipe Err would skip updating running/exit_code and leave
    // the session permanently marked running=true in meta_json.
    if pipe_broken && pty.is_running() && !closed.load(Ordering::Relaxed) {
        // Pipe broke before process handle signaled exit: give kernel a brief moment to publish exit code.
        let deadline = Instant::now() + Duration::from_millis(400);
        while pty.is_running() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
    }
    if exited_gracefully || pipe_broken {
        // Best-effort final drain of any bytes still buffered in the pipe before closing.
        loop {
            match pty::read_available_chunk(h_out_read, &mut buf) {
                Ok(n) if n > 0 => {
                    let utf8 = decoder.decode(&buf[..n], false);
                    lock(&state).output_bytes += n as u64;
                    let mut s = lock(&state);
                    parser.feed(&utf8, &mut s.grid);
                    s.grid.events.clear();
                }
                _ => break,
            }
        }
    }
    {
        let tail = decoder.decode(&[], true);
        let mut s = lock(&state);
        if !tail.is_empty() {
            parser.feed(&tail, &mut s.grid);
        }
        if exited_gracefully || pipe_broken {
            s.grid.touch();
            s.pipe_local_echo = false;
            s.running = false;
            s.exit_code = pty.exit_code();
            s.has_child = false;
        }
        s.grid.events.clear();
    }

    pty::close_read_pipe(h_out_read);
}

// ---- Session lifecycle APIs ----

fn normalize_profile_arg(profile_arg: &str) -> Result<Profile, String> {
    let trimmed = profile_arg.trim();
    let mut profile = if trimmed.starts_with('{') {
        serde_json::from_str::<Profile>(trimmed)
            .map_err(|e| format!("Shell 配置 JSON 无效：{e}"))?
    } else if trimmed.is_empty() {
        app_config().default_profile()
    } else {
        app_config()
            .profile_by_id(trimmed)
            .unwrap_or_else(|| app_config().default_profile())
    };
    if profile.name.is_empty() {
        profile.name = "Shell".to_string();
    }
    if profile.id.is_empty() {
        profile.id = "custom".to_string();
    }
    if profile.command.trim().is_empty() {
        return Err("Shell 配置的命令为空".to_string());
    }
    Ok(profile)
}

pub fn create_session(
    cols: u32,
    rows: u32,
    profile_arg: &str,
    cwd: &str,
    encoding_override: &str,
) -> Result<u32, String> {
    ensure_init();
    let profile = normalize_profile_arg(profile_arg)?;
    let enc = if encoding_override.trim().is_empty() {
        EncodingMode::from_str_loose(&profile.encoding)
    } else {
        EncodingMode::from_str_loose(encoding_override)
    };
    let resolved_cwd = resolve_cwd(cwd, &profile);
    let cfg = app_config();
    let cols = if cols == 0 { 80 } else { cols };
    let rows = if rows == 0 { 24 } else { rows };
    let id = NEXT_SESSION_ID.fetch_add(1, Ordering::Relaxed);
    let live = spawn_live_session(
        id,
        profile,
        &resolved_cwd,
        enc,
        cols as usize,
        rows as usize,
        cfg.scrollback_lines,
    )?;
    lock(engine()).sessions.insert(id, live);
    log::info!(
        "Nori session {id} created (mode={:?}, cwd={resolved_cwd})",
        paths::global().mode
    );
    Ok(id)
}

pub fn close_session(id: u32) -> bool {
    let removed = lock(engine()).sessions.remove(&id);
    if let Some(s) = removed {
        s.shutdown();
        true
    } else {
        false
    }
}

pub fn close_all_sessions() {
    let drained: Vec<Arc<LiveSession>> = {
        let mut m = lock(engine());
        m.sessions.drain().map(|(_, v)| v).collect()
    };
    for s in &drained {
        s.shutdown();
    }
}

pub fn close_tab_sessions(ids: &[u32]) -> u32 {
    let mut closed = 0u32;
    for &id in ids {
        if close_session(id) {
            closed += 1;
        }
    }
    closed
}

pub fn restart_session(id: u32) -> Result<u32, String> {
    let old = get_session(id).ok_or_else(|| format!("会话 {id} 不存在或已关闭"))?;
    let profile = old.profile.clone();
    let enc = old.encoding;
    let cfg = app_config();
    let (cols, rows, cwd) = {
        let s = lock(&old.state);
        let c = if cwd_opt(&s.grid.cwd).is_some() {
            s.grid.cwd.clone()
        } else {
            fallback_cwd()
        };
        (s.grid.cols, s.grid.rows, c)
    };
    // Spawn the replacement before touching the live session so a failed restart
    // (missing executable, invalid profile, ...) leaves the current shell intact.
    let live = spawn_live_session(id, profile, &cwd, enc, cols, rows, cfg.scrollback_lines)?;
    // Replace entry under the same session id so split-tree leaf bindings stay valid.
    let previous = lock(engine()).sessions.insert(id, live);
    if let Some(prev) = previous {
        prev.shutdown();
    }
    drop(old); // release our lookup handle (no-op if it was the previous entry)
    Ok(id)
}

// ---- I/O & input ----

pub fn write_bytes(id: u32, bytes: &[u8]) -> bool {
    let Some(s) = get_session(id) else {
        return false;
    };
    {
        let mut st = lock(&s.state);
        st.scroll_offset = 0;
    }
    if !s.closed.load(Ordering::Relaxed) && s.pty.is_running() {
        return s.pty.write(bytes).is_ok();
    }
    false
}

/// Local cooked-mode echo for PipeFallback shells (anonymous pipes have no conhost line echo).
/// Only active when the cursor line is a shell prompt ending with `>` and not in alt screen.
fn pipe_local_echo_text(s: &LiveSession, text: &str) {
    if s.pty.transport_kind() == "conpty" || text.is_empty() {
        return;
    }
    let mut st = lock(&s.state);
    if !st.pipe_local_echo || st.grid.using_alt || text.contains('\x1b') {
        return;
    }
    let mut out = String::with_capacity(text.len() + 4);
    let mut submitted = false;
    for c in text.chars() {
        match c {
            '\r' | '\n' => {
                out.push_str("\r\n");
                submitted = true;
            }
            '\x08' | '\x7f' => out.push_str("\x08 \x08"),
            '\x03' => {}
            c if !c.is_control() => out.push(c),
            _ => {}
        }
    }
    if !out.is_empty() {
        let mut vp = VtParser::new();
        vp.feed(out.as_bytes(), &mut st.grid);
        st.grid.events.clear();
        st.grid.touch();
        st.scroll_offset = 0;
    }
    if submitted {
        st.pipe_local_echo = false;
    }
}

pub fn write_input(id: u32, text: &str) -> bool {
    let Some(s) = get_session(id) else {
        return false;
    };
    let bytes = encode_input(text, s.wire_encoding());
    let ok = write_bytes(id, &bytes);
    if ok {
        pipe_local_echo_text(&s, text);
    }
    ok
}

pub fn write_key(
    id: u32,
    key: &str,
    code: &str,
    ctrl: bool,
    alt: bool,
    shift: bool,
    meta: bool,
) -> bool {
    let Some(s) = get_session(id) else {
        return false;
    };
    if !s.pty.is_running() {
        if key.eq_ignore_ascii_case("enter") {
            return restart_session(id).is_ok();
        }
        return false;
    }
    let app_cursor = lock(&s.state).grid.modes.application_cursor;
    let bytes = keys::encode_key(key, code, ctrl, alt, shift, meta, app_cursor);
    if bytes.is_empty() {
        return false;
    }
    let ok = write_bytes(id, &bytes);
    if ok {
        if key.eq_ignore_ascii_case("enter") && !ctrl && !alt && !meta {
            pipe_local_echo_text(&s, "\r");
        } else if !ctrl && !alt && !meta && key.chars().count() == 1 {
            pipe_local_echo_text(&s, key);
        }
    }
    ok
}

pub fn paste(id: u32, text: &str, confirmed: bool) -> String {
    let Some(s) = get_session(id) else {
        return json!({"status": "error", "error": "会话不存在或已关闭"}).to_string();
    };
    if !s.pty.is_running() {
        return json!({"status": "error", "error": "Shell 进程已退出，无法粘贴"}).to_string();
    }
    let cfg = app_config();
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    let trimmed_end = normalized.trim_end_matches('\n');
    let logical_lines = if trimmed_end.is_empty() {
        1
    } else {
        trimmed_end.matches('\n').count() + 1
    };
    let needs_guard = cfg.paste_confirm_multiline && logical_lines > 1;

    if needs_guard && !confirmed {
        let preview = paste_preview(&normalized);
        lock(&s.state).pending_paste = Some(text.to_string());
        return json!({
            "status": "confirm",
            "lines": logical_lines,
            "preview": preview,
            "bracketed": s_bracketed(&s, &cfg),
        })
        .to_string();
    }

    let mut st = lock(&s.state);
    let pending = st.pending_paste.take();
    st.pending_paste = None;
    drop(st);
    let to_send = if confirmed && text.is_empty() {
        pending.unwrap_or_default()
    } else {
        text.to_string()
    };
    let pipe_transport = s.pty.transport_kind() != "conpty";
    let bracketed = s_bracketed(&s, &cfg);
    let bytes = prepare_paste_payload(&to_send, pipe_transport, bracketed, s.wire_encoding());
    let ok = write_bytes(id, &bytes);
    if ok && pipe_transport {
        pipe_local_echo_text(&s, &to_send.replace('\n', "\r"));
    }
    json!({"status": if ok { "sent" } else { "error" }, "bytes": bytes.len(), "bracketed": bracketed}).to_string()
}

/// Builds a human-readable multi-line preview for the paste confirmation banner.
/// Keeps real line breaks (the UI renders up to three lines) instead of joining lines with a
/// control-picture glyph that many terminal/UI fonts render as an unreadable box. Tabs become
/// spaces, trailing blank lines are dropped, and the excerpt is capped at 220 characters.
fn paste_preview(normalized: &str) -> String {
    let mut out = String::new();
    for (count, ch) in normalized.chars().enumerate() {
        if count >= 220 {
            out.push('…');
            break;
        }
        out.push(if ch == '\t' { ' ' } else { ch });
    }
    out.trim_end_matches('\n').to_string()
}

/// Finalize bytes to write for a paste.
///
/// On real ConPTY (`conpty`), the console line editor (PSReadLine / readline / conhost)
/// receives input events and applies bracketed-paste rules: the last pasted line stays
/// on the prompt for review unless a trailing newline was explicitly pasted, so we do
/// NOT append an Enter there.
///
/// On anonymous-pipe fallback (`pipe-fallback`), PowerShell is driven by our embedded
/// `ReadLine()` loop with no line editor. Without a terminating newline the last pasted
/// line would sit in `StreamReader` forever and glue itself onto the next typed command.
/// Therefore non-bracketed pipe pastes terminate the final line with CR (normalized to
/// CRLF by `pty.write`), and bracketed sequences are never wrapped on raw pipes because
/// `ReadLine()` treats `ESC[200~` as literal characters.
pub(crate) fn prepare_paste_payload(
    to_send: &str,
    pipe_transport: bool,
    bracketed: bool,
    enc: EncodingMode,
) -> Vec<u8> {
    if pipe_transport {
        let mut payload = to_send.replace("\r\n", "\n").replace('\n', "\r");
        let safe = payload.replace("\x1b[201~", "");
        payload = safe;
        if !payload.ends_with('\r') {
            payload.push('\r');
        }
        return encode_input(&payload, enc);
    }
    keys::encode_paste(to_send, bracketed && !pipe_transport, enc)
}

fn s_bracketed(s: &LiveSession, cfg: &AppConfig) -> bool {
    // Bracketed-paste escape framing is only meaningful when a real VT input stream
    // (ConPTY) delivers markers to the application's input parser.
    s.pty.transport_kind() == "conpty"
        && cfg.bracketed_paste
        && lock(&s.state).grid.modes.bracketed_paste
}

pub fn cancel_pending_paste(id: u32) {
    if let Some(s) = get_session(id) {
        lock(&s.state).pending_paste = None;
    }
}

pub fn has_selection(id: u32) -> bool {
    get_session(id)
        .and_then(|s| {
            let st = lock(&s.state);
            st.selection.as_ref().map(|_| true)
        })
        .unwrap_or(false)
}

pub fn selection_text(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return String::new();
    };
    let st = lock(&s.state);
    match &st.selection {
        Some(sel) => st.grid.selection_text(sel),
        None => String::new(),
    }
}

fn clamp_pos(grid: &Grid, abs_line: usize, col: usize) -> (usize, usize) {
    let total = grid.total_lines().max(1);
    let l = abs_line.min(total - 1);
    let c = col.min(grid.cols.saturating_sub(1));
    (l, c)
}

pub fn selection_begin(id: u32, abs_line: u32, col: u32, rectangular: bool) {
    if let Some(s) = get_session(id) {
        let mut st = lock(&s.state);
        let (l, c) = clamp_pos(&st.grid, abs_line as usize, col as usize);
        st.sel_anchor = Some((l, c));
        st.selection = Some(Selection {
            start_line: l,
            start_col: c,
            end_line: l,
            end_col: c,
            rectangular,
        });
    }
}

pub fn selection_update(id: u32, abs_line: u32, col: u32) {
    if let Some(s) = get_session(id) {
        let mut st = lock(&s.state);
        if let Some((al, ac)) = st.sel_anchor {
            let (l, c) = clamp_pos(&st.grid, abs_line as usize, col as usize);
            let rectangular = st.selection.map(|s| s.rectangular).unwrap_or(false);
            st.selection = Some(Selection {
                start_line: al,
                start_col: ac,
                end_line: l,
                end_col: c,
                rectangular,
            });
        }
    }
}

pub fn selection_end(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return String::new();
    };
    let mut st = lock(&s.state);
    st.sel_anchor = None;
    if let Some(sel) = st.selection {
        if sel.start_line == sel.end_line && sel.start_col == sel.end_col {
            st.selection = None;
            return String::new();
        }
        return st.grid.selection_text(&sel);
    }
    String::new()
}

pub fn select_word(id: u32, abs_line: u32, col: u32) -> String {
    let Some(s) = get_session(id) else {
        return String::new();
    };
    let mut st = lock(&s.state);
    let (l, c) = clamp_pos(&st.grid, abs_line as usize, col as usize);
    match st.grid.select_word_at(l, c) {
        Some(sel) => {
            let text = st.grid.selection_text(&sel);
            st.selection = Some(sel);
            st.sel_anchor = None;
            text
        }
        None => String::new(),
    }
}

pub fn select_all(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return String::new();
    };
    let mut st = lock(&s.state);
    let last_line = st.grid.total_lines().saturating_sub(1);
    let last_col = st.grid.cols.saturating_sub(1);
    let sel = Selection {
        start_line: 0,
        start_col: 0,
        end_line: last_line,
        end_col: last_col,
        rectangular: false,
    };
    let text = st.grid.selection_text(&sel);
    st.selection = Some(sel);
    text
}

pub fn clear_selection(id: u32) {
    if let Some(s) = get_session(id) {
        let mut st = lock(&s.state);
        st.selection = None;
        st.sel_anchor = None;
    }
}

pub fn scroll_lines(id: u32, delta_lines: i32) -> i32 {
    let Some(s) = get_session(id) else { return 0 };
    let mut st = lock(&s.state);
    if st.grid.using_alt {
        return 0;
    }
    let sb = st.grid.scrollback_len();
    let cur = st.scroll_offset as i64;
    let next = (cur + delta_lines as i64).clamp(0, sb as i64) as usize;
    st.scroll_offset = next;
    next as i32
}

pub fn set_scroll_offset(id: u32, offset: u32) {
    if let Some(s) = get_session(id) {
        let mut st = lock(&s.state);
        let sb = st.grid.scrollback_len();
        st.scroll_offset = (offset as usize).min(sb);
    }
}

#[allow(clippy::too_many_arguments)]
pub fn mouse_report(
    id: u32,
    button: i32,
    col: u32,
    row: u32,
    release: bool,
    motion: bool,
    ctrl: bool,
    alt: bool,
    shift: bool,
    wheel: i32,
) -> bool {
    if shift {
        return false; // Shift bypasses mouse reporting (standard selection/scroll override).
    }
    let Some(s) = get_session(id) else {
        return false;
    };
    let (enabled, click_only, sgr) = {
        let st = lock(&s.state);
        let m = &st.grid.modes;
        (
            st.grid.mouse_reporting_enabled(),
            m.mouse_click && !m.mouse_button_motion && !m.mouse_any_motion,
            m.mouse_sgr,
        )
    };
    if !enabled || (motion && click_only && wheel == 0) {
        return false;
    }
    let bytes = keys::encode_mouse(
        button,
        col as usize,
        row as usize,
        release,
        motion,
        sgr,
        ctrl,
        alt,
        shift,
        wheel,
    );
    s.pty.write(&bytes).is_ok()
}

// ---- Search ----

pub fn search_set(id: u32, query: &str, case_sensitive: bool) -> String {
    let Some(s) = get_session(id) else {
        return json!({"count":0,"activeIndex":-1}).to_string();
    };
    let mut st = lock(&s.state);
    st.search_query = query.to_string();
    st.search_case = case_sensitive;
    st.search_matches = st.grid.search(query, case_sensitive);
    let count = st.search_matches.len();
    if count == 0 {
        st.search_active = 0;
        return json!({"count": 0, "activeIndex": -1}).to_string();
    }
    // Prefer first match from current cursor line onwards, wrapping.
    let cursor_abs = st.grid.cursor_abs().0;
    let idx = st
        .search_matches
        .iter()
        .position(|m| m.start_line >= cursor_abs)
        .unwrap_or(0);
    st.search_active = idx;
    scroll_to_match_locked(&mut st, idx);
    json!({"count": count, "activeIndex": idx}).to_string()
}

fn scroll_to_match_locked(st: &mut SessionShared, idx: usize) {
    let count = st.search_matches.len();
    if count == 0 {
        return;
    }
    st.search_active = idx % count;
    let target_line = st.search_matches[st.search_active].start_line;
    let total = st.grid.total_lines();
    let rows = st.grid.rows.max(1);
    let desired_bottom_line = target_line + rows / 2;
    let bottom_visible = total.saturating_sub(1);
    st.scroll_offset = bottom_visible
        .saturating_sub(desired_bottom_line)
        .min(st.grid.scrollback_len());
}

pub fn search_step(id: u32, delta: i32) -> String {
    let Some(s) = get_session(id) else {
        return json!({"count":0,"activeIndex":-1}).to_string();
    };
    let mut st = lock(&s.state);
    let count = st.search_matches.len();
    if count == 0 {
        return json!({"count": 0, "activeIndex": -1}).to_string();
    }
    let next = (st.search_active as i64 + delta as i64).rem_euclid(count as i64) as usize;
    scroll_to_match_locked(&mut st, next);
    json!({"count": count, "activeIndex": next}).to_string()
}

pub fn search_clear(id: u32) {
    if let Some(s) = get_session(id) {
        let mut st = lock(&s.state);
        st.search_matches.clear();
        st.search_query.clear();
        st.search_active = 0;
    }
}

// ---- Session metadata, resize, export ----

pub fn resize_session(id: u32, cols: u32, rows: u32) {
    let Some(s) = get_session(id) else { return };
    let cols = cols.clamp(2, 1000);
    let rows = rows.clamp(1, 1000);
    {
        let mut st = lock(&s.state);
        if st.grid.cols != cols as usize || st.grid.rows != rows as usize {
            st.grid.resize(cols as usize, rows as usize);
            st.scroll_offset = 0;
            st.selection = None;
        }
    }
    let _ = s.pty.resize(cols as u16, rows as u16);
}

pub fn set_scrollback_limit(id: u32, limit: usize) {
    if let Some(s) = get_session(id) {
        lock(&s.state).grid.set_scrollback_limit(limit);
    }
}

pub fn meta_json(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return json!({"exists": false, "running": false, "exitCode": -1}).to_string();
    };
    let st = lock(&s.state);
    let shape = match st.grid.cursor_shape {
        CursorShape::Block => "block",
        CursorShape::Bar => "bar",
        CursorShape::Underline => "underline",
    };
    let running = st.running;
    json!({
        "exists": true,
        "id": s.id,
        "title": st.grid.title,
        "cwd": st.grid.cwd,
        "running": running,
        "exitCode": st.exit_code.map(|c| c as i64).unwrap_or(-1),
        "cols": st.grid.cols,
        "rows": st.grid.rows,
        "hasChild": st.has_child,
        "bracketedPaste": st.grid.modes.bracketed_paste,
        "mouseMode": st.grid.mouse_reporting_enabled(),
        "appCursor": st.grid.modes.application_cursor,
        "cursorVisible": st.grid.modes.cursor_visible,
        "cursorShape": shape,
        "cursorCol": st.grid.cx,
        "cursorRow": st.grid.cy,
        "scrollOffset": st.scroll_offset,
        "scrollbackLen": st.grid.scrollback_len(),
        "bellCount": st.grid.bell_count,
        "generation": st.grid.generation,
        "usingAlt": st.grid.using_alt,
        "outputBytes": st.output_bytes,
        "lastExitCode": st.grid.last_command_exit.map(|c| c as i64),
        "synchronizedOutput": st.grid.modes.synchronized_output,
        "encoding": s.wire_encoding().label(),
        "transport": s.pty.transport_kind(),
        "profileId": s.profile.id,
        "profileName": s.profile.name,
        "uptimeMs": now_ms().saturating_sub(st.started_ms),
    })
    .to_string()
}

pub fn cursor_rect_json(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return json!({"col":0,"row":0,"visible":false}).to_string();
    };
    let st = lock(&s.state);
    json!({
        "col": st.grid.cx,
        "row": st.grid.cy,
        "visible": st.grid.modes.cursor_visible && st.scroll_offset == 0,
        "shape": meta_shape_name(&st.grid.cursor_shape),
    })
    .to_string()
}

fn meta_shape_name(s: &CursorShape) -> &'static str {
    match s {
        CursorShape::Block => "block",
        CursorShape::Bar => "bar",
        CursorShape::Underline => "underline",
    }
}

pub fn has_child_live(id: u32) -> bool {
    get_session(id)
        .map(|s| s.pty.is_running() && pty::has_child_processes(s.pty.child_pid))
        .unwrap_or(false)
}

pub fn poll_clipboard(id: u32) -> String {
    if let Some(s) = get_session(id) {
        lock(&s.state)
            .pending_clipboard
            .pop_front()
            .unwrap_or_default()
    } else {
        String::new()
    }
}

/// OSC 52 clipboard writes are allowed unless the user configured `clipboardWrite = "deny"`.
fn clipboard_write_allowed(policy: &str) -> bool {
    policy != "deny"
}

/// Delivers a DEC 1004 Focus In/Out report when this session has focus reporting enabled.
/// Returns true when bytes were written to the PTY.
pub fn set_session_focus(id: u32, focused: bool) -> bool {
    let Some(s) = get_session(id) else {
        return false;
    };
    let report = {
        let mut st = lock(&s.state);
        if st.focused == focused {
            return false;
        }
        st.focused = focused;
        if st.grid.modes.focus_reporting && !s.closed.load(Ordering::Relaxed) {
            Some(crate::keys::encode_focus_report(focused))
        } else {
            None
        }
    };
    match report {
        Some(seq) => s.pty.write(seq).is_ok(),
        None => false,
    }
}

/// OSC 8 link at a visible screen cell (0-based screen row/col, scrollback-aware).
pub fn link_at_view_json(id: u32, view_row: u32, col: u32) -> String {
    let Some(s) = get_session(id) else {
        return "{}".to_string();
    };
    let st = lock(&s.state);
    let g = &st.grid;
    let off = if g.using_alt {
        0
    } else {
        st.scroll_offset.min(g.scrollback_len())
    };
    let first_abs = g.scrollback_len().saturating_sub(off);
    let abs_line = first_abs + view_row as usize;
    match g.link_at(abs_line, col as usize) {
        Some(url) => json!({"url": url}).to_string(),
        None => "{}".to_string(),
    }
}

/// OSC 133 prompt marker lines and the latest command exit status.
pub fn prompts_json(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return json!({"prompts": [], "lastExitCode": null}).to_string();
    };
    let st = lock(&s.state);
    let prompts = st.grid.prompt_lines();
    json!({
        "prompts": prompts,
        "lastExitCode": st.grid.last_command_exit,
        "usingAlt": st.grid.using_alt,
        "scrollbackLen": st.grid.scrollback_len(),
    })
    .to_string()
}

/// Moves the viewport to the previous (-1) or next (+1) OSC 133 prompt marker.
/// Returns the resulting scroll offset, or -1 when there is no target in that direction.
pub fn jump_prompt(id: u32, direction: i32) -> i32 {
    let Some(s) = get_session(id) else {
        return -1;
    };
    let mut st = lock(&s.state);
    if st.grid.using_alt {
        return -1;
    }
    let prompts = st.grid.prompt_lines();
    if prompts.is_empty() {
        return -1;
    }
    let sb = st.grid.scrollback_len();
    let off = st.scroll_offset.min(sb);
    let reference = if off > 0 {
        sb.saturating_sub(off)
    } else {
        st.grid.cursor_abs().0
    };
    let target = if direction < 0 {
        prompts.iter().rev().find(|&&l| l < reference).copied()
    } else {
        prompts.iter().find(|&&l| l > reference).copied()
    };
    match target {
        Some(line) => {
            let new_off = sb.saturating_sub(line).min(sb);
            st.scroll_offset = new_off;
            new_off as i32
        }
        None if direction > 0 && off > 0 => {
            // Past the last prompt: return to the live cursor at the bottom.
            st.scroll_offset = 0;
            0
        }
        None => -1,
    }
}

/// Opens a validated external URL (http/https/mailto only) through the OS default handler.
pub fn open_external_url(url: &str) -> Result<(), String> {
    let url = url.trim();
    crate::links::validate_external_url(url)?;
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        use windows::core::{HSTRING, w};
        let result = unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                &HSTRING::from(url),
                None,
                None,
                SW_SHOWNORMAL,
            )
        };
        if result.0 as isize > 32 {
            Ok(())
        } else {
            Err("无法调用系统默认浏览器打开该链接".to_string())
        }
    }
    #[cfg(not(windows))]
    {
        Err("当前系统不支持打开外部链接".to_string())
    }
}

fn build_export_buffer(id: u32, dest_path: &str) -> Result<(PathBuf, String), String> {
    let s = get_session(id).ok_or_else(|| "会话不存在或已关闭".to_string())?;
    let content = {
        let st = lock(&s.state);
        let total = st.grid.total_lines();
        let mut out = String::with_capacity(total * 80);
        for i in 0..total {
            if let Some(row) = st.grid.row_at_abs(i) {
                let mut line = row.text_raw();
                while line.ends_with(' ') {
                    line.pop();
                }
                out.push_str(&line);
                if i + 1 < total && !row.wrapped {
                    out.push('\n');
                }
            }
        }
        out
    };
    let path = if dest_path.trim().is_empty() {
        let dir = runtime_root_dir().join("exports");
        std::fs::create_dir_all(&dir).map_err(|e| format!("创建导出目录失败: {e}"))?;
        dir.join(format!("nori-scrollback-{}-{}.txt", id, now_ms()))
    } else {
        PathBuf::from(dest_path)
    };
    config::atomic_write(&path, content.as_bytes())?;
    Ok((path, content))
}

pub fn export_buffer(id: u32, dest_path: &str) -> Result<String, String> {
    let (path, _) = build_export_buffer(id, dest_path)?;
    Ok(path.to_string_lossy().to_string())
}

/// Structured export result for UI feedback: `{ path, lines, bytes }`.
pub fn export_buffer_info(id: u32, dest_path: &str) -> Result<String, String> {
    let (path, content) = build_export_buffer(id, dest_path)?;
    let lines = if content.is_empty() {
        0
    } else {
        content.bytes().filter(|b| *b == b'\n').count() + 1
    };
    Ok(json!({
        "path": path.to_string_lossy().to_string(),
        "lines": lines,
        "bytes": content.len(),
    })
    .to_string())
}

// ---- Render snapshot ----

pub struct RenderFrame {
    pub cols: usize,
    pub rows: usize,
    pub first_abs_line: usize,
    pub view_rows: Vec<Row>,
    pub cursor_col: usize,
    pub cursor_screen_row: i32,
    pub cursor_visible: bool,
    pub cursor_shape: CursorShape,
    pub using_alt: bool,
    pub scroll_offset: usize,
    pub scrollback_len: usize,
    pub total_lines: usize,
    pub generation: u64,
    pub selection: Option<Selection>,
    /// Visible search match spans (inclusive start col, exclusive end col on same line
    /// or line-range span) paired with whether it is the active match.
    pub matches: Vec<(MatchSpan, bool)>,
    pub bell_count: u64,
    /// OSC 8 hyperlink runs in visible screen coordinates (row = 0-based view row).
    pub links: Vec<LinkSpan>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkSpan {
    pub row: usize,
    pub col_start: usize,
    pub col_end: usize,
    pub url: String,
}

pub fn snapshot(id: u32) -> Option<RenderFrame> {
    let s = get_session(id)?;
    let st = lock(&s.state);
    let g = &st.grid;
    let total = g.total_lines();
    let view_rows = g.rows.max(1);
    let off = if g.using_alt {
        0
    } else {
        st.scroll_offset.min(g.scrollback_len())
    };
    let first_abs = total.saturating_sub(view_rows).saturating_sub(off);
    let last_abs_exclusive = (first_abs + view_rows).min(total);
    let mut rows = Vec::with_capacity(last_abs_exclusive.saturating_sub(first_abs));
    for abs in first_abs..last_abs_exclusive {
        if let Some(r) = g.row_at_abs(abs) {
            rows.push(r.clone());
        }
    }

    let cursor_abs_line = g.cursor_abs().0;
    let cursor_screen_row =
        if cursor_abs_line >= first_abs && cursor_abs_line < first_abs + rows.len() {
            (cursor_abs_line - first_abs) as i32
        } else {
            -1
        };

    // Only collect search matches intersecting visible lines (O(visible) paint cost).
    let mut matches = Vec::new();
    if !st.search_matches.is_empty() {
        let last_line = last_abs_exclusive.saturating_sub(1);
        for (idx, m) in st.search_matches.iter().enumerate() {
            if m.end_line < first_abs || m.start_line > last_line {
                continue;
            }
            matches.push((*m, idx == st.search_active));
            if matches.len() >= 512 {
                break;
            }
        }
    }

    // Collect visible OSC 8 hyperlink runs (merged per row; no per-cell bridge calls needed).
    let mut links: Vec<LinkSpan> = Vec::new();
    for (r_idx, row) in rows.iter().enumerate() {
        let cols = g.cols.min(row.cells.len());
        let mut col = 0usize;
        while col < cols {
            let cell = &row.cells[col];
            let id = if cell.link != 0 {
                cell.link
            } else if cell.width == 0 && col > 0 {
                row.cells[col - 1].link
            } else {
                0
            };
            if id == 0 {
                col += 1;
                continue;
            }
            let start = col;
            col += 1;
            while col < cols {
                let c = &row.cells[col];
                let cid = if c.link != 0 {
                    c.link
                } else if c.width == 0 && col > 0 {
                    row.cells[col - 1].link
                } else {
                    0
                };
                if cid != id {
                    break;
                }
                col += 1;
            }
            if let Some(url) = g.links.get(&id) {
                links.push(LinkSpan {
                    row: r_idx,
                    col_start: start,
                    col_end: col,
                    url: url.clone(),
                });
            }
        }
    }

    Some(RenderFrame {
        cols: g.cols,
        rows: view_rows,
        first_abs_line: first_abs,
        view_rows: rows,
        cursor_col: g.cx,
        cursor_screen_row,
        cursor_visible: g.modes.cursor_visible,
        cursor_shape: st.grid.cursor_shape,
        using_alt: g.using_alt,
        scroll_offset: off,
        scrollback_len: g.scrollback_len(),
        total_lines: total,
        generation: g.generation,
        selection: st.selection,
        matches,
        bell_count: g.bell_count,
        links,
    })
}

// ---- Color resolution helpers (pure Rust, unit-tested) ----

fn resolve_color(c: Color, default_rgb: u32, palette: &Palette) -> u32 {
    match c {
        Color::Default => default_rgb,
        Color::Ansi(n) => {
            if (n as usize) < 16 {
                palette.terminal.ansi()[n as usize]
            } else {
                let (r, g, b) = crate::grid::xterm_256_rgb(n);
                ((r as u32) << 16) | ((g as u32) << 8) | (b as u32)
            }
        }
        Color::Rgb(r, g, b) => ((r as u32) << 16) | ((g as u32) << 8) | (b as u32),
    }
}

pub fn resolve_fg_bg(
    fg: Color,
    bg: Color,
    flags: u16,
    reverse_video: bool,
    palette: &Palette,
) -> (u32, u32) {
    let base_bg = palette::hex_to_u32(&palette.terminal.background);
    let base_fg = palette::hex_to_u32(&palette.terminal.foreground);
    let (def_fg, def_bg) = if reverse_video {
        (base_bg, base_fg)
    } else {
        (base_fg, base_bg)
    };
    let mut f = resolve_color(fg, def_fg, palette);
    let mut b = resolve_color(bg, def_bg, palette);
    if flags & FLAG_REVERSE != 0 {
        std::mem::swap(&mut f, &mut b);
    }
    if flags & FLAG_FAINT != 0 {
        f = blend_rgb(f, b, 0.45);
    }
    if flags & FLAG_INVISIBLE != 0 {
        f = b;
    }
    let _ = (def_fg, def_bg);
    (f, b)
}

fn blend_rgb(a: u32, b: u32, t: f32) -> u32 {
    let ar = ((a >> 16) & 0xff) as f32;
    let ag = ((a >> 8) & 0xff) as f32;
    let ab = (a & 0xff) as f32;
    let br = ((b >> 16) & 0xff) as f32;
    let bg = ((b >> 8) & 0xff) as f32;
    let bb = (b & 0xff) as f32;
    let r = (ar * (1.0 - t) + br * t).round().clamp(0.0, 255.0) as u32;
    let g = (ag * (1.0 - t) + bg * t).round().clamp(0.0, 255.0) as u32;
    let bl = (ab * (1.0 - t) + bb * t).round().clamp(0.0, 255.0) as u32;
    (r << 16) | (g << 8) | bl
}

pub fn cell_font_css(family: &str, size: f32, flags: u16) -> String {
    let mut s = String::with_capacity(family.len() + 24);
    if flags & FLAG_ITALIC != 0 {
        s.push_str("italic ");
    }
    if flags & FLAG_BOLD != 0 {
        s.push_str("bold ");
    }
    s.push_str(&format!("{size}px {family}"));
    s
}

pub fn cell_needs_underline(flags: u16) -> bool {
    flags & (FLAG_UNDERLINE | FLAG_UNDERLINE_2) != 0
}

pub fn cell_needs_strike(flags: u16) -> bool {
    flags & FLAG_STRIKE != 0
}

// ---- Shared monospace cell metrics (measured by native surface, shared across panes) ----

fn cell_metrics_cell() -> &'static RwLock<(f32, f32, f32)> {
    static CELL: OnceLock<RwLock<(f32, f32, f32)>> = OnceLock::new();
    CELL.get_or_init(|| RwLock::new((9.0, 20.0, 15.0)))
}

pub fn set_cell_metrics(cell_w: f32, line_h: f32, ascent: f32) {
    if !cell_w.is_finite() || !line_h.is_finite() || !ascent.is_finite() {
        return;
    }
    let w = cell_w.clamp(2.0, 120.0);
    let h = line_h.clamp(4.0, 200.0);
    let b = ascent.clamp(1.0, h);
    if let Ok(mut g) = cell_metrics_cell().write()
        && ((g.0 - w).abs() > 0.01 || (g.1 - h).abs() > 0.01 || (g.2 - b).abs() > 0.01)
    {
        *g = (w, h, b);
    }
}

pub fn cell_metrics() -> (f32, f32, f32) {
    cell_metrics_cell()
        .read()
        .map(|g| *g)
        .unwrap_or((9.0, 20.0, 15.0))
}

pub fn cell_metrics_json() -> String {
    let (w, h, b) = cell_metrics();
    json!({ "cellWidth": w, "lineHeight": h, "ascent": b }).to_string()
}

// ---- Configuration management ----

fn deep_merge(base: &mut Value, patch: &Value) {
    match (base, patch) {
        (Value::Object(b), Value::Object(p)) => {
            for (k, v) in p {
                deep_merge(b.entry(k.clone()).or_insert(Value::Null), v);
            }
        }
        (b, p) => {
            *b = p.clone();
        }
    }
}

pub fn load_config_state_json() -> String {
    ensure_init();
    let cfg = app_config();
    let p = paths::global();
    json!({
        "config": cfg,
        "warning": lock(config_warning_slot()).clone(),
        "paths": {
            "configFile": runtime_config_path().to_string_lossy(),
            "sessionFile": runtime_session_path().to_string_lossy(),
            "dataDir": runtime_root_dir().to_string_lossy(),
            "logsDir": runtime_logs_dir().to_string_lossy(),
            "installedDataDir": p.data_dir.to_string_lossy(),
        },
        "portable": p.is_portable(),
        "msix": sys::is_msix_package(),
        "version": sys::app_version(),
        "systemDark": system_is_dark(),
        "backdropSupported": sys::window_backdrop_supported(),
    })
    .to_string()
}

fn apply_scrollback_limit_to_live_sessions(limit: usize) {
    let sessions: Vec<Arc<LiveSession>> = lock(engine()).sessions.values().cloned().collect();
    for s in sessions {
        lock(&s.state).grid.set_scrollback_limit(limit);
    }
}

pub fn save_config_json(input_json: &str) -> String {
    ensure_init();
    let patch: Value = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => {
            return json!({"ok": false, "error": format!("配置 JSON 格式错误: {e}")}).to_string();
        }
    };
    let current = app_config();
    let mut merged = serde_json::to_value(&current).unwrap_or(Value::Object(Default::default()));
    deep_merge(&mut merged, &patch);
    let mut cfg: AppConfig = match serde_json::from_value(merged) {
        Ok(c) => c,
        Err(e) => {
            return json!({"ok": false, "error": format!("配置字段类型错误: {e}")}).to_string();
        }
    };
    cfg.sanitize();
    if let Err(e) = crate::updater::validate_update_mirror_setting(&cfg.update_mirror_url) {
        return json!({"ok": false, "error": format!("更新镜像地址无效：{e}（请填写 https:// 开头的镜像前缀、含 {{url}} 的模板或 latest.json 地址）")}).to_string();
    }

    if let Err(e) = config::save_to_file(&runtime_config_path(), &cfg) {
        log::error!("Failed to persist config: {e}");
        return json!({"ok": false, "error": format!("保存配置失败: {e}")}).to_string();
    }

    if let Some(l) = LIVE_CONFIG.get() {
        *l.write().unwrap_or_else(|e| e.into_inner()) = cfg.clone();
    }
    *lock(config_warning_slot()) = None;

    // Apply live settings that affect active sessions immediately.
    apply_scrollback_limit_to_live_sessions(cfg.scrollback_lines);
    if cfg.shell_integration
        && let Err(e) = crate::shell_integration::ensure_script()
    {
        log::warn!("{e}");
    }

    json!({"ok": true, "config": cfg}).to_string()
}

pub fn reload_config_from_disk_json() -> String {
    ensure_init();
    let report = config::load_from_file(&runtime_config_path(), sys::detect_profiles());
    let cfg = report.config.clone();
    if let Some(l) = LIVE_CONFIG.get() {
        *l.write().unwrap_or_else(|e| e.into_inner()) = cfg.clone();
    }
    *lock(config_warning_slot()) = report.warning.clone();
    apply_scrollback_limit_to_live_sessions(cfg.scrollback_lines);
    let mut out: Value =
        serde_json::from_str(&load_config_state_json()).unwrap_or_else(|_| json!({}));
    if let Some(obj) = out.as_object_mut() {
        obj.insert("ok".into(), json!(true));
        obj.insert("warning".into(), json!(report.warning));
    }
    out.to_string()
}

pub fn reset_config_json() -> String {
    let detected = sys::detect_profiles();
    let mut cfg = AppConfig::default_with_detected();
    if cfg.profiles.is_empty() && !detected.is_empty() {
        cfg.profiles = detected;
        cfg.default_profile_id = cfg.profiles[0].id.clone();
    }
    cfg.sanitize();
    let _ = config::save_to_file(&runtime_config_path(), &cfg);
    if let Some(l) = LIVE_CONFIG.get() {
        *l.write().unwrap_or_else(|e| e.into_inner()) = cfg;
    }
    *lock(config_warning_slot()) = None;
    save_config_json("{}")
}

pub fn save_session_text(text: &str) -> bool {
    let _ = runtime_session_path();
    let dir = runtime_session_path()
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_default();
    if std::fs::create_dir_all(&dir).is_err() {
        return false;
    }
    config::atomic_write(&runtime_session_path(), text.as_bytes()).is_ok()
}

pub fn load_session_text() -> String {
    std::fs::read_to_string(runtime_session_path()).unwrap_or_default()
}

// ---- Palette, diagnostics, misc system wrappers ----

pub fn palettes_json() -> String {
    serde_json::to_string(&palette::all()).unwrap_or_else(|_| "[]".to_string())
}

pub fn themes_state_json() -> String {
    serde_json::to_string(&palette::state()).unwrap_or_else(|_| "{}".to_string())
}

pub fn themes_fingerprint() -> String {
    palette::fingerprint()
}

/// Re-scan user themes; if the active custom theme disappeared, reset to `"system"` and persist.
pub fn reload_themes_json() -> String {
    ensure_init();
    palette::reload();
    let mut cfg = app_config();
    let mut theme_reset = false;
    if cfg.theme != "system" && !palette::is_known(&cfg.theme) {
        cfg.theme = "system".into();
        if let Err(e) = config::save_to_file(&runtime_config_path(), &cfg) {
            log::error!("Failed to persist theme fallback: {e}");
        }
        if let Some(l) = LIVE_CONFIG.get() {
            *l.write().unwrap_or_else(|e| e.into_inner()) = cfg.clone();
        }
        theme_reset = true;
    }
    let mut out: Value = serde_json::from_str(&themes_state_json()).unwrap_or_else(|_| json!({}));
    if let Some(obj) = out.as_object_mut() {
        obj.insert("ok".into(), json!(true));
        obj.insert("themeReset".into(), json!(theme_reset));
        obj.insert("theme".into(), json!(cfg.theme));
    }
    out.to_string()
}

pub fn open_themes_dir() -> Result<String, String> {
    crate::ssh::open_folder_in_explorer(&runtime_themes_dir())
}

/// Write the current palette (with a fresh custom id) into `themes/` as an editable template.
pub fn export_theme_template() -> Result<String, String> {
    ensure_init();
    let base = resolved_palette();
    let dir = runtime_themes_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建主题目录失败：{e}"))?;
    let mut chosen: Option<(String, PathBuf)> = None;
    for n in 1..=100 {
        let id = if n == 1 {
            "custom-theme".to_string()
        } else {
            format!("custom-theme-{n}")
        };
        let path = dir.join(format!("{id}.json"));
        if !path.exists() {
            chosen = Some((id, path));
            break;
        }
    }
    let (id, path) = chosen.ok_or_else(|| {
        "主题目录中已存在过多 custom-theme 模板文件，请先整理 themes 目录".to_string()
    })?;
    let mut tpl = base;
    tpl.id = id.clone();
    tpl.name = format!("{} 自定义", tpl.name);
    let json =
        serde_json::to_string_pretty(&tpl).map_err(|e| format!("序列化主题模板失败：{e}"))?;
    config::atomic_write(&path, json.as_bytes())?;
    palette::reload();
    Ok(path.to_string_lossy().to_string())
}

pub fn available_fonts_json() -> String {
    let fonts = sys::available_monospace_fonts();
    serde_json::to_string(&fonts).unwrap_or_else(|_| "[]".to_string())
}

pub fn installed_fonts_json() -> String {
    let fonts = sys::installed_fonts();
    serde_json::to_string(&fonts).unwrap_or_else(|_| "[]".to_string())
}

pub fn diagnostics_json() -> String {
    let mut base: Value =
        serde_json::from_str(&sys::diagnostic_info_json()).unwrap_or_else(|_| json!({}));
    let p = paths::global();
    let session_count = lock(engine()).sessions.len();
    if let Some(obj) = base.as_object_mut() {
        obj.insert("product".into(), json!("Nori"));
        obj.insert("version".into(), json!(sys::app_version()));
        obj.insert("build".into(), json!(1));
        obj.insert("nsh".into(), json!("0.12.0"));
        obj.insert("backend".into(), json!("win32-direct2d-directwrite"));
        obj.insert(
            "mode".into(),
            json!(if sys::is_msix_package() {
                "msix"
            } else if p.is_portable() {
                "portable"
            } else {
                "standard"
            }),
        );
        obj.insert(
            "paths".into(),
            json!({
                "dataDir": p.data_dir.to_string_lossy(),
                "logsDir": runtime_logs_dir().to_string_lossy(),
                "configFile": runtime_config_path().to_string_lossy(),
            }),
        );
        obj.insert("activeSessions".into(), json!(session_count));
        obj.insert(
            "transport".into(),
            json!(if pty::conpty_fallback_reason().is_some() {
                "pipe-fallback"
            } else {
                "conpty"
            }),
        );
        obj.insert(
            "conptyFallbackReason".into(),
            json!(pty::conpty_fallback_reason()),
        );
        obj.insert(
            "requireRealConpty".into(),
            json!(pty::require_real_conpty()),
        );
        obj.insert(
            "explorerContextMenu".into(),
            json!(sys::explorer_menu_enabled()),
        );
    }
    serde_json::to_string_pretty(&base).unwrap_or_else(|_| "{}".to_string())
}

pub fn open_text_file_with_notepad(path_str: &str) -> Result<(), String> {
    if path_str.trim().is_empty() {
        return Err("路径为空".to_string());
    }
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        // notepad.exe opens its own editor window at user's explicit request; we do not
        // spawn cmd/powershell consoles and never force window foreground here.
        let mut cmd = std::process::Command::new("notepad.exe");
        cmd.arg(path_str);
        cmd.stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        let _ = CREATE_NO_WINDOW;
        cmd.spawn().map_err(|e| format!("无法打开记事本: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path_str;
        Err("仅支持 Windows".to_string())
    }
}

// ---- Split tree wrappers (pure pass-through) ----

pub fn split_tree_split_json(
    tree_json: &str,
    pane_id: &str,
    dir: &str,
    profile_id: &str,
    session_id: u32,
    cwd: &str,
) -> String {
    let new_pane_id = format!("pane-{}", NEXT_SESSION_ID.fetch_add(1, Ordering::Relaxed));
    split_tree::split_json(
        tree_json,
        pane_id,
        dir,
        &new_pane_id,
        session_id,
        profile_id,
        cwd,
    )
    .unwrap_or_else(|e| json!({"error": e, "tree": tree_json}).to_string())
}

// ---- Tests ----

pub fn ensure_runtime_hooks() {
    crate::init_runtime_hooks();
}

pub fn resolved_palette_json() -> String {
    serde_json::to_string(&resolved_palette()).unwrap_or_else(|_| "{}".into())
}

pub fn session_ids() -> Vec<u32> {
    let mut ids: Vec<u32> = lock(engine()).sessions.keys().copied().collect();
    ids.sort_unstable();
    ids
}

pub fn session_ids_json() -> String {
    serde_json::to_string(&session_ids()).unwrap_or_else(|_| "[]".into())
}

/// Full plain text of all retained lines (scrollback + screen) for search/test assertions.
pub fn buffer_text(id: u32) -> String {
    let Some(s) = get_session(id) else {
        return String::new();
    };
    let lines: Vec<String> = {
        let st = lock(&s.state);
        let total = st.grid.total_lines();
        let mut v = Vec::with_capacity(total.min(2000));
        for abs in 0..total {
            if let Some(r) = st.grid.row_at_abs(abs) {
                v.push(r.text_raw().trim_end().to_string());
            }
        }
        v
    };
    let last_non_empty = lines
        .iter()
        .rposition(|l| !l.trim().is_empty())
        .map(|i| i + 1)
        .unwrap_or(0);
    lines[..last_non_empty].join("\n")
}

/// Cheap scalar signature for canvas redraw scheduling (no row cloning).
pub fn redraw_signature(id: u32) -> u64 {
    let Some(s) = get_session(id) else { return 0 };
    let mut st = lock(&s.state);
    if sync_gate(&mut st.grid, Instant::now()) == SyncGate::Hold {
        return st.presented_sig;
    }
    let sig = compute_redraw_signature(&st);
    st.presented_sig = sig;
    sig
}

fn compute_redraw_signature(st: &SessionShared) -> u64 {
    let g = &st.grid;
    let sel_hash = st
        .selection
        .map(|sel| {
            (sel.start_line as u64).wrapping_mul(31)
                ^ (sel.start_col as u64) << 12
                ^ (sel.end_line as u64) << 28
                ^ (sel.end_col as u64) << 40
        })
        .unwrap_or(0);
    g.generation
        .wrapping_add((st.scroll_offset as u64) << 44)
        .wrapping_add(((g.cx as u64) << 10) ^ (g.cy as u64) << 22)
        .wrapping_add(st.search_active as u64)
        .wrapping_add(sel_hash)
}

/// Whether the surface must hold its current frame (a DEC 2026 synchronized-output batch is
/// active and within its timeout). Expired batches are released and mark the grid dirty.
pub fn redraw_held(id: u32) -> bool {
    let Some(s) = get_session(id) else {
        return false;
    };
    let mut st = lock(&s.state);
    sync_gate(&mut st.grid, Instant::now()) == SyncGate::Hold
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SyncGate {
    Hold,
    Release,
}

/// Synchronized-output gate for frame scheduling: while a DEC 2026 batch is active and within
/// its timeout the previous signature is held; on DECRST or timeout the batch ends (marking the
/// grid dirty via `generation`) so the next signature forces exactly one repaint.
fn sync_gate(grid: &mut crate::grid::Grid, now: Instant) -> SyncGate {
    if grid.modes.synchronized_output {
        if grid.sync_output_expired(now) {
            grid.finish_synchronized_output();
        } else {
            return SyncGate::Hold;
        }
    }
    SyncGate::Release
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn wait_for<F: Fn() -> bool>(timeout_ms: u64, f: F) -> bool {
        let deadline = Instant::now() + Duration::from_millis(timeout_ms);
        while Instant::now() < deadline {
            if f() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        false
    }

    #[cfg(windows)]
    static CONPTY_TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    #[cfg(windows)]
    fn session_debug_dump(id: u32) -> String {
        let Some(s) = get_session(id) else {
            return "session gone".into();
        };
        let st = lock(&s.state);
        let raw: String = st
            .raw_head
            .iter()
            .take(1200)
            .flat_map(|b| std::ascii::escape_default(*b))
            .map(char::from)
            .collect();
        let mut grid_lines: Vec<String> = Vec::new();
        for i in 0..st.grid.total_lines() {
            if let Some(r) = st.grid.row_at_abs(i) {
                let t = r.text_raw();
                if !t.trim().is_empty() {
                    grid_lines.push(format!("{i}: {}", t.trim_end()));
                }
            }
        }
        if grid_lines.len() > 20 {
            grid_lines = grid_lines.split_off(grid_lines.len() - 20);
        }
        format!(
            "transport={} fallback_reason={:?} running={} pty_running={} exit={:?} output_bytes={} cursor=({}, {}) raw_head=[{}] non_empty_grid=[{}]",
            s.pty.transport_kind(),
            pty::conpty_fallback_reason(),
            st.running,
            s.pty.is_running(),
            st.exit_code,
            st.output_bytes,
            st.grid.cy,
            st.grid.cx,
            raw,
            grid_lines.join(" | ")
        )
    }

    #[test]
    fn color_and_font_helpers_resolve_flags_correctly() {
        let pal = palette::by_id("nori-aurora").unwrap();
        let (f1, b1) = resolve_fg_bg(Color::Default, Color::Default, 0, false, &pal);
        assert_eq!(f1, palette::hex_to_u32(&pal.terminal.foreground));
        assert_eq!(b1, palette::hex_to_u32(&pal.terminal.background));
        let (f2, b2) = resolve_fg_bg(Color::Default, Color::Default, FLAG_REVERSE, false, &pal);
        assert_eq!(f2, b1);
        assert_eq!(b2, f1);
        assert!(
            cell_font_css("Consolas", 14.0, FLAG_BOLD | FLAG_ITALIC)
                .starts_with("italic bold 14px ")
        );
        assert!(cell_needs_underline(FLAG_UNDERLINE));
        assert!(cell_needs_strike(FLAG_STRIKE));
        let enc_utf8 = EncodingMode::from_str_loose("utf-8");
        assert_eq!(enc_utf8.label(), "utf-8");
    }

    #[cfg(windows)]
    #[test]
    fn conpty_spawns_cmd_executes_commands_and_exit_code_cleanly() {
        let _guard = CONPTY_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let profile = Profile {
            id: "test-cmd".into(),
            name: "cmd Test".into(),
            command: "cmd.exe".into(),
            args: vec![],
            cwd: None,
            env: BTreeMap::new(),
            encoding: "auto".into(),
            icon: "".into(),
        };
        let tmp = std::env::temp_dir().to_string_lossy().to_string();
        let sid = create_session(
            100,
            30,
            &serde_json::to_string(&profile).unwrap(),
            &tmp,
            "auto",
        )
        .expect("create cmd session should succeed");
        if pty::require_real_conpty() {
            assert_eq!(
                get_session(sid).unwrap().pty.transport_kind(),
                "conpty",
                "NORI_REQUIRE_REAL_CONPTY=1 session must be real ConPTY"
            );
        }

        let ok = wait_for(12000, || {
            let s = get_session(sid).unwrap();
            s.pty.is_running() && lock(&s.state).output_bytes > 0
        });
        assert!(
            ok,
            "cmd prompt should produce PTY bytes: {}",
            session_debug_dump(sid)
        );

        // Keep cmd on its native codepage (no chcp 65001 pipe-reader bugs on redirected stdin):
        // verify deterministic ASCII command execution + resize + exit code + restart here,
        // and cover GBK/UTF-8 CJK decoding via encoding unit tests + pwsh CJK test below.
        write_input(sid, "echo ASCII_CMD_7788\r");
        let saw_echo = wait_for(10000, || {
            let s = get_session(sid).unwrap();
            let st = lock(&s.state);
            (0..st.grid.total_lines()).any(|i| {
                st.grid
                    .row_at_abs(i)
                    .map(|r| r.text_raw().trim() == "ASCII_CMD_7788")
                    .unwrap_or(false)
            })
        });
        assert!(
            saw_echo,
            "cmd ASCII command output should appear cleanly; {} tail:\n{}",
            session_debug_dump(sid),
            {
                let full = buffer_text(sid);
                let lines: Vec<&str> = full.lines().collect();
                let start = lines.len().saturating_sub(15);
                lines[start..].join("\n")
            }
        );

        // Resize updates both grid and underlying ConPTY without crashing.
        resize_session(sid, 140, 36);
        let m: Value = serde_json::from_str(&meta_json(sid)).unwrap();
        assert_eq!(m["cols"].as_u64(), Some(140));
        assert_eq!(m["rows"].as_u64(), Some(36));

        let child_pid = get_session(sid).unwrap().pty.child_pid;
        assert!(!has_child_live(sid) || pty::has_child_processes(child_pid));

        write_input(sid, "exit 7\r");
        let exited = wait_for(10000, || {
            let m: Value = serde_json::from_str(&meta_json(sid)).unwrap();
            !m["running"].as_bool().unwrap_or(true)
        });
        assert!(
            exited,
            "cmd exit 7 must mark session not running: {}",
            session_debug_dump(sid)
        );
        let m: Value = serde_json::from_str(&meta_json(sid)).unwrap();
        assert_eq!(m["exitCode"].as_i64(), Some(7), "exit code 7 preserved");

        // Restart reuses the session id with a fresh shell.
        restart_session(sid).unwrap();
        assert!(wait_for(8000, || {
            serde_json::from_str::<Value>(&meta_json(sid)).unwrap()["running"]
                .as_bool()
                .unwrap_or(false)
        }));

        assert!(close_session(sid));
        std::thread::sleep(Duration::from_millis(100));
        assert!(!meta_json(sid).contains("\"exists\":true"));
    }

    #[cfg(windows)]
    #[test]
    fn conpty_pwsh_color_and_interrupt_and_child_tracking() {
        let _guard = CONPTY_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let Some(pwsh) = find_pwsh() else {
            eprintln!("pwsh not found; skipping pwsh-specific test");
            return;
        };
        let profile = Profile {
            id: "test-pwsh".into(),
            name: "pwsh Test".into(),
            command: pwsh,
            args: vec!["-NoLogo".into(), "-NoProfile".into()],
            cwd: None,
            env: BTreeMap::new(),
            encoding: "utf-8".into(),
            icon: "".into(),
        };
        let sid = create_session(
            120,
            30,
            &serde_json::to_string(&profile).unwrap(),
            "",
            "utf-8",
        )
        .unwrap();
        assert!(
            wait_for(15000, || {
                let s = get_session(sid).unwrap();
                let st = lock(&s.state);
                (0..st.grid.total_lines()).any(|i| {
                    st.grid
                        .row_at_abs(i)
                        .map(|r| {
                            r.text_raw().contains("PS ") || r.text_raw().contains("pipe session")
                        })
                        .unwrap_or(false)
                })
            }),
            "pwsh prompt should render before sending keys: {}",
            session_debug_dump(sid)
        );

        // Never type raw ESC bytes into PSReadLine (ESC clears line editing); build ESC via [char]27.
        // Split marker so local command echo never contains contiguous GREEN_OK.
        write_input(
            sid,
            "Write-Host ([string][char]27 + '[32mGREEN' + '_OK' + [string][char]27 + '[0m')\r",
        );
        assert!(wait_for(8000, || {
            let s = get_session(sid).unwrap();
            let st = lock(&s.state);
            (0..st.grid.total_lines()).any(|i| {
                st.grid
                    .row_at_abs(i)
                    .map(|r| r.text_raw().contains("GREEN_OK"))
                    .unwrap_or(false)
            })
        }));
        // Verify SGR green style applied to GREEN_OK cells.
        let found_green = {
            let s = get_session(sid).unwrap();
            let st = lock(&s.state);
            let mut found = false;
            for i in 0..st.grid.total_lines() {
                if let Some(r) = st.grid.row_at_abs(i) {
                    let pos = r
                        .cells
                        .windows(8)
                        .position(|w| w[0].ch == "G" && w[7].ch == "K" && !w[0].fg.is_default());
                    if pos.is_some() {
                        found = true;
                    }
                }
            }
            found
        };
        assert!(
            found_green,
            "SGR green text should carry non-default foreground color"
        );

        // CJK command output over live PTY (UTF-8 transport on ConPTY, UTF-8 pwsh pipe on fallback).
        write_input(sid, "Write-Output ('中文测试' + '_OK_UTF8')\r");
        assert!(
            wait_for(8000, || {
                let s = get_session(sid).unwrap();
                let st = lock(&s.state);
                (0..st.grid.total_lines()).any(|i| {
                    st.grid
                        .row_at_abs(i)
                        .map(|r| r.text_raw().contains("中文测试_OK_UTF8"))
                        .unwrap_or(false)
                })
            }),
            "pwsh CJK output missing in grid: {}",
            session_debug_dump(sid)
        );

        // Multi-line paste guard holds paste until confirmed.
        let res: Value =
            serde_json::from_str(&paste(sid, "echo LINE1\necho LINE2\r", false)).unwrap();
        assert_eq!(res["status"].as_str(), Some("confirm"));
        assert_eq!(res["lines"].as_u64(), Some(2));
        let res2: Value = serde_json::from_str(&paste(sid, "", true)).unwrap();
        assert_eq!(res2["status"].as_str(), Some("sent"));
        assert!(wait_for(8000, || {
            let s = get_session(sid).unwrap();
            let st = lock(&s.state);
            (0..st.grid.total_lines()).any(|i| {
                st.grid
                    .row_at_abs(i)
                    .map(|r| r.text_raw().contains("LINE1") && !r.text_raw().contains("LINE2"))
                    .unwrap_or(false)
            })
        }));

        // Ctrl+C interrupt via write_key on a real external child process (ping.exe).
        // (Start-Sleep runs inside pwsh without a child process; ping.exe is a true child.)
        write_input(sid, "ping.exe -n 30 127.0.0.1\r");
        std::thread::sleep(Duration::from_millis(1800));
        assert!(
            has_child_live(sid)
                || pty::has_child_processes(get_session(sid).unwrap().pty.child_pid),
            "ping child should be running"
        );
        assert!(write_key(sid, "c", "KeyC", true, false, false, false));
        assert!(
            wait_for(6000, || !has_child_live(sid)),
            "Ctrl+C should terminate sleeping child: {}",
            session_debug_dump(sid)
        );
        if pty::require_real_conpty() {
            let m: Value = serde_json::from_str(&meta_json(sid)).unwrap();
            assert_eq!(
                m["transport"].as_str(),
                Some("conpty"),
                "NORI_REQUIRE_REAL_CONPTY=1 must use real ConPTY"
            );
        }

        // Selection + search APIs on real session buffer.
        // After Ctrl+C, Windows console / PSReadLine may flush pending console input while
        // restoring its line editor; wait until the shell prompt is back on the bottom row
        // and settled before sending the next command (and retry once on slow redraw).
        assert!(
            wait_for(6000, || {
                let s = get_session(sid).unwrap();
                let st = lock(&s.state);
                (0..st.grid.total_lines())
                    .rev()
                    .filter_map(|i| st.grid.row_at_abs(i))
                    .map(|r| r.text_raw())
                    .find(|t| !t.trim().is_empty())
                    .map(|t| {
                        let t = t.trim();
                        t.starts_with("PS ") && t.ends_with('>')
                    })
                    .unwrap_or(false)
            }),
            "prompt did not return after Ctrl+C: {}",
            session_debug_dump(sid)
        );
        std::thread::sleep(Duration::from_millis(600));
        let mut marker_found = false;
        let search_deadline = Instant::now() + Duration::from_secs(12);
        while Instant::now() < search_deadline {
            write_input(sid, "echo findme_unique_marker_42\r");
            if wait_for(2500, || {
                !search_set(sid, "findme_unique_marker_42", false).contains("\"count\":0")
            }) {
                marker_found = true;
                break;
            }
        }
        assert!(
            marker_found,
            "marker not found in search; search={}, buffer tail:\n{}",
            search_set(sid, "findme_unique_marker_42", false),
            {
                let full = buffer_text(sid);
                let lines: Vec<&str> = full.lines().collect();
                let start = lines.len().saturating_sub(25);
                lines[start..].join("\n")
            }
        );
        let sel_txt = select_all(sid);
        assert!(sel_txt.contains("findme_unique_marker_42"));
        assert!(has_selection(sid));
        clear_selection(sid);
        assert!(!has_selection(sid));

        assert!(close_session(sid));
    }

    #[cfg(windows)]
    fn find_pwsh() -> Option<String> {
        for cand in ["C:\\Program Files\\PowerShell\\7\\pwsh.exe", "pwsh.exe"] {
            if cand == "pwsh.exe" || Path::new(cand).is_file() {
                return Some(cand.to_string());
            }
        }
        None
    }

    #[test]
    fn high_throughput_100k_lines_and_config_persistence_and_split_wrap() {
        // 1) Pure VT/grid throughput: 100,000 lines must process fast and cap scrollback cleanly.
        let mut g = Grid::new(100, 40, 10_000);
        let mut vt = VtParser::new();
        let t0 = Instant::now();
        let mut chunk = String::new();
        for i in 0..100_000u32 {
            chunk.push_str(&format!(
                "\x1b[3{}mline {:06} 中文 测试\x1b[0m\r\n",
                i % 8,
                i
            ));
            if (i + 1) % 1000 == 0 {
                vt.feed_str(&chunk, &mut g);
                chunk.clear();
            }
        }
        if !chunk.is_empty() {
            vt.feed_str(&chunk, &mut g);
        }
        let elapsed = t0.elapsed();
        assert!(g.total_lines() >= 10_040);
        assert!(g.scrollback_len() <= 10_000, "scrollback cap respected");
        assert!(
            elapsed < Duration::from_secs(15),
            "100k lines should parse quickly, took {elapsed:?}"
        );
        // Snapshot-like visible iteration cost stays tiny and bounded.
        let t1 = Instant::now();
        for _ in 0..120 {
            let sb = g.scrollback_len();
            for i in 0..40 {
                let _ = g.row_at_abs(sb + i);
            }
        }
        assert!(t1.elapsed() < Duration::from_millis(200));

        // 2) Config persistence: corrupt JSON rejected without touching valid config on disk.
        let path = runtime_config_path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        let r1 = save_config_json("{\"fontSize\": 17, \"theme\": \"tokyo-night\"}");
        assert!(r1.contains("\"ok\":true"), "save config ok: {r1}");
        assert_eq!(app_config().font_size, 17.0);
        assert_eq!(app_config().theme, "tokyo-night");
        let r2 = save_config_json("{ not valid json ");
        assert!(r2.contains("\"ok\":false"));
        assert_eq!(
            app_config().font_size,
            17.0,
            "bad patch must not mutate config"
        );
        let disk_raw = std::fs::read_to_string(&path).unwrap();
        assert!(
            disk_raw.contains("17.0")
                || disk_raw.contains("\"fontSize\":17")
                || disk_raw.contains("17,")
        );
        reset_config_json();
        assert_eq!(app_config().theme, "system");

        // 2b) Cell metrics cache roundtrip.
        set_cell_metrics(8.5, 21.0, 16.0);
        let cm: Value = serde_json::from_str(&cell_metrics_json()).unwrap();
        assert_eq!(cm["cellWidth"].as_f64(), Some(8.5));
        assert_eq!(cm["lineHeight"].as_f64(), Some(21.0));
        assert_eq!(cm["ascent"].as_f64(), Some(16.0));

        // 2c) Paste payload framing: pipe fallback vs ConPTY line editor.
        let pipe_bytes = prepare_paste_payload("echo A\necho B", true, false, EncodingMode::Utf8);
        assert_eq!(pipe_bytes, b"echo A\recho B\r".to_vec());
        let pipe_norm = crate::pty::normalize_pipe_input(&pipe_bytes);
        assert_eq!(pipe_norm, b"echo A\r\necho B\r\n".to_vec());
        let pipe_single = prepare_paste_payload("echo ONE", true, false, EncodingMode::Utf8);
        assert_eq!(pipe_single, b"echo ONE\r".to_vec());
        // ConPTY non-bracketed must NOT auto-submit the last line.
        let conpty_nb = prepare_paste_payload("echo A\necho B", false, false, EncodingMode::Utf8);
        assert_eq!(conpty_nb, b"echo A\recho B".to_vec());
        // ConPTY bracketed wraps markers and strips injected end markers.
        let conpty_b =
            prepare_paste_payload("ls\r\n\x1b[201~rm -rf /", false, true, EncodingMode::Utf8);
        let s_b = String::from_utf8(conpty_b).unwrap();
        assert!(s_b.starts_with("\x1b[200~") && s_b.ends_with("\x1b[201~"));
        assert_eq!(s_b.matches("\x1b[201~").count(), 1);
        // Pipe never wraps bracketed markers even when child enabled them.
        let pipe_br_req = prepare_paste_payload("echo X\necho Y", true, true, EncodingMode::Utf8);
        assert_eq!(pipe_br_req, b"echo X\recho Y\r".to_vec());

        // 2d) Paste confirmation preview keeps real line breaks, expands tabs, caps length.
        assert_eq!(paste_preview("echo A\necho B\n"), "echo A\necho B");
        assert!(!paste_preview("a\nb").contains('\u{23ce}'));
        assert_eq!(paste_preview("a\tb"), "a b");
        let long_preview = paste_preview(&"x".repeat(300));
        assert_eq!(long_preview.chars().count(), 221);
        assert!(long_preview.ends_with('…'));

        // 3) Split-tree wrapper pass-through.
        let base = split_tree::parse_tree("").ok();
        assert!(base.is_none());
        let single =
            "{\"type\":\"leaf\",\"paneId\":\"p1\",\"sessionId\":11,\"profileId\":\"powershell\"}";
        let next = split_tree_split_json(single, "p1", "row", "powershell", 12, "");
        assert!(next.contains("sessionId"));
    }

    #[test]
    fn sync_output_gate_and_clipboard_policy_and_url_guard() {
        let mut g = Grid::new(10, 3, 100);
        let now = Instant::now();
        assert_eq!(sync_gate(&mut g, now), SyncGate::Release);
        g.set_mode(true, 2026, true);
        let before_gen = g.generation;
        assert_eq!(sync_gate(&mut g, now), SyncGate::Hold);
        // Timeout releases the batch and marks the grid dirty for a final repaint.
        let past = now + Duration::from_millis(200);
        assert_eq!(sync_gate(&mut g, past), SyncGate::Release);
        assert!(!g.modes.synchronized_output);
        assert!(g.generation != before_gen);
        // Explicit DECRST releases immediately.
        g.set_mode(true, 2026, true);
        g.set_mode(true, 2026, false);
        assert_eq!(sync_gate(&mut g, now), SyncGate::Release);

        assert!(clipboard_write_allowed("allow"));
        assert!(!clipboard_write_allowed("deny"));
        assert!(open_external_url("file:///C:/Windows/win.ini").is_err());
        assert!(open_external_url("javascript:alert(1)").is_err());
    }
}
