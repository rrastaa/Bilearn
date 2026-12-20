// Lightweight Web Audio API sound effects (zero external audio files)

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = "sine",
  gainPeak = 0.14,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playSweep(
  startFreq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType = "sine",
  gainPeak = 0.08
) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.015);
}

export const sfx = {
  /** Soft Duolingo-style bubble tap for regular UI buttons */
  tap() {
    playSweep(520, 300, 0.045, "sine", 0.075);
  },
  /** Slightly richer tactile pop for 3D primary pills & Journey stage pucks */
  popPrimary() {
    playSweep(380, 620, 0.055, "triangle", 0.09);
  },
  correct(streak = 1) {
    const boost = Math.min(streak - 1, 5) * 35;
    playTone(523.25 + boost, 0.12, "triangle", 0.15, 0);
    playTone(659.25 + boost, 0.14, "triangle", 0.15, 0.09);
    playTone(783.99 + boost, 0.22, "triangle", 0.16, 0.18);
  },
  wrong() {
    playTone(260, 0.16, "sawtooth", 0.1, 0);
    playTone(195, 0.25, "sawtooth", 0.1, 0.12);
  },
  tick(urgent = false) {
    playTone(urgent ? 880 : 620, 0.05, "sine", urgent ? 0.09 : 0.05, 0);
  },
  finish() {
    playTone(523.25, 0.14, "triangle", 0.14, 0);
    playTone(659.25, 0.14, "triangle", 0.14, 0.11);
    playTone(783.99, 0.16, "triangle", 0.15, 0.22);
    playTone(1046.5, 0.35, "triangle", 0.17, 0.34);
  },
};
