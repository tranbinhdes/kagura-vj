//! Tauri v2 IPC commands for KAGURA VJ dual-window stage management,
//! real-time state/frame relay, global blackout, and native Rust audio DSP control.

use std::fs;
use std::path::PathBuf;

use parking_lot::Mutex;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Monitor, State, WebviewUrl, WebviewWindowBuilder};

use crate::ai_director::{AiDirectorManager, AiEngineConfig, AiModelStatus, AiVjDecision};
use crate::audio_dsp::{
    AudioDeviceInfo, AudioEngineManager, AudioEngineStatus, AudioMode, DspFrame,
};

/// Thread-safe cache holding the most recent `StageState` payload so newly created
/// or reloaded Stage Output windows hydrate immediately without waiting for the next edit.
#[derive(Default)]
pub struct SharedStageCache(pub Mutex<Option<serde_json::Value>>);

/// Live lifecycle and fullscreen status broadcast on `kagura://stage-status`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageWindowStatus {
    pub open: bool,
    pub fullscreen: bool,
}

/// Logical pixel rectangle of a connected display.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Metadata describing a connected monitor for the Control Deck output selector.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub id: usize,
    pub label: String,
    pub bounds: DisplayBounds,
    pub primary: bool,
}

fn sanitize_scale_factor(scale: f64) -> f64 {
    if scale.is_finite() && scale > 0.0 {
        scale
    } else {
        1.0
    }
}

