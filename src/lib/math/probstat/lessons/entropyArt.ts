/** 第 6 課畫的東西：點心、紙條、同學的頭、「正」字。都直接用 px 畫，沒有狀態 */
import { PAPER, PENS, YELLOW, brush, type Pt } from '@/lib/math/paper';

type Ctx = CanvasRenderingContext2D;

const INK = PENS.ink.color;
const RED = PENS.red.color;
const GREEN = PENS.green.color;
const PALE = '#fff0bf';
const WASH = '#dfe7f3';

const shape = (g: Ctx, d: string | Path2D, fill: string | null = PAPER, line: string | null = INK, width = 4): void => {
  const p = typeof d === 'string' ? new Path2D(d) : d;
  if (fill) {
    g.fillStyle = fill;
    g.fill(p);
  }
  if (!line) return;
  g.strokeStyle = line;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  g.stroke(p);
};
const dots = (g: Ctx, list: readonly Pt[], r: number, color = INK): void => {
  g.fillStyle = color;
  for (const [x, y] of list) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
};

/* ------------------------------------------------ 六種點心，畫在 100×100 的格子裡，中心是原點 */

const SNACKS: ((g: Ctx) => void)[] = [
  // 鹹酥雞：堆到冒出來，紙袋有紅線
  (g) => {
    shape(g, 'M-30 -8C-42 -24 -26 -45 -6 -40C6 -50 30 -44 32 -28C46 -18 36 4 28 12L-24 14C-32 8 -36 0 -30 -8Z', YELLOW, INK, 4.4);
    for (const [x, y, a] of [[-18, -22, 0.4], [2, -28, -0.5], [18, -18, 0.8], [-6, -10, -0.2], [14, -34, 0.2], [24, -4, -0.6], [-22, -4, 1]] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      shape(g, 'M-5 0C-3 -4 3 -4 5 0', null, INK, 3);
      g.restore();
    }
    shape(g, 'M-34 2L-28 44L28 45L36 0L22 7L10 0L-2 8L-14 1L-24 8Z', PAPER, INK, 4.4);
    for (const x of [-16, 0, 16]) shape(g, `M${x} 16L${x * 0.92} 40`, null, RED, 4);
  },
  // 珍奶：封膜杯，粗吸管，珍珠沉在底下
  (g) => {
    shape(g, 'M6 -26L16 -50', null, INK, 11);
    shape(g, 'M6 -26L16 -50', null, PAPER, 4.6);
    shape(g, 'M-26 -26L-18 42C-10 47 10 47 18 42L26 -26Z', PAPER, INK, 4.4);
    shape(g, 'M-24.6 -13L-18 42C-10 47 10 47 18 42L24.6 -13C10 -8 -8 -18 -24.6 -13Z', PALE, null);
    shape(g, 'M-26 -26L-18 42C-10 47 10 47 18 42L26 -26Z', null, INK, 4.4);
    shape(g, 'M-30 -26L30 -26', null, INK, 6);
    dots(g, [[-11, 37], [0, 39], [11, 37], [-13, 27], [-3, 28.5], [8, 27.5], [-8, 18], [4, 18.5], [14, 19]], 5);
  },
  // 車輪餅：厚厚一圈，烤痕在上面
  (g) => {
    shape(g, 'M-38 -8L-38 14C-38 32 38 32 38 14L38 -8Z', YELLOW, INK, 4.4);
    for (const x of [-28, -17, -6, 6, 17, 28]) shape(g, `M${x} ${9 - Math.abs(x) * 0.12}L${x} ${20 - Math.abs(x) * 0.16}`, null, INK, 3);
    shape(g, 'M-38 -8C-38 -30 38 -30 38 -8C38 12 -38 12 -38 -8Z', PALE, INK, 4.4);
    shape(g, 'M-24 -9C-24 -21 24 -21 24 -9C24 2 -24 2 -24 -9Z', null, INK, 2.8);
    shape(g, 'M-9 -9C-6 -14 6 -14 9 -9C6 -4 -6 -4 -9 -9Z', INK, null);
  },
  // 布丁：焦糖往下流
  (g) => {
    shape(g, 'M-42 32C-30 40 30 40 42 32', null, INK, 4.4);
    shape(g, 'M-20 -24L-32 30C-20 36 20 36 32 30L20 -24Z', YELLOW, INK, 4.4);
    shape(g, 'M-21 -23C-16 -32 16 -32 21 -23L25 -6C20 -2 18 -12 13 -8C9 -3 6 2 1 -4C-4 -10 -8 2 -13 -2C-17 -8 -20 -4 -25 -6Z', INK, INK, 3);
    shape(g, 'M-10 -23C-4 -26 4 -26 9 -24', null, PAPER, 3);
  },
  // 茶葉蛋：滷到黑，殼裂開
  (g) => {
    shape(g, 'M0 -38C20 -38 32 -8 32 10C32 30 16 40 0 40C-16 40 -32 30 -32 10C-32 -8 -20 -38 0 -38Z', '#6d7fa3', INK, 4.4);
    shape(g, 'M-18 -24L-8 -10L-14 4L-2 14L-8 28L2 38M-8 -10L8 -14L16 -28M8 -14L18 2L8 14L-2 14M18 2L31 4M8 14L18 26L14 36M-14 4L-31 8M-8 28L-22 32', null, PAPER, 3.4);
  },
  // 榴槤
  (g) => {
    const spikes: Pt[] = [];
    for (let i = 0; i < 36; i++) {
      const t = (i / 36) * 2 * Math.PI;
      const r = i % 2 ? 1 : 1.24;
      spikes.push([Math.cos(t) * 33 * r, 5 + Math.sin(t) * 31 * r]);
    }
    const p = new Path2D();
    spikes.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    p.closePath();
    shape(g, 'M-3 -28C-5 -38 -2 -44 6 -46', null, GREEN, 8);
    shape(g, p, '#e3efe2', GREEN, 4.4);
    for (const [x, y] of [[-16, -8], [0, -12], [16, -7], [-8, 5], [9, 6], [-20, 10], [22, 11], [-2, 20], [14, 22], [-15, 23]] as const) shape(g, `M${x - 5} ${y + 4}L${x} ${y - 4}L${x + 5} ${y + 4}`, null, GREEN, 3);
  },
];

