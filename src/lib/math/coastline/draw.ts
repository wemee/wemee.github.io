/** 畫面：暗射地圖、紅色折線、兩腳規、對數圖、小圖。全部是純函式，瀏覽器和離線出圖共用 */
import { PAPER, PENS, RULE, YELLOW, brush, marker, write } from '@/lib/math/paper/pen';
import { niceStep, type Plot, type View } from '@/lib/math/paper/plot';
import type { Place } from './place';
import type { Pose } from './pose';
import { dimension, type Pt, type Walk } from './walk';

const INK = PENS.ink.color;
const RED = PENS.red.color;
const PRINT = PENS.print.color;
const PRINTED = "'Huninn', 'Shell Round', 'PingFang TC', sans-serif";
const SEA = '#e4eef8';

export interface Box { x: number; y: number; w: number; h: number }
export interface Cam { x: number; y: number; k: number }
export interface Dot { ruler: number; total: number }

/* ------------------------------------------------ 版面（px） */

export interface Layout {
  small: boolean;
  /** 地圖可以用的中心，鏡頭對準這裡 */
  mid: Pt;
  /** 整座島放在哪裡 */
  home: Box;
  /** 鑽進去看的時候，兩腳規站在哪裡、一步要多寬 */
  dive: Pt;
  stride: number;
  leg: number;
  chart: Box;
  inset: Box;
  /** 比例尺：手機是右端的位置，桌機是左端 */
  bar: Pt;
  /** 答案欄是疊上去的 HTML，地圖上的字要讓開 */
  answer: Box;
}

export function layoutOf(w: number, h: number, left: number): Layout {
  const wide = w - left;
  const mid: Pt = [left + wide / 2, h / 2];
  // 紙邊沒有疊在圖上，就是手機的排法
  if (!left) {
    // 答案是最上面一條，對數圖在左下，小圖在左上，島靠右；橫拿太矮，小圖搬到右上，島在中間
    const flat = h < 430;
    const top = flat ? 70 : 100;
    const low = h - 64;
    const tall = Math.min(134, low - top - 12);
    const chart = { x: 8, y: low - tall, w: Math.min(w * 0.47, 196), h: tall };
    const beside = chart.w + 24;
    return {
      small: true, mid,
      home: flat ? { x: beside, y: top + 12, w: w - beside - 112, h: low - top - 18 } : { x: w * 0.52, y: top + 14, w: w * 0.42, h: low - top - 26 },
      dive: flat ? [beside + (w - beside - 112) * 0.55, top + (low - top) * 0.45] : [w * 0.62, top + (low - top) * 0.42], stride: 72, leg: 84,
      chart, inset: { x: flat ? w - 104 : 8, y: top + 8, w: 96, h: flat ? 104 : Math.min(chart.y - top - 16, 112) },
      bar: [w - 40, low - 8], answer: { x: 0, y: 0, w, h: top },
    };
  }
  // 和頁面 CSS 的 .answer 同寬
  const side = Math.min(332, wide * 0.42);
  const chart = { x: w - 24 - side, y: h - 74 - 268, w: side, h: 268 };
  return {
    small: false, mid,
    home: { x: left + wide * 0.16, y: 30, w: Math.min(wide * 0.42, chart.x - left - wide * 0.16 - 44), h: h - 60 },
    dive: [left + wide * 0.36, h * 0.55], stride: 104, leg: 138,
    chart, inset: { x: left + 26, y: 28, w: 152, h: 158 },
    bar: [left + 34, h - 48], answer: { x: chart.x, y: 24, w: side, h: 250 },
  };
}

