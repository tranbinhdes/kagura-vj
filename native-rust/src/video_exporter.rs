//! External Video Exporter — Zero-Stutter Async GPU Readback -> `ffmpeg` MP4/WebM/MOV + Live Audio Muxer.
//!
//! Architecture:
//! 1. **Zero Render-Thread Blocking**: `gpu_stage.rs` blits `final_tex` into a dedicated `Rgba8Unorm` target
//!    at the chosen export resolution (`1280×720`, `1920×1080`, or `MatchStage`) and copies into a 3-slot
//!    asynchronous `MAP_READ` staging ring (`0.00 ms` `device.poll(Wait)`).
//! 2. **Bounded Backpressure**: Completed RGBA frames are sent over a bounded `SyncSender<Vec<u8>>` (cap 4)
//!    using `try_send` — if the encoder ever falls behind on an iGPU, the export drops a frame gracefully
//!    while the live 60 FPS stage NEVER hitches!
//! 3. **Clean Audio/Video Mux**: When `record_audio` is enabled, live DSP PCM samples are tapped lock-free
//!    into a temporary 16-bit WAV file on a background thread. On Stop, `ffmpeg` stream-copies the encoded
//!    video (`-c:v copy`) and muxes AAC/Opus audio in `< 0.5s` with zero dual-pipe deadlock risk.

use std::fs::{self, File};
use std::io::{BufWriter, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{self, SyncSender};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};

use crate::video_deck::locate_media_tool;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VideoExportFormat {
    #[default]
    Mp4H264,
    WebmVp9,
    MovH264,
}

impl VideoExportFormat {
    pub const ALL: [Self; 3] = [Self::Mp4H264, Self::WebmVp9, Self::MovH264];

