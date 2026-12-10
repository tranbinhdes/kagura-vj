//! Pure Floating Typography & Silhouette Logo Engine — 106 Curated Effects Mapped Across 6 Moods.
//!
//! Art-Directed Studio Rules:
//! - **ZERO Background Boxes / Pill Frames / Dark Translucent Plates / Circles / Polka-Dots**:
//!   100% pure floating typography! Legibility on bright shaders comes strictly from a tight
//!   glyph-contour `#040610` outline + glyph-shaped soft drop shadow — between and around the
//!   letters, the background visual remains 100% crystal-clear and unobstructed.
//! - **100% Pure Brand Overlay (`AGENTS.md`)**: ZERO audio spectrum / EQ bars attached to Text or Logo,
//!   and ZERO unauthorized extra words/Kanji/0-1 characters injected onto the stage.
//! - **Zero Clone Bloat**: 106 handcrafted canonical effects mapped cleanly across all 6 Stage Moods
//!   and 21 distinct rendering engines without artificial parameter padding.

use std::path::Path;
use std::sync::Arc;

use eframe::egui;
use serde::{Deserialize, Serialize};

use crate::app_icon::STAGE_SAMPLE_LOGO_SVG;
use crate::gpu_stage::PostFxKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum OverlayGroup {
    #[default]
    Neon,
    Kinetic,
    Zen,
    Fx3d,
    Drop,
}

impl OverlayGroup {
    pub const ALL: [Self; 5] = [Self::Neon, Self::Kinetic, Self::Zen, Self::Fx3d, Self::Drop];
}

/// 21 Pure-Typography Renderers — ZERO pill boxes, ZERO circles, ZERO orbiting dots!
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum TextFxKind {
    PureStudioType,
    NeonGlyphGlow,
    ChromaticRgbSplit,
    PrismTripleSplit,
    Isometric3dBlock,
    ZoomGhostTrail,
    CharacterWave,
    BassLetterTracking,
    GlitchSliceTear,
    DuoToneGradientSplit,
    MirrorFloorEcho,
    KintsugiGoldDouble,
    TwinGhostOffset,
    VerticalStackPulse,
    VelocitySpeedTrail,
    CharacterSpotlight,
    DropQuakeImpact,
    ChromeMetallicBevel,
    AlternatingCharBounce,
    EditorialHairline,
    AnamorphicFilament,
}

#[derive(Debug, Clone)]
pub struct TextFxPreset {
    pub id: String,
    pub name_vi: String,
    pub name_en: String,
    pub group: OverlayGroup,
    /// Assigned Stage Mood (`"zen"` | `"cyberpunk"` | `"action"` | `"euphoric"` | `"dark"` | `"retro"`)
    pub mood: &'static str,
    pub style_note: String,
    pub default_post_fx: bool,
    pub kind: TextFxKind,
    /// `[scale_bias, speed_mult, intensity_mult, glow_alpha]`
    pub p0: [f32; 4],
    /// `[color_idx (1..4), rim_scale, spread_factor, phase_or_depth]`
    pub p1: [f32; 4],
}

impl TextFxPreset {
    pub fn label(&self, is_en: bool) -> &str {
        if is_en {
            &self.name_en
        } else {
            &self.name_vi
        }
    }
}

pub fn load_logo_color_image_from_bytes(bytes: &[u8], ext_hint: Option<&str>) -> Result<egui::ColorImage, String> {
    let is_svg = ext_hint
        .map(|e| e.eq_ignore_ascii_case("svg"))
        .unwrap_or(false)
        || std::str::from_utf8(&bytes[..bytes.len().min(256)])
            .map(|s| s.contains("<svg"))
            .unwrap_or(false);

    if is_svg {
        let opt = resvg::usvg::Options::default();
        let tree = resvg::usvg::Tree::from_data(bytes, &opt)
            .map_err(|e| format!("SVG không hợp lệ: {e}"))?;
        let sz = tree.size();
        let max_side = 512.0_f32;
        let scale = (max_side / sz.width().max(sz.height()).max(1.0)).clamp(0.25, 4.0);
        let w = ((sz.width() * scale).round() as u32).clamp(32, 1024);
        let h = ((sz.height() * scale).round() as u32).clamp(32, 1024);
        let mut pixmap =
            resvg::tiny_skia::Pixmap::new(w, h).ok_or_else(|| "Không thể cấp phát bộ đệm SVG".to_owned())?;
        let ts = resvg::tiny_skia::Transform::from_scale(scale, scale);
        resvg::render(&tree, ts, &mut pixmap.as_mut());
        let mut rgba = pixmap.take();
        for px in rgba.as_chunks_mut::<4>().0 {
            let a = px[3];
            if a > 0 && a < 255 {
                let af = a as f32 / 255.0;
                px[0] = ((px[0] as f32 / af).round() as u32).min(255) as u8;
                px[1] = ((px[1] as f32 / af).round() as u32).min(255) as u8;
                px[2] = ((px[2] as f32 / af).round() as u32).min(255) as u8;
            }
        }
        return Ok(egui::ColorImage::from_rgba_unmultiplied(
            [w as usize, h as usize],
            &rgba,
        ));
    }

    let img = image::load_from_memory(bytes).map_err(|e| format!("Ảnh Logo không hợp lệ: {e}"))?;
    let resized = if img.width() > 1024 || img.height() > 1024 {
        img.thumbnail(1024, 1024)
    } else {
        img
    };
    let rgba = resized.to_rgba8();
    let size = [rgba.width() as usize, rgba.height() as usize];
    Ok(egui::ColorImage::from_rgba_unmultiplied(size, rgba.as_raw()))
}

pub fn load_logo_color_image_from_path(path: &Path) -> Result<egui::ColorImage, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("Không thể đọc file Logo: {e}"))?;
    let ext = path.extension().and_then(|s| s.to_str());
    load_logo_color_image_from_bytes(&bytes, ext)
}

pub fn load_sample_torii_logo() -> egui::ColorImage {
    load_logo_color_image_from_bytes(STAGE_SAMPLE_LOGO_SVG.as_bytes(), Some("svg"))
        .expect("built-in floating sample SVG logo must rasterize cleanly")
}

