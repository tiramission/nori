use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;

fn find_rc() -> Option<PathBuf> {
    if let Ok(path) = env::var("RC_EXE") {
        let candidate = PathBuf::from(path);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    if let Ok(sdk) = env::var("WindowsSdkDir") {
        let bin = Path::new(&sdk).join("bin");
        if let Ok(entries) = std::fs::read_dir(&bin) {
            let mut dirs: Vec<PathBuf> = entries
                .filter_map(|entry| entry.ok().map(|e| e.path()))
                .filter(|path| path.is_dir())
                .collect();
            dirs.sort();
            dirs.reverse();
            for dir in dirs {
                for arch in ["x64", "x86"] {
                    let rc = dir.join(arch).join("rc.exe");
                    if rc.is_file() {
                        return Some(rc);
                    }
                }
            }
        }
    }
    let mut roots = Vec::new();
    if let Ok(program_files_x86) = env::var("ProgramFiles(x86)") {
        roots.push(
            PathBuf::from(program_files_x86)
                .join("Windows Kits")
                .join("10")
                .join("bin"),
        );
    }
    if let Ok(program_files) = env::var("ProgramFiles") {
        roots.push(
            PathBuf::from(program_files)
                .join("Windows Kits")
                .join("10")
                .join("bin"),
        );
    }
    for root in roots {
        if let Ok(entries) = std::fs::read_dir(&root) {
            let mut dirs: Vec<PathBuf> = entries
                .filter_map(|entry| entry.ok().map(|e| e.path()))
                .filter(|path| path.is_dir())
                .collect();
            dirs.sort();
            dirs.reverse();
            for dir in dirs {
                for arch in ["x64", "x86"] {
                    let rc = dir.join(arch).join("rc.exe");
                    if rc.is_file() {
                        return Some(rc);
                    }
                }
            }
        }
    }
    if let Ok(path) = env::var("PATH") {
        for entry in env::split_paths(&path) {
            let rc = entry.join("rc.exe");
            if rc.is_file() {
                return Some(rc);
            }
        }
    }
    None
}

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let rc_file = manifest_dir.join("nori-context-menu.rc");
    let res_file = out_dir.join("nori-context-menu.res");
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("nori-context-menu.manifest").display()
    );
    println!("cargo:rerun-if-changed={}", rc_file.display());
    println!("cargo:rerun-if-env-changed=RC_EXE");
    println!("cargo:rerun-if-env-changed=WindowsSdkDir");

    let rc = find_rc().expect("Windows SDK rc.exe not found; set RC_EXE or install Windows SDK");
    let status = Command::new(&rc)
        .current_dir(&manifest_dir)
        .arg("/nologo")
        .arg("/fo")
        .arg(&res_file)
        .arg(&rc_file)
        .status()
        .unwrap_or_else(|err| panic!("failed to run {}: {err}", rc.display()));
    if !status.success() {
        panic!("rc.exe failed with {status}");
    }
    println!("cargo:rustc-link-arg={}", res_file.display());
}
