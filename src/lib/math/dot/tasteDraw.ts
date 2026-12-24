/** 第一幕的畫面：一桌小吃、一枝箭頭、一把三角板。只畫，不改狀態。 */
import { HAND, YELLOW, brush, write, type PenName, type Pt } from '../paper/pen';
import { num, type Plot, type View } from '../paper/plot';
import { drawFood, drawPlate } from './foodArt';
import { FOODS, RING, WATER, cosine, dot, long, placed, ranking, shadow, type FoodId } from './taste';

export interface TasteState {
  /** 我想吃的：箭頭的尖端 */
  tip: Pt;
  /** 0 原來的位置，1 全部拉到同一個圓上 */
  pull: number;
  /** 三角板推到哪：影子比它長的都碰到了（格子數） */
  edge: number;
  /** 正在說的那一盤 */
  focus: number;
  /** 每一盤現在多大，跳出來的時候大於 1 */
  size: readonly number[];
}

/** 手機直拿，或橫拿時只剩窄窄一條：字少寫一點 */
export const isSmall = ({ w, h }: { w: number; h: number }) => w < 600 || (w <= 860 && h < 480);

export const tasteView = (size: { w: number; h: number }): View =>
  isSmall(size) ? { x: [-5.16, 5.16], y: [-4.62, 4.62] } : { x: [-5.7, 5.7], y: [-4.75, 4.62] };
/** 上下留給名次和算式 */
export const tastePad = (size: { w: number; h: number }) => (isSmall(size) ? (size.w < 600 ? { top: 50, bottom: 74, left: 0, right: 0 } : { top: 14, bottom: 14, left: 0, right: 0 }) : { top: 20, bottom: 96 });

/** 盤子半徑，格子數。拉到圓上時相鄰兩盤的圓心最近差 1.15 格，不能比這個的一半大 */
export const plateOf = (p: Plot): number => (isSmall(p) ? 0.53 : 0.55);

const off = ([x, y]: Pt, u: Pt, a: number, n: Pt = [0, 0], b = 0): Pt => [x + u[0] * a + n[0] * b, y + u[1] * a + n[1] * b];

/** 沿著箭頭的方向與它的左手邊，px */
function axes(tip: Pt): { u: Pt; n: Pt } {
  const r = long(tip);
  const u: Pt = [tip[0] / r, -tip[1] / r];
  return { u, n: [u[1], -u[0]] };
}

/* ------------------------------------------------ 三角板 */

const PLASTIC = '#3f86b8';
const PRINT = '#2b5f88';

const board = (p: Plot) => (isSmall(p) ? { half: 5.2 * p.ux, band: 42, side: 2.1 * p.ux, hole: 16 } : { half: 5 * p.ux, band: 52, side: 2.2 * p.ux, hole: 18 });

/** 三角板的把手在哪（數學座標）。平常放在箭頭旁邊，快要跑出畫面就沿著邊滑回來，永遠抓得到 */
export function handleAt(p: Plot, s: Pick<TasteState, 'tip' | 'edge'>): Pt {
  const { u, n } = axes(s.tip);
  const { band, side, hole } = board(p);
  const on = off(p.px([0, 0]), u, (s.edge + plateOf(p)) * p.ux + (isSmall(p) ? hole + 4 : band / 2 + 3));
  let [from, to] = [-side, side];
  const walls: [number, number, number, number][] = [
    [on[0], n[0], isSmall(p) ? hole : p.px([-5.7, 0])[0], p.w - hole],
    [on[1], n[1], hole, p.h - hole],
  ];
  for (const [at, step, low, high] of walls) {
    if (Math.abs(step) < 0.02) continue;
    const ends = [(low - at) / step, (high - at) / step].sort((a, b) => a - b);
    from = Math.max(from, ends[0]);
    to = Math.min(to, ends[1]);
  }
  // 箭頭指正上方這種，沿著邊滑也滑不回來：直接往裡面挪，寧可壓到邊
  const [x, y] = off(on, n, Math.min(from, Math.max(to, -side)));
  return p.inv([Math.min(Math.max(x, walls[0][2]), walls[0][3]), Math.min(Math.max(y, hole), p.h - hole)]);
}