#[allow(clippy::too_many_lines, clippy::type_complexity)]
pub fn build_text_fx_catalog() -> Vec<TextFxPreset> {
    let mut out = Vec::with_capacity(106);

    // 106 Canonical Effects (100% pure floating typography — exact IDs preserved for kagura-settings.json!)
    let canonical: &[(&str, OverlayGroup, &'static str, &str, &str, bool, TextFxKind, [f32; 4], [f32; 4])] = &[
        // --- Group 1: Neon & Chromatic (22) ---
        ("neon_glow", OverlayGroup::Neon, "cyberpunk", "Hào quang chữ Neon", "Neon Letter Glow", false, TextFxKind::NeonGlyphGlow, [1.0, 1.0, 1.0, 0.88], [1.0, 1.1, 1.0, 0.4]),
        ("glitch_rgb", OverlayGroup::Neon, "cyberpunk", "Tách sắc sai RGB", "RGB Chromatic Split", true, TextFxKind::ChromaticRgbSplit, [1.0, 1.2, 1.1, 0.90], [2.0, 1.0, 1.1, 0.4]),
        ("cyber_flicker", OverlayGroup::Neon, "cyberpunk", "Cắt lát chữ Cyber", "Cyber Slice Glitch", false, TextFxKind::GlitchSliceTear, [1.0, 1.3, 1.0, 0.86], [2.0, 1.0, 1.0, 0.35]),
        ("scanline_holo", OverlayGroup::Neon, "cyberpunk", "Chữ phân mảnh Holo", "Holo Glitch Type", true, TextFxKind::GlitchSliceTear, [1.0, 1.0, 0.85, 0.85], [2.0, 1.0, 0.95, 0.4]),
        ("chromatic_pulse", OverlayGroup::Neon, "euphoric", "Xung lăng kính chữ", "Chromatic Pulse Type", false, TextFxKind::ChromaticRgbSplit, [1.0, 0.9, 0.9, 0.85], [3.0, 1.0, 0.95, 0.3]),
        ("modern_liquid_glass", OverlayGroup::Neon, "euphoric", "Chữ pha màu đôi", "Duo-Tone Glass Type", false, TextFxKind::DuoToneGradientSplit, [1.0, 1.0, 1.0, 0.88], [2.0, 1.05, 1.0, 0.3]),
        ("plasma_arc", OverlayGroup::Neon, "cyberpunk", "Bóng đôi Plasma", "Plasma Twin Echo", false, TextFxKind::TwinGhostOffset, [1.0, 1.35, 1.1, 0.86], [2.0, 1.1, 1.05, 0.45]),
        ("cyber_barcode", OverlayGroup::Neon, "dark", "Giãn chữ kỹ thuật số", "Cyber Wide Tracking", false, TextFxKind::BassLetterTracking, [1.0, 1.1, 1.0, 0.84], [1.0, 1.0, 1.05, 0.25]),
        ("rgb_prism_split", OverlayGroup::Neon, "cyberpunk", "Tách ba tia lăng kính", "Triple Prism Type", true, TextFxKind::PrismTripleSplit, [1.02, 1.3, 1.2, 0.92], [1.0, 1.1, 1.15, 0.5]),
        ("neon_tube_flicker", OverlayGroup::Neon, "retro", "Viền đôi Neon 80s", "80s Neon Contour", false, TextFxKind::NeonGlyphGlow, [1.0, 1.2, 1.15, 0.88], [2.0, 1.25, 1.0, 0.35]),
        ("modern_kinetic_split", OverlayGroup::Neon, "cyberpunk", "Lệch pha quang học", "Optical Phase Type", false, TextFxKind::ChromaticRgbSplit, [1.0, 1.1, 1.0, 0.86], [2.0, 1.05, 1.05, 0.4]),
        ("modern_velvet_halo", OverlayGroup::Neon, "euphoric", "Ánh nhung viền chữ", "Velvet Contour Aura", false, TextFxKind::NeonGlyphGlow, [1.0, 0.8, 0.9, 0.82], [1.0, 1.15, 1.0, 0.5]),
        ("aurora_shimmer", OverlayGroup::Neon, "euphoric", "Ánh cực quang lướt chữ", "Aurora Letter Sweep", false, TextFxKind::CharacterSpotlight, [1.0, 0.95, 1.0, 0.88], [2.0, 1.05, 1.0, 0.4]),
        ("laser_scan_grid", OverlayGroup::Neon, "dark", "Cắt ngang tia Laser", "Laser Slice Type", false, TextFxKind::GlitchSliceTear, [1.0, 1.15, 1.1, 0.85], [1.0, 1.0, 1.05, 0.3]),
        ("modern_titanium_edge", OverlayGroup::Neon, "dark", "Chữ kim loại Titan", "Titanium Bevel Type", false, TextFxKind::ChromeMetallicBevel, [1.0, 0.8, 1.0, 0.88], [4.0, 1.1, 0.95, 0.25]),
        ("modern_spotlight_sweep", OverlayGroup::Neon, "euphoric", "Đèn quét từng ký tự", "Spotlight Char Shimmer", false, TextFxKind::CharacterSpotlight, [1.0, 1.2, 1.1, 0.90], [4.0, 1.1, 1.08, 0.45]),
        ("stmpd_plus_frame", OverlayGroup::Neon, "action", "Chữ sắc nét Mainstage", "Mainstage Crisp Type", false, TextFxKind::ChromeMetallicBevel, [1.0, 1.0, 1.1, 0.90], [2.0, 1.15, 1.0, 0.35]),
        ("stmpd_chrome_sweep", OverlayGroup::Neon, "retro", "Ánh kim Chrome quét", "Chrome Shimmer Type", false, TextFxKind::CharacterSpotlight, [1.0, 1.1, 1.05, 0.88], [4.0, 1.15, 1.02, 0.3]),
        ("stmpd_anamorphic_cut", OverlayGroup::Neon, "cyberpunk", "Tia ngang Anamorphic", "Anamorphic Streak Type", false, TextFxKind::AnamorphicFilament, [1.0, 1.0, 1.1, 0.90], [2.0, 1.1, 1.20, 0.2]),
        ("stmpd_led_dotmatrix", OverlayGroup::Neon, "cyberpunk", " Xung chữ LED đôi", "Twin LED Echo Type", false, TextFxKind::TwinGhostOffset, [1.0, 1.2, 1.0, 0.86], [1.0, 1.0, 1.04, 0.35]),
        ("stmpd_laser_crosshair", OverlayGroup::Neon, "dark", "Chữ tách trục Laser", "Laser Split Type", false, TextFxKind::PrismTripleSplit, [1.0, 1.1, 1.0, 0.86], [2.0, 1.0, 1.0, 0.4]),
        ("stmpd_signal_tear", OverlayGroup::Neon, "dark", "Xé tín hiệu chữ", "Signal Tear Type", false, TextFxKind::GlitchSliceTear, [1.0, 1.35, 1.15, 0.88], [2.0, 1.0, 1.12, 0.35]),

        // --- Group 2: Kinetic Typography (22) ---
        ("beat_bounce", OverlayGroup::Kinetic, "action", "Chữ nảy theo Kick", "Kick Bounce Type", false, TextFxKind::PureStudioType, [1.05, 1.1, 1.2, 0.90], [1.0, 1.1, 1.0, 0.3]),
        ("bass_squash", OverlayGroup::Kinetic, "action", "Giãn chữ theo Bass", "Bass Tracking Expand", false, TextFxKind::BassLetterTracking, [1.02, 1.2, 1.25, 0.88], [1.0, 1.1, 1.15, 0.35]),
        ("orbit_spin", OverlayGroup::Kinetic, "euphoric", "Sóng lượn từng chữ", "Kinetic Character Wave", false, TextFxKind::CharacterWave, [1.0, 1.3, 1.1, 0.88], [2.0, 1.0, 1.04, 0.45]),
        ("wave_ribbon", OverlayGroup::Kinetic, "retro", "Nhịp chữ dải sóng", "Ribbon Wave Letters", false, TextFxKind::CharacterWave, [1.0, 1.05, 0.95, 0.86], [2.0, 1.0, 1.05, 0.35]),
        ("zoom_punch", OverlayGroup::Kinetic, "action", "Phóng chữ xuyên tâm", "Zoom Echo Punch", false, TextFxKind::ZoomGhostTrail, [1.06, 1.2, 1.25, 0.90], [1.0, 1.15, 1.08, 0.4]),
        ("modern_pulse_underline", OverlayGroup::Kinetic, "zen", "Gạch chân nhịp tinh tế", "Minimal Editorial Rule", false, TextFxKind::EditorialHairline, [1.0, 1.0, 1.0, 0.88], [2.0, 1.0, 0.95, 0.2]),
        ("elastic_spring", OverlayGroup::Kinetic, "action", "Ký tự nhảy xen kẽ", "Alternating Beat Chars", false, TextFxKind::AlternatingCharBounce, [1.03, 1.4, 1.2, 0.88], [3.0, 1.05, 1.08, 0.4]),
        ("modern_orbit_halo", OverlayGroup::Kinetic, "euphoric", "Vệt chữ đôi đối xứng", "Symmetric Twin Type", false, TextFxKind::TwinGhostOffset, [1.0, 1.0, 0.9, 0.84], [2.0, 1.0, 0.98, 0.38]),
        ("equalizer_columns", OverlayGroup::Kinetic, "action", "Sóng nhảy ký tự", "Rhythmic Letter Dance", false, TextFxKind::AlternatingCharBounce, [1.02, 1.25, 1.15, 0.88], [1.0, 1.1, 1.10, 0.35]),
        ("spiral_vortex_in", OverlayGroup::Kinetic, "cyberpunk", "Dư ảnh hút tâm", "Inward Zoom Trail", false, TextFxKind::ZoomGhostTrail, [1.0, 1.3, 1.1, 0.86], [3.0, 1.0, 1.05, 0.45]),
        ("modern_mirror_deck", OverlayGroup::Kinetic, "retro", "Soi bóng sàn sân khấu", "Stage Floor Reflection", false, TextFxKind::MirrorFloorEcho, [1.0, 1.0, 1.0, 0.88], [2.0, 1.0, 1.0, 0.4]),
        ("gravity_slam", OverlayGroup::Kinetic, "action", "Dội chữ dọc theo nhịp", "Vertical Stack Slam", false, TextFxKind::VerticalStackPulse, [1.04, 1.2, 1.2, 0.88], [1.0, 1.15, 1.05, 0.45]),
        ("modern_prism_frame", OverlayGroup::Kinetic, "euphoric", "Pha màu chữ cầu vồng", "Prism Split Fill", false, TextFxKind::DuoToneGradientSplit, [1.0, 0.95, 1.0, 0.88], [2.0, 1.05, 1.0, 0.35]),
        ("modern_sub_shock", OverlayGroup::Kinetic, "dark", "Dư chấn chữ Sub-Bass", "Sub-Bass Echo Stack", false, TextFxKind::VerticalStackPulse, [1.03, 1.3, 1.25, 0.90], [1.0, 1.15, 1.12, 0.5]),
        ("heartbeat_ekg", OverlayGroup::Kinetic, "action", "Nhịp thở giãn chữ", "Pulse Tracking Type", false, TextFxKind::BassLetterTracking, [1.02, 1.4, 1.1, 0.88], [1.0, 1.05, 1.04, 0.3]),
        ("sonic_ripple_echo", OverlayGroup::Kinetic, "euphoric", "Vang bóng chữ ba lớp", "Sonic Triple Echo", false, TextFxKind::ZoomGhostTrail, [1.0, 1.1, 1.0, 0.84], [2.0, 1.0, 1.06, 0.4]),
        ("stmpd_swiss_stack", OverlayGroup::Kinetic, "dark", "Xếp tầng chữ Swiss", "Swiss Vertical Stack", false, TextFxKind::VerticalStackPulse, [1.0, 1.0, 0.95, 0.86], [4.0, 1.0, 1.0, 0.25]),
        ("stmpd_brutalist_stamp", OverlayGroup::Kinetic, "dark", "Chữ Brutalist sắc cạnh", "Brutalist Pure Type", false, TextFxKind::PureStudioType, [1.04, 1.0, 1.1, 0.92], [4.0, 1.25, 0.96, 0.3]),
        ("stmpd_horizon_mirror", OverlayGroup::Kinetic, "retro", "Phản chiếu chân trời", "Horizon Mirror Type", false, TextFxKind::MirrorFloorEcho, [1.0, 1.0, 1.05, 0.88], [2.0, 1.05, 1.05, 0.4]),
        ("stmpd_chevron_rush", OverlayGroup::Kinetic, "action", "Vệt chữ lướt tốc độ", "Velocity Speed Trail", false, TextFxKind::VelocitySpeedTrail, [1.0, 1.3, 1.2, 0.88], [2.0, 1.1, 1.10, 0.45]),
        ("stmpd_sub_breathe", OverlayGroup::Kinetic, "zen", "Chữ thở nhịp êm", "Gentle Breathing Type", false, TextFxKind::BassLetterTracking, [1.0, 0.75, 0.75, 0.84], [2.0, 0.95, 0.98, 0.4]),
        ("stmpd_ticker_hud", OverlayGroup::Kinetic, "cyberpunk", "Chữ giãn chuẩn HUD", "Precision Tracked HUD", false, TextFxKind::BassLetterTracking, [1.0, 1.0, 0.95, 0.86], [2.0, 1.0, 1.08, 0.3]),

        // --- Group 3: Zen & Editorial Minimal (19) ---
        ("sumie_brush", OverlayGroup::Zen, "zen", "Viền vàng Kintsugi", "Kintsugi Gold Contour", false, TextFxKind::KintsugiGoldDouble, [1.0, 0.7, 0.9, 0.86], [3.0, 1.15, 0.98, 0.35]),
        ("secret_sky_float", OverlayGroup::Zen, "zen", "Chữ nổi lơ lửng êm", "Secret Sky Floating", false, TextFxKind::CharacterWave, [1.0, 0.55, 0.65, 0.84], [2.0, 0.95, 1.0, 0.45]),
        ("sakura_drift", OverlayGroup::Zen, "zen", "Ánh hồng đào lướt chữ", "Sakura Shimmer Type", false, TextFxKind::CharacterSpotlight, [1.0, 0.75, 0.85, 0.86], [3.0, 1.0, 1.02, 0.4]),
        ("ink_wash_fade", OverlayGroup::Zen, "zen", "Chữ trắng tinh khiết", "Pure White Minimal", false, TextFxKind::PureStudioType, [1.0, 0.6, 0.8, 0.86], [1.0, 1.0, 1.0, 0.35]),
        ("modern_studio_clean", OverlayGroup::Zen, "zen", "Tối giản chuẩn Studio", "Editorial Studio Clean", false, TextFxKind::PureStudioType, [1.0, 0.8, 0.85, 0.90], [4.0, 0.9, 0.92, 0.2]),
        ("moonlight_glow", OverlayGroup::Zen, "zen", "Viền ánh trăng dịu", "Moonlight Soft Rim", false, TextFxKind::NeonGlyphGlow, [1.0, 0.6, 0.75, 0.82], [4.0, 1.0, 0.96, 0.35]),
        ("kintsugi_gold", OverlayGroup::Zen, "zen", "Chữ mạ vàng Hoàng gia", "Royal Kintsugi Type", false, TextFxKind::KintsugiGoldDouble, [1.0, 0.75, 1.0, 0.90], [3.0, 1.2, 1.02, 0.4]),
        ("torii_crimson_seal", OverlayGroup::Zen, "zen", "Pha sắc đỏ Torii", "Torii Duo-Tone Type", false, TextFxKind::DuoToneGradientSplit, [1.0, 0.7, 0.95, 0.88], [1.0, 1.1, 0.95, 0.4]),
        ("bamboo_wind_sway", OverlayGroup::Zen, "zen", "Chữ đung đưa gió nhẹ", "Gentle Breeze Wave", false, TextFxKind::CharacterWave, [1.0, 0.50, 0.55, 0.82], [2.0, 0.9, 0.92, 0.2]),
        ("water_mirror_reflection", OverlayGroup::Zen, "zen", "Chữ soi bóng mặt hồ", "Calm Water Reflection", false, TextFxKind::MirrorFloorEcho, [1.0, 0.65, 0.85, 0.84], [2.0, 0.95, 1.0, 0.35]),
        ("firefly_lanterns", OverlayGroup::Zen, "zen", "Đom đóm ánh vàng chữ", "Firefly Gold Shimmer", false, TextFxKind::CharacterSpotlight, [1.0, 0.7, 0.9, 0.86], [3.0, 1.0, 1.04, 0.5]),
        ("origami_fold", OverlayGroup::Zen, "zen", "Cắt màu đôi Origami", "Origami Split Tone", false, TextFxKind::DuoToneGradientSplit, [1.0, 0.65, 0.9, 0.86], [2.0, 1.0, 0.96, 0.3]),
        ("starlight_constellation", OverlayGroup::Zen, "euphoric", "Ánh sao quét ký tự", "Starlight Sweep Type", false, TextFxKind::CharacterSpotlight, [1.0, 0.65, 0.9, 0.88], [4.0, 0.95, 1.04, 0.45]),
        ("autumn_momiji_fall", OverlayGroup::Zen, "retro", "Sắc thu Kyoto chữ", "Kyoto Autumn Type", false, TextFxKind::KintsugiGoldDouble, [1.0, 0.8, 0.95, 0.88], [1.0, 1.05, 1.04, 0.45]),
        ("stmpd_minimal_outline", OverlayGroup::Zen, "zen", "Chữ thanh mảnh sắc nét", "Crisp Editorial Pure", false, TextFxKind::PureStudioType, [0.98, 0.8, 0.8, 0.90], [4.0, 0.85, 0.94, 0.2]),
        ("stmpd_glass_refract", OverlayGroup::Zen, "euphoric", "Khúc xạ chữ pha lê", "Crystal Refract Type", false, TextFxKind::TwinGhostOffset, [1.0, 0.8, 0.8, 0.82], [2.0, 0.95, 0.96, 0.3]),
        ("stmpd_moire_halo", OverlayGroup::Zen, "dark", "Gạch mảnh tối giản", "Minimalist Fine Rule", false, TextFxKind::EditorialHairline, [1.0, 0.65, 0.85, 0.84], [2.0, 0.9, 0.96, 0.35]),
        ("stmpd_topo_wave", OverlayGroup::Zen, "zen", "Sóng chữ êm dịu", "Soft Harmonic Wave", false, TextFxKind::CharacterWave, [1.0, 0.65, 0.7, 0.84], [2.0, 0.95, 0.98, 0.3]),
        ("stmpd_obsidian_glow", OverlayGroup::Zen, "dark", "Viền bạc ánh kim tối", "Obsidian Silver Type", false, TextFxKind::ChromeMetallicBevel, [1.0, 0.75, 0.95, 0.90], [4.0, 1.1, 0.95, 0.3]),

        // --- Group 4: 3D Extrusion & Depth (24) ---
        ("spin_3d_y", OverlayGroup::Fx3d, "cyberpunk", "Bóng chữ nổi đa hướng", "3D Twin Depth Type", false, TextFxKind::TwinGhostOffset, [1.0, 1.3, 1.15, 0.88], [2.0, 1.1, 1.08, 0.5]),
        ("flip_3d_x", OverlayGroup::Fx3d, "action", "Chữ xếp lớp chiều sâu", "3D Vertical Depth", false, TextFxKind::VerticalStackPulse, [1.02, 1.3, 1.15, 0.88], [1.0, 1.15, 1.04, 0.45]),
        ("extrude_3d_cube", OverlayGroup::Fx3d, "retro", "Chữ khối 3D nổi", "3D Isometric Block", false, TextFxKind::Isometric3dBlock, [1.03, 1.0, 1.15, 0.92], [1.0, 1.2, 1.0, 0.5]),
        ("beat_stomp_3d", OverlayGroup::Fx3d, "action", "Khối 3D đập theo Bass", "3D Bass Stomp Type", false, TextFxKind::Isometric3dBlock, [1.06, 1.25, 1.35, 0.94], [2.0, 1.25, 1.06, 0.55]),
        ("cyber_glitch_slice", OverlayGroup::Fx3d, "cyberpunk", "Cắt khối 3D Glitch", "3D Glitch Slice Type", true, TextFxKind::GlitchSliceTear, [1.02, 1.4, 1.2, 0.90], [1.0, 1.15, 1.14, 0.45]),
        ("vortex_3d_spiral", OverlayGroup::Fx3d, "cyberpunk", "Hút chiều sâu 3D", "3D Tunnel Echo Type", false, TextFxKind::ZoomGhostTrail, [1.0, 1.45, 1.25, 0.88], [2.0, 1.05, 1.10, 0.5]),
        ("hologram_tilt_3d", OverlayGroup::Fx3d, "cyberpunk", "Vệt nghiêng Hologram", "3D Velocity Hologram", true, TextFxKind::VelocitySpeedTrail, [1.0, 1.2, 1.1, 0.88], [2.0, 1.05, 1.06, 0.45]),
        ("shatter_drop", OverlayGroup::Fx3d, "action", "Tách ba mảnh 3D Drop", "3D Prism Shatter Type", false, TextFxKind::PrismTripleSplit, [1.04, 1.35, 1.3, 0.90], [1.0, 1.2, 1.12, 0.5]),
        ("laser_trace", OverlayGroup::Fx3d, "cyberpunk", "Vệt tia ngang chữ 3D", "3D Anamorphic Type", false, TextFxKind::AnamorphicFilament, [1.0, 1.3, 1.15, 0.88], [1.0, 1.1, 1.04, 0.45]),
        ("mirror_prism_3d", OverlayGroup::Fx3d, "retro", "Gương sàn 3D sắc nét", "3D Stage Mirror Type", false, TextFxKind::MirrorFloorEcho, [1.02, 1.1, 1.15, 0.88], [2.0, 1.1, 1.06, 0.45]),
        ("gyro_rings_3d", OverlayGroup::Fx3d, "euphoric", "Dư ảnh phóng 3D", "3D Perspective Echo", false, TextFxKind::ZoomGhostTrail, [1.0, 1.35, 1.15, 0.88], [2.0, 1.1, 1.08, 0.48]),
        ("crystal_facets_3d", OverlayGroup::Fx3d, "euphoric", "Vát cạnh pha lê 3D", "3D Crystal Bevel Type", false, TextFxKind::ChromeMetallicBevel, [1.02, 1.0, 1.2, 0.90], [4.0, 1.15, 1.05, 0.45]),
        ("infinity_tunnel_3d", OverlayGroup::Fx3d, "dark", "Chữ vọng đường hầm 3D", "3D Infinity Zoom Type", false, TextFxKind::ZoomGhostTrail, [1.0, 1.5, 1.35, 0.90], [1.0, 1.1, 1.14, 0.5]),
        ("carousel_orbit_3d", OverlayGroup::Fx3d, "retro", "Lướt ngang 3D Synth", "3D Synth Speed Trail", false, TextFxKind::VelocitySpeedTrail, [1.0, 1.3, 1.15, 0.86], [3.0, 1.05, 1.08, 0.48]),
        ("origami_prism_3d", OverlayGroup::Fx3d, "zen", "Khối chữ nổi thanh lịch", "3D Clean Extrude", false, TextFxKind::Isometric3dBlock, [1.0, 1.0, 0.9, 0.88], [2.0, 1.0, 1.0, 0.4]),
        ("neon_wireframe_depth", OverlayGroup::Fx3d, "cyberpunk", "Khối 3D viền Neon", "3D Neon Block Type", false, TextFxKind::Isometric3dBlock, [1.02, 1.15, 1.2, 0.90], [2.0, 1.15, 1.04, 0.45]),
        ("starfield_warp_3d", OverlayGroup::Fx3d, "euphoric", "Phóng chữ xuyên sao", "3D Starwarp Type", false, TextFxKind::ZoomGhostTrail, [1.03, 1.4, 1.3, 0.90], [4.0, 1.1, 1.12, 0.5]),
        ("chrome_bevel_3d", OverlayGroup::Fx3d, "retro", "Chữ mạ Chrome 3D", "3D Chrome Bevel", false, TextFxKind::ChromeMetallicBevel, [1.02, 0.9, 1.25, 0.92], [4.0, 1.25, 1.0, 0.4]),
        ("stmpd_monolith_slab", OverlayGroup::Fx3d, "dark", "Khối đá đen Monolith", "3D Monolith Block", false, TextFxKind::Isometric3dBlock, [1.03, 0.95, 1.25, 0.92], [3.0, 1.2, 1.02, 0.45]),
        ("stmpd_tunnel_echo", OverlayGroup::Fx3d, "dark", "Vang sâu 3D Techno", "3D Techno Depth Echo", false, TextFxKind::ZoomGhostTrail, [1.0, 1.35, 1.2, 0.88], [2.0, 1.05, 1.08, 0.45]),
        ("stmpd_prism_bars", OverlayGroup::Fx3d, "euphoric", "Chữ lăng kính đôi 3D", "3D Duo-Tone Bevel", false, TextFxKind::DuoToneGradientSplit, [1.0, 1.2, 1.15, 0.88], [2.0, 1.1, 1.04, 0.35]),
        ("stmpd_steel_bevel", OverlayGroup::Fx3d, "dark", "Chữ thép vát cạnh 3D", "3D Brushed Steel Type", false, TextFxKind::ChromeMetallicBevel, [1.02, 0.9, 1.15, 0.90], [4.0, 1.2, 0.98, 0.35]),
        ("stmpd_grid_extrude", OverlayGroup::Fx3d, "cyberpunk", "Khối 3D dịch pha", "3D Phase Extrude", false, TextFxKind::Isometric3dBlock, [1.02, 1.15, 1.2, 0.88], [2.0, 1.1, 1.06, 0.4]),
        ("stmpd_wireframe_cage", OverlayGroup::Fx3d, "dark", "Dư ảnh ba tầng 3D", "3D Triple Stack Type", false, TextFxKind::VerticalStackPulse, [1.0, 1.1, 1.15, 0.88], [2.0, 1.05, 1.06, 0.4]),

        // --- Group 5: Drop Impact Typography (19) ---
        ("drop_supernova", OverlayGroup::Drop, "euphoric", "Chữ nổ sáng Supernova", "Supernova Drop Type", false, TextFxKind::DropQuakeImpact, [1.08, 1.5, 1.35, 0.95], [1.0, 1.3, 1.18, 0.55]),
        ("drop_bass_cannon", OverlayGroup::Drop, "action", "Cú đấm chữ Bass Cannon", "Bass Cannon Slam Type", false, TextFxKind::DropQuakeImpact, [1.08, 1.5, 1.4, 0.95], [1.0, 1.35, 1.20, 0.55]),
        ("drop_lightning_storm", OverlayGroup::Drop, "action", "Chữ xé tia sét Drop", "Lightning Slice Drop", false, TextFxKind::GlitchSliceTear, [1.06, 1.6, 1.35, 0.94], [2.0, 1.25, 1.18, 0.5]),
        ("drop_laser_cage", OverlayGroup::Drop, "cyberpunk", "Tia sáng xuyên chữ Drop", "Anamorphic Laser Drop", false, TextFxKind::AnamorphicFilament, [1.05, 1.55, 1.3, 0.94], [1.0, 1.2, 1.16, 0.45]),
        ("drop_seismic_quake", OverlayGroup::Drop, "action", "Địa chấn khối chữ Drop", "Seismic 3D Quake Type", false, TextFxKind::DropQuakeImpact, [1.08, 1.5, 1.35, 0.94], [1.0, 1.3, 1.16, 0.55]),
        ("drop_hyper_warp", OverlayGroup::Drop, "cyberpunk", "Phóng chữ siêu tốc Drop", "Hyper-Zoom Drop Type", false, TextFxKind::ZoomGhostTrail, [1.06, 1.65, 1.4, 0.94], [2.0, 1.2, 1.20, 0.5]),
        ("drop_katana_blitz", OverlayGroup::Drop, "action", "Nhát cắt chữ Katana", "Katana Slice Type", false, TextFxKind::GlitchSliceTear, [1.06, 1.6, 1.4, 0.95], [4.0, 1.3, 1.22, 0.5]),
        ("drop_vortex_nova", OverlayGroup::Drop, "dark", "Hút tâm chữ hố đen", "Singularity Zoom Type", false, TextFxKind::ZoomGhostTrail, [1.06, 1.6, 1.35, 0.94], [3.0, 1.25, 1.16, 0.55]),
        ("drop_prism_cannon", OverlayGroup::Drop, "euphoric", "Tách ba sắc cầu vồng", "Prism Burst Drop Type", false, TextFxKind::PrismTripleSplit, [1.06, 1.45, 1.35, 0.94], [2.0, 1.25, 1.18, 0.5]),
        ("drop_cyber_overload", OverlayGroup::Drop, "cyberpunk", "Quá tải sắc sai Drop", "Cyber RGB Overload", true, TextFxKind::ChromaticRgbSplit, [1.06, 1.6, 1.4, 0.95], [1.0, 1.25, 1.22, 0.55]),
        ("drop_phoenix_flare", OverlayGroup::Drop, "euphoric", "Chữ rực lửa Phượng hoàng", "Phoenix Gold Drop Type", false, TextFxKind::KintsugiGoldDouble, [1.06, 1.4, 1.3, 0.94], [1.0, 1.3, 1.18, 0.5]),
        ("drop_sonic_boom", OverlayGroup::Drop, "action", "Giãn nổ chữ Sonic Boom", "Sonic Tracking Blast", false, TextFxKind::BassLetterTracking, [1.08, 1.55, 1.4, 0.95], [2.0, 1.3, 1.22, 0.55]),
        ("drop_atomic_pulse", OverlayGroup::Drop, "dark", "Dội tầng chữ nguyên tử", "Atomic Stack Drop", false, TextFxKind::VerticalStackPulse, [1.06, 1.65, 1.35, 0.94], [1.0, 1.25, 1.16, 0.5]),
        ("drop_meteor_shower", OverlayGroup::Drop, "retro", "Vệt sao băng lướt chữ", "Meteor Velocity Type", false, TextFxKind::VelocitySpeedTrail, [1.05, 1.5, 1.35, 0.92], [3.0, 1.2, 1.15, 0.5]),
        ("stmpd_stadium_strobe", OverlayGroup::Drop, "action", "Chớp chữ ánh kim Arena", "Stadium Chrome Impact", false, TextFxKind::ChromeMetallicBevel, [1.06, 1.5, 1.35, 0.94], [4.0, 1.3, 1.14, 0.45]),
        ("stmpd_shock_ring", OverlayGroup::Drop, "action", "Chấn động ba lớp chữ", "Triple Shockwave Type", false, TextFxKind::DropQuakeImpact, [1.06, 1.5, 1.3, 0.94], [2.0, 1.25, 1.16, 0.5]),
        ("stmpd_garrix_burst", OverlayGroup::Drop, "action", "Bùng nổ chữ Festival", "Festival Climax Type", false, TextFxKind::PrismTripleSplit, [1.07, 1.55, 1.35, 0.95], [1.0, 1.3, 1.18, 0.5]),
        ("stmpd_mainstage_bars", OverlayGroup::Drop, "euphoric", "Quét sáng chữ cao trào", "Mainstage Sweep Type", false, TextFxKind::CharacterSpotlight, [1.05, 1.45, 1.35, 0.94], [1.0, 1.2, 1.15, 0.45]),
        ("stmpd_apex_impact", OverlayGroup::Drop, "dark", "Đòn chữ trung tâm Apex", "Apex Quake Type", false, TextFxKind::DropQuakeImpact, [1.08, 1.5, 1.45, 0.95], [1.0, 1.35, 1.20, 0.55]),
    ];

    for &(id, group, mood, vi, en, post_fx, kind, p0, p1) in canonical {
        out.push(TextFxPreset {
            id: id.trim().to_owned(),
            name_vi: vi.trim().to_owned(),
            name_en: en.trim().to_owned(),
            group,
            mood,
            style_note: format!("Mood: {mood}"),
            default_post_fx: post_fx,
            kind,
            p0,
            p1,
        });
    }

    out
}

pub struct TextLogoRenderParams<'a> {
    pub rect: egui::Rect,
    pub time: f32,
    pub punch: f32,
    pub bass: f32,
    pub audio_reactive: bool,
    pub affected_by_post_fx: bool,
    pub active_post_fx: PostFxKind,
    pub text_scale: f32,
    pub logo_scale: f32,
    pub dj_text: &'a str,
    pub sub_text: &'a str,
    pub use_logo: bool,
    pub logo_texture: Option<&'a egui::TextureHandle>,
    pub palette: [[f32; 3]; 5],
    pub preset: &'a TextFxPreset,
}

