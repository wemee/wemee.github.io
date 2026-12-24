/**
 * 瀏覽器裡當場訓練的 PPO，演算法與超參數照 stable-baselines3 的預設值，只有網路縮小。
 *   const ppo = new PPO({ inputs: 3, actions: 3, hidden: 32, rng });
 *   for (const _ of ppo.train(2048, world)) await frame();   // 收 2048 步、更新十輪；每做一小批就停下來喘口氣
 *   ppo.best(obs);                 // model.predict(obs, deterministic=True)
 */
import type { Rng } from '@/lib/kit/rng';

/** 兩層 tanh 的小網路，參數攤平成一條 */
export class Net {
  readonly w: Float32Array;
  /** 累積的梯度，update 之後歸零 */
  readonly grad: Float32Array;
  private readonly m: Float32Array;
  private readonly v: Float32Array;
  private t = 0;
  private readonly at: number[] = [];
  private readonly acts: Float32Array[];
  private readonly errs: Float32Array[];

  constructor(readonly sizes: number[], rng: Rng, outGain: number) {
    let n = 0;
    for (let l = 0; l + 1 < sizes.length; l++) {
      this.at.push(n);
      n += (sizes[l] + 1) * sizes[l + 1];
    }
    [this.w, this.grad, this.m, this.v] = [0, 0, 0, 0].map(() => new Float32Array(n)) as [Float32Array, Float32Array, Float32Array, Float32Array];
    this.acts = sizes.map((s) => new Float32Array(s));
    this.errs = sizes.map((s) => new Float32Array(s));
    // SB3 用正交初始化；小網路用同樣大小的常態亂數就夠像了
    for (let l = 0; l + 1 < sizes.length; l++) {
      const gain = l + 2 === sizes.length ? outGain : Math.SQRT2;
      const sd = gain / Math.sqrt(Math.max(sizes[l], sizes[l + 1]));
      for (let k = 0; k < sizes[l] * sizes[l + 1]; k++) this.w[this.at[l] + k] = rng.gauss(0, sd);
    }
  }

  get count() {
    return this.w.length;
  }

  /** 回傳的陣列會重複使用，要留就自己複製 */
  forward(x: ArrayLike<number>): Float32Array {
    const { sizes, acts, at, w } = this;
    acts[0].set(x);
    for (let l = 0; l + 1 < sizes.length; l++) {
      const [n, m] = [sizes[l], sizes[l + 1]];
      const last = l + 2 === sizes.length;
      for (let j = 0, k = at[l]; j < m; j++) {
        let sum = w[at[l] + n * m + j];
        for (let i = 0; i < n; i++) sum += w[k++] * acts[l][i];
        acts[l + 1][j] = last ? sum : Math.tanh(sum);
      }
    }
    return acts[sizes.length - 1];
  }

  /** 緊接在 forward 之後叫：out 是 loss 對輸出的導數，梯度累加起來 */
  backward(out: ArrayLike<number>) {
    const { sizes, acts, errs, at, w, grad: g } = this;
    const L = sizes.length - 1;
    errs[L].set(out);
    for (let l = L - 1; l >= 0; l--) {
      const [n, m] = [sizes[l], sizes[l + 1]];
      errs[l].fill(0);
      for (let j = 0, k = at[l]; j < m; j++) {
        const e = errs[l + 1][j];
        g[at[l] + n * m + j] += e;
        for (let i = 0; i < n; i++, k++) {
          g[k] += e * acts[l][i];
          errs[l][i] += e * w[k];
        }
      }
      if (l) for (let i = 0; i < n; i++) errs[l][i] *= 1 - acts[l][i] ** 2;
    }
  }

  squares = () => this.grad.reduce((s, x) => s + x * x, 0);

  /** Adam；scale 是梯度裁剪的倍率 */
  update(lr: number, scale: number) {
    const { w, grad: g, m, v } = this;
    this.t++;
    const [a, b] = [1 - 0.9 ** this.t, 1 - 0.999 ** this.t];
    for (let i = 0; i < w.length; i++) {
      const x = g[i] * scale;
      m[i] += 0.1 * (x - m[i]);
      v[i] += 0.001 * (x * x - v[i]);
      w[i] -= (lr * (m[i] / a)) / (Math.sqrt(v[i] / b) + 1e-5);
      g[i] = 0;
    }
  }
}

export function softmax(z: ArrayLike<number>, out = new Float32Array(z.length)): Float32Array {
  let top = -Infinity;
  for (let i = 0; i < z.length; i++) top = Math.max(top, z[i]);
  let sum = 0;
  for (let i = 0; i < z.length; i++) sum += out[i] = Math.exp(z[i] - top);
  for (let i = 0; i < z.length; i++) out[i] /= sum;
  return out;
}

