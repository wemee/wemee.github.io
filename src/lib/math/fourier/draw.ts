/**
 * 這一頁的筆跡。全部是純畫圖：給同樣的狀態就畫出同一張，頁面、GIF、封面圖都用這幾個。
 * 座標：圖用格（Plot 換算），排隊那一列和大數字用 px。
 */
import { HAND, PENS, YELLOW, brush, grain, marker, write, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';
import { tipOf, type Chain, type Circle, type Trace } from './circles';
import { remark, type Show } from './show';

const TAU = 2 * Math.PI;
/** 紅藍鉛筆：藍的逆時針轉、紅的順時針轉 */
export const SPIN = { left: { line: '#2f63b8', wash: '#2f63b8' }, right: { line: '#d8432f', wash: '#e2321f' } };
const spin = (c: { f: number }) => (c.f > 0 ? SPIN.left : SPIN.right);

const inPx = (p: Plot, line: readonly Pt[]): Pt[] => line.map((v) => p.px(v));

/** 你畫的那一筆，剛放手時是墨水，之後淡成鉛筆 */
export function drawStrokes(p: Plot, strokes: readonly (readonly Pt[])[], o: { pen: 'ink' | 'pencil'; alpha?: number }): void {
  strokes.forEach((s, i) => s.length > 1 && brush(p.g, inPx(p, s), o.pen, { alpha: o.alpha, width: o.pen === 'ink' ? 3.6 : 2, seed: 60 + i }));
}

/** 前面幾圈留下來的草稿 */
export function drawGhosts(p: Plot, ghosts: readonly { lines: Pt[][]; alpha: number }[]): void {
  ghosts.forEach((ghost, i) => {
    for (const line of ghost.lines) brush(p.g, inPx(p, line), 'pencil', { alpha: ghost.alpha, width: 1.5, wobble: 0.5, seed: 20 + i });
  });
}

/** 圓畫出來的線 */
export function drawInk(p: Plot, trace: Trace, t: number, o: { pen?: 'ink' | 'pencil'; alpha?: number } = {}): void {
  const { pen = 'ink', alpha = 1 } = o;
  trace.ink(t).forEach((line, i) => line.length > 1 && brush(p.g, inPx(p, line), pen, { alpha, width: pen === 'ink' ? 3.8 : 2, wobble: 0.5, seed: 3 + i }));
}

/** 一串圓：圓規畫的圈、一節一節的手臂。回傳筆尖在哪（格） */
export function drawArm(p: Plot, chain: Chain, k: number, t: number, o: { alpha?: number; lit?: number | null; glow?: string | null } = {}): Pt {
  const { g } = p;
  const { alpha = 1, lit = null, glow = null } = o;
  const joints: { c: Pt; r: number; to: Pt; i: number }[] = [];
  const tip = tipOf(chain, k, t, (from, r, to, i) => joints.push({ c: p.px(from), r: r * p.ux, to: p.px(to), i }));
  g.save();
  g.globalAlpha *= alpha;

  // 水彩一樣的底，疊起來的地方深一點
  const base = g.globalAlpha;
  g.globalCompositeOperation = 'multiply';
  for (const { c, r, i } of joints) {
    if (r < 3) continue;
    g.globalAlpha = base * 0.075;
    g.fillStyle = spin(chain.circles[i]).wash;
    g.beginPath();
    g.arc(...c, r, 0, TAU);
    g.fill();
  }
  g.globalAlpha = base;
  g.globalCompositeOperation = 'source-over';
  // 公式點到哪一項，或排隊那一列點了哪個圓，就在這裡亮起來
  const chosen = joints.find((j) => j.i === lit);
  if (chosen) {
    const n = Math.max(Math.ceil(chosen.r / 2), 16);
    if (glow !== 'size') marker(g, Array.from({ length: n + 1 }, (_, i): Pt => [chosen.c[0] + Math.cos((i / n) * TAU) * chosen.r, chosen.c[1] + Math.sin((i / n) * TAU) * chosen.r]), 11);
    if (glow !== 'speed') marker(g, [chosen.c, chosen.to], 11);
  }
  if (glow === 'sum') marker(g, joints.flatMap((j, i) => (i ? [j.to] : [j.c, j.to])), 11);
  if (glow === 'center') marker(g, [p.px(chain.center), p.px(chain.center)].map(([x, y], i): Pt => [x + i, y]), 26);
  if (glow === 'pen') marker(g, [p.px(tip), p.px(tip)].map(([x, y], i): Pt => [x + i, y]), 28);
  for (const { c, r, i } of joints) {
    if (r < 1.2) continue;
    const { line } = spin(chain.circles[i]);
    g.strokeStyle = r > 14 ? grain(g, line) : line;
    g.globalAlpha = base * Math.min(0.35 + r / 60, 0.85);
    g.lineWidth = r > 60 ? 1.8 : r > 14 ? 1.5 : 0.9;
    g.beginPath();
    g.arc(...c, r, 0, TAU);
    g.stroke();
  }
  g.globalAlpha = base;
  g.strokeStyle = g.fillStyle = PENS.ink.color;
  g.lineCap = 'round';
  for (const { c, r, to } of joints) {
    g.lineWidth = Math.min(Math.max(r / 26, 0.8), 3.4);
    g.beginPath();
    g.moveTo(...c);
    g.lineTo(...to);
    g.stroke();
    if (r < 9) continue;
    g.beginPath();
    g.arc(...c, Math.min(1.6 + r / 40, 4), 0, TAU);
    g.fill();
  }
  g.restore();
  return tip;
}

/** 筆尖 */
export function drawTip(p: Plot, tip: Pt, down: boolean, alpha = 1): void {
  const { g } = p;
  const [x, y] = p.px(tip);
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = PENS.red.color;
  g.strokeStyle = '#fbfcfe';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, down ? 5.5 : 4, 0, TAU);
  g.stroke();
  if (down) g.fill();
  else {
    g.strokeStyle = PENS.red.color;
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.restore();
}

export interface Row {
  /** 每個圓的圓心 x 與畫出來的半徑，px */
  at: { x: number; r: number }[];
  /** edge[k]：用前 k 個圓時，界線在哪個 x */
  edge: number[];
  y: number;
}

/** 所有的圓由大到小排一列。同一個比例，小到看不見的至少佔一點位置，才排得完、抓得準 */
export function rowOf(circles: readonly Circle[], box: { x: number; width: number; y: number; r: number }): Row {
  const n = circles.length;
  const scale = Math.min(box.r / (circles[0]?.r || 1), 60);
  const width = (gap: number) => circles.reduce((s, c) => s + Math.max(2 * c.r * scale, gap), 0);
  let [lo, hi] = [0.05, 22];
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (width(mid) > box.width) hi = mid;
    else lo = mid;
  }
  const shrink = Math.min(box.width / width(lo), 1);
  const total = width(lo) * shrink;
  let x = box.x + (box.width - total) / 2;
  const at: Row['at'] = [];
  const edge = [x - 6];
  for (let i = 0; i < n; i++) {
    const w = Math.max(2 * circles[i].r * scale, lo) * shrink;
    at.push({ x: x + w / 2, r: Math.max(circles[i].r * scale * shrink, 0.7) });
    x += w;
    edge.push(x);
  }
  return { at, edge, y: box.y };
}