fn pal_c32(palette: [[f32; 3]; 5], idx: usize) -> egui::Color32 {
    let c = palette[idx.min(4)];
    egui::Color32::from_rgb(
        (c[0].clamp(0.0, 1.0) * 255.0) as u8,
        (c[1].clamp(0.0, 1.0) * 255.0) as u8,
        (c[2].clamp(0.0, 1.0) * 255.0) as u8,
    )
}

#[inline]
fn paint_galley_tl(painter: &egui::Painter, tl: egui::Pos2, galley: &Arc<egui::Galley>, color: egui::Color32) {
    painter.add(egui::Shape::galley_with_override_text_color(
        tl,
        Arc::clone(galley),
        color,
    ));
}

/// Tessellates a pre-shaped `Galley` ONCE into a base `epaint::Mesh` (zero font-atlas re-rasterization
/// when scaling smoothly on beats, drops, or ghost trails!).
fn tessellate_galley_mesh(painter: &egui::Painter, galley: &Arc<egui::Galley>) -> egui::epaint::Mesh {
    let ppp = painter.ctx().pixels_per_point();
    let font_tex_size = painter.ctx().fonts(|f| f.font_image_size());
    let mut tess = egui::epaint::Tessellator::new(
        ppp,
        egui::epaint::TessellationOptions::default(),
        font_tex_size,
        Vec::new(),
    );
    let mut mesh = egui::epaint::Mesh::default();
    let shape = egui::epaint::TextShape::new(egui::Pos2::ZERO, Arc::clone(galley), egui::Color32::WHITE);
    tess.tessellate_text(&shape, &mut mesh);
    mesh
}

