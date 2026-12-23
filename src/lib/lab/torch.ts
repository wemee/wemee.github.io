/**
 * 重現 PyTorch CPU 版的亂數，讓瀏覽器算出來的數字和 notebook 一字不差。
 *   const rng = manualSeed(0);
 *   const x = rng.randn(6, 16);            // torch.randn(1, 6, 16)[0]
 *   const key = rng.linear(16, 16);        // nn.Linear(16, 16, bias=False).weight
 * 順序要和 notebook 一樣：先抽誰、後抽誰，結果就不同。
 * torch.test.ts 拿 notebook 存下來的輸出對過。
 */

/** 一列一列存的矩陣 */
export interface Mat {
  rows: number;
  cols: number;
  data: Float64Array;
}

export const mat = (rows: number, cols: number, data = new Float64Array(rows * cols)): Mat => ({ rows, cols, data });

export function mt19937(seed: number): () => number {
  const s = new Uint32Array(624);
  s[0] = seed;
  for (let i = 1; i < 624; i++) {
    const p = s[i - 1] ^ (s[i - 1] >>> 30);
    s[i] = Math.imul(p, 1812433253) + i;
  }
  let at = 624;
  return () => {
    if (at === 624) {
      for (let i = 0; i < 624; i++) {
        const y = (s[i] & 0x80000000) | (s[(i + 1) % 624] & 0x7fffffff);
        s[i] = s[(i + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      at = 0;
    }
    let y = s[at++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  };
}

export interface TorchRng {
  /** torch.rand：0～1 的 float32 */
  rand(): number;
  /** torch.randn(rows, cols)，元素要 16 個以上（更少時 PyTorch 走另一條路，這裡沒做） */
  randn(rows: number, cols: number): Mat;
  /** nn.Linear(inputs, outputs, bias=False) 剛建好的 weight，形狀是 (outputs, inputs) */
  linear(inputs: number, outputs: number): Mat;
}

export function manualSeed(seed: number): TorchRng {
  const next = mt19937(seed);
  const rand = () => (next() & 0xffffff) / 0x1000000;

  return {
    rand,
    randn(rows, cols) {
      const n = rows * cols;
      if (n < 16) throw new Error('randn 只重現了 16 個元素以上的情況');
      const out = mat(rows, cols);
      const d = out.data;
      const fill = (from: number) => {
        for (let j = 0; j < 8; j++) {
          const r = Math.sqrt(-2 * Math.log(1 - d[from + j]));
          const a = 2 * Math.PI * d[from + j + 8];
          d[from + j] = r * Math.cos(a);
          d[from + j + 8] = r * Math.sin(a);
        }
      };
      for (let i = 0; i < n; i++) d[i] = rand();
      for (let i = 0; i + 16 <= n; i += 16) fill(i);
      // 除不盡時，PyTorch 會把最後 16 個重抽一次
      if (n % 16) {
        for (let i = n - 16; i < n; i++) d[i] = rand();
        fill(n - 16);
      }
      return out;
    },
    linear(inputs, outputs) {
      // kaiming_uniform_(a=√5) 化簡之後就是 ±1/√inputs
      const bound = 1 / Math.sqrt(inputs);
      const out = mat(outputs, inputs);
      for (let i = 0; i < out.data.length; i++) out.data[i] = rand() * 2 * bound - bound;
      return out;
    },
  };
}

/** a @ b */
export function matmul(a: Mat, b: Mat): Mat {
  const out = mat(a.rows, b.cols);
  for (let i = 0; i < a.rows; i++) {
    for (let k = 0; k < a.cols; k++) {
      const v = a.data[i * a.cols + k];
      for (let j = 0; j < b.cols; j++) out.data[i * b.cols + j] += v * b.data[k * b.cols + j];
    }
  }
  return out;
}

export function transpose(a: Mat): Mat {
  const out = mat(a.cols, a.rows);
  for (let i = 0; i < a.rows; i++) for (let j = 0; j < a.cols; j++) out.data[j * a.rows + i] = a.data[i * a.cols + j];
  return out;
}

/** F.softmax(x)，-Infinity 會變成剛好 0 */
export function softmax(x: ArrayLike<number>): number[] {
  const list = Array.from(x);
  const top = Math.max(...list);
  const e = list.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}
