/**
 * 把 CartPole 的四個連續數字各切成幾格，硬做一張 Q 表（02 那個迴圈，換成 CartPole）。
 *   const t = learnTable(8, seed);   // 8⁴ × 2 = 8,192 個數字，練 300 回合
 *   t.Q[t.at(state) * 2 + action]
 */
import { createRng } from '@/lib/kit/rng';
import { ANGLE_LIMIT, resetPole, stepPole, X_LIMIT, type Pole } from '../cartpole';

export const BINS = [2, 4, 6, 8, 10, 12, 16, 20, 24, 30];
/** 每種切法練 100 次（種子 1～100），平均撐幾步。單獨一次的運氣成分太大；rl.sim.test.ts 重算過 */
export const TYPICAL: Record<number, number> = { 2: 60, 4: 77, 6: 89, 8: 88, 10: 90, 12: 79, 16: 78, 20: 78, 24: 46, 30: 23 };
const FULL = 500;
/** 每個數字的範圍：位置、速度、角度、角速度。超出去的算在最邊邊那一格 */
const HI = [X_LIMIT, 3, ANGLE_LIMIT, 3.5];

export interface Table {
  bins: number;
  Q: Float32Array;
  /** 走過幾成的格子 */
  seen: number;
  visited: Uint8Array;
  at(s: Pole): number;
}

export const pick = (a: number, b: number): 0 | 1 => (b > a ? 1 : 0);

export const greedy = ({ Q, at }: Table) => (s: Pole) => pick(Q[at(s) * 2], Q[at(s) * 2 + 1]);

/** 20 回合的平均步數 */
export function average(policy: (s: Pole) => 0 | 1, seed: number, rounds = 20): number {
  const rng = createRng(seed);
  let total = 0;
  for (let i = 0; i < rounds; i++) {
    let s = resetPole(rng);
    for (let t = 1; t <= FULL; t++) {
      total++;
      const r = stepPole(s, policy(s));
      if (r.over) break;
      s = r.state;
    }
  }
  return total / rounds;
}

export function learnTable(bins: number, seed: number, { episodes = 300, alpha = 0.5, gamma = 0.99 } = {}): Table {
  const rng = createRng(seed);
  const Q = new Float32Array(bins ** 4 * 2);
  const visited = new Uint8Array(bins ** 4);
  const at = (s: Pole) => {
    let i = 0;
    for (let d = 0; d < 4; d++) i = i * bins + Math.max(0, Math.min(bins - 1, Math.floor(((s[d] + HI[d]) / (2 * HI[d])) * bins)));
    return i;
  };
  let epsilon = 1;
  let seen = 0;
  for (let ep = 0; ep < episodes; ep++) {
    let s = resetPole(rng);
    let c = at(s);
    for (let t = 0; t < FULL; t++) {
      if (!visited[c]) {
        visited[c] = 1;
        seen++;
      }
      const a = rng.chance(epsilon) ? (rng.int(0, 1) as 0 | 1) : pick(Q[c * 2], Q[c * 2 + 1]);
      const { state, over } = stepPole(s, a);
      const next = at(state);
      const target = 1 + (over ? 0 : gamma * Math.max(Q[next * 2], Q[next * 2 + 1]));
      Q[c * 2 + a] += alpha * (target - Q[c * 2 + a]);
      if (over) break;
      [s, c] = [state, next];
    }
    epsilon = Math.max(0.05, epsilon * 0.97); // 跟 notebook 的 DQN 用一樣的遞減
  }
  return { bins, Q, visited, seen: seen / visited.length, at };
}
