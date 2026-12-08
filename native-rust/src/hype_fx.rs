//! Native GPU Crowd Hype Engine — Full 20 Live DJ Performance Pads (4 Rows × 5 Pads).
//!
//! Keyboard-mirrored 4×5 DJ Performance Matrix (ZERO collision with `Space`, `B` Blackout, `1..6` Moods, `[ ] \`):
//! - Row 1 (`Q W E R T`) — Crowd Callouts: `3-2-1 DROP`, `HANDS UP`, `JUMP!`, `MAKE SOME NOISE`, `LEFT / RIGHT`
//! - Row 2 (`Y U I O P`) — Mainstage Rig & Pyro: `CRYO CO2 JET` (Hold), `16-LASER FAN`, `BLINDER STROBE` (Hold), `CONFETTI CANNON`, `RAVE SIREN` (Toggle)
//! - Row 3 (`A S D F G`) — Anime Visual Strikes: `SAKURA BURST`, `KATANA SLASH`, `DOMAIN EXPANSION` (Toggle), `HYPERDRIVE` (Hold), `THUNDER STRIKE`
//! - Row 4 (`H J K L ;`) — Drop Climax & Signature: `DJ SHOUTOUT`, `TRIPLE SHOCKWAVE`, `CINEMA FREEZE` (Hold), `SINGULARITY`, `ENCORE` (Toggle)
//!
//! Strictly clipped to `rect`, respects `safe_strobe` (`<= 3 Hz`), and renders crisp festival-grade
//! volumetric cones, multi-pass laser/lightning cores, notched sakura petals, tumbling metallic confetti,
//! crescent katana arcs, and pure floating typography with zero flat oversized blobs.

use std::f32::consts::{PI, TAU};
use std::sync::Arc;
use std::time::Instant;

use eframe::egui;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CrowdHypeId {
    // Row 1: Q W E R T
    CountdownDrop,
    HandsUp,
    Jump,
    MakeNoise,
    LeftRightWave,
    // Row 2: Y U I O P
    CryoCo2Jet,
    LaserFanDrop,
    WhiteoutStrobe,
    ConfettiCannon,
    RaveSiren,
    // Row 3: A S D F G
    SakuraBurst,
    KatanaSlash,
    DomainDarken,
    SpeedlineHyper,
    ThunderStrike,
    // Row 4: H J K L ;
    DjShoutout,
    ShockwaveDrop,
    CinemaFreeze,
    SingularityDrop,
    Encore,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HypeTriggerKind {
    OneShot,
    Hold,
    Toggle,
}

#[derive(Debug, Clone, Copy)]
pub struct CrowdHypeSpec {
    pub id: CrowdHypeId,
    pub key_label: &'static str,
    pub egui_key: egui::Key,
    pub name_vi: &'static str,
    pub name_en: &'static str,
    pub duration_secs: f32,
    pub kind: HypeTriggerKind,
}

impl CrowdHypeSpec {
    pub fn label(&self, is_en: bool) -> &'static str {
        if is_en {
            self.name_en
        } else {
            self.name_vi
        }
    }
}

pub const CROWD_HYPE_SPECS: [CrowdHypeSpec; 20] = [
    // ================= ROW 1: Q W E R T (Crowd Callouts) =================
    CrowdHypeSpec {
        id: CrowdHypeId::CountdownDrop,
        key_label: "Q",
        egui_key: egui::Key::Q,
        name_vi: "Đếm ngược Drop",
        name_en: "3-2-1 drop",
        duration_secs: 3.2,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::HandsUp,
        key_label: "W",
        egui_key: egui::Key::W,
        name_vi: "Giơ tay lên",
        name_en: "Hands up",
        duration_secs: 3.0,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::Jump,
        key_label: "E",
        egui_key: egui::Key::E,
        name_vi: "Nhảy theo nhịp",
        name_en: "Jump!",
        duration_secs: 2.5,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::MakeNoise,
        key_label: "R",
        egui_key: egui::Key::R,
        name_vi: "Hò reo cùng DJ",
        name_en: "Make some noise",
        duration_secs: 3.0,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::LeftRightWave,
        key_label: "T",
        egui_key: egui::Key::T,
        name_vi: "Quét Trái - Phải",
        name_en: "Left - Right wave",
        duration_secs: 3.2,
        kind: HypeTriggerKind::OneShot,
    },
    // ================= ROW 2: Y U I O P (Mainstage Rig & Pyro) =================
    CrowdHypeSpec {
        id: CrowdHypeId::CryoCo2Jet,
        key_label: "Y",
        egui_key: egui::Key::Y,
        name_vi: "Pháo khói CO2",
        name_en: "Cryo CO2 jet",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Hold,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::LaserFanDrop,
        key_label: "U",
        egui_key: egui::Key::U,
        name_vi: "Quạt laser 16 tia",
        name_en: "16-Laser fan",
        duration_secs: 3.5,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::WhiteoutStrobe,
        key_label: "I",
        egui_key: egui::Key::I,
        name_vi: "Chớp trắng Blinder",
        name_en: "White-out strobe",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Hold,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::ConfettiCannon,
        key_label: "O",
        egui_key: egui::Key::O,
        name_vi: "Pháo kim tuyến",
        name_en: "Confetti cannon",
        duration_secs: 4.0,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::RaveSiren,
        key_label: "P",
        egui_key: egui::Key::P,
        name_vi: "Đèn xoay Rave Siren",
        name_en: "Rave siren",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Toggle,
    },
    // ================= ROW 3: A S D F G (Anime Visual Strikes) =================
    CrowdHypeSpec {
        id: CrowdHypeId::SakuraBurst,
        key_label: "A",
        egui_key: egui::Key::A,
        name_vi: "Bão hoa anh đào",
        name_en: "Sakura burst",
        duration_secs: 4.0,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::KatanaSlash,
        key_label: "S",
        egui_key: egui::Key::S,
        name_vi: "Chém tia katana",
        name_en: "Katana slash",
        duration_secs: 1.1,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::DomainDarken,
        key_label: "D",
        egui_key: egui::Key::D,
        name_vi: "Lãnh địa hắc ám",
        name_en: "Domain expansion",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Toggle,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::SpeedlineHyper,
        key_label: "F",
        egui_key: egui::Key::F,
        name_vi: "Tăng tốc siêu thanh",
        name_en: "Hyperdrive",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Hold,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::ThunderStrike,
        key_label: "G",
        egui_key: egui::Key::G,
        name_vi: "Tia sét giáng trần",
        name_en: "Thunder strike",
        duration_secs: 1.4,
        kind: HypeTriggerKind::OneShot,
    },
    // ================= ROW 4: H J K L ; (Drop Climax & Signature) =================
    CrowdHypeSpec {
        id: CrowdHypeId::DjShoutout,
        key_label: "H",
        egui_key: egui::Key::H,
        name_vi: "Lời chào DJ",
        name_en: "DJ shoutout",
        duration_secs: 4.0,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::ShockwaveDrop,
        key_label: "J",
        egui_key: egui::Key::J,
        name_vi: "Sóng xung kích kép",
        name_en: "Triple shockwave",
        duration_secs: 2.8,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::CinemaFreeze,
        key_label: "K",
        egui_key: egui::Key::K,
        name_vi: "Khung 21:9 chờ Drop",
        name_en: "Cinema pre-drop",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Hold,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::SingularityDrop,
        key_label: "L",
        egui_key: egui::Key::L,
        name_vi: "Hố đen phát nổ",
        name_en: "Singularity burst",
        duration_secs: 3.2,
        kind: HypeTriggerKind::OneShot,
    },
    CrowdHypeSpec {
        id: CrowdHypeId::Encore,
        key_label: ";",
        egui_key: egui::Key::Semicolon,
        name_vi: "Biểu diễn thêm",
        name_en: "Encore",
        duration_secs: 0.0,
        kind: HypeTriggerKind::Toggle,
    },
];

