//! Native Rust 4GB-VRAM-Optimized Hybrid AI VJ Director (`EmbeddedNeural` + `AcousticFast` + `OllamaLocal`).
//!
//! Combines the embedded 26.6 KB neural MLP (`embedded-neural-v1`), a sub-millisecond
//! acoustic/arc tactical heuristic engine, a 64-entry quantized acoustic LRU cache,
//! zero-dependency HTTP/1.1 localhost Ollama inference (`127.0.0.1:11434`),
//! portable `./ai/` & offline Ollama manifest discovery, and a 0%-hallucination canonical ID sanitizer.

use std::collections::VecDeque;
use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::audio_dsp::{AiGenreProfile, DspFrame, EmotionalArc, MoodId, SongSection};

/// Local Ollama daemon socket (`127.0.0.1:11434`).
const OLLAMA_ADDR: ([u8; 4], u16) = ([127, 0, 0, 1], 11434);

/// Fast TCP connect timeout for `/api/tags` daemon probes (`350ms`).
const PROBE_CONNECT_TIMEOUT: Duration = Duration::from_millis(350);

/// Socket read/write timeout for `/api/tags` metadata queries (`900ms`).
const PROBE_READ_TIMEOUT: Duration = Duration::from_millis(900);

/// Socket read/write timeout for `/api/generate` structured inference (`4500ms`).
const GENERATE_READ_TIMEOUT: Duration = Duration::from_millis(4500);

/// Maximum HTTP response payload accepted from localhost Ollama (`512 KiB`).
const MAX_HTTP_RESPONSE_BYTES: usize = 512 * 1024;

/// Capacity of the quantized acoustic LRU decision cache.
const LRU_CACHE_CAPACITY: usize = 64;

/// Preferred lightweight (<4GB VRAM friendly) Ollama models in priority order.
const PREFERRED_OLLAMA_MODELS: [&str; 5] = [
    "qwen2.5:3b",
    "llama3.2:latest",
    "llama3.2:3b",
    "gemma3:4b",
    "phi4-mini",
];

/// Known secondary Ollama model hub path on this workstation.
const WORKSTATION_OLLAMA_HUB: &str = r"D:\AI-Rust-Hub\llm\ollama-models";

// ============================================================================
// Canonical Validation Tables (0% Hallucination Guarantee)
// ============================================================================

pub const ZEN_SHADERS: [&str; 28] = [
    "zen_01", "zen_02", "zen_03", "zen_04", "zen_05", "zen_06", "zen_07", "zen_08", "zen_09",
    "zen_10", "zen_11", "zen_12", "zen_13", "zen_14", "zen_15", "zen_16", "zen_17", "zen_18",
    "zen_19", "zen_20", "zen_21", "zen_22", "zen_23", "zen_24", "zen_25", "zen_26", "zen_27",
    "zen_28",
];

pub const CYBERPUNK_SHADERS: [&str; 28] = [
    "cyberpunk_01",
    "cyberpunk_02",
    "cyberpunk_03",
    "cyberpunk_04",
    "cyberpunk_05",
    "cyberpunk_06",
    "cyberpunk_07",
    "cyberpunk_08",
    "cyberpunk_09",
    "cyberpunk_10",
    "cyberpunk_11",
    "cyberpunk_12",
    "cyberpunk_13",
    "cyberpunk_14",
    "cyberpunk_15",
    "cyberpunk_16",
    "cyberpunk_17",
    "cyberpunk_18",
    "cyberpunk_19",
    "cyberpunk_20",
    "cyberpunk_21",
    "cyberpunk_22",
    "cyberpunk_23",
    "cyberpunk_24",
    "cyberpunk_25",
    "cyberpunk_26",
    "cyberpunk_27",
    "cyberpunk_28",
];

pub const ACTION_SHADERS: [&str; 28] = [
    "action_01",
    "action_02",
    "action_03",
    "action_04",
    "action_05",
    "action_06",
    "action_07",
    "action_08",
    "action_09",
    "action_10",
    "action_11",
    "action_12",
    "action_13",
    "action_14",
    "action_15",
    "action_16",
    "action_17",
    "action_18",
    "action_19",
    "action_20",
    "action_21",
    "action_22",
    "action_23",
    "action_24",
    "action_25",
    "action_26",
    "action_27",
    "action_28",
];

pub const EUPHORIC_SHADERS: [&str; 28] = [
    "euphoric_01",
    "euphoric_02",
    "euphoric_03",
    "euphoric_04",
    "euphoric_05",
    "euphoric_06",
    "euphoric_07",
    "euphoric_08",
    "euphoric_09",
    "euphoric_10",
    "euphoric_11",
    "euphoric_12",
    "euphoric_13",
    "euphoric_14",
    "euphoric_15",
    "euphoric_16",
    "euphoric_17",
    "euphoric_18",
    "euphoric_19",
    "euphoric_20",
    "euphoric_21",
    "euphoric_22",
    "euphoric_23",
    "euphoric_24",
    "euphoric_25",
    "euphoric_26",
    "euphoric_27",
    "euphoric_28",
];

pub const DARK_SHADERS: [&str; 27] = [
    "dark_01", "dark_02", "dark_03", "dark_04", "dark_05", "dark_06", "dark_07", "dark_08",
    "dark_09", "dark_10", "dark_11", "dark_12", "dark_13", "dark_14", "dark_15", "dark_16",
    "dark_17", "dark_18", "dark_19", "dark_20", "dark_21", "dark_22", "dark_23", "dark_24",
    "dark_25", "dark_26", "dark_27",
];

pub const RETRO_SHADERS: [&str; 27] = [
    "retro_01", "retro_02", "retro_03", "retro_04", "retro_05", "retro_06", "retro_07", "retro_08",
    "retro_09", "retro_10", "retro_11", "retro_12", "retro_13", "retro_14", "retro_15", "retro_16",
    "retro_17", "retro_18", "retro_19", "retro_20", "retro_21", "retro_22", "retro_23", "retro_24",
    "retro_25", "retro_26", "retro_27",
];

pub const VALID_PALETTES: [&str; 25] = [
    "auto",
    "secret_sky",
    "akira",
    "eva01",
    "edgerunners",
    "shinkai",
    "hinokami",
    "hollow_purple",
    "chainsaw",
    "ghost_shell",
    "citypop84",
    "momiji",
    "ukiyoe",
    "sakura_midnight",
    "hyperpop",
    "manga_ink",
    "shibuya_rain",
    "kintsugi",
    "aurora",
    "eclipse",
    "vaporwave",
    "phonk_devil",
    "prism_op",
    "ghibli",
    "neon_rain",
];

pub const VALID_POST_FX_MODES: [&str; 9] = [
    "bloom",
    "clean",
    "glitch",
    "kaleidoscope",
    "anime_cel",
    "drop_warp",
    "drop_laser",
    "drop_prism",
    "drop_strobe",
];

pub const DROP_POST_FX: [&str; 4] = [
    "drop_laser",
    "drop_prism",
    "drop_strobe",
    "drop_warp",
];

pub const VALID_OVERLAY_EFFECTS: [&str; 78] = [
    // Neon / Glitch (16)
    "neon_glow",
    "glitch_rgb",
    "cyber_flicker",
    "scanline_holo",
    "chromatic_pulse",
    "datamosh_jitter",
    "plasma_arc",
    "cyber_barcode",
    "rgb_prism_split",
    "neon_tube_flicker",
    "vhs_tracking_tear",
    "pixel_sort_glitch",
    "aurora_shimmer",
    "laser_scan_grid",
    "toxic_acid_glow",
    "binary_matrix",
    // Kinetic / Bounce (16)
    "beat_bounce",
    "bass_squash",
    "orbit_spin",
    "wave_ribbon",
    "zoom_punch",
    "marquee_scroll",
    "elastic_spring",
    "pendulum_swing",
    "equalizer_columns",
    "spiral_vortex_in",
    "double_vision_shake",
    "gravity_slam",
    "turntable_scratch",
    "accordion_stretch",
    "heartbeat_ekg",
    "sonic_ripple_echo",
    // Zen / Calligraphy (14)
    "sumie_brush",
    "secret_sky_float",
    "sakura_drift",
    "ink_wash_fade",
    "vertical_tategaki",
    "moonlight_glow",
    "kintsugi_gold",
    "torii_crimson_seal",
    "bamboo_wind_sway",
    "water_mirror_reflection",
    "firefly_lanterns",
    "origami_fold",
    "starlight_constellation",
    "autumn_momiji_fall",
    // 3D / Explosive (18)
    "spin_3d_y",
    "flip_3d_x",
    "extrude_3d_cube",
    "beat_stomp_3d",
    "cyber_glitch_slice",
    "vortex_3d_spiral",
    "hologram_tilt_3d",
    "shatter_drop",
    "laser_trace",
    "mirror_prism_3d",
    "gyro_rings_3d",
    "crystal_facets_3d",
    "infinity_tunnel_3d",
    "carousel_orbit_3d",
    "origami_prism_3d",
    "neon_wireframe_depth",
    "starfield_warp_3d",
    "chrome_bevel_3d",
    // Drop impact (14)
    "drop_supernova",
    "drop_bass_cannon",
    "drop_lightning_storm",
    "drop_laser_cage",
    "drop_seismic_quake",
    "drop_hyper_warp",
    "drop_katana_blitz",
    "drop_vortex_nova",
    "drop_prism_cannon",
    "drop_cyber_overload",
    "drop_phoenix_flare",
    "drop_sonic_boom",
    "drop_atomic_pulse",
    "drop_meteor_shower",
];