fn format_monitor_label(raw_name: Option<&str>, index: usize) -> String {
    raw_name
        .map(|name| name.trim_start_matches(r"\\.\").trim())
        .filter(|trimmed| !trimmed.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| format!("Display {}", index + 1))
}

fn logical_bounds_from_physical(
    phys_x: i32,
    phys_y: i32,
    phys_width: u32,
    phys_height: u32,
    scale_factor: f64,
) -> DisplayBounds {
    let scale = sanitize_scale_factor(scale_factor);
    let x = (f64::from(phys_x) / scale).round() as i32;
    let y = (f64::from(phys_y) / scale).round() as i32;
    let width = (f64::from(phys_width) / scale).round().max(1.0) as u32;
    let height = (f64::from(phys_height) / scale).round().max(1.0) as u32;
    DisplayBounds {
        x,
        y,
        width,
        height,
    }
}

fn is_same_monitor(a: &Monitor, b: &Monitor) -> bool {
    let pos_a = a.position();
    let pos_b = b.position();
    a.name() == b.name() && pos_a.x == pos_b.x && pos_a.y == pos_b.y
}

fn compute_stage_geometry(
    phys_x: i32,
    phys_y: i32,
    phys_width: u32,
    phys_height: u32,
    scale_factor: f64,
    is_secondary: bool,
) -> (f64, f64, f64, f64) {
    let scale = sanitize_scale_factor(scale_factor);
    let mon_x = f64::from(phys_x) / scale;
    let mon_y = f64::from(phys_y) / scale;
    let mon_w = f64::from(phys_width) / scale;
    let mon_h = f64::from(phys_height) / scale;
    if is_secondary {
        (mon_x, mon_y, mon_w.max(320.0), mon_h.max(240.0))
    } else {
        let width = (mon_w * 0.80).min(1120.0).max(640.0);
        let height = (width * 9.0 / 16.0).min((mon_h * 0.80).max(360.0));
        let x = mon_x + ((mon_w - width).max(0.0)) * 0.5;
        let y = mon_y + ((mon_h - height).max(0.0)) * 0.5;
        (x, y, width, height)
    }
}

// ============================================================================
// 1. Health & Display / Dual-Window Stage Output Commands
// ============================================================================

/// Lightweight backend readiness check returning the v2 Rust engine tag.
#[tauri::command]
pub fn ping_rust() -> &'static str {
    "kagura-rust-v2"
}

/// Enumerates all connected monitors with logical bounds and primary-display status.
#[tauri::command]
pub fn get_displays(app: AppHandle) -> Result<Vec<DisplayInfo>, String> {
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let primary = app.primary_monitor().map_err(|e| e.to_string())?;

    let displays = monitors
        .iter()
        .enumerate()
        .map(|(idx, monitor)| {
            let pos = monitor.position();
            let size = monitor.size();
            let is_primary = match primary.as_ref() {
                Some(prim) => is_same_monitor(monitor, prim),
                None => idx == 0,
            };
            DisplayInfo {
                id: idx,
                label: format_monitor_label(monitor.name().map(String::as_str), idx),
                bounds: logical_bounds_from_physical(
                    pos.x,
                    pos.y,
                    size.width,
                    size.height,
                    monitor.scale_factor(),
                ),
                primary: is_primary,
            }
        })
        .collect();

    Ok(displays)
}

fn apply_stage_fullscreen(stage: &tauri::WebviewWindow, want_fs: bool) -> Result<(), String> {
    if stage.is_minimized().unwrap_or(false) {
        let _ = stage.unminimize();
    }
    if want_fs {
        // Avoid Win32/WebView2 viewport offset bug: unmaximize first and let set_fullscreen(true)
        // manage borderless style atomically without a conflicting pre-call to set_decorations(false).
        if stage.is_maximized().unwrap_or(false) {
            let _ = stage.unmaximize();
        }
        stage.set_fullscreen(true).map_err(|e| e.to_string())?;
    } else {
        stage.set_fullscreen(false).map_err(|e| e.to_string())?;
        let _ = stage.set_decorations(true);
    }
    Ok(())
}

/// Opens (or focuses) the borderless Stage Output window on a secondary projector/LED wall
/// when connected, or as a centered 1280x720 preview window on the primary display.
///
/// Marked `async` so `WebviewWindowBuilder::build()` executes off the main UI message pump,
/// preventing WebView2 creation deadlocks on Windows.
#[tauri::command]
pub async fn open_stage(
    app: AppHandle,
    cache: State<'_, SharedStageCache>,
    fullscreen: Option<bool>,
) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("stage") {
        if let Some(want_fs) = fullscreen {
            let _ = apply_stage_fullscreen(&existing, want_fs);
        } else if existing.is_minimized().unwrap_or(false) {
            let _ = existing.unminimize();
        }
        let _ = existing.show();
        let _ = existing.set_focus();
        let is_fs = match fullscreen {
            Some(want_fs) => existing.is_fullscreen().unwrap_or(want_fs),
            None => existing.is_fullscreen().unwrap_or(false),
        };
        let cached = cache.0.lock().clone();
        if let Some(val) = cached {
            let _ = app.emit_to("stage", "kagura://stage-state", &val);
        }
        let _ = app.emit(
            "kagura://stage-status",
            StageWindowStatus {
                open: true,
                fullscreen: is_fs,
            },
        );
        return Ok(true);
    }

    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let primary = app.primary_monitor().map_err(|e| e.to_string())?;

    let secondary = monitors
        .iter()
        .find(|m| primary.as_ref().is_some_and(|prim| !is_same_monitor(m, prim)));

    let target = secondary.or(primary.as_ref()).or_else(|| monitors.first());

    let want_fs = fullscreen.unwrap_or(false);

    let (x, y, width, height) = if let Some(monitor) = target {
        let pos = monitor.position();
        let size = monitor.size();
        compute_stage_geometry(
            pos.x,
            pos.y,
            size.width,
            size.height,
            monitor.scale_factor(),
            want_fs,
        )
    } else {
        (0.0, 0.0, 1280.0, 720.0)
    };

    // Reuse the `main` window's already-initialized WebView2 environment (NEVER pass
    // `additional_browser_args` on a dynamically created second window on Windows, which
    // triggers WebView2 environment contention / blank black window hangs!).
    WebviewWindowBuilder::new(&app, "stage", WebviewUrl::App("stage.html".into()))
        .title("KAGURA VJ — Stage Output (F11: Toàn màn hình)")
        .decorations(!want_fs)
        .resizable(true)
        .shadow(true)
        .background_color(tauri::window::Color(0, 0, 0, 255))
        .position(x, y)
        .inner_size(width, height)
        .fullscreen(want_fs)
        .build()
        .map_err(|e| e.to_string())?;

    let cached = cache.0.lock().clone();
    if let Some(val) = cached {
        let _ = app.emit_to("stage", "kagura://stage-state", &val);
    }
    let _ = app.emit(
        "kagura://stage-status",
        StageWindowStatus {
            open: true,
            fullscreen: want_fs,
        },
    );

    Ok(true)
}

