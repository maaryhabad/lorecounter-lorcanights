export type SoundCue = "trigger" | "turn" | "timerWarning" | "timerExpired" | "victory" | "lore";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.7;

  private getAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  /**
   * Unlock AudioContext on first user interaction (required on iOS Safari & Android Chrome).
   */
  unlock(): void {
    const ctx = this.getAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
  }

  getVolume(): number {
    return this.volume;
  }

  private vibrate(pattern: number | number[]): void {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore vibrate restrictions
      }
    }
  }

  private playNotes(
    notes: Array<{
      freq: number;
      start: number;
      duration: number;
      type?: OscillatorType;
      gain?: number;
    }>,
  ): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.getAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const baseTime = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = note.type ?? "triangle";
      osc.frequency.setValueAtTime(note.freq, baseTime + note.start);

      const peak = Math.max(0.01, (note.gain ?? 0.25) * this.volume);
      gainNode.gain.setValueAtTime(0.0001, baseTime + note.start);
      gainNode.gain.exponentialRampToValueAtTime(peak, baseTime + note.start + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, baseTime + note.start + note.duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(baseTime + note.start);
      osc.stop(baseTime + note.start + note.duration + 0.02);
    }
  }

  play(cue: SoundCue): void {
    switch (cue) {
      case "trigger":
        this.vibrate([40, 30, 60]);
        this.playNotes([
          { freq: 587.33, start: 0, duration: 0.16, type: "triangle", gain: 0.3 }, // D5
          { freq: 880.0, start: 0.11, duration: 0.26, type: "sine", gain: 0.32 }, // A5
        ]);
        break;
      case "turn":
        this.vibrate(20);
        this.playNotes([
          { freq: 440.0, start: 0, duration: 0.11, type: "sine", gain: 0.18 },
          { freq: 523.25, start: 0.08, duration: 0.14, type: "sine", gain: 0.16 },
        ]);
        break;
      case "lore":
        this.playNotes([{ freq: 659.25, start: 0, duration: 0.08, type: "sine", gain: 0.12 }]);
        break;
      case "timerWarning":
        this.vibrate([80, 60, 80]);
        this.playNotes([
          { freq: 523.25, start: 0, duration: 0.18, type: "triangle", gain: 0.28 },
          { freq: 523.25, start: 0.22, duration: 0.22, type: "triangle", gain: 0.28 },
        ]);
        break;
      case "timerExpired":
        this.vibrate([150, 80, 150, 80, 220]);
        this.playNotes([
          { freq: 493.88, start: 0, duration: 0.22, type: "sawtooth", gain: 0.22 },
          { freq: 440.0, start: 0.24, duration: 0.22, type: "sawtooth", gain: 0.22 },
          { freq: 392.0, start: 0.48, duration: 0.42, type: "sawtooth", gain: 0.26 },
        ]);
        break;
      case "victory":
        this.vibrate([60, 40, 60, 40, 160]);
        this.playNotes([
          { freq: 523.25, start: 0, duration: 0.16, type: "triangle", gain: 0.28 }, // C5
          { freq: 659.25, start: 0.12, duration: 0.16, type: "triangle", gain: 0.28 }, // E5
          { freq: 783.99, start: 0.24, duration: 0.18, type: "triangle", gain: 0.3 }, // G5
          { freq: 1046.5, start: 0.38, duration: 0.45, type: "sine", gain: 0.34 }, // C6
        ]);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
