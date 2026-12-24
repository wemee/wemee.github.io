/**
 * llm 模組那隻迷你 GPT（notebooks/_llm_shared.py 的 MiniGPT），用瀏覽器跑得動的方式重刻一次。
 * 前向、KV cache、反向、AdamW 都有，數字拿 PyTorch 對過（minigpt.test.ts）。沒有 dropout。
 *
 *   const gpt = initGPT({ vocab, embd: 128, head: 4, layer: 3, block: 64 }, 0);  // torch.manual_seed(0) 之後的 MiniGPT(…)
 *   const run = session(gpt);
 *   run.feed(id)                          一次餵一個字，回傳下一個字的分數（用 KV cache）
 *   const tape = forward(gpt, ids);       整串一起算，留著中間值
 *   const grads = backward(gpt, tape, dLogits);
 *   adamw(gpt.params, state)(grads, lr);
 */
import { manualSeed } from './torch';

export interface Shape {
  vocab: number;
  embd: number;
  head: number;
  layer: number;
  block: number;
}

interface Linear {
  w: Float32Array;
  b: Float32Array;
}
interface Norm {
  w: Float32Array;
  b: Float32Array;
}
interface Block {
  ln1: Norm;
  qkv: Linear;
  proj: Linear;
  ln2: Norm;
  up: Linear;
  down: Linear;
}
interface Parts {
  tok: Float32Array;
  pos: Float32Array;
  blocks: Block[];
  lnf: Norm;
  /** 輸出頭：每個字的向量 → 詞表大小的分數（PyTorch 那邊叫 head，這裡讓給注意力頭的數量） */
  out: Linear;
}
export interface GPT extends Shape, Parts {
  /** 所有參數排成一條，順序同 PyTorch 的 parameters()；上面每一塊都是它的 subarray */
  params: Float32Array;
}

export const countParams = ({ vocab, embd: C, layer, block }: Shape) => (vocab + block) * C + layer * (4 * C + 4 * C * C + 4 * C + 8 * C * C + 5 * C) + 2 * C + vocab * C + vocab;

/** 把一條參數切成一塊一塊的（不複製）。順序就是 PyTorch 宣告模組的順序 */
function carve({ vocab, embd: C, layer, block }: Shape, params: Float32Array): Parts {
  let at = 0;
  const take = (n: number) => params.subarray(at, (at += n));
  const linear = (inputs: number, outputs: number): Linear => ({ w: take(inputs * outputs), b: take(outputs) });
  const norm = (): Norm => ({ w: take(C), b: take(C) });
  return {
    tok: take(vocab * C),
    pos: take(block * C),
    blocks: Array.from({ length: layer }, () => ({ ln1: norm(), qkv: linear(C, 3 * C), proj: linear(C, C), ln2: norm(), up: linear(C, 4 * C), down: linear(4 * C, C) })),
    lnf: norm(),
    out: linear(C, vocab),
  };
}

export const fromParams = (shape: Shape, params: Float32Array): GPT => ({ ...shape, params, ...carve(shape, params) });

/** 剛建好、還沒訓練的模型。同一個 seed，和 PyTorch 抽到的數字一樣 */
export function initGPT(shape: Shape, seed: number): GPT {
  const gpt = fromParams(shape, new Float32Array(countParams(shape)));
  const rng = manualSeed(seed);
  const { vocab, embd: C, block } = shape;
  const linear = ({ w, b }: Linear) => {
    const bound = 1 / Math.sqrt(w.length / b.length);
    for (const part of [w, b]) for (let i = 0; i < part.length; i++) part[i] = rng.rand() * 2 * bound - bound;
  };
  gpt.tok.set(rng.randn(vocab, C).data);
  gpt.pos.set(rng.randn(block, C).data);
  for (const { ln1, qkv, proj, ln2, up, down } of gpt.blocks) {
    ln1.w.fill(1);
    ln2.w.fill(1);
    [qkv, proj, up, down].forEach(linear);
  }
  gpt.lnf.w.fill(1);
  linear(gpt.out);
  return gpt;
}

