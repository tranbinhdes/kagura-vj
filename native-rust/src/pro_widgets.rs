//! Obsidian Broadcast Studio Custom Widgets (`egui` Zero-Scroll Pro-App Design System).
//!
//! Designed with precision hardware broadcast aesthetics (Pioneer CDJ-3000 × Resolume Arena × Apple Pro-App):
//! - Deep Obsidian Neutral Ramp (`#0B0D13` chassis, `#12151E` card surface, `#07080C` recessed optical well, `#181C27` tactile pad)
//! - Hardware Signal Accents: Electric Vermilion (`#FF4D2E`), Emerald Lock (`#2EE59D`), Cyber Sync (`#38BDF8`), Crimson Danger (`#B91C26`)
//! - Tactile Pad Selection: Subtle dark tint + `3px` glowing left signal bar (eliminates noisy full-box orange borders on dense grids!)
//! - `pro_slider`: Compact `30px` laser track with double-click reset to default
//! - `active_value_badge`: Sleek inline pill showing the currently active preset inside any filtered catalog card

use eframe::egui;

use crate::hype_fx::{CrowdHypeSpec, HypeTriggerKind};
use crate::ui_labels::{hype_kind_label, tr, UiLang};

// === Obsidian Broadcast Studio Color Tokens ===
pub const COL_BG: egui::Color32 = egui::Color32::from_rgb(11, 13, 19); // #0B0D13
pub const COL_WELL: egui::Color32 = egui::Color32::from_rgb(7, 8, 12); // #07080C
pub const COL_SURFACE: egui::Color32 = egui::Color32::from_rgb(18, 21, 30); // #12151E
pub const COL_RAISED: egui::Color32 = egui::Color32::from_rgb(25, 29, 40); // #191D28
pub const COL_HOVER: egui::Color32 = egui::Color32::from_rgb(33, 39, 54); // #212736
pub const COL_ACTIVE: egui::Color32 = egui::Color32::from_rgb(41, 49, 68); // #293144

pub const COL_INK: egui::Color32 = egui::Color32::from_rgb(242, 245, 250); // #F2F5FA
pub const COL_INK_SEC: egui::Color32 = egui::Color32::from_rgb(158, 166, 184); // #9EA6B8
pub const COL_INK_MUTED: egui::Color32 = egui::Color32::from_rgb(104, 113, 133); // #687185

pub const COL_ACCENT: egui::Color32 = egui::Color32::from_rgb(255, 77, 46); // #FF4D2E
pub const COL_ACCENT_SOFT: egui::Color32 = egui::Color32::from_rgb(42, 21, 22); // #2A1516
pub const COL_ACCENT_BORDER: egui::Color32 = egui::Color32::from_rgb(148, 56, 44);

pub const COL_CYAN: egui::Color32 = egui::Color32::from_rgb(56, 189, 248); // #38BDF8
pub const COL_CYAN_SOFT: egui::Color32 = egui::Color32::from_rgb(15, 34, 48);

pub const COL_POSITIVE: egui::Color32 = egui::Color32::from_rgb(46, 229, 157); // #2EE59D
pub const COL_POSITIVE_SOFT: egui::Color32 = egui::Color32::from_rgb(14, 38, 30);

pub const COL_DANGER_SOLID: egui::Color32 = egui::Color32::from_rgb(178, 30, 40);
pub const COL_DANGER_BRIGHT: egui::Color32 = egui::Color32::from_rgb(239, 68, 68);

pub const COL_HAIRLINE: egui::Color32 = egui::Color32::from_rgb(33, 39, 53);
pub const COL_HAIRLINE_STRONG: egui::Color32 = egui::Color32::from_rgb(45, 53, 72);