    pub const fn extension(self) -> &'static str {
        match self {
            Self::Mp4H264 => "mp4",
            Self::WebmVp9 => "webm",
            Self::MovH264 => "mov",
        }
    }

    pub const fn label(self, is_en: bool) -> &'static str {
        match (self, is_en) {
            (Self::Mp4H264, false) => "MP4 (H.264)",
            (Self::Mp4H264, true) => "MP4 (H.264)",
            (Self::WebmVp9, false) => "WebM (VP9)",
            (Self::WebmVp9, true) => "WebM (VP9)",
            (Self::MovH264, false) => "MOV (H.264)",
            (Self::MovH264, true) => "MOV (H.264)",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VideoExportResolution {
    #[default]
    Hd720,
    FullHd1080,
    Qhd2k,
    Uhd4k,
    MatchStage,
}

impl VideoExportResolution {
    pub const ALL: [Self; 5] = [
        Self::Hd720,
        Self::FullHd1080,
        Self::Qhd2k,
        Self::Uhd4k,
        Self::MatchStage,
    ];

    pub const fn label(self, is_en: bool) -> &'static str {
        match (self, is_en) {
            (Self::Hd720, _) => "720p",
            (Self::FullHd1080, _) => "1080p",
            (Self::Qhd2k, _) => "2K (1440p)",
            (Self::Uhd4k, _) => "4K (2160p)",
            (Self::MatchStage, false) => "Theo sân khấu",
            (Self::MatchStage, true) => "Match stage",
        }
    }

    pub fn resolve_dimensions(self, stage_px: [u32; 2]) -> (u32, u32) {
        let (w, h) = match self {
            Self::Hd720 => (1280, 720),
            Self::FullHd1080 => (1920, 1080),
            Self::Qhd2k => (2560, 1440),
            Self::Uhd4k => (3840, 2160),
            Self::MatchStage => (stage_px[0].clamp(640, 3840), stage_px[1].clamp(360, 2160)),
        };
        // H.264 / yuv420p requires even width & height
        ((w & !1).max(320), (h & !1).max(180))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VideoExportQuality {
    High,
    #[default]
    Balanced,
    Compact,
}

impl VideoExportQuality {
    pub const ALL: [Self; 3] = [Self::High, Self::Balanced, Self::Compact];

    pub const fn crf_h264(self) -> &'static str {
        match self {
            Self::High => "18",
            Self::Balanced => "22",
            Self::Compact => "26",
        }
    }

    pub const fn crf_vp9(self) -> &'static str {
        match self {
            Self::High => "24",
            Self::Balanced => "30",
            Self::Compact => "35",
        }
    }

    pub const fn label(self, is_en: bool) -> &'static str {
        match (self, is_en) {
            (Self::High, false) => "Cao (CRF 18)",
            (Self::High, true) => "High (CRF 18)",
            (Self::Balanced, false) => "Cân bằng (CRF 22)",
            (Self::Balanced, true) => "Balanced (CRF 22)",
            (Self::Compact, false) => "Nhẹ (CRF 26)",
            (Self::Compact, true) => "Compact (CRF 26)",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoExportSettings {
    #[serde(default)]
    pub format: VideoExportFormat,
    #[serde(default)]
    pub resolution: VideoExportResolution,
    #[serde(default = "default_export_fps")]
    pub fps: u32,
    #[serde(default)]
    pub quality: VideoExportQuality,
    #[serde(default = "default_true")]
    pub record_audio: bool,
    #[serde(default)]
    pub output_dir: String,
}

fn default_export_fps() -> u32 {
    60
}

fn default_true() -> bool {
    true
}

impl Default for VideoExportSettings {
    fn default() -> Self {
        Self {
            format: VideoExportFormat::Mp4H264,
            resolution: VideoExportResolution::Hd720,
            fps: 60,
            quality: VideoExportQuality::Balanced,
            record_audio: true,
            output_dir: String::new(),
        }
    }
}

/// Lightweight cloneable capture handle passed into `StagePaintCallback` when recording is active.
#[derive(Clone)]
pub struct ExportCaptureTap {
    pub width: u32,
    pub height: u32,
    pub frame_tx: SyncSender<Vec<u8>>,
    pub captured_frames: Arc<AtomicU64>,
    pub dropped_frames: Arc<AtomicU64>,
    pub active: Arc<AtomicBool>,
}

impl ExportCaptureTap {
    #[inline]
    pub fn send_frame_nonblocking(&self, rgba: Vec<u8>) {
        if !self.active.load(Ordering::Relaxed) {
            return;
        }
        match self.frame_tx.try_send(rgba) {
            Ok(()) => {
                self.captured_frames.fetch_add(1, Ordering::Relaxed);
            }
            Err(_) => {
                self.dropped_frames.fetch_add(1, Ordering::Relaxed);
            }
        }
    }
}

/// Global zero-overhead audio tap (`1 AtomicBool::load` when idle) so `audio_dsp.rs` can stream
/// live mono PCM samples into the active video recording without coupling or allocating while idle.
static AUDIO_REC_ACTIVE: AtomicBool = AtomicBool::new(false);
static AUDIO_REC_SAMPLE_RATE: AtomicU32 = AtomicU32::new(48_000);
static AUDIO_REC_TX: Mutex<Option<SyncSender<Vec<f32>>>> = Mutex::new(None);

#[inline]
pub fn tap_audio_samples_for_export(samples: &[f32], sample_rate: u32) {
    if !AUDIO_REC_ACTIVE.load(Ordering::Relaxed) || samples.is_empty() {
        return;
    }
    if sample_rate >= 8_000 {
        AUDIO_REC_SAMPLE_RATE.store(sample_rate, Ordering::Relaxed);
    }
    if let Some(guard) = AUDIO_REC_TX.try_lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.try_send(samples.to_vec());
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExportState {
    Idle,
    Recording,
    Finalizing,
    Completed(PathBuf),
    Error(String),
}

struct ActiveExportSession {
    started_at: Instant,
    fps: u32,
    width: u32,
    height: u32,
    last_capture_at: Instant,
    tap: ExportCaptureTap,
    frame_tx_guard: Option<SyncSender<Vec<u8>>>,
    audio_stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

pub struct VideoExporterManager {
    pub ffmpeg_path: Option<PathBuf>,
    state: Arc<Mutex<ExportState>>,
    session: Option<ActiveExportSession>,
    pub last_output_path: Option<PathBuf>,
    pub last_captured_frames: u64,
    pub last_dropped_frames: u64,
}

impl VideoExporterManager {
    pub fn new() -> Self {
        Self {
            ffmpeg_path: locate_media_tool("ffmpeg"),
            state: Arc::new(Mutex::new(ExportState::Idle)),
            session: None,
            last_output_path: None,
            last_captured_frames: 0,
            last_dropped_frames: 0,
        }
    }

    pub fn is_ffmpeg_available(&self) -> bool {
        self.ffmpeg_path.is_some()
    }

    pub fn is_recording(&self) -> bool {
        self.session.is_some() && matches!(*self.state.lock(), ExportState::Recording)
    }

    pub fn state(&self) -> ExportState {
        self.state.lock().clone()
    }

    pub fn recording_elapsed_secs(&self) -> f32 {
        self.session
            .as_ref()
            .map_or(0.0, |s| s.started_at.elapsed().as_secs_f32())
    }

    pub fn captured_frames(&self) -> u64 {
        self.session
            .as_ref()
            .map_or(self.last_captured_frames, |s| s.tap.captured_frames.load(Ordering::Relaxed))
    }

    pub fn dropped_frames(&self) -> u64 {
        self.session
            .as_ref()
            .map_or(self.last_dropped_frames, |s| s.tap.dropped_frames.load(Ordering::Relaxed))
    }

    pub fn active_dimensions(&self) -> Option<(u32, u32)> {
        self.session.as_ref().map(|s| (s.width, s.height))
    }

    /// Returns `(Some(ExportCaptureTap), should_capture_this_frame)` for `StagePaintCallback`.
    /// When not recording, returns `(None, false)` with zero overhead.
    pub fn poll_capture_for_frame(&mut self, now: Instant) -> (Option<ExportCaptureTap>, bool) {
        let Some(sess) = &mut self.session else {
            return (None, false);
        };
        if !sess.tap.active.load(Ordering::Relaxed) {
            return (None, false);
        }
        let interval = Duration::from_secs_f64(1.0 / f64::from(sess.fps.clamp(15, 60)));
        let due = now.duration_since(sess.last_capture_at) >= interval.saturating_sub(Duration::from_millis(2));
        if due {
            sess.last_capture_at = now;
        }
        (Some(sess.tap.clone()), due)
    }

    pub fn default_export_dir(settings_dir: &str) -> PathBuf {
        let trimmed = settings_dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
        // macOS .app bundles launch with CWD = `/` (read-only) -> default to ~/Movies/KaguraVJ!
        #[cfg(target_os = "macos")]
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join("Movies").join("KaguraVJ");
        }
        // Linux .desktop launchers often launch with CWD = $HOME or /usr/bin -> default to ~/Videos/KaguraVJ!
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            if let Ok(xdg_vid) = std::env::var("XDG_VIDEOS_DIR") {
                if !xdg_vid.trim().is_empty() {
                    return PathBuf::from(xdg_vid).join("KaguraVJ");
                }
            }
            if let Ok(home) = std::env::var("HOME") {
                return PathBuf::from(home).join("Videos").join("KaguraVJ");
            }
        }
        #[cfg(target_os = "windows")]
        {
            if let Ok(cwd) = std::env::current_dir() {
                let c_str = cwd.to_string_lossy().to_lowercase();
                if !c_str.contains("program files") && !c_str.contains("\\windows\\") {
                    return cwd.join("exports");
                }
            }
            if let Ok(profile) = std::env::var("USERPROFILE") {
                return PathBuf::from(profile).join("Videos").join("KaguraVJ");
            }
        }
        PathBuf::from("exports")
    }

    pub fn start(
        &mut self,
        settings: &VideoExportSettings,
        stage_px: [u32; 2],
        custom_output_path: Option<PathBuf>,
    ) -> Result<PathBuf, String> {
        if self.session.is_some() {
            return Err("Recording is already active".to_owned());
        }
        let Some(ffmpeg) = self.ffmpeg_path.clone() else {
            let msg = ffmpeg_missing_hint(false).to_owned();
            *self.state.lock() = ExportState::Error(msg.clone());
            return Err(msg);
        };

        let (w, h) = settings.resolution.resolve_dimensions(stage_px);
        let fps = if settings.fps <= 35 { 30 } else { 60 };
        let final_path = if let Some(p) = custom_output_path {
            p
        } else {
            let dir = Self::default_export_dir(&settings.output_dir);
            let _ = fs::create_dir_all(&dir);
            let ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            dir.join(format!("kagura-vj-{ts}-{w}x{h}-{fps}fps.{}", settings.format.extension()))
        };
        if let Some(parent) = final_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Cannot create export directory: {e}"))?;
        }

        let record_audio = settings.record_audio;
        let raw_video_path = if record_audio {
            final_path.with_extension(format!("raw.{}", settings.format.extension()))
        } else {
            final_path.clone()
        };
        let raw_audio_path = final_path.with_extension("raw.wav");

        let (frame_tx, frame_rx) = mpsc::sync_channel::<Vec<u8>>(4);
        let active = Arc::new(AtomicBool::new(true));
        let captured_frames = Arc::new(AtomicU64::new(0));
        let dropped_frames = Arc::new(AtomicU64::new(0));
        let audio_stop = Arc::new(AtomicBool::new(false));

        let tap = ExportCaptureTap {
            width: w,
            height: h,
            frame_tx: frame_tx.clone(),
            captured_frames: Arc::clone(&captured_frames),
            dropped_frames: Arc::clone(&dropped_frames),
            active: Arc::clone(&active),
        };

        // Optional audio WAV writer thread
        let audio_worker = if record_audio {
            let (atx, arx) = mpsc::sync_channel::<Vec<f32>>(64);
            *AUDIO_REC_TX.lock() = Some(atx);
            AUDIO_REC_ACTIVE.store(true, Ordering::Release);
            let a_path = raw_audio_path.clone();
            let a_stop = Arc::clone(&audio_stop);
            thread::Builder::new()
                .name("kagura-export-audio".to_owned())
                .spawn(move || run_wav_writer_worker(a_path, arx, a_stop))
                .ok()
        } else {
            None
        };

        let st_arc = Arc::clone(&self.state);
        *st_arc.lock() = ExportState::Recording;

        let fmt = settings.format;
        let qual = settings.quality;
        let final_out_clone = final_path.clone();
        let active_clone = Arc::clone(&active);

        let worker = thread::Builder::new()
            .name("kagura-video-export".to_owned())
            .spawn(move || {
                let res = run_video_encoder_worker(
                    &ffmpeg,
                    w,
                    h,
                    fps,
                    fmt,
                    qual,
                    &raw_video_path,
                    &raw_audio_path,
                    &final_out_clone,
                    record_audio,
                    frame_rx,
                    audio_worker,
                );
                active_clone.store(false, Ordering::Relaxed);
                match res {
                    Ok(out) => {
                        *st_arc.lock() = ExportState::Completed(out);
                    }
                    Err(err) => {
                        *st_arc.lock() = ExportState::Error(err);
                    }
                }
            })
            .map_err(|e| format!("Failed to spawn export worker: {e}"))?;

        let now = Instant::now();
        self.last_output_path = Some(final_path.clone());
        self.last_captured_frames = 0;
        self.last_dropped_frames = 0;
        self.session = Some(ActiveExportSession {
            started_at: now,
            fps,
            width: w,
            height: h,
            last_capture_at: now - Duration::from_secs(1),
            tap,
            frame_tx_guard: Some(frame_tx),
            audio_stop,
            worker: Some(worker),
        });

        Ok(final_path)
    }

    pub fn stop(&mut self) {
        let Some(mut sess) = self.session.take() else {
            return;
        };
        self.last_captured_frames = sess.tap.captured_frames.load(Ordering::Relaxed);
        self.last_dropped_frames = sess.tap.dropped_frames.load(Ordering::Relaxed);
        sess.tap.active.store(false, Ordering::Release);
        *self.state.lock() = ExportState::Finalizing;

        // Stop audio tap first so WAV writer drains and closes
        AUDIO_REC_ACTIVE.store(false, Ordering::Release);
        *AUDIO_REC_TX.lock() = None;
        sess.audio_stop.store(true, Ordering::Release);

        // Drop frame sender so video encoder worker sees EOF and finalizes/muxes cleanly
        drop(sess.frame_tx_guard.take());
        drop(sess.tap);

        // Let the worker finish asynchronously (do NOT block UI thread while ffmpeg flushes/muxes!)
        if let Some(handle) = sess.worker.take() {
            let _ = thread::Builder::new()
                .name("kagura-export-reap".to_owned())
                .spawn(move || {
                    let _ = handle.join();
                });
        }
    }

    /// Reaps a dead session if the encoder errored mid-recording.
    pub fn poll_housekeeping(&mut self) {
        let dead = self
            .session
            .as_ref()
            .is_some_and(|s| !s.tap.active.load(Ordering::Relaxed));
        if dead {
            self.stop();
        }
    }
}

impl Drop for VideoExporterManager {
    fn drop(&mut self) {
        if self.session.is_some() {
            self.stop();
        }
    }
}

fn spawn_ffmpeg_video_encoder(
    ffmpeg: &Path,
    width: u32,
    height: u32,
    fps: u32,
    format: VideoExportFormat,
    quality: VideoExportQuality,
    out_path: &Path,
) -> Result<Child, String> {
    let mut cmd = Command::new(ffmpeg);
    cmd.args([
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pixel_format",
        "rgba",
        "-video_size",
        &format!("{width}x{height}"),
        "-framerate",
        &fps.to_string(),
        "-i",
        "pipe:0",
    ]);

    match format {
        VideoExportFormat::Mp4H264 => {
            cmd.args([
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                quality.crf_h264(),
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
            ]);
        }
        VideoExportFormat::MovH264 => {
            cmd.args([
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                quality.crf_h264(),
                "-pix_fmt",
                "yuv420p",
            ]);
        }
        VideoExportFormat::WebmVp9 => {
            cmd.args([
                "-c:v",
                "libvpx-vp9",
                "-deadline",
                "realtime",
                "-cpu-used",
                "6",
                "-crf",
                quality.crf_vp9(),
                "-b:v",
                "0",
                "-pix_fmt",
                "yuv420p",
            ]);
        }
    }

    cmd.arg(out_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn()
        .map_err(|e| format!("Failed to start ffmpeg encoder: {e}"))
}

#[allow(clippy::too_many_arguments)]
fn run_video_encoder_worker(
    ffmpeg: &Path,
    width: u32,
    height: u32,
    fps: u32,
    format: VideoExportFormat,
    quality: VideoExportQuality,
    raw_video_path: &Path,
    raw_audio_path: &Path,
    final_path: &Path,
    record_audio: bool,
    frame_rx: mpsc::Receiver<Vec<u8>>,
    audio_worker: Option<JoinHandle<usize>>,
) -> Result<PathBuf, String> {
    let mut child = spawn_ffmpeg_video_encoder(ffmpeg, width, height, fps, format, quality, raw_video_path)?;
    let expected_len = (width as usize) * (height as usize) * 4;
    let mut frames_written = 0u64;

    if let Some(mut stdin) = child.stdin.take() {
        while let Ok(frame) = frame_rx.recv() {
            if frame.len() != expected_len {
                continue;
            }
            if stdin.write_all(&frame).is_err() {
                break;
            }
            frames_written += 1;
        }
        let _ = stdin.flush();
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("ffmpeg wait failed: {e}"))?;

    let audio_samples = audio_worker.and_then(|h| h.join().ok()).unwrap_or(0);

    if !output.status.success() {
        let _ = fs::remove_file(raw_video_path);
        let _ = fs::remove_file(raw_audio_path);
        let err = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(if err.is_empty() {
            format!("ffmpeg exited with status {}", output.status)
        } else {
            err
        });
    }

    if frames_written == 0 {
        let _ = fs::remove_file(raw_video_path);
        let _ = fs::remove_file(raw_audio_path);
        return Err("No frames were captured during recording".to_owned());
    }

    if record_audio {
        if audio_samples > 2_000 && raw_audio_path.is_file() {
            let mux_res = mux_video_and_audio(ffmpeg, raw_video_path, raw_audio_path, final_path, format);
            let _ = fs::remove_file(raw_audio_path);
            match mux_res {
                Ok(()) => {
                    let _ = fs::remove_file(raw_video_path);
                    return Ok(final_path.to_path_buf());
                }
                Err(_) => {
                    // Fallback: keep the valid video-only recording so user never loses their capture!
                    let _ = fs::rename(raw_video_path, final_path);
                    return Ok(final_path.to_path_buf());
                }
            }
        } else {
            let _ = fs::remove_file(raw_audio_path);
            let _ = fs::rename(raw_video_path, final_path);
        }
    }

    Ok(final_path.to_path_buf())
}

fn mux_video_and_audio(
    ffmpeg: &Path,
    video_in: &Path,
    audio_in: &Path,
    final_out: &Path,
    format: VideoExportFormat,
) -> Result<(), String> {
    let mut cmd = Command::new(ffmpeg);
    cmd.args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(video_in)
        .arg("-i")
        .arg(audio_in)
        .args(["-c:v", "copy"]);

    match format {
        VideoExportFormat::WebmVp9 => {
            cmd.args(["-c:a", "libopus", "-b:a", "192k"]);
        }
        VideoExportFormat::Mp4H264 | VideoExportFormat::MovH264 => {
            cmd.args(["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"]);
        }
    }
    cmd.args(["-shortest"])
        .arg(final_out)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let out = cmd.output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_owned())
    }
}