#[derive(Debug, Clone)]
pub struct ActiveHypeSlot {
    pub id: CrowdHypeId,
    pub started_at: Instant,
    pub duration_secs: f32,
    pub held_by_mouse: bool,
    pub held_by_key: bool,
}

#[derive(Debug, Default, Clone)]
pub struct HypeRuntime {
    pub active: Vec<ActiveHypeSlot>,
}

impl HypeRuntime {
    pub fn clear_all(&mut self) {
        self.active.clear();
    }

    pub fn is_active(&self, id: CrowdHypeId) -> bool {
        self.active.iter().any(|s| s.id == id)
    }

    pub fn remaining_fraction(&self, id: CrowdHypeId, now: Instant) -> Option<f32> {
        let slot = self.active.iter().find(|s| s.id == id)?;
        if slot.duration_secs <= 0.0 {
            Some(1.0)
        } else {
            let elapsed = now.duration_since(slot.started_at).as_secs_f32();
            Some((1.0 - elapsed / slot.duration_secs).clamp(0.0, 1.0))
        }
    }

    pub fn trigger_by_id(&mut self, id: CrowdHypeId, now: Instant) {
        if let Some(spec) = CROWD_HYPE_SPECS.iter().find(|s| s.id == id) {
            match spec.kind {
                HypeTriggerKind::OneShot => self.trigger_oneshot_or_toggle(spec, now),
                HypeTriggerKind::Toggle => {
                    if !self.is_active(id) {
                        self.trigger_oneshot_or_toggle(spec, now);
                    }
                }
                HypeTriggerKind::Hold => {
                    if let Some(ex) = self.active.iter_mut().find(|s| s.id == id) {
                        ex.started_at = now;
                        ex.duration_secs = 1.8;
                    } else {
                        self.active.push(ActiveHypeSlot {
                            id,
                            started_at: now,
                            duration_secs: 1.8,
                            held_by_mouse: false,
                            held_by_key: false,
                        });
                    }
                }
            }
        }
    }

    pub fn trigger_oneshot_or_toggle(&mut self, spec: &CrowdHypeSpec, now: Instant) {
        match spec.kind {
            HypeTriggerKind::OneShot => {
                if let Some(existing) = self.active.iter_mut().find(|s| s.id == spec.id) {
                    existing.started_at = now;
                    existing.duration_secs = spec.duration_secs;
                } else {
                    self.active.push(ActiveHypeSlot {
                        id: spec.id,
                        started_at: now,
                        duration_secs: spec.duration_secs,
                        held_by_mouse: false,
                        held_by_key: false,
                    });
                }
            }
            HypeTriggerKind::Toggle => {
                if let Some(pos) = self.active.iter().position(|s| s.id == spec.id) {
                    self.active.remove(pos);
                } else {
                    self.active.push(ActiveHypeSlot {
                        id: spec.id,
                        started_at: now,
                        duration_secs: 0.0,
                        held_by_mouse: false,
                        held_by_key: false,
                    });
                }
            }
            HypeTriggerKind::Hold => {}
        }
    }

    pub fn set_hold_state(&mut self, spec: &CrowdHypeSpec, by_key: Option<bool>, by_mouse: Option<bool>, now: Instant) {
        if spec.kind != HypeTriggerKind::Hold {
            return;
        }
        if let Some(slot) = self.active.iter_mut().find(|s| s.id == spec.id) {
            slot.duration_secs = 0.0;
            if let Some(k) = by_key {
                slot.held_by_key = k;
            }
            if let Some(m) = by_mouse {
                slot.held_by_mouse = m;
            }
            if !slot.held_by_key && !slot.held_by_mouse {
                let id = spec.id;
                self.active.retain(|s| s.id != id);
            }
        } else {
            let hk = by_key.unwrap_or(false);
            let hm = by_mouse.unwrap_or(false);
            if hk || hm {
                self.active.push(ActiveHypeSlot {
                    id: spec.id,
                    started_at: now,
                    duration_secs: 0.0,
                    held_by_mouse: hm,
                    held_by_key: hk,
                });
            }
        }
    }

    pub fn prune_expired(&mut self, now: Instant) {
        self.active.retain(|s| {
            if s.duration_secs <= 0.0 {
                true
            } else {
                now.duration_since(s.started_at).as_secs_f32() < s.duration_secs
            }
        });
    }
}

// ============================================================================
// Festival Lighting & Vector Geometry Helpers (60 FPS Zero-Blob Precision)
// ============================================================================

#[inline]
fn with_alpha(col: egui::Color32, alpha: f32) -> egui::Color32 {
    let a = (alpha.clamp(0.0, 1.0) * 255.0) as u8;
    egui::Color32::from_rgba_unmultiplied(col.r(), col.g(), col.b(), a)
}

/// Draws a crisp 2-layer volumetric festival spotlight cone (`origin` -> spread fan at `length`).
#[allow(clippy::too_many_arguments)]
fn paint_volumetric_cone(
    painter: &egui::Painter,
    origin: egui::Pos2,
    angle: f32,
    half_spread: f32,
    length: f32,
    color: egui::Color32,
    intensity: f32,
) {
    if intensity <= 0.01 {
        return;
    }
    let dir = egui::vec2(angle.cos(), angle.sin());
    let perp = egui::vec2(-dir.y, dir.x);
    let tip_center = origin + dir * length;

    // Outer soft volumetric mist cone
    let outer_w = length * half_spread.tan().abs().max(0.04);
    let near_w = (outer_w * 0.04).clamp(1.2, 5.0);
    let outer_poly = vec![
        origin - perp * near_w,
        origin + perp * near_w,
        tip_center + perp * outer_w,
        tip_center - perp * outer_w,
    ];
    painter.add(egui::Shape::convex_polygon(
        outer_poly,
        with_alpha(color, 0.16 * intensity),
        egui::Stroke::NONE,
    ));

    // Inner concentrated beam cone
    let inner_w = outer_w * 0.42;
    let inner_poly = vec![
        origin - perp * (near_w * 0.55),
        origin + perp * (near_w * 0.55),
        tip_center + perp * inner_w,
        tip_center - perp * inner_w,
    ];
    painter.add(egui::Shape::convex_polygon(
        inner_poly,
        with_alpha(color, 0.28 * intensity),
        egui::Stroke::NONE,
    ));

    // Hot white axial core filament
    painter.line_segment(
        [origin, origin + dir * (length * 0.86)],
        egui::Stroke::new(1.8_f32, with_alpha(egui::Color32::WHITE, 0.55 * intensity)),
    );
}

