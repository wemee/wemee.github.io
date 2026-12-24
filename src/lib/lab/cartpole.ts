/**
 * CartPole-v1，和 gymnasium 同一組常數、同一種積分法。rl 那一軌都可以拿去用。
 *   let s = resetPole(rng);  const { state, over } = stepPole(s, action);   // action：0 往左推、1 往右推
 */
import type { Rng } from '@/lib/kit/rng';

/** [車的位置, 車速, 桿子角度（弧度）, 角速度] */
export type Pole = [x: number, v: number, angle: number, spin: number];

const GRAVITY = 9.8;
const POLE = 0.1;
const TOTAL = 1.1;
const HALF = 0.5;
const FORCE = 10;
const TAU = 0.02;
export const X_LIMIT = 2.4;
export const ANGLE_LIMIT = (12 * 2 * Math.PI) / 360;

export const resetPole = (rng: Rng): Pole => [0, 0, 0, 0].map(() => rng.range(-0.05, 0.05)) as Pole;

export function stepPole([x, v, a, w]: Pole, action: 0 | 1): { state: Pole; over: boolean } {
  const force = action ? FORCE : -FORCE;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const temp = (force + POLE * HALF * w * w * sin) / TOTAL;
  const aa = (GRAVITY * sin - cos * temp) / (HALF * (4 / 3 - (POLE * cos * cos) / TOTAL));
  const xa = temp - (POLE * HALF * aa * cos) / TOTAL;
  const state: Pole = [x + TAU * v, v + TAU * xa, a + TAU * w, w + TAU * aa];
  return { state, over: Math.abs(state[0]) > X_LIMIT || Math.abs(state[2]) > ANGLE_LIMIT };
}

/** 四個權重的線性策略：觀察值乘權重加起來，正的往右推 */
export const linearPolicy = (weights: number[]) => (s: Pole): 0 | 1 => (s.reduce((sum, v, i) => sum + v * weights[i], 0) > 0 ? 1 : 0);
