/** 第 6 課的畫：全部用短短的鉛筆線刻出來的地形，每一筆都沿著那裡最陡的方向，越陡越粗。 */
import { PAPER, PENS, YELLOW, marker, noise, write, type Pt } from '../../paper/pen';
import type { Plot } from '../../paper/plot';
import { GUTTER, height, land } from './gradient';

const INK = PENS.ink.color;
const RED = PENS.red.color;
const PENCIL = PENS.pencil.color;

/* ------------------------------------------------ 鉛筆線 */

/** 一筆：世界座標的折線、多陡（決定粗細深淺） */
export interface Hatch {
  at: Pt;
  line: Float32Array;
  dark: number;
}

const POINTS = 5;
const hash = (n: number) => {
  let h = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

const HALF = { x: 8.4, y: 6.6 };
/** 在頭上，不是在枕頭上 */
const onHead = (x: number, y: number) => (x / 4.15) ** 2 + ((y + 0.1) / 5.02) ** 2 < 1 || Math.hypot((Math.abs(x) - 4.1) / 0.55, (y - 0.45) / 1.05) < 1;

/** 把整塊地鋪滿鉛筆線。光從左上來，所以背光的那面濃一點，平的地方留白。枕頭畫得疏一點、淡一點 */
export function hatchAll(step = 0.1): Hatch[] {
  const out: Hatch[] = [];
  let id = 0;
  for (const head of [false, true]) {
    const gap = head ? step : step * 1.9;
    for (let j = -HALF.y; j < HALF.y; j += gap)
      for (let i = -HALF.x; i < HALF.x; i += gap) {
        id++;
        let x = i + hash(id * 7) * gap;
        let y = j + hash(id * 7 + 3) * gap;
        if (onHead(x, y) !== head) continue;
        const at: Pt = [x, y];
        const [, fx, fy] = land(x, y);
        const steep = Math.hypot(fx, fy);
        if (steep < 0.1) continue;
        const lit = (fx * 0.6 - fy * 0.8) / steep;
        const dark = Math.min(steep * 0.4 * (1 - 0.5 * lit), 1) * (head ? 1 : 0.55);
        if (dark < 0.04) continue;
        const long = (0.1 + 0.2 * Math.min(steep / 2, 1)) * (0.8 + 0.4 * hash(id * 7 + 5)) * (head ? 1 : 1.9);
        const line = new Float32Array(POINTS * 2);
        for (let k = 0; k < POINTS; k++) {
          line[k * 2] = x;
          line[k * 2 + 1] = y;
          const [, u, v] = land(x, y);
          const l = Math.hypot(u, v) || 1;
          x -= ((u / l) * long) / (POINTS - 1);
          y -= ((v / l) * long) / (POINTS - 1);
        }
        out.push({ at, line, dark });
      }
  }
  return out;
}

const TONES = 8;
/** 畫鉛筆線。show(at) 回傳 0～1，霧裡看得到多少 */
export function drawHatch(p: Plot, all: readonly Hatch[], show: (at: Pt) => number, scale = 1): void {
  const { g } = p;
  const bins: Hatch[][] = Array.from({ length: TONES * 4 }, () => []);
  for (const h of all) {
    const a = show(h.at);
    if (a < 0.04) continue;
    bins[Math.min(Math.floor(h.dark * TONES), TONES - 1) * 4 + Math.min(Math.floor(a * 4), 3)].push(h);
  }
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = '#363d52';
  bins.forEach((bin, i) => {
    if (!bin.length) return;
    const dark = (Math.floor(i / 4) + 0.5) / TONES;
    g.globalAlpha = (0.42 + 0.55 * dark) * (((i % 4) + 1) / 4);
    g.lineWidth = (0.5 + 1.75 * dark) * scale;
    g.beginPath();
    for (const { line } of bin) {
      g.moveTo(p.ox + line[0] * p.ux, p.oy - line[1] * p.uy);
      for (let k = 2; k < line.length; k += 2) g.lineTo(p.ox + line[k] * p.ux, p.oy - line[k + 1] * p.uy);
    }
    g.stroke();
  });
  g.restore();
}

/** 霧散之後才看得到的三根毛 */
export function drawSleeper(p: Plot, k: number): void {
  const { g } = p;
  if (k <= 0) return;
  g.save();
  g.globalAlpha = k;
  const w = Math.max(p.ux / 32, 1.3);
  const bezier = (a: Pt, b: Pt, c: Pt, d: Pt): Pt[] =>
    Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const q = 1 - t;
      const at = (j: 0 | 1) => q ** 3 * a[j] + 3 * q * q * t * b[j] + 3 * q * t * t * c[j] + t ** 3 * d[j];
      return [at(0), at(1)] as Pt;
    });
  p.curve(bezier([-0.18, 4.72], [-0.4, 5.1], [-0.9, 5.0], [-0.8, 5.3]), { width: w * 1.5, seed: 41 });
  p.curve(bezier([0.02, 4.75], [0.0, 5.2], [0.35, 5.2], [0.2, 5.5]), { width: w * 1.5, seed: 42 });
  p.curve(bezier([0.22, 4.72], [0.5, 5.05], [1.0, 4.9], [1.05, 5.25]), { width: w * 1.5, seed: 43 });
  g.restore();
}