const fitBox = (place: Place, { x, y, w, h }: Box) => {
  const { box } = place;
  const k = Math.min(w / (box.x[1] - box.x[0]), h / (box.y[1] - box.y[0]));
  return { k, at: [x + w / 2, y + h / 2] as Pt, of: [(box.x[0] + box.x[1]) / 2, (box.y[0] + box.y[1]) / 2] as Pt };
};
/** 讓 of（公里）落在畫面上的 at（px） */
export const aim = (l: Layout, of: Pt, at: Pt, k: number): Cam => ({ x: of[0] - (at[0] - l.mid[0]) / k, y: of[1] + (at[1] - l.mid[1]) / k, k });
export function homeCam(place: Place, l: Layout): Cam {
  const { k, at, of } = fitBox(place, l.home);
  return aim(l, of, at, k);
}
/** 尺太短、在整張圖上看不清楚的時候，鑽到兩腳規旁邊 */
export function camFor(place: Place, w: Walk, l: Layout): Cam {
  const home = homeCam(place, l);
  if (w.ruler * home.k >= 24) return home;
  const [a, b] = [w.feet[0], w.feet[1] ?? w.feet[0]];
  return aim(l, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l.dive, l.stride / w.ruler);
}
/** 兩個鏡頭中間：放大倍率等比例變，兩腳規在畫面上走直線 */
export function between(l: Layout, a: Cam, b: Cam, focus: Pt, s: number): Cam {
  const k = a.k * (b.k / a.k) ** s;
  const on = (c: Cam): Pt => [l.mid[0] + (focus[0] - c.x) * c.k, l.mid[1] - (focus[1] - c.y) * c.k];
  const [p, q] = [on(a), on(b)];
  return aim(l, focus, [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s], k);
}
export const viewOf = (c: Cam, w: number, h: number): View => ({ x: [c.x - w / 2 / c.k, c.x + w / 2 / c.k], y: [c.y - h / 2 / c.k, c.y + h / 2 / c.k] });

/* ------------------------------------------------ 地圖 */

/** 岸外一圈一圈的水紋，老地圖的畫法。離岸幾 px、多濃 */
const RIPPLES = [[17, 0.2], [10.5, 0.34], [5, 0.55]] as const;

export function drawMap(p: Plot, place: Place, scratch: HTMLCanvasElement, scale: number): void {
  const { g } = p;
  const s = scratch.getContext('2d')!;
  scratch.width = Math.round(p.w * scale);
  scratch.height = Math.round(p.h * scale);
  s.scale(scale, scale);
  s.lineJoin = 'round';
  const pad = 30 / p.ux;
  const view = [p.box.x[0] - pad, p.box.y[0] - pad, p.box.x[1] + pad, p.box.y[1] + pad] as const;
  const shores = new Path2D();
  for (const shore of [place.shore, ...place.others]) shore.trace(shores, (q) => p.px(q), p.ux, view);

  for (const [d, alpha] of RIPPLES) {
    s.globalCompositeOperation = 'source-over';
    s.globalAlpha = alpha;
    s.strokeStyle = PRINT;
    s.lineWidth = d * 2 + 1.1;
    s.stroke(shores);
    s.globalCompositeOperation = 'destination-out';
    s.globalAlpha = 1;
    s.lineWidth = d * 2 - 1.1;
    s.stroke(shores);
  }
  const sea = new Path2D();
  sea.rect(-9, -9, p.w + 18, p.h + 18);
  sea.addPath(shores);

  p.grid('square', RULE);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = SEA;
  g.fill(sea, 'evenodd');
  g.restore();
  g.save();
  g.clip(sea, 'evenodd');
  g.drawImage(scratch, 0, 0, p.w, p.h);
  g.restore();
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke(shores);
  g.restore();
}

export function drawLabels(p: Plot, place: Place, small: boolean, busy: readonly Box[]): void {
  for (const { text, at, sea, side = 1 } of place.labels) {
    const [x, y] = p.px(at);
    if (x < p.coveredLeft + 10 || x > p.w - 10 || y < 10 || y > p.h - 10) continue;
    const [reach, half] = sea ? [14, text.length * 15] : [60, 12];
    if (busy.some((b) => x > b.x - reach && x < b.x + b.w + reach && y > b.y - half && y < b.y + b.h + half)) continue;
    if (!sea) {
      if (!small) write(p.g, text, x + side * 12, y, { size: 14, font: PRINTED, color: '#46639a', align: side < 0 ? 'right' : 'left' });
      continue;
    }
    if (small) continue;
    // 海的名字直排，像課本
    [...text].forEach((c, i) => write(p.g, c, x, y + (i - (text.length - 1) / 2) * 29, { size: 20, font: PRINTED, color: '#7f9cc4', align: 'center', halo: false }));
  }
}

