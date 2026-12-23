/** 聲音：垃圾車的〈給愛麗絲〉、藍白拖、玻璃，還有每一層的生活聲。全部即時合成 */
import { hz, sound } from '@/lib/kit/sound';
import { HELL } from './building';

/** 貝多芬〈給愛麗絲〉主題，一格是十六分音符，- 是延續。第一格是弱起 */
const TUNE = (
  'E5 D#5 E5 D#5 E5 B4 D5 C5 A4 - - C4 E4 A4 B4 - - E4 G#4 B4 C5 - - E4 E5 D#5 E5 D#5 E5 B4 D5 C5 A4 - - C4 E4 A4 B4 - - E4 C5 B4 A4 - - ' +
  'B4 C5 D5 E5 - - G4 F5 E5 D5 - - F4 E5 D5 C5 - - E4 D5 C5 B4 - - E4 E5 -'
).split(' ');
/** 左手，從第三小節起每小節三個音，只有十八樓的車才有 */
const BASS: Record<number, string> = {
  8: 'A2', 9: 'E3', 10: 'A3', 14: 'E2', 15: 'E3', 16: 'G#3', 20: 'A2', 21: 'E3', 22: 'A3',
  32: 'A2', 33: 'E3', 34: 'A3', 38: 'E2', 39: 'E3', 40: 'G#3', 44: 'A2', 45: 'E3', 46: 'A3',
  50: 'C3', 51: 'G3', 52: 'C4', 56: 'G2', 57: 'G3', 58: 'B3', 62: 'A2', 63: 'E3', 64: 'A3', 68: 'E2', 69: 'E3',
};

interface Mix {
  gain: number;
  /** 喇叭聽起來多悶 */
  open: number;
  /** 移幾個半音 */
  shift: number;
  bpm: number;
}

/** 離垃圾車越近越大聲越亮；過了一樓就越來越遠、越慢、越走音，直到十八樓 */
export function truckMix(storey: number): Mix {
  if (storey === HELL) return { gain: 0.2, open: 4200, shift: 0, bpm: 126 };
  if (storey <= 5) return { gain: 0.03 + storey * 0.026, open: 900 + storey * 640, shift: 0, bpm: 112 };
  if (storey < HELL) {
    const d = storey - 5;
    return { gain: Math.max(0.1 - d * 0.006, 0.03), open: Math.max(2200 - d * 170, 520), shift: -d * 0.55, bpm: Math.max(108 - d * 3.4, 52) };
  }
  return { gain: 0.05, open: 900, shift: 0, bpm: 120 };
}

let mix = truckMix(0);
let full = false;

const music = sound.sequence({
  bpm: 112,
  play(step, at) {
    const i = step % TUNE.length;
    const note = TUNE[i];
    const k = 2 ** (mix.shift / 12);
    if (note !== '-') {
      const long = TUNE[(i + 1) % TUNE.length] === '-';
      const release = long ? 0.42 : 0.2;
      const filter = { type: 'bandpass' as const, freq: mix.open, q: 0.7 };
      sound.tone({ freq: hz(note) * k, type: 'square', attack: 0.004, hold: 0.05, release, gain: mix.gain, at, filter, id: 'lead' });
      // 喇叭老了，第二顆永遠差一點點
      sound.tone({ freq: hz(note) * k * 1.006, type: 'triangle', attack: 0.004, hold: 0.05, release, gain: mix.gain * 0.8, at, filter, id: 'lead2' });
    }
    if (full && BASS[i]) sound.pluck(BASS[i], { at, gain: 0.24, release: 0.6 });
  },
});

export const truck = {
  to(storey: number): void {
    mix = truckMix(storey);
    full = storey === HELL;
    music.bpm = mix.bpm;
  },
  start: () => music.playing || music.start(),
  stop: () => music.stop(),
};

const pan = (x: number) => ((x - 200) / 200) * 0.5;

