/** 畫在作業簿上。只畫，不改狀態；離線輸出 PNG 也用它 */
import { ease } from '@/lib/kit';
import { PENS, YELLOW, shade, type Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';
import { turned, type Show } from './show';

export interface Look {
  /** 左上角那一小塊寫在哪（px） */
  corner: { x: number; y: number; small: boolean };
  /** 示範的名字 */
  name?: string;
  /** 正在拖第幾個轉折 */
  held?: number | null;
  /** 滑鼠指著第幾份 */
  piece?: number | null;
  /** 轉折的墨點要不要畫（抓得到的時候才畫） */
  dots?: boolean;
  alpha?: number;
}

const INK = PENS.ink.color;

/** 一長串點直接描，不抖。幾萬段的時候 pen.ts 的筆太慢，這麼細也看不出手抖 */
export function trace(p: Plot, lines: readonly ArrayLike<number>[], { width = 1.3, color = INK, join = 'round' as CanvasLineJoin, multiply = false } = {}): void {
  const { g, ox, oy, ux, uy } = p;
  g.save();
  if (multiply) g.globalCompositeOperation = 'multiply';
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = join;
  g.lineCap = 'round';
  g.beginPath();
  for (const line of lines) {
    g.moveTo(ox + line[0] * ux, oy - line[1] * uy);
    for (let i = 2; i < line.length; i += 2) g.lineTo(ox + line[i] * ux, oy - line[i + 1] * uy);
  }
  g.stroke();
  g.restore();
}

const flatten = (points: readonly Pt[]): Float64Array => Float64Array.from(points.flatMap(([x, y]) => [x, y]));

/* ------------------------------------------------ 圍成一圈的裡面，用色鉛筆塗 */

let crayon: { key: string; tile: HTMLCanvasElement } | null = null;
/** 先把整張紙塗好存著，要用的時候剪下來。每一幀都重塗的話手機跑不動 */
function wash(p: Plot): CanvasPattern | null {
  const scale = p.g.getTransform().a || 1;
  const key = `${p.w} ${p.h} ${scale}`;
  if (crayon?.key !== key) {
    const tile = document.createElement('canvas');
    tile.width = Math.ceil(p.w * scale);
    tile.height = Math.ceil(p.h * scale);
    const g = tile.getContext('2d')!;
    g.scale(scale, scale);
    shade(g, [[-9, -9], [p.w + 9, -9], [p.w + 9, p.h + 9], [-9, p.h + 9]], PENS.print.color, { alpha: 0.5, base: 0.16 });
    crayon = { key, tile };
  }
  const pattern = p.g.createPattern(crayon.tile, 'no-repeat');
  pattern?.setTransform(new DOMMatrix([1 / scale, 0, 0, 1 / scale, 0, 0]));
  return pattern;
}

function fill(p: Plot, lines: readonly ArrayLike<number>[], alpha: number): void {
  const { g, ox, oy, ux, uy } = p;
  const paint = wash(p);
  if (!paint || alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = paint;
  g.beginPath();
  for (const line of lines) for (let i = 0; i < line.length; i += 2) g.lineTo(ox + line[i] * ux, oy - line[i + 1] * uy);
  g.fill();
  g.restore();
}

function punch({ g }: Plot, spots: readonly Pt[], held?: number | null): void {
  g.save();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  spots.forEach(([x, y], i) => {
    const r = i === held ? 24 : 18;
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, 7);
  });
  g.fill();
  g.restore();
}

/* ------------------------------------------------ 主角 */

/** 線越擠要越細，不然糊成一塊 */
const fine = (show: Show) => 1 + 1.1 * Math.min(Math.max(2 - show.dimension, 0), 1);
/** 一代比一代細 */
const widthAt = (show: Show, times: number) => Math.max(4.6 * 0.66 ** (times - 1), fine(show));

export function drawShow(p: Plot, show: Show, look: Look): void {
  p.g.save();
  p.g.globalAlpha *= look.alpha ?? 1;
  const { phase, k } = show;
  if (phase === 'draw') ink(p, show.line.slice(0, Math.max(Math.ceil(ease.inOutQuad(k) * show.line.length), 2)));
  else if (phase === 'tidy') {
    const t = ease.inOutCubic(k);
    ink(p, show.line.map(([x, y], i): Pt => [x + (show.goal[i][0] - x) * t, y + (show.goal[i][1] - y) * t]));
  } else if (phase === 'tails' || phase === 'ring' || phase === 'look' || show.times === 1) bare(p, show);
  else if (phase === 'copy') copies(p, show);
  else grown(p, show, look);
  if (look.dots) dots(p, show, look);
  if (phase !== 'draw' && phase !== 'tidy') corner(p, show, look);
  p.g.restore();
}

function ink(p: Plot, line: readonly Pt[]): void {
  p.curve(line, { pen: 'ink', width: 4.6, seed: 5 });
}

/** 還沒開始換：就是那一筆。老師接的兩截是紅的 */
function bare(p: Plot, show: Show): void {
  const { rule, pieces, tails } = show;
  const grown = show.phase === 'tails' ? ease.outCubic(show.k) : 1;
  show.sides().forEach((turn, s) => {
    const pts = rule.map(turn);
    for (let i = 0; i < pieces; i++) {
      const tail = tails && (i === 0 || i === pieces - 1);
      let [a, b] = [pts[i], pts[i + 1]];
      // 從你畫的那一端往外長
      if (tail && i === 0) a = [b[0] + (a[0] - b[0]) * grown, b[1] + (a[1] - b[1]) * grown];
      else if (tail) b = [a[0] + (b[0] - a[0]) * grown, a[1] + (b[1] - a[1]) * grown];
      if (!tail || grown > 0.02) p.line(a, b, { pen: tail ? 'red' : 'ink', width: 4.6, taper: 0, seed: 20 + i + s * 40 });
    }
  });
}

/** 整條縮小，一份一份貼上去 */
function copies(p: Plot, show: Show): void {
  const { rule, pieces, tails } = show;
  const thin = widthAt(show, 2);
  const flying = (i: number) => show.flight(i) > 0 && show.flight(i) < 1;
  // 等著被換掉的那幾段：黃色是「現在說的就是它」。一次描完，來回描的樹枝才不會疊成橘色
  const waiting = show.sides().flatMap((turn) => rule.slice(1).flatMap((q, i) => (flying(i) ? [flatten([turn(rule[i]), turn(q)])] : [])));
  trace(p, waiting, { color: YELLOW, width: 16, multiply: true });
  for (const turn of show.sides()) {
    const pts = rule.map(turn);
    for (let i = 0; i < pieces; i++) {
      const t = show.flight(i);
      if (t >= 1) continue;
      const tail = tails && (i === 0 || i === pieces - 1);
      p.line(pts[i], pts[i + 1], { pen: tail ? 'red' : 'ink', width: 4.6 - 2 * t, taper: 0, alpha: 1 - 0.75 * t, seed: 20 + i });
    }
    for (let i = 0; i < pieces; i++) {
      const t = show.flight(i);
      if (t <= 0) continue;
      trace(p, [flatten(show.copy(i, t).map(turn))], { width: 4.6 + (thin - 4.6) * t });
    }
  }
}

function grown(p: Plot, show: Show, look: Look): void {
  const main = show.main();
  const lines = show.sides().map((turn) => turned(main, turn));
  const before = widthAt(show, show.times - 1);
  const width = before + (widthAt(show, show.times) - before) * (show.phase === 'grow' ? show.k : 1);
  if (show.ring || show.fan > 0) {
    const first = show.phase === 'grow' && show.times === 3 ? show.k : 1;
    fill(p, lines, first * Math.max((show.fan - 0.92) / 0.08, 0));
    // 抓點的黃色圓底墊在畫布底下，會被塗髒：那幾塊挖掉，露出底下的
    if (look.dots) punch(p, show.rule.map((q) => p.px(q)), look.name ? null : look.held);
  }
  if (look.piece != null && show.phase === 'done') trace(p, [show.part(look.piece)], { color: YELLOW, width: 9, multiply: true });
  trace(p, lines, { width: show.phase === 'done' ? fine(show) : width });
  p.hits.push({ part: 'r', points: show.rule.map((q) => p.px(q)), area: false });
}

/** 轉折：抓得到的墨點，和把它們連起來的那一筆 */
function dots(p: Plot, show: Show, look: Look): void {
  const { rule, pieces } = show;
  const lit = p.lit === 'r' || p.lit === 'sum';
  const strong = look.held != null || lit;
  if (lit) trace(p, [flatten(rule)], { color: YELLOW, width: 13, multiply: true });
  for (let i = 0; i < pieces; i++) {
    p.line(rule[i], rule[i + 1], { pen: 'red', width: strong ? 2.6 : 1.6, alpha: strong ? 0.95 : 0.35, taper: 0, seed: 60 + i });
  }
  if (p.lit === 'r') {
    show.ratios.forEach((r, i) => {
      const [a, b] = [p.px(rule[i]), p.px(rule[i + 1])];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (d < 34) return;
      const [nx, ny] = [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
      const up = ny > 0 ? -1 : 1;
      p.text(num(r), p.inv([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), { pen: 'red', size: 21, align: 'center', dx: nx * up * 20, dy: ny * up * 18 });
    });
  }
  rule.forEach((q, i) => p.dot(q, { pen: 'ink', r: look.held === i ? 7 : 5, seed: 80 + i }));
}

/** 左上角：不管右邊長成什麼，就只是這一筆 */
function corner(p: Plot, show: Show, look: Look): void {
  const { x, y, small } = look.corner;
  const { rule, pieces, tails, phase } = show;
  const [w, h] = small ? [84, 52] : [132, 84];
  const size = small ? 16 : 20;
  const at = (dx: number, dy: number): Pt => p.inv([x + dx, y + dy]);
  p.text(look.name ? `${look.name}：就這一筆` : '就這一筆', at(0, size * 0.6), { pen: 'pencil', size });
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [px, py] of rule) [x0, x1, y0, y1] = [Math.min(x0, px), Math.max(x1, px), Math.min(y0, py), Math.max(y1, py)];
  const k = Math.min((w - 8) / (x1 - x0 || 1), (h - 8) / (y1 - y0 || 1));
  const top = size * 1.5 + 4;
  const tiny = rule.map(([px, py]): Pt => at(4 + (px - x0) * k, top + (y1 - py) * k));
  for (let i = 0; i < pieces; i++) p.line(tiny[i], tiny[i + 1], { pen: tails && (i === 0 || i === pieces - 1) ? 'red' : 'ink', width: small ? 2 : 2.8, taper: 0, wobble: 0.4, seed: 100 + i });
  if (phase === 'tails' || phase === 'ring' || phase === 'look') return;
  let under = top + (y1 - y0) * k + size * 1.25;
  // 直的換幾次都一樣，不用數
  const same = show.dimension < 1.0005;
  if (!same) p.text(`換 ${show.times - 1} 次，${show.segments.toLocaleString('en-US')} 段`, at(0, under), { size });
  if (!same) under += size * 1.45;
  if (phase === 'done') p.text(`${show.dimension > 2.005 ? '相似維度' : '維度'} ${show.dimension.toFixed(2)}`, at(0, under), { size, part: 'D' });
}