pub fn apply_studio_graphite_theme(ctx: &egui::Context) {
    let mut style = (*ctx.style()).clone();
    style.spacing.item_spacing = egui::vec2(6.0, 6.0);
    style.spacing.button_padding = egui::vec2(8.0, 4.0);
    style.spacing.window_margin = egui::Margin::same(10);
    style.spacing.scroll.bar_width = 5.0;

    let mut v = egui::Visuals::dark();
    v.panel_fill = COL_BG;
    v.window_fill = COL_SURFACE;
    v.extreme_bg_color = COL_WELL;
    v.faint_bg_color = COL_WELL;
    v.override_text_color = Some(COL_INK);

    v.widgets.noninteractive.bg_fill = COL_SURFACE;
    v.widgets.noninteractive.bg_stroke = egui::Stroke::new(1.0_f32, COL_HAIRLINE);
    v.widgets.noninteractive.fg_stroke = egui::Stroke::new(1.0_f32, COL_INK_SEC);
    v.widgets.noninteractive.corner_radius = egui::CornerRadius::same(6);

    v.widgets.inactive.bg_fill = COL_RAISED;
    v.widgets.inactive.weak_bg_fill = COL_RAISED;
    v.widgets.inactive.bg_stroke = egui::Stroke::new(1.0_f32, COL_HAIRLINE_STRONG);
    v.widgets.inactive.fg_stroke = egui::Stroke::new(1.0_f32, COL_INK);
    v.widgets.inactive.corner_radius = egui::CornerRadius::same(6);

    v.widgets.hovered.bg_fill = COL_HOVER;
    v.widgets.hovered.weak_bg_fill = COL_HOVER;
    v.widgets.hovered.bg_stroke = egui::Stroke::new(1.0_f32, COL_ACCENT_BORDER);
    v.widgets.hovered.fg_stroke = egui::Stroke::new(1.0_f32, egui::Color32::WHITE);
    v.widgets.hovered.corner_radius = egui::CornerRadius::same(6);

    v.widgets.active.bg_fill = COL_ACTIVE;
    v.widgets.active.weak_bg_fill = COL_ACTIVE;
    v.widgets.active.bg_stroke = egui::Stroke::new(1.0_f32, COL_ACCENT);
    v.widgets.active.fg_stroke = egui::Stroke::new(1.0_f32, egui::Color32::WHITE);
    v.widgets.active.corner_radius = egui::CornerRadius::same(6);

    v.selection.bg_fill = COL_ACCENT_SOFT;
    v.selection.stroke = egui::Stroke::new(1.2_f32, COL_ACCENT);

    style.visuals = v;
    ctx.set_style(style);
}

/// Precision machined Studio Card (`#12151E`, `9px` radius, `1px` slate hairline).
pub fn glass_card<R>(ui: &mut egui::Ui, add_contents: impl FnOnce(&mut egui::Ui) -> R) -> R {
    egui::Frame::NONE
        .fill(COL_SURFACE)
        .stroke(egui::Stroke::new(1.0_f32, COL_HAIRLINE))
        .corner_radius(9.0)
        .inner_margin(egui::Margin::symmetric(10, 7))
        .show(ui, add_contents)
        .inner
}

/// Deep recessed optical well (`#07080C`, `7px` radius) for segmented pills & meters.
pub fn well_tray<R>(ui: &mut egui::Ui, add_contents: impl FnOnce(&mut egui::Ui) -> R) -> R {
    egui::Frame::NONE
        .fill(COL_WELL)
        .stroke(egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(26, 31, 43)))
        .corner_radius(7.0)
        .inner_margin(egui::Margin::symmetric(3, 2))
        .show(ui, add_contents)
        .inner
}

/// Renders the bespoke rasterized KAGURA Cyber-Torii Brand Emblem in the header or About dialog.
pub fn paint_app_logo_badge(ui: &mut egui::Ui, tex: Option<&egui::TextureHandle>, side: f32) {
    let (rect, _) = ui.allocate_exact_size(egui::vec2(side, side), egui::Sense::hover());
    if let Some(t) = tex {
        let uv = egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0));
        ui.painter().image(t.id(), rect, uv, egui::Color32::WHITE);
    } else {
        ui.painter().rect_filled(rect, side * 0.24, COL_ACCENT);
    }
}

/// Compact pill badge displaying the active selection name right next to a card heading.
pub fn active_value_badge(ui: &mut egui::Ui, text: &str, color: egui::Color32) {
    let bg = egui::Color32::from_rgba_unmultiplied(color.r() / 7, color.g() / 7, color.b() / 7, 220);
    let border = egui::Color32::from_rgba_unmultiplied(color.r() / 2, color.g() / 2, color.b() / 2, 180);
    egui::Frame::NONE
        .fill(bg)
        .stroke(egui::Stroke::new(1.0_f32, border))
        .corner_radius(5.0)
        .inner_margin(egui::Margin::symmetric(7, 2))
        .show(ui, |ui| {
            ui.label(egui::RichText::new(text).size(10.6).color(color));
        });
}