export const sfx = {
  step(x: number) {
    sound.noise({ release: 0.035, gain: 0.07, pan: pan(x), filter: { type: 'bandpass', freq: 1500 + Math.random() * 700, q: 1.4 }, id: 'step', gap: 60 });
  },
  /** 藍白拖拍在磨石子上 */
  land(x: number, speed: number) {
    const force = Math.min(speed / 9, 1);
    sound.noise({ release: 0.06, gain: 0.12 + force * 0.2, pan: pan(x), filter: { type: 'bandpass', freq: 1900, to: 700, q: 1.1 } });
    sound.tone({ freq: 170, to: 80, release: 0.09, gain: 0.12 + force * 0.14, pan: pan(x) });
  },
  heal: () => sound.tone({ freq: 'E6', release: 0.09, gain: 0.05, type: 'triangle' }),
  bed(x: number) {
    sound.tone({ freq: 130, to: 420, glide: 0.2, release: 0.3, gain: 0.2, type: 'triangle', pan: pan(x) });
    sound.tone({ freq: 640, to: 980, release: 0.12, gain: 0.05, type: 'square', delay: 0.03, filter: { freq: 1600 } });
  },
  box(x: number) {
    for (let i = 0; i < 4; i++) sound.noise({ release: 0.05, gain: 0.2, delay: i * 0.035, pan: pan(x), filter: { type: 'bandpass', freq: 700 - i * 90, q: 0.8 }, id: `box${i}` });
    sound.thud({ freq: 95, gain: 0.3 });
  },
  cactus(x: number) {
    sound.tone({ freq: 880, to: 1320, release: 0.09, gain: 0.16, type: 'sawtooth', pan: pan(x), filter: { freq: 3000 } });
    sound.tone({ freq: 700, to: 360, release: 0.22, gain: 0.16, type: 'triangle', delay: 0.08, pan: pan(x) });
  },
  belt: (x: number) => sound.tone({ freq: 74, to: 92, attack: 0.06, hold: 0.12, release: 0.2, gain: 0.12, type: 'sawtooth', pan: pan(x), filter: { freq: 420 }, id: 'belt', gap: 300 }),
  chain: (x: number) => [0, 0.05, 0.11].forEach((delay, i) => sound.tone({ freq: 1500 + i * 230, release: 0.05, gain: 0.05, type: 'square', delay, pan: pan(x), id: `chain${i}` })),
  glass(x: number) {
    sound.noise({ release: 0.3, gain: 0.34, pan: pan(x), filter: { type: 'highpass', freq: 3200 } });
    for (let i = 0; i < 6; i++) sound.tone({ freq: 2100 + Math.random() * 3400, release: 0.16 + Math.random() * 0.2, gain: 0.07, type: 'triangle', delay: i * 0.028, pan: pan(x), id: `glass${i}` });
    sound.thud({ freq: 120, gain: 0.4 });
  },
  /** 差一點：先是風從頭頂掃過去，再一聲亮的 */
  whoosh: () => sound.noise({ attack: 0.05, release: 0.24, gain: 0.2, filter: { type: 'bandpass', freq: 500, to: 2600, q: 1.6 }, id: 'whoosh', gap: 200 }),
  close: (n: number) => sound.chord(['A5', 'E6'], { strum: 0.055, release: 0.3, gain: 0.2 + Math.min(n, 5) * 0.012, type: 'triangle' }),
  rattle: (power: number) => sound.tone({ freq: 2300 + Math.random() * 1700, release: 0.05, gain: 0.025 + power * 0.05, type: 'triangle', id: 'rattle', gap: 45, pan: Math.random() - 0.5 }),
  stomp() {
    sound.thud({ freq: 62, gain: 0.9, release: 0.42 });
    sound.noise({ release: 0.5, gain: 0.24, filter: { freq: 900, to: 160 } });
  },
  awning() {
    sound.tone({ freq: 210, to: 520, glide: 0.18, release: 0.4, gain: 0.3, type: 'triangle' });
    sound.noise({ release: 0.18, gain: 0.35, filter: { type: 'bandpass', freq: 900, q: 0.8 } });
    sound.thud({ freq: 110, gain: 0.6 });
  },
  die() {
    sound.tone({ freq: 520, to: 74, glide: 0.75, release: 0.85, gain: 0.2, type: 'triangle' });
    sound.noise({ release: 0.08, gain: 0.4, delay: 0.82, filter: { type: 'bandpass', freq: 1600, q: 1 } });
    sound.thud({ freq: 80, gain: 0.5, delay: 0.82 });
  },
  toss() {
    sound.sweep(300, 900, 0.3, { type: 'triangle', gain: 0.14 });
    sound.thud({ freq: 90, gain: 0.7, delay: 0.62 });
    sound.chord(['A4', 'C#5', 'E5', 'A5', 'C#6'], { strum: 0.07, delay: 0.72, release: 0.8, gain: 0.5, type: 'triangle' });
  },
  /** 收據蓋章，跟著畫面慢半拍 */
  stamp() {
    sound.thud({ freq: 105, gain: 0.8, delay: 0.62 });
    sound.noise({ release: 0.07, gain: 0.3, delay: 0.62, filter: { freq: 1300, to: 300 } });
  },
  rewind: () => sound.noise({ attack: 0.05, release: 0.5, gain: 0.16, filter: { type: 'bandpass', freq: 400, to: 3000, q: 2 } }),
};

const many = (n: number, gap: number, play: (delay: number, i: number) => void) => {
  for (let i = 0; i < n; i++) play(i * gap + Math.random() * gap * 0.7, i);
};
const hiss = (seconds: number, freq: number, gain = 0.05) =>
  sound.noise({ attack: 0.15, hold: seconds, release: 0.5, gain, filter: { type: 'bandpass', freq, q: 0.6 }, id: `hiss${freq}` });

