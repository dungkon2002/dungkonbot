// Bộ tổng hợp âm thanh Web Audio API (SFX, Engine RPM, Tire Screech, Ambient Music)

class CityAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.masterVolume = 0.55;
    this.sfxVolume = 0.8;
    this.musicEnabled = false;
    this.vehicleSfxEnabled = true;
    this.ambientTimer = null;
    this.lastStepAt = 0;

    // Engine oscillator nodes
    this.engineOsc = null;
    this.engineGain = null;
    this.lastTireAt = 0;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  applySettings({ masterVolume, sfxVolume, muted, vehicleSfxEnabled } = {}) {
    if (masterVolume !== undefined) this.masterVolume = Math.max(0, Math.min(1, Number(masterVolume)));
    if (sfxVolume !== undefined) this.sfxVolume = Math.max(0, Math.min(1, Number(sfxVolume)));
    if (muted !== undefined) this.muted = Boolean(muted);
    if (vehicleSfxEnabled !== undefined) this.vehicleSfxEnabled = Boolean(vehicleSfxEnabled);

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.03);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.03);
    }
    if (!this.vehicleSfxEnabled || this.muted) this.stopEngine();
  }

  tone(freq, dur = 0.14, { type = 'sine', gain = 0.25, slideTo = null, delay = 0 } = {}) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    }
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  updateEngine(speedRatio = 0, active = false) {
    if (!active || !this.vehicleSfxEnabled || this.muted) {
      this.stopEngine();
      return;
    }
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxGain) return;
    if (!this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 48;
      this.engineGain.gain.value = 0.06;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.sfxGain);
      this.engineOsc.start();
    }
    const targetFreq = 46 + Math.min(1, Math.abs(speedRatio)) * 125;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(0.05 + Math.min(1, Math.abs(speedRatio)) * 0.07, ctx.currentTime, 0.08);
  }

  stopEngine() {
    if (this.engineOsc) {
      try { this.engineOsc.stop(); } catch {}
      try { this.engineOsc.disconnect(); } catch {}
      this.engineOsc = null;
    }
    if (this.engineGain) {
      try { this.engineGain.disconnect(); } catch {}
      this.engineGain = null;
    }
  }

  playTireScreech() {
    if (!this.vehicleSfxEnabled) return;
    const now = performance.now();
    if (now - this.lastTireAt < 350) return;
    this.lastTireAt = now;
    this.tone(860, 0.16, { type: 'sawtooth', gain: 0.07, slideTo: 620 });
  }

  playStep(sprint = false) {
    const now = performance.now();
    if (now - this.lastStepAt < (sprint ? 210 : 300)) return;
    this.lastStepAt = now;
    this.tone(88 + Math.random() * 20, 0.055, { type: 'triangle', gain: 0.07, slideTo: 50 });
  }

  playJump() { this.tone(195, 0.16, { type: 'sine', gain: 0.16, slideTo: 420 }); }
  playCoin() {
    this.tone(988, 0.08, { type: 'sine', gain: 0.2 });
    this.tone(1319, 0.18, { type: 'sine', gain: 0.22, delay: 0.07 });
  }
  playSlash(isCrit = false) {
    this.tone(isCrit ? 520 : 320, 0.13, { type: 'sawtooth', gain: isCrit ? 0.24 : 0.16, slideTo: 70 });
  }
  playWater() {
    this.tone(420, 0.1, { type: 'sine', gain: 0.14, slideTo: 740 });
    this.tone(540, 0.12, { type: 'sine', gain: 0.12, slideTo: 860, delay: 0.06 });
  }
  playHarvest() {
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.11, { type: 'triangle', gain: 0.18, delay: i * 0.055 }));
  }
  playAnimal(habitat = 'land') {
    if (habitat === 'sky') {
      this.tone(1180, 0.08, { type: 'sine', gain: 0.15, slideTo: 1580 });
      this.tone(1350, 0.09, { type: 'sine', gain: 0.13, slideTo: 1720, delay: 0.08 });
    } else if (habitat === 'water') {
      this.tone(290, 0.11, { type: 'sine', gain: 0.16, slideTo: 620 });
    } else {
      this.tone(185, 0.18, { type: 'triangle', gain: 0.16, slideTo: 145 });
    }
  }
  playForge(success = true) {
    this.tone(240, 0.12, { type: 'square', gain: 0.2, slideTo: 170 });
    if (success) [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', gain: 0.2, delay: 0.12 + i * 0.065 }));
    else this.tone(210, 0.2, { type: 'sawtooth', gain: 0.18, slideTo: 90, delay: 0.12 });
  }
  playLevelUp() {
    [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', gain: 0.2, delay: i * 0.075 }));
  }
  playChat() { this.tone(720, 0.06, { type: 'sine', gain: 0.09 }); }
  playGong() { this.tone(196, 0.45, { type: 'triangle', gain: 0.24, slideTo: 145 }); }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.ambientTimer) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.musicEnabled) {
      const chords = [
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 349.23],
        [196.0, 246.94, 293.66, 392.0],
        [164.81, 196.0, 246.94, 329.63],
      ];
      let step = 0;
      const playChord = () => {
        if (!this.musicEnabled || this.muted) return;
        const notes = chords[step % chords.length];
        step++;
        notes.forEach((f, idx) => this.tone(f, 2.4, { type: 'sine', gain: 0.025, delay: idx * 0.05 }));
      };
      playChord();
      this.ambientTimer = setInterval(playChord, 2800);
    }
    return this.musicEnabled;
  }
}

export const cityAudio = new CityAudioEngine();