/// 32-bar After Effects level meter (`86×24px` well, gradient Vermilion-to-Cyan bars + peak-hold caps) inside the Top Header.
pub fn header_level_meter(ui: &mut egui::Ui, spectrum64: &[f32], peak_hold64: &[f32]) {
    let (rect, _) = ui.allocate_exact_size(egui::vec2(86.0, 24.0), egui::Sense::hover());
    let p = ui.painter();
    p.rect_filled(rect, 6.0, COL_WELL);
    p.rect_stroke(
        rect,
        6.0,
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(28, 33, 46)),
        egui::StrokeKind::Inside,
    );
    let inner = rect.shrink2(egui::vec2(4.0, 3.5));
    let bars = 32usize;
    let step = inner.width() / bars as f32;
    let idle_col = egui::Color32::from_rgb(44, 52, 70);
    for i in 0..bars {
        let i0 = i * 2;
        let v0 = spectrum64.get(i0).copied().unwrap_or(0.0);
        let v1 = spectrum64.get(i0 + 1).copied().unwrap_or(0.0);
        let raw_v = v0.max(v1).clamp(0.0, 1.0);
        let x0 = inner.left() + i as f32 * step + 0.4;
        let x1 = inner.left() + (i + 1) as f32 * step - 0.4;

        if raw_v < 0.018 {
            let idle_rect = egui::Rect::from_min_max(
                egui::pos2(x0, inner.bottom() - 1.3),
                egui::pos2(x1, inner.bottom()),
            );
            p.rect_filled(idle_rect, 0.6, idle_col);
        } else {
            let bh = (inner.height() * raw_v).max(1.8);
            let br = egui::Rect::from_min_max(
                egui::pos2(x0, inner.bottom() - bh),
                egui::pos2(x1, inner.bottom()),
            );
            let frac = i as f32 / (bars - 1) as f32;
            let bar_col = egui::Color32::from_rgb(
                (255.0 - frac * 170.0) as u8,
                (77.0 + frac * 112.0) as u8,
                (46.0 + frac * 202.0) as u8,
            );
            p.rect_filled(br, 1.0, bar_col);
        }

        let pk0 = peak_hold64.get(i0).copied().unwrap_or(0.0);
        let pk1 = peak_hold64.get(i0 + 1).copied().unwrap_or(0.0);
        let pk = pk0.max(pk1).clamp(0.0, 1.0);
        if pk > 0.06 && pk > raw_v + 0.025 {
            let py = (inner.bottom() - inner.height() * pk).clamp(inner.top(), inner.bottom() - 1.2);
            let pk_rect = egui::Rect::from_min_max(egui::pos2(x0, py), egui::pos2(x1, py + 1.2));
            p.rect_filled(pk_rect, 0.5, egui::Color32::from_rgba_unmultiplied(236, 244, 255, 225));
        }
    }
}

/// Compact hardware pill switch (`28×15px`), paired with a single-line label.
pub fn pro_switch(ui: &mut egui::Ui, on: &mut bool, label: &str, tooltip: &str) -> bool {
    let mut changed = false;
    ui.horizontal(|ui| {
        ui.spacing_mut().item_spacing.x = 5.0;
        if !label.is_empty() {
            let lbl_resp = ui.add(
                egui::Label::new(
                    egui::RichText::new(label)
                        .size(11.2)
                        .color(if *on { COL_INK } else { COL_INK_SEC }),
                )
                .sense(egui::Sense::click()),
            );
            if lbl_resp.clicked() {
                *on = !*on;
                changed = true;
            }
            if !tooltip.is_empty() {
                lbl_resp.on_hover_text(tooltip);
            }
        }
        let (rect, mut resp) = ui.allocate_exact_size(egui::vec2(28.0, 15.0), egui::Sense::click());
        if resp.clicked() {
            *on = !*on;
            resp.mark_changed();
            changed = true;
        }
        if !tooltip.is_empty() {
            resp = resp.on_hover_text(tooltip);
        }
        let anim = ui.ctx().animate_bool_responsive(resp.id, *on);
        let bg = egui::Color32::from_rgb(
            (32.0 + (255.0 - 32.0) * anim) as u8,
            (38.0 + (77.0 - 38.0) * anim) as u8,
            (52.0 + (46.0 - 52.0) * anim) as u8,
        );
        let painter = ui.painter();
        painter.rect_filled(rect, 7.5, bg);
        let cx = egui::lerp((rect.left() + 7.5)..=(rect.right() - 7.5), anim);
        painter.circle_filled(egui::pos2(cx, rect.center().y), 5.5, egui::Color32::from_rgb(248, 250, 252));
    });
    changed
}