function drawBoard(p: Plot, s: TasteState): void {
  const { g } = p;
  const { u, n } = axes(s.tip);
  const { half, band, hole } = board(p);
  const foot = off(p.px([0, 0]), u, (s.edge + plateOf(p)) * p.ux);
  const outer: Pt[] = [off(foot, u, 0, n, half), off(foot, u, half), off(foot, u, 0, n, -half)];
  // 每一邊往內縮 band：等腰直角三角形縮完還是等腰直角
  const inHalf = half - band * (1 + Math.SQRT2);
  const inner: Pt[] = [off(foot, u, band, n, inHalf), off(foot, u, band + inHalf), off(foot, u, band, n, -inHalf)];
  const knob = p.px(handleAt(p, s));
  const path = (pts: Pt[]) => {
    g.moveTo(...pts[0]);
    pts.slice(1).forEach((q) => g.lineTo(...q));
    g.closePath();
  };
  const round = () => {
    g.moveTo(knob[0] + hole, knob[1]);
    g.arc(...knob, hole, 0, 7);
  };

  g.save();
  g.lineJoin = 'round';
  g.fillStyle = g.strokeStyle = PLASTIC;
  g.globalAlpha = 0.17;
  g.beginPath();
  path(outer);
  path(inner);
  round();
  g.fill('evenodd');
  g.globalAlpha = 0.8;
  g.lineWidth = 1.8;
  g.beginPath();
  path(outer);
  g.stroke();
  g.globalAlpha = 0.5;
  g.lineWidth = 1.2;
  g.beginPath();
  path(inner);
  round();
  g.stroke();
  // 塑膠邊的反光
  g.strokeStyle = '#fff';
  g.globalAlpha = 0.85;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(...off(foot, u, 3.5, n, half - 9));
  g.lineTo(...off(foot, u, 3.5, n, 9 - half));
  g.stroke();

  // 刻度從正中間往兩邊，一大格就是紙上的一格
  g.strokeStyle = PRINT;
  g.globalAlpha = 0.75;
  g.lineWidth = 1.1;
  g.beginPath();
  const k = isSmall(p) ? 0.7 : 1;
  for (let i = -42; i <= 42; i += isSmall(p) ? 2 : 1) {
    const d = (i / 10) * p.ux;
    g.moveTo(...off(foot, u, 5, n, d));
    g.lineTo(...off(foot, u, 5 + (i % 10 ? (i % 5 ? 7 : 11) : 16) * k, n, d));
  }
  // 中線：對準箭頭，邊就一定是垂直的
  g.moveTo(...off(foot, u, 5));
  g.lineTo(...off(foot, u, band));
  g.stroke();
  g.restore();

  if (isSmall(p)) return;
  const turn = Math.atan2(n[1], n[0]);
  const flip = Math.abs(turn) > Math.PI / 2 ? Math.PI : 0;
  write(g, '挫屎勇牌', ...off(foot, u, band - 14, n, 2.55 * p.ux), { size: 15, align: 'center', color: PRINT, halo: false, rotate: turn + flip, font: "'Huninn', sans-serif", alpha: 0.8 });
}

/* ------------------------------------------------ 小吃 */

const sprites = new Map<string, HTMLCanvasElement>();

/** 一盤要畫上百筆，畫一次存起來，之後只貼圖 */
function spriteOf(id: FoodId, r: number): HTMLCanvasElement {
  const key = `${id}${r}`;
  let image = sprites.get(key);
  if (!image) {
    image = document.createElement('canvas');
    // 跳出來的時候會放大，多存一點才不會糊
    const k = (Math.min(globalThis.devicePixelRatio || 1, 2) * 1.35 * r) / 100;
    image.width = image.height = Math.ceil(224 * k);
    const g = image.getContext('2d')!;
    g.scale(k, k);
    g.translate(112, 112);
    const weight = r < 26 ? 1.35 : 1.08;
    if (id !== 'water') drawPlate(g, weight);
    drawFood(g, id, weight);
    // 一直改視窗大小也不會越存越多
    if (sprites.size > 80) sprites.clear();
    sprites.set(key, image);
  }
  return image;
}