/** 地圖下緣黑白相間的比例尺 */
export function drawBar(p: Plot, { bar, small }: Layout): void {
  const { g } = p;
  const km = niceStep(p.ux, 56);
  const w = km * p.ux;
  const [x, y] = [small ? bar[0] - w : bar[0], bar[1]];
  g.save();
  g.strokeStyle = INK;
  g.lineWidth = 1.2;
  for (const [i, dark] of [1, 0].entries()) {
    g.fillStyle = dark ? INK : PAPER;
    g.fillRect(x + (i * w) / 2, y, w / 2, 6);
    g.strokeRect(x + (i * w) / 2, y, w / 2, 6);
  }
  g.restore();
  write(g, '0', x, y - 11, { size: 14, font: PRINTED, align: 'center' });
  write(g, kmText(km), x + w, y - 11, { size: 14, font: PRINTED, align: 'center' });
}

export const kmText = (km: number): string => (km >= 1 ? `${Number(km.toFixed(km < 10 ? 1 : 0))} 公里` : `${Math.round(km * 1000)} 公尺`);

/* ------------------------------------------------ 量 */

let hatch: HTMLCanvasElement | null = null;
/** 斜斜的紅鉛筆線，塗在被尺跨過去的地方 */
function hatched(g: CanvasRenderingContext2D): CanvasPattern | string {
  if (!hatch) {
    hatch = document.createElement('canvas');
    hatch.width = hatch.height = 14;
    const c = hatch.getContext('2d')!;
    c.strokeStyle = RED;
    c.lineWidth = 2.6;
    for (const d of [-14, 0, 14]) {
      c.moveTo(d - 2, 16);
      c.lineTo(d + 16, -2);
    }
    c.stroke();
  }
  return g.createPattern(hatch, 'repeat') ?? RED;
}

/** 量出來的折線。upto：畫到第幾步；shade：被跨過去的地方要不要塗 */
export function drawWalk(p: Plot, place: Place, walk: Walk, upto = Infinity, old = false): void {
  const { g, box } = p;
  const pad = walk.ruler;
  const seen = ([x, y]: Pt) => x > box.x[0] - pad && x < box.x[1] + pad && y > box.y[0] - pad && y < box.y[1] + pad;
  const stride = walk.ruler * p.ux;
  const home = walk.spots[0] + place.ring.points.length;
  const legs: [Pt, Pt, number][] = [];
  const skipped = new Path2D();
  const n = walk.feet.length;
  const steps = Math.min(n, Math.floor(upto));
  const line = new Path2D();
  let pen: Pt | null = null;
  for (let i = 0; i < steps; i++) {
    const a = walk.feet[i];
    const b = i + 1 < n ? walk.feet[i + 1] : walk.feet[0];
    if (!seen(a) && !seen(b)) {
      pen = null;
      continue;
    }
    const [pa, pb] = [p.px(a), p.px(b)];
    if (stride > 12) legs.push([pa, pb, i]);
    if (!pen) line.moveTo(...(pen = pa));
    // 一步不到 1 px 的，隔幾步才連一次
    if (Math.hypot(pb[0] - pen[0], pb[1] - pen[1]) > 0.8) line.lineTo(...(pen = pb));
    if (stride < 9 || old) continue;
    skipped.moveTo(...pa);
    const [from, to] = [walk.spots[i], i + 1 < n ? walk.spots[i + 1] : home];
    // 一步跨過幾千個點的時候跳著取，看不出來
    const skip = Math.max(Math.floor((to - from) / 400), 1);
    const pts = place.ring.points;
    for (let j = Math.floor(from) + 1; j < to; j += skip) skipped.lineTo(...p.px(pts[j % pts.length]));
    skipped.lineTo(...pb);
    skipped.closePath();
  }
  if (old) {
    g.save();
    g.strokeStyle = PENS.pencil.color;
    g.globalAlpha = 0.75;
    g.lineWidth = 1.8;
    g.setLineDash([7, 5]);
    g.stroke(line);
    g.restore();
    return;
  }
  g.save();
  if (p.lit === 'L') {
    g.strokeStyle = YELLOW;
    g.lineWidth = 13;
    g.lineJoin = 'round';
    g.stroke(line);
  }
  g.globalAlpha = 0.5;
  g.fillStyle = hatched(g);
  g.fill(skipped, 'evenodd');
  g.restore();
  if (stride > 12) {
    legs.forEach(([a, b, i]) => brush(g, [a, b], 'red', { seed: i * 7 + 1, width: stride > 60 ? 3.6 : 2.8, taper: 0, wobble: 0.6 }));
    g.fillStyle = RED;
    g.beginPath();
    const r = stride > 60 ? 4.6 : 3.2;
    for (const [a, b] of legs) for (const q of [a, b]) {
      g.moveTo(q[0] + r, q[1]);
      g.arc(...q, r, 0, 7);
    }
    g.fill();
    return;
  }
  g.save();
  g.strokeStyle = RED;
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.stroke(line);
  g.restore();
}