/// Single-line segmented filter pill inside a `well_tray`.
pub fn seg_btn(ui: &mut egui::Ui, selected: bool, label: &str, tooltip: &str) -> bool {
    let fill = if selected {
        COL_ACCENT_SOFT
    } else {
        egui::Color32::TRANSPARENT
    };
    let stroke = if selected {
        egui::Stroke::new(1.0_f32, COL_ACCENT)
    } else {
        egui::Stroke::NONE
    };
    let text_col = if selected { egui::Color32::WHITE } else { COL_INK_SEC };
    let btn = egui::Button::new(egui::RichText::new(label).size(11.0).color(text_col))
        .fill(fill)
        .stroke(stroke)
        .corner_radius(5.0);
    let resp = ui.add(btn);
    let clicked = resp.clicked();
    if !tooltip.is_empty() {
        resp.on_hover_text(tooltip);
    }
    clicked
}

/// Cyan-accented "Mood Sync" filter pill inside a `well_tray` to visually distinguish Mood filtering!
pub fn mood_filter_pill(ui: &mut egui::Ui, selected: bool, label: &str, tooltip: &str) -> bool {
    let fill = if selected {
        COL_CYAN_SOFT
    } else {
        egui::Color32::TRANSPARENT
    };
    let stroke = if selected {
        egui::Stroke::new(1.0_f32, COL_CYAN)
    } else {
        egui::Stroke::NONE
    };
    let text_col = if selected { COL_CYAN } else { COL_INK_SEC };
    let btn = egui::Button::new(egui::RichText::new(label).size(11.0).strong().color(text_col))
        .fill(fill)
        .stroke(stroke)
        .corner_radius(5.0);
    let resp = ui.add(btn);
    let clicked = resp.clicked();
    if !tooltip.is_empty() {
        resp.on_hover_text(tooltip);
    }
    clicked
}

/// Fixed-size tactile hardware button.
pub fn seg_btn_sized(ui: &mut egui::Ui, size: [f32; 2], selected: bool, label: &str, tooltip: &str) -> bool {
    let fill = if selected { COL_ACCENT_SOFT } else { COL_RAISED };
    let stroke = if selected {
        egui::Stroke::new(1.2_f32, COL_ACCENT)
    } else {
        egui::Stroke::new(1.0_f32, COL_HAIRLINE_STRONG)
    };
    let text_col = if selected { egui::Color32::WHITE } else { COL_INK };
    let btn = egui::Button::new(egui::RichText::new(label).size(11.2).color(text_col))
        .fill(fill)
        .stroke(stroke)
        .corner_radius(6.0);
    let resp = ui.add_sized(size, btn);
    let clicked = resp.clicked();
    if !tooltip.is_empty() {
        resp.on_hover_text(tooltip);
    }
    clicked
}

