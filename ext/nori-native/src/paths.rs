//! Application data, config, log and cache paths (portable vs. standard mode).

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PathMode {
    Portable,
    Standard,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppPaths {
    pub mode: PathMode,
    pub exe_dir: PathBuf,
    pub data_dir: PathBuf,
    pub logs_dir: PathBuf,
    pub cache_dir: PathBuf,
}

impl AppPaths {
    /// Pure path resolution, unit-testable without touching the filesystem or environment.
    pub fn resolve(
        exe_dir: &Path,
        appdata: &Path,
        localappdata: &Path,
        portable_flag_exists: bool,
    ) -> AppPaths {
        Self::resolve_with_msix(exe_dir, appdata, localappdata, portable_flag_exists, None)
    }

    /// Path resolution with optional MSIX package family name. Inside an MSIX package, writes
    /// to `%APPDATA%\Nori` / `%LOCALAPPDATA%\Nori` are transparently virtualized into
    /// `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`. Resolving those physical
    /// paths explicitly keeps the packaged app and external helpers (for example Notepad opening
    /// `config.json`) looking at the same real file instead of an unvirtualized path that does
    /// not exist.
    pub fn resolve_with_msix(
        exe_dir: &Path,
        appdata: &Path,
        localappdata: &Path,
        portable_flag_exists: bool,
        package_family_name: Option<&str>,
    ) -> AppPaths {
        if portable_flag_exists {
            let data = exe_dir.join("data");
            Self {
                mode: PathMode::Portable,
                exe_dir: exe_dir.to_path_buf(),
                data_dir: data.clone(),
                logs_dir: data.join("logs"),
                cache_dir: data.join("cache"),
            }
        } else if let Some(pfn) = package_family_name.filter(|p| !p.trim().is_empty()) {
            let cache_root = localappdata.join("Packages").join(pfn).join("LocalCache");
            let local_dir = cache_root.join("Local").join("Nori");
            Self {
                mode: PathMode::Standard,
                exe_dir: exe_dir.to_path_buf(),
                data_dir: cache_root.join("Roaming").join("Nori"),
                logs_dir: local_dir.join("logs"),
                cache_dir: local_dir.join("cache"),
            }
        } else {
            let app_dir = appdata.join("Nori");
            Self {
                mode: PathMode::Standard,
                exe_dir: exe_dir.to_path_buf(),
                data_dir: app_dir,
                logs_dir: localappdata.join("Nori").join("logs"),
                cache_dir: localappdata.join("Nori").join("cache"),
            }
        }
    }

    /// Detect paths for the current running executable.
    pub fn detect() -> AppPaths {
        let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("Nori.exe"));
        Self::detect_for_exe(&exe)
    }

    pub fn detect_for_exe(exe: &Path) -> AppPaths {
        let exe_dir = exe.parent().unwrap_or_else(|| Path::new(".")).to_path_buf();
        let flag_exists = exe_dir.join("portable.flag").exists();
        let appdata = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| exe_dir.join("data-fallback-appdata"));
        let localappdata = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| exe_dir.join("data-fallback-local"));
        let pfn = crate::sys::package_family_name();
        Self::resolve_with_msix(
            &exe_dir,
            &appdata,
            &localappdata,
            flag_exists,
            pfn.as_deref(),
        )
    }

    pub fn config_file(&self) -> PathBuf {
        self.data_dir.join("config.json")
    }

    pub fn session_file(&self) -> PathBuf {
        self.data_dir.join("session.json")
    }

    /// Nori-owned PowerShell integration script. Lives beside config data in both
    /// installed and portable modes; user PowerShell startup files are separate.
    pub fn shell_integration_script(&self) -> PathBuf {
        self.data_dir
            .join("shell-integration")
            .join("nori-powershell.ps1")
    }

    pub fn is_portable(&self) -> bool {
        self.mode == PathMode::Portable
    }
}

static GLOBAL_PATHS: OnceLock<AppPaths> = OnceLock::new();

