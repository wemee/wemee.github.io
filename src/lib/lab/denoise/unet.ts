/**
 * notebook 03 的 TinyUNet，用 TypeScript 重寫的前向（只推論，不訓練）。
 *   const net = await loadUNet();
 *   const eps = net.predict(xt, ab);        // 32×32 的加噪圖、它的 ᾱ → 猜的雜訊
 *   const eps7 = net.predict(xt, ab, 7);    // 指定要 7
 *
 * 跟 notebook 不同的只有兩處：base 從 32 縮成 16，多一張「要哪個數字」的對照表。
 * 權重是 notebooks/_diffusion_shared.py 的 UNET_SRC 訓練出來的，int8 存檔；
 * unet.test.ts 拿 PyTorch 的輸出對過。
 */
import { schedule } from '../diffusion';
import { loadConv3 } from './conv3';
import { bytes, once } from './ready';

export const SIZE = 32;
export const PIXELS = SIZE * SIZE;
const BASE = 16;
const TDIM = 64;
/** 不指定數字 */
const ANY = 10;

/** 特徵圖四周留一圈 0，卷積就不用判斷邊界 */
type Map2 = { c: number; n: number; d: Float32Array };
type Weights = { shape: number[]; d: Float32Array };

const map = (c: number, n: number): Map2 => ({ c, n, d: new Float32Array(c * (n + 2) * (n + 2)) });

const fast = loadConv3();

/** 3×3、stride 1、padding 1 */
function conv3(x: Map2, w: Weights, b: Weights): Map2 {
  const out = map(w.shape[0], x.n);
  if (fast) {
    out.d = fast(x.d, w.d, x.c, out.c, x.n);
    for (let o = 0; o < out.c; o++) bias(out, o, b.d[o]);
    return out;
  }
  const { n } = x;
  const s = n + 2;
  const plane = s * s;
  const X = x.d;
  const O = out.d;
  const W = w.d;
  for (let o = 0; o < out.c; o++) {
    const at = o * plane;
    for (let i = 0; i < x.c; i++) {
      const k = (o * x.c + i) * 9;
      const a = W[k], b1 = W[k + 1], c = W[k + 2], d = W[k + 3], e = W[k + 4], f = W[k + 5], g = W[k + 6], h = W[k + 7], j = W[k + 8];
      const from = i * plane;
      for (let y = 1; y <= n; y++) {
        let q = at + y * s + 1;
        let p = from + y * s + 1;
        for (const end = q + n; q < end; q++, p++) {
          O[q] +=
            a * X[p - s - 1] + b1 * X[p - s] + c * X[p - s + 1] +
            d * X[p - 1] + e * X[p] + f * X[p + 1] +
            g * X[p + s - 1] + h * X[p + s] + j * X[p + s + 1];
        }
      }
    }
    bias(out, o, b.d[o]);
  }
  return out;
}

function bias(m: Map2, o: number, v: number) {
  const s = m.n + 2;
  for (let y = 1; y <= m.n; y++) {
    const q = o * s * s + y * s + 1;
    for (let x = 0; x < m.n; x++) m.d[q + x] += v;
  }
}

function conv1(x: Map2, w: Weights, b: Weights): Map2 {
  const out = map(w.shape[0], x.n);
  const plane = (x.n + 2) ** 2;
  for (let o = 0; o < out.c; o++) {
    for (let i = 0; i < x.c; i++) {
      const k = w.d[o * x.c + i];
      for (let p = 0; p < plane; p++) out.d[o * plane + p] += k * x.d[i * plane + p];
    }
    bias(out, o, b.d[o]);
  }
  return out;
}

/** Conv2d(4, stride 2, padding 1)：邊長減半 */
function down(x: Map2, w: Weights, b: Weights): Map2 {
  const out = map(w.shape[0], x.n / 2);
  const s = x.n + 2;
  const r = out.n + 2;
  for (let o = 0; o < out.c; o++) {
    for (let i = 0; i < x.c; i++) {
      const k = (o * x.c + i) * 16;
      const from = i * s * s;
      for (let y = 0; y < out.n; y++) {
        for (let u = 0; u < out.n; u++) {
          let sum = 0;
          // 輸入座標 2y−1 起算；留邊之後剛好是 2y
          let p = from + 2 * y * s + 2 * u;
          for (let j = 0; j < 16; j += 4, p += s) sum += w.d[k + j] * x.d[p] + w.d[k + j + 1] * x.d[p + 1] + w.d[k + j + 2] * x.d[p + 2] + w.d[k + j + 3] * x.d[p + 3];
          out.d[o * r * r + (y + 1) * r + u + 1] += sum;
        }
      }
    }
    bias(out, o, b.d[o]);
  }
  return out;
}

