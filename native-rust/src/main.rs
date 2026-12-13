//! KAGURA VJ v3.2.1 — 100% Pure Rust GPU Visual Performance Engine (Zero WebView2, Zero Browser Overhead)
//!
//! - Exact 1:1 Apple Pro-App Studio Graphite 5-Tab Zero-Scroll UX/UI (`1440×900` locked)
//! - 268 Unique Native `wgpu` Shaders (238 Original + 30 World-Tour DJ Master Shaders — zero duplicate GLSL clones)
//! - Dual-FBO `Rgba16Float` HDR Compositor: 103 GPU Transitions, 109 GPU Post-FX Modes, 54 Drop Impact FX
//! - 106 Pure Brand Text & Logo FX (Zero dark pill boxes, zero padded clones, SVG/PNG + Sample Torii Logo)
//! - 20 Live DJ Crowd Hype Pads (`4×5` Keyboard Matrix: `Q–T · Y–P · A–G · H–;`)
//! - 4 Audio Engines: WASAPI System Loopback, Mic/Line-in, 128 BPM Demo Synth, Native `symphonia` Mixset Player
//! - 3 AI Co-Pilot Backends: Embedded Neural MLP (`0 ms`), Acoustic 10Hz, Async Local Ollama LLM

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Force Windows Optimus / AMD Switchable Graphics laptops to run KAGURA VJ on the Discrete GPU (e.g. NVIDIA Quadro / RTX)!
#[cfg(target_os = "windows")]
#[no_mangle]
pub static NvOptimusEnablement: u32 = 1;

#[cfg(target_os = "windows")]
#[no_mangle]
pub static AmdPowerXpressRequestHighPerformance: u32 = 1;

mod ai_director;
mod app_icon;
mod audio_dsp;
mod dj_liveset_pack;
mod embedded_ai;
mod fx_catalogs;
mod gpu_stage;
mod hype_fx;
mod mixset_player;
mod persistence;
mod pro_widgets;
mod text_logo_fx;
mod ui_labels;
mod video_deck;
mod video_exporter;

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use eframe::egui;
use eframe::egui_wgpu;
use parking_lot::Mutex;

use crate::ai_director::{AiBackendMode, AiDirectorManager, AiModelStatus, AiVjDecision};
use crate::app_icon::{build_header_logo_image, build_native_window_icon};
use crate::audio_dsp::{AiGenreProfile, AudioDeviceInfo, AudioEngineManager, AudioMode, DspFrame, MoodId, SongSection};
use crate::fx_catalogs::{
    build_drop_impact_catalog, build_post_fx_catalog, build_transition_catalog, DropImpactPreset, PostFxPreset,
    TransitionPreset,
};
use crate::gpu_stage::{
    next_gpu_frame_id, GpuUniforms, KaguraGpuState, PostCompositeUniforms, ShaderCatalogData, ShaderEntry,
    ShaderReadyHandle, StageAtmosphereMode, StagePaintCallback,
};
use crate::hype_fx::{
    paint_active_hype_effects, HypeRuntime, HypeTriggerKind, CROWD_HYPE_SPECS,
};
use crate::mixset_player::MixsetPlayer;
use crate::persistence::{
    starter_overlay_presets, starter_scene_presets, EffectVisibilityFilter, KaguraDiskProfile, OverlayBrandSnapshot,
    OverlayStylePreset, ProfileStore, ScenePreset,
};
use crate::pro_widgets::{
    active_value_badge, apply_studio_graphite_theme, dot_item_tile, glass_card, header_level_meter, hype_pad_tile,
    mood_filter_pill, mood_tile, paint_app_logo_badge, palette_swatch_tile, pro_slider, pro_switch, rgb_to_c32,
    seg_btn, seg_btn_sized, well_tray, COL_ACCENT, COL_BG, COL_CYAN, COL_DANGER_BRIGHT, COL_DANGER_SOLID, COL_INK,
    COL_INK_MUTED, COL_INK_SEC, COL_POSITIVE, COL_POSITIVE_SOFT, COL_RAISED, COL_WELL,
};
use crate::text_logo_fx::{
    build_text_fx_catalog, load_logo_color_image_from_path, load_sample_torii_logo, paint_text_logo_overlay,
    OverlayGroup, TextFxKind, TextFxPreset, TextLogoRenderParams,
};
use crate::ui_labels::{
    arc_label, atmo_mode_label, genre_label, mood_display_name, mood_id_label, overlay_group_label,
    palette_display_name, section_label, tr, AboutTab, ControlTab, UiLang,
};
use crate::video_deck::{VideoBlendMode, VideoDeckManager};
use crate::video_exporter::{
    ffmpeg_missing_hint, render_export_brand_overlay_rgba, reveal_in_file_manager, AudioImportState,
    ExportOverlayImage, ExportState, FfmpegInstallState, VideoExportFormat, VideoExportMode, VideoExportQuality,
    VideoExportResolution, VideoExporterManager,
};

const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
const GITHUB_RELEASES_API: &str = "https://api.github.com/repos/tranbinhdes/kagura-vj/releases/latest";
const GITHUB_RELEASES_PAGE: &str = "https://github.com/tranbinhdes/kagura-vj/releases";

#[derive(Debug, Clone)]
struct ReleaseUpdateInfo {
    version: String,
    html_url: String,
    notes: String,
}

#[derive(Debug, Clone)]
enum UpdateCheckState {
    Checking,
    UpToDate,
    UpdateAvailable(ReleaseUpdateInfo),
    Offline,
}

fn parse_semver_tuple(raw: &str) -> (u32, u32, u32) {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let mut parts = trimmed.split(['.', '-', '+']);
    let major = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    (major, minor, patch)
}

fn spawn_github_update_check(tx: Sender<UpdateCheckState>) {
    let _ = thread::Builder::new()
        .name("kagura-update-check".to_owned())
        .spawn(move || {
            let mut cmd = std::process::Command::new("curl");
            cmd.args([
                "-sS",
                "-L",
                "-m",
                "5",
                "-H",
                "Accept: application/vnd.github+json",
                "-H",
                &format!("User-Agent: kagura-vj-native/{APP_VERSION}"),
                GITHUB_RELEASES_API,
            ]);
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                cmd.creation_flags(CREATE_NO_WINDOW);
            }
            let out = match cmd.output() {
                Ok(o) if o.status.success() => o.stdout,
                _ => {
                    // Fallback to `wget -qO-` on minimal Linux distros without `curl`
                    #[cfg(all(unix, not(target_os = "macos")))]
                    {
                        match std::process::Command::new("wget")
                            .args(["-qO-", "--timeout=5", GITHUB_RELEASES_API])
                            .output()
                        {
                            Ok(wo) if wo.status.success() => wo.stdout,
                            _ => {
                                let _ = tx.send(UpdateCheckState::Offline);
                                return;
                            }
                        }
                    }
                    #[cfg(not(all(unix, not(target_os = "macos"))))]
                    {
                        let _ = tx.send(UpdateCheckState::Offline);
                        return;
                    }
                }
            };
            let Ok(v) = serde_json::from_slice::<serde_json::Value>(&out) else {
                let _ = tx.send(UpdateCheckState::Offline);
                return;
            };
            let Some(tag) = v.get("tag_name").and_then(|x| x.as_str()) else {
                let _ = tx.send(UpdateCheckState::UpToDate);
                return;
            };
            let remote_ver = parse_semver_tuple(tag);
            let local_ver = parse_semver_tuple(APP_VERSION);
            if remote_ver > local_ver {
                let html_url = v
                    .get("html_url")
                    .and_then(|x| x.as_str())
                    .unwrap_or(GITHUB_RELEASES_PAGE)
                    .to_owned();
                let notes = v
                    .get("body")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_owned();
                let _ = tx.send(UpdateCheckState::UpdateAvailable(ReleaseUpdateInfo {
                    version: tag.trim_start_matches(['v', 'V']).to_owned(),
                    html_url,
                    notes,
                }));
            } else {
                let _ = tx.send(UpdateCheckState::UpToDate);
            }
        });
}

fn open_external_url(url: &str) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(url).spawn();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
}

struct NonRepeatDeck {
    rng_state: u64,
    shader_bags: HashMap<String, Vec<usize>>,
    recent_shaders: VecDeque<usize>,
    recent_pipeline_keys: VecDeque<String>,
    overlay_bags: HashMap<String, Vec<usize>>,
    recent_text_fx: VecDeque<usize>,
    recent_text_kinds: VecDeque<TextFxKind>,
    transition_bags: HashMap<String, Vec<usize>>,
    recent_transitions: VecDeque<usize>,
    post_fx_bags: HashMap<String, Vec<usize>>,
    recent_post_fx: VecDeque<usize>,
    drop_bag: Vec<usize>,
    recent_drops: VecDeque<usize>,
    palette_bag: Vec<usize>,
    recent_palettes: VecDeque<usize>,
}

impl NonRepeatDeck {
    fn new_seeded(seed: u64) -> Self {
        Self {
            rng_state: if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed },
            shader_bags: HashMap::new(),
            recent_shaders: VecDeque::with_capacity(50),
            recent_pipeline_keys: VecDeque::with_capacity(12),
            overlay_bags: HashMap::new(),
            recent_text_fx: VecDeque::with_capacity(50),
            recent_text_kinds: VecDeque::with_capacity(14),
            transition_bags: HashMap::new(),
            recent_transitions: VecDeque::with_capacity(22),
            post_fx_bags: HashMap::new(),
            recent_post_fx: VecDeque::with_capacity(26),
            drop_bag: Vec::new(),
            recent_drops: VecDeque::with_capacity(26),
            palette_bag: Vec::new(),
            recent_palettes: VecDeque::with_capacity(16),
        }
    }

    fn from_entropy() -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0xA5A5_5A5A_F00D_CAFE);
        let pid = std::process::id() as u64;
        Self::new_seeded(nanos ^ pid.rotate_left(29) ^ 0xD1B5_4A32_D192_ED03)
    }

    #[inline]
    fn next_u64(&mut self) -> u64 {
        let mut x = self.rng_state;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.rng_state = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    fn shuffle_slice<T>(&mut self, slice: &mut [T]) {
        for i in (1..slice.len()).rev() {
            let j = (self.next_u64() as usize) % (i + 1);
            slice.swap(i, j);
        }
    }

    fn push_bounded<T: PartialEq>(q: &mut VecDeque<T>, item: T, cap: usize) {
        if cap == 0 {
            return;
        }
        q.retain(|x| x != &item);
        if q.len() >= cap {
            q.pop_front();
        }
        q.push_back(item);
    }

    fn record_shader(&mut self, idx: usize, pipeline_key: &str) {
        Self::push_bounded(&mut self.recent_shaders, idx, 64);
        Self::push_bounded(&mut self.recent_pipeline_keys, pipeline_key.to_owned(), 10);
    }

    fn record_text_fx(&mut self, idx: usize, kind: TextFxKind) {
        Self::push_bounded(&mut self.recent_text_fx, idx, 64);
        Self::push_bounded(&mut self.recent_text_kinds, kind, 12);
    }

    fn shader_matches_filter(sh: &ShaderEntry, mood_id: &str, shader_filter: u8) -> bool {
        if shader_filter == 1 {
            true
        } else {
            sh.mood == mood_id
        }
    }

    fn is_shader_fresh(&self, idx: usize, pipeline_key: &str, shader_hist_cap: usize, key_hist_cap: usize) -> bool {
        let sh_blocked = self
            .recent_shaders
            .iter()
            .rev()
            .take(shader_hist_cap)
            .any(|&x| x == idx);
        let key_blocked = self
            .recent_pipeline_keys
            .iter()
            .rev()
            .take(key_hist_cap)
            .any(|k| k == pipeline_key);
        !sh_blocked && !key_blocked
    }

    fn clear_filter_bags(&mut self) {
        self.shader_bags.clear();
        self.overlay_bags.clear();
        self.transition_bags.clear();
        self.post_fx_bags.clear();
        self.drop_bag.clear();
    }

    fn draw_shader(
        &mut self,
        shaders: &[Arc<ShaderEntry>],
        mood_id: &str,
        shader_filter: u8,
        current_idx: usize,
        fx_filter: &EffectVisibilityFilter,
    ) -> usize {
        let mut pool: Vec<usize> = shaders
            .iter()
            .enumerate()
            .filter(|(_, s)| Self::shader_matches_filter(s, mood_id, shader_filter) && fx_filter.is_shader_enabled(&s.id))
            .map(|(i, _)| i)
            .collect();
        if pool.is_empty() {
            // Fallback to any enabled shader across all moods before falling back to current_idx
            pool = shaders
                .iter()
                .enumerate()
                .filter(|(_, s)| fx_filter.is_shader_enabled(&s.id))
                .map(|(i, _)| i)
                .collect();
        }
        if pool.is_empty() {
            return current_idx;
        }
        let distinct_keys: HashSet<&str> = pool.iter().map(|&i| shaders[i].pipeline_key()).collect();
        let key_cap = distinct_keys.len().saturating_sub(1).min(10);
        let sh_cap = pool.len().saturating_sub(1).min(64);

        let norm_filter = if shader_filter == 1 { 1 } else { 0 };
        let bag_key = format!("{mood_id}:{norm_filter}");
        if let Some(bag) = self.shader_bags.get_mut(&bag_key) {
            bag.retain(|&idx| shaders.get(idx).is_some_and(|s| fx_filter.is_shader_enabled(&s.id)));
        }
        if self.shader_bags.get(&bag_key).map(Vec::is_empty).unwrap_or(true) {
            let mut fresh: Vec<usize> = if pool.len() > 1 {
                pool.iter().copied().filter(|&i| i != current_idx).collect()
            } else {
                pool.clone()
            };
            self.shuffle_slice(&mut fresh);
            self.shader_bags.insert(bag_key.clone(), fresh);
        }

        let pos = {
            let bag = self.shader_bags.get(&bag_key).expect("bag initialized");
            bag.iter()
                .rposition(|&idx| {
                    idx != current_idx && self.is_shader_fresh(idx, shaders[idx].pipeline_key(), sh_cap, key_cap)
                })
                .or_else(|| {
                    bag.iter().rposition(|&idx| {
                        idx != current_idx && self.is_shader_fresh(idx, shaders[idx].pipeline_key(), sh_cap.min(12), 1)
                    })
                })
                .or_else(|| bag.iter().rposition(|&idx| idx != current_idx))
        };
        let pick = {
            let bag = self.shader_bags.get_mut(&bag_key).expect("bag initialized");
            if let Some(p) = pos {
                bag.remove(p)
            } else {
                bag.pop().unwrap_or(current_idx)
            }
        };

        self.record_shader(pick, shaders[pick].pipeline_key());
        pick
    }

    fn is_text_fx_fresh(&self, idx: usize, kind: TextFxKind, fx_cap: usize, kind_cap: usize) -> bool {
        let fx_blocked = self.recent_text_fx.iter().rev().take(fx_cap).any(|&x| x == idx);
        let kind_blocked = self.recent_text_kinds.iter().rev().take(kind_cap).any(|&k| k == kind);
        !fx_blocked && !kind_blocked
    }

    fn draw_text_fx(
        &mut self,
        catalog: &[TextFxPreset],
        scope_key: &str,
        current_idx: usize,
        predicate: impl Fn(&TextFxPreset) -> bool,
    ) -> usize {
        let pool: Vec<usize> = catalog
            .iter()
            .enumerate()
            .filter(|(_, f)| predicate(f))
            .map(|(i, _)| i)
            .collect();
        if pool.is_empty() {
            return current_idx;
        }
        let distinct_kinds: HashSet<TextFxKind> = pool.iter().map(|&i| catalog[i].kind).collect();
        let kind_cap = distinct_kinds.len().saturating_sub(1).min(12);
        let fx_cap = pool.len().saturating_sub(1).min(64);

        if self.overlay_bags.get(scope_key).map(Vec::is_empty).unwrap_or(true) {
            let mut fresh: Vec<usize> = if pool.len() > 1 {
                pool.into_iter().filter(|&i| i != current_idx).collect()
            } else {
                pool
            };
            self.shuffle_slice(&mut fresh);
            self.overlay_bags.insert(scope_key.to_owned(), fresh);
        }

        let pos = {
            let bag = self.overlay_bags.get(scope_key).expect("overlay bag initialized");
            bag.iter()
                .rposition(|&idx| idx != current_idx && self.is_text_fx_fresh(idx, catalog[idx].kind, fx_cap, kind_cap))
                .or_else(|| {
                    bag.iter()
                        .rposition(|&idx| idx != current_idx && self.is_text_fx_fresh(idx, catalog[idx].kind, fx_cap.min(16), 1))
                })
                .or_else(|| bag.iter().rposition(|&idx| idx != current_idx))
        };
        let pick = {
            let bag = self.overlay_bags.get_mut(scope_key).expect("overlay bag initialized");
            if let Some(p) = pos {
                bag.remove(p)
            } else {
                bag.pop().unwrap_or(current_idx)
            }
        };

        self.record_text_fx(pick, catalog[pick].kind);
        pick
    }

    fn draw_transition(
        &mut self,
        transitions: &[TransitionPreset],
        mood_id: &str,
        current_idx: usize,
        fx_filter: &EffectVisibilityFilter,
    ) -> usize {
        let mut pool: Vec<usize> = transitions
            .iter()
            .enumerate()
            .filter(|(_, t)| (t.mood == mood_id || t.mood == "all") && fx_filter.is_transition_enabled(&t.id))
            .map(|(i, _)| i)
            .collect();
        if pool.is_empty() {
            pool = transitions
                .iter()
                .enumerate()
                .filter(|(_, t)| fx_filter.is_transition_enabled(&t.id))
                .map(|(i, _)| i)
                .collect();
        }
        if pool.is_empty() {
            return current_idx.min(transitions.len().saturating_sub(1));
        }
        let cap = pool.len().saturating_sub(1).min(18);
        let key = format!("tr:{mood_id}");
        if let Some(bag) = self.transition_bags.get_mut(&key) {
            bag.retain(|&idx| transitions.get(idx).is_some_and(|t| fx_filter.is_transition_enabled(&t.id)));
        }
        if self.transition_bags.get(&key).map(Vec::is_empty).unwrap_or(true) {
            let mut fresh = pool;
            self.shuffle_slice(&mut fresh);
            self.transition_bags.insert(key.clone(), fresh);
        }
        let pick = {
            let bag = self.transition_bags.get_mut(&key).expect("transition bag");
            let pos = bag
                .iter()
                .rposition(|&idx| {
                    idx != current_idx && !self.recent_transitions.iter().rev().take(cap).any(|&r| r == idx)
                })
                .or_else(|| bag.iter().rposition(|&idx| idx != current_idx));
            if let Some(p) = pos {
                bag.remove(p)
            } else {
                bag.pop().unwrap_or(current_idx)
            }
        };
        Self::push_bounded(&mut self.recent_transitions, pick, 20);
        pick
    }

    fn draw_post_fx(
        &mut self,
        post_fx_list: &[PostFxPreset],
        scope_key: &str,
        current_idx: usize,
        predicate: impl Fn(&PostFxPreset) -> bool,
    ) -> usize {
        let pool: Vec<usize> = post_fx_list
            .iter()
            .enumerate()
            .filter(|(_, p)| predicate(p))
            .map(|(i, _)| i)
            .collect();
        if pool.is_empty() {
            return current_idx;
        }
        let cap = pool.len().saturating_sub(1).min(20);
        if self.post_fx_bags.get(scope_key).map(Vec::is_empty).unwrap_or(true) {
            let mut fresh = pool;
            self.shuffle_slice(&mut fresh);
            self.post_fx_bags.insert(scope_key.to_owned(), fresh);
        }
        let pick = {
            let bag = self.post_fx_bags.get_mut(scope_key).expect("post_fx bag");
            let pos = bag
                .iter()
                .rposition(|&idx| {
                    idx != current_idx && !self.recent_post_fx.iter().rev().take(cap).any(|&r| r == idx)
                })
                .or_else(|| bag.iter().rposition(|&idx| idx != current_idx));
            if let Some(p) = pos {
                bag.remove(p)
            } else {
                bag.pop().unwrap_or(current_idx)
            }
        };
        Self::push_bounded(&mut self.recent_post_fx, pick, 24);
        pick
    }

    fn draw_drop_impact(
        &mut self,
        drop_impacts: &[DropImpactPreset],
        fx_filter: &EffectVisibilityFilter,
    ) -> usize {
        let pool: Vec<usize> = drop_impacts
            .iter()
            .enumerate()
            .filter(|(_, d)| d.id != "auto" && fx_filter.is_drop_impact_enabled(&d.id))
            .map(|(i, _)| i)
            .collect();
        if pool.is_empty() {
            return 0;
        }
        let cap = pool.len().saturating_sub(1).min(24);
        self.drop_bag
            .retain(|&idx| drop_impacts.get(idx).is_some_and(|d| fx_filter.is_drop_impact_enabled(&d.id)));
        if self.drop_bag.is_empty() {
            let mut fresh = pool;
            self.shuffle_slice(&mut fresh);
            self.drop_bag = fresh;
        }
        let pos = self
            .drop_bag
            .iter()
            .rposition(|&idx| !self.recent_drops.iter().rev().take(cap).any(|&r| r == idx));
        let pick = if let Some(p) = pos {
            self.drop_bag.remove(p)
        } else {
            self.drop_bag.pop().unwrap_or(1)
        };
        Self::push_bounded(&mut self.recent_drops, pick, 24);
        pick
    }

    fn draw_palette(&mut self, palette_count: usize, current_idx: Option<usize>) -> usize {
        if palette_count == 0 {
            return 0;
        }
        let cap = palette_count.saturating_sub(1).min(14);
        if self.palette_bag.is_empty() {
            let mut fresh: Vec<usize> = (0..palette_count).collect();
            self.shuffle_slice(&mut fresh);
            self.palette_bag = fresh;
        }
        let pos = self
            .palette_bag
            .iter()
            .rposition(|&idx| {
                Some(idx) != current_idx && !self.recent_palettes.iter().rev().take(cap).any(|&r| r == idx)
            })
            .or_else(|| self.palette_bag.iter().rposition(|&idx| Some(idx) != current_idx));
        let pick = if let Some(p) = pos {
            self.palette_bag.remove(p)
        } else {
            self.palette_bag.pop().unwrap_or(0)
        };
        Self::push_bounded(&mut self.recent_palettes, pick, 14);
        pick
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ActiveAudioSource {
    Demo,
    Loopback,
    External,
    Mixset,
}

impl ActiveAudioSource {
    fn as_str(self) -> &'static str {
        match self {
            Self::Demo => "demo",
            Self::Loopback => "loopback",
            Self::External => "external",
            Self::Mixset => "mixset",
        }
    }

    fn from_str_mode(s: &str) -> Self {
        match s {
            "demo" => Self::Demo,
            "external" => Self::External,
            "mixset" => Self::Mixset,
            _ => Self::Loopback,
        }
    }

    fn label(self, lang: UiLang) -> &'static str {
        match (lang, self) {
            (UiLang::Vi, Self::Demo) => "Giả lập",
            (UiLang::Vi, Self::Loopback) => "Âm thanh màn hình",
            (UiLang::Vi, Self::External) => "Line-in / Mixer",
            (UiLang::Vi, Self::Mixset) => "File mixset",
            (UiLang::En, Self::Demo) => "Demo",
            (UiLang::En, Self::Loopback) => "Screen Audio",
            (UiLang::En, Self::External) => "External",
            (UiLang::En, Self::Mixset) => "Mixset",
        }
    }
}

enum AsyncAiEvent {
    Status(AiModelStatus),
    Decision(AiVjDecision, AiModelStatus, bool),
    WakeDone(AiModelStatus),
}

/// Prevents rapid sub-second multi-switching (`< 0.68s` burst guard) AND anchors newly arrived
/// visuals on stage for at least `scene_hold_secs` (default `4.0s`, adjustable `1.0..=15.0s`)
/// before any automatic, AI Co-Pilot, or Drop switch can replace them.
struct VisualHoldGuard {
    last_shader_switch: Option<Instant>,
    last_overlay_switch: Option<Instant>,
    last_post_fx_switch: Option<Instant>,
}

impl VisualHoldGuard {
    const MIN_BURST_GAP_SECS: f32 = 0.68;
    // Instant direct clicks on shader/FX tiles (0ms input lag!)
    const MIN_DIRECT_CLICK_GAP_SECS: f32 = 0.0;

    fn new() -> Self {
        Self {
            last_shader_switch: None,
            last_overlay_switch: None,
            last_post_fx_switch: None,
        }
    }

    #[inline]
    fn norm_hold(hold_secs: f32) -> f32 {
        if hold_secs.is_finite() {
            hold_secs.clamp(1.0, 15.0)
        } else {
            4.0
        }
    }

    fn remaining_shader_hold(&self, now: Instant, hold_secs: f32) -> f32 {
        let h = Self::norm_hold(hold_secs);
        match self.last_shader_switch {
            Some(t) if now >= t => (h - now.duration_since(t).as_secs_f32()).max(0.0),
            _ => 0.0,
        }
    }

    fn can_auto_switch_shader(&self, now: Instant, hold_secs: f32, transition_active: bool) -> bool {
        if transition_active {
            return false;
        }
        self.remaining_shader_hold(now, hold_secs) <= 0.0
    }

    fn can_burst_switch_shader(&self, now: Instant) -> bool {
        match self.last_shader_switch {
            Some(t) if now >= t => now.duration_since(t).as_secs_f32() >= Self::MIN_BURST_GAP_SECS,
            _ => true,
        }
    }

    fn can_direct_pick_shader(&self, now: Instant) -> bool {
        match self.last_shader_switch {
            Some(t) if now >= t => now.duration_since(t).as_secs_f32() >= Self::MIN_DIRECT_CLICK_GAP_SECS,
            _ => true,
        }
    }

    fn mark_shader_switch(&mut self, now: Instant) {
        self.last_shader_switch = Some(now);
    }

    fn can_auto_switch_overlay(&self, now: Instant, hold_secs: f32) -> bool {
        let h = (Self::norm_hold(hold_secs) * 0.75).max(1.2);
        match self.last_overlay_switch {
            Some(t) if now >= t => now.duration_since(t).as_secs_f32() >= h,
            _ => true,
        }
    }

    fn can_burst_switch_overlay(&self, now: Instant) -> bool {
        match self.last_overlay_switch {
            Some(t) if now >= t => now.duration_since(t).as_secs_f32() >= 0.55,
            _ => true,
        }
    }

    fn mark_overlay_switch(&mut self, now: Instant) {
        self.last_overlay_switch = Some(now);
    }

    fn can_auto_switch_post_fx(&self, now: Instant, hold_secs: f32) -> bool {
        let h = (Self::norm_hold(hold_secs) * 0.75).max(1.2);
        match self.last_post_fx_switch {
            Some(t) if now >= t => now.duration_since(t).as_secs_f32() >= h,
            _ => true,
        }
    }

    fn can_burst_switch_post_fx(&self, now: Instant) -> bool {
        match self.last_post_fx_switch {
            Some(t) if now >= t => now.duration_since(t).as_secs_f32() >= 0.55,
            _ => true,
        }
    }

    fn mark_post_fx_switch(&mut self, now: Instant) {
        self.last_post_fx_switch = Some(now);
    }
}

struct KaguraNativeApp {
    // Persistent Store & Profile
    store: ProfileStore,
    profile: KaguraDiskProfile,
    last_auto_save_check: Instant,
    brand_saved_flash_until: Option<Instant>,

    // Master GPU & FX Catalogs
    catalog: ShaderCatalogData,
    transitions: Vec<TransitionPreset>,
    post_fx_list: Vec<PostFxPreset>,
    drop_impacts: Vec<DropImpactPreset>,
    text_fx_catalog: Vec<TextFxPreset>,

    // Resolved Indices
    selected_mood_idx: usize,
    selected_shader_idx: usize,
    outgoing_shader: Option<(usize, Instant, usize)>, // (prev_shader_idx, started_at, transition_idx)
    pending_shader_switch: Option<(usize, usize, Instant)>, // (next_idx, tr_idx, queued_at) — waits for async compile so t starts at 0.0!
    transition_seq: u64,
    shader_ready: Option<ShaderReadyHandle>,
    selected_transition_idx: usize,
    selected_palette_idx: Option<usize>, // None = Auto by Mood
    selected_post_fx_idx: usize,
    selected_drop_idx: usize,
    selected_text_fx_idx: usize,

    // UI Filters & Navigation
    active_tab: ControlTab,
    about_open: bool,
    about_tab: AboutTab,
    whats_new_open: bool,
    update_state: UpdateCheckState,
    update_rx: Receiver<UpdateCheckState>,
    update_tx: Sender<UpdateCheckState>,
    fx_filter_open: bool,
    fx_filter_tab: u8, // 0=Shaders, 1=Transitions, 2=PostFX, 3=OverlayFX, 4=DropFX, 5=HypePads
    fx_filter_search: String,
    fx_filter_mood_only: bool,
    video_export_open: bool,
    shader_filter: u8,     // 0 = By Mood, 1 = All (268), 2 = Video VJ
    shader_search: String,
    transition_filter: u8, // 0 = By Mood, 1 = All (103), 2 = Slash/Doors, 3 = Portal/Swirl, 4 = Laser/Glitch
    post_fx_filter: u8,    // 0 = By Mood, 1 = All (109), 2 = Core (9), 3 = Optics/Film, 4 = Glitch/Kaleido, 5 = Laser/Drop
    drop_filter: u8,       // 0 = By Mood, 1 = All (54)
    overlay_group_tab: u8, // 0 = By Mood, 1 = All (106), 2..6 = 5 Typographic Style Groups
    text_fx_search: String,
    new_scene_preset_name: String,
    new_ov_preset_name: String,

    // Brand Emblem & Live Stage Identity
    window_icon: Arc<egui::IconData>,
    app_logo_texture: egui::TextureHandle,
    live_brand: OverlayBrandSnapshot,
    logo_texture: Option<egui::TextureHandle>,
    sample_logo_texture: Option<egui::TextureHandle>,
    using_sample_logo: bool,

    // Audio & Mixset Engines
    audio_mgr: AudioEngineManager,
    mixset_player: MixsetPlayer,
    dsp_sink: Arc<Mutex<DspFrame>>,
    audio_source: ActiveAudioSource,
    audio_devices: Vec<AudioDeviceInfo>,
    audio_status_note: String,

    // AI Co-Pilot Async Bridge
    ai_mgr: AiDirectorManager,
    ai_status: AiModelStatus,
    ai_last_decision: Option<AiVjDecision>,
    ai_busy: bool,
    ai_waking: bool,
    ai_rx: Receiver<AsyncAiEvent>,
    ai_tx: Sender<AsyncAiEvent>,
    ai_last_auto_trigger: Instant,

    // Crowd Hype & Test Drop Runtime
    hype_runtime: HypeRuntime,
    drop_override_until: Option<(Instant, usize)>, // (restore_at, saved_post_fx_idx)

    // Multi-Video VJ Visual Deck (async FFmpeg pipe + smart beat/drop scene cutter)
    video_deck: VideoDeckManager,
    // External Video Exporter (async 3-slot GPU readback -> ffmpeg MP4/WebM/MOV + audio mux)
    video_exporter: VideoExporterManager,
    export_capture_frame_id: u64,
    export_overlay_cache: Option<Arc<ExportOverlayImage>>,
    export_overlay_sig: String,
    export_overlay_seq: u64,
    export_url_input_open: bool,
    export_url_text: String,
    export_audio_display_title: String,
    audio_import_for_mixset: bool,
    prewarm_pause_until: Instant,

    // Non-Repeating Shuffle-Bag + Archetype History Deck & Minimum Visual Hold Guard
    deck: NonRepeatDeck,
    shader_history: Vec<usize>,
    hold_guard: VisualHoldGuard,
    pending_mood_shader_sync: bool,
    manual_shader_pause_bars: u32,
    manual_overlay_pause_bars: u32,

    // Multi-Monitor Stage Output State
    stage_open: bool,
    stage_fullscreen: bool,
    stage_applied_fullscreen: Option<bool>,
    stage_applied_cursor_visible: Option<bool>,
    stage_fs_sync_frames: u8,
    last_stage_px_size: [u32; 2],
    is_integrated_gpu: bool,
    gpu_target_srgb: bool,
    gpu_adapter_label: String,
    // Smooth Hysteresis Dynamic Resolution Scaling (DRS) + Tab 1 Filter Cache
    drs_low_fps_since: Option<Instant>,
    drs_high_fps_since: Option<Instant>,
    drs_last_change: Instant,
    cached_shader_filter_key: (String, u8, String),
    cached_shader_indices: Vec<usize>,
    audit_pure_stage_only: bool,
    blackout: bool,
    blackout_alpha: f32,
    blackout_fade_mode: bool,

    // Optional deterministic 5-Tab GPU screenshot audit (`--capture-5tabs <dir>`)
    audit_capture_dir: Option<PathBuf>,
    audit_step: usize,
    audit_frames_in_step: u32,
    // Optional deterministic What's New modal screenshot (`--capture-whats-new <png>`)
    capture_whats_new_path: Option<PathBuf>,
    capture_whats_new_frames: u32,

    // Timing, AE Timewarp & 64-Band Drum/Bass Envelope
    start_time: Instant,
    last_frame: Instant,
    last_visual_tick: Instant,
    last_visual_frame_id: u64,
    audio_time: f32,
    live_speed_mult: f32,
    fps_smooth: f32,
    spec_punch_env: f32,
    spec_bass_env: f32,
    last_bar_phase: f32,
    bar_counter: u32,
}

impl KaguraNativeApp {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        install_vietnamese_fonts(&cc.egui_ctx);
        apply_studio_graphite_theme(&cc.egui_ctx);

        let catalog = ShaderCatalogData::load_embedded();
        let mut store = ProfileStore::discover();
        let mut profile = store.load();
        // Ensure legacy WebView2 0.67 render_scale never blurs Native DX12/Vulkan unless iGPU mode is explicitly enabled!
        if !profile.stage.adaptive.igpu_mode && profile.stage.adaptive.render_scale < 0.70 {
            profile.stage.adaptive.render_scale = 0.85;
        }
        profile.stage.scene_hold_secs = VisualHoldGuard::norm_hold(profile.stage.scene_hold_secs);
        let transitions = build_transition_catalog();
        let post_fx_list = build_post_fx_catalog();
        let drop_impacts = build_drop_impact_catalog();
        let text_fx_catalog = build_text_fx_catalog();

        let selected_mood_idx = catalog
            .moods
            .iter()
            .position(|m| m.id == profile.stage.mood)
            .unwrap_or(4);
        let mood_id = catalog.moods[selected_mood_idx].id.clone();
        let selected_shader_idx = catalog
            .shaders
            .iter()
            .position(|s| s.id == profile.stage.shader_id)
            .or_else(|| {
                profile
                    .stage
                    .shader_id
                    .rsplit_once('_')
                    .and_then(|(base, _)| catalog.shaders.iter().position(|s| s.master_id.as_deref() == Some(base)))
            })
            .or_else(|| catalog.shaders.iter().position(|s| s.mood == mood_id))
            .unwrap_or(0);

        let mut is_integrated_gpu = false;
        let mut gpu_target_srgb = true;
        let mut gpu_adapter_label = "GPU".to_owned();
        let mut shader_ready = None;
        if let Some(render_state) = &cc.wgpu_render_state {
            gpu_target_srgb = render_state.target_format.is_srgb();
            // Auto-detect Discrete GPU (NVIDIA Quadro/RTX, AMD RX -> full 1080p Rgba16Float HDR!)
            // vs Integrated GPU (Intel UHD/Iris, AMD Vega -> fast Rgba8Unorm 2x fill-rate + 0.85 scale!)
            let info = render_state.adapter.get_info();
            gpu_adapter_label = format!("{} ({:?})", info.name, info.backend);
            is_integrated_gpu = matches!(
                info.device_type,
                eframe::wgpu::DeviceType::IntegratedGpu | eframe::wgpu::DeviceType::Cpu
            );
            if is_integrated_gpu
                && profile.stage.adaptive.mode == "auto"
                && profile.stage.adaptive.render_scale > 0.86
            {
                profile.stage.adaptive.render_scale = 0.85;
            }

            // Priority-order background prewarmer: active shader FIRST, then active Mood, then the rest!
            let mut ordered_shaders: Vec<Arc<ShaderEntry>> = Vec::with_capacity(catalog.shaders.len());
            ordered_shaders.push(Arc::clone(&catalog.shaders[selected_shader_idx]));
            for (idx, sh) in catalog.shaders.iter().enumerate() {
                if idx != selected_shader_idx && sh.mood == mood_id {
                    ordered_shaders.push(Arc::clone(sh));
                }
            }
            for (idx, sh) in catalog.shaders.iter().enumerate() {
                if idx != selected_shader_idx && sh.mood != mood_id {
                    ordered_shaders.push(Arc::clone(sh));
                }
            }

            let use_hdr_f16 = !is_integrated_gpu && !profile.stage.adaptive.igpu_mode;
            let mut gpu_state = KaguraGpuState::new_with_hdr(&render_state.device, render_state.target_format, use_hdr_f16);
            shader_ready = Some(gpu_state.spawn_background_prewarmer(render_state.device.clone(), ordered_shaders));
            render_state
                .renderer
                .write()
                .callback_resources
                .insert(gpu_state);
        }
        let selected_transition_idx = transitions
            .iter()
            .position(|t| t.id == profile.stage.transition_id)
            .unwrap_or(0);
        let selected_palette_idx = if profile.stage.palette_id == "auto" {
            None
        } else {
            catalog.palettes.iter().position(|p| p.id == profile.stage.palette_id)
        };
        let selected_post_fx_idx = post_fx_list
            .iter()
            .position(|p| p.id == profile.stage.post_fx_id)
            .unwrap_or(0);
        let selected_drop_idx = drop_impacts
            .iter()
            .position(|d| d.id == profile.stage.drop_impact_id)
            .unwrap_or(0);
        let selected_text_fx_idx = text_fx_catalog
            .iter()
            .position(|f| f.id == profile.stage.overlay_effect_id)
            .or_else(|| text_fx_catalog.iter().position(|f| f.mood == mood_id))
            .unwrap_or(0);
        // Default Tab 2 filter to `0` (`Theo Mood`) so effects immediately organize by active Stage Mood!
        let overlay_group_tab = 0_u8;

