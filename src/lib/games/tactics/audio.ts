/**
 * 鑼鼓點。全部合成，北管的味道靠三件事：
 * 小鑼敲下去音高往上翹、大鑼往下墜、鈸是一把不成比例的高頻。
 */
import { sound } from '@/lib/kit/sound';

/** 金屬的泛音不是整數倍，照整數倍疊就會變成電子琴 */
const METAL = [1, 1.52, 2.09, 2.83, 3.71, 4.6];

function gongLike(freq: number, bend: number, release: number, gain: number, at?: number): void {
  METAL.forEach((m, i) => {
    sound.tone({ freq: freq * m, to: freq * m * bend, glide: release * 0.7, type: i < 2 ? 'sine' : 'triangle', attack: 0.002, release: release / (1 + i * 0.5), gain: (gain * 0.34) / (1 + i * 0.7), id: `gong${freq}${i}`, at });
  });
  sound.noise({ release: 0.07, gain: gain * 0.4, filter: { type: 'bandpass', freq: freq * 6, q: 1.2 }, id: `gongn${freq}`, at });
}

/** 大鑼：開演 */
export const bigGong = (gain = 0.5, at?: number) => gongLike(148, 0.86, 2.4, gain, at);
/** 小鑼：台 */
export const smallGong = (gain = 0.3, at?: number) => gongLike(610, 1.12, 0.5, gain, at);
/** 鈸：七 */
export const cymbal = (gain = 0.2, at?: number, release = 0.34) => {
  sound.noise({ release, gain, filter: { type: 'highpass', freq: 5200 }, id: 'cymbal', at });
  sound.noise({ release: release * 0.6, gain: gain * 0.6, filter: { type: 'bandpass', freq: 3300, q: 3 }, id: 'cymbal2', at });
};
/** 板鼓：很乾的一下 */
export const clapper = (gain = 0.3, at?: number, freq = 920) => {
  sound.tone({ freq, to: freq * 0.7, type: 'triangle', attack: 0.001, release: 0.055, gain, id: `clap${freq}`, at });
  sound.noise({ release: 0.03, gain: gain * 0.6, filter: { type: 'bandpass', freq: 2400, q: 2 }, id: `clapn${freq}`, at });
};
export const drum = (gain = 0.5, at?: number, freq = 118) => {
  sound.tone({ freq, to: freq * 0.46, attack: 0.002, release: 0.24, gain, id: `drum${freq}`, at });
  sound.noise({ release: 0.05, gain: gain * 0.3, filter: { freq: 900 }, id: 'drumn', at });
};
/** 木頭撞木頭：叩 */
export const knock = (gain = 0.4, freq = 430) => {
  sound.tone({ freq: freq * (0.94 + Math.random() * 0.12), to: freq * 0.72, type: 'square', attack: 0.001, release: 0.05, gain: gain * 0.5, filter: { freq: 2600 }, id: 'knock' });
  sound.tone({ freq: freq * 2.63, type: 'sine', attack: 0.001, release: 0.035, gain: gain * 0.6, id: 'knock2' });
};
export const footstep = () => clapper(0.075, undefined, 700 + Math.random() * 140);
export const swish = (gain = 0.24) => sound.noise({ attack: 0.03, release: 0.16, gain, filter: { type: 'bandpass', freq: 700, to: 3600, q: 1.6 }, id: 'swish' });
export const wind = () => sound.noise({ attack: 0.09, hold: 0.08, release: 0.5, gain: 0.42, filter: { type: 'bandpass', freq: 300, to: 1100, q: 0.9 }, id: 'wind' });
export const slide = () => sound.noise({ attack: 0.02, release: 0.17, gain: 0.17, filter: { type: 'bandpass', freq: 520, to: 260, q: 1.4 }, id: 'slide' });
/** 掉下台：滑哨往下，最後咚一聲 */
export const plunge = () => {
  sound.tone({ freq: 1150, to: 210, type: 'sine', attack: 0.02, release: 0.58, gain: 0.14, id: 'plunge' });
  sound.tone({ freq: 74, to: 40, attack: 0.002, release: 0.22, gain: 0.5, delay: 0.56, id: 'plungeb' });
  sound.noise({ release: 0.1, gain: 0.18, delay: 0.56, filter: { freq: 700 }, id: 'plungec' });
};
export const blast = () => {
  sound.noise({ attack: 0.001, release: 0.85, gain: 0.95, filter: { freq: 5200, to: 110 }, id: 'blast' });
  sound.tone({ freq: 96, to: 28, attack: 0.002, release: 0.6, gain: 0.85, id: 'blastb' });
  // 一整串沒炸完的
  for (let i = 0; i < 11; i++) sound.noise({ release: 0.035, gain: 0.34 * (1 - i / 14), delay: 0.16 + i * 0.062 + Math.random() * 0.03, filter: { type: 'highpass', freq: 1300 }, id: `crack${i}` });
};
export const fuse = () => sound.noise({ attack: 0.02, hold: 0.24, release: 0.1, gain: 0.1, filter: { type: 'highpass', freq: 4200 }, id: 'fuse' });
export const refuse = () => {
  knock(0.24, 240);
  sound.tone({ freq: 196, to: 164, type: 'square', attack: 0.01, release: 0.12, gain: 0.06, delay: 0.05, filter: { freq: 900 } });
};
export const undo = () => {
  clapper(0.16, undefined, 620);
  sound.tone({ freq: 420, to: 700, type: 'triangle', release: 0.1, gain: 0.09, delay: 0.04 });
};
export const pick = () => {
  clapper(0.2, undefined, 1100);
};
/** 倒帶：NG 重來 */
export const rewind = () => {
  sound.noise({ attack: 0.05, hold: 0.3, release: 0.12, gain: 0.13, filter: { type: 'bandpass', freq: 900, to: 4200, q: 5 }, id: 'rew' });
  for (let i = 0; i < 9; i++) sound.tone({ freq: 380 + i * 95, type: 'square', attack: 0.002, release: 0.03, gain: 0.05, delay: i * 0.045, filter: { freq: 2400 }, id: `rew${i}` });
};