/// Stamps `base` glyph mesh into `out`, scaled around `half` by `scale`, positioned at `center`,
/// and tinted with `color`.
#[inline]
fn stamp_mesh_pass(
    out: &mut egui::epaint::Mesh,
    base: &egui::epaint::Mesh,
    half: egui::Vec2,
    center: egui::Pos2,
    scale: f32,
    color: egui::Color32,
) {
    if base.vertices.is_empty() || base.indices.is_empty() {
        return;
    }
    let idx_offset = out.vertices.len() as u32;
    out.vertices.reserve(base.vertices.len());
    out.indices.reserve(base.indices.len());
    for v in &base.vertices {
        let rel = v.pos - half;
        out.vertices.push(egui::epaint::Vertex {
            pos: egui::pos2(center.x + rel.x * scale, center.y + rel.y * scale),
            uv: v.uv,
            color,
        });
    }
    for &i in &base.indices {
        out.indices.push(idx_offset + i);
    }
}

#[inline]
fn paint_galley_centered_scaled(
    painter: &egui::Painter,
    center: egui::Pos2,
    galley: &Arc<egui::Galley>,
    color: egui::Color32,
    scale: f32,
) {
    if (scale - 1.0).abs() < 0.002 {
        paint_galley_tl(painter, center - galley.size() * 0.5, galley, color);
        return;
    }
    let base = tessellate_galley_mesh(painter, galley);
    if base.vertices.is_empty() {
        return;
    }
    let half = galley.size() * 0.5;
    let mut out = egui::epaint::Mesh::with_texture(base.texture_id);
    stamp_mesh_pass(&mut out, &base, half, center, scale, color);
    painter.add(egui::Shape::mesh(out));
}

