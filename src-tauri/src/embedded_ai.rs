//! Embedded Pure-Rust Neural VJ Director (`kagura_vj_mlp_v1.bin`).
//!
//! Embeds a compact 26,680-byte 3-layer MLP (`20 -> 64 -> 48 -> {6, 24, 9, 5}`)
//! via `include_bytes!` and `OnceLock`, executing sub-millisecond forward inference
//! with zero network I/O, zero external model files, and 0%-hallucination canonical mapping.

use std::sync::OnceLock;
use std::time::Instant;

use crate::ai_director::{
    mood_label_vi, sanitize_from_table, sanitize_shader_for_mood, section_tag_vi, shaders_for_mood,
    AiVjDecision, DROP_IMPACT_OVERLAYS, DROP_POST_FX, VALID_OVERLAY_EFFECTS, VALID_PALETTES,
    VALID_POST_FX_MODES,
};
use crate::audio_dsp::{AiGenreProfile, DspFrame, MoodId, SongSection};

const MODEL_MAGIC: &[u8; 8] = b"KVJMLP01";
const MODEL_VERSION: u32 = 1;
const D_IN: usize = 20;
const D_H1: usize = 64;
const D_H2: usize = 48;
const N_MOOD: usize = 6;
const N_PAL: usize = 24;
const N_PFX: usize = 9;
const N_OVG: usize = 5;

const EXPECTED_FLOAT_COUNT: usize = D_IN
    + D_IN
    + (D_IN * D_H1)
    + D_H1
    + (D_H1 * D_H2)
    + D_H2
    + (D_H2 * N_MOOD)
    + N_MOOD
    + (D_H2 * N_PAL)
    + N_PAL
    + (D_H2 * N_PFX)
    + N_PFX
    + (D_H2 * N_OVG)
    + N_OVG; // 6,660 floats

const EXPECTED_BYTE_LEN: usize = 8 + 8 * 4 + EXPECTED_FLOAT_COUNT * 4; // 26,680 bytes

static MODEL_BYTES: &[u8] = include_bytes!("models/kagura_vj_mlp_v1.bin");
static MODEL_INSTANCE: OnceLock<EmbeddedMlp> = OnceLock::new();

const RAW_MOODS: [MoodId; N_MOOD] = [
    MoodId::Zen,
    MoodId::Cyberpunk,
    MoodId::Action,
    MoodId::Euphoric,
    MoodId::Dark,
    MoodId::Retro,
];

const RAW_PALETTES: [&str; N_PAL] = [
    "akira",
    "ghibli",
    "shinkai",
    "vaporwave",
    "sakura_midnight",
    "eva01",
    "edgerunners",
    "citypop84",
    "kintsugi",
    "hollow_purple",
    "hinokami",
    "ukiyoe",
    "secret_sky",
    "neon_rain",
    "chainsaw",
    "aurora",
    "phonk_devil",
    "momiji",
    "cyber_mint",
    "eclipse",
    "prism_op",
    "shibuya_rain",
    "solar_flare",
    "deep_sea",
];

const RAW_POST_FX: [&str; N_PFX] = [
    "clean",
    "bloom",
    "chromatic",
    "crt",
    "glitch",
    "kaleidoscope",
    "drop_laser",
    "drop_prism",
    "drop_strobe",
];

#[derive(Debug, Clone)]
pub struct EmbeddedMlp {
    mean: [f32; D_IN],
    inv_std: [f32; D_IN],
    w1: Vec<f32>, // [D_IN * D_H1]
    b1: [f32; D_H1],
    w2: Vec<f32>, // [D_H1 * D_H2]
    b2: [f32; D_H2],
    w_mood: Vec<f32>, // [D_H2 * N_MOOD]
    b_mood: [f32; N_MOOD],
    w_pal: Vec<f32>, // [D_H2 * N_PAL]
    b_pal: [f32; N_PAL],
    w_pfx: Vec<f32>, // [D_H2 * N_PFX]
    b_pfx: [f32; N_PFX],
    w_ovg: Vec<f32>, // [D_H2 * N_OVG]
    b_ovg: [f32; N_OVG],
}

#[derive(Debug, Clone)]
pub struct EmbeddedLogits {
    pub mood: [f32; N_MOOD],
    pub palette: [f32; N_PAL],
    pub post_fx: [f32; N_PFX],
    pub overlay_group: [f32; N_OVG],
}

