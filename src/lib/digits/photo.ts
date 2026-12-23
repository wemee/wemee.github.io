/** 照片裡的字抄到黑板上：找出筆畫、變成黑底白字、放到剛好的大小。之後就跟用粉筆寫的一樣走 look() */
import { BOARD, STROKE_WIDTH, type Box } from './ink';

export interface Lifted {
  /** 每個像素是不是筆畫 */
  mask: Uint8Array;
  width: number;
  height: number;
  box: Box;
  /** 照片裡的筆畫大約幾像素粗 */
  thick: number;
}

type Pixels = Pick<ImageData, 'data' | 'width' | 'height'>;

/** 找不到字回 null */
export function lift({ data, width, height }: Pixels): Lifted | null {
  const n = width * height;
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3] / 255; // 透明的地方當白紙
    gray[i] = (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) * a + 255 * (1 - a);
  }
  // 和附近的平均比，紙上有陰影、光線一邊亮一邊暗也沒關係
  const near = blur(gray, width, height, Math.round(Math.max(width, height) / 7));
  const diff = gray.map((v, i) => v - near[i]);
  // 筆畫是少數，比附近暗的多還是亮的多，看差得最遠的是哪一邊
  let dark = 0;
  let light = 0;
  for (const d of diff) {
    if (d < 0) dark = Math.max(dark, -d);
    else light = Math.max(light, d);
  }
  const mid = [...gray].sort((a, b) => a - b)[n >> 1];
  const sign = mid > 128 ? -1 : 1;
  const strongest = sign < 0 ? dark : light;
  if (strongest < 36) return null;
  const cut = Math.max(22, strongest * 0.38);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = diff[i] * sign > cut ? 1 : 0;

  dropSpecks(mask, width, height);
  let area = 0;
  let edge = 0;
  let [l, t, r, b] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!mask[i]) continue;
      area++;
      if (!x || !y || x === width - 1 || y === height - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width]) edge++;
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
    }
  if (area < 30 || area > n * 0.45) return null;
  return { mask, width, height, box: { x: l, y: t, w: r - l + 1, h: b - t + 1 }, thick: Math.max(1, (2 * area) / edge) };
}

/** 三趟方框平均，積分圖算，大小無關 */
function blur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) {
      row += src[y * w + x];
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [x0, y0, x1, y1] = [Math.max(0, x - radius), Math.max(0, y - radius), Math.min(w, x + radius + 1), Math.min(h, y + radius + 1)];
      const at = (px: number, py: number) => sum[py * (w + 1) + px];
      out[y * w + x] = (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / ((x1 - x0) * (y1 - y0));
    }
  return out;
}

/** 紙上的灰塵、格線的碎屑：比最大那一塊小很多的都不算字 */
function dropSpecks(mask: Uint8Array, w: number, h: number) {
  const id = new Int32Array(mask.length);
  const sizes = [0];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || id[start]) continue;
    const name = sizes.length;
    sizes.push(0);
    stack.push(start);
    id[start] = name;
    while (stack.length) {
      const i = stack.pop()!;
      sizes[name]++;
      const x = i % w;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, i >= w], [i + w, i < w * (h - 1)]] as const)
        if (ok && mask[j] && !id[j]) {
          id[j] = name;
          stack.push(j);
        }
    }
  }
  const biggest = Math.max(...sizes);
  for (let i = 0; i < mask.length; i++) if (mask[i] && sizes[id[i]] < biggest * 0.04) mask[i] = 0;
}

/** 字在黑板上占多大：和一般人寫的差不多 */
const FIT = 176;

/**
 * 抄到畫布上（黑底以外的地方透明）。scale 是畫布一單位幾像素。
 * 原子筆的線太細，縮到 28×28 會不見，所以描粗到粉筆的寬度。
 */
export function copyOut(lifted: Lifted, ctx: CanvasRenderingContext2D, scale: number, make: (w: number, h: number) => HTMLCanvasElement) {
  const { mask, width, height, box, thick } = lifted;
  const src = make(width, height);
  const image = new ImageData(width, height);
  for (let i = 0; i < mask.length; i++) if (mask[i]) image.data.fill(255, i * 4, i * 4 + 4);
  src.getContext('2d')!.putImageData(image, 0, 0);
  const zoom = Math.min(FIT / Math.max(box.w, box.h), STROKE_WIDTH / thick * 1.6);
  const grow = Math.max(0, (STROKE_WIDTH - thick * zoom) / 2);
  const left = (BOARD - box.w * zoom) / 2;
  const top = (BOARD - box.h * zoom) / 2;
  const around = grow > 0.5 ? 16 : 1;
  for (let ring = grow; ring >= 0; ring -= 2.5)
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      ctx.drawImage(src, box.x, box.y, box.w, box.h, (left + Math.cos(a) * ring) * scale, (top + Math.sin(a) * ring) * scale, box.w * zoom * scale, box.h * zoom * scale);
    }
}
