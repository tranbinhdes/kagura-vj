//! KAGURA VJ (Rust + Tauri v2 Edition) — Application bootstrap, managed state,
//! global emergency blackout shortcut (`CommandOrControl+Shift+B`), deterministic
//! `--smoke-test` harness, and clean dual-window lifecycle management.

pub mod ai_director;
pub mod audio_dsp;
pub mod commands;
pub mod embedded_ai;

use std::io::Write;
use std::time::Duration;

use tauri::{Emitter, Manager};

use crate::ai_director::AiDirectorManager;
use crate::audio_dsp::{AudioEngineManager, AudioMode};
use crate::commands::{SharedStageCache, StageWindowStatus};

/// Global shortcut accelerator for emergency VJ blackout (`Ctrl+Shift+B` / `Cmd+Shift+B`).
pub const BLACKOUT_SHORTCUT: &str = "CommandOrControl+Shift+B";

/// Installs a global panic hook that records diagnostic details to `%TEMP%/kagura-vj-crash.log`
/// so unexpected panics never vanish silently without trace.
fn install_crash_hook() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let log_path = std::env::temp_dir().join("kagura-vj-crash.log");
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
        {
            let loc = info
                .location()
                .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
                .unwrap_or_else(|| "unknown".to_owned());
            let _ = writeln!(file, "[KAGURA_CRASH] at {loc}: {info}");
        }
        default_hook(info);
    }));
}

/// On Windows, prevents a second instance from colliding on the WebView2 UserDataFolder
/// (`HRESULT 0x800700AA: The requested resource is in use`) by holding a named Win32 mutex
/// and focusing the already-running KAGURA VJ window instead of crashing.
#[cfg(target_os = "windows")]
struct SingleInstanceGuard(usize);