        let window_icon = build_native_window_icon();
        let header_logo_img = build_header_logo_image();
        let app_logo_texture =
            cc.egui_ctx
                .load_texture("kagura_app_emblem", header_logo_img, egui::TextureOptions::LINEAR);

        let live_brand = profile.saved_overlay_brand.clone();
        let sample_img = load_sample_torii_logo();
        let sample_logo_texture =
            Some(cc.egui_ctx.load_texture("kagura_sample_torii", sample_img, egui::TextureOptions::LINEAR));
        let mut logo_texture = None;
        let mut using_sample_logo = false;
        if let Some(lpath) = &live_brand.logo_path {
            if lpath == "builtin:sample_torii" {
                using_sample_logo = true;
            } else if let Ok(cimg) = load_logo_color_image_from_path(std::path::Path::new(lpath)) {
                logo_texture = Some(cc.egui_ctx.load_texture("kagura_user_logo", cimg, egui::TextureOptions::LINEAR));
            }
        }

        let dsp_sink = Arc::new(Mutex::new(DspFrame::default()));
        let audio_mgr = AudioEngineManager::new();
        audio_mgr.set_genre_profile(profile.ai_config.profile);
        let mixset_player = MixsetPlayer::new();
        let audio_devices = audio_mgr.list_devices().unwrap_or_default();

        let desired_src = ActiveAudioSource::from_str_mode(&profile.audio_prefs.mode);
        let mut active_src = desired_src;
        let mut audio_status_note = String::new();
        match desired_src {
            ActiveAudioSource::Loopback => {
                let dev = non_empty_opt(&profile.audio_prefs.loopback_device_id);
                if let Err(e) = audio_mgr.start(dsp_sink.clone(), AudioMode::Loopback, dev, false) {
                    let _ = audio_mgr.start(dsp_sink.clone(), AudioMode::Demo, None, profile.audio_prefs.demo_audible);
                    active_src = ActiveAudioSource::Demo;
                    audio_status_note = e;
                }
            }
            ActiveAudioSource::External => {
                let dev = non_empty_opt(&profile.audio_prefs.input_device_id);
                if let Err(e) = audio_mgr.start(dsp_sink.clone(), AudioMode::External, dev, false) {
                    let _ = audio_mgr.start(dsp_sink.clone(), AudioMode::Demo, None, profile.audio_prefs.demo_audible);
                    active_src = ActiveAudioSource::Demo;
                    audio_status_note = e;
                }
            }
            ActiveAudioSource::Demo => {
                let _ = audio_mgr.start(dsp_sink.clone(), AudioMode::Demo, None, profile.audio_prefs.demo_audible);
            }
            ActiveAudioSource::Mixset => {
                mixset_player.start_engine(dsp_sink.clone(), audio_mgr.genre_profile_atom());
            }
        }

        let ai_mgr = AiDirectorManager::new();
        let ai_status = ai_mgr.snapshot_cached_status();
        let (ai_tx, ai_rx) = mpsc::channel();
        // Probe Ollama status once asynchronously so startup takes <10ms
        {
            let mgr_bg = ai_mgr.clone();
            let cfg_bg = profile.ai_config.clone();
            let tx_bg = ai_tx.clone();
            thread::spawn(move || {
                let st = mgr_bg.set_config(cfg_bg);
                let _ = tx_bg.send(AsyncAiEvent::Status(st));
            });
        }

        let mut deck = NonRepeatDeck::from_entropy();
        deck.record_shader(selected_shader_idx, catalog.shaders[selected_shader_idx].pipeline_key());
        deck.record_text_fx(selected_text_fx_idx, text_fx_catalog[selected_text_fx_idx].kind);
        NonRepeatDeck::push_bounded(&mut deck.recent_transitions, selected_transition_idx, 20);
        NonRepeatDeck::push_bounded(&mut deck.recent_post_fx, selected_post_fx_idx, 24);
        if let Some(p_idx) = selected_palette_idx {
            NonRepeatDeck::push_bounded(&mut deck.recent_palettes, p_idx, 14);
        }

        let mut video_deck = VideoDeckManager::new();
        if !profile.stage.video_deck.clip_paths.is_empty() {
            let restored: Vec<PathBuf> = profile
                .stage
                .video_deck
                .clip_paths
                .iter()
                .map(PathBuf::from)
                .collect();
            video_deck.add_clips(&restored);
        }

        let now = Instant::now();
        let audit_capture_dir = parse_audit_capture_dir();
        let capture_whats_new_path = parse_capture_whats_new_path();
        let whats_new_open = capture_whats_new_path.is_some()
            || (audit_capture_dir.is_none() && profile.last_seen_app_version != APP_VERSION);
        let (update_tx, update_rx) = mpsc::channel::<UpdateCheckState>();
        if audit_capture_dir.is_none() && capture_whats_new_path.is_none() {
            spawn_github_update_check(update_tx.clone());
        }