/** 量長度的那個圓：釘著的腳是圓心，尺是半徑，圓碰到海岸的地方就是下一步 */
export function drawReach(p: Plot, at: Pt, r: number, toward: Pt): void {
  const t = Math.atan2(toward[1] - at[1], toward[0] - at[0]);
  p.circle(at, r, { pen: 'pencil', from: t - 1.15, to: t + 1.15, seed: 5, width: 1.6 });
}

/** 兩腳規：平躺在圖上。hinge 是轉軸的 px 位置 */
export function hingeOf(p: Plot, pose: Pose, l: Layout): Pt {
  const [a, b] = [p.px(pose.stay), p.px(pose.swing)];
  const half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
  const leg = Math.max(l.leg, half * 1.25);
  const up = Math.sqrt(leg * leg - half * half);
  return [(a[0] + b[0]) / 2 + pose.lean[0] * up, (a[1] + b[1]) / 2 - pose.lean[1] * up];
}

export function drawDividers(p: Plot, pose: Pose, l: Layout, knobs = 1): void {
  const { g } = p;
  const hinge = hingeOf(p, pose, l);
  const feet = [p.px(pose.stay), p.px(pose.swing)];
  const size = l.small ? 0.82 : 1;
  g.save();
  g.lineJoin = 'round';
  feet.forEach((foot, i) => {
    const [dx, dy] = [foot[0] - hinge[0], foot[1] - hinge[1]];
    const len = Math.hypot(dx, dy);
    const [ux, uy] = [dx / len, dy / len];
    const at = (d: number, side: number): Pt => [hinge[0] + ux * d - uy * side, hinge[1] + uy * d + ux * side];
    const neck = len - 26 * size;
    const w = 6.2 * size;
    // 針
    g.strokeStyle = INK;
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(...at(neck, 0));
    g.lineTo(...foot);
    g.stroke();
    // 腳
    const blade = new Path2D();
    for (const [d, side] of [[0, -w], [neck * 0.62, -w * 0.92], [neck, -w * 0.42], [neck + 5, 0], [neck, w * 0.42], [neck * 0.62, w * 0.92], [0, w]]) blade.lineTo(...at(d, side));
    blade.closePath();
    g.fillStyle = i ? '#d3e2ef' : '#e6eef6';
    g.fill(blade);
    g.save();
    g.clip(blade);
    g.fillStyle = 'rgba(31,58,110,0.16)';
    g.beginPath();
    for (const [d, side] of [[0, w * 0.2], [neck, 0], [neck, w], [0, w * 1.2]]) g.lineTo(...at(d, side));
    g.fill();
    g.restore();
    g.lineWidth = 1.7;
    g.stroke(blade);
    // 調鬆緊的橫紋
    g.lineWidth = 1.1;
    for (const d of [0.55, 0.585, 0.62]) {
      g.beginPath();
      g.moveTo(...at(neck * d, -w * 0.9));
      g.lineTo(...at(neck * d, w * 0.9));
      g.stroke();
    }
  });
  g.fillStyle = '#e6eef6';
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(...hinge, 15 * size, 0, 7);
  g.fill();
  g.stroke();
  g.restore();
  // 固定的腳是紅的釘子，可以拉的那隻是黃的
  if (p.lit === 'r') marker(g, feet, 16);
  dot(g, feet[0], 4.6, RED);
  knob(g, hinge, 10 * size * knobs);
  knob(g, feet[1], 9.5 * size * knobs);
  dot(g, feet[1], 3, INK);
}

const dot = (g: CanvasRenderingContext2D, at: Pt, r: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(...at, r, 0, 7);
  g.fill();
};
/** 黃點：可以抓 */
export function knob(g: CanvasRenderingContext2D, at: Pt, r: number): void {
  dot(g, at, r, YELLOW);
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke();
}

