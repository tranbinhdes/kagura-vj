//! Native Real-Time Audio Capture, Procedural Demo Synth & 2048-Point Musical DSP Engine.
//!
//! Supports zero-popup Windows WASAPI system loopback (`AudioMode::Loopback`),
//! external microphone / line-in (`AudioMode::External`), and a pure-Rust 128 BPM
//! 16-bar procedural electronic/anime synthesizer (`AudioMode::Demo`), emitting
//! `DspFrame` telemetry over `"kagura://dsp-frame"` at ~60Hz.

use std::collections::VecDeque;
use std::f32::consts::{PI, TAU};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::mpsc;
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, Host, SampleFormat, Stream, StreamConfig, SupportedStreamConfig};
use parking_lot::Mutex;
use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};
use serde::{Deserialize, Serialize};
pub type SharedDspSink = Arc<parking_lot::Mutex<DspFrame>>;
use thiserror::Error;

/// FFT window length matching the WebAudio reference engine (`AnalyserNode.fftSize = 2048`).
pub const FFT_SIZE: usize = 2048;

/// Default sample rate used by procedural Demo synthesis and fallback status.
pub const DEMO_SAMPLE_RATE: u32 = 48_000;

/// Low-jitter worker poll interval for live WASAPI / CPAL capture (`8ms`).
const DSP_TICK_INTERVAL: Duration = Duration::from_millis(8);

/// Fallback worker tick interval when running headless procedural Demo synthesis (`16ms`).
const DEMO_FALLBACK_TICK_INTERVAL: Duration = Duration::from_millis(16);

/// Minimum interval between emitted `DspFrame` updates (~66 Hz direct shared-memory sink, zero IPC serialization).
const MIN_EMIT_INTERVAL: Duration = Duration::from_millis(15);

/// Throttled emission interval (~60 Hz / `15ms`) during WASAPI silence decay.
const SILENCE_EMIT_INTERVAL: Duration = Duration::from_millis(15);

/// Maximum silence gap before WASAPI loopback callback pause triggers smooth zero-fill decay.
const WASAPI_SILENCE_TIMEOUT: Duration = Duration::from_millis(60);

/// Capacity of the lock-protected capture FIFO between `cpal` callbacks and the DSP worker.
const CAPTURE_RING_CAPACITY: usize = 8192;

/// Step duration (`5.0 ms` / `200 Hz`) of the onset-strength autocorrelation ring buffer.
const OSS_RING_STEP_SECS: f64 = 0.005;

/// Capacity of the `200 Hz` onset-strength ring buffer (`1,600` bins = `8.0 seconds`).
const OSS_RING_CAPACITY: usize = 1600;

/// Interval (seconds) between comb-filter tempo autocorrelation & beat-grid phase alignments.
const BPM_EST_INTERVAL_SECS: f64 = 0.5;

/// Canonical 7-band frequency boundaries in Hz:
/// `sub`, `kick`, `bass`, `lowMid`, `mid`, `presence`, `air`.
const BAND_RANGES: [(f32, f32); 7] = [
    (20.0, 60.0),
    (60.0, 125.0),
    (125.0, 215.0),
    (215.0, 1000.0),
    (1000.0, 4000.0),
    (4000.0, 8000.0),
    (8000.0, 16000.0),
];

/// Normalized log-frequency brightness weights for the 7 canonical bands (`0.0..1.0`).
const BAND_CENTROID_WEIGHTS: [f32; 7] = [0.04, 0.14, 0.28, 0.44, 0.64, 0.82, 0.97];

/// Minimum elapsed time (seconds) between decimated ~10 Hz AI mood/arc evaluations.
const AI_EVAL_INTERVAL_SECS: f64 = 0.095;

/// Ordered mood variants matching classifier score indices `0..6`.
const MOOD_IDS: [MoodId; 6] = [
    MoodId::Zen,
    MoodId::Cyberpunk,
    MoodId::Action,
    MoodId::Euphoric,
    MoodId::Dark,
    MoodId::Retro,
];

