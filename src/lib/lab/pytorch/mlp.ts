/**
 * 一個真的會學的小網路：nn.Linear、ReLU、CrossEntropyLoss、Adam，全批次。
 * 亂數與公式照 PyTorch，pytorch.test.ts 驗過梯度與參數量。
 *   const net = new Mlp([2, 16, 16, 2], 0);
 *   net.zeroGrad(); const loss = net.loss(X, y); net.backward(); net.step(0.05);
 */
import { manualSeed } from '../torch';

export class Mlp {
  readonly sizes: number[];
  /** 每個隱藏層後面有沒有 torch.relu */
  relu: boolean[];
  /** W[l] 的形狀是 (出, 進)，跟 nn.Linear.weight 一樣 */
  readonly W: Float64Array[] = [];
  readonly B: Float64Array[] = [];
  readonly gW: Float64Array[];
  readonly gB: Float64Array[];
  private readonly adam: { p: Float64Array; g: Float64Array; m: Float64Array; v: Float64Array }[];
  private t = 0;
  private acts: Float64Array[] = [];
  private prob = new Float64Array(0);
  private y: ArrayLike<number> = [];

  constructor(sizes: number[], seed: number, relu: boolean[] = sizes.slice(2).map(() => true)) {
    this.sizes = sizes;
    this.relu = relu;
    const rng = manualSeed(seed);
    for (let l = 0; l + 1 < sizes.length; l++) {
      const [into, out] = [sizes[l], sizes[l + 1]];
      this.W.push(rng.linear(into, out).data);
      const bound = 1 / Math.sqrt(into);
      this.B.push(Float64Array.from({ length: out }, () => rng.rand() * 2 * bound - bound));
    }
    const like = (a: Float64Array) => new Float64Array(a.length);
    this.gW = this.W.map(like);
    this.gB = this.B.map(like);
    this.adam = [
      ...this.W.map((p, l) => ({ p, g: this.gW[l], m: like(p), v: like(p) })),
      ...this.B.map((p, l) => ({ p, g: this.gB[l], m: like(p), v: like(p) })),
    ];
  }

  get params(): number {
    return this.W.reduce((n, w) => n + w.length, 0) + this.B.reduce((n, b) => n + b.length, 0);
  }

  /** x 是 n 筆排成一長條。回傳 logits。隨時可以叫，不會弄亂正在訓練的東西 */
  forward(x: Float64Array): Float64Array {
    return this.pass(x).at(-1)!;
  }

  /** 每一層的輸出，第一個是 x 自己 */
  private pass(x: Float64Array): Float64Array[] {
    const n = x.length / this.sizes[0];
    const acts = [x];
    for (let l = 0; l < this.W.length; l++) {
      const [into, out] = [this.sizes[l], this.sizes[l + 1]];
      const [a, w, b] = [acts[l], this.W[l], this.B[l]];
      const z = new Float64Array(n * out);
      const bend = l < this.W.length - 1 && this.relu[l];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < out; j++) {
          let s = b[j];
          for (let k = 0; k < into; k++) s += w[j * into + k] * a[i * into + k];
          z[i * out + j] = bend && s < 0 ? 0 : s;
        }
      }
      acts.push(z);
    }
    return acts;
  }

  /** CrossEntropyLoss()(model(x), y)。中間的結果留著給 backward 用 */
  loss(x: Float64Array, y: ArrayLike<number>): number {
    this.acts = this.pass(x);
    const z = this.acts.at(-1)!;
    const k = this.sizes[this.sizes.length - 1];
    const n = z.length / k;
    this.y = y;
    this.prob = new Float64Array(z.length);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      let top = -Infinity;
      for (let j = 0; j < k; j++) top = Math.max(top, z[i * k + j]);
      let all = 0;
      for (let j = 0; j < k; j++) all += this.prob[i * k + j] = Math.exp(z[i * k + j] - top);
      for (let j = 0; j < k; j++) this.prob[i * k + j] /= all;
      sum += top - z[i * k + y[i]] + Math.log(all);
    }
    return sum / n;
  }

  /** loss.backward()：梯度加到 g 上，不會先清掉 */
  backward(): void {
    const k = this.sizes[this.sizes.length - 1];
    const n = this.prob.length / k;
    let d = this.prob.map((p, i) => (p - (this.y[Math.floor(i / k)] === i % k ? 1 : 0)) / n);
    for (let l = this.W.length - 1; l >= 0; l--) {
      const [into, out] = [this.sizes[l], this.sizes[l + 1]];
      const [a, w, gw, gb] = [this.acts[l], this.W[l], this.gW[l], this.gB[l]];
      const back = new Float64Array(n * into);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < out; j++) {
          const e = d[i * out + j];
          if (!e) continue;
          gb[j] += e;
          for (let q = 0; q < into; q++) {
            gw[j * into + q] += e * a[i * into + q];
            back[i * into + q] += e * w[j * into + q];
          }
        }
      }
      if (l && this.relu[l - 1]) for (let i = 0; i < back.length; i++) if (a[i] <= 0) back[i] = 0;
      d = back;
    }
  }

  zeroGrad(): void {
    for (const { g } of this.adam) g.fill(0);
  }

  /** torch.optim.Adam 的一步 */
  step(lr: number): void {
    this.t++;
    const c1 = 1 - 0.9 ** this.t;
    const c2 = 1 - 0.999 ** this.t;
    for (const { p, g, m, v } of this.adam) {
      for (let i = 0; i < p.length; i++) {
        m[i] = 0.9 * m[i] + 0.1 * g[i];
        v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
        p[i] -= ((lr / c1) * m[i]) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    }
  }

  accuracy(x: Float64Array, y: ArrayLike<number>): number {
    const z = this.forward(x);
    const k = this.sizes[this.sizes.length - 1];
    let right = 0;
    for (let i = 0; i < y.length; i++) {
      let best = 0;
      for (let j = 1; j < k; j++) if (z[i * k + j] > z[i * k + best]) best = j;
      if (best === y[i]) right++;
    }
    return right / y.length;
  }
}