export function drawDish(p: Plot, id: FoodId, [x, y]: Pt, r: number, size = 1): void {
  const half = r * 1.12 * size;
  p.g.drawImage(spriteOf(id, Math.round(r)), x - half, y - half, half * 2, half * 2);
}

/* ------------------------------------------------ 整張圖 */

export function drawTaste(p: Plot, s: TasteState): void {
  const { g } = p;
  const small = isSmall(p);
  const r = plateOf(p) * p.ux;
  const { u } = axes(s.tip);
  const O: Pt = [0, 0];
  const o = p.px(O);
  const unit = long(s.tip);
  const dir: Pt = [s.tip[0] / unit, s.tip[1] / unit];
  const spot = FOODS.map((f) => placed(f.at, s.pull));
  const rank = new Map<number, number>();
  ranking(s.tip, s.pull).forEach((i, k) => {
    if (shadow(s.tip, spot[i]) >= s.edge - 1e-6) rank.set(i, k + 1);
  });

  drawAxes(p, s, spot[s.focus]);
  if (s.pull > 0) p.circle(O, RING, { pen: 'pencil', width: 1.6, alpha: 0.7 * s.pull, dash: [7, 6], seed: 77 });
  // 箭頭的方向，往兩邊延長
  p.line([-dir[0] * 7, -dir[1] * 7], [dir[0] * 7, dir[1] * 7], { pen: 'print', dash: [3, 7], width: 1.6, seed: 31 });

  /* 正在說的那一盤：影子與垂直線 */
  const cast = shadow(s.tip, spot[s.focus]);
  const foot: Pt = [dir[0] * cast, dir[1] * cast];
  const apart = long([spot[s.focus][0] - foot[0], spot[s.focus][1] - foot[1]]) * p.ux;
  if (s.focus !== WATER) {
    brush(g, [o, p.px(foot)], 'red', { width: small ? 10 : 14, alpha: 0.32, wobble: 0.4, taper: 0, seed: 40 });
    p.line(O, foot, { part: 'p', pen: 'red', width: p.lit === 'p' ? 3 : 0.01, seed: 41 });
    p.line(spot[s.focus], foot, { pen: 'red', dash: [7, 6], width: 2, seed: 42 });
    if (apart > r + 14 && Math.abs(cast) * p.ux > 16) p.angle(foot, spot[s.focus], O, { pen: 'red', r: small ? 10 : 13, width: 1.8, seed: 43 });
    // 垂直：影子縮成一個點，直角就在杯子上
    if (apart > r && Math.abs(cast) < 1e-6) p.angle(O, spot[s.focus], s.tip, { pen: 'red', r: small ? 26 : 38, width: small ? 2.4 : 3, seed: 43 });
  }

  /* 小吃。正在說的最後畫，才不會被旁邊的蓋住 */
  const center = (i: number): Pt => {
    const c = p.px(spot[i]);
    // 貼著三角板長大：盤緣一直靠在邊上，往裡面長
    const touching = Math.abs(shadow(s.tip, spot[i]) - s.edge) < 0.02;
    return touching && s.size[i] > 1 ? off(c, u, -(s.size[i] - 1) * r) : c;
  };
  const others = FOODS.map((_, i) => i).filter((i) => i !== WATER && i !== s.focus);
  drawDish(p, 'water', o, r, s.size[WATER]);
  for (const i of others) drawDish(p, FOODS[i].id, center(i), r, s.size[i]);
  for (const i of others) drawLabel(p, s, i, center(i), rank.get(i), null);

  drawBoard(p, s);

  p.arrow(O, s.tip, { width: small ? 4.2 : 5.4, head: small ? 15 : 20, seed: 50, part: 'a' });
  if (s.focus !== WATER) {
    const c = center(s.focus);
    const size = s.size[s.focus];
    drawDish(p, FOODS[s.focus].id, c, r, size);
    const f = p.px(foot);
    const ring = r * size + (small ? 1.5 : 2.5);
    p.ink(Array.from({ length: 41 }, (_, i): Pt => [c[0] + Math.cos(-1.2 + i * 0.163) * ring, c[1] + Math.sin(-1.2 + i * 0.163) * (ring - 0.8)]), { pen: 'red', width: small ? 2.8 : 3.4, seed: 60 });
    drawLabel(p, s, s.focus, c, rank.get(s.focus), apart > r + 14 && f[1] > c[1] + r * 0.4 ? -Math.sign(f[0] - c[0]) : 0);
  }
}

