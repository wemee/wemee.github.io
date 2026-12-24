/** 八堂共用的長相：深藍 → 紫 → 米白，格子的邊保持清楚。 */
import { sound } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { INK, rampRGB } from '../colors';
import { bitmap, type Ctx } from '../plot';
import { PIXELS, SIZE } from './unet';

/** 一張圖，值在 [-1, 1]（超出去的夾回來，跟 notebook 的 clamp 一樣） */
export function picture(ctx: Ctx, values: ArrayLike<number>, x: number, y: number, size: number, n = SIZE) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bitmap(n, n, (r, c) => rampRGB('dusk', (values[r * n + c] + 1) / 2)), x, y, size, size);
  ctx.restore();
}

/** torch.randn(32, 32)。種子一樣，雪花就一樣 */
export function snow(seed?: number | string, count = PIXELS): Float32Array {
  const rng = createRng(seed);
  return Float32Array.from({ length: count }, () => rng.gauss());
}

/** x_t = √ᾱ·x0 + √(1−ᾱ)·ε */
export function qSample(x0: ArrayLike<number>, ab: number, noise: ArrayLike<number>): Float32Array {
  const a = Math.sqrt(ab);
  const b = Math.sqrt(1 - ab);
  return Float32Array.from({ length: x0.length }, (_, i) => a * x0[i] + b * noise[i]);
}

/** 圖的四周留一條細邊，暗的圖才不會跟底色糊在一起 */
export function frame(ctx: Ctx, x: number, y: number, size: number, color: string = INK.line) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1); // 畫在裡面，貼著畫布邊的圖四條線才都看得到
}

/** 瞇起眼睛：每個像素跟旁邊的平均。雜訊互相抵消，藏在底下的圖會留著 */
export function squint(values: ArrayLike<number>, sigma = 2, n = SIZE): Float32Array {
  const reach = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const blur = (src: ArrayLike<number>, step: number, across: number) => {
    const out = new Float32Array(n * n);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        let sum = 0;
        let w = 0;
        for (let d = -reach; d <= reach; d++) {
          if (b + d < 0 || b + d >= n) continue;
          sum += k[d + reach] * src[a * across + (b + d) * step];
          w += k[d + reach];
        }
        out[a * across + b * step] = sum / w;
      }
    }
    return out;
  };
  return blur(blur(values, 1, n), n, 1);
}

/** 0.36 → 36%，0.0055 → 0.6% */
export const pct = (v: number) => `${v < 0.1 ? (v * 100).toFixed(1) : Math.round(v * 100)}%`;

/** 兩張圖有多像：-1～1，1 是一樣。0.8 以上，看起來就是同一個字 */
export function alike(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = a.length;
  let [ma, mb] = [0, 0];
  for (let i = 0; i < n; i++) (ma += a[i] / n), (mb += b[i] / n);
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < n; i++) (ab += (a[i] - ma) * (b[i] - mb)), (aa += (a[i] - ma) ** 2), (bb += (b[i] - mb) ** 2);
  return ab / Math.sqrt(aa * bb);
}

/** 雜訊佔多少，嘶嘶聲就多大 */
export const hiss = (share: number) =>
  sound.noise({ attack: 0.02, hold: 0.04, release: 0.16, gain: 0.05 * share * share, filter: { type: 'bandpass', freq: 2600 + 2400 * share, q: 0.5 }, id: 'snow', gap: 60 });