/* ------------------------------------------------ 霧：用手指抹開的石墨 */

const TILE = 512;
let fogTile: HTMLCanvasElement | undefined;

/** 可以無縫接起來的雲狀雜訊，橫的比直的長 */
function smudge(): HTMLCanvasElement {
  const lattice = (nx: number, ny: number, seed: number) => {
    const v = Float32Array.from({ length: nx * ny }, (_, i) => hash(i * 31 + seed));
    return (x: number, y: number) => {
      const [fx, fy] = [(x / TILE) * nx, (y / TILE) * ny];
      const [i, j] = [Math.floor(fx), Math.floor(fy)];
      const s = (t: number) => t * t * (3 - 2 * t);
      const [u, w] = [s(fx - i), s(fy - j)];
      const at = (a: number, b: number) => v[(b % ny) * nx + (a % nx)];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
    };
  };
  const layers = [lattice(2, 4, 1), lattice(4, 9, 2), lattice(9, 20, 3), lattice(20, 44, 4)];
  const tile = document.createElement('canvas');
  tile.width = tile.height = TILE;
  const c = tile.getContext('2d')!;
  const image = c.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const cloud = layers.reduce((n, f, k) => n + f(x, y) * [0.42, 0.3, 0.18, 0.1][k], 0);
      const tooth = 0.62 + 0.38 * hash(x * 7919 + y * 104729);
      const i = (y * TILE + x) * 4;
      [image.data[i], image.data[i + 1], image.data[i + 2]] = [92, 100, 118];
      image.data[i + 3] = 255 * Math.min(Math.max((cloud - 0.16) * 1.05, 0.06), 0.62) * tooth;
    }
  c.putImageData(image, 0, 0);
  return tile;
}

export interface Fog {
  /** 還剩多少，1 是滿的 */
  k: number;
  /** 看得清楚的那一圈：中心、半徑（世界座標） */
  at: Pt;
  r: number;
  /** 走過的地方留下一點點印象 */
  seen: readonly Pt[];
  /** 飄了幾 px */
  drift: number;
}

/** 這個地方看得到多少，0～1 */
export function clear(fog: Fog, [x, y]: Pt): number {
  const see = (d: number, r: number) => Math.min(Math.max((r - d) / (r * 0.38), 0), 1);
  let v = see(Math.hypot(x - fog.at[0], y - fog.at[1]), fog.r);
  if (v < 0.4) for (const [a, b] of fog.seen) v = Math.max(v, 0.4 * see(Math.hypot(x - a, y - b), 0.8));
  return v + (1 - v) * (1 - fog.k);
}