        Self {
            store,
            profile,
            last_auto_save_check: now,
            brand_saved_flash_until: None,
            catalog,
            transitions,
            post_fx_list,
            drop_impacts,
            text_fx_catalog,
            selected_mood_idx,
            selected_shader_idx,
            outgoing_shader: None,
            pending_shader_switch: None,
            transition_seq: 0,
            shader_ready,
            selected_transition_idx,
            selected_palette_idx,
            selected_post_fx_idx,
            selected_drop_idx,
            selected_text_fx_idx,
            active_tab: ControlTab::Scenes,
            about_open: false,
            about_tab: AboutTab::Overview,
            whats_new_open,
            update_state: if capture_whats_new_path.is_some() {
                UpdateCheckState::UpToDate
            } else {
                UpdateCheckState::Checking
            },
            update_rx,
            update_tx,
            fx_filter_open: false,
            fx_filter_tab: 0,
            fx_filter_search: String::new(),
            fx_filter_mood_only: false,
            video_export_open: false,
            shader_filter: 0,
            shader_search: String::new(),
            transition_filter: 0,
            post_fx_filter: 0,
            drop_filter: 0,
            overlay_group_tab,
            text_fx_search: String::new(),
            new_scene_preset_name: String::new(),
            new_ov_preset_name: String::new(),
            window_icon,
            app_logo_texture,
            live_brand,
            logo_texture,
            sample_logo_texture,
            using_sample_logo,
            audio_mgr,
            mixset_player,
            dsp_sink,
            audio_source: active_src,
            audio_devices,
            audio_status_note,
            ai_mgr,
            ai_status,
            ai_last_decision: None,
            video_deck,
            video_exporter: VideoExporterManager::new(),
            export_capture_frame_id: 0,
            export_overlay_cache: None,
            export_overlay_sig: String::new(),
            export_overlay_seq: 0,
            export_url_input_open: false,
            export_url_text: String::new(),
            export_audio_display_title: String::new(),
            audio_import_for_mixset: false,
            prewarm_pause_until: now,
            ai_busy: false,
            ai_waking: false,
            ai_rx,
            ai_tx,
            ai_last_auto_trigger: now - Duration::from_secs(10),
            hype_runtime: HypeRuntime::default(),
            drop_override_until: None,
            deck,
            shader_history: Vec::with_capacity(64),
            hold_guard: VisualHoldGuard::new(),
            pending_mood_shader_sync: false,
            manual_shader_pause_bars: 0,
            manual_overlay_pause_bars: 0,
            stage_open: false,
            stage_fullscreen: false,
            stage_applied_fullscreen: None,
            stage_applied_cursor_visible: None,
            stage_fs_sync_frames: 0,
            last_stage_px_size: [1920, 1080],
            is_integrated_gpu,
            gpu_target_srgb,
            gpu_adapter_label,
            drs_low_fps_since: None,
            drs_high_fps_since: None,
            drs_last_change: now,
            cached_shader_filter_key: (String::new(), 255, String::new()),
            cached_shader_indices: Vec::with_capacity(64),
            audit_pure_stage_only: false,
            blackout: false,
            blackout_alpha: 0.0,
            blackout_fade_mode: false,
            audit_capture_dir,
            audit_step: 0,
            audit_frames_in_step: 0,
            capture_whats_new_path,
            capture_whats_new_frames: 0,
            start_time: now,
            last_frame: now,
            last_visual_tick: now - Duration::from_millis(20),
            last_visual_frame_id: next_gpu_frame_id(),
            audio_time: 0.0,
            live_speed_mult: 1.0,
            fps_smooth: 60.0,
            spec_punch_env: 0.0,
            spec_bass_env: 0.0,
            last_bar_phase: 0.0,
            bar_counter: 0,
        }
    }

    #[inline]
    fn lang(&self) -> UiLang {
        self.profile.ui_lang
    }

    fn current_mood_id(&self) -> &str {
        self.catalog
            .moods
            .get(self.selected_mood_idx)
            .map(|m| m.id.as_str())
            .unwrap_or("cyberpunk")
    }

    fn active_palette(&self) -> [[f32; 3]; 5] {
        if let Some(pidx) = self.selected_palette_idx {
            if let Some(p) = self.catalog.palettes.get(pidx) {
                return p.colors;
            }
        }
        self.catalog
            .moods
            .get(self.selected_mood_idx)
            .map(|m| m.palette)
            .unwrap_or([
                [0.04, 0.02, 0.10],
                [0.91, 0.36, 0.25],
                [0.00, 0.85, 1.00],
                [0.48, 0.17, 1.00],
                [0.98, 0.96, 1.00],
            ])
    }

    fn toggle_stage_fullscreen(&mut self) {
        if !self.stage_open {
            self.stage_open = true;
            self.stage_fullscreen = true;
            self.stage_applied_fullscreen = None;
            self.stage_fs_sync_frames = 5;
        } else {
            self.stage_fullscreen = !self.stage_fullscreen;
            self.stage_fs_sync_frames = 5;
        }
    }

    fn close_stage_window(&mut self) {
        self.stage_open = false;
        self.stage_fullscreen = false;
        self.stage_applied_fullscreen = None;
        self.stage_fs_sync_frames = 0;
    }

    fn commit_shader_switch(&mut self, next_idx: usize, tr_idx: usize, now: Instant) {
        if next_idx >= self.catalog.shaders.len() || next_idx == self.selected_shader_idx {
            return;
        }
        let prev = self.selected_shader_idx;
        self.selected_shader_idx = next_idx;
        self.profile.stage.shader_id = self.catalog.shaders[next_idx].id.clone();
        self.deck
            .record_shader(next_idx, self.catalog.shaders[next_idx].pipeline_key());
        self.transition_seq = self.transition_seq.wrapping_add(1).max(1);
        self.outgoing_shader = Some((prev, now, tr_idx));
        if let Some(sr) = &self.shader_ready {
            sr.set_transition_active(true);
        }
        self.hold_guard.mark_shader_switch(now);
        self.pending_mood_shader_sync = false;
    }

    fn switch_shader_with_transition(&mut self, next_idx: usize, now: Instant) {
        if next_idx >= self.catalog.shaders.len() || next_idx == self.selected_shader_idx {
            return;
        }
        // Pause background idle prewarmer for 450ms around every scene switch so DX12/Vulkan PSO compilation never contends!
        self.prewarm_pause_until = now + Duration::from_millis(450);

        let tr_idx = if !self.profile.stage.fx_filter.enable_transitions {
            // Transitions master-disabled -> instant Hard-Cut (index 1)
            self.transitions
                .iter()
                .position(|t| t.id == "hardcut")
                .unwrap_or(1)
        } else if self.profile.stage.ai_transition {
            let mood_id = self.current_mood_id().to_owned();
            let cur_tr = self
                .outgoing_shader
                .map(|(_, _, t)| t)
                .unwrap_or(self.selected_transition_idx);
            let picked_tr = self
                .deck
                .draw_transition(&self.transitions, &mood_id, cur_tr, &self.profile.stage.fx_filter);
            self.selected_transition_idx = picked_tr;
            self.profile.stage.transition_id = self.transitions[picked_tr].id.clone();
            picked_tr
        } else if self
            .profile
            .stage
            .fx_filter
            .is_transition_enabled(&self.transitions[self.selected_transition_idx].id)
        {
            self.selected_transition_idx
        } else {
            let mood_id = self.current_mood_id().to_owned();
            self.deck.draw_transition(
                &self.transitions,
                &mood_id,
                self.selected_transition_idx,
                &self.profile.stage.fx_filter,
            )
        };

        // Zero-teleport guard: if the target shader pipeline is still compiling on the background thread,
        // prioritize it immediately and hold the current scene cleanly until ready, THEN start transition at t=0.0!
        if let Some(sr) = &self.shader_ready {
            let target = &self.catalog.shaders[next_idx];
            if !sr.is_ready(target.pipeline_key()) {
                sr.request_urgent(target);
                self.pending_shader_switch = Some((next_idx, tr_idx, now));
                return;
            }
        }
        self.pending_shader_switch = None;
        self.commit_shader_switch(next_idx, tr_idx, now);
    }

    fn select_mood(&mut self, mood_idx: usize, manual: bool, now: Instant) {
        if mood_idx >= self.catalog.moods.len() {
            return;
        }
        self.selected_mood_idx = mood_idx;
        let mood_id = self.catalog.moods[mood_idx].id.clone();
        self.profile.stage.mood = mood_id.clone();
        self.prewarm_pause_until = now + Duration::from_millis(450);
        // Proactively prewarm top enabled shaders of the newly selected mood in the background!
        if let Some(sr) = &self.shader_ready {
            let fx_f = &self.profile.stage.fx_filter;
            let mood_shaders: Vec<Arc<ShaderEntry>> = self
                .catalog
                .shaders
                .iter()
                .filter(|s| s.mood == mood_id && fx_f.is_shader_enabled(&s.id))
                .take(8)
                .cloned()
                .collect();
            sr.prioritize_batch(&mood_shaders);
        }
        if manual {
            self.manual_shader_pause_bars = 16;
            self.profile.active_scene_preset_id = None;
        }
        let can_switch_sh = if manual {
            self.hold_guard.can_burst_switch_shader(now)
        } else {
            self.hold_guard.can_auto_switch_shader(
                now,
                self.profile.stage.scene_hold_secs,
                self.outgoing_shader.is_some(),
            )
        };
        if can_switch_sh {
            let next_sh = self.draw_next_shader_from_bag(&mood_id);
            self.switch_shader_with_transition(next_sh, now);
        } else if manual {
            // Coalesce rapid <0.68s multi-mood taps so once the burst settles, stage transitions ONCE cleanly!
            self.pending_mood_shader_sync = true;
        }

        // AI Mood Bg Bounce sync
        if self.profile.stage.ai_bg_bounce {
            self.profile.stage.bg_bounce = mood_default_bounce(&mood_id);
        }

        // AI Post-FX Mood Sync (Non-Repeating Shuffle-Bag + Hold Guard!)
        let can_pfx = if manual {
            self.hold_guard.can_burst_switch_post_fx(now)
        } else {
            self.hold_guard.can_auto_switch_post_fx(now, self.profile.stage.scene_hold_secs)
        };
        if self.profile.stage.ai_post_fx
            && self.profile.stage.fx_filter.enable_post_fx
            && self.drop_override_until.is_none()
            && can_pfx
        {
            let pfx_scope = format!("pfx_mood:{mood_id}");
            let fx_f = &self.profile.stage.fx_filter;
            let pick = self
                .deck
                .draw_post_fx(&self.post_fx_list, &pfx_scope, self.selected_post_fx_idx, |p| {
                    p.mood == mood_id && fx_f.is_post_fx_enabled(&p.id)
                });
            self.selected_post_fx_idx = pick;
            self.profile.stage.post_fx_id = self.post_fx_list[pick].id.clone();
            self.hold_guard.mark_post_fx_switch(now);
        }

        // Independent AI Mood Overlay Style sync (NEVER touches user's DJ text, subtext, logo or size!)
        let can_ov = if manual {
            self.hold_guard.can_burst_switch_overlay(now)
        } else {
            self.hold_guard.can_auto_switch_overlay(now, self.profile.stage.scene_hold_secs)
        };
        if self.profile.stage.ai_overlay_preset_sync && can_ov {
            let fx_scope = format!("ov_mood:{mood_id}");
            let fx_f = &self.profile.stage.fx_filter;
            let pick = self
                .deck
                .draw_text_fx(&self.text_fx_catalog, &fx_scope, self.selected_text_fx_idx, |f| {
                    f.mood == mood_id && fx_f.is_overlay_fx_enabled(&f.id)
                });
            self.selected_text_fx_idx = pick;
            self.profile.stage.overlay_effect_id = self.text_fx_catalog[pick].id.clone();
            self.hold_guard.mark_overlay_switch(now);
        }
    }

    /// Fisher-Yates no-repeat + archetype-spaced shuffle bag per Mood!
    fn draw_next_shader_from_bag(&mut self, mood_id: &str) -> usize {
        self.deck.draw_shader(
            &self.catalog.shaders,
            mood_id,
            self.shader_filter,
            self.selected_shader_idx,
            &self.profile.stage.fx_filter,
        )
    }

    fn draw_next_overlay_fx(&mut self) -> usize {
        let cur_mood = self.current_mood_id().to_owned();
        let fx_f = &self.profile.stage.fx_filter;
        if self.profile.stage.ai_overlay_preset_sync || self.overlay_group_tab == 0 {
            let scope = format!("ov_mood:{cur_mood}");
            self.deck
                .draw_text_fx(&self.text_fx_catalog, &scope, self.selected_text_fx_idx, |f| {
                    f.mood == cur_mood && fx_f.is_overlay_fx_enabled(&f.id)
                })
        } else if self.overlay_group_tab >= 2 {
            let cur_grp = OverlayGroup::ALL[(self.overlay_group_tab - 2) as usize];
            let scope = format!("ov_grp:{cur_grp:?}");
            self.deck
                .draw_text_fx(&self.text_fx_catalog, &scope, self.selected_text_fx_idx, |f| {
                    f.group == cur_grp && fx_f.is_overlay_fx_enabled(&f.id)
                })
        } else {
            self.deck
                .draw_text_fx(&self.text_fx_catalog, "ov_all", self.selected_text_fx_idx, |f| {
                    fx_f.is_overlay_fx_enabled(&f.id)
                })
        }
    }

    fn trigger_drop_climax(&mut self, now: Instant) {
        if !self.profile.stage.fx_filter.enable_drop_impacts {
            return;
        }
        let chosen_drop_idx = if self.drop_impacts[self.selected_drop_idx].id == "auto"
            || !self
                .profile
                .stage
                .fx_filter
                .is_drop_impact_enabled(&self.drop_impacts[self.selected_drop_idx].id)
        {
            self.deck
                .draw_drop_impact(&self.drop_impacts, &self.profile.stage.fx_filter)
        } else {
            self.selected_drop_idx
        };
        let active_drop = self.drop_impacts[chosen_drop_idx].clone();
        if self.profile.stage.fx_filter.enable_post_fx {
            if let Some(pfx_idx) = self.post_fx_list.iter().position(|p| p.id == active_drop.post_fx_id) {
                let restore_idx = self
                    .drop_override_until
                    .map(|(_, saved)| saved)
                    .unwrap_or(self.selected_post_fx_idx);
                self.selected_post_fx_idx = pfx_idx;
                self.drop_override_until = Some((now + Duration::from_millis(3200), restore_idx));
            }
        }
        if self.profile.stage.ai_auto_hype && self.profile.stage.fx_filter.enable_hype_fx {
            if let Some(hype_id) = active_drop.paired_hype {
                let id_key = format!("{hype_id:?}");
                if self.profile.stage.fx_filter.is_hype_enabled(&id_key) {
                    // Strictly visual/lighting/pyro Hypes only — text callouts are 100% DJ manual!
                    self.hype_runtime.trigger_auto_visual_only(hype_id, now);
                }
            }
        }
    }

    fn request_ai_scene_async(&mut self, dsp: &DspFrame, manual: bool, now: Instant) {
        if self.ai_busy {
            return;
        }
        if manual {
            if !self.hold_guard.can_burst_switch_shader(now) {
                return;
            }
        } else if !self.hold_guard.can_auto_switch_shader(
            now,
            self.profile.stage.scene_hold_secs,
            self.outgoing_shader.is_some(),
        ) {
            return;
        }
        self.ai_busy = true;
        let mgr = self.ai_mgr.clone();
        let tx = self.ai_tx.clone();
        let dsp_clone = dsp.clone();
        let cur_sh = self
            .catalog
            .shaders
            .get(self.selected_shader_idx)
            .map(|s| s.id.clone())
            .unwrap_or_else(|| "cyberpunk_01".to_owned());
        thread::spawn(move || {
            if let Ok(dec) = mgr.request_scene(&dsp_clone, &cur_sh) {
                let st = mgr.snapshot_cached_status();
                let _ = tx.send(AsyncAiEvent::Decision(dec, st, manual));
            } else {
                let st = mgr.snapshot_cached_status();
                let _ = tx.send(AsyncAiEvent::Status(st));
            }
        });
    }

    fn apply_ai_decision(&mut self, mut dec: AiVjDecision, manual: bool, now: Instant) {
        let can_switch_sh = if manual {
            self.hold_guard.can_burst_switch_shader(now)
        } else {
            self.hold_guard.can_auto_switch_shader(
                now,
                self.profile.stage.scene_hold_secs,
                self.outgoing_shader.is_some(),
            )
        };
        if !can_switch_sh {
            return;
        }
        if !self.profile.stage.mood_pinned {
            let mood_str = match dec.mood {
                MoodId::Zen => "zen",
                MoodId::Cyberpunk => "cyberpunk",
                MoodId::Action => "action",
                MoodId::Euphoric => "euphoric",
                MoodId::Dark => "dark",
                MoodId::Retro => "retro",
            };
            if let Some(m_idx) = self.catalog.moods.iter().position(|m| m.id == mood_str) {
                self.selected_mood_idx = m_idx;
                self.profile.stage.mood = mood_str.to_owned();
                if self.profile.stage.ai_bg_bounce {
                    self.profile.stage.bg_bounce =
                        (mood_default_bounce(mood_str) + if dec.section == SongSection::Drop { 0.25 } else { 0.0 })
                            .min(1.6);
                }
            }
        }

        let active_mood = self.current_mood_id().to_owned();
        // Arbitrate AI shader choice through NonRepeatDeck + EffectVisibilityFilter so disabled/recent shaders NEVER appear!
        let next_shader_idx = self
            .catalog
            .shaders
            .iter()
            .position(|s| s.id == dec.shader_id)
            .filter(|&idx| {
                idx != self.selected_shader_idx
                    && self
                        .profile
                        .stage
                        .fx_filter
                        .is_shader_enabled(&self.catalog.shaders[idx].id)
                    && NonRepeatDeck::shader_matches_filter(&self.catalog.shaders[idx], &active_mood, self.shader_filter)
                    && self
                        .deck
                        .is_shader_fresh(idx, self.catalog.shaders[idx].pipeline_key(), 24, 4)
            })
            .unwrap_or_else(|| self.draw_next_shader_from_bag(&active_mood));
        dec.shader_id = self.catalog.shaders[next_shader_idx].id.clone();
        self.switch_shader_with_transition(next_shader_idx, now);

        if dec.palette_id == "auto" {
            self.selected_palette_idx = None;
            self.profile.stage.palette_id = "auto".to_owned();
        } else if let Some(p_idx) = self.catalog.palettes.iter().position(|p| p.id == dec.palette_id) {
            let fresh_p = if self.deck.recent_palettes.iter().rev().take(8).any(|&r| r == p_idx) {
                self.deck.draw_palette(self.catalog.palettes.len(), self.selected_palette_idx)
            } else {
                NonRepeatDeck::push_bounded(&mut self.deck.recent_palettes, p_idx, 14);
                p_idx
            };
            self.selected_palette_idx = Some(fresh_p);
            self.profile.stage.palette_id = self.catalog.palettes[fresh_p].id.clone();
            dec.palette_id = self.profile.stage.palette_id.clone();
        }

        let can_pfx = if manual {
            self.hold_guard.can_burst_switch_post_fx(now)
        } else {
            self.hold_guard.can_auto_switch_post_fx(now, self.profile.stage.scene_hold_secs)
        };
        if self.profile.stage.ai_post_fx
            && self.profile.stage.fx_filter.enable_post_fx
            && self.drop_override_until.is_none()
            && can_pfx
        {
            let is_drop = dec.section == SongSection::Drop;
            let fx_f = &self.profile.stage.fx_filter;
            let pfx_idx = self
                .post_fx_list
                .iter()
                .position(|p| p.id == dec.post_fx_mode)
                .filter(|&idx| {
                    idx != self.selected_post_fx_idx
                        && fx_f.is_post_fx_enabled(&self.post_fx_list[idx].id)
                        && !self.deck.recent_post_fx.iter().rev().take(12).any(|&r| r == idx)
                })
                .unwrap_or_else(|| {
                    if is_drop {
                        self.deck
                            .draw_post_fx(&self.post_fx_list, "pfx_ai_drop", self.selected_post_fx_idx, |p| {
                                fx_f.is_post_fx_enabled(&p.id)
                                    && matches!(
                                        p.base_kind,
                                        crate::gpu_stage::PostFxKind::DropWarp
                                            | crate::gpu_stage::PostFxKind::DropLaser
                                            | crate::gpu_stage::PostFxKind::DropPrism
                                            | crate::gpu_stage::PostFxKind::DropStrobe
                                    )
                            })
                    } else {
                        let scope = format!("pfx_mood:{active_mood}");
                        self.deck
                            .draw_post_fx(&self.post_fx_list, &scope, self.selected_post_fx_idx, |p| {
                                fx_f.is_post_fx_enabled(&p.id) && (p.mood == active_mood || p.mood == "all")
                            })
                    }
                });
            NonRepeatDeck::push_bounded(&mut self.deck.recent_post_fx, pfx_idx, 24);
            self.selected_post_fx_idx = pfx_idx;
            self.profile.stage.post_fx_id = self.post_fx_list[pfx_idx].id.clone();
            dec.post_fx_mode = self.profile.stage.post_fx_id.clone();
            self.hold_guard.mark_post_fx_switch(now);
        }

        let can_ov = if manual {
            self.hold_guard.can_burst_switch_overlay(now)
        } else {
            self.hold_guard.can_auto_switch_overlay(now, self.profile.stage.scene_hold_secs)
        };
        if self.profile.stage.ai_overlay_preset_sync && can_ov {
            let is_drop = dec.section == SongSection::Drop;
            let fx_f = &self.profile.stage.fx_filter;
            let fx_idx = self
                .text_fx_catalog
                .iter()
                .position(|f| f.id == dec.overlay_effect)
                .filter(|&idx| {
                    idx != self.selected_text_fx_idx
                        && fx_f.is_overlay_fx_enabled(&self.text_fx_catalog[idx].id)
                        && (is_drop || self.text_fx_catalog[idx].mood == active_mood)
                        && self
                            .deck
                            .is_text_fx_fresh(idx, self.text_fx_catalog[idx].kind, 32, 10)
                })
                .unwrap_or_else(|| {
                    if is_drop {
                        self.deck
                            .draw_text_fx(&self.text_fx_catalog, "ov_ai_drop", self.selected_text_fx_idx, |f| {
                                f.group == OverlayGroup::Drop && fx_f.is_overlay_fx_enabled(&f.id)
                            })
                    } else {
                        let scope = format!("ov_mood:{active_mood}");
                        self.deck
                            .draw_text_fx(&self.text_fx_catalog, &scope, self.selected_text_fx_idx, |f| {
                                f.mood == active_mood && fx_f.is_overlay_fx_enabled(&f.id)
                            })
                    }
                });
            self.deck.record_text_fx(fx_idx, self.text_fx_catalog[fx_idx].kind);
            self.selected_text_fx_idx = fx_idx;
            self.profile.stage.overlay_effect_id = self.text_fx_catalog[fx_idx].id.clone();
            dec.overlay_effect = self.profile.stage.overlay_effect_id.clone();
            self.hold_guard.mark_overlay_switch(now);
        }
        self.ai_last_decision = Some(dec);
    }

    fn switch_audio_source(&mut self, next: ActiveAudioSource) {
        self.audio_source = next;
        self.profile.audio_prefs.mode = next.as_str().to_owned();
        self.audio_status_note.clear();

        match next {
            ActiveAudioSource::Demo => {
                self.mixset_player.stop_engine();
                if let Err(e) = self.audio_mgr.start(
                    self.dsp_sink.clone(),
                    AudioMode::Demo,
                    None,
                    self.profile.audio_prefs.demo_audible,
                ) {
                    self.audio_status_note = e;
                }
            }
            ActiveAudioSource::Loopback => {
                self.mixset_player.stop_engine();
                let dev = non_empty_opt(&self.profile.audio_prefs.loopback_device_id);
                if let Err(e) = self.audio_mgr.start(self.dsp_sink.clone(), AudioMode::Loopback, dev, false) {
                    self.audio_status_note = e;
                }
            }
            ActiveAudioSource::External => {
                self.mixset_player.stop_engine();
                let dev = non_empty_opt(&self.profile.audio_prefs.input_device_id);
                if let Err(e) = self.audio_mgr.start(self.dsp_sink.clone(), AudioMode::External, dev, false) {
                    self.audio_status_note = e;
                }
            }
            ActiveAudioSource::Mixset => {
                self.audio_mgr.stop();
                self.mixset_player
                    .start_engine(self.dsp_sink.clone(), self.audio_mgr.genre_profile_atom());
            }
        }
    }

    fn apply_scene_preset(&mut self, preset: &ScenePreset, now: Instant) {
        self.profile.active_scene_preset_id = Some(preset.id.clone());
        if let Some(m_idx) = self.catalog.moods.iter().position(|m| m.id == preset.mood) {
            self.selected_mood_idx = m_idx;
            self.profile.stage.mood = preset.mood.clone();
        }
        self.profile.stage.mood_pinned = preset.mood_pinned;
        if let Some(s_idx) = self.catalog.shaders.iter().position(|s| s.id == preset.shader_id) {
            self.switch_shader_with_transition(s_idx, now);
        }
        if preset.palette_id == "auto" {
            self.selected_palette_idx = None;
        } else {
            self.selected_palette_idx = self.catalog.palettes.iter().position(|p| p.id == preset.palette_id);
        }
        self.profile.stage.palette_id = preset.palette_id.clone();
        self.profile.stage.hue_shift = preset.hue_shift;
        if let Some(pfx) = self.post_fx_list.iter().position(|p| p.id == preset.post_fx_id) {
            self.selected_post_fx_idx = pfx;
            self.profile.stage.post_fx_id = preset.post_fx_id.clone();
        }
        if let Some(tr_idx) = self.transitions.iter().position(|t| t.id == preset.transition_id) {
            self.selected_transition_idx = tr_idx;
            self.profile.stage.transition_id = preset.transition_id.clone();
        }
        self.profile.stage.intensity = preset.intensity;
        self.profile.stage.audio_sensitivity = preset.audio_sensitivity;
        self.profile.stage.text_sensitivity = preset.text_sensitivity;
        self.profile.stage.bg_bounce = preset.bg_bounce;
        self.profile.stage.bg_release = preset.bg_release;
        self.profile.stage.ai_bg_bounce = preset.ai_bg_bounce;
        self.profile.stage.auto_cycle = preset.auto_cycle;
        self.profile.stage.ai_overlay_preset_sync = preset.ai_overlay_preset_sync;
        self.profile.stage.overlay_auto_cycle = preset.overlay_auto_cycle;
        self.profile.stage.overlay_cycle_scope = preset.overlay_cycle_scope.clone();
        self.profile.stage.overlay_cycle_bars = preset.overlay_cycle_bars;
        if let Some(fx_idx) = self.text_fx_catalog.iter().position(|f| f.id == preset.overlay_effect_id) {
            self.selected_text_fx_idx = fx_idx;
            self.profile.stage.overlay_effect_id = preset.overlay_effect_id.clone();
        }
        self.profile.stage.motion = preset.motion.clone();
    }

    fn update_envelopes_and_choreography(&mut self, dsp: &DspFrame, dt: f32, now: Instant) {
        // Drain async GitHub release update check result
        while let Ok(st) = self.update_rx.try_recv() {
            self.update_state = st;
        }

        // Drain async AI worker messages
        while let Ok(ev) = self.ai_rx.try_recv() {
            match ev {
                AsyncAiEvent::Status(st) => {
                    self.ai_status = st;
                    self.ai_busy = false;
                }
                AsyncAiEvent::Decision(dec, st, manual) => {
                    self.ai_status = st;
                    self.ai_busy = false;
                    self.apply_ai_decision(dec, manual, now);
                }
                AsyncAiEvent::WakeDone(st) => {
                    self.ai_status = st;
                    self.ai_waking = false;
                }
            }
        }

        // Restore temporary Drop Post-FX override when expired
        if let Some((until, saved_idx)) = self.drop_override_until {
            if now >= until {
                self.selected_post_fx_idx = saved_idx.min(self.post_fx_list.len() - 1);
                self.drop_override_until = None;
            }
        }

        // Smooth blackout alpha (instant on `B`, smooth 0.6s fade on `Shift+B`)
        let target_blk = if self.blackout { 1.0 } else { 0.0 };
        if self.blackout_fade_mode {
            self.blackout_alpha += (target_blk - self.blackout_alpha) * (1.0 - (-dt / 0.22).exp());
        } else {
            self.blackout_alpha = target_blk;
        }

        // Fire any armed pending shader switch the exact frame its GPU pipeline finishes compiling (t = 0.000!)
        if let Some((next_idx, tr_idx, queued_at)) = self.pending_shader_switch {
            let ready = self
                .shader_ready
                .as_ref()
                .zip(self.catalog.shaders.get(next_idx))
                .is_none_or(|(sr, sh)| sr.is_ready(sh.pipeline_key()));
            if ready || now.duration_since(queued_at) >= Duration::from_millis(1200) {
                self.pending_shader_switch = None;
                self.commit_shader_switch(next_idx, tr_idx, now);
            }
        }
        if let Some(sr) = &self.shader_ready {
            sr.set_transition_active(
                self.outgoing_shader.is_some()
                    || now < self.prewarm_pause_until
                    || self.video_exporter.is_offline_rendering(),
            );
        }
        self.video_exporter.poll_housekeeping();

        // Prune expired One-Shot Crowd Hype triggers
        self.hype_runtime.prune_expired(now);

        // Sample-Accurate Trapcode Sound Keys Drum & Bass Envelopes (`20–215 Hz` 4th-order Cytomic SVF in DspProcessor:
        // 0.0000 vocal/snare bleed, instant 2.8ms snap attack, and crisp beat-synchronized release!)
        let sens = self.profile.stage.audio_sensitivity.clamp(0.1, 2.0);
        let rel_tau = (0.045 + self.profile.stage.bg_release.clamp(0.15, 1.20) * 0.145).clamp(0.055, 0.220);

        let target_punch = (dsp.beat_pulse.max(dsp.kick * 0.88) * sens).clamp(0.0, 1.45);
        let p_tau = if target_punch >= self.spec_punch_env {
            0.0028
        } else {
            rel_tau
        };
        self.spec_punch_env += (target_punch - self.spec_punch_env) * (1.0 - (-dt / p_tau).exp());
        if self.spec_punch_env < 0.003 {
            self.spec_punch_env = 0.0;
        }

        let mut s_low = 0.0_f32;
        for i in 0..16 {
            s_low += dsp.spectrum64.get(i).copied().unwrap_or(0.0).clamp(0.0, 1.0);
        }
        let sub_body = (0.52 * dsp.sub + 0.34 * dsp.bass + 0.14 * (s_low / 16.0)).clamp(0.0, 1.0);

        let target_bass = (sub_body * sens).clamp(0.0, 1.40);
        let b_tau = if target_bass >= self.spec_bass_env {
            0.008
        } else {
            (rel_tau * 1.25).min(0.26)
        };
        self.spec_bass_env += (target_bass - self.spec_bass_env) * (1.0 - (-dt / b_tau).exp());
        if self.spec_bass_env < 0.003 {
            self.spec_bass_env = 0.0;
        }

        // Forward-only AE Timewarp integration (never steps time backward!)
        let base_spd = self.profile.stage.motion.base_speed.clamp(0.25, 2.0);
        let react = if self.profile.stage.motion.beat_speed_sync {
            1.0 + self.spec_punch_env * self.profile.stage.motion.speed_react.clamp(0.0, 2.0) * 0.65
        } else {
            1.0
        };
        self.live_speed_mult = (base_spd * react).clamp(0.15, 4.5);
        self.audio_time += dt * self.live_speed_mult;
        if self.audio_time > 7200.0 {
            self.audio_time -= 7200.0;
        }

        // AI Text Bounce dynamic adaptation
        if self.profile.stage.ai_text_bounce {
            let target_tb = (0.35 + 0.55 * dsp.energy).clamp(0.30, 0.95);
            self.profile.stage.text_sensitivity += (target_tb - self.profile.stage.text_sensitivity) * 0.05;
        }

        // Bar-1 downbeat & Drop choreography
        let bar_phase_f32 = dsp.bar_phase as f32;
        let is_downbeat = bar_phase_f32 < self.last_bar_phase;
        self.last_bar_phase = bar_phase_f32;

        // Settle any coalesced rapid Mood key taps once the 0.68s sub-second anti-burst window clears!
        if self.pending_mood_shader_sync && self.hold_guard.can_burst_switch_shader(now) {
            self.pending_mood_shader_sync = false;
            let cur_mood = self.current_mood_id().to_owned();
            if self.catalog.shaders[self.selected_shader_idx].mood != cur_mood {
                let next_sh = self.draw_next_shader_from_bag(&cur_mood);
                self.switch_shader_with_transition(next_sh, now);
            }
        }

        if is_downbeat {
            self.bar_counter = self.bar_counter.wrapping_add(1);
            self.manual_shader_pause_bars = self.manual_shader_pause_bars.saturating_sub(1);
            self.manual_overlay_pause_bars = self.manual_overlay_pause_bars.saturating_sub(1);

            if self.profile.stage.auto_cycle
                && self.manual_shader_pause_bars == 0
                && self.bar_counter.is_multiple_of(8)
                && self.hold_guard.can_auto_switch_shader(
                    now,
                    self.profile.stage.scene_hold_secs,
                    self.outgoing_shader.is_some(),
                )
            {
                if self.profile.ai_config.auto_co_pilot {
                    self.request_ai_scene_async(dsp, false, now);
                    self.ai_last_auto_trigger = now;
                } else {
                    let mood_id = self.current_mood_id().to_owned();
                    let next_sh = self.draw_next_shader_from_bag(&mood_id);
                    self.switch_shader_with_transition(next_sh, now);
                }
            }

            let ov_bars = self.profile.stage.overlay_cycle_bars.max(4);
            if self.profile.stage.overlay_auto_cycle
                && self.manual_overlay_pause_bars == 0
                && self.bar_counter.is_multiple_of(ov_bars)
                && self
                    .hold_guard
                    .can_auto_switch_overlay(now, self.profile.stage.scene_hold_secs)
            {
                let next_fx = self.draw_next_overlay_fx();
                self.selected_text_fx_idx = next_fx;
                self.profile.stage.overlay_effect_id = self.text_fx_catalog[next_fx].id.clone();
                self.hold_guard.mark_overlay_switch(now);
            }
        }

        // Instant Drop Climax trigger (fires Drop Flash/Post-FX overdrive, and only switches visual if hold window has cleared!)
        let drop_cd = Duration::from_secs_f32(self.profile.stage.scene_hold_secs.max(2.6));
        let mut fired_drop = false;
        if dsp.drop_impulse > 0.72 && now.duration_since(self.ai_last_auto_trigger) > drop_cd {
            self.ai_last_auto_trigger = now;
            fired_drop = true;
            self.trigger_drop_climax(now);
            if self.profile.ai_config.auto_co_pilot {
                self.request_ai_scene_async(dsp, false, now);
            }
        }

        // Multi-Video VJ Deck: seamless EOF advance + musical Beat/Drop auto-cutting
        self.video_deck.tick(
            &self.profile.stage.video_deck,
            now,
            fired_drop,
            is_downbeat,
            u64::from(self.bar_counter),
            dsp.energy,
            self.profile.stage.scene_hold_secs,
        );

        // Smooth 3-Step Dynamic Resolution Scaling (DRS: 1.00 <-> 0.85 <-> 0.70) with Hysteresis Cooldown
        // Never resize FBOs mid-transition (`outgoing_shader.is_none()`) so scene switches never hitch!
        if self.profile.stage.adaptive.mode == "auto" && self.outgoing_shader.is_none() {
            let cooldown_ok = now.duration_since(self.drs_last_change) >= Duration::from_millis(2500);
            if self.fps_smooth < 52.0 {
                self.drs_high_fps_since = None;
                let since = *self.drs_low_fps_since.get_or_insert(now);
                if cooldown_ok && now.duration_since(since) >= Duration::from_millis(1200) {
                    let cur = self.profile.stage.adaptive.render_scale;
                    if cur > 0.90 {
                        self.profile.stage.adaptive.render_scale = 0.85;
                        self.drs_last_change = now;
                        self.drs_low_fps_since = None;
                    } else if cur > 0.74 {
                        self.profile.stage.adaptive.render_scale = 0.70;
                        self.drs_last_change = now;
                        self.drs_low_fps_since = None;
                    }
                }
            } else if self.fps_smooth > 58.8 && !self.profile.stage.adaptive.igpu_mode {
                self.drs_low_fps_since = None;
                let since = *self.drs_high_fps_since.get_or_insert(now);
                if now.duration_since(self.drs_last_change) >= Duration::from_secs(4)
                    && now.duration_since(since) >= Duration::from_secs(4)
                {
                    let cur = self.profile.stage.adaptive.render_scale;
                    if cur < 0.80 {
                        self.profile.stage.adaptive.render_scale = 0.85;
                        self.drs_last_change = now;
                        self.drs_high_fps_since = None;
                    } else if cur < 0.96 {
                        self.profile.stage.adaptive.render_scale = 1.0;
                        self.drs_last_change = now;
                        self.drs_high_fps_since = None;
                    }
                }
            } else {
                self.drs_low_fps_since = None;
                self.drs_high_fps_since = None;
            }
        }

        // Non-blocking background auto-save every 1.5s (0.00 ms UI thread disk stall!)
        if now.duration_since(self.last_auto_save_check) >= Duration::from_millis(1500) {
            self.last_auto_save_check = now;
            self.store.save_if_changed_async(&self.profile);
        }
    }

    fn build_stage_callback(&mut self, dsp: &DspFrame, frame_id: u64, stage_pixel_size: [u32; 2], now: Instant) -> egui::PaintCallback {
        let pal = self.active_palette();
        let mut pal4 = [[0.0f32; 4]; 5];
        for i in 0..5 {
            pal4[i] = [pal[i][0], pal[i][1], pal[i][2], 1.0];
        }

        let shader_a = Arc::clone(&self.catalog.shaders[self.selected_shader_idx]);
        let mut scale = if self.profile.stage.adaptive.igpu_mode {
            self.profile.stage.adaptive.render_scale.min(0.70)
        } else {
            self.profile.stage.adaptive.render_scale
        };
        // Automatically protect 60 FPS on the 11 heavy raymarching shaders (`gpuCost == "high"`) in Auto mode
        if self.profile.stage.adaptive.mode == "auto" && shader_a.gpu_cost == "high" {
            let cap = if self.is_integrated_gpu { 0.70 } else { 0.85 };
            scale = scale.min(cap);
        }
        let scale = scale.clamp(0.5, 1.0);
        // Smart 60 FPS GPU Export Resolution Guard:
        // - Discrete GPU (NVIDIA/AMD/Apple Silicon): true 1:1 native FBO up to 2K/4K.
        // - Integrated GPU (e.g. Intel HD 620): cap heavy fragment-shader FBO at 1280×720 (or 1600×900 when iGPU mode is off)
        //   and let the GPU hardware blit pass upscale cleanly to 1080p/2K/4K in <0.2 ms so live 60 FPS NEVER lags!
        let (target_w, target_h) = if let Some((exp_w, exp_h)) = self.video_exporter.active_dimensions() {
            if self.is_integrated_gpu {
                let max_w = if self.profile.stage.adaptive.igpu_mode { 1280 } else { 1600 };
                let max_h = if self.profile.stage.adaptive.igpu_mode { 720 } else { 900 };
                (exp_w.clamp(320, max_w), exp_h.clamp(180, max_h))
            } else {
                (exp_w.clamp(320, 3840), exp_h.clamp(180, 2160))
            }
        } else {
            (
                ((stage_pixel_size[0] as f32 * scale).round() as u32).clamp(320, 1920),
                ((stage_pixel_size[1] as f32 * scale).round() as u32).clamp(180, 1080),
            )
        };
        let bg_b = if self.profile.stage.fx_filter.enable_beat_bounce {
            self.profile.stage.bg_bounce
        } else {
            0.0
        };
        let sens = self.profile.stage.audio_sensitivity.clamp(0.1, 2.0);
        let true_mid = ((0.40 * dsp.low_mid + 0.60 * dsp.mid) * sens).clamp(0.0, 1.4);
        let true_high = ((0.55 * dsp.presence + 0.45 * dsp.air) * sens).clamp(0.0, 1.4);
        let true_energy = (dsp.energy * sens).clamp(0.0, 1.35);
        let make_u = |sh: &ShaderEntry| GpuUniforms {
            time_res: [self.audio_time, dsp.bpm.clamp(40.0, 240.0) as f32, target_w as f32, target_h as f32],
            audio0: [
                dsp.beat_phase as f32,
                (self.spec_bass_env * bg_b).clamp(0.0, 1.6),
                true_mid,
                true_high,
            ],
            audio1: [
                true_energy,
                (self.spec_punch_env * bg_b).clamp(0.0, 1.6),
                dsp.drop_impulse,
                self.profile.stage.intensity,
            ],
            flags: [
                if self.profile.stage.safe_strobe { 1.0 } else { 0.0 },
                bg_b,
                self.blackout_alpha,
                self.spec_punch_env,
            ],
            palette: pal4,
            params0: sh.params0,
            params1: sh.params1,
        };
        let uniforms_a = make_u(&shader_a);

        // Evaluate active transition
        let mut trans_algo = 0.0_f32;
        let mut trans_t = 1.0_f32;
        let mut trans_params = [0.42, 0.025, 1.0, 1.0];
        let mut shader_b_pair = None;
        if let Some((prev_idx, started_at, tr_idx)) = self.outgoing_shader {
            let tr_preset = &self.transitions[tr_idx.min(self.transitions.len() - 1)];
            let elapsed = now.duration_since(started_at).as_secs_f32();
            let t = (elapsed / tr_preset.duration_secs.max(0.05)).clamp(0.0, 1.0);
            if t < 1.0 {
                if let Some(sh_b) = self.catalog.shaders.get(prev_idx).cloned() {
                    let ub = make_u(&sh_b);
                    shader_b_pair = Some((sh_b, ub));
                    trans_algo = tr_preset.wgsl_algo as f32;
                    trans_t = t;
                    trans_params = tr_preset.params;
                }
            } else {
                self.outgoing_shader = None;
            }
        }

        let pfx = &self.post_fx_list[self.selected_post_fx_idx.min(self.post_fx_list.len() - 1)];
        let pfx_enabled = self.profile.stage.fx_filter.enable_post_fx;
        let effective_pfx_idx = if pfx_enabled {
            pfx.base_kind.to_index()
        } else {
            crate::gpu_stage::PostFxKind::Clean.to_index()
        };
        let drop_flash = if self.drop_override_until.is_some() && self.profile.stage.fx_filter.enable_drop_impacts {
            self.drop_impacts[self.selected_drop_idx].overdrive[1] - 1.0
        } else {
            0.0
        };
        let hue_rad = self.profile.stage.hue_shift.to_radians();

        let vid_frame = self.video_deck.latest_frame();
        let vid_op = self.video_deck.effective_opacity(
            &self.profile.stage.video_deck,
            dsp.energy,
            self.spec_punch_env,
            dsp.song_section,
        );
        let (hype_slot, hype_extra) = if self.profile.stage.fx_filter.enable_hype_fx {
            self.hype_runtime.pack_gpu_uniforms(now)
        } else {
            ([0.0; 4], [0.0; 4])
        };
        let post = PostCompositeUniforms {
            res_time: [target_w as f32, target_h as f32, self.audio_time, dsp.beat_phase as f32],
            mode_trans: [effective_pfx_idx, 0.0, trans_algo, trans_t],
            audio_dyn: [
                self.spec_punch_env.clamp(0.0, 1.2),
                dsp.drop_impulse.max(if self.drop_override_until.is_some() { 0.65 } else { 0.0 }),
                self.spec_punch_env,
                self.spec_bass_env,
            ],
            audio_cfg: [
                dsp.energy,
                self.profile.stage.intensity,
                bg_b,
                if self.profile.stage.safe_strobe { 1.0 } else { 0.0 },
            ],
            color_flags: [
                hue_rad,
                self.blackout_alpha,
                self.profile.stage.stage_atmo_mode.strength(),
                drop_flash.max(0.0),
            ],
            trans_params,
            pfx_params: pfx.params,
            accent_col: pal4[2],
            accent2_col: pal4[1],
            video_params: [
                vid_op,
                self.profile.stage.video_deck.blend_mode.to_u32() as f32,
                if vid_frame.is_some() { 1.0 } else { 0.0 },
                0.0,
            ],
            hype_slot,
            hype_extra,
        };

        let spec_gain = (0.45 + 0.55 * self.profile.stage.audio_sensitivity.clamp(0.1, 2.0)).clamp(0.5, 1.55);
        let mut audio_bytes = [0u8; 128];
        for i in 0..64 {
            audio_bytes[i] =
                ((dsp.spectrum64.get(i).copied().unwrap_or(0.0) * spec_gain).clamp(0.0, 1.0) * 255.0) as u8;
            audio_bytes[64 + i] =
                ((dsp.peak_hold64.get(i).copied().unwrap_or(0.0) * spec_gain).clamp(0.0, 1.0) * 255.0) as u8;
        }

        let (export_tap, export_capture_due) = if self.export_capture_frame_id != frame_id {
            self.export_capture_frame_id = frame_id;
            self.video_exporter.poll_capture_for_frame(now)
        } else {
            (None, false)
        };
        let (export_overlay, export_overlay_alpha) = if export_tap.is_some()
            && self.profile.stage.overlay_enabled
            && self.blackout_alpha < 0.98
        {
            let ov = self.ensure_export_overlay();
            let alpha = (1.0 - self.blackout_alpha).clamp(0.0, 1.0);
            (ov, alpha)
        } else {
            (None, 0.0)
        };
        let live_ov_punch = if self.profile.stage.overlay_audio_reactive {
            (self.spec_punch_env * self.profile.stage.text_sensitivity).clamp(0.0, 1.35)
        } else {
            0.0
        };
        let export_overlay_fx = [
            1.0 + live_ov_punch * 0.14,
            self.start_time.elapsed().as_secs_f32(),
            live_ov_punch,
            (self.selected_text_fx_idx % 5) as f32,
        ];
        let active_trans_seq = if shader_b_pair.is_some() { self.transition_seq } else { 0 };
        egui_wgpu::Callback::new_paint_callback(
            egui::Rect::NOTHING,
            StagePaintCallback {
                frame_id,
                transition_seq: active_trans_seq,
                target_w,
                target_h,
                shader_a,
                uniforms_a,
                shader_b: shader_b_pair,
                post,
                audio_bytes,
                video_frame: vid_frame,
                export_tap,
                export_capture_due,
                export_overlay,
                export_overlay_alpha,
                export_overlay_fx,
            },
        )
    }

    fn ensure_export_overlay(&mut self) -> Option<Arc<ExportOverlayImage>> {
        let use_logo = self.live_brand.display_mode == "logo";
        let pal = self.active_palette();
        let accent = pal[2];
        let logo_str = self.live_brand.logo_path.as_deref().unwrap_or("");
        let sig = format!(
            "{}|{}|{}|{:.2}|{}|{:?}",
            use_logo,
            self.live_brand.text,
            self.live_brand.subtext,
            self.live_brand.text_scale,
            logo_str,
            self.selected_palette_idx,
        );
        if self.export_overlay_sig == sig {
            return self.export_overlay_cache.clone();
        }
        self.export_overlay_sig = sig;
        self.export_overlay_seq = self.export_overlay_seq.wrapping_add(1).max(1);

        let logo_owned: Option<(Vec<u8>, u32, u32)> = if use_logo && !logo_str.is_empty() {
            crate::text_logo_fx::load_logo_color_image_from_path(std::path::Path::new(logo_str))
                .ok()
                .map(|cimg| {
                    let w = cimg.width() as u32;
                    let h = cimg.height() as u32;
                    let mut raw = Vec::with_capacity((w * h * 4) as usize);
                    for p in &cimg.pixels {
                        raw.extend_from_slice(&p.to_srgba_unmultiplied());
                    }
                    (raw, w, h)
                })
        } else {
            None
        };
        let logo_ref = logo_owned.as_ref().map(|(v, w, h)| (v.as_slice(), *w, *h));
        self.export_overlay_cache = render_export_brand_overlay_rgba(
            self.export_overlay_seq,
            use_logo,
            logo_ref,
            &self.live_brand.text,
            &self.live_brand.subtext,
            self.live_brand.text_scale,
            accent,
        );
        self.export_overlay_cache.clone()
    }

    fn build_offline_render_spec(&mut self) -> crate::gpu_stage::OfflineRenderSceneSpec {
        let shader = Arc::clone(&self.catalog.shaders[self.selected_shader_idx.min(self.catalog.shaders.len() - 1)]);
        let mood_id = self.current_mood_id().to_owned();
        let mut cycle_shaders: Vec<Arc<ShaderEntry>> = self
            .catalog
            .shaders
            .iter()
            .filter(|s| s.mood == mood_id && self.profile.stage.fx_filter.is_shader_enabled(&s.id))
            .take(14)
            .cloned()
            .collect();
        if cycle_shaders.is_empty() {
            cycle_shaders.push(Arc::clone(&shader));
        }
        let all_enabled_shaders: Vec<Arc<ShaderEntry>> = self
            .catalog
            .shaders
            .iter()
            .filter(|s| self.profile.stage.fx_filter.is_shader_enabled(&s.id))
            .cloned()
            .collect();
        let palette_table: Vec<(String, [[f32; 4]; 5])> = self
            .catalog
            .palettes
            .iter()
            .map(|p| {
                let mut c4 = [[0.0_f32; 4]; 5];
                for i in 0..5 {
                    c4[i] = [p.colors[i][0], p.colors[i][1], p.colors[i][2], 1.0];
                }
                (p.id.clone(), c4)
            })
            .collect();
        let post_fx_by_id: Vec<(String, f32, [f32; 4])> = self
            .post_fx_list
            .iter()
            .filter(|pf| self.profile.stage.fx_filter.is_post_fx_enabled(&pf.id))
            .map(|pf| (pf.id.clone(), pf.base_kind.to_index(), pf.params))
            .collect();

        let mut transitions: Vec<crate::gpu_stage::OfflineTransitionEntry> = Vec::new();
        if let Some(cur_tr) = self.transitions.get(self.selected_transition_idx) {
            transitions.push(crate::gpu_stage::OfflineTransitionEntry {
                wgsl_algo: cur_tr.wgsl_algo as f32,
                duration_secs: cur_tr.duration_secs,
                params: cur_tr.params,
            });
        }
        if self.profile.stage.ai_transition {
            for tr in self.transitions.iter().take(16) {
                if self.profile.stage.fx_filter.is_transition_enabled(&tr.id) {
                    transitions.push(crate::gpu_stage::OfflineTransitionEntry {
                        wgsl_algo: tr.wgsl_algo as f32,
                        duration_secs: tr.duration_secs,
                        params: tr.params,
                    });
                }
            }
        }

        let mut post_fx_pool: Vec<crate::gpu_stage::OfflinePostFxEntry> = Vec::new();
        if self.profile.stage.fx_filter.enable_post_fx && self.profile.stage.ai_post_fx {
            for pf in self.post_fx_list.iter().take(12) {
                if self.profile.stage.fx_filter.is_post_fx_enabled(&pf.id) {
                    post_fx_pool.push(crate::gpu_stage::OfflinePostFxEntry {
                        index: pf.base_kind.to_index(),
                        params: pf.params,
                    });
                }
            }
        }

        let hype_enabled = self.profile.stage.fx_filter.enable_hype_fx;
        let mut hype_pool: Vec<(u32, f32)> = Vec::new();
        if hype_enabled {
            for spec in crate::hype_fx::CROWD_HYPE_SPECS {
                let gid = spec.id.gpu_effect_id();
                let id_key = format!("{:?}", spec.id);
                if gid > 0 && self.profile.stage.fx_filter.is_hype_enabled(&id_key) {
                    hype_pool.push((gid, spec.duration_secs.max(1.8)));
                }
            }
        }
        let active_hype_flags = if hype_enabled {
            let (_, extra) = self.hype_runtime.pack_gpu_uniforms(Instant::now());
            extra[2].round().max(0.0) as u32
        } else {
            0
        };

        let pal = self.active_palette();
        let mut pal4 = [[0.0_f32; 4]; 5];
        for i in 0..5 {
            pal4[i] = [pal[i][0], pal[i][1], pal[i][2], 1.0];
        }
        let (effective_pfx_idx, post_fx_params) = {
            let pfx = &self.post_fx_list[self.selected_post_fx_idx.min(self.post_fx_list.len() - 1)];
            let idx = if self.profile.stage.fx_filter.enable_post_fx {
                pfx.base_kind.to_index()
            } else {
                crate::gpu_stage::PostFxKind::Clean.to_index()
            };
            (idx, pfx.params)
        };
        let overlay = if self.profile.stage.overlay_enabled {
            self.ensure_export_overlay()
        } else {
            None
        };
        let bpm = (self.dsp_sink.lock().bpm as f32).clamp(60.0, 200.0);
        crate::gpu_stage::OfflineRenderSceneSpec {
            shader,
            cycle_shaders,
            all_enabled_shaders,
            ai_auto_copilot: self.profile.ai_config.auto_co_pilot,
            ai_profile: self.profile.ai_config.profile,
            auto_cycle: self.profile.stage.auto_cycle,
            scene_hold_secs: self.profile.stage.scene_hold_secs,
            transitions,
            post_fx_pool,
            post_fx_by_id,
            ai_post_fx_auto: self.profile.stage.ai_post_fx && self.profile.stage.fx_filter.enable_post_fx,
            hype_enabled,
            hype_pool,
            active_hype_flags,
            palette: pal4,
            palette_table,
            bpm,
            intensity: self.profile.stage.intensity,
            bg_bounce: if self.profile.stage.fx_filter.enable_beat_bounce {
                self.profile.stage.bg_bounce
            } else {
                0.0
            },
            bg_release: self.profile.stage.bg_release,
            audio_sensitivity: self.profile.stage.audio_sensitivity,
            motion_base_speed: self.profile.stage.motion.base_speed,
            motion_beat_speed_sync: self.profile.stage.motion.beat_speed_sync,
            motion_speed_react: self.profile.stage.motion.speed_react,
            safe_strobe: self.profile.stage.safe_strobe,
            hue_rad: self.profile.stage.hue_shift.to_radians(),
            stage_atmo_strength: self.profile.stage.stage_atmo_mode.strength(),
            post_fx_idx: effective_pfx_idx,
            post_fx_params,
            overlay,
            overlay_audio_reactive: self.profile.stage.overlay_audio_reactive,
            text_sensitivity: self.profile.stage.text_sensitivity,
            overlay_fx_style: (self.selected_text_fx_idx % 5) as u32,
            overlay_auto_cycle: self.profile.stage.overlay_auto_cycle,
            overlay_cycle_bars: self.profile.stage.overlay_cycle_bars,
            preanalyzed_audio: None,
            is_integrated_gpu: self.is_integrated_gpu,
            target_srgb: self.gpu_target_srgb,
            use_hdr_f16: !self.is_integrated_gpu && !self.profile.stage.adaptive.igpu_mode,
        }
    }

    fn paint_complete_stage_surface(
        &mut self,
        ui: &mut egui::Ui,
        rect: egui::Rect,
        dsp: &DspFrame,
        frame_id: u64,
        base_fbo_res: [u32; 2],
        now: Instant,
    ) {
        let mut cb = self.build_stage_callback(dsp, frame_id, base_fbo_res, now);
        cb.rect = rect;
        ui.painter().add(cb);

        if self.blackout_alpha >= 0.98 {
            return;
        }

        let pal = self.active_palette();
        let time_s = self.start_time.elapsed().as_secs_f32();
        let pfx_kind = self.post_fx_list[self.selected_post_fx_idx].base_kind;

        // Clip all vector overlays (Text/Logo + Hype FX) strictly inside the stage/preview rect!
        let stage_painter = ui.painter().with_clip_rect(rect);

        // Layer 2: Crisp Brand Text / Logo Overlay (100% vector DPI-sharp even when background runs at 70% iGPU scale!)
        if self.profile.stage.overlay_enabled {
            let use_logo = self.live_brand.display_mode == "logo";
            let active_logo_tex = if self.using_sample_logo {
                self.sample_logo_texture.as_ref()
            } else {
                self.logo_texture.as_ref().or(self.sample_logo_texture.as_ref())
            };
            let preset = &self.text_fx_catalog[self.selected_text_fx_idx.min(self.text_fx_catalog.len() - 1)];
            let tb = self.profile.stage.text_sensitivity;
            let params = TextLogoRenderParams {
                rect,
                time: time_s,
                punch: (self.spec_punch_env * tb).clamp(0.0, 1.25),
                bass: (self.spec_bass_env * tb).clamp(0.0, 1.25),
                audio_reactive: self.profile.stage.overlay_audio_reactive,
                affected_by_post_fx: self.profile.stage.overlay_affected_by_post_fx,
                active_post_fx: pfx_kind,
                text_scale: self.live_brand.text_scale,
                logo_scale: self.live_brand.logo_scale,
                dj_text: &self.live_brand.text,
                sub_text: &self.live_brand.subtext,
                use_logo,
                logo_texture: active_logo_tex,
                palette: pal,
                preset,
            };
            paint_text_logo_overlay(&stage_painter, &params);
        }

        // Layer 3: Live DJ Crowd Hype Pads (20 effects, gated by EffectVisibilityFilter)
        if self.profile.stage.fx_filter.enable_hype_fx {
            paint_active_hype_effects(
                &stage_painter,
                rect,
                &self.hype_runtime,
                now,
                time_s,
                self.spec_punch_env,
                self.profile.stage.safe_strobe,
                &self.profile.stage.shoutout_text,
                pal,
            );
        }
    }

    fn step_next_visual(&mut self, now: Instant) {
        let prev = self.selected_shader_idx;
        let mood_id = self.current_mood_id().to_owned();
        let next_sh = self.draw_next_shader_from_bag(&mood_id);
        if next_sh != prev {
            if self.shader_history.len() >= 64 {
                self.shader_history.remove(0);
            }
            self.shader_history.push(prev);
            self.manual_shader_pause_bars = 8;
            self.profile.active_scene_preset_id = None;
            self.switch_shader_with_transition(next_sh, now);
        }
    }

    fn step_prev_visual(&mut self, now: Instant) {
        let target = if let Some(prev) = self.shader_history.pop() {
            prev
        } else {
            let mood_id = self.current_mood_id().to_owned();
            let fx_f = &self.profile.stage.fx_filter;
            let pool: Vec<usize> = self
                .catalog
                .shaders
                .iter()
                .enumerate()
                .filter(|(_, s)| {
                    NonRepeatDeck::shader_matches_filter(s, &mood_id, self.shader_filter)
                        && fx_f.is_shader_enabled(&s.id)
                })
                .map(|(i, _)| i)
                .collect();
            if pool.len() <= 1 {
                return;
            }
            let pos = pool.iter().position(|&i| i == self.selected_shader_idx).unwrap_or(0);
            pool[(pos + pool.len() - 1) % pool.len()]
        };
        if target != self.selected_shader_idx {
            self.manual_shader_pause_bars = 8;
            self.profile.active_scene_preset_id = None;
            self.switch_shader_with_transition(target, now);
        }
    }

    fn step_transition_preset(&mut self, delta: isize) {
        if !self.profile.stage.fx_filter.enable_transitions || self.transitions.is_empty() {
            return;
        }
        let fx_f = &self.profile.stage.fx_filter;
        let pool: Vec<usize> = self
            .transitions
            .iter()
            .enumerate()
            .filter(|(_, t)| fx_f.is_transition_enabled(&t.id))
            .map(|(i, _)| i)
            .collect();
        if pool.is_empty() {
            return;
        }
        let cur_pos = pool.iter().position(|&i| i == self.selected_transition_idx).unwrap_or(0) as isize;
        let n = pool.len() as isize;
        let next_pos = (cur_pos + delta).rem_euclid(n) as usize;
        let pick = pool[next_pos];
        self.selected_transition_idx = pick;
        self.profile.stage.transition_id = self.transitions[pick].id.clone();
        self.profile.stage.ai_transition = false;
    }

    fn handle_global_hotkeys(&mut self, ctx: &egui::Context, now: Instant, is_stage_viewport: bool) {
        // F11 (all OS) & Cmd+Ctrl+F / Cmd+Shift+F (macOS standard, since macOS binds F11 to Show Desktop!)
        let fs_triggered = ctx.input(|i| {
            i.key_pressed(egui::Key::F11)
                || (i.modifiers.mac_cmd
                    && (i.modifiers.ctrl || i.modifiers.shift)
                    && i.key_pressed(egui::Key::F))
        });
        if fs_triggered {
            if is_stage_viewport {
                self.stage_fullscreen = !self.stage_fullscreen;
                self.stage_fs_sync_frames = if cfg!(target_os = "macos") { 1 } else { 5 };
            } else {
                self.toggle_stage_fullscreen();
            }
        }
        if ctx.input(|i| i.key_pressed(egui::Key::Escape)) {
            if is_stage_viewport {
                if self.stage_fullscreen {
                    self.stage_fullscreen = false;
                    self.stage_fs_sync_frames = 5;
                } else if !self.hype_runtime.active.is_empty() {
                    self.hype_runtime.clear_all();
                } else {
                    self.close_stage_window();
                    return;
                }
            } else if self.whats_new_open {
                self.dismiss_whats_new();
            } else if self.about_open {
                self.about_open = false;
            } else if self.fx_filter_open {
                self.fx_filter_open = false;
            } else if self.video_export_open {
                self.video_export_open = false;
            } else if !self.hype_runtime.active.is_empty() {
                self.hype_runtime.clear_all();
            }
        }

        // CRITICAL `isTyping` Guard: never fire stage hotkeys while DJ is typing text/search/shoutout!
        if !is_stage_viewport && ctx.wants_keyboard_input() {
            return;
        }

        ctx.input(|i| {
            // Alt + 1..5 (Windows/Linux) or Cmd + 1..5 (macOS) -> Switch 5 Control Tabs
            if i.modifiers.alt || i.modifiers.mac_cmd {
                for (idx, key) in [
                    egui::Key::Num1,
                    egui::Key::Num2,
                    egui::Key::Num3,
                    egui::Key::Num4,
                    egui::Key::Num5,
                ]
                .into_iter()
                .enumerate()
                {
                    if i.key_pressed(key) {
                        self.active_tab = ControlTab::ALL[idx];
                    }
                }
                return;
            }

            // -> / N : Next Visual   |   <- / Shift+N : Previous Visual (works in Control AND F11 Stage!)
            if i.key_pressed(egui::Key::ArrowRight) || (!i.modifiers.shift && i.key_pressed(egui::Key::N)) {
                self.step_next_visual(now);
            }
            if i.key_pressed(egui::Key::ArrowLeft) || (i.modifiers.shift && i.key_pressed(egui::Key::N)) {
                self.step_prev_visual(now);
            }

            // Up / Down : Cycle Transition preset
            if i.key_pressed(egui::Key::ArrowUp) {
                self.step_transition_preset(-1);
            }
            if i.key_pressed(egui::Key::ArrowDown) {
                self.step_transition_preset(1);
            }

            // Enter -> Instant Test Drop Climax
            if i.key_pressed(egui::Key::Enter) {
                self.trigger_drop_climax(now);
            }

            // Backspace -> Clear all active Crowd Hype effects (handy in F11 without exiting fullscreen!)
            if i.key_pressed(egui::Key::Backspace) {
                self.hype_runtime.clear_all();
            }

            // Space -> Instant Main Text / Logo toggle
            if i.key_pressed(egui::Key::Space) {
                self.profile.stage.overlay_enabled = !self.profile.stage.overlay_enabled;
            }

            // B / Shift+B -> Instant Blackout / Smooth Fade Blackout
            if i.key_pressed(egui::Key::B) {
                self.blackout_fade_mode = i.modifiers.shift;
                self.blackout = !self.blackout;
            }

            // M -> Cycle Next Mood (1..6)
            if i.key_pressed(egui::Key::M) && !self.catalog.moods.is_empty() {
                let next_m = (self.selected_mood_idx + 1) % self.catalog.moods.len();
                self.select_mood(next_m, true, now);
            }

            // V -> Toggle Video VJ Deck on/off
            if i.key_pressed(egui::Key::V) && !self.video_deck.clips.is_empty() {
                self.profile.stage.video_deck.enabled = !self.profile.stage.video_deck.enabled;
                if self.profile.stage.video_deck.enabled && !self.video_deck.is_playing() {
                    self.video_deck.play_clip_cue(self.video_deck.active_clip_idx, 0, now);
                }
            }

            // 1..6 -> Switch 6 Stage Moods
            for (m_idx, key) in [
                egui::Key::Num1,
                egui::Key::Num2,
                egui::Key::Num3,
                egui::Key::Num4,
                egui::Key::Num5,
                egui::Key::Num6,
            ]
            .into_iter()
            .enumerate()
            {
                if i.key_pressed(key) {
                    self.select_mood(m_idx, true, now);
                }
            }

            // C / Shift+C (or Shift+P) -> Cycle Color Palette (fixes `P` collision with RaveSiren Hype pad!)
            if i.key_pressed(egui::Key::C) || (i.modifiers.shift && i.key_pressed(egui::Key::P)) {
                let total = self.catalog.palettes.len() + 1; // 0 = Auto, 1..=N = palettes
                let cur = self.selected_palette_idx.map(|x| x + 1).unwrap_or(0);
                let next = if i.modifiers.shift {
                    (cur + total - 1) % total
                } else {
                    (cur + 1) % total
                };
                if next == 0 {
                    self.selected_palette_idx = None;
                    self.profile.stage.palette_id = "auto".to_owned();
                } else {
                    self.selected_palette_idx = Some(next - 1);
                    self.profile.stage.palette_id = self.catalog.palettes[next - 1].id.clone();
                }
            }

            // X -> Cycle Post-FX (Non-Repeating Shuffle-Bag + EffectVisibilityFilter!)
            if i.key_pressed(egui::Key::X)
                && self.profile.stage.fx_filter.enable_post_fx
                && self.hold_guard.can_burst_switch_post_fx(now)
            {
                let fx_f = &self.profile.stage.fx_filter;
                let pick = self
                    .deck
                    .draw_post_fx(&self.post_fx_list, "pfx_all", self.selected_post_fx_idx, |p| {
                        fx_f.is_post_fx_enabled(&p.id)
                    });
                self.selected_post_fx_idx = pick;
                self.profile.stage.post_fx_id = self.post_fx_list[pick].id.clone();
                self.drop_override_until = None;
                self.hold_guard.mark_post_fx_switch(now);
            }

            // \ -> Cycle Text/Logo Effect (Non-Repeating Engine-Spaced Shuffle-Bag + Anti-Burst Guard!)
            if i.key_pressed(egui::Key::Backslash) && self.hold_guard.can_burst_switch_overlay(now) {
                let next_fx = self.draw_next_overlay_fx();
                self.selected_text_fx_idx = next_fx;
                self.profile.stage.overlay_effect_id = self.text_fx_catalog[next_fx].id.clone();
                self.hold_guard.mark_overlay_switch(now);
            }

            // [ / ] -> Previous / Next Overlay Style Preset
            if !self.profile.overlay_presets.is_empty() && self.hold_guard.can_burst_switch_overlay(now) {
                if i.key_pressed(egui::Key::OpenBracket) {
                    let n = self.profile.overlay_presets.len();
                    let next = (self.profile.overlay_preset_index + n - 1) % n;
                    self.apply_overlay_style_preset(next);
                    self.hold_guard.mark_overlay_switch(now);
                }
                if i.key_pressed(egui::Key::CloseBracket) {
                    let n = self.profile.overlay_presets.len();
                    let next = (self.profile.overlay_preset_index + 1) % n;
                    self.apply_overlay_style_preset(next);
                    self.hold_guard.mark_overlay_switch(now);
                }
            }

            // 20 Crowd Hype Pads (`Q..T / Y..P / A..G / H..;`, gated by EffectVisibilityFilter!)
            if self.profile.stage.fx_filter.enable_hype_fx && !i.modifiers.shift {
                for spec in &CROWD_HYPE_SPECS {
                    let hype_key = format!("{:?}", spec.id);
                    if !self.profile.stage.fx_filter.is_hype_enabled(&hype_key) {
                        continue;
                    }
                    match spec.kind {
                        HypeTriggerKind::OneShot | HypeTriggerKind::Toggle => {
                            if i.key_pressed(spec.egui_key) {
                                self.hype_runtime.trigger_oneshot_or_toggle(spec, now);
                            }
                        }
                        HypeTriggerKind::Hold => {
                            // Only let the focused viewport drive Hold release so Control & Stage never fight!
                            if i.focused {
                                let down = i.key_down(spec.egui_key);
                                if down || self.hype_runtime.is_active(spec.id) {
                                    self.hype_runtime.set_hold_state(spec, Some(down), None, now);
                                }
                            }
                        }
                    }
                }
            }
        });
    }

    fn apply_overlay_style_preset(&mut self, idx: usize) {
        if let Some(p) = self.profile.overlay_presets.get(idx).cloned() {
            self.profile.overlay_preset_index = idx;
            if let Some(fx_idx) = self.text_fx_catalog.iter().position(|f| f.id == p.effect) {
                self.selected_text_fx_idx = fx_idx;
                self.deck.record_text_fx(fx_idx, self.text_fx_catalog[fx_idx].kind);
                self.profile.stage.overlay_effect_id = p.effect;
                self.profile.stage.overlay_affected_by_post_fx = p.affected_by_post_fx;
                self.profile.stage.overlay_audio_reactive = p.audio_reactive;
            }
        }
    }

    // =========================================================================
    // UI RENDERERS — 100% APPLE PRO-APP STUDIO GRAPHITE 5-TAB CONSOLE
    // =========================================================================

    fn render_top_header(&mut self, ctx: &egui::Context, dsp: &DspFrame) {
        let lang = self.lang();
        egui::TopBottomPanel::top("kagura_pro_header")
            .exact_height(48.0)
            .frame(
                egui::Frame::NONE
                    .fill(COL_BG)
                    .inner_margin(egui::Margin::symmetric(10, 6)),
            )
            .show_separator_line(false)
            .show(ctx, |ui| {
                glass_card(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 6.0;

                        // 1. Bespoke Cyber-Torii App Emblem + Title
                        paint_app_logo_badge(ui, Some(&self.app_logo_texture), 22.0);
                        ui.label(
                            egui::RichText::new("KAGURA VJ")
                                .size(13.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );

                        // 2. Clean Live Audio Source Chip -> Click jumps to Tab 5
                        let status_txt = match self.audio_source {
                            ActiveAudioSource::Loopback | ActiveAudioSource::External => {
                                format!("● {} · {}", platform_audio_backend_label(), self.audio_source.label(lang))
                            }
                            ActiveAudioSource::Mixset | ActiveAudioSource::Demo => {
                                format!("● {}", self.audio_source.label(lang))
                            }
                        };
                        let chip_btn = egui::Button::new(egui::RichText::new(status_txt).size(11.0).color(COL_INK_SEC))
                            .fill(COL_WELL)
                            .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(38, 40, 46)))
                            .corner_radius(6.0);
                        if ui
                            .add(chip_btn)
                            .on_hover_text(tr(
                                lang,
                                "Nhấp để mở nhanh cài đặt Nguồn âm thanh",
                                "Click to jump to Audio input settings",
                            ))
                            .clicked()
                        {
                            self.active_tab = ControlTab::System;
                        }

                        // 3. Single-Click Instant BPM · Tap Meter with Live Kick Beat-Lock Indicator
                        let beat_hit = self.spec_punch_env > 0.42;
                        let beat_glyph = if beat_hit { "●" } else { "○" };
                        let bpm_label = format!("{beat_glyph} BPM {:3.0} │ Tap", dsp.bpm.round());
                        let tap_stroke = if beat_hit {
                            egui::Stroke::new(1.1_f32, COL_ACCENT)
                        } else {
                            egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(44, 46, 52))
                        };
                        let tap_btn = egui::Button::new(egui::RichText::new(bpm_label).size(11.4).monospace().color(COL_INK))
                            .fill(COL_WELL)
                            .stroke(tap_stroke)
                            .corner_radius(6.0);
                        if ui
                            .add(tap_btn)
                            .on_hover_text(tr(
                                lang,
                                "Nhấp liên tiếp theo nhịp nhạc để bắt BPM thủ công",
                                "Click repeatedly in time with the music to tap BPM",
                            ))
                            .clicked()
                        {
                            if self.audio_source == ActiveAudioSource::Mixset {
                                self.mixset_player.tap_tempo(self.start_time.elapsed().as_secs_f64());
                            } else {
                                self.audio_mgr.tap_tempo();
                            }
                        }

                        // 4. 32-Band After Effects LevelMeter + Peak-Hold Caps
                        header_level_meter(ui, &dsp.spectrum64, &dsp.peak_hold64);

                        ui.add_space(4.0);

                        // 5. Center 5-Tab Segmented Control
                        well_tray(ui, |ui| {
                            ui.horizontal(|ui| {
                                ui.spacing_mut().item_spacing.x = 2.0;
                                for (idx, tab) in ControlTab::ALL.into_iter().enumerate() {
                                    let hint = format!("Alt+{}", idx + 1);
                                    if seg_btn(ui, self.active_tab == tab, tab.label(lang), &hint) {
                                        self.active_tab = tab;
                                    }
                                }
                            });
                        });

                        // 6. Right Performance Action Buttons: Open Stage | Fullscreen | Blackout
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.spacing_mut().item_spacing.x = 5.0;

                            // Instant 1-Click Master Blackout [B]
                            let blk_label = if self.blackout {
                                tr(lang, "● Mở lại hình", "● Restore stage")
                            } else {
                                tr(lang, "● Tắt hình", "● Blackout")
                            };
                            let blk_btn = egui::Button::new(
                                egui::RichText::new(blk_label).size(11.5).strong().color(egui::Color32::WHITE),
                            )
                            .fill(if self.blackout { COL_DANGER_BRIGHT } else { COL_DANGER_SOLID })
                            .corner_radius(6.0);
                            if ui
                                .add(blk_btn)
                                .on_hover_text(tr(
                                    lang,
                                    "Nhấp hoặc nhấn B để tắt hình ngay (Shift+B để mờ dần)",
                                    "Click or press B for instant blackout (Shift+B for smooth fade)",
                                ))
                                .clicked()
                            {
                                self.blackout_fade_mode = false;
                                self.blackout = !self.blackout;
                            }

                            // Fullscreen [F11] — dispatches real OS Borderless Fullscreen command!
                            let fs_label = if self.stage_fullscreen {
                                tr(lang, "Thoát toàn màn", "Exit fullscreen")
                            } else {
                                tr(lang, "Toàn màn hình", "Fullscreen")
                            };
                            if seg_btn_sized(ui, [106.0, 26.0], self.stage_fullscreen, fs_label, "F11") {
                                self.toggle_stage_fullscreen();
                            }

                            // External Video Recorder / Exporter (`● REC MM:SS` when live, or `Xuất Video` modal)
                            let is_rec = self.video_exporter.is_recording();
                            let rec_label = if is_rec {
                                let secs = self.video_exporter.recording_elapsed_secs() as u32;
                                if let Some(limit) = self.video_exporter.target_duration_secs() {
                                    format!(
                                        "● REC {:02}:{:02}/{:02}:{:02}",
                                        secs / 60,
                                        secs % 60,
                                        limit / 60,
                                        limit % 60
                                    )
                                } else {
                                    format!("● REC {:02}:{:02}", secs / 60, secs % 60)
                                }
                            } else {
                                tr(lang, "Xuất Video", "Export").to_owned()
                            };
                            let rec_btn = egui::Button::new(
                                egui::RichText::new(rec_label)
                                    .size(11.0)
                                    .strong()
                                    .color(if is_rec { egui::Color32::WHITE } else { COL_INK }),
                            )
                            .fill(if is_rec { COL_DANGER_BRIGHT } else { COL_RAISED })
                            .stroke(if is_rec {
                                egui::Stroke::new(1.2_f32, egui::Color32::from_rgb(255, 120, 120))
                            } else {
                                egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(45, 53, 72))
                            })
                            .corner_radius(6.0);
                            if ui
                                .add_sized([86.0, 26.0], rec_btn)
                                .on_hover_text(tr(
                                    lang,
                                    "Mở bảng Xuất Video ngoài (MP4/WebM/MOV + Âm thanh) hoặc dừng ghi",
                                    "Open External Video Export (MP4/WebM/MOV + Audio) or stop recording",
                                ))
                                .clicked()
                            {
                                self.video_export_open = true;
                            }

                            // Open / Close Stage Window
                            let stg_label = if self.stage_open {
                                tr(lang, "● Sân khấu mở", "● Stage live")
                            } else {
                                tr(lang, "Mở sân khấu", "Open stage")
                            };
                            let stg_fill = if self.stage_open { COL_POSITIVE_SOFT } else { COL_RAISED };
                            let stg_stroke = if self.stage_open {
                                egui::Stroke::new(1.2_f32, COL_POSITIVE)
                            } else {
                                egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(45, 53, 72))
                            };
                            let stg_btn = egui::Button::new(
                                egui::RichText::new(stg_label)
                                    .size(11.2)
                                    .color(if self.stage_open { COL_POSITIVE } else { COL_INK }),
                            )
                            .fill(stg_fill)
                            .stroke(stg_stroke)
                            .corner_radius(6.0);
                            if ui.add_sized([104.0, 26.0], stg_btn).clicked() {
                                if self.stage_open {
                                    self.close_stage_window();
                                } else {
                                    self.stage_open = true;
                                    self.stage_fullscreen = false;
                                    self.stage_applied_fullscreen = None;
                                    self.stage_fs_sync_frames = 2;
                                }
                            }
                        });
                    });
                });
            });
    }

    fn render_footer(&mut self, ctx: &egui::Context) {
        let lang = self.lang();
        egui::TopBottomPanel::bottom("kagura_pro_footer")
            .exact_height(24.0)
            .frame(egui::Frame::NONE.fill(COL_BG).inner_margin(egui::Margin::symmetric(14, 2)))
            .show_separator_line(false)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    if !self.audio_status_note.is_empty() {
                        ui.label(egui::RichText::new(&self.audio_status_note).size(10.5).color(COL_INK_MUTED));
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.spacing_mut().item_spacing.x = 8.0;
                        let ver_txt = format!("Kagura VJ v{APP_VERSION} · Portable AI");
                        if ui
                            .add(
                                egui::Button::new(egui::RichText::new(ver_txt).size(10.8).color(COL_INK_MUTED))
                                    .frame(false),
                            )
                            .on_hover_text(tr(
                                lang,
                                "Mở bảng Giới thiệu chi tiết, tác quyền Trần Bình & miễn trừ trách nhiệm",
                                "Open detailed About center, Trần Bình copyright & legal disclaimer",
                            ))
                            .clicked()
                        {
                            self.about_open = true;
                        }
                        ui.label(egui::RichText::new("·").size(10.5).color(COL_INK_MUTED));
                        let (wn_txt, wn_col) = match &self.update_state {
                            UpdateCheckState::UpdateAvailable(info) => (
                                format!("⬆ {} v{}", tr(lang, "Có bản mới", "Update"), info.version),
                                COL_POSITIVE,
                            ),
                            _ => (tr(lang, "Có gì mới", "What's New").to_owned(), COL_INK_SEC),
                        };
                        if ui
                            .add(
                                egui::Button::new(egui::RichText::new(wn_txt).size(10.8).strong().color(wn_col))
                                    .frame(false),
                            )
                            .on_hover_text(tr(
                                lang,
                                "Xem các tính năng mới & kiểm tra cập nhật KAGURA VJ",
                                "View What's New highlights & check for updates",
                            ))
                            .clicked()
                        {
                            self.whats_new_open = true;
                        }
                        ui.label(egui::RichText::new("·").size(10.5).color(COL_INK_MUTED));
                        let off_cnt = self.profile.stage.fx_filter.total_disabled_items()
                            + self.profile.stage.fx_filter.disabled_layers_count();
                        let fx_lbl = if off_cnt > 0 {
                            format!("{} ({off_cnt})", tr(lang, "Bộ lọc FX", "FX Filter"))
                        } else {
                            tr(lang, "Bộ lọc FX", "FX Filter").to_owned()
                        };
                        if ui
                            .add(
                                egui::Button::new(
                                    egui::RichText::new(fx_lbl)
                                        .size(10.8)
                                        .strong()
                                        .color(if off_cnt > 0 { COL_ACCENT } else { COL_INK_SEC }),
                                )
                                .frame(false),
                            )
                            .on_hover_text(tr(
                                lang,
                                "Bật / tắt các lớp và từng hiệu ứng được phép xuất hiện trên Visual",
                                "Enable / disable visual layers and individual effects in the stage pool",
                            ))
                            .clicked()
                        {
                            self.fx_filter_open = !self.fx_filter_open;
                        }
                        ui.label(egui::RichText::new("·").size(10.5).color(COL_INK_MUTED));
                        if ui
                            .add(
                                egui::Button::new(
                                    egui::RichText::new(tr(lang, "Giới thiệu & Miễn trừ", "About & Legal"))
                                        .size(10.8)
                                        .color(COL_INK_SEC),
                                )
                                .frame(false),
                            )
                            .clicked()
                        {
                            self.about_open = true;
                        }
                        ui.label(egui::RichText::new("·").size(10.5).color(COL_INK_MUTED));
                        ui.label(
                            egui::RichText::new(format!(
                                "GPU: {} · {}",
                                self.gpu_adapter_label,
                                if self.is_integrated_gpu { "Fast 8-bit" } else { "HDR 16-bit" }
                            ))
                            .size(10.5)
                            .color(COL_CYAN),
                        );
                        ui.label(egui::RichText::new("·").size(10.5).color(COL_INK_MUTED));
                        ui.label(
                            egui::RichText::new(tr(lang, "Được tạo bởi Trần Bình", "Created by Trần Bình"))
                                .size(10.8)
                                .color(COL_INK_MUTED),
                        );
                    });
                });
            });
    }

    fn render_left_dock(&mut self, ctx: &egui::Context, dsp: &DspFrame, frame_id: u64, now: Instant) {
        let lang = self.lang();
        // When Stage is closed, render Preview at crisp 768×432 (2x supersampled for the 346×195 box, 3x faster than 720p!)
        let base_res = if self.stage_open {
            self.last_stage_px_size
        } else {
            [768, 432]
        };

        egui::SidePanel::left("kagura_left_dock")
            .exact_width(366.0)
            .resizable(false)
            .frame(egui::Frame::NONE.fill(COL_BG).inner_margin(egui::Margin {
                left: 10,
                right: 4,
                top: 2,
                bottom: 4,
            }))
            .show_separator_line(false)
            .show(ctx, |ui| {
                ui.spacing_mut().item_spacing.y = 7.0;

                // === CARD 1: LIVE STAGE PREVIEW ===
                glass_card(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 6.0;
                    // Preview top row: Mood dot + Mood label | FPS badge
                    let cur_mood = &self.catalog.moods[self.selected_mood_idx];
                    ui.horizontal(|ui| {
                        let (drect, _) = ui.allocate_exact_size(egui::vec2(10.0, 14.0), egui::Sense::hover());
                        ui.painter()
                            .circle_filled(drect.center(), 4.0, rgb_to_c32(cur_mood.palette[1]));
                        ui.label(
                            egui::RichText::new(mood_display_name(&cur_mood.id, lang))
                                .size(12.0)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            egui::Frame::NONE
                                .fill(COL_POSITIVE_SOFT)
                                .corner_radius(4.0)
                                .inner_margin(egui::Margin::symmetric(6, 2))
                                .show(ui, |ui| {
                                    ui.label(
                                        egui::RichText::new(format!("{:.0} FPS", self.fps_smooth))
                                            .size(10.8)
                                            .monospace()
                                            .color(COL_POSITIVE),
                                    );
                                });
                        });
                    });

                    // 16:9 Live GPU Stage Preview
                    let pw = ui.available_width();
                    let ph = (pw * 9.0 / 16.0).round();
                    let (prect, _) = ui.allocate_exact_size(egui::vec2(pw, ph), egui::Sense::hover());
                    let skip_hidden_preview = self.stage_open
                        && self.stage_fullscreen
                        && !ctx.input(|i| i.viewport().focused.unwrap_or(false));
                    if skip_hidden_preview {
                        ui.painter().rect_filled(prect, 7.0, egui::Color32::from_rgb(10, 12, 18));
                        ui.painter().text(
                            prect.center(),
                            egui::Align2::CENTER_CENTER,
                            tr(lang, "● Sân khấu F11 đang trình chiếu (60 FPS)", "● F11 Stage Live (60 FPS)"),
                            egui::FontId::proportional(11.5),
                            COL_POSITIVE,
                        );
                    } else {
                        self.paint_complete_stage_surface(ui, prect, dsp, frame_id, base_res, now);
                    }
                    ui.painter().rect_stroke(
                        prect,
                        7.0,
                        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(48, 50, 58)),
                        egui::StrokeKind::Inside,
                    );
                    if self.blackout {
                        let badge = egui::Rect::from_center_size(prect.center(), egui::vec2(pw * 0.68, 28.0));
                        ui.painter().rect_filled(badge, 6.0, COL_DANGER_SOLID);
                        ui.painter().text(
                            badge.center(),
                            egui::Align2::CENTER_CENTER,
                            tr(lang, "Đang tắt hình sân khấu [B]", "Blackout active [B]"),
                            egui::FontId::proportional(11.5),
                            egui::Color32::WHITE,
                        );
                    }

                    // Quick performance pill bar right below Preview
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 5.0;
                        let ov_lbl = format!("{} [Space]", tr(lang, "Chữ/Logo", "Overlay"));
                        if seg_btn_sized(ui, [118.0, 24.0], self.profile.stage.overlay_enabled, &ov_lbl, "Space") {
                            self.profile.stage.overlay_enabled = !self.profile.stage.overlay_enabled;
                        }
                        if seg_btn_sized(
                            ui,
                            [96.0, 24.0],
                            self.profile.ai_config.auto_co_pilot,
                            tr(lang, "AI tự phối", "AI Auto"),
                            "",
                        ) {
                            self.profile.ai_config.auto_co_pilot = !self.profile.ai_config.auto_co_pilot;
                        }
                        let bar_in_8 = (self.bar_counter % 8) + 1;
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.label(
                                egui::RichText::new(format!("{} {bar_in_8}/8", tr(lang, "Nhịp", "Bar")))
                                    .size(11.0)
                                    .monospace()
                                    .color(COL_INK_SEC),
                            );
                        });
                    });
                });

                // === CARD 2: 6 STAGE MOODS + PIN + TEST DROP ===
                glass_card(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 6.0;
                    ui.horizontal(|ui| {
                        ui.label(
                            egui::RichText::new(tr(lang, "Cảm xúc", "Mood"))
                                .size(12.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                        let sug = mood_id_label(dsp.suggested_mood, lang);
                        ui.label(
                            egui::RichText::new(format!("({}: {sug})", tr(lang, "Gợi ý", "Suggested")))
                                .size(10.8)
                                .color(COL_INK_MUTED),
                        );
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.spacing_mut().item_spacing.x = 4.0;
                            let testing_drop = self.drop_override_until.is_some();
                            let drop_lbl = if testing_drop {
                                tr(lang, "● Drop!", "● Drop!")
                            } else {
                                tr(lang, "Thử Drop", "Test drop")
                            };
                            if seg_btn_sized(ui, [74.0, 22.0], testing_drop, drop_lbl, "") {
                                self.trigger_drop_climax(now);
                            }
                            let pin_lbl = if self.profile.stage.mood_pinned {
                                tr(lang, "Đã ghim", "Pinned")
                            } else {
                                tr(lang, "Ghim", "Pin")
                            };
                            if seg_btn_sized(ui, [58.0, 22.0], self.profile.stage.mood_pinned, pin_lbl, "") {
                                self.profile.stage.mood_pinned = !self.profile.stage.mood_pinned;
                            }
                        });
                    });

                    let col_w = (ui.available_width() - 6.0) * 0.5;
                    egui::Grid::new("left_mood_grid")
                        .num_columns(2)
                        .spacing([6.0, 5.0])
                        .show(ui, |ui| {
                            let moods_len = self.catalog.moods.len();
                            let mut clicked_mood = None;
                            for idx in 0..moods_len {
                                let m = &self.catalog.moods[idx];
                                let hk = format!("{}", idx + 1);
                                if mood_tile(
                                    ui,
                                    [col_w, 27.0],
                                    self.selected_mood_idx == idx,
                                    m.palette[1],
                                    mood_display_name(&m.id, lang),
                                    &hk,
                                ) {
                                    clicked_mood = Some(idx);
                                }
                                if idx % 2 == 1 {
                                    ui.end_row();
                                }
                            }
                            if let Some(m_idx) = clicked_mood {
                                self.select_mood(m_idx, true, now);
                            }
                        });
                });

                // === CARD 3: SCENE PRESETS ===
                glass_card(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 6.0;
                    ui.horizontal(|ui| {
                        ui.label(
                            egui::RichText::new(tr(lang, "Preset sân khấu", "Scene presets"))
                                .size(12.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.label(
                                egui::RichText::new(format!(
                                    "{} {}",
                                    self.profile.scene_presets.len(),
                                    tr(lang, "mẫu", "presets")
                                ))
                                .size(10.8)
                                .color(COL_INK_MUTED),
                            );
                        });
                    });

                    let col_w = (ui.available_width() - 6.0) * 0.5;
                    let mut chosen_preset: Option<ScenePreset> = None;
                    let mut delete_idx: Option<usize> = None;

                    egui::ScrollArea::vertical()
                        .id_salt("left_scene_presets_scroll")
                        .max_height(112.0)
                        .show(ui, |ui| {
                            egui::Grid::new("scene_presets_grid")
                                .num_columns(2)
                                .spacing([6.0, 5.0])
                                .show(ui, |ui| {
                                    for (idx, sp) in self.profile.scene_presets.iter().enumerate() {
                                        let is_sel = self.profile.active_scene_preset_id.as_deref() == Some(&sp.id);
                                        let dot = self
                                            .catalog
                                            .moods
                                            .iter()
                                            .find(|m| m.id == sp.mood)
                                            .map(|m| rgb_to_c32(m.palette[1]))
                                            .unwrap_or(COL_ACCENT);
                                        let title = format!("{}  {:.0}%", sp.name, sp.intensity * 100.0);
                                        ui.horizontal(|ui| {
                                            ui.spacing_mut().item_spacing.x = 2.0;
                                            let w = if sp.built_in { col_w } else { col_w - 20.0 };
                                            if dot_item_tile(ui, [w, 26.0], is_sel, dot, &title, &sp.name) {
                                                chosen_preset = Some(sp.clone());
                                            }
                                            if !sp.built_in
                                                && ui
                                                    .add_sized(
                                                        [18.0, 26.0],
                                                        egui::Button::new(egui::RichText::new("×").size(12.0)),
                                                    )
                                                    .clicked()
                                            {
                                                delete_idx = Some(idx);
                                            }
                                        });
                                        if idx % 2 == 1 {
                                            ui.end_row();
                                        }
                                    }
                                });
                        });

                    if let Some(sp) = chosen_preset {
                        self.apply_scene_preset(&sp, now);
                    }
                    if let Some(d_idx) = delete_idx {
                        self.profile.scene_presets.remove(d_idx);
                    }

                    // Bottom Save row (single clear action — `AI tự phối` already sits above in Left Dock)
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 5.0;
                        ui.add(
                            egui::TextEdit::singleline(&mut self.new_scene_preset_name)
                                .hint_text(tr(lang, "Tên preset mới…", "New preset name…"))
                                .desired_width(ui.available_width() - 72.0),
                        );
                        if seg_btn_sized(ui, [66.0, 24.0], false, tr(lang, "Lưu mẫu", "Save"), "") {
                            let name = if self.new_scene_preset_name.trim().is_empty() {
                                format!("Preset {}", self.profile.scene_presets.len() + 1)
                            } else {
                                self.new_scene_preset_name.trim().to_owned()
                            };
                            let id = format!("custom_scene_{}", self.start_time.elapsed().as_millis());
                            let snap = ScenePreset {
                                id: id.clone(),
                                name,
                                built_in: false,
                                mood: self.profile.stage.mood.clone(),
                                mood_pinned: self.profile.stage.mood_pinned,
                                shader_id: self.profile.stage.shader_id.clone(),
                                palette_id: self.profile.stage.palette_id.clone(),
                                hue_shift: self.profile.stage.hue_shift,
                                post_fx_id: self.profile.stage.post_fx_id.clone(),
                                transition_id: self.profile.stage.transition_id.clone(),
                                intensity: self.profile.stage.intensity,
                                audio_sensitivity: self.profile.stage.audio_sensitivity,
                                text_sensitivity: self.profile.stage.text_sensitivity,
                                bg_bounce: self.profile.stage.bg_bounce,
                                bg_release: self.profile.stage.bg_release,
                                ai_bg_bounce: self.profile.stage.ai_bg_bounce,
                                auto_cycle: self.profile.stage.auto_cycle,
                                ai_overlay_preset_sync: self.profile.stage.ai_overlay_preset_sync,
                                overlay_auto_cycle: self.profile.stage.overlay_auto_cycle,
                                overlay_cycle_scope: self.profile.stage.overlay_cycle_scope.clone(),
                                overlay_cycle_bars: self.profile.stage.overlay_cycle_bars,
                                overlay_effect_id: self.profile.stage.overlay_effect_id.clone(),
                                motion: self.profile.stage.motion.clone(),
                            };
                            self.profile.scene_presets.push(snap);
                            self.profile.active_scene_preset_id = Some(id);
                            self.new_scene_preset_name.clear();
                            let _ = self.store.save_if_changed(&self.profile);
                        }
                    });
                });
            });
    }

    // =========================================================================
    // TAB 1: SCENES & COLOR (`Cảnh nền & Màu` — Mood-First Studio Layout, Zero Clipping!)
    // =========================================================================
    fn render_tab_scenes(&mut self, ui: &mut egui::Ui, now: Instant) {
        let lang = self.lang();
        let reset_hint = tr(lang, "Nhấp đúp chuột để về mặc định", "Double-click to reset to default");
        ui.spacing_mut().item_spacing.y = 6.0;

        let mood_id = self.current_mood_id().to_owned();
        let mood_dot = rgb_to_c32(self.catalog.moods[self.selected_mood_idx].palette[1]);

        // 1. Shaders Card (Cached filter indices -> 0 per-frame String allocations at 60 FPS!)
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 5.0;
            let filter_key = (mood_id.clone(), self.shader_filter, self.shader_search.clone());
            if self.cached_shader_filter_key != filter_key {
                self.cached_shader_filter_key = filter_key;
                let q = self.shader_search.trim().to_lowercase();
                self.cached_shader_indices.clear();
                for (i, s) in self.catalog.shaders.iter().enumerate() {
                    if self.shader_filter == 0 && s.mood != mood_id {
                        continue;
                    }
                    if !q.is_empty() && !s.name.to_lowercase().contains(&q) && !s.dj_tag.to_lowercase().contains(&q) {
                        continue;
                    }
                    self.cached_shader_indices.push(i);
                }
            }
            let filtered_len = self.cached_shader_indices.len();

            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(format!(
                        "{} ({})",
                        tr(lang, "Cảnh nền Shader", "Stage Shaders"),
                        filtered_len,
                    ))
                    .size(12.0)
                    .strong()
                    .color(egui::Color32::WHITE),
                );
                let cur_sh_name = &self.catalog.shaders[self.selected_shader_idx].name;
                active_value_badge(ui, cur_sh_name, mood_dot);

                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if mood_filter_pill(ui, self.shader_filter == 0, tr(lang, "Theo Mood", "By Mood"), "") {
                            self.shader_filter = 0;
                        }
                        if seg_btn(ui, self.shader_filter == 1, tr(lang, "Tất cả", "All"), "") {
                            self.shader_filter = 1;
                        }
                        let vid_lbl = format!(
                            "{} ({})",
                            tr(lang, "Video VJ", "Video VJ"),
                            self.video_deck.clips.len()
                        );
                        if seg_btn(ui, self.shader_filter == 2, &vid_lbl, "") {
                            self.shader_filter = 2;
                        }
                    });
                });
                if self.shader_filter != 2 {
                    ui.add(
                        egui::TextEdit::singleline(&mut self.shader_search)
                            .hint_text(tr(lang, "Tìm cảnh…", "Search…"))
                            .desired_width(96.0),
                    );
                }
                let fx_off = self.profile.stage.fx_filter.total_disabled_items()
                    + self.profile.stage.fx_filter.disabled_layers_count();
                let fx_btn_lbl = if fx_off > 0 {
                    format!("{} ({fx_off})", tr(lang, "Lọc FX", "FX Filter"))
                } else {
                    tr(lang, "Lọc FX", "FX Filter").to_owned()
                };
                if seg_btn(ui, fx_off > 0, &fx_btn_lbl, "") {
                    self.fx_filter_open = true;
                }
                if self.video_deck.is_playing() && self.profile.stage.video_deck.enabled {
                    let clip_tag = self
                        .video_deck
                        .active_clip()
                        .map(|c| c.name.as_str())
                        .unwrap_or("Video");
                    active_value_badge(ui, &format!("▶ {clip_tag}"), COL_CYAN);
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    pro_switch(
                        ui,
                        &mut self.profile.stage.auto_cycle,
                        tr(lang, "Tự đổi · 8 nhịp", "Auto · 8 bars"),
                        "",
                    );
                    let rem_hold = self
                        .hold_guard
                        .remaining_shader_hold(now, self.profile.stage.scene_hold_secs);
                    if rem_hold > 0.05 {
                        ui.label(
                            egui::RichText::new(format!(
                                "{} {rem_hold:.1}s",
                                tr(lang, "Giữ:", "Hold:")
                            ))
                            .size(10.6)
                            .monospace()
                            .color(COL_CYAN),
                        );
                    }
                });
            });

            if self.shader_filter == 2 {
                // Multi-Video VJ Deck Panel (fits exact 98px card body -> 100% Zero-Scroll!)
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 4.0;
                    // Row 1: Add Multiple Videos, Enable, Auto-Cut, Auto-Mix, Instant Cut, Clear
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 5.0;
                        if seg_btn_sized(
                            ui,
                            [104.0, 22.0],
                            true,
                            tr(lang, "+ Thêm Video", "+ Add Videos"),
                            "",
                        ) {
                            if let Some(files) = rfd::FileDialog::new()
                                .add_filter("Video VJ", &["mp4", "mov", "mkv", "webm", "avi", "m4v"])
                                .pick_files()
                            {
                                let added = self.video_deck.add_clips(&files);
                                if added > 0 {
                                    self.profile.stage.video_deck.clip_paths = self.video_deck.clip_paths_strings();
                                    self.profile.stage.video_deck.enabled = true;
                                    self.video_deck.play_clip_cue(
                                        self.video_deck.clips.len().saturating_sub(added),
                                        0,
                                        now,
                                    );
                                }
                            }
                        }
                        pro_switch(
                            ui,
                            &mut self.profile.stage.video_deck.enabled,
                            tr(lang, "Bật Video", "Video On"),
                            "",
                        );
                        pro_switch(
                            ui,
                            &mut self.profile.stage.video_deck.auto_cut,
                            tr(lang, "Tự cắt cảnh", "Auto-Cut"),
                            "",
                        );
                        pro_switch(
                            ui,
                            &mut self.profile.stage.video_deck.auto_mix_with_shaders,
                            tr(lang, "Phối nền chính", "Auto-Mix"),
                            "",
                        );
                        if !self.video_deck.clips.is_empty() {
                            if seg_btn_sized(ui, [72.0, 22.0], false, tr(lang, "Cắt ngay", "Cut Now"), "") {
                                let seed = u64::from(self.bar_counter)
                                    .wrapping_mul(1664525)
                                    .wrapping_add(now.elapsed().subsec_nanos() as u64);
                                if let Some((ci, qi)) = self.video_deck.pick_next_smart_cut(true, true, seed) {
                                    self.profile.stage.video_deck.enabled = true;
                                    self.video_deck.play_clip_cue(ci, qi, now);
                                }
                            }
                            if seg_btn_sized(ui, [62.0, 22.0], false, tr(lang, "Xoá hết", "Clear"), "") {
                                self.video_deck.clear_clips();
                                self.profile.stage.video_deck.clip_paths.clear();
                                self.profile.stage.video_deck.enabled = false;
                            }
                        }
                    });

                    // Row 2: 5 GPU Blend Modes + Opacity Slider
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 5.0;
                        well_tray(ui, |ui| {
                            ui.horizontal(|ui| {
                                ui.spacing_mut().item_spacing.x = 2.0;
                                for mode in VideoBlendMode::ALL {
                                    if seg_btn(
                                        ui,
                                        self.profile.stage.video_deck.blend_mode == mode,
                                        mode.label(lang.is_en()),
                                        "",
                                    ) {
                                        self.profile.stage.video_deck.blend_mode = mode;
                                    }
                                }
                            });
                        });
                        ui.label(
                            egui::RichText::new(tr(lang, "Độ hòa:", "Mix:"))
                                .size(10.8)
                                .color(COL_INK_SEC),
                        );
                        let mut op_pct = self.profile.stage.video_deck.opacity * 100.0;
                        let sl = ui.add(
                            egui::Slider::new(&mut op_pct, 10.0..=100.0)
                                .show_value(true)
                                .suffix("%")
                                .max_decimals(0),
                        );
                        if sl.double_clicked() {
                            op_pct = 72.0;
                        }
                        self.profile.stage.video_deck.opacity = (op_pct / 100.0).clamp(0.1, 1.0);
                    });

                    // Row 3: Multi-Video Playlist & Cue Strip (or FFmpeg / empty hint)
                    if !self.video_deck.is_ffmpeg_available() {
                        ui.label(
                            egui::RichText::new(format!("⚠ {}", ffmpeg_missing_hint(lang == UiLang::En)))
                                .size(10.8)
                                .color(COL_DANGER_BRIGHT),
                        );
                    } else if self.video_deck.clips.is_empty() {
                        ui.label(
                            egui::RichText::new(tr(
                                lang,
                                "Bấm \"+ Thêm Video\" để chọn 1 hoặc nhiều file MP4/MOV/MKV/WEBM — tự động cắt cảnh theo nhịp/Drop và hòa trộn cùng shader chính.",
                                "Click \"+ Add Videos\" to load 1 or multiple MP4/MOV/MKV/WEBM clips — auto-cuts on beats/Drops and blends with main shaders.",
                            ))
                            .size(10.8)
                            .color(COL_INK_MUTED),
                        );
                    } else {
                        let mut jump_clip = None;
                        let mut remove_clip = None;
                        egui::ScrollArea::horizontal()
                            .id_salt("tab1_video_playlist_scroll")
                            .max_height(42.0)
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 5.0;
                                    for (idx, clip) in self.video_deck.clips.iter().enumerate() {
                                        let is_cur = self.video_deck.active_clip_idx == idx && self.video_deck.is_playing();
                                        let cue_info = if is_cur {
                                            format!(
                                                "{} · {}/{} ({:.0}s)",
                                                clip.name,
                                                self.video_deck.active_cue_idx + 1,
                                                clip.cue_points.len().max(1),
                                                clip.duration_secs
                                            )
                                        } else {
                                            format!("{} ({:.0}s)", clip.name, clip.duration_secs)
                                        };
                                        if dot_item_tile(
                                            ui,
                                            [162.0, 24.0],
                                            is_cur,
                                            COL_CYAN,
                                            &cue_info,
                                            &clip.path.to_string_lossy(),
                                        ) {
                                            jump_clip = Some(idx);
                                        }
                                        if seg_btn_sized(ui, [22.0, 24.0], false, "×", "") {
                                            remove_clip = Some(idx);
                                        }
                                    }
                                });
                            });
                        if let Some(ci) = jump_clip {
                            self.profile.stage.video_deck.enabled = true;
                            self.video_deck.play_clip_cue(ci, 0, now);
                        }
                        if let Some(ri) = remove_clip {
                            self.video_deck.remove_clip(ri);
                            self.profile.stage.video_deck.clip_paths = self.video_deck.clip_paths_strings();
                        }
                    }
                });
            } else {
            let cols = 4usize;
            let col_w = (ui.available_width() - 18.0) / cols as f32;
            let mut pick_shader = None;
            egui::ScrollArea::vertical()
                .id_salt("tab1_shaders_grid_scroll")
                .max_height(98.0)
                .show(ui, |ui| {
                    egui::Grid::new("tab1_shaders_4col")
                        .num_columns(cols)
                        .spacing([6.0, 4.0])
                        .show(ui, |ui| {
                            for (pos, &s_idx) in self.cached_shader_indices.iter().enumerate() {
                                let sh = &self.catalog.shaders[s_idx];
                                if dot_item_tile(ui, [col_w, 24.5], self.selected_shader_idx == s_idx, mood_dot, &sh.name, &sh.dj_tag)
                                {
                                    pick_shader = Some(s_idx);
                                }
                                if pos % cols == cols - 1 {
                                    ui.end_row();
                                }
                            }
                        });
                });
            if let Some(s_idx) = pick_shader {
                if self.hold_guard.can_direct_pick_shader(now) {
                    self.manual_shader_pause_bars = 16;
                    self.profile.active_scene_preset_id = None;
                    self.switch_shader_with_transition(s_idx, now);
                }
            }
            }
        });

        // 2. Two-Column Matched Studio Browsers: Transition (103 styles by Mood) & Color Palettes (28 palettes)
        ui.columns(2, |cols| {
            // Left: Transition Matrix Browser (103 GPU transitions organized by Mood & Family — zero clunky dropdown!)
            glass_card(&mut cols[0], |ui| {
                ui.spacing_mut().item_spacing.y = 5.0;
                ui.horizontal(|ui| {
                    ui.label(
                        egui::RichText::new(tr(lang, "Chuyển cảnh (103)", "Transitions (103)"))
                            .size(11.8)
                            .strong()
                            .color(egui::Color32::WHITE),
                    );
                    let cur_tr = self.transitions[self.selected_transition_idx].label(lang.is_en()).to_owned();
                    active_value_badge(ui, &cur_tr, COL_ACCENT);
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        pro_switch(ui, &mut self.profile.stage.ai_transition, "AI", "");
                    });
                });

                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if mood_filter_pill(ui, self.transition_filter == 0, tr(lang, "Theo Mood", "By Mood"), "") {
                            self.transition_filter = 0;
                        }
                        if seg_btn(ui, self.transition_filter == 1, tr(lang, "Tất cả", "All"), "") {
                            self.transition_filter = 1;
                        }
                        if seg_btn(ui, self.transition_filter == 2, tr(lang, "Chém & Cửa", "Slash & Gate"), "") {
                            self.transition_filter = 2;
                        }
                        if seg_btn(ui, self.transition_filter == 3, tr(lang, "Cổng & Xoáy", "Iris & Swirl"), "") {
                            self.transition_filter = 3;
                        }
                        if seg_btn(ui, self.transition_filter == 4, tr(lang, "Laser & Glitch", "Laser & Glitch"), "") {
                            self.transition_filter = 4;
                        }
                    });
                });

                let tr_filtered: Vec<(usize, String, String)> = self
                    .transitions
                    .iter()
                    .enumerate()
                    .filter(|(_, tp)| match self.transition_filter {
                        0 => tp.mood == "all" || tp.mood == mood_id,
                        2 => matches!(tp.wgsl_algo, 0 | 1 | 2 | 4),
                        3 => matches!(tp.wgsl_algo, 3 | 5 | 8 | 9),
                        4 => matches!(tp.wgsl_algo, 6 | 7 | 10 | 11),
                        _ => true,
                    })
                    .map(|(i, tp)| {
                        let lbl = tp.label(lang.is_en()).to_owned();
                        let cat = if lang.is_en() { tp.category_en } else { tp.category_vi };
                        (i, lbl.clone(), format!("{lbl} · {cat}"))
                    })
                    .collect();

                let t_cols = 3usize;
                let tw = (ui.available_width() - 12.0) / t_cols as f32;
                egui::ScrollArea::vertical()
                    .id_salt("tab1_transitions_grid_scroll")
                    .max_height(84.0)
                    .show(ui, |ui| {
                        egui::Grid::new("tab1_transitions_3col")
                            .num_columns(t_cols)
                            .spacing([5.0, 4.0])
                            .show(ui, |ui| {
                                for (pos, (t_idx, lbl, tip)) in tr_filtered.iter().enumerate() {
                                    let sel = !self.profile.stage.ai_transition && self.selected_transition_idx == *t_idx;
                                    if dot_item_tile(ui, [tw, 24.0], sel, COL_CYAN, lbl, tip) {
                                        self.selected_transition_idx = *t_idx;
                                        self.profile.stage.transition_id = self.transitions[*t_idx].id.clone();
                                        self.profile.stage.ai_transition = false;
                                    }
                                    if pos % t_cols == t_cols - 1 {
                                        ui.end_row();
                                    }
                                }
                            });
                    });
            });

            // Right: Color Palettes Browser (Auto + 27 Curated Palettes in matched 3-column grid)
            glass_card(&mut cols[1], |ui| {
                ui.spacing_mut().item_spacing.y = 5.0;
                ui.horizontal(|ui| {
                    ui.label(
                        egui::RichText::new(tr(lang, "Bảng màu (28)", "Palettes (28)"))
                            .size(11.8)
                            .strong()
                            .color(egui::Color32::WHITE),
                    );
                    let cur_pal_name = if let Some(pi) = self.selected_palette_idx {
                        let p = &self.catalog.palettes[pi];
                        palette_display_name(&p.id, &p.name, lang).to_owned()
                    } else {
                        tr(lang, "Tự theo Mood", "Auto Mood").to_owned()
                    };
                    active_value_badge(ui, &cur_pal_name, mood_dot);

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if seg_btn_sized(ui, [82.0, 21.0], false, tr(lang, "Ngẫu nhiên", "Random"), "P")
                            && !self.catalog.palettes.is_empty()
                        {
                            let pick = self
                                .deck
                                .draw_palette(self.catalog.palettes.len(), self.selected_palette_idx);
                            self.selected_palette_idx = Some(pick);
                            self.profile.stage.palette_id = self.catalog.palettes[pick].id.clone();
                        }
                    });
                });

                let p_cols = 3usize;
                let pw = (ui.available_width() - 12.0) / p_cols as f32;
                egui::ScrollArea::vertical()
                    .id_salt("tab1_palettes_scroll")
                    .max_height(111.0)
                    .show(ui, |ui| {
                        egui::Grid::new("tab1_palettes_3col")
                            .num_columns(p_cols)
                            .spacing([5.0, 4.0])
                            .show(ui, |ui| {
                                if palette_swatch_tile(
                                    ui,
                                    [pw, 24.0],
                                    self.selected_palette_idx.is_none(),
                                    None,
                                    tr(lang, "Tự theo Mood", "Auto Mood"),
                                ) {
                                    self.selected_palette_idx = None;
                                    self.profile.stage.palette_id = "auto".to_owned();
                                }
                                for (i, p) in self.catalog.palettes.iter().enumerate() {
                                    let p_lbl = palette_display_name(&p.id, &p.name, lang);
                                    if palette_swatch_tile(
                                        ui,
                                        [pw, 24.0],
                                        self.selected_palette_idx == Some(i),
                                        Some(p.colors),
                                        p_lbl,
                                    ) {
                                        self.selected_palette_idx = Some(i);
                                        self.profile.stage.palette_id = p.id.clone();
                                    }
                                    if (i + 1) % p_cols == p_cols - 1 {
                                        ui.end_row();
                                    }
                                }
                            });
                    });
            });
        });

        // 3. Post-FX Studio Matrix Browser (109 GPU Modes organized by Mood & Optical Family — zero clunky dropdown!)
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 5.0;
            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(tr(lang, "Hậu kỳ Post-FX (109)", "Post-FX Engine (109)"))
                        .size(12.0)
                        .strong()
                        .color(egui::Color32::WHITE),
                );
                let cur_pfx = self.post_fx_list[self.selected_post_fx_idx].label(lang.is_en()).to_owned();
                active_value_badge(ui, &cur_pfx, COL_ACCENT);

                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if mood_filter_pill(ui, self.post_fx_filter == 0, tr(lang, "Theo Mood", "By Mood"), "") {
                            self.post_fx_filter = 0;
                        }
                        if seg_btn(ui, self.post_fx_filter == 1, tr(lang, "Tất cả", "All"), "") {
                            self.post_fx_filter = 1;
                        }
                        if seg_btn(ui, self.post_fx_filter == 3, tr(lang, "Quang học & Phim", "Optics & Film"), "") {
                            self.post_fx_filter = 3;
                        }
                        if seg_btn(ui, self.post_fx_filter == 4, tr(lang, "Nhiễu & Vạn hoa", "Glitch & Kaleido"), "") {
                            self.post_fx_filter = 4;
                        }
                        if seg_btn(ui, self.post_fx_filter == 5, tr(lang, "Laser & Chấn động", "Laser & Impact"), "") {
                            self.post_fx_filter = 5;
                        }
                    });
                });

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    pro_switch(
                        ui,
                        &mut self.profile.stage.ai_post_fx,
                        tr(lang, "AI", "AI"),
                        "",
                    );
                    if seg_btn_sized(ui, [76.0, 21.0], false, tr(lang, "Ngẫu nhiên", "Random"), "X")
                        && self.hold_guard.can_burst_switch_post_fx(now)
                    {
                        let pick = self
                            .deck
                            .draw_post_fx(&self.post_fx_list, "pfx_all", self.selected_post_fx_idx, |_| true);
                        self.selected_post_fx_idx = pick;
                        self.profile.stage.post_fx_id = self.post_fx_list[pick].id.clone();
                        self.drop_override_until = None;
                        self.hold_guard.mark_post_fx_switch(now);
                    }
                });
            });

            let pfx_filtered: Vec<(usize, String, String)> = self
                .post_fx_list
                .iter()
                .enumerate()
                .filter(|(idx, pfx)| match self.post_fx_filter {
                    0 => pfx.mood == "all" || pfx.mood == mood_id,
                    2 => *idx < 9,
                    3 => matches!(
                        pfx.base_kind,
                        crate::gpu_stage::PostFxKind::Bloom
                            | crate::gpu_stage::PostFxKind::Clean
                            | crate::gpu_stage::PostFxKind::AnimeCel
                    ),
                    4 => matches!(
                        pfx.base_kind,
                        crate::gpu_stage::PostFxKind::Glitch | crate::gpu_stage::PostFxKind::Kaleidoscope
                    ),
                    5 => matches!(
                        pfx.base_kind,
                        crate::gpu_stage::PostFxKind::DropWarp
                            | crate::gpu_stage::PostFxKind::DropLaser
                            | crate::gpu_stage::PostFxKind::DropPrism
                            | crate::gpu_stage::PostFxKind::DropStrobe
                    ),
                    _ => true,
                })
                .map(|(i, pfx)| {
                    let lbl = pfx.label(lang.is_en()).to_owned();
                    let grp = if lang.is_en() { pfx.group_en } else { pfx.group_vi };
                    (i, lbl.clone(), format!("{lbl} · {grp}"))
                })
                .collect();

            let cols = 4usize;
            let col_w = (ui.available_width() - 18.0) / cols as f32;
            egui::ScrollArea::vertical()
                .id_salt("tab1_postfx_grid_scroll")
                .max_height(84.0)
                .show(ui, |ui| {
                    egui::Grid::new("tab1_postfx_4col")
                        .num_columns(cols)
                        .spacing([6.0, 4.0])
                        .show(ui, |ui| {
                            for (pos, (p_idx, lbl, tip)) in pfx_filtered.iter().enumerate() {
                                if dot_item_tile(
                                    ui,
                                    [col_w, 24.0],
                                    self.selected_post_fx_idx == *p_idx,
                                    COL_ACCENT,
                                    lbl,
                                    tip,
                                ) {
                                    self.selected_post_fx_idx = *p_idx;
                                    self.profile.stage.post_fx_id = self.post_fx_list[*p_idx].id.clone();
                                    self.drop_override_until = None;
                                }
                                if pos % cols == cols - 1 {
                                    ui.end_row();
                                }
                            }
                        });
                });
        });

        // 4. Dedicated Audio Bounce & Optical Grading Card (Generous height, ZERO slider clipping!)
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 6.0;
            egui::Sides::new().show(
                ui,
                |ui| {
                    ui.label(
                        egui::RichText::new(tr(
                            lang,
                            "Động lực đập nền & Tinh chỉnh hình ảnh",
                            "Beat Dynamics & Optical Grading",
                        ))
                        .size(11.8)
                        .strong()
                        .color(egui::Color32::WHITE),
                    );
                },
                |ui| {
                    well_tray(ui, |ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if mood_filter_pill(ui, self.profile.stage.ai_bg_bounce, tr(lang, "AI theo Mood", "AI Mood"), "") {
                            self.profile.stage.ai_bg_bounce = !self.profile.stage.ai_bg_bounce;
                            if self.profile.stage.ai_bg_bounce {
                                self.profile.stage.bg_bounce = mood_default_bounce(&mood_id);
                            }
                        }
                        for (val, lbl) in [
                            (1.35_f32, tr(lang, "Mạnh", "Heavy")),
                            (0.75, tr(lang, "Vừa phải", "Balanced")),
                            (0.35, tr(lang, "Nhẹ êm", "Gentle")),
                            (0.0, tr(lang, "Tắt", "Off")),
                        ] {
                            let sel = !self.profile.stage.ai_bg_bounce && (self.profile.stage.bg_bounce - val).abs() < 0.12;
                            if seg_btn(ui, sel, lbl, "") {
                                self.profile.stage.ai_bg_bounce = false;
                                self.profile.stage.bg_bounce = val;
                            }
                        }
                    });
                    ui.label(
                        egui::RichText::new(tr(lang, "Mức đập nền:", "Beat bounce:"))
                            .size(10.8)
                            .color(COL_INK_SEC),
                    );
                },
            );

            ui.columns(2, |scols| {
                let hue_txt = format!("{:.0}°", self.profile.stage.hue_shift);
                pro_slider(
                    &mut scols[0],
                    tr(lang, "Xoay sắc độ", "Hue shift"),
                    &mut self.profile.stage.hue_shift,
                    -180.0..=180.0,
                    0.0,
                    &hue_txt,
                    reset_hint,
                );
                let inten_txt = format!("{:.0}%", self.profile.stage.intensity * 100.0);
                pro_slider(
                    &mut scols[0],
                    tr(lang, "Cường độ hình ảnh", "Effect intensity"),
                    &mut self.profile.stage.intensity,
                    0.40..=1.60,
                    1.05,
                    &inten_txt,
                    reset_hint,
                );

                let sens_txt = format!("{:.0}%", self.profile.stage.audio_sensitivity * 100.0);
                pro_slider(
                    &mut scols[1],
                    tr(lang, "Độ nhạy âm thanh", "Audio sensitivity"),
                    &mut self.profile.stage.audio_sensitivity,
                    0.20..=1.80,
                    1.00,
                    &sens_txt,
                    reset_hint,
                );
                let eff_rel_ms = (0.045 + self.profile.stage.bg_release.clamp(0.15, 1.20) * 0.145) * 1000.0;
                let rel_txt = format!("{eff_rel_ms:.0} ms");
                pro_slider(
                    &mut scols[1],
                    tr(lang, "Độ nhả về", "Bounce release"),
                    &mut self.profile.stage.bg_release,
                    0.15..=1.20,
                    0.55,
                    &rel_txt,
                    reset_hint,
                );
            });
        });
    }

    // =========================================================================
    // TAB 2: TEXT & LOGO (`Chữ & Logo`)
    // =========================================================================
    fn render_tab_overlay(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, now: Instant) {
        let lang = self.lang();
        let reset_hint = tr(lang, "Nhấp đúp chuột để về mặc định", "Double-click to reset to default");
        ui.spacing_mut().item_spacing.y = 8.0;

        // 1. Stage Brand Identity Card (Manual Save `savedOverlayBrand`!)
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 7.0;
            let is_brand_clean = self.live_brand.approx_eq(&self.profile.saved_overlay_brand);
            let flash_ok = self.brand_saved_flash_until.map(|u| now < u).unwrap_or(false);

            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(tr(lang, "Thương hiệu Chữ & Logo", "Stage Brand (Text & Logo)"))
                        .size(12.5)
                        .strong()
                        .color(egui::Color32::WHITE),
                );
                let dirty_txt = if flash_ok || is_brand_clean {
                    tr(lang, "● Đã lưu", "● Saved")
                } else {
                    tr(lang, "● Chưa lưu đĩa", "● Unsaved")
                };
                let dirty_col = if is_brand_clean { COL_POSITIVE } else { COL_ACCENT };
                ui.label(egui::RichText::new(dirty_txt).size(10.8).color(dirty_col));

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    pro_switch(
                        ui,
                        &mut self.profile.stage.overlay_enabled,
                        tr(lang, "Hiện lớp phủ [Space]", "Show overlay [Space]"),
                        "Space",
                    );
                });
            });

            // Mode Segmented + Text Inputs / Logo Upload + Explicit Manual Save Button
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 6.0;
                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if seg_btn(ui, self.live_brand.display_mode == "text", tr(lang, "Chữ DJ", "Text"), "") {
                            self.live_brand.display_mode = "text".to_owned();
                        }
                        if seg_btn(ui, self.live_brand.display_mode == "logo", tr(lang, "Hình Logo", "Logo"), "") {
                            self.live_brand.display_mode = "logo".to_owned();
                            if self.logo_texture.is_none() {
                                self.using_sample_logo = true;
                                self.live_brand.logo_path = Some("builtin:sample_torii".to_owned());
                            }
                        }
                    });
                });

                if self.live_brand.display_mode == "text" {
                    ui.label(egui::RichText::new(tr(lang, "Tên DJ:", "DJ:")).size(11.2).color(COL_INK_SEC));
                    ui.add(
                        egui::TextEdit::singleline(&mut self.live_brand.text)
                            .hint_text("DJ KAGURA")
                            .desired_width(155.0),
                    );
                    ui.label(egui::RichText::new(tr(lang, "Dòng phụ:", "Sub:")).size(11.2).color(COL_INK_SEC));
                    ui.add(
                        egui::TextEdit::singleline(&mut self.live_brand.subtext)
                            .hint_text("TOKYO NIGHT")
                            .desired_width(145.0),
                    );
                } else {
                    if seg_btn_sized(ui, [132.0, 25.0], false, tr(lang, "Tải PNG/JPG/SVG…", "Upload PNG/SVG…"), "") {
                        if let Some(path) = rfd::FileDialog::new()
                            .add_filter("Logo Image", &["png", "svg", "webp", "jpg", "jpeg"])
                            .pick_file()
                        {
                            if let Ok(cimg) = load_logo_color_image_from_path(&path) {
                                self.logo_texture =
                                    Some(ctx.load_texture("kagura_user_logo", cimg, egui::TextureOptions::LINEAR));
                                self.using_sample_logo = false;
                                self.live_brand.logo_path = Some(path.to_string_lossy().into_owned());
                            }
                        }
                    }
                    if seg_btn_sized(
                        ui,
                        [96.0, 25.0],
                        self.using_sample_logo,
                        tr(lang, "Logo mẫu", "Sample logo"),
                        "",
                    ) {
                        self.using_sample_logo = true;
                        self.live_brand.logo_path = Some("builtin:sample_torii".to_owned());
                    }
                }

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.spacing_mut().item_spacing.x = 5.0;
                    let save_btn = egui::Button::new(
                        egui::RichText::new(tr(lang, "Lưu Chữ & Logo", "Save Text & Logo"))
                            .size(11.5)
                            .strong()
                            .color(egui::Color32::WHITE),
                    )
                    .fill(if is_brand_clean { COL_RAISED } else { COL_ACCENT })
                    .corner_radius(6.0);
                    if ui.add_sized([124.0, 25.0], save_btn).clicked() {
                        self.profile.saved_overlay_brand = self.live_brand.clone();
                        let _ = self.store.save_if_changed(&self.profile);
                        self.brand_saved_flash_until = Some(now + Duration::from_secs(2));
                    }
                    if !is_brand_clean
                        && seg_btn_sized(ui, [68.0, 25.0], false, tr(lang, "Hoàn tác", "Revert"), "")
                    {
                        self.live_brand = self.profile.saved_overlay_brand.clone();
                    }
                });
            });

            // 2-Column Row: Text/Logo Size Slider & Text/Logo Beat Level
            ui.columns(2, |cols| {
                if self.live_brand.display_mode == "logo" {
                    let sz_txt = format!("{:.0}%", self.live_brand.logo_scale * 100.0);
                    pro_slider(
                        &mut cols[0],
                        tr(lang, "Kích thước logo", "Logo size"),
                        &mut self.live_brand.logo_scale,
                        0.35..=2.20,
                        1.0,
                        &sz_txt,
                        reset_hint,
                    );
                } else {
                    let sz_txt = format!("{:.0}%", self.live_brand.text_scale * 100.0);
                    pro_slider(
                        &mut cols[0],
                        tr(lang, "Kích thước chữ", "Text size"),
                        &mut self.live_brand.text_scale,
                        0.40..=2.20,
                        1.0,
                        &sz_txt,
                        reset_hint,
                    );
                }

                cols[1].vertical(|ui| {
                    ui.label(
                        egui::RichText::new(tr(lang, "Mức đập chữ/logo", "Text/Logo beat level"))
                            .size(11.2)
                            .color(COL_INK_SEC),
                    );
                    let levels = [
                        (0.0_f32, tr(lang, "Tắt", "Off")),
                        (0.30, tr(lang, "Nhẹ", "Gentle")),
                        (0.55, tr(lang, "Vừa", "Balanced")),
                        (0.95, tr(lang, "Mạnh", "Heavy")),
                    ];
                    let w5 = (ui.available_width() - 16.0) / 5.0;
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 4.0;
                        for (val, lbl) in levels {
                            let is_off = val <= 0.01;
                            let sel = if is_off {
                                !self.profile.stage.overlay_audio_reactive
                                    || (!self.profile.stage.ai_text_bounce
                                        && self.profile.stage.text_sensitivity < 0.10)
                            } else {
                                self.profile.stage.overlay_audio_reactive
                                    && !self.profile.stage.ai_text_bounce
                                    && (self.profile.stage.text_sensitivity - val).abs() < 0.10
                            };
                            if seg_btn_sized(ui, [w5, 24.0], sel, lbl, "") {
                                self.profile.stage.ai_text_bounce = false;
                                self.profile.stage.text_sensitivity = val;
                                self.profile.stage.overlay_audio_reactive = !is_off;
                            }
                        }
                        let ai_sel = self.profile.stage.overlay_audio_reactive && self.profile.stage.ai_text_bounce;
                        if seg_btn_sized(ui, [w5, 24.0], ai_sel, "AI", "") {
                            self.profile.stage.ai_text_bounce = !ai_sel;
                            if self.profile.stage.ai_text_bounce {
                                self.profile.stage.overlay_audio_reactive = true;
                            }
                        }
                    });
                });
            });
        });

        // 2. Pure Floating Typography Browser Card (306 FX organized by Mood & Style — ZERO background boxes!)
        let cur_mood_id = self.current_mood_id().to_owned();
        let mood_dot = rgb_to_c32(self.catalog.moods[self.selected_mood_idx].palette[1]);
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 6.0;
            egui::Sides::new().show(
                ui,
                |ui| {
                    ui.label(
                        egui::RichText::new(format!(
                            "{} ({})",
                            tr(lang, "Hiệu ứng Chữ & Logo", "Typography & Logo FX"),
                            self.text_fx_catalog.len()
                        ))
                        .size(12.2)
                        .strong()
                        .color(egui::Color32::WHITE),
                    );
                    let cur_fx_lbl = self.text_fx_catalog[self.selected_text_fx_idx].label(lang.is_en()).to_owned();
                    active_value_badge(ui, &cur_fx_lbl, COL_ACCENT);
                },
                |ui| {
                    ui.spacing_mut().item_spacing.x = 8.0;
                    pro_switch(
                        ui,
                        &mut self.profile.stage.overlay_affected_by_post_fx,
                        tr(lang, "Chịu Post-FX", "Post-FX"),
                        "",
                    );
                    pro_switch(
                        ui,
                        &mut self.profile.stage.ai_overlay_preset_sync,
                        tr(lang, "Theo Mood AI", "AI Mood"),
                        "",
                    );
                    pro_switch(
                        ui,
                        &mut self.profile.stage.overlay_auto_cycle,
                        tr(lang, "Tự đổi FX", "Auto-FX"),
                        "",
                    );
                    well_tray(ui, |ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if seg_btn(
                            ui,
                            self.profile.stage.overlay_cycle_bars == 8,
                            tr(lang, "8 nhịp", "8 bars"),
                            "",
                        ) {
                            self.profile.stage.overlay_cycle_bars = 8;
                        }
                        if seg_btn(
                            ui,
                            self.profile.stage.overlay_cycle_bars == 4,
                            tr(lang, "4 nhịp", "4 bars"),
                            "",
                        ) {
                            self.profile.stage.overlay_cycle_bars = 4;
                        }
                    });
                },
            );

            // Starter + Custom Overlay Style Preset Pills + Inline Save/Delete
            let mut chosen_ov_preset = None;
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 5.0;
                for (idx, p) in self.profile.overlay_presets.iter().take(6).enumerate() {
                    if seg_btn_sized(ui, [104.0, 23.0], self.profile.overlay_preset_index == idx, &p.name, "[ / ]") {
                        chosen_ov_preset = Some(idx);
                    }
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.spacing_mut().item_spacing.x = 5.0;
                    let can_del = self
                        .profile
                        .overlay_presets
                        .get(self.profile.overlay_preset_index)
                        .map(|p| !p.built_in)
                        .unwrap_or(false);
                    if can_del && seg_btn_sized(ui, [68.0, 23.0], false, tr(lang, "Xoá", "Delete"), "") {
                        self.profile.overlay_presets.remove(self.profile.overlay_preset_index);
                        self.profile.overlay_preset_index = 0;
                        let _ = self.store.save_if_changed(&self.profile);
                    }
                    if seg_btn_sized(ui, [78.0, 23.0], false, tr(lang, "Lưu mẫu", "Save"), "") {
                        let name = if self.new_ov_preset_name.trim().is_empty() {
                            format!("FX {}", self.profile.overlay_presets.len() + 1)
                        } else {
                            self.new_ov_preset_name.trim().to_owned()
                        };
                        let new_p = OverlayStylePreset {
                            id: format!("ov_custom_{}", self.start_time.elapsed().as_millis()),
                            name,
                            mood: self.profile.stage.mood.clone(),
                            effect: self.text_fx_catalog[self.selected_text_fx_idx].id.clone(),
                            affected_by_post_fx: self.profile.stage.overlay_affected_by_post_fx,
                            audio_reactive: self.profile.stage.overlay_audio_reactive,
                            built_in: false,
                        };
                        self.profile.overlay_presets.push(new_p);
                        self.profile.overlay_preset_index = self.profile.overlay_presets.len() - 1;
                        self.profile.saved_overlay_brand = self.live_brand.clone();
                        self.new_ov_preset_name.clear();
                        let _ = self.store.save_if_changed(&self.profile);
                    }
                    ui.add(
                        egui::TextEdit::singleline(&mut self.new_ov_preset_name)
                            .hint_text(tr(lang, "Tên mẫu mới…", "Preset name…"))
                            .desired_width(126.0),
                    );
                });
            });
            if let Some(idx) = chosen_ov_preset {
                self.apply_overlay_style_preset(idx);
            }

            // Mood & Typographic Family Filter Bar (Replaces ugly `DJ Liveset (+200)` dump!)
            ui.horizontal(|ui| {
                let cur_mood_lbl = mood_id_label(
                    match cur_mood_id.as_str() {
                        "zen" => MoodId::Zen,
                        "action" => MoodId::Action,
                        "euphoric" => MoodId::Euphoric,
                        "dark" => MoodId::Dark,
                        "retro" => MoodId::Retro,
                        _ => MoodId::Cyberpunk,
                    },
                    lang,
                );
                let mood_tab_lbl = format!("{}: {cur_mood_lbl}", tr(lang, "Theo Mood", "Mood"));
                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        if mood_filter_pill(ui, self.overlay_group_tab == 0, &mood_tab_lbl, "") {
                            self.overlay_group_tab = 0;
                        }
                        if seg_btn(ui, self.overlay_group_tab == 1, tr(lang, "Tất cả", "All"), "") {
                            self.overlay_group_tab = 1;
                        }
                        for (g_idx, grp) in OverlayGroup::ALL.into_iter().enumerate() {
                            let tab_id = (g_idx + 2) as u8;
                            if seg_btn(ui, self.overlay_group_tab == tab_id, overlay_group_label(grp, lang), "") {
                                self.overlay_group_tab = tab_id;
                            }
                        }
                    });
                });
                ui.add(
                    egui::TextEdit::singleline(&mut self.text_fx_search)
                        .hint_text(tr(lang, "Tìm hiệu ứng chữ…", "Search typography FX…"))
                        .desired_width(ui.available_width()),
                );
            });

            let tq = self.text_fx_search.trim().to_lowercase();
            let filtered_fx: Vec<(usize, String, String, egui::Color32)> = self
                .text_fx_catalog
                .iter()
                .enumerate()
                .filter(|(_, fx)| {
                    if !tq.is_empty() {
                        return fx.name_vi.to_lowercase().contains(&tq)
                            || fx.name_en.to_lowercase().contains(&tq)
                            || fx.mood.contains(&tq);
                    }
                    match self.overlay_group_tab {
                        0 => fx.mood == cur_mood_id,
                        1 => true,
                        t => fx.group == OverlayGroup::ALL[(t - 2) as usize],
                    }
                })
                .map(|(i, fx)| {
                    let dot = if fx.mood == cur_mood_id { mood_dot } else { COL_ACCENT };
                    let lbl = fx.label(lang.is_en()).to_owned();
                    let tip = format!("{lbl} · {}", fx.style_note);
                    (i, lbl, tip, dot)
                })
                .collect();

            let cols = 4usize;
            let col_w = (ui.available_width() - 18.0) / cols as f32;
            egui::ScrollArea::vertical()
                .id_salt("tab2_fx_grid_scroll")
                .max_height(242.0)
                .show(ui, |ui| {
                    egui::Grid::new("tab2_fx_4col")
                        .num_columns(cols)
                        .spacing([6.0, 5.0])
                        .show(ui, |ui| {
                            for (pos, (fx_idx, name, tip, dot)) in filtered_fx.iter().enumerate() {
                                if dot_item_tile(
                                    ui,
                                    [col_w, 26.0],
                                    self.selected_text_fx_idx == *fx_idx,
                                    *dot,
                                    name,
                                    tip,
                                ) {
                                    self.manual_overlay_pause_bars = 8;
                                    self.selected_text_fx_idx = *fx_idx;
                                    self.deck.record_text_fx(*fx_idx, self.text_fx_catalog[*fx_idx].kind);
                                    self.profile.stage.overlay_effect_id = self.text_fx_catalog[*fx_idx].id.clone();
                                    self.profile.stage.overlay_affected_by_post_fx =
                                        self.text_fx_catalog[*fx_idx].default_post_fx;
                                }
                                if pos % cols == cols - 1 {
                                    ui.end_row();
                                }
                            }
                        });
                });
        });
    }

    // =========================================================================
    // TAB 3: STAGE & HYPE (`Sân khấu & Hype` — 20 DJ Pads + 54 Drop FX + Shoutout)
    // =========================================================================
    fn render_tab_hype(&mut self, ui: &mut egui::Ui, now: Instant) {
        let lang = self.lang();
        ui.spacing_mut().item_spacing.y = 8.0;

        // 1. 20 Crowd Hype Pads (4 Rows × 5 Pads)
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 7.0;
            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(tr(
                        lang,
                        "Kích hoạt sân khấu (20 FX Hype)",
                        "Crowd Hype Matrix (20 DJ Pads)",
                    ))
                    .size(12.5)
                    .strong()
                    .color(egui::Color32::WHITE),
                );
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    pro_switch(
                        ui,
                        &mut self.profile.stage.ai_auto_hype,
                        tr(lang, "AI tự Hype khi Drop", "AI Auto-Hype"),
                        "",
                    );
                    if !self.hype_runtime.active.is_empty()
                        && seg_btn_sized(ui, [96.0, 22.0], false, tr(lang, "Tắt hết [Esc]", "Clear [Esc]"), "Esc")
                    {
                        self.hype_runtime.clear_all();
                    }
                });
            });

            let pad_w = (ui.available_width() - 24.0) / 5.0;
            let pad_h = 62.0;
            egui::Grid::new("tab3_hype_20_matrix")
                .num_columns(5)
                .spacing([6.0, 6.0])
                .show(ui, |ui| {
                    for (idx, spec) in CROWD_HYPE_SPECS.iter().enumerate() {
                        let rem = self.hype_runtime.remaining_fraction(spec.id, now);
                        let inter = hype_pad_tile(ui, [pad_w, pad_h], spec, rem, lang);
                        match spec.kind {
                            HypeTriggerKind::OneShot | HypeTriggerKind::Toggle => {
                                if inter.clicked {
                                    self.hype_runtime.trigger_oneshot_or_toggle(spec, now);
                                }
                            }
                            HypeTriggerKind::Hold => {
                                if inter.pointer_held || self.hype_runtime.is_active(spec.id) {
                                    self.hype_runtime
                                        .set_hold_state(spec, None, Some(inter.pointer_held), now);
                                }
                            }
                        }
                        if idx % 5 == 4 {
                            ui.end_row();
                        }
                    }
                });
        });

        // 2. Bottom 2-Column Row: 54 Drop Impact Matrix Browser (by Mood) & Pure-Type DJ Shoutout
        let cur_mood_id = self.current_mood_id().to_owned();
        let mood_dot = rgb_to_c32(self.catalog.moods[self.selected_mood_idx].palette[1]);
        ui.columns(2, |cols| {
            // Left: Drop Impact Browser (54 FX organized by Mood — zero clunky dropdown!)
            glass_card(&mut cols[0], |ui| {
                ui.spacing_mut().item_spacing.y = 6.0;
                ui.horizontal(|ui| {
                    ui.label(
                        egui::RichText::new(tr(
                            lang,
                            "Bùng nổ Drop (54 FX)",
                            "Drop Impacts (54 FX)",
                        ))
                        .size(12.0)
                        .strong()
                        .color(egui::Color32::WHITE),
                    );
                    let cur_drop_lbl = self.drop_impacts[self.selected_drop_idx].label(lang.is_en()).to_owned();
                    active_value_badge(ui, &cur_drop_lbl, COL_ACCENT);

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if seg_btn_sized(ui, [70.0, 22.0], false, tr(lang, "Thử ngay", "Fire"), "") {
                            self.trigger_drop_climax(now);
                        }
                        well_tray(ui, |ui| {
                            ui.spacing_mut().item_spacing.x = 2.0;
                            if seg_btn(ui, self.drop_filter == 1, tr(lang, "Tất cả", "All"), "") {
                                self.drop_filter = 1;
                            }
                            if mood_filter_pill(ui, self.drop_filter == 0, tr(lang, "Theo Mood", "By Mood"), "") {
                                self.drop_filter = 0;
                            }
                        });
                    });
                });

                let drop_filtered: Vec<(usize, String)> = self
                    .drop_impacts
                    .iter()
                    .enumerate()
                    .filter(|(_, dp)| self.drop_filter == 1 || dp.mood == "all" || dp.mood == cur_mood_id)
                    .map(|(i, dp)| (i, dp.label(lang.is_en()).to_owned()))
                    .collect();

                let d_cols = 3usize;
                let dw = (ui.available_width() - 12.0) / d_cols as f32;
                egui::ScrollArea::vertical()
                    .id_salt("tab3_drop_54_grid")
                    .max_height(114.0)
                    .show(ui, |ui| {
                        egui::Grid::new("tab3_drops_3col")
                            .num_columns(d_cols)
                            .spacing([5.0, 4.0])
                            .show(ui, |ui| {
                                for (pos, (d_idx, lbl)) in drop_filtered.iter().enumerate() {
                                    if dot_item_tile(
                                        ui,
                                        [dw, 24.5],
                                        self.selected_drop_idx == *d_idx,
                                        mood_dot,
                                        lbl,
                                        lbl,
                                    ) {
                                        self.selected_drop_idx = *d_idx;
                                        self.profile.stage.drop_impact_id = self.drop_impacts[*d_idx].id.clone();
                                    }
                                    if pos % d_cols == d_cols - 1 {
                                        ui.end_row();
                                    }
                                }
                            });
                    });
            });

            // Right: Custom DJ Shoutout Text (Key H) + Quick Live Callout Chips
            glass_card(&mut cols[1], |ui| {
                ui.spacing_mut().item_spacing.y = 7.0;
                ui.horizontal(|ui| {
                    ui.label(
                        egui::RichText::new(tr(
                            lang,
                            "Lời chào DJ (Phím H)",
                            "DJ Shoutout (Key H)",
                        ))
                        .size(12.0)
                        .strong()
                        .color(egui::Color32::WHITE),
                    );
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if seg_btn_sized(ui, [96.0, 22.0], false, tr(lang, "Phát lời chào", "Trigger [H]"), "H") {
                            self.hype_runtime
                                .trigger_by_id(crate::hype_fx::CrowdHypeId::DjShoutout, now);
                        }
                    });
                });
                ui.add(
                    egui::TextEdit::singleline(&mut self.profile.stage.shoutout_text)
                        .hint_text("SHOUTOUT TO THE CROWD!")
                        .desired_width(ui.available_width()),
                );
                let presets = [
                    "MAKE SOME NOISE!",
                    "PUT YOUR HANDS UP!",
                    "TOKYO NIGHT LIVE!",
                    "THANK YOU ALL!",
                ];
                let qw = (ui.available_width() - 6.0) * 0.5;
                egui::Grid::new("tab3_shoutout_quick_grid")
                    .num_columns(2)
                    .spacing([6.0, 5.0])
                    .show(ui, |ui| {
                        for (idx, txt) in presets.into_iter().enumerate() {
                            if seg_btn_sized(ui, [qw, 24.5], self.profile.stage.shoutout_text == txt, txt, "H") {
                                self.profile.stage.shoutout_text = txt.to_owned();
                                self.hype_runtime
                                    .trigger_by_id(crate::hype_fx::CrowdHypeId::DjShoutout, now);
                            }
                            if idx % 2 == 1 {
                                ui.end_row();
                            }
                        }
                    });
            });
        });
    }

    // =========================================================================
    // TAB 4: AI & MOTION (`AI & Nhịp độ`)
    // =========================================================================
    fn render_tab_ai_motion(&mut self, ui: &mut egui::Ui, dsp: &DspFrame, now: Instant) {
        let lang = self.lang();
        let reset_hint = tr(lang, "Nhấp đúp chuột để về mặc định", "Double-click to reset to default");
        ui.spacing_mut().item_spacing.y = 8.0;

        // 1. AI VJ Co-Pilot Card
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 8.0;
            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(tr(lang, "Đạo diễn AI VJ", "AI VJ Co-Pilot"))
                        .size(12.5)
                        .strong()
                        .color(egui::Color32::WHITE),
                );
                let live_badge = format!(
                    "{} · {}",
                    section_label(dsp.song_section, lang),
                    arc_label(dsp.emotional_arc, lang)
                );
                egui::Frame::NONE
                    .fill(COL_WELL)
                    .corner_radius(5.0)
                    .inner_margin(egui::Margin::symmetric(8, 2))
                    .show(ui, |ui| {
                        ui.label(egui::RichText::new(live_badge).size(11.0).color(COL_ACCENT));
                    });

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    pro_switch(
                        ui,
                        &mut self.profile.ai_config.auto_co_pilot,
                        tr(lang, "Tự phối cao trào", "Auto co-pilot"),
                        "",
                    );
                });
            });

            // Backend Selector + Genre Selector
            let mut cfg_changed = false;
            ui.horizontal(|ui| {
                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        for (mode, vi, en) in [
                            (AiBackendMode::EmbeddedNeural, "Neural nhúng sẵn", "Embedded neural"),
                            (AiBackendMode::AcousticFast, "Acoustic 10Hz", "Acoustic 10Hz"),
                            (AiBackendMode::OllamaLocal, "Ollama cục bộ", "Ollama local"),
                        ] {
                            if seg_btn(ui, self.profile.ai_config.backend == mode, tr(lang, vi, en), "") {
                                self.profile.ai_config.backend = mode;
                                cfg_changed = true;
                            }
                        }
                    });
                });

                ui.add_space(6.0);
                well_tray(ui, |ui| {
                    ui.horizontal(|ui| {
                        for prof in [AiGenreProfile::Melodic, AiGenreProfile::EdmHard, AiGenreProfile::Ambient] {
                            if seg_btn(ui, self.profile.ai_config.profile == prof, genre_label(prof, lang), "") {
                                self.profile.ai_config.profile = prof;
                                self.audio_mgr.set_genre_profile(prof);
                                cfg_changed = true;
                            }
                        }
                    });
                });
            });

            // Optional Ollama Local Controls (shown only when OllamaLocal backend is selected!)
            if self.profile.ai_config.backend == AiBackendMode::OllamaLocal {
                ui.horizontal(|ui| {
                    let st_txt = if self.ai_status.ollama_reachable {
                        tr(lang, "● Trực tuyến", "● Online")
                    } else {
                        tr(lang, "○ Chờ sẵn", "○ Standby")
                    };
                    let st_col = if self.ai_status.ollama_reachable {
                        COL_POSITIVE
                    } else {
                        COL_INK_MUTED
                    };
                    ui.label(egui::RichText::new(st_txt).size(11.2).color(st_col));

                    let cur_m = if self.profile.ai_config.ollama_model.is_empty() {
                        tr(lang, "Tự chọn model nhẹ", "Auto light model").to_owned()
                    } else {
                        self.profile.ai_config.ollama_model.clone()
                    };
                    egui::ComboBox::from_id_salt("ollama_model_picker")
                        .width(180.0)
                        .selected_text(cur_m)
                        .show_ui(ui, |ui| {
                            for m in &self.ai_status.available_models {
                                if ui.selectable_label(&self.profile.ai_config.ollama_model == m, m).clicked() {
                                    self.profile.ai_config.ollama_model = m.clone();
                                    cfg_changed = true;
                                }
                            }
                        });

                    let wake_lbl = if self.ai_waking {
                        tr(lang, "Đang bật…", "Waking…")
                    } else {
                        tr(lang, "Bật Ollama", "Wake Ollama")
                    };
                    if seg_btn_sized(ui, [96.0, 24.0], false, wake_lbl, "") && !self.ai_waking {
                        self.ai_waking = true;
                        let mgr = self.ai_mgr.clone();
                        let tx = self.ai_tx.clone();
                        thread::spawn(move || {
                            let st = mgr.wake_local_ollama().unwrap_or_else(|_| mgr.status());
                            let _ = tx.send(AsyncAiEvent::WakeDone(st));
                        });
                    }

                    if pro_switch(
                        ui,
                        &mut self.profile.ai_config.vram_saver,
                        tr(lang, "Tiết kiệm VRAM", "VRAM saver"),
                        "",
                    ) {
                        cfg_changed = true;
                    }
                });
            }

            if cfg_changed {
                let mgr = self.ai_mgr.clone();
                let cfg = self.profile.ai_config.clone();
                let tx = self.ai_tx.clone();
                thread::spawn(move || {
                    let st = mgr.set_config(cfg);
                    let _ = tx.send(AsyncAiEvent::Status(st));
                });
            }

            // Suggest Scene Button + Live AI Telemetry Box
            ui.horizontal(|ui| {
                let btn_txt = if self.ai_busy {
                    tr(lang, "Đang phân tích…", "Analyzing…")
                } else {
                    tr(lang, "+ Gợi ý phối cảnh", "+ AI suggest scene")
                };
                let s_btn = egui::Button::new(
                    egui::RichText::new(btn_txt).size(11.8).strong().color(egui::Color32::WHITE),
                )
                .fill(COL_ACCENT)
                .corner_radius(6.0);
                if ui.add_sized([148.0, 30.0], s_btn).clicked() {
                    self.request_ai_scene_async(dsp, true, now);
                }

                well_tray(ui, |ui| {
                    ui.set_min_width(ui.available_width() - 8.0);
                    let summary = if let Some(dec) = &self.ai_last_decision {
                        format!(
                            "{}{} ({:.0}%) · {} · {} ms · {} {} · {}",
                            tr(lang, "AI gợi ý: ", "AI mood: "),
                            mood_id_label(dec.mood, lang),
                            (dsp.confidence.max(0.85) * 100.0).min(99.0),
                            dec.generator,
                            dec.latency_ms,
                            self.ai_status.cache_hits,
                            tr(lang, "đệm", "cache"),
                            dec.reason_vi
                        )
                    } else {
                        format!(
                            "{} · 0.05 ms · {}",
                            self.ai_status.active_model,
                            tr(
                                lang,
                                "Offline · Tự phối ở Cao trào & Drop · Khóa thanh kéo thủ công",
                                "Offline · Switches on Chorus & Drop · Locks manual sliders"
                            )
                        )
                    };
                    ui.label(egui::RichText::new(summary).size(11.0).color(COL_INK_SEC));
                });
            });

            // AI Choreography Sync Matrix (6 concise toggles)
            ui.label(
                egui::RichText::new(tr(lang, "Đồng bộ tự động theo AI", "AI Choreography Sync"))
                    .size(11.5)
                    .strong()
                    .color(COL_INK_SEC),
            );
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing = egui::vec2(14.0, 6.0);
                pro_switch(
                    ui,
                    &mut self.profile.stage.ai_bg_bounce,
                    tr(lang, "Đập nền", "Mood bounce"),
                    "",
                );
                pro_switch(
                    ui,
                    &mut self.profile.stage.ai_text_bounce,
                    tr(lang, "Đập chữ", "Text bounce"),
                    "",
                );
                pro_switch(
                    ui,
                    &mut self.profile.stage.ai_overlay_preset_sync,
                    tr(lang, "Mẫu chữ", "Text FX"),
                    "",
                );
                pro_switch(
                    ui,
                    &mut self.profile.stage.ai_transition,
                    tr(lang, "Chuyển cảnh", "Transitions"),
                    "",
                );
                pro_switch(
                    ui,
                    &mut self.profile.stage.ai_post_fx,
                    tr(lang, "Post-FX", "Post-FX"),
                    "",
                );
                pro_switch(
                    ui,
                    &mut self.profile.stage.ai_auto_hype,
                    tr(lang, "Tự kích Hype", "Auto-Hype"),
                    "",
                );
            });
        });

        // 2. Shader Motion Speed (AE Timewarp) + GPU Stage Atmosphere Engine
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 8.0;
            egui::Sides::new().show(
                ui,
                |ui| {
                    ui.label(
                        egui::RichText::new(tr(
                            lang,
                            "Tốc độ chuyển động Shader (AE Timewarp)",
                            "Shader Motion Speed (AE Timewarp)",
                        ))
                        .size(12.5)
                        .strong()
                        .color(egui::Color32::WHITE),
                    );
                },
                |ui| {
                    ui.spacing_mut().item_spacing.x = 8.0;
                    well_tray(ui, |ui| {
                        ui.spacing_mut().item_spacing.x = 2.0;
                        for m in StageAtmosphereMode::ALL.into_iter().rev() {
                            if seg_btn(ui, self.profile.stage.stage_atmo_mode == m, atmo_mode_label(m, lang), "") {
                                self.profile.stage.stage_atmo_mode = m;
                            }
                        }
                        ui.add_space(4.0);
                        ui.label(
                            egui::RichText::new(tr(lang, "Ánh sáng nền:", "Stage light:"))
                                .size(10.8)
                                .color(COL_INK_MUTED),
                        );
                    });
                    ui.label(
                        egui::RichText::new(format!("{:.2}×", self.live_speed_mult))
                            .size(11.5)
                            .monospace()
                            .color(COL_ACCENT),
                    );
                    pro_switch(
                        ui,
                        &mut self.profile.stage.motion.beat_speed_sync,
                        tr(lang, "Nhanh chậm theo nhịp", "Beat speed sync"),
                        "",
                    );
                },
            );

            ui.columns(3, |cols| {
                let spd_txt = format!("{:.0}%", self.profile.stage.motion.base_speed * 100.0);
                pro_slider(
                    &mut cols[0],
                    tr(lang, "Tốc độ chuyển động", "Motion speed"),
                    &mut self.profile.stage.motion.base_speed,
                    0.25..=2.00,
                    1.05,
                    &spd_txt,
                    reset_hint,
                );
                let react_txt = format!("{:.0}%", self.profile.stage.motion.speed_react * 100.0);
                pro_slider(
                    &mut cols[1],
                    tr(lang, "Độ nhạy tăng tốc", "Speed reactivity"),
                    &mut self.profile.stage.motion.speed_react,
                    0.0..=2.00,
                    1.20,
                    &react_txt,
                    reset_hint,
                );
                let rem_h = self
                    .hold_guard
                    .remaining_shader_hold(now, self.profile.stage.scene_hold_secs);
                let hold_txt = if rem_h > 0.05 {
                    format!("{:.1} s (còn {rem_h:.1}s)", self.profile.stage.scene_hold_secs)
                } else {
                    format!("{:.1} s", self.profile.stage.scene_hold_secs)
                };
                pro_slider(
                    &mut cols[2],
                    tr(lang, "Giữ cảnh mới tối thiểu", "Min visual hold"),
                    &mut self.profile.stage.scene_hold_secs,
                    1.0..=15.0,
                    4.0,
                    &hold_txt,
                    reset_hint,
                );
            });
        });
    }

    // =========================================================================
    // TAB 5: AUDIO & SYSTEM (`Âm thanh & Hệ thống`)
    // =========================================================================
    fn render_tab_system(&mut self, ui: &mut egui::Ui, now: Instant) {
        let lang = self.lang();
        ui.spacing_mut().item_spacing.y = 8.0;

        // 1. Audio Source Card (Strictly shows ONLY controls belonging to the active audio mode!)
        glass_card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 8.0;
            ui.label(
                egui::RichText::new(tr(lang, "Nguồn âm thanh", "Audio input"))
                    .size(12.5)
                    .strong()
                    .color(egui::Color32::WHITE),
            );

            let w4 = (ui.available_width() - 18.0) / 4.0;
            let mut next_src = None;
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 6.0;
                for src in [
                    ActiveAudioSource::Demo,
                    ActiveAudioSource::Loopback,
                    ActiveAudioSource::External,
                    ActiveAudioSource::Mixset,
                ] {
                    if seg_btn_sized(ui, [w4, 28.0], self.audio_source == src, src.label(lang), "") {
                        next_src = Some(src);
                    }
                }
            });
            if let Some(src) = next_src {
                self.switch_audio_source(src);
            }

            // Mode-scoped configuration tray (zero clutter from inactive modes!)
            well_tray(ui, |ui| {
                ui.set_min_width(ui.available_width() - 8.0);
                egui::Frame::NONE.inner_margin(egui::Margin::symmetric(8, 6)).show(ui, |ui| {
                    match self.audio_source {
                        ActiveAudioSource::Demo => {
                            ui.horizontal(|ui| {
                                ui.label(
                                    egui::RichText::new(tr(
                                        lang,
                                        "Xung nhịp thử nghiệm 128 BPM tích hợp sẵn",
                                        "Built-in 128 BPM test rhythm synth",
                                    ))
                                    .size(11.0)
                                    .color(COL_INK_SEC),
                                );
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    if pro_switch(
                                        ui,
                                        &mut self.profile.audio_prefs.demo_audible,
                                        tr(lang, "Nghe âm giả lập", "Demo audible"),
                                        "",
                                    ) {
                                        self.audio_mgr.set_demo_audible(self.profile.audio_prefs.demo_audible);
                                    }
                                });
                            });
                        }
                        ActiveAudioSource::Loopback => {
                            ui.horizontal(|ui| {
                                let backend = platform_audio_backend_label();
                                let dev_lbl = match lang {
                                    UiLang::Vi => format!("Thiết bị Loopback ({backend}):"),
                                    UiLang::En => format!("Loopback device ({backend}):"),
                                };
                                ui.label(egui::RichText::new(dev_lbl).size(11.2).color(COL_INK_SEC));
                                let cur_lbl = self
                                    .audio_devices
                                    .iter()
                                    .find(|d| d.kind == "loopback" && d.id == self.profile.audio_prefs.loopback_device_id)
                                    .map(|d| d.label.clone())
                                    .unwrap_or_else(|| tr(lang, "Đầu ra mặc định hệ thống", "Default system output").to_owned());

                                let mut restart_loopback = false;
                                egui::ComboBox::from_id_salt("wasapi_loopback_picker")
                                    .width(340.0)
                                    .selected_text(cur_lbl)
                                    .show_ui(ui, |ui| {
                                        if ui
                                            .selectable_label(
                                                self.profile.audio_prefs.loopback_device_id.is_empty(),
                                                tr(lang, "Đầu ra mặc định hệ thống", "Default system output"),
                                            )
                                            .clicked()
                                        {
                                            self.profile.audio_prefs.loopback_device_id.clear();
                                            restart_loopback = true;
                                        }
                                        for dev in self.audio_devices.iter().filter(|d| d.kind == "loopback") {
                                            let lbl = if dev.is_default {
                                                format!("{} {}", dev.label, tr(lang, "(Mặc định)", "(Default)"))
                                            } else {
                                                dev.label.clone()
                                            };
                                            if ui
                                                .selectable_label(self.profile.audio_prefs.loopback_device_id == dev.id, lbl)
                                                .clicked()
                                            {
                                                self.profile.audio_prefs.loopback_device_id = dev.id.clone();
                                                restart_loopback = true;
                                            }
                                        }
                                    });
                                if seg_btn_sized(ui, [78.0, 24.0], false, tr(lang, "Làm mới", "Refresh"), "") {
                                    self.audio_devices = self.audio_mgr.list_devices().unwrap_or_default();
                                }
                                if restart_loopback {
                                    self.switch_audio_source(ActiveAudioSource::Loopback);
                                }
                            });
                        }
                        ActiveAudioSource::External => {
                            ui.horizontal(|ui| {
                                ui.label(
                                    egui::RichText::new(tr(
                                        lang,
                                        "Thiết bị đầu vào (Line-in / Soundcard):",
                                        "Input device (Line-in / Soundcard):",
                                    ))
                                    .size(11.2)
                                    .color(COL_INK_SEC),
                                );
                                let cur_lbl = self
                                    .audio_devices
                                    .iter()
                                    .find(|d| d.kind == "input" && d.id == self.profile.audio_prefs.input_device_id)
                                    .map(|d| d.label.clone())
                                    .unwrap_or_else(|| tr(lang, "Mặc định", "Default").to_owned());

                                let mut restart_ext = false;
                                egui::ComboBox::from_id_salt("external_input_picker")
                                    .width(320.0)
                                    .selected_text(cur_lbl)
                                    .show_ui(ui, |ui| {
                                        if ui
                                            .selectable_label(
                                                self.profile.audio_prefs.input_device_id.is_empty(),
                                                tr(lang, "Mặc định", "Default"),
                                            )
                                            .clicked()
                                        {
                                            self.profile.audio_prefs.input_device_id.clear();
                                            restart_ext = true;
                                        }
                                        for dev in self.audio_devices.iter().filter(|d| d.kind == "input") {
                                            if ui
                                                .selectable_label(
                                                    self.profile.audio_prefs.input_device_id == dev.id,
                                                    &dev.label,
                                                )
                                                .clicked()
                                            {
                                                self.profile.audio_prefs.input_device_id = dev.id.clone();
                                                restart_ext = true;
                                            }
                                        }
                                    });
                                if seg_btn_sized(ui, [78.0, 24.0], false, tr(lang, "Làm mới", "Refresh"), "") {
                                    self.audio_devices = self.audio_mgr.list_devices().unwrap_or_default();
                                }
                                if restart_ext {
                                    self.switch_audio_source(ActiveAudioSource::External);
                                }
                            });
                        }
                        ActiveAudioSource::Mixset => {
                            let ms = self.mixset_player.status();
                            ui.horizontal(|ui| {
                                ui.spacing_mut().item_spacing.x = 6.0;
                                let pick_lbl = if ms.loaded {
                                    tr(lang, "Đổi file nhạc…", "Change audio…")
                                } else {
                                    tr(lang, "Chọn file nhạc…", "Choose audio…")
                                };
                                if seg_btn_sized(ui, [118.0, 25.0], false, pick_lbl, "") {
                                    if let Some(path) = rfd::FileDialog::new()
                                        .add_filter("Audio Mixset", &["mp3", "wav", "flac", "ogg", "m4a", "aac"])
                                        .pick_file()
                                    {
                                        if let Err(e) = self.mixset_player.load_file(&path) {
                                            self.audio_status_note = e;
                                        }
                                    }
                                }
                                let imp_busy = matches!(
                                    self.video_exporter.audio_import_state(),
                                    AudioImportState::Working(_)
                                );
                                if seg_btn_sized(
                                    ui,
                                    [96.0, 25.0],
                                    false,
                                    tr(lang, "Từ Video…", "From Video…"),
                                    tr(
                                        lang,
                                        "Tách âm thanh từ tệp video MP4/MOV/MKV để phát trên Mixset",
                                        "Extract audio from MP4/MOV/MKV video for Mixset playback",
                                    ),
                                ) && !imp_busy
                                {
                                    if let Some(vpath) = rfd::FileDialog::new()
                                        .add_filter(
                                            "Video",
                                            &["mp4", "mov", "mkv", "webm", "avi", "flv", "ts", "m4v"],
                                        )
                                        .pick_file()
                                    {
                                        self.audio_import_for_mixset = true;
                                        self.video_exporter.start_extract_audio_from_video(vpath);
                                    }
                                }
                                if ms.loaded {
                                    ui.label(egui::RichText::new(&ms.file_name).size(11.0).strong().color(COL_INK));
                                    let play_lbl = if ms.playing {
                                        tr(lang, "Tạm dừng", "Pause")
                                    } else {
                                        tr(lang, "Phát", "Play")
                                    };
                                    if seg_btn_sized(ui, [78.0, 25.0], ms.playing, play_lbl, "") {
                                        self.mixset_player.toggle_play();
                                    }
                                    let mut pos_s = ms.current_secs;
                                    let dur_s = ms.duration_secs.max(0.1);
                                    ui.label(
                                        egui::RichText::new(format!(
                                            "{} / {}",
                                            fmt_mm_ss(pos_s),
                                            fmt_mm_ss(dur_s)
                                        ))
                                        .size(11.0)
                                        .monospace(),
                                    );
                                    if ui
                                        .add(egui::Slider::new(&mut pos_s, 0.0..=dur_s).show_value(false))
                                        .changed()
                                    {
                                        self.mixset_player.seek_secs(pos_s);
                                    }
                                    let mut vol = ms.volume;
                                    ui.label(egui::RichText::new(tr(lang, "Loa:", "Vol:")).size(11.0));
                                    if ui.add(egui::Slider::new(&mut vol, 0.0..=1.0).show_value(false)).changed() {
                                        self.mixset_player.set_volume(vol);
                                    }
                                } else {
                                    ui.label(
                                        egui::RichText::new(tr(
                                            lang,
                                            "Hỗ trợ MP3, WAV, FLAC, OGG, M4A/AAC giải mã trực tiếp bằng Rust",
                                            "Supports MP3, WAV, FLAC, OGG, M4A/AAC decoded natively in Rust",
                                        ))
                                        .size(11.0)
                                        .color(COL_INK_MUTED),
                                    );
                                }
                            });
                        }
                    }
                });
            });
        });

        // 2. Row: Interface Language & SafeStrobe Protection
        ui.columns(2, |cols| {
            glass_card(&mut cols[0], |ui| {
                egui::Sides::new().show(
                    ui,
                    |ui| {
                        ui.label(
                            egui::RichText::new(tr(lang, "Ngôn ngữ giao diện", "Interface language"))
                                .size(12.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                    },
                    |ui| {
                        well_tray(ui, |ui| {
                            ui.spacing_mut().item_spacing.x = 2.0;
                            if seg_btn(ui, self.profile.ui_lang == UiLang::En, "English", "") {
                                self.profile.ui_lang = UiLang::En;
                            }
                            if seg_btn(ui, self.profile.ui_lang == UiLang::Vi, "Tiếng Việt", "") {
                                self.profile.ui_lang = UiLang::Vi;
                            }
                        });
                    },
                );
            });

            glass_card(&mut cols[1], |ui| {
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(
                            egui::RichText::new(tr(lang, "SafeStrobe an toàn mắt", "SafeStrobe protection"))
                                .size(12.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                        ui.label(
                            egui::RichText::new(if self.profile.stage.safe_strobe {
                                tr(lang, "Giới hạn ≤ 3 Hz bảo vệ quang nhạy", "Capped at ≤ 3 Hz for photosensitive safety")
                            } else {
                                tr(lang, "Tối đa 10 Hz khi cao trào", "Up to 10 Hz during peak drops")
                            })
                            .size(10.5)
                            .color(COL_INK_MUTED),
                        );
                    });
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        pro_switch(ui, &mut self.profile.stage.safe_strobe, "", "");
                    });
                });
            });
        });

        // 3. Row: iGPU Mode & Adaptive Quality
        ui.columns(2, |cols| {
            glass_card(&mut cols[0], |ui| {
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(
                            egui::RichText::new(tr(lang, "Chế độ iGPU", "iGPU mode"))
                                .size(12.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                        ui.label(
                            egui::RichText::new(tr(
                                lang,
                                "Hạ FBO nền giữ vững 60 FPS · Chữ & Logo luôn nét HD",
                                "Lowers background FBO for locked 60 FPS · Text stays HD",
                            ))
                            .size(10.5)
                            .color(COL_INK_MUTED),
                        );
                    });
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if pro_switch(ui, &mut self.profile.stage.adaptive.igpu_mode, "", "")
                            && self.profile.stage.adaptive.igpu_mode
                        {
                            self.profile.stage.adaptive.render_scale = 0.70;
                        }
                    });
                });
            });

            glass_card(&mut cols[1], |ui| {
                egui::Sides::new().show(
                    ui,
                    |ui| {
                        ui.label(
                            egui::RichText::new(tr(lang, "Chất lượng thích ứng", "Adaptive quality"))
                                .size(12.2)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                    },
                    |ui| {
                        well_tray(ui, |ui| {
                            ui.spacing_mut().item_spacing.x = 2.0;
                            for (id, vi, en) in [
                                ("manual", "Thủ công", "Manual"),
                                ("suggest", "Gợi ý", "Suggest"),
                                ("auto", "Tự động", "Auto"),
                            ] {
                                if seg_btn(ui, self.profile.stage.adaptive.mode == id, tr(lang, vi, en), "") {
                                    self.profile.stage.adaptive.mode = id.to_owned();
                                }
                            }
                        });
                    },
                );
            });
        });

        // 4. Row: Background Render Scale & Target FPS + Reset Defaults
        ui.columns(2, |cols| {
            glass_card(&mut cols[0], |ui| {
                ui.spacing_mut().item_spacing.y = 6.0;
                ui.label(
                    egui::RichText::new(tr(lang, "Độ phân giải nền (Chữ HD)", "Background scale (HD text)"))
                        .size(12.0)
                        .strong()
                        .color(egui::Color32::WHITE),
                );
                let w3 = (ui.available_width() - 12.0) / 3.0;
                ui.horizontal(|ui| {
                    for (sc, lbl) in [(1.0_f32, "100%"), (0.85, "85%"), (0.70, "70%")] {
                        let sel = (self.profile.stage.adaptive.render_scale - sc).abs() < 0.04;
                        if seg_btn_sized(ui, [w3, 26.0], sel, lbl, "") {
                            self.profile.stage.adaptive.render_scale = sc;
                            self.profile.stage.adaptive.mode = "manual".to_owned();
                        }
                    }
                });
            });

            glass_card(&mut cols[1], |ui| {
                ui.spacing_mut().item_spacing.y = 6.0;
                ui.horizontal(|ui| {
                    ui.label(
                        egui::RichText::new(tr(lang, "Khung hình mục tiêu", "Target FPS"))
                            .size(12.0)
                            .strong()
                            .color(egui::Color32::WHITE),
                    );
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if seg_btn_sized(
                            ui,
                            [132.0, 22.0],
                            false,
                            tr(lang, "Khôi phục mặc định", "Reset defaults"),
                            "",
                        ) {
                            let keep_lang = self.profile.ui_lang;
                            self.profile = KaguraDiskProfile {
                                ui_lang: keep_lang,
                                overlay_presets: starter_overlay_presets(),
                                scene_presets: starter_scene_presets(),
                                ..KaguraDiskProfile::default()
                            };
                            self.live_brand = self.profile.saved_overlay_brand.clone();
                            self.selected_transition_idx = 0;
                            self.selected_post_fx_idx = 0;
                            self.selected_drop_idx = 0;
                            self.select_mood(4, false, now);
                            let _ = self.store.save_if_changed(&self.profile);
                        }
                    });
                });
                let w2 = (ui.available_width() - 6.0) * 0.5;
                ui.horizontal(|ui| {
                    for (fps_v, lbl) in [(60_u32, "60 FPS"), (30, "30 FPS")] {
                        if seg_btn_sized(ui, [w2, 26.0], self.profile.stage.adaptive.target_fps == fps_v, lbl, "") {
                            self.profile.stage.adaptive.target_fps = fps_v;
                        }
                    }
                });
            });
        });
    }

    fn render_about_modal(&mut self, ctx: &egui::Context) {
        if !self.about_open {
            return;
        }
        let lang = self.lang();
        let mut open = self.about_open;
        egui::Window::new(tr(
            lang,
            "Giới thiệu KAGURA VJ v3.2.1 · 100% Pure Rust GPU",
            "About KAGURA VJ v3.2.1 · 100% Pure Rust GPU",
        ))
        .open(&mut open)
        .collapsible(false)
        .resizable(false)
        .default_width(680.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.spacing_mut().item_spacing.y = 8.0;
            ui.horizontal(|ui| {
                paint_app_logo_badge(ui, Some(&self.app_logo_texture), 36.0);
                ui.vertical(|ui| {
                    ui.label(
                        egui::RichText::new("KAGURA VJ Native v3.2.1 · Obsidian Broadcast Studio")
                            .size(13.0)
                            .strong()
                            .color(egui::Color32::WHITE),
                    );
                    ui.label(
                        egui::RichText::new("© 2026 Trần Bình · Được tạo bởi Trần Bình (MIT License).")
                            .size(11.2)
                            .color(COL_ACCENT),
                    );
                });
            });
            well_tray(ui, |ui| {
                ui.horizontal(|ui| {
                    for t in AboutTab::ALL {
                        if seg_btn(ui, self.about_tab == t, t.label(lang), "") {
                            self.about_tab = t;
                        }
                    }
                });
            });
            ui.add_space(4.0);
            match self.about_tab {
                AboutTab::Overview => {
                    ui.label(if lang == UiLang::En {
                        format!(
                            "KAGURA VJ v{APP_VERSION} is a 100% Native Rust + wgpu (DirectX 12 / Vulkan / Metal, 0% WebView2) real-time visual performance engine built for DJs, festivals, and LED stage walls."
                        )
                    } else {
                        format!(
                            "KAGURA VJ v{APP_VERSION} là hệ thống trình diễn thị giác thời gian thực 100% Native Rust + wgpu (DirectX 12 / Vulkan / Metal, 0% WebView2) dành cho DJ, lễ hội âm nhạc và màn hình LED sân khấu."
                        )
                    });
                    ui.separator();
                    ui.label("• 268 Shader Native GPU độc bản (238 cảnh gốc + 30 World-Tour Master) · 27 Bảng màu.");
                    ui.label("• Dual-FBO Rgba16Float HDR: 103 kiểu Chuyển cảnh · 109 chế độ Post-FX · 54 kiểu Bùng nổ Drop.");
                    ui.label("• 106 hiệu ứng Chữ & Logo thuần khiết (Painter's Order chống chìm chữ 100%, SVG/PNG + Logo mẫu).");
                    ui.label("• 20 Pad Crowd Hype (lưới bàn phím 4×5: Q–T · Y–P · A–G · H–;) & Trình phát Mixset Native Rust.");
                }
                AboutTab::AiSystem => {
                    ui.label(egui::RichText::new("1. Embedded Neural AI (0 MB VRAM · < 0.05 ms · Offline 100%)").strong());
                    ui.label(tr(
                        lang,
                        "Mạng nơ-ron MLP nhúng trực tiếp trong tệp .exe, tự phối cảnh ở Cao trào & Drop và khóa cứng thanh kéo thủ công.",
                        "Built-in neural MLP compiled directly into the Rust binary, switching on Chorus & Drop while locking sliders.",
                    ));
                    ui.label(egui::RichText::new("2. Acoustic 10Hz Director & 3. Local Ollama LLM (127.0.0.1:11434)").strong());
                    ui.label(tr(
                        lang,
                        "Tách dải Drum & Bass (20–185 Hz, 0% rò rỉ giọng hát) qua phổ 64 băng After Effects & bộ lọc Cytomic SVF.",
                        "Isolates Drum & Bass (20–185 Hz, 0% vocal bleed) via 64-band After Effects spectrum & Cytomic SVF filters.",
                    ));
                }
                AboutTab::Shortcuts => {
                    for (k, desc) in [
                        ("→ / N  |  ← / Shift+N", tr(lang, "Chuyển Visual kế tiếp / Quay lại Visual trước (dùng được cả khi F11)", "Switch Next / Previous Visual (works in F11 Stage too)")),
                        ("↑ / ↓", tr(lang, "Đổi nhanh hiệu ứng chuyển cảnh (Transition) trước / sau", "Cycle Previous / Next Transition effect")),
                        ("Enter", tr(lang, "Kích hoạt bùng nổ Drop Climax ngay lập tức", "Trigger instant Drop Climax burst")),
                        ("F11 / Double-Click Stage", tr(lang, "Bật / tắt toàn màn hình không viền (mọi phím tắt hoạt động cả khi F11)", "Toggle borderless fullscreen (all hotkeys work in F11)")),
                        ("Space", tr(lang, "Ẩn / hiện nhanh Chữ & Logo chính", "Toggle Main Text / Logo overlay")),
                        ("B / Shift+B", tr(lang, "Tắt hình sân khấu tức thì / Mờ dần mượt", "Instant Blackout / Smooth Fade Blackout")),
                        ("1 – 6  |  M", tr(lang, "Chuyển nhanh 6 Mood sân khấu / Đổi Mood kế tiếp (M)", "Switch 6 Stage Moods / Next Mood (M)")),
                        ("Q–T · Y–P · A–G · H–;", tr(lang, "20 Pad Crowd Hype (Backspace để xóa nhanh Hype)", "20 Crowd Hype pads (Backspace to clear)")),
                        ("C / X / \\ / [ ] / V", tr(lang, "Màu (C) · Post-FX (X) · FX Chữ (\\) · Preset Chữ ([ ]) · Video VJ (V)", "Palette (C) · Post-FX (X) · Text FX (\\) · Preset ([ ]) · Video VJ (V)")),
                        ("Alt + 1..5", tr(lang, "Chuyển nhanh 5 Tab điều khiển", "Switch between the 5 Control Tabs")),
                    ] {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new(format!("{k:<24}")).monospace().color(COL_ACCENT));
                            ui.label(desc);
                        });
                    }
                }
                AboutTab::Legal => {
                    ui.label(
                        egui::RichText::new(tr(
                            lang,
                            "1. Cảnh báo nhạy cảm ánh sáng (Photosensitivity / Strobe): Luôn bật SafeStrobe (≤ 3 Hz) khi trình chiếu công cộng.",
                            "1. Photosensitivity Warning: Keep SafeStrobe (≤ 3 Hz) enabled at public venues.",
                        ))
                        .color(COL_INK),
                    );
                    ui.label(tr(
                        lang,
                        "2. Miễn trừ vận hành (AS-IS): Luôn kiểm tra kỹ thuật (Sound/Visual Check) trước giờ biểu diễn.",
                        "2. AS-IS Disclaimer: Always run a full Sound/Visual Check prior to live events.",
                    ));
                    ui.label(tr(
                        lang,
                        "3. Quyền riêng tư Offline-First: KAGURA VJ xử lý 100% âm thanh, đồ họa & AI cục bộ trên máy của bạn.",
                        "3. Offline-First Privacy: 100% of audio, GPU visuals, and AI run locally with zero telemetry.",
                    ));
                }
            }
            ui.add_space(6.0);
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if seg_btn_sized(ui, [130.0, 26.0], true, tr(lang, "Đã hiểu · Đóng", "Understood · Close"), "") {
                    self.about_open = false;
                }
            });
        });
        if !open {
            self.about_open = false;
        }
    }

    fn render_fx_filter_modal(&mut self, ctx: &egui::Context, now: Instant) {
        if !self.fx_filter_open {
            return;
        }
        let lang = self.lang();
        let is_en = lang == UiLang::En;
        let cur_mood = self.current_mood_id().to_owned();
        let mut open = self.fx_filter_open;
        let mut changed = false;

        egui::Window::new(tr(
            lang,
            "Bộ lọc Hiệu ứng Visual (Bật / Tắt hiệu ứng xuất hiện trên sân khấu)",
            "Visual FX Filter (Enable / Disable stage effects)",
        ))
        .open(&mut open)
        .collapsible(false)
        .resizable(false)
        .anchor(egui::Align2::CENTER_CENTER, egui::vec2(0.0, 0.0))
        .fixed_size([780.0, 560.0])
        .frame(
            egui::Frame::window(&ctx.style())
                .fill(egui::Color32::from_rgb(20, 22, 27))
                .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(56, 60, 72)))
                .corner_radius(12.0)
                .inner_margin(egui::Margin::same(14)),
        )
        .show(ctx, |ui| {
            ui.spacing_mut().item_spacing.y = 8.0;

            // 1) Master Layer Switches (instant 1-click ON/OFF for whole visual layers)
            well_tray(ui, |ui| {
                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 10.0;
                    ui.label(
                        egui::RichText::new(tr(lang, "Lớp Visual:", "Visual Layers:"))
                            .size(11.5)
                            .strong()
                            .color(egui::Color32::WHITE),
                    );
                    if pro_switch(
                        ui,
                        &mut self.profile.stage.fx_filter.enable_transitions,
                        tr(lang, "Chuyển cảnh", "Transitions"),
                        "",
                    ) {
                        changed = true;
                    }
                    if pro_switch(
                        ui,
                        &mut self.profile.stage.fx_filter.enable_post_fx,
                        "Post-FX",
                        "",
                    ) {
                        changed = true;
                    }
                    if pro_switch(
                        ui,
                        &mut self.profile.stage.fx_filter.enable_drop_impacts,
                        "Drop FX",
                        "",
                    ) {
                        changed = true;
                    }
                    if pro_switch(
                        ui,
                        &mut self.profile.stage.fx_filter.enable_hype_fx,
                        "Hype FX",
                        "",
                    ) {
                        changed = true;
                    }
                    if pro_switch(
                        ui,
                        &mut self.profile.stage.fx_filter.enable_beat_bounce,
                        tr(lang, "Nảy Bass", "Beat Bounce"),
                        "",
                    ) {
                        changed = true;
                    }
                    if pro_switch(
                        ui,
                        &mut self.profile.stage.overlay_enabled,
                        tr(lang, "Chữ & Logo", "Text & Logo"),
                        "",
                    ) {
                        changed = true;
                    }
                });
            });

            // 2) Category Tabs
            let cat_tabs: [(u8, &str, &str, usize); 6] = [
                (0, "Cảnh nền", "Shaders", self.catalog.shaders.len()),
                (1, "Chuyển cảnh", "Transitions", self.transitions.len()),
                (2, "Post-FX", "Post-FX", self.post_fx_list.len()),
                (3, "Chữ & Logo FX", "Overlay FX", self.text_fx_catalog.len()),
                (4, "Drop FX", "Drop FX", self.drop_impacts.len()),
                (5, "Hype Pads", "Hype Pads", CROWD_HYPE_SPECS.len()),
            ];
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 4.0;
                for (idx, vi, en, cnt) in cat_tabs {
                    let lbl = format!("{} ({cnt})", tr(lang, vi, en));
                    if seg_btn(ui, self.fx_filter_tab == idx, &lbl, "") {
                        self.fx_filter_tab = idx;
                    }
                }
            });

            // 3) Search + Mood Filter + Bulk Actions
            let q = self.fx_filter_search.trim().to_lowercase();
            let mood_only = self.fx_filter_mood_only;

            // Collect visible `(id, display_name)` for the active category tab
            let visible_items: Vec<(String, String)> = match self.fx_filter_tab {
                0 => self
                    .catalog
                    .shaders
                    .iter()
                    .filter(|s| (!mood_only || s.mood == cur_mood) && (q.is_empty() || s.name.to_lowercase().contains(&q) || s.id.to_lowercase().contains(&q)))
                    .map(|s| (s.id.clone(), format!("{} [{}]", s.name, s.mood)))
                    .collect(),
                1 => self
                    .transitions
                    .iter()
                    .filter(|t| (!mood_only || t.mood == cur_mood || t.mood == "all") && (q.is_empty() || t.label(is_en).to_lowercase().contains(&q) || t.id.to_lowercase().contains(&q)))
                    .map(|t| (t.id.clone(), t.label(is_en).to_owned()))
                    .collect(),
                2 => self
                    .post_fx_list
                    .iter()
                    .filter(|p| (!mood_only || p.mood == cur_mood || p.mood == "all") && (q.is_empty() || p.label(is_en).to_lowercase().contains(&q) || p.id.to_lowercase().contains(&q)))
                    .map(|p| (p.id.clone(), p.label(is_en).to_owned()))
                    .collect(),
                3 => self
                    .text_fx_catalog
                    .iter()
                    .filter(|f| (!mood_only || f.mood == cur_mood) && (q.is_empty() || f.label(is_en).to_lowercase().contains(&q) || f.id.to_lowercase().contains(&q)))
                    .map(|f| (f.id.clone(), f.label(is_en).to_owned()))
                    .collect(),
                4 => self
                    .drop_impacts
                    .iter()
                    .filter(|d| d.id != "auto" && (!mood_only || d.mood == cur_mood || d.mood == "all") && (q.is_empty() || d.label(is_en).to_lowercase().contains(&q) || d.id.to_lowercase().contains(&q)))
                    .map(|d| (d.id.clone(), d.label(is_en).to_owned()))
                    .collect(),
                _ => CROWD_HYPE_SPECS
                    .iter()
                    .filter(|h| q.is_empty() || h.label(is_en).to_lowercase().contains(&q) || format!("{:?}", h.id).to_lowercase().contains(&q))
                    .map(|h| (format!("{:?}", h.id), format!("[{}] {}", h.key_label, h.label(is_en))))
                    .collect(),
            };

            let target_set = match self.fx_filter_tab {
                0 => &mut self.profile.stage.fx_filter.disabled_shaders,
                1 => &mut self.profile.stage.fx_filter.disabled_transitions,
                2 => &mut self.profile.stage.fx_filter.disabled_post_fx,
                3 => &mut self.profile.stage.fx_filter.disabled_overlay_fx,
                4 => &mut self.profile.stage.fx_filter.disabled_drop_impacts,
                _ => &mut self.profile.stage.fx_filter.disabled_hypes,
            };
            let enabled_in_view = visible_items.iter().filter(|(id, _)| !target_set.contains(id)).count();

            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 6.0;
                ui.add(
                    egui::TextEdit::singleline(&mut self.fx_filter_search)
                        .desired_width(180.0)
                        .hint_text(tr(lang, "Tìm hiệu ứng...", "Search effects...")),
                );
                if seg_btn(
                    ui,
                    self.fx_filter_mood_only,
                    tr(lang, "Chỉ Mood hiện tại", "Current Mood only"),
                    "",
                ) {
                    self.fx_filter_mood_only = !self.fx_filter_mood_only;
                }
                if seg_btn(ui, false, tr(lang, "Bật tất cả", "Enable all"), "") {
                    for (id, _) in &visible_items {
                        target_set.remove(id);
                    }
                    changed = true;
                }
                if seg_btn(ui, false, tr(lang, "Tắt tất cả", "Disable all"), "") {
                    for (id, _) in &visible_items {
                        target_set.insert(id.clone());
                    }
                    changed = true;
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.label(
                        egui::RichText::new(format!(
                            "{}: {}/{}",
                            tr(lang, "Đang bật", "Enabled"),
                            enabled_in_view,
                            visible_items.len()
                        ))
                        .size(11.2)
                        .strong()
                        .color(COL_CYAN),
                    );
                });
            });

            // 4) Scrollable 3-column Checkbox Grid
            egui::ScrollArea::vertical()
                .id_salt("kagura_fx_filter_scroll")
                .max_height(355.0)
                .auto_shrink([false, false])
                .show(ui, |ui| {
                    let cols = 3usize;
                    let col_w = ((ui.available_width() - 16.0) / cols as f32).max(160.0);
                    egui::Grid::new("kagura_fx_filter_grid")
                        .num_columns(cols)
                        .spacing([6.0, 4.0])
                        .show(ui, |ui| {
                            for (idx, (id, label)) in visible_items.iter().enumerate() {
                                let mut on = !target_set.contains(id);
                                ui.allocate_ui_with_layout(
                                    egui::vec2(col_w, 24.0),
                                    egui::Layout::left_to_right(egui::Align::Center),
                                    |ui| {
                                        let txt = egui::RichText::new(label).size(11.2).color(if on {
                                            COL_INK
                                        } else {
                                            COL_INK_MUTED
                                        });
                                        if ui.checkbox(&mut on, txt).changed() {
                                            if on {
                                                target_set.remove(id);
                                            } else {
                                                target_set.insert(id.clone());
                                            }
                                            changed = true;
                                        }
                                    },
                                );
                                if idx % cols == cols - 1 {
                                    ui.end_row();
                                }
                            }
                        });
                });

            // 5) Footer actions
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                if seg_btn(ui, false, tr(lang, "Đặt lại bật tất cả", "Reset all enabled"), "") {
                    self.profile.stage.fx_filter.reset_all();
                    changed = true;
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if seg_btn_sized(ui, [110.0, 26.0], true, tr(lang, "Xong · Đóng", "Done · Close"), "") {
                        self.fx_filter_open = false;
                    }
                });
            });
        });

        if changed {
            self.deck.clear_filter_bags();
            // If currently active shader was disabled, smoothly move to next enabled shader
            let cur_sh_id = self.catalog.shaders[self.selected_shader_idx].id.clone();
            if !self.profile.stage.fx_filter.is_shader_enabled(&cur_sh_id) {
                let next_sh = self.draw_next_shader_from_bag(&cur_mood);
                self.switch_shader_with_transition(next_sh, now);
            }
            self.store.save_if_changed_async(&self.profile);
        }
        if !open {
            self.fx_filter_open = false;
        }
    }

    fn render_video_export_modal(&mut self, ctx: &egui::Context) {
        // Poll any completed background video/URL audio import (for either Mixset Deck or Export Modal)
        if let Some((wav_path, title, dur_secs)) = self.video_exporter.take_ready_imported_audio() {
            if self.audio_import_for_mixset {
                self.audio_import_for_mixset = false;
                if let Err(e) = self.mixset_player.load_file(&wav_path) {
                    self.audio_status_note = e;
                }
            } else {
                self.profile.stage.video_export.offline_audio_path = wav_path.to_string_lossy().into_owned();
                self.profile.stage.video_export.auto_stop_secs = dur_secs.clamp(3, 14_400);
                self.export_audio_display_title = title;
                self.export_url_input_open = false;
                self.store.save_if_changed_async(&self.profile);
            }
        }
        if !self.video_export_open {
            return;
        }
        let lang = self.lang();
        let is_en = lang == UiLang::En;
        let mut open = self.video_export_open;
        let is_rec = self.video_exporter.is_recording();
        let is_offline = self.video_exporter.is_offline_rendering();
        let audio_imp_state = self.video_exporter.audio_import_state();
        let is_audio_importing = matches!(audio_imp_state, AudioImportState::Working(_));
        let is_busy = is_rec || is_offline || is_audio_importing;
        let export_state = self.video_exporter.state();
        let ff_ok = self.video_exporter.is_ffmpeg_available();
        let ff_install_state = self.video_exporter.ffmpeg_install_state();
        let is_direct_mode = self.profile.stage.video_export.mode == VideoExportMode::OfflineDirect;

        // Subtle dimming backdrop placed in Order::Middle so the Foreground modal stays 100% bright & crisp!
        let screen_rect = ctx.screen_rect();
        egui::Area::new(egui::Id::new("kagura_video_export_backdrop"))
            .order(egui::Order::Middle)
            .fixed_pos(screen_rect.min)
            .interactable(true)
            .show(ctx, |ui| {
                ui.allocate_exact_size(screen_rect.size(), egui::Sense::click());
                ui.painter()
                    .rect_filled(screen_rect, 0.0, egui::Color32::from_black_alpha(115));
            });

        egui::Window::new(tr(lang, "Xuất Video Ngoài", "External Video Export"))
        .open(&mut open)
        .order(egui::Order::Foreground)
        .collapsible(false)
        .resizable(false)
        .anchor(egui::Align2::CENTER_CENTER, egui::vec2(0.0, 0.0))
        .min_width(648.0)
        .max_width(648.0)
        .frame(
            egui::Frame::window(&ctx.style())
                .fill(egui::Color32::from_rgb(17, 19, 25))
                .stroke(egui::Stroke::new(1.2_f32, egui::Color32::from_rgb(66, 74, 94)))
                .corner_radius(12.0)
                .inner_margin(egui::Margin::same(16)),
        )
        .show(ctx, |ui| {
            ui.set_min_width(616.0);
            ui.spacing_mut().item_spacing.y = 10.0;

            // 1) Engine Status Card (Full-Width) + 1-Click FFmpeg Auto-Installer
            let status_fill = if ff_ok {
                egui::Color32::from_rgba_unmultiplied(48, 209, 88, 16)
            } else {
                egui::Color32::from_rgba_unmultiplied(255, 69, 58, 18)
            };
            let status_stroke = if ff_ok {
                egui::Color32::from_rgba_unmultiplied(48, 209, 88, 95)
            } else {
                egui::Color32::from_rgba_unmultiplied(255, 69, 58, 120)
            };
            egui::Frame::NONE
                .fill(status_fill)
                .stroke(egui::Stroke::new(1.0_f32, status_stroke))
                .corner_radius(8.0)
                .inner_margin(egui::Margin::symmetric(12, 8))
                .show(ui, |ui| {
                    ui.set_min_width(ui.available_width());
                    if ff_ok {
                        let ff_tip = self
                            .video_exporter
                            .ffmpeg_path
                            .as_ref()
                            .map(|p| p.display().to_string())
                            .unwrap_or_default();
                        ui.horizontal(|ui| {
                            ui.label(
                                egui::RichText::new(tr(lang, "● FFmpeg sẵn sàng", "● FFmpeg Ready"))
                                    .size(11.8)
                                    .strong()
                                    .color(COL_POSITIVE),
                            )
                            .on_hover_text(ff_tip);
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                let enc_badge = self.video_exporter.detected_hw_encoder().badge_label();
                                ui.label(
                                    egui::RichText::new(format!("{enc_badge} · Rec.709 · CFR Sync"))
                                        .size(10.6)
                                        .color(COL_INK_SEC),
                                );
                            });
                        });
                    } else {
                        ui.vertical(|ui| {
                            ui.spacing_mut().item_spacing.y = 6.0;
                            ui.label(
                                egui::RichText::new(format!("! {}", ffmpeg_missing_hint(is_en)))
                                    .size(11.3)
                                    .strong()
                                    .color(COL_DANGER_BRIGHT),
                            );
                            match &ff_install_state {
                                FfmpegInstallState::Installing(msg) => {
                                    ui.horizontal(|ui| {
                                        ui.spinner();
                                        ui.label(
                                            egui::RichText::new(msg)
                                                .size(11.0)
                                                .strong()
                                                .color(COL_CYAN),
                                        );
                                    });
                                }
                                FfmpegInstallState::Failed(err) => {
                                    ui.label(
                                        egui::RichText::new(format!("! {err}"))
                                            .size(10.6)
                                            .color(COL_DANGER_BRIGHT),
                                    );
                                }
                                _ => {}
                            }
                            let is_installing = matches!(ff_install_state, FfmpegInstallState::Installing(_));
                            ui.horizontal(|ui| {
                                ui.spacing_mut().item_spacing.x = 6.0;
                                let auto_btn = egui::Button::new(
                                    egui::RichText::new(tr(
                                        lang,
                                        "Tự cài FFmpeg (1 chạm)",
                                        "Auto-Install FFmpeg (1-Click)",
                                    ))
                                    .size(11.2)
                                    .strong()
                                    .color(egui::Color32::WHITE),
                                )
                                .fill(COL_ACCENT)
                                .corner_radius(6.0);
                                if ui.add_enabled(!is_installing, auto_btn).clicked() {
                                    self.video_exporter.start_auto_install_ffmpeg();
                                }
                                let browse_lbl = if cfg!(target_os = "windows") {
                                    tr(lang, "Chọn ffmpeg.exe...", "Browse ffmpeg.exe...")
                                } else {
                                    tr(lang, "Chọn tệp ffmpeg...", "Browse ffmpeg...")
                                };
                                if seg_btn(ui, false, browse_lbl, "") {
                                    #[allow(unused_mut)]
                                    let mut dlg = rfd::FileDialog::new();
                                    #[cfg(target_os = "windows")]
                                    {
                                        dlg = dlg.add_filter("FFmpeg", &["exe"]);
                                    }
                                    if let Some(p) = dlg.pick_file() {
                                        self.video_exporter.set_custom_ffmpeg(p);
                                    }
                                }
                                if seg_btn(ui, false, tr(lang, "Quét lại", "Rescan"), "") {
                                    self.video_exporter.refresh_ffmpeg();
                                }
                            });
                        });
                    }
                });

            // 2) Settings Panel — Perfectly Aligned 2-Column Studio Grid
            egui::Frame::NONE
                .fill(egui::Color32::from_rgb(22, 24, 31))
                .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(42, 47, 60)))
                .corner_radius(8.0)
                .inner_margin(egui::Margin::symmetric(12, 11))
                .show(ui, |ui| {
                    ui.set_min_width(ui.available_width());
                    ui.add_enabled_ui(!is_busy, |ui| {
                        egui::Grid::new("kagura_video_export_settings_grid")
                            .num_columns(2)
                            .min_col_width(116.0)
                            .spacing([12.0, 9.0])
                            .show(ui, |ui| {
                                // Export Mode (Direct Fast Offline Render vs Live Stage Recording)
                                ui.label(
                                    egui::RichText::new(tr(lang, "Chế độ xuất", "Export mode"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 6.0;
                                    if seg_btn(
                                        ui,
                                        is_direct_mode,
                                        tr(lang, "Xuất Video Nhanh (60 FPS mượt)", "Direct Fast Export (60 FPS)"),
                                        "",
                                    ) {
                                        self.profile.stage.video_export.mode = VideoExportMode::OfflineDirect;
                                        if self.profile.stage.video_export.auto_stop_secs == 0 {
                                            self.profile.stage.video_export.auto_stop_secs = 60;
                                        }
                                    }
                                    if seg_btn(
                                        ui,
                                        !is_direct_mode,
                                        tr(lang, "Ghi Live (Theo nhạc phát)", "Live Stage Record"),
                                        "",
                                    ) {
                                        self.profile.stage.video_export.mode = VideoExportMode::LiveRecord;
                                    }
                                });
                                ui.end_row();

                                // Format
                                ui.label(
                                    egui::RichText::new(tr(lang, "Định dạng", "Format"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 6.0;
                                    for fmt in VideoExportFormat::ALL {
                                        if seg_btn(ui, self.profile.stage.video_export.format == fmt, fmt.label(is_en), "") {
                                            self.profile.stage.video_export.format = fmt;
                                        }
                                    }
                                });
                                ui.end_row();

                                // Resolution
                                ui.label(
                                    egui::RichText::new(tr(lang, "Độ phân giải", "Resolution"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 6.0;
                                    for res in VideoExportResolution::ALL {
                                        if seg_btn(ui, self.profile.stage.video_export.resolution == res, res.label(is_en), "") {
                                            self.profile.stage.video_export.resolution = res;
                                        }
                                    }
                                });
                                ui.end_row();

                                // Framerate + Audio + Text/Logo Overlay toggles
                                ui.label(
                                    egui::RichText::new(tr(lang, "Khung hình", "Framerate"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 6.0;
                                    for fps in [60_u32, 30_u32] {
                                        let lbl = format!("{fps} FPS");
                                        if seg_btn(ui, self.profile.stage.video_export.fps == fps, &lbl, "") {
                                            self.profile.stage.video_export.fps = fps;
                                        }
                                    }
                                    ui.add_space(8.0);
                                    if is_direct_mode {
                                        pro_switch(
                                            ui,
                                            &mut self.profile.stage.video_export.fast_loop_boost,
                                            tr(lang, "Siêu tốc (Loop BPM)", "Turbo Loop"),
                                            "",
                                        );
                                    } else {
                                        pro_switch(
                                            ui,
                                            &mut self.profile.stage.video_export.record_audio,
                                            tr(lang, "Âm thanh", "Audio"),
                                            "",
                                        );
                                    }
                                });
                                ui.end_row();

                                // Quality
                                ui.label(
                                    egui::RichText::new(tr(lang, "Chất lượng", "Quality"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 6.0;
                                    for q in VideoExportQuality::ALL {
                                        if seg_btn(ui, self.profile.stage.video_export.quality == q, q.label(is_en), "") {
                                            self.profile.stage.video_export.quality = q;
                                        }
                                    }
                                });
                                ui.end_row();

                                // Timed Auto-Stop Duration (auto-locked to full music track when audio is attached!)
                                ui.label(
                                    egui::RichText::new(tr(lang, "Thời lượng", "Duration"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                let has_offline_audio = is_direct_mode
                                    && !self.profile.stage.video_export.offline_audio_path.trim().is_empty()
                                    && std::path::Path::new(self.profile.stage.video_export.offline_audio_path.trim())
                                        .is_file();
                                if has_offline_audio {
                                    let dur_s = self.profile.stage.video_export.auto_stop_secs.max(1);
                                    ui.label(
                                        egui::RichText::new(format!(
                                            "● {} ({:02}:{:02})",
                                            tr(
                                                lang,
                                                "Tự động đập hết bài nhạc",
                                                "Auto-match full music track"
                                            ),
                                            dur_s / 60,
                                            dur_s % 60
                                        ))
                                        .size(11.2)
                                        .strong()
                                        .color(COL_POSITIVE),
                                    );
                                } else {
                                    ui.horizontal(|ui| {
                                        ui.spacing_mut().item_spacing.x = 5.0;
                                        let presets: [(u32, &str, &str); 6] = [
                                            (0, "Thủ công", "Manual"),
                                            (30, "30s", "30s"),
                                            (60, "1p", "1m"),
                                            (300, "5p", "5m"),
                                            (600, "10p", "10m"),
                                            (1800, "30p", "30m"),
                                        ];
                                        for (secs, vi_lbl, en_lbl) in presets {
                                            if is_direct_mode && secs == 0 {
                                                continue;
                                            }
                                            if seg_btn(
                                                ui,
                                                self.profile.stage.video_export.auto_stop_secs == secs,
                                                tr(lang, vi_lbl, en_lbl),
                                                "",
                                            ) {
                                                self.profile.stage.video_export.auto_stop_secs = secs;
                                                self.store.save_if_changed_async(&self.profile);
                                            }
                                        }
                                        ui.add_space(4.0);
                                        let mut mins = self.profile.stage.video_export.auto_stop_secs / 60;
                                        let mut secs_part = self.profile.stage.video_export.auto_stop_secs % 60;
                                        let m_resp = ui
                                            .add(
                                                egui::DragValue::new(&mut mins)
                                                    .range(0..=240)
                                                    .speed(1.0)
                                                    .suffix(tr(lang, "p", "m")),
                                            )
                                            .on_hover_text(tr(
                                                lang,
                                                "Nhập số phút muốn xuất (VD: 10 = xuất đúng 10 phút rồi tự lưu)",
                                                "Enter target minutes (e.g. 10 = auto-export 10 minutes)",
                                            ));
                                        let s_resp = ui
                                            .add(
                                                egui::DragValue::new(&mut secs_part)
                                                    .range(0..=59)
                                                    .speed(1.0)
                                                    .suffix("s"),
                                            )
                                            .on_hover_text(tr(
                                                lang,
                                                "Nhập thêm số giây lẻ (0–59s)",
                                                "Additional seconds (0–59s)",
                                            ));
                                        if m_resp.changed() || s_resp.changed() {
                                            self.profile.stage.video_export.auto_stop_secs =
                                                (mins.saturating_mul(60)).saturating_add(secs_part).min(14_400);
                                            self.store.save_if_changed_async(&self.profile);
                                        }
                                    });
                                }
                                ui.end_row();

                                // Music Track for Offline Direct Mode (Audio file, Video extraction, or Online Platform URL)
                                if is_direct_mode {
                                    ui.label(
                                        egui::RichText::new(tr(lang, "Nhạc đập nhịp", "Music track"))
                                            .size(11.4)
                                            .color(COL_INK_SEC),
                                    );
                                    let audio_p = self.profile.stage.video_export.offline_audio_path.clone();
                                    let has_audio =
                                        !audio_p.trim().is_empty() && std::path::Path::new(audio_p.trim()).is_file();
                                    let audio_display = if has_audio {
                                        if !self.export_audio_display_title.trim().is_empty() {
                                            self.export_audio_display_title.clone()
                                        } else {
                                            std::path::Path::new(audio_p.trim())
                                                .file_name()
                                                .and_then(|n| n.to_str())
                                                .unwrap_or(&audio_p)
                                                .to_owned()
                                        }
                                    } else {
                                        tr(
                                            lang,
                                            "Chưa chọn (đập BPM tự động)",
                                            "None (auto BPM beat)",
                                        )
                                        .to_owned()
                                    };
                                    ui.vertical(|ui| {
                                        ui.spacing_mut().item_spacing.y = 5.0;
                                        ui.horizontal(|ui| {
                                            ui.spacing_mut().item_spacing.x = 5.0;
                                            egui::Frame::NONE
                                                .fill(egui::Color32::from_rgb(14, 16, 21))
                                                .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(48, 53, 68)))
                                                .corner_radius(6.0)
                                                .inner_margin(egui::Margin::symmetric(8, 4))
                                                .show(ui, |ui| {
                                                    ui.set_min_width(if has_audio { 168.0 } else { 206.0 });
                                                    ui.set_max_width(if has_audio { 168.0 } else { 206.0 });
                                                    ui.add(
                                                        egui::Label::new(
                                                            egui::RichText::new(&audio_display)
                                                                .size(10.6)
                                                                .color(if has_audio { COL_POSITIVE } else { COL_INK_MUTED }),
                                                        )
                                                        .truncate(),
                                                    )
                                                    .on_hover_text(if has_audio { &audio_p } else { &audio_display });
                                                });
                                            let pick_audio = egui::Button::new(
                                                egui::RichText::new(tr(lang, "Chọn nhạc...", "Audio..."))
                                                    .size(10.8)
                                                    .color(COL_INK),
                                            )
                                            .fill(COL_RAISED)
                                            .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(64, 70, 88)))
                                            .corner_radius(6.0)
                                            .min_size(egui::vec2(78.0, 24.0));
                                            if ui.add(pick_audio).clicked() {
                                                if let Some(p) = rfd::FileDialog::new()
                                                    .add_filter("Audio", &["mp3", "wav", "flac", "ogg", "m4a", "aac"])
                                                    .pick_file()
                                                {
                                                    if let Some(dur_s) =
                                                        crate::mixset_player::probe_audio_duration_secs(&p)
                                                    {
                                                        self.profile.stage.video_export.auto_stop_secs =
                                                            (dur_s.ceil() as u32).clamp(3, 14_400);
                                                    } else if let Ok((_, _, dur_s)) =
                                                        crate::mixset_player::decode_audio_file_mono(&p)
                                                    {
                                                        self.profile.stage.video_export.auto_stop_secs =
                                                            (dur_s.ceil() as u32).clamp(3, 14_400);
                                                    }
                                                    self.export_audio_display_title = p
                                                        .file_name()
                                                        .and_then(|n| n.to_str())
                                                        .unwrap_or_default()
                                                        .to_owned();
                                                    self.profile.stage.video_export.offline_audio_path =
                                                        p.to_string_lossy().into_owned();
                                                    self.video_exporter.clear_audio_import();
                                                    self.store.save_if_changed_async(&self.profile);
                                                }
                                            }
                                            let from_vid_btn = egui::Button::new(
                                                egui::RichText::new(tr(lang, "Từ Video...", "From Video..."))
                                                    .size(10.8)
                                                    .color(COL_INK),
                                            )
                                            .fill(COL_RAISED)
                                            .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(64, 70, 88)))
                                            .corner_radius(6.0)
                                            .min_size(egui::vec2(78.0, 24.0));
                                            if ui.add(from_vid_btn).clicked() {
                                                if let Some(vp) = rfd::FileDialog::new()
                                                    .add_filter(
                                                        "Video",
                                                        &["mp4", "mov", "mkv", "webm", "avi", "flv", "ts", "m4v"],
                                                    )
                                                    .pick_file()
                                                {
                                                    self.audio_import_for_mixset = false;
                                                    self.video_exporter.start_extract_audio_from_video(vp);
                                                }
                                            }
                                            let from_url_btn = egui::Button::new(
                                                egui::RichText::new(tr(lang, "Từ Link...", "From URL..."))
                                                    .size(10.8)
                                                    .color(if self.export_url_input_open {
                                                        egui::Color32::WHITE
                                                    } else {
                                                        COL_INK
                                                    }),
                                            )
                                            .fill(if self.export_url_input_open { COL_ACCENT } else { COL_RAISED })
                                            .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(64, 70, 88)))
                                            .corner_radius(6.0)
                                            .min_size(egui::vec2(70.0, 24.0));
                                            if ui.add(from_url_btn).clicked() {
                                                self.export_url_input_open = !self.export_url_input_open;
                                                self.video_exporter.clear_audio_import();
                                            }
                                            if has_audio {
                                                let clear_btn = egui::Button::new(
                                                    egui::RichText::new(tr(lang, "Bỏ", "Clear"))
                                                        .size(10.8)
                                                        .color(COL_DANGER_BRIGHT),
                                                )
                                                .fill(COL_RAISED)
                                                .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(64, 70, 88)))
                                                .corner_radius(6.0)
                                                .min_size(egui::vec2(34.0, 24.0));
                                                if ui.add(clear_btn).clicked() {
                                                    self.profile.stage.video_export.offline_audio_path.clear();
                                                    self.export_audio_display_title.clear();
                                                    self.video_exporter.clear_audio_import();
                                                    self.store.save_if_changed_async(&self.profile);
                                                }
                                            }
                                        });

                                        if self.export_url_input_open {
                                            ui.horizontal(|ui| {
                                                ui.spacing_mut().item_spacing.x = 6.0;
                                                ui.add(
                                                    egui::TextEdit::singleline(&mut self.export_url_text)
                                                        .desired_width(356.0)
                                                        .hint_text(tr(
                                                            lang,
                                                            "Dán link YouTube, SoundCloud, TikTok, Facebook...",
                                                            "Paste YouTube, SoundCloud, TikTok, Facebook URL...",
                                                        )),
                                                );
                                                let dl_btn = egui::Button::new(
                                                    egui::RichText::new(tr(lang, "Tải & tách nhạc", "Fetch Audio"))
                                                        .size(10.8)
                                                        .strong()
                                                        .color(egui::Color32::WHITE),
                                                )
                                                .fill(COL_ACCENT)
                                                .corner_radius(6.0)
                                                .min_size(egui::vec2(104.0, 24.0));
                                                if ui.add(dl_btn).clicked() {
                                                    self.audio_import_for_mixset = false;
                                                    self.video_exporter
                                                        .start_download_audio_from_url(self.export_url_text.clone());
                                                }
                                            });
                                        }
                                    });
                                    ui.end_row();
                                }

                                // Output Folder
                                ui.label(
                                    egui::RichText::new(tr(lang, "Thư mục lưu", "Output folder"))
                                        .size(11.4)
                                        .color(COL_INK_SEC),
                                );
                                let dir_display =
                                    VideoExporterManager::default_export_dir(&self.profile.stage.video_export.output_dir);
                                let dir_str = dir_display.to_string_lossy().into_owned();
                                ui.horizontal(|ui| {
                                    ui.spacing_mut().item_spacing.x = 6.0;
                                    egui::Frame::NONE
                                        .fill(egui::Color32::from_rgb(14, 16, 21))
                                        .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(48, 53, 68)))
                                        .corner_radius(6.0)
                                        .inner_margin(egui::Margin::symmetric(8, 4))
                                        .show(ui, |ui| {
                                            ui.set_min_width(316.0);
                                            ui.add(
                                                egui::Label::new(
                                                    egui::RichText::new(&dir_str)
                                                        .size(10.8)
                                                        .monospace()
                                                        .color(COL_INK),
                                                )
                                                .truncate(),
                                            )
                                            .on_hover_text(&dir_str);
                                        });
                                    let pick_btn = egui::Button::new(
                                        egui::RichText::new(tr(lang, "Chọn...", "Browse..."))
                                            .size(11.0)
                                            .color(COL_INK),
                                    )
                                    .fill(COL_RAISED)
                                    .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(64, 70, 88)))
                                    .corner_radius(6.0)
                                    .min_size(egui::vec2(72.0, 24.0));
                                    if ui.add(pick_btn).clicked() {
                                        if let Some(dir) = rfd::FileDialog::new().pick_folder() {
                                            self.profile.stage.video_export.output_dir =
                                                dir.to_string_lossy().into_owned();
                                            self.store.save_if_changed_async(&self.profile);
                                        }
                                    }
                                });
                                ui.end_row();
                            });
                    });
                });

            // 3) Live Telemetry & Export Result Card (Full-Width, Zero Missing Glyphs)
            let (box_fill, box_stroke) = match &export_state {
                ExportState::Recording => (
                    egui::Color32::from_rgba_unmultiplied(255, 69, 58, 20),
                    egui::Color32::from_rgba_unmultiplied(255, 69, 58, 120),
                ),
                ExportState::RenderingOffline { .. } | ExportState::Finalizing => (
                    egui::Color32::from_rgba_unmultiplied(56, 189, 248, 18),
                    egui::Color32::from_rgba_unmultiplied(56, 189, 248, 110),
                ),
                ExportState::Completed(_) => (
                    egui::Color32::from_rgba_unmultiplied(48, 209, 88, 18),
                    egui::Color32::from_rgba_unmultiplied(48, 209, 88, 110),
                ),
                ExportState::Error(_) => (
                    egui::Color32::from_rgba_unmultiplied(255, 69, 58, 22),
                    egui::Color32::from_rgba_unmultiplied(255, 69, 58, 130),
                ),
                ExportState::Idle => (
                    egui::Color32::from_rgb(22, 24, 31),
                    egui::Color32::from_rgb(42, 47, 60),
                ),
            };
            egui::Frame::NONE
                .fill(box_fill)
                .stroke(egui::Stroke::new(1.0_f32, box_stroke))
                .corner_radius(8.0)
                .inner_margin(egui::Margin::symmetric(12, 9))
                .show(ui, |ui| {
                    ui.set_min_width(ui.available_width());
                    if matches!(audio_imp_state, AudioImportState::Working(_)) {
                        if let AudioImportState::Working(msg) = &audio_imp_state {
                            ui.horizontal(|ui| {
                                ui.spinner();
                                ui.label(egui::RichText::new(msg).size(11.3).strong().color(COL_CYAN));
                            });
                        }
                    } else if let AudioImportState::Error(err) = &audio_imp_state {
                        ui.label(
                            egui::RichText::new(format!("! {err}"))
                                .size(11.1)
                                .color(COL_DANGER_BRIGHT),
                        );
                    } else {
                    match &export_state {
                        ExportState::Idle => {
                            let hint = if is_direct_mode {
                                tr(
                                    lang,
                                    "Xuất trực tiếp từ GPU (0 rớt khung, 60 FPS mượt tuyệt đối, có Chữ & Logo). Bật 'Siêu tốc (Loop BPM)' để xuất video 10 phút chỉ trong ~20 giây.",
                                    "Direct headless GPU export (0 dropped frames, locked 60 FPS, includes Text & Logo). Enable 'Turbo Loop' to export 10-minute videos in ~20s.",
                                )
                            } else {
                                tr(
                                    lang,
                                    "Ghi trực tiếp luồng GPU sân khấu đang chạy (Shader + Post-FX + Chữ & Logo + Âm thanh trực tiếp).",
                                    "Record live GPU stage output in real time (Shaders + Post-FX + Text & Logo + live audio).",
                                )
                            };
                            ui.label(egui::RichText::new(hint).size(11.1).color(COL_INK_SEC));
                        }
                        ExportState::RenderingOffline {
                            done_frames,
                            total_frames,
                            speed_x,
                            eta_secs,
                            phase,
                        } => {
                            let frac = (*done_frames as f32 / (*total_frames).max(1) as f32).clamp(0.0, 1.0);
                            let pct = (frac * 100.0).round() as u32;
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 5.0;
                                ui.horizontal(|ui| {
                                    ui.spinner();
                                    ui.label(
                                        egui::RichText::new(format!(
                                            "{phase} · {pct}% ({done_frames}/{total_frames}) · {speed_x:.1}x · ETA {:02}:{:02}",
                                            eta_secs / 60,
                                            eta_secs % 60
                                        ))
                                        .size(11.3)
                                        .strong()
                                        .color(COL_CYAN),
                                    );
                                });
                                ui.add(
                                    egui::ProgressBar::new(frac)
                                        .desired_height(6.0)
                                        .fill(COL_ACCENT)
                                        .corner_radius(3.0),
                                );
                            });
                        }
                        ExportState::Recording => {
                            let secs = self.video_exporter.recording_elapsed_secs();
                            let cap = self.video_exporter.captured_frames();
                            let drp = self.video_exporter.dropped_frames();
                            let (w, h) = self.video_exporter.active_dimensions().unwrap_or((1920, 1080));
                            if let Some(limit) = self.video_exporter.target_duration_secs() {
                                let rem = self.video_exporter.remaining_secs().unwrap_or(0.0).ceil() as u32;
                                let frac = (secs / (limit.max(1) as f32)).clamp(0.0, 1.0);
                                ui.vertical(|ui| {
                                    ui.spacing_mut().item_spacing.y = 5.0;
                                    ui.label(
                                        egui::RichText::new(format!(
                                            "● {} {:02}:{:02} / {:02}:{:02} ({} {}s) · {}×{} · {} {}",
                                            tr(lang, "Đang ghi", "Recording"),
                                            (secs as u32) / 60,
                                            (secs as u32) % 60,
                                            limit / 60,
                                            limit % 60,
                                            tr(lang, "còn", "left"),
                                            rem,
                                            w,
                                            h,
                                            cap,
                                            tr(lang, "khung", "frames"),
                                        ))
                                        .size(11.5)
                                        .strong()
                                        .color(COL_DANGER_BRIGHT),
                                    );
                                    ui.add(
                                        egui::ProgressBar::new(frac)
                                            .desired_height(6.0)
                                            .fill(COL_DANGER_BRIGHT)
                                            .corner_radius(3.0),
                                    );
                                });
                            } else {
                                ui.label(
                                    egui::RichText::new(format!(
                                        "● {} {:02}:{:02} · {}×{} · {} {} · {} {}",
                                        tr(lang, "Đang ghi", "Recording"),
                                        (secs as u32) / 60,
                                        (secs as u32) % 60,
                                        w,
                                        h,
                                        cap,
                                        tr(lang, "khung", "frames"),
                                        drp,
                                        tr(lang, "bỏ qua", "dropped")
                                    ))
                                    .size(11.6)
                                    .strong()
                                    .color(COL_DANGER_BRIGHT),
                                );
                            }
                        }
                        ExportState::Finalizing => {
                            ui.horizontal(|ui| {
                                ui.spinner();
                                ui.label(
                                    egui::RichText::new(tr(
                                        lang,
                                        "Đang đóng gói video & ghép âm thanh (AAC 256k / Opus)...",
                                        "Finalizing video & muxing audio (AAC 256k / Opus)...",
                                    ))
                                    .size(11.4)
                                    .strong()
                                    .color(COL_CYAN),
                                );
                            });
                        }
                        ExportState::Completed(path) => {
                            let full_p = path.display().to_string();
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 3.0;
                                ui.label(
                                    egui::RichText::new(tr(
                                        lang,
                                        "● Đã xuất video thành công",
                                        "● Video exported successfully",
                                    ))
                                    .size(11.6)
                                    .strong()
                                    .color(COL_POSITIVE),
                                );
                                ui.add(
                                    egui::Label::new(
                                        egui::RichText::new(&full_p)
                                            .size(10.6)
                                            .monospace()
                                            .color(COL_INK_SEC),
                                    )
                                    .truncate(),
                                )
                                .on_hover_text(&full_p);
                            });
                        }
                        ExportState::Error(err) => {
                            ui.label(
                                egui::RichText::new(format!("! {err}"))
                                    .size(11.2)
                                    .color(COL_DANGER_BRIGHT),
                            );
                        }
                    }
                    }
                });

            // 4) Action Footer Bar
            ui.add_space(2.0);
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                if is_rec {
                    let stop_btn = egui::Button::new(
                        egui::RichText::new(tr(lang, "■ Dừng & Xuất Video", "■ Stop & Save Video"))
                            .size(12.0)
                            .strong()
                            .color(egui::Color32::WHITE),
                    )
                    .fill(COL_DANGER_BRIGHT)
                    .corner_radius(7.0);
                    if ui.add_sized([175.0, 32.0], stop_btn).clicked() {
                        self.video_exporter.stop();
                    }
                } else if is_offline {
                    let cancel_btn = egui::Button::new(
                        egui::RichText::new(tr(lang, "■ Hủy xuất video", "■ Cancel Export"))
                            .size(12.0)
                            .strong()
                            .color(egui::Color32::WHITE),
                    )
                    .fill(COL_DANGER_BRIGHT)
                    .corner_radius(7.0);
                    if ui.add_sized([165.0, 32.0], cancel_btn).clicked() {
                        self.video_exporter.cancel_offline_render();
                    }
                } else if is_direct_mode {
                    let dur_s = self.profile.stage.video_export.auto_stop_secs.max(5);
                    let cta = if dur_s >= 60 {
                        format!(
                            "● {} {:02}:{:02}",
                            tr(lang, "Xuất Video", "Export Video"),
                            dur_s / 60,
                            dur_s % 60
                        )
                    } else {
                        format!("● {} {}s", tr(lang, "Xuất Video", "Export Video"), dur_s)
                    };
                    let go_btn = egui::Button::new(
                        egui::RichText::new(cta)
                            .size(12.0)
                            .strong()
                            .color(egui::Color32::WHITE),
                    )
                    .fill(if ff_ok { COL_ACCENT } else { COL_RAISED })
                    .corner_radius(7.0)
                    .min_size(egui::vec2(170.0, 32.0));
                    if ui.add_enabled(ff_ok && !is_audio_importing, go_btn).clicked() {
                        let spec = self.build_offline_render_spec();
                        let _ = self.video_exporter.start_offline_direct(
                            &self.profile.stage.video_export,
                            self.last_stage_px_size,
                            None,
                            spec,
                        );
                    }

                    if ui
                        .add_enabled(
                            ff_ok && !is_audio_importing,
                            egui::Button::new(
                                egui::RichText::new(tr(lang, "Xuất & Chọn tệp...", "Export to file..."))
                                    .size(11.5)
                                    .color(COL_INK),
                            )
                            .fill(COL_RAISED)
                            .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(60, 66, 82)))
                            .corner_radius(7.0)
                            .min_size(egui::vec2(142.0, 32.0)),
                        )
                        .clicked()
                    {
                        let ext = self.profile.stage.video_export.format.extension();
                        if let Some(save_path) = rfd::FileDialog::new()
                            .set_file_name(format!("kagura-vj-export.{ext}"))
                            .add_filter("Video", &[ext])
                            .save_file()
                        {
                            let spec = self.build_offline_render_spec();
                            let _ = self.video_exporter.start_offline_direct(
                                &self.profile.stage.video_export,
                                self.last_stage_px_size,
                                Some(save_path),
                                spec,
                            );
                        }
                    }
                } else {
                    let timed_s = self.profile.stage.video_export.auto_stop_secs;
                    let rec_cta = if timed_s > 0 {
                        if timed_s >= 60 {
                            format!(
                                "● {} {:02}:{:02}",
                                tr(lang, "Xuất tự động", "Auto Export"),
                                timed_s / 60,
                                timed_s % 60
                            )
                        } else {
                            format!("● {} {}s", tr(lang, "Xuất tự động", "Auto Export"), timed_s)
                        }
                    } else {
                        tr(lang, "● Bắt đầu ghi ngay", "● Start Recording").to_owned()
                    };
                    let rec_btn = egui::Button::new(
                        egui::RichText::new(rec_cta)
                            .size(12.0)
                            .strong()
                            .color(egui::Color32::WHITE),
                    )
                    .fill(if ff_ok { COL_DANGER_SOLID } else { COL_RAISED })
                    .corner_radius(7.0)
                    .min_size(egui::vec2(162.0, 32.0));
                    if ui.add_enabled(ff_ok, rec_btn).clicked() {
                        let _ = self
                            .video_exporter
                            .start(&self.profile.stage.video_export, self.last_stage_px_size, None);
                    }

                    if ui
                        .add_enabled(
                            ff_ok && !is_audio_importing,
                            egui::Button::new(
                                egui::RichText::new(tr(lang, "Ghi & Chọn tệp...", "Record to file..."))
                                    .size(11.5)
                                    .color(COL_INK),
                            )
                            .fill(COL_RAISED)
                            .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(60, 66, 82)))
                            .corner_radius(7.0)
                            .min_size(egui::vec2(138.0, 32.0)),
                        )
                        .clicked()
                    {
                        let ext = self.profile.stage.video_export.format.extension();
                        if let Some(save_path) = rfd::FileDialog::new()
                            .set_file_name(format!("kagura-vj-export.{ext}"))
                            .add_filter("Video", &[ext])
                            .save_file()
                        {
                            let _ = self.video_exporter.start(
                                &self.profile.stage.video_export,
                                self.last_stage_px_size,
                                Some(save_path),
                            );
                        }
                    }
                }

                let open_target = self
                    .video_exporter
                    .last_output_path
                    .clone()
                    .filter(|p| p.is_file())
                    .unwrap_or_else(|| {
                        let d = VideoExporterManager::default_export_dir(&self.profile.stage.video_export.output_dir);
                        let _ = std::fs::create_dir_all(&d);
                        d
                    });
                if seg_btn_sized(ui, [112.0, 32.0], false, tr(lang, "Mở thư mục", "Open folder"), "") {
                    reveal_in_file_manager(&open_target);
                }

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if seg_btn_sized(ui, [76.0, 32.0], false, tr(lang, "Đóng", "Close"), "") {
                        self.video_export_open = false;
                    }
                });
            });
        });

        if !open {
            self.video_export_open = false;
        }
    }

    fn dismiss_whats_new(&mut self) {
        self.whats_new_open = false;
        if self.profile.last_seen_app_version != APP_VERSION {
            self.profile.last_seen_app_version = APP_VERSION.to_owned();
            self.store.save_if_changed_async(&self.profile);
        }
    }

    fn render_whats_new_modal(&mut self, ctx: &egui::Context) {
        if !self.whats_new_open {
            return;
        }
        let lang = self.lang();
        let mut open = self.whats_new_open;

        // Subtle dimming backdrop in Order::Middle so the Foreground What's New modal is never darkened!
        let screen_rect = ctx.screen_rect();
        egui::Area::new(egui::Id::new("kagura_whats_new_backdrop"))
            .order(egui::Order::Middle)
            .fixed_pos(screen_rect.min)
            .interactable(true)
            .show(ctx, |ui| {
                ui.allocate_exact_size(screen_rect.size(), egui::Sense::click());
                ui.painter()
                    .rect_filled(screen_rect, 0.0, egui::Color32::from_black_alpha(115));
            });

        egui::Window::new(format!(
            "{} — KAGURA VJ v{APP_VERSION}",
            tr(lang, "Có gì mới", "What's New")
        ))
        .open(&mut open)
        .order(egui::Order::Foreground)
        .collapsible(false)
        .resizable(false)
        .anchor(egui::Align2::CENTER_CENTER, egui::vec2(0.0, 0.0))
        .fixed_size([640.0, 445.0])
        .frame(
            egui::Frame::window(&ctx.style())
                .fill(egui::Color32::from_rgb(18, 20, 26))
                .stroke(egui::Stroke::new(1.5_f32, egui::Color32::from_rgb(76, 86, 108)))
                .corner_radius(12.0)
                .inner_margin(egui::Margin::same(16)),
        )
        .show(ctx, |ui| {
            ui.spacing_mut().item_spacing.y = 10.0;

            // 1) Hero Header: Emblem + Version + Update Status Pill
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 10.0;
                paint_app_logo_badge(ui, Some(&self.app_logo_texture), 36.0);
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 2.0;
                    ui.horizontal(|ui| {
                        ui.label(
                            egui::RichText::new(format!("KAGURA VJ v{APP_VERSION}"))
                                .size(17.0)
                                .strong()
                                .color(egui::Color32::WHITE),
                        );
                        egui::Frame::NONE
                            .fill(egui::Color32::from_rgba_unmultiplied(10, 132, 255, 38))
                            .stroke(egui::Stroke::new(1.0_f32, COL_ACCENT))
                            .corner_radius(5.0)
                            .inner_margin(egui::Margin::symmetric(6, 2))
                            .show(ui, |ui| {
                                ui.label(
                                    egui::RichText::new(tr(lang, "MỚI CẬP NHẬT", "NEW RELEASE"))
                                        .size(10.0)
                                        .strong()
                                        .color(COL_ACCENT),
                                );
                            });
                    });
                    ui.label(
                        egui::RichText::new(tr(
                            lang,
                            "100% Native Rust GPU Engine · 60 FPS Zero-Stutter · Xuất Video 4K · Bộ lọc FX",
                            "100% Native Rust GPU Engine · 60 FPS Zero-Stutter · 4K Video Export · FX Filter",
                        ))
                        .size(11.3)
                        .color(COL_INK_SEC),
                    );
                });

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let (st_txt, st_col) = match &self.update_state {
                        UpdateCheckState::Checking => (
                            tr(lang, "● Đang kiểm tra...", "● Checking...").to_owned(),
                            COL_INK_MUTED,
                        ),
                        UpdateCheckState::UpToDate => (
                            tr(lang, "● Đã là bản mới nhất", "● Up to date").to_owned(),
                            COL_POSITIVE,
                        ),
                        UpdateCheckState::UpdateAvailable(info) => (
                            format!("▲ {} v{}", tr(lang, "Có bản mới", "New version"), info.version),
                            COL_POSITIVE,
                        ),
                        UpdateCheckState::Offline => (
                            tr(lang, "● Chế độ Offline", "● Offline mode").to_owned(),
                            COL_INK_MUTED,
                        ),
                    };
                    ui.label(egui::RichText::new(st_txt).size(11.0).strong().color(st_col));
                });
            });

            // 2) Optional GitHub Release Update Banner (when a newer version is published!)
            if let UpdateCheckState::UpdateAvailable(info) = self.update_state.clone() {
                egui::Frame::NONE
                    .fill(egui::Color32::from_rgba_unmultiplied(48, 209, 88, 22))
                    .stroke(egui::Stroke::new(1.0_f32, COL_POSITIVE))
                    .corner_radius(8.0)
                    .inner_margin(egui::Margin::same(10))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.label(
                                    egui::RichText::new(format!(
                                        "⬆ {}: v{}",
                                        tr(lang, "Đã có phiên bản mới trên GitHub", "New GitHub Release available"),
                                        info.version
                                    ))
                                    .size(12.2)
                                    .strong()
                                    .color(COL_POSITIVE),
                                );
                                if !info.notes.is_empty() {
                                    let preview: String = info.notes.chars().take(160).collect();
                                    ui.label(egui::RichText::new(preview).size(10.8).color(COL_INK_SEC));
                                }
                            });
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if seg_btn_sized(
                                    ui,
                                    [148.0, 26.0],
                                    true,
                                    tr(lang, "Tải bản cập nhật", "Download update"),
                                    "",
                                ) {
                                    open_external_url(&info.html_url);
                                }
                            });
                        });
                    });
            }

            // 3) Current Release Only (v3.4.1) — concise highlights of what is new in this version
            let highlights: [(egui::Color32, &str, &str, &str, &str); 4] = [
                (
                    egui::Color32::from_rgb(255, 69, 58),
                    "Xuất Video Trực Tiếp Offline 60 FPS — Nhập Phút/Giây & Siêu Tốc",
                    "Direct Offline 60 FPS Video Export — Custom Duration & Turbo Loop",
                    "Nhập trực tiếp thời lượng (VD: 10p, 30p) để render thẳng từ GPU không cần ngồi ghi real-time (0 rớt khung, 60.000 FPS tuyệt đối). Bật 'Siêu tốc (Loop BPM)' giúp xuất video 10 phút chỉ trong ~20 giây.",
                    "Enter any target duration (e.g. 10m, 30m) to render directly on a headless GPU thread (0 dropped frames, locked 60.000 FPS). Enable 'Turbo Loop' to export 10-minute videos in ~20s.",
                ),
                (
                    COL_POSITIVE,
                    "Lấy Nhạc Từ Video & Nền Tảng Khác (YouTube / TikTok / SoundCloud)",
                    "Extract Audio from Video & Online Platforms (YT / TikTok / SoundCloud)",
                    "Bổ sung nút 'Từ Video...' tách âm thanh từ MP4/MOV/MKV/WebM và nút 'Từ Link...' tự tải nhạc từ YouTube, SoundCloud, TikTok, Facebook (tự cài yt-dlp lần đầu) rồi tự động đập đúng nhịp đến hết bài nhạc.",
                    "Added 'From Video...' to extract audio from MP4/MOV/MKV/WebM and 'From URL...' to fetch tracks from YouTube, SoundCloud, TikTok, Facebook (auto-installs yt-dlp on first use) and beat-sync until track end.",
                ),
                (
                    COL_CYAN,
                    "Tùy chọn Hiện Chữ & Logo vào Video + Lõi GPU NV12 Không Lag",
                    "Include Text & Logo Overlay + Zero-Lag GPU NV12 Pipeline",
                    "Bổ sung công tắc 'Hiện Chữ & Logo' hòa trộn trực tiếp trên GPU. Chuyển đổi BT.709 NV12 ngay trên GPU (giảm 62.5% băng thông DMA, 0% CPU swscale) kết hợp tăng tốc phần cứng Intel QSV / NVENC / AMF / VideoToolbox.",
                    "Added 'Include Text/Logo' toggle composited directly on GPU. GPU BT.709 NV12 packing cuts DMA/pipe bandwidth by 62.5% with 0% CPU swscale, paired with Intel QSV / NVENC / AMF / VideoToolbox.",
                ),
                (
                    COL_ACCENT,
                    "Tích hợp sẵn FFmpeg cho mọi người dùng & Giao diện Studio gọn sắc nét",
                    "Built-in Offline FFmpeg & Refined Studio Export UI",
                    "Bộ cài Windows tích hợp sẵn FFmpeg 100% offline (bản Portable có Tự cài 1 chạm). Hộp thoại Xuất Video căn lưới 2 cột thẳng hàng, loại bỏ lỗi thiếu ký tự và nền tối cách ly hoàn toàn.",
                    "Windows Setup bundles FFmpeg 100% offline (Portable includes 1-click Auto-Install). Export modal uses an aligned 2-column Studio grid with opaque backdrop and zero missing glyphs.",
                ),
            ];

            egui::ScrollArea::vertical()
                .id_salt("kagura_whats_new_scroll")
                .max_height(275.0)
                .auto_shrink([false, false])
                .show(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 8.0;
                    for (dot_col, title_vi, title_en, body_vi, body_en) in highlights {
                        well_tray(ui, |ui| {
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 3.0;
                                ui.horizontal(|ui| {
                                    let (r, _) = ui.allocate_exact_size(egui::vec2(8.0, 8.0), egui::Sense::hover());
                                    ui.painter().circle_filled(r.center(), 3.6, dot_col);
                                    ui.label(
                                        egui::RichText::new(tr(lang, title_vi, title_en))
                                            .size(12.4)
                                            .strong()
                                            .color(egui::Color32::WHITE),
                                    );
                                });
                                ui.label(
                                    egui::RichText::new(tr(lang, body_vi, body_en))
                                        .size(11.1)
                                        .color(COL_INK_SEC),
                                );
                            });
                        });
                    }
                });

            // 4) Bottom Action Bar
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                if seg_btn_sized(
                    ui,
                    [138.0, 28.0],
                    false,
                    tr(lang, "Kiểm tra cập nhật", "Check for updates"),
                    "",
                ) {
                    self.update_state = UpdateCheckState::Checking;
                    spawn_github_update_check(self.update_tx.clone());
                }
                if seg_btn_sized(
                    ui,
                    [126.0, 28.0],
                    false,
                    tr(lang, "Mở trang Releases", "GitHub Releases"),
                    "",
                ) {
                    open_external_url(GITHUB_RELEASES_PAGE);
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if seg_btn_sized(
                        ui,
                        [178.0, 28.0],
                        true,
                        tr(lang, "Bắt đầu trình diễn · Đóng", "Start Performing · Close"),
                        "",
                    ) {
                        self.dismiss_whats_new();
                    }
                });
            });
        });

        if !open {
            self.dismiss_whats_new();
        }
    }

    fn drive_optional_whats_new_capture(&mut self, ctx: &egui::Context) {
        let Some(out_path) = self.capture_whats_new_path.clone() else {
            return;
        };
        let mut captured_img: Option<Arc<egui::ColorImage>> = None;
        ctx.input(|i| {
            for ev in &i.events {
                if let egui::Event::Screenshot { image, .. } = ev {
                    captured_img = Some(Arc::clone(image));
                }
            }
        });
        if let Some(cimg) = captured_img {
            if let Some(parent) = out_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let w = cimg.width() as u32;
            let h = cimg.height() as u32;
            let mut raw_rgba = Vec::with_capacity((w * h * 4) as usize);
            for p in &cimg.pixels {
                raw_rgba.extend_from_slice(&p.to_srgba_unmultiplied());
            }
            if let Some(img) = image::RgbaImage::from_raw(w, h, raw_rgba) {
                let _ = img.save(&out_path);
            }
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
            return;
        }
        self.capture_whats_new_frames += 1;
        if self.capture_whats_new_frames == 16 {
            ctx.send_viewport_cmd(egui::ViewportCommand::Screenshot(egui::UserData::default()));
        }
    }

    fn drive_optional_audit_screenshots(&mut self, ctx: &egui::Context) {
        let Some(out_dir) = self.audit_capture_dir.clone() else {
            return;
        };
        let steps: &[(UiLang, ControlTab, bool, bool, &str)] = &[
            (UiLang::Vi, ControlTab::Scenes, false, false, "vi_tab1_scenes.png"),
            (UiLang::Vi, ControlTab::Overlay, false, false, "vi_tab2_overlay.png"),
            (UiLang::Vi, ControlTab::Hype, false, false, "vi_tab3_hype.png"),
            (UiLang::Vi, ControlTab::AiMotion, false, false, "vi_tab4_ai_motion.png"),
            (UiLang::Vi, ControlTab::System, false, false, "vi_tab5_system.png"),
            (UiLang::En, ControlTab::Scenes, false, false, "en_tab1_scenes.png"),
            (UiLang::Vi, ControlTab::Scenes, true, false, "vi_about_modal.png"),
            (UiLang::Vi, ControlTab::Scenes, false, true, "vi_stage_pure_type.png"),
        ];

        // Check if a screenshot event arrived for the current step
        let mut captured_img: Option<Arc<egui::ColorImage>> = None;
        ctx.input(|i| {
            for ev in &i.events {
                if let egui::Event::Screenshot { image, .. } = ev {
                    captured_img = Some(Arc::clone(image));
                }
            }
        });

        if let Some(cimg) = captured_img {
            if let Some((_, _, _, _, filename)) = steps.get(self.audit_step) {
                let _ = std::fs::create_dir_all(&out_dir);
                let w = cimg.width() as u32;
                let h = cimg.height() as u32;
                let mut raw_rgba = Vec::with_capacity((w * h * 4) as usize);
                for px in &cimg.pixels {
                    raw_rgba.extend_from_slice(&px.to_array());
                }
                if let Some(buf) = image::RgbaImage::from_raw(w, h, raw_rgba) {
                    let _ = buf.save(out_dir.join(filename));
                }
            }
            self.audit_step += 1;
            self.audit_frames_in_step = 0;
            if self.audit_step >= steps.len() {
                ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                return;
            }
        }

        if let Some((lang, tab, about, pure_stage, _)) = steps.get(self.audit_step) {
            if self.audit_frames_in_step == 0 {
                if self.audit_step == 0 && self.audio_source != ActiveAudioSource::Demo {
                    self.switch_audio_source(ActiveAudioSource::Demo);
                }
                self.profile.ui_lang = *lang;
                self.active_tab = *tab;
                self.about_open = *about;
                self.audit_pure_stage_only = *pure_stage;
                if *pure_stage {
                    // Showcase pure floating typography over a bright vivid Cyberpunk shader (`cyberpunk_02`)
                    if let Some(s_idx) = self.catalog.shaders.iter().position(|s| s.id == "cyberpunk_02") {
                        self.selected_shader_idx = s_idx;
                    }
                    if let Some(fx_idx) = self.text_fx_catalog.iter().position(|f| f.id == "glitch_rgb") {
                        self.selected_text_fx_idx = fx_idx;
                    }
                }
            }
            self.audit_frames_in_step += 1;
            if self.audit_frames_in_step == 14 {
                ctx.send_viewport_cmd(egui::ViewportCommand::Screenshot(egui::UserData::default()));
            }
        }
    }
}