/// Closes the Stage Output window if currently open and notifies listeners.
/// Marked `async` so calling `close()` from inside the Stage WebView2 window never deadlocks the Win32 message pump.
#[tauri::command]
pub async fn close_stage(app: AppHandle) -> Result<(), String> {
    if let Some(stage) = app.get_webview_window("stage") {
        let _ = stage.set_fullscreen(false);
        stage.close().map_err(|e| e.to_string())?;
    }
    let _ = app.emit(
        "kagura://stage-status",
        StageWindowStatus {
            open: false,
            fullscreen: false,
        },
    );
    Ok(())
}

/// Toggles fullscreen state on the Stage Output window (or opens it directly in fullscreen
/// if not yet open) and returns the resulting fullscreen state.
#[tauri::command]
pub async fn toggle_stage_fullscreen(
    app: AppHandle,
    cache: State<'_, SharedStageCache>,
) -> Result<bool, String> {
    if let Some(stage) = app.get_webview_window("stage") {
        let current = stage.is_fullscreen().map_err(|e| e.to_string())?;
        let next = !current;
        apply_stage_fullscreen(&stage, next)?;
        let _ = stage.show();
        let _ = stage.set_focus();
        let _ = app.emit(
            "kagura://stage-status",
            StageWindowStatus {
                open: true,
                fullscreen: next,
            },
        );
        Ok(next)
    } else {
        open_stage(app, cache, Some(true)).await?;
        Ok(true)
    }
}

/// Sets an explicit fullscreen state on the Stage Output window if open.
/// Marked `async` to avoid Win32/WebView2 synchronous IPC re-entrancy freezes when triggered from Stage HUD / Esc.
#[tauri::command]
pub async fn set_stage_fullscreen(app: AppHandle, fullscreen: bool) -> Result<bool, String> {
    if let Some(stage) = app.get_webview_window("stage") {
        apply_stage_fullscreen(&stage, fullscreen)?;
        let _ = stage.set_focus();
        let _ = app.emit(
            "kagura://stage-status",
            StageWindowStatus {
                open: true,
                fullscreen,
            },
        );
        Ok(fullscreen)
    } else {
        let _ = app.emit(
            "kagura://stage-status",
            StageWindowStatus {
                open: false,
                fullscreen: false,
            },
        );
        Ok(false)
    }
}

/// Returns `true` if the Stage Output window currently exists.
#[tauri::command]
pub fn is_stage_open(app: AppHandle) -> bool {
    app.get_webview_window("stage").is_some()
}

// ============================================================================
// 2. Real-Time Stage State, Mixset Frame & Blackout Relay Commands
// ============================================================================

/// Caches the latest `StageState` and relays it to the `"stage"` window if open.
#[tauri::command]
pub fn sync_stage_state(
    app: AppHandle,
    cache: State<'_, SharedStageCache>,
    state: serde_json::Value,
) -> Result<(), String> {
    *cache.0.lock() = Some(state.clone());
    if app.get_webview_window("stage").is_some() {
        let _ = app.emit_to("stage", "kagura://stage-state", &state);
    }
    Ok(())
}

/// Retrieves the most recently cached `StageState` so `"stage"` can pull state on boot.
#[tauri::command]
pub fn get_cached_stage_state(cache: State<'_, SharedStageCache>) -> Option<serde_json::Value> {
    cache.0.lock().clone()
}

/// Relays a Mixset Deck (HTMLAudioElement / WebAudio) DSP frame to the `"stage"` window.
#[tauri::command]
pub fn send_stage_frame(app: AppHandle, dsp: serde_json::Value) -> Result<(), String> {
    if app.get_webview_window("stage").is_some() {
        let _ = app.emit_to("stage", "kagura://dsp-frame", &dsp);
    }
    Ok(())
}

/// Broadcasts an emergency blackout toggle (`None`) or explicit state (`Some(bool)`) to all windows.
#[tauri::command]
pub fn trigger_blackout(app: AppHandle, on: Option<bool>) -> Result<(), String> {
    app.emit("kagura://blackout", on).map_err(|e| e.to_string())
}