/// Compact Studio `ProSlider` (`29px` total vertical height — zero clipping!):
/// Double-click resets `value` to `default_val` immediately.
pub fn pro_slider(
    ui: &mut egui::Ui,
    label: &str,
    value: &mut f32,
    range: std::ops::RangeInclusive<f32>,
    default_val: f32,
    value_text: &str,
    reset_hint: &str,
) -> bool {
    let mut changed = false;
    let min = *range.start();
    let max = *range.end();
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing.y = 2.0;
        ui.horizontal(|ui| {
            ui.label(egui::RichText::new(label).size(10.8).color(COL_INK_SEC));
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.label(egui::RichText::new(value_text).size(10.8).monospace().color(COL_INK));
            });
        });

        let w = ui.available_width().max(48.0);
        let (rect, resp) = ui.allocate_exact_size(egui::vec2(w, 13.0), egui::Sense::click_and_drag());
        let track = egui::Rect::from_center_size(rect.center(), egui::vec2((rect.width() - 10.0).max(8.0), 3.5));
        if resp.double_clicked() {
            *value = default_val;
            changed = true;
        } else if resp.dragged() || resp.clicked() {
            if let Some(pos) = resp.interact_pointer_pos() {
                let t = ((pos.x - track.left()) / track.width().max(1.0)).clamp(0.0, 1.0);
                let next = min + t * (max - min);
                if (next - *value).abs() > 1e-4 {
                    *value = next;
                    changed = true;
                }
            }
        }
        if !reset_hint.is_empty() {
            resp.on_hover_text(reset_hint);
        }

        let frac = ((*value - min) / (max - min).max(1e-6)).clamp(0.0, 1.0);
        let p = ui.painter();
        p.rect_filled(track, 1.8, COL_WELL);
        let fill_w = track.width() * frac;
        if fill_w > 0.5 {
            let fill_rect = egui::Rect::from_min_size(track.min, egui::vec2(fill_w, track.height()));
            p.rect_filled(fill_rect, 1.8, COL_ACCENT);
        }
        let thumb_x = track.left() + fill_w;
        p.circle_filled(egui::pos2(thumb_x, track.center().y), 4.8, egui::Color32::WHITE);
    });
    changed
}

pub fn rgb_to_c32(c: [f32; 3]) -> egui::Color32 {
    egui::Color32::from_rgb(
        (c[0].clamp(0.0, 1.0) * 255.0) as u8,
        (c[1].clamp(0.0, 1.0) * 255.0) as u8,
        (c[2].clamp(0.0, 1.0) * 255.0) as u8,
    )
}

/// Mood selector tile with glowing left mood bar when active + hotkey badge `1..6`.
pub fn mood_tile(
    ui: &mut egui::Ui,
    size: [f32; 2],
    selected: bool,
    dot_col: [f32; 3],
    name: &str,
    hotkey: &str,
) -> bool {
    let (rect, resp) = ui.allocate_exact_size(egui::vec2(size[0], size[1]), egui::Sense::click());
    let p = ui.painter();
    let mc = rgb_to_c32(dot_col);
    let fill = if selected {
        egui::Color32::from_rgb(
            (18 + mc.r() as u16 / 7) as u8,
            (21 + mc.g() as u16 / 7) as u8,
            (30 + mc.b() as u16 / 7) as u8,
        )
    } else if resp.hovered() {
        COL_HOVER
    } else {
        COL_RAISED
    };
    let stroke = if selected {
        egui::Stroke::new(1.2_f32, mc)
    } else {
        egui::Stroke::new(1.0_f32, COL_HAIRLINE_STRONG)
    };
    p.rect_filled(rect, 6.0, fill);
    p.rect_stroke(rect, 6.0, stroke, egui::StrokeKind::Inside);

    if selected {
        let bar = egui::Rect::from_min_size(
            egui::pos2(rect.left() + 2.0, rect.top() + 4.0),
            egui::vec2(3.0, rect.height() - 8.0),
        );
        p.rect_filled(bar, 1.5, mc);
    }

    p.circle_filled(egui::pos2(rect.left() + 11.5, rect.center().y), 3.6, mc);
    p.text(
        egui::pos2(rect.left() + 20.5, rect.center().y),
        egui::Align2::LEFT_CENTER,
        name,
        egui::FontId::proportional(11.4),
        if selected { egui::Color32::WHITE } else { COL_INK },
    );
    p.text(
        egui::pos2(rect.right() - 7.0, rect.center().y),
        egui::Align2::RIGHT_CENTER,
        hotkey,
        egui::FontId::monospace(10.0),
        if selected { mc } else { COL_INK_MUTED },
    );
    resp.clicked()
}