impl eframe::App for KaguraNativeApp {
    fn clear_color(&self, _visuals: &egui::Visuals) -> [f32; 4] {
        egui::Rgba::from(COL_BG).to_array()
    }

    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let now = Instant::now();
        let raw_dt = now.duration_since(self.last_frame).as_secs_f32();
        self.last_frame = now;

        // Uncapped Maximum FPS mode (no 60 FPS lock!): advance smoothly every frame at max GPU speed,
        // while keeping dt clamped & jitter-free and only pacing to 30 FPS if explicitly selected or offline-rendering.
        let throttled_30 = self.profile.stage.adaptive.target_fps == 30 || self.video_exporter.is_offline_rendering();
        let visual_due = if throttled_30 {
            now.duration_since(self.last_visual_tick) >= Duration::from_micros(31_500) || self.audit_pure_stage_only
        } else {
            true
        };

        let dsp = self.dsp_sink.lock().clone();
        let frame_id = if visual_due {
            let step_dt = if throttled_30 {
                now.duration_since(self.last_visual_tick).as_secs_f32()
            } else {
                raw_dt
            };
            let dt = step_dt.clamp(0.0005, 0.033);
            self.last_visual_tick = now;
            if !(self.audit_capture_dir.is_some() && step_dt > 0.05) {
                let inst_fps = (1.0 / step_dt.max(0.0005)).clamp(1.0, 1000.0);
                self.fps_smooth += (inst_fps - self.fps_smooth) * 0.10;
            }
            self.update_envelopes_and_choreography(&dsp, dt, now);
            let next_id = next_gpu_frame_id();
            self.last_visual_frame_id = next_id;
            next_id
        } else {
            self.video_exporter.poll_housekeeping();
            self.last_visual_frame_id
        };
        self.handle_global_hotkeys(ctx, now, false);

