// Tiny synthesized sound effects (no audio files, nothing to license).
// Audio only starts after the player's first tap, as Devvit requires.

let ctx: AudioContext | null = null;
let bus: AudioNode | null = null;
let muted = false;

try {
  muted = localStorage.getItem('morsel-muted') === '1';
} catch {
  muted = false;
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('morsel-muted', m ? '1' : '0');
  } catch {
    /* storage may be unavailable */
  }
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      // one shared bus: a gentle compressor so overlapping sounds never clip
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      const master = ctx.createGain();
      master.gain.value = 0.9;
      comp.connect(master).connect(ctx.destination);
      bus = comp;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(bus ?? a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, gain: number, freq: number, delay = 0, type: BiquadFilterType = 'bandpass', q = 1) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(bus ?? a.destination);
  src.start(t0);
}

/** A tone whose pitch wobbles (buzz, croak). */
function wobble(freq: number, dur: number, type: OscillatorType, gain: number, rate: number, depth: number, delay = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const lfo = a.createOscillator();
  const lg = a.createGain();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  lfo.frequency.value = rate;
  lg.gain.value = depth;
  lfo.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  g.gain.setValueAtTime(gain, t0 + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(bus ?? a.destination);
  o.start(t0);
  lfo.start(t0);
  o.stop(t0 + dur + 0.02);
  lfo.stop(t0 + dur + 0.02);
}

type Kind = 'snail' | 'frog' | 'snake' | 'bee' | 'cricket';

/** The critter's own call, played as it gets eaten. */
const VOICE: Record<Kind, () => void> = {
  // a croaky "rib-bit" with a little gulp
  frog: () => {
    wobble(180, 0.1, 'triangle', 0.13, 34, 28, 0, 300);
    wobble(240, 0.13, 'triangle', 0.13, 38, 30, 0.12, 150);
  },
  // a soft, wet pop
  snail: () => {
    tone(260, 0.09, 'sine', 0.16, 520);
    noise(0.12, 0.18, 700, 0.02, 'lowpass', 3);
  },
  // a hiss that snaps shut
  snake: () => {
    noise(0.16, 0.24, 2600, 0, 'highpass', 1.8);
    tone(120, 0.07, 'sawtooth', 0.06, 65, 0.14);
  },
  // a buzz that ends on a golden ping
  bee: () => {
    wobble(220, 0.14, 'sawtooth', 0.05, 38, 18);
    tone(880, 0.22, 'sine', 0.1, undefined, 0.13);
    tone(1320, 0.2, 'sine', 0.05, undefined, 0.13);
  },
  // two bright chirps
  cricket: () => [0, 0.06].forEach((d) => tone(3400, 0.035, 'sine', 0.08, 3900, d)),
};

/** How the player sounds when moving in its current form. */
const STEP: Record<Kind, () => void> = {
  frog: () => {
    tone(150, 0.09, 'triangle', 0.13, 360);
    tone(360, 0.08, 'sine', 0.06, 220, 0.09);
  },
  cricket: () => {
    tone(300, 0.085, 'triangle', 0.11, 720);
    tone(520, 0.035, 'sine', 0.06, undefined, 0.2);
  },
  snail: () => noise(0.16, 0.18, 650, 0, 'bandpass', 3),
  snake: () => noise(0.2, 0.14, 1500, 0, 'bandpass', 2),
  bee: () => wobble(320, 0.14, 'sawtooth', 0.035, 40, 14, 0, 560),
};

export const sfx = {
  voice: (k: Kind) => VOICE[k](),
  step: (k: Kind) => STEP[k](),
  move: () => noise(0.22, 0.25, 900),
  chomp: () => noise(0.04, 0.3, 1400),
  morph: () => tone(520, 0.14, 'sine', 0.07, 1040),
  undo: () => tone(440, 0.12, 'triangle', 0.12, 240),
  stuck: () => tone(150, 0.1, 'sine', 0.1, 75),
  win: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(f, 0.5, 'triangle', 0.1, undefined, i * 0.085);
      tone(f * 2, 0.4, 'sine', 0.03, undefined, i * 0.085);
    });
  },
  tap: () => tone(170, 0.06, 'triangle', 0.08),
};