/// Precision Hardware Catalog Pad (`Shaders`, `Transitions`, `Post-FX`, `Text FX`, `Drop FX`):
/// Uses a clean left signal bar + subtle tinted slate fill when selected instead of noisy full-box orange borders!
pub fn dot_item_tile(
    ui: &mut egui::Ui,
    size: [f32; 2],
    selected: bool,
    dot_col: egui::Color32,
    title: &str,
    tooltip: &str,
) -> bool {
    let (rect, resp) = ui.allocate_exact_size(egui::vec2(size[0], size[1]), egui::Sense::click());
    let p = ui.painter();
    let fill = if selected {
        COL_ACCENT_SOFT
    } else if resp.hovered() {
        COL_HOVER
    } else {
        COL_RAISED
    };
    let stroke = if selected {
        egui::Stroke::new(1.0_f32, COL_ACCENT_BORDER)
    } else if resp.hovered() {
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(62, 72, 96))
    } else {
        egui::Stroke::new(1.0_f32, COL_HAIRLINE_STRONG)
    };
    p.rect_filled(rect, 5.5, fill);
    p.rect_stroke(rect, 5.5, stroke, egui::StrokeKind::Inside);

    if selected {
        let bar = egui::Rect::from_min_size(
            egui::pos2(rect.left() + 2.0, rect.top() + 4.0),
            egui::vec2(3.0, rect.height() - 8.0),
        );
        p.rect_filled(bar, 1.5, COL_ACCENT);
    } else {
        p.circle_filled(egui::pos2(rect.left() + 8.5, rect.center().y), 2.8, dot_col);
    }

    let text_x = if selected { rect.left() + 10.5 } else { rect.left() + 15.5 };
    let max_chars = ((size[0] - 20.0) / 5.9).floor().max(8.0) as usize;
    let display: String = if title.chars().count() > max_chars {
        let mut s: String = title.chars().take(max_chars.saturating_sub(1)).collect();
        s.push('…');
        s
    } else {
        title.to_owned()
    };

    p.text(
        egui::pos2(text_x, rect.center().y),
        egui::Align2::LEFT_CENTER,
        &display,
        egui::FontId::proportional(11.0),
        if selected { egui::Color32::WHITE } else { COL_INK },
    );
    let clicked = resp.clicked();
    if !tooltip.is_empty() {
        resp.on_hover_text(tooltip);
    } else if display != title {
        resp.on_hover_text(title);
    }
    clicked
}

/// Color Palette tile featuring a 5-color swatch bar + crisp single-line name.
pub fn palette_swatch_tile(
    ui: &mut egui::Ui,
    size: [f32; 2],
    selected: bool,
    colors: Option<[[f32; 3]; 5]>,
    title: &str,
) -> bool {
    let (rect, resp) = ui.allocate_exact_size(egui::vec2(size[0], size[1]), egui::Sense::click());
    let p = ui.painter();
    let fill = if selected {
        COL_ACCENT_SOFT
    } else if resp.hovered() {
        COL_HOVER
    } else {
        COL_RAISED
    };
    let stroke = if selected {
        egui::Stroke::new(1.0_f32, COL_ACCENT)
    } else {
        egui::Stroke::new(1.0_f32, COL_HAIRLINE_STRONG)
    };
    p.rect_filled(rect, 5.5, fill);
    p.rect_stroke(rect, 5.5, stroke, egui::StrokeKind::Inside);

    let sw_rect = egui::Rect::from_min_size(
        egui::pos2(rect.left() + 6.0, rect.center().y - 4.5),
        egui::vec2(22.0, 9.0),
    );
    if let Some(cols) = colors {
        let seg_w = sw_rect.width() / 5.0;
        for (i, c) in cols.iter().enumerate() {
            let sr = egui::Rect::from_min_size(
                egui::pos2(sw_rect.left() + i as f32 * seg_w, sw_rect.top()),
                egui::vec2(seg_w + 0.3, sw_rect.height()),
            );
            p.rect_filled(sr, 1.5, rgb_to_c32(*c));
        }
    } else {
        p.rect_filled(sw_rect, 2.5, COL_CYAN);
    }

    let max_chars = ((size[0] - 36.0) / 5.9).floor().max(6.0) as usize;
    let display: String = if title.chars().count() > max_chars {
        let mut s: String = title.chars().take(max_chars.saturating_sub(1)).collect();
        s.push('…');
        s
    } else {
        title.to_owned()
    };

    p.text(
        egui::pos2(rect.left() + 33.0, rect.center().y),
        egui::Align2::LEFT_CENTER,
        &display,
        egui::FontId::proportional(10.8),
        if selected { egui::Color32::WHITE } else { COL_INK },
    );
    let clicked = resp.clicked();
    if display != title {
        resp.on_hover_text(title);
    }
    clicked
}