let veil: HTMLCanvasElement | undefined;
export function drawFog(p: Plot, fog: Fog): void {
  if (fog.k <= 0.01) return;
  fogTile ??= smudge();
  veil ??= document.createElement('canvas');
  const [w, h] = [Math.ceil(p.w), Math.ceil(p.h)];
  if (veil.width !== w || veil.height !== h) [veil.width, veil.height] = [w, h];
  const c = veil.getContext('2d')!;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, w, h);
  // 兩層往不同方向飄，才像有厚度
  for (const [dx, dy, a] of [[fog.drift, fog.drift * 0.12, 0.85], [-fog.drift * 0.6 + 190, 130 - fog.drift * 0.05, 0.6]] as const) {
    const pattern = c.createPattern(fogTile, 'repeat')!;
    c.save();
    c.globalAlpha = a;
    c.translate(dx % TILE, dy % TILE);
    c.fillStyle = pattern;
    c.fillRect(-TILE, -TILE, w + 2 * TILE, h + 2 * TILE);
    c.restore();
  }
  c.globalCompositeOperation = 'destination-out';
  const hole = ([x, y]: Pt, r: number, k: number) => {
    const [cx, cy] = p.px([x, y]);
    const R = Math.max(r * p.ux, 1);
    const fade = c.createRadialGradient(cx, cy, R * 0.45, cx, cy, R);
    fade.addColorStop(0, `rgba(0,0,0,${k})`);
    fade.addColorStop(0.55, `rgba(0,0,0,${k * 0.72})`);
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fade;
    c.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  };
  hole(fog.at, fog.r * 1.12, 1);
  for (const at of fog.seen) hole(at, 0.85, 0.22);
  p.g.save();
  p.g.globalAlpha = Math.min(fog.k * 1.15, 1);
  p.g.drawImage(veil, 0, 0, w, h);
  p.g.restore();
}

/** 飄過去的呼聲。k 是一次呼氣走到哪，0～1 */
export function drawBreath(p: Plot, [x, y]: Pt, [dx, dy]: Pt, k: number, size: number): void {
  if (k <= 0 || k >= 1) return;
  const far = 40 + 120 * k;
  const a = Math.sin(Math.PI * k) * 0.8;
  const text = '呼——';
  write(p.g, text, x + dx * far, y + dy * far, { pen: 'pencil', size: size * (0.8 + 0.5 * k), align: 'center', halo: false, alpha: a });
}

/** 睡著的人頭上的 Z，一個比一個大、越飄越高 */
export function drawZzz(p: Plot, t: number, alpha: number): void {
  for (let i = 0; i < 3; i++) {
    const k = ((t / 4.4 + i / 3) % 1 + 1) % 1;
    const [x, y] = p.px([1.25 + 1.5 * k + 0.12 * Math.sin(k * 9), -1.95 + 1.7 * k]);
    write(p.g, 'Z', x, y, { size: Math.max(p.ux * (0.3 + 0.55 * k), 14), align: 'center', rotate: 0.2 * Math.sin(k * 7 + i), alpha: alpha * Math.sin(Math.PI * k) });
  }
}

/* ------------------------------------------------ 人：從正上方看，只看得到斗笠 */

export function drawHat(p: Plot, at: Pt, r: number, turn = 0, up = 0): void {
  const { g } = p;
  const [x, y] = p.px(at);
  g.save();
  g.lineCap = g.lineJoin = 'round';
  // 影子：拿起來的時候離得遠
  g.translate(x, y);
  g.fillStyle = 'rgba(31,36,54,0.26)';
  g.beginPath();
  g.ellipse(r * (0.18 + 0.5 * up), r * (0.24 + 0.7 * up), r * 1.02, r * 0.98, 0, 0, 7);
  g.fill();
  g.rotate(turn);
  const rim = (k: number) => {
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * 2 * Math.PI;
      const q = r * k * (1 + 0.018 * Math.sin(t * 3 + 1) + 0.012 * Math.sin(t * 7));
      g.lineTo(Math.cos(t) * q, Math.sin(t) * q);
    }
  };
  rim(1 + 0.12 * up);
  g.fillStyle = YELLOW;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = Math.max(r * 0.11, 1.8);
  g.stroke();
  // 竹篾
  g.lineWidth = Math.max(r * 0.045, 0.9);
  g.beginPath();
  for (let i = 0; i < 11; i++) {
    const t = (i / 11) * 2 * Math.PI + 0.06 * noise(i * 3.1, 4);
    const [c, s] = [Math.cos(t), Math.sin(t)];
    g.moveTo(c * r * 0.34, s * r * 0.34);
    g.lineTo(c * r * 0.86, s * r * 0.86);
  }
  g.stroke();
  if (r > 12) {
    g.beginPath();
    g.arc(0, 0, r * 0.6, 0.2, 6.1);
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, r * 0.14, 0, 7);
  g.fillStyle = INK;
  g.fill();
  g.restore();
}

