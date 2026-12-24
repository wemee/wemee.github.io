/** 矩陣變換這一課的畫：釘在桌上的方格紙、上面的塗鴉、兩枝箭頭 */
import { FACE } from '../../figures/face';
import { HAND, PENS, YELLOW, type PenName, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { clamp } from '@/lib/kit/juice';
import { act, det, type Mat } from './mat';
import { along, arrange, beside, inkWidth, type Box } from './labels';
import { smooth } from './strokes';
import { HALF, MIRROR, READ } from './transform';

export interface Stroke {
  points: Pt[];
  fill?: boolean;
}

const place = (at: Pt, s: number, list: Stroke[]): Stroke[] => list.map((k) => ({ ...k, points: k.points.map(([x, y]): Pt => [at[0] + x * s, at[1] + y * s]) }));

const DINO: Stroke[] = [
  // 從嘴巴往後，背、尾巴、肚子，一筆回到下巴
  { points: smooth([[0.95, 0.5], [0.92, 0.72], [0.62, 0.8], [0.4, 0.66], [0.3, 0.36], [0.05, 0.16], [-0.4, 0.06], [-0.85, 0.16], [-1.2, 0.42]]) },
  { points: smooth([[-1.2, 0.42], [-0.95, -0.08], [-0.6, -0.34], [-0.42, -0.4]]) },
  { points: [[-0.42, -0.4], [-0.44, -0.68], [-0.2, -0.68], [-0.2, -0.46]] },
  { points: smooth([[-0.2, -0.46], [0, -0.48], [0.16, -0.44]]) },
  { points: [[0.16, -0.44], [0.16, -0.68], [0.4, -0.68], [0.38, -0.36]] },
  { points: smooth([[0.38, -0.36], [0.56, -0.1], [0.6, 0.2], [0.68, 0.4], [0.95, 0.42], [0.95, 0.5]]) },
  { points: [[0.58, 0.12], [0.78, 0.06], [0.76, -0.04]] },
  { points: [[-0.72, 0.14], [-0.6, 0.36], [-0.42, 0.08], [-0.26, 0.36], [-0.1, 0.12], [0.08, 0.42], [0.2, 0.26]] },
  { points: smooth([[0.72, 0.6], [0.76, 0.64], [0.8, 0.6], [0.76, 0.56], [0.72, 0.6]], 3), fill: true },
];
const PLANE: Stroke[] = [
  { points: [[0.7, 0.42], [-0.62, 0.12], [-0.16, -0.06], [0.7, 0.42]] },
  { points: [[0.7, 0.42], [-0.02, -0.42], [-0.16, -0.06]] },
  { points: [[-0.02, -0.42], [0.08, -0.1]] },
];
/** 恐龍的眼睛在紙上的哪裡 */
export const EYE: Pt = [2.1, -0.7];
const DOODLE: Stroke[] = [
  ...place([1.42, 0.96], 0.75, FACE),
  ...place([1.62, -1.12], 0.62, DINO),
  ...place([-1.2, -0.82], 0.78, PLANE),
];
/** 紙飛機後面的虛線 */
const TRAIL: Pt[] = smooth([[-1.76, -0.98], [-2.05, -1.3], [-1.75, -1.55], [-1.5, -1.3], [-1.8, -1.12], [-2.35, -1.5]]);
const WORD = { text: '勇', at: [-1.35, 1.0] as Pt, size: 1.35 };

/** 紙。翻到背面時底色暗一點，塗鴉是透過來的 */
function drawSheet(p: Plot, m: Mat, strokes: readonly Pt[][] = []): void {
  const { g } = p;
  const [w, h] = HALF;
  const back = det(m) < 0;
  const to = (v: Pt) => act(m, v);
  const corners: Pt[] = [[-w, -h], [w, -h], [w, h], [-w, h]];
  const path = (dx = 0, dy = 0) => {
    g.beginPath();
    for (const c of corners) {
      const [x, y] = p.px(to(c));
      g.lineTo(x + dx, y + dy);
    }
    g.closePath();
  };
  g.save();
  g.fillStyle = 'rgb(31 58 110 / 0.10)';
  path(7, 10);
  g.fill();
  g.fillStyle = back ? '#edf1f8' : '#ffffff';
  path();
  g.fill();
  // 紙上自己的格子：半格細線、一格粗線，跟著紙歪
  for (const [step, color, width] of [[0.5, '#c5d6ec', 1], [1, '#94b3dc', 1.4]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (let k = Math.ceil(-w / step) * step; k <= w; k += step) {
      g.moveTo(...p.px(to([k, -h])));
      g.lineTo(...p.px(to([k, h])));
    }
    for (let k = Math.ceil(-h / step) * step; k <= h; k += step) {
      g.moveTo(...p.px(to([-w, k])));
      g.lineTo(...p.px(to([w, k])));
    }
    g.stroke();
  }
  g.restore();
  p.poly(corners.map(to), { pen: 'ink', width: 1.8, seed: 500 });
  drawDoodle(p, m, { alpha: back ? 0.5 : 1 });
  strokes.forEach((s, n) => p.curve(s.map(to), { width: 3.2, seed: 700 + n, alpha: back ? 0.5 : 1 }));
}

export function drawDoodle(p: Plot, m: Mat, o: { pen?: PenName; alpha?: number; width?: number; dash?: readonly [number, number] } = {}): void {
  const { g } = p;
  const to = (v: Pt) => act(m, v);
  const { pen = 'ink', alpha = 1, width = 2.6 } = o;
  DOODLE.forEach((s, n) => {
    if (!s.fill) return p.curve(s.points.map(to), { pen, width, alpha, dash: o.dash, seed: 40 + n });
    g.save();
    g.globalAlpha *= alpha;
    g.fillStyle = PENS[pen].color;
    g.beginPath();
    s.points.forEach((v) => g.lineTo(...p.px(to(v))));
    g.fill();
    g.restore();
  });
  if (!o.dash) p.curve(TRAIL.map(to), { pen: 'pencil', width: 1.6, dash: [7, 6], alpha, seed: 90 });
  word(p, m, WORD.text, WORD.at, WORD.size, { color: PENS[pen].color, alpha, outline: !!o.dash });
}

/** 跟著矩陣歪的字 */
function word(p: Plot, [i, j]: Mat, text: string, at: Pt, size: number, o: { color: string; alpha: number; outline: boolean }): void {
  const { g } = p;
  const u = p.ux;
  g.save();
  g.transform(i[0] * u, -i[1] * u, j[0] * u, -j[1] * u, p.ox, p.oy);
  g.translate(...at);
  // 用 100px 排再縮小，太小的字級瀏覽器會自己改大
  g.scale(size / 100, -size / 100);
  g.font = `100px ${HAND}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.globalAlpha *= o.alpha;
  g.fillStyle = g.strokeStyle = o.color;
  g.lineWidth = 1.6;
  g.lineJoin = 'round';
  g.strokeText(text, 0, 0);
  // 虛線目標：字的筆畫太細，描虛線會糊成一團，改成淡淡的一層
  if (o.outline) g.globalAlpha *= 0.16;
  g.fillText(text, 0, 0);
  g.restore();
}

/** 圖釘：正上方看下去，影子往右下 */
export function drawPin(p: Plot, at: Pt = [0, 0], r = 9): void {
  const { g } = p;
  const [x, y] = p.px(at);
  g.save();
  g.fillStyle = 'rgb(28 26 43 / 0.25)';
  g.beginPath();
  g.ellipse(x + r * 0.45, y + r * 0.6, r * 1.05, r * 0.95, 0, 0, 7);
  g.fill();
  g.fillStyle = PENS.ink.color;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = '#6f8fc4';
  g.beginPath();
  g.arc(x - r * 0.12, y - r * 0.16, r * 0.62, 0, 7);
  g.fill();
  g.fillStyle = 'rgb(255 255 255 / 0.85)';
  g.beginPath();
  g.ellipse(x - r * 0.3, y - r * 0.38, r * 0.2, r * 0.13, -0.6, 0, 7);
  g.fill();
  g.restore();
}

/** 直的一欄數字，x、y 是中心、width 是這一欄多寬（px） */
export function column(p: Plot, cells: readonly number[], [x, y]: Pt, width: number, o: { pen: PenName; size: number; part?: string; alpha?: number }): void {
  const { size } = o;
  const gapY = size * 1.12;
  const top = y - ((cells.length - 1) * gapY) / 2;
  const { lit } = p;
  const on = !!o.part && lit === o.part;
  if (on) {
    // 一欄是一枝箭頭，所以整欄亮成一塊，不要一個數字一坨
    p.g.save();
    p.g.fillStyle = YELLOW;
    p.g.fillRect(x - width / 2, top - size * 0.6, width, (cells.length - 1) * gapY + size * 1.2);
    p.g.restore();
    p.lit = null;
  }
  cells.forEach((v, n) => p.text(num(v), p.inv([x, top + n * gapY]), { pen: o.pen, size, align: 'center', part: o.part, alpha: o.alpha, halo: on ? false : undefined }));
  p.lit = lit;
}
/** 一對手寫中括號，x、y 是中心（px） */
function brackets(p: Plot, [x, y]: Pt, w: number, h: number, o: { pen?: PenName; alpha?: number } = {}): void {
  const tick = Math.min(h * 0.12, 9);
  for (const s of [-1, 1]) {
    const e = x + (s * w) / 2;
    p.ink([[e - s * tick, y - h / 2], [e, y - h / 2], [e, y + h / 2], [e - s * tick, y + h / 2]], { pen: o.pen ?? 'ink', width: 2.2, seed: 61 + s, taper: 0, wobble: 0.5, alpha: o.alpha });
  }
}

/** 一欄多寬（字級的幾倍）：放得下 −0.35 */
const COL = 2.7;
/** 矩陣連中括號佔多大（px） */
export const matrixSize = (cols: number, rows: number, size: number): Pt => [size * COL * cols + size * 0.3, size * 1.12 * rows + size * 0.35];

/** 整張矩陣，欄的顏色就是箭頭的顏色 */
export function drawMatrix(p: Plot, cols: { cells: readonly number[]; pen: PenName; part?: string }[], [x, y]: Pt, size: number, alpha = 1): void {
  const colW = size * COL;
  const w = colW * cols.length;
  cols.forEach((c, n) => column(p, c.cells, [x - w / 2 + colW * (n + 0.5), y], colW - size * 0.2, { ...c, size, alpha }));
  const [bw, bh] = matrixSize(cols.length, cols[0].cells.length, size);
  brackets(p, [x, y], bw, bh, { alpha });
}

/** 正在走過去的那一點（紙自己的座標，紙歪了也不變）。k 是走到哪，0～1 */
export interface Walk {
  v: Pt;
  k: number;
}
export interface DeskState {
  /** 箭頭現在的位置 */
  m: Mat;
  /** 紙現在的樣子，會慢箭頭一點點 */
  sheet: Mat;
  strokes: readonly Pt[][];
  /** 正在畫的那一筆 */
  line?: readonly Pt[] | null;
  /** 第幾題（0、1、2），−1 是自由玩 */
  step: number;
  walk?: Walk | null;
  /** 紙邊筆記蓋到哪裡（px） */
  left: number;
  /** 示範的時候數字一直跳，只寫一位小數 */
  rough?: boolean;
  /** 兩個抓點的黃底多大（px） */
  grab: readonly [number, number];
  /** 疊在圖上的按鈕佔了哪幾塊（px），字要讓開 */
  taken?: readonly Box[];
}

/** 抓點的黃底。平常由 paper.ts 墊在畫布底下，這裡的紙不透明會蓋掉，所以自己畫。held 是手在上面，t 給還沒人碰時的呼吸 */
export const grabSize = (small: boolean, held: boolean, t?: number): number => (small ? 14 : 17) * (held ? 1.45 : t === undefined ? 1 : 1.15 + 0.15 * Math.sin(t * 3.5));

/** 整個第一幕 */
export function drawDesk(p: Plot, s: DeskState): void {
  const small = p.w < 620;
  const { m, sheet, step } = s;
  p.grid('square', undefined, p.ux * 0.5);
  drawSheet(p, sheet, s.strokes);
  if (s.line) p.curve(s.line.map((v) => act(sheet, v)), { width: 3.2, seed: 700 + s.strokes.length });
  if (step === 0) drawDoodle(p, MIRROR, { pen: 'red', width: 2.6, dash: [9, 7] });
  const cell: Pt[] = [[0, 0], m[0], [m[0][0] + m[1][0], m[0][1] + m[1][1]], m[1]];
  if (p.lit === 'det') p.poly(cell, { fill: '#ffc61a', alpha: 1.7, stroke: false });

  // 第二題不給看數字，不然只是在對數字
  const hide = step === 1;
  const round = (v: number) => Number(v.toFixed(s.rough ? 1 : 2));
  const cells = m.map((v) => v.map(round)) as unknown as Mat;

  // 第二題要數格子，紙歪掉之後就靠桌面的軸
  if (step === 1) p.axes({ numbers: 1 });
  const size = small ? 21 : 31;
  const [bw, bh] = matrixSize(2, 2, size);
  const corner: Box = { x: s.left + (small ? 12 : 34) + bw / 2, y: p.h - (small ? 12 : 28) - bh / 2, w: bw + 12, h: bh + 12 };
  const tips = hide ? [] : cells.map((v, n) => {
    const other = m[1 - n];
    // 平常寫在箭頭的前方；路剛好從那裡過，就讓到旁邊去
    const w = s.walk?.v;
    const busy = w && (n ? Math.abs(w[0]) < 0.4 && w[1] > 0.9 : w[0] > 0.9);
    const away = busy ? -(Math.sign(w[1 - n]) || 1) : 0;
    return tipBox(p, m[n], v, away ? [other[0] * away, other[1] * away] : m[n], other, small ? 17 : 23, s.left);
  });
  if (s.walk) {
    const blobs = m.map((v, n): Box => {
      const [x, y] = p.px(v);
      return { x, y, w: s.grab[n] * 2, h: s.grab[n] * 2 };
    });
    drawWalk(p, m, s.walk, small, [...tips.map((t) => ({ ...t, w: t.w + 14 })), ...blobs, corner, ...(s.taken ?? [])], s.left);
  }
  const width = small ? 4.5 : 6;
  const head = small ? 17 : 22;
  m.forEach((v, n) => p.dot(v, { color: YELLOW, r: s.grab[n], seed: 2 + n }));
  p.arrow([0, 0], m[0], { pen: 'green', width, head, part: 'i' });
  p.arrow([0, 0], m[1], { pen: 'red', width, head, part: 'j' });
  drawPin(p, [0, 0], small ? 7 : 9);

  tips.forEach((box, n) => drawTip(p, box, cells[n], n ? 'red' : 'green', n ? 'j' : 'i', small ? 17 : 23));
  const { x, y } = corner;
  blank(p, [x, y], corner.w, corner.h);
  const [i, j] = hide ? READ : cells;
  drawMatrix(p, [{ cells: i, pen: 'green', part: 'i' }, { cells: j, pen: 'red', part: 'j' }], [x, y], size);
  if (hide) p.text('做出這張', p.inv([x - bw / 2, y - bh / 2 - (small ? 16 : 22)]), { pen: 'red', size: small ? 18 : 22 });
}

/** 墊一塊紙色，上面的數字才讀得到（px） */
export function blank(p: Plot, [x, y]: Pt, w: number, h: number): void {
  const { g } = p;
  g.save();
  g.fillStyle = 'rgb(251 252 254 / 0.88)';
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, 5);
  g.fill();
  g.restore();
}

/** 箭頭尖端的外側長出兩個數字：放在哪裡 */
function tipBox(p: Plot, at: Pt, cells: Pt, toward: Pt, other: Pt, size: number, left: number): Box {
  const [x, y] = p.px(at);
  const len = Math.hypot(...toward);
  // 箭頭太短沒有方向，就往另一枝的反方向讓開
  const dir: Pt = len > 0.15 ? [toward[0] / len, -toward[1] / len] : [-Math.sign(other[0] || 1) * 0.7, Math.sign(other[1] || 1) * 0.7];
  const w = size * (0.9 + 0.5 * Math.max(...cells.map((v) => num(v).length)));
  const h = size * 2.35;
  const far = (Math.abs(dir[0]) * w + Math.abs(dir[1]) * h) / 2 + size * 0.75;
  return { w, h, x: clamp(x + dir[0] * far, left + w / 2 + 6, p.w - w / 2 - 6), y: clamp(y + dir[1] * far, h / 2 + 6, p.h - h / 2 - 6) };
}
function drawTip(p: Plot, { x, y, w, h }: Box, cells: Pt, pen: 'green' | 'red', part: string, size: number): void {
  blank(p, [x, y], w + 4, h + 4);
  column(p, cells, [x, y], w - 6, { pen, size, part });
  brackets(p, [x, y], w, h, { pen });
}

/** x 步綠的，再 y 步紅的 */
function drawWalk(p: Plot, m: Mat, { v, k }: Walk, small: boolean, avoid: readonly Box[], left: number): void {
  const steps = Math.abs(v[0]) + Math.abs(v[1]) || 1;
  const go = k * steps;
  const a = Math.sign(v[0]) * Math.min(Math.abs(v[0]), go);
  const b = Math.sign(v[1]) * clamp(go - Math.abs(v[0]), 0, Math.abs(v[1]));
  const [corner, at] = [act(m, [a, 0]), act(m, [a, b])];
  const leg = (from: Pt, to: Pt, unit: Pt, count: number, pen: 'green' | 'red', part: string) => {
    if (Math.abs(count) < 0.02) return;
    p.line(from, to, { pen, width: small ? 3 : 4, dash: [10, 7], part });
    // 每走一步踩一個印子，才數得出幾步
    for (let n = 1; n <= Math.abs(count) + 1e-6; n++) p.dot([from[0] + unit[0] * Math.sign(count) * n, from[1] + unit[1] * Math.sign(count) * n], { pen, r: small ? 3.5 : 5 });
  };
  leg([0, 0], corner, m[0], a, 'green', 'x');
  leg(corner, at, m[1], b, 'red', 'y');
  // 白邊：停在「勇」上面也看得到
  p.dot(at, { color: '#ffffff', r: small ? 9 : 12, seed: 3 });
  p.dot(at, { pen: 'ink', r: small ? 6 : 8, part: 'v' });
  if (k < 1) return;
  const size = small ? 18 : 23;
  const h = size * 1.15;
  const gap = small ? 8 : 10;
  // 綠的先試轉角的內側（外側留給箭頭的數字），紅的先試外側；壓到東西或出紙才換邊、換位置
  const side = Math.sign(m[0][0] * m[1][1] - m[0][1] * m[1][0]) || 1;
  const [o, c, e] = [p.px([0, 0]), p.px(corner), p.px(at)];
  const legs = [
    { n: v[0], from: o, to: c, side: -side * Math.sign(v[0] || 1) * Math.sign(v[1] || 1), pen: 'green' as const },
    { n: v[1], from: c, to: e, side: side * Math.sign(v[0] || 1) * Math.sign(v[1] || 1), pen: 'red' as const },
  ].filter((s) => Math.abs(s.n) >= 0.05).map((s) => ({ ...s, text: `${num(s.n, 1)} 步` }));
  const boxes = arrange(
    legs.map(({ text, from, to, side }) => {
      const w = inkWidth(text, size);
      // 只走一點點的路比字還短，壓到箭頭的時候再順著路往外挪
      const [dx, dy] = [Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])];
      const slide = (0.6 * (dx * w + dy * h)) / (dx * dx + dy * dy || 1);
      return { w, h, spots: [0.5, 0.3, 0.7, 0.5 + slide, 0.5 - slide].flatMap((t) => [1, -1].map((s) => beside(from, to, t, (side * s) as 1 | -1, w, h, gap))) };
    }),
    [...avoid, ...along(o, c), ...along(c, e), ...m.flatMap((v) => along(o, p.px(v))), { x: e[0], y: e[1], w: 22, h: 22 }],
    { x: (left + p.w) / 2, y: p.h / 2, w: p.w - left - 12, h: p.h - 12 },
  );
  legs.forEach(({ text, pen }, n) => {
    const { x, y, w } = boxes[n];
    blank(p, [x, y], w + 4, h);
    p.text(text, p.inv([x, y]), { pen, size, align: 'center' });
  });
}