/// Draws a crisp 4-point anamorphic concert lens star flare (fixture bulb / spark / supernova).
fn paint_star_flare(
    painter: &egui::Painter,
    center: egui::Pos2,
    radius: f32,
    color: egui::Color32,
    intensity: f32,
) {
    if intensity <= 0.01 || radius <= 0.5 {
        return;
    }
    let h_len = radius * 2.4;
    let v_len = radius * 1.1;
    let thin = (radius * 0.14).max(1.2);
    // Horizontal anamorphic streak
    let h_poly = vec![
        center + egui::vec2(-h_len, 0.0),
        center + egui::vec2(0.0, -thin),
        center + egui::vec2(h_len, 0.0),
        center + egui::vec2(0.0, thin),
    ];
    painter.add(egui::Shape::convex_polygon(
        h_poly,
        with_alpha(color, 0.65 * intensity),
        egui::Stroke::NONE,
    ));
    // Vertical cross streak
    let v_poly = vec![
        center + egui::vec2(0.0, -v_len),
        center + egui::vec2(thin * 0.8, 0.0),
        center + egui::vec2(0.0, v_len),
        center + egui::vec2(-thin * 0.8, 0.0),
    ];
    painter.add(egui::Shape::convex_polygon(
        v_poly,
        with_alpha(egui::Color32::WHITE, 0.72 * intensity),
        egui::Stroke::NONE,
    ));
    // Tight bright core diamond
    let core = (radius * 0.26).max(2.0);
    painter.add(egui::Shape::convex_polygon(
        vec![
            center + egui::vec2(-core, 0.0),
            center + egui::vec2(0.0, -core),
            center + egui::vec2(core, 0.0),
            center + egui::vec2(0.0, core),
        ],
        with_alpha(egui::Color32::WHITE, 0.92 * intensity),
        egui::Stroke::NONE,
    ));
}

/// Draws a crisp multi-pass glowing laser or lightning beam segment (halo + colored sheath + white core).
fn paint_glow_beam(
    painter: &egui::Painter,
    a: egui::Pos2,
    b: egui::Pos2,
    core_w: f32,
    color: egui::Color32,
    intensity: f32,
) {
    if intensity <= 0.01 {
        return;
    }
    painter.line_segment([a, b], egui::Stroke::new(core_w * 4.2, with_alpha(color, 0.16 * intensity)));
    painter.line_segment([a, b], egui::Stroke::new(core_w * 2.0, with_alpha(color, 0.55 * intensity)));
    painter.line_segment(
        [a, b],
        egui::Stroke::new(core_w.max(1.2), with_alpha(egui::Color32::WHITE, 0.92 * intensity)),
    );
}

/// Draws a regular inscribed polygon (for anime Domain Expansion sacred geometry).
fn paint_regular_polygon(
    painter: &egui::Painter,
    center: egui::Pos2,
    radius: f32,
    sides: usize,
    rot: f32,
    stroke: egui::Stroke,
) {
    let mut pts = Vec::with_capacity(sides + 1);
    for i in 0..=sides {
        let a = rot + (i as f32 / sides as f32) * TAU;
        pts.push(center + egui::vec2(a.cos() * radius, a.sin() * radius));
    }
    painter.add(egui::Shape::line(pts, stroke));
}

fn paint_crisp_banner(
    painter: &egui::Painter,
    pos: egui::Pos2,
    text: &str,
    font_size: f32,
    accent: egui::Color32,
    alpha: f32,
) {
    if alpha <= 0.02 {
        return;
    }
    // 100% Pure Floating Festival Callout Typography — ZERO background pill box or border frame!
    let font = egui::FontId::proportional(font_size);
    let galley = painter.layout_no_wrap(text.to_owned(), font, egui::Color32::WHITE);
    let base_tl = pos - galley.size() * 0.5;
    let shadow = with_alpha(egui::Color32::from_rgb(3, 5, 12), 0.72 * alpha);
    let obsidian = with_alpha(egui::Color32::from_rgb(4, 6, 15), 0.96 * alpha);
    let r = (font_size * 0.052).clamp(1.6, 4.4);
    let ext = (r * 1.2).clamp(2.0, 5.4);

    // Chromatic accent depth layer
    painter.add(egui::Shape::galley_with_override_text_color(
        base_tl + egui::vec2(ext, ext * 0.85),
        Arc::clone(&galley),
        with_alpha(accent, 0.86 * alpha),
    ));
    painter.add(egui::Shape::galley_with_override_text_color(
        base_tl + egui::vec2(0.0, ext * 1.45),
        Arc::clone(&galley),
        shadow,
    ));

    let rd = r * 0.72;
    for (dx, dy) in [
        (-r, 0.0),
        (r, 0.0),
        (0.0, -r),
        (0.0, r),
        (-rd, -rd),
        (rd, -rd),
        (-rd, rd),
        (rd, rd),
    ] {
        painter.add(egui::Shape::galley_with_override_text_color(
            base_tl + egui::vec2(dx, dy),
            Arc::clone(&galley),
            obsidian,
        ));
    }
    painter.add(egui::Shape::galley_with_override_text_color(
        base_tl,
        galley,
        with_alpha(egui::Color32::WHITE, alpha),
    ));

    // Sleek hairline energy underline flare (zero pill box)
    let half_w = (text.len() as f32 * font_size * 0.24).clamp(28.0, 260.0);
    let y_line = pos.y + font_size * 0.62;
    painter.line_segment(
        [egui::pos2(pos.x - half_w, y_line), egui::pos2(pos.x + half_w, y_line)],
        egui::Stroke::new(2.0_f32, with_alpha(accent, 0.70 * alpha)),
    );
    painter.line_segment(
        [
            egui::pos2(pos.x - half_w * 0.45, y_line),
            egui::pos2(pos.x + half_w * 0.45, y_line),
        ],
        egui::Stroke::new(1.4_f32, with_alpha(egui::Color32::WHITE, 0.85 * alpha)),
    );
}

