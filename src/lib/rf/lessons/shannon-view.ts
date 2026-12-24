/**
 * 沙沙林怎麼畫。上面是從天上看的林子：雜訊一格一棵樹，越吵樹越大，訊號是林子裡唯一的橘色。
 * 下面是林子的剖面：落下來的樹步調一致地疊起來，雜訊疊成矮丘，訊號疊成一根針，針尖就是一個字。
 * 都是純畫圖，資料從 shannon.ts 來。
 */
import { halo, INK, MAP_FONT } from '@/lib/rf/map/basemap';
import { SIGNAL } from '@/lib/rf/map/waves';
import { clamp, ease } from '@/lib/kit/juice';
import { beyondLimit, bitrate, COLS, limitBps, MESSAGE } from './shannon';

export interface Strip {
  /** 64 欄的能量與「像訊號」的程度 0～1 */
  power: Float32Array;
  heat: Float32Array;
  /** 頻道外面的樹，一直重複 */
  side: Float32Array;
  /** 頻道外面要歪幾欄 */
  lean: number;
  /** 每棵樹站得歪一點點，才不像方格紙 */
  jog: Float32Array;
}

export interface ForestLayout {
  width: number;
  height: number;
  /** 頻道的左緣、每欄幾 px */
  left: number;
  cell: number;
  /** 林子到這裡為止，再下去是剖面 */
  edge: number;
  /** 剖面的地面，再下去是一格一格的字 */
  ground: number;
}

export const PAPER = '#fffaf0';
const RED = '#b3261e';
const SIZES = 10;
const GREENS = ['#86a873', '#659265', '#4b8059', '#33704e'];
const TONES = GREENS.length + 5;
type Picture = HTMLCanvasElement | OffscreenCanvas;
export type Trees = { stamps: Picture[][]; ratio: number };