/** 訓練好的權重：每一塊先一個 float32 的倍率，後面接 int8。由 public/lab/data/llm-*.bin 讀進來 */
export function unpack(shape: Shape, file: ArrayBuffer): GPT {
  const gpt = fromParams(shape, new Float32Array(countParams(shape)));
  const view = new DataView(file);
  let at = 0;
  for (const part of tensors(gpt)) {
    const scale = view.getFloat32(at, true);
    at += 4;
    for (let i = 0; i < part.length; i++) part[i] = view.getInt8(at++) * scale;
  }
  return gpt;
}
const tensors = ({ tok, pos, blocks, lnf, out }: Parts): Float32Array[] => [
  tok,
  pos,
  ...blocks.flatMap((b) => [b.ln1, b.qkv, b.proj, b.ln2, b.up, b.down].flatMap(({ w, b }) => [w, b])),
  lnf.w,
  lnf.b,
  out.w,
  out.b,
];

/* ---------- 一個字一個字往前 ---------- */

/** out = w @ x + b。x、out 是大陣列裡的一段，省掉切來切去。一次算四個，快一倍（向量長度都是 4 的倍數） */
function apply({ w, b }: Linear, x: Float32Array, xi: number, out: Float32Array, oi: number) {
  const n = w.length / b.length;
  for (let r = 0, k = 0; r < b.length; r++) {
    let s0 = b[r];
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    for (let c = xi; c < xi + n; c += 4, k += 4) {
      s0 += w[k] * x[c];
      s1 += w[k + 1] * x[c + 1];
      s2 += w[k + 2] * x[c + 2];
      s3 += w[k + 3] * x[c + 3];
    }
    out[oi + r] = s0 + s1 + s2 + s3;
  }
}

const EPS = 1e-5;
/** LayerNorm。回傳 1/標準差，反向要用 */
function normalize({ w, b }: Norm, x: Float32Array, xi: number, out: Float32Array, oi: number): number {
  const C = w.length;
  let mean = 0;
  for (let c = 0; c < C; c++) mean += x[xi + c];
  mean /= C;
  let v = 0;
  for (let c = 0; c < C; c++) v += (x[xi + c] - mean) ** 2;
  const k = 1 / Math.sqrt(v / C + EPS);
  for (let c = 0; c < C; c++) out[oi + c] = (x[xi + c] - mean) * k * w[c] + b[c];
  return k;
}

