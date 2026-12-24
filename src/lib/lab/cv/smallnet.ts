/**
 * 塞得進瀏覽器的小 CNN：第 02 堂那種「兩層卷積＋池化」疊三段，瘦身成 12 萬個參數，
 * 在 CIFAR-10 上訓練好、量化成 int8（產生方式見 notebooks/cv/browser/）。純 TypeScript，不靠任何函式庫。
 */
import type { Raster } from './photo';

export const CLASSES = ['plane', 'car', 'bird', 'cat', 'deer', 'dog', 'frog', 'horse', 'ship', 'truck'] as const;
export const ZH = ['飛機', '汽車', '鳥', '貓', '鹿', '狗', '青蛙', '馬', '船', '卡車'] as const;
const MEAN = [0.4914, 0.4822, 0.4465];
const STD = [0.247, 0.2435, 0.2616];
const WIDTHS = [20, 40, 80];

interface Layer {
  cin: number;
  cout: number;
  w: Float32Array;
  b: Float32Array;
}

export class SmallNet {
  private convs: Layer[] = [];
  private fc!: Layer;

  constructor(buffer: ArrayBuffer) {
    let at = 0;
    const read = (cin: number, cout: number, k: number): Layer => {
      const scale = new Float32Array(buffer, at, cout);
      const b = new Float32Array(buffer, at + cout * 4, cout);
      at += cout * 8;
      const q = new Int8Array(buffer, at, cout * cin * k);
      at += Math.ceil(q.length / 4) * 4;
      return { cin, cout, b, w: Float32Array.from(q, (v, i) => v * scale[Math.floor(i / (cin * k))]) };
    };
    let cin = 3;
    for (const cout of WIDTHS) {
      this.convs.push(read(cin, cout, 9), read(cout, cout, 9));
      cin = cout;
    }
    this.fc = read(cin, 10, 1);
    if (at !== buffer.byteLength) throw new Error(`模型檔大小不對：讀到 ${at}，檔案 ${buffer.byteLength}`);
  }

  /** x 是 [3, 32, 32]、正規化過的。回傳十個 logits */
  forward(x: Float32Array): Float32Array {
    let size = 32;
    this.convs.forEach((layer, i) => {
      x = conv3(x, layer, size);
      if (i % 2) {
        x = pool2(x, layer.cout, size);
        size /= 2;
      }
    });
    const { cin, cout, w, b } = this.fc;
    const area = size * size;
    const mean = Float32Array.from({ length: cin }, (_, c) => {
      let s = 0;
      for (let k = 0; k < area; k++) s += x[c * area + k];
      return s / area;
    });
    return Float32Array.from({ length: cout }, (_, j) => {
      let s = b[j];
      for (let c = 0; c < cin; c++) s += w[j * cin + c] * mean[c];
      return s;
    });
  }
}

/** 3×3、補一圈零、後面接 ReLU */
function conv3(x: Float32Array, { cin, cout, w, b }: Layer, n: number): Float32Array {
  const p = n + 2;
  const padded = new Float32Array(cin * p * p);
  for (let c = 0; c < cin; c++) for (let y = 0; y < n; y++) padded.set(x.subarray((c * n + y) * n, (c * n + y + 1) * n), (c * p + y + 1) * p + 1);
  const out = new Float32Array(cout * n * n);
  for (let o = 0; o < cout; o++) {
    const base = o * n * n;
    out.fill(b[o], base, base + n * n);
    for (let c = 0; c < cin; c++) {
      const k = (o * cin + c) * 9;
      const [a0, a1, a2, b0, b1, b2, c0, c1, c2] = [w[k], w[k + 1], w[k + 2], w[k + 3], w[k + 4], w[k + 5], w[k + 6], w[k + 7], w[k + 8]];
      for (let y = 0; y < n; y++) {
        const r0 = (c * p + y) * p;
        const r1 = r0 + p;
        const r2 = r1 + p;
        const to = base + y * n;
        for (let i = 0; i < n; i++) {
          out[to + i] +=
            a0 * padded[r0 + i] + a1 * padded[r0 + i + 1] + a2 * padded[r0 + i + 2] +
            b0 * padded[r1 + i] + b1 * padded[r1 + i + 1] + b2 * padded[r1 + i + 2] +
            c0 * padded[r2 + i] + c1 * padded[r2 + i + 1] + c2 * padded[r2 + i + 2];
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
  return out;
}

function pool2(x: Float32Array, c: number, n: number): Float32Array {
  const m = n / 2;
  const out = new Float32Array(c * m * m);
  for (let k = 0; k < c; k++) {
    for (let y = 0; y < m; y++) {
      for (let i = 0; i < m; i++) {
        const at = (k * n + y * 2) * n + i * 2;
        out[(k * m + y) * m + i] = Math.max(x[at], x[at + 1], x[at + n], x[at + n + 1]);
      }
    }
  }
  return out;
}

/** 從圖上切一塊正方形，每格取平均縮成 32×32。回傳 [3, 32, 32] 的 0～255 */
export function shrink(img: Pick<Raster, 'w' | 'h' | 'data'>, x0: number, y0: number, side: number): Float32Array {
  const out = new Float32Array(3 * 1024);
  const step = side / 32;
  for (let r = 0; r < 32; r++) {
    const ya = Math.floor(y0 + r * step);
    const yb = Math.max(ya + 1, Math.floor(y0 + (r + 1) * step));
    for (let q = 0; q < 32; q++) {
      const xa = Math.floor(x0 + q * step);
      const xb = Math.max(xa + 1, Math.floor(x0 + (q + 1) * step));
      let [R, G, B, n] = [0, 0, 0, 0];
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          const i = (Math.min(img.h - 1, Math.max(0, y)) * img.w + Math.min(img.w - 1, Math.max(0, x))) * 4;
          R += img.data[i];
          G += img.data[i + 1];
          B += img.data[i + 2];
          n++;
        }
      }
      const i = r * 32 + q;
      out[i] = R / n;
      out[1024 + i] = G / n;
      out[2048 + i] = B / n;
    }
  }
  return out;
}

/** transforms.Normalize(CIFAR10_MEAN, CIFAR10_STD) */
export const normalize = (rgb: ArrayLike<number>): Float32Array => Float32Array.from(rgb, (v, i) => (v / 255 - MEAN[Math.floor(i / 1024)]) / STD[Math.floor(i / 1024)]);
