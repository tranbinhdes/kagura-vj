//! Bilingual Single-Line Dictionary (`Tiếng Việt` & `English`) matching KAGURA VJ Apple Pro-App UI.
//!
//! Strictly single-line crisp labels (zero stacked bilingual buttons), with detailed hints in tooltips.

use serde::{Deserialize, Serialize};

use crate::audio_dsp::{AiGenreProfile, EmotionalArc, MoodId, SongSection};
use crate::gpu_stage::StageAtmosphereMode;
use crate::hype_fx::HypeTriggerKind;
use crate::text_logo_fx::OverlayGroup;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum UiLang {
    #[default]
    Vi,
    En,
}

impl UiLang {
    #[inline]
    pub const fn is_en(self) -> bool {
        matches!(self, Self::En)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ControlTab {
    #[default]
    Scenes,
    Overlay,
    Hype,
    AiMotion,
    System,
}

impl ControlTab {
    pub const ALL: [Self; 5] = [
        Self::Scenes,
        Self::Overlay,
        Self::Hype,
        Self::AiMotion,
        Self::System,
    ];

    pub const fn label(self, lang: UiLang) -> &'static str {
        match (lang, self) {
            (UiLang::Vi, Self::Scenes) => "Cảnh nền & Màu",
            (UiLang::Vi, Self::Overlay) => "Chữ & Logo",
            (UiLang::Vi, Self::Hype) => "Sân khấu & Hype",
            (UiLang::Vi, Self::AiMotion) => "AI & Nhịp độ",
            (UiLang::Vi, Self::System) => "Âm thanh & Hệ thống",
            (UiLang::En, Self::Scenes) => "Scenes & Color",
            (UiLang::En, Self::Overlay) => "Text & Logo",
            (UiLang::En, Self::Hype) => "Stage & Hype",
            (UiLang::En, Self::AiMotion) => "AI & Motion",
            (UiLang::En, Self::System) => "Audio & System",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum AboutTab {
    #[default]
    Overview,
    AiSystem,
    Shortcuts,
    Legal,
}

impl AboutTab {
    pub const ALL: [Self; 4] = [Self::Overview, Self::AiSystem, Self::Shortcuts, Self::Legal];

    pub const fn label(self, lang: UiLang) -> &'static str {
        match (lang, self) {
            (UiLang::Vi, Self::Overview) => "Tổng quan",
            (UiLang::Vi, Self::AiSystem) => "AI & Hệ thống",
            (UiLang::Vi, Self::Shortcuts) => "Phím tắt",
            (UiLang::Vi, Self::Legal) => "Tác quyền & Miễn trừ",
            (UiLang::En, Self::Overview) => "Overview",
            (UiLang::En, Self::AiSystem) => "AI & System",
            (UiLang::En, Self::Shortcuts) => "Shortcuts",
            (UiLang::En, Self::Legal) => "Copyright & Legal",
        }
    }
}

pub fn mood_display_name(id: &str, lang: UiLang) -> &'static str {
    match (lang, id) {
        (UiLang::Vi, "zen") => "Thư thái",
        (UiLang::Vi, "cyberpunk") => "Cyberpunk",
        (UiLang::Vi, "action") => "Hành động",
        (UiLang::Vi, "euphoric") => "Thăng hoa",
        (UiLang::Vi, "dark") => "U tối",
        (UiLang::Vi, "retro") => "City Pop 80s",
        (UiLang::En, "zen") => "Zen / Chill",
        (UiLang::En, "cyberpunk") => "Cyberpunk",
        (UiLang::En, "action") => "Action / Hype",
        (UiLang::En, "euphoric") => "Euphoric",
        (UiLang::En, "dark") => "Dark / Phonk",
        (UiLang::En, "retro") => "Retro 80s",
        _ => "Cyberpunk",
    }
}

pub fn mood_id_label(m: MoodId, lang: UiLang) -> &'static str {
    match m {
        MoodId::Zen => mood_display_name("zen", lang),
        MoodId::Cyberpunk => mood_display_name("cyberpunk", lang),
        MoodId::Action => mood_display_name("action", lang),
        MoodId::Euphoric => mood_display_name("euphoric", lang),
        MoodId::Dark => mood_display_name("dark", lang),
        MoodId::Retro => mood_display_name("retro", lang),
    }
}

pub const fn section_label(s: SongSection, lang: UiLang) -> &'static str {
    match (lang, s) {
        (UiLang::Vi, SongSection::Intro) => "Mở đầu",
        (UiLang::Vi, SongSection::Verse) => "Nhịp vừa",
        (UiLang::Vi, SongSection::Breakdown) => "Lắng dịu",
        (UiLang::Vi, SongSection::Buildup) => "Dồn nhịp",
        (UiLang::Vi, SongSection::Drop) => "Drop bùng nổ",
        (UiLang::Vi, SongSection::Chorus) => "Cao trào",
        (UiLang::Vi, SongSection::Outro) => "Kết bài",
        (UiLang::En, SongSection::Intro) => "Intro",
        (UiLang::En, SongSection::Verse) => "Verse",
        (UiLang::En, SongSection::Breakdown) => "Breakdown",
        (UiLang::En, SongSection::Buildup) => "Buildup",
        (UiLang::En, SongSection::Drop) => "Drop",
        (UiLang::En, SongSection::Chorus) => "Chorus",
        (UiLang::En, SongSection::Outro) => "Outro",
    }
}