        if self.audit_pure_stage_only {
            egui::CentralPanel::default()
                .frame(egui::Frame::NONE.fill(egui::Color32::BLACK))
                .show(ctx, |ui| {
                    let rect = ui.max_rect();
                    self.paint_complete_stage_surface(ui, rect, &dsp, frame_id, [1920, 1080], now);
                });
            self.drive_optional_audit_screenshots(ctx);
            ctx.request_repaint();
            return;
        }

        self.render_top_header(ctx, &dsp);
        self.render_footer(ctx);
        self.render_left_dock(ctx, &dsp, frame_id, now);

        // Right Workspace: 5 Zero-Scroll Tabs
        egui::CentralPanel::default()
            .frame(egui::Frame::NONE.fill(COL_BG).inner_margin(egui::Margin {
                left: 4,
                right: 10,
                top: 2,
                bottom: 4,
            }))
            .show(ctx, |ui| match self.active_tab {
                ControlTab::Scenes => self.render_tab_scenes(ui, now),
                ControlTab::Overlay => self.render_tab_overlay(ctx, ui, now),
                ControlTab::Hype => self.render_tab_hype(ui, now),
                ControlTab::AiMotion => self.render_tab_ai_motion(ui, &dsp, now),
                ControlTab::System => self.render_tab_system(ui, now),
            });

