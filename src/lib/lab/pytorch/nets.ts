/** 在瀏覽器裡跑先訓練好的小網路。權重是 int8：檔案開頭是每個張量的倍率（float32），後面照 state_dict 的順序接著放。 */

export interface Tensor {
  data: Float32Array;
  shape: number[];
}

/** 從 bytes 的 at 開始讀出一組權重，回傳讀到哪裡 */
export function unpack(bytes: ArrayBuffer, at: number, shapes: number[][]): { tensors: Tensor[]; end: number } {
  const view = new DataView(bytes);
  const scales = shapes.map((_, i) => view.getFloat32(at + i * 4, true));
  let p = at + shapes.length * 4;
  const tensors = shapes.map((shape, i) => {
    const size = shape.reduce((a, b) => a * b, 1);
    const raw = new Int8Array(bytes, p, size);
    p += size;
    return { shape, data: Float32Array.from(raw, (v) => v * scales[i]) };
  });
  return { tensors, end: p };
}

/** nn.Linear */
export function dense(x: Float32Array, w: Tensor, b: Tensor): Float32Array {
  const [out, into] = w.shape;
  const y = new Float32Array(out);
  for (let j = 0; j < out; j++) {
    let s = b.data[j];
    for (let i = 0; i < into; i++) s += w.data[j * into + i] * x[i];
    y[j] = s;
  }
  return y;
}

export const relu = (x: Float32Array): Float32Array => x.map((v) => (v > 0 ? v : 0));

/** nn.Conv2d(…, 3, padding=1)，輸入是 (頻道, 邊長, 邊長) */
export function conv(x: Float32Array, side: number, w: Tensor, b: Tensor): Float32Array {
  const [out, into] = w.shape;
  const y = new Float32Array(out * side * side);
  for (let o = 0; o < out; o++) {
    y.fill(b.data[o], o * side * side, (o + 1) * side * side);
    for (let i = 0; i < into; i++) {
      for (let kr = 0; kr < 3; kr++) {
        for (let kc = 0; kc < 3; kc++) {
          const k = w.data[(o * into + i) * 9 + kr * 3 + kc];
          for (let r = Math.max(0, 1 - kr); r < Math.min(side, side + 1 - kr); r++) {
            const from = (i * side + r + kr - 1) * side + kc - 1;
            const to = (o * side + r) * side;
            for (let c = Math.max(0, 1 - kc); c < Math.min(side, side + 1 - kc); c++) y[to + c] += k * x[from + c];
          }
        }
      }
    }
  }
  return y;
}

/** nn.MaxPool2d(2) */
export function pool(x: Float32Array, side: number): Float32Array {
  const half = side >> 1;
  const maps = x.length / (side * side);
  const y = new Float32Array(maps * half * half);
  for (let m = 0, q = 0; m < maps; m++) {
    for (let r = 0; r < half; r++) {
      for (let c = 0; c < half; c++, q++) {
        const i = (m * side + r * 2) * side + c * 2;
        y[q] = Math.max(x[i], x[i + 1], x[i + side], x[i + side + 1]);
      }
    }
  }
  return y;
}

/** 兩層卷積、後面接幾層全連接：04 和 08 堂的 CNN 都是這個形狀 */
export function cnn(x: Float32Array, [w1, b1, w2, b2, ...rest]: Tensor[]): Float32Array {
  let h = pool(relu(conv(x, 28, w1, b1)), 28);
  h = pool(relu(conv(h, 14, w2, b2)), 14);
  return mlp(h, rest);
}

export function mlp(x: Float32Array, layers: Tensor[]): Float32Array {
  let h = x;
  for (let l = 0; l < layers.length; l += 2) {
    h = dense(h, layers[l], layers[l + 1]);
    if (l + 2 < layers.length) h = relu(h);
  }
  return h;
}

/**
 * 把手寫的筆畫整理成 MNIST 的樣子：等比縮到 20×20 以內、重心擺在正中間。
 * 訓練資料全都這樣處理過，不照做的話，寫得偏一點它就不認得了。
 */
export function tidy(ink: Float32Array): Float32Array {
  const S = 28;
  let [x0, x1, y0, y1] = [S, -1, S, -1];
  for (let i = 0; i < ink.length; i++) {
    if (ink[i] < 0.1) continue;
    const [r, c] = [Math.floor(i / S), i % S];
    [x0, x1, y0, y1] = [Math.min(x0, c), Math.max(x1, c), Math.min(y0, r), Math.max(y1, r)];
  }
  const out = new Float32Array(S * S);
  if (x1 < 0) return out;
  const scale = Math.max(x1 - x0 + 1, y1 - y0 + 1) / 20;
  const at = (x: number, y: number) => {
    const [c, r] = [Math.floor(x), Math.floor(y)];
    const px = (a: number, b: number) => (a < 0 || b < 0 || a >= S || b >= S ? 0 : ink[b * S + a]);
    const [u, v] = [x - c, y - r];
    return (px(c, r) * (1 - u) + px(c + 1, r) * u) * (1 - v) + (px(c, r + 1) * (1 - u) + px(c + 1, r + 1) * u) * v;
  };
  let [m, mx, my] = [0, 0, 0];
  for (let i = 0; i < ink.length; i++) {
    m += ink[i];
    mx += ink[i] * (i % S);
    my += ink[i] * Math.floor(i / S);
  }
  // 縮小時一格要平均好幾個取樣點，不然細線會斷
  const n = Math.max(1, Math.ceil(scale * 2));
  for (let r = 0; r < S; r++) {
    for (let c = 0; c < S; c++) {
      let sum = 0;
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) {
          sum += at(mx / m + (c - 13.5 + (a + 0.5) / n - 0.5) * scale, my / m + (r - 13.5 + (b + 0.5) / n - 0.5) * scale);
        }
      }
      out[r * S + c] = Math.min(1, sum / (n * n));
    }
  }
  return out;
}