pub struct HypePadInteraction {
    pub clicked: bool,
    pub pointer_held: bool,
}

/// Performance DJ Hype Pad for the 4×5 matrix (20 pads).
pub fn hype_pad_tile(
    ui: &mut egui::Ui,
    size: [f32; 2],
    spec: &CrowdHypeSpec,
    active_rem: Option<f32>,
    lang: UiLang,
) -> HypePadInteraction {
    let sense = if spec.kind == HypeTriggerKind::Hold {
        egui::Sense::click_and_drag()
    } else {
        egui::Sense::click()
    };
    let (rect, resp) = ui.allocate_exact_size(egui::vec2(size[0], size[1]), sense);
    let is_active = active_rem.is_some();
    let p = ui.painter();

    let fill = if is_active {
        COL_ACCENT_SOFT
    } else if resp.hovered() {
        COL_HOVER
    } else {
        COL_RAISED
    };
    let stroke = if is_active {
        egui::Stroke::new(1.4_f32, COL_ACCENT)
    } else {
        egui::Stroke::new(1.0_f32, COL_HAIRLINE_STRONG)
    };
    p.rect_filled(rect, 7.0, fill);
    p.rect_stroke(rect, 7.0, stroke, egui::StrokeKind::Inside);

    if is_active {
        let bar = egui::Rect::from_min_size(
            egui::pos2(rect.left() + 2.5, rect.top() + 5.0),
            egui::vec2(3.0, rect.height() - 10.0),
        );
        p.rect_filled(bar, 1.5, COL_ACCENT);
    }

    let key_rect = egui::Rect::from_min_size(
        egui::pos2(rect.right() - 23.0, rect.top() + 5.0),
        egui::vec2(17.0, 15.0),
    );
    p.rect_filled(key_rect, 4.0, COL_WELL);
    p.text(
        key_rect.center(),
        egui::Align2::CENTER_CENTER,
        spec.key_label,
        egui::FontId::monospace(10.2),
        if is_active { COL_ACCENT } else { COL_INK_SEC },
    );

    let title = spec.label(lang.is_en());
    let max_chars = ((size[0] - 34.0) / 6.1).floor().max(8.0) as usize;
    let disp: String = if title.chars().count() > max_chars {
        let mut s: String = title.chars().take(max_chars.saturating_sub(1)).collect();
        s.push('…');
        s
    } else {
        title.to_owned()
    };
    p.text(
        egui::pos2(rect.left() + 9.0, rect.top() + 13.5),
        egui::Align2::LEFT_CENTER,
        &disp,
        egui::FontId::proportional(11.4),
        egui::Color32::WHITE,
    );

    let kind_str = if is_active {
        tr(lang, "● Đang phát", "● Active")
    } else {
        hype_kind_label(spec.kind, spec.duration_secs, lang)
    };
    p.text(
        egui::pos2(rect.left() + 9.0, rect.bottom() - 11.0),
        egui::Align2::LEFT_CENTER,
        kind_str,
        egui::FontId::proportional(10.0),
        if is_active { COL_ACCENT } else { COL_INK_MUTED },
    );

    if let Some(rem) = active_rem {
        let bar_w = (rect.width() - 12.0) * rem.clamp(0.05, 1.0);
        let bar_rect = egui::Rect::from_min_size(
            egui::pos2(rect.left() + 6.0, rect.bottom() - 3.5),
            egui::vec2(bar_w, 2.2),
        );
        p.rect_filled(bar_rect, 1.1, COL_ACCENT);
    }

    HypePadInteraction {
        clicked: resp.clicked(),
        pointer_held: resp.is_pointer_button_down_on(),
    }
}