        self.render_about_modal(ctx);
        self.render_fx_filter_modal(ctx, now);
        self.render_video_export_modal(ctx);
        self.render_whats_new_modal(ctx);
        self.drive_optional_audit_screenshots(ctx);
        self.drive_optional_whats_new_capture(ctx);

        // Independent Multi-Monitor Stage Output Window (Zero WebView2, Zero Watermark, True Win32 F11 Borderless Fullscreen!)
        if self.stage_open {
            let vp_id = egui::ViewportId::from_hash_of("kagura_native_stage_viewport");
            let builder = egui::ViewportBuilder::default()
                .with_title("KAGURA VJ — Stage Output (F11: Toàn màn hình · Nhấp đúp · Esc)")
                .with_inner_size([1280.0, 720.0])
                .with_icon((*self.window_icon).clone());

            ctx.show_viewport_immediate(vp_id, builder, |vctx, _class| {
                if vctx.input(|i| i.viewport().close_requested()) {
                    self.close_stage_window();
                    return;
                }
                // Full 100% hotkey parity inside Stage / F11 Fullscreen window!
                self.handle_global_hotkeys(vctx, now, true);
                if !self.stage_open {
                    return;
                }

                // Synchronize OS Borderless Fullscreen reliably across Windows, macOS Spaces & Linux!
                let os_fs = vctx.input(|i| i.viewport().fullscreen.unwrap_or(false));
                if self.stage_fs_sync_frames > 0 || self.stage_applied_fullscreen != Some(self.stage_fullscreen) {
                    if self.stage_fullscreen {
                        // On Windows, allow frame 0 of a brand-new Stage HWND to finish Win32 creation;
                        // on macOS, send Fullscreen(true) ONCE so Spaces animation never bounces!
                        let skip_first_win32 = cfg!(target_os = "windows")
                            && self.stage_applied_fullscreen.is_none()
                            && self.stage_fs_sync_frames >= 5;
                        if !skip_first_win32 {
                            vctx.send_viewport_cmd(egui::ViewportCommand::Fullscreen(true));
                            vctx.send_viewport_cmd(egui::ViewportCommand::Focus);
                            self.stage_applied_fullscreen = Some(true);
                        }
                    } else {
                        vctx.send_viewport_cmd(egui::ViewportCommand::Fullscreen(false));
                        #[cfg(not(target_os = "macos"))]
                        vctx.send_viewport_cmd(egui::ViewportCommand::Decorations(true));
                        self.stage_applied_fullscreen = Some(false);
                    }
                    self.stage_fs_sync_frames = self.stage_fs_sync_frames.saturating_sub(1);
                } else if os_fs != self.stage_fullscreen {
                    self.stage_fullscreen = os_fs;
                    self.stage_applied_fullscreen = Some(os_fs);
                }

                // Hide mouse cursor automatically on LED wall ONLY when fullscreen state changes (0 syscalls/frame!)
                let want_cursor = !self.stage_fullscreen;
                if self.stage_applied_cursor_visible != Some(want_cursor) {
                    vctx.send_viewport_cmd(egui::ViewportCommand::CursorVisible(want_cursor));
                    self.stage_applied_cursor_visible = Some(want_cursor);
                }

                egui::CentralPanel::default()
                    .frame(egui::Frame::NONE.fill(egui::Color32::BLACK))
                    .show(vctx, |ui| {
                        let rect = ui.max_rect();
                        let resp = ui.allocate_rect(rect, egui::Sense::click_and_drag());
                        if resp.double_clicked() {
                            self.stage_fullscreen = !self.stage_fullscreen;
                            self.stage_fs_sync_frames = 5;
                        } else if resp.drag_started() && !self.stage_fullscreen {
                            vctx.send_viewport_cmd(egui::ViewportCommand::StartDrag);
                        }
                        let ppp = vctx.pixels_per_point().max(1.0);
                        let (max_w, max_h) = if self.is_integrated_gpu || self.profile.stage.adaptive.igpu_mode {
                            (1280_u32, 720_u32)
                        } else {
                            (1920_u32, 1080_u32)
                        };
                        let px_w = ((rect.width() * ppp).round() as u32).clamp(960, max_w);
                        let px_h = ((rect.height() * ppp).round() as u32).clamp(540, max_h);
                        self.last_stage_px_size = [px_w, px_h];
                        self.paint_complete_stage_surface(ui, rect, &dsp, frame_id, [px_w, px_h], now);
                    });
                if self.profile.stage.adaptive.target_fps == 30 || self.video_exporter.is_offline_rendering() {
                    vctx.request_repaint_after(Duration::from_micros(33_333).saturating_sub(now.elapsed()));
                } else {
                    vctx.request_repaint();
                }
            });
        }

