/* ==========================================================================
   ui/sound-fx.js — Generative Web Audio Tactile Micro-Sounds (Zero Audio Files)
   ========================================================================== */
export class SoundFx {
  constructor() {
    this.enabled = localStorage.getItem("et_sound_fx") !== "off";
    this._ctx = null;
    this._notifAudio = typeof Audio !== "undefined" ? new Audio("assets/custom_chime.wav") : null;
    if (this._notifAudio) {
      this._notifAudio.preload = "auto";
      this._notifAudio.volume = 0.55;
    }
    const unlock = () => {
      if (this._ctx?.state === "suspended") this._ctx.resume().catch(() => {});
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock, { passive: true, once: true });
    window.addEventListener("keydown", unlock, { passive: true, once: true });
  }

  _ensure() {
    if (!this.enabled) return null;
    if (!this._ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this._ctx = new AC();
    }
    if (this._ctx?.state === "suspended") this._ctx.resume().catch(() => {});
    return this._ctx;
  }

  setEnabled(next) {
    this.enabled = Boolean(next);
    localStorage.setItem("et_sound_fx", this.enabled ? "on" : "off");
    return this.enabled;
  }

  toggle() {
    this.setEnabled(!this.enabled);
    if (this.enabled) this.click();
    return this.enabled;
  }

  notify() {
    if (!this.enabled) return;
    if (this._notifAudio) {
      try {
        this._notifAudio.currentTime = 0;
        const p = this._notifAudio.play();
        if (p && typeof p.catch === "function") p.catch(() => this.chime());
        return;
      } catch {
        // fallback to Web Audio below
      }
    }
    this.chime();
  }

  click() {
    const ctx = this._ensure(); if (!ctx) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.045);
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.055);
  }

  chime() {
    const ctx = this._ensure(); if (!ctx) return;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.06;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.04, t0);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.34);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.36);
    });
  }
}