const mixColor = (a: string, b: string, t: number): string => {
  const at = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t)).join(' ')})`;
};

/** 事先畫好的樹冠：每種顏色十個大小。前四色是綠的，後五色越來越橘 */
export function growTrees(cell: number, ratio: number, make: (w: number, h: number) => Picture): Trees {
  const stamps = Array.from({ length: TONES }, (_, tone) =>
    Array.from({ length: SIZES }, (_, size) => {
      const r = cell * (0.13 + (0.76 * size) / (SIZES - 1));
      const box = Math.ceil((r * 2.5 + 4) * ratio);
      const canvas = make(box, box);
      const g = canvas.getContext('2d') as CanvasRenderingContext2D;
      g.scale(ratio, ratio);
      const c = box / ratio / 2;
      const heat = (tone - GREENS.length + 1) / (TONES - GREENS.length);
      const orange = tone >= GREENS.length;
      g.fillStyle = 'rgba(24, 44, 50, 0.3)';
      crown(g, c + r * 0.2, c + r * 0.28, r, tone + size);
      g.fillStyle = orange ? mixColor('#9a8b36', SIGNAL, Math.min(1, heat * 1.25)) : GREENS[tone];
      crown(g, c, c, r, tone + size);
      if (r > 2) {
        g.fillStyle = orange ? 'rgba(255, 220, 160, 0.8)' : 'rgba(240, 242, 196, 0.32)';
        crown(g, c - r * 0.24, c - r * 0.28, r * 0.44, tone);
      }
      return canvas;
    }),
  );
  return { stamps, ratio };
}

/** 有點毛邊的圓 */
function crown(g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number) {
  const n = 9;
  const at = (i: number, k: number): [number, number] => {
    const a = (i / n) * Math.PI * 2 + seed;
    const wobble = r * k * (1 + 0.1 * Math.sin((i % n) * 2.4 + seed * 1.7));
    return [x + Math.cos(a) * wobble, y + Math.sin(a) * wobble];
  };
  g.beginPath();
  g.moveTo(...at(0, 1));
  for (let i = 1; i <= n; i++) g.quadraticCurveTo(...at(i - 0.5, 1.12), ...at(i, 1));
  g.fill();
}

const sizeOf = (power: number) => clamp(Math.round((Math.sqrt(power) * 0.42 - 0.02) * SIZES), 0, SIZES - 1);

/** strips[0] 是最上面、剛收到的那一排；flow 是它往下走了幾成 */
export function drawForest(ctx: CanvasRenderingContext2D, l: ForestLayout, strips: Strip[], flow: number, trees: Trees): void {
  const { width, left, cell, edge } = l;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, edge);
  ctx.clip();
  ctx.fillStyle = '#d5deb6';
  ctx.fillRect(0, 0, width, edge);
  const before = Math.max(0, Math.ceil(left / cell) + 1);
  const after = Math.max(0, Math.ceil((width - left) / cell) - COLS + 2);
  const stamp = (x: number, y: number, power: number, heat: number, mix: number) => {
    const hot = heat > 0.12;
    const tone = hot ? Math.min(TONES - 1, GREENS.length + Math.floor(heat * 5)) : mix & 3;
    const s = trees.stamps[tone][hot ? Math.min(SIZES - 1, sizeOf(power) + 1) : sizeOf(power)];
    const w = s.width / trees.ratio;
    ctx.drawImage(s as CanvasImageSource, x - w / 2, y - w / 2, w, w);
  };
  // 由上往下疊，靠下面的樹蓋住上面的，橘色最後再畫一次，不要被旁邊的樹遮掉
  for (const hot of [false, true]) {
    for (let i = 0; i < strips.length; i++) {
      const y = (i + flow - 0.5) * cell;
      if (y > edge + cell) break;
      const { power, heat, side, lean, jog } = strips[i];
      const sway = (c: number) => jog[((c % jog.length) + jog.length) % jog.length] * cell;
      for (let c = 0; c < COLS; c++) {
        if (heat[c] > 0.12 !== hot) continue;
        const loose = hot ? 0.3 : 1;
        stamp(left + (c + 0.5) * cell + sway(c) * loose, y + sway(c + 31) * loose, power[c], heat[c], (power[c] * 97) | 0);
      }
      if (hot) continue;
      const whole = Math.floor(lean);
      const part = lean - whole;
      for (let c = -before; c < COLS + after; c++) {
        if (c >= 0 && c < COLS) continue;
        const p = side[(((c + whole) % side.length) + side.length) % side.length];
        stamp(left + (c + 0.5 - part) * cell + sway(c + whole), y + sway(c + whole + 31), p, 0, (p * 97) | 0);
      }
    }
  }
  ctx.restore();
}

/** 針的高度：能量是平均雜訊的幾倍 → 佔剖面高度幾成 */
export const rise = (power: number): number => 1 - Math.exp(-power / 21);

export interface SectionState {
  /** 頻道裡的能量，一格大約 2px */
  hills: Float32Array;
  /** 頻道外面的矮丘，跟著時間慢慢長 */
  side: Float32Array;
  /** 最高的那根：在第幾欄（0～64）、多高、有沒有高過雜訊 */
  peak: { col: number; height: number; clear: boolean } | null;
}

export function drawSection(ctx: CanvasRenderingContext2D, l: ForestLayout, s: SectionState): void {
  const { width, left, cell, edge, ground } = l;
  const tall = ground - edge;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, edge, width, l.height - edge);
  ctx.clip();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, edge, width, l.height - edge);
  const yOf = (p: number) => ground - rise(p) * (tall - 12);
  // 10 倍、30 倍雜訊的刻度
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(34, 41, 42, 0.16)';
  ctx.beginPath();
  for (const p of [10, 30]) {
    const y = Math.round(yOf(p)) + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  const band = COLS * cell;
  const trace = () => {
    const { hills, side } = s;
    const each = band / hills.length;
    const step = 4;
    ctx.beginPath();
    ctx.moveTo(-2, ground + 1);
    for (let x = left - Math.ceil(left / step) * step - step, i = 0; x < left; x += step, i++) ctx.lineTo(x, yOf(side[i % side.length]));
    for (let i = 0; i < hills.length; i++) ctx.lineTo(left + (i + 0.5) * each, yOf(hills[i]));
    for (let x = left + band, i = 90; x < width + step; x += step, i++) ctx.lineTo(x, yOf(side[i % side.length]));
    ctx.lineTo(width + 2, ground + 1);
    ctx.closePath();
  };
  trace();
  const fill = ctx.createLinearGradient(0, edge, 0, ground);
  fill.addColorStop(0, '#6f9a68');
  fill.addColorStop(1, '#2f6b4b');
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.stroke();
  if (s.peak?.clear) {
    const x = left + s.peak.col * cell;
    const y = yOf(s.peak.height);
    ctx.fillStyle = SIGNAL;
    ctx.beginPath();
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x + Math.max(3.4, cell * 0.55), ground);
    ctx.lineTo(x - Math.max(3.4, cell * 0.55), ground);
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.fillRect(0, ground - 0.8, width, 1.6);
  ctx.fillRect(0, edge - 0.8, width, 1.6);
  ctx.restore();
}

export interface Caught {
  word: string;
  right: boolean;
  /** 針尖在哪裡，字從那裡掉下來 */
  x: number;
  y: number;
  /** 掉了幾成 */
  fall: number;
}

/** 一句八格。caught[i] 還沒有就是空格 */
export function drawWords(ctx: CanvasRenderingContext2D, l: ForestLayout, caught: (Caught | null)[], now: number, hop: ArrayLike<number> = []): void {
  const { width, left, cell, ground, height } = l;
  const band = Math.min(COLS * cell, width - 24);
  const x0 = left + (COLS * cell - band) / 2;
  const slot = band / MESSAGE.length;
  const mid = (ground + height) / 2 + 1;
  const size = Math.min(slot * 0.74, (height - ground) * 0.66);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  MESSAGE.forEach((_, i) => {
    const x = x0 + (i + 0.5) * slot;
    ctx.fillStyle = i === now ? INK : 'rgba(34, 41, 42, 0.3)';
    ctx.fillRect(x - slot * 0.36, mid + size * 0.62, slot * 0.72, i === now ? 3 : 1.5);
  });
  caught.forEach((c, i) => {
    if (!c) return;
    const t = ease.inOutQuad(Math.min(1, c.fall));
    const land = c.fall >= 1 ? 1 : 0;
    const x = c.x + (x0 + (i + 0.5) * slot - c.x) * t;
    const up = hop[i] ?? 0;
    const y = c.y + (mid - c.y) * t - Math.sin(Math.PI * t) * 26 - Math.sin(Math.PI * up) * size * 0.4;
    ctx.save();
    ctx.translate(x, y);
    if (!c.right) ctx.rotate(-0.12 * t);
    ctx.font = `${size * (1.25 - 0.25 * t)}px ${MAP_FONT}`;
    halo(ctx, c.word, 0, 0, c.right ? (land && !up ? INK : '#b0400a') : RED, PAPER, 6);
    ctx.restore();
  });
}

/** 頻道外面的林子暗一點，和說明 */
export function drawChannel(ctx: CanvasRenderingContext2D, l: ForestLayout, note: string): void {
  const { width, left, cell, edge, ground } = l;
  const right = left + COLS * cell;
  const roomy = left > 20;
  if (roomy) {
    ctx.fillStyle = 'rgba(20, 46, 44, 0.3)';
    ctx.fillRect(0, 0, left - 4, edge - 0.8);
    ctx.fillRect(right + 4, 0, width - right - 4, edge - 0.8);
    ctx.fillStyle = PAPER;
    ctx.fillRect(left - 5.5, 0, 1.5, edge - 0.8);
    ctx.fillRect(right + 4, 0, 1.5, edge - 0.8);
  }
  // 剖面的刻度
  ctx.font = `${roomy ? 13 : 12}px ${MAP_FONT}`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'right';
  for (const p of [10, 30]) halo(ctx, `${p} 倍雜訊`, right - 6, ground - rise(p) * (ground - edge - 12) - 1, '#4d5750', PAPER, 4);
  const size = roomy ? 14 : 12.5;
  ctx.font = `${size}px ${MAP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const wide = ctx.measureText(note).width + 18;
  const x = (left + right) / 2;
  ctx.fillStyle = PAPER;
  ctx.fillRect(x - wide / 2, 0, wide, size + 12);
  ctx.fillStyle = INK;
  ctx.fillText(note, x, size / 2 + 6);
}