#[inline]
fn clamp01(x: f32) -> f32 {
    if x.is_finite() {
        x.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

#[inline]
fn gelu(z: f32) -> f32 {
    0.5 * z * (1.0 + (0.797_884_6_f32 * (z + 0.044_715 * z * z * z)).tanh())
}

#[inline]
fn argmax_slice(values: &[f32]) -> usize {
    let mut best_idx = 0;
    let mut best_val = f32::NEG_INFINITY;
    for (idx, &val) in values.iter().enumerate() {
        let v = if val.is_finite() {
            val
        } else {
            f32::NEG_INFINITY
        };
        if v > best_val {
            best_val = v;
            best_idx = idx;
        }
    }
    best_idx
}

#[inline]
fn argmax_subset(values: &[f32], allowed: &[usize]) -> usize {
    let mut best_idx = allowed.first().copied().unwrap_or(0);
    let mut best_val = f32::NEG_INFINITY;
    for &idx in allowed {
        if let Some(&val) = values.get(idx) {
            let v = if val.is_finite() {
                val
            } else {
                f32::NEG_INFINITY
            };
            if v > best_val {
                best_val = v;
                best_idx = idx;
            }
        }
    }
    best_idx
}

fn read_u32_le(bytes: &[u8], offset: usize) -> Result<u32, String> {
    let slice = bytes
        .get(offset..offset + 4)
        .ok_or_else(|| "Unexpected EOF reading header u32".to_owned())?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn take_f32_slice(floats: &[f32], cursor: &mut usize, count: usize) -> Result<Vec<f32>, String> {
    let end = cursor
        .checked_add(count)
        .ok_or_else(|| "Float offset overflow".to_owned())?;
    let slice = floats
        .get(*cursor..end)
        .ok_or_else(|| "Truncated MLP weight payload".to_owned())?;
    *cursor = end;
    Ok(slice.to_vec())
}

fn take_f32_array<const N: usize>(floats: &[f32], cursor: &mut usize) -> Result<[f32; N], String> {
    let end = cursor
        .checked_add(N)
        .ok_or_else(|| "Float offset overflow".to_owned())?;
    let slice = floats
        .get(*cursor..end)
        .ok_or_else(|| "Truncated MLP weight payload".to_owned())?;
    *cursor = end;
    let mut out = [0.0_f32; N];
    out.copy_from_slice(slice);
    Ok(out)
}

pub fn parse_model_bytes(bytes: &[u8]) -> Result<EmbeddedMlp, String> {
    if bytes.len() != EXPECTED_BYTE_LEN {
        return Err(format!(
            "Invalid KVJMLP01 byte length: expected {EXPECTED_BYTE_LEN}, got {}",
            bytes.len()
        ));
    }
    if bytes.get(0..8) != Some(MODEL_MAGIC) {
        return Err("Invalid KVJMLP01 magic header".to_owned());
    }

    let expected_header: [u32; 8] = [
        MODEL_VERSION,
        D_IN as u32,
        D_H1 as u32,
        D_H2 as u32,
        N_MOOD as u32,
        N_PAL as u32,
        N_PFX as u32,
        N_OVG as u32,
    ];
    for (idx, &exp) in expected_header.iter().enumerate() {
        let got = read_u32_le(bytes, 8 + idx * 4)?;
        if got != exp {
            return Err(format!(
                "KVJMLP01 header mismatch at field {idx}: expected {exp}, got {got}"
            ));
        }
    }

    let payload = &bytes[40..];
    let mut floats = Vec::with_capacity(EXPECTED_FLOAT_COUNT);
    for &chunk in payload.as_chunks::<4>().0 {
        let val = f32::from_le_bytes(chunk);
        if !val.is_finite() {
            return Err("Non-finite weight detected in KVJMLP01 payload".to_owned());
        }
        floats.push(val);
    }

    let mut cursor = 0_usize;
    let mean = take_f32_array::<D_IN>(&floats, &mut cursor)?;
    let inv_std = take_f32_array::<D_IN>(&floats, &mut cursor)?;
    let w1 = take_f32_slice(&floats, &mut cursor, D_IN * D_H1)?;
    let b1 = take_f32_array::<D_H1>(&floats, &mut cursor)?;
    let w2 = take_f32_slice(&floats, &mut cursor, D_H1 * D_H2)?;
    let b2 = take_f32_array::<D_H2>(&floats, &mut cursor)?;
    let w_mood = take_f32_slice(&floats, &mut cursor, D_H2 * N_MOOD)?;
    let b_mood = take_f32_array::<N_MOOD>(&floats, &mut cursor)?;
    let w_pal = take_f32_slice(&floats, &mut cursor, D_H2 * N_PAL)?;
    let b_pal = take_f32_array::<N_PAL>(&floats, &mut cursor)?;
    let w_pfx = take_f32_slice(&floats, &mut cursor, D_H2 * N_PFX)?;
    let b_pfx = take_f32_array::<N_PFX>(&floats, &mut cursor)?;
    let w_ovg = take_f32_slice(&floats, &mut cursor, D_H2 * N_OVG)?;
    let b_ovg = take_f32_array::<N_OVG>(&floats, &mut cursor)?;

    debug_assert_eq!(cursor, EXPECTED_FLOAT_COUNT);

    Ok(EmbeddedMlp {
        mean,
        inv_std,
        w1,
        b1,
        w2,
        b2,
        w_mood,
        b_mood,
        w_pal,
        b_pal,
        w_pfx,
        b_pfx,
        w_ovg,
        b_ovg,
    })
}

fn linear_head<const IN: usize, const OUT: usize>(
    x: &[f32; IN],
    weights: &[f32],
    bias: &[f32; OUT],
) -> [f32; OUT] {
    let mut out = *bias;
    for (i, &xi) in x.iter().enumerate() {
        let row = &weights[i * OUT..(i + 1) * OUT];
        for (o, &w) in row.iter().enumerate() {
            out[o] += xi * w;
        }
    }
    out
}

impl EmbeddedMlp {
    pub fn forward(&self, x: &[f32; D_IN]) -> EmbeddedLogits {
        let mut x_norm = [0.0_f32; D_IN];
        for i in 0..D_IN {
            x_norm[i] = (x[i] - self.mean[i]) * self.inv_std[i];
        }

        let mut h1 = linear_head::<D_IN, D_H1>(&x_norm, &self.w1, &self.b1);
        for v in &mut h1 {
            *v = gelu(*v);
        }

        let mut h2 = linear_head::<D_H1, D_H2>(&h1, &self.w2, &self.b2);
        for v in &mut h2 {
            *v = gelu(*v);
        }

        EmbeddedLogits {
            mood: linear_head::<D_H2, N_MOOD>(&h2, &self.w_mood, &self.b_mood),
            palette: linear_head::<D_H2, N_PAL>(&h2, &self.w_pal, &self.b_pal),
            post_fx: linear_head::<D_H2, N_PFX>(&h2, &self.w_pfx, &self.b_pfx),
            overlay_group: linear_head::<D_H2, N_OVG>(&h2, &self.w_ovg, &self.b_ovg),
        }
    }
}

pub fn get_embedded_model() -> &'static EmbeddedMlp {
    MODEL_INSTANCE.get_or_init(|| {
        parse_model_bytes(MODEL_BYTES).expect("embedded kagura_vj_mlp_v1.bin must parse cleanly")
    })
}

pub fn build_input_features(dsp: &DspFrame, profile: AiGenreProfile) -> [f32; D_IN] {
    let sub = clamp01(dsp.sub);
    let kick = clamp01(dsp.kick);
    let bass = clamp01(dsp.bass);
    let low_mid = clamp01(dsp.low_mid);
    let mid = clamp01(dsp.mid);
    let presence = clamp01(dsp.presence);
    let air = clamp01(dsp.air);

    let total = (sub + kick + bass + low_mid + mid + presence + air).max(1e-6);

    let bpm = if dsp.bpm.is_finite() {
        dsp.bpm as f32
    } else {
        120.0
    };
    let bpm_norm = ((bpm - 70.0) / 120.0).clamp(0.0, 1.0);

    let (g0, g1, g2) = match profile {
        AiGenreProfile::Melodic => (1.0, 0.0, 0.0),
        AiGenreProfile::EdmHard => (0.0, 1.0, 0.0),
        AiGenreProfile::Ambient => (0.0, 0.0, 1.0),
    };

    let (s0, s1, s2, s3) = match dsp.song_section {
        SongSection::Intro | SongSection::Breakdown | SongSection::Outro => (1.0, 0.0, 0.0, 0.0),
        SongSection::Verse => (0.0, 1.0, 0.0, 0.0),
        SongSection::Buildup => (0.0, 0.0, 1.0, 0.0),
        SongSection::Chorus | SongSection::Drop => (0.0, 0.0, 0.0, 1.0),
    };

    [
        sub / total,
        kick / total,
        bass / total,
        low_mid / total,
        mid / total,
        presence / total,
        air / total,
        clamp01(dsp.spectral_centroid),
        clamp01(dsp.energy),
        clamp01(dsp.beat_pulse),
        clamp01(dsp.buildup),
        clamp01(dsp.drop_impulse),
        bpm_norm,
        g0,
        g1,
        g2,
        s0,
        s1,
        s2,
        s3,
    ]
}

#[inline]
pub fn map_raw_palette_name(raw: &str) -> &str {
    match raw {
        "cyber_mint" => "ghost_shell",
        "solar_flare" => "hyperpop",
        "deep_sea" => "shibuya_rain",
        other => other,
    }
}

#[inline]
pub fn map_raw_post_fx_name(raw: &str) -> &str {
    match raw {
        "chromatic" => "glitch",
        "crt" => "anime_cel",
        "kaleidoscope" => "drop_warp",
        other => other,
    }
}

fn select_overlay_from_group(group_idx: usize, seed: usize) -> &'static str {
    let slice: &[&str] = match group_idx {
        0 => &VALID_OVERLAY_EFFECTS[0..16],  // neon
        1 => &VALID_OVERLAY_EFFECTS[16..32], // kinetic
        2 => &VALID_OVERLAY_EFFECTS[32..46], // zen
        3 => &VALID_OVERLAY_EFFECTS[46..64], // fx3d
        _ => &DROP_IMPACT_OVERLAYS[..],      // drop
    };
    slice[seed % slice.len()]
}

pub fn infer_embedded_scene(
    dsp: &DspFrame,
    profile: AiGenreProfile,
    current_shader: &str,
    seed: usize,
    vram_saver: bool,
    started: Instant,
) -> AiVjDecision {
    let mlp = get_embedded_model();
    let features = build_input_features(dsp, profile);
    let logits = mlp.forward(&features);

    // 1. Mood Head (with Chorus/Drop choreography guards)
    let raw_mood_idx = argmax_slice(&logits.mood);
    let mood = match dsp.song_section {
        SongSection::Drop => {
            // Never Zen (0) or Retro (5) on a Drop
            let climax_idx = argmax_subset(&logits.mood, &[1, 2, 3, 4]);
            RAW_MOODS[climax_idx]
        }
        SongSection::Chorus => {
            if raw_mood_idx == 0 {
                MoodId::Euphoric
            } else {
                RAW_MOODS[raw_mood_idx]
            }
        }
        _ => RAW_MOODS[raw_mood_idx],
    };

    // 2. Palette Head (canonical 24 -> VALID_PALETTES)
    let raw_pal_idx = argmax_slice(&logits.palette);
    let mapped_pal = map_raw_palette_name(RAW_PALETTES[raw_pal_idx]);
    let palette_id = sanitize_from_table(mapped_pal, &VALID_PALETTES, "secret_sky");

    // 3. Post-FX Head (canonical 9 -> VALID_POST_FX_MODES + section guards)
    let raw_pfx_idx = argmax_slice(&logits.post_fx);
    let mapped_pfx = map_raw_post_fx_name(RAW_POST_FX[raw_pfx_idx]);
    let guarded_pfx = match dsp.song_section {
        SongSection::Drop => {
            if DROP_POST_FX.contains(&mapped_pfx) {
                mapped_pfx
            } else {
                let drop_pfx_idx = argmax_subset(&logits.post_fx, &[5, 6, 7, 8]);
                map_raw_post_fx_name(RAW_POST_FX[drop_pfx_idx])
            }
        }
        _ => {
            if mapped_pfx.starts_with("drop_") {
                if matches!(mood, MoodId::Cyberpunk | MoodId::Dark) {
                    "glitch"
                } else {
                    "bloom"
                }
            } else {
                mapped_pfx
            }
        }
    };
    let post_fx_mode = sanitize_from_table(guarded_pfx, &VALID_POST_FX_MODES, "bloom");

    // 4. Overlay Group Head (5 groups -> VALID_OVERLAY_EFFECTS)
    let ov_group_idx = match dsp.song_section {
        SongSection::Drop => 4,
        _ => {
            let raw_ovg = argmax_slice(&logits.overlay_group);
            if raw_ovg == 4 {
                argmax_subset(&logits.overlay_group, &[0, 1, 2, 3])
            } else {
                raw_ovg
            }
        }
    };
    let raw_ov = select_overlay_from_group(ov_group_idx, seed);
    let overlay_effect = sanitize_from_table(raw_ov, &VALID_OVERLAY_EFFECTS, "neon_glow");

    // 5. Shader selection (deterministic seed rotation within mood bank, avoiding current_shader)
    let bank = shaders_for_mood(mood);
    let shader_seed = if vram_saver {
        seed.wrapping_add(raw_pal_idx)
    } else {
        seed.wrapping_add(raw_pal_idx).wrapping_add(raw_pfx_idx * 3)
    };
    let candidate = bank[shader_seed % bank.len()];
    let shader_id = sanitize_shader_for_mood(mood, candidate, current_shader, shader_seed);

    let bpm_display = if dsp.bpm.is_finite() {
        dsp.bpm.round() as u32
    } else {
        120
    };
    let reason_vi = format!(
        "{} Embedded AI chọn {} · {} ({} BPM), palette {}, {} + {}, giữ nguyên thanh kéo",
        section_tag_vi(dsp.song_section),
        mood_label_vi(mood),
        shader_id,
        bpm_display,
        palette_id,
        post_fx_mode,
        overlay_effect
    );

    AiVjDecision {
        mood,
        shader_id,
        palette_id,
        post_fx_mode,
        overlay_effect,
        intensity: 1.0,
        bg_bounce: 1.0,
        arc: dsp.emotional_arc,
        section: dsp.song_section,
        generator: "embedded-neural-v1".to_owned(),
        latency_ms: started.elapsed().as_millis() as u64,
        reason_vi,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai_director::{
        ACTION_SHADERS, CYBERPUNK_SHADERS, DARK_SHADERS, EUPHORIC_SHADERS, RETRO_SHADERS,
        ZEN_SHADERS,
    };
    use crate::audio_dsp::EmotionalArc;

    struct DspTestSpec {
        bpm: f64,
        energy: f32,
        centroid: f32,
        sub: f32,
        kick: f32,
        air: f32,
    }

    fn make_dsp(section: SongSection, mood: MoodId, spec: DspTestSpec) -> DspFrame {
        DspFrame {
            time: 12.0,
            bpm: spec.bpm,
            beat_phase: 0.25,
            bar_phase: 0.5,
            beat_count: 32,
            sub: spec.sub,
            kick: spec.kick,
            bass: 0.5,
            low_mid: 0.4,
            mid: 0.5,
            presence: 0.5,
            air: spec.air,
            energy: spec.energy,
            beat_pulse: spec.kick,
            buildup: if section == SongSection::Buildup {
                0.7
            } else {
                0.1
            },
            drop_impulse: if section == SongSection::Drop {
                0.95
            } else {
                0.0
            },
            suggested_mood: mood,
            confidence: 0.85,
            spectral_centroid: spec.centroid,
            emotional_arc: EmotionalArc::WarmRise,
            song_section: section,
            spectrum64: vec![0.2; 64],
            peak_hold64: vec![0.3; 64],
            speed_drive: spec.energy,
        }
    }

    #[test]
    fn embedded_binary_header_and_weights_should_load_cleanly() {
        assert_eq!(MODEL_BYTES.len(), 26_680);
        let mlp = get_embedded_model();
        assert_eq!(mlp.w1.len(), 20 * 64);
        assert_eq!(mlp.w2.len(), 64 * 48);
        assert_eq!(mlp.w_mood.len(), 48 * 6);
        assert_eq!(mlp.w_pal.len(), 48 * 24);
        assert_eq!(mlp.w_pfx.len(), 48 * 9);
        assert_eq!(mlp.w_ovg.len(), 48 * 5);
    }

    #[test]
    fn raw_palette_and_post_fx_mappings_should_cover_100_percent_canonical_tables() {
        for raw_pal in RAW_PALETTES {
            let mapped = map_raw_palette_name(raw_pal);
            assert!(
                VALID_PALETTES.contains(&mapped),
                "palette '{raw_pal}' -> '{mapped}' missing from VALID_PALETTES"
            );
        }
        for raw_fx in RAW_POST_FX {
            let mapped = map_raw_post_fx_name(raw_fx);
            assert!(
                VALID_POST_FX_MODES.contains(&mapped),
                "post_fx '{raw_fx}' -> '{mapped}' missing from VALID_POST_FX_MODES"
            );
        }
    }

    #[test]
    fn embedded_inference_should_enforce_zero_hallucination_and_section_guards() {
        let sections = [
            SongSection::Intro,
            SongSection::Verse,
            SongSection::Breakdown,
            SongSection::Buildup,
            SongSection::Drop,
            SongSection::Chorus,
            SongSection::Outro,
        ];
        let profiles = [
            AiGenreProfile::Melodic,
            AiGenreProfile::EdmHard,
            AiGenreProfile::Ambient,
        ];

        for &profile in &profiles {
            for &section in &sections {
                let dsp = make_dsp(
                    section,
                    MoodId::Zen,
                    DspTestSpec {
                        bpm: 136.0,
                        energy: if section == SongSection::Drop {
                            0.92
                        } else {
                            0.38
                        },
                        centroid: 0.52,
                        sub: 0.70,
                        kick: 0.85,
                        air: 0.55,
                    },
                );
                let dec = infer_embedded_scene(
                    &dsp,
                    profile,
                    "euphoric_01",
                    7,
                    true,
                    Instant::now(),
                );

                assert_eq!(dec.generator, "embedded-neural-v1");
                assert!((dec.intensity - 1.0).abs() < f32::EPSILON);
                assert!((dec.bg_bounce - 1.0).abs() < f32::EPSILON);
                assert_ne!(dec.shader_id, "euphoric_01");
                assert!(VALID_PALETTES.contains(&dec.palette_id.as_str()));
                assert!(VALID_POST_FX_MODES.contains(&dec.post_fx_mode.as_str()));
                assert!(VALID_OVERLAY_EFFECTS.contains(&dec.overlay_effect.as_str()));

                let mood_shaders = match dec.mood {
                    MoodId::Zen => &ZEN_SHADERS[..],
                    MoodId::Cyberpunk => &CYBERPUNK_SHADERS[..],
                    MoodId::Action => &ACTION_SHADERS[..],
                    MoodId::Euphoric => &EUPHORIC_SHADERS[..],
                    MoodId::Dark => &DARK_SHADERS[..],
                    MoodId::Retro => &RETRO_SHADERS[..],
                };
                assert!(
                    mood_shaders.contains(&dec.shader_id.as_str()),
                    "shader {} does not match mood {:?}",
                    dec.shader_id,
                    dec.mood
                );

                if section == SongSection::Drop {
                    assert_ne!(dec.mood, MoodId::Zen);
                    assert_ne!(dec.mood, MoodId::Retro);
                    assert!(
                        DROP_POST_FX.contains(&dec.post_fx_mode.as_str()),
                        "Drop post_fx {} must be in DROP_POST_FX",
                        dec.post_fx_mode
                    );
                    assert!(
                        DROP_IMPACT_OVERLAYS.contains(&dec.overlay_effect.as_str()),
                        "Drop overlay {} must be in DROP_IMPACT_OVERLAYS",
                        dec.overlay_effect
                    );
                } else {
                    assert!(
                        !dec.post_fx_mode.starts_with("drop_"),
                        "non-Drop section {section:?} emitted drop post_fx {}",
                        dec.post_fx_mode
                    );
                    assert!(
                        !DROP_IMPACT_OVERLAYS.contains(&dec.overlay_effect.as_str()),
                        "non-Drop section {section:?} emitted drop overlay {}",
                        dec.overlay_effect
                    );
                }
            }
        }
    }

    #[test]
    fn embedded_inference_should_handle_nan_inputs_gracefully() {
        let mut dsp = make_dsp(
            SongSection::Verse,
            MoodId::Euphoric,
            DspTestSpec {
                bpm: f64::NAN,
                energy: f32::NAN,
                centroid: f32::INFINITY,
                sub: 0.0,
                kick: 0.0,
                air: 0.0,
            },
        );
        dsp.beat_pulse = f32::NAN;
        let dec = infer_embedded_scene(
            &dsp,
            AiGenreProfile::Melodic,
            "zen_01",
            1,
            false,
            Instant::now(),
        );
        assert_eq!(dec.generator, "embedded-neural-v1");
        assert!(VALID_PALETTES.contains(&dec.palette_id.as_str()));
        assert!(VALID_POST_FX_MODES.contains(&dec.post_fx_mode.as_str()));
        assert!(VALID_OVERLAY_EFFECTS.contains(&dec.overlay_effect.as_str()));
    }
}
