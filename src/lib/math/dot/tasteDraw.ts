/** 第一幕的畫面：一桌小吃、一枝箭頭、一把三角板。只畫，不改狀態；東西擺哪裡在 layout.ts */
import { HAND, YELLOW, brush, write, type PenName, type Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';
import { drawFood, drawPlate } from './foodArt';
import { BLOB, axes, axisWords, boardOf, boxOf, castOf, handleAt, intoBox, intoDisc, isSmall, lookBack, off, plateOf, platesOf, tagsOf, type Box, type Label, type TasteState } from './layout';
import { FOODS, RING, WATER, cosine, degrees, dot, long, placed, ranking, shadow, type FoodId } from './taste';

/* ------------------------------------------------ 三角板 */

export const PLASTIC = '#3f86b8';
const PRINT = '#2b5f88';

function drawBoard(p: Plot, s: TasteState): void {
  const { g } = p;
  const { u, n } = axes(s.tip);
  const { half, band, hole } = boardOf(p);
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

const O: Pt = [0, 0];

/** left：紙邊蓋掉左邊多少 px，字不要寫到那裡去 */
export function drawTaste(p: Plot, s: TasteState, left = 0): void {
  const { g } = p;
  const small = isSmall(p);
  const r = plateOf(p) * p.ux;
  const { u } = axes(s.tip);
  const o = p.px(O);
  const dir: Pt = [s.tip[0] / long(s.tip), s.tip[1] / long(s.tip)];
  const plates = platesOf(p, s);
  const tags = s.tags ?? tagsOf(p, s, left);

  drawAxes(p);
  if (s.pull > 0) p.circle(O, RING, { pen: 'pencil', width: 1.6, alpha: 0.7 * s.pull, dash: [7, 6], seed: 77 });
  // 箭頭的方向，往兩邊延長
  p.line([-dir[0] * 7, -dir[1] * 7], [dir[0] * 7, dir[1] * 7], { pen: 'print', dash: [3, 7], width: 1.6, seed: 31 });

  /* 正在說的那一盤：影子與垂直線 */
  const { from: spot, foot, cast } = castOf(s, p.lit);
  const apart = long([spot[0] - foot[0], spot[1] - foot[1]]) * p.ux;
  /** 垂直：影子縮成一個點 */
  const flat = s.focus !== WATER && Math.abs(cast) < 1e-6;
  if (s.focus !== WATER) {
    brush(g, [o, p.px(foot)], 'red', { width: small ? 10 : 14, alpha: 0.32, wobble: 0.4, taper: 0, seed: 40 });
    p.line(O, foot, { part: 'p', pen: 'red', width: p.lit === 'p' ? 3 : 0.01, seed: 41 });
    // 影子指回原來的地方會變短、變長，滑鼠底下那一段還是要算碰到，才不會一亮一滅
    if (lookBack(s, p.lit)) p.hits.push({ part: 'p', points: [o, p.px(castOf(s, null).foot)], area: false });
    p.line(spot, foot, { pen: 'red', dash: [7, 6], width: 2, seed: 42 });
    if (apart > r + 14 && Math.abs(cast) * p.ux > 16) p.angle(foot, spot, O, { pen: 'red', r: small ? 10 : 13, width: 1.8, seed: 43 });
    if (flat) p.angle(O, spot, s.tip, { pen: 'red', r: small ? 26 : 38, width: small ? 2.4 : 3, seed: 43, part: 'c' });
  }

  /* 小吃。正在說的最後畫，才不會被旁邊的蓋住 */
  const others = FOODS.map((_, i) => i).filter((i) => i !== WATER && i !== s.focus);
  drawDish(p, 'water', o, r, s.size[WATER]);
  for (const i of others) drawDish(p, FOODS[i].id, plates[i].at, r, s.size[i]);
  for (const i of others) drawTag(p, tags[i]);

  drawBoard(p, s);
  drawAngle(p, s, flat);

  if (s.focus !== WATER) {
    const { at: c, r: size } = plates[s.focus];
    drawDish(p, FOODS[s.focus].id, c, r, s.size[s.focus]);
    const ring = size + (small ? 1.5 : 2.5);
    p.ink(Array.from({ length: 41 }, (_, i): Pt => [c[0] + Math.cos(-1.2 + i * 0.163) * ring, c[1] + Math.sin(-1.2 + i * 0.163) * (ring - 0.8)]), { pen: 'red', width: small ? 2.8 : 3.4, seed: 60 });
  }

  const numbers = drawParts(p, s);

  // 箭頭和黃點壓在所有盤子上面：能抓的東西永遠整顆看得到
  const blob = ([x, y]: Pt) => {
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(x, y, BLOB, 0, 7);
    g.fill();
  };
  blob(p.px(s.tip));
  blob(p.px(handleAt(p, s)));
  p.arrow(O, s.tip, { width: small ? 4.2 : 5.4, head: small ? 15 : 20, seed: 50, part: 'a' });
  if (flat) p.dot(O, { pen: 'red', r: small ? 5 : 6.5, seed: 45, part: 'p' });
  // 名次貼著算式的數字，1.5 會看成 115；名字和數字搶位子，左上角已經有名字了。都讓數字
  const { rank, name } = tags[s.focus];
  if (s.focus !== WATER) drawTag(p, { rank: numbers.length ? undefined : rank, name: name && numbers.some((b) => intoBox(b, boxOf(name)) > 0) ? undefined : name });
}

function drawAxes(p: Plot): void {
  const [X, top, bottom] = isSmall(p) ? [5, 4.75, -4.7] : [5.6, 4.8, -4.75];
  p.line([-X, 0], [X, 0], { pen: 'pencil', seed: 901, width: 1.5, alpha: 0.7 });
  p.line([0, bottom], [0, top], { pen: 'pencil', seed: 902, width: 1.5, alpha: 0.7 });
  for (const w of axisWords(p)) put(p, w, 'pencil');
}

const put = (p: Plot, { text, x, y, size }: Label, pen: PenName) => write(p.g, text, x, y, { pen, size, align: 'center' });

function drawTag(p: Plot, { rank, name }: { rank?: Label; name?: Label }): void {
  if (name) put(p, name, 'ink');
  if (rank) put(p, rank, 'red');
}

/* ------------------------------------------------ 公式點到哪一項，圖上就指給你看 */

/** 回傳兩軸的數字寫在哪，名字要讓開 */
function drawParts(p: Plot, s: TasteState): Box[] {
  const { g, lit } = p;
  const small = isSmall(p);
  const { at } = FOODS[s.focus];
  const size = small ? 17 : 21;
  // 站到圓上以後，用虛線圈出它原來站的地方
  const back = lookBack(s, lit);
  if (back) p.circle(at, plateOf(p), { pen: 'red', width: 1.8, dash: [5, 5], seed: 74 });
  // 從中間往外走 v，往旁邊挪 d px，挪到離 away 遠的那一邊
  const aside = (v: Pt, k: number, away: Pt, d: number): Pt => {
    const { n } = axes(long(v) ? v : s.tip);
    const [ax, ay] = p.px(away);
    const [ox, oy] = p.px(O);
    return off(p.px([v[0] * k, v[1] * k]), n, (ax - ox) * n[0] + (ay - oy) * n[1] > 0 ? -d : d);
  };

  // 圓上的算式沒有寫影子，就在圖上量給你看。和箭頭差不多長的時候會疊在一起，所以畫在旁邊
  if (back && lit === 'p') {
    const { foot, cast } = castOf(s, lit);
    const gap = small ? 10 : 12;
    p.ink([aside(foot, 0, at, gap), aside(foot, 1, at, gap)], { pen: 'red', width: 7, seed: 41 });
    write(g, num(cast), ...aside(foot, 0.5, at, gap + size * 1.3), { pen: 'red', size, align: 'center' });
  }

  const numbers: Box[] = [];
  // 鹹對鹹、重對重：兩枝箭頭各自在那條軸上有多長
  for (const [part, i] of [['x', 0], ['y', 1]] as const) {
    if (lit !== part) continue;
    const on = (v: Pt): Pt => (i ? [0, v[1]] : [v[0], 0]);
    const nudge = 7 / p.ux;
    const shift = ([x, y]: Pt, d: number): Pt => (i ? [x + d, y] : [x, y + d]);
    for (const [v, pen, side] of [[s.tip, 'ink', 1], [at, 'red', -1]] as const) {
      p.line(v, on(v), { pen, dash: [5, 5], width: 1.8, seed: 71 + side });
      p.line(shift(O, side * nudge), shift(on(v), side * nudge), { pen, width: 7, seed: 74 + side });
      // 數字接在長條的尾巴後面，才不會寫到箭頭上
      const way = Math.sign(v[i]) || 1;
      const text = num(v[i]);
      const wide = boxOf({ text, x: 0, y: 0, size }).w;
      const [ex, ey] = p.px(on(v));
      const spot: Pt = i ? [ex + side * (4 + wide / 2), ey - way * size * 0.7] : [ex + way * (6 + wide / 2), ey - side * 11];
      // 剛好在箭頭的黃點底下：沿著軸再往外，讓到看得見
      if (intoDisc(boxOf({ text, x: spot[0], y: spot[1], size }), p.px(s.tip), BLOB + 2)) {
        const [tx, ty] = p.px(s.tip);
        if (i) spot[1] = ty - way * (BLOB + 3 + size / 2);
        else spot[0] = tx + way * (BLOB + 5 + wide / 2);
      }
      // 長條快碰到紙邊，尾巴後面寫不下：改寫在長條旁邊，也讓開軸上的「甜」「鹹」
      if (spot[0] - wide / 2 < 2 || spot[0] + wide / 2 > p.w - 2) [spot[0], spot[1]] = [ex - way * (6 + wide / 2), ey - side * (13 + size / 2)];
      write(g, text, ...spot, { pen, size, align: 'center' });
      numbers.push(boxOf({ text, x: spot[0], y: spot[1], size }));
    }
  }

  // 它離中間多遠
  if (lit === 'b') {
    if (s.focus === WATER) {
      p.dot(O, { part: 'b', pen: 'red', r: 5, seed: 76 });
      p.text('0', O, { pen: 'red', size, align: 'center', dy: size * 1.6 });
    } else {
      p.arrow(O, at, { part: 'b', pen: 'red', width: 3.4, head: small ? 13 : 17, seed: 76 });
      write(g, num(long(at)), ...aside(at, 0.5, s.tip, size), { pen: 'red', size, align: 'center' });
    }
  }
  return numbers;
}

/** 箭頭和那一盤夾幾度。站到圓上以後只剩方向可以比，所以一直畫著 */
function drawAngle(p: Plot, s: TasteState, flat: boolean): void {
  const { lit } = p;
  const small = isSmall(p);
  const { at } = FOODS[s.focus];
  const size = small ? 17 : 21;
  const round = s.pull >= 1;
  if (lit !== 'c' && (!round || lookBack(s, lit))) return;
  if (s.focus === WATER) {
    if (lit === 'c') chip(p, '沒有方向', p.px(O)[0], p.px(O)[1] - size * 1.6, size, true);
    return;
  }
  const deg = degrees(s.tip, at);
  if (deg < 2 && lit !== 'c') return;
  const R = small ? 32 : 50;
  const [x, y] = p.px(O);
  const from = Math.atan2(-s.tip[1], s.tip[0]);
  let turn = Math.atan2(-at[1], at[0]) - from;
  turn = ((turn + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  p.line(O, placed(at, s.pull), { pen: 'red', dash: [3, 6], width: 1.6, seed: 78 });
  if (lit === 'c') {
    p.g.save();
    p.g.globalCompositeOperation = 'multiply';
    p.g.fillStyle = YELLOW;
    p.g.beginPath();
    p.g.moveTo(x, y);
    p.g.arc(x, y, R * 1.35, from, from + turn, turn < 0);
    p.g.fill();
    p.g.restore();
  }
  if (!flat) p.angle(O, s.tip, at, { pen: 'red', r: R, width: 2.2, seed: 44, part: lit === 'c' ? undefined : 'c' });
  if (lit === 'c') p.hits.push({ part: 'c', points: [[x, y], [x + Math.cos(from + turn / 2) * R, y + Math.sin(from + turn / 2) * R]], area: false });
  // 角度太小寫不進去，就寫到那一盤的另一邊
  const room = (size * 0.95) / Math.sin(Math.min(Math.abs(turn) / 2, Math.PI / 2));
  const tight = room > R * 2;
  const t = tight ? from + turn + Math.sign(turn || 1) * 0.42 : from + turn / 2;
  const d = tight ? R + size : Math.max(R + size * 0.95, room);
  chip(p, `${Math.round(deg)}°`, x + Math.cos(t) * d, y + Math.sin(t) * d, size, lit === 'c' && tight);
}

/** 圖上的小註解，被點到的時候底下墊黃色 */
function chip(p: Plot, text: string, x: number, y: number, size: number, on: boolean): void {
  if (on) {
    const w = [...text].reduce((sum, c) => sum + (c.charCodeAt(0) > 0x2e80 ? size : size * 0.6), 0) + 8;
    p.g.fillStyle = YELLOW;
    p.g.fillRect(x - w / 2, y - size * 0.62, w, size * 1.24);
  }
  write(p.g, text, x, y, { size, pen: on ? 'ink' : 'red', align: 'center', halo: on ? false : undefined });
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
    const y = small ? p.h - 74 + line * 41 : p.h - 52;
    // 右邊有按鈕的那一行，寫不下就整行縮小一點
    const [high, low] = small ? [y - 10, y + 24] : [y - 18, y + 38];
    const end = Math.min(p.w - 6, ...s.buttons.filter((b) => b.y < low && b.y + b.h > high).map((b) => b.x - 8));
    const need = row.reduce((sum, w) => sum + width(w) + gap, -gap);
    const k = Math.min((end - x) / need, 1);
    for (const w of row) {
      const wide = width(w) * k;
      if (w.part) {
        const box: Pt[] = [[x, y], [x + wide, y]];
        p.hits.push({ part: w.part, points: box, area: false });
        if (p.lit === w.part) {
          g.fillStyle = YELLOW;
          g.fillRect(x - 3, y - base * 0.6, wide + 6, base * 1.2);
        }
      }
      write(g, w.text, x, y, { size: base * k * (w.size ?? 1), pen: w.pen ?? (w.part ? 'ink' : 'pencil') });
      if (w.cap) {
        const size = small ? 13 : 16;
        // 數字太短的時候，說明不要伸到紙外面
        const middle = Math.max(x + wide / 2, (small ? 6 : left + 6) + (w.cap.length * size) / 2);
        write(g, w.cap, middle, y + (small ? 18 : 30), { size, pen: 'pencil', align: 'center' });
      }
      x += wide + gap * k;
    }
  });
}
