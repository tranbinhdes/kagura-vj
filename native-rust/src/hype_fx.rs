//! Native GPU Crowd Hype Engine — Full 20 Live DJ Performance Pads (4 Rows × 5 Pads).
//!
//! Architecture (v3.1.3 — True GPU HDR Visual Hype + DJ-Manual Typography):
//! - **13 Visual / Lighting / Pyro / Anime Hype Pads** are rendered 100% inside the linear HDR
//!   `POST_COMPOSITE_WGSL` GPU shader (true refractive UV shockwaves, black-hole gravitational lensing,
//!   volumetric exponential laser beams, FBM cryo CO2 plumes, plasma katana slash, branching plasma
//!   lightning, rotating volumetric searchlights, stadium blinder flares, glowing sacred Domain seal,
//!   anamorphic 21:9 cinema bars, HDR sakura petals & metallic spark rain) — **ZERO hard-edged 2D clipart!**
//! - **7 Crowd Callout Text Pads** (`Q W E R T`, `H`, `;`) are **strictly DJ Manual-Only**
//!   (`CrowdHypeId::is_text_callout() == true`): Auto-Hype / Drop Impact NEVER auto-triggers text callouts!

use std::sync::Arc;
use std::time::Instant;

use eframe::egui;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CrowdHypeId {
    // Row 1: Q W E R T (DJ Manual Crowd Callouts)
    CountdownDrop,
    HandsUp,
    Jump,
    MakeNoise,
    LeftRightWave,
    // Row 2: Y U I O P (GPU HDR Mainstage Rig & Pyro)
    CryoCo2Jet,
    LaserFanDrop,
    WhiteoutStrobe,
    ConfettiCannon,
    RaveSiren,
    // Row 3: A S D F G (GPU HDR Anime Visual Strikes)
    SakuraBurst,
    KatanaSlash,
    DomainDarken,
    SpeedlineHyper,
    ThunderStrike,
    // Row 4: H J K L ; (GPU HDR Drop Climax & DJ Signature)
    DjShoutout,
    ShockwaveDrop,
    CinemaFreeze,
    SingularityDrop,
    Encore,
}

impl CrowdHypeId {
    /// Returns `true` for text-callout Hype pads that MUST ONLY be triggered manually by the DJ
    /// (Auto-Hype / AI Drop Impact is strictly forbidden from firing text callouts!).
    pub const fn is_text_callout(self) -> bool {
        matches!(
            self,
            Self::CountdownDrop
                | Self::HandsUp
                | Self::Jump
                | Self::MakeNoise
                | Self::LeftRightWave
                | Self::DjShoutout
                | Self::Encore
        )
    }

    /// Maps visual Hype effects to GPU HDR shader effect IDs (`1..=13`) in `POST_COMPOSITE_WGSL`.
    pub const fn gpu_effect_id(self) -> u32 {
        match self {
            Self::ShockwaveDrop => 1,
            Self::SingularityDrop => 2,
            Self::LaserFanDrop => 3,
            Self::CryoCo2Jet => 4,
            Self::KatanaSlash => 5,
            Self::ThunderStrike => 6,
            Self::RaveSiren => 7,
            Self::WhiteoutStrobe => 8,
            Self::SpeedlineHyper => 9,
            Self::DomainDarken => 10,
            Self::CinemaFreeze => 11,
            Self::SakuraBurst => 12,
            Self::ConfettiCannon => 13,
            _ => 0,
        }
    }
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
    // ================= ROW 1: Q W E R T (DJ Manual Crowd Callouts) =================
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
    // ================= ROW 2: Y U I O P (GPU HDR Mainstage Rig & Pyro) =================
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
    // ================= ROW 3: A S D F G (GPU HDR Anime Visual Strikes) =================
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
    // ================= ROW 4: H J K L ; (GPU HDR Drop Climax & DJ Signature) =================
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

    /// Triggers a Hype pad programmatically (auto-hype / drop impact / shoutout button).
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