// ============================================================================
// 3. Native Rust Audio Engine Commands
// ============================================================================

/// Lists available CPAL input and loopback output devices for live audio capture.
#[tauri::command]
pub fn list_audio_devices(
    audio: State<'_, AudioEngineManager>,
) -> Result<Vec<AudioDeviceInfo>, String> {
    audio.list_devices()
}

/// Starts or switches the native Rust DSP engine (`Demo`, `Loopback`, or `External`).
#[tauri::command]
pub async fn start_rust_audio(
    app: AppHandle,
    audio: State<'_, AudioEngineManager>,
    mode: AudioMode,
    device_id: Option<String>,
    demo_audible: bool,
) -> Result<AudioEngineStatus, String> {
    audio.start(app, mode, device_id, demo_audible)
}

/// Stops any active native Rust audio stream and DSP worker thread.
#[tauri::command]
pub fn stop_rust_audio(audio: State<'_, AudioEngineManager>) -> Result<(), String> {
    audio.stop();
    Ok(())
}

/// Registers a manual tap-tempo timestamp in the native Rust BPM tracker.
#[tauri::command]
pub fn tap_rust_tempo(audio: State<'_, AudioEngineManager>) -> Result<(), String> {
    audio.tap_tempo();
    Ok(())
}

/// Enables or mutes audible synth monitoring when running in `AudioMode::Demo`.
#[tauri::command]
pub fn set_rust_demo_audible(
    audio: State<'_, AudioEngineManager>,
    audible: bool,
) -> Result<(), String> {
    audio.set_demo_audible(audible);
    Ok(())
}

/// Queries the current status of the native Rust audio DSP engine.
#[tauri::command]
pub fn get_rust_audio_status(audio: State<'_, AudioEngineManager>) -> AudioEngineStatus {
    audio.status()
}

// ============================================================================
// 4. Hybrid AI VJ Director Commands (`AcousticFast` + 4GB-VRAM `OllamaLocal`)
// ============================================================================

/// Queries live AI model status, local Ollama reachability, and cached telemetry counters.
#[tauri::command]
pub fn get_ai_status(ai: State<'_, AiDirectorManager>) -> AiModelStatus {
    ai.status()
}

/// Updates the active AI backend, genre profile (synced zero-lock to `AudioEngineManager`),
/// target Ollama model, 4GB VRAM saver mode, and auto co-pilot toggle.
#[tauri::command]
pub fn set_ai_config(
    ai: State<'_, AiDirectorManager>,
    audio: State<'_, AudioEngineManager>,
    config: AiEngineConfig,
) -> Result<AiModelStatus, String> {
    audio.set_genre_profile(config.profile);
    Ok(ai.set_config(config))
}

/// Evaluates an `AiVjDecision` on Tauri's blocking pool (0ms quantized LRU cache hit,
/// sub-ms `AcousticFast`, or structured 4GB-VRAM `OllamaLocal` inference).
#[tauri::command]
pub async fn request_ai_scene(
    ai: State<'_, AiDirectorManager>,
    dsp: DspFrame,
    current_shader: String,
) -> Result<AiVjDecision, String> {
    let director = ai.inner().clone();
    tauri::async_runtime::spawn_blocking(move || director.request_scene(&dsp, &current_shader))
        .await
        .map_err(|e| format!("AI scene worker join error: {e}"))?
}

/// Wakes a local `ollama serve` daemon in the background (headless `CREATE_NO_WINDOW`)
/// and polls `/api/tags` up to `3000ms` until models are ready.
#[tauri::command]
pub async fn wake_local_ollama(ai: State<'_, AiDirectorManager>) -> Result<AiModelStatus, String> {
    let director = ai.inner().clone();
    tauri::async_runtime::spawn_blocking(move || director.wake_local_ollama())
        .await
        .map_err(|e| format!("Ollama wake worker join error: {e}"))?
}

// ============================================================================
// 5. Persistent User Settings & Custom Presets (`kagura-settings.json`)
// ============================================================================

