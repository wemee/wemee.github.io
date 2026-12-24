/**
 * 遷移學習的後半段：backbone 凍結，所以每張圖的 512 維特徵不會變，可以先算好；
 * 真正在瀏覽器裡訓練的，是那顆 nn.Linear(512, 10)，5,130 個參數，用 Adam。
 */
import { manualSeed } from '../torch';

export const DIM = 512;
/** 前 100 列是訓練圖（每類 10 張），再來 100 列測試圖，最後一列是紅燈照片裡那隻狗 */
export const ROWS = 201;

export function parseFeatures(buffer: ArrayBuffer): Float32Array {
  const scale = new Float32Array(buffer, 0, DIM);
  const q = new Uint8Array(buffer, DIM * 4);
  if (q.length !== ROWS * DIM) throw new Error(`特徵檔大小不對：${q.length}`);
  return Float32Array.from(q, (v, i) => v * scale[i % DIM]);
}

/** 每訓練一步，101 張考題各被猜成哪一類：guesses[ep][第幾張]。ep 從 0（還沒訓練）到 epochs */
export function train(f: Float32Array, k: number, epochs: number, lr = 1e-3): Uint8Array[] {
  const rng = manualSeed(0);
  const w = Float64Array.from(rng.linear(DIM, 10).data);
  // nn.Linear 先抽 weight 再抽 bias，範圍都是 ±1/√512
  const b = Float64Array.from({ length: 10 }, () => (rng.rand() * 2 - 1) / Math.sqrt(DIM));
  const n = k * 10;
  const rows = Array.from({ length: n }, (_, i) => Math.floor(i / k) * 10 + (i % k));
  const [mw, vw, mb, vb] = [new Float64Array(w.length), new Float64Array(w.length), new Float64Array(10), new Float64Array(10)];
  const out: Uint8Array[] = [];
  const z = new Float64Array(10);
  const score = (row: number) => {
    const at = row * DIM;
    for (let c = 0; c < 10; c++) {
      let s = b[c];
      for (let d = 0, i = c * DIM; d < DIM; d++) s += w[i + d] * f[at + d];
      z[c] = s;
    }
  };
  for (let ep = 0; ; ep++) {
    out.push(
      Uint8Array.from({ length: ROWS - 100 }, (_, i) => {
        score(100 + i);
        return z.indexOf(Math.max(...z));
      }),
    );
    if (ep === epochs) return out;
    const gw = new Float64Array(w.length);
    const gb = new Float64Array(10);
    for (const row of rows) {
      score(row);
      const top = Math.max(...z);
      const e = z.map((v) => Math.exp(v - top));
      const sum = e.reduce((a, v) => a + v, 0);
      for (let c = 0; c < 10; c++) {
        const g = (e[c] / sum - (c === Math.floor(row / 10) ? 1 : 0)) / n;
        gb[c] += g;
        for (let d = 0, i = c * DIM, at = row * DIM; d < DIM; d++) gw[i + d] += g * f[at + d];
      }
    }
    const t = ep + 1;
    const [c1, c2] = [1 - 0.9 ** t, 1 - 0.999 ** t];
    const step = (p: Float64Array, g: Float64Array, m: Float64Array, v: Float64Array) => {
      for (let i = 0; i < p.length; i++) {
        m[i] = 0.9 * m[i] + 0.1 * g[i];
        v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
        p[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    };
    step(w, gw, mw, vw);
    step(b, gb, mb, vb);
  }
}
