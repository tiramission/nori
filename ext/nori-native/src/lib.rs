//! Nori native extension (`nori-native`, `nshm`) for NSH 0.12.0.
//!
//! Exposes `Term` (`#[module]`) and `TerminalSurface` (`#[component]`) to TSX.
//! Pure Rust subsystems (`engine`, `pty`, `vt`, `grid`, `updater`, `config`, ...) are
//! independently unit-tested with `cargo test`.

pub mod boxdraw;
pub mod config;
pub mod encoding;
pub mod engine;
pub mod grid;
pub mod keys;
pub mod links;
pub mod palette;
pub mod paths;
pub mod pty;
pub mod shell_integration;
pub mod split_tree;
pub mod ssh;
pub mod surface;
pub mod sys;
pub mod term;
pub mod updater;
pub mod vt;

use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, Once};

use nsh_core::element::Registry;
use nsh_core::prelude::native_module;
use serde_json::json;

use surface::TerminalSurface;
use term::Term;

// ---- Lightweight structured file logger (never opens consoles, rotates at 8 MiB) ----

struct LogState {
    path: PathBuf,
    file: Option<std::fs::File>,
    written: u64,
}

struct NoriLogger {
    state: Mutex<Option<LogState>>,
}

impl log::Log for NoriLogger {
    fn enabled(&self, metadata: &log::Metadata) -> bool {
        metadata.level() <= log::Level::Info
    }

    fn log(&self, record: &log::Record) {
        if !self.enabled(record.metadata()) {
            return;
        }
        let Ok(mut guard) = self.state.lock() else {
            return;
        };
        if guard.is_none() {
            let dir = engine::runtime_logs_dir();
            if std::fs::create_dir_all(&dir).is_err() {
                return;
            }
            let path = dir.join("nori.log");
            let file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&path)
                .ok();
            let written = file
                .as_ref()
                .and_then(|f| f.metadata().ok())
                .map(|m| m.len())
                .unwrap_or(0);
            *guard = Some(LogState {
                path,
                file,
                written,
            });
        }
        if let Some(st) = guard.as_mut() {
            if st.written > 8 * 1024 * 1024 {
                st.file = None;
                let rotated = st.path.with_extension("log.1");
                let _ = std::fs::rename(&st.path, &rotated);
                st.file = OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&st.path)
                    .ok();
                st.written = 0;
            }
            if let Some(f) = st.file.as_mut() {
                let ts = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                let line = format!(
                    "[{ts}] {:<5} {}: {}\n",
                    record.level(),
                    record.target(),
                    record.args()
                );
                let len = line.len() as u64;
                if f.write_all(line.as_bytes()).is_ok() {
                    st.written += len;
                }
            }
        }
    }

    fn flush(&self) {
        if let Ok(mut guard) = self.state.lock()
            && let Some(st) = guard.as_mut()
            && let Some(f) = st.file.as_mut()
        {
            let _ = f.flush();
        }
    }
}

static LOGGER: NoriLogger = NoriLogger {
    state: Mutex::new(None),
};
static HOOKS_ONCE: Once = Once::new();

pub fn init_runtime_hooks() {
    HOOKS_ONCE.call_once(|| {
        let dir = engine::runtime_logs_dir();
        let _ = std::fs::create_dir_all(&dir);
        if log::set_logger(&LOGGER).is_ok() {
            log::set_max_level(log::LevelFilter::Info);
        }

        updater::register_exit_cleanup_hook(engine::close_all_sessions);

        // Optional non-UI install/update E2E marker hook (enabled only by explicit test env var).
        if let Some(marker_path) = updater::e2e_var("NORI_E2E_MARKER_PATH")
            && !marker_path.trim().is_empty()
        {
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(1400));
                let cfg = engine::app_config();
                let payload = json!({
                    "ok": true,
                    "product": "Nori",
                    "version": sys::app_version(),
                    "build": 1,
                    "pid": std::process::id(),
                    "portable": paths::global().is_portable(),
                    "msix": sys::is_msix_package(),
                    "dataDir": paths::global().data_dir.to_string_lossy(),
                    "logsDir": paths::global().logs_dir.to_string_lossy(),
                    "configFile": paths::global().config_file().to_string_lossy(),
                    "fontSize": cfg.font_size,
                    "theme": cfg.theme,
                    "explorerMenu": sys::explorer_menu_enabled(),
                    "engine": "nori-native",
                });
                let mp = PathBuf::from(&marker_path);
                if let Some(parent) = mp.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                let _ = std::fs::write(
                    &mp,
                    serde_json::to_string_pretty(&payload).unwrap_or_default(),
                );
                if updater::e2e_var("NORI_E2E_EXIT_AFTER_MARKER").as_deref() == Some("1") {
                    engine::close_all_sessions();
                    std::thread::sleep(std::time::Duration::from_millis(250));
                    std::process::exit(0);
                }
            });
        }

        log::info!(
            "Nori native hooks initialized (dataDir={})",
            paths::global().data_dir.display()
        );
    });
}

#[native_module("nori-native")]
pub fn native(registry: &mut Registry) {
    registry.register::<TerminalSurface>().module::<Term>();
}