/** 進到這一層聽到的聲音，都很小聲，像隔著門 */
const ROOMS: Record<number, () => void> = {
  // 5F 電視新聞的片頭
  1: () => ['C5', 'G5', 'E5', 'C6'].forEach((n, i) => sound.tone({ freq: n, release: 0.16, gain: 0.05, type: 'square', delay: i * 0.13, pan: -0.7, filter: { freq: 1500 }, id: `tv${i}` })),
  // 4F 洗牌
  2: () => many(22, 0.045, (delay, i) => sound.click({ freq: 2400 + Math.random() * 1600, gain: 0.05, delay, pan: 0.7, id: `mj${i}` })),
  // 3F 下鍋
  3: () => hiss(1.1, 5200, 0.07),
  // 2F 吹風機
  4: () => hiss(1.3, 1100, 0.06),
  // 1F 垃圾車的倒車聲
  5: () => many(3, 0.34, (delay, i) => sound.tone({ freq: 1180, hold: 0.12, release: 0.03, gain: 0.05, type: 'square', delay: i * 0.34 + delay * 0, pan: 0.7, filter: { freq: 2600 }, id: `beep${i}` })),
  // B1 遙控鎖
  6: () => [0, 0.16].forEach((delay, i) => sound.tone({ freq: 1500, hold: 0.05, release: 0.03, gain: 0.05, type: 'square', delay, pan: -0.6, id: `lock${i}` })),
  // B2 罐子
  7: () => many(9, 0.07, (delay, i) => sound.tone({ freq: 900 + Math.random() * 1500, release: 0.07, gain: 0.05, type: 'triangle', delay, pan: -0.7, id: `can${i}` })),
  // B3 卡拉 OK
  8: () => ['E4', 'G4', 'A4', 'G4', 'E4'].forEach((n, i) => sound.tone({ freq: n, to: hz(n) * 1.02, attack: 0.03, hold: 0.12, release: 0.3, gain: 0.07, type: 'sawtooth', delay: i * 0.24, pan: 0.7, filter: { freq: 1100, q: 3 }, id: `ktv${i}` })),
  // B4 日光燈
  9: () => sound.tone({ freq: 120, attack: 0.2, hold: 1, release: 0.5, gain: 0.05, type: 'sawtooth', filter: { freq: 700 }, id: 'tube' }),
  10: () => hiss(1.6, 420, 0.09),
  // B6 娃娃機
  11: () => ['C6', 'E6', 'G6', 'E6', 'C7'].forEach((n, i) => sound.tone({ freq: n, release: 0.07, gain: 0.05, type: 'square', delay: i * 0.08, id: `claw${i}` })),
  // B7 列車
  12: () => sound.noise({ attack: 0.6, hold: 0.6, release: 1.1, gain: 0.15, filter: { freq: 240, to: 900 }, id: 'train' }),
  13: () => many(8, 0.12, (delay, i) => sound.tone({ freq: 300 + Math.random() * 500, to: 900, release: 0.09, gain: 0.05, delay, id: `drip${i}` })),
  14: () => many(6, 0.16, (delay, i) => sound.tone({ freq: 260 + i * 40, to: 560, release: 0.14, gain: 0.05, delay, id: `bub${i}` })),
  // B10 鯨魚
  15: () => sound.tone({ freq: 92, to: 210, attack: 0.3, hold: 0.5, release: 1.4, gain: 0.16, filter: { freq: 600 }, pan: 0.5, id: 'whale' }),
  16: () => many(5, 0.2, (delay, i) => sound.click({ freq: 900, gain: 0.1, delay, pan: 0.6, id: `dig${i}` })),
  // B12 倒過來的片頭
  17: () => ['C6', 'E5', 'G5', 'C5'].forEach((n, i) => sound.tone({ freq: n, attack: 0.12, release: 0.02, gain: 0.05, type: 'square', delay: i * 0.13, pan: -0.7, filter: { freq: 1500 }, id: `tv${i}` })),
  18: () => many(14, 0.06, (delay, i) => sound.click({ freq: 1300 + Math.random() * 300, gain: 0.05, delay, id: `key${i}` })),
  19: () => ['C5', 'D5', 'E5', 'F#5', 'G#5', 'A#5', 'C5'].forEach((n, i) => sound.pluck(n, { delay: i * 0.1, gain: 0.12 })),
  20: () => sound.chord(['D4', 'A4', 'E5', 'B5'], { strum: 0.2, attack: 0.3, release: 2, gain: 0.12 }),
  // B16 呼嚕
  21: () => many(3, 0.5, (_, i) => sound.tone({ freq: 27, attack: 0.12, hold: 0.16, release: 0.16, gain: 0.5, type: 'sawtooth', delay: i * 0.48, filter: { freq: 210 }, id: `purr${i}` })),
  22: () => many(7, 0.11, (delay, i) => sound.noise({ release: 0.08, gain: 0.07, delay, filter: { type: 'bandpass', freq: 3800, q: 2 }, id: `pen${i}` })),
  23: () => sound.tone({ freq: 55, attack: 0.02, hold: 0.1, release: 2.4, gain: 0.4, type: 'triangle', id: 'gong' }),
};
export const enterRoom = (storey: number) => ROOMS[storey % 24]?.();
