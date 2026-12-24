// Synthesised sound: no audio files, just WebAudio oscillators and noise.
// A soft wind/bird bed by day, crickets by night, and one-shot cues for the
// sword, coins, potions, quest fanfares and — the valley's signature — the
// shrine bell, built from inharmonic partials so it sounds cast, not beeped.
// Everything is created lazily after the first user gesture (browser rule)
// and M mutes the master gain.

let ctx = null;
let master = null;
let muted = false;
let ambienceTimer = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  } catch {
    ctx = null; // silent valley is still a playable valley
  }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, { type = 'sine', dur = 0.18, vol = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ dur = 0.12, vol = 0.15, freq = 1200, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  swing() { noiseBurst({ dur: 0.14, vol: 0.12, freq: 900 }); },
  hit() { noiseBurst({ dur: 0.1, vol: 0.22, freq: 420 }); tone(140, { type: 'triangle', dur: 0.12, vol: 0.18, slideTo: 70 }); },
  hurt() { tone(220, { type: 'sawtooth', dur: 0.16, vol: 0.12, slideTo: 110 }); },
  coin() { tone(1320, { dur: 0.09, vol: 0.14 }); tone(1760, { dur: 0.16, vol: 0.14, delay: 0.07 }); },
  potion() { tone(520, { dur: 0.14, vol: 0.16, slideTo: 880 }); tone(1040, { dur: 0.2, vol: 0.1, delay: 0.1 }); },
  talk() { tone(660, { type: 'triangle', dur: 0.08, vol: 0.08 }); },
  step() { noiseBurst({ dur: 0.05, vol: 0.03, freq: 300 }); },
  questStep() { tone(784, { dur: 0.14, vol: 0.14 }); tone(988, { dur: 0.2, vol: 0.14, delay: 0.1 }); },
  questDone() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.34, vol: 0.16, delay: i * 0.11 }));
  },
  levelUp() {
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, { dur: 0.3, vol: 0.15, delay: i * 0.08 }));
  },
  // The shrine bell: fundamental plus the inharmonic partials of cast bronze.
  bell() {
    const base = 196;
    [[1, 0.32, 3.2], [2.02, 0.2, 2.4], [2.74, 0.13, 1.7], [3.76, 0.08, 1.1], [5.4, 0.04, 0.6]]
      .forEach(([ratio, vol, dur]) => tone(base * ratio, { dur, vol }));
    tone(base / 2, { dur: 3.6, vol: 0.1 });
  },
  death() { tone(330, { type: 'triangle', dur: 0.9, vol: 0.18, slideTo: 82 }); },
  buy() { sfx.coin(); tone(880, { dur: 0.12, vol: 0.1, delay: 0.12 }); },
  denied() { tone(185, { type: 'square', dur: 0.14, vol: 0.07 }); },
};

// Sparse ambience: a bird chirp or a cricket pulse every few seconds,
// chosen by the caller from the time of day. Deliberately quiet.
export function startAmbience(getNight) {
  if (ambienceTimer || !ctx) return;
  const tick = () => {
    ambienceTimer = setTimeout(tick, 2400 + Math.random() * 3600);
    if (!ctx || muted) return;
    if (getNight() > 0.55) {
      for (let i = 0; i < 3; i++) tone(4200, { dur: 0.05, vol: 0.015, delay: i * 0.09 });
    } else if (Math.random() < 0.7) {
      const f = 2400 + Math.random() * 1400;
      tone(f, { dur: 0.09, vol: 0.03, slideTo: f * 1.25 });
      tone(f * 1.1, { dur: 0.08, vol: 0.025, delay: 0.13, slideTo: f * 0.9 });
    }
  };
  tick();
}