/** 誤差函數，誤差在 1.2e-7 以內 */
export function erf(x: number): number {
  const t = 1 / (1 + 0.5 * Math.abs(x));
  const y =
    t *
    Math.exp(
      -x * x -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? 1 - y : y - 1;
}
const gelu = (x: number) => 0.5 * x * (1 + erf(x * Math.SQRT1_2));
const dGelu = (x: number) => 0.5 * (1 + erf(x * Math.SQRT1_2)) + x * Math.exp(-0.5 * x * x) * 0.3989422804014327;

/** 注意力裡第 t 個字的那一列：看 0～t 每個字多少。回傳 y = 權重 @ v（還沒過 proj） */
function attend(H: number, C: number, t: number, qkv: Float32Array, att: Float32Array, ai: number, stride: number, y: Float32Array, yi: number) {
  const D = C / H;
  const scale = D ** -0.5;
  const q = t * 3 * C;
  y.fill(0, yi, yi + C);
  for (let h = 0; h < H; h++) {
    const row = ai + h * stride;
    let top = -Infinity;
    for (let j = 0; j <= t; j++) {
      let dot = 0;
      const k = j * 3 * C + C + h * D;
      for (let d = 0; d < D; d++) dot += qkv[q + h * D + d] * qkv[k + d];
      att[row + j] = dot * scale;
      if (att[row + j] > top) top = att[row + j];
    }
    let sum = 0;
    for (let j = 0; j <= t; j++) sum += att[row + j] = Math.exp(att[row + j] - top);
    for (let j = 0; j <= t; j++) {
      const p = (att[row + j] /= sum);
      const v = j * 3 * C + 2 * C + h * D;
      for (let d = 0; d < D; d++) y[yi + h * D + d] += p * qkv[v + d];
    }
  }
}

export interface Session {
  /** 已經吃了幾個字 */
  readonly length: number;
  /** 餵下一個字，回傳詞表大小的分數（同一塊記憶體，下次會被蓋掉） */
  feed(id: number): Float32Array;
  /** 清掉快取，從頭來過 */
  clear(): void;
}

/** 帶著 KV cache 的一段對話。沒有 cache 的寫法就是每次 clear() 再從第一個字餵起，算的東西一模一樣 */
export function session(gpt: GPT): Session {
  const { embd: C, head: H, block, blocks, vocab } = gpt;
  // 每一層存每個字的 q、k、v（q 其實不用留，擺在一起比較好算）
  const cache = blocks.map(() => new Float32Array(block * 3 * C));
  const x = new Float32Array(C);
  const z = new Float32Array(C);
  const y = new Float32Array(C);
  const big = new Float32Array(4 * C);
  const att = new Float32Array(H * block);
  const logits = new Float32Array(vocab);
  let t = 0;
  return {
    get length() {
      return t;
    },
    clear: () => void (t = 0),
    feed(id) {
      if (t >= block) throw new Error(`超過 block_size ${block}`);
      for (let c = 0; c < C; c++) x[c] = gpt.tok[id * C + c] + gpt.pos[t * C + c];
      blocks.forEach((b, l) => {
        normalize(b.ln1, x, 0, z, 0);
        apply(b.qkv, z, 0, cache[l], t * 3 * C);
        attend(H, C, t, cache[l], att, 0, block, y, 0);
        apply(b.proj, y, 0, z, 0);
        for (let c = 0; c < C; c++) x[c] += z[c];
        normalize(b.ln2, x, 0, z, 0);
        apply(b.up, z, 0, big, 0);
        for (let i = 0; i < big.length; i++) big[i] = gelu(big[i]);
        apply(b.down, big, 0, z, 0);
        for (let c = 0; c < C; c++) x[c] += z[c];
      });
      normalize(gpt.lnf, x, 0, z, 0);
      apply(gpt.out, z, 0, logits, 0);
      t++;
      return logits;
    },
  };
}

/** softmax(logits / temperature)，回傳每個字的機率。溫度 0 就是全給第一名 */
export function probs(logits: Float32Array, temperature = 1): Float32Array {
  const out = new Float32Array(logits.length);
  let top = 0;
  for (let i = 1; i < logits.length; i++) if (logits[i] > logits[top]) top = i;
  if (temperature <= 0) return (out[top] = 1), out;
  let sum = 0;
  for (let i = 0; i < out.length; i++) sum += out[i] = Math.exp((logits[i] - logits[top]) / temperature);
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** torch.multinomial(p, 1)：u 是 0～1 的亂數，落在誰的份上就選誰 */
export function draw(p: Float32Array, u: number): number {
  let left = u;
  for (let i = 0; i < p.length; i++) if ((left -= p[i]) < 0) return i;
  return p.lastIndexOf(Math.max(...p));
}

/* ---------- 整串一起算，留著中間值給反向用 ---------- */

/** 拆零件看看會怎樣（第 04 課） */
export interface Wiring {
  /** x = x + …，殘差連接 */
  residual: boolean;
  /** LayerNorm（block 裡的那兩個，最後的 ln_f 不拆） */
  norm: boolean;
}
const WHOLE: Wiring = { residual: true, norm: true };

export interface Tape {
  ids: ArrayLike<number>;
  wiring: Wiring;
  /** hidden[l] 是進第 l 層之前的 T×C；最後一個是出最後一層的 */
  hidden: Float32Array[];
  layers: { z1: Float32Array; k1: Float32Array; qkv: Float32Array; att: Float32Array; y: Float32Array; mid: Float32Array; z2: Float32Array; k2: Float32Array; big: Float32Array; act: Float32Array }[];
  zf: Float32Array;
  kf: Float32Array;
  logits: Float32Array;
}

export function forward(gpt: GPT, ids: ArrayLike<number>, wiring: Wiring = WHOLE): Tape {
  const { embd: C, head: H, blocks, vocab } = gpt;
  const T = ids.length;
  const f = (n: number) => new Float32Array(T * n);
  let x = f(C);
  for (let t = 0; t < T; t++) for (let c = 0; c < C; c++) x[t * C + c] = gpt.tok[ids[t] * C + c] + gpt.pos[t * C + c];
  const tape: Tape = { ids, wiring, hidden: [x], layers: [], zf: f(C), kf: f(1), logits: f(vocab) };
  const keep = (n: Norm, from: Float32Array, to: Float32Array, k: Float32Array, t: number) => {
    if (wiring.norm) k[t] = normalize(n, from, t * C, to, t * C);
    else to.set(from.subarray(t * C, t * C + C), t * C);
  };
  for (const b of blocks) {
    const s = { z1: f(C), k1: f(1), qkv: f(3 * C), att: f(H * T), y: f(C), mid: f(C), z2: f(C), k2: f(1), big: f(4 * C), act: f(4 * C) };
    const out = f(C);
    for (let t = 0; t < T; t++) {
      keep(b.ln1, x, s.z1, s.k1, t);
      apply(b.qkv, s.z1, t * C, s.qkv, t * 3 * C);
      attend(H, C, t, s.qkv, s.att, t * H * T, T, s.y, t * C);
      apply(b.proj, s.y, t * C, s.mid, t * C);
      if (wiring.residual) for (let c = t * C; c < t * C + C; c++) s.mid[c] += x[c];
      keep(b.ln2, s.mid, s.z2, s.k2, t);
      apply(b.up, s.z2, t * C, s.big, t * 4 * C);
      for (let i = t * 4 * C; i < (t + 1) * 4 * C; i++) s.act[i] = gelu(s.big[i]);
      apply(b.down, s.act, t * 4 * C, out, t * C);
      if (wiring.residual) for (let c = t * C; c < t * C + C; c++) out[c] += s.mid[c];
    }
    tape.layers.push(s);
    tape.hidden.push((x = out));
  }
  for (let t = 0; t < T; t++) {
    tape.kf[t] = normalize(gpt.lnf, x, t * C, tape.zf, t * C);
    apply(gpt.out, tape.zf, t * C, tape.logits, t * vocab);
  }
  return tape;
}

export interface Loss {
  loss: number;
  /** loss 對 logits 的微分 */
  dLogits: Float32Array;
}

/** F.cross_entropy(logits, targets)，每個位置平均 */
export function crossEntropy(tape: Tape, targets: ArrayLike<number>, vocab: number): Loss {
  const T = targets.length;
  const dLogits = new Float32Array(T * vocab);
  let loss = 0;
  for (let t = 0; t < T; t++) {
    const p = probs(tape.logits.subarray(t * vocab, (t + 1) * vocab));
    loss -= Math.log(p[targets[t]]) / T;
    for (let v = 0; v < vocab; v++) dLogits[t * vocab + v] = (p[v] - (v === targets[t] ? 1 : 0)) / T;
  }
  return { loss, dLogits };
}

/** apply 的反向：dx += wᵀ·dy，dw += dy·xᵀ */
function unapply({ w, b }: Linear, g: Linear, x: Float32Array, xi: number, dy: Float32Array, yi: number, dx: Float32Array, di: number) {
  const n = w.length / b.length;
  for (let r = 0, k = 0; r < b.length; r++) {
    const d = dy[yi + r];
    if (d === 0) {
      k += n;
      continue;
    }
    g.b[r] += d;
    for (let c = 0; c < n; c++, k++) {
      g.w[k] += d * x[xi + c];
      dx[di + c] += d * w[k];
    }
  }
}

/** normalize 的反向。z 是正規化之後、乘 w 加 b 之後的值 */
function unnormalize({ w, b }: Norm, g: Norm, z: Float32Array, zi: number, k: number, dz: Float32Array, di: number, dx: Float32Array, xi: number) {
  const C = w.length;
  let mean = 0;
  let along = 0;
  const e = new Float32Array(C);
  for (let c = 0; c < C; c++) {
    const n = (z[zi + c] - b[c]) / w[c]; // 還沒乘 w 之前
    g.w[c] += dz[di + c] * n;
    g.b[c] += dz[di + c];
    e[c] = n;
    mean += dz[di + c] * w[c];
    along += dz[di + c] * w[c] * n;
  }
  mean /= C;
  along /= C;
  for (let c = 0; c < C; c++) dx[xi + c] += (dz[di + c] * w[c] - mean - along * e[c]) * k;
}

export interface Backward {
  grads: Float32Array;
  /** loss 對每一層輸入的微分，長度同 tape.hidden */
  dHidden: Float32Array[];
}

/** 反向傳播。grads 給了就累加上去 */
export function backward(gpt: GPT, tape: Tape, dLogits: Float32Array, grads = new Float32Array(gpt.params.length)): Backward {
  const { embd: C, head: H, blocks, vocab } = gpt;
  const { wiring, ids } = tape;
  const T = ids.length;
  const D = C / H;
  const scale = D ** -0.5;
  const g = carve(gpt, grads);
  const f = (n: number) => new Float32Array(T * n);
  let dx = f(C);
  const back = (n: Norm, gn: Norm, z: Float32Array, k: Float32Array, dz: Float32Array, to: Float32Array, t: number) => {
    if (wiring.norm) unnormalize(n, gn, z, t * C, k[t], dz, t * C, to, t * C);
    else for (let c = t * C; c < t * C + C; c++) to[c] += dz[c];
  };
  const dzf = f(C);
  for (let t = 0; t < T; t++) {
    unapply(gpt.out, g.out, tape.zf, t * C, dLogits, t * vocab, dzf, t * C);
    unnormalize(gpt.lnf, g.lnf, tape.zf, t * C, tape.kf[t], dzf, t * C, dx, t * C);
  }
  const dHidden = [dx];
  for (let l = blocks.length - 1; l >= 0; l--) {
    const b = blocks[l];
    const gb = g.blocks[l];
    const s = tape.layers[l];
    // x = mid + down(gelu(up(ln2(mid))))
    const dMid = wiring.residual ? dx.slice() : f(C);
    const dAct = f(4 * C);
    const dz2 = f(C);
    for (let t = 0; t < T; t++) {
      unapply(b.down, gb.down, s.act, t * 4 * C, dx, t * C, dAct, t * 4 * C);
      for (let i = t * 4 * C; i < (t + 1) * 4 * C; i++) dAct[i] *= dGelu(s.big[i]);
      unapply(b.up, gb.up, s.z2, t * C, dAct, t * 4 * C, dz2, t * C);
      back(b.ln2, gb.ln2, s.z2, s.k2, dz2, dMid, t);
    }
    // mid = x + proj(att @ v)
    const dIn = wiring.residual ? dMid.slice() : f(C);
    const dy = f(C);
    const dqkv = f(3 * C);
    const dz1 = f(C);
    for (let t = 0; t < T; t++) {
      unapply(b.proj, gb.proj, s.y, t * C, dMid, t * C, dy, t * C);
      for (let h = 0; h < H; h++) {
        const row = t * H * T + h * T;
        const yi = t * C + h * D;
        // dy·v 是每個權重的微分，softmax 的反向要減掉平均
        const dp = new Float32Array(t + 1);
        let avg = 0;
        for (let j = 0; j <= t; j++) {
          const v = j * 3 * C + 2 * C + h * D;
          const p = s.att[row + j];
          for (let d = 0; d < D; d++) {
            dp[j] += dy[yi + d] * s.qkv[v + d];
            dqkv[v + d] += p * dy[yi + d];
          }
          avg += p * dp[j];
        }
        const q = t * 3 * C + h * D;
        for (let j = 0; j <= t; j++) {
          const ds = s.att[row + j] * (dp[j] - avg) * scale;
          const k = j * 3 * C + C + h * D;
          for (let d = 0; d < D; d++) {
            dqkv[q + d] += ds * s.qkv[k + d];
            dqkv[k + d] += ds * s.qkv[q + d];
          }
        }
      }
    }
    for (let t = 0; t < T; t++) {
      unapply(b.qkv, gb.qkv, s.z1, t * C, dqkv, t * 3 * C, dz1, t * C);
      back(b.ln1, gb.ln1, s.z1, s.k1, dz1, dIn, t);
    }
    dHidden.unshift((dx = dIn));
  }
  for (let t = 0; t < T; t++) {
    for (let c = 0; c < C; c++) {
      g.tok[ids[t] * C + c] += dx[t * C + c];
      g.pos[t * C + c] += dx[t * C + c];
    }
  }
  return { grads, dHidden };
}

/** torch.optim.AdamW 的預設值。回傳的函式走一步 */
export function adamw(params: Float32Array, lr: number, decay = 0.01) {
  const m = new Float32Array(params.length);
  const v = new Float32Array(params.length);
  let t = 0;
  return (grads: Float32Array) => {
    t++;
    const c1 = 1 - 0.9 ** t;
    const c2 = 1 - 0.999 ** t;
    for (let i = 0; i < params.length; i++) {
      const g = grads[i];
      m[i] = 0.9 * m[i] + 0.1 * g;
      v[i] = 0.999 * v[i] + 0.001 * g * g;
      params[i] = params[i] * (1 - lr * decay) - ((lr / c1) * m[i]) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
  };
}