#[allow(clippy::too_many_arguments, clippy::too_many_lines)]
pub fn paint_active_hype_effects(
    painter: &egui::Painter,
    rect: egui::Rect,
    runtime: &HypeRuntime,
    now: Instant,
    time_secs: f32,
    punch: f32,
    safe_strobe: bool,
    shoutout_text: &str,
    palette: [[f32; 3]; 5],
) {
    if runtime.active.is_empty() {
        return;
    }
    // Hard clip guarantee: no Hype particle, cone, or ring can ever bleed outside the stage/preview rect!
    let clipped = painter.with_clip_rect(rect);
    let painter = &clipped;

    let c = rect.center();
    let w = rect.width().max(16.0);
    let h = rect.height().max(16.0);
    let diag = w.hypot(h);
    let acc1 = egui::Color32::from_rgb(
        (palette[1][0].clamp(0.0, 1.0) * 255.0) as u8,
        (palette[1][1].clamp(0.0, 1.0) * 255.0) as u8,
        (palette[1][2].clamp(0.0, 1.0) * 255.0) as u8,
    );
    let acc2 = egui::Color32::from_rgb(
        (palette[2][0].clamp(0.0, 1.0) * 255.0) as u8,
        (palette[2][1].clamp(0.0, 1.0) * 255.0) as u8,
        (palette[2][2].clamp(0.0, 1.0) * 255.0) as u8,
    );

    for slot in &runtime.active {
        let elapsed = now.duration_since(slot.started_at).as_secs_f32();
        let prog = if slot.duration_secs > 0.0 {
            (elapsed / slot.duration_secs).clamp(0.0, 1.0)
        } else {
            0.5
        };
        let env_in = (elapsed * 6.5).clamp(0.0, 1.0);
        let env_out = if slot.duration_secs > 0.0 {
            ((1.0 - prog) * 4.5).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let env = (env_in * env_out).clamp(0.0, 1.0);

        match slot.id {
            CrowdHypeId::CountdownDrop => {
                let (stage_txt, step_col, is_drop) = if prog < 0.25 {
                    ("3", acc1, false)
                } else if prog < 0.50 {
                    ("2", acc2, false)
                } else if prog < 0.75 {
                    ("1", egui::Color32::from_rgb(255, 168, 48), false)
                } else {
                    ("DROP!", egui::Color32::from_rgb(255, 64, 52), true)
                };
                let step_t = (prog * 4.0).fract();
                let slam = (1.0 - step_t).powf(2.4);
                let anchor = egui::pos2(c.x, rect.top() + h * 0.24);

                // Radar countdown ring & radial tick marks
                let ring_r = h * (0.11 + step_t * 0.09);
                painter.circle_stroke(
                    anchor,
                    ring_r,
                    egui::Stroke::new(2.2 + slam * 3.0, with_alpha(step_col, 0.75 * (1.0 - step_t * 0.65))),
                );
                for k in 0..12 {
                    let a = (k as f32 / 12.0) * TAU + time_secs * 1.4;
                    let r0 = ring_r * 1.08;
                    let r1 = ring_r * 1.22;
                    painter.line_segment(
                        [anchor + egui::vec2(a.cos() * r0, a.sin() * r0), anchor + egui::vec2(a.cos() * r1, a.sin() * r1)],
                        egui::Stroke::new(1.5_f32, with_alpha(egui::Color32::WHITE, 0.55 * (1.0 - step_t * 0.5))),
                    );
                }
                if is_drop {
                    for k in 0..16 {
                        let a = (k as f32 / 16.0) * TAU;
                        let r0 = h * (0.06 + step_t * 0.18);
                        let r1 = h * (0.14 + step_t * 0.52);
                        paint_glow_beam(
                            painter,
                            anchor + egui::vec2(a.cos() * r0, a.sin() * r0),
                            anchor + egui::vec2(a.cos() * r1, a.sin() * r1),
                            1.8,
                            step_col,
                            (1.0 - step_t) * 0.9,
                        );
                    }
                }
                let sz = (h * (0.14 + 0.07 * slam)).clamp(20.0, 210.0);
                paint_crisp_banner(painter, anchor, stage_txt, sz, step_col, env);
            }

            CrowdHypeId::HandsUp => {
                // Rising luminous chevron waves on left & right wings
                for side in [-1.0_f32, 1.0_f32] {
                    let cx = c.x + side * w * 0.36;
                    for k in 0..4 {
                        let phase = (elapsed * 1.45 + k as f32 * 0.25).fract();
                        let y = rect.bottom() - phase * h * 0.88;
                        let fade = (phase * 4.0).min(1.0) * (1.0 - phase) * env;
                        let span = w * 0.065;
                        let apex = h * 0.042;
                        let pts = vec![
                            egui::pos2(cx - span, y + apex),
                            egui::pos2(cx, y),
                            egui::pos2(cx + span, y + apex),
                        ];
                        painter.add(egui::Shape::line(pts.clone(), egui::Stroke::new(4.2_f32, with_alpha(acc1, 0.35 * fade))));
                        painter.add(egui::Shape::line(pts, egui::Stroke::new(1.8_f32, with_alpha(egui::Color32::WHITE, 0.85 * fade))));
                    }
                }
                let sz = (h * (0.064 + punch * 0.015)).clamp(12.0, 86.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.16), "PUT YOUR HANDS UP!", sz, acc1, env);
            }

            CrowdHypeId::Jump => {
                // Kinetic upward stage pillars on edges synced to jump bounce
                let bounce_phase = (time_secs * 9.0).sin().abs();
                for side in [-1.0_f32, 1.0_f32] {
                    for k in 0..3 {
                        let x = c.x + side * w * (0.34 + k as f32 * 0.06);
                        let pillar_h = h * (0.16 + bounce_phase * 0.34 * (1.0 - k as f32 * 0.22));
                        paint_volumetric_cone(
                            painter,
                            egui::pos2(x, rect.bottom()),
                            -PI * 0.5,
                            0.08,
                            pillar_h,
                            if k % 2 == 0 { acc2 } else { acc1 },
                            0.75 * env,
                        );
                    }
                }
                let bounce_y = -bounce_phase * h * 0.045;
                let sz = (h * (0.068 + punch * 0.016)).clamp(12.0, 88.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(c.x, rect.top() + h * 0.16 + bounce_y),
                    "JUMP! JUMP! JUMP!",
                    sz,
                    acc2,
                    env,
                );
            }

            CrowdHypeId::MakeNoise => {
                // Crossing stadium searchlights from lower corners
                for side in [-1.0_f32, 1.0_f32] {
                    let origin = egui::pos2(c.x + side * w * 0.44, rect.bottom());
                    for k in 0..3 {
                        let sway = (time_secs * 3.2 + k as f32 * 1.1) * side;
                        let base_ang = -PI * 0.5 - side * (0.28 + k as f32 * 0.14);
                        let ang = base_ang + sway.sin() * 0.18;
                        paint_volumetric_cone(
                            painter,
                            origin,
                            ang,
                            0.065,
                            diag * 0.85,
                            if k % 2 == 0 { acc1 } else { acc2 },
                            0.75 * env,
                        );
                    }
                    paint_star_flare(painter, origin + egui::vec2(0.0, -4.0), h * 0.032, acc1, 0.85 * env);
                }
                let sz = (h * (0.066 + punch * 0.015)).clamp(12.0, 88.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.16), "MAKE SOME NOISE!", sz, acc1, env);
            }

            CrowdHypeId::LeftRightWave => {
                // Directional volumetric spotlight sweep + animated chevrons (no flat rectangle)
                let left_turn = ((elapsed * 2.4) as usize).is_multiple_of(2);
                let side = if left_turn { -1.0_f32 } else { 1.0_f32 };
                let anchor_x = c.x + side * w * 0.25;
                let origin = egui::pos2(c.x + side * w * 0.48, rect.top());
                paint_volumetric_cone(
                    painter,
                    origin,
                    PI * 0.5 - side * 0.34,
                    0.34,
                    diag * 0.95,
                    if left_turn { acc1 } else { acc2 },
                    0.75 * env,
                );
                // Animated directional chevrons
                for k in 0..3 {
                    let ch_x = anchor_x + side * (k as f32 * w * 0.045) + side * (time_secs * 5.0).sin() * 6.0;
                    let ch_y = rect.top() + h * 0.29;
                    let cw = w * 0.018;
                    let ch = h * 0.028;
                    let pts = vec![
                        egui::pos2(ch_x - side * cw, ch_y - ch),
                        egui::pos2(ch_x + side * cw, ch_y),
                        egui::pos2(ch_x - side * cw, ch_y + ch),
                    ];
                    painter.add(egui::Shape::line(pts, egui::Stroke::new(2.6_f32, with_alpha(egui::Color32::WHITE, 0.8 * env))));
                }
                let txt = if left_turn { "<< LEFT SIDE!" } else { "RIGHT SIDE! >>" };
                let sz = (h * 0.062).clamp(12.0, 82.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(anchor_x, rect.top() + h * 0.18),
                    txt,
                    sz,
                    if left_turn { acc1 } else { acc2 },
                    env,
                );
            }

            CrowdHypeId::CryoCo2Jet => {
                // Pressurized Mainstage CO2 Cryo Jets: tapered mist plumes + fast frost velocity streaks (zero polka dots!)
                for side in [-1.0_f32, 1.0_f32] {
                    let nozzle = egui::pos2(c.x + side * w * 0.28, rect.bottom());
                    let tilt = -PI * 0.5 - side * 0.09;
                    let jet_len = h * (0.78 + punch * 0.12);
                    // Primary layered mist cones
                    paint_volumetric_cone(
                        painter,
                        nozzle,
                        tilt + (time_secs * 11.0).sin() * 0.025,
                        0.15,
                        jet_len,
                        egui::Color32::from_rgb(190, 232, 255),
                        0.85,
                    );
                    paint_volumetric_cone(
                        painter,
                        nozzle,
                        tilt - (time_secs * 14.0).cos() * 0.02,
                        0.085,
                        jet_len * 0.88,
                        egui::Color32::from_rgb(240, 250, 255),
                        0.95,
                    );
                    // Fast pressurized cryo frost streaks shooting upward inside the cone
                    let dir = egui::vec2(tilt.cos(), tilt.sin());
                    let perp = egui::vec2(-dir.y, dir.x);
                    for s in 0..14 {
                        let fs = s as f32;
                        let rise = (time_secs * (3.2 + (fs * 0.37).fract() * 1.4) + fs * 0.19).fract();
                        let lateral = ((fs * 1.618).fract() - 0.5) * 2.0 * (rise * h * 0.11 + 3.0);
                        let p0 = nozzle + dir * (rise * jet_len * 0.85) + perp * lateral;
                        let p1 = p0 + dir * (h * 0.09 * (0.5 + rise * 0.6));
                        let a = (1.0 - rise) * 0.65;
                        painter.line_segment([p0, p1], egui::Stroke::new(2.2_f32, with_alpha(egui::Color32::WHITE, a)));
                    }
                    paint_star_flare(painter, nozzle + egui::vec2(0.0, -3.0), h * 0.036, egui::Color32::from_rgb(160, 225, 255), 0.95);
                }
            }

            CrowdHypeId::LaserFanDrop => {
                // 16-Beam Mainstage Overhead Laser Rig: dual truss banks + volumetric cones + white-hot cores
                let fade = (1.0 - prog * 0.68).clamp(0.0, 1.0) * env_in;
                let left_rig = egui::pos2(c.x - w * 0.24, rect.top() + 2.0);
                let right_rig = egui::pos2(c.x + w * 0.24, rect.top() + 2.0);
                for i in 0..16 {
                    let is_left = i < 8;
                    let local_i = (i % 8) as f32;
                    let origin = if is_left { left_rig } else { right_rig };
                    let fan_norm = (local_i / 7.0) - 0.5;
                    let sway = (time_secs * 2.8 + local_i * 0.38).sin() * 0.14;
                    let ang = PI * 0.5 + fan_norm * 1.05 + sway;
                    let col = if i % 2 == 0 { acc1 } else { acc2 };
                    let target = origin + egui::vec2(ang.cos() * diag, ang.sin() * diag);
                    if i % 2 == 0 {
                        paint_volumetric_cone(painter, origin, ang, 0.022, diag, col, 0.55 * fade);
                    }
                    paint_glow_beam(painter, origin, target, (1.5 + punch * 1.4) * fade, col, fade);
                }
                paint_star_flare(painter, left_rig, h * 0.032, acc1, fade);
                paint_star_flare(painter, right_rig, h * 0.032, acc2, fade);
            }

            CrowdHypeId::WhiteoutStrobe => {
                // 4-Pod Concert Blinder Array (strictly respects safe_strobe <= 3 Hz)
                let hz = if safe_strobe { 2.75 } else { 8.5 };
                let duty = if safe_strobe { 0.28 } else { 0.42 };
                let phase = (time_secs * hz).fract();
                if phase < duty {
                    let pulse = (1.0 - phase / duty).powf(0.5);
                    let wash_a = if safe_strobe { 0.34 } else { 0.58 } * pulse;
                    painter.rect_filled(rect, 0.0, with_alpha(egui::Color32::from_rgb(255, 248, 232), wash_a));
                    for k in 0..4 {
                        let px = rect.left() + w * (0.16 + k as f32 * 0.226);
                        let py = rect.top() + h * 0.09;
                        let bulb = egui::pos2(px, py);
                        paint_volumetric_cone(
                            painter,
                            bulb,
                            PI * 0.5,
                            0.24,
                            h * 0.92,
                            egui::Color32::from_rgb(255, 236, 196),
                            0.75 * pulse,
                        );
                        paint_star_flare(painter, bulb, h * 0.075, egui::Color32::from_rgb(255, 242, 200), pulse);
                    }
                }
            }

            CrowdHypeId::ConfettiCannon => {
                // Dual-Corner Ballistic Tumbling Metallic Foil Confetti (60 polygons)
                let fade = (1.0 - prog.powf(2.2)).clamp(0.0, 1.0);
                for i in 0..60 {
                    let fi = i as f32;
                    let from_left = i % 2 == 0;
                    let origin_x = if from_left { rect.left() + w * 0.04 } else { rect.right() - w * 0.04 };
                    let dir_x = if from_left { 1.0_f32 } else { -1.0_f32 };
                    let h1 = (fi * 0.6180339).fract();
                    let h2 = (fi * 0.381966 + 0.13).fract();
                    let h3 = (fi * 0.754877 + 0.41).fract();

                    // Ballistic eruption + gentle flutter fall
                    let t = (elapsed * (0.85 + h1 * 0.55)).min(3.8);
                    let vx = dir_x * w * (0.28 + h2 * 0.42);
                    let vy = -h * (0.82 + h3 * 0.48);
                    let g = h * 0.62;
                    let flutter = (time_secs * (4.0 + h1 * 4.0) + fi).sin() * w * 0.025 * t.min(1.5);
                    let px = origin_x + vx * t * (1.0 / (1.0 + t * 0.55)) + flutter;
                    let py = rect.bottom() + vy * t * (1.0 / (1.0 + t * 0.35)) + 0.5 * g * t * t;
                    let pos = egui::pos2(px, py);

                    if rect.contains(pos) {
                        let rot = time_secs * (3.5 + h2 * 5.0) + fi * 1.3;
                        let tumble = (time_secs * (6.0 + h3 * 6.0) + fi).cos().abs().max(0.22);
                        let rw = (h * (0.010 + h1 * 0.008)).max(3.0);
                        let rh = rw * 0.52 * tumble;
                        let (s, cs) = rot.sin_cos();
                        let u = egui::vec2(cs * rw, s * rw);
                        let v = egui::vec2(-s * rh, cs * rh);
                        let col = match i % 5 {
                            0 => egui::Color32::from_rgb(255, 218, 96),
                            1 => acc1,
                            2 => egui::Color32::from_rgb(250, 252, 255),
                            3 => acc2,
                            _ => egui::Color32::from_rgb(255, 118, 178),
                        };
                        let glint = if tumble > 0.88 { egui::Color32::WHITE } else { col };
                        painter.add(egui::Shape::convex_polygon(
                            vec![pos - u - v, pos + u - v, pos + u + v, pos - u + v],
                            with_alpha(glint, 0.92 * fade),
                            egui::Stroke::NONE,
                        ));
                    }
                }
            }

            CrowdHypeId::RaveSiren => {
                // Sweeping Dual-Rig Police/Rave Volumetric Searchlights (ZERO giant flat circles!)
                let sweep = (time_secs * 2.8).sin();
                let red_int = (0.35 + sweep.max(0.0) * 0.65).clamp(0.0, 1.0);
                let blue_int = (0.35 + (-sweep).max(0.0) * 0.65).clamp(0.0, 1.0);
                let red_col = egui::Color32::from_rgb(255, 36, 74);
                let blue_col = egui::Color32::from_rgb(0, 198, 255);

                let left_fix = egui::pos2(rect.left() + w * 0.06, rect.top() + 2.0);
                let right_fix = egui::pos2(rect.right() - w * 0.06, rect.top() + 2.0);
                let left_ang = PI * 0.36 + (time_secs * 2.4).sin() * 0.42;
                let right_ang = PI * 0.64 - (time_secs * 2.4 + 0.6).sin() * 0.42;

                // Dual sweeping volumetric cones
                paint_volumetric_cone(painter, left_fix, left_ang, 0.14, diag * 1.05, red_col, red_int);
                paint_volumetric_cone(painter, left_fix, left_ang + 0.22, 0.06, diag * 0.95, red_col, red_int * 0.75);
                paint_volumetric_cone(painter, right_fix, right_ang, 0.14, diag * 1.05, blue_col, blue_int);
                paint_volumetric_cone(painter, right_fix, right_ang - 0.22, 0.06, diag * 0.95, blue_col, blue_int * 0.75);

                // Crisp truss fixture star flares + slim alternating top truss accent bar
                paint_star_flare(painter, left_fix + egui::vec2(0.0, 4.0), h * 0.038, red_col, red_int);
                paint_star_flare(painter, right_fix + egui::vec2(0.0, 4.0), h * 0.038, blue_col, blue_int);
                painter.line_segment(
                    [rect.left_top() + egui::vec2(0.0, 2.0), egui::pos2(c.x, rect.top() + 2.0)],
                    egui::Stroke::new(3.0_f32, with_alpha(red_col, 0.8 * red_int)),
                );
                painter.line_segment(
                    [egui::pos2(c.x, rect.top() + 2.0), rect.right_top() + egui::vec2(0.0, 2.0)],
                    egui::Stroke::new(3.0_f32, with_alpha(blue_col, 0.8 * blue_int)),
                );
            }

            CrowdHypeId::SakuraBurst => {
                // 46 Wind-Swept Anime Sakura Petals (5-vertex tapered petal silhouettes, NOT plain dots!)
                let fade = (1.0 - prog.powf(2.0)).clamp(0.0, 1.0);
                for i in 0..46 {
                    let fi = i as f32;
                    let h1 = (fi * 0.6180339).fract();
                    let h2 = (fi * 0.381966 + 0.29).fract();
                    let h3 = (fi * 0.754877 + 0.51).fract();

                    // Diagonal anime wind-gust curve across the stage
                    let flow = (prog * (0.95 + h1 * 0.65) + h2 * 0.35).clamp(0.0, 1.4);
                    let px = rect.left() - w * 0.08 + flow * w * 1.18 + (time_secs * 2.4 + fi).sin() * w * 0.03;
                    let py = rect.top() + h * (h3 * 0.92 - 0.10) + flow * h * 0.34 + (time_secs * 3.1 + fi * 1.7).cos() * h * 0.04;
                    let pos = egui::pos2(px, py);

                    if rect.contains(pos) {
                        let rot = time_secs * (1.8 + h1 * 2.8) + fi * 2.1;
                        let flutter = (time_secs * (3.5 + h2 * 3.0) + fi).sin().abs().clamp(0.35, 1.0);
                        let len = (h * (0.018 + h3 * 0.015)).max(4.5);
                        let wid = len * 0.48 * flutter;
                        let (s, cs) = rot.sin_cos();
                        let fwd = egui::vec2(cs, s);
                        let side = egui::vec2(-s, cs);
                        let petal = vec![
                            pos - fwd * (len * 0.55),
                            pos - fwd * (len * 0.05) + side * wid,
                            pos + fwd * (len * 0.55) + side * (wid * 0.35),
                            pos + fwd * (len * 0.55) - side * (wid * 0.35),
                            pos - fwd * (len * 0.05) - side * wid,
                        ];
                        let col = if i % 3 == 0 {
                            egui::Color32::from_rgb(255, 224, 238)
                        } else if i % 3 == 1 {
                            egui::Color32::from_rgb(255, 148, 196)
                        } else {
                            egui::Color32::from_rgb(255, 186, 218)
                        };
                        painter.add(egui::Shape::convex_polygon(
                            petal,
                            with_alpha(col, 0.88 * fade),
                            egui::Stroke::new(0.8_f32, with_alpha(egui::Color32::WHITE, 0.45 * fade)),
                        ));
                    }
                }
            }

            CrowdHypeId::KatanaSlash => {
                // Anime Iaido Curved Crescent Blade + Metallic Spark Shards + Impact Flash
                let fade = (1.0 - prog).powf(0.75);
                let sweep = (prog * 2.6).clamp(0.0, 1.0);
                let p0 = egui::pos2(rect.left() + w * 0.04, rect.bottom() - h * 0.14);
                let p2 = egui::pos2(rect.right() - w * 0.04, rect.top() + h * 0.14);
                let ctrl = c + egui::vec2(-w * 0.06, -h * 0.14);

                // Sample quadratic bezier blade curve
                let segs = 18usize;
                let mut spine = Vec::with_capacity(segs + 1);
                for s in 0..=segs {
                    let t = (s as f32 / segs as f32) * sweep;
                    let inv = 1.0 - t;
                    let pt = egui::pos2(
                        inv * inv * p0.x + 2.0 * inv * t * ctrl.x + t * t * p2.x,
                        inv * inv * p0.y + 2.0 * inv * t * ctrl.y + t * t * p2.y,
                    );
                    spine.push(pt);
                }
                for pair in spine.windows(2) {
                    paint_glow_beam(painter, pair[0], pair[1], (h * 0.009).max(2.0) * fade, acc2, fade);
                }
                if let Some(&tip) = spine.last() {
                    paint_star_flare(painter, tip, h * 0.07 * fade, acc2, fade);
                }
                // Directional metallic sparks bursting off the slash line
                for k in 0..16 {
                    let fk = k as f32;
                    let anchor_t = (fk / 15.0) * sweep;
                    let inv = 1.0 - anchor_t;
                    let base = egui::pos2(
                        inv * inv * p0.x + 2.0 * inv * anchor_t * ctrl.x + anchor_t * anchor_t * p2.x,
                        inv * inv * p0.y + 2.0 * inv * anchor_t * ctrl.y + anchor_t * anchor_t * p2.y,
                    );
                    let ang = -0.55 + ((fk * 0.618).fract() - 0.5) * 2.2;
                    let dist = prog * h * (0.14 + (fk * 0.37).fract() * 0.24);
                    let s0 = base + egui::vec2(ang.cos() * dist, ang.sin() * dist);
                    let s1 = s0 + egui::vec2(ang.cos() * h * 0.032, ang.sin() * h * 0.032);
                    painter.line_segment([s0, s1], egui::Stroke::new(1.6_f32, with_alpha(egui::Color32::WHITE, 0.85 * fade)));
                }
            }

            CrowdHypeId::DomainDarken => {
                // Anime Domain Expansion: Deep Crimson Vignette Strips + Counter-Rotating Sacred Geometry Seal
                let crimson = egui::Color32::from_rgb(225, 32, 86);
                let deep = egui::Color32::from_rgb(48, 4, 22);
                let edge_h = h * 0.085;
                let edge_w = w * 0.055;
                painter.rect_filled(
                    egui::Rect::from_min_max(rect.left_top(), egui::pos2(rect.right(), rect.top() + edge_h)),
                    0.0,
                    with_alpha(deep, 0.55),
                );
                painter.rect_filled(
                    egui::Rect::from_min_max(egui::pos2(rect.left(), rect.bottom() - edge_h), rect.right_bottom()),
                    0.0,
                    with_alpha(deep, 0.55),
                );
                painter.rect_filled(
                    egui::Rect::from_min_max(rect.left_top(), egui::pos2(rect.left() + edge_w, rect.bottom())),
                    0.0,
                    with_alpha(deep, 0.45),
                );
                painter.rect_filled(
                    egui::Rect::from_min_max(egui::pos2(rect.right() - edge_w, rect.top()), rect.right_bottom()),
                    0.0,
                    with_alpha(deep, 0.45),
                );

                // Dual counter-rotating sacred geometric magic circles
                let r_outer = h * (0.41 + punch * 0.035);
                let r_inner = r_outer * 0.78;
                painter.circle_stroke(c, r_outer, egui::Stroke::new(2.0_f32, with_alpha(crimson, 0.72)));
                painter.circle_stroke(c, r_inner, egui::Stroke::new(1.4_f32, with_alpha(crimson, 0.52)));
                paint_regular_polygon(painter, c, r_outer, 6, time_secs * 0.45, egui::Stroke::new(1.6_f32, with_alpha(crimson, 0.65)));
                paint_regular_polygon(
                    painter,
                    c,
                    r_outer,
                    6,
                    -time_secs * 0.45 + PI / 6.0,
                    egui::Stroke::new(1.6_f32, with_alpha(egui::Color32::from_rgb(255, 110, 150), 0.55)),
                );
                paint_regular_polygon(painter, c, r_inner, 8, -time_secs * 0.7, egui::Stroke::new(1.2_f32, with_alpha(crimson, 0.45)));
            }

            CrowdHypeId::SpeedlineHyper => {
                // Anime Manga Tapered Wedge Speedlines + Chromatic Warp Streaks
                let rays = 44usize;
                for i in 0..rays {
                    let fi = i as f32;
                    let a = (fi / rays as f32) * TAU + (time_secs * 0.25);
                    let phase = (time_secs * 4.2 + fi * 0.37).fract();
                    let r_in = h * (0.30 + phase * 0.24);
                    let r_out = diag * 0.62;
                    let dir = egui::vec2(a.cos() * 1.45, a.sin());
                    let perp = egui::vec2(-dir.y, dir.x).normalized();
                    let tip = c + dir * r_in;
                    let base = c + dir * r_out;
                    let half_w = (h * (0.004 + (fi * 0.618).fract() * 0.007)).max(1.4);
                    let col = if i % 7 == 0 {
                        acc1
                    } else if i % 7 == 3 {
                        acc2
                    } else {
                        egui::Color32::from_rgb(240, 248, 255)
                    };
                    painter.add(egui::Shape::convex_polygon(
                        vec![tip, base + perp * half_w, base - perp * half_w],
                        with_alpha(col, 0.68 * (0.4 + 0.6 * (1.0 - phase))),
                        egui::Stroke::NONE,
                    ));
                }
            }

            CrowdHypeId::ThunderStrike => {
                // Branching Anime Lightning Bolt + Upper Sky Flash + Ground Impact Flare
                let fade = (1.0 - prog).powf(0.7);
                if prog < 0.18 {
                    let flash = (1.0 - prog / 0.18) * if safe_strobe { 0.22 } else { 0.42 };
                    painter.rect_filled(rect, 0.0, with_alpha(egui::Color32::from_rgb(210, 235, 255), flash));
                }
                let bolt_col = egui::Color32::from_rgb(100, 210, 255);
                for (bi, bolt_x) in [-0.24_f32, 0.04_f32, 0.28_f32].iter().enumerate() {
                    let mut prev = egui::pos2(c.x + bolt_x * w, rect.top());
                    let segs = 10usize;
                    for s in 1..=segs {
                        let sf = s as f32 / segs as f32;
                        let jag = ((sf * 23.0 + elapsed * 18.0 + bi as f32 * 5.7).sin()) * w * 0.045;
                        let cur = egui::pos2(c.x + bolt_x * w * (1.0 - sf * 0.35) + jag, rect.top() + sf * h * 0.90);
                        paint_glow_beam(painter, prev, cur, if bi == 1 { 2.6 } else { 1.8 } * fade, bolt_col, fade);
                        // Forked side branches
                        if s == 3 || s == 6 {
                            let b_dir = if (s + bi) % 2 == 0 { 1.0_f32 } else { -1.0_f32 };
                            let mid = cur + egui::vec2(b_dir * w * 0.055, h * 0.08);
                            let end = mid + egui::vec2(b_dir * w * 0.04, h * 0.11);
                            paint_glow_beam(painter, cur, mid, 1.3 * fade, acc2, fade * 0.8);
                            paint_glow_beam(painter, mid, end, 0.9 * fade, acc2, fade * 0.6);
                        }
                        prev = cur;
                    }
                    paint_star_flare(painter, prev, h * 0.055 * fade, bolt_col, fade);
                }
            }

            CrowdHypeId::DjShoutout => {
                let txt = if shoutout_text.trim().is_empty() {
                    "SHOUTOUT TO THE CROWD!"
                } else {
                    shoutout_text.trim()
                };
                let anchor = egui::pos2(c.x, rect.bottom() - h * 0.15);
                paint_star_flare(painter, anchor + egui::vec2(-w * 0.24, 0.0), h * 0.025, acc2, 0.7 * env);
                paint_star_flare(painter, anchor + egui::vec2(w * 0.24, 0.0), h * 0.025, acc2, 0.7 * env);
                let sz = (h * (0.060 + punch * 0.012)).clamp(12.0, 78.0);
                paint_crisp_banner(painter, anchor, txt, sz, acc2, env);
            }

            CrowdHypeId::ShockwaveDrop => {
                // Chromatic Staggered Triple Shockwaves + 20 Radial Energy Shards
                for (delay, mult, sw_w, col) in [
                    (0.00_f32, 0.82_f32, 4.8_f32, acc2),
                    (0.10_f32, 0.68_f32, 3.2_f32, egui::Color32::WHITE),
                    (0.20_f32, 0.56_f32, 2.6_f32, acc1),
                ] {
                    let lp = ((prog - delay) / (1.0 - delay)).clamp(0.0, 1.0);
                    if lp > 0.0 {
                        let ease = 1.0 - (1.0 - lp).powf(2.4);
                        let fade = (1.0 - lp).powf(1.2);
                        let rad = h * (0.04 + ease * mult);
                        painter.circle_stroke(
                            c,
                            rad,
                            egui::Stroke::new((sw_w + punch * 2.8) * fade, with_alpha(col, fade * 0.92)),
                        );
                        painter.circle_stroke(
                            c + egui::vec2(3.0, 0.0),
                            rad * 1.012,
                            egui::Stroke::new(1.5 * fade, with_alpha(egui::Color32::from_rgb(0, 225, 255), fade * 0.5)),
                        );
                    }
                }
                let shard_fade = (1.0 - prog * 1.15).clamp(0.0, 1.0);
                for k in 0..20 {
                    let a = (k as f32 / 20.0) * TAU + 0.15;
                    let r0 = h * (0.08 + prog * 0.35);
                    let r1 = r0 + h * 0.09 * shard_fade;
                    painter.line_segment(
                        [c + egui::vec2(a.cos() * r0, a.sin() * r0), c + egui::vec2(a.cos() * r1, a.sin() * r1)],
                        egui::Stroke::new(2.0 * shard_fade, with_alpha(egui::Color32::WHITE, shard_fade * 0.85)),
                    );
                }
            }

            CrowdHypeId::CinemaFreeze => {
                // Anamorphic 2.39:1 Pre-Drop Cinema Bars + Viewfinder Corner Brackets + Tension Pulse Line
                let ease = (elapsed * 5.0).clamp(0.0, 1.0);
                let bar_h = h * 0.135 * ease;
                let top_bar = egui::Rect::from_min_max(rect.left_top(), egui::pos2(rect.right(), rect.top() + bar_h));
                let bot_bar = egui::Rect::from_min_max(egui::pos2(rect.left(), rect.bottom() - bar_h), rect.right_bottom());
                let blk = egui::Color32::from_rgba_unmultiplied(4, 5, 9, 240);
                painter.rect_filled(top_bar, 0.0, blk);
                painter.rect_filled(bot_bar, 0.0, blk);

                let line_col = egui::Color32::from_rgb(232, 93, 63);
                let st = egui::Stroke::new(1.6 + punch * 1.8, with_alpha(line_col, 0.85));
                painter.line_segment([top_bar.left_bottom(), top_bar.right_bottom()], st);
                painter.line_segment([bot_bar.left_top(), bot_bar.right_top()], st);

                // Sleek cinema corner brackets inside the 2.39:1 frame
                let m = h * 0.032;
                let b_len = h * 0.045;
                let frame_top = top_bar.bottom() + m;
                let frame_bot = bot_bar.top() - m;
                let bst = egui::Stroke::new(1.6_f32, with_alpha(egui::Color32::WHITE, 0.55));
                for (cx, cy, dx, dy) in [
                    (rect.left() + m, frame_top, 1.0_f32, 1.0_f32),
                    (rect.right() - m, frame_top, -1.0, 1.0),
                    (rect.left() + m, frame_bot, 1.0, -1.0),
                    (rect.right() - m, frame_bot, -1.0, -1.0),
                ] {
                    painter.line_segment([egui::pos2(cx, cy), egui::pos2(cx + dx * b_len, cy)], bst);
                    painter.line_segment([egui::pos2(cx, cy), egui::pos2(cx, cy + dy * b_len)], bst);
                }
            }

            CrowdHypeId::SingularityDrop => {
                // Phase 1 (0..0.52): Swirling Gravitational Accretion Collapse -> Phase 2 (0.52..1.0): Supernova Starburst
                if prog < 0.52 {
                    let p_in = prog / 0.52;
                    let r_core = h * (0.32 * (1.0 - p_in * 0.85)).max(6.0);
                    for k in 0..16 {
                        let a = (k as f32 / 16.0) * TAU + p_in * 4.2;
                        let r0 = r_core * (1.3 + (k % 3) as f32 * 0.35);
                        let r1 = r_core * 0.65;
                        let p_out = c + egui::vec2(a.cos() * r0, a.sin() * r0);
                        let p_mid = c + egui::vec2((a + 0.32).cos() * r1, (a + 0.32).sin() * r1);
                        paint_glow_beam(painter, p_out, p_mid, 1.4, if k % 2 == 0 { acc1 } else { acc2 }, 0.75 * p_in);
                    }
                    painter.circle_stroke(c, r_core, egui::Stroke::new(2.5_f32, with_alpha(egui::Color32::WHITE, 0.85 * p_in)));
                } else {
                    let p_out = (prog - 0.52) / 0.48;
                    let fade = (1.0 - p_out).powf(1.2);
                    let rad = h * (0.04 + (1.0 - (1.0 - p_out).powf(2.2)) * 0.82);
                    // Anamorphic supernova flare + 12 burst rays + expanding ring
                    paint_star_flare(painter, c, h * (0.14 + p_out * 0.12), acc1, fade);
                    for k in 0..12 {
                        let a = (k as f32 / 12.0) * TAU + p_out * 0.4;
                        paint_volumetric_cone(painter, c, a, 0.045, rad * 1.15, if k % 2 == 0 { acc1 } else { acc2 }, fade * 0.9);
                    }
                    painter.circle_stroke(
                        c,
                        rad,
                        egui::Stroke::new((5.5 + punch * 3.5) * fade, with_alpha(egui::Color32::WHITE, fade)),
                    );
                }
            }

            CrowdHypeId::Encore => {
                // Warm Golden Festival Spotlight Curtain + Floating Stardust + Encore Callout
                let gold = egui::Color32::from_rgb(248, 202, 86);
                for k in 0..4 {
                    let ox = rect.left() + w * (0.18 + k as f32 * 0.213);
                    let ang = PI * 0.5 + (time_secs * 1.1 + k as f32 * 1.4).sin() * 0.16;
                    paint_volumetric_cone(painter, egui::pos2(ox, rect.top()), ang, 0.10, h * 0.96, gold, 0.52);
                }
                for k in 0..14 {
                    let fk = k as f32;
                    let px = rect.left() + ((fk * 0.6180339 + time_secs * 0.03).fract()) * w;
                    let py = rect.bottom() - ((fk * 0.381966 + time_secs * 0.18).fract()) * h;
                    let tw = (time_secs * 4.0 + fk * 2.1).sin().abs();
                    paint_star_flare(painter, egui::pos2(px, py), h * 0.012 * (0.5 + tw * 0.5), gold, 0.7 * tw);
                }
                let sz = (h * 0.055).clamp(11.0, 70.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(c.x, rect.bottom() - h * 0.13),
                    "ENCORE · ONE MORE!",
                    sz,
                    gold,
                    env,
                );
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crowd_hype_specs_should_have_20_unique_non_colliding_pads() {
        assert_eq!(CROWD_HYPE_SPECS.len(), 20);
        let mut ids = std::collections::HashSet::new();
        let mut keys = std::collections::HashSet::new();
        for s in &CROWD_HYPE_SPECS {
            assert!(ids.insert(s.id), "duplicate hype id {:?}", s.id);
            assert!(keys.insert(s.egui_key), "duplicate hype hotkey {:?}", s.egui_key);
            // Must NEVER collide with B (Blackout) or Space (Overlay toggle) or Num1..Num6!
            assert_ne!(s.egui_key, egui::Key::B, "Hype key must not collide with Blackout [B]");
            assert_ne!(s.egui_key, egui::Key::Space, "Hype key must not collide with Overlay [Space]");
        }
    }
}
