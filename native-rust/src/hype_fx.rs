//! Native GPU Crowd Hype Engine — Full 20 Live DJ Performance Pads (4 Rows × 5 Pads).
//!
//! Keyboard-mirrored 4×5 DJ Performance Matrix (ZERO collision with `Space`, `B` Blackout, `1..6` Moods, `[ ] \`):
//! - Row 1 (`Q W E R T`) — Crowd Callouts: `3-2-1 DROP`, `HANDS UP`, `JUMP!`, `MAKE SOME NOISE`, `LEFT / RIGHT`
//! - Row 2 (`Y U I O P`) — Mainstage Rig & Pyro: `CRYO CO2 JET` (Hold), `16-LASER FAN`, `BLINDER STROBE` (Hold), `CONFETTI CANNON`, `RAVE SIREN` (Toggle)
//! - Row 3 (`A S D F G`) — Anime Visual Strikes: `SAKURA BURST`, `KATANA SLASH`, `DOMAIN EXPANSION` (Toggle), `HYPERDRIVE` (Hold), `THUNDER STRIKE`
//! - Row 4 (`H J K L ;`) — Drop Climax & Signature: `DJ SHOUTOUT`, `TRIPLE SHOCKWAVE`, `CINEMA FREEZE` (Hold), `SINGULARITY`, `ENCORE` (Toggle)
//!
//! Strictly respects `safe_strobe` (`<= 3 Hz` photosensitive cap) and Painter's Order contrast!

use std::f32::consts::TAU;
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
        duration_secs: 1.0,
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
                    // When auto-triggered by a Drop preset, pulse briefly for 1.8s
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

