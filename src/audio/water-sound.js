/**
 * Audio Layer — Procedural Water Pressure, Splash Rebound & Bubble Synthesizer.
 * Zero external MP3 dependencies; opt-in toggle so visitors are never startled.
 */

export class WaterSoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.masterGain = null;
    this.ambientFilter = null;
    this.noiseSource = null;
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);

    // Filtered pink-like water stream buffer
    const bufSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufSize; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.06;
    }

    this.ambientFilter = this.ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = 340;
    this.ambientFilter.Q.value = 1.2;
    this.ambientFilter.connect(this.masterGain);

    this.noiseSource = this.ctx.createBufferSource();
    this.noiseSource.buffer = buffer;
    this.noiseSource.loop = true;
    this.noiseSource.connect(this.ambientFilter);
    this.noiseSource.start();
  }

  /**
   * Automatically initialize and resume Web Audio when enabled by default,
   * complying seamlessly with browser Autoplay Policy on the first user gesture.
   */
  async unlockIfEnabled() {
    if (!this.enabled) return false;
    this.init();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    if (this.ctx.state === 'running' && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.25);
      return true;
    }
    return false;
  }

  async toggle(forceState) {
    this.enabled = typeof forceState === 'boolean' ? forceState : !this.enabled;
    if (this.enabled) {
      this.init();
      if (this.ctx?.state === 'suspended') {
        await this.ctx.resume();
      }
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.25);
      }
    } else if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
    }
    return this.enabled;
  }

  /**
   * Muffle water sound deeper underwater as the center orb sinks (`depth` 0..1).
   */
  updateSinkPressure(depth = 0) {
    if (!this.ctx || !this.enabled || !this.ambientFilter) return;
    const freq = 360 - depth * 220;
    this.ambientFilter.frequency.setTargetAtTime(Math.max(110, freq), this.ctx.currentTime, 0.08);
  }

  playSinkPulse(depth = 0.3) {
    if (!this.enabled) return;
    if (!this.ctx || this.ctx.state === 'suspended') {
      this.unlockIfEnabled();
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = 210 - depth * 95;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(70, baseFreq * 0.72), now + 0.16);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Upward water rebound splash + rising bubble pops when new Mail items erupt!
   */
  playReboundSplash(spawnCount = 3) {
    if (!this.enabled) return;
    if (!this.ctx || this.ctx.state === 'suspended') {
      this.unlockIfEnabled();
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < Math.min(6, spawnCount + 1); i += 1) {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const startF = 240 + i * 75;
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(startF * 2.15, t + 0.11);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  }
}