/** 訓練場。step 回傳這一步的獎勵，並把新的觀察寫進 obs；cut 是 TimeLimit 到了 */
export interface World {
  obs: Float32Array;
  step(action: number): { reward: number; cut: boolean };
}

export class PPO {
  readonly actor: Net;
  readonly critic: Net;
  private readonly rng: Rng;
  private readonly actions: number;

  constructor({ inputs, actions, hidden, rng }: { inputs: number; actions: number; hidden: number; rng: Rng }) {
    this.rng = rng;
    this.actions = actions;
    this.actor = new Net([inputs, hidden, hidden, actions], rng, 0.01);
    this.critic = new Net([inputs, hidden, hidden, 1], rng, 1);
  }

  best(obs: ArrayLike<number>): number {
    const z = this.actor.forward(obs);
    let top = 0;
    for (let a = 1; a < z.length; a++) if (z[a] > z[top]) top = a;
    return top;
  }

  private sample(p: Float32Array): number {
    let u = this.rng.next();
    for (let a = 0; a < p.length; a++) if ((u -= p[a]) < 0) return a;
    return p.length - 1;
  }

  /** 收 steps 步，再把這些步拿來更新十輪。每 64 步讓出一次，畫面才不會卡住 */
  *train(steps: number, world: World, { lr = 3e-4, gamma = 0.99, lambda = 0.95, clip = 0.2, epochs = 10, batch = 64 } = {}): Generator<void> {
    const { actor, critic, rng, actions } = this;
    const n = world.obs.length;
    const obs = new Float32Array(steps * n);
    const act = new Uint8Array(steps);
    const [rew, val, logp, adv] = [0, 0, 0, 0].map(() => new Float32Array(steps));
    const cut = new Uint8Array(steps);
    const p = new Float32Array(actions);
    for (let t = 0; t < steps; t++) {
      obs.set(world.obs, t * n);
      softmax(actor.forward(world.obs), p);
      const a = (act[t] = this.sample(p));
      logp[t] = Math.log(p[a]);
      val[t] = critic.forward(world.obs)[0];
      const { reward, cut: over } = world.step(a);
      rew[t] = reward;
      cut[t] = over ? 1 : 0;
      // TimeLimit 到了不是遊戲結束，後面本來還有分數，要補回去（SB3 也這樣做）
      if (over) rew[t] += gamma * critic.forward(world.obs)[0];
      if (t % 64 === 63) yield;
    }
    let next = critic.forward(world.obs)[0];
    for (let t = steps - 1, a = 0; t >= 0; t--) {
      const delta = rew[t] + (cut[t] ? 0 : gamma * next) - val[t];
      adv[t] = a = delta + (cut[t] ? 0 : gamma * lambda * a);
      next = val[t];
    }

    const order = Array.from({ length: steps }, (_, i) => i);
    const dz = new Float32Array(actions);
    for (let e = 0; e < epochs; e++) {
      for (let i = steps - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [order[i], order[j]] = [order[j], order[i]];
      }
      for (let b = 0; b < steps; b += batch) {
        const pack = order.slice(b, b + batch);
        const mean = pack.reduce((s, t) => s + adv[t], 0) / pack.length;
        const sd = Math.sqrt(pack.reduce((s, t) => s + (adv[t] - mean) ** 2, 0) / Math.max(1, pack.length - 1)) + 1e-8;
        for (const t of pack) {
          const x = obs.subarray(t * n, t * n + n);
          softmax(actor.forward(x), p);
          const good = (adv[t] - mean) / sd;
          const ratio = p[act[t]] / Math.exp(logp[t]);
          // 護欄：這一步已經偏離舊策略 20% 以上、還想往同一邊推，就不推了
          const stop = good > 0 ? ratio > 1 + clip : ratio < 1 - clip;
          const push = stop ? 0 : (-good * ratio) / pack.length;
          for (let a = 0; a < actions; a++) dz[a] = push * ((a === act[t] ? 1 : 0) - p[a]);
          actor.backward(dz);
          const v = critic.forward(x)[0];
          critic.backward([(v - (adv[t] + val[t])) / pack.length]); // vf_coef 0.5 × 平方的導數 2
        }
        const norm = Math.sqrt(actor.squares() + critic.squares());
        const scale = Math.min(1, 0.5 / (norm + 1e-6));
        actor.update(lr, scale);
        critic.update(lr, scale);
        yield;
      }
    }
  }
}
