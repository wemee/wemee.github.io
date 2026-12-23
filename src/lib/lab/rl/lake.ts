/**
 * FrozenLake-v1（4×4）與 Q-learning，規則和 gymnasium 一樣。
 *   const { Q, firstWin } = learn({ episodes: 200, gamma: 0.95, alpha: 0.8, slippery: false, seed: 7 });
 *   winRate(Q, false)   照這張表走，100 步內走到終點的機率（精確值，不是抽樣）
 */
import { createRng, type Rng } from '@/lib/kit/rng';

export const MAP = ['SFFF', 'FHFH', 'FFFH', 'HFFG'].join('');
export const N = 4;
export const GOAL = 15;
/** 動作編號和 gymnasium 一樣：0 左、1 下、2 右、3 上 */
export const MOVES = [[-1, 0], [0, 1], [1, 0], [0, -1]] as const;
/** gymnasium 給這張地圖的步數上限 */
export const LIMIT = 100;

export const isHole = (s: number) => MAP[s] === 'H';
export const isOver = (s: number) => MAP[s] === 'H' || MAP[s] === 'G';

/** 往這個方向走一格會到哪；撞牆就留在原地 */
export function move(s: number, a: number): number {
  const x = Math.max(0, Math.min(N - 1, (s % N) + MOVES[a][0]));
  const y = Math.max(0, Math.min(N - 1, Math.floor(s / N) + MOVES[a][1]));
  return y * N + x;
}

/** 打滑時，三分之一照你說的走，三分之二往兩邊滑，不會倒退 */
export const outcomes = (a: number, slippery: boolean) => (slippery ? [(a + 3) % 4, a, (a + 1) % 4] : [a]);

export const step = (s: number, a: number, slippery: boolean, rng: Rng) => move(s, slippery ? rng.pick(outcomes(a, true)) : a);

/** np.argmax：一樣大就挑編號最小的，所以全是 0 的時候永遠往左撞牆 */
export const argmax = (Q: ArrayLike<number>, s: number) => {
  let best = 0;
  for (let a = 1; a < 4; a++) if (Q[s * 4 + a] > Q[s * 4 + best]) best = a;
  return best;
};
export const value = (Q: ArrayLike<number>, s: number) => Q[s * 4 + argmax(Q, s)];

export interface Lesson {
  episodes: number;
  gamma: number;
  slippery: boolean;
  alpha?: number;
  seed?: number;
}

/** notebook 的那個迴圈：epsilon 從 1 開始每回合乘 0.999，最低 0.05。each 在每回合結束後收到目前的表 */
export function learn({ episodes, gamma, slippery, alpha = 0.8, seed = 1 }: Lesson, each?: (ep: number, Q: Float64Array) => void) {
  const rng = createRng(seed);
  const Q = new Float64Array(16 * 4);
  let epsilon = 1;
  /** 第幾回合第一次走到終點 */
  let firstWin: number | null = null;
  let wins = 0;
  for (let ep = 1; ep <= episodes; ep++) {
    let s = 0;
    for (let t = 0; t < LIMIT && !isOver(s); t++) {
      const a = rng.next() < epsilon ? rng.int(0, 3) : argmax(Q, s);
      const s2 = step(s, a, slippery, rng);
      const r = s2 === GOAL ? 1 : 0;
      Q[s * 4 + a] += alpha * (r + gamma * value(Q, s2) - Q[s * 4 + a]);
      s = s2;
    }
    if (s === GOAL) {
      wins++;
      firstWin ??= ep;
    }
    epsilon = Math.max(0.05, epsilon * 0.999);
    each?.(ep, Q);
  }
  return { Q, firstWin, wins, epsilon };
}

/** 從 s 出發，每一步都挑 Q 最大的動作，100 步內走到終點的機率 */
export function winRate(Q: ArrayLike<number>, slippery: boolean, from = 0): number {
  let p = new Float64Array(16);
  p[from] = 1;
  let won = 0;
  for (let t = 0; t < LIMIT; t++) {
    const next = new Float64Array(16);
    for (let s = 0; s < 16; s++) {
      if (!p[s] || isOver(s)) continue;
      const ways = outcomes(argmax(Q, s), slippery);
      for (const a of ways) next[move(s, a)] += p[s] / ways.length;
    }
    won += next[GOAL];
    next[GOAL] = 0;
    p = next;
  }
  return won;
}

/** 照著這張表，從 s 一路走下去（不打滑）。走到底、掉洞或開始繞圈就停 */
export function route(Q: ArrayLike<number>, from = 0): number[] {
  const path = [from];
  while (!isOver(path.at(-1)!)) {
    const next = move(path.at(-1)!, argmax(Q, path.at(-1)!));
    if (path.includes(next)) break;
    path.push(next);
  }
  return path;
}