pub const DROP_IMPACT_OVERLAYS: [&str; 14] = [
    "drop_supernova",
    "drop_bass_cannon",
    "drop_lightning_storm",
    "drop_laser_cage",
    "drop_seismic_quake",
    "drop_hyper_warp",
    "drop_katana_blitz",
    "drop_vortex_nova",
    "drop_prism_cannon",
    "drop_cyber_overload",
    "drop_phoenix_flare",
    "drop_sonic_boom",
    "drop_atomic_pulse",
    "drop_meteor_shower",
];

// ============================================================================
// Public Serde Contracts (`camelCase` / `snake_case`)
// ============================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiBackendMode {
    #[default]
    EmbeddedNeural,
    AcousticFast,
    OllamaLocal,
}

const fn default_vram_saver() -> bool {
    true
}

const fn default_auto_copilot() -> bool {
    true
}

const fn default_neutral_slider() -> f32 {
    1.0
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiEngineConfig {
    #[serde(default)]
    pub backend: AiBackendMode,
    #[serde(default)]
    pub profile: AiGenreProfile,
    #[serde(default)]
    pub ollama_model: String,
    #[serde(default = "default_vram_saver")]
    pub vram_saver: bool,
    #[serde(default = "default_auto_copilot")]
    pub auto_co_pilot: bool,
}

impl Default for AiEngineConfig {
    fn default() -> Self {
        Self {
            backend: AiBackendMode::EmbeddedNeural,
            profile: AiGenreProfile::Melodic,
            ollama_model: String::new(),
            vram_saver: true,
            auto_co_pilot: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelStatus {
    pub ollama_reachable: bool,
    pub available_models: Vec<String>,
    pub active_model: String,
    pub cache_hits: u64,
    pub total_inferences: u64,
    pub last_latency_ms: u64,
    pub config: AiEngineConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiVjDecision {
    pub mood: MoodId,
    pub shader_id: String,
    pub palette_id: String,
    pub post_fx_mode: String,
    pub overlay_effect: String,
    #[serde(default = "default_neutral_slider")]
    pub intensity: f32,
    #[serde(default = "default_neutral_slider")]
    pub bg_bounce: f32,
    pub arc: EmotionalArc,
    #[serde(default)]
    pub section: SongSection,
    pub generator: String,
    pub latency_ms: u64,
    pub reason_vi: String,
}

// ============================================================================
// Quantized 64-Entry Acoustic LRU Cache
// ============================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct CacheKey {
    backend: AiBackendMode,
    profile: AiGenreProfile,
    mood: MoodId,
    arc: EmotionalArc,
    section: SongSection,
    bpm_bucket: u16,
    energy_bucket: u8,
    centroid_bucket: u8,
}

impl CacheKey {
    fn from_telemetry(backend: AiBackendMode, profile: AiGenreProfile, dsp: &DspFrame) -> Self {
        let bpm_clamped = if dsp.bpm.is_finite() {
            dsp.bpm.clamp(40.0, 240.0)
        } else {
            120.0
        };
        let energy_clamped = if dsp.energy.is_finite() {
            dsp.energy.clamp(0.0, 1.0)
        } else {
            0.0
        };
        let centroid_clamped = if dsp.spectral_centroid.is_finite() {
            dsp.spectral_centroid.clamp(0.0, 1.0)
        } else {
            0.0
        };

        Self {
            backend,
            profile,
            mood: dsp.suggested_mood,
            arc: dsp.emotional_arc,
            section: dsp.song_section,
            bpm_bucket: (bpm_clamped / 8.0).round() as u16,
            energy_bucket: (energy_clamped * 5.0).round() as u8,
            centroid_bucket: (centroid_clamped * 4.0).round() as u8,
        }
    }
}

struct AcousticLruCache {
    entries: VecDeque<(CacheKey, AiVjDecision)>,
    capacity: usize,
}

impl AcousticLruCache {
    fn new(capacity: usize) -> Self {
        Self {
            entries: VecDeque::with_capacity(capacity),
            capacity: capacity.max(1),
        }
    }

    fn get(&mut self, key: &CacheKey, current_shader: &str) -> Option<AiVjDecision> {
        let pos = self.entries.iter().position(|(k, _)| k == key)?;
        if self.entries[pos].1.shader_id == current_shader {
            return None;
        }
        let pair = self.entries.remove(pos)?;
        let decision = pair.1.clone();
        self.entries.push_back(pair);
        Some(decision)
    }

    fn put(&mut self, key: CacheKey, decision: AiVjDecision) {
        if let Some(pos) = self.entries.iter().position(|(k, _)| k == &key) {
            let _ = self.entries.remove(pos);
        } else if self.entries.len() >= self.capacity {
            let _ = self.entries.pop_front();
        }
        self.entries.push_back((key, decision));
    }
}

// ============================================================================
// Canonical Sanitizer & Tactical Acoustic Heuristic Engine
// ============================================================================

#[inline]
pub const fn shaders_for_mood(mood: MoodId) -> &'static [&'static str] {
    match mood {
        MoodId::Zen => &ZEN_SHADERS,
        MoodId::Cyberpunk => &CYBERPUNK_SHADERS,
        MoodId::Action => &ACTION_SHADERS,
        MoodId::Euphoric => &EUPHORIC_SHADERS,
        MoodId::Dark => &DARK_SHADERS,
        MoodId::Retro => &RETRO_SHADERS,
    }
}

fn parse_mood_str(raw: &str) -> Option<MoodId> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "zen" => Some(MoodId::Zen),
        "cyberpunk" => Some(MoodId::Cyberpunk),
        "action" => Some(MoodId::Action),
        "euphoric" => Some(MoodId::Euphoric),
        "dark" => Some(MoodId::Dark),
        "retro" => Some(MoodId::Retro),
        _ => None,
    }
}

pub(crate) fn mood_label_vi(mood: MoodId) -> &'static str {
    match mood {
        MoodId::Zen => "Zen tĩnh lặng",
        MoodId::Cyberpunk => "Cyberpunk neon",
        MoodId::Action => "Action bùng nổ",
        MoodId::Euphoric => "Euphoric thăng hoa",
        MoodId::Dark => "Dark bass sâu",
        MoodId::Retro => "Retro hoài niệm",
    }
}

fn arc_label_vi(arc: EmotionalArc) -> &'static str {
    match arc {
        EmotionalArc::IntroCalm => "mở đầu êm dịu",
        EmotionalArc::WarmRise => "năng lượng đang dâng",
        EmotionalArc::Tension => "cao trào tích tụ (buildup)",
        EmotionalArc::EuphoricRelease => "drop sáng rực rỡ",
        EmotionalArc::Afterglow => "dư âm lan tỏa sau drop",
        EmotionalArc::HeavyTurn => "bass trầm uy lực",
        EmotionalArc::Cooldown => "hạ nhiệt chuyển đoạn",
    }
}

pub(crate) fn section_tag_vi(section: SongSection) -> &'static str {
    match section {
        SongSection::Intro => "[INTRO MỞ ĐẦU]",
        SongSection::Verse => "[VERSE]",
        SongSection::Breakdown => "[BREAKDOWN LẮNG DỊU]",
        SongSection::Buildup => "[BUILDUP DỒN NHỊP]",
        SongSection::Drop => "[DROP BÙNG NỔ]",
        SongSection::Chorus => "[CAO TRÀO / CHORUS]",
        SongSection::Outro => "[OUTRO KẾT ĐOẠN]",
    }
}

fn curated_palettes(mood: MoodId, profile: AiGenreProfile) -> &'static [&'static str] {
    match (mood, profile) {
        (MoodId::Zen, AiGenreProfile::Ambient) => &["ghibli", "sakura_midnight", "kintsugi", "momiji"],
        (MoodId::Zen, _) => &["ghibli", "momiji", "shinkai", "kintsugi"],
        (MoodId::Cyberpunk, _) => &["edgerunners", "akira", "ghost_shell", "neon_rain"],
        (MoodId::Action, AiGenreProfile::EdmHard) => &["chainsaw", "eva01", "akira", "hinokami"],
        (MoodId::Action, _) => &["hinokami", "eva01", "prism_op", "chainsaw"],
        (MoodId::Euphoric, AiGenreProfile::Melodic) => {
            &["secret_sky", "shinkai", "aurora", "prism_op"]
        }
        (MoodId::Euphoric, _) => &["hyperpop", "secret_sky", "aurora", "prism_op"],
        (MoodId::Dark, _) => &["hollow_purple", "eclipse", "phonk_devil", "shibuya_rain"],
        (MoodId::Retro, _) => &["citypop84", "vaporwave", "ukiyoe", "sakura_midnight"],
    }
}

fn select_shader_from_indices(
    mood: MoodId,
    preferred_indices: &[usize],
    current_shader: &str,
    seed: usize,
) -> String {
    let bank = shaders_for_mood(mood);
    if preferred_indices.is_empty() {
        return sanitize_shader_for_mood(mood, "", current_shader, seed);
    }
    let idx0 = preferred_indices[seed % preferred_indices.len()] % bank.len();
    let primary = bank[idx0];
    if primary != current_shader {
        return primary.to_owned();
    }
    for offset in 1..preferred_indices.len() {
        let idx = preferred_indices[(seed + offset) % preferred_indices.len()] % bank.len();
        if bank[idx] != current_shader {
            return bank[idx].to_owned();
        }
    }
    sanitize_shader_for_mood(mood, "", current_shader, seed)
}

pub(crate) fn sanitize_shader_for_mood(
    mood: MoodId,
    candidate: &str,
    current_shader: &str,
    seed: usize,
) -> String {
    let bank = shaders_for_mood(mood);
    let trimmed = candidate.trim();
    if trimmed != current_shader && bank.contains(&trimmed) {
        return trimmed.to_owned();
    }
    let primary = bank[seed % bank.len()];
    if primary != current_shader {
        primary.to_owned()
    } else {
        bank[(seed + 1) % bank.len()].to_owned()
    }
}

