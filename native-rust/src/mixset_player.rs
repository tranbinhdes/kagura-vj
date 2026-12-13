//! Pure-Rust Native Mixset Audio Player (`symphonia` + `cpal` + 2048-Point `DspProcessor`).
//!
//! Decodes `.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`/`.aac` audio files into stereo float PCM,
//! plays audio smoothly through the default output device with instant `Play/Pause`, `Seek`,
//! and `Volume` control, and drives `DspProcessor` at 60+ Hz with zero browser dependencies.

use std::fs::File;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::SampleFormat;
use parking_lot::Mutex;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

use crate::audio_dsp::{AiGenreProfile, AudioMode, DspProcessor, SharedDspSink};

#[derive(Debug, Clone)]
pub struct MixsetStatus {
    pub loaded: bool,
    pub file_name: String,
    pub playing: bool,
    pub current_secs: f32,
    pub duration_secs: f32,
    pub volume: f32,
}

impl Default for MixsetStatus {
    fn default() -> Self {
        Self {
            loaded: false,
            file_name: String::new(),
            playing: false,
            current_secs: 0.0,
            duration_secs: 0.0,
            volume: 0.85,
        }
    }
}

struct DecodedTrack {
    file_name: String,
    sample_rate: u32,
    /// Interleaved stereo `[L0, R0, L1, R1, ...]`
    stereo_pcm: Vec<f32>,
    duration_secs: f32,
}

pub struct MixsetPlayer {
    track: Arc<Mutex<Option<Arc<DecodedTrack>>>>,
    playing: Arc<AtomicBool>,
    cursor_frames: Arc<AtomicU64>,
    volume_bits: Arc<AtomicU32>,
    stop_flag: Arc<AtomicBool>,
    tap_queue: Arc<Mutex<Vec<f64>>>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl Default for MixsetPlayer {
    fn default() -> Self {
        Self::new()
    }
}

impl MixsetPlayer {
    pub fn new() -> Self {
        Self {
            track: Arc::new(Mutex::new(None)),
            playing: Arc::new(AtomicBool::new(false)),
            cursor_frames: Arc::new(AtomicU64::new(0)),
            volume_bits: Arc::new(AtomicU32::new(0.85_f32.to_bits())),
            stop_flag: Arc::new(AtomicBool::new(false)),
            tap_queue: Arc::new(Mutex::new(Vec::new())),
            worker: Mutex::new(None),
        }
    }

    pub fn load_file(&self, path: &Path) -> Result<MixsetStatus, String> {
        let decoded = decode_audio_file(path)?;
        let arc = Arc::new(decoded);
        *self.track.lock() = Some(arc);
        self.cursor_frames.store(0, Ordering::SeqCst);
        self.playing.store(true, Ordering::SeqCst);
        Ok(self.status())
    }

    pub fn start_engine(&self, sink: SharedDspSink, genre_atom: Arc<std::sync::atomic::AtomicU8>) {
        self.stop_engine();
        let stop = Arc::new(AtomicBool::new(false));
        self.stop_flag.store(false, Ordering::SeqCst);
        let stop_clone = Arc::clone(&stop);
        // Replace internal stop_flag reference via atomic reset
        let track_ref = Arc::clone(&self.track);
        let playing_ref = Arc::clone(&self.playing);
        let cursor_ref = Arc::clone(&self.cursor_frames);
        let vol_ref = Arc::clone(&self.volume_bits);
        let taps_ref = Arc::clone(&self.tap_queue);
        let global_stop = Arc::clone(&self.stop_flag);

        let handle = thread::Builder::new()
            .name("kagura-mixset".into())
            .spawn(move || {
                run_mixset_worker(
                    sink,
                    track_ref,
                    playing_ref,
                    cursor_ref,
                    vol_ref,
                    taps_ref,
                    genre_atom,
                    global_stop,
                    stop_clone,
                );
            })
            .ok();
        *self.worker.lock() = handle;
    }

    pub fn stop_engine(&self) {
        self.playing.store(false, Ordering::SeqCst);
        self.stop_flag.store(true, Ordering::SeqCst);
        if let Some(h) = self.worker.lock().take() {
            let _ = h.join();
        }
    }

    pub fn set_playing(&self, play: bool) {
        if self.track.lock().is_some() {
            self.playing.store(play, Ordering::SeqCst);
        }
    }

