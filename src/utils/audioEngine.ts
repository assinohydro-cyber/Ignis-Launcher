import { DspSettings } from '../types/launcher';

/**
 * Web Audio DSP graph modeled after the PT2313 automotive sound processor
 * installed in the TS7 head unit (Bass, Mid, Treble, Loudness, Balance, Master Volume).
 */
class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  private loudnessLow: BiquadFilterNode | null = null;
  private panner: StereoPannerNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private connectedEl: HTMLAudioElement | null = null;
  private frequencyData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));

  public attachElement(audioEl: HTMLAudioElement, dsp: DspSettings) {
    if (this.connectedEl === audioEl) {
      this.applyDsp(dsp);
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }

    this.bassFilter = this.ctx.createBiquadFilter();
    this.bassFilter.type = 'lowshelf';
    this.bassFilter.frequency.value = 100;

    this.midFilter = this.ctx.createBiquadFilter();
    this.midFilter.type = 'peaking';
    this.midFilter.frequency.value = 1000;
    this.midFilter.Q.value = 0.9;

    this.trebleFilter = this.ctx.createBiquadFilter();
    this.trebleFilter.type = 'highshelf';
    this.trebleFilter.frequency.value = 10000;

    this.loudnessLow = this.ctx.createBiquadFilter();
    this.loudnessLow.type = 'lowshelf';
    this.loudnessLow.frequency.value = 70;

    this.panner = this.ctx.createStereoPanner();
    this.masterGain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.82;
    this.frequencyData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

    try {
      this.sourceNode = this.ctx.createMediaElementSource(audioEl);
      this.connectedEl = audioEl;

      this.sourceNode.connect(this.bassFilter);
      this.bassFilter.connect(this.midFilter);
      this.midFilter.connect(this.trebleFilter);
      this.trebleFilter.connect(this.loudnessLow);
      this.loudnessLow.connect(this.panner);
      this.panner.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    } catch {
      // Already connected or unsupported context state
    }

    this.applyDsp(dsp);
  }

  public async resumeContext() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Autoplay restriction until user gesture
      }
    }
  }

  public applyDsp(dsp: DspSettings) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.bassFilter?.gain.setTargetAtTime(dsp.bass, now, 0.04);
    this.midFilter?.gain.setTargetAtTime(dsp.mid, now, 0.04);
    this.trebleFilter?.gain.setTargetAtTime(dsp.treble, now, 0.04);
    this.loudnessLow?.gain.setTargetAtTime(dsp.loudness ? 4.5 : 0, now, 0.06);
    this.panner?.pan.setTargetAtTime(Math.max(-1, Math.min(1, dsp.balance)), now, 0.04);
    this.masterGain?.gain.setTargetAtTime(Math.max(0, Math.min(1, dsp.volume)), now, 0.04);
  }

  public getSpectrum(bars: number): number[] {
    if (!this.analyser) return Array(bars).fill(0.06);
    this.analyser.getByteFrequencyData(this.frequencyData);
    const out: number[] = [];
    const usable = Math.min(this.frequencyData.length, 40);
    const step = Math.max(1, Math.floor(usable / bars));
    for (let i = 0; i < bars; i++) {
      let sum = 0;
      const start = i * step;
      const end = Math.min(usable, start + step);
      for (let j = start; j < end; j++) {
        sum += this.frequencyData[j];
      }
      const avg = end > start ? sum / ((end - start) * 255) : 0;
      out.push(Math.max(0.06, Math.min(1, avg)));
    }
    return out;
  }

  /**
   * Soft, warm automotive welcome chime when ignition starts and no MP3 is loaded yet.
   */
  public async playStartupChime(volume = 0.55) {
    try {
      await this.resumeContext();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const freqs = [261.63, 329.63, 392.0, 523.25];
      freqs.forEach((f, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx === 3 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.08);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(
          Math.max(0.01, volume * (idx === 0 ? 0.14 : 0.09)),
          now + idx * 0.08 + 0.12
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 1.5);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 1.6);
      });
    } catch {
      // Blocked until interaction
    }
  }
}

export const audioEngine = new CarAudioEngine();