fn resolve_profile_file_path(app: &AppHandle) -> PathBuf {
    let is_smoke = std::env::args().any(|arg| arg == "--smoke-test");
    let filename = if is_smoke {
        "kagura-smoke-settings.json"
    } else {
        "kagura-settings.json"
    };

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let dir_lower = exe_dir.to_string_lossy().to_ascii_lowercase();
            let in_system_dir = dir_lower.contains("program files")
                || dir_lower.contains("windows\\system32")
                || dir_lower.contains(".app/contents/macos")
                || dir_lower.starts_with("/usr/")
                || dir_lower.starts_with("/opt/")
                || dir_lower.starts_with("/applications/");
            if !in_system_dir && exe_dir.is_dir() {
                return exe_dir.join(filename);
            }
        }
    }

    if let Ok(app_dir) = app.path().app_data_dir() {
        let _ = fs::create_dir_all(&app_dir);
        return app_dir.join(filename);
    }

    std::env::temp_dir().join(filename)
}

pub fn write_profile_json_atomic(target: &std::path::Path, profile: &serde_json::Value) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create settings directory: {e}"))?;
    }
    let serialized = serde_json::to_vec_pretty(profile)
        .map_err(|e| format!("Cannot serialize user settings JSON: {e}"))?;
    let tmp_path = target.with_extension("json.tmp");
    fs::write(&tmp_path, &serialized)
        .map_err(|e| format!("Cannot write temporary settings file: {e}"))?;
    if fs::rename(&tmp_path, target).is_err() {
        fs::write(target, &serialized)
            .map_err(|e| format!("Cannot commit settings file: {e}"))?;
        let _ = fs::remove_file(&tmp_path);
    }
    Ok(())
}

