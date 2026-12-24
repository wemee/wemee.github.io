import { INK } from '../colors';
import { MONO } from '../plot';
import { loadImage } from './data';
import type { Paint, Thumb } from './types';

/** Sobel 邊緣：每個像素看周圍 3×3，算左右差和上下差。顏色是邊的方向，亮度是差多少 */
export function sobel(gray: Float32Array, w: number, h: number): { gx: Float32Array; gy: Float32Array } {
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const p = (dx: number, dy: number) => gray[i + dy * w + dx];
      gx[i] = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
      gy[i] = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
    }
  }
  return { gx, gy };
}

export function paintCv(photo: CanvasImageSource): Paint {
  const W = 512;
  const H = 320;
  const board = document.createElement('canvas');
  board.width = W;
  board.height = H;
  const g = board.getContext('2d')!;
  g.drawImage(photo, 0, 0, W, H);
  const src = g.getImageData(0, 0, W, H);
  const gray = Float32Array.from({ length: W * H }, (_, i) => src.data[i * 4] * 0.299 + src.data[i * 4 + 1] * 0.587 + src.data[i * 4 + 2] * 0.114);
  const { gx, gy } = sobel(gray, W, H);
  const img = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const m = Math.min(1, Math.hypot(gx[i], gy[i]) / 420);
    const a = Math.atan2(gy[i], gx[i]) * 2; // 兩倍角：左亮右暗和左暗右亮算同一個方向
    img.data[i * 4] = (0.55 + 0.45 * Math.cos(a)) * 255 * m;
    img.data[i * 4 + 1] = 33 * (1 - m) + (0.55 + 0.45 * Math.cos(a - 2.1)) * 255 * m;
    img.data[i * 4 + 2] = 43 * (1 - m) + (0.55 + 0.45 * Math.cos(a + 2.1)) * 255 * m;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);

  return (ctx, w, h, t) => {
    // 裁成填滿，不要壓扁
    const k = Math.max(w / W, h / H);
    const ox = (w - W * k) / 2;
    const oy = (h - H * k) / 2;
    const u = 0.5 - 0.5 * Math.cos((t / 9) * Math.PI * 2 + 0.9);
    const x = w * (0.06 + 0.88 * u);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(photo, ox, oy, W * k, H * k);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, x, h);
    ctx.clip();
    ctx.drawImage(board, ox, oy, W * k, H * k);
    ctx.restore();
    ctx.fillStyle = INK.white;
    ctx.fillRect(x - 1.5, 0, 3, h);

    // 掃描線上那顆 3×3 正在看的九個數字
    const s = w / 490;
    const y = h * (0.5 + 0.28 * Math.sin(t * 0.9));
    const px = Math.min(W - 2, Math.max(1, Math.round((x - ox) / k)));
    const py = Math.min(H - 2, Math.max(1, Math.round((y - oy) / k)));
    const c = Math.max(26, 30 * s);
    const right = x < w / 2;
    const bx = right ? x + 12 * s : x - 12 * s - c * 3;
    const by = Math.max(6, Math.min(h - c * 3 - 6, y - c * 1.5));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${c * 0.38}px ${MONO}`;
    for (let r = 0; r < 3; r++) {
      for (let q = 0; q < 3; q++) {
        const v = Math.round(gray[(py + r - 1) * W + px + q - 1]);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(bx + q * c, by + r * c, c, c);
        ctx.fillStyle = v > 128 ? '#000' : '#fff';
        ctx.fillText(String(v), bx + (q + 0.5) * c, by + (r + 0.54) * c);
      }
    }
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, c * 3, c * 3);
  };
}

const thumb: Thumb = {
  ratio: 1.6,
  alt: '一張照片被一條掃描線掃過，掃過的地方變成用顏色標方向的邊緣',
  make: async () => paintCv(await loadImage('/lab/data/face-512.webp')),
};
export default thumb;
