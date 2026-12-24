/**
 * 「甲上」：一顆紅色日期章。記錄存在 localStorage `wemee:math:stamps`，
 * 格式 { 作品 id: 'YYYY-MM-DD' }。封面、目錄、課程頁都從這裡讀。
 */
import { read, write as save } from '@/lib/kit';
import { noise } from './pen';

const KEY = 'wemee:math:stamps';
export type Stamps = Record<string, string>;

const ok = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);

export const stamps = (): Stamps => read<Stamps>(KEY, {}, ok);
export const hasStamp = (id: string): boolean => id in stamps();

/** 第一次拿到才寫（日期是第一次做出來那天），回傳是不是新的 */
export function award(id: string, today = new Date()): boolean {
  const all = stamps();
  if (id in all) return false;
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  save(KEY, { ...all, [id]: day });
  return true;
}

/** '2026-12-24' → '115.12.24'，學校用的是民國年 */
export function rocDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${y - 1911}.${m}.${d}`;
}

const RED = '#d92a18';
const cache = new Map<string, HTMLCanvasElement>();

/** 蓋一顆章。r 是半徑 px；小於 30 的時候字會糊，只留外框和「甲上」 */
export function drawStamp(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  { day = '', angle = -0.18, seed = 1, alpha = 0.92, font = "'Huninn', 'PingFang TC', sans-serif" } = {},
): void {
  const key = `${Math.round(r)}|${day}|${seed}|${font}`;
  let tile = cache.get(key);
  if (!tile) {
    tile = ink(r, day, seed, font);
    cache.set(key, tile);
    if (cache.size > 60) cache.delete(cache.keys().next().value!);
  }
  const s = r * 2.3;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.globalAlpha *= alpha;
  g.globalCompositeOperation = 'multiply';
  g.drawImage(tile, -s / 2, -s / 2, s, s);
  g.restore();
}

/** 字體載好之後要重蓋一次 */
export const clearStampCache = () => cache.clear();

function ink(r: number, day: string, seed: number, font: string): HTMLCanvasElement {
  const scale = 2;
  const size = Math.ceil(r * 2.3 * scale);
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  const g = tile.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(size / scale / 2, size / scale / 2);
  g.strokeStyle = g.fillStyle = RED;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const ring = (radius: number, width: number) => {
    g.lineWidth = width;
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * 2 * Math.PI;
      const q = radius + noise(i / 7, seed) * r * 0.012;
      g.lineTo(Math.cos(t) * q, Math.sin(t) * q);
    }
    g.closePath();
    g.stroke();
  };
  const small = r < 30;
  ring(r * 0.96, Math.max(r * 0.065, 1.6));
  if (!small) ring(r * 0.85, Math.max(r * 0.02, 0.8));
  const text = (s: string, ty: number, px: number, bold: number) => {
    g.font = `${px}px ${font}`;
    g.lineWidth = px * bold;
    g.lineJoin = 'round';
    g.strokeText(s, 0, ty);
    g.fillText(s, 0, ty);
  };
  text('甲上', small ? r * 0.04 : r * 0.02, r * (small ? 0.78 : 0.68), 0.07);
  if (!small) {
    g.lineWidth = Math.max(r * 0.022, 0.9);
    for (const side of [-1, 1]) {
      const ly = side * r * 0.4;
      const half = Math.sqrt((r * 0.85) ** 2 - ly ** 2);
      g.beginPath();
      g.moveTo(-half, ly);
      g.lineTo(half, ly);
      g.stroke();
    }
    text('挫屎勇閱', -r * 0.585, r * 0.23, 0.03);
    text(day ? rocDate(day) : '數學', r * 0.585, r * 0.21, 0.03);
  }
  // 印泥沒沾勻：一邊淡一點，加上細小的白點
  const image = g.getImageData(0, 0, size, size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const i = (py * size + px) * 4 + 3;
      if (!image.data[i]) continue;
      const patch = 0.5 + 0.5 * noise(px / (13 * scale) + py / (31 * scale), seed + 4) * noise(py / (11 * scale), seed + 8);
      const speck = noise(px / 1.7, py + seed) * noise(py / 1.7, px + seed * 3);
      image.data[i] *= speck > 0.38 - patch * 0.12 ? 0.25 : 0.72 + 0.28 * patch;
    }
  }
  g.putImageData(image, 0, 0);
  return tile;
}