/* ------------------------------------------------ 對數圖 */

export interface ChartState {
  dots: readonly Dot[];
  now: Dot;
  floor: number;
  small: boolean;
  /** 正在走，還沒量完 */
  busy?: boolean;
}
const SPAN_X = [0.1, 100] as const;
const SPAN_Y = 3.5;
export const inner = ({ x, y, w, h }: Box, small: boolean): Box => (small ? { x: x + 10, y: y + 10, w: w - 20, h: h - 42 } : { x: x + 54, y: y + 42, w: w - 74, h: h - 108 });
export const chartX = (i: Box, ruler: number): number => i.x + (Math.log(ruler / SPAN_X[0]) / Math.log(SPAN_X[1] / SPAN_X[0])) * i.w;
export const chartRuler = (i: Box, x: number): number => SPAN_X[0] * (SPAN_X[1] / SPAN_X[0]) ** ((x - i.x) / i.w);
const chartY = (i: Box, total: number, floor: number): number => i.y + i.h - (Math.log(total / floor) / Math.log(SPAN_Y)) * i.h;

export function drawChart(p: Plot, box: Box, s: ChartState): void {
  const { g } = p;
  const i = inner(box, s.small);
  g.save();
  g.fillStyle = PAPER;
  g.fillRect(box.x, box.y, box.w, box.h);
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.strokeRect(box.x, box.y, box.w, box.h);

  // 印好的對數紙：1、2、3…9 越來越擠
  const rule = (a: Pt, b: Pt, bold: boolean) => {
    g.strokeStyle = bold ? PRINT : RULE;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  };
  for (const bold of [false, true]) {
    for (let e = -1; e <= 2; e++) for (let n = 1; n <= 9; n++) {
      const v = n * 10 ** e;
      if (v > SPAN_X[1] * 1.001 || (n === 1) !== bold) continue;
      rule([chartX(i, v), i.y], [chartX(i, v), i.y + i.h], bold);
    }
    const unit = 10 ** Math.floor(Math.log10(s.floor));
    for (let v = Math.ceil(s.floor / unit) * unit; v <= s.floor * SPAN_Y * 1.001; v += v >= unit * 10 ? unit * 10 : unit)
      if ((Math.abs(Math.log10(v) % 1) < 1e-9) === bold) rule([i.x, chartY(i, v, s.floor)], [i.x + i.w, chartY(i, v, s.floor)], bold);
  }
  g.strokeStyle = PRINT;
  g.strokeRect(i.x, i.y, i.w, i.h);

  const [low, high] = [i.y + i.h, s.small ? 13 : 15];
  const tight = i.w < 200;
  for (const [v, text] of (s.small ? [[0.1, '0.1'], [1, '1'], [10, '10'], [100, '100 km']] : [[0.1, '100 m'], [1, '1 km'], [10, tight ? '' : '10'], [100, '100 km']]) as [number, string][])
    write(g, text, chartX(i, v) + (v === 100 ? 6 : 0), low + (s.small ? 21 : 26), { size: high, align: v === 0.1 && s.small ? 'left' : v === 100 ? 'right' : 'center', halo: false });
  if (!s.small) {
    for (const v of s.floor === 500 ? [500, 1000, 1500] : [50, 100]) write(g, String(v), i.x - 8, chartY(i, v, s.floor), { size: high, align: 'right', halo: false });
    write(g, '總長（km）', box.x + 12, box.y + 20, { size: 17, halo: false });
    write(g, '← 尺剪短', i.x + i.w / 2, box.y + box.h - 16, { size: 17, align: 'center', halo: false });
  }

  const at = (d: Dot): Pt => [chartX(i, d.ruler), chartY(i, Math.max(d.total, s.floor), s.floor)];
  // 自己量的點有三個以上，就用鉛筆拉一條線
  const line = fitOf(s.dots);
  if (line) {
    const total = (r: number) => line.F * r ** (1 - line.D);
    const [a, b] = [Math.min(...s.dots.map((d) => d.ruler)) / 1.6, Math.max(...s.dots.map((d) => d.ruler)) * 1.6].map((r) => Math.min(Math.max(r, SPAN_X[0]), SPAN_X[1]));
    p.ink([at({ ruler: a, total: total(a) }), at({ ruler: b, total: total(b) })], { pen: 'pencil', part: 'D', seed: 3, width: 1.8 });
    const one = at({ ruler: 1, total: total(1) });
    if (p.lit === 'F') p.ink([[one[0] - 5, one[1]], [one[0] + 5, one[1]]], { pen: 'ink', part: 'F', seed: 4 });
  }
  if (line) write(g, `D ≈ ${line.D.toFixed(2)}`, box.x + box.w - 14, box.y + (s.small ? 22 : 21), { size: s.small ? 17 : 20, align: 'right', pen: 'red' });
  for (const d of s.dots) dot(g, at(d), s.small ? 3.4 : 4.4, RED);
  const here = at(s.now);
  brush(g, [[here[0], low], here], 'pencil', { seed: 8, width: 1.4, dash: [4, 4] });
  if (!s.busy) {
    g.strokeStyle = RED;
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(...here, s.small ? 6.5 : 8.5, 0, 7);
    g.stroke();
  }
  knob(g, [here[0], low], s.small ? 8 : 9.5);
  g.restore();
}

