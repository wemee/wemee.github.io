/**
 * 平面版的擴散：一張「圖」只有兩個數字，也就是平面上的一個點；整個資料集排起來是一張笑臉。
 * 點這麼少，最好的去噪器有精確公式，不必訓練，可以拿來看清楚取樣走的路。
 */
import { createRng } from '@/lib/kit/rng';
import { schedule } from '../diffusion';

const TAU = Math.PI * 2;
/** 每個點附近還是有一點厚度，資料才不會只是一串數字 */
const FUZZ = 0.025;

/** 笑臉上的點，平均是 0、兩軸的平均平方是 1（跟標準高斯一樣大，雜訊才蓋得住） */
export const FACE: Float64Array = (() => {
  const p: number[] = [];
  const arc = (n: number, cx: number, cy: number, r: number, a: number, b: number, ry = r) => {
    for (let i = 0; i < n; i++) {
      const t = a + ((b - a) * (i + 0.5)) / n;
      p.push(cx + Math.cos(t) * r, cy + Math.sin(t) * ry);
    }
  };
  arc(150, 0, 0, 1, 0, TAU);
  for (const x of [-0.36, 0.36]) {
    arc(12, x, 0.3, 0.03, 0, TAU, 0.07);
    arc(16, x, 0.3, 0.07, 0, TAU, 0.15);
  }
  arc(62, 0, -0.02, 0.6, TAU * 0.545, TAU * 0.955);
  const n = p.length / 2;
  const mean = [0, 1].map((k) => p.reduce((s, v, i) => s + (i % 2 === k ? v : 0), 0) / n);
  const size = Math.sqrt(p.reduce((s, v, i) => s + (v - mean[i % 2]) ** 2, 0) / p.length);
  return Float64Array.from(p, (v, i) => (v - mean[i % 2]) / size);
})();

/** 臉的半徑，畫圖時拿來算比例 */
export const FACE_RADIUS = Math.max(...Array.from({ length: 150 }, (_, i) => Math.abs(FACE[i * 2])));

/** E[x0 | xt]：離哪些點近，就照機率平均 */
export function guess(x: number, y: number, ab: number): [number, number] {
  const a = Math.sqrt(ab);
  const v = 1 - ab + ab * FUZZ * FUZZ;
  let top = Infinity;
  for (let k = 0; k < FACE.length; k += 2) top = Math.min(top, (x - a * FACE[k]) ** 2 + (y - a * FACE[k + 1]) ** 2);
  let sum = 0;
  let mx = 0;
  let my = 0;
  for (let k = 0; k < FACE.length; k += 2) {
    const d = (x - a * FACE[k]) ** 2 + (y - a * FACE[k + 1]) ** 2 - top;
    if (d > 36 * v) continue;
    const w = Math.exp(-d / (2 * v));
    sum += w;
    mx += w * FACE[k];
    my += w * FACE[k + 1];
  }
  mx /= sum;
  my /= sum;
  const pull = (a * FUZZ * FUZZ) / v;
  return [mx + pull * (x - a * mx), my + pull * (y - a * my)];
}

export const T = 200;
/** notebook 的那條：步數剩五分之一，每步就加五倍，走到底才是純雪花 */
const ALPHABARS = schedule(T, 5e-4, 0.1);

/** torch.linspace(T - 1, 0, steps).long()：小數直接砍掉 */
export const sequence = (steps: number): number[] =>
  Array.from({ length: steps }, (_, j) => (steps === 1 ? T - 1 : Math.trunc(T - 1 - ((T - 1) * j) / (steps - 1))));

/** 起點固定：換步數、換取樣法，比的才是同一批雪花 */
export const start = (n: number, seed: number | string = 'face'): Float64Array => {
  const rng = createRng(seed);
  return Float64Array.from({ length: n * 2 }, () => rng.gauss());
};

export interface Run {
  readonly steps: number;
  /** 每一站的時間 0～1，第一站是純雜訊 */
  at: number[];
  /** 每一站所有點的座標 [x, y, x, y, …] */
  stops: Float64Array[];
  readonly done: boolean;
  /** 往前走一步，也就是叫一次模型 */
  step(): void;
}

/**
 * notebook 的 ddim_sample，換成平面上的點。
 * jitter 是 DDIM 論文裡的 η = 1：每一步把 eps 的一部分換成新的雜訊，總量不變；走滿 200 步就是 DDPM。
 */
export function sampler(from: Float64Array, steps: number, jitter: boolean, seed: number | string = 'jitter'): Run {
  const rng = createRng(seed);
  const seq = sequence(steps);
  const run: Run = {
    steps,
    at: [0],
    stops: [from],
    get done() {
      return run.stops.length > steps;
    },
    step() {
      const j = run.stops.length - 1;
      if (j >= steps) return;
      const last = j === steps - 1;
      const x = run.stops[j];
      const ab = ALPHABARS[seq[j]];
      const next = last ? 1 : ALPHABARS[seq[j + 1]];
      const fresh = jitter && !last ? Math.sqrt((1 - ab / next) / (1 - ab)) : 0;
      const keep = Math.sqrt(1 - fresh * fresh);
      const to = new Float64Array(x.length);
      for (let k = 0; k < x.length; k += 2) {
        const x0 = guess(x[k], x[k + 1], ab);
        for (let d = 0; d < 2; d++) {
          let eps = (x[k + d] - Math.sqrt(ab) * x0[d]) / Math.sqrt(1 - ab);
          if (fresh) eps = keep * eps + fresh * rng.gauss();
          to[k + d] = Math.sqrt(next) * x0[d] + Math.sqrt(1 - next) * eps;
        }
      }
      run.stops.push(to);
      run.at.push(last ? 1 : 1 - seq[j + 1] / (T - 1));
    },
  };
  return run;
}

/** 一口氣走完，回傳落點 */
export function sample(from: Float64Array, steps: number, jitter: boolean, seed?: number | string): Float64Array {
  const run = sampler(from, steps, jitter, seed);
  while (!run.done) run.step();
  return run.stops[steps];
}

/** 離笑臉多遠：平均每個點到最近那個資料點的距離 */
export const miss = (p: Float64Array): number => {
  let sum = 0;
  for (let k = 0; k < p.length; k += 2) {
    let best = Infinity;
    for (let m = 0; m < FACE.length; m += 2) best = Math.min(best, (p[k] - FACE[m]) ** 2 + (p[k + 1] - FACE[m + 1]) ** 2);
    sum += Math.sqrt(best);
  }
  return sum / (p.length / 2);
};