function drawAxes(p: Plot, s: TasteState, at: Pt): void {
  const small = isSmall(p);
  const [X, top, bottom] = small ? [5, 4.75, -4.7] : [5.6, 4.8, -4.75];
  const O: Pt = [0, 0];
  const word = { pen: 'pencil' as PenName, size: small ? 17 : 21 };
  p.line([-X, 0], [X, 0], { pen: 'pencil', seed: 901, width: 1.5, alpha: 0.7 });
  p.line([0, bottom], [0, top], { pen: 'pencil', seed: 902, width: 1.5, alpha: 0.7 });
  p.text('甜', [-X, 0], { ...word, dy: small ? 14 : -15 });
  p.text('鹹', [X, 0], { ...word, dy: small ? 14 : -15, align: 'right' });
  p.text('重口味', [0, top], { ...word, dx: -9, dy: 5, align: 'right' });
  p.text('清爽', [0, bottom], { ...word, dx: 9, dy: -5 });
  // 公式點到「鹹對鹹」「重對重」：兩枝箭頭各自在那條軸上有多長
  for (const [part, i] of [['x', 0], ['y', 1]] as const) {
    if (p.lit !== part || s.pull > 0) continue;
    const on = (v: Pt): Pt => (i ? [0, v[1]] : [v[0], 0]);
    const nudge = 7 / p.ux;
    const shift = ([x, y]: Pt, d: number): Pt => (i ? [x + d, y] : [x, y + d]);
    p.line(s.tip, on(s.tip), { pen: 'ink', dash: [5, 5], width: 1.8, seed: 70 });
    p.line(at, on(at), { pen: 'red', dash: [5, 5], width: 1.8, seed: 71 });
    p.line(shift(O, nudge), shift(on(s.tip), nudge), { pen: 'ink', width: 7, seed: 72 });
    p.line(shift(O, -nudge), shift(on(at), -nudge), { pen: 'red', width: 7, seed: 73 });
  }
}

/** 名字與名次。原來的位置寫在盤子下面，拉到圓上以後寫在圓的外側。lean 有給就是正在說的那一盤，往旁邊讓開垂直線 */
function drawLabel(p: Plot, s: TasteState, i: number, [x, y]: Pt, rank: number | undefined, lean: number | null): void {
  const { g } = p;
  const small = isSmall(p);
  const r = plateOf(p) * p.ux * s.size[i];
  const wall = (v: number, w: number) => Math.min(Math.max(v, w + 3), p.w - w - 3);
  const { name, at } = FOODS[i];
  const k = s.pull;
  const [dx, dy] = [at[0] / long(at), -at[1] / long(at)];
  if (rank) {
    const [ox, oy] = [-r * 0.98, -r * 0.74];
    const inside = r + (small ? 9 : 13);
    write(g, String(rank), wall(x + ox * (1 - k) - dx * inside * k, 6), y + oy * (1 - k) - dy * inside * k, { pen: 'red', size: small ? 21 : 27, align: 'center' });
  }
  // 手機的盤子擠，名字只寫正在說的那一盤，其他的看左上角
  if (small && lean === null) return;
  const size = small ? 15 : lean === null ? 16 : 21;
  const wide = ([...name].length * size) / 2;
  const aside = (lean ?? 0) * (wide * 0.75);
  write(g, name, wall(x + aside * (1 - k) + dx * (r + wide + 5) * k, wide), y + (r + size * 0.72) * (1 - k) + dy * (r + size * 0.8) * k, { size, align: 'center' });
}