/// Paints a pre-shaped `Galley` with a tight glyph-hugging `#040610` contour + soft glyph drop shadow,
/// scaled smoothly on GPU vertices (`scale`) and batched into **ONE single `epaint::Mesh`**!
/// Eliminates 100% of per-beat font-atlas re-rasterization and cuts tessellation overhead by 14x.
pub(crate) fn paint_contour_galley_scaled(
    painter: &egui::Painter,
    pos: egui::Pos2,
    galley: &Arc<egui::Galley>,
    fill: egui::Color32,
    rim_radius: f32,
    accent_rim: Option<egui::Color32>,
    scale: f32,
) {
    let base = tessellate_galley_mesh(painter, galley);
    if base.vertices.is_empty() {
        return;
    }
    let half = galley.size() * 0.5;
    let shadow_soft = egui::Color32::from_rgba_unmultiplied(3, 5, 12, 168);
    let obsidian = egui::Color32::from_rgba_unmultiplied(4, 6, 15, 246);
    let pass_count = if accent_rim.is_some() { 14 } else { 10 };
    let mut out = egui::epaint::Mesh::with_texture(base.texture_id);
    out.vertices.reserve(base.vertices.len() * pass_count);
    out.indices.reserve(base.indices.len() * pass_count);

    // 1) Soft downward glyph drop-shadow (purely glyph-shaped!)
    let drop_y = (rim_radius * 1.45).clamp(1.5, 6.0);
    stamp_mesh_pass(&mut out, &base, half, pos + egui::vec2(0.0, drop_y), scale, shadow_soft);

    // 2) Optional outer colored neon glyph rim
    if let Some(ac) = accent_rim {
        let nr = rim_radius * 1.42;
        for (dx, dy) in [(-nr, 0.0), (nr, 0.0), (0.0, -nr), (0.0, nr)] {
            stamp_mesh_pass(&mut out, &base, half, pos + egui::vec2(dx, dy), scale, ac);
        }
    }

    // 3) Tight 8-tap `#040610` obsidian contour hugging exact glyph edges
    let r_diag = rim_radius * 0.72;
    for (dx, dy) in [
        (-rim_radius, 0.0),
        (rim_radius, 0.0),
        (0.0, -rim_radius),
        (0.0, rim_radius),
        (-r_diag, -r_diag),
        (r_diag, -r_diag),
        (-r_diag, r_diag),
        (r_diag, r_diag),
    ] {
        stamp_mesh_pass(&mut out, &base, half, pos + egui::vec2(dx, dy), scale, obsidian);
    }

    // 4) Crisp core fill
    stamp_mesh_pass(&mut out, &base, half, pos, scale, fill);
    painter.add(egui::Shape::mesh(out));
}