pub fn global() -> &'static AppPaths {
    GLOBAL_PATHS.get_or_init(AppPaths::detect)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn portable_mode_uses_sibling_data_only() {
        let exe = Path::new(r"C:\Tools\Nori");
        let roaming = Path::new(r"C:\Users\Alice\AppData\Roaming");
        let local = Path::new(r"C:\Users\Alice\AppData\Local");
        let p = AppPaths::resolve(exe, roaming, local, true);
        assert_eq!(p.mode, PathMode::Portable);
        assert_eq!(p.data_dir, PathBuf::from(r"C:\Tools\Nori\data"));
        assert_eq!(p.logs_dir, PathBuf::from(r"C:\Tools\Nori\data\logs"));
        assert_eq!(p.cache_dir, PathBuf::from(r"C:\Tools\Nori\data\cache"));
        assert_eq!(
            p.config_file(),
            PathBuf::from(r"C:\Tools\Nori\data\config.json")
        );
        assert_eq!(
            p.session_file(),
            PathBuf::from(r"C:\Tools\Nori\data\session.json")
        );
        assert!(!p.config_file().starts_with(roaming));
        assert!(!p.logs_dir.starts_with(local));
        assert!(p.is_portable());
    }

    #[test]
    fn standard_mode_separates_roaming_config_and_local_logs() {
        let exe = Path::new(r"C:\Users\Alice\AppData\Local\Programs\Nori");
        let roaming = Path::new(r"C:\Users\Alice\AppData\Roaming");
        let local = Path::new(r"C:\Users\Alice\AppData\Local");
        let p = AppPaths::resolve(exe, roaming, local, false);
        assert_eq!(p.mode, PathMode::Standard);
        assert_eq!(
            p.data_dir,
            PathBuf::from(r"C:\Users\Alice\AppData\Roaming\Nori")
        );
        assert_eq!(
            p.logs_dir,
            PathBuf::from(r"C:\Users\Alice\AppData\Local\Nori\logs")
        );
        assert!(!p.is_portable());
    }

    #[test]
    fn msix_mode_resolves_physical_localcache_paths() {
        let exe = Path::new(r"C:\Program Files\WindowsApps\Nori_0.1.8.0_x64__abc\Nori.exe");
        let roaming = Path::new(r"C:\Users\Alice\AppData\Roaming");
        let local = Path::new(r"C:\Users\Alice\AppData\Local");
        let pfn = "io.github.tiramission.nori_abc123";
        let p = AppPaths::resolve_with_msix(exe, roaming, local, false, Some(pfn));
        let cache_root = local.join("Packages").join(pfn).join("LocalCache");
        assert_eq!(p.mode, PathMode::Standard);
        assert_eq!(p.data_dir, cache_root.join("Roaming").join("Nori"));
        assert_eq!(
            p.config_file(),
            cache_root.join("Roaming").join("Nori").join("config.json")
        );
        assert_eq!(
            p.session_file(),
            cache_root.join("Roaming").join("Nori").join("session.json")
        );
        assert_eq!(
            p.logs_dir,
            cache_root.join("Local").join("Nori").join("logs")
        );
        assert_eq!(
            p.cache_dir,
            cache_root.join("Local").join("Nori").join("cache")
        );
        // External unpackaged helpers (Notepad) must receive the real, non-virtualized file.
        assert!(!p.config_file().starts_with(roaming));
        assert!(!p.is_portable());

        // Portable flag still wins over a package family name.
        let portable = AppPaths::resolve_with_msix(exe, roaming, local, true, Some(pfn));
        assert_eq!(portable.mode, PathMode::Portable);
        assert_eq!(portable.data_dir, exe.join("data"));
    }

    #[test]
    fn detect_for_exe_reads_real_portable_flag_file() {
        let dir = std::env::temp_dir().join(format!("nori-path-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("Nori.exe");
        std::fs::write(&exe, b"stub").unwrap();
        let p1 = AppPaths::detect_for_exe(&exe);
        assert_eq!(p1.mode, PathMode::Standard);
        std::fs::write(dir.join("portable.flag"), b"").unwrap();
        let p2 = AppPaths::detect_for_exe(&exe);
        assert_eq!(p2.mode, PathMode::Portable);
        assert_eq!(p2.data_dir, dir.join("data"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