    /// Auto-Hype / Drop Impact safe trigger: STRICTLY blocks all text-callout Hypes (DJ manual only!).
    pub fn trigger_auto_visual_only(&mut self, id: CrowdHypeId, now: Instant) {
        if id.is_text_callout() {
            return;
        }
        self.trigger_by_id(id, now);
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

    /// Packs up to 2 simultaneous GPU HDR visual Hypes + 4 stackable atmosphere flags
    /// (`CinemaFreeze`, `DomainDarken`, `RaveSiren`, `Encore`) into `(hype_slot, hype_extra)`
    /// for `POST_COMPOSITE_WGSL`.
    pub fn pack_gpu_uniforms(&self, now: Instant) -> ([f32; 4], [f32; 4]) {
        let mut slot_u = [0.0_f32; 4];
        let mut extra_u = [0.0_f32; 4];
        let mut flags: u32 = 0;
        let mut filled = 0usize;

        for s in self.active.iter().rev() {
            let elapsed = now.duration_since(s.started_at).as_secs_f32();
            let prog = if s.duration_secs > 0.0 {
                (elapsed / s.duration_secs).clamp(0.0, 1.0)
            } else {
                (elapsed * 0.5).fract()
            };
            let env_in = (elapsed * 7.0).clamp(0.0, 1.0);
            let env_out = if s.duration_secs > 0.0 {
                ((1.0 - prog) * 4.5).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let env = (env_in * env_out).clamp(0.0, 1.0);

            match s.id {
                CrowdHypeId::CinemaFreeze => {
                    flags |= 1;
                    continue;
                }
                CrowdHypeId::DomainDarken => {
                    flags |= 2;
                    continue;
                }
                CrowdHypeId::RaveSiren => {
                    flags |= 4;
                    continue;
                }
                CrowdHypeId::Encore => {
                    flags |= 8;
                    continue;
                }
                _ => {}
            }

            let gid = s.id.gpu_effect_id();
            if gid > 0 && filled < 2 {
                if filled == 0 {
                    slot_u[0] = gid as f32;
                    slot_u[1] = prog;
                    extra_u[0] = env;
                    extra_u[3] = elapsed;
                } else {
                    slot_u[2] = gid as f32;
                    slot_u[3] = prog;
                    extra_u[1] = env;
                }
                filled += 1;
            }
        }
        extra_u[2] = flags as f32;
        (slot_u, extra_u)
    }
}

#[inline]
fn with_alpha(col: egui::Color32, alpha: f32) -> egui::Color32 {
    let a = (alpha.clamp(0.0, 1.0) * 255.0) as u8;
    egui::Color32::from_rgba_unmultiplied(col.r(), col.g(), col.b(), a)
}

/// Pure Floating Festival Callout Typography — ZERO background box, ZERO flat clipart shapes!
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
    let font = egui::FontId::proportional(font_size);
    let galley = painter.layout_no_wrap(text.to_owned(), font, egui::Color32::WHITE);
    let base_tl = pos - galley.size() * 0.5;
    let shadow = with_alpha(egui::Color32::from_rgb(3, 5, 12), 0.72 * alpha);
    let obsidian = with_alpha(egui::Color32::from_rgb(4, 6, 15), 0.96 * alpha);
    let r = (font_size * 0.052).clamp(1.6, 4.4);
    let ext = (r * 1.18).clamp(1.8, 5.2);

    painter.add(egui::Shape::galley_with_override_text_color(
        base_tl + egui::vec2(ext, ext * 0.85),
        Arc::clone(&galley),
        with_alpha(accent, 0.85 * alpha),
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
}

/// Renders ONLY the 7 DJ-Manual Text Callout pads as crisp vector typography (all 13 visual/lighting/pyro/anime
/// Hypes are rendered directly inside the GPU HDR `POST_COMPOSITE_WGSL` shader!).
#[allow(clippy::too_many_arguments)]
pub fn paint_active_hype_effects(
    painter: &egui::Painter,
    rect: egui::Rect,
    runtime: &HypeRuntime,
    now: Instant,
    time_secs: f32,
    punch: f32,
    _safe_strobe: bool,
    shoutout_text: &str,
    palette: [[f32; 3]; 5],
) {
    if runtime.active.is_empty() {
        return;
    }
    let clipped = painter.with_clip_rect(rect);
    let painter = &clipped;

    let c = rect.center();
    let w = rect.width().max(16.0);
    let h = rect.height().max(16.0);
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
        if !slot.id.is_text_callout() {
            continue;
        }
        let elapsed = now.duration_since(slot.started_at).as_secs_f32();
        let prog = if slot.duration_secs > 0.0 {
            (elapsed / slot.duration_secs).clamp(0.0, 1.0)
        } else {
            0.5
        };
        let env_in = (elapsed * 7.0).clamp(0.0, 1.0);
        let env_out = if slot.duration_secs > 0.0 {
            ((1.0 - prog) * 4.5).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let env = (env_in * env_out).clamp(0.0, 1.0);

        match slot.id {
            CrowdHypeId::CountdownDrop => {
                let (txt, col) = if prog < 0.25 {
                    ("3", acc1)
                } else if prog < 0.50 {
                    ("2", acc2)
                } else if prog < 0.75 {
                    ("1", egui::Color32::from_rgb(255, 168, 48))
                } else {
                    ("DROP!", egui::Color32::from_rgb(255, 64, 52))
                };
                let slam = (1.0 - (prog * 4.0).fract()).powf(2.4);
                let sz = (h * (0.14 + 0.07 * slam)).clamp(20.0, 210.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.22), txt, sz, col, env);
            }
            CrowdHypeId::HandsUp => {
                let sz = (h * (0.064 + punch * 0.014)).clamp(12.0, 86.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.16), "PUT YOUR HANDS UP!", sz, acc1, env);
            }
            CrowdHypeId::Jump => {
                let bounce_y = -(time_secs * 9.0).sin().abs() * h * 0.04;
                let sz = (h * (0.068 + punch * 0.015)).clamp(12.0, 88.0);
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
                let sz = (h * (0.066 + punch * 0.014)).clamp(12.0, 88.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.16), "MAKE SOME NOISE!", sz, acc1, env);
            }
            CrowdHypeId::LeftRightWave => {
                let left_turn = ((elapsed * 2.4) as usize).is_multiple_of(2);
                let side = if left_turn { -1.0_f32 } else { 1.0_f32 };
                let txt = if left_turn { "<< LEFT SIDE!" } else { "RIGHT SIDE! >>" };
                let sz = (h * 0.062).clamp(12.0, 82.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(c.x + side * w * 0.24, rect.top() + h * 0.18),
                    txt,
                    sz,
                    if left_turn { acc1 } else { acc2 },
                    env,
                );
            }
            CrowdHypeId::DjShoutout => {
                let txt = if shoutout_text.trim().is_empty() {
                    "SHOUTOUT TO THE CROWD!"
                } else {
                    shoutout_text.trim()
                };
                let sz = (h * (0.060 + punch * 0.012)).clamp(12.0, 78.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.bottom() - h * 0.15), txt, sz, acc2, env);
            }
            CrowdHypeId::Encore => {
                let sz = (h * 0.055).clamp(11.0, 70.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(c.x, rect.bottom() - h * 0.13),
                    "ENCORE · ONE MORE!",
                    sz,
                    egui::Color32::from_rgb(248, 202, 86),
                    env,
                );
            }
            _ => {}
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
            assert_ne!(s.egui_key, egui::Key::B, "Hype key must not collide with Blackout [B]");
            assert_ne!(s.egui_key, egui::Key::Space, "Hype key must not collide with Overlay [Space]");
        }
    }

    #[test]
    fn auto_visual_only_hype_blocks_all_text_callouts_for_dj_manual_control() {
        let mut rt = HypeRuntime::default();
        let now = Instant::now();
        for text_id in [
            CrowdHypeId::CountdownDrop,
            CrowdHypeId::HandsUp,
            CrowdHypeId::Jump,
            CrowdHypeId::MakeNoise,
            CrowdHypeId::LeftRightWave,
            CrowdHypeId::DjShoutout,
            CrowdHypeId::Encore,
        ] {
            rt.trigger_auto_visual_only(text_id, now);
            assert!(!rt.is_active(text_id), "auto hype must block text callout {:?}", text_id);
        }
        rt.trigger_auto_visual_only(CrowdHypeId::LaserFanDrop, now);
        assert!(rt.is_active(CrowdHypeId::LaserFanDrop), "auto hype must allow visual effects");
    }
}
