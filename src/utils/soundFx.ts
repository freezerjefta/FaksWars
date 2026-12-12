class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  }

  playClick() {
    this.tone(540, 0.055, 'triangle', 0.05);
  }

  playCorrect() {
    this.tone(587.33, 0.1, 'sine', 0.08, 0);
    this.tone(880, 0.16, 'sine', 0.09, 0.08);
  }

  playWrong() {
    this.tone(220, 0.14, 'sawtooth', 0.05, 0);
    this.tone(175, 0.18, 'sawtooth', 0.05, 0.1);
  }

  playTick() {
    this.tone(720, 0.04, 'square', 0.03);
  }

  playVictory() {
    this.tone(523.25, 0.12, 'triangle', 0.08, 0);
    this.tone(659.25, 0.12, 'triangle', 0.08, 0.1);
    this.tone(783.99, 0.14, 'triangle', 0.09, 0.2);
    this.tone(1046.5, 0.28, 'triangle', 0.1, 0.32);
  }
}

export const soundFx = new SoundEngine();
