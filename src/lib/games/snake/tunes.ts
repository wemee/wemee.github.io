/** 聲音：月琴似的撥弦、瓷磚的叩聲、吞嚥、倒帶、鋪磚 */
import { sound, type Voice } from '@/lib/kit/sound';

/**
 * 自己寫的五聲音階小調，28 個音。吃一顆彈一個音，從倒數第 28 塊磚開始剛好彈完整首，
 * 最後一塊落在主音上。
 */
const TUNE = [
  'D5', 'E5', 'D5', 'B4', 'A4', 'B4', 'D5',
  'E5', 'G5', 'E5', 'D5', 'B4', 'D5', 'A4',
  'B4', 'D5', 'E5', 'G5', 'A5', 'G5', 'E5',
  'D5', 'E5', 'B4', 'A4', 'D5', 'A4', 'G4',
];
const DRONE = ['G3', 'D3', 'E3', 'G3'];

const pan = (x: number) => (x / 10 - 0.5) * 0.8;

export const tunes = {
  /** left：吃完這顆還剩幾塊磚 */
  bite(left: number, x: number) {
    sound.noise({ release: 0.07, gain: 0.32, pan: pan(x), filter: { type: 'bandpass', freq: 1900, to: 700, q: 0.9 }, id: 'crunch' });
    sound.noise({ delay: 0.05, release: 0.05, gain: 0.2, pan: pan(x), filter: { type: 'bandpass', freq: 2600, to: 1200 }, id: 'crunch2' });
    sound.tone({ freq: 210, to: 90, release: 0.13, gain: 0.22, delay: 0.1, id: 'gulp' });
    const n = TUNE.length;
    const note = TUNE[(n - 1 - (left % n) + n) % n];
    sound.pluck(note, { gain: 0.5, pan: pan(x) });
    if (left % 7 === 0) sound.pluck(DRONE[(left / 7) % 4], { gain: 0.34 });
  },
  turn: (x: number) => sound.click({ freq: 900, gain: 0.05, pan: pan(x) }),
  takeOver() {
    sound.sweep(180, 520, 0.28, { type: 'triangle', gain: 0.14 });
    sound.chord(['G3', 'D4', 'G4'], { strum: 0.05, gain: 0.3, type: 'triangle', release: 0.7 });
  },
  handBack() {
    sound.chord(['D5', 'B4', 'G4'], { strum: 0.06, gain: 0.26, type: 'triangle', release: 0.5 });
  },
  call() {
    sound.pluck('G3', { gain: 0.6 });
    sound.pluck('D4', { gain: 0.5, delay: 0.16 });
    sound.pluck('A4', { gain: 0.5, delay: 0.32 });
  },
  hopeless: () => sound.tone({ freq: 'E3', to: 'D#3', type: 'triangle', release: 0.8, gain: 0.2 }),
  bonk() {
    sound.thud({ freq: 150, gain: 0.6 });
    sound.tone({ freq: 620, to: 540, type: 'triangle', release: 0.25, gain: 0.12 });
  },
  rewind: (seconds: number) => {
    sound.noise({ hold: Math.max(0, seconds - 0.15), release: 0.15, gain: 0.09, filter: { type: 'bandpass', freq: 700, to: 3600, q: 3 }, id: 'rewind' });
    sound.sweep(160, 740, seconds, { type: 'sawtooth', gain: 0.035, filter: { freq: 1200 } });
  },
  /** 一塊磚蓋下去 */
  clack: () => sound.noise({ release: 0.045, gain: 0.26, pan: Math.random() * 1.4 - 0.7, filter: { type: 'bandpass', freq: 1300 + Math.random() * 1500, q: 2.4 }, id: 'clack', gap: 34 }),
  full() {
    TUNE.slice(-14).forEach((note, i) => {
      sound.pluck(note, { delay: i * 0.17, gain: 0.45, id: `full${i}` });
      if (i % 4 === 0) sound.pluck(DRONE[(i / 4) % 4], { delay: i * 0.17, gain: 0.36, id: `fulld${i}` });
    });
    sound.chord(['G3', 'D4', 'G4', 'B4', 'D5'], { delay: 14 * 0.17, strum: 0.05, type: 'triangle', gain: 0.4, release: 1.8 });
  },
  /** 日光燈：啪、啪、亮 */
  lamp: (on: boolean) => sound.click({ freq: on ? 2400 : 1500, gain: 0.16, id: 'lamp' }),
  dark: () => sound.sweep(300, 60, 0.5, { gain: 0.16 }),
};

/** 很小聲、時有時無的蟬 */
export function cicadas() {
  let voice: Voice | null = null;
  let t = 0;
  return {
    update(dt: number, wanted: boolean) {
      t += dt;
      if (!voice) {
        if (!wanted || sound.ctx?.state !== 'running') return;
        voice = sound.noise({ hold: Infinity, gain: 0.0001, attack: 0.5, filter: { type: 'bandpass', freq: 5200, q: 9 }, id: 'cicadas' });
      }
      const swell = Math.max(0, Math.sin(t * 0.21) * 0.8 + Math.sin(t * 0.093 + 1) * 0.5);
      voice.volume(wanted ? 0.028 * swell * (0.72 + 0.28 * Math.sin(t * 46)) : 0, wanted ? 0.03 : 0.4);
    },
  };
}