// ───────── 走進林子：從側面看 ─────────

export interface WalkState {
  /** 站在林子裡幾公尺 */
  depth: number;
  /** 每公尺少幾 dB、林子邊的 SNR */
  edgeSnr: number;
  perMeter: number;
  /** 這個速度聽得到哪裡；null 就不立牌子 */
  reach: number | null;
  time: number;
}
export const WALK_MAX = 300;
/** 林子邊在畫面的哪裡（0～1） */
const WOOD = 0.3;
export const walkX = (depth: number, width: number): number => width * (WOOD + (0.94 - WOOD) * (depth / WALK_MAX));
export const walkDepth = (x: number, width: number): number => clamp(((x / width - WOOD) / (0.94 - WOOD)) * WALK_MAX, 0, WALK_MAX);

export function drawWalk(ctx: CanvasRenderingContext2D, width: number, height: number, s: WalkState): void {
  const floor = height - 22;
  const ground = (x: number) => floor - 5 * Math.sin((x / width) * 5 + 0.6) * 0.5;
  // 山壁上的人
  ctx.fillStyle = '#cfdcb0';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.36);
  ctx.lineTo(width * 0.1, height * 0.4);
  ctx.lineTo(width * 0.125, height * 0.62);
  ctx.lineTo(width * 0.17, floor);
  for (let x = width * 0.17; x <= width; x += 6) ctx.lineTo(x, ground(x));
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, height * 0.36);
  ctx.lineTo(width * 0.1, height * 0.4);
  ctx.lineTo(width * 0.125, height * 0.62);
  ctx.lineTo(width * 0.17, floor);
  for (let x = width * 0.17; x <= width; x += 6) ctx.lineTo(x, ground(x));
  ctx.stroke();

  const sx = width * 0.07;
  const sy = height * 0.38;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(sx, sy - 14, 3.6, 0, 7);
  ctx.fill();
  ctx.fillRect(sx - 3.2, sy - 10, 6.4, 11);
  ctx.fillRect(sx + 4, sy - 20, 1.6, 9);

  // 一圈圈往林子裡走，樹吃掉多少就細多少
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, floor);
  ctx.clip();
  ctx.strokeStyle = SIGNAL;
  const gap = 13;
  for (let r = ((s.time * 24) % gap) + 10; r < width; r += gap) {
    const meters = Math.max(0, ((sx + r) / width - WOOD) / (0.94 - WOOD)) * WALK_MAX;
    const snr = s.edgeSnr - meters * s.perMeter;
    const thick = clamp((snr + 26) / 32, 0, 1) ** 1.5 * 4.4;
    if (thick < 0.25) break;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.arc(sx + 5, sy - 18, r, -0.5, 0.62);
    ctx.stroke();
  }
  ctx.restore();

  // 樹
  for (let i = 0; i < 26; i++) {
    const x = width * (WOOD + 0.012) + (width * (1 - WOOD) * (i + 0.5 * ((i * 7) % 5) / 5)) / 25;
    const h = height * (0.36 + 0.2 * (((i * 37) % 11) / 11));
    const y = ground(x) + 2;
    ctx.fillStyle = GREENS[1 + ((i * 5) % 3)];
    ctx.strokeStyle = 'rgba(28, 52, 44, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + h * 0.2, y);
    ctx.lineTo(x - h * 0.2, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const post = (depth: number, text: string, color: string) => {
    if (depth <= 0 || depth > WALK_MAX) return;
    const x = walkX(depth, width);
    ctx.fillStyle = color;
    ctx.fillRect(x - 1, 14, 2, floor - 14);
    ctx.font = `12.5px ${MAP_FONT}`;
    ctx.textBaseline = 'middle';
    const wide = ctx.measureText(text).width + 10;
    const flip = x + wide > width;
    ctx.fillRect(flip ? x - wide : x, 4, wide, 18);
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'left';
    ctx.fillText(text, (flip ? x - wide : x) + 5, 13.5);
  };
  if (s.reach !== null) post(s.reach, '這個速度到這裡', INK);

  ctx.font = `12px ${MAP_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  for (const m of [0, 100, 200, 300]) {
    const x = walkX(m, width);
    ctx.fillRect(x - 0.7, floor + 5, 1.4, 5);
    ctx.textAlign = m === 300 ? 'right' : 'center';
    ctx.fillText(m === 300 ? '300 公尺' : String(m), m === 300 ? Math.min(width, x + 12) : x, floor + 16.5);
  }
  ctx.textAlign = 'left';
}

// ───────── 誰都過不去的那條線 ─────────

export interface Try {
  sf: number;
  snr: number;
  ok: boolean;
}
export interface Chart {
  width: number;
  height: number;
  snr: [number, number];
  /** 每秒幾個位元，對數 */
  bps: [number, number];
  pad: { left: number; right: number; top: number; bottom: number };
}
export const chartX = (c: Chart, snr: number): number => c.pad.left + ((snr - c.snr[0]) / (c.snr[1] - c.snr[0])) * (c.width - c.pad.left - c.pad.right);
export const chartY = (c: Chart, bps: number): number =>
  c.height - c.pad.bottom - (Math.log10(bps / c.bps[0]) / Math.log10(c.bps[1] / c.bps[0])) * (c.height - c.pad.top - c.pad.bottom);
export const chartAt = (c: Chart, x: number, y: number): { snr: number; bps: number } => ({
  snr: c.snr[0] + ((x - c.pad.left) / (c.width - c.pad.left - c.pad.right)) * (c.snr[1] - c.snr[0]),
  bps: c.bps[0] * (c.bps[1] / c.bps[0]) ** ((c.height - c.pad.bottom - y) / (c.height - c.pad.top - c.pad.bottom)),
});

/** 像地圖上的海岸線：線這邊有路，線那邊講再多也沒有人聽得懂。你試過的話，叉叉會落在那邊，畫成紅的 */
export function drawLimit(ctx: CanvasRenderingContext2D, c: Chart, tries: Try[], options: { bump?: { snr: number; push: number }; big?: boolean } = {}): void {
  const { width, height, pad } = c;
  const { bump, big = false } = options;
  const [x0, x1, y0, y1] = [pad.left, width - pad.right, pad.top, height - pad.bottom];
  const line = (): [number, number][] =>
    Array.from({ length: 81 }, (_, i) => {
      const snr = c.snr[0] + ((c.snr[1] - c.snr[0]) * i) / 80;
      const dent = bump ? bump.push * Math.exp(-(((snr - bump.snr) / 3.2) ** 2)) : 0;
      return [chartX(c, snr), chartY(c, limitBps(snr)) - dent];
    });
  const pts = line();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  ctx.fillStyle = '#d5deb6';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  // 等高線順著那條線走
  for (let k = 1; k < 9; k++) {
    ctx.strokeStyle = 'rgba(122, 74, 40, 0.28)';
    ctx.lineWidth = k % 4 ? 0.8 : 1.4;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + k * (big ? 26 : 15)) : ctx.moveTo(x, y + k * (big ? 26 : 15))));
    ctx.stroke();
  }
  // 線的那一邊：沒測到的空白
  ctx.beginPath();
  ctx.moveTo(x0 - 4, y0 - 4);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(x1 + 4, y0 - 4);
  ctx.closePath();
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = '#dccfb0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let k = -height; k < width + height; k += 9) {
    ctx.moveTo(k, height);
    ctx.lineTo(k + height, 0);
  }
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = INK;
  ctx.lineWidth = big ? 4 : 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  if (!big) {
    ctx.font = `13px ${MAP_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    halo(ctx, '↑ 越快', x0 + 8, y0 + 14, INK, PAPER, 4);
    ctx.textAlign = 'right';
    halo(ctx, '越大聲 →', x1 - 8, y1 - 13, INK, '#d5deb6', 4);
  }

  for (const t of tries) {
    const x = chartX(c, t.snr);
    const y = chartY(c, bitrate(t.sf));
    if (t.ok) {
      ctx.fillStyle = SIGNAL;
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, 7);
      ctx.fill();
      ctx.stroke();
    } else {
      for (const [color, w] of [[PAPER, 5], [beyondLimit(t.sf, t.snr) ? RED : INK, 2.4]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x - 4, y - 4);
        ctx.lineTo(x + 4, y + 4);
        ctx.moveTo(x + 4, y - 4);
        ctx.lineTo(x - 4, y + 4);
        ctx.stroke();
      }
    }
  }
}

