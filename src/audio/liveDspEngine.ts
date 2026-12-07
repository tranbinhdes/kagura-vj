// Live DSP Engine: audio source -> AnalyserNode (FFT 2048) -> DspFrame @ ~60Hz.
// Modes: loopback (getDisplayMedia), external (getUserMedia), demo (procedural beat).
import type { AiGenreProfile, AudioSourceMode, DspFrame, EmotionalArc, MoodId, SongSection } from '../shared/types';

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export async function getAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  let devices = await navigator.mediaDevices.enumerateDevices();
  // Labels are empty until permission is granted: briefly open a stream to unlock them.
  if (devices.some((d) => d.kind === 'audioinput') && devices.every((d) => d.kind !== 'audioinput' || !d.label)) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      devices = await navigator.mediaDevices.enumerateDevices();
    } catch {
      /* permission denied: return unlabeled list */
    }
  }
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Audio input ${i + 1}` }));
}

const FFT_SIZE = 2048;
const SPEC64_BANDS = 64;
const OSS_SR = 200; // 5ms onset envelope resolution
const OSS_DT = 1 / OSS_SR;
const OSS_LEN = 1600; // 8.0s ring buffer @ 200Hz
const MOOD_IDS: MoodId[] = ['zen', 'cyberpunk', 'action', 'euphoric', 'dark', 'retro'];
const CENTROID_WEIGHTS = [0.04, 0.14, 0.28, 0.44, 0.64, 0.82, 0.97] as const;
const BAND_RANGES: Array<[number, number]> = [
  [20, 60], // sub
  [60, 125], // kick
  [125, 215], // bass (strictly <215 Hz so vocals & snare body never leak into bass)
  [215, 1000], // lowMid
  [1000, 4000], // mid
  [4000, 8000], // presence
  [8000, 16000] // air
];

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const ema = (prev: number, x: number, dt: number, tau: number): number => prev + (x - prev) * (1 - Math.exp(-dt / tau));
const sampleEnvAlpha = (tauMs: number, sr: number): number => 1 - Math.exp(-1 / Math.max(1, sr * tauMs * 0.001));

export class LiveDspEngine {
  private readonly onFrame: (f: DspFrame) => void;
  private mode: AudioSourceMode | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private rafId = 0;
  private running = false;
  private sampleRate = 48000;
  private fft = new Float32Array(FFT_SIZE / 2);
  private pcm = new Float32Array(FFT_SIZE);

  // band processing
  private bandBins: Array<[number, number]> = [];
  private peak = new Float32Array(7).fill(0.42);
  private trough = new Float32Array(7).fill(0.06);
  private norm = new Float32Array(7);
  private out = new Float32Array(7);
  private lastT = 0;

  // 64-band After Effects logarithmic spectrum (20 Hz -> 16 kHz, +3 dB/oct pink tilt)
  private specFreqs = new Float32Array(SPEC64_BANDS);
  private specTilts = new Float32Array(SPEC64_BANDS);
  private specBinRanges: Array<[number, number, number]> = []; // [bLo, bHi, fracBin]
  private spectrum64 = new Float32Array(SPEC64_BANDS);
  private peakHold64 = new Float32Array(SPEC64_BANDS);
  private peakHoldTimer64 = new Float32Array(SPEC64_BANDS);
  private spectrumOut64: number[] = new Array(SPEC64_BANDS).fill(0);
  private peakHoldOut64: number[] = new Array(SPEC64_BANDS).fill(0);

  // zero-lag Kick-only Cytomic TPT SVF transient shaper (140 Hz LP guard + 78 Hz Q=1.20 BP)
  private lp140Alpha = 0;
  private lp140State = 0;
  private svfLoA1 = 0;
  private svfLoA2 = 0;
  private svfLoA3 = 0;
  private svfLoIc1 = 0;
  private svfLoIc2 = 0;
  private kickFastAtk = 0;
  private kickFastRel = 0;
  private kickSlowAtk = 0;
  private kickSlowRel = 0;
  private kickFastEnv = 0;
  private kickSlowEnv = 0;
  private transPeakLo = 0.08;
  private kickPunchEnv = 0;

  // auxiliary high-band (2.8 kHz) Cytomic TPT SVF transient extractor for MIR Mood 2.0 parity
  private svfHpHiA1 = 0;
  private svfHpHiA2 = 0;
  private svfHpHiA3 = 0;
  private svfHpHiK = 0;
  private svfHpHiIc1 = 0;
  private svfHpHiIc2 = 0;
  private svfBpHiA1 = 0;
  private svfBpHiA2 = 0;
  private svfBpHiA3 = 0;
  private svfBpHiIc1 = 0;
  private svfBpHiIc2 = 0;
  private hiFastAtk = 0;
  private hiFastRel = 0;
  private hiSlowAtk = 0;
  private hiSlowRel = 0;
  private hiFastEnv = 0;
  private hiSlowEnv = 0;
  private transPeakHi = 0.06;

  // onset / comb-filter tempo & beat-grid phase tracker
  private ossPrev = 0;
  private ossValley = 0;
  private ossEma = 0;
  private subOssPrev = 0;
  private subSumSq = 0;
  private subLoSumSq = 0;
  private subCount = 0;
  private subMaxLo = 0;
  private ossPulse = 0;
  private ossRing = new Float32Array(OSS_LEN);
  private ossLinear = new Float32Array(OSS_LEN);
  private ossCentered = new Float32Array(OSS_LEN);
  private acf = new Float32Array(650);
  private ossCount = 0;
  private ossNextSampleTime = 0;
  private ossLastSampleTime = 0;
  private lastOnset = -10;
  private lastOnsetStrength = 0;
  private bpm = 124;
  private bpmLocked = false;
  private lastBpmEst = 0;
  private pendingBpm = 0;
  private pendingCount = 0;
  private manualUntil = 0;
  private taps: number[] = [];
  private beatTime = 0;
  private beatCount = 0;
  private beatPulse = 0;
  private skTarget = 0;
  private skHoldRem = 0;
  private phaseLocked = false;
  private phaseErrCount = 0;
  private onsetDensity = 0;

  // structure
  private energy = 0;
  private hiFast = 0;
  private hiBase = 0;
  private loFast = 0;
  private loBase = 0;
  private loHist: Array<[number, number]> = [];
  private buildup = 0;
  private buildupPeak = 0;
  private dropImpulse = 0;
  private lastDrop = -100;
  private sinceDrop = 100;

  // mood, real-time song section & embedded AI (decimated 60Hz -> 10Hz)
  private profile: AiGenreProfile = 'melodic';
  private spectralCentroid = 0.5;
  private centroidSmooth = 0.5;
  private emotionalArc: EmotionalArc = 'intro_calm';
  private kickRate = 0;
  private energyShort = 0;
  private energyLong = 0;
  private peakSongEnergy = 0.38;
  private hasHadGroove = false;
  private hasHadClimax = false;
  private songSection: SongSection = 'intro';
  private sectionCand: SongSection | null = null;
  private sectionCandSince = 0;
  private lastAiEval = -10;
  private feat = {
    energy: 0,
    subRel: 0,
    kickRel: 0,
    bassRel: 0,
    lowMidRel: 0,
    midRel: 0,
    presRel: 0,
    airRel: 0,
    dens: 0,
    centroid: 0.42,
    punch: 0,
    hiTrans: 0
  };
  private probs = new Float32Array(6).fill(1 / 6);
  private mood: MoodId = 'zen';
  private challenger: MoodId | null = null;
  private challengerSince = 0;
  private confidence = 0;
  private wasActive = false;
  private pendingActiveTransition = false;
  private activeSince = 0;
  private silenceSecs = 0;

  // demo
  private demoGain: GainNode | null = null;
  private demoAudible = false;
  private demoTimer = 0;
  private demoNextTime = 0;
  private demoStep = 0;
  private noiseBuf: AudioBuffer | null = null;

  // mixset (local media file)
  private mixUrl: string | null = null;
  private mixName = '';
  private mixDuration = 0;
  private mixPos = 0;
  private mixVolume = 0.8;
  private mixEl: HTMLVideoElement | null = null;
  private mixGain: GainNode | null = null;
  private mixSrc: MediaElementAudioSourceNode | null = null;

  constructor(onFrame: (f: DspFrame) => void) {
    this.onFrame = onFrame;
  }

  async start(mode: AudioSourceMode, deviceId?: string): Promise<void> {
    this.stop();
    if (mode === 'mixset' && !this.mixUrl) throw new Error('No mixset file loaded');
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.mode = mode;
    try {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.06;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -2;
      this.analyser = analyser;

      if (mode === 'loopback') {
        // Screen / system audio (Windows WASAPI loopback). Raw signal: no echo-cancel / NS / AGC.
        let s: MediaStream;
        try {
          s = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as MediaTrackConstraints
          });
        } catch (err) {
          if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) throw err;
          s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        }
        s.getVideoTracks().forEach((t) => {
          t.stop();
          s.removeTrack(t);
        });
        if (s.getAudioTracks().length === 0) {
          s.getTracks().forEach((t) => t.stop());
          throw new Error('Không nhận được âm thanh màn hình. Hãy chọn "Chia sẻ âm thanh hệ thống" · No screen audio received: choose "Share system audio"');
        }
        this.attachStream(s, ctx, analyser);
      } else if (mode === 'external') {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 2
          }
        });
        this.attachStream(s, ctx, analyser);
      } else if (mode === 'mixset') {
        this.startMixset(ctx, analyser);
      } else {
        this.startDemo(ctx, analyser);
      }
      if (ctx.state === 'suspended') await ctx.resume();
      if (mode === 'mixset' && this.mixEl) await this.mixEl.play().catch(() => undefined);
    } catch (e) {
      this.stop();
      throw e;
    }

    const sr = ctx.sampleRate;
    this.sampleRate = sr;
    this.initFilterCoeffs(sr);
    this.bandBins = BAND_RANGES.map(([lo, hi]) => {
      const a = Math.max(1, Math.floor((lo * FFT_SIZE) / sr));
      const b = Math.max(a, Math.min(FFT_SIZE / 2 - 1, Math.ceil((hi * FFT_SIZE) / sr)));
      return [a, b];
    });
    this.specBinRanges = [];
    for (let i = 0; i < SPEC64_BANDS; i++) {
      const fc = 20 * Math.pow(800, i / 63);
      const lo = i === 0 ? 20 : 20 * Math.pow(800, (i - 0.5) / 63);
      const hi = i === SPEC64_BANDS - 1 ? 16000 : 20 * Math.pow(800, (i + 0.5) / 63);
      this.specFreqs[i] = fc;
      this.specTilts[i] = Math.pow(fc / 60, 0.42);
      const bLo = Math.max(1, Math.ceil((lo * FFT_SIZE) / sr));
      const bHi = Math.min(FFT_SIZE / 2 - 1, Math.floor((hi * FFT_SIZE) / sr));
      const fracBin = Math.max(1, Math.min(FFT_SIZE / 2 - 1.001, (fc * FFT_SIZE) / sr));
      this.specBinRanges.push([bLo, bHi, fracBin]);
    }
    this.resetState();
    this.running = true;
    this.lastT = performance.now() / 1000;
    this.beatTime = this.lastT;
    this.ossNextSampleTime = this.lastT;
    this.ossLastSampleTime = this.lastT;
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    if (this.demoTimer) clearInterval(this.demoTimer);
    this.demoTimer = 0;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.mixEl) {
      this.mixPos = this.mixEl.currentTime;
      this.mixEl.pause();
      this.mixEl.removeAttribute('src');
      this.mixEl.load();
      this.mixEl = null;
    }
    try {
      this.mixSrc?.disconnect();
      this.mixGain?.disconnect();
    } catch {
      /* ignore */
    }
    this.mixSrc = null;
    this.mixGain = null;
    try {
      this.sourceNode?.disconnect();
    } catch {
      /* ignore */
    }
    this.sourceNode = null;
    this.demoGain = null;
    this.analyser = null;
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close().catch(() => undefined);
    this.ctx = null;
    this.mode = null;
  }

  tapTempo(): void {
    const now = performance.now() / 1000;
    if (this.taps.length && now - this.taps[this.taps.length - 1] > 2) this.taps = [];
    this.taps.push(now);
    if (this.taps.length > 8) this.taps.shift();
    this.beatTime = now;
    this.beatPulse = 1;
    this.skTarget = 1;
    this.skHoldRem = 0.018;
    this.phaseLocked = true;
    this.phaseErrCount = 0;
    if (this.taps.length >= 2) {
      const iv = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
      let b = 60 / iv;
      while (b < 75) b *= 2;
      while (b > 175) b /= 2;
      this.bpm = b;
      this.bpmLocked = true;
      // manual override locks tracker for 8 bars
      this.manualUntil = now + (8 * 4 * 60) / b;
    }
  }

  setDemoAudible(b: boolean): void {
    this.demoAudible = b;
    if (this.demoGain && this.ctx) this.demoGain.gain.setTargetAtTime(b ? 0.8 : 0, this.ctx.currentTime, 0.02);
  }

  setGenreProfile(profile: AiGenreProfile): void {
    this.profile = profile;
  }

  getGenreProfile(): AiGenreProfile {
    return this.profile;
  }

  // ------------------------------------------------------------------ mixset

  /** Load a local audio/video file (.mp4/.mp3/.wav/.flac/.ogg). Call start('mixset') afterwards. */
  async loadMixsetFile(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    try {
      await new Promise<void>((resolve, reject) => {
        probe.onloadedmetadata = () => resolve();
        probe.onerror = () => reject(new Error(`Cannot decode file: ${file.name}`));
        probe.src = url;
      });
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
    const dur = Number.isFinite(probe.duration) ? probe.duration : 0;
    probe.removeAttribute('src');
    probe.load();
    if (this.mixUrl) URL.revokeObjectURL(this.mixUrl);
    this.mixUrl = url;
    this.mixName = file.name;
    this.mixDuration = dur;
    this.mixPos = 0;
  }

  toggleMixsetPlay(): void {
    const el = this.mixEl;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }

  seekMixset(seconds: number): void {
    const max = this.mixDuration || this.mixEl?.duration || 0;
    const t = Math.max(0, max > 0 ? Math.min(seconds, max) : seconds);
    this.mixPos = t;
    if (this.mixEl) this.mixEl.currentTime = t;
    // Clear stale onset/drop history so post-seek section locks cleanly without false drops
    this.ossRing.fill(0);
    this.ossCount = 0;
    this.subSumSq = 0;
    this.subLoSumSq = 0;
    this.subCount = 0;
    this.subMaxLo = 0;
    this.phaseLocked = false;
    this.phaseErrCount = 0;
    this.loHist = [];
    this.buildup = 0;
    this.buildupPeak = 0;
    this.dropImpulse = 0;
    this.lastDrop = -100;
    this.sinceDrop = 100;
    this.kickRate = 0;
    this.sectionCand = null;
    this.sectionCandSince = 0;
    if (t < 4) {
      this.hasHadGroove = false;
      this.hasHadClimax = false;
      this.songSection = 'intro';
    } else {
      this.hasHadGroove = true;
      this.songSection = 'verse';
    }
  }

  setMixsetVolume(v: number): void {
    this.mixVolume = clamp01(v);
    if (this.mixGain && this.ctx) this.mixGain.gain.setTargetAtTime(this.mixVolume, this.ctx.currentTime, 0.02);
  }

  getMixsetStatus(): { loaded: boolean; name: string; playing: boolean; currentTime: number; duration: number } {
    const el = this.mixEl;
    return {
      loaded: !!this.mixUrl,
      name: this.mixName,
      playing: !!el && !el.paused && !el.ended,
      currentTime: el ? el.currentTime : this.mixPos,
      duration: this.mixDuration || (el && Number.isFinite(el.duration) ? el.duration : 0)
    };
  }

  private startMixset(ctx: AudioContext, analyser: AnalyserNode): void {
    const el = document.createElement('video');
    el.src = this.mixUrl as string;
    el.preload = 'auto';
    el.loop = false;
    el.playsInline = true;
    el.crossOrigin = 'anonymous';
    if (this.mixPos > 0) el.currentTime = this.mixPos;
    this.mixEl = el;
    const src = ctx.createMediaElementSource(el);
    src.connect(analyser);
    const gain = ctx.createGain();
    gain.gain.value = this.mixVolume;
    src.connect(gain);
    gain.connect(ctx.destination); // DJ hears the mixset
    this.mixSrc = src;
    this.mixGain = gain;
  }

  // ---------------------------------------------------------------- internals

  private attachStream(s: MediaStream, ctx: AudioContext, analyser: AnalyserNode): void {
    this.stream = s;
    s.getAudioTracks().forEach((t) => t.addEventListener('ended', () => this.stop()));
    this.sourceNode = ctx.createMediaStreamSource(s);
    this.sourceNode.connect(analyser); // not connected to destination: no feedback
  }

  private initFilterCoeffs(sr: number): void {
    // 1-pole 140 Hz low-pass guard to measure low-end body & reject snares/vocals/claps before SVF
    this.lp140Alpha = 1 - Math.exp((-2 * Math.PI * Math.min(140, sr * 0.45)) / sr);

    // Cytomic TPT SVF: Kick band-pass (fc = 78 Hz, Q = 1.20)
    const gLo = Math.tan((Math.PI * Math.min(78, sr * 0.45)) / sr);
    const kLo = 1 / 1.2;
    this.svfLoA1 = 1 / (1 + gLo * (gLo + kLo));
    this.svfLoA2 = gLo * this.svfLoA1;
    this.svfLoA3 = gLo * this.svfLoA2;

    // Sample-accurate kick transient shaper envelope time constants
    this.kickFastAtk = 1 - Math.exp(-1 / (sr * 0.0012)); // 1.2ms
    this.kickFastRel = 1 - Math.exp(-1 / (sr * 0.024)); // 24ms
    this.kickSlowAtk = 1 - Math.exp(-1 / (sr * 0.036)); // 36ms
    this.kickSlowRel = 1 - Math.exp(-1 / (sr * 0.16)); // 160ms

    // Auxiliary High-Band SVF (1600 Hz HP guard + 2800 Hz Q=0.90 BP)
    const gHpHi = Math.tan((Math.PI * Math.min(1600, sr * 0.44)) / sr);
    const kHpHi = 1 / 0.707;
    this.svfHpHiK = kHpHi;
    this.svfHpHiA1 = 1 / (1 + gHpHi * (gHpHi + kHpHi));
    this.svfHpHiA2 = gHpHi * this.svfHpHiA1;
    this.svfHpHiA3 = gHpHi * this.svfHpHiA2;

    const gBpHi = Math.tan((Math.PI * Math.min(2800, sr * 0.44)) / sr);
    const kBpHi = 1 / 0.9;
    this.svfBpHiA1 = 1 / (1 + gBpHi * (gBpHi + kBpHi));
    this.svfBpHiA2 = gBpHi * this.svfBpHiA1;
    this.svfBpHiA3 = gBpHi * this.svfBpHiA2;

    this.hiFastAtk = sampleEnvAlpha(0.8, sr);
    this.hiFastRel = sampleEnvAlpha(18.0, sr);
    this.hiSlowAtk = sampleEnvAlpha(28.0, sr);
    this.hiSlowRel = sampleEnvAlpha(130.0, sr);
  }

  private resetState(): void {
    this.peak.fill(0.42);
    this.trough.fill(0.06);
    this.norm.fill(0);
    this.out.fill(0);
    this.spectrum64.fill(0);
    this.peakHold64.fill(0);
    this.peakHoldTimer64.fill(0);
    this.pcm.fill(0);
    this.lp140State = 0;
    this.svfLoIc1 = 0;
    this.svfLoIc2 = 0;
    this.kickFastEnv = 0;
    this.kickSlowEnv = 0;
    this.transPeakLo = 0.08;
    this.kickPunchEnv = 0;
    this.svfHpHiIc1 = 0;
    this.svfHpHiIc2 = 0;
    this.svfBpHiIc1 = 0;
    this.svfBpHiIc2 = 0;
    this.hiFastEnv = 0;
    this.hiSlowEnv = 0;
    this.transPeakHi = 0.06;
    this.ossPrev = 0;
    this.ossValley = 0;
    this.ossEma = 0;
    this.subOssPrev = 0;
    this.subSumSq = 0;
    this.subLoSumSq = 0;
    this.subCount = 0;
    this.subMaxLo = 0;
    this.ossPulse = 0;
    this.ossRing.fill(0);
    this.ossCount = 0;
    this.lastOnset = -10;
    this.lastOnsetStrength = 0;
    this.bpm = this.mode === 'demo' ? 128 : 124;
    this.bpmLocked = this.mode === 'demo';
    this.lastBpmEst = 0;
    this.pendingBpm = 0;
    this.pendingCount = 0;
    this.manualUntil = 0;
    this.taps = [];
    this.beatCount = 0;
    this.beatPulse = 0;
    this.skTarget = 0;
    this.skHoldRem = 0;
    this.phaseLocked = false;
    this.phaseErrCount = 0;
    this.onsetDensity = 0;
    this.energy = 0;
    this.hiFast = this.hiBase = this.loFast = this.loBase = 0;
    this.loHist = [];
    this.buildup = this.buildupPeak = this.dropImpulse = 0;
    this.lastDrop = -100;
    this.sinceDrop = 100;
    this.feat = {
      energy: 0,
      subRel: 0,
      kickRel: 0,
      bassRel: 0,
      lowMidRel: 0,
      midRel: 0,
      presRel: 0,
      airRel: 0,
      dens: 0,
      centroid: 0.42,
      punch: 0,
      hiTrans: 0
    };
    this.spectralCentroid = 0.5;
    this.centroidSmooth = 0.42;
    this.emotionalArc = 'intro_calm';
    this.kickRate = 0;
    this.energyShort = 0;
    this.energyLong = 0;
    this.peakSongEnergy = 0.38;
    this.hasHadGroove = false;
    this.hasHadClimax = false;
    this.songSection = 'intro';
    this.sectionCand = null;
    this.sectionCandSince = 0;
    this.lastAiEval = -10;
    this.probs.fill(1 / 6);
    this.mood = 'zen';
    this.challenger = null;
    this.challengerSince = 0;
    this.confidence = 0;
    this.wasActive = false;
    this.pendingActiveTransition = false;
    this.activeSince = 0;
    this.silenceSecs = 0;
  }

  private loop = (): void => {
    if (!this.running || !this.analyser) return;
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(0.001, now - this.lastT));
    this.lastT = now;
    this.onFrame(this.process(now, dt));
  };

  private process(now: number, dt: number): DspFrame {
    const an = this.analyser as AnalyserNode;
    an.getFloatFrequencyData(this.fft);
    an.getFloatTimeDomainData(this.pcm);

    // --- 1. Spectral bands: headroom up to -2 dBFS + dynamic expansion + peak/mean blend
    for (let b = 0; b < 7; b++) {
      const [a, z] = this.bandBins[b];
      let sumU = 0;
      let maxU = 0;
      for (let i = a; i <= z; i++) {
        const db = this.fft[i];
        const uLin = Number.isFinite(db) ? clamp01((db + 78) / 76) : 0;
        const u = b < 3 ? Math.pow(uLin, 1.6) : Math.pow(uLin, 1.25);
        sumU += u;
        if (u > maxU) maxU = u;
      }
      const meanU = sumU / (z - a + 1);
      const v = 0.5 * meanU + 0.5 * maxU;
      const minSpan = b < 3 ? 0.26 : 0.1;
      if (v > this.peak[b]) this.peak[b] = v;
      else this.peak[b] = Math.max(this.trough[b] + minSpan, this.peak[b] - 0.24 * dt);
      if (v < this.trough[b]) this.trough[b] = v;
      else this.trough[b] = Math.min(this.peak[b] - minSpan, this.trough[b] + 0.07 * dt);
      const span = Math.max(minSpan, this.peak[b] - this.trough[b]);
      const n = clamp01((v - this.trough[b]) / span);
      this.norm[b] = n;
      // snappy attack 3ms, punchy release 85ms on sub/kick/bass (110ms on higher bands)
      const rel = b < 3 ? 0.085 : 0.11;
      this.out[b] = ema(this.out[b], n, dt, n > this.out[b] ? 0.003 : rel);
    }

    // --- 2. Zero-lag time-domain Kick-Only Cytomic SVF transient shaper (45..115 Hz punch)
    const sr = this.sampleRate;
    const nNew = Math.min(FFT_SIZE, Math.max(128, Math.round(dt * sr)));
    const startIdx = FFT_SIZE - nNew;
    const invSr = 1 / sr;
    const chunkStartTime = now - (nNew - 1) * invSr;

    this.transPeakLo = Math.max(0.025, this.transPeakLo - 0.18 * dt);
    this.transPeakHi = Math.max(0.02, this.transPeakHi - 0.18 * dt);

    if (this.ossCount === 0 || now - this.ossNextSampleTime > 0.25 || this.ossNextSampleTime > now + 0.05) {
      this.ossNextSampleTime = chunkStartTime;
    } else {
      while (this.ossNextSampleTime < chunkStartTime) {
        this.ossPulse *= 0.62;
        this.ossRing[this.ossCount % OSS_LEN] = this.ossPulse;
        this.ossCount++;
        this.ossLastSampleTime = this.ossNextSampleTime;
        this.ossNextSampleTime += OSS_DT;
      }
    }

    let lp140 = this.lp140State;
    const lpAlpha = this.lp140Alpha;
    let ic1Lo = this.svfLoIc1;
    let ic2Lo = this.svfLoIc2;
    let kFast = this.kickFastEnv;
    let kSlow = this.kickSlowEnv;
    let ic1HpHi = this.svfHpHiIc1;
    let ic2HpHi = this.svfHpHiIc2;
    let ic1BpHi = this.svfBpHiIc1;
    let ic2BpHi = this.svfBpHiIc2;
    let hFast = this.hiFastEnv;
    let hSlow = this.hiSlowEnv;

    const loA1 = this.svfLoA1, loA2 = this.svfLoA2, loA3 = this.svfLoA3;
    const kfAtk = this.kickFastAtk, kfRel = this.kickFastRel;
    const ksAtk = this.kickSlowAtk, ksRel = this.kickSlowRel;
    const hpHiA1 = this.svfHpHiA1, hpHiA2 = this.svfHpHiA2, hpHiA3 = this.svfHpHiA3, hpHiK = this.svfHpHiK;
    const bpHiA1 = this.svfBpHiA1, bpHiA2 = this.svfBpHiA2, bpHiA3 = this.svfBpHiA3;
    const hfAtk = this.hiFastAtk, hfRel = this.hiFastRel;
    const hsAtk = this.hiSlowAtk, hsRel = this.hiSlowRel;

    let sumSq = 0;
    let loSumSq = 0;
    let maxTransLo = 0;
    let maxTransHi = 0;
    let subSumSq = this.subSumSq;
    let subLoSumSq = this.subLoSumSq;
    let subCount = this.subCount;
    let subMaxLo = this.subMaxLo;

    for (let i = startIdx; i < FFT_SIZE; i++) {
      const raw = this.pcm[i];
      const x = Number.isFinite(raw) ? raw : 0;
      sumSq += x * x;

      // 140 Hz 1-pole LP guard -> rejects 2.8 kHz snares, claps, hi-hats & vocals before Kick SVF
      lp140 += (x - lp140) * lpAlpha;
      loSumSq += lp140 * lp140;

      // Kick BP (78 Hz, Q = 1.20): fast (1.2ms/24ms) minus slow (36ms/160ms) isolates kick thump over sustained 808s/basslines
      const v3Lo = lp140 - ic2Lo;
      const v1Lo = loA1 * ic1Lo + loA2 * v3Lo;
      const v2Lo = ic2Lo + loA2 * ic1Lo + loA3 * v3Lo;
      ic1Lo = 2 * v1Lo - ic1Lo;
      ic2Lo = 2 * v2Lo - ic2Lo;
      const absLo = v1Lo < 0 ? -v1Lo : v1Lo;
      kFast += (absLo - kFast) * (absLo > kFast ? kfAtk : kfRel);
      kSlow += (kFast - kSlow) * (kFast > kSlow ? ksAtk : ksRel);
      const diffLo = kFast - kSlow * 1.14;
      if (diffLo > maxTransLo) maxTransLo = diffLo;
      if (diffLo > subMaxLo) subMaxLo = diffLo;

      // Auxiliary High-Band (2800 Hz, Q = 0.90) for MIR Mood 2.0 transient bite (never fed into beatPulse/kick)
      const v3Hp = x - ic2HpHi;
      const v1Hp = hpHiA1 * ic1HpHi + hpHiA2 * v3Hp;
      const v2Hp = ic2HpHi + hpHiA2 * ic1HpHi + hpHiA3 * v3Hp;
      ic1HpHi = 2 * v1Hp - ic1HpHi;
      ic2HpHi = 2 * v2Hp - ic2HpHi;
      const hiGuarded = x - hpHiK * v1Hp - v2Hp;

      const v3Bp = hiGuarded - ic2BpHi;
      const v1Bp = bpHiA1 * ic1BpHi + bpHiA2 * v3Bp;
      const v2Bp = ic2BpHi + bpHiA2 * ic1BpHi + bpHiA3 * v3Bp;
      ic1BpHi = 2 * v1Bp - ic1BpHi;
      ic2BpHi = 2 * v2Bp - ic2BpHi;
      const xHi = Math.sqrt(v1Bp * v1Bp + Math.max(0, -v2Bp * (hiGuarded - (1 / 0.9) * v1Bp - v2Bp)));
      hFast += (xHi - hFast) * (xHi > hFast ? hfAtk : hfRel);
      const slowInHi = Math.max(xHi, hFast);
      hSlow += (slowInHi - hSlow) * (slowInHi > hSlow ? hsAtk : hsRel);
      const diffHi = hFast - hSlow * 1.12;
      if (diffHi > maxTransHi) maxTransHi = diffHi;

      subSumSq += x * x;
      subLoSumSq += lp140 * lp140;
      subCount++;
      const sampleTime = chunkStartTime + (i - startIdx) * invSr;
      if (sampleTime >= this.ossNextSampleTime) {
        const subRms = subCount > 0 ? Math.sqrt(subSumSq / subCount) : 0;
        const subLoRms = subCount > 0 ? Math.sqrt(subLoSumSq / subCount) : 0;
        if (subLoRms < 0.009 || subLoRms < subRms * 0.18) {
          subMaxLo = 0;
        }
        if (subMaxLo > this.transPeakLo) this.transPeakLo = subMaxLo;
        const subKP = subRms < 0.008 || subMaxLo <= 0 ? 0 : clamp01(subMaxLo / this.transPeakLo);
        const subOss = subKP;
        const subDelta = Math.max(0, subOss - this.subOssPrev);
        this.subOssPrev = subOss;
        this.ossPulse = Math.max(subDelta, this.ossPulse * 0.62);
        this.ossRing[this.ossCount % OSS_LEN] = this.ossPulse;
        this.ossCount++;
        this.ossLastSampleTime = this.ossNextSampleTime;
        this.ossNextSampleTime += OSS_DT;
        subSumSq = 0;
        subLoSumSq = 0;
        subCount = 0;
        subMaxLo = 0;
      }
    }

    this.subSumSq = subSumSq;
    this.subLoSumSq = subLoSumSq;
    this.subCount = subCount;
    this.subMaxLo = subMaxLo;

    this.lp140State = Math.abs(lp140) < 1e-15 ? 0 : lp140;
    this.svfLoIc1 = Math.abs(ic1Lo) < 1e-15 ? 0 : ic1Lo;
    this.svfLoIc2 = Math.abs(ic2Lo) < 1e-15 ? 0 : ic2Lo;
    this.kickFastEnv = kFast;
    this.kickSlowEnv = kSlow;
    this.svfHpHiIc1 = Math.abs(ic1HpHi) < 1e-15 ? 0 : ic1HpHi;
    this.svfHpHiIc2 = Math.abs(ic2HpHi) < 1e-15 ? 0 : ic2HpHi;
    this.svfBpHiIc1 = Math.abs(ic1BpHi) < 1e-15 ? 0 : ic1BpHi;
    this.svfBpHiIc2 = Math.abs(ic2BpHi) < 1e-15 ? 0 : ic2BpHi;
    this.hiFastEnv = hFast;
    this.hiSlowEnv = hSlow;

    const rms = Math.sqrt(sumSq / nNew);
    const loRms = Math.sqrt(loSumSq / nNew);
    // Low-end body dominance guard: blocks snares, claps, vocals & bright synths from ever triggering a kick
    const hasLowBody = loRms >= 0.010 && loRms >= rms * 0.18;
    if (!hasLowBody) {
      maxTransLo = 0;
    }
    if (maxTransLo > this.transPeakLo) this.transPeakLo = maxTransLo;
    if (maxTransHi > this.transPeakHi) this.transPeakHi = maxTransHi;
    const kickPunch = rms < 0.008 || maxTransLo <= 0 ? 0 : clamp01(maxTransLo / this.transPeakLo);
    const hiTransient = rms < 0.008 || maxTransHi <= 0 ? 0 : clamp01(maxTransHi / this.transPeakHi);

    const [sub, rawKickBand, bass, lowMid, mid, presence, air] = this.out;
    const eInst =
      0.2 * sub + 0.2 * rawKickBand + 0.15 * bass + 0.1 * lowMid + 0.15 * mid + 0.1 * presence + 0.1 * air;
    this.energy = ema(this.energy, eInst, dt, 0.1);

    // --- perceptual log-frequency spectral centroid (0..1)
    let cWeighted = 0;
    let cSum = 0;
    for (let b = 0; b < 7; b++) {
      const v = this.out[b];
      cWeighted += v * CENTROID_WEIGHTS[b];
      cSum += v;
    }
    const rawCentroid = cSum > 0.015 ? clamp01(cWeighted / cSum) : this.spectralCentroid;
    this.spectralCentroid = ema(this.spectralCentroid, rawCentroid, dt, 0.16);

    // --- 3. Strict rising-edge Kick-Only onset detection
    const ossInst = kickPunch;
    const rising = ossInst > this.ossPrev;
    if (!rising) this.ossValley = ossInst;
    const ossDelta = rising ? ossInst - this.ossValley : 0;
    this.ossPrev = ossInst;

    const silent = rms < 0.008 && eInst < 0.03;
    const isActiveAudio = !silent && rms >= 0.012;
    if (isActiveAudio) {
      this.silenceSecs = 0;
      if (!this.wasActive) {
        this.wasActive = true;
        this.pendingActiveTransition = true;
        this.activeSince = now;
      }
    } else {
      this.silenceSecs += dt;
      if (this.silenceSecs >= 1.5) {
        this.wasActive = false;
        this.pendingActiveTransition = false;
      }
    }
    let kickHit = false;
    if (
      !silent &&
      loRms >= 0.012 &&
      ossDelta > 0.18 &&
      kickPunch > this.ossEma * 1.38 + 0.22 &&
      (now - this.lastOnset > 0.175 || (now - this.lastOnset > 0.115 && kickPunch > this.lastOnsetStrength * 1.35))
    ) {
      kickHit = true;
      this.lastOnset = now;
      this.lastOnsetStrength = kickPunch;
      this.ossValley = kickPunch;
    }
    this.ossEma = ema(this.ossEma, ossInst, dt, 0.32);
    const instDensity = kickHit || (!silent && hiTransient > 0.62) ? 1 / Math.max(dt, 0.002) : 0;
    this.onsetDensity = ema(this.onsetDensity, instDensity, dt, 4);

    // Kick punch (125ms cushioned decay) + smooth Sub/Bass groove (~28%) so visuals glide without harshness
    this.kickPunchEnv *= Math.exp(-dt / 0.125);
    if (this.kickPunchEnv < 0.004) this.kickPunchEnv = 0;
    if (kickHit) {
      this.kickPunchEnv = Math.max(this.kickPunchEnv, Math.min(0.96, 0.68 + 0.30 * kickPunch));
    }
    const gatedSub = silent || !hasLowBody ? 0 : sub;
    const gatedBass = silent || !hasLowBody ? 0 : bass;
    const bassGroove = silent || !hasLowBody ? 0 : clamp01(0.55 * gatedSub + 0.45 * rawKickBand) * 0.28;
    const kick = clamp01(this.kickPunchEnv * (0.74 + 0.22 * rawKickBand) + bassGroove);

    // --- 4. Comb-filter BPM + 32-phase grid alignment & 3-phase Trapcode Sound Keys beatPulse
    if (now - this.lastBpmEst >= 0.5) {
      this.lastBpmEst = now;
      if (now > this.manualUntil) this.estimateBpmAndPhase(now);
    }
    const period = 60 / this.bpm;
    let manualTapTick = false;
    while (now - this.beatTime >= period) {
      this.beatTime += period;
      this.beatCount++;
      if (now <= this.manualUntil) {
        manualTapTick = true;
      }
    }
    if (kickHit && kickPunch > 0.55 && now > this.manualUntil) {
      const ph = (now - this.beatTime) / period;
      const err = ph > 0.5 ? ph - 1 : ph;
      if (Math.abs(err) < 0.14) {
        this.beatTime += err * period * 0.12;
      }
    }

    const gatedBassForSk = silent || !hasLowBody ? 0 : bass;
    const bassCushion =
      !silent && hasLowBody ? clamp01(0.55 * gatedSub + 0.45 * gatedBassForSk - 0.12) * 0.22 : 0;

    if (manualTapTick) {
      this.skTarget = 1.0;
      this.skHoldRem = 0.018;
    } else if (kickHit) {
      this.skTarget = Math.min(1.0, 0.84 + 0.16 * kickPunch);
      this.skHoldRem = 0.018;
    } else if ((silent || !hasLowBody) && now > this.manualUntil) {
      this.skTarget = 0;
    }

    // Phase 1: Snap Attack (2.8 ms) & Phase 2: Peak Micro-Hold (18 ms) & Phase 3: BPM-Adaptive Exponential Falloff
    if (this.skTarget > this.beatPulse) {
      this.beatPulse = ema(this.beatPulse, this.skTarget, dt, 0.0028);
    }
    if (this.skHoldRem > 0) {
      this.skHoldRem = Math.max(0, this.skHoldRem - dt);
      if (this.skTarget > this.beatPulse) {
        this.beatPulse = ema(this.beatPulse, this.skTarget, dt, 0.0028);
      }
      if (this.skHoldRem <= 0) {
        this.skTarget = 0;
      }
    } else {
      const tauFall =
        silent && now > this.manualUntil
          ? 0.04
          : Math.max(0.085, Math.min(0.19, (60 / Math.max(40, this.bpm)) * 0.28));
      this.beatPulse = Math.max(bassCushion, this.beatPulse * Math.exp(-dt / tauFall));
      if (this.beatPulse < 0.004) this.beatPulse = 0;
      if (this.beatPulse >= this.skTarget) this.skTarget = 0;
    }

    // --- 4b. 64-band After Effects logarithmic spectrum (20 Hz -> 16 kHz, +3 dB/oct tilt, noise gate, peakHold64)
    const maxBin = FFT_SIZE / 2 - 1;
    for (let i = 0; i < SPEC64_BANDS; i++) {
      const [bLo, bHi, fracBin] = this.specBinRanges[i];
      let mag = 0;
      if (bHi - bLo <= 0) {
        const k0 = Math.floor(fracBin);
        const k1 = Math.min(maxBin, k0 + 1);
        const f0 = Number.isFinite(this.fft[k0]) ? Math.max(-120, Math.min(0, this.fft[k0])) : -120;
        const f1 = Number.isFinite(this.fft[k1]) ? Math.max(-120, Math.min(0, this.fft[k1])) : -120;
        const db = f0 + (f1 - f0) * (fracBin - k0);
        mag = Math.pow(10, db / 20);
      } else {
        let sumMag = 0;
        const count = bHi - bLo + 1;
        for (let k = bLo; k <= bHi; k++) {
          const rawDb = this.fft[k];
          const db = Number.isFinite(rawDb) ? Math.max(-120, Math.min(0, rawDb)) : -120;
          sumMag += Math.pow(10, db / 20);
        }
        mag = sumMag / count;
      }
      const magComp = mag * this.specTilts[i];
      const val = clamp01((20 * Math.log10(Math.max(magComp, 1e-6)) + 74.0) / 68.0);
      const gated = silent ? 0 : clamp01((val - 0.08) / (0.94 - 0.08));
      const prev = this.spectrum64[i];
      let next = ema(prev, gated, dt, gated > prev ? 0.014 : 0.16);
      if (next < 1e-4) next = 0;
      this.spectrum64[i] = next;

      if (next >= this.peakHold64[i]) {
        this.peakHold64[i] = next;
        this.peakHoldTimer64[i] = 0.22;
      } else if (this.peakHoldTimer64[i] > 0) {
        this.peakHoldTimer64[i] = Math.max(0, this.peakHoldTimer64[i] - dt);
      } else {
        const decayed = Math.max(next, this.peakHold64[i] - 0.55 * dt);
        this.peakHold64[i] = decayed < 1e-4 ? 0 : decayed;
      }
      this.spectrumOut64[i] = Math.round(next * 1000) / 1000;
      this.peakHoldOut64[i] = Math.round(this.peakHold64[i] * 1000) / 1000;
    }

    const beatPhase = clamp01((now - this.beatTime) / period);
    const barPhase = ((((this.beatCount % 4) + 4) % 4) + beatPhase) / 4;
    const kickBassSk = clamp01(0.55 * this.beatPulse + 0.45 * kick);
    const speedDrive = clamp01(0.72 * kickBassSk + 0.28 * this.buildup);

    // --- 5. Real-time Song Section & Buildup / Drop (riser drop + silence-break kick-slam drop)
    const prevKickRate = this.kickRate;
    const kickRateTau = this.wasActive && now - this.activeSince <= 1.0 ? 0.65 : 2.2;
    this.kickRate = ema(this.kickRate, kickHit ? 1 / Math.max(dt, 0.016) : 0, dt, kickRateTau);
    this.energyShort = ema(this.energyShort, eInst, dt, 1.5);
    this.energyLong = ema(this.energyLong, eInst, dt, 14);
    this.peakSongEnergy = Math.max(0.38, this.peakSongEnergy - 0.003 * dt, this.energyShort);
    if (this.kickRate >= 0.85 && this.energyShort >= 0.26) {
      this.hasHadGroove = true;
    }

    const hi = (presence + air) / 2;
    const lo = (sub + rawKickBand) * 0.5;
    this.hiFast = ema(this.hiFast, hi, dt, 2);
    this.hiBase = ema(this.hiBase, hi, dt, 15);
    this.loFast = ema(this.loFast, lo, dt, 2);
    this.loBase = ema(this.loBase, lo, dt, 15);
    const target = clamp01((this.hiFast - this.hiBase) * 3 + (this.loBase - this.loFast) * 2.5);
    this.buildup = ema(this.buildup, target, dt, target > this.buildup ? 1.5 : 0.6);
    this.buildupPeak = Math.max(this.buildup, this.buildupPeak - dt / 6);
    this.loHist.push([now, lo]);
    while (this.loHist.length && now - this.loHist[0][0] > 1.5) this.loHist.shift();
    let minLo = 1;
    for (const [, v] of this.loHist) if (v < minLo) minLo = v;
    this.sinceDrop = now - this.lastDrop;
    const dropBuildMin = this.profile === 'ambient' ? 0.48 : this.profile === 'edm_hard' ? 0.24 : 0.28;
    const dropLoMin = this.profile === 'ambient' ? 0.74 : this.profile === 'edm_hard' ? 0.52 : 0.58;
    const dropDeltaMin = this.profile === 'ambient' ? 0.52 : this.profile === 'edm_hard' ? 0.32 : 0.38;
    const dropGap = this.profile === 'ambient' ? 14 : this.profile === 'edm_hard' ? 6.5 : 8;
    const riserDrop =
      rms >= 0.04 &&
      this.loHist.length >= 30 &&
      prevKickRate < 0.95 &&
      this.buildupPeak > dropBuildMin &&
      lo > dropLoMin &&
      lo - minLo > dropDeltaMin &&
      this.sinceDrop > dropGap;
    const silenceSlamDrop =
      rms >= 0.04 &&
      this.loHist.length >= 30 &&
      prevKickRate < 0.95 &&
      kickHit &&
      minLo < 0.22 &&
      lo > dropLoMin &&
      lo - minLo > dropDeltaMin + 0.04 &&
      this.hasHadGroove &&
      this.sinceDrop > dropGap;
    let dropThisFrame = false;
    if (riserDrop || silenceSlamDrop) {
      this.lastDrop = now;
      this.sinceDrop = 0;
      this.dropImpulse = 1;
      this.buildup = 0;
      this.buildupPeak = 0;
      this.songSection = 'drop';
      this.sectionCand = null;
      this.hasHadClimax = true;
      this.hasHadGroove = true;
      // quantize to downbeat
      this.beatCount = Math.round(this.beatCount / 4) * 4;
      this.beatTime = now;
      dropThisFrame = true;
    }
    this.dropImpulse = Math.max(0, this.dropImpulse * Math.exp(-dt / 0.6));

    // Classify live SongSection with section-appropriate hold hysteresis (0s on drop, 0.45s on buildup, 1.4s on others)
    const relEnergy = this.energyShort / Math.max(0.38, this.peakSongEnergy);
    let targetSection: SongSection;
    if (this.sinceDrop < 8) {
      targetSection = 'drop';
      this.hasHadClimax = true;
    } else if (this.buildup >= 0.28) {
      targetSection = 'buildup';
    } else if (
      (this.sinceDrop >= 8 && this.sinceDrop < 26 && this.energyShort >= 0.34 && this.kickRate >= 0.65) ||
      (relEnergy >= 0.78 && this.energyShort >= 0.48 && this.kickRate >= 0.95 && (mid + presence) * 0.5 >= 0.34)
    ) {
      targetSection = 'chorus';
      this.hasHadClimax = true;
    } else if (
      this.hasHadClimax &&
      this.energyShort < 0.22 &&
      this.kickRate < 0.35 &&
      this.energyShort + 0.05 < this.energyLong
    ) {
      targetSection = 'outro';
    } else if (this.hasHadGroove && this.kickRate < 0.42 && this.energyShort < 0.46) {
      targetSection = 'breakdown';
    } else if (!this.hasHadGroove && this.energyShort < 0.32 && this.kickRate < 0.75) {
      targetSection = 'intro';
    } else {
      targetSection = 'verse';
    }

    if (targetSection === this.songSection) {
      this.sectionCand = null;
    } else if (targetSection === 'drop') {
      this.songSection = 'drop';
      this.sectionCand = null;
    } else {
      const holdSec = targetSection === 'buildup' ? 0.45 : 1.4;
      if (this.sectionCand !== targetSection) {
        this.sectionCand = targetSection;
        this.sectionCandSince = now;
      } else if (now - this.sectionCandSince >= holdSec) {
        this.songSection = targetSection;
        this.sectionCand = null;
      }
    }

    // Decimate AI mood + emotional arc evaluation from 60Hz -> 10Hz (~83% less JS overhead)
    if (now - this.lastAiEval >= 0.095 || dropThisFrame || this.pendingActiveTransition) {
      const aiDt = Math.min(0.25, Math.max(dt, now - this.lastAiEval));
      this.lastAiEval = now;
      const drumPunch = Math.max(kickPunch, hiTransient * 0.55);
      const activeTransition = this.pendingActiveTransition;
      this.pendingActiveTransition = false;
      this.classifyMood(now, aiDt, sub, rawKickBand, bass, lowMid, mid, presence, air, drumPunch, hiTransient, activeTransition, dropThisFrame, rms);
      this.updateEmotionalArc(aiDt, sub, kick, bass, mid, presence, air);
    }

    return {
      time: now,
      bpm: this.bpm,
      beatPhase,
      barPhase,
      beatCount: this.beatCount,
      sub: gatedSub,
      kick,
      bass: gatedBass,
      lowMid,
      mid,
      presence,
      air,
      energy: this.energy,
      beatPulse: this.beatPulse,
      buildup: this.buildup,
      dropImpulse: this.dropImpulse,
      suggestedMood: this.mood,
      confidence: this.confidence,
      spectralCentroid: this.spectralCentroid,
      emotionalArc: this.emotionalArc,
      songSection: this.songSection,
      spectrum64: this.spectrumOut64,
      peakHold64: this.peakHoldOut64,
      speedDrive
    };
  }

  private interpAcf(lag: number, maxLag: number): number {
    const idx = Math.floor(lag);
    if (idx < 68 || idx + 1 > maxLag) return 0;
    const frac = lag - idx;
    return this.acf[idx] * (1 - frac) + this.acf[idx + 1] * frac;
  }

  private estimateBpmAndPhase(now: number): void {
    const avail = Math.min(OSS_LEN, this.ossCount);
    if (avail < 500) return; // require >= 2.5s of audio @ 200Hz

    const start = (this.ossCount - avail) % OSS_LEN;
    let sum = 0;
    let peakVal = 0;
    for (let i = 0; i < avail; i++) {
      const v = this.ossRing[(start + i) % OSS_LEN];
      this.ossLinear[i] = v;
      sum += v;
      if (v > peakVal) peakVal = v;
    }
    if (peakVal < 0.08 || sum < 0.35) return;

    const mean = sum / avail;
    const invAvail = 1 / avail;
    let var0 = 0;
    for (let i = 0; i < avail; i++) {
      const w = 0.55 + 0.45 * (i * invAvail);
      const c = (this.ossLinear[i] - mean) * w;
      this.ossCentered[i] = c;
      var0 += c * c;
    }
    if (var0 < 1e-6) return;
    const meanVar = var0 / avail;

    const maxLag = Math.min(642, avail - 16);
    const z = this.ossCentered;
    for (let lag = 68; lag <= maxLag; lag++) {
      let s = 0;
      const n = avail - lag;
      for (let i = 0; i < n; i++) {
        s += z[i] * z[i + lag];
      }
      this.acf[lag] = s / (n * meanVar);
    }

    // Multi-harmonic comb-filter autocorrelation across 75..175 BPM (0.5 BPM step)
    let bestBpm = this.bpm;
    let bestScore = -1e9;
    for (let step = 0; step <= 200; step++) {
      const candBpm = 75 + step * 0.5;
      const L = (60 * OSS_SR) / candBpm;
      const r1 = this.interpAcf(L, maxLag);
      const r2 = 2 * L + 1 <= maxLag ? this.interpAcf(2 * L, maxLag) : r1;
      const r4 = 4 * L + 1 <= maxLag ? this.interpAcf(4 * L, maxLag) : r2;
      const comb = 0.5 * r1 + 0.3 * r2 + 0.2 * r4;
      const dPrior = (candBpm - 128) / 34;
      const prior = 1 + 0.18 * Math.exp(-(dPrior * dPrior));
      const score = comb * prior;
      if (score > bestScore) {
        bestScore = score;
        bestBpm = candBpm;
      }
    }

    if (bestScore > 0.08) {
      const rel = Math.abs(bestBpm - this.bpm) / this.bpm;
      if (rel < 0.045) {
        this.bpm += 0.35 * (bestBpm - this.bpm);
        this.bpmLocked = true;
        this.pendingCount = 0;
      } else if (!this.bpmLocked && bestScore > 0.12) {
        this.bpm = bestBpm;
        this.bpmLocked = true;
        this.pendingCount = 0;
      } else if (this.pendingCount > 0 && Math.abs(bestBpm - this.pendingBpm) / this.pendingBpm < 0.03) {
        if (++this.pendingCount >= 3) {
          this.bpm = bestBpm;
          this.bpmLocked = true;
          this.pendingCount = 0;
        }
      } else {
        this.pendingBpm = bestBpm;
        this.pendingCount = 1;
      }
    }

    // Scan 32 candidate phase offsets across [0, period) against the last 3.5s of onset history
    const period = 60 / this.bpm;
    const periodBins = period * OSS_SR;
    const phaseWinBins = Math.min(avail - 2, Math.round(3.5 * OSS_SR));
    const lastIdx = avail - 1;
    let bestP = 0;
    let bestPhaseVal = 0;
    let phaseSumAll = 0;

    for (let p = 0; p < 32; p++) {
      let pos = lastIdx - (p / 32) * periodBins;
      let acc = 0;
      let wSum = 0;
      while (lastIdx - pos <= phaseWinBins && pos >= 1) {
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const val = this.ossLinear[idx] * (1 - frac) + this.ossLinear[idx + 1] * frac;
        const age = (lastIdx - pos) / phaseWinBins;
        const w = 1 - 0.3 * age;
        acc += val * w;
        wSum += w;
        pos -= periodBins;
      }
      const avg = wSum > 0 ? acc / wSum : 0;
      phaseSumAll += avg;
      if (avg > bestPhaseVal) {
        bestPhaseVal = avg;
        bestP = p;
      }
    }

    const meanPhaseVal = phaseSumAll / 32;
    if (bestPhaseVal > 0.035 && bestPhaseVal > meanPhaseVal * 1.25) {
      const targetBeat = this.ossLastSampleTime - (bestP / 32) * period;
      let diff = (targetBeat - this.beatTime) % period;
      if (diff > 0.5 * period) diff -= period;
      if (diff < -0.5 * period) diff += period;

      if (!this.phaseLocked) {
        this.beatTime += diff;
        this.phaseLocked = true;
        this.phaseErrCount = 0;
      } else if (Math.abs(diff) < 0.22 * period) {
        this.beatTime += diff * 0.38;
        this.phaseErrCount = 0;
      } else if (++this.phaseErrCount >= 2) {
        this.beatTime += diff;
        this.phaseErrCount = 0;
      }

      while (this.beatTime > now) this.beatTime -= period;
    }
  }

  private classifyMood(
    now: number,
    dt: number,
    sub: number,
    kickBand: number,
    bass: number,
    lowMid: number,
    mid: number,
    presence: number,
    air: number,
    kickPunch: number,
    hiTransient: number,
    activeTransition: boolean,
    dropThisFrame: boolean,
    recentRms: number
  ): void {
    const f = this.feat;
    const total = Math.max(1e-4, sub + kickBand + bass + lowMid + mid + presence + air);
    const rSub = sub / total;
    const rKick = kickBand / total;
    const rBass = bass / total;
    const rLowMid = lowMid / total;
    const rMid = mid / total;
    const rPres = presence / total;
    const rAir = air / total;
    const instDens = clamp01(this.onsetDensity / 6);

    const inFeatWarmup = this.wasActive && now - this.activeSince <= 0.45;
    if (activeTransition || dropThisFrame) {
      f.energy = this.energy;
      f.subRel = rSub;
      f.kickRel = rKick;
      f.bassRel = rBass;
      f.lowMidRel = rLowMid;
      f.midRel = rMid;
      f.presRel = rPres;
      f.airRel = rAir;
      f.dens = instDens;
      f.centroid = this.spectralCentroid;
      f.punch = kickPunch;
      f.hiTrans = hiTransient;
      this.centroidSmooth = this.spectralCentroid;
    } else {
      const tau = inFeatWarmup ? 0.22 : 1.6;
      f.energy = ema(f.energy, this.energy, dt, tau);
      f.subRel = ema(f.subRel, rSub, dt, tau);
      f.kickRel = ema(f.kickRel, rKick, dt, tau);
      f.bassRel = ema(f.bassRel, rBass, dt, tau);
      f.lowMidRel = ema(f.lowMidRel, rLowMid, dt, tau);
      f.midRel = ema(f.midRel, rMid, dt, tau);
      f.presRel = ema(f.presRel, rPres, dt, tau);
      f.airRel = ema(f.airRel, rAir, dt, tau);
      f.dens = ema(f.dens, instDens, dt, tau);
      f.centroid = ema(f.centroid, this.spectralCentroid, dt, tau);
      f.punch = ema(f.punch, kickPunch, dt, tau);
      f.hiTrans = ema(f.hiTrans, hiTransient, dt, tau);
      this.centroidSmooth = f.centroid;
    }

    const bpm = this.bpm;
    const kickRateNorm = clamp01(this.kickRate / 2.5);
    const punchNorm = clamp01(f.punch * 1.45);
    const fastKick = clamp01((this.kickRate - 1.85) / 0.45);
    const hiTransNorm = clamp01(f.hiTrans * 1.45);
    const drumActivity = clamp01(0.52 * kickRateNorm + 0.33 * punchNorm + 0.15 * f.dens);

    // 1. Calmness -> Zen (independent of noisy BPM; relies on absence of kicks/punch/HF transients, resilient to Peak/Trough AGC)
    const calmness = clamp01(
      0.46 * (1 - kickRateNorm) + 0.30 * (1 - punchNorm) + 0.14 * (1 - f.dens) + 0.10 * (1 - hiTransNorm)
    );
    const lowRmsBonus = clamp01((0.16 - recentRms) / 0.14) * 0.25;

    // 2. Sub Dominance -> Dark (92-165 BPM, fixes 100-124 BPM Phonk blind spot)
    const darkTempo = clamp01((bpm - 86) / 10) * clamp01((172 - bpm) / 12);
    const lowRatio = clamp01((f.subRel * 2.35 + f.bassRel * 0.35) * 1.25);
    const darkCent = clamp01((0.36 - f.centroid) / 0.14);
    const subDominance = 0.45 * lowRatio + 0.55 * darkCent;

    // 3. Rhythmic Drive -> Action (124-175 BPM, fixes 128-138 BPM VinaHouse/EDM blind spot)
    const actionTempo = clamp01((bpm - 121) / 10) * clamp01((182 - bpm) / 10);
    const kickBassDrive = clamp01((f.kickRel * 1.45 + f.bassRel * 1.05 + f.lowMidRel * 0.25) * 1.30);
    const rhythmicDrive = 0.36 * kickRateNorm + 0.28 * fastKick + 0.22 * punchNorm + 0.14 * f.energy;
    const shimmerExcess = clamp01((f.presRel + f.airRel) * 1.35 - (f.kickRel + f.bassRel));
    const warmExcess = clamp01((f.lowMidRel + f.midRel) - (f.kickRel + f.bassRel) * 1.35);
    const lowDriveDeficit = clamp01(0.26 - (f.kickRel + f.bassRel));

    // 4. Harmonic Shimmer -> Euphoric (no blind afterDrop bonus)
    const euphoricTempo = clamp01((bpm - 112) / 14) * clamp01((182 - bpm) / 18);
    const shimmerRatio = clamp01((f.midRel * 0.42 + f.presRel * 1.10 + f.airRel * 1.55) * 1.35);
    const brightCent = clamp01((f.centroid - 0.42) / 0.22);
    const harmonicShimmer = 0.55 * shimmerRatio + 0.45 * brightCent;

    // 5. Synth Bite -> Cyberpunk (96-138 BPM: bass grit + sharp presence/upper bite)
    const cyberTempo = clamp01((bpm - 90) / 10) * clamp01((144 - bpm) / 12);
    const biteHi = f.presRel + 0.60 * f.airRel;
    const bassPresPair = Math.sqrt(f.bassRel * biteHi) * 3.8;
    const cyberBright = clamp01((f.centroid - 0.40) / 0.12);
    const synthBite = clamp01(
      (0.60 * clamp01(bassPresPair) + 0.22 * clamp01(f.bassRel * 3.2) + 0.18 * hiTransNorm) *
        (0.40 + 0.60 * cyberBright)
    );

    // 6. Warm Groove -> Retro (86-125 BPM: lowMid + mid warmth with low sub & low bite)
    const retroTempo = clamp01((bpm - 82) / 8) * clamp01((128 - bpm) / 14);
    const warmRatio = clamp01((f.lowMidRel * 1.25 + f.midRel * 0.90) * 1.20);
    const lowSubGuard = clamp01(1 - f.subRel * 2.5);
    const lowBiteGuard = clamp01(1 - (f.presRel * 2.1 + f.airRel * 1.6 + hiTransNorm * 0.25));
    const midCentFit = Math.max(0, 1 - Math.abs(f.centroid - 0.41) * 4.0);
    const warmGroove = warmRatio * (0.45 + 0.30 * lowSubGuard + 0.25 * lowBiteGuard);

    const s: number[] = [
      // 0: zen
      1.95 * calmness + 0.22 * (1 - f.energy) + lowRmsBonus - 1.10 * drumActivity - 0.90 * this.dropImpulse,
      // 1: cyberpunk
      1.78 * synthBite + 0.50 * cyberTempo + 0.22 * drumActivity - 0.55 * clamp01((0.43 - f.centroid) / 0.12),
      // 2: action
      1.38 * rhythmicDrive +
        0.56 * actionTempo +
        0.58 * kickBassDrive -
        0.55 * clamp01((0.35 - f.centroid) / 0.12) -
        0.38 * shimmerExcess -
        0.45 * synthBite -
        0.55 * warmExcess -
        0.85 * lowDriveDeficit,
      // 3: euphoric
      1.42 * harmonicShimmer +
        0.45 * euphoricTempo +
        0.25 * drumActivity -
        0.35 * clamp01((0.46 - f.centroid) / 0.16) -
        0.28 * clamp01(f.bassRel * 2.4) -
        0.38 * synthBite,
      // 4: dark
      1.38 * subDominance +
        0.52 * darkTempo +
        0.28 * drumActivity -
        0.95 * clamp01((f.centroid - 0.35) / 0.10) -
        0.35 * clamp01((f.kickRel - f.subRel) * 2.5),
      // 5: retro
      1.55 * warmGroove +
        0.50 * retroTempo +
        0.25 * drumActivity +
        0.22 * midCentFit -
        0.45 * fastKick -
        0.55 * synthBite -
        0.50 * clamp01((f.subRel + f.kickRel + f.bassRel - 0.48) / 0.22)
    ];

    if (this.profile === 'melodic') {
      if (f.centroid >= 0.47) s[3] += 0.20;
      if (drumActivity < 0.25) s[0] += 0.18;
    } else if (this.profile === 'edm_hard') {
      s[2] += 0.16 * drumActivity;
      s[4] += 0.16 * subDominance;
      s[1] += 0.12 * synthBite;
      s[0] -= 0.15;
    } else {
      s[0] += 0.30 * calmness;
      s[3] += 0.18 * harmonicShimmer;
      s[2] -= 0.22;
      s[4] -= 0.15;
    }

    let mx = -1e9;
    for (const v of s) if (v > mx) mx = v;
    let sum = 0;
    const e = s.map((v) => {
      const x = Math.exp((v - mx) * 3.2);
      sum += x;
      return x;
    });
    const probTau = dropThisFrame ? 0.06 : inFeatWarmup ? 0.25 : 0.75;
    for (let i = 0; i < 6; i++) {
      const targetP = e[i] / sum;
      this.probs[i] = activeTransition ? targetP : ema(this.probs[i], targetP, dt, probTau);
    }

    let top = 0;
    let second = -1;
    for (let i = 1; i < 6; i++) if (this.probs[i] > this.probs[top]) top = i;
    for (let i = 0; i < 6; i++) if (i !== top && (second < 0 || this.probs[i] > this.probs[second])) second = i;
    const topMood = MOOD_IDS[top];
    this.confidence = clamp01(this.probs[top] * 0.5 + (this.probs[top] - this.probs[second]) * 2);

    // hysteresis: lead >= 0.08 for >= 1.8s, OR 0.0s instant switch on Drop or !wasActive -> active
    const curIdx = MOOD_IDS.indexOf(this.mood);
    const lead = this.probs[top] - this.probs[curIdx];
    const inStartupSettle = this.wasActive && now - this.activeSince <= 1.25;
    if (topMood === this.mood) {
      this.challenger = null;
    } else if (activeTransition || (this.dropImpulse > 0.5 && lead > 0.03) || (inStartupSettle && lead >= 0.04)) {
      this.mood = topMood;
      this.challenger = null;
    } else if (lead >= 0.08) {
      if (this.challenger !== topMood) {
        this.challenger = topMood;
        this.challengerSince = now;
      } else if (now - this.challengerSince >= 1.8) {
        this.mood = topMood;
        this.challenger = null;
      }
    } else {
      this.challenger = null;
    }
  }

  private updateEmotionalArc(
    _dt: number,
    sub: number,
    kick: number,
    bass: number,
    mid: number,
    presence: number,
    air: number
  ): void {
    const lowWeight = (sub + kick + bass) / 3;
    const c = this.centroidSmooth;

    if (this.dropImpulse > 0.32 || (this.sinceDrop < 10 && this.energy > 0.46)) {
      if (this.profile === 'edm_hard' && c < 0.42 && lowWeight > 0.52) {
        this.emotionalArc = 'heavy_turn';
      } else if (c < 0.35 && lowWeight > 0.56) {
        this.emotionalArc = 'heavy_turn';
      } else {
        this.emotionalArc = 'euphoric_release';
      }
      return;
    }

    if (lowWeight > 0.62 && c < 0.37 && this.buildup < 0.32 && this.profile !== 'ambient') {
      this.emotionalArc = 'heavy_turn';
      return;
    }

    if (this.buildup >= 0.32 || (this.buildup >= 0.22 && this.energy > this.energyLong + 0.06 && air + presence > 0.65)) {
      this.emotionalArc = 'tension';
      return;
    }

    if (this.sinceDrop >= 10 && this.sinceDrop < 24 && this.energy >= 0.24) {
      this.emotionalArc = 'afterglow';
      return;
    }

    if (this.energyLong > 0.34 && this.energy < this.energyLong - 0.06) {
      this.emotionalArc = 'cooldown';
      return;
    }

    if (this.energy >= 0.27 && (this.energy > this.energyLong + 0.03 || mid + air > 0.72 || this.buildup >= 0.14)) {
      this.emotionalArc = 'warm_rise';
      return;
    }

    this.emotionalArc = 'intro_calm';
  }

  // ------------------------------------------------------------------- demo

  private startDemo(ctx: AudioContext, analyser: AnalyserNode): void {
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(analyser);
    const aud = ctx.createGain();
    aud.gain.value = this.demoAudible ? 0.8 : 0;
    analyser.connect(aud);
    aud.connect(ctx.destination);
    this.demoGain = aud;

    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;

    this.demoStep = 0;
    this.demoNextTime = ctx.currentTime + 0.1;
    const tick = (): void => {
      if (!this.ctx || this.ctx !== ctx || ctx.state === 'closed') return;
      const stepDur = 60 / 128 / 4;
      while (this.demoNextTime < ctx.currentTime + 0.15) {
        this.scheduleStep(ctx, master, this.demoStep, this.demoNextTime, stepDur);
        this.demoNextTime += stepDur;
        this.demoStep++;
      }
    };
    this.demoTimer = window.setInterval(tick, 25);
    tick();
  }

  private scheduleStep(ctx: AudioContext, out: AudioNode, step: number, t: number, sd: number): void {
    const bar = Math.floor(step / 16) % 16;
    const s = step % 16;
    const beat = s % 4 === 0;
    const offbeat = s % 4 === 2;
    const inGroove = bar < 6;
    const inBuild = bar >= 6 && bar < 10;
    const inDrop = bar >= 10;
    const breath = bar === 9 && s >= 12;

    if (inGroove) {
      if (beat) this.kick(ctx, out, t, 1);
      if (offbeat) this.hat(ctx, out, t, 0.25);
      if (bar >= 2 && offbeat) this.bassNote(ctx, out, t, 55, sd * 1.8, 0.5);
    } else if (inBuild && !breath) {
      if (bar < 8 && beat) this.kick(ctx, out, t, 0.9);
      if (offbeat) this.hat(ctx, out, t, 0.2);
      const every = bar === 6 ? 99 : bar === 7 ? 4 : bar === 8 ? 2 : 1;
      if (every < 99 && s % every === 0) this.snare(ctx, out, t, 0.25 + 0.1 * (bar - 6));
      if (bar === 6 && s === 0) this.riser(ctx, out, t, sd * 15 * 4);
    } else if (inDrop) {
      if (bar === 10 && s === 0) {
        this.snare(ctx, out, t, 0.9);
        this.sub(ctx, out, t, 45, sd * 3, 1);
      }
      if (beat) {
        this.kick(ctx, out, t, 1);
        this.sub(ctx, out, t, 50, sd * 3.5, 0.9);
      }
      if (offbeat) {
        this.hat(ctx, out, t, 0.35);
        this.bassNote(ctx, out, t, 55, sd * 1.8, 0.6);
      }
      if (s === 4 || s === 12) this.snare(ctx, out, t, 0.4);
      if (s % 4 === 0 || s === 6 || s === 10) {
        const chord = [220, 277.2, 329.6, 440];
        const root = bar % 2 === 0 ? 1 : 1.122;
        for (const fr of chord) this.lead(ctx, out, t, fr * root, sd * 3);
      }
    }
  }

  private kick(ctx: AudioContext, out: AudioNode, t: number, v: number): void {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.4);
  }

  private sub(ctx: AudioContext, out: AudioNode, t: number, f: number, dur: number, v: number): void {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.7 * v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private bassNote(ctx: AudioContext, out: AudioNode, t: number, f: number, dur: number, v: number): void {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f * 2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.4 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(ctx: AudioContext, loop = false): AudioBufferSourceNode {
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    n.loop = loop;
    return n;
  }

  private hat(ctx: AudioContext, out: AudioNode, t: number, v: number): void {
    const n = this.noise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 8000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(hp).connect(g).connect(out);
    n.start(t);
    n.stop(t + 0.08);
  }

  private snare(ctx: AudioContext, out: AudioNode, t: number, v: number): void {
    const n = this.noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    n.connect(bp).connect(g).connect(out);
    n.start(t);
    n.stop(t + 0.18);
  }

  private riser(ctx: AudioContext, out: AudioNode, t: number, dur: number): void {
    const n = this.noise(ctx, true);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(400, t);
    hp.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.02, t);
    g.gain.linearRampToValueAtTime(0.6, t + dur);
    n.connect(hp).connect(g).connect(out);
    n.start(t);
    n.stop(t + dur);
  }

  private lead(ctx: AudioContext, out: AudioNode, t: number, f: number, dur: number): void {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}
