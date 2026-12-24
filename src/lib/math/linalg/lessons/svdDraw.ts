/** 奇異值分解這一課的畫：墨點排成的圖、曬衣繩上的格子布、木夾子。座標都是 px */
import { clamp } from '@/lib/kit';
import { PAPER, PENS, YELLOW, brush, shade, write, type Pt } from '../../paper/pen';
import type { Plot } from '../../paper/plot';
import { cost, type Layers } from './svd';

type Ctx = CanvasRenderingContext2D;
const INK = PENS.ink.color;
const RED = PENS.red.color;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/* ------------------------------------------------ 布 */

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const [BLUE_RGB, RED_RGB, CLOTH_RGB] = [INK, RED, '#f1f4fb'].map(rgb);
/** 正的織藍線（塗黑），負的織紅線（擦掉），越接近 0 越白 */
function dye(v: number, into: Uint8ClampedArray, at: number): void {
  const k = Math.min(Math.abs(v), 1) ** 0.85;
  const c = v < 0 ? RED_RGB : BLUE_RGB;
  for (let i = 0; i < 3; i++) into[at + i] = CLOTH_RGB[i] + (c[i] - CLOTH_RGB[i]) * k;
  into[at + 3] = 255;
}
const peak = (a: Float64Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 1e-12);

function paint(w: number, h: number, value: (i: number, j: number) => number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(w, h);
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) dye(value(i, j), image.data, (i * w + j) * 4);
  g.putImageData(image, 0, 0);
  return canvas;
}

export interface Cloth {
  /** 一直乘一橫織出來的布，一格一個 px */
  cloth: HTMLCanvasElement;
  u: HTMLCanvasElement;
  v: HTMLCanvasElement;
}
export function weave({ rows, cols, u, v }: Layers, n: number): Cloth {
  const [a, b] = [peak(u[n]), peak(v[n])];
  return {
    cloth: paint(cols, rows, (i, j) => (u[n][i] * v[n][j]) / (a * b)),
    u: paint(1, rows, (i) => u[n][i] / a),
    v: paint(cols, 1, (_, j) => v[n][j] / b),
  };
}

function stretch(g: Ctx, image: HTMLCanvasElement, { x, y, w, h }: Box): void {
  g.save();
  // 放大要一格一格清楚，縮小要平均，不然會閃
  g.imageSmoothingEnabled = image.width > w || image.height > h;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, x, y, w, h);
  g.restore();
}