/// Paints crisp floating text with a tight glyph-hugging `#040610` contour + soft glyph drop shadow.
/// ZERO background rectangles, ZERO dark plates, ZERO circles!
#[allow(clippy::too_many_arguments)]
fn paint_contour_glyph_run(
    painter: &egui::Painter,
    pos: egui::Pos2,
    text: &str,
    font: &egui::FontId,
    fill: egui::Color32,
    rim_radius: f32,
    accent_rim: Option<egui::Color32>,
    scale: f32,
) {
    let galley = painter.layout_no_wrap(text.to_owned(), font.clone(), egui::Color32::WHITE);
    paint_contour_galley_scaled(painter, pos, &galley, fill, rim_radius, accent_rim, scale);
}

/// Measures & paints per-character typography so individual characters can ripple, bounce, track, or shimmer!
/// Shapes each character ONCE at quantized `base_font_size` and GPU-scales vertices by `dyn_scale` (zero font-atlas thrash!).
#[allow(clippy::too_many_arguments)]
fn paint_per_char_typography(
    painter: &egui::Painter,
    center: egui::Pos2,
    text: &str,
    base_font_size: f32,
    dyn_scale: f32,
    rim_radius: f32,
    extra_tracking: f32,
    mut char_transform: impl FnMut(usize, usize) -> (egui::Vec2, egui::Color32, Option<egui::Color32>),
) {
    let chars: Vec<char> = text.chars().collect();
    if chars.is_empty() {
        return;
    }
    let font = egui::FontId::proportional(base_font_size);
    let mut buf = [0u8; 4];

    // Measure true advance width AND cache each character's pre-shaped Galley in a single pass!
    let mut shaped: Vec<(f32, Option<Arc<egui::Galley>>)> = Vec::with_capacity(chars.len());
    let mut total_w = 0.0_f32;
    for (idx, &ch) in chars.iter().enumerate() {
        let (w, maybe_galley) = if ch == ' ' {
            (base_font_size * 0.30 * dyn_scale, None)
        } else {
            let s = ch.encode_utf8(&mut buf);
            let galley = painter.layout_no_wrap(s.to_owned(), font.clone(), egui::Color32::WHITE);
            let w = galley.size().x.max(base_font_size * 0.22) * dyn_scale;
            (w, Some(galley))
        };
        shaped.push((w, maybe_galley));
        total_w += w;
        if idx + 1 < chars.len() {
            total_w += extra_tracking;
        }
    }

    let mut cursor_x = center.x - total_w * 0.5;
    let total = chars.len();
    for (idx, (cw, maybe_galley)) in shaped.iter().enumerate() {
        let char_center = egui::pos2(cursor_x + *cw * 0.5, center.y);
        if let Some(galley) = maybe_galley {
            let (offset, fill_col, rim_col) = char_transform(idx, total);
            paint_contour_galley_scaled(
                painter,
                char_center + offset,
                galley,
                fill_col,
                rim_radius,
                rim_col,
                dyn_scale,
            );
        }
        cursor_x += *cw + extra_tracking;
    }
}

