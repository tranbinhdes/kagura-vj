//! Bespoke KAGURA VJ Studio Brand Emblem & Native Window / Taskbar Icon Rasterizer.
//!
//! Renders crisp high-DPI vector artwork natively via `resvg`:
//! 1. `APP_ICON_SVG`: Deep machined obsidian squircle badge (`#0B0E17` -> `#141929`) with an iconic
//!    Cyber-Torii + Sonic Laser Prism mark (`#FF4D2E` Vermilion -> `#FF5E9C` Sakura -> `#38BDF8` Cyan).
//!    Used for Windows Taskbar / Alt-Tab / Window Titlebar (`egui::IconData`) AND Header brand mark!
//! 2. `STAGE_SAMPLE_LOGO_SVG`: 100% transparent-background pure floating emblem (ZERO circle/box plate!)
//!    for Stage Output Logo mode testing.

use std::sync::Arc;

use eframe::egui;

pub const APP_ICON_SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#151926"/>
      <stop offset="55%" stop-color="#0C0E16"/>
      <stop offset="100%" stop-color="#07080D"/>
    </linearGradient>
    <linearGradient id="borderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF5A36" stop-opacity="0.85"/>
      <stop offset="50%" stop-color="#2B334A" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.85"/>
    </linearGradient>
    <linearGradient id="toriiTop" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FF4D2E"/>
      <stop offset="52%" stop-color="#FF6A4D"/>
      <stop offset="100%" stop-color="#FFB347"/>
    </linearGradient>
    <linearGradient id="pillarL" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FF4D2E"/>
      <stop offset="100%" stop-color="#E11D74"/>
    </linearGradient>
    <linearGradient id="pillarR" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FF6A4D"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
    <radialGradient id="coreGlow" cx="50%" cy="46%" r="44%">
      <stop offset="0%" stop-color="#FF4D2E" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="#38BDF8" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Machined Obsidian Squircle Chassis -->
  <rect x="10" y="10" width="236" height="236" rx="56" fill="url(#bg)" stroke="url(#borderGrad)" stroke-width="5"/>
  <circle cx="128" cy="122" r="92" fill="url(#coreGlow)"/>
  <!-- Sonic Laser Diamond Halo behind Torii -->
  <polygon points="128,36 204,128 128,218 52,128" fill="none" stroke="#38BDF8" stroke-opacity="0.38" stroke-width="4.5"/>
  <!-- Swept Cyber-Torii Kasagi Top Wing -->
  <path d="M36 68 Q128 90 220 68 L209 89 Q128 106 47 89 Z" fill="url(#toriiTop)"/>
  <!-- Crisp White Nuki Crossbar -->
  <rect x="56" y="106" width="144" height="14" rx="7" fill="#F8FAFC"/>
  <!-- Center Vermilion Gattari Keystone -->
  <rect x="119" y="88" width="18" height="32" rx="5" fill="#FFB347"/>
  <!-- Twin Precision Slanted Pillars -->
  <polygon points="78,92 98,92 92,208 70,208" fill="url(#pillarL)"/>
  <polygon points="158,92 178,92 186,208 164,208" fill="url(#pillarR)"/>
  <!-- Center Sonic Pulse Diamond -->
  <polygon points="128,136 145,160 128,184 111,160" fill="#38BDF8"/>
  <polygon points="128,144 138,160 128,176 118,160" fill="#FFFFFF"/>
</svg>"##;

/// 100% pure floating Stage Sample Logo (ZERO background plate or circle!)
pub const STAGE_SAMPLE_LOGO_SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="512" height="360" viewBox="0 0 320 225">
  <defs>
    <linearGradient id="stTop" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FF4D2E"/>
      <stop offset="50%" stop-color="#FF7854"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
    <linearGradient id="stPil" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#FF4D2E"/>
    </linearGradient>
  </defs>
  <polygon points="160,18 242,112 160,206 78,112" fill="none" stroke="#38BDF8" stroke-width="5"/>
  <path d="M44 56 Q160 82 276 56 L262 80 Q160 100 58 80 Z" fill="url(#stTop)"/>
  <rect x="68" y="98" width="184" height="15" rx="7.5" fill="#FFFFFF"/>
  <rect x="150" y="76" width="20" height="36" rx="5" fill="#FFB347"/>
  <polygon points="98,84 120,84 112,198 88,198" fill="url(#stPil)"/>
  <polygon points="200,84 222,84 232,198 208,198" fill="url(#stPil)"/>
  <polygon points="160,128 178,154 160,180 142,154" fill="#38BDF8"/>
  <polygon points="160,137 170,154 160,171 150,154" fill="#FFFFFF"/>
</svg>"##;

pub fn rasterize_svg_rgba(svg_str: &str, target_w: u32, target_h: u32) -> (u32, u32, Vec<u8>) {
    let opt = resvg::usvg::Options::default();
    let tree = resvg::usvg::Tree::from_data(svg_str.as_bytes(), &opt)
        .expect("embedded brand SVG must parse cleanly");
    let sz = tree.size();
    let sx = target_w as f32 / sz.width().max(1.0);
    let sy = target_h as f32 / sz.height().max(1.0);
    let scale = sx.min(sy);
    let mut pixmap = resvg::tiny_skia::Pixmap::new(target_w, target_h)
        .expect("pixmap allocation must succeed");
    let dx = (target_w as f32 - sz.width() * scale) * 0.5;
    let dy = (target_h as f32 - sz.height() * scale) * 0.5;
    let ts = resvg::tiny_skia::Transform::from_scale(scale, scale).post_translate(dx, dy);
    resvg::render(&tree, ts, &mut pixmap.as_mut());

    // Convert premultiplied RGBA from tiny_skia -> straight RGBA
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
    (target_w, target_h, rgba)
}

/// Builds `Arc<egui::IconData>` for native Windows Taskbar, Alt-Tab & Titlebar icon (`64×64` crisp RGBA).
pub fn build_native_window_icon() -> Arc<egui::IconData> {
    let (w, h, rgba) = rasterize_svg_rgba(APP_ICON_SVG, 64, 64);
    Arc::new(egui::IconData {
        rgba,
        width: w,
        height: h,
    })
}

/// Builds `egui::ColorImage` (`96×96`) for the Control Deck Header & About Modal brand badge.
pub fn build_header_logo_image() -> egui::ColorImage {
    let (w, h, rgba) = rasterize_svg_rgba(APP_ICON_SVG, 96, 96);
    egui::ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba)
}