pub(crate) fn sanitize_from_table(candidate: &str, valid: &[&str], fallback: &str) -> String {
    let trimmed = candidate.trim();
    if let Some(&matched) = valid.iter().find(|&&item| item.eq_ignore_ascii_case(trimmed)) {
        return matched.to_owned();
    }
    if valid.contains(&fallback) {
        fallback.to_owned()
    } else {
        valid.first().copied().unwrap_or("auto").to_owned()
    }
}

/// Tactical sub-millisecond section-aware acoustic VJ decision synthesizer
/// (`AcousticFast` & fallback baseline).
pub fn build_tactical_decision(
    dsp: &DspFrame,
    profile: AiGenreProfile,
    current_shader: &str,
    variation_seed: u64,
) -> AiVjDecision {
    let energy = if dsp.energy.is_finite() {
        dsp.energy.clamp(0.0, 1.0)
    } else {
        0.35
    };
    let centroid = if dsp.spectral_centroid.is_finite() {
        dsp.spectral_centroid.clamp(0.0, 1.0)
    } else {
        0.45
    };
    let kick = if dsp.kick.is_finite() {
        dsp.kick.clamp(0.0, 1.0)
    } else {
        0.0
    };
    let sub = if dsp.sub.is_finite() {
        dsp.sub.clamp(0.0, 1.0)
    } else {
        0.0
    };
    let buildup = if dsp.buildup.is_finite() {
        dsp.buildup.clamp(0.0, 1.0)
    } else {
        0.0
    };
    let arc = dsp.emotional_arc;
    let section = dsp.song_section;

    let seed = (variation_seed as usize)
        .wrapping_add((energy * 17.0).round() as usize)
        .wrapping_add((centroid * 13.0).round() as usize)
        .wrapping_add((dsp.beat_count as usize) / 4);

    let (mood, shader_indices, raw_fx, ov_candidates): (
        MoodId,
        &[usize],
        &str,
        &[&str],
    ) = match section {
        SongSection::Drop => {
            // NEVER Zen or Retro on a Drop! Concentrate maximum impact effects here.
            let m = match dsp.suggested_mood {
                MoodId::Action | MoodId::Euphoric | MoodId::Dark | MoodId::Cyberpunk => {
                    dsp.suggested_mood
                }
                _ if arc == EmotionalArc::HeavyTurn || (sub > 0.70 && centroid < 0.40) => {
                    MoodId::Dark
                }
                _ if profile == AiGenreProfile::EdmHard => MoodId::Action,
                _ if profile == AiGenreProfile::Melodic && centroid >= 0.44 => MoodId::Euphoric,
                _ if centroid >= 0.48 => MoodId::Euphoric,
                _ => MoodId::Action,
            };
            let heavy = (sub + kick) * 0.5 > 0.72 || profile == AiGenreProfile::EdmHard;
            let fx = match m {
                MoodId::Dark => ["drop_strobe", "drop_warp", "drop_prism"][seed % 3],
                MoodId::Action => ["drop_laser", "drop_strobe", "drop_warp"][seed % 3],
                MoodId::Cyberpunk => ["drop_laser", "drop_prism", "drop_warp"][seed % 3],
                _ if heavy => {
                    ["drop_laser", "drop_prism", "drop_strobe", "drop_warp"][seed % 4]
                }
                _ => DROP_POST_FX[seed % DROP_POST_FX.len()],
            };
            (
                m,
                &[
                    1, 2, 4, 5, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25,
                ],
                fx,
                &DROP_IMPACT_OVERLAYS[..],
            )
        }
        SongSection::Chorus => {
            // Mood 2.0 Chorus: respect dsp.suggested_mood directly (preserve Dark/Action/Cyberpunk/Retro);
            // only lift Zen -> Euphoric on bright high-energy climax. Reserve DROP_POST_FX & DROP_IMPACT_OVERLAYS for Drop.
            let m = match dsp.suggested_mood {
                MoodId::Zen => MoodId::Euphoric,
                other => other,
            };
            let fx = if matches!(m, MoodId::Cyberpunk | MoodId::Dark) && centroid < 0.50 {
                "glitch"
            } else {
                "bloom"
            };
            let ov: &[&str] = &[
                "neon_glow",
                "wave_ribbon",
                "orbit_spin",
                "extrude_3d_cube",
                "aurora_shimmer",
                "spin_3d_y",
            ];
            (
                m,
                &[
                    1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
                    24, 25,
                ],
                fx,
                ov,
            )
        }
        _ => {
            // Manual suggest fallback outside Chorus/Drop: clean climax-ready scene, no heavy Drop FX.
            let m = if profile == AiGenreProfile::Ambient {
                MoodId::Zen
            } else if profile == AiGenreProfile::EdmHard && dsp.bpm >= 134.0 {
                MoodId::Cyberpunk
            } else if matches!(
                dsp.suggested_mood,
                MoodId::Euphoric | MoodId::Cyberpunk | MoodId::Action | MoodId::Retro | MoodId::Zen | MoodId::Dark
            ) {
                dsp.suggested_mood
            } else {
                MoodId::Euphoric
            };
            let fx = if energy < 0.35 { "clean" } else { "bloom" };
            let ov: &[&str] = &[
                "neon_glow",
                "wave_ribbon",
                "secret_sky_float",
                "moonlight_glow",
            ];
            let _ = buildup;
            (
                m,
                &[
                    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
                    22, 23, 24, 25,
                ],
                fx,
                ov,
            )
        }
    };

    // Sliders belong strictly to the user; AI never overrides slider levels.
    let intensity = 1.0_f32;
    let bg_bounce = 1.0_f32;

    let shader_id = select_shader_from_indices(mood, shader_indices, current_shader, seed);

    let pal_candidates = curated_palettes(mood, profile);
    let fallback_pal = pal_candidates[seed % pal_candidates.len()];
    let palette_id = sanitize_from_table(fallback_pal, &VALID_PALETTES, "secret_sky");

    let post_fx_mode = sanitize_from_table(raw_fx, &VALID_POST_FX_MODES, "bloom");

    let raw_ov = ov_candidates[seed % ov_candidates.len()];
    let overlay_effect = sanitize_from_table(raw_ov, &VALID_OVERLAY_EFFECTS, "neon_glow");

    let bpm_display = if dsp.bpm.is_finite() {
        dsp.bpm.round() as u32
    } else {
        120
    };
    let reason_vi = match section {
        SongSection::Drop => format!(
            "{} {} ({} BPM), dồn hiệu ứng {} + {} vào Drop, giữ nguyên thanh kéo",
            section_tag_vi(section),
            mood_label_vi(mood),
            bpm_display,
            post_fx_mode,
            overlay_effect
        ),
        SongSection::Chorus => format!(
            "{} Chuyển cảnh cao trào {} ({} BPM, {}), giữ nguyên thanh kéo",
            section_tag_vi(section),
            shader_id,
            bpm_display,
            mood_label_vi(mood)
        ),
        _ => format!(
            "{} Gợi ý cảnh {} ({} BPM, {}), giữ nguyên thanh kéo",
            section_tag_vi(section),
            shader_id,
            bpm_display,
            arc_label_vi(arc)
        ),
    };

    AiVjDecision {
        mood,
        shader_id,
        palette_id,
        post_fx_mode,
        overlay_effect,
        intensity,
        bg_bounce,
        arc,
        section,
        generator: "kagura-acoustic-v2".to_owned(),
        latency_ms: 0,
        reason_vi,
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct RawLlmDecision {
    mood: String,
    shader_id: String,
    palette_id: String,
    post_fx_mode: String,
    overlay_effect: String,
    reason_vi: String,
}

/// Guarantees 0% hallucination by snapping every LLM output field onto KAGURA's canonical IDs,
/// concentrating impact effects on `SongSection::Drop`, and never overriding user slider values.
fn sanitize_llm_decision(
    raw: RawLlmDecision,
    baseline: &AiVjDecision,
    current_shader: &str,
    seed: usize,
    generator: String,
    latency_ms: u64,
) -> AiVjDecision {
    let parsed_mood = parse_mood_str(&raw.mood).unwrap_or(baseline.mood);
    let mood = if (baseline.section == SongSection::Drop
        && matches!(parsed_mood, MoodId::Zen | MoodId::Retro))
        || (baseline.section == SongSection::Chorus && parsed_mood == MoodId::Zen)
    {
        baseline.mood
    } else {
        parsed_mood
    };
    let shader_id = sanitize_shader_for_mood(mood, &raw.shader_id, current_shader, seed);
    let palette_id = sanitize_from_table(&raw.palette_id, &VALID_PALETTES, &baseline.palette_id);
    let sanitized_fx =
        sanitize_from_table(&raw.post_fx_mode, &VALID_POST_FX_MODES, &baseline.post_fx_mode);
    let post_fx_mode = if baseline.section == SongSection::Drop {
        if matches!(sanitized_fx.as_str(), "clean" | "bloom" | "anime_cel") {
            baseline.post_fx_mode.clone()
        } else {
            sanitized_fx
        }
    } else if matches!(
        sanitized_fx.as_str(),
        "drop_laser" | "drop_prism" | "drop_strobe" | "drop_warp"
    ) {
        baseline.post_fx_mode.clone()
    } else {
        sanitized_fx
    };
    let sanitized_ov = sanitize_from_table(
        &raw.overlay_effect,
        &VALID_OVERLAY_EFFECTS,
        &baseline.overlay_effect,
    );
    let legacy_drop_overlays = [
        "shatter_drop",
        "beat_stomp_3d",
        "zoom_punch",
        "vortex_3d_spiral",
        "mirror_prism_3d",
        "spin_3d_y",
    ];
    let overlay_effect = if baseline.section == SongSection::Drop {
        if DROP_IMPACT_OVERLAYS.contains(&sanitized_ov.as_str())
            || legacy_drop_overlays.contains(&sanitized_ov.as_str())
        {
            sanitized_ov
        } else {
            baseline.overlay_effect.clone()
        }
    } else if DROP_IMPACT_OVERLAYS.contains(&sanitized_ov.as_str()) {
        baseline.overlay_effect.clone()
    } else {
        sanitized_ov
    };

    // Never touch user sliders: keep neutral 1.0 markers only.
    let intensity = 1.0_f32;
    let bg_bounce = 1.0_f32;

    let trimmed_reason = raw.reason_vi.trim();
    let reason_vi = if trimmed_reason.chars().count() >= 4 {
        trimmed_reason.chars().take(160).collect()
    } else {
        baseline.reason_vi.clone()
    };

    AiVjDecision {
        mood,
        shader_id,
        palette_id,
        post_fx_mode,
        overlay_effect,
        intensity,
        bg_bounce,
        arc: baseline.arc,
        section: baseline.section,
        generator,
        latency_ms,
        reason_vi,
    }
}

// ============================================================================
// Zero-Dependency HTTP/1.1 Localhost Client & Offline Manifest Scanner
// ============================================================================

/// Decodes an HTTP/1.1 `Transfer-Encoding: chunked` body stream into contiguous bytes.
pub fn decode_chunked_body(input: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len());
    let mut pos = 0_usize;

    while pos < input.len() {
        let Some(rel_end) = input[pos..].windows(2).position(|w| w == b"\r\n") else {
            break;
        };
        let line_bytes = &input[pos..pos + rel_end];
        let line_str = std::str::from_utf8(line_bytes)
            .map_err(|_| "Invalid UTF-8 in HTTP chunk size header".to_owned())?;
        let size_token = line_str
            .split(';')
            .next()
            .unwrap_or("")
            .trim();
        if size_token.is_empty() {
            pos += rel_end + 2;
            continue;
        }
        let chunk_len = usize::from_str_radix(size_token, 16)
            .map_err(|_| format!("Invalid hexadecimal chunk length: {size_token}"))?;
        pos += rel_end + 2;

        if chunk_len == 0 {
            break;
        }
        let end_data = pos
            .checked_add(chunk_len)
            .filter(|&end| end <= input.len())
            .ok_or_else(|| "Truncated HTTP chunk payload".to_owned())?;

        out.extend_from_slice(&input[pos..end_data]);
        pos = end_data;
        if input.get(pos..pos + 2) == Some(b"\r\n") {
            pos += 2;
        }
    }

    Ok(out)
}

fn parse_http_response(raw: &[u8]) -> Result<Vec<u8>, String> {
    let header_end = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or_else(|| "Malformed HTTP/1.1 response from Ollama".to_owned())?;

    let head_str = std::str::from_utf8(&raw[..header_end])
        .map_err(|_| "Invalid UTF-8 in Ollama HTTP headers".to_owned())?;
    let raw_body = &raw[header_end + 4..];

    let mut lines = head_str.lines();
    let status_line = lines
        .next()
        .ok_or_else(|| "Empty HTTP status line from Ollama".to_owned())?;
    let status_code = status_line
        .split_ascii_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or_else(|| format!("Unparseable HTTP status line: {status_line}"))?;

    if !(200..300).contains(&status_code) {
        let preview = String::from_utf8_lossy(&raw_body[..raw_body.len().min(180)]);
        return Err(format!("Ollama HTTP {status_code}: {preview}"));
    }

    let mut is_chunked = false;
    let mut content_length: Option<usize> = None;

    for line in lines {
        if let Some((name, val)) = line.split_once(':') {
            let key = name.trim();
            let v = val.trim();
            if key.eq_ignore_ascii_case("transfer-encoding")
                && v.to_ascii_lowercase().contains("chunked")
            {
                is_chunked = true;
            } else if key.eq_ignore_ascii_case("content-length") {
                content_length = v.parse::<usize>().ok();
            }
        }
    }

    if is_chunked {
        decode_chunked_body(raw_body)
    } else if let Some(expected_len) = content_length {
        Ok(raw_body[..raw_body.len().min(expected_len)].to_vec())
    } else {
        Ok(raw_body.to_vec())
    }
}

fn send_ollama_http(
    method: &str,
    path: &str,
    body: Option<&[u8]>,
    connect_timeout: Duration,
    read_timeout: Duration,
) -> Result<Vec<u8>, String> {
    let addr = SocketAddr::from(OLLAMA_ADDR);
    let mut stream = TcpStream::connect_timeout(&addr, connect_timeout)
        .map_err(|e| format!("Ollama localhost unreachable: {e}"))?;

    let _ = stream.set_read_timeout(Some(read_timeout));
    let _ = stream.set_write_timeout(Some(read_timeout));
    let _ = stream.set_nodelay(true);

    let payload = body.unwrap_or(&[]);
    let request_head = if body.is_some() {
        format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:11434\r\nContent-Type: application/json\r\nAccept: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            payload.len()
        )
    } else {
        format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:11434\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
        )
    };

    stream
        .write_all(request_head.as_bytes())
        .map_err(|e| format!("Failed writing HTTP request header: {e}"))?;
    if !payload.is_empty() {
        stream
            .write_all(payload)
            .map_err(|e| format!("Failed writing HTTP request body: {e}"))?;
    }
    let _ = stream.flush();

    let mut buf = Vec::with_capacity(4096);
    let mut chunk = [0_u8; 4096];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                if buf.len() + n > MAX_HTTP_RESPONSE_BYTES {
                    return Err("Ollama HTTP response exceeded safety cap".to_owned());
                }
                buf.extend_from_slice(&chunk[..n]);
            }
            Err(err)
                if err.kind() == std::io::ErrorKind::Interrupted =>
            {
                continue;
            }
            Err(err) => {
                if !buf.is_empty() && buf.windows(4).any(|w| w == b"\r\n\r\n") {
                    break;
                }
                return Err(format!("Failed reading Ollama HTTP response: {err}"));
            }
        }
    }

    parse_http_response(&buf)
}

