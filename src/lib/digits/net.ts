/**
 * 站上那個 MNIST 小網路（public/models/mnist/），自己算，不用 TF.js。
 * 28×28 → 卷積 16 → 池化 → 卷積 32 → 池化 → 64 → 10。約 110 萬次乘法，手機一次幾毫秒，寫字途中每一格都算得完。
 * 輸出和 TF.js 4.17.0 對過（net.test.ts，誤差在 1e-5 內）。
 */
export const SIDE = 28;
export const PIXELS = SIDE * SIDE;

const HALF = 14;
const QUARTER = 7;
const C1 = 16;
const C2 = 32;
const FLAT = QUARTER * QUARTER * C2;
const HIDDEN = 64;
const OUT = 10;

interface Manifest {
  weightsManifest: { paths: string[]; weights: { name: string; shape: number[] }[] }[];
}

export interface Net {
  /** 吃 784 個 0–1（黑底白字），回十個機率。回傳的陣列每次都是新的 */
  run(pixels: ArrayLike<number>): Float32Array;
  /**
   * 剛剛 run 的那張圖：每一格多一點墨，「說 to」比「說 from」多占多少便宜（分數差的梯度）。
   * 正的補上去對 to 有利，負的擦掉對 to 有利。要緊接在 run 後面叫。
   */
  pull(to: number, from: number): Float32Array;
}

export async function loadNet(base = '/models/mnist/'): Promise<Net> {
  const [manifest, weights] = await Promise.all([
    fetch(`${base}model.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`model.json ${r.status}`)))),
    fetch(`${base}group1-shard1of1.bin`).then((r) =>
      r.ok ? r.arrayBuffer() : Promise.reject(new Error(`權重檔 ${r.status}`)),
    ),
  ]);
  return createNet(manifest, weights);
}

export function createNet(manifest: Manifest, weights: ArrayBuffer): Net {
  let at = 0;
  const [k1, b1, k2, b2, k3, b3, k4, b4] = manifest.weightsManifest[0].weights.map(({ shape }) => {
    const size = shape.reduce((a, b) => a * b, 1);
    const part = new Float32Array(weights, at, size);
    at += size * 4;
    return part;
  });
  if (at !== weights.byteLength) throw new Error(`權重檔大小不對：${weights.byteLength}，應該是 ${at}`);

  const x = new Float32Array(PIXELS);
  const a1 = new Float32Array(PIXELS * C1);
  const p1 = new Float32Array(HALF * HALF * C1);
  const from1 = new Int32Array(p1.length); // 池化時是哪一格贏的，倒著算要用
  const a2 = new Float32Array(HALF * HALF * C2);
  const p2 = new Float32Array(FLAT);
  const from2 = new Int32Array(FLAT);
  const h = new Float32Array(HIDDEN);

  return {
    run(pixels) {
      for (let i = 0; i < PIXELS; i++) x[i] = pixels[i];
      conv(x, SIDE, 1, k1, b1, C1, a1);
      pool(a1, SIDE, C1, p1, from1);
      conv(p1, HALF, C1, k2, b2, C2, a2);
      pool(a2, HALF, C2, p2, from2);
      h.set(b3);
      for (let i = 0; i < FLAT; i++) {
        const v = p2[i];
        if (v) for (let j = 0, k = i * HIDDEN; j < HIDDEN; j++, k++) h[j] += v * k3[k];
      }
      const z = new Float32Array(b4);
      for (let j = 0; j < HIDDEN; j++) {
        if (h[j] <= 0) h[j] = 0;
        else for (let o = 0; o < OUT; o++) z[o] += h[j] * k4[j * OUT + o];
      }
      return softmax(z);
    },

    pull(to, from) {
      const gh = new Float32Array(HIDDEN);
      for (let j = 0; j < HIDDEN; j++) if (h[j] > 0) gh[j] = k4[j * OUT + to] - k4[j * OUT + from];
      const ga2 = new Float32Array(a2.length);
      for (let i = 0; i < FLAT; i++) {
        if (p2[i] <= 0) continue;
        let sum = 0;
        for (let j = 0, k = i * HIDDEN; j < HIDDEN; j++, k++) sum += gh[j] * k3[k];
        ga2[from2[i]] = sum;
      }
      const gp1 = unconv(ga2, HALF, C1, k2, C2);
      const ga1 = new Float32Array(a1.length);
      for (let i = 0; i < gp1.length; i++) if (p1[i] > 0) ga1[from1[i]] = gp1[i];
      return unconv(ga1, SIDE, 1, k1, C1);
    },
  };
}

/** 3×3、外圍補一圈 0、ReLU。陣列順序是 [y][x][頻道] */
function conv(src: Float32Array, side: number, ins: number, kernel: Float32Array, bias: Float32Array, outs: number, dst: Float32Array) {
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const d = (y * side + x) * outs;
      for (let o = 0; o < outs; o++) dst[d + o] = bias[o];
      for (let ky = 0; ky < 3; ky++) {
        const sy = y + ky - 1;
        if (sy < 0 || sy >= side) continue;
        for (let kx = 0; kx < 3; kx++) {
          const sx = x + kx - 1;
          if (sx < 0 || sx >= side) continue;
          const s = (sy * side + sx) * ins;
          const k = (ky * 3 + kx) * ins * outs;
          for (let i = 0; i < ins; i++) {
            const v = src[s + i]; // 大半是 0，跳過省一半時間
            if (v) for (let o = 0, w = k + i * outs; o < outs; o++, w++) dst[d + o] += v * kernel[w];
          }
        }
      }
      for (let o = 0; o < outs; o++) if (dst[d + o] < 0) dst[d + o] = 0;
    }
  }
}

/** conv 倒著走：dst 每一格的梯度分回 src */
function unconv(grad: Float32Array, side: number, ins: number, kernel: Float32Array, outs: number): Float32Array {
  const out = new Float32Array(side * side * ins);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const d = (y * side + x) * outs;
      for (let o = 0; o < outs; o++) {
        const g = grad[d + o];
        if (!g) continue;
        for (let ky = 0; ky < 3; ky++) {
          const sy = y + ky - 1;
          if (sy < 0 || sy >= side) continue;
          for (let kx = 0; kx < 3; kx++) {
            const sx = x + kx - 1;
            if (sx < 0 || sx >= side) continue;
            const s = (sy * side + sx) * ins;
            const k = (ky * 3 + kx) * ins * outs + o;
            for (let i = 0; i < ins; i++) out[s + i] += g * kernel[k + i * outs];
          }
        }
      }
    }
  }
  return out;
}

/** 2×2 取最大，順便記住是哪一格 */
function pool(src: Float32Array, side: number, channels: number, dst: Float32Array, from: Int32Array) {
  const half = side / 2;
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const corner = (y * 2 * side + x * 2) * channels;
      const d = (y * half + x) * channels;
      for (let c = 0; c < channels; c++) {
        let at = corner + c;
        for (const next of [at + channels, at + side * channels, at + (side + 1) * channels]) if (src[next] > src[at]) at = next;
        dst[d + c] = src[at];
        from[d + c] = at;
      }
    }
  }
}

function softmax(z: Float32Array): Float32Array {
  const top = Math.max(...z);
  let sum = 0;
  for (let i = 0; i < z.length; i++) sum += z[i] = Math.exp(z[i] - top);
  for (let i = 0; i < z.length; i++) z[i] /= sum;
  return z;
}
