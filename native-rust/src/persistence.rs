//! Profile & Preset Persistence (`kagura-settings.json`) with Legacy Backward Compatibility
//! and Strict Manual Brand Save (`savedOverlayBrand`).
//!
//! Enforces all KAGURA VJ persistence guardrails (`AGENTS.md`):
//! 1. **Manual Brand Save (`savedOverlayBrand`)**: Live typing of DJ Text, Subtext, Display Mode,
//!    Logo, or Text/Logo Scale updates the live Stage immediately, but ONLY writes to disk when the
//!    operator explicitly clicks `"Lưu Chữ & Logo"` (`Save Text & Logo`) or `"Lưu mẫu"` (`Save preset`)!
//! 2. **No Personal Default Names**: Clean `"DJ KAGURA"` / `"TOKYO NIGHT"` defaults.
//! 3. **Transient Stripping & Fingerprint Deduplication**: Never persists `blackout`, `activeTriggers`,
//!    or live FPS telemetry; skips disk writes if the serialized JSON fingerprint has not changed.

use std::collections::hash_map::DefaultHasher;
use std::collections::HashSet;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::sync::mpsc::{self, SyncSender};
use std::thread;

use serde::{Deserialize, Serialize};

use crate::ai_director::AiEngineConfig;
use crate::gpu_stage::StageAtmosphereMode;
use crate::ui_labels::UiLang;
use crate::video_deck::VideoDeckSettings;
use crate::video_exporter::VideoExportSettings;

/// User-controlled visual effect enable/disable filter (Master Layer switches + per-effect pool filter).
/// Empty `disabled_*` sets mean ALL effects are enabled (100% backward compatible with existing profiles).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectVisibilityFilter {
    #[serde(default = "default_true")]
    pub enable_transitions: bool,
    #[serde(default = "default_true")]
    pub enable_post_fx: bool,
    #[serde(default = "default_true")]
    pub enable_drop_impacts: bool,
    #[serde(default = "default_true")]
    pub enable_hype_fx: bool,
    #[serde(default = "default_true")]
    pub enable_beat_bounce: bool,
    #[serde(default)]
    pub disabled_shaders: HashSet<String>,
    #[serde(default)]
    pub disabled_transitions: HashSet<String>,
    #[serde(default)]
    pub disabled_post_fx: HashSet<String>,
    #[serde(default)]
    pub disabled_overlay_fx: HashSet<String>,
    #[serde(default)]
    pub disabled_drop_impacts: HashSet<String>,
    #[serde(default)]
    pub disabled_hypes: HashSet<String>,
}

impl Default for EffectVisibilityFilter {
    fn default() -> Self {
        Self {
            enable_transitions: true,
            enable_post_fx: true,
            enable_drop_impacts: true,
            enable_hype_fx: true,
            enable_beat_bounce: true,
            disabled_shaders: HashSet::new(),
            disabled_transitions: HashSet::new(),
            disabled_post_fx: HashSet::new(),
            disabled_overlay_fx: HashSet::new(),
            disabled_drop_impacts: HashSet::new(),
            disabled_hypes: HashSet::new(),
        }
    }
}

impl EffectVisibilityFilter {
    #[inline]
    pub fn is_shader_enabled(&self, id: &str) -> bool {
        !self.disabled_shaders.contains(id)
    }

    #[inline]
    pub fn is_transition_enabled(&self, id: &str) -> bool {
        self.enable_transitions && !self.disabled_transitions.contains(id)
    }

    #[inline]
    pub fn is_post_fx_enabled(&self, id: &str) -> bool {
        self.enable_post_fx && !self.disabled_post_fx.contains(id)
    }

    #[inline]
    pub fn is_overlay_fx_enabled(&self, id: &str) -> bool {
        !self.disabled_overlay_fx.contains(id)
    }

    #[inline]
    pub fn is_drop_impact_enabled(&self, id: &str) -> bool {
        self.enable_drop_impacts && !self.disabled_drop_impacts.contains(id)
    }

    #[inline]
    pub fn is_hype_enabled(&self, id: &str) -> bool {
        self.enable_hype_fx && !self.disabled_hypes.contains(id)
    }