fn paint_crisp_banner(painter: &egui::Painter, pos: egui::Pos2, text: &str, font_size: f32, accent: egui::Color32) {
    // 100% Pure Floating Festival Callout Typography — ZERO background pill box or border frame!
    // Single-layout Galley stamping: shapes glyphs ONCE instead of 11× per frame.
    let font = egui::FontId::proportional(font_size);
    let galley = painter.layout_no_wrap(text.to_owned(), font, egui::Color32::WHITE);
    let base_tl = pos - galley.size() * 0.5;
    let shadow = egui::Color32::from_rgba_unmultiplied(3, 5, 12, 180);
    let obsidian = egui::Color32::from_rgba_unmultiplied(4, 6, 15, 248);
    let r = (font_size * 0.048).clamp(1.6, 4.2);
    let ext = (r * 1.15).clamp(1.8, 5.0);

    // 3D Isometric accent shadow behind glyphs
    painter.add(egui::Shape::galley_with_override_text_color(
        base_tl + egui::vec2(ext, ext * 0.9),
        Arc::clone(&galley),
        accent.gamma_multiply(0.88),
    ));
    painter.add(egui::Shape::galley_with_override_text_color(
        base_tl + egui::vec2(0.0, ext * 1.4),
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
        egui::Color32::WHITE,
    ));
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
        let elapsed = now.duration_since(slot.started_at).as_secs_f32();
        let prog = if slot.duration_secs > 0.0 {
            (elapsed / slot.duration_secs).clamp(0.0, 1.0)
        } else {
            0.5
        };

        match slot.id {
            CrowdHypeId::CountdownDrop => {
                let stage_txt = if prog < 0.26 {
                    "3"
                } else if prog < 0.52 {
                    "2"
                } else if prog < 0.78 {
                    "1"
                } else {
                    "DROP!"
                };
                let step_p = ((prog * 4.0).fract() * std::f32::consts::PI).sin();
                let sz = (h * (0.15 + 0.05 * step_p)).clamp(20.0, 210.0);
                let ring_pos = egui::pos2(c.x, rect.top() + h * 0.22);
                paint_crisp_banner(painter, ring_pos, stage_txt, sz, egui::Color32::from_rgb(255, 77, 46));
            }
            CrowdHypeId::HandsUp => {
                let wave_y = rect.bottom() - (prog * 1.4).fract() * h * 0.85;
                painter.line_segment(
                    [egui::pos2(rect.left(), wave_y), egui::pos2(rect.right(), wave_y)],
                    egui::Stroke::new(3.0_f32, acc1.gamma_multiply(0.55)),
                );
                let sz = (h * (0.066 + punch * 0.015)).clamp(12.0, 88.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.16), "PUT YOUR HANDS UP!", sz, acc1);
            }
            CrowdHypeId::Jump => {
                let bounce_y = -(time_secs * 9.5).sin().abs() * h * 0.04;
                let sz = (h * (0.068 + punch * 0.016)).clamp(12.0, 88.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(c.x, rect.top() + h * 0.16 + bounce_y),
                    "JUMP! JUMP! JUMP!",
                    sz,
                    acc2,
                );
            }
            CrowdHypeId::MakeNoise => {
                let fade = (1.0 - prog * 0.6).clamp(0.2, 1.0);
                for side in [-1.0_f32, 1.0_f32] {
                    let origin = egui::pos2(c.x + side * w * 0.42, rect.bottom());
                    for k in 0..4 {
                        let ang = -1.57 - side * (0.15 + k as f32 * 0.14);
                        let tip = origin + egui::vec2(ang.cos() * h * 0.65, ang.sin() * h * 0.65);
                        painter.line_segment([origin, tip], egui::Stroke::new(2.5_f32, acc1.gamma_multiply(0.65 * fade)));
                    }
                }
                let sz = (h * (0.066 + punch * 0.015)).clamp(12.0, 88.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.top() + h * 0.16), "MAKE SOME NOISE!", sz, acc1);
            }
            CrowdHypeId::LeftRightWave => {
                let left_turn = ((elapsed * 2.5) as usize).is_multiple_of(2);
                let side_rect = if left_turn {
                    egui::Rect::from_min_max(rect.left_top(), egui::pos2(c.x, rect.bottom()))
                } else {
                    egui::Rect::from_min_max(egui::pos2(c.x, rect.top()), rect.right_bottom())
                };
                painter.rect_filled(side_rect, 0.0, acc1.gamma_multiply(0.18));
                let txt = if left_turn { "<< LEFT SIDE!" } else { "RIGHT SIDE! >>" };
                let sz = (h * 0.064).clamp(12.0, 84.0);
                paint_crisp_banner(painter, egui::pos2(side_rect.center().x, rect.top() + h * 0.18), txt, sz, acc1);
            }
            CrowdHypeId::CryoCo2Jet => {
                // Dual pressurized CO2 cryo fog jets blasting upward from stage deck!
                for x_off in [-0.28_f32, 0.28_f32] {
                    let base_x = c.x + x_off * w;
                    for p in 0..22 {
                        let pf = p as f32 / 22.0;
                        let rise = ((time_secs * 2.8 + pf).fract()).powf(0.75);
                        let y = rect.bottom() - rise * h * 0.82;
                        let spread_x = ((time_secs * 7.0 + p as f32 * 1.9).sin()) * (w * 0.055 * rise);
                        let rad = (h * (0.018 + rise * 0.055)).max(4.0);
                        let a = ((1.0 - rise) * 145.0) as u8;
                        painter.circle_filled(
                            egui::pos2(base_x + spread_x, y),
                            rad,
                            egui::Color32::from_rgba_unmultiplied(230, 245, 255, a),
                        );
                    }
                }
            }
            CrowdHypeId::LaserFanDrop => {
                let fade = (1.0 - prog * 0.72).clamp(0.0, 1.0);
                let origin = egui::pos2(c.x, rect.top() + 3.0);
                let beams = 16usize;
                for i in 0..beams {
                    let f = (i as f32 / (beams - 1) as f32) - 0.5;
                    let sway = (time_secs * 3.4 + i as f32 * 0.45).sin() * w * 0.07;
                    let target = egui::pos2(c.x + f * w * 1.30 + sway, rect.bottom());
                    let col = if i % 2 == 0 { acc1 } else { acc2 };
                    painter.line_segment(
                        [origin, target],
                        egui::Stroke::new((2.2 + punch * 2.4) * fade, col.gamma_multiply(0.84 * fade)),
                    );
                }
            }
            CrowdHypeId::WhiteoutStrobe => {
                let hz = if safe_strobe { 2.8 } else { 9.0 };
                let duty = if safe_strobe { 0.30 } else { 0.45 };
                if (time_secs * hz).fract() < duty {
                    let a = if safe_strobe { 130 } else { 205 };
                    painter.rect_filled(rect, 0.0, egui::Color32::from_rgba_unmultiplied(250, 248, 242, a));
                }
            }
            CrowdHypeId::ConfettiCannon => {
                let fade = (1.0 - prog * 0.5).clamp(0.0, 1.0);
                for i in 0..48 {
                    let fi = i as f32;
                    let rx = ((fi * 0.6180339).fract() - 0.5) * w * 0.96;
                    let fall = ((fi * 0.381966 + prog * (1.1 + (fi * 0.17).fract() * 0.6)).fract()) * h;
                    let sway = (time_secs * 4.0 + fi).sin() * 14.0;
                    let pos = egui::pos2(c.x + rx + sway, rect.top() + fall);
                    let col = match i % 4 {
                        0 => egui::Color32::from_rgb(255, 215, 90),
                        1 => acc1,
                        2 => egui::Color32::WHITE,
                        _ => acc2,
                    };
                    let sz = egui::vec2((h * 0.014).max(3.0), (h * 0.008).max(2.0));
                    painter.rect_filled(egui::Rect::from_center_size(pos, sz), 1.5, col.gamma_multiply(fade));
                }
            }
            CrowdHypeId::RaveSiren => {
                let sweep = (time_secs * 3.2).sin();
                let left_col = egui::Color32::from_rgba_unmultiplied(235, 35, 55, ((sweep.max(0.0)) * 95.0) as u8);
                let right_col = egui::Color32::from_rgba_unmultiplied(0, 185, 255, ((-sweep).max(0.0) * 95.0) as u8);
                painter.circle_filled(egui::pos2(rect.left() + w * 0.12, rect.top() + h * 0.18), h * 0.34, left_col);
                painter.circle_filled(egui::pos2(rect.right() - w * 0.12, rect.top() + h * 0.18), h * 0.34, right_col);
            }
            CrowdHypeId::SakuraBurst => {
                let fade = (1.0 - prog).clamp(0.0, 1.0);
                for i in 0..40 {
                    let fi = i as f32;
                    let ang = fi * 2.39996 + elapsed * 0.85;
                    let dist = (0.04 + prog * (0.28 + (fi * 0.37).fract() * 0.46)) * w.max(h);
                    let drift_y = elapsed * h * 0.08;
                    let pos = egui::pos2(c.x + ang.cos() * dist, c.y + ang.sin() * dist * 0.65 + drift_y);
                    if rect.contains(pos) {
                        let rad = (h * 0.011 * (0.7 + (fi * 0.71).fract() * 0.8)).max(2.5);
                        let col = if i % 3 == 0 {
                            egui::Color32::from_rgb(255, 225, 238)
                        } else {
                            egui::Color32::from_rgb(255, 138, 184)
                        };
                        painter.circle_filled(pos, rad, col.gamma_multiply(fade));
                    }
                }
            }
            CrowdHypeId::KatanaSlash => {
                let fade = (1.0 - prog).powf(0.68);
                let p_start = egui::pos2(rect.left() + w * 0.05, rect.bottom() - h * 0.10);
                let p_end = p_start
                    + (egui::pos2(rect.right() - w * 0.05, rect.top() + h * 0.10) - p_start) * (prog * 1.7).min(1.0);
                painter.line_segment(
                    [p_start, p_end],
                    egui::Stroke::new((h * 0.024) * fade, acc2.gamma_multiply(0.50 * fade)),
                );
                painter.line_segment(
                    [p_start, p_end],
                    egui::Stroke::new((h * 0.008).max(2.0) * fade, egui::Color32::WHITE.gamma_multiply(fade)),
                );
            }
            CrowdHypeId::DomainDarken => {
                let border = (h * 0.036).max(8.0);
                painter.rect_stroke(
                    rect,
                    0.0,
                    egui::Stroke::new(border, egui::Color32::from_rgba_unmultiplied(125, 16, 52, 160)),
                    egui::StrokeKind::Inside,
                );
                painter.circle_stroke(
                    c,
                    h * (0.40 + punch * 0.04),
                    egui::Stroke::new(2.2_f32, egui::Color32::from_rgba_unmultiplied(215, 42, 100, 180)),
                );
            }
            CrowdHypeId::SpeedlineHyper => {
                let rays = 32usize;
                for i in 0..rays {
                    let a = (i as f32 / rays as f32) * TAU + (time_secs * 0.35);
                    let phase = ((time_secs * 3.8) + i as f32 * 0.31).fract();
                    let r0 = h * (0.22 + phase * 0.24);
                    let r1 = h * (0.42 + phase * 0.46);
                    let p0 = egui::pos2(c.x + a.cos() * r0 * 1.48, c.y + a.sin() * r0);
                    let p1 = egui::pos2(c.x + a.cos() * r1 * 1.48, c.y + a.sin() * r1);
                    painter.line_segment(
                        [p0, p1],
                        egui::Stroke::new(1.8_f32, egui::Color32::from_rgba_unmultiplied(240, 248, 255, 175)),
                    );
                }
            }
            CrowdHypeId::ThunderStrike => {
                let fade = (1.0 - prog).powf(0.75);
                for bolt in [-0.22_f32, 0.0_f32, 0.22_f32] {
                    let mut prev = egui::pos2(c.x + bolt * w, rect.top());
                    let segs = 9usize;
                    for s in 1..=segs {
                        let sf = s as f32 / segs as f32;
                        let jag = ((sf * 19.0 + elapsed * 24.0 + bolt * 10.0).sin()) * w * 0.035;
                        let cur = egui::pos2(c.x + bolt * w * (1.0 - sf * 0.65) + jag, rect.top() + sf * h * 0.85);
                        painter.line_segment(
                            [prev, cur],
                            egui::Stroke::new(5.5 * fade, acc2.gamma_multiply(0.45 * fade)),
                        );
                        painter.line_segment(
                            [prev, cur],
                            egui::Stroke::new(2.2 * fade, egui::Color32::WHITE.gamma_multiply(fade)),
                        );
                        prev = cur;
                    }
                }
            }
            CrowdHypeId::DjShoutout => {
                let txt = if shoutout_text.trim().is_empty() {
                    "SHOUTOUT TO THE CROWD!"
                } else {
                    shoutout_text.trim()
                };
                let sz = (h * (0.060 + punch * 0.012)).clamp(12.0, 78.0);
                paint_crisp_banner(painter, egui::pos2(c.x, rect.bottom() - h * 0.15), txt, sz, acc2);
            }
            CrowdHypeId::ShockwaveDrop => {
                let fade = (1.0 - prog).clamp(0.0, 1.0);
                for (mult, sw_w, col) in [(0.72_f32, 4.5_f32, acc2), (0.52, 2.6, egui::Color32::WHITE), (0.34, 2.0, acc1)] {
                    let rad = h * (0.05 + prog * mult);
                    painter.circle_stroke(c, rad, egui::Stroke::new((sw_w + punch * 3.0) * fade, col.gamma_multiply(fade)));
                }
            }
            CrowdHypeId::CinemaFreeze => {
                // Anamorphic 21:9 letterbox bars + pulsing heartbeat tension line before Drop!
                let bar_h = h * 0.14;
                let top_bar = egui::Rect::from_min_max(rect.left_top(), egui::pos2(rect.right(), rect.top() + bar_h));
                let bot_bar = egui::Rect::from_min_max(egui::pos2(rect.left(), rect.bottom() - bar_h), rect.right_bottom());
                let blk = egui::Color32::from_rgba_unmultiplied(4, 5, 10, 232);
                painter.rect_filled(top_bar, 0.0, blk);
                painter.rect_filled(bot_bar, 0.0, blk);
                let st = egui::Stroke::new(1.8_f32 + punch * 2.0, egui::Color32::from_rgb(232, 93, 63));
                painter.line_segment([top_bar.left_bottom(), top_bar.right_bottom()], st);
                painter.line_segment([bot_bar.left_top(), bot_bar.right_top()], st);
            }
            CrowdHypeId::SingularityDrop => {
                // Imploding gravity rings (0..0.55) -> explosive supernova ring (0.55..1.0)
                if prog < 0.55 {
                    let p_in = prog / 0.55;
                    for k in 0..4 {
                        let rad = h * (0.45 * (1.0 - p_in) + k as f32 * 0.05);
                        painter.circle_stroke(
                            c,
                            rad.max(4.0),
                            egui::Stroke::new(2.2_f32, acc1.gamma_multiply(0.8)),
                        );
                    }
                } else {
                    let p_out = (prog - 0.55) / 0.45;
                    let fade = 1.0 - p_out;
                    let rad = h * (0.04 + p_out * 0.78);
                    painter.circle_stroke(
                        c,
                        rad,
                        egui::Stroke::new((6.0 + punch * 4.0) * fade, egui::Color32::WHITE.gamma_multiply(fade)),
                    );
                }
            }
            CrowdHypeId::Encore => {
                let sz = (h * 0.055).clamp(11.0, 70.0);
                paint_crisp_banner(
                    painter,
                    egui::pos2(c.x, rect.bottom() - h * 0.13),
                    "ENCORE · ONE MORE!",
                    sz,
                    egui::Color32::from_rgb(245, 195, 76),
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
