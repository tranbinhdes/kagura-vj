use std::fs;
use std::path::Path;

fn emit_rerun_if_changed_recursive(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut paths: Vec<_> = entries.flatten().map(|entry| entry.path()).collect();
    paths.sort();
    for path in paths {
        println!("cargo:rerun-if-changed={}", path.display());
        if path.is_dir() {
            emit_rerun_if_changed_recursive(&path);
        }
    }
}

fn main() {
    let dist_dir = Path::new("../dist");
    println!("cargo:rerun-if-changed={}", dist_dir.display());
    if dist_dir.exists() {
        emit_rerun_if_changed_recursive(dist_dir);
    }
    tauri_build::build();
}
