/**
 * 粉筆的質感。筆畫先畫成平滑的白線（一粗一細），再用固定在黑板上的顆粒咬掉一部分：
 * 顆粒跟著板子走而不是跟著筆畫走，重疊、補筆才像真的寫在同一塊板子上。
 */
import { createRng } from '@/lib/kit';
import { BOARD, STROKE_WIDTH, type Stroke } from '@/lib/digits/ink';

type Ctx = CanvasRenderingContext2D;
export type Make = (w: number, h: number) => HTMLCanvasElement;
export const CHALK = '#f6f4ea';

/** bite：咬掉多少。soft 是中間、rough 是邊緣 */
function grain(make: Make, bite: 'soft' | 'rough'): HTMLCanvasElement {
  const size = 256;
  const canvas = make(size, size);
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const rng = createRng(bite === 'soft' ? 5 : 9);
  const fine = Float32Array.from({ length: size * size }, () => rng.next());
  const at = (x: number, y: number) => fine[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // 往右下拖一點的顆粒，像手的方向
      const v = at(x, y) * 0.4 + at(x + 1, y + 1) * 0.25 + at(x - 1, y) * 0.2 + at(x, y - 1) * 0.15;
      const cut = bite === 'soft' ? Math.max(0, (v - 0.56) * 2.6) : Math.max(0, (v - 0.44) * 6);
      image.data[(y * size + x) * 4 + 3] = Math.min(bite === 'soft' ? 0.62 : 1, cut) * 255;
    }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface Grain {
  soft: HTMLCanvasElement;
  rough: HTMLCanvasElement;
}
export const createGrain = (make: Make): Grain => ({ soft: grain(make, 'soft'), rough: grain(make, 'rough') });

const bite = (ctx: Ctx, texture: HTMLCanvasElement, density: number) => {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const pattern = ctx.createPattern(texture, 'repeat')!;
  ctx.setTransform(density, 0, 0, density, 0, 0);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, ctx.canvas.width / density, ctx.canvas.height / density);
  ctx.restore();
};

/** 一塊可以寫粉筆字的面。座標是 BOARD 單位，pixels 是這塊面的邊長（實際像素） */
export function createChalk(make: Make, grains: Grain, pixels: number, density: number) {
  const scale = pixels / BOARD;
  const core = make(pixels, pixels).getContext('2d')!;
  const edge = make(pixels, pixels).getContext('2d')!;
  const temp = make(pixels, pixels).getContext('2d')!;
  for (const ctx of [core, edge]) {
    ctx.scale(scale, scale);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = CHALK;
  }
  const run = (ctx: Ctx, stroke: Stroke, from: number, width: number) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    const start = Math.max(0, from - 1);
    ctx.moveTo(stroke[start * 2], stroke[start * 2 + 1]);
    if (stroke.length === 2) ctx.lineTo(stroke[0] + 0.01, stroke[1]);
    for (let i = start + 1; i * 2 < stroke.length; i++) ctx.lineTo(stroke[i * 2], stroke[i * 2 + 1]);
    ctx.stroke();
  };
  return {
    pixels,
    /** 從第 from 個點開始補畫 */
    stroke(stroke: Stroke, from = 0) {
      run(core, stroke, from, STROKE_WIDTH * 0.76);
      run(edge, stroke, from, STROKE_WIDTH * 1.06);
    },
    /** 直接畫東西上去（照片抄來的字） */
    paste(draw: (ctx: Ctx, scale: number) => void) {
      for (const ctx of [core, edge]) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        draw(ctx, scale);
        ctx.restore();
      }
    },
    /** 板擦走過去 */
    rub(ax: number, ay: number, bx: number, by: number, width: number) {
      for (const ctx of [core, edge]) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx + 0.01, by);
        ctx.stroke();
        ctx.restore();
      }
    },
    clear() {
      for (const ctx of [core, edge]) ctx.clearRect(0, 0, BOARD, BOARD);
    },
    /** 疊好顆粒，畫到真的看得到的那張 */
    show(target: Ctx) {
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.clearRect(0, 0, target.canvas.width, target.canvas.height);
      for (const [layer, texture] of [[edge, grains.rough], [core, grains.soft]] as const) {
        temp.setTransform(1, 0, 0, 1, 0, 0);
        temp.clearRect(0, 0, pixels, pixels);
        temp.drawImage(layer.canvas, 0, 0);
        bite(temp, texture, density);
        target.drawImage(temp.canvas, 0, 0, target.canvas.width, target.canvas.height);
      }
    },
  };
}
export type Chalk = ReturnType<typeof createChalk>;

/** 小圖：把一組筆畫縮進 size×size，留邊。線不會細到看不見 */
export function drawTiny(ctx: Ctx, strokes: Stroke[], x: number, y: number, size: number, color = CHALK) {
  const all = strokes.flat();
  const xs = all.filter((_, i) => i % 2 === 0);
  const ys = all.filter((_, i) => i % 2 === 1);
  const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const line = Math.max(STROKE_WIDTH, 0);
  const zoom = Math.min(size / (Math.max(r - l, b - t) + line), size / 110);
  ctx.save();
  ctx.translate(x + size / 2 - ((l + r) / 2) * zoom, y + size / 2 - ((t + b) / 2) * zoom);
  ctx.scale(zoom, zoom);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  for (const s of strokes) {
    ctx.beginPath();
    ctx.moveTo(s[0], s[1]);
    ctx.lineTo(s[0] + 0.01, s[1]);
    for (let i = 2; i < s.length; i += 2) ctx.lineTo(s[i], s[i + 1]);
    ctx.stroke();
  }
  ctx.restore();
}

/** 28×28 用粉筆方塊畫出來。每格的大小和亮度都跟著數值走 */
export function drawSight(ctx: Ctx, pixels: ArrayLike<number> | null, x: number, y: number, size: number, grid = true) {
  const cell = size / 28;
  if (grid) {
    ctx.strokeStyle = CHALK;
    ctx.globalAlpha = 0.13;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const p = Math.round(i * cell) + 0.5;
      ctx.moveTo(x + p, y);
      ctx.lineTo(x + p, y + size);
      ctx.moveTo(x, y + p);
      ctx.lineTo(x + size, y + p);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (!pixels) return;
  ctx.fillStyle = CHALK;
  for (let i = 0; i < 784; i++) {
    const v = pixels[i];
    if (v < 0.02) continue;
    const gap = grid ? 0.5 : 0;
    ctx.globalAlpha = 0.08 + v * 0.9;
    ctx.fillRect(x + (i % 28) * cell + gap, y + Math.floor(i / 28) * cell + gap, cell - gap, cell - gap);
  }
  ctx.globalAlpha = 1;
}
