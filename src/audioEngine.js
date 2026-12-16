// Pure Web Audio API romantic ambient pad & harmonic celesta chime synthesizer

export class RomanticAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.enabled = false;
    this.padOscs = [];
    this.chimeNotes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66]; // C major / A minor pentatonic
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;

    // Gentle lowpass filter for warmth
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.7;

    this.masterGain.connect(filter);
    filter.connect(this.ctx.destination);

    // Warm FMaj9 ambient pad chord (F3, C4, E4, G4, A4)
    const freqs = [174.61, 261.63, 329.63, 392.0, 440.0];
    freqs.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (idx - 2) * 3.5;

      g.gain.value = 0.032 / (1 + idx * 0.2);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start();
      this.padOscs.push({ osc, g });
    });
  }

  toggle() {
    if (!this.ctx) this.init();
    if (!this.ctx) return false;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.45 : 0.0, now, 0.35);

    if (this.enabled) {
      this.playChime(0.8);
    }
    return this.enabled;
  }

  playChime(intensity = 1.0) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freq = this.chimeNotes[Math.floor(Math.random() * this.chimeNotes.length)];

    const osc = this.ctx.createOscillator();
    const oscOct = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    oscOct.type = 'sine';
    oscOct.frequency.setValueAtTime(freq * 2.0, now);

    const octGain = this.ctx.createGain();
    octGain.gain.value = 0.22;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.08 * intensity, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);

    osc.connect(env);
    oscOct.connect(octGain);
    octGain.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    oscOct.start(now);
    osc.stop(now + 2.3);
    oscOct.stop(now + 2.3);
  }

  playScatterChord() {
    if (!this.enabled || !this.ctx) return;
    [0, 2, 4, 5].forEach((noteIdx, step) => {
      setTimeout(() => {
        if (!this.enabled || !this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(this.chimeNotes[noteIdx], now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.06, now + 0.04);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 2.7);
      }, step * 110);
    });
  }
}