/** 界線拉到 x，是用幾個圓（可以是小數） */
export function countAt(row: Row, x: number): number {
  const { edge } = row;
  if (x <= edge[0]) return 0;
  for (let k = 1; k < edge.length; k++) if (x <= edge[k]) return k - 1 + (x - edge[k - 1]) / (edge[k] - edge[k - 1]);
  return edge.length - 1;
}
export function edgeAt(row: Row, k: number): number {
  const i = Math.min(Math.floor(k), row.edge.length - 1);
  const next = row.edge[i + 1] ?? row.edge[i];
  return row.edge[i] + (next - row.edge[i]) * (k - i);
}

export function drawRow(g: CanvasRenderingContext2D, chain: Chain, row: Row, k: number, t: number, o: { lit?: number | null; alpha?: number } = {}): void {
  const { lit = null, alpha = 1 } = o;
  g.save();
  g.globalAlpha *= alpha;
  const base = g.globalAlpha;
  row.at.forEach(({ x, r }, i) => {
    const c = chain.circles[i];
    const on = Math.min(Math.max(k - i, 0), 1);
    const { line, wash } = spin(c);
    if (lit === i) {
      g.fillStyle = YELLOW;
      g.globalAlpha = base;
      g.beginPath();
      g.arc(x, row.y, r + 5, 0, TAU);
      g.fill();
    }
    g.globalAlpha = base * (0.3 + 0.7 * on);
    if (r < 1.6) {
      g.fillStyle = on > 0.5 ? line : PENS.pencil.color;
      g.beginPath();
      g.arc(x, row.y, Math.max(r, 0.9), 0, TAU);
      g.fill();
      return;
    }
    g.strokeStyle = on > 0.5 ? line : PENS.pencil.color;
    g.lineWidth = r > 12 ? 1.5 : 1;
    g.beginPath();
    g.arc(x, row.y, r - 0.5, 0, TAU);
    if (on > 0) {
      g.save();
      g.globalAlpha = base * 0.12 * on;
      g.fillStyle = wash;
      g.fill();
      g.restore();
    }
    g.stroke();
    if (r < 3) return;
    const a = Math.atan2(c.im, c.re) + TAU * ((c.f * t * on) % 1);
    g.strokeStyle = on > 0.5 ? PENS.ink.color : PENS.pencil.color;
    g.lineWidth = r > 12 ? 2 : 1.1;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, row.y);
    g.lineTo(x + Math.cos(a) * (r - 1), row.y - Math.sin(a) * (r - 1));
    g.stroke();
  });
  g.restore();
}