/** 至少三個點、最長的尺是最短的四倍以上，斜率才有意思 */
export function fitOf(dots: readonly Dot[]): ReturnType<typeof dimension> | null {
  const r = dots.map((d) => d.ruler);
  return dots.length >= 3 && Math.max(...r) / Math.min(...r) >= 3.9 ? dimension(dots.map((d) => ({ ruler: d.ruler, mean: d.total }))) : null;
}

/* ------------------------------------------------ 小圖 */

/** 整座島縮在一個框裡。給 view 就畫出現在看的是哪一塊，給 walk 就連折線一起畫 */
export function drawInset(g: CanvasRenderingContext2D, box: Box, place: Place, text: string, o: { view?: readonly [number, number, number, number]; walk?: Walk; upto?: number; hot?: boolean } = {}): void {
  const foot = 27;
  const { k, at, of } = fitBox(place, { x: box.x + 10, y: box.y + 9, w: box.w - 20, h: box.h - foot - 14 });
  const px = ([x, y]: Pt): Pt => [at[0] + (x - of[0]) * k, at[1] - (y - of[1]) * k];
  g.save();
  g.fillStyle = PAPER;
  g.fillRect(box.x, box.y, box.w, box.h);
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h - foot);
  g.save();
  g.clip();
  const land = new Path2D();
  const all = [-1e4, -1e4, 1e4, 1e4] as const;
  for (const s of [place.shore, ...place.others]) s.trace(land, px, k, all);
  const sea = new Path2D();
  sea.rect(box.x, box.y, box.w, box.h);
  sea.addPath(land);
  g.fillStyle = SEA;
  g.fill(sea, 'evenodd');
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.lineJoin = 'round';
  g.stroke(land);
  if (o.walk) {
    g.strokeStyle = RED;
    g.lineWidth = 2;
    g.beginPath();
    const { feet } = o.walk;
    const n = Math.min(feet.length, Math.floor(o.upto ?? Infinity));
    const skip = Math.max(Math.floor(feet.length / 600), 1);
    for (let i = 0; i <= n; i += skip) g.lineTo(...px(feet[i % feet.length]));
    if (n === feet.length) g.closePath();
    g.stroke();
  }
  if (o.view) {
    const [a, b] = [px([o.view[0], o.view[3]]), px([o.view[2], o.view[1]])];
    const [cx, cy] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // 鑽得很深的時候框只剩一點，至少留 9 px 看得到在哪
    const [hw, hh] = [Math.max((b[0] - a[0]) / 2, 4.5), Math.max((b[1] - a[1]) / 2, 4.5)];
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(cx - hw, cy - hh, hw * 2, hh * 2);
  }
  g.restore();
  g.fillStyle = o.hot ? YELLOW : PAPER;
  g.fillRect(box.x, box.y + box.h - foot, box.w, foot);
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.strokeRect(box.x, box.y, box.w, box.h);
  g.beginPath();
  g.moveTo(box.x, box.y + box.h - foot);
  g.lineTo(box.x + box.w, box.y + box.h - foot);
  g.stroke();
  write(g, text, box.x + box.w / 2, box.y + box.h - foot / 2 + 1, { size: 18, align: 'center', halo: false });
  g.restore();
}