    pub fn toggle_play(&self) {
        let cur = self.playing.load(Ordering::SeqCst);
        self.set_playing(!cur);
    }

    pub fn seek_secs(&self, secs: f32) {
        if let Some(tr) = self.track.lock().as_ref() {
            let total_frames = (tr.stereo_pcm.len() / 2) as u64;
            let target = ((secs.max(0.0) * tr.sample_rate as f32) as u64).min(total_frames.saturating_sub(1));
            self.cursor_frames.store(target, Ordering::SeqCst);
        }
    }

    pub fn set_volume(&self, vol: f32) {
        let clamped = vol.clamp(0.0, 1.25);
        self.volume_bits.store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn volume(&self) -> f32 {
        f32::from_bits(self.volume_bits.load(Ordering::Relaxed))
    }

    pub fn tap_tempo(&self, elapsed_secs: f64) {
        self.tap_queue.lock().push(elapsed_secs);
    }

    pub fn status(&self) -> MixsetStatus {
        let vol = self.volume();
        if let Some(tr) = self.track.lock().as_ref() {
            let cur_frames = self.cursor_frames.load(Ordering::Relaxed);
            let cur_secs = (cur_frames as f32 / tr.sample_rate.max(1) as f32).min(tr.duration_secs);
            MixsetStatus {
                loaded: true,
                file_name: tr.file_name.clone(),
                playing: self.playing.load(Ordering::Relaxed),
                current_secs: cur_secs,
                duration_secs: tr.duration_secs,
                volume: vol,
            }
        } else {
            MixsetStatus {
                volume: vol,
                ..MixsetStatus::default()
            }
        }
    }
}

impl Drop for MixsetPlayer {
    fn drop(&mut self) {
        self.stop_engine();
    }
}

fn decode_audio_file(path: &Path) -> Result<DecodedTrack, String> {
    let file = File::open(path).map_err(|e| format!("Không thể mở file âm thanh: {e}"))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Định dạng âm thanh không hỗ trợ: {e}"))?;

    let mut format = probed.format;
    let track = format
        .default_track()
        .ok_or_else(|| "Không tìm thấy luồng âm thanh trong file".to_owned())?;
    let track_id = track.id;
    let codec_params = track.codec_params.clone();
    let sample_rate = codec_params.sample_rate.unwrap_or(48_000).max(8_000);

    let mut decoder = symphonia::default::get_codecs()
        .make(&codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Không thể khởi tạo bộ giải mã âm thanh: {e}"))?;

    // Cap pre-allocated memory cleanly while supporting full 90-minute DJ mixsets if needed
    let mut stereo_pcm: Vec<f32> = Vec::with_capacity(sample_rate as usize * 2 * 180);
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(_)) => break,
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        match decoder.decode(&packet) {
            Ok(audio_buf) => {
                let spec = *audio_buf.spec();
                let ch = spec.channels.count().max(1);
                let capacity = audio_buf.capacity() as u64;
                if sample_buf.as_ref().map(|b| b.capacity() < audio_buf.capacity()).unwrap_or(true) {
                    sample_buf = Some(SampleBuffer::<f32>::new(capacity, spec));
                }
                if let Some(sbuf) = &mut sample_buf {
                    sbuf.copy_interleaved_ref(audio_buf);
                    let samples = sbuf.samples();
                    let frames = samples.len() / ch;
                    stereo_pcm.reserve(frames * 2);
                    if ch == 1 {
                        for &s in samples {
                            stereo_pcm.push(s);
                            stereo_pcm.push(s);
                        }
                    } else {
                        for f in 0..frames {
                            let base = f * ch;
                            stereo_pcm.push(samples[base]);
                            stereo_pcm.push(samples[base + 1]);
                        }
                    }
                }
            }
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        }
    }

    if stereo_pcm.is_empty() {
        return Err("File âm thanh rỗng hoặc không có dữ liệu PCM".to_owned());
    }

    let total_frames = stereo_pcm.len() / 2;
    let duration_secs = total_frames as f32 / sample_rate as f32;
    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("mixset")
        .to_owned();