/** 一隻鞋印。size 是長度，px */
export function drawShoe(g: CanvasRenderingContext2D, x: number, y: number, turn: number, size: number, side: 1 | -1, o: { fill?: string; line?: string; alpha?: number } = {}): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(size / 20, (size / 20) * side);
  g.globalAlpha *= o.alpha ?? 1;
  g.beginPath();
  g.moveTo(-9, -1);
  g.bezierCurveTo(-9, -5, -3, -4.4, 0, -3.6);
  g.bezierCurveTo(4, -5.8, 10, -4.6, 10, 0.4);
  g.bezierCurveTo(10, 5, 4, 4.8, 0, 2.8);
  g.bezierCurveTo(-4, 4, -9, 4, -9, -1);
  g.fillStyle = o.fill ?? INK;
  g.fill();
  if (o.line) {
    g.strokeStyle = o.line;
    g.lineWidth = 1.8;
    g.stroke();
  }
  g.restore();
}

/** 走過的路：左右腳一步一步，舊的淡 */
export function drawPrints(p: Plot, path: readonly Pt[], size: number): void {
  let side: 1 | -1 = 1;
  let last = p.px(path[0] ?? [0, 0]);
  const gap = size * 0.85;
  const marks: [number, number, number, 1 | -1][] = [];
  for (const at of path) {
    const [x, y] = p.px(at);
    const d = Math.hypot(x - last[0], y - last[1]);
    if (d < gap) continue;
    const turn = Math.atan2(y - last[1], x - last[0]);
    // 跨大步就兩隻腳都印上去，小步左右輪流
    for (const s of d > size * 2.4 ? ([1, -1] as const) : [(side = side === 1 ? -1 : 1)]) {
      const back = d > size * 2.4 && s < 0 ? size * 0.35 : 0;
      marks.push([x - Math.sin(turn) * s * size * 0.27 - Math.cos(turn) * back, y + Math.cos(turn) * s * size * 0.27 - Math.sin(turn) * back, turn, s]);
    }
    last = [x, y];
  }
  marks.forEach(([x, y, turn, s], i) => drawShoe(p.g, x, y, turn, size, s, { line: PAPER, alpha: Math.max(1 - (marks.length - 1 - i) * 0.02, 0.6) }));
}

/** 伸出去試的那隻腳。給 part 就是公式裡的那一項 */
export function drawLeg(p: Plot, from: Pt, to: Pt, size: number, o: { fill?: string; part?: string } = {}): void {
  const [a, b] = [p.px(from), p.px(to)];
  const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const width = size * 0.34;
  if (o.part && p.lit === o.part) marker(p.g, [a, b], width + 14);
  p.ink([a, b], { part: o.part, width, seed: 71 });
  drawShoe(p.g, b[0], b[1], turn, size * 1.15, 1, { fill: o.fill ?? PAPER, line: INK });
}