pub const fn arc_label(a: EmotionalArc, lang: UiLang) -> &'static str {
    match (lang, a) {
        (UiLang::Vi, EmotionalArc::IntroCalm) => "Mở đầu êm",
        (UiLang::Vi, EmotionalArc::WarmRise) => "Dâng ấm",
        (UiLang::Vi, EmotionalArc::Tension) => "Tích tụ",
        (UiLang::Vi, EmotionalArc::EuphoricRelease) => "Thăng hoa",
        (UiLang::Vi, EmotionalArc::Afterglow) => "Dư âm",
        (UiLang::Vi, EmotionalArc::HeavyTurn) => "Bass tối",
        (UiLang::Vi, EmotionalArc::Cooldown) => "Lắng dịu",
        (UiLang::En, EmotionalArc::IntroCalm) => "Intro calm",
        (UiLang::En, EmotionalArc::WarmRise) => "Warm rise",
        (UiLang::En, EmotionalArc::Tension) => "Tension",
        (UiLang::En, EmotionalArc::EuphoricRelease) => "Euphoric release",
        (UiLang::En, EmotionalArc::Afterglow) => "Afterglow",
        (UiLang::En, EmotionalArc::HeavyTurn) => "Heavy turn",
        (UiLang::En, EmotionalArc::Cooldown) => "Cooldown",
    }
}

pub const fn genre_label(g: AiGenreProfile, lang: UiLang) -> &'static str {
    match (lang, g) {
        (UiLang::Vi, AiGenreProfile::Melodic) => "Melodic",
        (UiLang::Vi, AiGenreProfile::EdmHard) => "EDM mạnh",
        (UiLang::Vi, AiGenreProfile::Ambient) => "Ambient êm",
        (UiLang::En, AiGenreProfile::Melodic) => "Melodic",
        (UiLang::En, AiGenreProfile::EdmHard) => "EDM / Hard",
        (UiLang::En, AiGenreProfile::Ambient) => "Ambient",
    }
}

pub const fn overlay_group_label(g: OverlayGroup, lang: UiLang) -> &'static str {
    match (lang, g) {
        (_, OverlayGroup::Neon) => "Neon",
        (_, OverlayGroup::Kinetic) => "Kinetic",
        (_, OverlayGroup::Zen) => "Zen",
        (_, OverlayGroup::Fx3d) => "3D",
        (_, OverlayGroup::Drop) => "Drop impact",
    }
}

pub const fn hype_kind_label(k: HypeTriggerKind, dur: f32, lang: UiLang) -> &'static str {
    match (lang, k) {
        (UiLang::Vi, HypeTriggerKind::OneShot) => {
            if dur >= 3.8 {
                "1 chạm · 4s"
            } else if dur >= 2.8 {
                "1 chạm · 3s"
            } else {
                "1 chạm · 1s"
            }
        }
        (UiLang::Vi, HypeTriggerKind::Hold) => "Giữ phím",
        (UiLang::Vi, HypeTriggerKind::Toggle) => "Bật tắt",
        (UiLang::En, HypeTriggerKind::OneShot) => "One-shot",
        (UiLang::En, HypeTriggerKind::Hold) => "Hold",
        (UiLang::En, HypeTriggerKind::Toggle) => "Toggle",
    }
}

pub const fn atmo_mode_label(m: StageAtmosphereMode, lang: UiLang) -> &'static str {
    match (lang, m) {
        (UiLang::Vi, StageAtmosphereMode::Auto) => "Tự động",
        (UiLang::Vi, StageAtmosphereMode::Subtle) => "Nhẹ",
        (UiLang::Vi, StageAtmosphereMode::Off) => "Tắt",
        (UiLang::En, StageAtmosphereMode::Auto) => "Auto",
        (UiLang::En, StageAtmosphereMode::Subtle) => "Subtle",
        (UiLang::En, StageAtmosphereMode::Off) => "Off",
    }
}

/// Helper returning `(vi)` or `(en)` inline cleanly.
#[inline]
pub const fn tr<'a>(lang: UiLang, vi: &'a str, en: &'a str) -> &'a str {
    match lang {
        UiLang::Vi => vi,
        UiLang::En => en,
    }
}

pub fn palette_display_name<'a>(id: &str, fallback_vi: &'a str, lang: UiLang) -> &'a str {
    if matches!(lang, UiLang::Vi) {
        return fallback_vi;
    }
    match id {
        "secret_sky" => "Secret Sky Pastel",
        "akira" => "Akira Neo-Tokyo",
        "eva01" => "Evangelion Unit-01",
        "edgerunners" => "Cyberpunk Edgerunners",
        "shinkai" => "Makoto Shinkai Sunset",
        "hinokami" => "Demon Slayer Hinokami",
        "hollow_purple" => "Jujutsu Hollow Purple",
        "chainsaw" => "Chainsaw Blood & Chrome",
        "ghost_shell" => "Ghost in the Shell",
        "citypop84" => "City Pop 1984",
        "momiji" => "Kyoto Autumn Momiji",
        "ukiyoe" => "Ukiyo-e Indigo",
        "sakura_midnight" => "Sakura Midnight",
        "hyperpop" => "Hyperpop Acid",
        "manga_ink" => "Monochrome Manga Ink",
        "shibuya_rain" => "Shibuya Rain Hologram",
        "kintsugi" => "Gold Foil Kintsugi",
        "aurora" => "Arctic Aurora",
        "eclipse" => "Solar Eclipse",
        "vaporwave" => "Vaporwave Dream",
        "phonk_devil" => "Phonk Devil",
        "prism_op" => "Prism Rainbow OP",
        "ghibli" => "Studio Ghibli Meadow",
        "neon_rain" => "Neon Tokyo Rain",
        "stmpd_chrome" => "STMPD Liquid Chrome",
        "stmpd_acid" => "STMPD Acid Strobe",
        "stmpd_crimson" => "STMPD Mainstage Red",
        _ => fallback_vi,
    }
}