pub fn read_profile_json(target: &std::path::Path) -> Option<serde_json::Value> {
    let bytes = fs::read(target).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Loads saved user settings & custom presets from `kagura-settings.json` off the UI thread.
#[tauri::command]
pub async fn load_user_profile(app: AppHandle) -> Result<Option<serde_json::Value>, String> {
    let path = resolve_profile_file_path(&app);
    tauri::async_runtime::spawn_blocking(move || read_profile_json(&path))
        .await
        .map_err(|e| format!("Profile load worker join error: {e}"))
}

/// Atomically persists user settings & custom presets to `kagura-settings.json` off the UI thread.
#[tauri::command]
pub async fn save_user_profile(app: AppHandle, profile: serde_json::Value) -> Result<String, String> {
    let path = resolve_profile_file_path(&app);
    tauri::async_runtime::spawn_blocking(move || {
        write_profile_json_atomic(&path, &profile)?;
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("Profile save worker join error: {e}"))?
}

/// Validates that an external URL belongs strictly to the official KAGURA VJ GitHub repository.
pub fn is_allowed_external_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed == "https://github.com/tranbinhdes/kagura-vj"
        || trimmed.starts_with("https://github.com/tranbinhdes/kagura-vj/")
}

/// Opens an official KAGURA VJ GitHub URL (releases / repository) in the OS default browser.
#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    if !is_allowed_external_url(&url) {
        return Err("External URL not allowed".to_owned());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", url.trim()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Cannot launch browser: {e}"))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url.trim())
            .spawn()
            .map_err(|e| format!("Cannot launch browser: {e}"))?;
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(url.trim())
            .spawn()
            .map_err(|e| format!("Cannot launch browser: {e}"))?;
        return Ok(());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ping_rust_should_return_v2_identifier() {
        assert_eq!(ping_rust(), "kagura-rust-v2");
    }

    #[test]
    fn open_external_url_allowlist_should_only_accept_official_repo() {
        assert!(is_allowed_external_url("https://github.com/tranbinhdes/kagura-vj"));
        assert!(is_allowed_external_url("https://github.com/tranbinhdes/kagura-vj/releases/latest"));
        assert!(!is_allowed_external_url("https://evil.example.com/phish"));
        assert!(!is_allowed_external_url("file:///C:/Windows/System32/cmd.exe"));
    }

    #[test]
    fn shared_stage_cache_should_default_to_none_and_store_state() {
        let cache = SharedStageCache::default();
        assert!(cache.0.lock().is_none());

        let sample = json!({ "shaderA": "kagura-torii", "blackout": false });
        *cache.0.lock() = Some(sample.clone());
        assert_eq!(cache.0.lock().clone(), Some(sample));
    }

    #[test]
    fn sanitize_scale_factor_should_fallback_to_one_on_invalid_values() {
        assert_eq!(sanitize_scale_factor(0.0), 1.0);
        assert_eq!(sanitize_scale_factor(-1.5), 1.0);
        assert_eq!(sanitize_scale_factor(f64::NAN), 1.0);
        assert_eq!(sanitize_scale_factor(f64::INFINITY), 1.0);
        assert_eq!(sanitize_scale_factor(1.5), 1.5);
    }

    #[test]
    fn format_monitor_label_should_clean_windows_prefix_and_fallback() {
        assert_eq!(format_monitor_label(Some(r"\\.\DISPLAY2"), 1), "DISPLAY2");
        assert_eq!(
            format_monitor_label(Some("DELL U2723QE"), 0),
            "DELL U2723QE"
        );
        assert_eq!(format_monitor_label(Some("   "), 2), "Display 3");
        assert_eq!(format_monitor_label(None, 0), "Display 1");
    }

    #[test]
    fn logical_bounds_should_convert_scaled_coordinates() {
        let bounds = logical_bounds_from_physical(2880, 0, 3840, 2160, 1.5);
        assert_eq!(
            bounds,
            DisplayBounds {
                x: 1920,
                y: 0,
                width: 2560,
                height: 1440,
            }
        );
    }

    #[test]
    fn compute_stage_geometry_should_size_secondary_to_monitor_and_center_primary_720p() {
        let secondary_rect = compute_stage_geometry(1920, 0, 3840, 2160, 2.0, true);
        assert_eq!(secondary_rect, (960.0, 0.0, 1920.0, 1080.0));

        let primary_rect = compute_stage_geometry(0, 0, 2560, 1440, 1.0, false);
        assert_eq!(primary_rect, (720.0, 405.0, 1120.0, 630.0));

        let compact_primary = compute_stage_geometry(100, 50, 1024, 600, 1.0, false);
        assert!((compact_primary.0 - 202.4).abs() < 0.01);
        assert!((compact_primary.1 - 119.6).abs() < 0.01);
        assert!((compact_primary.2 - 819.2).abs() < 0.01);
        assert!((compact_primary.3 - 460.8).abs() < 0.01);
    }

    #[test]
    fn stage_window_status_should_serialize_to_camel_case_json() {
        let status = StageWindowStatus {
            open: true,
            fullscreen: false,
        };
        let value = serde_json::to_value(status).expect("StageWindowStatus should serialize");
        assert_eq!(value, json!({ "open": true, "fullscreen": false }));
    }

    #[test]
    fn display_info_should_serialize_to_camel_case_json() {
        let info = DisplayInfo {
            id: 1,
            label: "DISPLAY2".to_owned(),
            bounds: DisplayBounds {
                x: 1920,
                y: 0,
                width: 1920,
                height: 1080,
            },
            primary: false,
        };
        let value = serde_json::to_value(info).expect("DisplayInfo should serialize");
        assert_eq!(
            value,
            json!({
                "id": 1,
                "label": "DISPLAY2",
                "bounds": { "x": 1920, "y": 0, "width": 1920, "height": 1080 },
                "primary": false
            })
        );
    }

    #[test]
    fn atomic_profile_json_persistence_should_roundtrip_cleanly() {
        let test_path = std::env::temp_dir().join(format!(
            "kagura_profile_roundtrip_test_{}.json",
            std::process::id()
        ));
        let _ = fs::remove_file(&test_path);
        assert!(read_profile_json(&test_path).is_none());

        let sample = json!({
            "version": 1,
            "stage": { "mood": "euphoric", "bgBounce": 0.75 },
            "scenePresets": [{ "id": "custom_1", "name": "My Drop Set" }]
        });
        write_profile_json_atomic(&test_path, &sample).expect("atomic profile write should succeed");
        let loaded = read_profile_json(&test_path).expect("saved profile should read back");
        let _ = fs::remove_file(&test_path);
        assert_eq!(loaded, sample);
    }
}
