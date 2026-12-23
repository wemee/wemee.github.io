/**
 * 沒人伸手的時候，它自己示範的那一次。
 * 只用加減乘除算路徑：這是混沌系統，差一個位元結局就不同，sin 在每個瀏覽器的最後一位不保證一樣。
 */
import type { Hand, Tape } from './Night';

/** 開場後第幾格、手在哪 */
export type Key = [tick: number, x: number, y: number];

/** 示範的手。這條路線是配著這個重量挑的，要改就兩個一起重挑 */
const MASS = 0.25;

const PATH: Key[] = [
  [0, 1.9, 0.75],
  [55, 0.85, -0.27],
  [115, -0.25, -0.33],
  [175, -0.32, -0.07],
  [235, -0.48, 0.47],
];

export function demoTape(start: number, path: Key[] = PATH): Tape {
  const hands: (Hand | undefined)[] = [];
  const end = path[path.length - 1][0];
  for (let k = 1; k < path.length; k++) {
    const [t0, x0, y0] = path[k - 1];
    const [t1, x1, y1] = path[k];
    for (let t = t0; t < t1; t++) {
      const f = (t - t0) / (t1 - t0);
      const e = f * f * (3 - 2 * f);
      const mass = MASS * Math.min(1, t / 24, (end - t) / 12);
      hands[start + t] = { x: x0 + (x1 - x0) * e, y: y0 + (y1 - y0) * e, mass };
    }
  }
  return { hands, throws: [] };
}
