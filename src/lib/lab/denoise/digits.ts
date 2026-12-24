/** MNIST 訓練集的前 100 張，順序跟 notebook 的 mnist[i] 一樣，也照它縮放到 32×32、[-1, 1]。 */
import { bytes, once } from './ready';
import { SIZE } from './unet';

export interface Digit {
  x: Float32Array;
  label: number;
}

const SIDE = 28;

/** torchvision 的 Resize(32)：對齊像素中心的雙線性內插 */
export function resize(src: ArrayLike<number>, from = SIDE, to = SIZE): Float32Array {
  const out = new Float32Array(to * to);
  const at = Array.from({ length: to }, (_, i) => {
    const p = Math.max(0, Math.min(from - 1, ((i + 0.5) * from) / to - 0.5));
    const a = Math.min(from - 2, Math.floor(p));
    return [a, p - a];
  });
  at.forEach(([r, fr], y) =>
    at.forEach(([c, fc], x) => {
      const k = r * from + c;
      out[y * to + x] = (src[k] * (1 - fc) + src[k + 1] * fc) * (1 - fr) + (src[k + from] * (1 - fc) + src[k + from + 1] * fc) * fr;
    }),
  );
  return out;
}

export function unpackMnist(data: Uint8Array): Digit[] {
  const each = (SIDE * SIDE) / 2;
  const count = data.length / (each + 1);
  return Array.from({ length: count }, (_, n) => {
    const raw = Float32Array.from({ length: SIDE * SIDE }, (_, i) => {
      const b = data[count + n * each + (i >> 1)];
      return (i % 2 ? b & 15 : b >> 4) / 7.5 - 1;
    });
    return { x: resize(raw), label: data[n] };
  });
}

export const loadMnist = once(async () => unpackMnist(new Uint8Array(await bytes('/lab/diffusion/from-scratch/mnist-100.bin'))));