/* ------------------------------------------------ 名次與算式 */

/** 現在說的是哪一盤：第幾名、叫什麼 */
export function drawTitle(p: Plot, s: TasteState, left: number): void {
  const { g } = p;
  const rank = ranking(s.tip, s.pull).indexOf(s.focus) + 1;
  const { name } = FOODS[s.focus];
  const pop = 1 + (s.size[s.focus] - 1.25) * 0.5;
  if (isSmall(p)) {
    const lead = rank ? `第 ${rank} 名` : '沒名次';
    write(g, lead, 14, 26, { pen: 'pencil', size: 17 });
    write(g, name, 14 + lead.length * 12.5, 25, { pen: 'red', size: 27 * pop });
  } else {
    write(g, rank ? `第 ${rank} 名` : '沒有名次', left + 30, 40, { pen: 'pencil', size: 22 });
    write(g, name, left + 28, 82, { pen: 'red', size: 46 * pop });
  }
}

interface Word {
  text: string;
  cap?: string;
  part?: string;
  pen?: PenName;
  size?: number;
}

const paren = (v: number, digits = 2) => (v < 0 ? `(${num(v, digits)})` : num(v, digits));

/** 兩種算法、同一個答案。圓上改寫成餘弦 */
function words(s: TasteState): Word[][] {
  const { at } = FOODS[s.focus];
  const { tip } = s;
  const score = num(dot(tip, at), 1);
  if (s.pull >= 0.5) {
    const cos = cosine(tip, at);
    return [
      [{ text: score, cap: '分數', part: 's' }, { text: '÷' }, { text: num(long(tip)), cap: '我多長', part: 'a' }, { text: '÷' }, { text: num(long(at)), cap: '它多長', part: 'b' }],
      [{ text: '=' }, { text: cos === null ? '沒有方向' : num(cos), cap: '只剩方向', part: 'c', pen: 'red', size: 1.35 }],
    ];
  }
  return [
    [{ text: `${num(tip[0])}×${paren(at[0], 1)}`, cap: '鹹對鹹', part: 'x' }, { text: '+' }, { text: `${paren(tip[1])}×${paren(at[1], 1)}`, cap: '重對重', part: 'y' }],
    [{ text: '=' }, { text: score, cap: '分數', part: 's', pen: 'red', size: 1.35 }, { text: '=' }, { text: num(shadow(tip, at)), cap: '影子', part: 'p' }, { text: '×' }, { text: num(long(tip)), cap: '箭頭', part: 'a' }],
  ];
}

export function drawSum(p: Plot, s: TasteState, left: number): void {
  const { g } = p;
  const small = isSmall(p);
  const base = small ? 20 : 30;
  const gap = small ? 6 : 11;
  const rows = small ? words(s) : [words(s).flat()];
  const width = (w: Word) => {
    g.font = `${base * (w.size ?? 1)}px ${HAND}`;
    return g.measureText(w.text).width;
  };
  rows.forEach((row, line) => {
    let x = small ? 14 : left + 30;
    const y = small ? p.h - 58 + line * 34 : p.h - 52;
    for (const w of row) {
      const wide = width(w);
      if (w.part) {
        const box: Pt[] = [[x, y], [x + wide, y]];
        p.hits.push({ part: w.part, points: box, area: false });
        if (p.lit === w.part) {
          g.fillStyle = YELLOW;
          g.fillRect(x - 3, y - base * 0.6, wide + 6, base * 1.2);
        }
      }
      write(g, w.text, x, y, { size: base * (w.size ?? 1), pen: w.pen ?? (w.part ? 'ink' : 'pencil') });
      if (w.cap && !small) write(g, w.cap, x + wide / 2, y + 30, { size: 16, pen: 'pencil', align: 'center' });
      x += wide + gap;
    }
  });
}