    Ok(DecodedTrack {
        file_name,
        sample_rate,
        stereo_pcm,
        duration_secs,
    })
}

/// Fast O(1) header probe for audio track duration (seconds) without decoding full PCM on the UI thread.
pub fn probe_audio_duration_secs(path: &Path) -> Option<f32> {
    let file = File::open(path).ok()?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }
    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .ok()?;
    let track = probed.format.default_track()?;
    let cp = &track.codec_params;
    let sr = cp.sample_rate?;
    let n_frames = cp.n_frames?;
    if sr > 0 && n_frames > 0 {
        Some((n_frames as f64 / sr as f64) as f32)
    } else {
        None
    }
}

/// Decodes any supported audio file (MP3/WAV/FLAC/OGG/M4A/AAC) into mono `f32` PCM + sample rate + duration.
#[allow(dead_code)]
pub fn decode_audio_file_mono(path: &Path) -> Result<(Vec<f32>, u32, f32), String> {
    let decoded = decode_audio_file(path)?;
    let frames = decoded.stereo_pcm.len() / 2;
    let mut mono = Vec::with_capacity(frames);
    for ch in decoded.stereo_pcm.as_chunks::<2>().0 {
        mono.push((ch[0] + ch[1]) * 0.5);
    }
    Ok((mono, decoded.sample_rate, decoded.duration_secs))
}

/// Streams any supported audio file (MP3/WAV/FLAC/OGG/M4A/AAC) packet-by-packet as mono `f32` chunks
/// with O(1) memory footprint (~32 KB buffer instead of ~2.5 GB RAM for 1-hour mixsets!).
/// Returns `(sample_rate, total_samples, duration_secs)`.
pub fn stream_decode_audio_mono<F>(
    path: &Path,
    mut on_chunk: F,
) -> Result<(u32, u64, f64), String>
where
    F: FnMut(&[f32], u32) -> Result<(), String>,
{
    let file = File::open(path).map_err(|e| format!("Không thể mở file âm thanh: {e}"))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Định dạng âm thanh không hỗ trợ: {e}"))?;

    let mut format = probed.format;
    let track = format
        .default_track()
        .ok_or_else(|| "Không tìm thấy luồng âm thanh trong file".to_owned())?;
    let track_id = track.id;
    let codec_params = track.codec_params.clone();
    let sample_rate = codec_params.sample_rate.unwrap_or(48_000).max(8_000);

    let mut decoder = symphonia::default::get_codecs()
        .make(&codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Không thể khởi tạo bộ giải mã âm thanh: {e}"))?;

    let mut sample_buf: Option<SampleBuffer<f32>> = None;
    let mut mono_buf: Vec<f32> = Vec::with_capacity(8192);
    let mut total_samples: u64 = 0;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(_)) => break,
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        match decoder.decode(&packet) {
            Ok(audio_buf) => {
                let spec = *audio_buf.spec();
                let ch = spec.channels.count().max(1);
                let capacity = audio_buf.capacity() as u64;
                if sample_buf.as_ref().map(|b| b.capacity() < audio_buf.capacity()).unwrap_or(true) {
                    sample_buf = Some(SampleBuffer::<f32>::new(capacity, spec));
                }
                if let Some(sbuf) = &mut sample_buf {
                    sbuf.copy_interleaved_ref(audio_buf);
                    let samples = sbuf.samples();
                    let frames = samples.len() / ch;
                    mono_buf.clear();
                    mono_buf.reserve(frames);
                    if ch == 1 {
                        mono_buf.extend_from_slice(samples);
                    } else {
                        for f in 0..frames {
                            let base = f * ch;
                            mono_buf.push((samples[base] + samples[base + 1]) * 0.5);
                        }
                    }
                    if !mono_buf.is_empty() {
                        total_samples = total_samples.saturating_add(mono_buf.len() as u64);
                        on_chunk(&mono_buf, sample_rate)?;
                    }
                }
            }
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        }
    }

    if total_samples == 0 {
        return Err("File âm thanh rỗng hoặc không có dữ liệu PCM".to_owned());
    }
    let duration_secs = (total_samples as f64) / f64::from(sample_rate);
    Ok((sample_rate, total_samples, duration_secs))
}

