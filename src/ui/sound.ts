import { S } from './state';

/** All sounds are synthesized with WebAudio – no audio files to ship. */
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (!S.ton) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    return null;
  }
  return ctx;
}

function noise(a: AudioContext, dur: number, pow: number): AudioBuffer {
  const b = a.createBuffer(1, Math.max(1, (a.sampleRate * dur) | 0), a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, pow);
  return b;
}

function tone(
  a: AudioContext,
  t: number,
  f: number,
  dur: number,
  type: OscillatorType,
  gain: number,
  f2?: number,
): void {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(
  a: AudioContext,
  t: number,
  dur: number,
  pow: number,
  type: BiquadFilterType,
  freq: number,
  gain: number,
  q = 1,
): void {
  const s = a.createBufferSource();
  s.buffer = noise(a, dur, pow);
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  s.connect(f).connect(g).connect(a.destination);
  s.start(t);
}

export const SND = {
  karte(): void {
    const a = ac();
    if (a) burst(a, a.currentTime, 0.07, 3, 'highpass', 1600 + Math.random() * 800, 0.35);
  },
  /** A card slapped hard on the table – for trumps on big tricks. */
  knall(): void {
    const a = ac();
    if (!a) return;
    burst(a, a.currentTime, 0.12, 2, 'lowpass', 1200, 0.8);
    tone(a, a.currentTime, 90, 0.12, 'sine', 0.6, 50);
  },
  klopf(): void {
    const a = ac();
    if (!a) return;
    for (const dt of [0, 0.17]) {
      const t = a.currentTime + dt;
      tone(a, t, 120, 0.16, 'sine', 0.9, 45);
      burst(a, t, 0.05, 2, 'lowpass', 700, 0.6);
    }
  },
  klirr(): void {
    const a = ac();
    if (!a) return;
    for (const dt of [0, 0.06])
      [1250, 1890, 2630, 3520].forEach((f, i) =>
        tone(a, a.currentTime + dt, f * (1 + dt), 0.9 - i * 0.12, 'sine', 0.06),
      );
  },
  tusch(): void {
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    const N = [392, 523, 659, 784];
    (
      [
        [0, 0],
        [0.12, 1],
        [0.24, 2],
        [0.36, 3],
        [0.6, 3],
      ] as const
    ).forEach(([d, n]) => {
      tone(a, t + d, N[n]!, d === 0.6 ? 0.55 : 0.14, 'square', 0.05);
      tone(a, t + d, N[n]! / 2, 0.16, 'triangle', 0.12);
    });
    tone(a, t + 0.6, 131, 0.6, 'triangle', 0.18);
  },
  boo(): void {
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    tone(a, t, 311, 0.35, 'sawtooth', 0.06, 293);
    tone(a, t + 0.38, 293, 0.35, 'sawtooth', 0.06, 277);
    tone(a, t + 0.76, 277, 0.9, 'sawtooth', 0.06, 196);
  },
  stich(): void {
    const a = ac();
    if (a) burst(a, a.currentTime, 0.22, 1.5, 'bandpass', 900, 0.35, 0.8);
  },
  richtig(): void {
    const a = ac();
    if (!a) return;
    tone(a, a.currentTime, 660, 0.12, 'triangle', 0.15);
    tone(a, a.currentTime + 0.1, 880, 0.2, 'triangle', 0.15);
  },
  falsch(): void {
    const a = ac();
    if (a) tone(a, a.currentTime, 220, 0.3, 'sawtooth', 0.05, 160);
  },
};

/** Wirtshaus murmur: filtered brown noise with the odd glass clink. */
let amb: { stop(): void } | null = null;
export function ambience(on: boolean): void {
  if (!on || !S.ton) {
    amb?.stop();
    amb = null;
    return;
  }
  const a = ac();
  if (!a || amb) return;
  const len = a.sampleRate * 4;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 420;
  f.Q.value = 0.6;
  const g = a.createGain();
  g.gain.value = 0.25;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
  const timer = setInterval(() => {
    if (Math.random() < 0.35)
      [1500, 2250, 3100].forEach((fr, i) =>
        tone(a, a.currentTime + i * 0.01, fr * (0.9 + Math.random() * 0.2), 0.5, 'sine', 0.012),
      );
  }, 3500);
  amb = {
    stop() {
      clearInterval(timer);
      src.stop();
    },
  };
}

export function vibrate(ms: number | number[]): void {
  if (S.haptik && 'vibrate' in navigator) navigator.vibrate(ms);
}