/** 這趟從哪裡出發：斗笠留在地上的印子 */
export function drawStart(p: Plot, at: Pt, r: number): void {
  const { g } = p;
  const [x, y] = p.px(at);
  g.save();
  g.fillStyle = PAPER;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(r * 0.12, 1.8);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.globalAlpha = 0.9;
  g.fill();
  g.globalAlpha = 1;
  g.setLineDash([4, 4]);
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 腳邊的一圈：每個方向多陡 */

export const RING = 0.98;
export const BINS = 72;

/** 沒量過的方向是 NaN。往外的紅線是上坡，往內的藍線是下坡，長度就是多陡 */
/** 這個坡度的刻痕畫多長（資料單位） */
export const tick = (v: number) => 0.38 * Math.tanh(Math.abs(v) * 1.3);

export function drawRing(p: Plot, at: Pt, slopes: ArrayLike<number>, alpha = 1): void {
  const { g } = p;
  const [x, y] = p.px(at);
  const R = RING * p.ux;
  g.save();
  g.globalAlpha = alpha;
  g.lineCap = 'round';
  g.setLineDash([2, 6]);
  g.strokeStyle = PENCIL;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(x, y, R, 0, 7);
  g.stroke();
  g.setLineDash([]);
  const bar = Math.max(((2 * Math.PI * R) / BINS) * 0.5, 2);
  for (const up of [true, false]) {
    g.strokeStyle = up ? RED : INK;
    g.lineWidth = bar;
    g.beginPath();
    for (let i = 0; i < BINS; i++) {
      const v = slopes[i];
      if (Number.isNaN(v) || v > 0 !== up) continue;
      const t = (i / BINS) * 2 * Math.PI;
      const [c, s] = [Math.cos(t), -Math.sin(t)];
      const l = Math.max(tick(v) * p.ux, 1.5) * (up ? 1 : -1);
      g.moveTo(x + c * R, y + s * R);
      g.lineTo(x + c * (R + l), y + s * (R + l));
    }
    g.stroke();
  }
  g.restore();
}

/* ------------------------------------------------ 等高線、撒下去的人、步子 */

export function drawContour(p: Plot, segments: readonly (readonly [Pt, Pt])[], alpha: number): void {
  const { g } = p;
  g.save();
  g.lineCap = 'round';
  for (const [width, color, a] of [[6, PAPER, 0.85], [2.6, INK, 1]] as const) {
    g.globalAlpha = alpha * a;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (const [a, b] of segments) {
      g.moveTo(...p.px(a));
      g.lineTo(...p.px(b));
    }
    g.stroke();
  }
  g.restore();
}

export interface Walker {
  path: Pt[];
  done: boolean;
  /** 同一個坑裡的第幾個，擠成一堆才數得出來 */
  seat: number;
}

/** 第 i 個人坐在離坑底多遠（px）：向日葵的排法，不會疊在一起 */
export const heap = (i: number, r: number) => 1.9 * r * Math.sqrt(i);

export function drawCrowd(p: Plot, all: readonly Walker[], r: number): void {
  const { g } = p;
  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = Math.max(r * 0.42, 1.4);
  g.globalAlpha = 0.72;
  g.beginPath();
  for (const { path } of all) path.forEach((q, i) => (i ? g.lineTo(...p.px(q)) : g.moveTo(...p.px(q))));
  g.stroke();
  g.globalAlpha = 1;
  g.fillStyle = PAPER;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(r * 0.38, 1.3);
  for (const { path, seat } of all) {
    const [x, y] = p.px(path[path.length - 1]);
    const [q, t] = [heap(seat, r), seat * 2.4];
    g.beginPath();
    g.arc(x + q * Math.cos(t), y + q * Math.sin(t), r, 0, 7);
    g.fill();
    g.stroke();
  }
  g.restore();
}

/* ------------------------------------------------ 誰站哪裡：字、斗笠、角落的面板不能互相蓋住 */

/** px */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const square = (x: number, y: number, r: number): Rect => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });
/** 重疊多少 px² */
export const overlap = (a: Rect, b: Rect): number =>
  Math.max(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), 0) * Math.max(Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y), 0);

/** 紙條上的字有多大一塊 */
export function tagSize(g: CanvasRenderingContext2D, text: string, size: number): { w: number; h: number } {
  g.save();
  g.font = `${size}px 'Iansui', cursive`;
  const w = g.measureText(text).width + size * 0.7;
  g.restore();
  return { w, h: size * 1.44 };
}

/** 五官（世界座標的中心、半寬、半高）。字盡量不要蓋在上面，尤其是嘴巴 */
const FEATURES = [[0, -2.55, 0.95, 0.72], [0, -1.08, 0.62, 0.3], [-1.6, 0.98, 1, 0.5], [1.6, 0.98, 1, 0.5]];
export const features = (p: Plot): Rect[] =>
  FEATURES.map(([x, y, a, b]) => {
    const [l, t] = p.px([x - a, y + b]);
    return { x: l, y: t, w: 2 * a * p.ux, h: 2 * b * p.uy };
  });