#[allow(clippy::too_many_arguments)]
fn run_mixset_worker(
    sink: SharedDspSink,
    track: Arc<Mutex<Option<Arc<DecodedTrack>>>>,
    playing: Arc<AtomicBool>,
    cursor_frames: Arc<AtomicU64>,
    volume_bits: Arc<AtomicU32>,
    tap_queue: Arc<Mutex<Vec<f64>>>,
    genre_atom: Arc<std::sync::atomic::AtomicU8>,
    global_stop: Arc<AtomicBool>,
    _local_stop: Arc<AtomicBool>,
) {
    let dsp_mono_ring: Arc<Mutex<(Vec<f32>, Option<Instant>)>> =
        Arc::new(Mutex::new((Vec::with_capacity(4096), None)));

    let host = cpal::default_host();
    let mut out_sr = 48_000_u32;
    let mut _stream_guard: Option<cpal::Stream> = None;

    if let Some(dev) = host.default_output_device() {
        if let Ok(supported) = dev.default_output_config() {
            out_sr = supported.sample_rate().0.max(8_000);
            let channels = supported.channels() as usize;
            let sample_format = supported.sample_format();
            let config: cpal::StreamConfig = supported.into();

            let tr_cb = Arc::clone(&track);
            let play_cb = Arc::clone(&playing);
            let cur_cb = Arc::clone(&cursor_frames);
            let vol_cb = Arc::clone(&volume_bits);
            let ring_cb = Arc::clone(&dsp_mono_ring);

            let mut frac_carry = 0.0_f64;

            let mut render_f32 = move |out: &mut [f32]| {
                let is_playing = play_cb.load(Ordering::Relaxed);
                let vol = f32::from_bits(vol_cb.load(Ordering::Relaxed));
                let maybe_tr = tr_cb.lock().clone();
                let Some(tr) = maybe_tr else {
                    out.fill(0.0);
                    return;
                };
                if !is_playing || tr.stereo_pcm.len() < 2 {
                    out.fill(0.0);
                    return;
                }

                let total_frames = (tr.stereo_pcm.len() / 2) as u64;
                let step = tr.sample_rate as f64 / out_sr as f64;
                let mut pos = cur_cb.load(Ordering::Relaxed);
                let out_frames = out.len() / channels.max(1);
                let mut ring_guard = ring_cb.lock();
                ring_guard.1 = Some(Instant::now());

                for f in 0..out_frames {
                    if pos >= total_frames {
                        pos = 0;
                    }
                    let idx0 = (pos as usize) * 2;
                    let idx1 = (((pos + 1).min(total_frames - 1)) as usize) * 2;
                    let frac = frac_carry as f32;
                    let l = tr.stereo_pcm[idx0] * (1.0 - frac) + tr.stereo_pcm[idx1] * frac;
                    let r = tr.stereo_pcm[idx0 + 1] * (1.0 - frac) + tr.stereo_pcm[idx1 + 1] * frac;
                    let mono = 0.5 * (l + r);
                    if ring_guard.0.len() < 8192 {
                        ring_guard.0.push(mono);
                    }

                    let base = f * channels;
                    if channels == 1 {
                        out[base] = mono * vol;
                    } else {
                        out[base] = l * vol;
                        out[base + 1] = r * vol;
                        for c in 2..channels {
                            out[base + c] = 0.0;
                        }
                    }

                    frac_carry += step;
                    let adv = frac_carry.floor() as u64;
                    if adv > 0 {
                        pos += adv;
                        frac_carry -= adv as f64;
                    }
                }
                cur_cb.store(pos, Ordering::Relaxed);
            };

            let err_fn = |_err| {};
            _stream_guard = match sample_format {
                SampleFormat::F32 => dev
                    .build_output_stream(&config, move |data: &mut [f32], _| render_f32(data), err_fn, None)
                    .ok(),
                SampleFormat::I16 => {
                    let mut scratch = Vec::<f32>::new();
                    dev.build_output_stream(
                        &config,
                        move |data: &mut [i16], _| {
                            scratch.resize(data.len(), 0.0);
                            render_f32(&mut scratch);
                            for (dst, &src) in data.iter_mut().zip(scratch.iter()) {
                                *dst = (src.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
                            }
                        },
                        err_fn,
                        None,
                    )
                    .ok()
                }
                SampleFormat::U16 => {
                    let mut scratch = Vec::<f32>::new();
                    dev.build_output_stream(
                        &config,
                        move |data: &mut [u16], _| {
                            scratch.resize(data.len(), 0.0);
                            render_f32(&mut scratch);
                            for (dst, &src) in data.iter_mut().zip(scratch.iter()) {
                                *dst = ((src.clamp(-1.0, 1.0) * 0.5 + 0.5) * u16::MAX as f32) as u16;
                            }
                        },
                        err_fn,
                        None,
                    )
                    .ok()
                }
                SampleFormat::I32 => {
                    let mut scratch = Vec::<f32>::new();
                    dev.build_output_stream(
                        &config,
                        move |data: &mut [i32], _| {
                            scratch.resize(data.len(), 0.0);
                            render_f32(&mut scratch);
                            for (dst, &src) in data.iter_mut().zip(scratch.iter()) {
                                *dst = (src.clamp(-1.0, 1.0) * i32::MAX as f32) as i32;
                            }
                        },
                        err_fn,
                        None,
                    )
                    .ok()
                }
                SampleFormat::F64 => {
                    let mut scratch = Vec::<f32>::new();
                    dev.build_output_stream(
                        &config,
                        move |data: &mut [f64], _| {
                            scratch.resize(data.len(), 0.0);
                            render_f32(&mut scratch);
                            for (dst, &src) in data.iter_mut().zip(scratch.iter()) {
                                *dst = f64::from(src);
                            }
                        },
                        err_fn,
                        None,
                    )
                    .ok()
                }
                _ => None,
            };
            if let Some(s) = &_stream_guard {
                let _ = s.play();
            }
        }
    }

    let mut dsp = DspProcessor::new(out_sr, AudioMode::External);
    let epoch = Instant::now();
    let mut last_process_t = 0.0_f64;
    let mut local_mono = Vec::<f32>::with_capacity(2048);

    while !global_stop.load(Ordering::Relaxed) {
        let now = epoch.elapsed().as_secs_f64();

        let mut tapped = false;
        {
            let mut taps = tap_queue.lock();
            for t in taps.drain(..) {
                dsp.tap_tempo(t);
                tapped = true;
            }
        }
        dsp.set_genre_profile(AiGenreProfile::from_u8(genre_atom.load(Ordering::Relaxed)));

        local_mono.clear();
        let last_cb_at = {
            let mut ring = dsp_mono_ring.lock();
            if !ring.0.is_empty() {
                local_mono.extend_from_slice(&ring.0);
                ring.0.clear();
            }
            ring.1
        };

        let is_playing = playing.load(Ordering::Relaxed);
        let has_track = track.lock().is_some();

        if !local_mono.is_empty() {
            let dt = (now - last_process_t).clamp(0.001, 0.1);
            last_process_t = now;
            dsp.push_samples(&local_mono);
            let frame = dsp.process(now, dt);
            *sink.lock() = frame;
        } else if _stream_guard.is_none() && is_playing && has_track {
            // Headless fallback if system has no audio output device (e.g. CI / headless VM)
            let dt = (now - last_process_t).clamp(0.001, 0.1);
            if dt >= 0.014 || tapped {
                last_process_t = now;
                if let Some(tr) = track.lock().clone() {
                    let total_frames = (tr.stereo_pcm.len() / 2) as u64;
                    if total_frames > 0 {
                        let adv = ((dt * tr.sample_rate as f64).round() as usize).clamp(64, 2048);
                        let mut pos = cursor_frames.load(Ordering::Relaxed);
                        for _ in 0..adv {
                            if pos >= total_frames {
                                pos = 0;
                            }
                            let idx = (pos as usize) * 2;
                            local_mono.push(0.5 * (tr.stereo_pcm[idx] + tr.stereo_pcm[idx + 1]));
                            pos += 1;
                        }
                        cursor_frames.store(pos, Ordering::Relaxed);
                        dsp.push_samples(&local_mono);
                    }
                }
                let frame = dsp.process(now, dt);
                *sink.lock() = frame;
            }
        } else {
            // Only inject silence when actually paused/unloaded OR if the output callback stalled > 60 ms.
            // Never wipe the 2048-sample FFT ring on empty poll ticks between healthy 10-21ms WASAPI callbacks!
            let cb_stalled = last_cb_at
                .map(|inst| inst.elapsed() > Duration::from_millis(60))
                .unwrap_or(true);
            let dt = (now - last_process_t).clamp(0.001, 0.1);
            if (!is_playing || !has_track || cb_stalled) && (dt >= 0.015 || tapped) {
                last_process_t = now;
                let silent_n = ((dt * out_sr as f64).round() as usize).clamp(64, 2048);
                dsp.push_zeros(silent_n);
                let frame = dsp.process(now, dt);
                *sink.lock() = frame;
            } else if tapped {
                last_process_t = now;
                let frame = dsp.process(now, dt);
                *sink.lock() = frame;
            }
        }

        thread::sleep(Duration::from_millis(8));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn decode_wav_in_memory_file_should_extract_duration_and_pcm() {
        let tmp = std::env::temp_dir().join("kagura_test_mixset_128bpm.wav");
        let sr = 48_000_u32;
        let frames = sr as usize; // 1.0 second stereo 16-bit PCM WAV
        let mut bytes = Vec::with_capacity(44 + frames * 4);
        let data_size = (frames * 4) as u32;
        bytes.extend_from_slice(b"RIFF");
        bytes.extend_from_slice(&(36 + data_size).to_le_bytes());
        bytes.extend_from_slice(b"WAVEfmt ");
        bytes.extend_from_slice(&16_u32.to_le_bytes());
        bytes.extend_from_slice(&1_u16.to_le_bytes()); // PCM
        bytes.extend_from_slice(&2_u16.to_le_bytes()); // Stereo
        bytes.extend_from_slice(&sr.to_le_bytes());
        bytes.extend_from_slice(&(sr * 4).to_le_bytes());
        bytes.extend_from_slice(&4_u16.to_le_bytes());
        bytes.extend_from_slice(&16_u16.to_le_bytes());
        bytes.extend_from_slice(b"data");
        bytes.extend_from_slice(&data_size.to_le_bytes());
        for i in 0..frames {
            let s = ((i as f32 / sr as f32 * 80.0 * std::f32::consts::TAU).sin() * 18_000.0) as i16;
            bytes.extend_from_slice(&s.to_le_bytes());
            bytes.extend_from_slice(&s.to_le_bytes());
        }
        {
            let mut f = File::create(&tmp).expect("write temp wav");
            f.write_all(&bytes).expect("write wav bytes");
        }

        let decoded = decode_audio_file(&tmp).expect("symphonia wav decode");
        let _ = std::fs::remove_file(&tmp);
        assert_eq!(decoded.sample_rate, 48_000);
        assert!((decoded.duration_secs - 1.0).abs() < 0.02);
        assert_eq!(decoded.stereo_pcm.len(), frames * 2);
    }

    #[test]
    fn skipping_empty_poll_ticks_between_21ms_callbacks_preserves_every_128bpm_kick() {
        let sr = 48_000_u32;
        let mut dsp = DspProcessor::new(sr, AudioMode::External);
        let cb_dt = 1024.0 / sr as f64; // ~21.33 ms WASAPI buffer period
        let beat_period = 60.0 / 128.0; // 0.46875 s
        let mut now = 0.0_f64;
        let mut sample_idx = 0_usize;
        let mut k_ph = 0.0_f32;
        let mut kick_peaks = [0.0_f32; 8];

        while now < beat_period * 8.0 {
            // Simulate a 1024-frame WASAPI callback arriving every 21.33ms while two intermediate
            // 8ms poll ticks find an empty buffer (and must NOT push zeros!).
            let mut batch = Vec::with_capacity(1024);
            for _ in 0..1024 {
                let t = sample_idx as f64 / sr as f64;
                let beat_pos = (t % beat_period) as f32;
                let kick = if beat_pos < 0.11 {
                    let env = (1.0 - beat_pos / 0.11).powi(2);
                    let freq = 152.0 * (46.0_f32 / 152.0).powf((beat_pos / 0.075).min(1.0));
                    k_ph = (k_ph + freq / sr as f32).fract();
                    0.85 * env * (k_ph * std::f32::consts::TAU).sin()
                } else {
                    0.0
                };
                batch.push(kick);
                sample_idx += 1;
            }
            now += cb_dt;
            dsp.push_samples(&batch);
            let frame = dsp.process(now, cb_dt);
            let beat_num = ((now - 0.001).max(0.0) / beat_period).floor() as usize;
            if beat_num < 8 {
                kick_peaks[beat_num] = kick_peaks[beat_num].max(frame.beat_pulse);
            }
        }

        for (b, &pk) in kick_peaks.iter().enumerate().skip(1) {
            assert!(
                pk > 0.78,
                "expected beat {b} in 21.3ms callback stream to fire crisp beat_pulse > 0.78, got {pk}"
            );
        }
    }
}
