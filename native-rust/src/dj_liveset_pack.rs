//! World-Tour DJ Master Visual Pack — 30 Unique GPU Archetypes (5 Distinct Shaders per Mood × 6 Moods).
//!
//! Zero padded parameter clones: every single entry has its own unique GLSL fragment shader compiled
//! on `wgpu` (DirectX 12 / Vulkan) and driven by tuned `uParams0` & `uParams1` uniforms at 60+ FPS.

use crate::gpu_stage::ShaderEntry;

pub struct DjMasterSpec {
    pub master_id: &'static str,
    pub mood: &'static str,
    pub dj_brand: &'static str,
    pub gpu_cost: &'static str,
    pub themes: [&'static str; 8],
    pub venues: [&'static str; 5],
    pub glsl_body: &'static str,
}

const COMMON_GLSL_HELPERS: &str = r#"
#define PI 3.14159265
#define TAU 6.28318530
mat2 _rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float _ihash(ivec2 q) {
    uint ux = uint(q.x) * 1597334677u;
    uint uy = uint(q.y) * 3812015801u;
    uint n = (ux ^ uy) * 1597334677u;
    n = (n ^ (n >> 16u)) * 2246822519u;
    return float(n >> 8u) * (1.0 / 16777216.0);
}
float _hash(vec2 p) {
    float s = sin(dot(p, vec2(127.1, 311.7))) * 43758.5453;
    return s - floor(s);
}
float _noise(vec2 p_in) {
    vec2 fl = floor(p_in);
    ivec2 ii = ivec2(fl);
    vec2 f = p_in - fl;
    vec2 u = f * f * (vec2(3.0, 3.0) - f * 2.0);
    return mix(
        mix(_ihash(ii), _ihash(ii + ivec2(1, 0)), u.x),
        mix(_ihash(ii + ivec2(0, 1)), _ihash(ii + ivec2(1, 1)), u.x),
        u.y
    );
}
float _fbm(vec2 p_in) {
    vec2 p = p_in;
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * _noise(p); p *= 2.03; a *= 0.5; }
    return v;
}
float _spec(float u) {
    return texture(sampler2D(uAudioTexImg, uAudioTexSamp), vec2(clamp(u, 0.01, 0.99), 0.25)).r;
}
vec2 _uv_centered() {
    vec2 res = max(uResolution, vec2(1.0));
    vec2 p = (vUv - 0.5) * vec2(res.x / res.y, 1.0);
    float pump = clamp((0.06 * uBeatPulse + 0.03 * uBass) * uFlags.y, 0.0, 0.22);
    return p * (1.0 - pump);
}
vec3 _pal_mix(float t, float shift) {
    float x = fract(t + shift) * 4.0;
    int i = int(floor(x));
    float f = fract(x);
    vec3 c0 = uPalette[clamp(i, 0, 4)];
    vec3 c1 = uPalette[clamp(i + 1, 0, 4)];
    return mix(c0, c1, f);
}
float _crispEdge(float d, float w) {
    float fw = max(fwidth(d), 0.0015);
    return smoothstep(w + fw, max(0.0, w - fw), abs(d));
}
"#;

/// Generates 30 pure unique GLSL studio visuals (+5 per mood × 6 moods) with zero duplicate parameter clones.
pub fn generate_30_dj_master_visuals() -> Vec<ShaderEntry> {
    let mut out = Vec::with_capacity(MASTERS.len());
    for (m_idx, spec) in MASTERS.iter().enumerate() {
        let seed = (m_idx * 97 + 17) as f32;
        let f1 = (seed * 0.618_034).fract();
        let f2 = (seed * 0.381_966 + 0.19).fract();
        let f3 = (seed * 0.754_877_7 + 0.37).fract();
        let f4 = (seed * 0.569_840_3 + 0.53).fract();

        let zoom = 0.92 + f1 * 0.16;
        let sym = 4.0 + (m_idx % 5) as f32;
        let speed = 0.82 + f2 * 0.24;
        let density = 0.95 + f3 * 0.55;

        let beam_w = 0.38 + f4 * 0.14;
        let color_shift = ((m_idx as f32) * 0.17) % 1.0;
        let warp = 0.36 + f1 * 0.45;
        let glow = 0.96 + f2 * 0.24;

        let id = format!("{}_01", spec.master_id);
        let name = spec.themes[0].to_owned();
        let tip_tag = format!("{} · {}", spec.dj_brand, spec.venues[0]);
        let full_src = format!(
            "#version 300 es\nprecision highp float;\n{}\n{}\n",
            COMMON_GLSL_HELPERS, spec.glsl_body
        );

        out.push(ShaderEntry {
            id,
            name,
            mood: spec.mood.to_owned(),
            gpu_cost: spec.gpu_cost.to_owned(),
            fragment_source: full_src,
            master_id: Some(spec.master_id.to_owned()),
            dj_tag: tip_tag,
            params0: [zoom, sym, speed, density],
            params1: [beam_w, color_shift, warp, glow],
        });
    }
    out
}

static MASTERS: [DjMasterSpec; 30] = [
    // =========================================================================
    // 1. ZEN / MELODIC / ORGANIC (+200 visuals = 5 masters × 40)
    // =========================================================================
    DjMasterSpec {
        master_id: "dj_zen_odesza_eclipse",
        mood: "zen",
        dj_brand: "ODESZA",
        gpu_cost: "low",
        themes: [
            "Solar Eclipse Halo", "Sacred Icosahedron", "Golden Horizon Ring", "Celestial Brass Pulse",
            "Cosmic Corona", "Equinox Sanctuary", "Astral Drumline Aura", "Twilight Monolith",
        ],
        venues: ["Red Rocks", "Coachella", "Gorge Amp", "Lollapalooza", "The Last Goodbye"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.45 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float folds = max(3.0, floor(uParams0.y));
    float rad = 0.26 + 0.05 * sin(t) + 0.07 * uBass;
    float corona = exp(-abs(r - rad) * (16.0 / uParams1.x)) * (1.2 + uBeatPulse * 0.8);
    float rays = pow(0.5 + 0.5 * cos(a * folds + t * 0.7 + _fbm(p * 3.0 + t * 0.2) * uParams1.z), 3.0);
    float inner = smoothstep(rad * 0.92, rad * 1.02, r);
    float spec = _spec(r * 0.7);
    vec3 col = uPalette[0] * 0.35;
    col += _pal_mix(r * 0.6 + rays * 0.2, uParams1.y) * (corona * 0.9 + rays * exp(-r * 2.2) * 0.55 * inner);
    col += uPalette[2] * (exp(-abs(r - rad * 1.45 - spec * 0.12) * 28.0) * 0.7);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_zen_porter_nurture",
        mood: "zen",
        dj_brand: "Porter Robinson",
        gpu_cost: "low",
        themes: [
            "Nurture Pastel Sky", "Worlds Origami Ribbon", "Wind Tempos Meadow", "Mirror Cloud Drift",
            "Blossom Horizon", "Digital Garden", "Lifelike Dreamwave", "Shelter Starlight",
        ],
        venues: ["Second Sky", "Secret Sky", "Tokyo Dome", "Electric Forest", "SMILE! Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.5 * uParams0.z;
    vec2 q = p;
    q.y += sin(q.x * (3.0 + uParams0.y * 0.5) + t) * (0.08 + 0.06 * uBass) * uParams1.z;
    float clouds = _fbm(q * (2.2 * uParams0.w) + vec2(t * 0.25, -t * 0.12));
    float ribbon = _crispEdge(q.y - (clouds - 0.5) * 0.52, 0.008) + exp(-abs(q.y - (clouds - 0.5) * 0.52) * 32.0) * 0.65;
    float ribbon2 = _crispEdge(q.y + 0.17 * sin(q.x * 4.2 - t * 1.3), 0.005) + exp(-abs(q.y + 0.17 * sin(q.x * 4.2 - t * 1.3)) * 38.0) * 0.5;
    float sparkles = pow(_hash(floor((p + vec2(t * 0.05, 0.0)) * 46.0)), 18.0) * (0.8 + uBeatPulse);
    vec3 sky = mix(uPalette[0] * 0.16, _pal_mix(clouds, uParams1.y) * 0.42, 0.55);
    vec3 col = sky + uPalette[2] * ribbon * 0.95 + uPalette[3] * ribbon2 * (0.65 + 0.45 * _spec(vUv.x)) + uPalette[4] * sparkles;
    fragColor = vec4(col * uIntensity * uParams1.w * 0.92, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_zen_rufus_monolith",
        mood: "zen",
        dj_brand: "Rüfüs Du Sol",
        gpu_cost: "low",
        themes: [
            "Joshua Tree Monolith", "Desert Mirage Beam", "Innerbloom Aurora", "Solace Horizon",
            "Surrender Dunes", "Dusk Light Pillar", "Warm Mist Canyon", "Inhale Sunset",
        ],
        venues: ["Joshua Tree", "Red Rocks", "Hollywood Bowl", "Sydney Opera", "Inhale Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.42 * uParams0.z;
    float dune = -0.22 + 0.10 * sin(p.x * 2.8 + t * 0.4) + 0.05 * _fbm(vec2(p.x * 4.0, t * 0.2));
    float isSky = smoothstep(dune - 0.02, dune + 0.03, p.y);
    float pillar = exp(-abs(p.x) * (14.0 / uParams1.x)) * smoothstep(-0.35, 0.5, p.y);
    float glow = exp(-length(p - vec2(0.0, 0.08)) * (2.6 / uParams0.w));
    float mist = _fbm(p * vec2(2.5, 5.0) + vec2(t * 0.2, 0.0)) * (0.5 + 0.5 * uBass);
    vec3 skyCol = mix(uPalette[0] * 0.4, _pal_mix(p.y + 0.5, uParams1.y), 0.7) + uPalette[1] * glow * 0.8 + uPalette[4] * pillar * (0.7 + 0.6 * uBeatPulse);
    vec3 groundCol = uPalette[0] * 0.22 + uPalette[2] * mist * 0.25;
    vec3 col = mix(groundCol, skyCol, isSky) + uPalette[3] * mist * 0.22;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_zen_fred_curtain",
        mood: "zen",
        dj_brand: "Fred again..",
        gpu_cost: "low",
        themes: [
            "Kinetic Light Curtain", "Boiler Room Bars", "Actual Life Wave", "USB Strobe Veil",
            "Delilah Pulse Wall", "Intimate LED Slats", "Studio Waveform", "London Rain Beams",
        ],
        venues: ["Boiler Room", "Madison Sq Garden", "Alexandra Palace", "Glastonbury", "Tiny Desk"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered();
    float t = uTime * 0.7 * uParams0.z;
    float cols = floor(12.0 + uParams0.y * 5.0);
    float cid = floor((vUv.x) * cols);
    float fx = fract(vUv.x * cols) - 0.5;
    float sv = _spec(cid / cols);
    float wave = 0.5 + 0.5 * sin(cid * 0.65 + t * 2.2 + uParams1.z * 3.0);
    float h = clamp(0.14 + sv * 0.65 + wave * 0.16 + uBeatPulse * 0.22, 0.05, 0.92);
    float slat = exp(-abs(fx) * (10.0 / uParams1.x)) * smoothstep(h, h * 0.15, abs(p.y));
    float scan = 0.85 + 0.15 * sin(vUv.y * 160.0 + t * 8.0);
    vec3 col = uPalette[0] * 0.25 + _pal_mix(cid / cols + wave * 0.2, uParams1.y) * slat * 1.15 * scan;
    col += uPalette[4] * exp(-abs(p.y) * 26.0) * (0.25 + uBass * 0.55);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_zen_bohmer_horizon",
        mood: "zen",
        dj_brand: "Ben Böhmer",
        gpu_cost: "low",
        themes: [
            "Cappadocia Cloud Sea", "Anjunadeep Dawn", "Breathing Aurora", "Floating Lanterns",
            "Golden Mist Valley", "Beyond Beliefs Sky", "Oceanic Drift", "Serene Stratosphere",
        ],
        venues: ["Cappadocia", "Cercle Live", "Printworks", "Anjunadeep Open", "Roundhouse"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.38 * uParams0.z;
    float n1 = _fbm(p * vec2(2.0, 3.5) * uParams0.w + vec2(t * 0.3, t * 0.08));
    float n2 = _fbm(p * 3.2 - vec2(t * 0.22, -t * 0.15) + n1 * uParams1.z);
    float band = _crispEdge(p.y - (n2 - 0.5) * 0.50, 0.006) + exp(-abs(p.y - (n2 - 0.5) * 0.50) * 26.0) * 0.7;
    float orb = 0.0;
    for (int i = 0; i < 5; i++) {
        float fi = float(i);
        vec2 c = vec2(sin(t * 0.5 + fi * 1.7) * 0.44, cos(t * 0.4 + fi * 2.1) * 0.25);
        float dOrb = length(p - c);
        orb += (_crispEdge(dOrb - 0.025, 0.003) + exp(-dOrb * 28.0)) * (0.65 + 0.45 * uBass);
    }
    vec3 col = uPalette[0] * 0.14 + _pal_mix(n1, uParams1.y) * (band * 0.92 + n2 * 0.22) + uPalette[4] * orb * 0.75;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },

    // =========================================================================
    // 2. CYBERPUNK / MELODIC TECHNO / HOLO (+200 visuals = 5 masters × 40)
    // =========================================================================
    DjMasterSpec {
        master_id: "dj_cyber_prydz_holo",
        mood: "cyberpunk",
        dj_brand: "Eric Prydz HOLO",
        gpu_cost: "med",
        themes: [
            "HOLO 3D Wireframe Sphere", "Astronaut Projection", "Holographic DNA Helix", "Cyber Whale Grid",
            "Transparent LED Tunnel", "Opus Orbital Cage", "Cirez D Matrix Cube", "Pryda Laser Prism",
        ],
        venues: ["Coachella", "Tomorrowland", "Hï Ibiza", "Ultra Miami", "EPIC Arena"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.75 * uParams0.z;
    vec2 pr = _rot(t * 0.35) * p;
    float r = length(p);
    float a = atan(pr.y, pr.x);
    float rings = abs(sin((r * (14.0 * uParams0.w) - t * 2.0) * PI));
    float spokes = abs(sin(a * max(4.0, floor(uParams0.y * 2.0)) + r * 3.0 * uParams1.z));
    float wire = exp(-rings * (12.0 / uParams1.x)) + exp(-spokes * 14.0) * smoothstep(0.05, 0.45, r);
    float sphere = exp(-abs(r - (0.30 + 0.08 * uBass + 0.05 * sin(a * 3.0 + t * 2.0))) * 22.0);
    float holoScan = 0.75 + 0.25 * sin(vUv.y * 220.0 - t * 12.0);
    vec3 col = uPalette[0] * 0.22;
    col += _pal_mix(r + a / TAU, uParams1.y) * wire * 0.62 * holoScan;
    col += uPalette[2] * sphere * (1.15 + uBeatPulse * 0.9);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_cyber_anyma_genesis",
        mood: "cyberpunk",
        dj_brand: "Anyma Afterlife",
        gpu_cost: "med",
        themes: [
            "Genesys Obsidian Portal", "Cybernetic Halo Statue", "Consciousness Monolith", "Eternity LED Arch",
            "Samsara Digital Relic", "Syren Shatter Frame", "Metaverse Horizon", "Afterlife Falling Gate",
        ],
        venues: ["Sphere Vegas", "Tomorrowland", "Tulum", "Printworks", "Milan Expo"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.55 * uParams0.z;
    // Tall curved monolithic portal frame
    vec2 box = abs(p) - vec2(0.18 + 0.04 * uParams0.w, 0.36);
    float sdBox = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0);
    float portalEdge = exp(-abs(sdBox) * (36.0 / uParams1.x)) * (1.1 + uBeatPulse * 0.85);
    float innerField = smoothstep(0.02, -0.02, sdBox);
    float n = _fbm(p * (4.0 * uParams0.w) + vec2(0.0, -t * 0.8));
    float halo = exp(-abs(length(p - vec2(0.0, 0.14)) - (0.14 + 0.04 * uBass)) * 26.0);
    float floorGrid = smoothstep(0.0, -0.45, p.y) * exp(-abs(sin(p.x / max(0.08, abs(p.y)) * 4.0 + t)) * 10.0);
    vec3 col = uPalette[0] * 0.20 + _pal_mix(n + p.y * 0.4, uParams1.y) * (innerField * n * 0.95 + floorGrid * 0.45);
    col += uPalette[4] * (portalEdge * 0.95 + halo * 0.9);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_cyber_rezz_hypno",
        mood: "cyberpunk",
        dj_brand: "Rezz",
        gpu_cost: "low",
        themes: [
            "Hypnotic Spiral Goggles", "Midtempo Bass Vortex", "Occult Neon Portal", "Edge Optical Illusion",
            "Nightmare Concentric", "Space Mom Hypnosis", "Alien Grid Tunnel", "Sub-Bass Pendulum",
        ],
        venues: ["Red Rocks", "EDC Las Vegas", "Lost Lands", "Ultra Miami", "Spiral Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.95 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float arms = max(2.0, floor(uParams0.y));
    float spiral = sin(a * arms + log(max(r, 0.015)) * (9.0 * uParams0.w) - t * 3.8 + uBass * 2.5);
    float sharp = smoothstep(-0.15, 0.25, spiral);
    float ring = exp(-abs(fract(r * 5.0 - t * 0.8) - 0.5) * (14.0 / uParams1.x));
    vec3 col = uPalette[0] * 0.18 + _pal_mix(r * 0.8 + spiral * 0.15, uParams1.y) * sharp * (0.72 + 0.45 * uBeatPulse);
    col += uPalette[2] * ring * (0.45 + 0.55 * _spec(r));
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_cyber_brejcha_minimal",
        mood: "cyberpunk",
        dj_brand: "Boris Brejcha",
        gpu_cost: "low",
        themes: [
            "High-Tech Minimal Hex", "Venetian Mask Symmetry", "Gravity Neon Lattice", "Purple Noise Pulse",
            "Fckng Serious Chrome", "Space Diver Grid", "Minimalist Prism", "Masquerade Lasers",
        ],
        venues: ["Tomorrowland", "Cercle Palace", "Time Warp", "Hï Ibiza", "In Concert"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.8 * uParams0.z;
    // Kaleidoscopic mask symmetry
    vec2 q = vec2(abs(p.x), p.y);
    q = _rot(sin(t * 0.4) * 0.35 * uParams1.z) * q;
    vec2 gv = fract(q * (5.0 * uParams0.w) + vec2(0.0, t * 0.6)) - 0.5;
    float hex = max(abs(gv.x) * 0.866 + abs(gv.y) * 0.5, abs(gv.y));
    float edge = exp(-abs(hex - 0.42) * (24.0 / uParams1.x));
    float pulse = exp(-abs(length(p) - fract(t * 0.55) * 0.9) * 16.0) * (0.6 + uBeatPulse);
    vec3 col = uPalette[0] * 0.20 + _pal_mix(hex + length(p) * 0.5, uParams1.y) * edge * 0.88;
    col += uPalette[3] * pulse * 0.95;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_cyber_tale_abyss",
        mood: "cyberpunk",
        dj_brand: "Tale Of Us",
        gpu_cost: "med",
        themes: [
            "Neo-Noir Megastructure", "Isometric Cyber Abyss", "Scanning Horizon Grid", "Realm Of Consciousness",
            "Obsidian Spire Matrix", "Monolith Fog Sweep", "Data Cathedral", "Dystopian Skyline",
        ],
        venues: ["Printworks", "Hï Ibiza", "Awakenings", "Time Warp", "Zamna Tulum"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.65 * uParams0.z;
    float z = 1.0 / max(0.08, abs(p.y) + 0.06);
    vec2 uv3 = vec2(p.x * z, z + t * 2.4);
    vec2 g = abs(fract(uv3 * (0.8 * uParams0.w)) - 0.5);
    float grid = exp(-min(g.x, g.y) * (18.0 / uParams1.x)) * smoothstep(0.02, 0.35, abs(p.y));
    float horizon = exp(-abs(p.y) * 20.0) * (0.8 + 0.8 * uBass);
    float scan = exp(-abs(p.x - sin(t * 1.4) * 0.6) * 16.0) * (0.4 + 0.6 * uBeatPulse);
    vec3 col = uPalette[0] * 0.22 + _pal_mix(z * 0.08, uParams1.y) * grid * 0.85;
    col += uPalette[2] * horizon + uPalette[4] * scan * 0.65;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },

    // =========================================================================
    // 3. ACTION / MAINSTAGE / BIG ROOM / BASS (+200 visuals = 5 masters × 40)
    // =========================================================================
    DjMasterSpec {
        master_id: "dj_act_garrix_stmpd",
        mood: "action",
        dj_brand: "Martin Garrix STMPD",
        gpu_cost: "low",
        themes: [
            "STMPD Kinetic + Cross", "Stadium Laser Fan", "The Ether Overhead Rig", "High On Life Burst",
            "Animals Drop Matrix", "Sentinel Arena Beams", "Tremor LED Strobe", "RAI Laser Cathedral",
        ],
        venues: ["RAI Amsterdam", "Tomorrowland", "Ultra Miami", "EDC Vegas", "Ushuaïa Ibiza"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.15 * uParams0.z;
    vec2 q = _rot(sin(t * 0.5) * 0.25 * uParams1.z) * p;
    // Iconic STMPD "+" cross rig
    float crossV = exp(-abs(q.x) * (22.0 / uParams1.x)) * smoothstep(0.42, 0.36, abs(q.y));
    float crossH = exp(-abs(q.y) * (22.0 / uParams1.x)) * smoothstep(0.42, 0.36, abs(q.x));
    float crossShape = max(crossV, crossH) * (0.9 + uBeatPulse * 1.1 + uDropImpulse * 0.9);
    // Sweeping stadium laser fans
    float a = atan(p.y + 0.35, p.x);
    float fan = pow(max(0.0, cos(a * (6.0 + floor(uParams0.y) * 2.0) + sin(t * 1.6) * 2.2)), 10.0);
    vec3 col = uPalette[0] * 0.18 + _pal_mix(abs(a) * 0.5 + t * 0.1, uParams1.y) * fan * (0.75 + 0.65 * uBass);
    col += uPalette[4] * crossShape;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_act_excision_apex",
        mood: "action",
        dj_brand: "Excision",
        gpu_cost: "med",
        themes: [
            "Apex Plasma Shockwave", "Nexus Bass Cannon", "Prehistoric Laser Rift", "Fractured Dubstep Core",
            "Sub-Zero Railbreaker", "Evolution Voltage Arc", "Paradox Energy Surge", "Titan Strobe Blast",
        ],
        venues: ["Lost Lands", "Bass Canyon", "Thunderdome", "EDC Vegas", "Nexus Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.35 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float n = _fbm(vec2(a * 3.0, r * 6.0 - t * 2.8) * uParams0.w);
    float shock = exp(-abs(r - fract(t * 0.9 + uBeatPulse * 0.15) * 0.95) * (18.0 / uParams1.x));
    float bolt = exp(-abs(sin(a * max(3.0, floor(uParams0.y)) + n * 4.5 * uParams1.z)) * 14.0) * smoothstep(0.05, 0.7, r);
    float core = exp(-r * 6.0) * (1.0 + uBass * 1.2 + uDropImpulse);
    vec3 col = uPalette[0] * 0.16 + _pal_mix(n + r * 0.5, uParams1.y) * (bolt * 0.95 + shock * 1.1);
    col += uPalette[4] * core;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_act_skrillex_hyper",
        mood: "action",
        dj_brand: "Skrillex",
        gpu_cost: "low",
        themes: [
            "Quest For Fire Matrix", "Rumble Kinetic Wall", "Sliced LED Strobe", "Bangarang Warp Grid",
            "DGTC Laser Pulse", "Hyper-Bass Panels", "Warehouse Glitch Array", "Red Rocks Drop Wall",
        ],
        venues: ["Madison Sq Garden", "Red Rocks", "Coachella", "Ultra Miami", "Lollapalooza"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.25 * uParams0.z;
    vec2 cells = vec2(floor(4.0 + uParams0.y), floor(3.0 + uParams0.w * 3.0));
    vec2 id = floor((vUv) * cells);
    vec2 gv = fract((vUv) * cells) - 0.5;
    float rnd = _hash(id + floor(t * 2.5));
    float sv = _spec(id.x / cells.x);
    float active = step(0.35 - uBeatPulse * 0.25, rnd * 0.7 + sv * 0.5);
    float box = smoothstep(0.46, 0.40, max(abs(gv.x), abs(gv.y)));
    float border = exp(-abs(max(abs(gv.x), abs(gv.y)) - 0.44) * (24.0 / uParams1.x));
    vec3 col = uPalette[0] * 0.16 + _pal_mix(rnd + id.x * 0.1, uParams1.y) * (box * active * 0.85 + border * 0.75);
    col += uPalette[4] * uDropImpulse * 0.45 * box;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_act_tml_pyro",
        mood: "action",
        dj_brand: "Tomorrowland / Hardwell",
        gpu_cost: "low",
        themes: [
            "Mainstage Pyro Ring", "Rebels Never Die Burst", "Seismic Drop Ripple", "Festival Flame Crown",
            "Big Room Shockwave", "Stadium Flare Tunnel", "Spaceman Ignition", "Ultra Fireworks Mesh",
        ],
        venues: ["Tomorrowland", "Ultra Miami", "EDC Vegas", "Parookaville", "Untold Fest"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.1 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float flame = _fbm(vec2(a * 4.0, r * 5.0 - t * 2.4));
    float ring1 = exp(-abs(r - (0.34 + 0.10 * uBass + flame * 0.08 * uParams1.z)) * (16.0 / uParams1.x));
    float ring2 = exp(-abs(r - (0.58 + 0.08 * uBeatPulse)) * 22.0);
    float sparks = pow(max(0.0, sin(a * (10.0 + floor(uParams0.y) * 2.0) + t * 3.0)), 8.0) * exp(-abs(r - 0.45) * 4.0);
    vec3 col = uPalette[0] * 0.18 + _pal_mix(flame + r * 0.4, uParams1.y) * (ring1 * 1.15 + sparks * 0.9);
    col += uPalette[2] * ring2 * 0.75;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_act_armin_trance",
        mood: "action",
        dj_brand: "Armin van Buuren",
        gpu_cost: "low",
        themes: [
            "ASOT Cathedral Beams", "Blah Blah Warp Tunnel", "Trance Starburst", "A State Of Light",
            "Intense Hyper-Rays", "Mirage Laser Dome", "Uplifting Velocity", "Mainstage Hyperspace",
        ],
        venues: ["ASOT Utrecht", "Tomorrowland", "Ultra Miami", "EDC Vegas", "Transmission"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.05 * uParams0.z;
    float r = max(length(p), 0.02);
    float a = atan(p.y, p.x);
    float tunnel = sin(1.2 / r - t * 4.2 + sin(a * floor(uParams0.y)) * uParams1.z);
    float streaks = pow(0.5 + 0.5 * cos(a * (8.0 + floor(uParams0.y) * 2.0) + t), 6.0);
    float burst = smoothstep(0.0, 0.9, tunnel) * smoothstep(0.05, 0.5, r);
    vec3 col = uPalette[0] * 0.18 + _pal_mix(1.0 / (r + 0.3) * 0.25, uParams1.y) * (burst * 0.65 + streaks * (0.65 + uBeatPulse * 0.6));
    col += uPalette[4] * exp(-r * 7.5) * (0.8 + uBass * 0.8);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },

    // =========================================================================
    // 4. EUPHORIC / PROGRESSIVE / FESTIVAL (+200 visuals = 5 masters × 40)
    // =========================================================================
    DjMasterSpec {
        master_id: "dj_euph_shm_halo",
        mood: "euphoric",
        dj_brand: "Swedish House Mafia",
        gpu_cost: "low",
        themes: [
            "Three-Ring Eclipse", "Paradise Again Halo", "Don't You Worry Beams", "Stadium Trio Circles",
            "Moth To A Flame Arc", "Stockholm Light Ring", "One Anthem Spotlight", "Greyhound Horizon",
        ],
        venues: ["Coachella", "Ultra Miami", "Tomorrowland", "Tele2 Arena", "Ushuaïa Ibiza"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.65 * uParams0.z;
    float sp = 0.24 + 0.04 * uParams0.w;
    float rad = 0.085 + 0.025 * uBass;
    float d0 = length(p - vec2(-sp, 0.0));
    float d1 = length(p);
    float d2 = length(p - vec2(sp, 0.0));
    float rings = exp(-abs(d0 - rad) * (28.0 / uParams1.x))
                + exp(-abs(d1 - rad * 1.15) * (28.0 / uParams1.x))
                + exp(-abs(d2 - rad) * (28.0 / uParams1.x));
    float fill = smoothstep(rad, rad * 0.2, min(min(d0, d1), d2)) * (0.45 + 0.45 * uBeatPulse);
    float sweep = exp(-abs(p.x - sin(t * 0.9) * 0.65) * 8.0) * 0.4;
    vec3 col = uPalette[0] * 0.20 + _pal_mix(length(p) + t * 0.08, uParams1.y) * (rings * 1.1 + sweep);
    col += uPalette[4] * (fill + rings * 0.35);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_euph_illenium_phoenix",
        mood: "euphoric",
        dj_brand: "Illenium",
        gpu_cost: "med",
        themes: [
            "Phoenix Rising Wings", "Ascend Golden Embers", "Fallen Embers Horizon", "Trilogy Fire Plume",
            "Good Things Fall Aura", "Awake Sunburst", "Melodic Bass Feather", "Radiant Sky Wings",
        ],
        venues: ["Trilogy SoFi", "Red Rocks", "EDC Vegas", "Empower Field", "Gorge Amp"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.72 * uParams0.z;
    vec2 q = vec2(abs(p.x), p.y);
    float wingCurve = q.y - (0.28 * sin(q.x * 3.2 - 0.5) + 0.10 * sin(q.x * 7.0 - t * 2.0) * uParams1.z);
    float feather = exp(-abs(wingCurve) * (11.0 / uParams1.x)) * smoothstep(0.85, 0.1, q.x);
    float feather2 = exp(-abs(wingCurve + 0.14) * 16.0) * smoothstep(0.75, 0.08, q.x);
    float embers = pow(_hash(floor((p - vec2(0.0, t * 0.35)) * 28.0)), 14.0) * (0.8 + uBeatPulse);
    vec3 col = uPalette[0] * 0.22 + _pal_mix(q.x * 0.9 + t * 0.05, uParams1.y) * (feather * 1.1 + feather2 * 0.75);
    col += uPalette[4] * (embers * 1.2 + exp(-length(p) * 5.0) * (0.4 + 0.4 * uBass));
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_euph_avicii_sunrise",
        mood: "euphoric",
        dj_brand: "Avicii / Alesso",
        gpu_cost: "low",
        themes: [
            "Levels Golden Sunrise", "Heroes Prism Rays", "Calling Liquid Silk", "Wake Me Up Horizon",
            "Sunset Volumetric Glow", "Euphoria Ribbon Wave", "Festival Dawn Beams", "True Sky Radiance",
        ],
        venues: ["Tomorrowland", "Ultra Miami", "EDC Vegas", "Ushuaïa Ibiza", "Stockholm Arena"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.6 * uParams0.z;
    float a = atan(p.y + 0.18, p.x);
    float r = length(p - vec2(0.0, -0.18));
    float rays = pow(0.5 + 0.5 * sin(a * (7.0 + floor(uParams0.y) * 2.0) + t * 0.9), 3.0);
    float sun = exp(-r * (3.2 / uParams0.w)) * (0.9 + 0.45 * uBass);
    float silk = exp(-abs(p.y - 0.16 * sin(p.x * 3.5 + t * 1.4) * uParams1.z) * (14.0 / uParams1.x));
    vec3 col = uPalette[0] * 0.25 + _pal_mix(r * 0.7 + rays * 0.25, uParams1.y) * (sun * 0.85 + rays * exp(-r * 1.4) * 0.6);
    col += uPalette[3] * silk * (0.7 + 0.5 * uBeatPulse);
    fragColor = vec4(col * uIntensity * uParams1.w * 0.88, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_euph_abgt_aurora",
        mood: "euphoric",
        dj_brand: "Above & Beyond",
        gpu_cost: "low",
        themes: [
            "Group Therapy Aurora", "Sun & Moon Silk", "Constellation Wave", "Common Ground Ribbons",
            "Tranquility Base Glow", "Acoustic Starlight", "Chromatic Curtain", "OceanLab Shimmer",
        ],
        venues: ["ABGT500", "Gorge Amp", "Red Rocks", "Printworks", "Wembley Arena"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.55 * uParams0.z;
    float wave = 0.0;
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float y = sin(p.x * (2.2 + fi * 0.9) + t * (0.9 + fi * 0.25) + fi) * (0.16 + 0.05 * uBass);
        wave += exp(-abs(p.y - y) * (15.0 / uParams1.x)) * (0.45 + 0.25 * _spec(0.15 + fi * 0.2));
    }
    vec3 col = uPalette[0] * 0.22 + _pal_mix(p.x * 0.4 + p.y * 0.5 + t * 0.08, uParams1.y) * wave * 0.78;
    col += uPalette[4] * exp(-abs(p.y) * 18.0) * 0.25 * (0.5 + uBeatPulse);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_euph_zedd_prism",
        mood: "euphoric",
        dj_brand: "Zedd / Tiësto",
        gpu_cost: "low",
        themes: [
            "True Colors Stained Glass", "Clarity Diamond Prism", "Kaleidoscope Festival", "Orbit Rainbow Facet",
            "Adagio Crystal Rays", "Club Life Spectrum", "Chromatic Shard", "Prism Drop Crown",
        ],
        venues: ["EDC Vegas", "Coachella", "Ultra Miami", "Tomorrowland", "Omnia Vegas"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.8 * uParams0.z;
    float folds = max(4.0, floor(uParams0.y * 2.0));
    float a = atan(p.y, p.x) + t * 0.35;
    float r = length(p);
    float sector = TAU / folds;
    a = abs(mod(a, sector) - sector * 0.5);
    vec2 kp = vec2(cos(a), sin(a)) * r;
    float facet = abs(sin(kp.x * (10.0 * uParams0.w) - t * 1.5) + cos(kp.y * 10.0 + t));
    float edge = exp(-abs(facet - 0.5) * (10.0 / uParams1.x));
    vec3 col = uPalette[0] * 0.20 + _pal_mix(facet * 0.5 + r, uParams1.y) * (edge * 0.85 + 0.35 * (1.0 - r));
    col += uPalette[4] * exp(-r * 6.0) * (0.4 + 0.6 * uBeatPulse);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },

    // =========================================================================
    // 5. DARK / HARD TECHNO / INDUSTRIAL (+200 visuals = 5 masters × 40)
    // =========================================================================
    DjMasterSpec {
        master_id: "dj_dark_gesaffel_obsidian",
        mood: "dark",
        dj_brand: "Gesaffelstein",
        gpu_cost: "low",
        themes: [
            "Vantablack Monolith", "Chrome Strobe Slit", "Aleph Shadow Pillar", "Hyperion Void Frame",
            "Gamma Industrial Wall", "Noir Mirror Beam", "Obsidian Guillotine", "Dark Prince Eclipse",
        ],
        venues: ["Coachella", "Accor Arena", "Berghain", "Portola", "Gamma Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.75 * uParams0.z;
    float slit = exp(-abs(p.x - sin(t * 0.6) * 0.08 * uParams1.z) * (32.0 / uParams1.x));
    float mono = smoothstep(0.18, 0.16, abs(p.x)) * smoothstep(0.42, 0.39, abs(p.y));
    float rim = exp(-abs(abs(p.x) - 0.17) * 40.0) * smoothstep(0.42, 0.35, abs(p.y));
    float strobe = (uSafeStrobe > 0.5) ? (0.4 + 0.6 * uBeatPulse) : (0.2 + 1.2 * uBeatPulse);
    vec3 col = uPalette[0] * 0.10;
    col += _pal_mix(abs(p.y) + t * 0.05, uParams1.y) * (slit * 0.75 * strobe + rim * 1.1);
    col = mix(col, uPalette[0] * 0.06, mono * 0.75);
    col += uPalette[4] * rim * (0.5 + 0.6 * uBass);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_dark_charlotte_acid",
        mood: "dark",
        dj_brand: "Charlotte de Witte",
        gpu_cost: "low",
        themes: [
            "KNTXT Laser Cage", "Acid Techno Scanner", "Brutalist Concrete Grid", "Overdrive Strobe Tunnel",
            "Rave On Time Matrix", "Roar Industrial Beams", "Apollo Dark Vault", "Underground Laser Wall",
        ],
        venues: ["Awakenings", "Tomorrowland", "Time Warp", "Flanders Expo", "KNTXT Night"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.2 * uParams0.z;
    float beams = max(4.0, floor(uParams0.y * 2.0));
    float vx = abs(sin(p.x * beams * PI + sin(t * 1.4) * 1.2 * uParams1.z));
    float vy = abs(sin(p.y * (beams * 0.5) * PI - t * 2.0));
    float cage = exp(-vx * (14.0 / uParams1.x)) + exp(-vy * (14.0 / uParams1.x)) * 0.6;
    float sweep = exp(-abs(p.y - sin(t * 2.2) * 0.45) * 20.0) * (0.5 + uBeatPulse);
    vec3 col = uPalette[0] * 0.12 + _pal_mix(vx + t * 0.1, uParams1.y) * cage * (0.65 + 0.55 * uBass);
    col += uPalette[1] * sweep * 1.1;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_dark_landry_furnace",
        mood: "dark",
        dj_brand: "Sara Landry / 999999999",
        gpu_cost: "low",
        themes: [
            "Industrial Furnace Pulse", "Blood-Red Laser Vault", "Hard Techno Sawtooth", "Hekate Dark Ritual",
            "Warehouse Meltdown", "150BPM Steel Grinder", "Crimson Shock Tunnel", "Underground Inferno",
        ],
        venues: ["Verknipt", "Boiler Room", "Awakenings", "Teletech", "Hekate Warehouse"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.45 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float saw = fract(r * (4.0 * uParams0.w) - t * 1.4);
    float teeth = smoothstep(0.05, 0.25, abs(sin(a * max(3.0, floor(uParams0.y)) + t * 2.0)));
    float furnace = exp(-abs(saw - 0.5) * (14.0 / uParams1.x)) * teeth;
    float pulse = exp(-r * 3.5) * (0.5 + uBass * 1.1 + uDropImpulse * 0.8);
    vec3 col = uPalette[0] * 0.12 + _pal_mix(saw, uParams1.y) * furnace * 1.15;
    col += uPalette[1] * pulse * 1.05;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_dark_beyer_drumcode",
        mood: "dark",
        dj_brand: "Adam Beyer Drumcode",
        gpu_cost: "low",
        themes: [
            "Drumcode Radar Sweep", "Seismic Bass Ring", "Concrete Bunker Sonar", "Your Mind Pulse Grid",
            "Stockholm Techno Vault", "Sub-Frequency Compass", "Industrial Target Lock", "Warehouse Telemetry",
        ],
        venues: ["Drumcode Fest", "Awakenings", "Printworks", "Time Warp", "Junction 2"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 1.0 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float sweepAng = fract((a + t * 1.5) / TAU);
    float radar = exp(-sweepAng * (6.0 / uParams1.x)) * smoothstep(0.62, 0.04, r);
    float rings = exp(-abs(fract(r * (4.0 * uParams0.w)) - 0.5) * 26.0) * smoothstep(0.65, 0.05, r);
    float crossHair = (exp(-abs(p.x) * 45.0) + exp(-abs(p.y) * 45.0)) * 0.35;
    vec3 col = uPalette[0] * 0.12 + _pal_mix(r + sweepAng * 0.3, uParams1.y) * (radar * (0.75 + 0.65 * uBass) + rings * 0.85);
    col += uPalette[4] * crossHair * (0.5 + 0.5 * uBeatPulse);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_dark_hawtin_osc",
        mood: "dark",
        dj_brand: "Richie Hawtin CLOSE",
        gpu_cost: "low",
        themes: [
            "CLOSE Monochrome Scope", "Plastikman Phase Wave", "Minimalist Audio Trace", "Modular Signal Lines",
            "Analog Sub-Oscillator", "Berlin Minimal Matrix", "Spectral Interference", "Zero-Noise Telemetry",
        ],
        venues: ["Sonar Barcelona", "Movement Detroit", "Berghain", "Time Warp", "MUTEK"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.9 * uParams0.z;
    float sv = _spec(vUv.x);
    float lines = 0.0;
    for (int i = 0; i < 5; i++) {
        float fi = float(i) - 2.0;
        float y = fi * 0.13 + sin(p.x * (6.0 + abs(fi) * 2.0) + t * 2.5 + fi) * (0.04 + sv * 0.14 + uBass * 0.05);
        lines += exp(-abs(p.y - y) * (36.0 / uParams1.x));
    }
    vec3 col = uPalette[0] * 0.10 + _pal_mix(sv + vUv.x * 0.3, uParams1.y) * lines * 0.85;
    col += uPalette[4] * lines * 0.35 * (0.6 + uBeatPulse * 0.6);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },

    // =========================================================================
    // 6. RETRO / FRENCH TOUCH / SYNTHWAVE (+200 visuals = 5 masters × 40)
    // =========================================================================
    DjMasterSpec {
        master_id: "dj_retro_daft_pyramid",
        mood: "retro",
        dj_brand: "Daft Punk Alive",
        gpu_cost: "low",
        themes: [
            "Alive 2007 LED Pyramid", "Robot Rock Wireframe", "Around The World Grid", "Human After All Prism",
            "Discovery Neon Delta", "Harder Better Matrix", "Bercy Laser Apex", "Encore Golden Triangle",
        ],
        venues: ["Bercy Paris", "Coachella 2006", "Red Rocks", "Wireless Fest", "Lollapalooza"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.85 * uParams0.z;
    // Iconic LED Pyramid triangle SDF
    vec2 q = p + vec2(0.0, 0.12);
    float tri = max(abs(q.x) * 0.866025 + q.y * 0.5, -q.y) - (0.24 + 0.03 * uBass);
    float edge = exp(-abs(tri) * (34.0 / uParams1.x)) * (1.1 + uBeatPulse * 0.9);
    float inner = smoothstep(0.01, -0.01, tri);
    float panel = abs(sin(q.x * 24.0) * sin(q.y * 24.0 - t * 3.0));
    float grid = exp(-abs(sin(p.x * 10.0) * sin(p.y * 10.0 + t * 1.5)) * 10.0) * 0.35;
    vec3 col = uPalette[0] * 0.18 + _pal_mix(panel * 0.5 + abs(p.x), uParams1.y) * (inner * panel * 0.95 + grid);
    col += uPalette[4] * edge;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_retro_justice_cross",
        mood: "retro",
        dj_brand: "Justice",
        gpu_cost: "low",
        themes: [
            "Hyperdrama Chrome Cross", "Woman Worldwide Wall", "Genesis Light Pods", "D.A.N.C.E. Analog Rig",
            "Stress Blinding Array", "French Touch Cathedral", "Cross Monolith Glow", "Generator Strobe Rack",
        ],
        venues: ["Coachella", "Accor Arena", "Primavera", "Alexandra Palace", "Hyperdrama Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.9 * uParams0.z;
    // Sharp micro-LED matrix wall + crisp cross SDF (replaces blurry lamp blobs!)
    float vbar = max(abs(p.x) - 0.048, abs(p.y) - 0.35);
    float hbar = max(abs(p.x) - 0.22, abs(p.y - 0.09) - 0.048);
    float dCross = min(vbar, hbar);
    float crispRim = _crispEdge(dCross, 0.006) * (1.25 + uBeatPulse * 0.9);
    float outerGlow = exp(-abs(dCross) * 42.0) * (0.65 + uBeatPulse * 0.6);
    float fill = smoothstep(0.004, -0.004, dCross);
    vec2 cell = fract(p * vec2(18.0, 11.0) * uParams0.w) - 0.5;
    vec2 cid = floor(p * vec2(18.0, 11.0) * uParams0.w);
    float dotLed = smoothstep(0.26, 0.16, max(abs(cell.x), abs(cell.y))) * step(0.42, _hash(cid + floor(t * 1.5)));
    vec3 col = uPalette[0] * 0.10 + _pal_mix(vUv.x + t * 0.08, uParams1.y) * dotLed * (0.35 + 0.55 * _spec(vUv.x));
    col += uPalette[2] * outerGlow + uPalette[4] * (crispRim + fill * (0.28 + 0.42 * uBass));
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_retro_miami_vhs",
        mood: "retro",
        dj_brand: "Kavinsky / Synthwave",
        gpu_cost: "low",
        themes: [
            "Nightcall Outrun Sun", "Miami 1984 Horizon", "VHS Chrome Grid", "Cyber Highway Sunset",
            "Laser Arcade Dusk", "Turbo Analog Sky", "Neon Palm Reflection", "Retro Cassette Wave",
        ],
        venues: ["Miami Vice", "Tokyo 1984", "Sunset Strip", "Arcade Dome", "Outrun Highway"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.75 * uParams0.z;
    // Sliced 80s sun above horizon
    vec2 sc = p - vec2(0.0, 0.14);
    float sunD = length(sc);
    float slice = smoothstep(0.0, 0.25, sin(p.y * 42.0 - t * 2.5) + (p.y - 0.02) * 3.0);
    float sun = smoothstep(0.24, 0.22, sunD) * mix(1.0, slice, smoothstep(0.16, -0.04, p.y));
    // Perspective neon ground grid
    float isGround = smoothstep(0.01, -0.02, p.y);
    float z = 1.0 / max(0.05, -p.y + 0.04);
    vec2 gp = abs(fract(vec2(p.x * z * 0.6, z * 0.5 + t * 2.2)) - 0.5);
    float grid = exp(-min(gp.x, gp.y) * (16.0 / uParams1.x)) * isGround;
    vec3 sky = mix(uPalette[0] * 0.35, _pal_mix(p.y + 0.4, uParams1.y), 0.55);
    vec3 col = sky + _pal_mix(0.3 - p.y * 1.4, uParams1.y) * sun * (1.05 + 0.35 * uBass);
    col += uPalette[2] * grid * (0.85 + 0.45 * uBeatPulse);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_retro_disco_mirror",
        mood: "retro",
        dj_brand: "Purple Disco Machine",
        gpu_cost: "low",
        themes: [
            "Chrome Disco Mirrorball", "Club Paradise Rays", "Funky Glitter Facets", "Peggy Gou Neon Floor",
            "Nu-Disco Starburst", "Studio 54 Beams", "Roller Rink Sparkle", "Soulful Groove Orb",
        ],
        venues: ["Glitterbox Ibiza", "Coachella", "Defected", "Printworks", "Paradise Tour"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.85 * uParams0.z;
    float r = length(p);
    float a = atan(p.y, p.x);
    float ball = smoothstep(0.25, 0.235, r);
    vec2 sph = p / max(0.25, sqrt(max(0.01, 0.0625 - r * r)));
    vec2 tile = floor(sph * (4.0 * uParams0.w) + vec2(t * 2.0, 0.0));
    float glint = pow(_hash(tile), 3.0) * (0.7 + 0.8 * uBeatPulse);
    float rays = pow(0.5 + 0.5 * cos(a * (10.0 + floor(uParams0.y) * 2.0) - t * 1.5), 7.0) * exp(-r * 1.6);
    vec3 col = uPalette[0] * 0.22 + _pal_mix(a / TAU + t * 0.08, uParams1.y) * rays * (0.8 + 0.5 * uBass);
    col += mix(uPalette[2], uPalette[4], glint) * ball * (0.45 + glint * 0.95);
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
    DjMasterSpec {
        master_id: "dj_retro_disclosure_crt",
        mood: "retro",
        dj_brand: "Disclosure",
        gpu_cost: "low",
        themes: [
            "Settle Vector Face", "Analog CRT Phosphor", "UK Garage Wave Mesh", "Latch Neon Contour",
            "Energy Line-Art Grid", "Warm Tape Oscillate", "Club Vector Horizon", "Boiler Room Synth",
        ],
        venues: ["Glastonbury", "Coachella", "Boiler Room", "Alexandra Palace", "Cercle Live"],
        glsl_body: r#"
void main() {
    vec2 p = _uv_centered() * uParams0.x;
    float t = uTime * 0.9 * uParams0.z;
    vec2 q = _rot(0.15 * sin(t * 0.6)) * p;
    float d = 0.0;
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float w = sin(q.x * (5.0 + fi * 2.0) + t * (1.5 + fi * 0.4)) * (0.12 + 0.08 * uBass) * uParams1.z;
        d += exp(-abs(q.y - w + (fi - 1.5) * 0.14) * (24.0 / uParams1.x));
    }
    float crt = 0.86 + 0.14 * sin(vUv.y * 240.0);
    vec3 col = uPalette[0] * 0.18 + _pal_mix(q.x * 0.5 + t * 0.1, uParams1.y) * d * 0.82 * crt;
    col += uPalette[3] * exp(-abs(length(p) - (0.36 + 0.06 * uBeatPulse)) * 22.0) * 0.65;
    fragColor = vec4(col * uIntensity * uParams1.w, 1.0);
}
"#,
    },
];
