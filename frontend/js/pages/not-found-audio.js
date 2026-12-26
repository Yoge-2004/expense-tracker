/**
 * @module pages/not-found-audio
 * @description Generative Web Audio underwater ambience and splash SFX for 404.html (SRP).
 */

const SOUND_ON_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg><span>Mute Water</span>';

const SOUND_OFF_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg><span>Unmute Water</span>';

/**
 * Creates the underwater ambience and splash sound controller bound to the mute button.
 * @param {HTMLButtonElement | null} btn
 */
export function createNotFoundAudio(btn) {
  let audioCtx = null;
  let ambientGain = null;
  let audioOn = false;

  function toggle() {
    if (!audioOn) {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
        // Low-passed pink-ish noise for gentle underwater ocean murmur
        const bufSize = audioCtx.sampleRate * 2;
        const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < bufSize; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = (b0 + b1 + b2) * 0.35;
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = audioCtx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 340;
        ambientGain = audioCtx.createGain();
        ambientGain.gain.value = 0.22;
        src.connect(lp).connect(ambientGain).connect(audioCtx.destination);
        src.start();
      } else {
        audioCtx.resume?.().catch(() => {});
        ambientGain.gain.setTargetAtTime(0.22, audioCtx.currentTime, 0.15);
      }
      audioOn = true;
      if (btn) {
        btn.setAttribute("aria-pressed", "true");
        btn.innerHTML = SOUND_ON_ICON;
      }
    } else {
      if (ambientGain && audioCtx) {
        ambientGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.15);
      }
      audioOn = false;
      if (btn) {
        btn.setAttribute("aria-pressed", "false");
        btn.innerHTML = SOUND_OFF_ICON;
      }
    }
  }

  function playSplash(intensity = 0.5) {
    if (!audioOn || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220 + intensity * 180, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.16);
    g.gain.setValueAtTime(0.09 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  function close() {
    try {
      audioCtx?.close();
    } catch {}
  }

  if (btn) {
    btn.addEventListener("click", toggle);
  }

  return { toggle, playSplash, close };
}