#[derive(Debug, Deserialize)]
struct OllamaTagsResponse {
    #[serde(default)]
    models: Vec<OllamaTagEntry>,
}

#[derive(Debug, Deserialize)]
struct OllamaTagEntry {
    name: String,
}

#[derive(Debug, Deserialize)]
struct OllamaGenerateEnvelope {
    #[serde(default)]
    response: String,
}

fn probe_ollama_tags(connect_timeout: Duration) -> Option<Vec<String>> {
    let bytes = send_ollama_http(
        "GET",
        "/api/tags",
        None,
        connect_timeout,
        PROBE_READ_TIMEOUT,
    )
    .ok()?;
    let parsed: OllamaTagsResponse = serde_json::from_slice(&bytes).ok()?;
    let mut names = Vec::with_capacity(parsed.models.len());
    for entry in parsed.models {
        let trimmed = entry.name.trim();
        if !trimmed.is_empty() && !names.iter().any(|existing| existing == trimmed) {
            names.push(trimmed.to_owned());
        }
    }
    Some(names)
}

/// Scans an Ollama `.../manifests/registry.ollama.ai/library` directory on disk
/// so installed models (such as `llama3.2:latest`) appear even before `ollama serve` starts.
pub fn discover_manifests_from_library_dir(library_dir: &Path) -> Vec<String> {
    let mut discovered = Vec::new();
    let Ok(model_dirs) = fs::read_dir(library_dir) else {
        return discovered;
    };

    for model_entry in model_dirs.flatten() {
        let model_path = model_entry.path();
        if !model_path.is_dir() {
            continue;
        }
        let Some(model_name) = model_entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if model_name.starts_with('.') {
            continue;
        }
        let Ok(tag_entries) = fs::read_dir(&model_path) else {
            continue;
        };
        for tag_entry in tag_entries.flatten() {
            let tag_path = tag_entry.path();
            if !tag_path.is_file() {
                continue;
            }
            let Some(tag_name) = tag_entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            if tag_name.starts_with('.') {
                continue;
            }
            let full_tag = format!("{model_name}:{tag_name}");
            if !discovered.contains(&full_tag) {
                discovered.push(full_tag);
            }
        }
    }

    discovered.sort();
    discovered
}

fn current_exe_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
}

pub fn candidate_ollama_model_roots_in(exe_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut roots = Vec::with_capacity(5);
    if let Some(dir) = exe_dir {
        let portable_models = dir.join("ai").join("models");
        if portable_models.is_dir() {
            roots.push(portable_models);
        }
    }

    if let Some(env_dir) = std::env::var_os("OLLAMA_MODELS") {
        let p = PathBuf::from(env_dir);
        if !p.as_os_str().is_empty() && !roots.contains(&p) {
            roots.push(p);
        }
    }

    #[cfg(target_os = "windows")]
    {
        let workstation_hub = PathBuf::from(WORKSTATION_OLLAMA_HUB);
        if !roots.contains(&workstation_hub) {
            roots.push(workstation_hub);
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        for sys_ollama in [
            "/usr/share/ollama/.ollama/models",
            "/var/lib/ollama/.ollama/models",
        ] {
            let p = PathBuf::from(sys_ollama);
            if p.is_dir() && !roots.contains(&p) {
                roots.push(p);
            }
        }
    }

    if let Some(profile_dir) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))
    {
        let default_models = PathBuf::from(profile_dir).join(".ollama").join("models");
        if !roots.contains(&default_models) {
            roots.push(default_models);
        }
    }

    roots
}