/** 嗩吶：鋸齒波過兩個共鳴，加一點抖音。wrong 就吹走音 */
function suona(freq: number, seconds: number, at: number, gain: number, bend = 1): void {
  for (const [f, q, g] of [[1250, 3.2, 1], [2900, 4.5, 0.55]]) {
    sound.tone({ freq: freq * 0.965, to: freq * bend, glide: bend === 1 ? 0.05 : seconds, type: 'sawtooth', attack: 0.018, hold: seconds * 0.7, release: seconds * 0.32, gain: gain * g, filter: { type: 'bandpass', freq: f, q }, at, id: `suona${f}`, gap: 5 });
  }
}
const PENTA: Record<string, number> = { 工: 440, 六: 523.25, 五: 587.33, 乙: 659.25, 上: 783.99, 尺: 880 };
export function fanfare(big = false): void {
  const { ctx } = sound;
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  const tune = big ? '六五乙上乙五六乙尺' : '五乙上尺';
  const beats = big ? [1, 1, 1, 2, 1, 1, 1, 1, 4] : [1, 1, 1, 3.4];
  let at = t;
  [...tune].forEach((n, i) => {
    suona(PENTA[n], beats[i] * 0.135, at, 0.17);
    if (i % 2 === 0) smallGong(0.17, at);
    clapper(0.16, at);
    at += beats[i] * 0.135;
  });
  bigGong(0.34, at - 0.4);
  cymbal(0.24, at - 0.4, 0.8);
}
/** 演壞了……不對，是演太好了，所以你輸了 */
export function sourNote(): void {
  const { ctx } = sound;
  if (!ctx) return;
  const t = ctx.currentTime + 0.04;
  suona(PENTA.乙, 0.18, t, 0.13);
  suona(PENTA.五, 0.18, t + 0.19, 0.13);
  suona(PENTA.六, 0.75, t + 0.38, 0.15, 0.74);
  drum(0.4, t + 0.4, 84);
}
/** 台下的聲音：笑、噓、喝采都是同一群人，只差在音高和長度 */
export function crowd(mood: 'laugh' | 'cheer' | 'boo'): void {
  if (mood === 'laugh') {
    for (let i = 0; i < 5; i++) {
      const f = 230 + Math.random() * 320;
      for (let k = 0; k < 3; k++) sound.tone({ freq: f, to: f * 0.8, type: 'sawtooth', attack: 0.02, release: 0.08, gain: 0.026, delay: Math.random() * 0.1 + k * 0.13, filter: { type: 'bandpass', freq: 900, q: 1.5 }, id: `ha${i}${k}`, pan: Math.random() * 1.6 - 0.8 });
    }
  } else if (mood === 'cheer') {
    sound.noise({ attack: 0.25, hold: 0.7, release: 1.3, gain: 0.2, filter: { type: 'bandpass', freq: 1300, q: 0.6 }, id: 'cheer' });
    for (let i = 0; i < 15; i++) sound.noise({ release: 0.03, gain: 0.13, delay: 0.1 + Math.random() * 1.9, filter: { type: 'bandpass', freq: 1500 + Math.random() * 900, q: 1.5 }, id: `clapping${i}`, pan: Math.random() * 1.6 - 0.8 });
  } else {
    for (let i = 0; i < 5; i++) {
      const f = 130 + Math.random() * 90;
      sound.tone({ freq: f, to: f * 0.82, type: 'sawtooth', attack: 0.15, hold: 0.3, release: 0.4, gain: 0.03, delay: Math.random() * 0.15, filter: { type: 'bandpass', freq: 520, q: 1.4 }, id: `boo${i}`, pan: Math.random() * 1.6 - 0.8 });
    }
  }
}

/** 武場：演出時的底，越演越密 */
export function createBand() {
  let heat = 0;
  const show = sound.sequence({
    bpm: 138,
    play(step, at) {
      const s = step % 16;
      if (s === 0) drum(0.3, at);
      if (s === 0 || s === 8) cymbal(0.075, at, 0.12);
      if (s === 4 || s === 12) smallGong(0.085, at);
      if (s % 2 === 0) clapper(s % 4 ? 0.06 : 0.12, at);
      if (heat > 1 && s % 2) clapper(0.045, at, 1180);
      if (heat > 2 && (s === 6 || s === 14)) drum(0.22, at, 170);
    },
  });
  // 想的時候只有一把月琴，隔很久撥幾下
  const NOTES = ['A3', 'C4', 'D4', 'E4', 'G4', 'A4'];
  const LINE = [0, -1, 2, 3, -1, -1, 2, -1, 1, -1, 0, -1, -1, -1, -1, -1, 3, -1, 4, 5, -1, 4, 3, -1, 2, -1, -1, 1, -1, -1, -1, -1];
  const think = sound.sequence({
    bpm: 84,
    stepsPerBeat: 2,
    play(step, at) {
      const n = LINE[step % LINE.length];
      if (step % 64 >= 32 || n < 0) return;
      sound.pluck(NOTES[n], { at, gain: 0.085 });
    },
  });
  return {
    thinking() {
      heat = 0;
      show.stop();
      think.start();
    },
    performing() {
      think.stop();
      show.start();
    },
    hotter() {
      heat++;
    },
    quiet() {
      show.stop();
      think.stop();
    },
  };
}