/** ConvTranspose2d(4, stride 2, padding 1)：邊長加倍。每個輸入點把核蓋到輸出上 */
function up(x: Map2, w: Weights, b: Weights): Map2 {
  const out = map(w.shape[1], x.n * 2);
  const s = x.n + 2;
  const r = out.n + 2;
  for (let i = 0; i < x.c; i++) {
    for (let o = 0; o < out.c; o++) {
      const k = (i * out.c + o) * 16;
      for (let y = 0; y < x.n; y++) {
        for (let u = 0; u < x.n; u++) {
          const v = x.d[i * s * s + (y + 1) * s + u + 1];
          let q = o * r * r + 2 * y * r + 2 * u;
          for (let j = 0; j < 16; j += 4, q += r) {
            out.d[q] += v * w.d[k + j];
            out.d[q + 1] += v * w.d[k + j + 1];
            out.d[q + 2] += v * w.d[k + j + 2];
            out.d[q + 3] += v * w.d[k + j + 3];
          }
        }
      }
    }
  }
  // 蓋到外圈的部分要清掉，下一層的卷積才不會讀到
  for (let o = 0; o < out.c; o++) {
    const at = o * r * r;
    for (let k = 0; k < r; k++) out.d[at + k] = out.d[at + (r - 1) * r + k] = out.d[at + k * r] = out.d[at + k * r + r - 1] = 0;
    bias(out, o, b.d[o]);
  }
  return out;
}

/** SiLU(GroupNorm(8, x)) */
function normAct(x: Map2, w: Weights, b: Weights): Map2 {
  const out = map(x.c, x.n);
  const s = x.n + 2;
  const per = x.c / 8;
  const count = per * x.n * x.n;
  for (let g = 0; g < 8; g++) {
    let sum = 0;
    let sq = 0;
    for (let c = g * per; c < (g + 1) * per; c++) {
      for (let y = 1; y <= x.n; y++) {
        for (let p = c * s * s + y * s + 1, end = p + x.n; p < end; p++) {
          sum += x.d[p];
          sq += x.d[p] * x.d[p];
        }
      }
    }
    const mean = sum / count;
    const inv = 1 / Math.sqrt(sq / count - mean * mean + 1e-5);
    for (let c = g * per; c < (g + 1) * per; c++) {
      const k = w.d[c] * inv;
      const z = b.d[c] - mean * k;
      for (let y = 1; y <= x.n; y++) {
        for (let p = c * s * s + y * s + 1, end = p + x.n; p < end; p++) {
          const v = x.d[p] * k + z;
          out.d[p] = v / (1 + Math.exp(-v));
        }
      }
    }
  }
  return out;
}

const linear = (x: Float32Array, w: Weights, b: Weights): Float32Array =>
  Float32Array.from({ length: w.shape[0] }, (_, o) => {
    let sum = b.d[o];
    for (let i = 0; i < x.length; i++) sum += w.d[o * x.length + i] * x[i];
    return sum;
  });

function join(a: Map2, b: Map2): Map2 {
  const out: Map2 = { c: a.c + b.c, n: a.n, d: new Float32Array(a.d.length + b.d.length) };
  out.d.set(a.d);
  out.d.set(b.d, a.d.length);
  return out;
}

function add(a: Map2, b: Map2): Map2 {
  for (let i = 0; i < a.d.length; i++) a.d[i] += b.d[i];
  return a;
}

const block = (name: string, cin: number, cout: number): [string, number[]][] => [
  [`${name}.norm1`, [cin]],
  [`${name}.conv1`, [cout, cin, 3, 3]],
  [`${name}.temb`, [cout, TDIM]],
  [`${name}.norm2`, [cout]],
  [`${name}.conv2`, [cout, cout, 3, 3]],
  ...(cin === cout ? [] : ([[`${name}.skip`, [cout, cin, 1, 1]]] as [string, number[]][])),
];
const B = BASE;
/** 權重檔裡的順序。每一項是 weight 再 bias（label 沒有 bias） */
const LAYERS: [string, number[]][] = [
  ['time_mlp.1', [TDIM, TDIM]],
  ['time_mlp.3', [TDIM, TDIM]],
  ['label', [11, TDIM]],
  ['in_conv', [B, 1, 3, 3]],
  ...block('d1', B, B),
  ['down1', [B, B, 4, 4]],
  ...block('d2', B, 2 * B),
  ['down2', [2 * B, 2 * B, 4, 4]],
  ...block('mid', 2 * B, 2 * B),
  ['up2', [2 * B, 2 * B, 4, 4]],
  ...block('u2', 4 * B, B),
  ['up1', [B, B, 4, 4]],
  ...block('u1', 2 * B, B),
  ['out.0', [B]],
  ['out.2', [1, B, 3, 3]],
];