fn candidate_ollama_model_roots() -> Vec<PathBuf> {
    candidate_ollama_model_roots_in(current_exe_dir().as_deref())
}

pub fn discover_offline_ollama_models() -> Vec<String> {
    let mut all_models = Vec::new();
    for root in candidate_ollama_model_roots() {
        let lib_dir = root
            .join("manifests")
            .join("registry.ollama.ai")
            .join("library");
        for tag in discover_manifests_from_library_dir(&lib_dir) {
            if !all_models.contains(&tag) {
                all_models.push(tag);
            }
        }
    }
    all_models
}

/// Resolves the best Ollama model tag from `available`, honoring explicit `requested` if valid,
/// else preferring lightweight 3B-4B models ideal for 4 GB VRAM GPUs.
pub fn select_preferred_ollama_model(requested: &str, available: &[String]) -> String {
    let req = requested.trim();
    if !req.is_empty() {
        if available.is_empty() {
            return req.to_owned();
        }
        if let Some(exact) = available.iter().find(|m| m.eq_ignore_ascii_case(req)) {
            return exact.clone();
        }
    }

    for pref in PREFERRED_OLLAMA_MODELS {
        if let Some(found) = available.iter().find(|m| m.eq_ignore_ascii_case(pref)) {
            return found.clone();
        }
        let prefix = format!("{pref}:");
        if let Some(found) = available
            .iter()
            .find(|m| m.to_ascii_lowercase().starts_with(&prefix))
        {
            return found.clone();
        }
    }

    available.first().cloned().unwrap_or_else(|| req.to_owned())
}

fn strip_markdown_json_fence(raw: &str) -> &str {
    let trimmed = raw.trim();
    let without_open = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .unwrap_or(trimmed)
        .trim();
    without_open
        .strip_suffix("```")
        .unwrap_or(without_open)
        .trim()
}

fn build_ollama_generate_payload(
    model: &str,
    dsp: &DspFrame,
    profile: AiGenreProfile,
    vram_saver: bool,
    current_shader: &str,
) -> serde_json::Value {
    let mood_str = serde_json::to_value(dsp.suggested_mood)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_else(|| "euphoric".to_owned());
    let arc_str = serde_json::to_value(dsp.emotional_arc)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_else(|| "warm_rise".to_owned());
    let section_str = serde_json::to_value(dsp.song_section)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_else(|| "verse".to_owned());
    let profile_str = serde_json::to_value(profile)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_else(|| "melodic".to_owned());

    let prompt = format!(
        "KAGURA VJ Climax & Drop Director. Select anime/electronic live stage scene avoiding currentShader=\"{current_shader}\". Never modify user sliders.\n\
         Telemetry: songSection={section_str} bpm={:.0} energy={:.2} sub={:.2} kick={:.2} mid={:.2} air={:.2} centroid={:.2} buildup={:.2} dspMood={mood_str} arc={arc_str} profile={profile_str}.\n\
         Choreography: chorus preserve dspMood(dark/action/cyberpunk/retro/euphoric kept intact; only lift zen->euphoric) with non-drop bloom/glitch; drop MAXIMUM concentrated FX(drop_laser/drop_prism/drop_strobe/drop_warp, drop_supernova/drop_bass_cannon/drop_lightning_storm/drop_laser_cage/drop_seismic_quake/drop_hyper_warp/drop_katana_blitz/drop_vortex_nova/drop_prism_cannon/drop_cyber_overload/drop_phoenix_flare/drop_sonic_boom/drop_atomic_pulse/drop_meteor_shower, NEVER zen or retro).\n\
         Rules: shaderId MUST match mood_01..mood_28 (or mood_01..mood_27 for dark/retro) (e.g. euphoric_03) and != \"{current_shader}\". reasonVi concise Vietnamese (<16 words).",
        dsp.bpm,
        dsp.energy,
        dsp.sub,
        dsp.kick,
        dsp.mid,
        dsp.air,
        dsp.spectral_centroid,
        dsp.buildup
    );

    let keep_alive = if vram_saver { "15s" } else { "5m" };

    json!({
        "model": model,
        "prompt": prompt,
        "stream": false,
        "keep_alive": keep_alive,
        "options": {
            "num_ctx": 1024,
            "num_predict": 120,
            "temperature": 0.15,
            "top_p": 0.85,
            "num_batch": 128
        },
        "format": {
            "type": "object",
            "properties": {
                "mood": {
                    "type": "string",
                    "enum": ["zen", "cyberpunk", "action", "euphoric", "dark", "retro"]
                },
                "shaderId": { "type": "string" },
                "paletteId": {
                    "type": "string",
                    "enum": &VALID_PALETTES[..]
                },
                "postFxMode": {
                    "type": "string",
                    "enum": &VALID_POST_FX_MODES[..]
                },
                "overlayEffect": {
                    "type": "string",
                    "enum": &VALID_OVERLAY_EFFECTS[..]
                },
                "reasonVi": { "type": "string" }
            },
            "required": [
                "mood",
                "shaderId",
                "paletteId",
                "postFxMode",
                "overlayEffect",
                "reasonVi"
            ]
        }
    })
}