/** 黃點上面那一槓：左邊的圓在用，右邊的還沒 */
export function drawCut(g: CanvasRenderingContext2D, x: number, y: number, small: boolean): void {
  const h = small ? 13 : 17;
  const pen = { width: 2.4, wobble: 0.3 };
  brush(g, [[x, y - h], [x, y + h]], 'ink', { ...pen, seed: 7 });
  for (const s of [-1, 1]) brush(g, [[x + s * 6, y - 5], [x + s * 11, y], [x + s * 6, y + 5]], 'ink', { ...pen, taper: 0, seed: 8 });
}

/** 排到這裡就夠像了：老師用紅筆在那一列上畫一槓 */
export function drawNeed(g: CanvasRenderingContext2D, row: Row, need: number, full: number, small: boolean): void {
  if (need >= full) return;
  const x = row.edge[need];
  const [top, bottom] = [row.y - (small ? 15 : 22), row.y + (small ? 13 : 18)];
  brush(g, [[x, top], [x, bottom]], 'red', { width: 2.4, seed: 5 });
  // 靠邊的時候往裡面挪，字才不會被切掉
  const size = small ? 15 : 18;
  const half = size * 4.8;
  const middle = Math.min(Math.max(x, row.edge[0] + half), Math.max(row.edge[row.edge.length - 1] - half, row.edge[0] + half));
  // 會壓到前面的大圓，就寫到它的下面去
  const deep = Math.max(...row.at.map((c) => (c.x + c.r > middle - half ? c.r : 0)));
  write(g, `到這裡就夠像，${need} 個`, middle, Math.max(bottom, row.y + deep) + size * 0.65, { size, pen: 'red', align: 'center' });
}

/** 左上角的大數字：24 個圓。before 是數字前面的小字 */
export function drawCount(g: CanvasRenderingContext2D, value: number, unit: string, at: { x: number; y: number; size: number }, o: { note?: string; before?: string; alpha?: number } = {}): void {
  const { x, y, size } = at;
  const { note = '', before = '', alpha = 1 } = o;
  const small = { size: size * 0.27, baseline: 'alphabetic' as const, alpha };
  const wide = (text: string, px: number) => {
    g.save();
    g.font = `${px}px ${HAND}`;
    const { width } = g.measureText(text);
    g.restore();
    return width + (width && size * 0.08);
  };
  const line = y + size * 0.86;
  let cx = x;
  write(g, before, cx, line, small);
  cx += wide(before, small.size);
  write(g, String(value), cx, y, { size, baseline: 'top', alpha });
  cx += wide(String(value), size);
  write(g, unit, cx, line, small);
  if (note) write(g, note, x + 2, y + size * 1.2, { size: Math.max(size * 0.21, 19), pen: 'red', alpha });
}

export interface View {
  /** 大數字左上角與大小，px */
  count: { x: number; y: number; size: number };
  row: Row | null;
  alpha?: number;
  /** 亮著的圓（第幾個）與公式的哪一項 */
  lit?: number | null;
  glow?: string | null;
  /** 你畫的那幾筆，淡淡墊在底下；不給就是「先不要讓人看到答案」 */
  strokes?: readonly (readonly Pt[])[];
  need?: boolean;
  /** 黃點拉得動的時候才畫那一槓 */
  cut?: boolean;
  small?: boolean;
}

/** 整張圖：大數字、草稿、墨水、手臂、排隊的圓。頁面、GIF、封面圖都叫這個 */
export function drawShow(p: Plot, show: Show, v: View): void {
  const { chain, k, t, phase } = show;
  const { alpha = 1, lit = null, glow = null, row } = v;
  const busy = phase === 'lap' || phase === 'done';
  if (phase === 'done' || k >= 0.5) drawCount(p.g, Math.round(k), '個圓', v.count, { note: remark(show), alpha });
  // 你畫的先淡成鉛筆，墨水留給圓
  if (v.strokes) drawStrokes(p, v.strokes, { pen: phase === 'wait' ? 'ink' : 'pencil', alpha: alpha * (phase === 'wait' ? 1 : 0.3) });
  const thin = phase === 'done' ? 0.6 : phase === 'lap' && show.last ? 1 - 0.4 * t : 1;
  drawGhosts(p, show.ghosts.map((g) => ({ ...g, alpha: g.alpha * alpha * thin })));
  if (busy) drawInk(p, show.trace, phase === 'done' ? 1 : t, { pen: show.last || phase === 'done' ? 'ink' : 'pencil', alpha });
  if (phase !== 'wait') {
    const tip = drawArm(p, chain, k, t, { alpha, lit, glow });
    const n = chain.loop.points.length;
    drawTip(p, tip, chain.loop.down[Math.floor(t * n) % n], alpha);
  }
  if (!row) return;
  drawRow(p.g, chain, row, k, t, { lit, alpha: alpha * (phase === 'wait' ? 0.35 : 1) });
  if (v.cut && phase !== 'wait') drawCut(p.g, edgeAt(row, k), row.y, !!v.small);
  if (v.need && phase === 'done') drawNeed(p.g, row, show.need, show.full, !!v.small);
}