#[cfg(target_os = "windows")]
impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        if self.0 != 0 {
            extern "system" {
                fn CloseHandle(h: usize) -> i32;
            }
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn try_acquire_single_instance() -> Option<SingleInstanceGuard> {
    const ERROR_ALREADY_EXISTS: u32 = 183;
    const SW_RESTORE: i32 = 9;
    extern "system" {
        fn CreateMutexW(attrs: *const std::ffi::c_void, initial_owner: i32, name: *const u16) -> usize;
        fn GetLastError() -> u32;
        fn CloseHandle(h: usize) -> i32;
        fn FindWindowW(class_name: *const u16, window_name: *const u16) -> usize;
        fn ShowWindow(hwnd: usize, cmd: i32) -> i32;
        fn SetForegroundWindow(hwnd: usize) -> i32;
    }
    let name: Vec<u16> = "Local\\KaguraVJ_SingleInstance_v2\0".encode_utf16().collect();
    unsafe {
        let handle = CreateMutexW(std::ptr::null(), 1, name.as_ptr());
        if handle == 0 {
            return Some(SingleInstanceGuard(0));
        }
        if GetLastError() == ERROR_ALREADY_EXISTS {
            let _ = CloseHandle(handle);
            let title: Vec<u16> = "KAGURA VJ — Control Deck\0".encode_utf16().collect();
            let hwnd = FindWindowW(std::ptr::null(), title.as_ptr());
            if hwnd != 0 {
                let _ = ShowWindow(hwnd, SW_RESTORE);
                let _ = SetForegroundWindow(hwnd);
            }
            return None;
        }
        Some(SingleInstanceGuard(handle))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_crash_hook();
    let smoke_test = std::env::args().any(|arg| arg == "--smoke-test");

    #[cfg(target_os = "windows")]
    let _instance_guard = if !smoke_test {
        match try_acquire_single_instance() {
            Some(guard) => Some(guard),
            None => return,
        }
    } else {
        None
    };

    let builder = tauri::Builder::default()
        .manage(SharedStageCache::default())
        .manage(AudioEngineManager::new())
        .manage(AiDirectorManager::new())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(desktop)]
    let builder = builder.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, _shortcut, event| {
                if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                    let _ = app.emit("kagura://blackout", Option::<bool>::None);
                }
            })
            .build(),
    );

    let result = builder
        .setup(move |app| {
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::GlobalShortcutExt;
                // Gracefully ignore error if another running application already claimed the shortcut.
                let _ = app.global_shortcut().register(BLACKOUT_SHORTCUT);
            }

            if smoke_test {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    let audio = handle.state::<AudioEngineManager>();
                    let device_count = audio
                        .list_devices()
                        .map(|devices| devices.len())
                        .unwrap_or(0);
                    let start_result =
                        audio.start(handle.clone(), AudioMode::Demo, None, false);

                    let mut main_url = String::new();
                    let mut ui_mounted = false;
                    for step in 0..32 {
                        std::thread::sleep(Duration::from_millis(250));
                        main_url = handle
                            .get_webview_window("main")
                            .and_then(|w| w.url().ok())
                            .map(|u| u.to_string())
                            .unwrap_or_default();
                        ui_mounted = handle
                            .state::<SharedStageCache>()
                            .0
                            .lock()
                            .is_some();
                        if step >= 5 && ui_mounted && !main_url.is_empty() {
                            break;
                        }
                    }

                    let status = audio.status();
                    audio.stop();

                    // Also verify Stage Output popup window creates and loads stage.html cleanly without WebView2 deadlock!
                    let (stage_url, stage_err) = match tauri::WebviewWindowBuilder::new(
                        &handle,
                        "stage",
                        tauri::WebviewUrl::App("stage.html".into()),
                    )
                    .title("KAGURA VJ — Stage Smoke")
                    .inner_size(640.0, 360.0)
                    .visible(false)
                    .build()
                    {
                        Ok(w) => {
                            let mut found = String::new();
                            for _ in 0..15 {
                                std::thread::sleep(Duration::from_millis(200));
                                if let Ok(u) = w.url() {
                                    let s = u.to_string();
                                    if s.contains("stage.html") {
                                        found = s;
                                        break;
                                    }
                                }
                            }
                            let _ = w.close();
                            (found, String::new())
                        }
                        Err(e) => (String::new(), e.to_string()),
                    };

                    let embedded_ok = !main_url.is_empty() && !main_url.contains("localhost:5173");
                    let stage_ok = stage_url.contains("stage.html");

                    match start_result {
                        Ok(_) if status.running && embedded_ok && ui_mounted && stage_ok => {
                            println!(
                                "KAGURA_RUST_SMOKE_INFO devices={} sample_rate={} backend={} url={} stage_url={} ui_mounted={}",
                                device_count, status.sample_rate, status.backend, main_url, stage_url, ui_mounted
                            );
                            println!("KAGURA_RUST_SMOKE_OK");
                            let _ = std::io::stdout().flush();
                            handle.exit(0);
                        }
                        Ok(_) if !embedded_ok || !ui_mounted || !stage_ok => {
                            eprintln!(
                                "KAGURA_RUST_SMOKE_ERR: Embedded UI/Stage failed to mount (url={}, stage_url={}, stage_err={}, ui_mounted={})",
                                main_url, stage_url, stage_err, ui_mounted
                            );
                            let _ = std::io::stderr().flush();
                            handle.exit(1);
                        }
                        Ok(_) => {
                            eprintln!("KAGURA_RUST_SMOKE_ERR: Demo DSP engine stopped unexpectedly");
                            let _ = std::io::stderr().flush();
                            handle.exit(1);
                        }
                        Err(err) => {
                            eprintln!("KAGURA_RUST_SMOKE_ERR: {err}");
                            let _ = std::io::stderr().flush();
                            handle.exit(1);
                        }
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main"
                && matches!(
                    event,
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
                )
            {
                let app = window.app_handle();
                if let Some(audio) = app.try_state::<AudioEngineManager>() {
                    audio.stop();
                }
                if let Some(stage) = app.get_webview_window("stage") {
                    let _ = stage.close();
                }
            } else if window.label() == "stage"
                && matches!(event, tauri::WindowEvent::Destroyed)
            {
                let app = window.app_handle();
                let _ = app.emit(
                    "kagura://stage-status",
                    StageWindowStatus {
                        open: false,
                        fullscreen: false,
                    },
                );
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::ping_rust,
            commands::get_displays,
            commands::open_stage,
            commands::close_stage,
            commands::toggle_stage_fullscreen,
            commands::set_stage_fullscreen,
            commands::is_stage_open,
            commands::sync_stage_state,
            commands::get_cached_stage_state,
            commands::send_stage_frame,
            commands::trigger_blackout,
            commands::list_audio_devices,
            commands::start_rust_audio,
            commands::stop_rust_audio,
            commands::tap_rust_tempo,
            commands::set_rust_demo_audible,
            commands::get_rust_audio_status,
            commands::get_ai_status,
            commands::set_ai_config,
            commands::request_ai_scene,
            commands::wake_local_ollama,
            commands::load_user_profile,
            commands::save_user_profile,
            commands::open_external_url,
        ])
        .run(tauri::generate_context!());

    if let Err(err) = result {
        eprintln!("error while running KAGURA VJ Tauri application: {err}");
        std::process::exit(1);
    }
}