    pub fn total_disabled_items(&self) -> usize {
        self.disabled_shaders.len()
            + self.disabled_transitions.len()
            + self.disabled_post_fx.len()
            + self.disabled_overlay_fx.len()
            + self.disabled_drop_impacts.len()
            + self.disabled_hypes.len()
    }

    pub fn disabled_layers_count(&self) -> usize {
        usize::from(!self.enable_transitions)
            + usize::from(!self.enable_post_fx)
            + usize::from(!self.enable_drop_impacts)
            + usize::from(!self.enable_hype_fx)
            + usize::from(!self.enable_beat_bounce)
    }

    pub fn reset_all(&mut self) {
        *self = Self::default();
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayBrandSnapshot {
    pub display_mode: String, // "text" | "logo"
    pub text: String,
    pub subtext: String,
    pub text_scale: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logo_path: Option<String>,
    pub logo_scale: f32,
}

impl Default for OverlayBrandSnapshot {
    fn default() -> Self {
        Self {
            display_mode: "text".to_owned(),
            text: "DJ KAGURA".to_owned(),
            subtext: "TOKYO NIGHT".to_owned(),
            text_scale: 1.0,
            logo_path: None,
            logo_scale: 1.0,
        }
    }
}

impl OverlayBrandSnapshot {
    pub fn approx_eq(&self, other: &Self) -> bool {
        self.display_mode == other.display_mode
            && self.text == other.text
            && self.subtext == other.subtext
            && (self.text_scale - other.text_scale).abs() < 0.001
            && self.logo_path == other.logo_path
            && (self.logo_scale - other.logo_scale).abs() < 0.001
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayStylePreset {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub mood: String,
    pub effect: String,
    #[serde(default)]
    pub affected_by_post_fx: bool,
    #[serde(default = "default_true")]
    pub audio_reactive: bool,
    #[serde(default)]
    pub built_in: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionSpeedSettings {
    pub base_speed: f32,
    pub beat_speed_sync: bool,
    pub speed_react: f32,
}

impl Default for MotionSpeedSettings {
    fn default() -> Self {
        Self {
            base_speed: 1.05,
            beat_speed_sync: true,
            speed_react: 1.2,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdaptiveQualitySettings {
    pub mode: String, // "auto" | "suggest" | "manual"
    pub igpu_mode: bool,
    pub render_scale: f32, // 1.0 | 0.85 | 0.70
    pub target_fps: u32,   // 60 | 30
}

impl Default for AdaptiveQualitySettings {
    fn default() -> Self {
        Self {
            mode: "auto".to_owned(),
            igpu_mode: false,
            render_scale: 1.0,
            target_fps: 60,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScenePreset {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub built_in: bool,
    pub mood: String,
    #[serde(default)]
    pub mood_pinned: bool,
    pub shader_id: String,
    pub palette_id: String,
    #[serde(default)]
    pub hue_shift: f32,
    #[serde(rename = "postFxMode")]
    pub post_fx_id: String,
    #[serde(rename = "transition")]
    pub transition_id: String,
    pub intensity: f32,
    pub audio_sensitivity: f32,
    pub text_sensitivity: f32,
    pub bg_bounce: f32,
    #[serde(default = "default_release")]
    pub bg_release: f32,
    #[serde(default)]
    pub ai_bg_bounce: bool,
    #[serde(default = "default_true")]
    pub auto_cycle: bool,
    #[serde(default = "default_true")]
    pub ai_overlay_preset_sync: bool,
    #[serde(default = "default_true")]
    pub overlay_auto_cycle: bool,
    #[serde(default = "default_scope_all")]
    pub overlay_cycle_scope: String,
    #[serde(default = "default_bars_4")]
    pub overlay_cycle_bars: u32,
    pub overlay_effect_id: String,
    #[serde(default)]
    pub motion: MotionSpeedSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioPreferences {
    pub mode: String, // "demo" | "loopback" | "external" | "mixset"
    #[serde(default)]
    pub loopback_device_id: String,
    #[serde(default)]
    pub input_device_id: String,
    #[serde(default)]
    pub demo_audible: bool,
}

impl Default for AudioPreferences {
    fn default() -> Self {
        Self {
            mode: "loopback".to_owned(),
            loopback_device_id: String::new(),
            input_device_id: String::new(),
            demo_audible: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedStageSettings {
    pub mood: String,
    pub mood_pinned: bool,
    pub auto_cycle: bool,
    pub palette_id: String,
    pub hue_shift: f32,
    #[serde(rename = "postFxMode")]
    pub post_fx_id: String,
    pub shader_id: String,
    #[serde(rename = "transition")]
    pub transition_id: String,
    pub intensity: f32,
    pub audio_sensitivity: f32,
    pub text_sensitivity: f32,
    pub bg_bounce: f32,
    #[serde(default = "default_release")]
    pub bg_release: f32,
    #[serde(default = "default_true")]
    pub ai_bg_bounce: bool,
    #[serde(default = "default_true")]
    pub ai_text_bounce: bool,
    #[serde(default = "default_true")]
    pub ai_transition: bool,
    #[serde(default = "default_true")]
    pub ai_post_fx: bool,
    #[serde(default = "default_true")]
    pub ai_auto_hype: bool,
    #[serde(rename = "dropImpactStyle", default = "default_auto_str")]
    pub drop_impact_id: String,
    #[serde(default = "default_true")]
    pub safe_strobe: bool,
    #[serde(default = "default_true")]
    pub overlay_enabled: bool,
    #[serde(default = "default_neon_glow")]
    pub overlay_effect_id: String,
    #[serde(default)]
    pub overlay_affected_by_post_fx: bool,
    #[serde(default = "default_true")]
    pub overlay_audio_reactive: bool,
    #[serde(default = "default_true")]
    pub ai_overlay_preset_sync: bool,
    #[serde(default = "default_true")]
    pub overlay_auto_cycle: bool,
    #[serde(default = "default_scope_all")]
    pub overlay_cycle_scope: String,
    #[serde(default = "default_bars_4")]
    pub overlay_cycle_bars: u32,
    /// Minimum seconds to hold a newly switched visual on stage before any auto/AI switch (`1.0..=15.0`, default `4.0s`).
    #[serde(default = "default_scene_hold_secs")]
    pub scene_hold_secs: f32,
    #[serde(default)]
    pub motion: MotionSpeedSettings,
    #[serde(rename = "cssEngineMode", default)]
    pub stage_atmo_mode: StageAtmosphereMode,
    #[serde(default)]
    pub adaptive: AdaptiveQualitySettings,
    #[serde(default = "default_shoutout")]
    pub shoutout_text: String,
    #[serde(default)]
    pub video_deck: VideoDeckSettings,
    #[serde(default)]
    pub fx_filter: EffectVisibilityFilter,
    #[serde(default)]
    pub video_export: VideoExportSettings,
}

impl Default for PersistedStageSettings {
    fn default() -> Self {
        Self {
            mood: "dark".to_owned(),
            mood_pinned: false,
            auto_cycle: true,
            palette_id: "stmpd_chrome".to_owned(),
            hue_shift: 0.0,
            post_fx_id: "bloom".to_owned(),
            shader_id: "stmpd_dark_01".to_owned(),
            transition_id: "crossfade".to_owned(),
            intensity: 1.05,
            audio_sensitivity: 1.0,
            text_sensitivity: 0.55,
            bg_bounce: 0.75,
            bg_release: 0.55,
            ai_bg_bounce: true,
            ai_text_bounce: true,
            ai_transition: true,
            ai_post_fx: true,
            ai_auto_hype: true,
            drop_impact_id: "auto".to_owned(),
            safe_strobe: true,
            overlay_enabled: true,
            overlay_effect_id: "neon_glow".to_owned(),
            overlay_affected_by_post_fx: false,
            overlay_audio_reactive: true,
            ai_overlay_preset_sync: true,
            overlay_auto_cycle: true,
            overlay_cycle_scope: "all".to_owned(),
            overlay_cycle_bars: 4,
            scene_hold_secs: 4.0,
            motion: MotionSpeedSettings::default(),
            stage_atmo_mode: StageAtmosphereMode::Auto,
            adaptive: AdaptiveQualitySettings::default(),
            shoutout_text: "SHOUTOUT TO THE CROWD!".to_owned(),
            video_deck: VideoDeckSettings::default(),
            fx_filter: EffectVisibilityFilter::default(),
            video_export: VideoExportSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KaguraDiskProfile {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub ui_lang: UiLang,
    #[serde(default)]
    pub stage: PersistedStageSettings,
    #[serde(default)]
    pub saved_overlay_brand: OverlayBrandSnapshot,
    #[serde(default = "starter_overlay_presets")]
    pub overlay_presets: Vec<OverlayStylePreset>,
    #[serde(default)]
    pub overlay_preset_index: usize,
    #[serde(default = "starter_scene_presets")]
    pub scene_presets: Vec<ScenePreset>,
    #[serde(default)]
    pub active_scene_preset_id: Option<String>,
    #[serde(default)]
    pub audio_prefs: AudioPreferences,
    #[serde(default)]
    pub ai_config: AiEngineConfig,
    /// Tracks the last app version whose "What's New" modal the user acknowledged (auto-opens once on upgrade).
    #[serde(default)]
    pub last_seen_app_version: String,
}

impl Default for KaguraDiskProfile {
    fn default() -> Self {
        Self {
            version: 3,
            ui_lang: UiLang::Vi,
            stage: PersistedStageSettings::default(),
            saved_overlay_brand: OverlayBrandSnapshot::default(),
            overlay_presets: starter_overlay_presets(),
            overlay_preset_index: 0,
            scene_presets: starter_scene_presets(),
            active_scene_preset_id: None,
            audio_prefs: AudioPreferences::default(),
            ai_config: AiEngineConfig::default(),
            last_seen_app_version: String::new(),
        }
    }
}

fn default_true() -> bool {
    true
}
fn default_version() -> u32 {
    3
}
fn default_release() -> f32 {
    0.55
}
fn default_auto_str() -> String {
    "auto".to_owned()
}
fn default_neon_glow() -> String {
    "neon_glow".to_owned()
}
fn default_scope_all() -> String {
    "all".to_owned()
}
fn default_bars_4() -> u32 {
    4
}
fn default_scene_hold_secs() -> f32 {
    4.0
}
fn default_shoutout() -> String {
    "SHOUTOUT TO THE CROWD!".to_owned()
}

pub fn starter_overlay_presets() -> Vec<OverlayStylePreset> {
    vec![
        OverlayStylePreset {
            id: "neon_opening".to_owned(),
            name: "Neon Opening".to_owned(),
            mood: "retro".to_owned(),
            effect: "neon_glow".to_owned(),
            affected_by_post_fx: false,
            audio_reactive: true,
            built_in: true,
        },
        OverlayStylePreset {
            id: "sumie".to_owned(),
            name: "Sumi-e Ink".to_owned(),
            mood: "zen".to_owned(),
            effect: "sumie_brush".to_owned(),
            affected_by_post_fx: false,
            audio_reactive: true,
            built_in: true,
        },
        OverlayStylePreset {
            id: "glitch_tag".to_owned(),
            name: "Glitch Tag".to_owned(),
            mood: "cyberpunk".to_owned(),
            effect: "glitch_rgb".to_owned(),
            affected_by_post_fx: true,
            audio_reactive: true,
            built_in: true,
        },
        OverlayStylePreset {
            id: "beat_pop".to_owned(),
            name: "Beat Pop".to_owned(),
            mood: "action".to_owned(),
            effect: "beat_stomp_3d".to_owned(),
            affected_by_post_fx: false,
            audio_reactive: true,
            built_in: true,
        },
        OverlayStylePreset {
            id: "secret_sky".to_owned(),
            name: "Secret Sky Float".to_owned(),
            mood: "euphoric".to_owned(),
            effect: "secret_sky_float".to_owned(),
            affected_by_post_fx: false,
            audio_reactive: true,
            built_in: true,
        },
        OverlayStylePreset {
            id: "void_pulse".to_owned(),
            name: "Void Pulse".to_owned(),
            mood: "dark".to_owned(),
            effect: "chromatic_pulse".to_owned(),
            affected_by_post_fx: false,
            audio_reactive: true,
            built_in: true,
        },
    ]
}

pub fn starter_scene_presets() -> Vec<ScenePreset> {
    vec![
        ScenePreset {
            id: "scene_chill_opening".to_owned(),
            name: "Chill Opening".to_owned(),
            built_in: true,
            mood: "zen".to_owned(),
            mood_pinned: false,
            shader_id: "zen_01".to_owned(),
            palette_id: "ghibli".to_owned(),
            hue_shift: 0.0,
            post_fx_id: "bloom".to_owned(),
            transition_id: "crossfade".to_owned(),
            intensity: 0.85,
            audio_sensitivity: 0.95,
            text_sensitivity: 0.35,
            bg_bounce: 0.35,
            bg_release: 0.65,
            ai_bg_bounce: false,
            auto_cycle: true,
            ai_overlay_preset_sync: true,
            overlay_auto_cycle: true,
            overlay_cycle_scope: "all".to_owned(),
            overlay_cycle_bars: 8,
            overlay_effect_id: "sumie_brush".to_owned(),
            motion: MotionSpeedSettings {
                base_speed: 0.9,
                beat_speed_sync: true,
                speed_react: 0.85,
            },
        },
        ScenePreset {
            id: "scene_melodic_sky".to_owned(),
            name: "Melodic Sky".to_owned(),
            built_in: true,
            mood: "euphoric".to_owned(),
            mood_pinned: false,
            shader_id: "euphoric_01".to_owned(),
            palette_id: "secret_sky".to_owned(),
            hue_shift: 0.0,
            post_fx_id: "bloom".to_owned(),
            transition_id: "crossfade".to_owned(),
            intensity: 0.95,
            audio_sensitivity: 1.05,
            text_sensitivity: 0.45,
            bg_bounce: 0.65,
            bg_release: 0.55,
            ai_bg_bounce: true,
            auto_cycle: true,
            ai_overlay_preset_sync: true,
            overlay_auto_cycle: true,
            overlay_cycle_scope: "all".to_owned(),
            overlay_cycle_bars: 4,
            overlay_effect_id: "wave_ribbon".to_owned(),
            motion: MotionSpeedSettings {
                base_speed: 1.0,
                beat_speed_sync: true,
                speed_react: 1.0,
            },
        },
        ScenePreset {
            id: "scene_cyber_groove".to_owned(),
            name: "Cyber Groove".to_owned(),
            built_in: true,
            mood: "cyberpunk".to_owned(),
            mood_pinned: false,
            shader_id: "stmpd_cyber_01".to_owned(),
            palette_id: "stmpd_chrome".to_owned(),
            hue_shift: 0.0,
            post_fx_id: "bloom".to_owned(),
            transition_id: "crossfade".to_owned(),
            intensity: 1.0,
            audio_sensitivity: 1.1,
            text_sensitivity: 0.55,
            bg_bounce: 0.75,
            bg_release: 0.50,
            ai_bg_bounce: false,
            auto_cycle: true,
            ai_overlay_preset_sync: true,
            overlay_auto_cycle: true,
            overlay_cycle_scope: "all".to_owned(),
            overlay_cycle_bars: 4,
            overlay_effect_id: "glitch_rgb".to_owned(),
            motion: MotionSpeedSettings {
                base_speed: 1.05,
                beat_speed_sync: true,
                speed_react: 1.15,
            },
        },
        ScenePreset {
            id: "scene_festival_hype".to_owned(),
            name: "Festival Hype".to_owned(),
            built_in: true,
            mood: "action".to_owned(),
            mood_pinned: false,
            shader_id: "action_02".to_owned(),
            palette_id: "hinokami".to_owned(),
            hue_shift: 0.0,
            post_fx_id: "bloom".to_owned(),
            transition_id: "hardcut".to_owned(),
            intensity: 1.1,
            audio_sensitivity: 1.15,
            text_sensitivity: 0.65,
            bg_bounce: 1.05,
            bg_release: 0.45,
            ai_bg_bounce: false,
            auto_cycle: true,
            ai_overlay_preset_sync: true,
            overlay_auto_cycle: true,
            overlay_cycle_scope: "all".to_owned(),
            overlay_cycle_bars: 4,
            overlay_effect_id: "beat_stomp_3d".to_owned(),
            motion: MotionSpeedSettings {
                base_speed: 1.15,
                beat_speed_sync: true,
                speed_react: 1.3,
            },
        },
        ScenePreset {
            id: "scene_dark_eclipse".to_owned(),
            name: "Dark Eclipse".to_owned(),
            built_in: true,
            mood: "dark".to_owned(),
            mood_pinned: false,
            shader_id: "dark_02".to_owned(),
            palette_id: "hollow_purple".to_owned(),
            hue_shift: 0.0,
            post_fx_id: "clean".to_owned(),
            transition_id: "crossfade".to_owned(),
            intensity: 1.0,
            audio_sensitivity: 1.05,
            text_sensitivity: 0.5,
            bg_bounce: 0.75,
            bg_release: 0.55,
            ai_bg_bounce: false,
            auto_cycle: true,
            ai_overlay_preset_sync: true,
            overlay_auto_cycle: true,
            overlay_cycle_scope: "all".to_owned(),
            overlay_cycle_bars: 4,
            overlay_effect_id: "chromatic_pulse".to_owned(),
            motion: MotionSpeedSettings {
                base_speed: 1.0,
                beat_speed_sync: true,
                speed_react: 1.1,
            },
        },
    ]
}

pub struct ProfileStore {
    path: PathBuf,
    last_fingerprint: u64,
    async_tx: Option<SyncSender<KaguraDiskProfile>>,
}

impl ProfileStore {
    pub fn discover() -> Self {
        let path = resolve_settings_path();
        Self {
            path,
            last_fingerprint: 0,
            async_tx: None,
        }
    }

    fn ensure_async_worker(&mut self) -> Option<&SyncSender<KaguraDiskProfile>> {
        if self.async_tx.is_none() {
            let (tx, rx) = mpsc::sync_channel::<KaguraDiskProfile>(2);
            let path = self.path.clone();
            let mut last_fp = self.last_fingerprint;
            if thread::Builder::new()
                .name("kagura-persist".to_owned())
                .spawn(move || {
                    while let Ok(mut latest) = rx.recv() {
                        // Coalesce any queued updates so we only write the latest snapshot once!
                        while let Ok(newer) = rx.try_recv() {
                            latest = newer;
                        }
                        if let Ok(json) = serde_json::to_string_pretty(&latest) {
                            let fp = hash_str(&json);
                            if fp != last_fp {
                                if let Some(parent) = path.parent() {
                                    let _ = fs::create_dir_all(parent);
                                }
                                if fs::write(&path, json).is_ok() {
                                    last_fp = fp;
                                }
                            }
                        }
                    }
                })
                .is_ok()
            {
                self.async_tx = Some(tx);
            }
        }
        self.async_tx.as_ref()
    }

    /// Non-blocking auto-save: serializes and writes `kagura-settings.json` on a dedicated
    /// background worker thread so live 60 FPS effect switching NEVER hitches on disk I/O!
    pub fn save_if_changed_async(&mut self, profile: &KaguraDiskProfile) {
        if let Some(tx) = self.ensure_async_worker() {
            let _ = tx.try_send(profile.clone());
        } else {
            let _ = self.save_if_changed(profile);
        }
    }

    pub fn load(&mut self) -> KaguraDiskProfile {
        let Ok(raw) = fs::read_to_string(&self.path) else {
            return KaguraDiskProfile::default();
        };
        self.last_fingerprint = hash_str(&raw);

        // First try full v3 profile parse; if loading a legacy v2.5.x `kagura-settings.json`,
        // extract compatible fields gracefully via `serde_json::Value` so user brands & presets carry over!
        if let Ok(mut prof) = serde_json::from_str::<KaguraDiskProfile>(&raw) {
            if prof.overlay_presets.is_empty() {
                prof.overlay_presets = starter_overlay_presets();
            }
            if prof.scene_presets.is_empty() {
                prof.scene_presets = starter_scene_presets();
            }
            // Also recover legacy `stage.overlay` text/subtext if `savedOverlayBrand` was absent
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
                if v.get("savedOverlayBrand").is_none() {
                    if let Some(ov) = v.get("stage").and_then(|s| s.get("overlay")) {
                        if let Some(t) = ov.get("text").and_then(|x| x.as_str()) {
                            prof.saved_overlay_brand.text = t.to_owned();
                        }
                        if let Some(st) = ov.get("subtext").and_then(|x| x.as_str()) {
                            prof.saved_overlay_brand.subtext = st.to_owned();
                        }
                    }
                }
                if let Some(eff) = v
                    .get("stage")
                    .and_then(|s| s.get("overlay"))
                    .and_then(|o| o.get("effect"))
                    .and_then(|x| x.as_str())
                {
                    prof.stage.overlay_effect_id = eff.to_owned();
                }
            }
            return prof;
        }

        KaguraDiskProfile::default()
    }

    /// Saves `profile` to disk ONLY if its JSON fingerprint changed (zero redundant disk I/O).
    pub fn save_if_changed(&mut self, profile: &KaguraDiskProfile) -> bool {
        let Ok(json) = serde_json::to_string_pretty(profile) else {
            return false;
        };
        let fp = hash_str(&json);
        if fp == self.last_fingerprint {
            return false;
        }
        if let Some(parent) = self.path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if fs::write(&self.path, json).is_ok() {
            self.last_fingerprint = fp;
            true
        } else {
            false
        }
    }
}

fn hash_str(s: &str) -> u64 {
    let mut h = DefaultHasher::new();
    s.hash(&mut h);
    h.finish()
}

fn resolve_settings_path() -> PathBuf {
    // Portable-first: if `kagura-settings.json` already exists in current working dir or beside the executable, use it.
    if let Ok(cwd) = std::env::current_dir() {
        let cand = cwd.join("kagura-settings.json");
        if cand.exists() {
            return cand;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let cand = dir.join("kagura-settings.json");
            if cand.exists() {
                return cand;
            }
            let dir_str = dir.to_string_lossy().to_lowercase();
            // Avoid writing inside read-only OS install paths (Windows Program Files, macOS .app / DMG / App Translocation,
            // Linux /usr, /opt, AppImage /tmp/.mount_, Snap /snap/, Flatpak /app/)
            let is_system_bundle = dir_str.contains("program files")
                || dir_str.contains(".app/contents/macos")
                || dir_str.contains("apptranslocation")
                || dir_str.starts_with("/volumes/")
                || dir_str.starts_with("/tmp/.mount_")
                || dir_str.starts_with("/snap/")
                || dir_str.starts_with("/app/")
                || dir_str.starts_with("/usr/")
                || dir_str.starts_with("/opt/")
                || dir_str.ends_with("/.local/bin");
            if !is_system_bundle {
                // Verify directory is actually writable before choosing portable mode
                let probe = dir.join(".kagura_write_probe");
                if fs::write(&probe, b"").is_ok() {
                    let _ = fs::remove_file(&probe);
                    return cand;
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join("KaguraVJ").join("kagura-settings.json");
    }

    #[cfg(target_os = "macos")]
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("jp.kagura.vj")
            .join("kagura-settings.json");
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        // Backward compatibility: if legacy ~/.local/share/jp.kagura.vj/kagura-settings.json already exists, keep using it
        if let Ok(home) = std::env::var("HOME") {
            let legacy = PathBuf::from(&home)
                .join(".local")
                .join("share")
                .join("jp.kagura.vj")
                .join("kagura-settings.json");
            if legacy.exists() {
                return legacy;
            }
        }
        if let Ok(xdg_cfg) = std::env::var("XDG_CONFIG_HOME") {
            if !xdg_cfg.trim().is_empty() {
                return PathBuf::from(xdg_cfg).join("kagura-vj").join("kagura-settings.json");
            }
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join(".config")
                .join("kagura-vj")
                .join("kagura-settings.json");
        }
    }

    PathBuf::from("kagura-settings.json")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_roundtrip_and_fingerprint_deduplication_and_manual_brand_isolation() {
        let tmp = std::env::temp_dir().join("kagura_test_profile_v3_dedup.json");
        let _ = fs::remove_file(&tmp);
        let mut store = ProfileStore {
            path: tmp.clone(),
            last_fingerprint: 0,
            async_tx: None,
        };

        let mut prof = KaguraDiskProfile::default();
        assert_eq!(prof.saved_overlay_brand.text, "DJ KAGURA");
        assert!(store.save_if_changed(&prof), "first save must write to disk");
        assert!(
            !store.save_if_changed(&prof),
            "identical profile must be skipped by fingerprint deduplication"
        );

        // Simulate live stage edit WITHOUT committing `saved_overlay_brand`:
        prof.stage.intensity = 1.25;
        assert!(store.save_if_changed(&prof));

        let mut reader = ProfileStore {
            path: tmp.clone(),
            last_fingerprint: 0,
            async_tx: None,
        };
        let loaded = reader.load();
        assert!((loaded.stage.intensity - 1.25).abs() < 1e-4);
        assert_eq!(loaded.saved_overlay_brand.text, "DJ KAGURA");
        let _ = fs::remove_file(&tmp);
    }
}
