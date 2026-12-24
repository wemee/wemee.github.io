/** 全部是土裡會有的聲音：木頭鍵、往下鑽、從底下敲門、噗、鈴 */
import { sound } from '@/lib/kit';

export const key = (n: number) => sound.tone({ freq: 340 + n * 26, to: 220 + n * 16, type: 'triangle', attack: 0.001, release: 0.055, gain: 0.28, id: 'key', gap: 10 });

export const erase = () => sound.noise({ release: 0.05, gain: 0.12, filter: { type: 'bandpass', freq: 1600, q: 1.4 } });

export const drop = () => sound.sweep(880, 260, 0.22, { gain: 0.12, type: 'triangle' });

/** depth 0～1：越深越低、鑽越久 */
export function burrow(depth: number, seconds: number) {
  sound.thud({ freq: 150, gain: 0.45, release: 0.12 });
  sound.noise({ attack: 0.02, hold: seconds * 0.6, release: seconds * 0.4, gain: 0.2, filter: { freq: 1500, to: 260 - depth * 120, q: 0.8 } });
  sound.tone({ freq: 230 - depth * 110, to: 120 - depth * 50, delay: seconds, release: 0.16, gain: 0.4 });
}

/** 有人從地底下敲：叩叩 */
export function knock(times = 2, force = 0.6) {
  for (let i = 0; i < times; i++) {
    const delay = i * 0.17;
    sound.tone({ freq: 210, to: 95, delay, attack: 0.001, release: 0.09, gain: force, id: `knock${i}` });
    sound.noise({ delay, release: 0.035, gain: force * 0.5, filter: { type: 'bandpass', freq: 900, q: 2 }, id: `knuckle${i}` });
  }
}

export function pop(big = true) {
  sound.sweep(130, 880, 0.09, { gain: 0.5, type: 'triangle' });
  sound.noise({ release: 0.34, gain: 0.34, filter: { freq: 2600, to: 180 } });
  if (big) bell(0.12);
}

/** 廚房計時器那種鈴，路上要聽得到 */
export function bell(delay = 0) {
  for (let i = 0; i < 3; i++) {
    const at = delay + i * 0.26;
    sound.tone({ freq: 1568, delay: at, attack: 0.002, release: 0.9, gain: 0.34, id: `bell${i}` });
    sound.tone({ freq: 1568 * 2.76, delay: at, attack: 0.001, release: 0.35, gain: 0.12, id: `ting${i}` });
  }
}

/** 紅酒塞 */
export function pluck() {
  sound.sweep(240, 1150, 0.075, { gain: 0.4, type: 'triangle' });
  sound.noise({ release: 0.09, gain: 0.16, filter: { type: 'bandpass', freq: 1200, q: 0.9 } });
}

/** 拔的時候橡皮一樣的聲音；stretch 是拉多長 */
export const strain = (stretch: number) => sound.tone({ freq: 170 + stretch * 210, to: 190 + stretch * 240, type: 'triangle', release: 0.07, gain: 0.1, id: 'strain', gap: 70 });

/** 吵醒它 */
export const poke = (n: number) => sound.sweep(420 + n * 34, 640 + n * 40, 0.12, { gain: 0.14 });