/** 在 (x, y) 旁邊 gap 遠的地方找空位寫字：下面、上面、右邊、左邊，近的先。taken 絕對不能壓到，soft 是最好不要 */
export function findRoom({ w, h }: { w: number; h: number }, [x, y]: Pt, gap: number, page: Rect, taken: readonly Rect[], soft: readonly Rect[]): Rect {
  const fit = (v: number, lo: number, hi: number) => Math.max(Math.min(v, hi), lo);
  let [best, least]: [Rect | undefined, number] = [undefined, Infinity];
  for (let more = 0; more <= 96; more += 8)
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const far = gap + more;
      const r = { x: fit(x + dx * (far + w / 2) - w / 2, page.x, page.x + page.w - w), y: fit(y + dy * (far + h / 2) - h / 2, page.y, page.y + page.h - h), w, h };
      const sum = (all: readonly Rect[]) => all.reduce((n, t) => n + overlap(r, t), 0);
      const cost = sum(taken) * 1000 + sum(soft) + more * 24;
      if (cost < least) [best, least] = [r, cost];
    }
  return best!;
}

/**
 * 整張臉要畫多大、畫在哪，人滾到枕頭上才不會被角落的面板蓋住：能多大就多大，不行就整張往上收一點。
 * w、h 是看得到的紙，回傳一單位幾 px、世界的 (0, 0) 在 px 哪個高度。
 */
export function frame(w: number, h: number, blocks: readonly Rect[], hat: (s: number) => number): { s: number; oy: number } {
  const ys = GUTTER.map(([, y]) => y);
  const [lo, hi, wide] = [Math.min(...ys), Math.max(...ys), Math.max(...GUTTER.map(([x]) => x))];
  for (let up = 0; ; up += 4) {
    let s = 0;
    // 斗笠的大小看 s，s 又看要留多少給斗笠；兩次就夠準
    for (let i = 0; i < 3; i++) s = Math.min((w / 2 - hat(s) - 4) / wide, (h - up - 2 * hat(s) - 8) / (hi - lo));
    const oy = (h - up) / 2 + ((hi + lo) / 2) * s;
    const free = GUTTER.every(([x, y]) => blocks.every((b) => !overlap(square(w / 2 + x * s, oy - y * s, hat(s) + 6), b)));
    if (free || up > h / 3) return { s, oy };
  }
}

/** 紅筆寫的字壓在鉛筆線上看不清楚，墊一小塊紙 */
export function drawTag(p: Plot, text: string, { x, y, w, h }: Rect, size: number): void {
  const { g } = p;
  g.save();
  g.fillStyle = PAPER;
  g.globalAlpha = 0.92;
  g.beginPath();
  g.roundRect(x, y, w, h, 4);
  g.fill();
  g.globalAlpha = 1;
  write(g, text, x + w / 2, y + h / 2, { pen: 'red', size, align: 'center', halo: false });
  g.restore();
}

/** 鞋子在紙條的哪個高度 */
export const STRIDE_AT = 0.7;
/** 調步子的小紙條：左腳不動，右腳拉遠拉近 */
export function drawStride(p: Plot, { x, y, w, h, foot, text, lit }: { x: number; y: number; w: number; h: number; foot: number; text: string; lit: boolean }): void {
  const { g } = p;
  g.save();
  g.fillStyle = PAPER;
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.beginPath();
  g.roundRect(x, y, w, h, 3);
  g.fill();
  g.stroke();
  const base = y + h * STRIDE_AT;
  const r = h * 0.21;
  const left = x + 22;
  g.beginPath();
  g.moveTo(left - 8, base + r * 0.8);
  g.lineTo(x + w - 14, base + r * 0.8);
  g.strokeStyle = PENCIL;
  g.lineWidth = 1.2;
  g.stroke();
  drawShoe(g, left, base, 0, h * 0.28, -1);
  g.beginPath();
  g.arc(foot, base, r, 0, 7);
  g.fillStyle = YELLOW;
  g.fill();
  drawShoe(g, foot, base, 0, h * 0.28, 1);
  if (lit) {
    g.fillStyle = YELLOW;
    g.fillRect(x + 10, y + h * 0.27, w - 20, 7);
  }
  write(g, text, x + 12, y + h * 0.24, { size: h > 60 ? 18 : 16, halo: false });
  g.restore();
}

/** 站在這裡，往各個方向踩 far 遠，每走 1 高多少。谷底的一階斜率全是 0，要看踩下去的實際高低 */
export const around = (at: Pt, far = 0.35): number[] =>
  Array.from({ length: BINS }, (_, i) => {
    const t = (i / BINS) * 2 * Math.PI;
    return (height([at[0] + far * Math.cos(t), at[1] + far * Math.sin(t)]) - height(at)) / far;
  });
