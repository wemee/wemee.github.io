/** torchvision 的三個隨機增強，算法照它的 functional 寫，數字對得起來（augment.test.ts）。 */
import type { Rng } from '@/lib/kit/rng';

/** RGB 三個一組、0～255，邊長 n 的正方形 */
export interface Tile {
  n: number;
  rgb: Uint8ClampedArray;
}

/** RandomCrop(n, padding)：四周補黑邊，再從裡面隨機切回 n。shift 是切的位置往右下移多少 */
export function crop({ n, rgb }: Tile, dx: number, dy: number): Tile {
  const out = new Uint8ClampedArray(rgb.length);
  for (let y = 0; y < n; y++) {
    const sy = y + dy;
    if (sy < 0 || sy >= n) continue;
    for (let x = 0; x < n; x++) {
      const sx = x + dx;
      if (sx < 0 || sx >= n) continue;
      for (let c = 0; c < 3; c++) out[(y * n + x) * 3 + c] = rgb[(sy * n + sx) * 3 + c];
    }
  }
  return { n, rgb: out };
}

export function flip({ n, rgb }: Tile): Tile {
  const out = new Uint8ClampedArray(rgb.length);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) out[(y * n + x) * 3 + c] = rgb[(y * n + n - 1 - x) * 3 + c];
  return { n, rgb: out };
}

const gray = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** ColorJitter 的四個動作，照 brightness → contrast → saturation → hue 的順序。hue 是色相環的幾分之一圈 */
export function jitter({ n, rgb }: Tile, { b = 1, c = 1, s = 1, hue = 0 }: { b?: number; c?: number; s?: number; hue?: number }): Tile {
  const out = new Uint8ClampedArray(rgb.length);
  let mean = 0;
  for (let i = 0; i < rgb.length; i += 3) mean += gray(Math.min(255, rgb[i] * b), Math.min(255, rgb[i + 1] * b), Math.min(255, rgb[i + 2] * b));
  mean /= n * n;
  const cap = (v: number) => Math.min(255, Math.max(0, v));
  for (let i = 0; i < rgb.length; i += 3) {
    let p = [rgb[i], rgb[i + 1], rgb[i + 2]].map((v) => cap(cap(v * b) * c + mean * (1 - c)));
    const y = gray(p[0], p[1], p[2]);
    p = p.map((v) => cap(v * s + y * (1 - s)));
    if (hue) p = turn(p, hue);
    out[i] = p[0];
    out[i + 1] = p[1];
    out[i + 2] = p[2];
  }
  return { n, rgb: out };
}

/** 這個顏色在色相環上的位置，0～1。紅是 0，綠是 1/3，藍是 2/3 */
export function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return (((h / 6) % 1) + 1) % 1;
}

function turn([r, g, b]: number[], hue: number): number[] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const h = (((hueOf(r, g, b) + hue) % 1) + 1) % 1;
  return [5, 3, 1].map((k) => {
    // HSV → RGB 的一行寫法：三個顏色只差在色相環上的起點
    const t = (k + h * 6) % 6;
    return max - (max - min) * Math.max(0, Math.min(t, 4 - t, 1));
  });
}

export interface Recipe {
  /** 補幾成的邊（padding / 邊長） */
  pad: number;
  flip: boolean;
  hue: number;
}
export interface Draw {
  dx: number;
  dy: number;
  flipped: boolean;
  b: number;
  c: number;
  s: number;
  hue: number;
}

/** 擲一次骰子。骰子先擲好、再乘上設定：拖設定的時候每一格是慢慢變，不是整批重抽 */
export function roll(rng: Rng): Draw {
  const u = () => rng.next() * 2 - 1;
  return { dx: u(), dy: u(), flipped: rng.next() < 0.5, b: 1 + 0.2 * u(), c: 1 + 0.2 * u(), s: 1 + 0.2 * u(), hue: u() };
}

export function augment(tile: Tile, d: Draw, r: Recipe): Tile {
  const pad = r.pad * tile.n;
  let t = crop(tile, Math.round(d.dx * pad), Math.round(d.dy * pad));
  if (r.flip && d.flipped) t = flip(t);
  return jitter(t, { b: d.b, c: d.c, s: d.s, hue: d.hue * r.hue });
}