const edge = (g: Ctx, { x, y, w, h }: Box, width: number, seed: number, alpha = 1): void => {
  const c: Pt[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  c.forEach((p, n) => brush(g, [p, c[(n + 1) % 4]], 'ink', { width, seed: seed + n, taper: 0.1, wobble: Math.min(0.8, w / 40), alpha }));
};

/** 布紋：近看才有的經緯線 */
function threads(g: Ctx, { x, y, w, h }: Box, gap = 4): void {
  g.save();
  g.strokeStyle = 'rgb(255 255 255 / 0.28)';
  g.lineWidth = 1;
  g.beginPath();
  for (let a = x + gap / 2; a < x + w; a += gap) {
    g.moveTo(a, y);
    g.lineTo(a, y + h);
  }
  for (let b = y + gap / 2; b < y + h; b += gap) {
    g.moveTo(x, b);
    g.lineTo(x + w, b);
  }
  g.stroke();
  g.restore();
}

/** 毛邊：布的下緣一根根鬚 */
function fringe(g: Ctx, { x, y, w, h }: Box, long: number): void {
  g.save();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.globalAlpha *= 0.7;
  g.beginPath();
  for (let a = x + 1.5; a < x + w; a += 3.5) {
    const k = 0.7 + 0.5 * Math.abs(Math.sin(a * 12.9));
    g.moveTo(a, y + h);
    g.lineTo(a + Math.sin(a * 7.3) * 1.2, y + h + long * k);
  }
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 圖 */

/** 每一格一個墨點，越黑越大。格子少的時候改成方的，才像塗格子 */
export function dots(g: Ctx, a: ArrayLike<number>, n: number, { x, y, w }: Box, color = INK): void {
  const cell = w / n;
  g.save();
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < n * n; i++) {
    const v = a[i];
    if (v < 0.03) continue;
    const s = Math.sqrt(Math.min(v, 1));
    const cx = x + ((i % n) + 0.5) * cell;
    const cy = y + (Math.floor(i / n) + 0.5) * cell;
    if (n > 40) {
      const r = cell * 0.66 * s;
      g.moveTo(cx + r, cy);
      g.arc(cx, cy, r, 0, 7);
    } else {
      const r = cell * 0.47 * s;
      g.rect(cx - r, cy - r, r * 2, r * 2);
    }
  }
  g.fill();
  g.restore();
}

/* ------------------------------------------------ 版面 */

/** 夾子可以停的地方：停在 x 就是疊前 k 塊 */
export interface Stop {
  x: number;
  k: number;
}
export interface Rope {
  hangs: Box[];
  stops: Stop[];
  /** 掛不下的都在籃子裡 */
  basket: Box | null;
}
export interface Layout {
  small: boolean;
  /** 手機橫拿：圖吃滿整個高度，布、繩子、按鈕都到右半邊 */
  side: boolean;
  /** 大圖 */
  art: Box;
  /** 右邊那塊放大的布 */
  one: Box;
  /** 「第幾塊」那三行寫在哪、最多可以寫多寬 */
  words: { x: number; y: number; w: number };
  /** most：第一塊布最大可以多寬 */
  rope: { x0: number; x1: number; y: number; sag: number; most: number };
  /** 三顆按鈕：疊在右邊那欄的字下面，或（row）在最下面排成一列 */
  tools: Box;
  row: boolean;
}

/** 夾子連同抓著時變大的黃底，最高到繩子上面這麼多 px。右邊那欄的東西都要在這之上 */
export const CLIP_UP = 38;
const AIR = 10;
/** 放大的那塊布下面留給三行字，再下面才是三顆疊起來的按鈕 */
const WORDS = 118;
const UNDER = 138;
const STACK = { w: 172, h: 148 };

/** 橫拿的時候右半邊至少要這麼寬，三顆按鈕才排得下 */
const HALF = 300;

/** 紙邊以外、從 0 到 w 這塊地方怎麼擺 */
export function plan(w: number, h: number): Layout {
  // 又寬又矮的紙疊不下「圖、繩子、按鈕」三層，左右各一半圖比較大
  if (h < 540 && w > h * 1.3 && w - HALF - 48 > h - 178) return beside(w, h);
  const small = w < 620;
  if (small) {
    const size = Math.min(w * 0.72, w - 98, h - 178);
    const art = { x: 14, y: 12, w: size, h: size };
    const x = art.x + size + 24;
    const y = size < 240 ? 62 : 74;
    const rope = { x0: 10, x1: w - 10, y: art.y + size + 26, sag: 5, most: 56 };
    // 字寫在布下面或右邊，布各可以多大。矮的手機下面就是夾子，只能寫右邊
    const [under, right] = [rope.y - 32 - y - 81, w - x - 88];
    const one = Math.min(w - x - 10, 92, size * 0.34, Math.max(under, right));
    const words = under >= one ? { x: x - 8, y: y + one + 24, w: w - x } : { x: x + one + 12, y: y + 8, w: 66 };
    return { small, side: false, art, one: { x, y, w: one, h: one }, words, rope, tools: { x: 10, y: h - 54, w: w - 20, h: 44 }, row: true };
  }
  // 右邊那欄要放得下按鈕和「目前記了幾個數字」；左邊要讓開靜音鈕
  const size = Math.min(h - 220, w * 0.6, w - 336);
  const y = 34 + size + 42;
  const top = h < 640 ? 60 : 74;
  // 夾子會拉到右邊那欄底下，所以那一欄只能用到這裡。布太小就把按鈕改排到最下面一列
  const deep = y - CLIP_UP - AIR - top;
  const row = deep - UNDER - STACK.h < size * 0.3;
  const one = Math.min(deep - (row ? WORDS : UNDER + STACK.h), w - size - 142, 300);
  const x = Math.max((w - size - 62 - Math.max(one, 200)) / 2, 60);
  const art = { x, y: 34, w: size, h: size };
  const right = x + size + 62;
  return {
    small,
    side: false,
    art,
    one: { x: right, y: top, w: one, h: one },
    words: { x: right, y: top + one + 40, w: w - right - 10 },
    rope: { x0: 26, x1: w - 26, y, sag: 9, most: clamp(h - y - (row ? 84 : 22), 40, 100) },
    tools: row ? { x: 18, y: h - 58, w: w - 36, h: 44 } : { x: right, y: top + one + UNDER, ...STACK },
    row,
  };
}

function beside(w: number, h: number): Layout {
  const size = Math.min(h - 24, w - HALF - 48);
  const art = { x: 14, y: Math.max((h - size) / 2, 12), w: size, h: size };
  const x0 = art.x + size + 24;
  const x1 = w - 10;
  const tools = { x: x0, y: h - 54, w: x1 - x0, h: 44 };
  // 從下往上排：按鈕、掛在繩子上的布、夾子，剩下的高度給放大的那塊
  const most = clamp(h * 0.17, 36, 70);
  const y = tools.y - most - 24;
  const one = Math.min(y - CLIP_UP - AIR - 24, (x1 - x0) * 0.4, 150);
  return {
    small: true,
    side: true,
    art,
    one: { x: x0 + 12, y: 24, w: one, h: one },
    words: { x: x0 + 12 + one + 18, y: 38, w: x1 - x0 - one - 30 },
    rope: { x0: x0 + 4, x1: x1 - 4, y, sag: 5, most },
    tools,
    row: true,
  };
}

export const ropeAt = ({ rope }: Layout, x: number): number => rope.y + rope.sag * Math.sin(((x - rope.x0) / (rope.x1 - rope.x0)) * Math.PI);

/** 繩子上最多掛幾塊，再後面小到看不見 */
export const HUNG = 24;

/** 布掛在繩子上的位置。面積照著奇異值，越後面越小塊 */
export function hang(l: Layout, s: readonly number[]): Rope {
  const { x0, x1 } = l.rope;
  const more = s.length > HUNG;
  const { most } = l.rope;
  const [lead, tub] = l.small ? [18, 46] : [30, Math.min(most, 88)];
  const list = s.slice(0, HUNG).map((v) => Math.sqrt(v / s[0]));
  const gap = more ? (l.small ? 0.8 : 3) : s.length > 8 ? (l.small ? 2 : 5) : l.small ? 5 : 10;
  const room = x1 - x0 - lead * 2 - gap * list.length - (more ? tub : 0);
  const unit = Math.min(room / Math.max(list.reduce((a, b) => a + b, 0), 1e-9), most);
  let x = x0 + lead;
  const out: Rope = { hangs: [], stops: [], basket: null };
  list.forEach((k, i) => {
    const w = k * unit;
    out.hangs.push({ x, y: ropeAt(l, x + w / 2) + 3, w, h: w });
    out.stops.push({ x: x + w + gap / 2, k: i + 1 });
    x += w + gap;
  });
  if (more) {
    out.basket = { x: x1 - tub - (l.small ? 0 : 6), y: ropeAt(l, x1 - tub / 2) + (l.small ? 12 : 18), w: tub, h: tub * 0.62 };
    out.stops.push({ x: x1 - tub / 2 - (l.small ? 0 : 6), k: s.length });
  }
  return out;
}

/* ------------------------------------------------ 整張 */

export interface Flight {
  n: number;
  /** 0 還在繩子上，1 貼到圖上 */
  k: number;
}
export interface Scene {
  l: Layout;
  layers: Layers;
  cloth(n: number): Cloth;
  rope: Rope;
  /** 圖現在的樣子（正在變的時候是中間值） */
  now: ArrayLike<number>;
  n: number;
  /** 疊了幾塊 */
  k: number;
  /** 夾子的 x */
  pin: number;
  grab: number;
  /** 布被夾子帶到，晃多少 */
  sway: readonly number[];
  flights: readonly Flight[];
  /** 自己畫的時候：格線、哪幾排要用紅筆框起來 */
  board: boolean;
  marks: readonly { row: boolean; at: number }[];
  /** 從黑格開始的一筆，放手就會擦掉的那幾格 */
  wipe: ReadonlySet<number>;
  /** 圖下面寫的那一句 */
  caption: string;
}

export const layerOf = (lit: string | null): number => (lit && /^l\d+$/.test(lit) ? Number(lit.slice(1)) - 1 : -1);

export function drawScene(p: Plot, s: Scene): void {
  const { g } = p;
  const { l, layers, cloth: at, n } = s;
  const { hangs, basket } = s.rope;
  const total = layers.s.length;
  const { art, one, small } = l;
  let only = layerOf(p.lit);
  if (p.lit === 'lk') only = s.k - 1;
  if (only >= total) only = -1;

  /* 大圖 */
  g.fillStyle = '#ffffff';
  g.fillRect(art.x, art.y, art.w, art.h);
  if (s.board) {
    g.save();
    g.strokeStyle = '#a9c0e0';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < n; i++) {
      const d = Math.round((i * art.w) / n) + 0.5;
      g.moveTo(art.x + d, art.y);
      g.lineTo(art.x + d, art.y + art.h);
      g.moveTo(art.x, art.y + d);
      g.lineTo(art.x + art.w, art.y + d);
    }
    g.stroke();
    g.restore();
  }
  if (only >= 0) {
    stretch(g, at(only).cloth, art);
    threads(g, art, small ? 4 : 6);
  } else {
    dots(g, s.now, n, art);
    // 一口氣拉很多塊的時候，每塊都淡一點，才不會把圖蓋住
    const fresh = s.flights.filter((f) => f.k >= 1).length;
    for (const f of s.flights) if (f.k >= 1 && f.n < total) {
      // 貼上去的那一下：看得出這塊布塗了哪裡、擦了哪裡
      g.save();
      g.globalAlpha = (Math.max(1 - (f.k - 1) * 1.6, 0) * 0.6) / fresh;
      stretch(g, at(f.n).cloth, art);
      g.restore();
    }
  }
  g.fillStyle = 'rgb(255 255 255 / 0.74)';
  for (const c of s.wipe) g.fillRect(art.x + ((c % n) * art.w) / n, art.y + (Math.floor(c / n) * art.h) / n, art.w / n, art.h / n);
  edge(g, art, small ? 2 : 2.6, 20);
  for (const m of s.marks) {
    const c = art.w / n;
    const b = m.row ? { x: art.x - 3, y: art.y + m.at * c, w: art.w + 6, h: c } : { x: art.x + m.at * c, y: art.y - 3, w: c, h: art.h + 6 };
    const q: Pt[] = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
    q.forEach((v, i) => brush(g, [v, q[(i + 1) % 4]], 'red', { width: 2.4, seed: 900 + i + m.at * 5 }));
  }
  if (s.board && !total) write(g, '在格子上畫', art.x + art.w / 2, art.y + art.h / 2, { size: small ? 22 : 30, align: 'center', pen: 'pencil', halo: '#ffffff' });
  if (s.caption) {
    // 十二個字的那句在小一點的圖上會比圖還寬
    const size = Math.min(small ? 21 : 32, art.w / ([...s.caption].length + 1.4));
    label(g, s.caption, art.x + art.w / 2, total ? art.y + art.h - size * 1.3 : art.y + art.h / 2, size);
  }

  /* 右邊：最後疊上去的那一塊，拆成一直和一橫 */
  const which = only >= 0 ? only : s.k - 1;
  const t = small ? 8 : 15;
  const gap = small ? 4 : 8;
  if (which >= 0 && which < total) {
    const c = at(which);
    const cloth: Box = { x: one.x, y: one.y, w: one.w, h: one.w };
    const left: Box = { x: one.x - t - gap, y: one.y, w: t, h: one.w };
    const top: Box = { x: one.x, y: one.y - t - gap, w: one.w, h: t };
    for (const [part, b] of [['u', left], ['v', top], [`l${which + 1}`, cloth]] as const) {
      p.hits.push({ part, points: [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]], area: true });
      if (p.lit !== part) continue;
      g.fillStyle = YELLOW;
      g.fillRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
    }
    stretch(g, c.cloth, cloth);
    threads(g, cloth);
    fringe(g, cloth, small ? 4 : 8);
    edge(g, cloth, small ? 1.4 : 2, 30);
    stretch(g, c.u, left);
    edge(g, left, 1.4, 34);
    stretch(g, c.v, top);
    edge(g, top, 1.4, 38);
    const [c1, c2] = [cost(s.k, layers.rows, layers.cols), layers.rows * layers.cols];
    const { words } = l;
    let y = words.y;
    if (small && !l.side) {
      write(g, `第 ${which + 1} 塊`, words.x, y, { size: 17, halo: false });
      if (s.board) {
        write(g, `共 ${total}`, words.x, (y += 28), { size: 21, pen: 'red', halo: false });
        if (y + 61 < l.rope.y - 24) ['點黑的格', '就擦掉'].forEach((line, i) => write(g, line, words.x, y + 32 + i * 21, { size: 16, pen: 'pencil', halo: false }));
      } else {
        write(g, '記了', words.x, (y += 27), { size: 15, pen: 'pencil', halo: false });
        write(g, String(c1), words.x, (y += 20), { size: 20, pen: c1 > c2 ? 'red' : 'ink', halo: false });
        // 很矮的手機放不下，下面就是曬衣繩了
        if (y + 87 < l.rope.y) {
          write(g, '原圖', words.x, (y += 26), { size: 15, pen: 'pencil', halo: false });
          write(g, String(c2), words.x, (y += 20), { size: 20, pen: 'pencil', halo: false });
        }
      }
    } else {
      // 橫拿的手機寬度不一定夠，不夠就寫短的
      const wide = !l.side || words.w > 214;
      const [big, tight] = wide ? [25, 36] : [20, 26];
      // 再矮一點就寫不到第三行，那裡是夾子的地方
      const third = !l.side || y + tight * 2 + 10 < l.rope.y - CLIP_UP;
      write(g, `第 ${which + 1} 塊`, words.x, y, { size: big, halo: false });
      if (s.board) {
        write(g, `這張圖要 ${total} 塊`, words.x, (y += tight), { size: big, pen: 'red', halo: false });
        if (third) write(g, '點一下黑的就擦掉', words.x, y + tight - 3, { size: Math.min(big, 20) - (wide ? 0 : 3), pen: 'pencil', halo: false });
      } else {
        write(g, wide ? `目前記了 ${c1} 個數字` : `記了 ${c1}`, words.x, (y += tight), { size: 20, pen: c1 > c2 ? 'red' : 'ink', halo: false });
        if (third) write(g, wide ? `原圖要 ${c2} 個` : `原圖 ${c2}`, words.x, y + Math.min(tight, 29), { size: 20, pen: 'pencil', halo: false });
      }
    }
  }

  /* 曬衣繩 */
  const { rope } = l;
  const line = Array.from({ length: 41 }, (_, i): Pt => {
    const x = rope.x0 + ((rope.x1 - rope.x0) * i) / 40;
    return [x, ropeAt(l, x)];
  });
  hangs.forEach((h, i) => {
    const used = i < s.k;
    const flying = s.flights.some((f) => f.n === i && f.k < 1);
    g.save();
    g.translate(h.x + h.w / 2, h.y);
    g.transform(1, 0, s.sway[i] ?? 0, 1, 0, 0);
    const box: Box = { x: -h.w / 2, y: 0, w: h.w, h: h.h };
    if (p.lit === `l${i + 1}` || ((p.lit === 'lk' || p.lit === 's') && i === s.k - 1)) {
      g.fillStyle = YELLOW;
      g.fillRect(box.x - 5, -5, box.w + 10, box.h + 10);
    }
    if (used && !flying) {
      stretch(g, at(i).cloth, box);
      if (h.w > 26) fringe(g, box, Math.min(h.w * 0.08, 7));
      if (h.w > 9) edge(g, box, h.w > 40 ? 1.7 : 1.1, 40 + i * 4);
    } else if (h.w > 9) {
      // 還沒疊上去的：鉛筆畫的空位
      g.fillStyle = PAPER;
      g.fillRect(box.x, 0, box.w, box.h);
      const c: Pt[] = [[box.x, 0], [box.x + box.w, 0], [box.x + box.w, box.h], [box.x, box.h]];
      c.forEach((q, m) => brush(g, [q, c[(m + 1) % 4]], 'pencil', { width: 1.2, seed: 60 + i * 4 + m, alpha: 0.55, wobble: 0.5 }));
    } else {
      g.fillStyle = PENS.pencil.color;
      g.globalAlpha = 0.35;
      g.fillRect(box.x, 0, Math.max(box.w, 1.2), box.h);
    }
    g.restore();
  });
  if (basket) tub(g, basket, s.k < total, total - HUNG, small);
  brush(g, line, 'ink', { width: small ? 1.8 : 2.4, seed: 71, wobble: 0.5 });
  for (const x of [rope.x0, rope.x1]) {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x, rope.y, small ? 4 : 6, 0, 7);
    g.fill();
  }

  /* 從繩子飛到圖上的布 */
  for (const f of s.flights) if (f.k < 1 && hangs[f.n] && f.n < total) {
    const a = hangs[f.n];
    const k = f.k * f.k * (3 - 2 * f.k);
    const box = { x: a.x + (art.x - a.x) * k, y: a.y + (art.y - a.y) * k, w: a.w + (art.w - a.w) * k, h: a.h + (art.h - a.h) * k };
    g.save();
    g.globalAlpha = 0.9 - 0.28 * k;
    stretch(g, at(f.n).cloth, box);
    g.restore();
  }

  clip(g, s.pin, ropeAt(l, s.pin), small ? 0.72 : 1, s.grab);
}