/// Writes live mono `f32` DSP audio chunks into a clean 16-bit PCM WAV file and patches header sizes on exit.
fn run_wav_writer_worker(
    path: PathBuf,
    rx: mpsc::Receiver<Vec<f32>>,
    stop_flag: Arc<AtomicBool>,
) -> usize {
    let Ok(file) = File::create(&path) else {
        return 0;
    };
    let mut w = BufWriter::with_capacity(64 * 1024, file);
    // Placeholder 44-byte WAV header
    if w.write_all(&[0u8; 44]).is_err() {
        return 0;
    }

    let mut total_samples: usize = 0;
    let mut pcm_buf: Vec<u8> = Vec::with_capacity(4096);
    loop {
        match rx.recv_timeout(Duration::from_millis(60)) {
            Ok(chunk) => {
                pcm_buf.clear();
                pcm_buf.reserve(chunk.len() * 2);
                for s in chunk {
                    let v = (s.clamp(-1.0, 1.0) * 32767.0).round() as i16;
                    pcm_buf.extend_from_slice(&v.to_le_bytes());
                }
                if w.write_all(&pcm_buf).is_ok() {
                    total_samples += pcm_buf.len() / 2;
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if stop_flag.load(Ordering::Acquire) {
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }

    let _ = w.flush();
    let sample_rate = AUDIO_REC_SAMPLE_RATE.load(Ordering::Relaxed).clamp(8_000, 192_000);
    let data_bytes = (total_samples.saturating_mul(2)) as u32;
    let riff_size = 36u32.saturating_add(data_bytes);
    let byte_rate = sample_rate.saturating_mul(2);

    if let Ok(mut f) = w.into_inner() {
        if f.seek(SeekFrom::Start(0)).is_ok() {
            let mut hdr = [0u8; 44];
            hdr[0..4].copy_from_slice(b"RIFF");
            hdr[4..8].copy_from_slice(&riff_size.to_le_bytes());
            hdr[8..12].copy_from_slice(b"WAVE");
            hdr[12..16].copy_from_slice(b"fmt ");
            hdr[16..20].copy_from_slice(&16u32.to_le_bytes());
            hdr[20..22].copy_from_slice(&1u16.to_le_bytes()); // PCM
            hdr[22..24].copy_from_slice(&1u16.to_le_bytes()); // mono
            hdr[24..28].copy_from_slice(&sample_rate.to_le_bytes());
            hdr[28..32].copy_from_slice(&byte_rate.to_le_bytes());
            hdr[32..34].copy_from_slice(&2u16.to_le_bytes()); // block align
            hdr[34..36].copy_from_slice(&16u16.to_le_bytes()); // bits per sample
            hdr[36..40].copy_from_slice(b"data");
            hdr[40..44].copy_from_slice(&data_bytes.to_le_bytes());
            let _ = f.write_all(&hdr);
            let _ = f.flush();
        }
    }

    total_samples
}

#[cfg(target_os = "windows")]
fn normalize_windows_explorer_path(path: &Path) -> String {
    let abs = fs::canonicalize(path).unwrap_or_else(|_| {
        if path.is_absolute() {
            path.to_path_buf()
        } else {
            std::env::current_dir()
                .map(|cwd| cwd.join(path))
                .unwrap_or_else(|_| path.to_path_buf())
        }
    });
    let s = abs.to_string_lossy().replace('/', "\\");
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_owned()
}

/// OS-native FFmpeg installation hint (never shows Windows `D:\` paths on macOS or Linux!).
pub const fn ffmpeg_missing_hint(is_en: bool) -> &'static str {
    #[cfg(target_os = "macos")]
    {
        if is_en {
            "ffmpeg not found — install quickly via Homebrew: brew install ffmpeg"
        } else {
            "Chưa tìm thấy ffmpeg — cài nhanh bằng Homebrew: brew install ffmpeg"
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if is_en {
            "ffmpeg not found — install via: sudo apt install ffmpeg (or dnf/pacman)"
        } else {
            "Chưa tìm thấy ffmpeg — cài nhanh bằng: sudo apt install ffmpeg (hoặc dnf/pacman)"
        }
    }
    #[cfg(target_os = "windows")]
    {
        if is_en {
            "ffmpeg.exe not found (install ffmpeg or place next to executable)"
        } else {
            "Chưa tìm thấy ffmpeg.exe (đặt vào D:\\AI-Rust-Hub\\tools\\ffmpeg\\bin hoặc cạnh file .exe)"
        }
    }
}

/// Reveals the exported video file (or opens the export directory) in the OS file manager.
/// Uses Windows `raw_arg("/select,\"<abs_path>\"")` with `\\?\` stripped so paths with spaces
/// ALWAYS open the exact target folder; uses `open -R` on macOS and D-Bus `FileManager1.ShowItems`
/// (with `xdg-open` fallback) on Linux!
pub fn reveal_in_file_manager(path: &Path) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if path.is_file() {
            let clean = normalize_windows_explorer_path(path);
            let _ = Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{clean}\""))
                .spawn();
        } else if path.is_dir() {
            let clean = normalize_windows_explorer_path(path);
            let _ = Command::new("explorer.exe").arg(clean).spawn();
        } else if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
            let clean = normalize_windows_explorer_path(dir);
            let _ = Command::new("explorer.exe").arg(clean).spawn();
        }
    }
    #[cfg(target_os = "macos")]
    {
        if path.is_file() {
            let _ = Command::new("open").args(["-R"]).arg(path).spawn();
        } else if path.is_dir() {
            let _ = Command::new("open").arg(path).spawn();
        } else if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
            let _ = Command::new("open").arg(dir).spawn();
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if path.is_file() {
            let abs = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
            let uri = format!("file://{}", abs.display());
            let dbus_ok = Command::new("dbus-send")
                .args([
                    "--session",
                    "--dest=org.freedesktop.FileManager1",
                    "--type=method_call",
                    "/org/freedesktop/FileManager1",
                    "org.freedesktop.FileManager1.ShowItems",
                    &format!("array:string:{uri}"),
                    "string:",
                ])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|s| s.success());
            if !dbus_ok {
                if let Some(dir) = abs.parent() {
                    let _ = Command::new("xdg-open").arg(dir).spawn();
                }
            }
        } else {
            let target = if path.is_dir() {
                Some(path)
            } else {
                path.parent()
            };
            if let Some(dir) = target {
                let _ = fs::create_dir_all(dir);
                let _ = Command::new("xdg-open").arg(dir).spawn();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolution_always_produces_even_yuv420p_dimensions() {
        assert_eq!(VideoExportResolution::Hd720.resolve_dimensions([1366, 768]), (1280, 720));
        assert_eq!(VideoExportResolution::FullHd1080.resolve_dimensions([800, 600]), (1920, 1080));
        assert_eq!(VideoExportResolution::Qhd2k.resolve_dimensions([800, 600]), (2560, 1440));
        assert_eq!(VideoExportResolution::Uhd4k.resolve_dimensions([800, 600]), (3840, 2160));
        let (w, h) = VideoExportResolution::MatchStage.resolve_dimensions([1365, 767]);
        assert_eq!(w % 2, 0);
        assert_eq!(h % 2, 0);
        assert_eq!((w, h), (1364, 766));
    }

    #[test]
    fn wav_writer_writes_valid_riff_header() {
        let tmp = std::env::temp_dir().join("kagura_test_export_audio.wav");
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(4);
        let stop = Arc::new(AtomicBool::new(false));
        tx.send(vec![0.0, 0.5, -0.5, 0.25]).unwrap();
        drop(tx);
        let written = run_wav_writer_worker(tmp.clone(), rx, stop);
        assert_eq!(written, 4);
        let bytes = fs::read(&tmp).unwrap();
        assert_eq!(&bytes[0..4], b"RIFF");
        assert_eq!(&bytes[8..12], b"WAVE");
        assert_eq!(bytes.len(), 44 + 8);
        let _ = fs::remove_file(&tmp);
    }
}
