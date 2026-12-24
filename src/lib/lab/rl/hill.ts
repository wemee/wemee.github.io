/**
 * MountainCar-v0（物理和 gymnasium 一樣）與價值迭代。
 *   const plan = solve({ bonus: 2, diff: false });          // 這種獎勵底下的最佳策略，要算零點幾秒
 *   const policy = unfold(PLANS[2]);                       // 先算好的那幾份，見 plans.ts
 *   const { path, reached, score } = drive(policy, { bonus: 2, diff: false });
 */
export type Car = [position: number, velocity: number];

export const LEFT = -1.2;
export const RIGHT = 0.6;
export const GOAL = 0.5;
export const FAST = 0.07;
/** gymnasium 給的步數上限 */
export const LIMIT = 200;
export const GAMMA = 0.99;

/** 山的形狀，gymnasium 畫圖用的同一條 */
export const height = (p: number) => Math.sin(3 * p) * 0.45 + 0.55;

/** action：0 往左踩、1 不踩、2 往右踩 */
export function stepCar([p, v]: Car, action: number): { state: Car; over: boolean } {
  let v2 = v + (action - 1) * 0.001 - 0.0025 * Math.cos(3 * p);
  v2 = Math.max(-FAST, Math.min(FAST, v2));
  const p2 = Math.max(LEFT, Math.min(RIGHT, p + v2));
  if (p2 === LEFT && v2 < 0) v2 = 0;
  return { state: [p2, v2], over: p2 >= GOAL && v2 >= 0 };
}

export interface Reward {
  /** 中途獎勵乘幾倍 */
  bonus: number;
  /** false：離旗子近就給（position + 0.5）；true：比上一步近才給（γ·position − before） */
  diff: boolean;
}

export const shaping = (from: number, to: number, { bonus, diff }: Reward) => bonus * (diff ? GAMMA * to - from : to + 0.5);

const P = 121;
const V = 81;
const at = (p: number, v: number) => [((p - LEFT) / (RIGHT - LEFT)) * (P - 1), ((v + FAST) / (2 * FAST)) * (V - 1)] as const;

/** 每一格每個動作會走到哪、內插的權重。物理不變，只算一次 */
let moves: { to: Int32Array; w: Float32Array; pos: Float32Array; over: Uint8Array } | undefined;
function table() {
  if (moves) return moves;
  const n = P * V * 3;
  moves = { to: new Int32Array(n), w: new Float32Array(n * 2), pos: new Float32Array(n), over: new Uint8Array(n) };
  for (let i = 0; i < P; i++) {
    for (let j = 0; j < V; j++) {
      const p = LEFT + (i / (P - 1)) * (RIGHT - LEFT);
      const v = -FAST + (j / (V - 1)) * 2 * FAST;
      for (let a = 0; a < 3; a++) {
        const k = (i * V + j) * 3 + a;
        const { state, over } = stepCar([p, v], a);
        const [x, y] = at(...state);
        const x0 = Math.min(P - 2, Math.floor(x));
        const y0 = Math.min(V - 2, Math.floor(y));
        moves.to[k] = x0 * V + y0;
        moves.w[k * 2] = x - x0;
        moves.w[k * 2 + 1] = y - y0;
        moves.pos[k] = state[0];
        moves.over[k] = over ? 1 : 0;
      }
    }
  }
  return moves;
}

const blend = (U: Float32Array, k: number, u: number, w: number) =>
  (U[k] * (1 - w) + U[k + 1] * w) * (1 - u) + (U[k + V] * (1 - w) + U[k + V + 1] * w) * u;

export interface Plan {
  U: Float32Array;
  reward: Reward;
  sweeps: number;
}

/** 價值迭代：一直掃到分數不再變。站上終點就結束，後面沒有分數可拿 */
export function solve(reward: Reward, from?: Float32Array, tolerance = 1e-3): Plan {
  const m = table();
  const U = from ? Float32Array.from(from) : new Float32Array(P * V);
  let sweeps = 0;
  for (let gap = 1; gap > tolerance && sweeps < 3000; sweeps++) {
    gap = 0;
    // 來回掃，分數傳得比較快
    for (let n = 0; n < P * V; n++) {
      const s = sweeps % 2 ? n : P * V - 1 - n;
      const p = LEFT + (Math.floor(s / V) / (P - 1)) * (RIGHT - LEFT);
      let best = -Infinity;
      for (let a = 0; a < 3; a++) {
        const k = s * 3 + a;
        const q = -1 + shaping(p, m.pos[k], reward) + (m.over[k] ? 0 : GAMMA * blend(U, m.to[k], m.w[k * 2], m.w[k * 2 + 1]));
        if (q > best) best = q;
      }
      gap = Math.max(gap, Math.abs(best - U[s]));
      U[s] = best;
    }
  }
  return { U, reward, sweeps };
}

/** 往前看一步，挑分數最高的動作 */
export function decide({ U, reward }: Plan, s: Car): number {
  let best = 1;
  let top = -Infinity;
  for (let a = 0; a < 3; a++) {
    const { state, over } = stepCar(s, a);
    const [x, y] = at(...state);
    const x0 = Math.min(P - 2, Math.floor(x));
    const y0 = Math.min(V - 2, Math.floor(y));
    const q = -1 + shaping(s[0], state[0], reward) + (over ? 0 : GAMMA * blend(U, x0 * V + y0, x - x0, y - y0));
    if (q > top + 1e-9) [best, top] = [a, q];
  }
  return best;
}

/** 策略攤成一張圖：每一格（位置 × 速度）踩哪邊。壓成「動作＋連續幾格」的字串，存進 plans.ts */
export function flatten(plan: Plan): string {
  let out = '';
  let last = -1;
  let run = 0;
  for (let s = 0; s <= P * V; s++) {
    const a = s === P * V ? -1 : decide(plan, [LEFT + (Math.floor(s / V) / (P - 1)) * (RIGHT - LEFT), -FAST + ((s % V) / (V - 1)) * 2 * FAST]);
    if (a === last) run++;
    else {
      if (run) out += 'LNR'[last] + run.toString(36);
      [last, run] = [a, 1];
    }
  }
  return out;
}

export type Policy = (s: Car) => number;

/** 把 flatten 的字串變回策略，查最近的那一格 */
export function unfold(text: string): Policy {
  const map = new Uint8Array(P * V);
  let i = 0;
  for (const [, a, n] of text.matchAll(/([LNR])([0-9a-z]+)/g)) {
    const run = parseInt(n, 36);
    map.fill('LNR'.indexOf(a), i, i + run);
    i += run;
  }
  if (i !== P * V) throw new Error('策略圖的格數不對');
  return (s) => {
    const [x, y] = at(...s);
    return map[Math.round(x) * V + Math.round(y)];
  };
}

/** 照策略開一回合，順便用 reward 算總分（不打折，跟 notebook 印的一樣） */
export function drive(policy: Policy, reward: Reward, start = -0.5) {
  let s: Car = [start, 0];
  const path: Car[] = [s];
  let over = false;
  let score = 0;
  while (path.length <= LIMIT && !over) {
    const next = stepCar(s, policy(s));
    score += -1 + shaping(s[0], next.state[0], reward);
    s = next.state;
    over = next.over;
    path.push(s);
  }
  return { path, reached: over, steps: path.length - 1, score };
}