/** 一個字節一個權重：每個第一維（通常是輸出通道）先放一個 float32 的比例，再放 int8。一維的直接放 float32 */
function unpack(bytes: ArrayBuffer): Record<string, Weights> {
  const view = new DataView(bytes);
  const out: Record<string, Weights> = {};
  let at = 0;
  const floats = (n: number) => Float32Array.from({ length: n }, () => ((at += 4), view.getFloat32(at - 4, true)));
  for (const [name, shape] of LAYERS) {
    if (shape.length === 1) out[`${name}.weight`] = { shape, d: floats(shape[0]) };
    else {
      const rows = shape[0];
      const per = shape.slice(1).reduce((a, b) => a * b, 1);
      const scale = floats(rows);
      const d = new Float32Array(rows * per);
      for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) d[r * per + i] = view.getInt8(at++) * scale[r];
      out[`${name}.weight`] = { shape, d };
    }
    // ConvTranspose2d 的 weight 是 (輸入, 輸出, 4, 4)，bias 跟著輸出
    if (name !== 'label') out[`${name}.bias`] = { shape: [shape[0]], d: floats(name.startsWith('up') ? shape[1] : shape[0]) };
  }
  if (at !== bytes.byteLength) throw new Error(`權重檔長度不對：讀到 ${at}，檔案 ${bytes.byteLength}`);
  return out;
}

/** 訓練時用的雜訊刻度 */
const TRAINED = schedule(1000);
/** 哪個 t 的雜訊量最接近這個 ᾱ。刻度是遞減的，用二分找 */
export function timeOf(ab: number): number {
  let lo = 0;
  let hi = TRAINED.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (TRAINED[mid] > ab) lo = mid;
    else hi = mid;
  }
  return TRAINED[lo] - ab < ab - TRAINED[hi] ? lo : hi;
}

export interface UNet {
  /** 幾個參數 */
  readonly params: number;
  /** 看著 x_t 猜雜訊。ab 是這張圖的 ᾱ；digit 不給就是不指定 */
  predict(xt: ArrayLike<number>, ab: number, digit?: number | null): Float32Array;
}

export function buildUNet(bytes: ArrayBuffer): UNet {
  const w = unpack(bytes);
  const W = (name: string) => [w[`${name}.weight`], w[`${name}.bias`]] as const;

  const embed = (t: number, digit: number): Float32Array => {
    const half = TDIM / 2;
    const wave = new Float32Array(TDIM);
    for (let i = 0; i < half; i++) {
      const a = t * Math.exp((-Math.log(10000) * i) / (half - 1));
      wave[i] = Math.sin(a);
      wave[half + i] = Math.cos(a);
    }
    const h = linear(wave, ...W('time_mlp.1')).map((v) => v / (1 + Math.exp(-v)));
    return linear(h, ...W('time_mlp.3')).map((v, i) => v + w['label.weight'].d[digit * TDIM + i]);
  };
  const res = (name: string, x: Map2, temb: Float32Array): Map2 => {
    const h = conv3(normAct(x, ...W(`${name}.norm1`)), ...W(`${name}.conv1`));
    linear(temb, ...W(`${name}.temb`)).forEach((v, c) => bias(h, c, v));
    const y = conv3(normAct(h, ...W(`${name}.norm2`)), ...W(`${name}.conv2`));
    return add(y, w[`${name}.skip.weight`] ? conv1(x, ...W(`${name}.skip`)) : x);
  };

  return {
    params: Object.values(w).reduce((n, { d }) => n + d.length, 0),
    predict(xt, ab, digit) {
      const temb = embed(timeOf(ab), digit ?? ANY);
      const x = map(1, SIZE);
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) x.d[(r + 1) * (SIZE + 2) + c + 1] = xt[r * SIZE + c];
      const s1 = res('d1', conv3(x, ...W('in_conv')), temb);
      const s2 = res('d2', down(s1, ...W('down1')), temb);
      const mid = res('mid', down(s2, ...W('down2')), temb);
      const u2 = res('u2', join(up(mid, ...W('up2')), s2), temb);
      const u1 = res('u1', join(up(u2, ...W('up1')), s1), temb);
      const y = conv3(normAct(u1, ...W('out.0')), ...W('out.2'));
      return Float32Array.from({ length: PIXELS }, (_, i) => y.d[(Math.floor(i / SIZE) + 1) * (SIZE + 2) + (i % SIZE) + 1]);
    },
  };
}

/** 整頁只下載一次 */
export const loadUNet = once(async () => buildUNet(await bytes('/lab/diffusion/from-scratch/unet.bin')));