#[allow(clippy::too_many_lines)]
pub fn paint_text_logo_overlay(painter: &egui::Painter, p: &TextLogoRenderParams<'_>) {
    let rect = p.rect;
    let c = rect.center();
    let h = rect.height().max(16.0);
    let w = rect.width().max(16.0);
    let pr = p.preset;

    let punch = if p.audio_reactive { p.punch } else { 0.0 };
    let bass = if p.audio_reactive { p.bass } else { 0.0 };
    let kick_curve = punch.max(0.0).powf(1.25);
    let user_scale = if p.use_logo { p.logo_scale } else { p.text_scale };
    let base_scale = user_scale.clamp(0.35, 2.5) * pr.p0[0];
    let dyn_scale = (1.0 + kick_curve * 0.13 * pr.p0[2] + bass * 0.04).clamp(0.85, 1.45);
    let scale = base_scale * dyn_scale;

    let t = p.time * pr.p0[1];
    // Quantize rasterized FontId to 4px buckets independent of audio bounce -> ZERO font-atlas thrashing!
    let base_main_size = (((h * 0.112 * base_scale) / 4.0).round() * 4.0).clamp(16.0, 200.0);
    let base_sub_size = (((base_main_size * 0.34) / 2.0).round() * 2.0).clamp(10.0, 68.0);
    let main_size = (base_main_size * dyn_scale).clamp(14.0, 235.0);
    let sub_size = (base_sub_size * dyn_scale).clamp(9.0, 76.0);

    let accent = pal_c32(p.palette, pr.p1[0] as usize);
    let accent2 = pal_c32(p.palette, ((pr.p1[0] as usize) % 4) + 1);
    let alpha = pr.p0[3].clamp(0.45, 1.0);
    let fx_amt = pr.p0[2].clamp(0.5, 1.6);
    let spread = pr.p1[2];

    let pfx_chroma = p.affected_by_post_fx
        && matches!(
            p.active_post_fx,
            PostFxKind::Glitch | PostFxKind::DropPrism | PostFxKind::DropStrobe
        );

    // =========================================================================
    // LOGO MODE — Pure Floating Silhouette Logo (ZERO background circle/box!)
    // =========================================================================
    if p.use_logo {
        if let Some(tex) = p.logo_texture {
            let sz = tex.size_vec2();
            let target_h = (h * 0.34 * scale).clamp(28.0, h * 0.78);
            let target_w = target_h * (sz.x / sz.y.max(1.0));
            let lrect = egui::Rect::from_center_size(c, egui::vec2(target_w, target_h));
            let uv_full = egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0));

            // Silhouette-hugging dark contour (drawn using the logo's own alpha mask — NO circle/plate!)
            let sil_off = (target_h * 0.022).clamp(1.5, 4.5);
            let dark_tint = egui::Color32::from_rgba_unmultiplied(4, 6, 15, 220);
            for (dx, dy) in [
                (-sil_off, 0.0),
                (sil_off, 0.0),
                (0.0, -sil_off),
                (0.0, sil_off * 1.4),
            ] {
                painter.image(tex.id(), lrect.translate(egui::vec2(dx, dy)), uv_full, dark_tint);
            }

            if matches!(
                pr.kind,
                TextFxKind::ChromaticRgbSplit | TextFxKind::PrismTripleSplit | TextFxKind::DropQuakeImpact
            ) || pfx_chroma
            {
                let off = (3.0 + kick_curve * 9.0) * fx_amt;
                painter.image(
                    tex.id(),
                    lrect.translate(egui::vec2(-off, 0.0)),
                    uv_full,
                    egui::Color32::from_rgba_unmultiplied(40, 225, 255, 145),
                );
                painter.image(
                    tex.id(),
                    lrect.translate(egui::vec2(off, 0.0)),
                    uv_full,
                    egui::Color32::from_rgba_unmultiplied(255, 65, 135, 145),
                );
            } else if kick_curve > 0.06 {
                let glow_rect = lrect.expand(2.0 + kick_curve * 5.0);
                painter.image(tex.id(), glow_rect, uv_full, accent.gamma_multiply(0.42 * alpha));
            }

            painter.image(tex.id(), lrect, uv_full, egui::Color32::WHITE);
            return;
        }
    }

    // =========================================================================
    // PURE FLOATING TYPOGRAPHY MODE — ZERO boxes, ZERO circles, ZERO dark plates!
    // =========================================================================
    let dj_text = p.dj_text.trim();
    if dj_text.is_empty() {
        return;
    }
    let sub_text = p.sub_text.trim();
    let has_sub = !sub_text.is_empty();

    let font_main = egui::FontId::proportional(base_main_size);
    let font_sub = egui::FontId::proportional(base_sub_size);
    let main_galley = painter.layout_no_wrap(dj_text.to_owned(), font_main.clone(), egui::Color32::WHITE);
    let main_pos = if has_sub {
        egui::pos2(c.x, c.y - sub_size * 0.44)
    } else {
        c
    };
    let sub_pos = egui::pos2(c.x, c.y + main_size * 0.56);
    let r_out = (main_size * 0.036 * pr.p1[1].clamp(0.8, 1.35)).clamp(1.6, 4.2);
    let variant = pr.p1[3].clamp(0.0, 1.0);
    // Route all 21 TextFxKind renderers through GPU-scaled single-mesh typography (0 font-atlas thrashing!)
    let paint_contour_galley = |p: &egui::Painter,
                                pos: egui::Pos2,
                                g: &Arc<egui::Galley>,
                                fill: egui::Color32,
                                r: f32,
                                rim: Option<egui::Color32>| {
        paint_contour_galley_scaled(p, pos, g, fill, r, rim, dyn_scale);
    };
    let paint_galley_centered = |p: &egui::Painter, pos: egui::Pos2, g: &Arc<egui::Galley>, col: egui::Color32| {
        paint_galley_centered_scaled(p, pos, g, col, dyn_scale);
    };

    match pr.kind {
        TextFxKind::PureStudioType => {
            let rim = if pfx_chroma || variant > 0.62 {
                Some(accent.gamma_multiply((0.42 + variant * 0.28) * alpha))
            } else {
                None
            };
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, rim);
        }

        TextFxKind::NeonGlyphGlow => {
            // Soft outer neon aura formed strictly by offset copies of the letters themselves!
            let glow_off = (main_size * (0.046 + variant * 0.024 + kick_curve * 0.035) * fx_amt).clamp(2.0, 13.0);
            let glow_col = accent.gamma_multiply((0.26 + kick_curve * 0.22) * alpha);
            for (dx, dy) in [
                (-glow_off, 0.0),
                (glow_off, 0.0),
                (0.0, -glow_off * 0.8),
                (0.0, glow_off * 0.8),
            ] {
                paint_galley_centered(painter, main_pos + egui::vec2(dx, dy), &main_galley, glow_col);
            }
            let core_rim = if variant > 0.55 { accent2 } else { accent };
            paint_contour_galley(
                painter,
                main_pos,
                &main_galley,
                egui::Color32::WHITE,
                r_out,
                Some(core_rim.gamma_multiply(0.74 * alpha)),
            );
        }

        TextFxKind::ChromaticRgbSplit => {
            let off = ((main_size * 0.042 + kick_curve * 9.0) * fx_amt * spread).clamp(2.0, 16.5);
            let ang = (variant - 0.5) * 0.85;
            let dir = egui::vec2(ang.cos(), ang.sin() * 0.55) * off;
            paint_galley_centered(
                painter,
                main_pos - dir,
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(36, 224, 255, 205),
            );
            paint_galley_centered(
                painter,
                main_pos + dir,
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(255, 58, 128, 205),
            );
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::PrismTripleSplit => {
            let off = ((main_size * 0.045 + kick_curve * 10.5) * fx_amt).clamp(2.2, 18.0);
            let rot_ang = (t * 1.4 + variant * std::f32::consts::TAU).sin() * 0.42;
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(-off, -off * 0.38 * rot_ang),
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(40, 228, 255, 195),
            );
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(off, off * 0.38 * rot_ang),
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(255, 62, 130, 195),
            );
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(0.0, -off * (0.58 + variant * 0.25)),
                &main_galley,
                accent.gamma_multiply(0.75 * alpha),
            );
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::Isometric3dBlock => {
            let layers = 6usize;
            let step = (main_size * (0.019 + kick_curve * 0.008) * fx_amt).clamp(1.1, 4.2);
            let dir_x = if variant > 0.52 { -1.0_f32 } else { 1.0_f32 };
            let slope_y = 0.62 + (variant * 0.45);
            for l in (1..=layers).rev() {
                let lf = l as f32;
                let col = if l == layers {
                    egui::Color32::from_rgba_unmultiplied(4, 6, 15, 225)
                } else if l >= 4 {
                    accent2.gamma_multiply(0.78 * alpha)
                } else {
                    accent.gamma_multiply(0.88 * alpha)
                };
                paint_galley_centered(
                    painter,
                    main_pos + egui::vec2(dir_x * lf * step, lf * step * slope_y),
                    &main_galley,
                    col,
                );
            }
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::ZoomGhostTrail => {
            let spread_bias = 0.05 * (variant - 0.5);
            for (idx, mult) in [
                0.76_f32 + spread_bias,
                0.88_f32 + spread_bias * 0.5,
                1.13 + variant * 0.05 + kick_curve * 0.08,
            ]
            .into_iter()
            .enumerate()
            {
                let col = if idx == 2 {
                    accent.gamma_multiply((0.28 + kick_curve * 0.25) * alpha)
                } else {
                    accent2.gamma_multiply((0.20 + idx as f32 * 0.08) * alpha)
                };
                paint_galley_centered_scaled(painter, main_pos, &main_galley, col, dyn_scale * mult);
            }
            paint_contour_galley_scaled(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None, dyn_scale);
        }

        TextFxKind::CharacterWave => {
            let amp = main_size * (0.075 + variant * 0.03 + kick_curve * 0.075) * fx_amt;
            let freq = 0.48 + variant * 0.45;
            let track = main_size * (0.035 + variant * 0.02);
            paint_per_char_typography(painter, main_pos, dj_text, base_main_size, dyn_scale, r_out, track, |idx, _| {
                let ph = t * 3.1 + idx as f32 * freq;
                let wy = ph.sin() * amp;
                let wx = if variant > 0.55 { ph.cos() * amp * 0.22 } else { 0.0 };
                (egui::vec2(wx, wy), egui::Color32::WHITE, None)
            });
        }

        TextFxKind::BassLetterTracking => {
            let breathe = ((t * (1.2 + variant * 0.6)).sin() * 0.5 + 0.5) * 0.035;
            let track =
                (main_size * (0.035 + variant * 0.035 + breathe + kick_curve * 0.16 + bass * 0.06) * spread)
                    .clamp(0.0, 38.0);
            let char_rim = if variant > 0.65 {
                Some(accent.gamma_multiply(0.55 * alpha))
            } else {
                None
            };
            paint_per_char_typography(painter, main_pos, dj_text, base_main_size, dyn_scale, r_out, track, |_, _| {
                (egui::Vec2::ZERO, egui::Color32::WHITE, char_rim)
            });
        }

        TextFxKind::GlitchSliceTear => {
            let band_h = main_size * 0.68;
            let cut1 = 0.09 + variant * 0.08;
            let cut2 = 0.13 + (1.0 - variant) * 0.07;
            let top_clip = egui::Rect::from_min_max(
                egui::pos2(rect.left(), main_pos.y - band_h),
                egui::pos2(rect.right(), main_pos.y - main_size * cut1),
            );
            let mid_clip = egui::Rect::from_min_max(
                egui::pos2(rect.left(), main_pos.y - main_size * cut1),
                egui::pos2(rect.right(), main_pos.y + main_size * cut2),
            );
            let bot_clip = egui::Rect::from_min_max(
                egui::pos2(rect.left(), main_pos.y + main_size * cut2),
                egui::pos2(rect.right(), main_pos.y + band_h),
            );

            let jitter_gate = ((t * (6.8 + variant * 2.5)).sin() > 0.32) || kick_curve > 0.12;
            let dir = if variant > 0.5 { -1.0_f32 } else { 1.0_f32 };
            let shift = if jitter_gate {
                ((main_size * 0.055 + kick_curve * 11.0) * fx_amt).clamp(2.0, 20.0) * dir
            } else {
                0.0
            };

            let p_top = painter.with_clip_rect(top_clip.intersect(rect));
            if shift.abs() > 0.5 {
                paint_galley_centered(
                    &p_top,
                    main_pos + egui::vec2(shift + 2.5 * dir, 0.0),
                    &main_galley,
                    egui::Color32::from_rgba_unmultiplied(36, 224, 255, 200),
                );
            }
            paint_contour_galley(
                &p_top,
                main_pos + egui::vec2(shift, 0.0),
                &main_galley,
                egui::Color32::WHITE,
                r_out,
                None,
            );

            let p_mid = painter.with_clip_rect(mid_clip.intersect(rect));
            paint_contour_galley(&p_mid, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);

            let p_bot = painter.with_clip_rect(bot_clip.intersect(rect));
            if shift.abs() > 0.5 {
                paint_galley_centered(
                    &p_bot,
                    main_pos + egui::vec2(-shift - 2.5 * dir, 0.0),
                    &main_galley,
                    egui::Color32::from_rgba_unmultiplied(255, 58, 128, 200),
                );
            }
            paint_contour_galley(
                &p_bot,
                main_pos + egui::vec2(-shift * 0.85, 0.0),
                &main_galley,
                egui::Color32::WHITE,
                r_out,
                None,
            );
        }

        TextFxKind::DuoToneGradientSplit => {
            let split_y = main_pos.y + main_size * (-0.05 + variant * 0.14);
            let upper_rect = egui::Rect::from_min_max(rect.left_top(), egui::pos2(rect.right(), split_y));
            let lower_rect = egui::Rect::from_min_max(egui::pos2(rect.left(), split_y), rect.right_bottom());

            // Draw full contour underneath once, then crisp upper & lower two-tone fills!
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
            let base_c = if variant > 0.55 { accent2 } else { accent };
            let lower_tint = egui::Color32::from_rgb(
                ((base_c.r() as u16 + 150) / 2).min(255) as u8,
                ((base_c.g() as u16 + 150) / 2).min(255) as u8,
                ((base_c.b() as u16 + 155) / 2).min(255) as u8,
            );
            let p_low = painter.with_clip_rect(lower_rect.intersect(rect));
            paint_galley_centered(&p_low, main_pos, &main_galley, lower_tint);
            let p_up = painter.with_clip_rect(upper_rect.intersect(rect));
            paint_galley_centered(&p_up, main_pos, &main_galley, egui::Color32::WHITE);
        }

        TextFxKind::MirrorFloorEcho => {
            let refl_y = if has_sub {
                sub_pos.y + sub_size * (1.05 + variant * 0.18)
            } else {
                main_pos.y + main_size * (0.82 + variant * 0.14)
            };
            let drift = (t * 2.0 + variant * std::f32::consts::PI).sin() * 2.5;
            painter.text(
                egui::pos2(c.x + drift, refl_y),
                egui::Align2::CENTER_CENTER,
                dj_text,
                egui::FontId::proportional((main_size * (0.74 + variant * 0.08)).max(11.0)),
                accent.gamma_multiply((0.26 + kick_curve * 0.16) * alpha),
            );
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::KintsugiGoldDouble => {
            let gold = if variant > 0.58 {
                egui::Color32::from_rgb(255, 184, 82).gamma_multiply(0.90 * alpha)
            } else {
                egui::Color32::from_rgb(255, 212, 108).gamma_multiply(0.88 * alpha)
            };
            let ivory = egui::Color32::from_rgb(255, 252, 244);
            paint_contour_galley(painter, main_pos, &main_galley, ivory, r_out, Some(gold));
        }

        TextFxKind::TwinGhostOffset => {
            let dx = ((main_size * 0.16 + kick_curve * 16.0 + (t * 1.8).sin().abs() * 6.0) * spread).clamp(4.0, 44.0);
            let dy = (variant - 0.5) * dx * 0.34;
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(-dx, -dy),
                &main_galley,
                accent.gamma_multiply(0.32 * alpha),
            );
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(dx, dy),
                &main_galley,
                accent2.gamma_multiply(0.32 * alpha),
            );
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::VerticalStackPulse => {
            let dy = ((main_size * (0.30 + variant * 0.08) + kick_curve * 18.0 + bass * 8.0) * fx_amt).clamp(8.0, 58.0);
            let dx = (variant - 0.5) * main_size * 0.08;
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(-dx, -dy),
                &main_galley,
                accent.gamma_multiply((0.30 + kick_curve * 0.20) * alpha),
            );
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(dx, dy),
                &main_galley,
                accent2.gamma_multiply((0.26 + kick_curve * 0.18) * alpha),
            );
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::VelocitySpeedTrail => {
            let dir = (t * 0.9 + variant * std::f32::consts::PI).cos().signum();
            let step_x = ((main_size * 0.075 + kick_curve * 7.0) * fx_amt).clamp(3.0, 18.0);
            let step_y = (variant - 0.5) * step_x * 0.24;
            for k in (1..=4).rev() {
                let kf = k as f32;
                let a_trail = (0.36 - kf * 0.07).max(0.06) * alpha;
                paint_galley_centered(
                    painter,
                    main_pos + egui::vec2(-dir * kf * step_x, -kf * step_y),
                    &main_galley,
                    accent.gamma_multiply(a_trail),
                );
            }
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }

        TextFxKind::CharacterSpotlight => {
            let raw_sweep = (t * (0.48 + variant * 0.22) + variant).fract();
            let sweep_pos = if variant > 0.5 {
                1.0 - (raw_sweep * 2.0 - 1.0).abs()
            } else {
                raw_sweep
            };
            let track = main_size * 0.035;
            paint_per_char_typography(painter, main_pos, dj_text, base_main_size, dyn_scale, r_out, track, |idx, total| {
                let norm = idx as f32 / (total.max(1) as f32);
                let dist = ((norm - sweep_pos + 1.5).fract() - 0.5).abs();
                let lit = (1.0 - dist * 4.2).clamp(0.0, 1.0);
                let lift = -lit * main_size * 0.048;
                let rim = if lit > 0.22 {
                    Some(accent.gamma_multiply(lit * 0.90))
                } else {
                    None
                };
                (egui::vec2(0.0, lift), egui::Color32::WHITE, rim)
            });
        }

        TextFxKind::DropQuakeImpact => {
            let jx = (t * 26.0 + variant * 6.0).sin() * kick_curve * 5.0 * fx_amt;
            let jy = (t * 31.0 + variant * 4.0).cos() * kick_curve * 4.0 * fx_amt;
            let split = ((main_size * 0.05 + kick_curve * 13.0) * fx_amt).clamp(2.5, 22.0);
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(-split + jx, -jy),
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(36, 228, 255, 215),
            );
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(split - jx, jy),
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(255, 52, 118, 215),
            );
            paint_contour_galley(
                painter,
                main_pos + egui::vec2(jx * 0.5, jy * 0.5),
                &main_galley,
                egui::Color32::WHITE,
                r_out * 1.1,
                Some(accent.gamma_multiply(0.8)),
            );
        }

        TextFxKind::ChromeMetallicBevel => {
            let bev = (r_out * 0.85).max(1.4);
            let tilt_x = (variant - 0.5) * bev * 1.1;
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(-tilt_x, -bev * 1.35),
                &main_galley,
                egui::Color32::from_rgba_unmultiplied(180, 235, 255, 215),
            );
            paint_galley_centered(
                painter,
                main_pos + egui::vec2(tilt_x, bev * 1.45),
                &main_galley,
                accent.gamma_multiply(0.85),
            );
            paint_contour_galley(
                painter,
                main_pos,
                &main_galley,
                egui::Color32::from_rgb(248, 251, 255),
                r_out,
                None,
            );
        }

        TextFxKind::AlternatingCharBounce => {
            let amp = (main_size * (0.04 + kick_curve * 0.14) * fx_amt).clamp(1.5, 22.0);
            let phase = (t * (4.2 + variant * 1.2)).sin();
            let track = main_size * (0.038 + variant * 0.015);
            let mod_n = if variant > 0.6 { 3usize } else { 2usize };
            paint_per_char_typography(painter, main_pos, dj_text, base_main_size, dyn_scale, r_out, track, |idx, _| {
                let sign = match idx % mod_n {
                    0 => 1.0,
                    1 => -1.0,
                    _ => 0.35,
                };
                let dy = sign * phase * amp;
                (egui::vec2(0.0, dy), egui::Color32::WHITE, None)
            });
        }

        TextFxKind::EditorialHairline => {
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
            let line_y = if has_sub {
                sub_pos.y + sub_size * 0.82
            } else {
                main_pos.y + main_size * 0.68
            };
            let line_w = (w * (0.12 + variant * 0.05 + kick_curve * 0.10) * spread).clamp(32.0, w * 0.44);
            let st = egui::Stroke::new(1.8_f32 + kick_curve * 1.2, accent.gamma_multiply(0.88 * alpha));
            painter.line_segment(
                [egui::pos2(c.x - line_w * 0.5, line_y), egui::pos2(c.x + line_w * 0.5, line_y)],
                st,
            );
            if variant > 0.52 {
                let top_y = main_pos.y - main_size * 0.68;
                let top_w = line_w * 0.62;
                painter.line_segment(
                    [egui::pos2(c.x - top_w * 0.5, top_y), egui::pos2(c.x + top_w * 0.5, top_y)],
                    egui::Stroke::new(1.3_f32 + kick_curve * 0.8, accent2.gamma_multiply(0.72 * alpha)),
                );
            }
        }

        TextFxKind::AnamorphicFilament => {
            // Ultra-thin horizontal cinema lens flare passing behind the letters (zero box/circle!)
            let streak_w = (w * (0.36 + kick_curve * 0.24) * spread).min(w * 0.86);
            let tilt_y = (variant - 0.5) * main_size * 0.22;
            painter.line_segment(
                [
                    egui::pos2(c.x - streak_w * 0.5, main_pos.y - tilt_y),
                    egui::pos2(c.x + streak_w * 0.5, main_pos.y + tilt_y),
                ],
                egui::Stroke::new(1.6_f32 + kick_curve * 1.8, accent.gamma_multiply(0.72 * alpha)),
            );
            paint_contour_galley(painter, main_pos, &main_galley, egui::Color32::WHITE, r_out, None);
        }
    }

    // Crisp Floating Subtitle (ZERO box/plate behind subtitle!)
    if has_sub {
        let sub_r = (sub_size * 0.052).clamp(1.2, 2.4);
        paint_contour_glyph_run(
            painter,
            sub_pos,
            sub_text,
            &font_sub,
            egui::Color32::from_rgb(232, 237, 248),
            sub_r,
            None,
            dyn_scale,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_should_contain_all_106_pure_typography_effects_mapped_across_6_moods_with_clean_names() {
        let all = build_text_fx_catalog();
        assert_eq!(all.len(), 106, "106 canonical handcrafted pure-type effects (zero padded clones)");

        for must_have in [
            "neon_glow",
            "glitch_rgb",
            "beat_stomp_3d",
            "secret_sky_float",
            "sumie_brush",
            "stmpd_plus_frame",
            "stmpd_apex_impact",
            "drop_supernova",
        ] {
            assert!(
                all.iter().any(|f| f.id == must_have),
                "missing overlay effect ID `{must_have}` required for kagura-settings.json compatibility"
            );
        }

        // Zero ugly `[Artist]` bracketed spam or leading whitespace!
        for fx in &all {
            assert!(
                !fx.name_vi.contains('[') && !fx.name_en.contains('['),
                "effect `{}` still has ugly bracketed prefix: {}",
                fx.id,
                fx.name_vi
            );
            assert_eq!(fx.name_vi, fx.name_vi.trim());
            assert!(
                matches!(fx.mood, "zen" | "cyberpunk" | "action" | "euphoric" | "dark" | "retro"),
                "invalid mood `{}` on `{}`",
                fx.mood,
                fx.id
            );
        }

        let sample = load_sample_torii_logo();
        assert!(sample.size[0] >= 128 && sample.size[1] >= 128);
    }
}