pub fn locate_ollama_executable_in(exe_dir: Option<&Path>) -> PathBuf {
    if let Some(dir) = exe_dir {
        #[cfg(target_os = "windows")]
        let portable = dir.join("ai").join("ollama.exe");
        #[cfg(not(target_os = "windows"))]
        let portable = dir.join("ai").join("ollama");
        if portable.is_file() {
            return portable;
        }
    }
    #[cfg(target_os = "windows")]
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local_app_data)
            .join("Programs")
            .join("Ollama")
            .join("ollama.exe");
        if candidate.is_file() {
            return candidate;
        }
    }
    #[cfg(target_os = "macos")]
    {
        for p in [
            "/opt/homebrew/bin/ollama",
            "/usr/local/bin/ollama",
            "/Applications/Ollama.app/Contents/Resources/ollama",
        ] {
            let candidate = PathBuf::from(p);
            if candidate.is_file() {
                return candidate;
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        for p in ["/usr/local/bin/ollama", "/usr/bin/ollama"] {
            let candidate = PathBuf::from(p);
            if candidate.is_file() {
                return candidate;
            }
        }
        if let Some(home) = std::env::var_os("HOME") {
            let candidate = PathBuf::from(home).join(".local").join("bin").join("ollama");
            if candidate.is_file() {
                return candidate;
            }
        }
    }
    PathBuf::from("ollama")
}

fn locate_ollama_executable() -> PathBuf {
    locate_ollama_executable_in(current_exe_dir().as_deref())
}

// ============================================================================
// Thread-Safe `AiDirectorManager` State
// ============================================================================

struct DirectorInner {
    config: AiEngineConfig,
    ollama_reachable: bool,
    available_models: Vec<String>,
    cache_hits: u64,
    total_inferences: u64,
    last_latency_ms: u64,
    variation_counter: u64,
    cache: AcousticLruCache,
}

impl DirectorInner {
    fn compute_active_model(&self) -> String {
        match self.config.backend {
            AiBackendMode::EmbeddedNeural => "embedded-neural-v1".to_owned(),
            AiBackendMode::OllamaLocal if self.ollama_reachable && !self.config.ollama_model.is_empty() => {
                self.config.ollama_model.clone()
            }
            AiBackendMode::OllamaLocal if !self.config.ollama_model.is_empty() => {
                format!("{} (offline -> acoustic)", self.config.ollama_model)
            }
            _ => "kagura-acoustic-v2".to_owned(),
        }
    }

    fn snapshot_status(&self) -> AiModelStatus {
        AiModelStatus {
            ollama_reachable: self.ollama_reachable,
            available_models: self.available_models.clone(),
            active_model: self.compute_active_model(),
            cache_hits: self.cache_hits,
            total_inferences: self.total_inferences,
            last_latency_ms: self.last_latency_ms,
            config: self.config.clone(),
        }
    }
}

#[derive(Clone)]
pub struct AiDirectorManager {
    inner: Arc<Mutex<DirectorInner>>,
}

const _: fn() = || {
    fn assert_send_sync<T: Send + Sync>() {}
    assert_send_sync::<AiDirectorManager>();
};

impl Default for AiDirectorManager {
    fn default() -> Self {
        Self::new()
    }
}

impl AiDirectorManager {
    /// Creates a new `AiDirectorManager` with offline manifest discovery and initial status.
    pub fn new() -> Self {
        let offline_models = discover_offline_ollama_models();
        let resolved_model = select_preferred_ollama_model("", &offline_models);
        let config = AiEngineConfig {
            ollama_model: resolved_model,
            ..AiEngineConfig::default()
        };

        Self {
            inner: Arc::new(Mutex::new(DirectorInner {
                config,
                ollama_reachable: false,
                available_models: offline_models,
                cache_hits: 0,
                total_inferences: 0,
                last_latency_ms: 0,
                variation_counter: 0,
                cache: AcousticLruCache::new(LRU_CACHE_CAPACITY),
            })),
        }
    }

    /// Creates an isolated `AiDirectorManager` without probing localhost sockets (for deterministic unit tests).
    #[cfg(test)]
    pub fn new_offline_for_test() -> Self {
        Self {
            inner: Arc::new(Mutex::new(DirectorInner {
                config: AiEngineConfig::default(),
                ollama_reachable: false,
                available_models: Vec::new(),
                cache_hits: 0,
                total_inferences: 0,
                last_latency_ms: 0,
                variation_counter: 0,
                cache: AcousticLruCache::new(LRU_CACHE_CAPACITY),
            })),
        }
    }

    /// Instant non-blocking snapshot of the cached AI status (`0.000 ms`, never touches sockets).
    pub fn snapshot_cached_status(&self) -> AiModelStatus {
        self.inner.lock().snapshot_status()
    }

    /// Probes `/api/tags` (with offline disk manifest fallback) and returns the latest `AiModelStatus`.
    pub fn status(&self) -> AiModelStatus {
        let live_tags = probe_ollama_tags(PROBE_CONNECT_TIMEOUT);
        let offline_tags = if live_tags.is_none() {
            discover_offline_ollama_models()
        } else {
            Vec::new()
        };

        let mut inner = self.inner.lock();
        if let Some(tags) = live_tags {
            inner.ollama_reachable = true;
            if !tags.is_empty() {
                inner.available_models = tags;
            } else if inner.available_models.is_empty() {
                inner.available_models = discover_offline_ollama_models();
            }
        } else {
            inner.ollama_reachable = false;
            if !offline_tags.is_empty() {
                inner.available_models = offline_tags;
            }
        }

        let resolved =
            select_preferred_ollama_model(&inner.config.ollama_model, &inner.available_models);
        if !resolved.is_empty() {
            inner.config.ollama_model = resolved;
        }

        inner.snapshot_status()
    }

    /// Updates `AiEngineConfig`, auto-resolving `ollama_model` when needed, and returns refreshed status.
    /// Skips the 350ms Ollama TCP probe when switching to EmbeddedNeural or AcousticFast!
    pub fn set_config(&self, mut config: AiEngineConfig) -> AiModelStatus {
        let need_ollama_probe = config.backend == AiBackendMode::OllamaLocal;
        let live_tags = if need_ollama_probe {
            probe_ollama_tags(PROBE_CONNECT_TIMEOUT)
        } else {
            None
        };
        let offline_tags = if need_ollama_probe && live_tags.is_none() {
            discover_offline_ollama_models()
        } else {
            Vec::new()
        };

        let mut inner = self.inner.lock();
        if need_ollama_probe {
            if let Some(tags) = live_tags {
                inner.ollama_reachable = true;
                if !tags.is_empty() {
                    inner.available_models = tags;
                }
            } else {
                inner.ollama_reachable = false;
                if !offline_tags.is_empty() {
                    inner.available_models = offline_tags;
                }
            }
        }

        config.ollama_model =
            select_preferred_ollama_model(&config.ollama_model, &inner.available_models);
        inner.config = config;
        inner.snapshot_status()
    }

    /// Generates or retrieves a cached `AiVjDecision` without holding locks across network I/O.
    pub fn request_scene(
        &self,
        dsp: &DspFrame,
        current_shader: &str,
    ) -> Result<AiVjDecision, String> {
        let (config, cache_key, seed, bypass_cache) = {
            let mut inner = self.inner.lock();
            let cfg = inner.config.clone();
            let key = CacheKey::from_telemetry(cfg.backend, cfg.profile, dsp);
            let bypass_cache =
                cfg.backend == AiBackendMode::EmbeddedNeural && dsp.song_section == SongSection::Drop;

            if !bypass_cache {
                if let Some(mut cached) = inner.cache.get(&key, current_shader) {
                    inner.cache_hits = inner.cache_hits.wrapping_add(1);
                    inner.total_inferences = inner.total_inferences.wrapping_add(1);
                    inner.last_latency_ms = 0;
                    cached.latency_ms = 0;
                    cached.arc = dsp.emotional_arc;
                    cached.section = dsp.song_section;
                    cached.generator = format!("{} / cache", cached.generator);
                    return Ok(cached);
                }
            }

            inner.variation_counter = inner.variation_counter.wrapping_add(1);
            (cfg, key, inner.variation_counter, bypass_cache)
        };

        let started = Instant::now();

        let (decision, ollama_ok) = match config.backend {
            AiBackendMode::EmbeddedNeural => {
                let d = crate::embedded_ai::infer_embedded_scene(
                    dsp,
                    config.profile,
                    current_shader,
                    seed as usize,
                    config.vram_saver,
                    started,
                );
                (d, None)
            }
            AiBackendMode::AcousticFast => {
                let mut d = build_tactical_decision(dsp, config.profile, current_shader, seed);
                d.latency_ms = started.elapsed().as_millis() as u64;
                (d, None)
            }
            AiBackendMode::OllamaLocal => {
                let tactical_baseline =
                    build_tactical_decision(dsp, config.profile, current_shader, seed);
                let model_to_use = if config.ollama_model.trim().is_empty() {
                    let discovered = probe_ollama_tags(PROBE_CONNECT_TIMEOUT)
                        .unwrap_or_else(discover_offline_ollama_models);
                    select_preferred_ollama_model("", &discovered)
                } else {
                    config.ollama_model.clone()
                };

                if model_to_use.is_empty() {
                    let mut fallback = tactical_baseline;
                    fallback.latency_ms = started.elapsed().as_millis() as u64;
                    fallback.generator = "kagura-acoustic-v2 / fallback".to_owned();
                    (fallback, Some(false))
                } else {
                    match invoke_ollama_generate(
                        &model_to_use,
                        dsp,
                        config.profile,
                        config.vram_saver,
                        current_shader,
                        &tactical_baseline,
                        seed as usize,
                        started,
                    ) {
                        Ok(llm_decision) => (llm_decision, Some(true)),
                        Err(_) => {
                            let mut fallback = tactical_baseline;
                            fallback.latency_ms = started.elapsed().as_millis() as u64;
                            fallback.generator = "kagura-acoustic-v2 / fallback".to_owned();
                            (fallback, Some(false))
                        }
                    }
                }
            }
        };

        let mut inner = self.inner.lock();
        if let Some(reach) = ollama_ok {
            inner.ollama_reachable = reach;
        }
        inner.total_inferences = inner.total_inferences.wrapping_add(1);
        inner.last_latency_ms = decision.latency_ms;
        if !bypass_cache {
            inner.cache.put(cache_key, decision.clone());
        }

        Ok(decision)
    }

    /// Wakes `ollama serve` in the background (detached, zero console popup on Windows) if offline,
    /// polling `/api/tags` up to `3000ms` until ready.
    pub fn wake_local_ollama(&self) -> Result<AiModelStatus, String> {
        if probe_ollama_tags(PROBE_CONNECT_TIMEOUT).is_some() {
            return Ok(self.status());
        }

        let exe = locate_ollama_executable();
        let mut cmd = Command::new(&exe);
        cmd.arg("serve")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        // Prioritize portable <exe_dir>/ai/models if present; otherwise wire workstation hub
        // if OLLAMA_MODELS is unset on host and manifests directory exists.
        let portable_models = current_exe_dir().map(|d| d.join("ai").join("models"));
        if let Some(ref p_dir) = portable_models {
            if p_dir.is_dir() {
                cmd.env("OLLAMA_MODELS", p_dir);
            } else if std::env::var_os("OLLAMA_MODELS").is_none()
                && Path::new(WORKSTATION_OLLAMA_HUB).join("manifests").is_dir()
            {
                cmd.env("OLLAMA_MODELS", WORKSTATION_OLLAMA_HUB);
            }
        } else if std::env::var_os("OLLAMA_MODELS").is_none()
            && Path::new(WORKSTATION_OLLAMA_HUB).join("manifests").is_dir()
        {
            cmd.env("OLLAMA_MODELS", WORKSTATION_OLLAMA_HUB);
        }

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        cmd.spawn()
            .map_err(|e| format!("Không thể khởi chạy nền ollama serve ({}): {e}", exe.display()))?;

        for _ in 0..10 {
            thread::sleep(Duration::from_millis(300));
            if probe_ollama_tags(PROBE_CONNECT_TIMEOUT).is_some() {
                break;
            }
        }

        Ok(self.status())
    }
}

#[allow(clippy::too_many_arguments)]
fn invoke_ollama_generate(
    model: &str,
    dsp: &DspFrame,
    profile: AiGenreProfile,
    vram_saver: bool,
    current_shader: &str,
    baseline: &AiVjDecision,
    seed: usize,
    started: Instant,
) -> Result<AiVjDecision, String> {
    let payload = build_ollama_generate_payload(model, dsp, profile, vram_saver, current_shader);
    let body_bytes =
        serde_json::to_vec(&payload).map_err(|e| format!("Serialize Ollama payload failed: {e}"))?;

    let resp_bytes = send_ollama_http(
        "POST",
        "/api/generate",
        Some(&body_bytes),
        PROBE_CONNECT_TIMEOUT,
        GENERATE_READ_TIMEOUT,
    )?;

    let envelope: OllamaGenerateEnvelope = serde_json::from_slice(&resp_bytes)
        .map_err(|e| format!("Invalid Ollama /api/generate JSON envelope: {e}"))?;

    let cleaned = strip_markdown_json_fence(&envelope.response);
    let raw_decision: RawLlmDecision = serde_json::from_str(cleaned)
        .map_err(|e| format!("Invalid structured JSON from Ollama model: {e}"))?;

    let latency_ms = started.elapsed().as_millis() as u64;
    let generator_tag = if vram_saver {
        format!("ollama:{model} / 4GB-saver")
    } else {
        format!("ollama:{model}")
    };

    Ok(sanitize_llm_decision(
        raw_decision,
        baseline,
        current_shader,
        seed,
        generator_tag,
        latency_ms,
    ))
}

// ============================================================================
// Unit Tests
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_dsp_frame() -> DspFrame {
        DspFrame {
            time: 24.5,
            bpm: 128.0,
            beat_phase: 0.25,
            bar_phase: 0.5,
            beat_count: 48,
            sub: 0.65,
            kick: 0.78,
            bass: 0.60,
            low_mid: 0.48,
            mid: 0.72,
            presence: 0.68,
            air: 0.64,
            energy: 0.68,
            beat_pulse: 0.82,
            buildup: 0.12,
            drop_impulse: 0.85,
            suggested_mood: MoodId::Euphoric,
            confidence: 0.84,
            spectral_centroid: 0.58,
            emotional_arc: EmotionalArc::EuphoricRelease,
            song_section: SongSection::Drop,
            spectrum64: vec![0.25; 64],
            peak_hold64: vec![0.35; 64],
            speed_drive: 0.72,
        }
    }

    #[test]
    fn tactical_heuristic_and_quantized_lru_cache_should_hit_on_identical_telemetry() {
        let manager = AiDirectorManager::new_offline_for_test();
        {
            let mut inner = manager.inner.lock();
            inner.config.backend = AiBackendMode::AcousticFast;
        }
        let dsp = sample_dsp_frame();

        let first = manager
            .request_scene(&dsp, "euphoric_01")
            .expect("first acoustic inference should succeed");
        assert_ne!(first.shader_id, "euphoric_01");
        assert!(EUPHORIC_SHADERS.contains(&first.shader_id.as_str()));
        assert!(VALID_PALETTES.contains(&first.palette_id.as_str()));
        assert!(VALID_POST_FX_MODES.contains(&first.post_fx_mode.as_str()));
        assert!(VALID_OVERLAY_EFFECTS.contains(&first.overlay_effect.as_str()));

        // Slightly perturbed frame within the exact same quantized bucket -> 0ms LRU cache hit!
        let slightly_shifted = DspFrame {
            bpm: 129.2,    // (128/8).round() == 16, (129.2/8).round() == 16
            energy: 0.66,  // (0.68*5).round() == 3, (0.66*5).round() == 3
            ..dsp.clone()
        };

        let second = manager
            .request_scene(&slightly_shifted, "euphoric_01")
            .expect("second acoustic inference should hit cache");

        assert_eq!(second.shader_id, first.shader_id);
        assert_eq!(second.latency_ms, 0);
        assert!(
            second.generator.ends_with("/ cache"),
            "expected cache tag in generator, got {}",
            second.generator
        );

        let snap = manager.inner.lock().snapshot_status();
        assert_eq!(snap.cache_hits, 1);
        assert_eq!(snap.total_inferences, 2);

        // Passing the cached shader as `current_shader` must bypass cache so it never repeats!
        let rotated = manager
            .request_scene(&dsp, &first.shader_id)
            .expect("rotated inference should avoid current_shader");
        assert_ne!(rotated.shader_id, first.shader_id);
    }

    #[test]
    fn canonical_id_sanitizer_should_eliminate_all_hallucinations() {
        let dsp = sample_dsp_frame();
        let baseline = build_tactical_decision(&dsp, AiGenreProfile::Melodic, "cyberpunk_02", 3);

        let hallucinated = RawLlmDecision {
            mood: "cyberpunk".to_owned(),
            shader_id: "cyberpunk_02".to_owned(), // Collides with current_shader!
            palette_id: "made_up_neon_palette".to_owned(),
            post_fx_mode: "ultra_raytrace_blur".to_owned(),
            overlay_effect: "nonexistent_3d_dragon".to_owned(),
            reason_vi: "ok".to_owned(), // Too short -> falls back cleanly
        };

        let clean = sanitize_llm_decision(
            hallucinated,
            &baseline,
            "cyberpunk_02",
            4,
            "ollama:llama3.2:latest / 4GB-saver".to_owned(),
            42,
        );

        assert_eq!(clean.mood, MoodId::Cyberpunk);
        assert_ne!(clean.shader_id, "cyberpunk_02");
        assert!(CYBERPUNK_SHADERS.contains(&clean.shader_id.as_str()));
        assert!(VALID_PALETTES.contains(&clean.palette_id.as_str()));
        assert!(VALID_POST_FX_MODES.contains(&clean.post_fx_mode.as_str()));
        assert!(VALID_OVERLAY_EFFECTS.contains(&clean.overlay_effect.as_str()));
        for removed_anime_id in [
            "manga_impact",
            "katana_reveal",
            "speedline_stamp",
            "halftone_pop",
            "aura_flame",
            "title_card_cut",
        ] {
            assert!(!VALID_OVERLAY_EFFECTS.contains(&removed_anime_id));
        }
        assert!((clean.intensity - 1.0).abs() < f32::EPSILON);
        assert!((clean.bg_bounce - 1.0).abs() < f32::EPSILON);
        assert_eq!(clean.section, SongSection::Drop);
        assert_eq!(clean.reason_vi, baseline.reason_vi);
    }

    #[test]
    fn default_config_enables_auto_copilot_and_concentrates_fx_on_drop_without_slider_overrides() {
        let cfg = AiEngineConfig::default();
        assert!(cfg.auto_co_pilot, "auto_co_pilot should default to true");
        let parsed_empty: AiEngineConfig =
            serde_json::from_str("{}").expect("empty JSON should deserialize with defaults");
        assert!(parsed_empty.auto_co_pilot);

        let base = sample_dsp_frame();

        let chorus_dsp = DspFrame {
            energy: 0.65,
            kick: 0.75,
            drop_impulse: 0.0,
            song_section: SongSection::Chorus,
            ..base.clone()
        };
        let drop_dsp = DspFrame {
            energy: 0.82,
            kick: 0.90,
            sub: 0.80,
            drop_impulse: 0.95,
            suggested_mood: MoodId::Action,
            emotional_arc: EmotionalArc::HeavyTurn,
            song_section: SongSection::Drop,
            ..base
        };

        let chorus_dec =
            build_tactical_decision(&chorus_dsp, AiGenreProfile::Melodic, "euphoric_01", 3);
        let drop_dec =
            build_tactical_decision(&drop_dsp, AiGenreProfile::EdmHard, "action_01", 4);

        // User sliders are never overridden by AI decisions
        assert!((chorus_dec.intensity - 1.0).abs() < f32::EPSILON);
        assert!((chorus_dec.bg_bounce - 1.0).abs() < f32::EPSILON);
        assert!((drop_dec.intensity - 1.0).abs() < f32::EPSILON);
        assert!((drop_dec.bg_bounce - 1.0).abs() < f32::EPSILON);

        // Chorus switches climax scene cleanly while preserving Dark/Action/Cyberpunk/Retro moods and saving Drop FX for Drop
        assert_eq!(chorus_dec.mood, MoodId::Euphoric);
        assert!(matches!(chorus_dec.post_fx_mode.as_str(), "bloom" | "glitch"));
        assert!(!DROP_IMPACT_OVERLAYS.contains(&chorus_dec.overlay_effect.as_str()));
        assert!(chorus_dec.reason_vi.contains("[CAO TRÀO / CHORUS]"));

        for preserved_mood in [MoodId::Dark, MoodId::Action, MoodId::Cyberpunk, MoodId::Retro] {
            let mood_chorus = DspFrame {
                suggested_mood: preserved_mood,
                ..chorus_dsp.clone()
            };
            let dec = build_tactical_decision(&mood_chorus, AiGenreProfile::Melodic, "zen_01", 2);
            assert_eq!(
                dec.mood, preserved_mood,
                "Chorus must preserve {:?} from Mood 2.0",
                preserved_mood
            );
            assert!(matches!(dec.post_fx_mode.as_str(), "bloom" | "glitch"));
            assert!(!DROP_IMPACT_OVERLAYS.contains(&dec.overlay_effect.as_str()));
        }
        let zen_chorus = DspFrame {
            suggested_mood: MoodId::Zen,
            ..chorus_dsp
        };
        let lifted_dec = build_tactical_decision(&zen_chorus, AiGenreProfile::Melodic, "zen_01", 2);
        assert_eq!(lifted_dec.mood, MoodId::Euphoric);

        // Drop concentrates explosive Drop Post-FX and Drop Impact overlay
        assert_ne!(drop_dec.mood, MoodId::Zen);
        assert_ne!(drop_dec.mood, MoodId::Retro);
        assert!(
            DROP_POST_FX.contains(&drop_dec.post_fx_mode.as_str()),
            "expected Drop Post-FX in DROP_POST_FX, got {}",
            drop_dec.post_fx_mode
        );
        assert!(
            DROP_IMPACT_OVERLAYS.contains(&drop_dec.overlay_effect.as_str()),
            "expected Drop Impact overlay on Drop, got {}",
            drop_dec.overlay_effect
        );
        assert!(drop_dec.reason_vi.contains("[DROP BÙNG NỔ]"));

        // Verify Ollama sanitizer enforces Drop FX and rejects Zen/clean on Drop while keeping sliders neutral
        let weak_llm = RawLlmDecision {
            mood: "zen".to_owned(),
            shader_id: "zen_01".to_owned(),
            palette_id: "akira".to_owned(),
            post_fx_mode: "clean".to_owned(),
            overlay_effect: "sumie_brush".to_owned(),
            reason_vi: "Drop cực mạnh bùng nổ".to_owned(),
        };
        let enforced = sanitize_llm_decision(
            weak_llm,
            &drop_dec,
            "action_01",
            5,
            "ollama:llama3.2:latest".to_owned(),
            15,
        );
        assert_ne!(enforced.mood, MoodId::Zen);
        assert!(DROP_POST_FX.contains(&enforced.post_fx_mode.as_str()));
        assert_ne!(enforced.overlay_effect, "sumie_brush");
        assert!((enforced.intensity - 1.0).abs() < f32::EPSILON);
        assert!((enforced.bg_bounce - 1.0).abs() < f32::EPSILON);

        // Verify sanitizer accepts both new DROP_IMPACT_OVERLAYS + new DROP_POST_FX on Drop
        let drop_llm = RawLlmDecision {
            mood: "dark".to_owned(),
            shader_id: "dark_03".to_owned(),
            palette_id: "phonk_devil".to_owned(),
            post_fx_mode: "drop_laser".to_owned(),
            overlay_effect: "drop_supernova".to_owned(),
            reason_vi: "Drop laser siêu tân tinh".to_owned(),
        };
        let accepted_drop = sanitize_llm_decision(
            drop_llm,
            &drop_dec,
            "action_01",
            5,
            "ollama:llama3.2:latest".to_owned(),
            12,
        );
        assert_eq!(accepted_drop.post_fx_mode, "drop_laser");
        assert_eq!(accepted_drop.overlay_effect, "drop_supernova");

        let payload = build_ollama_generate_payload(
            "llama3.2:latest",
            &drop_dsp,
            AiGenreProfile::EdmHard,
            true,
            "action_01",
        );
        let prompt_str = payload["prompt"].as_str().unwrap_or("");
        assert!(
            prompt_str.contains("songSection=drop")
                && prompt_str.contains("Never modify user sliders")
                && prompt_str.contains("drop_laser"),
            "expected Ollama prompt to include songSection=drop, slider lock, and drop_laser, got: {prompt_str}"
        );
        assert!(payload["format"]["properties"]["intensity"].is_null());
        assert!(payload["format"]["properties"]["bgBounce"].is_null());
    }

    #[test]
    fn canonical_tables_should_match_78_overlays_14_drop_overlays_and_9_post_fx() {
        use std::collections::HashSet;

        assert_eq!(VALID_POST_FX_MODES.len(), 9);
        assert_eq!(DROP_POST_FX.len(), 4);
        for fx in DROP_POST_FX {
            assert!(VALID_POST_FX_MODES.contains(&fx));
        }

        let unique_overlays: HashSet<&str> = VALID_OVERLAY_EFFECTS.iter().copied().collect();
        assert_eq!(VALID_OVERLAY_EFFECTS.len(), 78);
        assert_eq!(unique_overlays.len(), 78);

        let unique_drop_ov: HashSet<&str> = DROP_IMPACT_OVERLAYS.iter().copied().collect();
        assert_eq!(DROP_IMPACT_OVERLAYS.len(), 14);
        assert_eq!(unique_drop_ov.len(), 14);
        for ov in DROP_IMPACT_OVERLAYS {
            assert!(unique_overlays.contains(ov));
        }
    }

    #[test]
    fn chunked_http_decoder_and_offline_manifest_scanner_should_parse_cleanly() {
        // 1. Verify HTTP/1.1 Transfer-Encoding: chunked body + full HTTP response parser
        let c1 = "{\"models\":[{\"name";
        let c2 = "\":\"llama3.2:latest\"}]}";
        let raw_http = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n{:x};ext=ignore\r\n{c1}\r\n{:x}\r\n{c2}\r\n0\r\n\r\n",
            c1.len(),
            c2.len()
        );
        let decoded =
            parse_http_response(raw_http.as_bytes()).expect("chunked HTTP response should decode");
        let parsed: OllamaTagsResponse =
            serde_json::from_slice(&decoded).expect("decoded JSON should parse");
        assert_eq!(parsed.models.len(), 1);
        assert_eq!(parsed.models[0].name, "llama3.2:latest");

        // 2. Verify offline Ollama disk manifest discovery (`.../library/<model>/<tag>`)
        let unique_dir = std::env::temp_dir().join(format!(
            "kagura_ollama_manifest_test_{}",
            std::process::id()
        ));
        let lib_dir = unique_dir
            .join("manifests")
            .join("registry.ollama.ai")
            .join("library");
        let llama_dir = lib_dir.join("llama3.2");
        let qwen_dir = lib_dir.join("qwen2.5");

        let _ = fs::remove_dir_all(&unique_dir);
        fs::create_dir_all(&llama_dir).expect("create llama3.2 manifest dir");
        fs::create_dir_all(&qwen_dir).expect("create qwen2.5 manifest dir");
        fs::write(llama_dir.join("latest"), b"{}").expect("write llama3.2:latest manifest");
        fs::write(qwen_dir.join("3b"), b"{}").expect("write qwen2.5:3b manifest");

        let tags = discover_manifests_from_library_dir(&lib_dir);
        let _ = fs::remove_dir_all(&unique_dir);

        assert_eq!(
            tags,
            vec!["llama3.2:latest".to_owned(), "qwen2.5:3b".to_owned()]
        );
        assert_eq!(select_preferred_ollama_model("", &tags), "qwen2.5:3b");
        assert_eq!(
            select_preferred_ollama_model("llama3.2:latest", &tags),
            "llama3.2:latest"
        );
    }

    #[test]
    fn shader_catalog_tables_should_match_166_unique_ids_across_six_moods() {
        use std::collections::HashSet;

        assert_eq!(ZEN_SHADERS.len(), 28);
        assert_eq!(CYBERPUNK_SHADERS.len(), 28);
        assert_eq!(ACTION_SHADERS.len(), 28);
        assert_eq!(EUPHORIC_SHADERS.len(), 28);
        assert_eq!(DARK_SHADERS.len(), 27);
        assert_eq!(RETRO_SHADERS.len(), 27);

        let mood_tables: [(MoodId, &str, &[&str]); 6] = [
            (MoodId::Zen, "zen", &ZEN_SHADERS),
            (MoodId::Cyberpunk, "cyberpunk", &CYBERPUNK_SHADERS),
            (MoodId::Action, "action", &ACTION_SHADERS),
            (MoodId::Euphoric, "euphoric", &EUPHORIC_SHADERS),
            (MoodId::Dark, "dark", &DARK_SHADERS),
            (MoodId::Retro, "retro", &RETRO_SHADERS),
        ];

        let mut unique_ids = HashSet::new();
        let mut total = 0_usize;

        for (mood, prefix, expected_slice) in mood_tables {
            let resolved = shaders_for_mood(mood);
            assert_eq!(resolved, expected_slice);
            total += resolved.len();
            for (idx, &id) in resolved.iter().enumerate() {
                assert_eq!(id, format!("{prefix}_{:02}", idx + 1));
                assert!(
                    unique_ids.insert(id),
                    "duplicate shader ID found in catalog: {id}"
                );
            }
        }

        assert_eq!(total, 166);
        assert_eq!(unique_ids.len(), 166);
    }

    #[test]
    fn embedded_neural_default_mode_and_drop_cache_bypass_should_work() {
        assert_eq!(AiBackendMode::default(), AiBackendMode::EmbeddedNeural);
        let cfg = AiEngineConfig::default();
        assert_eq!(cfg.backend, AiBackendMode::EmbeddedNeural);

        let manager = AiDirectorManager::new_offline_for_test();
        let status = manager.inner.lock().snapshot_status();
        assert_eq!(status.active_model, "embedded-neural-v1");

        // Drop transitions MUST bypass LRU cache on EmbeddedNeural
        let drop_dsp = sample_dsp_frame();
        let drop1 = manager
            .request_scene(&drop_dsp, "euphoric_01")
            .expect("embedded drop 1");
        let drop2 = manager
            .request_scene(&drop_dsp, "euphoric_01")
            .expect("embedded drop 2");
        assert_eq!(drop1.generator, "embedded-neural-v1");
        assert_eq!(drop2.generator, "embedded-neural-v1");
        assert_eq!(manager.inner.lock().snapshot_status().cache_hits, 0);

        // Non-Drop Chorus CAN hit LRU cache
        let chorus_dsp = DspFrame {
            song_section: SongSection::Chorus,
            drop_impulse: 0.0,
            ..drop_dsp
        };
        let ch1 = manager
            .request_scene(&chorus_dsp, "euphoric_01")
            .expect("embedded chorus 1");
        assert_eq!(ch1.generator, "embedded-neural-v1");
        let ch2 = manager
            .request_scene(&chorus_dsp, "euphoric_01")
            .expect("embedded chorus 2");
        assert!(ch2.generator.ends_with("/ cache"));
        assert_eq!(manager.inner.lock().snapshot_status().cache_hits, 1);
    }

    #[test]
    fn portable_ai_discovery_prioritizes_exe_ai_directory() {
        let base_dir = std::env::temp_dir().join(format!(
            "kagura_portable_ai_test_{}",
            std::process::id()
        ));
        let ai_dir = base_dir.join("ai");
        let ai_models = ai_dir.join("models");
        #[cfg(target_os = "windows")]
        let ai_exe = ai_dir.join("ollama.exe");
        #[cfg(not(target_os = "windows"))]
        let ai_exe = ai_dir.join("ollama");

        let _ = fs::remove_dir_all(&base_dir);
        fs::create_dir_all(&ai_models).expect("create portable ai/models");
        fs::write(&ai_exe, b"stub").expect("create portable ai/ollama.exe");

        let resolved_exe = locate_ollama_executable_in(Some(&base_dir));
        assert_eq!(resolved_exe, ai_exe);

        let roots = candidate_ollama_model_roots_in(Some(&base_dir));
        assert_eq!(roots.first(), Some(&ai_models));

        let _ = fs::remove_dir_all(&base_dir);

        // Missing portable dir falls back gracefully without panicking
        let fallback_roots = candidate_ollama_model_roots_in(Some(&base_dir));
        assert!(!fallback_roots.contains(&ai_models));
    }
}