/// Internal domain error type converted to `String` at Tauri command boundaries.
#[derive(Debug, Error)]
pub enum AudioDspError {
    #[error("Failed to enumerate audio devices: {0}")]
    DeviceEnumeration(String),
    #[error("No suitable {0} audio device found on this system")]
    NoDeviceAvailable(&'static str),
    #[error("Failed to query default stream config: {0}")]
    StreamConfig(String),
    #[error("Unsupported sample format: {0:?}")]
    UnsupportedSampleFormat(SampleFormat),
    #[error("Failed to build audio stream: {0}")]
    BuildStream(String),
    #[error("Failed to start audio stream playback/capture: {0}")]
    PlayStream(String),
    #[error("Failed to spawn kagura-dsp worker thread: {0}")]
    ThreadSpawn(String),
    #[error("Audio engine startup handshake failed: {0}")]
    Handshake(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioMode {
    Demo,
    Loopback,
    External,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MoodId {
    Zen,
    Cyberpunk,
    Action,
    Euphoric,
    Dark,
    Retro,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EmotionalArc {
    #[default]
    IntroCalm,
    WarmRise,
    Tension,
    EuphoricRelease,
    Afterglow,
    HeavyTurn,
    Cooldown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SongSection {
    #[default]
    Intro,
    Verse,
    Breakdown,
    Buildup,
    Drop,
    Chorus,
    Outro,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiGenreProfile {
    #[default]
    Melodic, // Porter Robinson / Anime OP default
    EdmHard,
    Ambient,
}

impl AiGenreProfile {
    #[inline]
    pub const fn to_u8(self) -> u8 {
        match self {
            Self::Melodic => 0,
            Self::EdmHard => 1,
            Self::Ambient => 2,
        }
    }

    #[inline]
    pub const fn from_u8(value: u8) -> Self {
        match value {
            1 => Self::EdmHard,
            2 => Self::Ambient,
            _ => Self::Melodic,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DspFrame {
    pub time: f64,
    pub bpm: f64,
    pub beat_phase: f64,
    pub bar_phase: f64,
    pub beat_count: u64,
    pub sub: f32,
    pub kick: f32,
    pub bass: f32,
    pub low_mid: f32,
    pub mid: f32,
    pub presence: f32,
    pub air: f32,
    pub energy: f32,
    pub beat_pulse: f32,
    pub buildup: f32,
    pub drop_impulse: f32,
    pub suggested_mood: MoodId,
    pub confidence: f32,
    #[serde(default)]
    pub spectral_centroid: f32,
    #[serde(default)]
    pub emotional_arc: EmotionalArc,
    #[serde(default)]
    pub song_section: SongSection,
    #[serde(default)]
    pub spectrum64: Vec<f32>,
    #[serde(default)]
    pub peak_hold64: Vec<f32>,
    #[serde(default)]
    pub speed_drive: f32,
}

impl Default for DspFrame {
    fn default() -> Self {
        Self {
            time: 0.0,
            bpm: 128.0,
            beat_phase: 0.0,
            bar_phase: 0.0,
            beat_count: 0,
            sub: 0.0,
            kick: 0.0,
            bass: 0.0,
            low_mid: 0.0,
            mid: 0.0,
            presence: 0.0,
            air: 0.0,
            energy: 0.0,
            beat_pulse: 0.0,
            buildup: 0.0,
            drop_impulse: 0.0,
            suggested_mood: MoodId::Cyberpunk,
            confidence: 0.0,
            spectral_centroid: 0.0,
            emotional_arc: EmotionalArc::default(),
            song_section: SongSection::default(),
            spectrum64: vec![0.0; 64],
            peak_hold64: vec![0.0; 64],
            speed_drive: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    pub id: String,
    pub label: String,
    pub kind: String, // "loopback" | "input"
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioEngineStatus {
    pub running: bool,
    pub mode: Option<AudioMode>,
    pub device_id: Option<String>,
    pub sample_rate: u32,
    pub backend: String,
}

// ============================================================================
// Math Helpers
// ============================================================================

#[inline]
fn clamp01(x: f32) -> f32 {
    if x.is_finite() {
        x.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

#[inline]
fn clamp01_f64(x: f64) -> f64 {
    if x.is_finite() {
        x.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

#[inline]
fn ema(prev: f32, x: f32, dt: f32, tau: f32) -> f32 {
    let alpha = 1.0 - (-dt / tau.max(1e-6)).exp();
    prev + (x - prev) * alpha
}

// ============================================================================
// Real-Time Capture Ring Buffer (Zero Heap Allocations in Audio Callback)
// ============================================================================

struct CaptureRing {
    buf: Box<[f32; CAPTURE_RING_CAPACITY]>,
    write_pos: usize,
    unread: usize,
    last_callback: Option<Instant>,
}

impl CaptureRing {
    fn new() -> Self {
        Self {
            buf: Box::new([0.0; CAPTURE_RING_CAPACITY]),
            write_pos: 0,
            unread: 0,
            last_callback: None,
        }
    }

    #[inline]
    fn push_mono(&mut self, sample: f32) {
        self.buf[self.write_pos] = if sample.is_finite() { sample } else { 0.0 };
        self.write_pos = (self.write_pos + 1) % CAPTURE_RING_CAPACITY;
        if self.unread < CAPTURE_RING_CAPACITY {
            self.unread += 1;
        }
    }

    #[inline]
    fn mark_callback(&mut self) {
        self.last_callback = Some(Instant::now());
    }

    /// Drains unread mono samples in chronological order into `out`.
    fn drain_into(&mut self, out: &mut Vec<f32>) -> Option<Instant> {
        out.clear();
        if self.unread > 0 {
            let start =
                (self.write_pos + CAPTURE_RING_CAPACITY - self.unread) % CAPTURE_RING_CAPACITY;
            out.reserve(self.unread);
            for i in 0..self.unread {
                let idx = (start + i) % CAPTURE_RING_CAPACITY;
                out.push(self.buf[idx]);
            }
            self.unread = 0;
        }
        self.last_callback
    }
}

// ============================================================================
// 2048-Point Musical DSP Processor (`rustfft` + AGC + Tempo PLL + Mood AI)
// ============================================================================

#[derive(Debug, Clone, Copy, Default)]
struct MoodFeatures {
    energy: f32,
    sub_rel: f32,
    kick_rel: f32,
    bass_rel: f32,
    low_mid_rel: f32,
    mid_rel: f32,
    pres_rel: f32,
    air_rel: f32,
    dens: f32,
    centroid: f32,
    punch: f32,
    hi_trans: f32,
}

#[derive(Debug, Clone, Copy)]
struct SvfCoeffs {
    a1: f32,
    a2: f32,
    a3: f32,
    k: f32,
}

impl SvfCoeffs {
    #[inline]
    fn new(cutoff_hz: f32, q: f32, sr: f32) -> Self {
        let fc = cutoff_hz.clamp(20.0, sr * 0.44);
        let g = (PI * fc / sr).tan();
        let k = 1.0 / q.max(0.5);
        let a1 = 1.0 / (1.0 + g * (g + k));
        let a2 = g * a1;
        let a3 = g * a2;
        Self { a1, a2, a3, k }
    }
}

#[inline]
fn sample_env_alpha(tau_ms: f32, sr: f32) -> f32 {
    1.0 - (-1.0 / (sr * tau_ms * 0.001).max(1.0)).exp()
}

/// Sample-accurate (`0.0 ms` window delay) Kick-Only Cytomic SVF transient detector
/// with auxiliary high-band (`2.8 kHz`) transient extraction for buildup/mood analysis.
///
/// Isolates pure low-end kick drum thumps (`45–115 Hz`, centered at `78 Hz`) from sustained
/// 808 sub-bass lines AND rejects snares, claps, vocals, and synth leads via a cascaded
/// 4th-order `140 Hz` low-pass guard + quadrature analytic differential envelope follower.
#[derive(Debug, Clone)]
struct DrumTransientDetector {
    pre_lp_lo: SvfFilter,
    pre_lp_lo2: SvfFilter,
    pre_lp_lo_c: SvfCoeffs,
    bp_lo: SvfFilter,
    bp_lo_c: SvfCoeffs,
    kick_fast_env: f32,
    kick_slow_env: f32,
    kick_fast_att: f32,
    kick_fast_rel: f32,
    kick_slow_att: f32,
    kick_slow_rel: f32,

    pre_hp_hi: SvfFilter,
    pre_hp_hi_c: SvfCoeffs,
    bp_hi: SvfFilter,
    bp_hi_c: SvfCoeffs,
    hi_fast_env: f32,
    hi_slow_env: f32,
    hi_fast_att: f32,
    hi_fast_rel: f32,
    hi_slow_att: f32,
    hi_slow_rel: f32,
}

impl DrumTransientDetector {
    fn new(sample_rate: u32) -> Self {
        let sr = sample_rate.max(8_000) as f32;
        Self {
            pre_lp_lo: SvfFilter::default(),
            pre_lp_lo2: SvfFilter::default(),
            pre_lp_lo_c: SvfCoeffs::new(145.0, 0.707, sr),
            bp_lo: SvfFilter::default(),
            bp_lo_c: SvfCoeffs::new(86.0, 1.15, sr),
            kick_fast_env: 0.0,
            kick_slow_env: 0.0,
            kick_fast_att: sample_env_alpha(1.0, sr),
            kick_fast_rel: sample_env_alpha(20.0, sr),
            kick_slow_att: sample_env_alpha(38.0, sr),
            kick_slow_rel: sample_env_alpha(88.0, sr),

            pre_hp_hi: SvfFilter::default(),
            pre_hp_hi_c: SvfCoeffs::new(1600.0, 0.707, sr),
            bp_hi: SvfFilter::default(),
            bp_hi_c: SvfCoeffs::new(2800.0, 0.90, sr),
            hi_fast_env: 0.0,
            hi_slow_env: 0.0,
            hi_fast_att: sample_env_alpha(0.8, sr),
            hi_fast_rel: sample_env_alpha(18.0, sr),
            hi_slow_att: sample_env_alpha(28.0, sr),
            hi_slow_rel: sample_env_alpha(130.0, sr),
        }
    }

    #[inline]
    fn process_sample(&mut self, sample: f32) -> (f32, f32, f32) {
        // 1. Pure Kick Thump SVF Band-Pass (fc = 78.0 Hz, Q = 1.20) with steep 140 Hz LP guard
        let (lo_stage1, _, _) = self.pre_lp_lo.step_all(sample, self.pre_lp_lo_c);
        let (lo_guarded, _, _) = self.pre_lp_lo2.step_all(lo_stage1, self.pre_lp_lo_c);
        let (lp_lo, bp_lo, hp_lo) = self.bp_lo.step_all(lo_guarded, self.bp_lo_c);
        // Quadrature Hilbert-like analytic amplitude eliminates 2f carrier ripple on sustained 808s.
        let x_lo = (bp_lo * bp_lo + (-lp_lo * hp_lo).max(0.0)).sqrt();

        let k_fast_a = if x_lo > self.kick_fast_env {
            self.kick_fast_att
        } else {
            self.kick_fast_rel
        };
        self.kick_fast_env += (x_lo - self.kick_fast_env) * k_fast_a;

        let slow_in_lo = x_lo;
        let k_slow_a = if slow_in_lo > self.kick_slow_env {
            self.kick_slow_att
        } else {
            self.kick_slow_rel
        };
        self.kick_slow_env += (slow_in_lo - self.kick_slow_env) * k_slow_a;
        let kick_transient = (self.kick_fast_env - self.kick_slow_env * 1.08).max(0.0);

        // 2. Auxiliary High-Band (fc = 2800.0 Hz, Q = 0.90) ONLY for buildup/mood density features
        let (_, _, hi_guarded) = self.pre_hp_hi.step_all(sample, self.pre_hp_hi_c);
        let (lp_hi, bp_hi, hp_hi) = self.bp_hi.step_all(hi_guarded, self.bp_hi_c);
        let x_hi = (bp_hi * bp_hi + (-lp_hi * hp_hi).max(0.0)).sqrt();

        let s_fast_a = if x_hi > self.hi_fast_env {
            self.hi_fast_att
        } else {
            self.hi_fast_rel
        };
        self.hi_fast_env += (x_hi - self.hi_fast_env) * s_fast_a;

        let slow_in_hi = x_hi.max(self.hi_fast_env);
        let s_slow_a = if slow_in_hi > self.hi_slow_env {
            self.hi_slow_att
        } else {
            self.hi_slow_rel
        };
        self.hi_slow_env += (slow_in_hi - self.hi_slow_env) * s_slow_a;
        let hi_transient = (self.hi_fast_env - self.hi_slow_env * 1.12).max(0.0);

        (kick_transient, hi_transient, lo_guarded * lo_guarded)
    }
}

/// Hardware-independent musical DSP analyzer.
///
/// Accepts mono `f32` PCM samples and produces `DspFrame` snapshots at arbitrary `dt`,
/// allowing deterministic unit testing without requiring audio devices or a Tauri runtime.
pub struct DspProcessor {
    sample_rate: u32,
    mode: AudioMode,
    genre_profile: AiGenreProfile,

    // Windowed 2048-point FFT state
    hann: Vec<f32>,
    ring: Vec<f32>,
    ring_pos: usize,
    fft: Arc<dyn Fft<f32>>,
    fft_buf: Vec<Complex<f32>>,
    fft_scratch: Vec<Complex<f32>>,
    fft_db: Vec<f32>,
    fft_primed: bool,

    // 7-band adaptive contrast (peak/trough AGC) + 64-band AE spectrum & peak hold
    band_bins: [(usize, usize); 7],
    peak: [f32; 7],
    trough: [f32; 7],
    out: [f32; 7],
    spec64_centers: [f32; 64],
    spec64_tilts: [f32; 64],
    spec64_ranges: [(f32, f32); 64],
    spectrum64: [f32; 64],
    peak_hold64: [f32; 64],
    peak_hold_timer: [f32; 64],
    spec_headroom_db: f32,

    // Time-domain kick-only transient shaper & comb-filter beat tracker
    transient: DrumTransientDetector,
    chunk_kick_trans_peak: f32,
    chunk_hi_trans_peak: f32,
    chunk_sq_sum: f32,
    chunk_lo_sq_sum: f32,
    chunk_sample_count: usize,
    trans_peak_lo: f32,
    trans_peak_hi: f32,
    kick_punch_env: f32,
    prev_oss: f32,
    prev2_oss: f32,
    prev_hi_oss: f32,
    oss_ema: f32,
    last_onset: f64,
    last_onset_strength: f32,
    oss_ring: Vec<f32>,
    oss_chron_scratch: Vec<f32>,
    oss_write_pos: usize,
    oss_filled: usize,
    oss_non_silent_bins: usize,
    oss_bin_carry: f64,
    oss_latest_time: f64,
    bpm: f64,
    tempo_confidence: f32,
    last_bpm_est: f64,
    pending_bpm: f64,
    pending_count: u32,
    manual_until: f64,
    taps: VecDeque<f64>,
    beat_time: f64,
    beat_time_initialized: bool,
    beat_count: u64,
    beat_pulse: f32,
    sk_hold_rem: f32,
    sk_peak: f32,
    phase_snap_strikes: u32,
    onset_density: f32,

    // Musical structure (energy, recent PCM RMS, spectral centroid, buildup, drop & SongSection)
    energy: f32,
    recent_rms: f32,
    recent_lo_rms: f32,
    spectral_centroid: f32,
    hi_fast: f32,
    hi_base: f32,
    lo_fast: f32,
    lo_base: f32,
    lo_hist: VecDeque<(f64, f32)>,
    buildup: f32,
    buildup_peak: f32,
    drop_impulse: f32,
    last_drop: f64,
    since_drop: f64,
    kick_rate: f32,
    energy_short: f32,
    energy_long: f32,
    mid_pres_short: f32,
    peak_song_energy: f32,
    has_had_groove: bool,
    has_had_climax: bool,
    song_section: SongSection,
    section_cand: Option<SongSection>,
    section_cand_since: f64,

    // 10 Hz decimated 6-Mood softmax + hysteresis + 7-state EmotionalArc AI
    last_ai_eval: Option<f64>,
    ai_eval_count: u64,
    emotional_arc: EmotionalArc,
    feat: MoodFeatures,
    probs: [f32; 6],
    mood: MoodId,
    challenger: Option<MoodId>,
    challenger_since: f64,
    confidence: f32,
    was_active: bool,
    pending_active_transition: bool,
    active_since: f64,
    silence_secs: f32,
}

impl DspProcessor {
    /// Creates a new `DspProcessor` configured for `sample_rate` Hz and `mode`.
    pub fn new(sample_rate: u32, mode: AudioMode) -> Self {
        let sr = sample_rate.max(8_000);
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let scratch_len = fft.get_inplace_scratch_len();

        let denom = (FFT_SIZE - 1) as f32;
        let hann: Vec<f32> = (0..FFT_SIZE)
            .map(|i| 0.5 * (1.0 - (TAU * i as f32 / denom).cos()))
            .collect();

        let max_bin = FFT_SIZE / 2 - 1;
        let sr_f = sr as f32;
        let band_bins = BAND_RANGES.map(|(lo, hi)| {
            let a = ((lo * FFT_SIZE as f32) / sr_f).floor() as usize;
            let a = a.max(1).min(max_bin);
            let b = ((hi * FFT_SIZE as f32) / sr_f).ceil() as usize;
            let b = b.max(a).min(max_bin);
            (a, b)
        });

        let mut spec64_centers = [0.0_f32; 64];
        let mut spec64_tilts = [0.0_f32; 64];
        let mut spec64_ranges = [(20.0_f32, 20.0_f32); 64];
        for i in 0..64 {
            let f = 20.0_f32 * 800.0_f32.powf((i as f32) / 63.0);
            let lo = if i == 0 {
                20.0_f32
            } else {
                20.0_f32 * 800.0_f32.powf(((i as f32) - 0.5) / 63.0)
            };
            let hi = if i == 63 {
                16_000.0_f32
            } else {
                20.0_f32 * 800.0_f32.powf(((i as f32) + 0.5) / 63.0)
            };
            spec64_centers[i] = f;
            spec64_tilts[i] = ((f / 95.0_f32).powf(0.36)).clamp(0.68, 4.80);
            spec64_ranges[i] = (lo, hi);
        }

        let initial_bpm = if mode == AudioMode::Demo {
            128.0
        } else {
            124.0
        };

        Self {
            sample_rate: sr,
            mode,
            genre_profile: AiGenreProfile::default(),
            hann,
            ring: vec![0.0; FFT_SIZE],
            ring_pos: 0,
            fft,
            fft_buf: vec![Complex::new(0.0, 0.0); FFT_SIZE],
            fft_scratch: vec![Complex::new(0.0, 0.0); scratch_len],
            fft_db: vec![-120.0; FFT_SIZE / 2],
            fft_primed: false,
            band_bins,
            peak: [0.4; 7],
            trough: [0.08; 7],
            out: [0.0; 7],
            spec64_centers,
            spec64_tilts,
            spec64_ranges,
            spectrum64: [0.0; 64],
            peak_hold64: [0.0; 64],
            peak_hold_timer: [0.0; 64],
            spec_headroom_db: -8.0,
            transient: DrumTransientDetector::new(sr),
            chunk_kick_trans_peak: 0.0,
            chunk_hi_trans_peak: 0.0,
            chunk_sq_sum: 0.0,
            chunk_lo_sq_sum: 0.0,
            chunk_sample_count: 0,
            trans_peak_lo: 0.06,
            trans_peak_hi: 0.016,
            kick_punch_env: 0.0,
            prev_oss: 0.0,
            prev2_oss: 0.0,
            prev_hi_oss: 0.0,
            oss_ema: 0.02,
            last_onset: -10.0,
            last_onset_strength: 0.0,
            oss_ring: vec![0.0; OSS_RING_CAPACITY],
            oss_chron_scratch: Vec::with_capacity(1200),
            oss_write_pos: 0,
            oss_filled: 0,
            oss_non_silent_bins: 0,
            oss_bin_carry: 0.0,
            oss_latest_time: 0.0,
            bpm: initial_bpm,
            tempo_confidence: 0.0,
            last_bpm_est: 0.0,
            pending_bpm: 0.0,
            pending_count: 0,
            manual_until: 0.0,
            taps: VecDeque::with_capacity(8),
            beat_time: 0.0,
            beat_time_initialized: false,
            beat_count: 0,
            beat_pulse: 0.0,
            sk_hold_rem: 0.0,
            sk_peak: 0.0,
            phase_snap_strikes: 0,
            onset_density: 0.0,
            energy: 0.0,
            recent_rms: 0.0,
            recent_lo_rms: 0.0,
            spectral_centroid: 0.0,
            hi_fast: 0.0,
            hi_base: 0.0,
            lo_fast: 0.0,
            lo_base: 0.0,
            lo_hist: VecDeque::with_capacity(128),
            buildup: 0.0,
            buildup_peak: 0.0,
            drop_impulse: 0.0,
            last_drop: -100.0,
            since_drop: 100.0,
            kick_rate: 0.0,
            energy_short: 0.0,
            energy_long: 0.0,
            mid_pres_short: 0.0,
            peak_song_energy: 0.36,
            has_had_groove: false,
            has_had_climax: false,
            song_section: SongSection::Intro,
            section_cand: None,
            section_cand_since: 0.0,
            last_ai_eval: None,
            ai_eval_count: 0,
            emotional_arc: EmotionalArc::IntroCalm,
            feat: MoodFeatures {
                centroid: 0.42,
                ..MoodFeatures::default()
            },
            probs: [1.0 / 6.0; 6],
            mood: MoodId::Zen,
            challenger: None,
            challenger_since: 0.0,
            confidence: 0.0,
            was_active: false,
            pending_active_transition: false,
            active_since: 0.0,
            silence_secs: 0.0,
        }
    }

    /// Updates the active genre bias profile for drop sensitivity and 6-Mood classification.
    pub fn set_genre_profile(&mut self, profile: AiGenreProfile) {
        self.genre_profile = profile;
    }

    /// Returns the active genre bias profile.
    #[cfg(test)]
    pub fn genre_profile(&self) -> AiGenreProfile {
        self.genre_profile
    }

    /// Returns the total number of decimated AI mood/arc evaluations executed so far.
    #[cfg(test)]
    pub fn ai_eval_count(&self) -> u64 {
        self.ai_eval_count
    }

    /// Pushes mono `f32` PCM samples into the 2048-sample sliding window and sample-accurate
    /// Kick-Only transient detector (`0.0 ms` window latency).
    pub fn push_samples(&mut self, samples: &[f32]) {
        crate::video_exporter::tap_audio_samples_for_export(samples, self.sample_rate);
        let max_tail = FFT_SIZE * 4;
        let trans_slice = if samples.len() > max_tail {
            &samples[samples.len() - max_tail..]
        } else {
            samples
        };
        let ring_skip = trans_slice.len().saturating_sub(FFT_SIZE);

        let mut sq_sum = 0.0_f32;
        let mut lo_sq_sum = 0.0_f32;
        let mut kick_peak = self.chunk_kick_trans_peak;
        let mut hi_peak = self.chunk_hi_trans_peak;

        for (idx, &s) in trans_slice.iter().enumerate() {
            let clean = if s.is_finite() { s } else { 0.0 };
            let (kt, ht, lo_sq) = self.transient.process_sample(clean);
            if kt > kick_peak {
                kick_peak = kt;
            }
            if ht > hi_peak {
                hi_peak = ht;
            }
            if idx >= ring_skip {
                self.ring[self.ring_pos] = clean;
                self.ring_pos = (self.ring_pos + 1) % FFT_SIZE;
            }
            sq_sum += clean * clean;
            lo_sq_sum += lo_sq;
        }

        if !trans_slice.is_empty() {
            self.chunk_kick_trans_peak = kick_peak;
            self.chunk_hi_trans_peak = hi_peak;
            self.chunk_sq_sum += sq_sum;
            self.chunk_lo_sq_sum += lo_sq_sum;
            self.chunk_sample_count += trans_slice.len();
            let inv_n = 1.0 / (self.chunk_sample_count as f32);
            self.recent_rms = (self.chunk_sq_sum * inv_n).sqrt();
            self.recent_lo_rms = (self.chunk_lo_sq_sum * inv_n).sqrt();
        }
    }

    /// Pushes `count` silent (`0.0`) samples into the 2048-sample sliding window and decays
    /// time-domain transient filters smoothly.
    pub fn push_zeros(&mut self, count: usize) {
        let n = count.min(FFT_SIZE);
        for _ in 0..n {
            let _ = self.transient.process_sample(0.0);
            self.ring[self.ring_pos] = 0.0;
            self.ring_pos = (self.ring_pos + 1) % FFT_SIZE;
        }
        if n > 0 {
            self.recent_rms = 0.0;
            self.recent_lo_rms = 0.0;
            self.chunk_kick_trans_peak = 0.0;
            self.chunk_hi_trans_peak = 0.0;
            self.chunk_sq_sum = 0.0;
            self.chunk_lo_sq_sum = 0.0;
            self.chunk_sample_count = 0;
        }
    }

    /// Convenience helper for tests and offline simulation: pushes `samples` and runs one DSP tick.
    #[cfg(test)]
    pub fn process_samples(&mut self, samples: &[f32], now: f64, dt: f64) -> DspFrame {
        self.push_samples(samples);
        self.process(now, dt)
    }

    /// Registers a manual tap-tempo timestamp (in seconds) and folds BPM into `[70, 180]`.
    pub fn tap_tempo(&mut self, now: f64) {
        if let Some(&last) = self.taps.back() {
            if now - last > 2.0 {
                self.taps.clear();
            }
        }
        self.taps.push_back(now);
        while self.taps.len() > 8 {
            self.taps.pop_front();
        }
        self.beat_time = now;
        self.beat_time_initialized = true;
        self.phase_snap_strikes = 0;

        if self.taps.len() >= 2 {
            if let (Some(&first), Some(&last)) = (self.taps.front(), self.taps.back()) {
                let intervals = (self.taps.len() - 1) as f64;
                let iv = (last - first) / intervals;
                if iv > 1e-4 {
                    let mut b = 60.0 / iv;
                    while b < 70.0 {
                        b *= 2.0;
                    }
                    while b > 180.0 {
                        b /= 2.0;
                    }
                    self.bpm = b;
                    // Manual tap override locks automatic BPM estimator for 8 bars.
                    self.manual_until = now + (8.0 * 4.0 * 60.0) / b;
                }
            }
        }
    }

    /// Runs the 2048-point windowed FFT and musical feature extraction for timestamp `now` (s).
    pub fn process(&mut self, now: f64, dt: f64) -> DspFrame {
        let dt_clamped = dt.clamp(0.001, 0.1);
        let dt_f32 = dt_clamped as f32;

        if !self.beat_time_initialized {
            self.beat_time = now;
            self.beat_time_initialized = true;
        }

        // 1. Copy ring buffer in chronological order, apply Hann window, and run forward FFT.
        for (i, (slot, &w)) in self.fft_buf.iter_mut().zip(self.hann.iter()).enumerate() {
            let sample = self.ring[(self.ring_pos + i) % FFT_SIZE];
            *slot = Complex::new(sample * w, 0.0);
        }
        self.fft
            .process_with_scratch(&mut self.fft_buf, &mut self.fft_scratch);

        // Convert complex magnitudes to true dBFS (compensating Hann coherent gain 0.5)
        // with crisp 0.08 / 0.92 temporal smoothing so transients never smear across frames.
        let inv_half = 2.0 / ((FFT_SIZE / 2) as f32);
        for (db_slot, c) in self.fft_db.iter_mut().zip(self.fft_buf.iter()) {
            let mag = (c.re * c.re + c.im * c.im).sqrt() * inv_half;
            let db = 20.0 * mag.max(1e-6).log10();
            if self.fft_primed {
                *db_slot = 0.08 * *db_slot + 0.92 * db;
            } else {
                *db_slot = db;
            }
        }
        self.fft_primed = true;

        // 2. 7-Band dBFS [-78.0 .. -2.0 dBFS] + Dynamic Expansion + Musical Peak/Trough AGC
        for (b, &(a, z)) in self.band_bins.iter().enumerate() {
            let exp_pow = if b < 3 { 1.6_f32 } else { 1.25_f32 };
            let mut sum = 0.0_f32;
            let mut max_u = 0.0_f32;
            for &db in &self.fft_db[a..=z] {
                let u = if db.is_finite() {
                    let u_lin = clamp01((db + 78.0) / 76.0);
                    u_lin.powf(exp_pow)
                } else {
                    0.0
                };
                sum += u;
                if u > max_u {
                    max_u = u;
                }
            }
            let count = (z - a + 1) as f32;
            let mean_u = sum / count;
            // Blend mean bin energy with peak bin energy so both broadband mixes and narrowband
            // pure tones / synth leads register accurately even in wide high-frequency bands.
            let v = 0.50 * mean_u + 0.50 * max_u;

            let min_span = if b < 3 { 0.28 } else { 0.10 };
            if v > self.peak[b] {
                self.peak[b] = v;
            } else {
                self.peak[b] = (self.trough[b] + min_span).max(self.peak[b] - 0.24 * dt_f32);
            }

            if v < self.trough[b] {
                self.trough[b] = v;
            } else {
                self.trough[b] = (self.peak[b] - min_span).min(self.trough[b] + 0.07 * dt_f32);
            }

            let span = (self.peak[b] - self.trough[b]).max(1e-5);
            let n = clamp01((v - self.trough[b]) / span);

            // Snappy 3ms attack; punchy 85ms release on sub/kick/bass, 110ms on higher bands.
            let rel = if b < 3 { 0.085 } else { 0.11 };
            let tau = if n > self.out[b] { 0.003 } else { rel };
            self.out[b] = ema(self.out[b], n, dt_f32, tau);
        }

        let [sub, kick_fft, bass, low_mid, mid, presence, air] = self.out;
        let e_inst = 0.20 * sub
            + 0.20 * kick_fft
            + 0.15 * bass
            + 0.10 * low_mid
            + 0.15 * mid
            + 0.10 * presence
            + 0.10 * air;
        self.energy = ema(self.energy, e_inst, dt_f32, 0.1);

        // Perceptual brightness (spectral centroid in 0.0..1.0) across the 7 log-spaced bands.
        let mut weighted_freq = 0.0_f32;
        let mut band_sum = 0.0_f32;
        for (&band_val, &center_w) in self.out.iter().zip(BAND_CENTROID_WEIGHTS.iter()) {
            weighted_freq += band_val * center_w;
            band_sum += band_val;
        }
        self.spectral_centroid = if band_sum > 1e-4 {
            clamp01(weighted_freq / band_sum)
        } else {
            0.0
        };

        // 3. Precision Kick-Only Transient Shaper, Low-End Body Dominance Guard & Rising-Edge Trigger
        let lo_rms = if self.chunk_sample_count > 0 {
            (self.chunk_lo_sq_sum / (self.chunk_sample_count as f32)).sqrt()
        } else {
            self.recent_lo_rms
        };
        let mut raw_kick_trans = self.chunk_kick_trans_peak;
        let raw_hi_trans = self.chunk_hi_trans_peak;
        self.chunk_kick_trans_peak = 0.0;
        self.chunk_hi_trans_peak = 0.0;
        self.chunk_sq_sum = 0.0;
        self.chunk_lo_sq_sum = 0.0;
        self.chunk_sample_count = 0;

        // Low-End Body Dominance Guard: a real Kick or Bassline ALWAYS carries substantial < 140 Hz body.
        // Pure snares, claps, hi-hats, vocals, and mid/high synth plucks are forced to exact 0.0!
        let has_low_body = lo_rms >= 0.010 && lo_rms >= self.recent_rms * 0.18;
        if !has_low_body {
            raw_kick_trans = 0.0;
        }

        if raw_kick_trans > self.trans_peak_lo {
            self.trans_peak_lo = self.trans_peak_lo * 0.25 + raw_kick_trans * 0.75;
        } else {
            self.trans_peak_lo = (self.trans_peak_lo - 0.30 * dt_f32).max(0.025);
        }
        if raw_hi_trans > self.trans_peak_hi {
            self.trans_peak_hi = self.trans_peak_hi * 0.25 + raw_hi_trans * 0.75;
        } else {
            self.trans_peak_hi = (self.trans_peak_hi - 0.18 * dt_f32).max(0.005);
        }

        let quiet_gate = self.recent_rms < 0.008;
        let kick_punch = if quiet_gate {
            0.0
        } else {
            clamp01(raw_kick_trans / self.trans_peak_lo)
        };
        // Auxiliary high-band transient ONLY for buildup / mood density (NEVER fed into beat_pulse/kick!)
        let hi_transient = if quiet_gate {
            0.0
        } else {
            clamp01(raw_hi_trans / self.trans_peak_hi)
        };

        let oss_inst = kick_punch;
        let oss_delta = (oss_inst - self.prev_oss).max(0.0);
        let hi_delta = (hi_transient - self.prev_hi_oss).max(0.0);
        let kick_rise = (kick_punch - self.prev_oss.min(self.prev2_oss)).max(0.0);
        self.prev2_oss = self.prev_oss;
        self.prev_oss = oss_inst;
        self.prev_hi_oss = hi_transient;

        let silent = quiet_gate
            || (self.mode != AudioMode::Demo && e_inst < 0.035 && self.recent_rms < 0.012);
        let is_active_audio = !silent && self.recent_rms >= 0.012;
        if is_active_audio {
            self.silence_secs = 0.0;
            if !self.was_active {
                self.was_active = true;
                self.pending_active_transition = true;
                self.active_since = now;
            }
        } else {
            self.silence_secs += dt_f32;
            if self.silence_secs >= 1.5 {
                self.was_active = false;
                self.pending_active_transition = false;
            }
        }
        let mut kick_hit = false;
        let adaptive_kick_thresh = (self.oss_ema * 1.22 + 0.16).min(0.76);
        if !silent
            && lo_rms >= 0.012
            && kick_rise > 0.15
            && kick_punch > adaptive_kick_thresh
            && (now - self.last_onset > 0.175
                || (now - self.last_onset > 0.115 && kick_punch > self.last_onset_strength * 1.32))
        {
            kick_hit = true;
            self.last_onset = now;
            self.last_onset_strength = kick_punch;
        }
        self.oss_ema = ema(self.oss_ema, kick_punch, dt_f32, 0.42);

        // Kick + Smooth Bass Groove Envelope (`DspFrame.kick` & `beat_pulse`):
        // Kick hits deliver a refined, cushioned thump (130ms smooth decay), while Sub + Bass
        // provide an elastic groove (~28%) so visuals glide smoothly without harsh snapping,
        // and 100% of >215 Hz snares, claps, synths, and vocals are gated out!
        self.kick_punch_env *= (-dt_f32 / 0.125).exp();
        if self.kick_punch_env < 0.004 {
            self.kick_punch_env = 0.0;
        }
        if kick_hit {
            self.kick_punch_env = self
                .kick_punch_env
                .max((0.68 + 0.30 * kick_punch).min(0.96));
        }
        let gated_sub = if silent || !has_low_body { 0.0 } else { sub };
        let gated_bass = if silent || !has_low_body { 0.0 } else { bass };
        let bass_groove = if silent || !has_low_body {
            0.0
        } else {
            clamp01(0.55 * gated_sub + 0.45 * kick_fft) * 0.28
        };
        let kick = clamp01(self.kick_punch_env * (0.74 + 0.22 * kick_fft) + bass_groove);

        let prev_kick_rate = self.kick_rate;
        let inst_kick_rate = if kick_hit {
            1.0 / dt_f32.max(0.016)
        } else {
            0.0
        };
        let kick_rate_tau = if self.was_active && (now - self.active_since) <= 1.0 {
            0.65_f32
        } else {
            2.2_f32
        };
        self.kick_rate = ema(self.kick_rate, inst_kick_rate, dt_f32, kick_rate_tau);
        self.energy_short = ema(self.energy_short, e_inst, dt_f32, 1.5);
        self.energy_long = ema(self.energy_long, e_inst, dt_f32, 14.0);
        self.mid_pres_short = ema(self.mid_pres_short, (mid + presence) * 0.5, dt_f32, 1.5);
        self.peak_song_energy = (self.peak_song_energy - 0.003 * dt_f32)
            .max(0.36)
            .max(self.energy_short);
        if self.energy_short >= 0.28 && self.kick_rate >= 0.8 {
            self.has_had_groove = true;
        }

        let inst_density = if kick_hit || (!silent && hi_transient > 0.62) {
            1.0 / dt_f32.max(0.016)
        } else {
            0.0
        };
        self.onset_density = ema(self.onset_density, inst_density, dt_f32, 4.0);

        // 4. 200 Hz Rhythm Onset Ring Buffer, Comb-Filter Autocorrelation & Beat-Grid Alignment
        // (`beat_pulse` & `kick` remain 100% pure Sub+Kick+Bass, while `oss_ring` includes clean snare backbeats
        // so syncopated Future-Bass / Trap / DnB grooves lock onto true quarter-note 128 BPM instead of 2/3 dotted tempo!)
        let snare_grid = if hi_transient > 0.28 { hi_delta * 0.78 } else { 0.0 };
        let oss_bin_val = if silent {
            0.0
        } else if kick_hit {
            (kick_punch.max(oss_delta * 1.25) + snare_grid).min(1.0)
        } else {
            (oss_delta * 0.55 + snare_grid).min(1.0)
        };
        let exact_bins = dt_clamped / OSS_RING_STEP_SECS + self.oss_bin_carry;
        let bin_steps = (exact_bins + 1e-9).floor() as usize;
        self.oss_bin_carry = (exact_bins - (bin_steps as f64)).max(0.0);
        self.oss_latest_time = now - self.oss_bin_carry * OSS_RING_STEP_SECS;

        for _ in 0..bin_steps.min(OSS_RING_CAPACITY) {
            self.oss_ring[self.oss_write_pos] = oss_bin_val;
            self.oss_write_pos = (self.oss_write_pos + 1) % OSS_RING_CAPACITY;
            if self.oss_filled < OSS_RING_CAPACITY {
                self.oss_filled += 1;
            }
            if !silent {
                self.oss_non_silent_bins = (self.oss_non_silent_bins + 1).min(OSS_RING_CAPACITY);
            } else {
                self.oss_non_silent_bins = self.oss_non_silent_bins.saturating_sub(1);
            }
        }

        if now - self.last_bpm_est >= BPM_EST_INTERVAL_SECS - 1e-9 {
            self.last_bpm_est = now;
            if now > self.manual_until && self.oss_filled >= 500 && self.oss_non_silent_bins >= 500 {
                self.estimate_bpm_and_align_phase(now);
            }
        }

        let period = 60.0 / self.bpm.max(1.0);

        // Guard against unbounded catch-up if `now` jumps ahead significantly.
        if now - self.beat_time > period * 32.0 {
            let skipped = ((now - self.beat_time) / period).floor();
            self.beat_time += skipped * period;
            self.beat_count = self.beat_count.wrapping_add(skipped as u64);
        }
        let mut manual_beat_fired = false;
        while now - self.beat_time >= period {
            self.beat_time += period;
            self.beat_count = self.beat_count.wrapping_add(1);
            // Only fire synthetic metronome pulses during active manual Tap-BPM override.
            if now <= self.manual_until {
                manual_beat_fired = true;
            }
        }

        // Before 2.5s comb-phase lock warms up, gently pull phase toward live kick hits.
        if kick_hit && self.oss_filled < 500 && now > self.manual_until {
            let ph = (now - self.beat_time) / period;
            let err = ph - ph.round();
            if err.abs() < 0.22 {
                self.beat_time += err * period * 0.20;
            }
        }

        // Trapcode Sound Keys 3-phase envelope strictly locked to Sub + Kick + Bass (20-215 Hz):
        // 1) 2.8ms Snap Attack, 2) 18ms Peak Micro-Hold, 3) BPM-adaptive exponential falloff.
        let bass_cushion = if !silent && has_low_body {
            clamp01((0.55 * gated_sub + 0.45 * gated_bass) - 0.12) * 0.22
        } else {
            0.0
        };

        if manual_beat_fired {
            self.sk_hold_rem = 0.018;
            self.sk_peak = 1.0;
        } else if kick_hit {
            let hit_target = (0.84 + 0.16 * kick_punch).min(1.0);
            self.sk_hold_rem = 0.018;
            self.sk_peak = self.sk_peak.max(hit_target);
        }

        let sk_target = if self.sk_hold_rem > 0.0 {
            self.sk_peak.max(bass_cushion)
        } else {
            bass_cushion
        };

        if sk_target > self.beat_pulse {
            self.beat_pulse = ema(self.beat_pulse, sk_target, dt_f32, 0.0028);
        }

        if self.sk_hold_rem > 0.0 {
            self.sk_hold_rem = (self.sk_hold_rem - dt_f32).max(0.0);
            self.beat_pulse = self.beat_pulse.max(bass_cushion);
            if self.sk_hold_rem <= 0.0 {
                self.sk_peak = 0.0;
            }
        } else {
            let tau_fall = ((60.0 / self.bpm.max(1.0)) as f32 * 0.28).clamp(0.085, 0.190);
            self.beat_pulse = (self.beat_pulse * (-dt_f32 / tau_fall).exp()).max(bass_cushion);
            if self.beat_pulse < 0.004 {
                self.beat_pulse = 0.0;
            }
        }

        // 4b. 64-Band After Effects Logarithmic Spectrum (20 Hz -> 16 kHz) +3 dB/oct Tilt, Adaptive Headroom & Peak Hold
        let max_bin = FFT_SIZE / 2 - 1;
        let fft_scale = FFT_SIZE as f32 / (self.sample_rate as f32);
        let mut raw_band_db = [-120.0_f32; 64];
        let mut frame_max_db = -60.0_f32;
        if !silent {
            for (i, slot_db) in raw_band_db.iter_mut().enumerate() {
                let (lo_hz, hi_hz) = self.spec64_ranges[i];
                let k_lo = (lo_hz * fft_scale).ceil().max(1.0) as usize;
                let k_hi = (hi_hz * fft_scale).floor().min(max_bin as f32) as usize;
                let mag = if k_hi > k_lo {
                    let mut sum_mag = 0.0_f32;
                    let mut max_mag = 0.0_f32;
                    for &db in &self.fft_db[k_lo..=k_hi] {
                        let m = if db.is_finite() {
                            10.0_f32.powf(db.clamp(-140.0, 24.0) / 20.0)
                        } else {
                            0.0
                        };
                        sum_mag += m;
                        if m > max_mag {
                            max_mag = m;
                        }
                    }
                    let mean_mag = sum_mag / ((k_hi - k_lo + 1) as f32);
                    0.55 * max_mag + 0.45 * mean_mag
                } else {
                    let frac_bin =
                        (self.spec64_centers[i] * fft_scale).clamp(1.0, max_bin as f32);
                    let b0 = (frac_bin.floor() as usize).min(max_bin);
                    let b1 = (b0 + 1).min(max_bin);
                    let frac = frac_bin - (b0 as f32);
                    let db0 = if self.fft_db[b0].is_finite() {
                        self.fft_db[b0]
                    } else {
                        -120.0
                    };
                    let db1 = if self.fft_db[b1].is_finite() {
                        self.fft_db[b1]
                    } else {
                        -120.0
                    };
                    let db_interp = db0 * (1.0 - frac) + db1 * frac;
                    10.0_f32.powf(db_interp.clamp(-140.0, 24.0) / 20.0)
                };
                let db_comp = 20.0 * (mag * self.spec64_tilts[i]).max(1e-6).log10();
                *slot_db = db_comp;
                if db_comp > frame_max_db {
                    frame_max_db = db_comp;
                }
            }
            let target_headroom = (frame_max_db + 0.8).clamp(-38.0, 4.0);
            let hr_tau = if target_headroom > self.spec_headroom_db {
                0.12
            } else {
                1.40
            };
            self.spec_headroom_db = ema(self.spec_headroom_db, target_headroom, dt_f32, hr_tau);
        }

        let dyn_range_db = 40.0_f32;
        let floor_db = self.spec_headroom_db - dyn_range_db;
        for i in 0..64 {
            let gated = if silent {
                0.0_f32
            } else {
                let norm = clamp01((raw_band_db[i] - floor_db) / dyn_range_db);
                clamp01((norm - 0.07) / 0.93).powf(1.42)
            };

            let tau_spec = if gated > self.spectrum64[i] {
                0.0030
            } else if i < 20 {
                0.052
            } else {
                0.072
            };
            let mut next_s = ema(self.spectrum64[i], gated, dt_f32, tau_spec);
            if next_s < 1e-4 {
                next_s = 0.0;
            }
            self.spectrum64[i] = clamp01(next_s);

            if self.spectrum64[i] >= self.peak_hold64[i] {
                self.peak_hold64[i] = self.spectrum64[i];
                self.peak_hold_timer[i] = 0.18;
            } else if self.peak_hold_timer[i] > 0.0 {
                self.peak_hold_timer[i] = (self.peak_hold_timer[i] - dt_f32).max(0.0);
            } else {
                self.peak_hold64[i] =
                    (self.peak_hold64[i] - 0.72 * dt_f32).max(self.spectrum64[i]);
                if self.peak_hold64[i] < 1e-4 {
                    self.peak_hold64[i] = 0.0;
                }
            }
        }

        let beat_phase = clamp01_f64((now - self.beat_time) / period);
        let bar_phase = ((self.beat_count % 4) as f64 + beat_phase) / 4.0;

        // 5. Buildup & Drop Detector (Riser-Drop + Post-Breakdown Silence-Slam Drop)
        let hi = ((presence + air) * 0.5 + hi_transient * 0.18).min(1.0);
        let lo = (sub + kick_fft) * 0.5;
        self.hi_fast = ema(self.hi_fast, hi, dt_f32, 2.0);
        self.hi_base = ema(self.hi_base, hi, dt_f32, 15.0);
        self.lo_fast = ema(self.lo_fast, lo, dt_f32, 2.0);
        self.lo_base = ema(self.lo_base, lo, dt_f32, 15.0);

        let target_buildup =
            clamp01((self.hi_fast - self.hi_base) * 3.0 + (self.lo_base - self.lo_fast) * 2.5);
        let buildup_tau = if target_buildup > self.buildup {
            1.5
        } else {
            0.6
        };
        self.buildup = ema(self.buildup, target_buildup, dt_f32, buildup_tau);
        self.buildup_peak = self.buildup.max(self.buildup_peak - dt_f32 / 8.0);

        self.lo_hist.push_back((now, lo));
        while let Some(&(t0, _)) = self.lo_hist.front() {
            if now - t0 > 1.5 {
                self.lo_hist.pop_front();
            } else {
                break;
            }
        }
        let mut min_lo = 1.0_f32;
        for &(_, v) in &self.lo_hist {
            if v < min_lo {
                min_lo = v;
            }
        }

        let (req_buildup, req_lo, req_jump) = match self.genre_profile {
            AiGenreProfile::Melodic => (0.30_f32, 0.60_f32, 0.40_f32),
            AiGenreProfile::EdmHard => (0.25_f32, 0.55_f32, 0.35_f32),
            AiGenreProfile::Ambient => (0.36_f32, 0.72_f32, 0.45_f32),
        };

        self.since_drop = now - self.last_drop;
        let riser_drop = self.buildup_peak > req_buildup
            && prev_kick_rate < 0.95
            && lo > req_lo
            && (lo - min_lo) > req_jump
            && self.since_drop > 8.0;
        let recent_kick_slam = kick_hit || (now - self.last_onset) <= 0.065;
        let silence_slam_drop = recent_kick_slam
            && prev_kick_rate < 0.95
            && min_lo < 0.22
            && lo > req_lo
            && (lo - min_lo) > (req_jump + 0.04)
            && self.has_had_groove
            && self.since_drop > 6.5;

        let mut drop_this_frame = false;
        if self.lo_hist.len() >= 30
            && self.recent_rms >= 0.045
            && (riser_drop || silence_slam_drop)
        {
            self.last_drop = now;
            self.since_drop = 0.0;
            self.drop_impulse = 1.0;
            self.buildup = 0.0;
            self.buildup_peak = 0.0;
            // Quantize beatCount to nearest 4-beat bar boundary on drop impact.
            self.beat_count = ((self.beat_count + 2) / 4) * 4;
            self.beat_time = now;
            self.song_section = SongSection::Drop;
            self.section_cand = None;
            self.has_had_climax = true;
            drop_this_frame = true;
        }
        self.drop_impulse = (self.drop_impulse * (-dt_f32 / 0.6).exp()).max(0.0);

        // 6. 10 Hz Decimated SongSection + 7-State EmotionalArc + 6-Mood Classifier (instant override on drop or !was_active -> active!)
        let should_eval_ai = match self.last_ai_eval {
            None => true,
            Some(prev_eval) => {
                drop_this_frame
                    || self.pending_active_transition
                    || (now - prev_eval) >= AI_EVAL_INTERVAL_SECS
            }
        };
        if should_eval_ai {
            let ai_dt = match self.last_ai_eval {
                Some(prev_eval) => (now - prev_eval).clamp(0.001, 0.5) as f32,
                None => dt_f32,
            };
            self.last_ai_eval = Some(now);
            self.ai_eval_count = self.ai_eval_count.wrapping_add(1);
            self.update_song_section(now);
            self.update_emotional_arc();
            let drum_punch = kick_punch.max(hi_transient * 0.55);
            let active_transition = self.pending_active_transition;
            self.pending_active_transition = false;
            self.classify_mood(
                now,
                ai_dt,
                drum_punch,
                hi_transient,
                active_transition,
                drop_this_frame,
            );
        }

        let kick_bass_sk = clamp01(0.55 * self.beat_pulse + 0.45 * kick);
        let speed_drive = clamp01(0.72 * kick_bass_sk + 0.28 * self.buildup);

        DspFrame {
            time: now,
            bpm: self.bpm,
            beat_phase,
            bar_phase,
            beat_count: self.beat_count,
            sub: gated_sub,
            kick,
            bass: gated_bass,
            low_mid,
            mid,
            presence,
            air,
            energy: self.energy,
            beat_pulse: self.beat_pulse,
            buildup: self.buildup,
            drop_impulse: self.drop_impulse,
            suggested_mood: self.mood,
            confidence: self.confidence,
            spectral_centroid: self.spectral_centroid,
            emotional_arc: self.emotional_arc,
            song_section: self.song_section,
            spectrum64: self.spectrum64.to_vec(),
            peak_hold64: self.peak_hold64.to_vec(),
            speed_drive,
        }
    }

    fn estimate_bpm_and_align_phase(&mut self, now: f64) {
        let n = self.oss_filled.min(1200);
        if n < 500 {
            return;
        }

        self.oss_chron_scratch.clear();
        let start = (self.oss_write_pos + OSS_RING_CAPACITY - n) % OSS_RING_CAPACITY;
        for i in 0..n {
            let idx = (start + i) % OSS_RING_CAPACITY;
            self.oss_chron_scratch.push(self.oss_ring[idx]);
        }

        let mut energy_sum = 0.0_f32;
        for &v in &self.oss_chron_scratch {
            energy_sum += v * v;
        }
        if energy_sum < 1e-5 {
            self.tempo_confidence = ema(self.tempo_confidence, 0.0, 0.5, 0.8);
            return;
        }

        // 1. Comb-Filter Tempo Autocorrelation across [75.0 ..= 175.0] BPM in 0.5 BPM steps (201 candidates)
        const NUM_CANDIDATES: usize = 201;
        const HARMONICS: [(f32, f32); 4] = [(1.0, 0.36), (2.0, 0.28), (3.0, 0.12), (4.0, 0.24)];

        let mut best_bpm = self.bpm;
        let mut best_score = 0.0_f32;
        let mut score_sum = 0.0_f32;

        for c_idx in 0..NUM_CANDIDATES {
            let bpm_cand = 75.0 + (c_idx as f64) * 0.5;
            let lag = ((60.0 / bpm_cand) / OSS_RING_STEP_SECS) as f32;

            let mut comb_acc = 0.0_f32;
            let mut weight_acc = 0.0_f32;

            for &(mult, weight) in &HARMONICS {
                let shift = lag * mult;
                let min_i = (shift.ceil() as usize).max(1);
                if min_i + 8 >= n {
                    continue;
                }
                let mut r_sum = 0.0_f32;
                for (i, &cur_val) in self.oss_chron_scratch.iter().enumerate().skip(min_i) {
                    let prev_pos = (i as f32) - shift;
                    let p0 = prev_pos.floor() as usize;
                    if p0 + 1 < n {
                        let frac = prev_pos - (p0 as f32);
                        let delayed = self.oss_chron_scratch[p0] * (1.0 - frac)
                            + self.oss_chron_scratch[p0 + 1] * frac;
                        r_sum += cur_val * delayed;
                    }
                }
                let r_mean = r_sum / ((n - min_i) as f32);
                comb_acc += weight * r_mean;
                weight_acc += weight;
            }

            if weight_acc <= 0.0 {
                continue;
            }
            let comb = comb_acc / weight_acc;
            let z = ((bpm_cand - 128.0) / 34.0) as f32;
            let prior = 1.0 + 0.18 * (-(z * z)).exp();
            let score = comb * prior;

            score_sum += score;
            if score > best_score {
                best_score = score;
                best_bpm = bpm_cand;
            }
        }

        if best_score <= 1e-7 {
            self.tempo_confidence = ema(self.tempo_confidence, 0.0, 0.5, 0.8);
            return;
        }

        let mean_score = score_sum / (NUM_CANDIDATES as f32);
        let raw_conf = clamp01((1.0 - mean_score / best_score.max(1e-9)) * 1.4);
        self.tempo_confidence = ema(self.tempo_confidence, raw_conf, 0.5, 0.8);

        let rel = (best_bpm - self.bpm).abs() / self.bpm.max(1.0);
        if rel < 0.04 {
            self.bpm += 0.35 * (best_bpm - self.bpm);
            self.pending_count = 0;
        } else if self.pending_count > 0
            && (best_bpm - self.pending_bpm).abs() / self.pending_bpm.max(1.0) < 0.025
        {
            self.pending_count += 1;
            if self.pending_count >= 2 {
                self.bpm = best_bpm;
                self.pending_count = 0;
            }
        } else {
            self.pending_bpm = best_bpm;
            self.pending_count = 1;
        }

        // 2. Optimal Beat-Grid Phase Search (`align_beat_phase`) across 32 phase candidates over 3.5s
        self.align_beat_phase(now);
    }

    fn align_beat_phase(&mut self, now: f64) {
        if self.tempo_confidence < 0.12 {
            return;
        }
        let n = self.oss_chron_scratch.len();
        let phase_bins = n.min(700);
        if phase_bins < 120 {
            return;
        }

        let period = 60.0 / self.bpm.max(1.0);
        const PHASE_STEPS: usize = 32;
        const KERNEL: [(isize, f32); 5] = [(-2, 0.25), (-1, 0.65), (0, 1.0), (1, 0.65), (2, 0.25)];

        let max_back = (phase_bins.saturating_sub(3)) as f64;
        let last_idx = (n - 1) as isize;
        let mut best_k = 0_usize;
        let mut best_phase_score = 0.0_f32;

        for k in 0..PHASE_STEPS {
            let offset_sec = (k as f64 / (PHASE_STEPS as f64)) * period;
            let mut acc = 0.0_f32;
            let mut slots = 0_usize;

            for m in 0..phase_bins {
                let back_sec = offset_sec + (m as f64) * period;
                let center_back = back_sec / OSS_RING_STEP_SECS;
                if center_back >= max_back {
                    break;
                }
                let center_idx = last_idx - (center_back.round() as isize);
                for &(dk, kw) in &KERNEL {
                    if let Ok(u_idx) = usize::try_from(center_idx + dk) {
                        if let Some(&val) = self.oss_chron_scratch.get(u_idx) {
                            acc += val * kw;
                        }
                    }
                }
                slots += 1;
            }

            if slots > 0 {
                let avg = acc / (slots as f32);
                if avg > best_phase_score {
                    best_phase_score = avg;
                    best_k = k;
                }
            }
        }

        if best_phase_score <= 1e-4 {
            return;
        }

        let t_opt = self.oss_latest_time - (best_k as f64 / (PHASE_STEPS as f64)) * period;
        let raw_diff = (t_opt - self.beat_time) / period;
        let err = raw_diff - raw_diff.round();

        if err.abs() < 0.22 {
            self.beat_time += err * period * 0.35;
            self.phase_snap_strikes = 0;
        } else {
            self.phase_snap_strikes += 1;
            if self.phase_snap_strikes >= 2 {
                let mut snapped = self.beat_time + err * period;
                while snapped > now {
                    snapped -= period;
                }
                while now - snapped >= period {
                    snapped += period;
                }
                self.beat_time = snapped;
                self.phase_snap_strikes = 0;
            }
        }
    }

    fn update_song_section(&mut self, now: f64) {
        if self.song_section == SongSection::Drop && self.since_drop < 8.0 {
            self.section_cand = None;
            self.has_had_climax = true;
            return;
        }

        let rel_energy = self.energy_short / self.peak_song_energy.max(0.34);

        let target = if self.since_drop < 8.0 {
            SongSection::Drop
        } else if self.buildup >= 0.26 || self.buildup_peak >= 0.28 {
            SongSection::Buildup
        } else if ((8.0..26.0).contains(&self.since_drop)
            && self.energy_short >= 0.32
            && self.kick_rate >= 0.75)
            || (rel_energy >= 0.76
                && self.energy_short >= 0.38
                && self.kick_rate >= 0.95
                && self.mid_pres_short >= 0.28)
        {
            SongSection::Chorus
        } else if self.has_had_climax
            && self.energy_short < 0.16
            && self.recent_rms < 0.06
            && self.kick_rate < 0.35
            && (self.energy_short + 0.04 < self.energy_long || self.energy_short < 0.05)
        {
            SongSection::Outro
        } else if self.has_had_groove && self.kick_rate < 0.42 && self.energy_short < 0.46 {
            SongSection::Breakdown
        } else if !self.has_had_groove && self.energy_short < 0.24 && self.kick_rate < 0.45 {
            SongSection::Intro
        } else {
            SongSection::Verse
        };

        if target == self.song_section {
            self.section_cand = None;
            return;
        }

        let hold_secs = if target == SongSection::Drop {
            0.0
        } else if self.song_section == SongSection::Drop && self.since_drop >= 8.0 {
            0.2
        } else if target == SongSection::Buildup {
            0.45
        } else {
            1.4
        };

        if hold_secs <= 0.0 {
            self.song_section = target;
            self.section_cand = None;
        } else if self.section_cand != Some(target) {
            self.section_cand = Some(target);
            self.section_cand_since = now;
        } else if now - self.section_cand_since >= hold_secs {
            self.song_section = target;
            self.section_cand = None;
        }

        if matches!(self.song_section, SongSection::Drop | SongSection::Chorus) {
            self.has_had_climax = true;
        }
    }

    fn update_emotional_arc(&mut self) {
        let [sub, _kick, bass, _low_mid, _mid, _presence, _air] = self.out;
        let sub_bass = sub + bass;
        let centroid = self.spectral_centroid;
        let energy = self.energy;

        self.emotional_arc = if self.since_drop < 12.0 {
            if sub_bass > 1.15 && centroid < 0.42 {
                EmotionalArc::HeavyTurn
            } else {
                EmotionalArc::EuphoricRelease
            }
        } else if self.buildup >= 0.32 {
            EmotionalArc::Tension
        } else if (12.0..28.0).contains(&self.since_drop) && energy >= 0.28 {
            EmotionalArc::Afterglow
        } else if sub_bass > 1.25 && centroid < 0.40 && energy > 0.45 {
            EmotionalArc::HeavyTurn
        } else if energy > self.feat.energy + 0.04 && (0.22..=0.58).contains(&energy) {
            EmotionalArc::WarmRise
        } else if self.feat.energy > 0.35 && energy < self.feat.energy - 0.08 {
            EmotionalArc::Cooldown
        } else if energy < 0.25 {
            EmotionalArc::IntroCalm
        } else {
            match self.emotional_arc {
                EmotionalArc::HeavyTurn if sub_bass > 1.0 && centroid < 0.44 => {
                    EmotionalArc::HeavyTurn
                }
                EmotionalArc::Cooldown if energy < self.feat.energy => EmotionalArc::Cooldown,
                _ => EmotionalArc::WarmRise,
            }
        };
    }

    fn classify_mood(
        &mut self,
        now: f64,
        dt: f32,
        kick_punch: f32,
        hi_transient: f32,
        active_transition: bool,
        drop_this_frame: bool,
    ) {
        let [sub, kick_fft, bass, low_mid, mid, presence, air] = self.out;
        let total = (sub + kick_fft + bass + low_mid + mid + presence + air).max(1e-4);
        let r_sub = sub / total;
        let r_kick = kick_fft / total;
        let r_bass = bass / total;
        let r_low_mid = low_mid / total;
        let r_mid = mid / total;
        let r_pres = presence / total;
        let r_air = air / total;
        let inst_dens = clamp01(self.onset_density / 6.0);

        let in_feat_warmup = self.was_active && (now - self.active_since) <= 0.45;
        if active_transition || drop_this_frame {
            self.feat.energy = self.energy;
            self.feat.sub_rel = r_sub;
            self.feat.kick_rel = r_kick;
            self.feat.bass_rel = r_bass;
            self.feat.low_mid_rel = r_low_mid;
            self.feat.mid_rel = r_mid;
            self.feat.pres_rel = r_pres;
            self.feat.air_rel = r_air;
            self.feat.dens = inst_dens;
            self.feat.centroid = self.spectral_centroid;
            self.feat.punch = kick_punch;
            self.feat.hi_trans = hi_transient;
        } else {
            let tau = if in_feat_warmup { 0.22_f32 } else { 1.6_f32 };
            self.feat.energy = ema(self.feat.energy, self.energy, dt, tau);
            self.feat.sub_rel = ema(self.feat.sub_rel, r_sub, dt, tau);
            self.feat.kick_rel = ema(self.feat.kick_rel, r_kick, dt, tau);
            self.feat.bass_rel = ema(self.feat.bass_rel, r_bass, dt, tau);
            self.feat.low_mid_rel = ema(self.feat.low_mid_rel, r_low_mid, dt, tau);
            self.feat.mid_rel = ema(self.feat.mid_rel, r_mid, dt, tau);
            self.feat.pres_rel = ema(self.feat.pres_rel, r_pres, dt, tau);
            self.feat.air_rel = ema(self.feat.air_rel, r_air, dt, tau);
            self.feat.dens = ema(self.feat.dens, inst_dens, dt, tau);
            self.feat.centroid = ema(self.feat.centroid, self.spectral_centroid, dt, tau);
            self.feat.punch = ema(self.feat.punch, kick_punch, dt, tau);
            self.feat.hi_trans = ema(self.feat.hi_trans, hi_transient, dt, tau);
        }

        let f = self.feat;
        let bpm = self.bpm;

        let kick_rate_norm = clamp01(self.kick_rate / 2.5);
        let fast_kick = clamp01((self.kick_rate - 1.85) / 0.45);
        let punch_norm = clamp01(f.punch * 1.45);
        let hi_trans_norm = clamp01(f.hi_trans * 1.45);
        let drum_activity = clamp01(0.52 * kick_rate_norm + 0.33 * punch_norm + 0.15 * f.dens);

        // 1. Calmness -> Zen (independent of noisy BPM; relies on absence of kicks/punch/HF transients, resilient to Peak/Trough AGC)
        let calmness = clamp01(
            0.46 * (1.0 - kick_rate_norm)
                + 0.30 * (1.0 - punch_norm)
                + 0.14 * (1.0 - f.dens)
                + 0.10 * (1.0 - hi_trans_norm),
        );
        let low_rms_bonus = clamp01((0.16 - self.recent_rms) / 0.14) * 0.25;

        // 2. Sub Dominance -> Dark (92-165 BPM, fixes 100-124 BPM Phonk blind spot)
        let dark_tempo =
            (clamp01_f64((bpm - 86.0) / 10.0) * clamp01_f64((172.0 - bpm) / 12.0)) as f32;
        let low_ratio = clamp01((f.sub_rel * 2.35 + f.bass_rel * 0.35) * 1.25);
        let dark_cent = clamp01((0.36 - f.centroid) / 0.14);
        let sub_dominance = 0.45 * low_ratio + 0.55 * dark_cent;

        // 3. Rhythmic Drive -> Action (124-175 BPM, fixes 128-138 BPM VinaHouse/EDM blind spot)
        let action_tempo =
            (clamp01_f64((bpm - 121.0) / 10.0) * clamp01_f64((182.0 - bpm) / 10.0)) as f32;
        let kick_bass_drive =
            clamp01((f.kick_rel * 1.45 + f.bass_rel * 1.05 + f.low_mid_rel * 0.25) * 1.30);
        let rhythmic_drive =
            0.36 * kick_rate_norm + 0.28 * fast_kick + 0.22 * punch_norm + 0.14 * f.energy;
        let shimmer_excess = clamp01((f.pres_rel + f.air_rel) * 1.35 - (f.kick_rel + f.bass_rel));
        let warm_excess =
            clamp01((f.low_mid_rel + f.mid_rel) - (f.kick_rel + f.bass_rel) * 1.35);
        let low_drive_deficit = clamp01(0.26 - (f.kick_rel + f.bass_rel));

        // 4. Harmonic Shimmer -> Euphoric (remove blind after_drop bonus so dark/action drops stay dark/action)
        let euphoric_tempo =
            (clamp01_f64((bpm - 112.0) / 14.0) * clamp01_f64((182.0 - bpm) / 18.0)) as f32;
        let shimmer_ratio =
            clamp01((f.mid_rel * 0.42 + f.pres_rel * 1.10 + f.air_rel * 1.55) * 1.35);
        let bright_cent = clamp01((f.centroid - 0.42) / 0.22);
        let harmonic_shimmer = 0.55 * shimmer_ratio + 0.45 * bright_cent;

        // 5. Synth Bite -> Cyberpunk (96-138 BPM: bass grit + sharp presence/upper bite)
        let cyber_tempo =
            (clamp01_f64((bpm - 90.0) / 10.0) * clamp01_f64((144.0 - bpm) / 12.0)) as f32;
        let bite_hi = f.pres_rel + 0.60 * f.air_rel;
        let bass_pres_pair = (f.bass_rel * bite_hi).sqrt() * 3.8;
        let cyber_bright = clamp01((f.centroid - 0.40) / 0.12);
        let synth_bite = clamp01(
            (0.60 * clamp01(bass_pres_pair)
                + 0.22 * clamp01(f.bass_rel * 3.2)
                + 0.18 * hi_trans_norm)
                * (0.40 + 0.60 * cyber_bright),
        );

        // 6. Warm Groove -> Retro (86-125 BPM: low_mid + mid warmth with low sub & low bite)
        let retro_tempo =
            (clamp01_f64((bpm - 82.0) / 8.0) * clamp01_f64((128.0 - bpm) / 14.0)) as f32;
        let warm_ratio = clamp01((f.low_mid_rel * 1.25 + f.mid_rel * 0.90) * 1.20);
        let low_sub_guard = clamp01(1.0 - f.sub_rel * 2.5);
        let low_bite_guard = clamp01(1.0 - (f.pres_rel * 2.1 + f.air_rel * 1.6 + hi_trans_norm * 0.25));
        let mid_cent_fit = (1.0 - (f.centroid - 0.41).abs() * 4.0).max(0.0);
        let warm_groove = warm_ratio * (0.45 + 0.30 * low_sub_guard + 0.25 * low_bite_guard);

        let mut scores: [f32; 6] = [
            // 0: Zen
            1.95 * calmness
                + 0.22 * (1.0 - f.energy)
                + low_rms_bonus
                - 1.10 * drum_activity
                - 0.90 * self.drop_impulse,
            // 1: Cyberpunk
            1.78 * synth_bite
                + 0.50 * cyber_tempo
                + 0.22 * drum_activity
                - 0.55 * clamp01((0.43 - f.centroid) / 0.12),
            // 2: Action
            1.38 * rhythmic_drive
                + 0.56 * action_tempo
                + 0.58 * kick_bass_drive
                - 0.55 * clamp01((0.35 - f.centroid) / 0.12)
                - 0.38 * shimmer_excess
                - 0.45 * synth_bite
                - 0.55 * warm_excess
                - 0.85 * low_drive_deficit,
            // 3: Euphoric
            1.42 * harmonic_shimmer
                + 0.45 * euphoric_tempo
                + 0.25 * drum_activity
                - 0.35 * clamp01((0.46 - f.centroid) / 0.16)
                - 0.28 * clamp01(f.bass_rel * 2.4)
                - 0.38 * synth_bite,
            // 4: Dark
            1.38 * sub_dominance
                + 0.52 * dark_tempo
                + 0.28 * drum_activity
                - 0.95 * clamp01((f.centroid - 0.35) / 0.10)
                - 0.35 * clamp01((f.kick_rel - f.sub_rel) * 2.5),
            // 5: Retro
            1.55 * warm_groove
                + 0.50 * retro_tempo
                + 0.25 * drum_activity
                + 0.22 * mid_cent_fit
                - 0.45 * fast_kick
                - 0.55 * synth_bite
                - 0.50 * clamp01((f.sub_rel + f.kick_rel + f.bass_rel - 0.48) / 0.22),
        ];

        // Gentle genre profile acoustic priors (never overpowering clear spectral evidence)
        match self.genre_profile {
            AiGenreProfile::Melodic => {
                if f.centroid >= 0.47 {
                    scores[3] += 0.20;
                }
                if drum_activity < 0.25 {
                    scores[0] += 0.18;
                }
            }
            AiGenreProfile::EdmHard => {
                scores[2] += 0.16 * drum_activity;
                scores[4] += 0.16 * sub_dominance;
                scores[1] += 0.12 * synth_bite;
                scores[0] -= 0.15;
            }
            AiGenreProfile::Ambient => {
                scores[0] += 0.30 * calmness;
                scores[3] += 0.18 * harmonic_shimmer;
                scores[2] -= 0.22;
                scores[4] -= 0.15;
            }
        }

        let mut mx = f32::NEG_INFINITY;
        for &v in &scores {
            if v > mx {
                mx = v;
            }
        }

        let mut exp_scores = [0.0_f32; 6];
        let mut sum = 0.0_f32;
        for (exp_slot, &sc) in exp_scores.iter_mut().zip(scores.iter()) {
            let x = ((sc - mx) * 3.2).exp();
            *exp_slot = x;
            sum += x;
        }
        let inv_sum = 1.0 / sum.max(1e-9);
        let prob_tau = if drop_this_frame {
            0.06_f32
        } else if in_feat_warmup {
            0.25_f32
        } else {
            0.75_f32
        };
        for (prob, &ex) in self.probs.iter_mut().zip(exp_scores.iter()) {
            let target_p = ex * inv_sum;
            *prob = if active_transition {
                target_p
            } else {
                ema(*prob, target_p, dt, prob_tau)
            };
        }

        let mut top = 0_usize;
        for (i, &p) in self.probs.iter().enumerate().skip(1) {
            if p > self.probs[top] {
                top = i;
            }
        }
        let mut second = if top == 0 { 1 } else { 0 };
        for (i, &p) in self.probs.iter().enumerate() {
            if i != top && p > self.probs[second] {
                second = i;
            }
        }

        let top_mood = MOOD_IDS[top];
        self.confidence =
            clamp01(self.probs[top] * 0.5 + (self.probs[top] - self.probs[second]) * 2.0);

        // Hysteresis: challenger must lead current mood by >= 0.08 for >= 1.8s,
        // OR 0.0s instant switch on Drop or !was_active -> active transition from silence.
        let cur_idx = MOOD_IDS
            .iter()
            .position(|&m| m == self.mood)
            .unwrap_or(0);
        let lead = self.probs[top] - self.probs[cur_idx];
        let in_startup_settle = self.was_active && (now - self.active_since) <= 1.25;
        if top_mood == self.mood {
            self.challenger = None;
        } else if active_transition
            || (self.drop_impulse > 0.5 && lead > 0.03)
            || (in_startup_settle && lead >= 0.04)
        {
            self.mood = top_mood;
            self.challenger = None;
        } else if lead >= 0.08 {
            if self.challenger != Some(top_mood) {
                self.challenger = Some(top_mood);
                self.challenger_since = now;
            } else if now - self.challenger_since >= 1.8 {
                self.mood = top_mood;
                self.challenger = None;
            }
        } else {
            self.challenger = None;
        }
    }
}

// ============================================================================
// Procedural 128 BPM 16-Bar Electronic / Anime Synthesizer (`AudioMode::Demo`)
// ============================================================================

#[derive(Debug, Clone, Copy)]
enum FilterKind {
    Low,
    Band,
    High,
}

/// Unconditionally stable trapezoidal state-variable filter (Cytomic TPT SVF).
#[derive(Debug, Clone, Copy, Default)]
struct SvfFilter {
    ic1eq: f32,
    ic2eq: f32,
}

impl SvfFilter {
    #[inline]
    fn step_all(&mut self, input: f32, c: SvfCoeffs) -> (f32, f32, f32) {
        let v3 = input - self.ic2eq;
        let v1 = c.a1 * self.ic1eq + c.a2 * v3;
        let v2 = self.ic2eq + c.a2 * self.ic1eq + c.a3 * v3;
        self.ic1eq = 2.0 * v1 - self.ic1eq;
        self.ic2eq = 2.0 * v2 - self.ic2eq;
        let hp = input - c.k * v1 - v2;
        (v2, v1, hp)
    }

    #[inline]
    fn process(&mut self, input: f32, cutoff_hz: f32, q: f32, sr: f32, kind: FilterKind) -> f32 {
        let (lp, bp, hp) = self.step_all(input, SvfCoeffs::new(cutoff_hz, q, sr));
        match kind {
            FilterKind::Low => lp,
            FilterKind::Band => bp,
            FilterKind::High => hp,
        }
    }
}

#[derive(Debug, Clone, Copy)]
enum VoiceKind {
    /// 160Hz -> 45Hz pitch-drop sine punch.
    Kick { vel: f32 },
    /// Deep sub-bass sine foundation (45-50Hz).
    Sub { freq: f32, dur: f32, vel: f32 },
    /// Warm offbeat dual-octave sawtooth bass (55Hz + 110Hz) with 420Hz low-pass.
    Bass { freq: f32, dur: f32, vel: f32 },
    /// Crisp 8kHz high-passed white noise offbeat hi-hat.
    Hat { vel: f32 },
    /// Punchy 2.2kHz band-passed snare + body transient.
    Snare { vel: f32 },
    /// Sweeping 400Hz -> 9kHz high-pass noise riser for bars 6..10 buildup.
    Riser { dur: f32 },
    /// Bright Secret-Sky style detuned sawtooth chord stab with 3.8kHz low-pass.
    ChordLead { freq: f32, dur: f32 },
}

#[derive(Debug, Clone, Copy)]
struct SynthVoice {
    kind: VoiceKind,
    age: f32,
    total_dur: f32,
    phase: f32,
    phase2: f32,
    filter: SvfFilter,
}

/// Pure-Rust 128 BPM 16-bar procedural electronic/anime beat synthesizer.
///
/// Structure:
/// - Bars 0..6: 4-on-the-floor kick, crisp offbeat hi-hat, warm offbeat 55Hz/110Hz saw bass.
/// - Bars 6..10: buildup with snare roll accelerating 1/4 -> 1/8 -> 1/16, sweeping filtered
///   noise riser, and a dramatic half-bar breath right before bar 10.
/// - Bars 10..16: full drop with heavy sub + punchy kick + offbeat bass + snare backbeat +
///   bright Secret-Sky major/add9 synth chord stabs.
pub struct DemoSynthesizer {
    sample_rate: f32,
    samples_per_step: f64,
    samples_until_step: f64,
    step: u64,
    rng_state: u32,
    voices: Vec<SynthVoice>,
}

impl DemoSynthesizer {
    pub fn new(sample_rate: u32) -> Self {
        let sr = sample_rate.max(8_000) as f32;
        // 128 BPM, 4 sixteenth-note steps per beat -> step duration = 60 / 128 / 4 = 0.1171875s.
        let step_dur = 60.0 / 128.0 / 4.0;
        Self {
            sample_rate: sr,
            samples_per_step: step_dur * f64::from(sr),
            samples_until_step: 0.0,
            step: 0,
            rng_state: 0x9E37_79B9,
            voices: Vec::with_capacity(48),
        }
    }

    #[inline]
    fn next_white_noise(&mut self) -> f32 {
        // Deterministic xorshift32 PRNG mapped to [-1.0, 1.0].
        let mut x = self.rng_state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng_state = x;
        (x as f32 / u32::MAX as f32) * 2.0 - 1.0
    }

    fn spawn_voice(&mut self, kind: VoiceKind, total_dur: f32) {
        if self.voices.len() >= 48 {
            // Drop oldest voice if polyphony cap is reached.
            self.voices.remove(0);
        }
        self.voices.push(SynthVoice {
            kind,
            age: 0.0,
            total_dur,
            phase: 0.0,
            phase2: 0.25,
            filter: SvfFilter::default(),
        });
    }

    fn trigger_step(&mut self, step: u64) {
        let sd = (60.0 / 128.0 / 4.0) as f32;
        let bar = ((step / 16) % 16) as usize;
        let s = (step % 16) as usize;
        let is_beat = s.is_multiple_of(4);
        let is_offbeat = s % 4 == 2;

        let in_groove = bar < 6;
        let in_build = (6..10).contains(&bar);
        let in_drop = bar >= 10;
        // Half-bar breath right before bar 10 drop (bar 9, steps 8..16) so low-end clears out!
        let breath = bar == 9 && s >= 8;

        if in_groove {
            if is_beat {
                self.spawn_voice(VoiceKind::Kick { vel: 1.0 }, 0.38);
            }
            if is_offbeat {
                self.spawn_voice(VoiceKind::Hat { vel: 0.26 }, 0.07);
                let bass_vel = if bar < 2 { 0.35 } else { 0.52 };
                self.spawn_voice(
                    VoiceKind::Bass {
                        freq: 55.0,
                        dur: sd * 1.55,
                        vel: bass_vel,
                    },
                    sd * 1.6,
                );
            }
        } else if in_build && !breath {
            if bar < 8 && is_beat {
                self.spawn_voice(VoiceKind::Kick { vel: 0.85 }, 0.34);
            }
            if is_offbeat {
                self.spawn_voice(VoiceKind::Hat { vel: 0.22 }, 0.065);
            }
            // Accelerating snare roll: quarter (bar 6) -> eighth (bar 7-8) -> sixteenth (bar 9).
            let snare_div = match bar {
                6 => 4,
                7 => {
                    if s < 8 {
                        4
                    } else {
                        2
                    }
                }
                8 => 2,
                _ => 1,
            };
            if s.is_multiple_of(snare_div) {
                let vel = 0.24 + 0.09 * (bar.saturating_sub(6) as f32);
                self.spawn_voice(VoiceKind::Snare { vel }, 0.16);
            }
            if bar == 6 && s == 0 {
                // Riser sweeps for 3.5 bars (56 sixteenth steps), cutting cleanly into the half-bar breath!
                let riser_dur = sd * 56.0;
                self.spawn_voice(VoiceKind::Riser { dur: riser_dur }, riser_dur);
            }
        } else if in_drop {
            if bar == 10 && s == 0 {
                self.spawn_voice(VoiceKind::Snare { vel: 0.85 }, 0.18);
                self.spawn_voice(
                    VoiceKind::Sub {
                        freq: 45.0,
                        dur: sd * 3.0,
                        vel: 1.0,
                    },
                    sd * 3.1,
                );
            }
            if is_beat {
                self.spawn_voice(VoiceKind::Kick { vel: 1.0 }, 0.38);
                self.spawn_voice(
                    VoiceKind::Sub {
                        freq: 50.0,
                        dur: sd * 2.8,
                        vel: 0.9,
                    },
                    sd * 2.9,
                );
            }
            if is_offbeat {
                self.spawn_voice(VoiceKind::Hat { vel: 0.35 }, 0.075);
                self.spawn_voice(
                    VoiceKind::Bass {
                        freq: 55.0,
                        dur: sd * 1.55,
                        vel: 0.6,
                    },
                    sd * 1.6,
                );
            }
            if s == 4 || s == 12 {
                self.spawn_voice(VoiceKind::Snare { vel: 0.42 }, 0.16);
            }
            if s.is_multiple_of(4) || s == 6 || s == 10 {
                // Secret-Sky style uplifting major/add9 synth chord stabs (Aadd9 <-> Badd9).
                const CHORD_A_ADD9: [f32; 5] = [220.0, 277.18, 329.63, 440.0, 493.88];
                let root_mult = if bar.is_multiple_of(2) { 1.0 } else { 1.122_46 };
                for &base_hz in &CHORD_A_ADD9 {
                    self.spawn_voice(
                        VoiceKind::ChordLead {
                            freq: base_hz * root_mult,
                            dur: sd * 2.8,
                        },
                        sd * 2.9,
                    );
                }
            }
        }
    }

    /// Renders `out.len()` mono `f32` samples in `[-1.0, 1.0]`.
    pub fn render(&mut self, out: &mut [f32]) {
        let dt = 1.0 / self.sample_rate;
        let sr = self.sample_rate;

        for sample_out in out.iter_mut() {
            if self.samples_until_step <= 0.0 {
                self.trigger_step(self.step);
                self.step = self.step.wrapping_add(1);
                self.samples_until_step += self.samples_per_step;
            }
            self.samples_until_step -= 1.0;

            let noise = self.next_white_noise();
            let mut mix = 0.0_f32;

            let mut i = 0;
            while i < self.voices.len() {
                let v = &mut self.voices[i];
                if v.age >= v.total_dur {
                    self.voices.swap_remove(i);
                    continue;
                }

                let t = v.age;
                let s_val = match v.kind {
                    VoiceKind::Kick { vel } => {
                        // Exponential pitch sweep 160Hz -> 45Hz over 120ms + punchy exp decay.
                        let freq = if t < 0.12 {
                            160.0 * (45.0_f32 / 160.0).powf(t / 0.12)
                        } else {
                            45.0
                        };
                        v.phase = (v.phase + freq * dt).fract();
                        let env = vel * (0.001_f32).powf(t / 0.35);
                        (v.phase * TAU).sin() * env
                    }
                    VoiceKind::Sub { freq, dur, vel } => {
                        v.phase = (v.phase + freq * dt).fract();
                        let env = if t < 0.01 {
                            (t / 0.01) * 0.7 * vel
                        } else {
                            let rem = ((t - 0.01) / (dur - 0.01).max(0.02)).clamp(0.0, 1.0);
                            0.7 * vel * (0.0015_f32).powf(rem)
                        };
                        (v.phase * TAU).sin() * env
                    }
                    VoiceKind::Bass { freq, dur, vel } => {
                        // Sub-octave (55Hz) + upper sawtooth (110Hz) filtered through warm 420Hz LP.
                        v.phase = (v.phase + freq * dt).fract();
                        v.phase2 = (v.phase2 + (freq * 2.0) * dt).fract();
                        let saw_lo = v.phase * 2.0 - 1.0;
                        let saw_hi = v.phase2 * 2.0 - 1.0;
                        let raw = 0.45 * saw_lo + 0.55 * saw_hi;
                        let filtered = v.filter.process(raw, 420.0, 0.85, sr, FilterKind::Low);
                        let env = 0.42 * vel * (0.001_f32).powf((t / dur.max(0.02)).clamp(0.0, 1.0));
                        filtered * env
                    }
                    VoiceKind::Hat { vel } => {
                        let hp = v.filter.process(noise, 8000.0, 0.8, sr, FilterKind::High);
                        let env = vel * (0.001_f32).powf((t / 0.06).clamp(0.0, 1.0));
                        hp * env
                    }
                    VoiceKind::Snare { vel } => {
                        let bp = v.filter.process(noise, 2200.0, 1.1, sr, FilterKind::Band);
                        v.phase = (v.phase + 185.0 * dt).fract();
                        let body = (v.phase * TAU).sin() * (-t / 0.035).exp() * 0.35;
                        let env = vel * (0.001_f32).powf((t / 0.15).clamp(0.0, 1.0));
                        bp * env + body * vel
                    }
                    VoiceKind::Riser { dur } => {
                        let prog = (t / dur.max(0.1)).clamp(0.0, 1.0);
                        let cutoff = 400.0 * (9000.0_f32 / 400.0).powf(prog);
                        let hp = v.filter.process(noise, cutoff, 1.25, sr, FilterKind::High);
                        let gain = 0.02 + 0.56 * prog;
                        hp * gain
                    }
                    VoiceKind::ChordLead { freq, dur } => {
                        // Detuned stereo-feel dual sawtooth chord voice for lush anime/Porter shimmer.
                        v.phase = (v.phase + freq * dt).fract();
                        v.phase2 = (v.phase2 + (freq * 1.004) * dt).fract();
                        let saw = ((v.phase * 2.0 - 1.0) + (v.phase2 * 2.0 - 1.0)) * 0.5;
                        let lp = v.filter.process(saw, 3600.0, 0.75, sr, FilterKind::Low);
                        let env = 0.068 * (0.001_f32).powf((t / dur.max(0.02)).clamp(0.0, 1.0));
                        lp * env
                    }
                };

                v.age += dt;
                mix += s_val;
                i += 1;
            }

            // Soft musical analog-style master bus limiter (`tanh` saturation, zero digital clipping).
            *sample_out = (mix * 0.88).tanh();
        }
    }
}

// ============================================================================
// `cpal` Device Discovery & Stream Construction (`!Send` Streams Stay on Worker)
// ============================================================================

struct OpenedCaptureStream {
    _stream: Stream,
    sample_rate: u32,
    device_id: Option<String>,
}

#[cfg(target_os = "windows")]
fn resolve_output_device(
    host: &Host,
    requested_id: Option<&str>,
) -> Result<(Device, String), AudioDspError> {
    let default_name = host.default_output_device().and_then(|d| d.name().ok());

    if let Some(req) = requested_id.map(str::trim).filter(|s| !s.is_empty() && *s != "default") {
        if let Ok(devices) = host.output_devices() {
            for (idx, dev) in devices.enumerate() {
                let name = dev
                    .name()
                    .unwrap_or_else(|_| format!("Output Device {}", idx + 1));
                let full_id = format!("loopback:{idx}:{name}");
                if full_id == req || name == req {
                    return Ok((dev, full_id));
                }
            }
        }
    }

    if let Some(dev) = host.default_output_device() {
        let name = dev
            .name()
            .unwrap_or_else(|_| "Default Output".to_string());
        // Match canonical index if possible so reported `device_id` aligns with `list_devices()`.
        if let Ok(devices) = host.output_devices() {
            for (idx, d) in devices.enumerate() {
                if d.name().ok().as_deref() == Some(name.as_str()) {
                    return Ok((dev, format!("loopback:{idx}:{name}")));
                }
            }
        }
        return Ok((dev, format!("loopback:0:{name}")));
    }

    if let Ok(mut devices) = host.output_devices() {
        if let Some(dev) = devices.next() {
            let name = dev
                .name()
                .ok()
                .or(default_name)
                .unwrap_or_else(|| "Output Device 1".to_string());
            return Ok((dev, format!("loopback:0:{name}")));
        }
    }

    Err(AudioDspError::NoDeviceAvailable("loopback/output"))
}

#[cfg(not(target_os = "windows"))]
fn is_virtual_loopback_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    // Avoid false-matching Linux default ALSA `"pipewire"` / `"pulse"` microphone inputs;
    // require explicit monitor / loopback / virtual cable device markers!
    lower.contains("blackhole")
        || lower.contains("loopback")
        || lower.contains("soundflower")
        || lower.contains("vb-cable")
        || lower.contains("monitor")
        || lower.contains("stereo mix")
        || lower.contains("what u hear")
}

#[cfg(not(target_os = "windows"))]
fn resolve_non_windows_loopback_device(
    host: &Host,
    requested_id: Option<&str>,
) -> Result<(Device, String), AudioDspError> {
    if let Some(req) = requested_id.map(str::trim).filter(|s| !s.is_empty() && *s != "default") {
        if let Ok(devices) = host.input_devices() {
            for (idx, dev) in devices.enumerate() {
                let name = dev
                    .name()
                    .unwrap_or_else(|_| format!("Input Device {}", idx + 1));
                let loop_id = format!("loopback:{idx}:{name}");
                let in_id = format!("input:{idx}:{name}");
                if loop_id == req || in_id == req || name == req {
                    return Ok((dev, loop_id));
                }
            }
        }
    }

    // Auto-prefer virtual loopback / monitor buses on macOS (BlackHole/Soundflower) & Linux (PipeWire/Pulse monitor)
    if let Ok(devices) = host.input_devices() {
        for (idx, dev) in devices.enumerate() {
            let name = dev
                .name()
                .unwrap_or_else(|_| format!("Input Device {}", idx + 1));
            if is_virtual_loopback_name(&name) {
                return Ok((dev, format!("loopback:{idx}:{name}")));
            }
        }
    }

    // Graceful fallback to default input device so audio capture still works out of the box
    if let Some(dev) = host.default_input_device() {
        let name = dev.name().unwrap_or_else(|_| "Default Input".to_string());
        return Ok((dev, format!("loopback:0:{name}")));
    }

    Err(AudioDspError::NoDeviceAvailable(
        "loopback (install BlackHole on macOS or select a PipeWire/Pulse monitor on Linux)",
    ))
}

fn resolve_input_device(
    host: &Host,
    requested_id: Option<&str>,
) -> Result<(Device, String), AudioDspError> {
    if let Some(req) = requested_id.map(str::trim).filter(|s| !s.is_empty() && *s != "default") {
        if let Ok(devices) = host.input_devices() {
            for (idx, dev) in devices.enumerate() {
                let name = dev
                    .name()
                    .unwrap_or_else(|_| format!("Input Device {}", idx + 1));
                let full_id = format!("input:{idx}:{name}");
                if full_id == req || name == req {
                    return Ok((dev, full_id));
                }
            }
        }
    }

    if let Some(dev) = host.default_input_device() {
        let name = dev.name().unwrap_or_else(|_| "Default Input".to_string());
        if let Ok(devices) = host.input_devices() {
            for (idx, d) in devices.enumerate() {
                if d.name().ok().as_deref() == Some(name.as_str()) {
                    return Ok((dev, format!("input:{idx}:{name}")));
                }
            }
        }
        return Ok((dev, format!("input:0:{name}")));
    }

    if let Ok(mut devices) = host.input_devices() {
        if let Some(dev) = devices.next() {
            let name = dev
                .name()
                .unwrap_or_else(|_| "Input Device 1".to_string());
            return Ok((dev, format!("input:0:{name}")));
        }
    }

    Err(AudioDspError::NoDeviceAvailable("input"))
}

fn build_capture_stream_from_config(
    device: &Device,
    supported: SupportedStreamConfig,
    capture: Arc<Mutex<CaptureRing>>,
) -> Result<(Stream, u32), AudioDspError> {
    let sample_format = supported.sample_format();
    let config: StreamConfig = supported.into();
    let sample_rate = config.sample_rate.0;
    let channels = (config.channels as usize).max(1);
    let err_fn = move |_err: cpal::StreamError| {
        // Transient audio device glitches are absorbed gracefully so live VJ visuals keep running.
    };

    let stream = match sample_format {
        SampleFormat::F32 => device
            .build_input_stream(
                &config,
                move |data: &[f32], _: &cpal::InputCallbackInfo| {
                    let mut ring = capture.lock();
                    ring.mark_callback();
                    let inv_ch = 1.0 / (channels as f32);
                    for frame in data.chunks_exact(channels) {
                        let mut sum = 0.0_f32;
                        for &s in frame {
                            sum += s;
                        }
                        ring.push_mono(sum * inv_ch);
                    }
                },
                err_fn,
                None,
            )
            .map_err(|e| AudioDspError::BuildStream(e.to_string()))?,
        SampleFormat::I16 => device
            .build_input_stream(
                &config,
                move |data: &[i16], _: &cpal::InputCallbackInfo| {
                    let mut ring = capture.lock();
                    ring.mark_callback();
                    let inv_ch = 1.0 / (channels as f32);
                    for frame in data.chunks_exact(channels) {
                        let mut sum = 0.0_f32;
                        for &s in frame {
                            sum += f32::from(s) / 32_768.0;
                        }
                        ring.push_mono(sum * inv_ch);
                    }
                },
                err_fn,
                None,
            )
            .map_err(|e| AudioDspError::BuildStream(e.to_string()))?,
        SampleFormat::U16 => device
            .build_input_stream(
                &config,
                move |data: &[u16], _: &cpal::InputCallbackInfo| {
                    let mut ring = capture.lock();
                    ring.mark_callback();
                    let inv_ch = 1.0 / (channels as f32);
                    for frame in data.chunks_exact(channels) {
                        let mut sum = 0.0_f32;
                        for &s in frame {
                            sum += (f32::from(s) - 32_768.0) / 32_768.0;
                        }
                        ring.push_mono(sum * inv_ch);
                    }
                },
                err_fn,
                None,
            )
            .map_err(|e| AudioDspError::BuildStream(e.to_string()))?,
        SampleFormat::I32 => device
            .build_input_stream(
                &config,
                move |data: &[i32], _: &cpal::InputCallbackInfo| {
                    let mut ring = capture.lock();
                    ring.mark_callback();
                    let inv_ch = 1.0 / (channels as f32);
                    const INV_I32: f32 = 1.0 / 2_147_483_648.0;
                    for frame in data.chunks_exact(channels) {
                        let mut sum = 0.0_f32;
                        for &s in frame {
                            sum += (s as f32) * INV_I32;
                        }
                        ring.push_mono(sum * inv_ch);
                    }
                },
                err_fn,
                None,
            )
            .map_err(|e| AudioDspError::BuildStream(e.to_string()))?,
        SampleFormat::F64 => device
            .build_input_stream(
                &config,
                move |data: &[f64], _: &cpal::InputCallbackInfo| {
                    let mut ring = capture.lock();
                    ring.mark_callback();
                    let inv_ch = 1.0 / (channels as f32);
                    for frame in data.chunks_exact(channels) {
                        let mut sum = 0.0_f32;
                        for &s in frame {
                            sum += s as f32;
                        }
                        ring.push_mono(sum * inv_ch);
                    }
                },
                err_fn,
                None,
            )
            .map_err(|e| AudioDspError::BuildStream(e.to_string()))?,
        other => return Err(AudioDspError::UnsupportedSampleFormat(other)),
    };

    stream
        .play()
        .map_err(|e| AudioDspError::PlayStream(e.to_string()))?;

    Ok((stream, sample_rate))
}

/// Optionally opens the default output device to play the procedural Demo beat when `demo_audible`
/// is toggled on, feeding generated mono samples directly into `capture` at hardware `out_sr` so
/// audible output and visual DSP remain 100% sample-accurate. Returns `None` on headless machines.
fn try_build_demo_output_stream(
    host: &Host,
    demo_audible: Arc<AtomicBool>,
    capture: Arc<Mutex<CaptureRing>>,
) -> Option<(Stream, u32)> {
    let device = host.default_output_device()?;
    let supported = device.default_output_config().ok()?;
    let sample_format = supported.sample_format();
    let config: StreamConfig = supported.into();
    let out_sr = config.sample_rate.0.max(8_000);
    let channels = (config.channels as usize).max(1);

    let mut synth = DemoSynthesizer::new(out_sr);
    let mut mono_scratch = [0.0_f32; 1];
    let mut smooth_gain = if demo_audible.load(Ordering::Relaxed) {
        0.8_f32
    } else {
        0.0_f32
    };
    let gain_alpha = 1.0 - (-1.0 / (0.02 * out_sr as f32)).exp();
    let err_fn = move |_err: cpal::StreamError| {};

    let stream_res = match sample_format {
        SampleFormat::F32 => device.build_output_stream(
            &config,
            move |data: &mut [f32], _: &cpal::OutputCallbackInfo| {
                let target = if demo_audible.load(Ordering::Relaxed) {
                    0.8_f32
                } else {
                    0.0_f32
                };
                let mut ring = capture.lock();
                ring.mark_callback();
                for frame in data.chunks_exact_mut(channels) {
                    synth.render(&mut mono_scratch);
                    ring.push_mono(mono_scratch[0]);
                    smooth_gain += (target - smooth_gain) * gain_alpha;
                    let out_val = if smooth_gain > 1e-4 {
                        mono_scratch[0] * smooth_gain
                    } else {
                        0.0
                    };
                    frame.fill(out_val);
                }
            },
            err_fn,
            None,
        ),
        SampleFormat::I16 => device.build_output_stream(
            &config,
            move |data: &mut [i16], _: &cpal::OutputCallbackInfo| {
                let target = if demo_audible.load(Ordering::Relaxed) {
                    0.8_f32
                } else {
                    0.0_f32
                };
                let mut ring = capture.lock();
                ring.mark_callback();
                for frame in data.chunks_exact_mut(channels) {
                    synth.render(&mut mono_scratch);
                    ring.push_mono(mono_scratch[0]);
                    smooth_gain += (target - smooth_gain) * gain_alpha;
                    let s = if smooth_gain > 1e-4 {
                        (mono_scratch[0] * smooth_gain).clamp(-1.0, 1.0)
                    } else {
                        0.0
                    };
                    let pcm = (s * 32_767.0) as i16;
                    frame.fill(pcm);
                }
            },
            err_fn,
            None,
        ),
        SampleFormat::U16 => device.build_output_stream(
            &config,
            move |data: &mut [u16], _: &cpal::OutputCallbackInfo| {
                let target = if demo_audible.load(Ordering::Relaxed) {
                    0.8_f32
                } else {
                    0.0_f32
                };
                let mut ring = capture.lock();
                ring.mark_callback();
                for frame in data.chunks_exact_mut(channels) {
                    synth.render(&mut mono_scratch);
                    ring.push_mono(mono_scratch[0]);
                    smooth_gain += (target - smooth_gain) * gain_alpha;
                    let s = if smooth_gain > 1e-4 {
                        (mono_scratch[0] * smooth_gain).clamp(-1.0, 1.0)
                    } else {
                        0.0
                    };
                    let pcm = ((s * 0.5 + 0.5) * 65_535.0) as u16;
                    frame.fill(pcm);
                }
            },
            err_fn,
            None,
        ),
        _ => return None,
    };

    let stream = stream_res.ok()?;
    stream.play().ok()?;
    Some((stream, out_sr))
}

// ============================================================================
// Worker Thread & `Send + Sync` `AudioEngineManager`
// ============================================================================

struct HandshakeSuccess {
    sample_rate: u32,
    backend: String,
    device_id: Option<String>,
}

struct WorkerContext {
    sink: SharedDspSink,
    mode: AudioMode,
    requested_device: Option<String>,
    run_epoch: Instant,
    stop_flag: Arc<AtomicBool>,
    demo_audible: Arc<AtomicBool>,
    genre_profile: Arc<AtomicU8>,
    tap_queue: Arc<Mutex<Vec<f64>>>,
    handshake_tx: mpsc::SyncSender<Result<HandshakeSuccess, String>>,
}

struct ManagerInner {
    stop_flag: Arc<AtomicBool>,
    demo_audible: Arc<AtomicBool>,
    tap_queue: Arc<Mutex<Vec<f64>>>,
    run_epoch: Instant,
    join_handle: Option<JoinHandle<()>>,
    status: AudioEngineStatus,
}

/// Thread-safe (`Send + Sync`) native audio & DSP lifecycle manager for Tauri state.
///
/// All `!Send` `cpal::Stream` handles remain strictly confined to the dedicated `"kagura-dsp"`
/// worker thread, while control commands communicate via atomics and `parking_lot::Mutex` queues.
pub struct AudioEngineManager {
    genre_profile: Arc<AtomicU8>,
    inner: Mutex<ManagerInner>,
}

const _: fn() = || {
    fn assert_send_sync<T: Send + Sync>() {}
    assert_send_sync::<AudioEngineManager>();
};

impl Default for AudioEngineManager {
    fn default() -> Self {
        Self::new()
    }
}

impl AudioEngineManager {
    pub fn new() -> Self {
        let backend = cpal::default_host().id().name().to_string();
        Self {
            genre_profile: Arc::new(AtomicU8::new(AiGenreProfile::Melodic.to_u8())),
            inner: Mutex::new(ManagerInner {
                stop_flag: Arc::new(AtomicBool::new(false)),
                demo_audible: Arc::new(AtomicBool::new(false)),
                tap_queue: Arc::new(Mutex::new(Vec::new())),
                run_epoch: Instant::now(),
                join_handle: None,
                status: AudioEngineStatus {
                    running: false,
                    mode: None,
                    device_id: None,
                    sample_rate: DEMO_SAMPLE_RATE,
                    backend,
                },
            }),
        }
    }

    pub fn list_devices(&self) -> Result<Vec<AudioDeviceInfo>, String> {
        let host = cpal::default_host();
        let default_out_name = host.default_output_device().and_then(|d| d.name().ok());
        let default_in_name = host.default_input_device().and_then(|d| d.name().ok());

        let mut list = Vec::new();
        let mut any_enumerated = false;
        let mut last_err: Option<String> = None;

        #[cfg(target_os = "windows")]
        match host.output_devices() {
            Ok(devices) => {
                any_enumerated = true;
                for (idx, dev) in devices.enumerate() {
                    let name = dev
                        .name()
                        .unwrap_or_else(|_| format!("Output Device {}", idx + 1));
                    let is_default = default_out_name.as_deref() == Some(name.as_str());
                    list.push(AudioDeviceInfo {
                        id: format!("loopback:{idx}:{name}"),
                        label: name,
                        kind: "loopback".to_string(),
                        is_default,
                    });
                }
            }
            Err(e) => {
                last_err = Some(e.to_string());
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = default_out_name;
            match host.input_devices() {
                Ok(devices) => {
                    any_enumerated = true;
                    let mut found_virtual_default = false;
                    let mut loopback_entries = Vec::new();
                    for (idx, dev) in devices.enumerate() {
                        let name = dev
                            .name()
                            .unwrap_or_else(|_| format!("Input Device {}", idx + 1));
                        let is_virt = is_virtual_loopback_name(&name);
                        let is_def = if is_virt && !found_virtual_default {
                            found_virtual_default = true;
                            true
                        } else {
                            false
                        };
                        loopback_entries.push(AudioDeviceInfo {
                            id: format!("loopback:{idx}:{name}"),
                            label: name,
                            kind: "loopback".to_string(),
                            is_default: is_def,
                        });
                    }
                    if !found_virtual_default {
                        for entry in &mut loopback_entries {
                            if default_in_name.as_deref() == Some(entry.label.as_str()) {
                                entry.is_default = true;
                                break;
                            }
                        }
                    }
                    list.extend(loopback_entries);
                }
                Err(e) => {
                    last_err = Some(e.to_string());
                }
            }
        }

        match host.input_devices() {
            Ok(devices) => {
                any_enumerated = true;
                for (idx, dev) in devices.enumerate() {
                    let name = dev
                        .name()
                        .unwrap_or_else(|_| format!("Input Device {}", idx + 1));
                    let is_default = default_in_name.as_deref() == Some(name.as_str());
                    list.push(AudioDeviceInfo {
                        id: format!("input:{idx}:{name}"),
                        label: name,
                        kind: "input".to_string(),
                        is_default,
                    });
                }
            }
            Err(e) => {
                if last_err.is_none() {
                    last_err = Some(e.to_string());
                }
            }
        }

        if !any_enumerated {
            if let Some(err) = last_err {
                return Err(AudioDspError::DeviceEnumeration(err).to_string());
            }
        }

        Ok(list)
    }

    pub fn start(
        &self,
        sink: SharedDspSink,
        mode: AudioMode,
        device_id: Option<String>,
        demo_audible: bool,
    ) -> Result<AudioEngineStatus, String> {
        // Cleanly stop and join any previous worker thread so streams never overlap or leak.
        self.stop();

        let stop_flag = Arc::new(AtomicBool::new(false));
        let audible_flag = Arc::new(AtomicBool::new(demo_audible));
        let tap_queue = Arc::new(Mutex::new(Vec::<f64>::with_capacity(8)));
        let run_epoch = Instant::now();

        let worker_stop = Arc::clone(&stop_flag);
        let worker_audible = Arc::clone(&audible_flag);
        let worker_profile = Arc::clone(&self.genre_profile);
        let worker_taps = Arc::clone(&tap_queue);
        let requested_device = device_id.clone();

        let (tx, rx) = mpsc::sync_channel::<Result<HandshakeSuccess, String>>(1);

        let worker_ctx = WorkerContext {
            sink,
            mode,
            requested_device,
            run_epoch,
            stop_flag: worker_stop,
            demo_audible: worker_audible,
            genre_profile: worker_profile,
            tap_queue: worker_taps,
            handshake_tx: tx,
        };

        let handle = thread::Builder::new()
            .name("kagura-dsp".into())
            .spawn(move || {
                run_dsp_worker(worker_ctx);
            })
            .map_err(|e| AudioDspError::ThreadSpawn(e.to_string()).to_string())?;

        let handshake = match rx.recv_timeout(Duration::from_secs(6)) {
            Ok(Ok(ok)) => ok,
            Ok(Err(err_msg)) => {
                stop_flag.store(true, Ordering::SeqCst);
                let _ = handle.join();
                return Err(err_msg);
            }
            Err(recv_err) => {
                stop_flag.store(true, Ordering::SeqCst);
                let _ = handle.join();
                return Err(AudioDspError::Handshake(recv_err.to_string()).to_string());
            }
        };

        let status = AudioEngineStatus {
            running: true,
            mode: Some(mode),
            device_id: handshake.device_id.or(device_id),
            sample_rate: handshake.sample_rate,
            backend: handshake.backend,
        };

        let mut inner = self.inner.lock();
        inner.stop_flag = stop_flag;
        inner.demo_audible = audible_flag;
        inner.tap_queue = tap_queue;
        inner.run_epoch = run_epoch;
        inner.join_handle = Some(handle);
        inner.status = status.clone();

        Ok(status)
    }

    pub fn stop(&self) {
        let (stop_flag, handle) = {
            let mut inner = self.inner.lock();
            inner.status.running = false;
            inner.status.mode = None;
            inner.status.device_id = None;
            (Arc::clone(&inner.stop_flag), inner.join_handle.take())
        };

        stop_flag.store(true, Ordering::SeqCst);
        if let Some(h) = handle {
            let _ = h.join();
        }
    }

    pub fn tap_tempo(&self) {
        let inner = self.inner.lock();
        if !inner.status.running {
            return;
        }
        let now = inner.run_epoch.elapsed().as_secs_f64();
        let mut taps = inner.tap_queue.lock();
        taps.push(now);
    }

    pub fn set_demo_audible(&self, audible: bool) {
        let inner = self.inner.lock();
        inner.demo_audible.store(audible, Ordering::Relaxed);
    }

    /// Updates the real-time AI genre profile (`Melodic`, `EdmHard`, `Ambient`) at zero lock cost.
    pub fn set_genre_profile(&self, profile: AiGenreProfile) {
        self.genre_profile.store(profile.to_u8(), Ordering::Relaxed);
    }

    pub fn genre_profile_atom(&self) -> Arc<AtomicU8> {
        Arc::clone(&self.genre_profile)
    }
}

impl Drop for AudioEngineManager {
    fn drop(&mut self) {
        self.stop();
    }
}

fn run_dsp_worker(ctx: WorkerContext) {
    let WorkerContext {
        sink,
        mode,
        requested_device,
        run_epoch,
        stop_flag,
        demo_audible,
        genre_profile,
        tap_queue,
        handshake_tx,
    } = ctx;
    let host = cpal::default_host();
    let backend = host.id().name().to_string();
    let capture = Arc::new(Mutex::new(CaptureRing::new()));

    // Keep `!Send` cpal::Stream alive on this worker thread for the entire session!
    let (_capture_guard, _demo_out_guard, mut demo_synth, sample_rate) = match mode {
        AudioMode::Loopback => {
            #[cfg(target_os = "windows")]
            let init_res = resolve_output_device(&host, requested_device.as_deref()).and_then(
                |(dev, resolved_id)| {
                    let supported = dev
                        .default_output_config()
                        .map_err(|e| AudioDspError::StreamConfig(e.to_string()))?;
                    let (stream, sr) =
                        build_capture_stream_from_config(&dev, supported, Arc::clone(&capture))?;
                    Ok(OpenedCaptureStream {
                        _stream: stream,
                        sample_rate: sr,
                        device_id: Some(resolved_id),
                    })
                },
            );
            #[cfg(not(target_os = "windows"))]
            let init_res = resolve_non_windows_loopback_device(&host, requested_device.as_deref()).and_then(
                |(dev, resolved_id)| {
                    let supported = dev
                        .default_input_config()
                        .map_err(|e| AudioDspError::StreamConfig(e.to_string()))?;
                    let (stream, sr) =
                        build_capture_stream_from_config(&dev, supported, Arc::clone(&capture))?;
                    Ok(OpenedCaptureStream {
                        _stream: stream,
                        sample_rate: sr,
                        device_id: Some(resolved_id),
                    })
                },
            );
            match init_res {
                Ok(opened) => {
                    let sr = opened.sample_rate;
                    let _ = handshake_tx.send(Ok(HandshakeSuccess {
                        sample_rate: sr,
                        backend,
                        device_id: opened.device_id.clone(),
                    }));
                    (Some(opened), None, None, sr)
                }
                Err(e) => {
                    let _ = handshake_tx.send(Err(e.to_string()));
                    return;
                }
            }
        }
        AudioMode::External => {
            let init_res = resolve_input_device(&host, requested_device.as_deref()).and_then(
                |(dev, resolved_id)| {
                    let supported = dev
                        .default_input_config()
                        .map_err(|e| AudioDspError::StreamConfig(e.to_string()))?;
                    let (stream, sr) =
                        build_capture_stream_from_config(&dev, supported, Arc::clone(&capture))?;
                    Ok(OpenedCaptureStream {
                        _stream: stream,
                        sample_rate: sr,
                        device_id: Some(resolved_id),
                    })
                },
            );
            match init_res {
                Ok(opened) => {
                    let sr = opened.sample_rate;
                    let _ = handshake_tx.send(Ok(HandshakeSuccess {
                        sample_rate: sr,
                        backend,
                        device_id: opened.device_id.clone(),
                    }));
                    (Some(opened), None, None, sr)
                }
                Err(e) => {
                    let _ = handshake_tx.send(Err(e.to_string()));
                    return;
                }
            }
        }
        AudioMode::Demo => {
            if let Some((out_stream, out_sr)) =
                try_build_demo_output_stream(&host, Arc::clone(&demo_audible), Arc::clone(&capture))
            {
                let _ = handshake_tx.send(Ok(HandshakeSuccess {
                    sample_rate: out_sr,
                    backend,
                    device_id: Some("demo:procedural-128bpm".to_string()),
                }));
                (None, Some(out_stream), None, out_sr)
            } else {
                let synth = DemoSynthesizer::new(DEMO_SAMPLE_RATE);
                let _ = handshake_tx.send(Ok(HandshakeSuccess {
                    sample_rate: DEMO_SAMPLE_RATE,
                    backend,
                    device_id: Some("demo:procedural-128bpm".to_string()),
                }));
                (None, None, Some(synth), DEMO_SAMPLE_RATE)
            }
        }
    };

    let mut dsp = DspProcessor::new(sample_rate, mode);
    dsp.set_genre_profile(AiGenreProfile::from_u8(
        genre_profile.load(Ordering::Relaxed),
    ));
    let mut drain_buf = Vec::<f32>::with_capacity(2048);
    let mut demo_buf = Vec::<f32>::with_capacity(2048);
    let mut demo_sample_carry = 0.0_f64;
    let mut last_process_t = run_epoch.elapsed().as_secs_f64();
    let mut last_synth_t = last_process_t;
    let mut last_emit = Instant::now()
        .checked_sub(Duration::from_millis(25))
        .unwrap_or_else(Instant::now);
    let mut has_pending_samples = false;

    while !stop_flag.load(Ordering::Relaxed) {
        let tick_start = Instant::now();
        let now = run_epoch.elapsed().as_secs_f64();

        // Apply any queued manual tap-tempo timestamps immediately.
        let mut tapped = false;
        {
            let mut taps = tap_queue.lock();
            for tap_t in taps.drain(..) {
                dsp.tap_tempo(tap_t);
                tapped = true;
            }
        }

        let should_emit = if let Some(synth) = demo_synth.as_mut() {
            let synth_dt = (now - last_synth_t).clamp(0.001, 0.1);
            last_synth_t = now;
            let exact_samples = synth_dt * f64::from(sample_rate) + demo_sample_carry;
            let count = exact_samples.floor() as usize;
            demo_sample_carry = exact_samples - (count as f64);
            let n = count.clamp(1, FFT_SIZE * 2);
            demo_buf.resize(n, 0.0);
            synth.render(&mut demo_buf);
            dsp.push_samples(&demo_buf);
            true
        } else {
            let last_cb = capture.lock().drain_into(&mut drain_buf);
            let since_emit = last_emit.elapsed();

            if !drain_buf.is_empty() {
                dsp.push_samples(&drain_buf);
                has_pending_samples = true;
            } else if mode == AudioMode::Demo
                && last_cb.is_none()
                && run_epoch.elapsed() > Duration::from_millis(200)
            {
                // Self-healing fallback if an OS output sink accepted play() but never fires callbacks.
                let mut fallback = DemoSynthesizer::new(sample_rate);
                let init_n = ((0.016 * f64::from(sample_rate)).round() as usize).clamp(64, FFT_SIZE);
                demo_buf.resize(init_n, 0.0);
                fallback.render(&mut demo_buf);
                dsp.push_samples(&demo_buf);
                last_synth_t = now;
                demo_synth = Some(fallback);
                has_pending_samples = true;
            } else {
                // Windows WASAPI loopback pauses firing callbacks when zero desktop apps play audio!
                // Feed silent zeros after 60ms without callbacks (throttled to ~60Hz / >= 15ms).
                let timed_out = match last_cb {
                    Some(t) => t.elapsed() > WASAPI_SILENCE_TIMEOUT,
                    None => run_epoch.elapsed() > WASAPI_SILENCE_TIMEOUT,
                };
                if timed_out && since_emit >= SILENCE_EMIT_INTERVAL {
                    let silent_dt = (now - last_process_t).clamp(0.001, 0.1);
                    let silent_n =
                        ((silent_dt * f64::from(sample_rate)).round() as usize).clamp(64, FFT_SIZE);
                    dsp.push_zeros(silent_n);
                    has_pending_samples = true;
                }
            }

            tapped || (has_pending_samples && since_emit >= MIN_EMIT_INTERVAL)
        };

        if should_emit {
            let dt = (now - last_process_t).clamp(0.001, 0.1);
            last_process_t = now;
            last_emit = Instant::now();
            has_pending_samples = false;

            // Sync zero-lock AI genre profile atomic before evaluating DSP & mood classification.
            dsp.set_genre_profile(AiGenreProfile::from_u8(
                genre_profile.load(Ordering::Relaxed),
            ));

            let frame = dsp.process(now, dt);
            *sink.lock() = frame;
        }

        let target_interval = if demo_synth.is_some() {
            DEMO_FALLBACK_TICK_INTERVAL
        } else {
            DSP_TICK_INTERVAL
        };
        let elapsed = tick_start.elapsed();
        if let Some(rem) = target_interval.checked_sub(elapsed) {
            thread::sleep(rem);
        }
    }
}

// ============================================================================
// Unit Tests
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_should_produce_near_zero_energy_and_pulse() {
        let sr = 48_000_u32;
        let dt = 1.0 / 60.0;
        let samples_per_tick = (sr as f64 * dt).round() as usize;
        let silence = vec![0.0_f32; samples_per_tick];

        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let mut last_frame = None;

        for step in 1..=60 {
            let now = step as f64 * dt;
            last_frame = Some(dsp.process_samples(&silence, now, dt));
        }

        let frame = last_frame.expect("at least one DSP frame should be produced");
        assert!(
            frame.energy < 0.01 && frame.beat_pulse < 0.01,
            "expected near-zero energy ({}) and beat_pulse ({}) on digital silence",
            frame.energy,
            frame.beat_pulse
        );
        assert!(
            frame.sub < 0.01 && frame.kick < 0.01 && frame.presence < 0.01,
            "expected all frequency bands near zero on silence"
        );
    }

    #[test]
    fn band_analyzer_should_isolate_sub_and_presence_sine_waves() {
        let sr = 48_000_u32;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;

        // 1. Pure 40Hz sub-bass sine wave
        let mut dsp_sub = DspProcessor::new(sr, AudioMode::External);
        let mut phase = 0.0_f32;
        let mut sub_frame = None;
        for step in 1..=60 {
            let chunk: Vec<f32> = (0..n)
                .map(|_| {
                    let s = 0.8 * (phase * TAU).sin();
                    phase = (phase + 40.0 / sr as f32).fract();
                    s
                })
                .collect();
            sub_frame = Some(dsp_sub.process_samples(&chunk, step as f64 * dt, dt));
        }
        let sub_f = sub_frame.expect("sub sine test frame");
        assert!(
            sub_f.sub > 0.65 && sub_f.presence < 0.05,
            "40Hz sine should excite sub ({}) while keeping presence ({}) near zero",
            sub_f.sub,
            sub_f.presence
        );

        // 2. Pure 6000Hz presence sine wave
        let mut dsp_pres = DspProcessor::new(sr, AudioMode::External);
        let mut phase_hi = 0.0_f32;
        let mut pres_frame = None;
        for step in 1..=60 {
            let chunk: Vec<f32> = (0..n)
                .map(|_| {
                    let s = 0.8 * (phase_hi * TAU).sin();
                    phase_hi = (phase_hi + 6000.0 / sr as f32).fract();
                    s
                })
                .collect();
            pres_frame = Some(dsp_pres.process_samples(&chunk, step as f64 * dt, dt));
        }
        let pres_f = pres_frame.expect("presence sine test frame");
        assert!(
            pres_f.presence > 0.65 && pres_f.sub < 0.05,
            "6000Hz sine should excite presence ({}) while keeping sub ({}) near zero",
            pres_f.presence,
            pres_f.sub
        );
    }

    #[test]
    fn demo_synth_and_dsp_should_trigger_beat_pulses() {
        let sr = DEMO_SAMPLE_RATE;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;

        let mut synth = DemoSynthesizer::new(sr);
        // Test under External mode first to prove acoustic kick onset flux fires without Demo-mode fallback,
        // and also verify Demo mode beat counting & energy!
        let mut dsp_acoustic = DspProcessor::new(sr, AudioMode::External);
        let mut dsp_demo = DspProcessor::new(sr, AudioMode::Demo);

        let mut buf = vec![0.0_f32; n];
        let mut max_acoustic_pulse = 0.0_f32;
        let mut max_demo_pulse = 0.0_f32;
        let mut max_kick = 0.0_f32;
        let mut max_energy = 0.0_f32;
        let mut final_beat_count = 0_u64;

        // Simulate 4.0 seconds (240 frames @ 60Hz -> ~8.5 beats at 128 BPM)
        for step in 1..=240 {
            let now = step as f64 * dt;
            synth.render(&mut buf);
            let f_ac = dsp_acoustic.process_samples(&buf, now, dt);
            let f_dm = dsp_demo.process_samples(&buf, now, dt);

            max_acoustic_pulse = max_acoustic_pulse.max(f_ac.beat_pulse);
            max_demo_pulse = max_demo_pulse.max(f_dm.beat_pulse);
            max_kick = max_kick.max(f_dm.kick);
            max_energy = max_energy.max(f_dm.energy);
            final_beat_count = f_dm.beat_count;
        }

        assert!(
            max_acoustic_pulse > 0.85 && max_demo_pulse > 0.95,
            "expected strong beat pulses from Demo synthesizer (acoustic={}, demo={})",
            max_acoustic_pulse,
            max_demo_pulse
        );
        assert!(
            max_kick > 0.6 && max_energy > 0.15 && final_beat_count >= 7,
            "expected active kick ({}), energy ({}), and beat progression ({})",
            max_kick,
            max_energy,
            final_beat_count
        );
    }

    #[test]
    fn tap_tempo_should_lock_bpm_within_range() {
        let mut dsp = DspProcessor::new(48_000, AudioMode::External);
        let silence = [0.0_f32; 800];

        // 1. Tap steady 128 BPM (interval = 0.46875s)
        let iv_128 = 60.0 / 128.0;
        for i in 0..4 {
            dsp.tap_tempo(i as f64 * iv_128);
        }
        let frame_128 = dsp.process_samples(&silence, 3.0 * iv_128 + 0.016, 0.016);
        assert!(
            (frame_128.bpm - 128.0).abs() < 0.25,
            "expected BPM locked near 128.0, got {}",
            frame_128.bpm
        );

        // 2. After >2s pause, tap slow 50 BPM (1.2s interval) -> should fold up into [70, 180] (100 BPM)
        let base_slow = 10.0;
        for i in 0..4 {
            dsp.tap_tempo(base_slow + i as f64 * 1.2);
        }
        let frame_slow = dsp.process_samples(&silence, base_slow + 3.616, 0.016);
        assert!(
            (70.0..=180.0).contains(&frame_slow.bpm) && (frame_slow.bpm - 100.0).abs() < 0.25,
            "expected 50 BPM taps folded to 100.0 BPM within [70, 180], got {}",
            frame_slow.bpm
        );

        // 3. After >2s pause, tap fast 250 BPM (0.24s interval) -> should fold down into [70, 180] (125 BPM)
        let base_fast = 20.0;
        for i in 0..4 {
            dsp.tap_tempo(base_fast + i as f64 * 0.24);
        }
        let frame_fast = dsp.process_samples(&silence, base_fast + 0.736, 0.016);
        assert!(
            (70.0..=180.0).contains(&frame_fast.bpm) && (frame_fast.bpm - 125.0).abs() < 0.25,
            "expected 250 BPM taps folded to 125.0 BPM within [70, 180], got {}",
            frame_fast.bpm
        );
    }

    #[test]
    fn mood_ai_should_decimate_to_10hz_and_compute_spectral_centroid() {
        let sr = 48_000_u32;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;

        let mut dsp_bright = DspProcessor::new(sr, AudioMode::External);
        let mut dsp_dark = DspProcessor::new(sr, AudioMode::External);
        dsp_dark.set_genre_profile(AiGenreProfile::EdmHard);
        assert_eq!(dsp_dark.genre_profile(), AiGenreProfile::EdmHard);

        let mut phase_hi = 0.0_f32;
        let mut phase_lo = 0.0_f32;
        let mut last_bright = None;
        let mut last_dark = None;

        // 240 frames @ 60 Hz = 4.0 seconds -> 10 Hz decimation should evaluate ~41 times (not 240)
        for step in 1..=240 {
            let now = step as f64 * dt;
            let bright_chunk: Vec<f32> = (0..n)
                .map(|_| {
                    let s = 0.75 * (phase_hi * TAU).sin();
                    phase_hi = (phase_hi + 7500.0 / sr as f32).fract();
                    s
                })
                .collect();
            let dark_chunk: Vec<f32> = (0..n)
                .map(|_| {
                    let s = 0.75 * (phase_lo * TAU).sin();
                    phase_lo = (phase_lo + 45.0 / sr as f32).fract();
                    s
                })
                .collect();

            last_bright = Some(dsp_bright.process_samples(&bright_chunk, now, dt));
            last_dark = Some(dsp_dark.process_samples(&dark_chunk, now, dt));
        }

        let evals = dsp_bright.ai_eval_count();
        assert!(
            (36..=46).contains(&evals),
            "expected ~10 Hz decimated AI evaluations (~41 over 240 frames), got {evals}"
        );

        let fb = last_bright.expect("bright frame");
        let fd = last_dark.expect("dark frame");
        assert!(
            fb.spectral_centroid > 0.70 && fd.spectral_centroid < 0.20,
            "expected high centroid on 7.5kHz ({}) and low centroid on 45Hz ({})",
            fb.spectral_centroid,
            fd.spectral_centroid
        );
    }

    #[test]
    fn emotional_arc_should_transition_across_tension_bright_drop_and_heavy_drop() {
        let sr = 48_000_u32;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;

        let synth_multi = |freqs: &[f32], len: usize| -> Vec<f32> {
            let scale = 0.85 / (freqs.len().max(1) as f32);
            (0..len)
                .map(|idx| {
                    let t = idx as f32 / sr as f32;
                    let mut acc = 0.0_f32;
                    for &hz in freqs {
                        acc += (TAU * hz * t).sin();
                    }
                    acc * scale
                })
                .collect()
        };

        // --- Scenario A: High-frequency riser -> Tension -> Bright Melodic Drop -> EuphoricRelease ---
        let mut dsp_melodic = DspProcessor::new(sr, AudioMode::External);
        // Use exact integer-cycle frequencies per 800-sample block (6kHz = 100 cycles, 12kHz = 200 cycles)
        // so block boundaries are C1 phase-continuous with zero 60Hz click leakage into sub/kick!
        let riser_chunk = synth_multi(&[6000.0, 12_000.0], n);
        let mut now = 10.0_f64;
        let mut tension_observed = false;
        for _ in 0..160 {
            now += dt;
            let f = dsp_melodic.process_samples(&riser_chunk, now, dt);
            if f.emotional_arc == EmotionalArc::Tension {
                tension_observed = true;
            }
        }
        assert!(
            tension_observed,
            "expected EmotionalArc::Tension during high-frequency riser buildup"
        );

        // Trigger bright full-spectrum drop right between 10 Hz ticks to verify instant override
        now += dt;
        let bright_drop_win = synth_multi(&[45.0, 95.0, 2600.0, 6800.0, 11_500.0], FFT_SIZE);
        let bright_drop_frame = dsp_melodic.process_samples(&bright_drop_win, now, dt);
        assert!(
            bright_drop_frame.drop_impulse > 0.90
                && bright_drop_frame.spectral_centroid >= 0.42
                && bright_drop_frame.emotional_arc == EmotionalArc::EuphoricRelease,
            "expected bright drop -> EuphoricRelease (drop={}, centroid={}, arc={:?})",
            bright_drop_frame.drop_impulse,
            bright_drop_frame.spectral_centroid,
            bright_drop_frame.emotional_arc
        );

        // --- Scenario B: Riser -> Half-bar breath -> Dark Sub/Bass Drop -> HeavyTurn ---
        let mut dsp_heavy = DspProcessor::new(sr, AudioMode::External);
        dsp_heavy.set_genre_profile(AiGenreProfile::EdmHard);
        let mut t_heavy = 10.0_f64;
        for _ in 0..160 {
            t_heavy += dt;
            dsp_heavy.process_samples(&riser_chunk, t_heavy, dt);
        }
        let silence = vec![0.0_f32; n];
        for _ in 0..24 {
            t_heavy += dt;
            dsp_heavy.process_samples(&silence, t_heavy, dt);
        }
        t_heavy += dt;
        let dark_drop_win = synth_multi(&[42.0, 92.0, 210.0], FFT_SIZE);
        let dark_drop_frame = dsp_heavy.process_samples(&dark_drop_win, t_heavy, dt);
        assert!(
            dark_drop_frame.drop_impulse > 0.90
                && dark_drop_frame.spectral_centroid < 0.42
                && dark_drop_frame.emotional_arc == EmotionalArc::HeavyTurn,
            "expected dark sub/bass drop -> HeavyTurn (drop={}, centroid={}, arc={:?})",
            dark_drop_frame.drop_impulse,
            dark_drop_frame.spectral_centroid,
            dark_drop_frame.emotional_arc
        );
    }

    #[test]
    fn genre_profile_atomic_conversion_should_roundtrip() {
        for profile in [
            AiGenreProfile::Melodic,
            AiGenreProfile::EdmHard,
            AiGenreProfile::Ambient,
        ] {
            assert_eq!(AiGenreProfile::from_u8(profile.to_u8()), profile);
        }
        assert_eq!(AiGenreProfile::from_u8(255), AiGenreProfile::Melodic);
    }

    #[test]
    fn syncopated_kick_snare_over_loud_sustained_808_should_lock_128_bpm_and_clean_pulses() {
        let sr = 48_000_u32;
        let sr_f = sr as f32;
        let sample_dt = 1.0_f32 / sr_f;
        let frame_dt = 1.0 / 60.0;
        let n = (sr as f64 * frame_dt).round() as usize; // 800 samples per 60Hz tick
        let samples_per_step = ((60.0 / 128.0 / 4.0) * sr as f64).round() as usize; // 5625 samples

        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let mut sn_svf = SvfFilter::default();
        let mut rng_state = 0xA5A5_5A5A_u32;

        let mut sub_phase = 0.0_f32;
        let mut kick_age: Option<f32> = None;
        let mut kick_phase = 0.0_f32;
        let mut snare_age: Option<f32> = None;
        let mut snare_phase = 0.0_f32;

        let mut chunk = vec![0.0_f32; n];
        let mut sample_cursor = 0_usize;
        let mut peak_pulse = 0.0_f32;
        let mut min_interbeat_pulse = 1.0_f32;
        let mut final_frame = None;

        // 6.0 seconds = 360 frames @ 60Hz
        for frame_idx in 1..=360 {
            for slot in &mut chunk {
                if sample_cursor.is_multiple_of(samples_per_step) {
                    let step_in_bar = (sample_cursor / samples_per_step) % 16;
                    // Syncopated Anime / Future-Bass kick on beats 0 (step 0), 1.5 (step 6), and 2 (step 8)
                    if step_in_bar == 0 || step_in_bar == 6 || step_in_bar == 8 {
                        kick_age = Some(0.0);
                        kick_phase = 0.0;
                    }
                    // Snare backbeats on beats 1 (step 4) and 3 (step 12)
                    if step_in_bar == 4 || step_in_bar == 12 {
                        snare_age = Some(0.0);
                        snare_phase = 0.0;
                    }
                }
                sample_cursor += 1;

                // Continuous loud -8 dBFS (0.40 amplitude) 52 Hz 808 sub-bass sine wave
                let sub_808 = 0.40 * (sub_phase * TAU).sin();
                sub_phase = (sub_phase + 52.0 * sample_dt).fract();

                // Kick: 155Hz -> 48Hz pitch-drop punch, amplitude 0.55
                let kick_sig = if let Some(ka) = kick_age {
                    if ka < 0.24 {
                        let k_freq = if ka < 0.09 {
                            155.0 * (48.0_f32 / 155.0).powf(ka / 0.09)
                        } else {
                            48.0
                        };
                        kick_phase = (kick_phase + k_freq * sample_dt).fract();
                        let env = 0.55 * (-ka / 0.072).exp();
                        kick_age = Some(ka + sample_dt);
                        (kick_phase * TAU).sin() * env
                    } else {
                        kick_age = None;
                        0.0
                    }
                } else {
                    0.0
                };

                // Snare: 220Hz body + 2800Hz band-passed noise burst, amplitude 0.48
                let snare_sig = if let Some(sa) = snare_age {
                    if sa < 0.18 {
                        rng_state ^= rng_state << 13;
                        rng_state ^= rng_state >> 17;
                        rng_state ^= rng_state << 5;
                        let white = (rng_state as f32 / u32::MAX as f32) * 2.0 - 1.0;
                        let bp_noise = sn_svf.process(white, 2800.0, 1.0, sr_f, FilterKind::Band);
                        snare_phase = (snare_phase + 220.0 * sample_dt).fract();
                        let body = (snare_phase * TAU).sin() * (-sa / 0.032).exp() * 0.42;
                        let burst = bp_noise * (-sa / 0.052).exp() * 0.85;
                        snare_age = Some(sa + sample_dt);
                        0.48 * (body + burst)
                    } else {
                        snare_age = None;
                        0.0
                    }
                } else {
                    0.0
                };

                *slot = (sub_808 + kick_sig + snare_sig).clamp(-1.0, 1.0);
            }

            let now = frame_idx as f64 * frame_dt;
            let f = dsp.process_samples(&chunk, now, frame_dt);
            if now >= 1.0 {
                peak_pulse = peak_pulse.max(f.beat_pulse);
                min_interbeat_pulse = min_interbeat_pulse.min(f.beat_pulse);
            }
            final_frame = Some(f);
        }

        let end_f = final_frame.expect("6.0s syncopated 808 drum test frame");
        assert!(
            (end_f.bpm - 128.0).abs() <= 2.0,
            "expected syncopated kick+snare over 808 to lock 128.0 +/- 2.0 BPM, got {}",
            end_f.bpm
        );
        assert!(
            peak_pulse > 0.80 && min_interbeat_pulse < 0.25,
            "expected crisp drum peak_pulse > 0.80 ({}) and inter-beat decay < 0.25 ({}) over continuous 808",
            peak_pulse,
            min_interbeat_pulse
        );
    }

    #[test]
    fn loud_melodic_pad_without_drums_should_never_fire_fake_beat_pulses() {
        let sr = 48_000_u32;
        let sr_f = sr as f32;
        let sample_dt = 1.0_f32 / sr_f;
        let frame_dt = 1.0 / 60.0;
        let n = (sr as f64 * frame_dt).round() as usize;

        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        const PAD_FREQS: [f32; 4] = [220.0, 277.18, 329.63, 440.0];
        let mut phases = [0.0_f32; 4];
        let mut chunk = vec![0.0_f32; n];
        let mut sample_idx = 0_usize;

        let mut min_energy_after_1s = 1.0_f32;
        let mut max_pulse_after_1s = 0.0_f32;

        // 4.0 seconds = 240 frames @ 60Hz with slow 0.5s fade-in envelope and ZERO drums
        for frame_idx in 1..=240 {
            for slot in &mut chunk {
                let t = sample_idx as f32 * sample_dt;
                sample_idx += 1;
                let fade = (t / 0.5).clamp(0.0, 1.0);
                let mut chord_sum = 0.0_f32;
                for (ph, &hz) in phases.iter_mut().zip(PAD_FREQS.iter()) {
                    chord_sum += (*ph * TAU).sin();
                    *ph = (*ph + hz * sample_dt).fract();
                }
                *slot = 0.55 * fade * (chord_sum * 0.25);
            }

            let now = frame_idx as f64 * frame_dt;
            let f = dsp.process_samples(&chunk, now, frame_dt);
            if now > 1.0 {
                min_energy_after_1s = min_energy_after_1s.min(f.energy);
                max_pulse_after_1s = max_pulse_after_1s.max(f.beat_pulse);
            }
        }

        assert!(
            min_energy_after_1s > 0.20 && max_pulse_after_1s < 0.12,
            "expected melodic pad without drums to sustain energy > 0.20 (min={}) with beat_pulse < 0.12 (max={})",
            min_energy_after_1s,
            max_pulse_after_1s
        );
    }

    #[test]
    fn snare_clap_vocal_and_sustained_808_without_kick_must_produce_zero_beat_pulse() {
        let sr = 48_000_u32;
        let sr_f = sr as f32;
        let sample_dt = 1.0_f32 / sr_f;
        let frame_dt = 1.0 / 60.0;
        let n = (sr as f64 * frame_dt).round() as usize;

        // 1. Sharp 2.8 kHz snare/clap noise + 900 Hz / 1800 Hz vocal/synth plucks every 0.25s (NO kick!)
        let mut dsp_snare = DspProcessor::new(sr, AudioMode::Loopback);
        let mut bp_svf = SvfFilter::default();
        let mut rng_state = 0x1234_5678_u32;
        let mut ph1 = 0.0_f32;
        let mut ph2 = 0.0_f32;
        let mut chunk = vec![0.0_f32; n];
        let trigger_samples = (sr as usize) / 4; // 4 hits/sec (240 BPM eighth-notes)
        let mut sample_cursor = 0_usize;
        let mut hit_age = 0.0_f32;

        for frame_idx in 1..=180 {
            for slot in &mut chunk {
                if sample_cursor.is_multiple_of(trigger_samples) {
                    hit_age = 0.0;
                }
                sample_cursor += 1;

                rng_state ^= rng_state << 13;
                rng_state ^= rng_state >> 17;
                rng_state ^= rng_state << 5;
                let white = (rng_state as f32 / u32::MAX as f32) * 2.0 - 1.0;
                let clap = bp_svf.process(white, 2800.0, 1.0, sr_f, FilterKind::Band)
                    * (-hit_age / 0.045).exp()
                    * 0.75;
                ph1 = (ph1 + 900.0 * sample_dt).fract();
                ph2 = (ph2 + 1800.0 * sample_dt).fract();
                let pluck = ((ph1 * TAU).sin() + 0.5 * (ph2 * TAU).sin())
                    * (-hit_age / 0.060).exp()
                    * 0.35;
                hit_age += sample_dt;
                *slot = (clap + pluck).clamp(-1.0, 1.0);
            }

            let now = frame_idx as f64 * frame_dt;
            let f = dsp_snare.process_samples(&chunk, now, frame_dt);
            assert_eq!(
                f.beat_pulse, 0.0,
                "pure snare/clap/vocal pluck at t={now:.3}s must produce exact 0.0 beat_pulse, got {}",
                f.beat_pulse
            );
            assert_eq!(
                f.kick, 0.0,
                "pure snare/clap/vocal pluck at t={now:.3}s must produce exact 0.0 kick, got {}",
                f.kick
            );
            assert_eq!(
                f.bass, 0.0,
                "pure snare/clap/vocal pluck at t={now:.3}s must produce exact 0.0 bass, got {}",
                f.bass
            );
            assert_eq!(
                f.sub, 0.0,
                "pure snare/clap/vocal pluck at t={now:.3}s must produce exact 0.0 sub, got {}",
                f.sub
            );
        }

        // 2. Loud sustained 52 Hz 808 sub-bass without percussive kick hits -> decays cleanly to 0.0
        let mut dsp_808 = DspProcessor::new(sr, AudioMode::Loopback);
        let mut sub_ph = 0.0_f32;
        let mut sample_idx = 0_usize;
        let mut last_808 = None;
        for frame_idx in 1..=180 {
            for slot in &mut chunk {
                let fade = ((sample_idx as f32 * sample_dt) / 0.25).clamp(0.0, 1.0);
                sample_idx += 1;
                *slot = 0.65 * fade * (sub_ph * TAU).sin();
                sub_ph = (sub_ph + 52.0 * sample_dt).fract();
            }
            let now = frame_idx as f64 * frame_dt;
            last_808 = Some(dsp_808.process_samples(&chunk, now, frame_dt));
        }
        let end_808 = last_808.expect("sustained 808 frame");
        assert!(
            end_808.sub > 0.50
                && end_808.kick > 0.05
                && end_808.kick < 0.35
                && end_808.beat_pulse < 0.25,
            "sustained 808 without kick hits must provide a smooth bass cushion without false kick spikes (sub={}, kick={}, beat_pulse={})",
            end_808.sub,
            end_808.kick,
            end_808.beat_pulse
        );
    }

    #[test]
    fn song_section_should_progress_across_intro_verse_buildup_drop_chorus_breakdown_and_outro() {
        let sr = DEMO_SAMPLE_RATE;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;

        let mut synth = DemoSynthesizer::new(sr);
        let mut dsp = DspProcessor::new(sr, AudioMode::Demo);
        let mut buf = vec![0.0_f32; n];

        let mut saw_intro = false;
        let mut saw_verse = false;
        let mut saw_buildup = false;
        let mut saw_drop = false;
        let mut saw_chorus = false;

        // 16-bar Demo cycle at 128 BPM = 30.0s (1800 frames @ 60Hz)
        let mut now = 0.0_f64;
        for _ in 1..=1800 {
            now += dt;
            synth.render(&mut buf);
            let f = dsp.process_samples(&buf, now, dt);
            match f.song_section {
                SongSection::Intro => saw_intro = true,
                SongSection::Verse => saw_verse = true,
                SongSection::Buildup => saw_buildup = true,
                SongSection::Drop => saw_drop = true,
                SongSection::Chorus => saw_chorus = true,
                _ => {}
            }
        }

        assert!(
            saw_intro && saw_verse && saw_buildup && saw_drop && saw_chorus,
            "expected Demo cycle to traverse Intro({saw_intro}) -> Verse({saw_verse}) -> Buildup({saw_buildup}) -> Drop({saw_drop}) -> Chorus({saw_chorus})"
        );

        // Next: drumless mid-energy atmospheric pad (after 26s post-drop window) -> Breakdown
        let mut pad_ph = 0.0_f32;
        let mut saw_breakdown = false;
        for _ in 0..1200 {
            now += dt;
            for slot in &mut buf {
                *slot = 0.28 * (pad_ph * TAU).sin();
                pad_ph = (pad_ph + 330.0 / sr as f32).fract();
            }
            let f = dsp.process_samples(&buf, now, dt);
            if f.song_section == SongSection::Breakdown {
                saw_breakdown = true;
            }
        }
        assert!(
            saw_breakdown,
            "expected drumless mid-energy pad after groove to enter SongSection::Breakdown"
        );

        // Next: silence-break Kick-Slam Drop directly out of quiet breakdown!
        let silence = vec![0.0_f32; n];
        for _ in 0..90 {
            now += dt;
            dsp.process_samples(&silence, now, dt);
        }
        now += dt;
        let slam_kick: Vec<f32> = (0..FFT_SIZE)
            .map(|i| {
                let t = i as f32 / sr as f32;
                let freq = if t < 0.09 {
                    155.0 * (48.0_f32 / 155.0).powf(t / 0.09)
                } else {
                    48.0
                };
                0.88 * (TAU * freq * t).sin() * (-t / 0.12).exp()
            })
            .collect();
        let slam_frame = dsp.process_samples(&slam_kick, now, dt);
        assert_eq!(
            slam_frame.song_section,
            SongSection::Drop,
            "expected post-breakdown silence-slam kick impact to trigger SongSection::Drop"
        );

        // Advance past 8s Drop window with loud Chorus energy so energy_long builds up, then fade out -> Outro
        let mut ch_ph = 0.0_f32;
        for step in 0..600 {
            now += dt;
            let kick_burst = (step % 28) == 0;
            for (idx, slot) in buf.iter_mut().enumerate() {
                let t = idx as f32 / sr as f32;
                let k = if kick_burst {
                    0.75 * (TAU * 68.0 * t).sin() * (-t / 0.012).exp()
                } else {
                    0.0
                };
                ch_ph = (ch_ph + 440.0 / sr as f32).fract();
                *slot = (k + 0.45 * (ch_ph * TAU).sin()).clamp(-1.0, 1.0);
            }
            dsp.process_samples(&buf, now, dt);
        }

        let mut saw_outro = false;
        for _ in 0..420 {
            now += dt;
            let f = dsp.process_samples(&silence, now, dt);
            if f.song_section == SongSection::Outro {
                saw_outro = true;
                break;
            }
        }
        assert!(
            saw_outro,
            "expected post-climax fade-out to enter SongSection::Outro"
        );
    }

    fn run_fixture_frames(
        dsp: &mut DspProcessor,
        start_time: f64,
        frames: usize,
        sr: u32,
        mut synth_sample: impl FnMut(usize, f32) -> f32,
    ) -> (f64, DspFrame) {
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;
        let sample_dt = 1.0_f32 / sr as f32;
        let mut chunk = vec![0.0_f32; n];
        let mut sample_idx = 0_usize;
        let mut now = start_time;
        let mut last = None;

        for _ in 0..frames {
            for slot in &mut chunk {
                *slot = synth_sample(sample_idx, sample_dt).clamp(-1.0, 1.0);
                sample_idx += 1;
            }
            now += dt;
            last = Some(dsp.process_samples(&chunk, now, dt));
        }

        (now, last.expect("at least one frame"))
    }

    fn synth_kick_envelope(age_s: f32, phase: &mut f32, sample_dt: f32, amp: f32) -> f32 {
        if age_s < 0.18 {
            let freq = if age_s < 0.08 {
                155.0 * (48.0_f32 / 155.0).powf(age_s / 0.08)
            } else {
                48.0
            };
            *phase = (*phase + freq * sample_dt).fract();
            amp * (*phase * TAU).sin() * (-age_s / 0.065).exp()
        } else {
            0.0
        }
    }

    #[test]
    fn mir_mood_2_zen_drumless_pad_converges_under_2_5s() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);

        // Prime with 2.5s of loud Action beat first so AGC & mood move off Zen, then 2.0s silence.
        let beat_samples_130 = ((60.0 / 130.0) * sr as f64).round() as usize;
        let mut k_ph = 0.0_f32;
        let mut b_ph = 0.0_f32;
        let mut h_ph = 0.0_f32;
        let (t1, prime_f) = run_fixture_frames(&mut dsp, 0.0, 150, sr, |idx, dt| {
            let pos = idx % beat_samples_130;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_ph, dt, 0.85);
            b_ph = (b_ph + 150.0 * dt).fract();
            h_ph = (h_ph + 3200.0 * dt).fract();
            k + 0.25 * (b_ph * TAU).sin() + 0.20 * (h_ph * TAU).sin()
        });
        assert_ne!(
            prime_f.suggested_mood,
            MoodId::Zen,
            "priming Action groove should move mood off Zen before testing Zen convergence"
        );
        let (t2, _) = run_fixture_frames(&mut dsp, t1, 120, sr, |_, _| 0.0);

        // Now feed drumless Zen ambient pad for <= 150 frames (2.5s) under Peak/Trough AGC
        const PAD: [f32; 4] = [220.0, 277.18, 329.63, 440.0];
        let mut ph = [0.0_f32; 4];
        let mut converged_at = None;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;
        let sample_dt = 1.0_f32 / sr as f32;
        let mut chunk = vec![0.0_f32; n];
        let mut now = t2;
        let mut sample_idx = 0_usize;
        let mut last_frame = None;
        for frame in 1..=150 {
            for slot in &mut chunk {
                let fade = ((sample_idx as f32 * sample_dt) / 0.35).clamp(0.0, 1.0);
                sample_idx += 1;
                let mut acc = 0.0_f32;
                for (p, &hz) in ph.iter_mut().zip(PAD.iter()) {
                    acc += (*p * TAU).sin();
                    *p = (*p + hz * sample_dt).fract();
                }
                *slot = 0.32 * fade * (acc * 0.25);
            }
            now += dt;
            let f = dsp.process_samples(&chunk, now, dt);
            if f.suggested_mood == MoodId::Zen && converged_at.is_none() {
                converged_at = Some(frame);
            }
            last_frame = Some(f);
        }

        let end_f = last_frame.expect("zen frame");
        assert_eq!(
            end_f.suggested_mood,
            MoodId::Zen,
            "expected drumless ambient pad to converge to Zen within 2.5s (energy={}, centroid={})",
            end_f.energy,
            end_f.spectral_centroid
        );
        assert!(converged_at.is_some());
    }

    #[test]
    fn mir_mood_2_cyberpunk_112bpm_synth_bite_converges_under_2_5s() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let beat_samples = ((60.0 / 112.0) * sr as f64).round() as usize;
        let half_beat = beat_samples / 2;
        let mut k_ph = 0.0_f32;
        let mut bass_ph = 0.0_f32;
        let mut bite_ph = 0.0_f32;
        let mut bite_ph2 = 0.0_f32;

        let (_, f) = run_fixture_frames(&mut dsp, 0.0, 150, sr, |idx, dt| {
            let pos = idx % beat_samples;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_ph, dt, 0.65);
            // Gritty sawtooth bass in 125-215 Hz band
            bass_ph = (bass_ph + 155.0 * dt).fract();
            let bass = 0.42 * (bass_ph * 2.0 - 1.0);
            // Sharp 5.2kHz synth bite stabs on 8th notes
            let stab_age = (idx % half_beat) as f32 * dt;
            bite_ph = (bite_ph + 5200.0 * dt).fract();
            bite_ph2 = (bite_ph2 + 6400.0 * dt).fract();
            let stab = 0.48
                * ((-stab_age / 0.045).exp())
                * ((bite_ph * TAU).sin() + 0.6 * (bite_ph2 * TAU).sin());
            k + bass + stab
        });

        assert_eq!(
            f.suggested_mood,
            MoodId::Cyberpunk,
            "expected 112 BPM synth bite to converge to Cyberpunk <= 150 frames (centroid={}, bpm={})",
            f.spectral_centroid,
            f.bpm
        );
    }

    #[test]
    fn mir_mood_2_action_130bpm_vinahouse_kick_dense_converges_under_2_5s() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let beat_samples = ((60.0 / 130.0) * sr as f64).round() as usize;
        let mut k_ph = 0.0_f32;
        let mut bass_ph = 0.0_f32;
        let mut mid_ph = 0.0_f32;
        let mut lead_ph = 0.0_f32;
        let mut hat_ph = 0.0_f32;

        let (_, f) = run_fixture_frames(&mut dsp, 0.0, 150, sr, |idx, dt| {
            let pos = idx % beat_samples;
            // Punchy VinaHouse kick (165 -> 58 Hz) + offbeat 150 Hz bass + 650/1850 Hz lead + offbeat 6.5 kHz hat
            let age_s = pos as f32 * dt;
            let k = if age_s < 0.14 {
                let freq = if age_s < 0.06 {
                    165.0 * (58.0_f32 / 165.0).powf(age_s / 0.06)
                } else {
                    58.0
                };
                k_ph = (k_ph + freq * dt).fract();
                0.92 * (k_ph * TAU).sin() * (-age_s / 0.05).exp()
            } else {
                0.0
            };
            let off_env = if pos > beat_samples / 2 { 0.40 } else { 0.12 };
            let hat_age = if pos >= beat_samples / 2 {
                (pos - beat_samples / 2) as f32 * dt
            } else {
                1.0
            };
            bass_ph = (bass_ph + 150.0 * dt).fract();
            mid_ph = (mid_ph + 650.0 * dt).fract();
            lead_ph = (lead_ph + 1850.0 * dt).fract();
            hat_ph = (hat_ph + 6500.0 * dt).fract();
            k + off_env * (bass_ph * TAU).sin()
                + 0.22 * (mid_ph * TAU).sin()
                + 0.24 * (lead_ph * TAU).sin()
                + 0.22 * (hat_ph * TAU).sin() * (-hat_age / 0.035).exp()
        });

        assert_eq!(
            f.suggested_mood,
            MoodId::Action,
            "expected 130 BPM VinaHouse kick-dense groove to converge to Action <= 150 frames (centroid={}, bpm={})",
            f.spectral_centroid,
            f.bpm
        );
    }

    #[test]
    fn mir_mood_2_euphoric_128bpm_supersaw_shimmer_converges_under_2_5s() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let beat_samples = ((60.0 / 128.0) * sr as f64).round() as usize;
        let mut k_ph = 0.0_f32;
        const SUPERSAW: [f32; 5] = [1320.0, 2640.0, 4800.0, 6600.0, 10200.0];
        let mut ph = [0.0_f32; 5];

        let (_, f) = run_fixture_frames(&mut dsp, 0.0, 150, sr, |idx, dt| {
            let pos = idx % beat_samples;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_ph, dt, 0.45);
            let mut saw_sum = 0.0_f32;
            for (p, &hz) in ph.iter_mut().zip(SUPERSAW.iter()) {
                saw_sum += (*p * TAU).sin();
                *p = (*p + hz * dt).fract();
            }
            k + 0.55 * (saw_sum * 0.20)
        });

        assert_eq!(
            f.suggested_mood,
            MoodId::Euphoric,
            "expected 128 BPM supersaw shimmer to converge to Euphoric <= 150 frames (centroid={}, bpm={})",
            f.spectral_centroid,
            f.bpm
        );
    }

    #[test]
    fn mir_mood_2_dark_115bpm_phonk_sub_heavy_converges_under_2_5s() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let beat_samples = ((60.0 / 115.0) * sr as f64).round() as usize;
        let mut k_ph = 0.0_f32;
        let mut sub_ph = 0.0_f32;
        let mut cowbell_ph = 0.0_f32;

        let (_, f) = run_fixture_frames(&mut dsp, 0.0, 150, sr, |idx, dt| {
            let pos = idx % beat_samples;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_ph, dt, 0.55);
            // Heavy Phonk 808 sub-bass (46 Hz) + dark low-mid cowbell (580 Hz)
            sub_ph = (sub_ph + 46.0 * dt).fract();
            let sub_808 = 0.58 * (sub_ph * TAU).sin();
            let cb_age = (idx % (beat_samples / 2)) as f32 * dt;
            cowbell_ph = (cowbell_ph + 580.0 * dt).fract();
            let cb = 0.16 * (cowbell_ph * TAU).sin() * (-cb_age / 0.06).exp();
            k + sub_808 + cb
        });

        assert_eq!(
            f.suggested_mood,
            MoodId::Dark,
            "expected 115 BPM Phonk sub-heavy fixture to converge to Dark <= 150 frames (centroid={}, bpm={})",
            f.spectral_centroid,
            f.bpm
        );
    }

    #[test]
    fn mir_mood_2_retro_106bpm_city_pop_warm_mid_converges_under_2_5s() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let beat_samples = ((60.0 / 106.0) * sr as f64).round() as usize;
        let mut k_ph = 0.0_f32;
        const EP_CHORD: [f32; 4] = [330.0, 523.25, 659.25, 1180.0];
        let mut ep_ph = [0.0_f32; 4];

        let (_, f) = run_fixture_frames(&mut dsp, 0.0, 150, sr, |idx, dt| {
            let pos = idx % beat_samples;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_ph, dt, 0.50);
            let mut ep = 0.0_f32;
            for (p, &hz) in ep_ph.iter_mut().zip(EP_CHORD.iter()) {
                ep += (*p * TAU).sin();
                *p = (*p + hz * dt).fract();
            }
            k + 0.45 * (ep * 0.25)
        });

        assert_eq!(
            f.suggested_mood,
            MoodId::Retro,
            "expected 106 BPM City Pop warm mid to converge to Retro <= 150 frames (centroid={}, bpm={})",
            f.spectral_centroid,
            f.bpm
        );
    }

    #[test]
    fn mir_mood_2_instant_switch_from_silence_and_dark_drop_preservation() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);

        // Start with 1.0s of silence so was_active is guaranteed false
        let (t1, silent_f) = run_fixture_frames(&mut dsp, 0.0, 60, sr, |_, _| 0.0);
        assert_eq!(silent_f.suggested_mood, MoodId::Zen);

        // Immediate 115 BPM Phonk dark groove after silence: should switch cleanly well before 1.8s hold!
        let beat_samples = ((60.0 / 115.0) * sr as f64).round() as usize;
        let mut k_ph = 0.0_f32;
        let mut sub_ph = 0.0_f32;
        let (_, early_f) = run_fixture_frames(&mut dsp, t1, 45, sr, |idx, dt| {
            let pos = idx % beat_samples;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_ph, dt, 0.55);
            sub_ph = (sub_ph + 46.0 * dt).fract();
            k + 0.58 * (sub_ph * TAU).sin()
        });
        assert_eq!(
            early_f.suggested_mood,
            MoodId::Dark,
            "expected !was_active -> active transition from silence to switch in <= 0.75s (45 frames), got {:?}",
            early_f.suggested_mood
        );

        // Verify dark drop after high-frequency riser stays Dark (no blind after_drop -> Euphoric override)
        let mut dsp_drop = DspProcessor::new(sr, AudioMode::External);
        let (t_build, _) = run_fixture_frames(&mut dsp_drop, 10.0, 160, sr, |idx, dt| {
            let t = idx as f32 * dt;
            0.42 * ((TAU * 6000.0 * t).sin() + (TAU * 12000.0 * t).sin())
        });
        let (t_breath, _) = run_fixture_frames(&mut dsp_drop, t_build, 24, sr, |_, _| 0.0);
        let dark_drop_win: Vec<f32> = (0..FFT_SIZE)
            .map(|i| {
                let t = i as f32 / sr as f32;
                0.55 * (TAU * 46.0 * t).sin() + 0.30 * (TAU * 90.0 * t).sin()
            })
            .collect();
        let drop_f = dsp_drop.process_samples(&dark_drop_win, t_breath + 1.0 / 60.0, 1.0 / 60.0);
        assert!(drop_f.drop_impulse > 0.85);
        // Settle 0.35s (21 frames) into the dark sub drop so the riser's FFT/band release tail clears
        let mut sub_drop_ph = 0.0_f32;
        let mut k_drop_ph = 0.0_f32;
        let (_, settled_drop_f) = run_fixture_frames(&mut dsp_drop, t_breath + 1.0 / 60.0, 21, sr, |idx, dt| {
            let pos = idx % beat_samples;
            let k = synth_kick_envelope(pos as f32 * dt, &mut k_drop_ph, dt, 0.55);
            sub_drop_ph = (sub_drop_ph + 46.0 * dt).fract();
            k + 0.55 * (sub_drop_ph * TAU).sin()
        });
        assert_eq!(
            settled_drop_f.suggested_mood,
            MoodId::Dark,
            "dark sub drop must stay Dark without blind after_drop -> Euphoric override"
        );
    }

    #[test]
    fn spectrum64_and_peak_hold64_should_track_64_log_bands_and_zero_on_silence() {
        let sr = 48_000_u32;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;

        // 1. Digital silence -> exact 0.0 across all 64 bands + peakHold64 + speedDrive
        let mut dsp_silent = DspProcessor::new(sr, AudioMode::Loopback);
        let silence = vec![0.0_f32; n];
        let mut silent_f = None;
        for step in 1..=60 {
            silent_f = Some(dsp_silent.process_samples(&silence, step as f64 * dt, dt));
        }
        let sf = silent_f.expect("silent frame");
        assert_eq!(sf.spectrum64.len(), 64);
        assert_eq!(sf.peak_hold64.len(), 64);
        assert!(sf.spectrum64.iter().all(|&v| v == 0.0));
        assert!(sf.peak_hold64.iter().all(|&v| v == 0.0));
        assert_eq!(sf.speed_drive, 0.0);

        // 2. Pure 6 kHz tone excites upper bands while lower bands stay silent
        let mut dsp_hi = DspProcessor::new(sr, AudioMode::External);
        let mut ph_hi = 0.0_f32;
        let mut hi_f = None;
        for step in 1..=30 {
            let chunk: Vec<f32> = (0..n)
                .map(|_| {
                    let s = 0.75 * (ph_hi * TAU).sin();
                    ph_hi = (ph_hi + 6000.0 / sr as f32).fract();
                    s
                })
                .collect();
            hi_f = Some(dsp_hi.process_samples(&chunk, step as f64 * dt, dt));
        }
        let hf = hi_f.expect("6kHz frame");
        assert_eq!(hf.spectrum64.len(), 64);
        let lo_max = hf.spectrum64[0..20].iter().copied().fold(0.0_f32, f32::max);
        let hi_max = hf.spectrum64[45..64].iter().copied().fold(0.0_f32, f32::max);
        assert!(
            hi_max > 0.65 && lo_max < 0.05,
            "expected 6 kHz tone to excite upper spectrum64 bands (hi_max={hi_max}, lo_max={lo_max})"
        );
        for (s, p) in hf.spectrum64.iter().zip(hf.peak_hold64.iter()) {
            assert!(*p >= *s, "peakHold64 ({p}) must be >= spectrum64 ({s})");
        }

        // 3. Peak hold stays elevated for 0.22s then decays cleanly to 0.0 on silence
        let f_during_hold = dsp_hi.process_samples(&silence, 31.0 * dt + 0.12, dt);
        let peak_during_hold = f_during_hold.peak_hold64[45..64]
            .iter()
            .copied()
            .fold(0.0_f32, f32::max);
        assert!(
            peak_during_hold > 0.60,
            "expected peakHold64 to hold within 0.22s window, got {peak_during_hold}"
        );

        let mut f_after = f_during_hold;
        for step in 1..=180 {
            f_after = dsp_hi.process_samples(&silence, 31.0 * dt + 0.12 + step as f64 * dt, dt);
        }
        assert!(
            f_after.spectrum64.iter().all(|&v| v == 0.0)
                && f_after.peak_hold64.iter().all(|&v| v == 0.0),
            "expected spectrum64 & peakHold64 to decay cleanly to 0.0 on extended silence"
        );
    }

    #[test]
    fn sound_keys_three_phase_envelope_has_zero_vocal_bleed_and_bpm_adaptive_falloff() {
        let sr = 48_000_u32;
        let sr_f = sr as f32;
        let sample_dt = 1.0_f32 / sr_f;

        // 1. Vocal & snare frequencies (>= 300 Hz) must produce exact 0.0000 beat_pulse
        let mut dsp_vocal = DspProcessor::new(sr, AudioMode::Loopback);
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;
        let mut ph_v1 = 0.0_f32;
        let mut ph_v2 = 0.0_f32;
        for frame_idx in 1..=90 {
            let chunk: Vec<f32> = (0..n)
                .map(|_| {
                    ph_v1 = (ph_v1 + 360.0 * sample_dt).fract();
                    ph_v2 = (ph_v2 + 1850.0 * sample_dt).fract();
                    0.45 * (ph_v1 * TAU).sin() + 0.35 * (ph_v2 * TAU).sin()
                })
                .collect();
            let f = dsp_vocal.process_samples(&chunk, frame_idx as f64 * dt, dt);
            assert_eq!(
                f.beat_pulse, 0.0,
                "vocal/snare >= 300 Hz must have 0.0000 beat_pulse bleed"
            );
        }

        // 2. BPM-adaptive falloff: 170 BPM decays faster than 85 BPM after the 18ms micro-hold
        let run_single_kick_decay = |bpm_target: f64| -> (f32, f32, f32) {
            let mut dsp = DspProcessor::new(sr, AudioMode::External);
            let iv = 60.0 / bpm_target;
            for i in 0..4 {
                dsp.tap_tempo(i as f64 * iv);
            }
            let base_t = 3.0 * iv + 0.02;
            let mut k_ph = 0.0_f32;
            let kick_n = (0.010 * sr_f) as usize;
            let kick_chunk: Vec<f32> = (0..kick_n)
                .map(|idx| {
                    let t = idx as f32 * sample_dt;
                    let freq = 155.0 * (48.0_f32 / 155.0).powf((t / 0.08).min(1.0));
                    k_ph = (k_ph + freq * sample_dt).fract();
                    0.9 * (k_ph * TAU).sin()
                })
                .collect();
            let f_attack = dsp.process_samples(&kick_chunk, base_t, 0.010);
            let silence_8ms = vec![0.0_f32; (0.008 * sr_f) as usize];
            let f_hold = dsp.process_samples(&silence_8ms, base_t + 0.008, 0.008);
            let silence_100ms = vec![0.0_f32; (0.050 * sr_f) as usize];
            let _ = dsp.process_samples(&silence_100ms, base_t + 0.058, 0.050);
            let f_fall = dsp.process_samples(&silence_100ms, base_t + 0.108, 0.050);
            (f_attack.beat_pulse, f_hold.beat_pulse, f_fall.beat_pulse)
        };

        let (att_85, hold_85, fall_85) = run_single_kick_decay(85.0);
        let (att_170, hold_170, fall_170) = run_single_kick_decay(170.0);

        assert!(att_85 > 0.80 && att_170 > 0.80, "expected crisp 2.8ms Snap Attack");
        assert!(
            hold_85 >= att_85 * 0.98 && hold_170 >= att_170 * 0.98,
            "expected 18ms Peak Micro-Hold without premature decay"
        );
        assert!(
            fall_170 < fall_85,
            "expected 170 BPM falloff ({fall_170}) to decay faster than 85 BPM falloff ({fall_85})"
        );
    }

    #[test]
    fn driving_128bpm_edm_drop_with_supersaws_fires_every_kick_and_breathes_spectrum() {
        let sr = 48_000_u32;
        let sr_f = sr as f32;
        let sample_dt = 1.0_f32 / sr_f;
        let dt = 1.0 / 60.0;
        let n = (sr as f64 * dt).round() as usize;
        let beat_period = 60.0 / 128.0; // 0.46875 s

        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let mut sample_idx = 0_usize;
        let mut k_ph = 0.0_f32;
        let mut sub_ph = 0.0_f32;
        let mut saw1_ph = 0.0_f32;
        let mut saw2_ph = 0.0_f32;
        let mut hat_ph = 0.0_f32;

        let total_beats = 16_usize;
        let mut beat_peaks = vec![0.0_f32; total_beats];
        let mut beat_troughs = vec![1.0_f32; total_beats];
        let mut kick_spec_peaks = vec![0.0_f32; total_beats];
        let mut kick_spec_troughs = vec![1.0_f32; total_beats];

        let total_frames = ((total_beats as f64 * beat_period) / dt).ceil() as usize;
        for frame_idx in 1..=total_frames {
            let chunk: Vec<f32> = (0..n)
                .map(|_| {
                    let t = sample_idx as f64 / sr as f64;
                    let beat_pos = (t % beat_period) as f32;
                    // Driving 4-on-the-floor EDM kick (155 -> 48 Hz pitch drop)
                    let kick = if beat_pos < 0.105 {
                        let env = (1.0 - beat_pos / 0.105).powi(2);
                        let freq = 155.0 * (48.0_f32 / 155.0).powf((beat_pos / 0.070).min(1.0));
                        k_ph = (k_ph + freq * sample_dt).fract();
                        0.82 * env * (k_ph * TAU).sin()
                    } else {
                        0.0
                    };
                    // Sidechained rolling off-beat sub-bass (55 Hz)
                    let sidechain = (beat_pos / 0.20).clamp(0.0, 1.0);
                    sub_ph = (sub_ph + 55.0 * sample_dt).fract();
                    let bass = 0.34 * sidechain * (sub_ph * TAU).sin();
                    // Loud simultaneously-playing bright supersaw chords + offbeat hi-hat (> 440 Hz)
                    saw1_ph = (saw1_ph + 440.0 * sample_dt).fract();
                    saw2_ph = (saw2_ph + 884.0 * sample_dt).fract();
                    hat_ph = (hat_ph + 7200.0 * sample_dt).fract();
                    let supersaw = 0.24 * (saw1_ph * 2.0 - 1.0) + 0.18 * (saw2_ph * 2.0 - 1.0);
                    let hat = if beat_pos > 0.22 && beat_pos < 0.30 {
                        0.16 * (hat_ph * TAU).sin()
                    } else {
                        0.0
                    };
                    sample_idx += 1;
                    (kick + bass + supersaw + hat).clamp(-0.98, 0.98)
                })
                .collect();

            let now = frame_idx as f64 * dt;
            let f = dsp.process_samples(&chunk, now, dt);
            let b = ((now - 0.001).max(0.0) / beat_period).floor() as usize;
            if b < total_beats {
                beat_peaks[b] = beat_peaks[b].max(f.beat_pulse);
                beat_troughs[b] = beat_troughs[b].min(f.beat_pulse);
                let kick_band = f.spectrum64[8..16].iter().copied().fold(0.0_f32, f32::max);
                kick_spec_peaks[b] = kick_spec_peaks[b].max(kick_band);
                kick_spec_troughs[b] = kick_spec_troughs[b].min(kick_band);
            }
        }

        // Skip beat 0 warm-up; beats 1..16 must ALL fire crisp beat_pulse AND release cleanly between beats!
        for b in 1..total_beats {
            assert!(
                beat_peaks[b] > 0.78,
                "expected driving EDM beat {b} to fire beat_pulse > 0.78 even under loud supersaws, got {}",
                beat_peaks[b]
            );
            assert!(
                beat_troughs[b] < 0.36,
                "expected driving EDM beat {b} to decay < 0.36 before next kick, got {}",
                beat_troughs[b]
            );
            assert!(
                kick_spec_peaks[b] > kick_spec_troughs[b] + 0.15,
                "expected low-band spectrum64 to visibly punch on beat {b} (peak={}, trough={})",
                kick_spec_peaks[b],
                kick_spec_troughs[b]
            );
        }
    }

    #[test]
    fn spectrum64_breathes_sharply_on_135bpm_vinahouse_and_locks_bpm() {
        let sr = 48_000_u32;
        let dt = 1.0 / 60.0;
        let hop = (sr as f64 * dt).round() as usize;
        let mut dsp = DspProcessor::new(sr, AudioMode::Loopback);
        let bpm = 135.0_f64;
        let beat_period = 60.0 / bpm;
        let total_beats = 18usize;
        let total_frames = ((total_beats as f64 * beat_period) / dt).ceil() as usize;

        let mut beat_peaks = vec![0.0_f32; total_beats];
        let mut spec_peaks = vec![0.0_f32; total_beats];
        let mut spec_troughs = vec![1.0_f32; total_beats];
        let mut sample_idx = 0_u64;
        let mut kick_ph = 0.0_f32;
        let mut lead_ph = 0.0_f32;
        let mut last_bpm = 0.0_f64;

        for frame_idx in 1..=total_frames {
            let chunk: Vec<f32> = (0..hop)
                .map(|_| {
                    let t = sample_idx as f64 / sr as f64;
                    let beat_pos = (t % beat_period) as f32;
                    let sample_dt = 1.0_f32 / sr as f32;
                    let kick = if beat_pos < 0.12 {
                        let f = 52.0 + 135.0 * (-beat_pos / 0.018).exp();
                        kick_ph = (kick_ph + f * sample_dt).fract();
                        0.92 * (-beat_pos / 0.048).exp() * (kick_ph * TAU).sin()
                    } else {
                        kick_ph = 0.0;
                        0.0
                    };
                    // Bright high-energy Vinahouse offbeat lead
                    lead_ph = (lead_ph + 660.0 * sample_dt).fract();
                    let lead = 0.22 * (lead_ph * 2.0 - 1.0);
                    sample_idx += 1;
                    (kick + lead).clamp(-0.98, 0.98)
                })
                .collect();

            let now = frame_idx as f64 * dt;
            let f = dsp.process_samples(&chunk, now, dt);
            last_bpm = f.bpm;
            let b = ((now - 0.001).max(0.0) / beat_period).floor() as usize;
            if b < total_beats {
                beat_peaks[b] = beat_peaks[b].max(f.beat_pulse);
                let low_band = f.spectrum64[6..16].iter().copied().fold(0.0_f32, f32::max);
                spec_peaks[b] = spec_peaks[b].max(low_band);
                spec_troughs[b] = spec_troughs[b].min(low_band);
            }
        }

        assert!(
            (last_bpm - bpm).abs() <= 2.5,
            "expected 135 BPM Vinahouse lock within +-2.5 BPM, got {last_bpm:.2}"
        );
        for b in 2..total_beats {
            assert!(beat_peaks[b] > 0.78, "beat {b} missed punch ({})", beat_peaks[b]);
            assert!(
                spec_peaks[b] - spec_troughs[b] >= 0.22,
                "135 BPM beat {b} spectrum64 flat-topped (peak={}, trough={})",
                spec_peaks[b],
                spec_troughs[b]
            );
        }
    }
}