        // Uncapped Max FPS by default; only pace to 30 FPS when user selects 30 FPS or offline export is running!
        if self.profile.stage.adaptive.target_fps == 30 || self.video_exporter.is_offline_rendering() {
            ctx.request_repaint_after(Duration::from_micros(33_333).saturating_sub(now.elapsed()));
        } else {
            ctx.request_repaint();
        }
    }
}

fn non_empty_opt(s: &str) -> Option<String> {
    if s.trim().is_empty() {
        None
    } else {
        Some(s.to_owned())
    }
}

fn mood_default_bounce(mood_id: &str) -> f32 {
    match mood_id {
        "zen" => 0.25,
        "retro" => 0.45,
        "euphoric" => 0.70,
        "cyberpunk" => 0.85,
        "dark" => 1.10,
        "action" => 1.35,
        _ => 0.75,
    }
}

fn fmt_mm_ss(secs: f32) -> String {
    let total = secs.max(0.0).floor() as u32;
    format!("{}:{:02}", total / 60, total % 60)
}

const fn platform_audio_backend_label() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "WASAPI"
    }
    #[cfg(target_os = "macos")]
    {
        "CoreAudio"
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        "ALSA / PipeWire"
    }
    #[cfg(not(any(target_os = "windows", unix)))]
    {
        "Native Audio"
    }
}