/** 貼在圖上的一張紙條，寫著這是誰 */
function label(g: Ctx, text: string, x: number, y: number, size: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.025);
  // 楷體一個字差不多就是一個字寬
  const w = [...text].length * size + size * 1.1;
  const h = size * 1.6;
  g.shadowColor = 'rgb(31 58 114 / 0.25)';
  g.shadowBlur = 8;
  g.shadowOffsetY = 3;
  g.fillStyle = '#ffffff';
  g.fillRect(-w / 2, -h / 2, w, h);
  g.shadowColor = 'transparent';
  write(g, text, 0, 0, { size, align: 'center', pen: 'red', halo: false });
  g.restore();
}

/** 洗衣籃：掛不下的都在這裡 */
function tub(g: Ctx, { x, y, w, h }: Box, full: boolean, count: number, small: boolean): void {
  if (full) {
    for (const [i, [a, r]] of ([[0.24, 0.2], [0.72, 0.21], [0.48, 0.25]] as const).entries()) {
      const c = Array.from({ length: 19 }, (_, n): Pt => {
        const t = (n / 18) * Math.PI;
        const bump = r * w * (1 + 0.12 * Math.sin(n * 1.9 + i));
        return [x + a * w + Math.cos(t) * bump, y + 3 - Math.sin(t) * bump * 0.8];
      });
      g.fillStyle = '#f1f4fb';
      g.beginPath();
      c.forEach((q) => g.lineTo(...q));
      g.fill();
      shade(g, c, i === 1 ? RED : INK, { alpha: 0.42, base: 0.1, gap: 3.6, angle: i ? 0.4 : 1.2 });
      brush(g, c, 'ink', { width: small ? 1.1 : 1.7, seed: 180 + i });
    }
  }
  const body: Pt[] = [[x, y], [x + w, y], [x + w * 0.88, y + h], [x + w * 0.12, y + h]];
  g.fillStyle = PAPER;
  g.beginPath();
  body.forEach((q) => g.lineTo(...q));
  g.fill();
  shade(g, body, INK, { alpha: 0.3, base: 0.08, angle: 1.5, gap: small ? 4 : 6 });
  shade(g, body, INK, { alpha: 0.3, base: 0, angle: 0.05, gap: small ? 4 : 6, seed: 4 });
  body.forEach((q, n) => brush(g, [q, body[(n + 1) % 4]], 'ink', { width: small ? 1.6 : 2.4, seed: 190 + n }));
  brush(g, [[x - 3, y], [x + w + 3, y]], 'ink', { width: small ? 3 : 5, seed: 195 });
  if (!small) write(g, `還有 ${count} 塊`, x + w / 2, y + h + 17, { size: 17, align: 'center', pen: 'pencil', halo: false });
}

/** 木夾子，底下墊著黃色 */
function clip(g: Ctx, x: number, y: number, k: number, grab: number): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = YELLOW;
  g.beginPath();
  g.ellipse(0, 2, grab / k, (grab * 1.35) / k, 0, 0, 7);
  g.fill();
  for (const s of [-1, 1]) {
    const leg: Pt[] = [[s * 1, 26], [s * 8, 26], [s * 9, 4], [s * 7, -28], [s * 2.5, -30], [s * 1, -2]];
    g.fillStyle = '#ffffff';
    g.beginPath();
    leg.forEach((q) => g.lineTo(...q));
    g.fill();
    shade(g, leg, INK, { alpha: 0.4, base: 0.1, angle: 1.45, gap: 3.4 });
    leg.forEach((q, n) => brush(g, [q, leg[(n + 1) % 6]], 'ink', { width: 2, seed: 80 + n + s * 9, wobble: 0.4 }));
  }
  brush(g, [[-10, -7], [10, -7]], 'ink', { width: 3.4, seed: 99, wobble: 0.2 });
  brush(g, [[-10, -2], [10, -2]], 'ink', { width: 2.4, seed: 98, wobble: 0.2 });
  g.restore();
}
