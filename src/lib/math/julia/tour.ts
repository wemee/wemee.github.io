/**
 * 沒人碰的時候，火柴自己走。沿著主心形的邊緣進進出出，每一站先連著、再走出去碎掉、再走回來。
 * 角度都挑過：要避開掛在邊上的小圓，不然走出去還是在黑色裡。test 守著每一站的內外。
 */
import { cardioid, type C } from './plane';

/** [走幾秒到這裡, 繞了幾圈, 離中心多遠（1 是邊緣）, 在這裡時圖碎了沒] */
export const STOPS: [seconds: number, turn: number, r: number, dust?: boolean][] = [
  [0, 0.296, 0.84, false],
  [3.4, 0.298, 1.06, true],
  [3, 0.302, 1.075, true],
  [1.8, 0.304, 0.93, false],
  // 1/3 那顆小圓：走出心形還是連著，三片一束的兔子
  [2.8, 1 / 3, 0.94, false],
  [2.4, 1 / 3, 1.112, false],
  [2.6, 1 / 3, 1.112, false],
  [2.4, 1 / 3, 0.94, false],
  [2.6, 0.38, 0.95, false],
  [2.6, 0.382, 1.05, true],
  [3, 0.386, 1.06, true],
  // 2/5 那顆：五片一束
  [2, 0.4, 0.95, false],
  [2.2, 0.4, 1.045, false],
  [2.6, 0.4, 1.045, false],
  [2.2, 0.4, 0.95, false],
  [2.4, 0.436, 0.95, false],
  [2.6, 0.438, 1.05, true],
  [3, 0.442, 1.045, true],
  [2, 0.45, 0.93, false],
  // 左邊那顆大圓
  [3, 0.5, 0.94, false],
  [3, 0.5, 1.236, false],
  [2.6, 0.5, 1.236, false],
  [2.8, 0.5, 0.94, false],
  [3.6, 0.616, 0.95, false],
  [2.4, 0.619, 1.045, true],
  [3, 0.622, 1.06, true],
  [2, 0.63, 0.9, false],
  [3, 0.698, 0.94, false],
  [2.4, 0.7, 1.05, true],
  [3, 0.7, 1.05, true],
  [2, 0.71, 0.92, false],
  [3, 0.774, 0.92, false],
  [2.6, 0.778, 1.07, true],
  [3, 0.782, 1.07, true],
  [2, 0.79, 0.9, false],
  [5.4, 1.076, 0.92, false],
  [2.4, 1.08, 1.06, true],
  [2.6, 1.084, 1.07, true],
  [2, 1.09, 0.9, false],
  [6, 1.296, 0.84, false],
];

/** 每一站在第幾秒 */
export const TIMES = STOPS.reduce<number[]>((all, [seconds]) => [...all, (all.at(-1) ?? 0) + seconds], []);
export const LAP = TIMES.at(-1)!;

export function tour(time: number): C {
  const t = ((time % LAP) + LAP) % LAP;
  const i = Math.max(1, TIMES.findIndex((at) => at > t));
  const [, turnA, rA] = STOPS[i - 1];
  const [seconds, turnB, rB] = STOPS[i];
  const u = (t - TIMES[i - 1]) / seconds;
  const s = u * u * (3 - 2 * u);
  return cardioid(2 * Math.PI * (turnA + (turnB - turnA) * s), rA + (rB - rA) * s);
}