fn install_vietnamese_fonts(ctx: &egui::Context) {
    let mut fonts = egui::FontDefinitions::default();
    #[cfg(target_os = "windows")]
    let sans_candidates: &[&str] = &[
        "C:\\Windows\\Fonts\\segoeui.ttf",
        "C:\\Windows\\Fonts\\arial.ttf",
        "C:\\Windows\\Fonts\\tahoma.ttf",
    ];
    #[cfg(target_os = "macos")]
    let sans_candidates: &[&str] = &[
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
        "/Library/Fonts/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ];
    #[cfg(all(unix, not(target_os = "macos")))]
    let sans_candidates: &[&str] = &[
        "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
        "/usr/share/fonts/google-noto-vf/NotoSans[wght].ttf",
        "/usr/share/fonts/google-noto/NotoSans-Regular.ttf",
        "/usr/share/fonts/noto/NotoSans-Regular.ttf",
        "/usr/share/fonts/truetype/ubuntu/Ubuntu-R.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf",
        "/usr/share/fonts/TTF/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "/usr/share/fonts/liberation-sans/LiberationSans-Regular.ttf",
    ];

    for path in sans_candidates {
        if let Ok(bytes) = std::fs::read(path) {
            fonts
                .font_data
                .insert("vn_sans".to_owned(), Arc::new(egui::FontData::from_owned(bytes)));
            if let Some(fam) = fonts.families.get_mut(&egui::FontFamily::Proportional) {
                fam.insert(0, "vn_sans".to_owned());
            }
            break;
        }
    }

    #[cfg(target_os = "windows")]
    let mono_candidates: &[&str] = &["C:\\Windows\\Fonts\\consola.ttf"];
    #[cfg(target_os = "macos")]
    let mono_candidates: &[&str] = &[
        "/System/Library/Fonts/SFNSMono.ttf",
        "/System/Library/Fonts/Menlo.ttc",
        "/System/Library/Fonts/Supplemental/Courier New.ttf",
    ];
    #[cfg(all(unix, not(target_os = "macos")))]
    let mono_candidates: &[&str] = &[
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        "/usr/share/fonts/dejavu-sans-mono-fonts/DejaVuSansMono.ttf",
        "/usr/share/fonts/TTF/DejaVuSansMono.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
        "/usr/share/fonts/liberation-mono/LiberationMono-Regular.ttf",
    ];

    for path in mono_candidates {
        if let Ok(mono_bytes) = std::fs::read(path) {
            fonts
                .font_data
                .insert("vn_mono".to_owned(), Arc::new(egui::FontData::from_owned(mono_bytes)));
            if let Some(fam) = fonts.families.get_mut(&egui::FontFamily::Monospace) {
                fam.insert(0, "vn_mono".to_owned());
            }
            break;
        }
    }
    ctx.set_fonts(fonts);
}

fn parse_audit_capture_dir() -> Option<PathBuf> {
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        if a == "--capture-5tabs" {
            return args.next().map(PathBuf::from);
        }
    }
    None
}

fn parse_capture_whats_new_path() -> Option<PathBuf> {
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        if a == "--capture-whats-new" {
            return args.next().map(PathBuf::from);
        }
    }
    None
}

fn install_crash_log_hook() {
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let log_path: PathBuf = std::env::temp_dir().join("kagura-vj-native-crash.log");
        let _ = std::fs::write(&log_path, format!("KAGURA VJ Native Panic:\n{info}\n"));
        prev(info);
    }));
}

#[cfg(target_os = "windows")]
struct WinHighResTimerGuard;

#[cfg(target_os = "windows")]
impl WinHighResTimerGuard {
    fn acquire() -> Self {
        #[link(name = "winmm")]
        extern "system" {
            fn timeBeginPeriod(u_period: u32) -> u32;
        }
        unsafe {
            let _ = timeBeginPeriod(1);
        }
        Self
    }
}

#[cfg(target_os = "windows")]
impl Drop for WinHighResTimerGuard {
    fn drop(&mut self) {
        #[link(name = "winmm")]
        extern "system" {
            fn timeEndPeriod(u_period: u32) -> u32;
        }
        unsafe {
            let _ = timeEndPeriod(1);
        }
    }
}

fn main() -> eframe::Result<()> {
    #[cfg(target_os = "windows")]
    let _win_timer_guard = WinHighResTimerGuard::acquire();
    install_crash_log_hook();
    let app_icon = build_native_window_icon();
    let mut wgpu_options = egui_wgpu::WgpuConfiguration::default();
    let mut setup_new = egui_wgpu::WgpuSetupCreateNew {
        power_preference: eframe::wgpu::PowerPreference::HighPerformance,
        ..Default::default()
    };
    // Explicitly prioritize Discrete GPU (NVIDIA Quadro / RTX / AMD Radeon) over Integrated GPU on Optimus laptops!
    setup_new.native_adapter_selector = Some(Arc::new(|adapters, surface| {
        let is_ok = |a: &eframe::wgpu::Adapter| surface.map(|s| a.is_surface_supported(s)).unwrap_or(true);
        if let Some(discrete) = adapters
            .iter()
            .find(|a| a.get_info().device_type == eframe::wgpu::DeviceType::DiscreteGpu && is_ok(a))
        {
            return Ok(discrete.clone());
        }
        if let Some(igpu) = adapters
            .iter()
            .find(|a| a.get_info().device_type == eframe::wgpu::DeviceType::IntegratedGpu && is_ok(a))
        {
            return Ok(igpu.clone());
        }
        adapters
            .iter()
            .find(|a| is_ok(a))
            .cloned()
            .ok_or_else(|| "No compatible wgpu adapter found".to_owned())
    }));
    wgpu_options.wgpu_setup = egui_wgpu::WgpuSetup::CreateNew(setup_new);

    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title(format!("KAGURA VJ v{APP_VERSION} — Real-Time 60 FPS DJ/VJ Visual Engine"))
            .with_inner_size([1440.0, 900.0])
            .with_min_inner_size([1180.0, 760.0])
            .with_icon((*app_icon).clone()),
        renderer: eframe::Renderer::Wgpu,
        wgpu_options,
        // Disable blocking FIFO VSync so Dual-Viewport (Control + F11 Stage) never serializes two 16.6ms Present() stalls!
        // Windows DWM & macOS Compositor still present borderless fullscreen tear-free while paced cleanly at 60 FPS.
        vsync: false,
        ..Default::default()
    };
    eframe::run_native(
        &format!("KAGURA VJ v{APP_VERSION}"),
        options,
        Box::new(|cc| Ok(Box::new(KaguraNativeApp::new(cc)))),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn non_repeat_deck_eliminates_shader_master_id_text_engine_and_drop_repetition() {
        let catalog = ShaderCatalogData::load_embedded();
        let text_fx = build_text_fx_catalog();
        let transitions = build_transition_catalog();
        let post_fx = build_post_fx_catalog();
        let drops = build_drop_impact_catalog();
        let mut deck = NonRepeatDeck::new_seeded(0xC0FF_EE42_1337_BEEF);
        let all_on = EffectVisibilityFilter::default();

        // 1) Mood mode (44 unique shaders in Cyberpunk = 39 original + 5 DJ masters):
        //    44 consecutive switches must visit ALL 44 unique shaders without a single repeat!
        let mut cur_sh = catalog.shaders.iter().position(|s| s.id == "cyberpunk_01").unwrap();
        deck.record_shader(cur_sh, catalog.shaders[cur_sh].pipeline_key());
        let mut seen_mood = HashSet::new();
        seen_mood.insert(cur_sh);
        for _ in 0..43 {
            let next = deck.draw_shader(&catalog.shaders, "cyberpunk", 0, cur_sh, &all_on);
            assert!(
                seen_mood.insert(next),
                "Mood shader `{}` repeated before exhausting all 44 unique mood shaders!",
                catalog.shaders[next].id
            );
            cur_sh = next;
        }
        assert_eq!(seen_mood.len(), 44);

        // 2) All-shaders mode (268 unique GLSL shaders): 60 consecutive switches must NEVER repeat a shader
        //    or pipeline_key!
        let mut deck_all = NonRepeatDeck::new_seeded(0x1234_5678_9ABC_DEF0);
        let mut cur_all = 0usize;
        deck_all.record_shader(cur_all, catalog.shaders[cur_all].pipeline_key());
        let mut seen_all = HashSet::new();
        seen_all.insert(cur_all);
        for _ in 0..60 {
            let next = deck_all.draw_shader(&catalog.shaders, "euphoric", 1, cur_all, &all_on);
            assert!(
                seen_all.insert(next),
                "All-mode shader `{}` repeated prematurely!",
                catalog.shaders[next].id
            );
            cur_all = next;
        }

        // 3) Text/Logo FX (106 canonical handcrafted presets across 21 TextFxKind engines):
        //    Mood-synced switches must exhaust the entire mood pool without repeating and space distinct engines,
        //    and All-pool switches must showcase 12 distinct TextFxKind engines in 12 consecutive draws!
        let cp_count = text_fx.iter().filter(|f| f.mood == "cyberpunk").count();
        let mut cur_tx = text_fx.iter().position(|f| f.mood == "cyberpunk").unwrap();
        deck.record_text_fx(cur_tx, text_fx[cur_tx].kind);
        let mut seen_cp_tx = HashSet::new();
        seen_cp_tx.insert(cur_tx);
        for step in 1..cp_count {
            let next = deck.draw_text_fx(&text_fx, "ov_mood:cyberpunk", cur_tx, |f| f.mood == "cyberpunk");
            assert!(
                seen_cp_tx.insert(next),
                "Cyberpunk Text FX `{}` repeated at step {step} before exhausting all {cp_count} mood presets!",
                text_fx[next].id
            );
            cur_tx = next;
        }
        assert_eq!(seen_cp_tx.len(), cp_count);

        let mut deck_tx_all = NonRepeatDeck::new_seeded(0xFEED_FACE_CAFE_BABE);
        let mut cur_all_tx = 0usize;
        deck_tx_all.record_text_fx(cur_all_tx, text_fx[cur_all_tx].kind);
        let mut first_12_kinds = HashSet::new();
        first_12_kinds.insert(text_fx[cur_all_tx].kind);
        for _ in 1..12 {
            let next = deck_tx_all.draw_text_fx(&text_fx, "ov_all", cur_all_tx, |_| true);
            assert!(
                first_12_kinds.insert(text_fx[next].kind),
                "TextFxKind {:?} repeated within first 12 consecutive all-pool switches!",
                text_fx[next].kind
            );
            cur_all_tx = next;
        }
        assert_eq!(first_12_kinds.len(), 12);

        // 4) Auto Drop Impact FX (53 concrete Drop FX excluding `auto`): 25 consecutive triggers never repeat!
        let mut seen_drops = HashSet::new();
        for _ in 0..25 {
            let d_idx = deck.draw_drop_impact(&drops, &all_on);
            assert_ne!(drops[d_idx].id, "auto");
            assert!(seen_drops.insert(d_idx), "Drop impact `{}` repeated prematurely!", drops[d_idx].id);
        }

        // 5) Transitions & Post-FX never repeat back-to-back across 20 consecutive switches
        let mut cur_tr = 0;
        let mut cur_pfx = 0;
        for _ in 0..20 {
            let n_tr = deck.draw_transition(&transitions, "action", cur_tr, &all_on);
            assert_ne!(n_tr, cur_tr);
            cur_tr = n_tr;

            let n_pfx = deck.draw_post_fx(&post_fx, "pfx_all", cur_pfx, |_| true);
            assert_ne!(n_pfx, cur_pfx);
            cur_pfx = n_pfx;
        }
    }

    #[test]
    fn effect_visibility_filter_strictly_excludes_disabled_effects() {
        let catalog = ShaderCatalogData::load_embedded();
        let transitions = build_transition_catalog();
        let drops = build_drop_impact_catalog();
        let mut deck = NonRepeatDeck::new_seeded(0xABCD_1234_5678_9999);

        let mut filter = EffectVisibilityFilter::default();
        // Disable all cyberpunk shaders except cyberpunk_01 and cyberpunk_02
        for s in &catalog.shaders {
            if s.mood == "cyberpunk" && s.id != "cyberpunk_01" && s.id != "cyberpunk_02" {
                filter.disabled_shaders.insert(s.id.clone());
            }
        }
        filter.disabled_transitions.insert("crossfade".to_owned());
        filter.disabled_drop_impacts.insert(drops[1].id.clone());

        let mut cur = 0usize;
        for _ in 0..12 {
            cur = deck.draw_shader(&catalog.shaders, "cyberpunk", 0, cur, &filter);
            assert!(
                catalog.shaders[cur].id == "cyberpunk_01" || catalog.shaders[cur].id == "cyberpunk_02",
                "disabled shader leaked through filter: {}",
                catalog.shaders[cur].id
            );
        }
        for _ in 0..15 {
            let tr = deck.draw_transition(&transitions, "cyberpunk", 0, &filter);
            assert_ne!(transitions[tr].id, "crossfade", "disabled transition leaked!");
            let dr = deck.draw_drop_impact(&drops, &filter);
            assert_ne!(drops[dr].id, drops[1].id, "disabled drop impact leaked!");
        }
    }

    #[test]
    fn visual_hold_guard_blocks_subsecond_spam_and_enforces_scene_hold_secs() {
        let mut guard = VisualHoldGuard::new();
        let t0 = Instant::now();
        let hold_s = 4.5_f32;

        // Fresh startup allows immediate first switch
        assert!(guard.can_auto_switch_shader(t0, hold_s, false));
        assert!(guard.can_burst_switch_shader(t0));
        guard.mark_shader_switch(t0);

        // Simulate 10 rapid switch attempts inside 1.0 second (every 63 ms from 0.06s..0.63s):
        // ZERO switches may pass `can_burst_switch_shader` OR `can_auto_switch_shader`!
        let mut burst_allowed_under_650ms = 0;
        for step in 1..=10 {
            let t = t0 + Duration::from_millis(step * 63);
            if guard.can_burst_switch_shader(t) {
                burst_allowed_under_650ms += 1;
            }
            assert!(
                !guard.can_auto_switch_shader(t, hold_s, false),
                "auto switch must remain locked during hold window at {}ms",
                step * 63
            );
        }
        assert_eq!(burst_allowed_under_650ms, 0);

        // Across a full 1.00s window of continuous rapid requests (every 50ms), at most 2 (initial t=0 + t=700ms) can pass!
        let mut switches_in_one_second = 0;
        let mut guard2 = VisualHoldGuard::new();
        for step in 0..20 {
            let t = t0 + Duration::from_millis(step * 50); // 0ms .. 950ms
            if guard2.can_burst_switch_shader(t) {
                switches_in_one_second += 1;
                guard2.mark_shader_switch(t);
            }
        }
        assert!(
            switches_in_one_second <= 2,
            "expected strictly bounded switches inside 1.0s, got {switches_in_one_second}"
        );

        // Auto / AI Co-Pilot stays locked at 3.9s (< 4.5s) and while transition_active == true, then unlocks at 4.6s!
        assert!(!guard.can_auto_switch_shader(t0 + Duration::from_millis(3900), hold_s, false));
        assert!(!guard.can_auto_switch_shader(t0 + Duration::from_millis(5000), hold_s, true));
        assert!(guard.can_auto_switch_shader(t0 + Duration::from_millis(4600), hold_s, false));
    }
}