const cache = new Map<string, HTMLCanvasElement>();
/** 一樣點心畫一次就存起來；size 是畫面上的邊長 px */
export function snack(g: Ctx, kind: number, [x, y]: Pt, size: number, { tilt = 0, alpha = 1 } = {}): void {
  // 尺寸連續在變，存成幾個固定大小就好
  const px = [48, 96, 192, 384].find((s) => s >= size * 2) ?? 384;
  const key = `${kind}:${px}`;
  let art = cache.get(key);
  if (!art) {
    art = document.createElement('canvas');
    art.width = art.height = px * 1.1;
    const c = art.getContext('2d')!;
    c.scale(px / 100, px / 100);
    c.translate(55, 55);
    SNACKS[kind](c);
    cache.set(key, art);
  }
  const s = size * 1.1;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  if (tilt) g.rotate(tilt);
  g.drawImage(art, -s / 2, -s / 2, s, s);
  g.restore();
}

/* ------------------------------------------------ 傳過去的紙條 */

/** 折過的小紙條，中心在 at */
export function slip(g: Ctx, [x, y]: Pt, w: number, h: number, seed: number, { tilt = 0, line = INK, fill = PAPER } = {}): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  const [a, b] = [w / 2, h / 2];
  g.fillStyle = INK;
  g.globalAlpha *= 0.12;
  g.fillRect(-a + 3, -b + 4, w, h);
  g.globalAlpha /= 0.12;
  const c = Math.min(h * 0.3, 11);
  shape(g, `M${-a} ${-b}L${a - c} ${-b}L${a} ${-b + c}L${a} ${b}L${-a} ${b}Z`, fill, null);
  brush(g, [[-a, -b], [a - c, -b], [a, -b + c], [a, b], [-a, b], [-a, -b]], 'ink', { seed, width: 2, color: line, taper: 0 });
  shape(g, `M${a - c} ${-b}L${a - c} ${-b + c}L${a} ${-b + c}`, WASH, line, 1.6);
  g.restore();
}

/* ------------------------------------------------ 「正」字 */

/** 一個正字的五筆，畫在 1×1 的格子裡 */
const ZHENG: Pt[][] = [
  [[0.1, 0.12], [0.9, 0.08]],
  [[0.52, 0.1], [0.52, 0.9]],
  [[0.54, 0.48], [0.86, 0.46]],
  [[0.22, 0.42], [0.23, 0.9]],
  [[0.02, 0.92], [0.98, 0.9]],
];
/** 第 i 筆（從 0 數）的兩端，px */
export function tallyStroke(i: number, at: Pt, cell: number, perRow = Infinity): Pt[] {
  const n = Math.floor(i / 5);
  const [cx, cy] = [n % perRow, Math.floor(n / perRow)];
  const s = cell * 0.78;
  return ZHENG[i % 5].map(([x, y]) => [at[0] + cx * cell + x * s, at[1] + cy * cell + y * s] as Pt);
}

/* ------------------------------------------------ 兩個同學 */

/** r 是頭的半徑。who 0 是平頭男生，1 是綁辮子的女生。chew 0～1 是嘴巴張多大 */
export function classmate(g: Ctx, [x, y]: Pt, r: number, who: number, chew: number): void {
  g.save();
  g.translate(x, y);
  g.scale(r / 50, r / 50);
  if (who) {
    // 辮子在後面
    for (const s of [-1, 1]) {
      shape(g, `M${s * 40} 10C${s * 62} 14 ${s * 66} 34 ${s * 56} 48C${s * 48} 40 ${s * 44} 30 ${s * 38} 24Z`, INK, INK, 3);
      shape(g, `M${s * 50} 47L${s * 62} 50`, null, RED, 7);
    }
  }
  shape(g, 'M-44 0C-46 -34 -24 -48 0 -48C26 -48 46 -34 44 0C42 34 22 48 0 48C-22 48 -42 34 -44 0Z', PAPER, INK, 4.6);
  if (who) shape(g, 'M-45 2C-50 -36 -26 -52 0 -52C28 -52 50 -36 45 2C38 -8 30 -18 26 -24C10 -14 -26 -14 -34 -18C-38 -12 -42 -6 -45 2Z', INK, INK, 3);
  else {
    shape(g, 'M-45 -4C-50 -38 -26 -54 0 -54C28 -54 50 -38 45 -4L40 -16L-40 -16Z', INK, INK, 3);
    for (const s of [-1, 1]) shape(g, `M${s * 43} 0C${s * 55} -6 ${s * 56} 14 ${s * 42} 14`, PAPER, INK, 4);
  }
  dots(g, [[-16, 2], [16, 2]], 4.6);
  shape(g, who ? 'M-24 -6L-10 -6M10 -6L24 -6' : 'M-25 -7L-11 -9M11 -9L25 -7', null, INK, 3.4);
  // 塞得鼓鼓的臉頰
  shape(g, 'M-36 12C-28 6 -20 12 -22 20M36 12C28 6 20 12 22 20', null, RED, 3.2);
  const m = 3 + chew * 9;
  shape(g, `M-9 23C-6 ${23 - m} 6 ${23 - m} 9 23C6 ${23 + m} -6 ${23 + m} -9 23Z`, INK, INK, 3);
  g.restore();
}
