/** 停車場的地板：柏油、白線、噴上去的字。全部是純函式，不碰頁面 */
import { createRng } from '@/lib/kit/rng';
import type { Cell } from '../layout';
import { canvas, letterMask, type Ctx } from './letters';

export const ASPHALT = '#3a3a41';
export const PAINT = '#f6f3ea';

/** 一塊可以無縫重複的柏油。石子大小跟著 scale（裝置像素比）走 */
export function asphaltTile(size: number, scale: number, seed = 7): HTMLCanvasElement {
  const rng = createRng(seed);
  const tile = canvas(size, size);
  const g = tile.getContext('2d')!;
  g.fillStyle = ASPHALT;
  g.fillRect(0, 0, size, size);
  const dot = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    // 跨過邊界的石子在對面補一半，接起來才沒有縫
    for (const ox of [0, x < r ? size : x > size - r ? -size : 0]) for (const oy of [0, y < r ? size : y > size - r ? -size : 0]) {
      g.beginPath();
      g.arc(x + ox, y + oy, r, 0, 7);
      g.fill();
      if (!ox && !oy) continue;
    }
  };
  const area = (size / scale) ** 2;
  const scatter = (per: number, min: number, max: number, color: () => string) => {
    for (let i = 0; i < area * per; i++) dot(rng.next() * size, rng.next() * size, (min + rng.next() ** 2 * (max - min)) * scale, color());
  };
  scatter(0.075, 0.4, 1.15, () => `rgba(10,9,16,${0.1 + rng.next() * 0.22})`);
  scatter(0.07, 0.35, 0.95, () => `rgba(206,202,216,${0.03 + rng.next() * 0.1})`);
  scatter(0.0035, 0.6, 1.3, () => `rgba(236,230,220,${0.1 + rng.next() * 0.16})`);
  return tile;
}

/** 可以無縫重複的雜訊，每格 cell 像素 */
function noise(size: number, cell: number, seed: number) {
  const n = Math.max(2, Math.round(size / cell));
  const rng = createRng(seed);
  const knots = Float32Array.from({ length: n * n }, () => rng.next());
  const step = n / size;
  return (x: number, y: number) => {
    const u = x * step, v = y * step;
    const i = u | 0, j = v | 0;
    let fx = u - i, fy = v - j;
    fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
    const i1 = (i + 1) % n, a = (j % n) * n, b = ((j + 1) % n) * n;
    const top = knots[a + (i % n)] * (1 - fx) + knots[a + i1] * fx;
    const low = knots[b + (i % n)] * (1 - fx) + knots[b + i1] * fx;
    return top * (1 - fy) + low * fy;
  };
}

/** 漆掉了多少的紋理：dest-out 用。wear 0＝剛噴的，1＝好幾年。先從凸起來的石子磨起，而且成片 */
function gritTile(size: number, scale: number, wear: number, seed: number): HTMLCanvasElement {
  const tile = canvas(size, size);
  const g = tile.getContext('2d')!;
  const image = g.createImageData(size, size);
  const stone = noise(size, 2.6 * scale, seed), sand = noise(size, 1.25 * scale, seed + 1), patch = noise(size, 38 * scale, seed + 2);
  const limit = 0.86 - wear * 0.36;
  for (let y = 0, i = 3; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const v = 0.55 * stone(x, y) + 0.45 * sand(x, y) + (patch(x, y) - 0.5) * (0.12 + wear * 0.34);
    const lost = (v - limit) / 0.07;
    image.data[i] = lost <= 0 ? 0 : lost >= 1 ? 235 : lost * 235;
  }
  g.putImageData(image, 0, 0);
  return tile;
}

const grits = new Map<string, HTMLCanvasElement>();
function grit(scale: number, wear: number) {
  const step = Math.round(Math.min(1, Math.max(0, wear)) * 5) / 5;
  const key = `${scale}/${step}`;
  if (!grits.has(key)) grits.set(key, gritTile(Math.round(256 * scale), scale, step, 41 + step * 10));
  return grits.get(key)!;
}

export interface PaintLook { scale: number; wear?: number; color?: string; shift?: number }

/** 把 shape 畫的東西變成地上的漆。shape 在自己的圖層上用不透明的顏色畫 */
export function paint(ctx: Ctx, w: number, h: number, look: PaintLook, shape: (g: Ctx) => void) {
  const { scale, wear = 0, color = PAINT, shift = 0 } = look;
  const layer = canvas(w, h);
  const g = layer.getContext('2d')!;
  shape(g);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = g.createPattern(grit(scale, wear), 'repeat')!;
  g.translate(shift, shift * 0.7);
  g.fillRect(-shift, -shift, w + shift, h + shift);
  ctx.save();
  // 噴漆會從鐵板底下滲出去一圈霧
  ctx.shadowColor = `rgba(246,243,234,${0.34 * (1 - wear)})`;
  ctx.shadowBlur = 9 * scale;
  ctx.globalAlpha = 1 - wear * 0.22;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/** 字：cells 的座標是 CSS 像素，畫布是裝置像素 */
export function paintCells(ctx: Ctx, w: number, h: number, cells: Cell[], look: PaintLook) {
  const k = look.scale;
  paint(ctx, w, h, look, (g) => {
    for (const c of cells) {
      const { mask, pad } = letterMask(c.ch, c.w * k, c.h * k);
      g.drawImage(mask, Math.round(c.x * k) - pad, Math.round(c.y * k) - pad);
    }
  });
}

/** 輪胎壓過去的兩道痕，直的，在畫布座標 */
export function tireTracks(ctx: Ctx, w: number, h: number, centers: number[], width: number, scale: number, across = false) {
  const layer = canvas(w, h);
  const g = layer.getContext('2d')!;
  const length = across ? w : h;
  for (const at of centers) {
    g.save();
    if (across) g.transform(0, 1, 1, 0, 0, 0);
    g.translate(at - width / 2, 0);
    const rib = width / 5;
    for (let y = -rib; y < length + rib; y += rib * 0.92) {
      g.fillStyle = 'rgba(20,18,26,.62)';
      for (let i = 0; i < 5; i++) {
        const lean = (i < 2 ? 1 : i > 2 ? -1 : 0) * rib * 0.34;
        g.beginPath();
        const x = i * rib, t = y + (i % 2) * rib * 0.45;
        g.moveTo(x + rib * 0.1, t);
        g.lineTo(x + rib * 0.88, t + lean);
        g.lineTo(x + rib * 0.88, t + lean + rib * 0.6);
        g.lineTo(x + rib * 0.1, t + rib * 0.6);
        g.fill();
      }
    }
    g.restore();
  }
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = g.createPattern(grit(scale, 0.8), 'repeat')!;
  g.fillRect(0, 0, w, h);
  ctx.drawImage(layer, 0, 0);
}
