/**
 * 換基底：紙上的字要寫在哪裡。洞、糖、手指、紅圈圈都是使用者戳出來的，位置每次不一樣，
 * 所以先列出已經被佔掉的地方，再從幾個位置裡挑最不擠的。只算位置，不畫。單位都是 px。
 */
import type { Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { toMine, type Basis } from './basis';
import type { Board } from './basisDraw';

export type Box = readonly [left: number, top: number, right: number, bottom: number];
export interface Spot {
  /** 字從哪裡開始寫：照 align 是左緣、中間或右緣；y 是整塊的中線 */
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  box: Box;
  /** 第幾個候選位置 */
  pick: number;
}

/** 壓到會看不懂的；壓到會混在一起的字；壓到只是比較亂的線 */
const [NEVER, WORDS, LINE] = [1000, 30, 1];
interface Block {
  box: Box;
  cost: number;
}

/** 手寫字體的字寬：漢字一格，數字 0.6，標點和空白 0.35 */
export const width = (text: string, size: number) => [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 1 : /\d/.test(c) ? 0.6 : 0.35), 0) * size;

export const holeSize = (p: Plot) => Math.min(Math.max(p.ux * 0.25, 15), 24);
export const candySize = (p: Plot) => holeSize(p) * 1.22;

const around = ([x, y]: Pt, w: number, h = w): Box => [x - w, y - h, x + w, y + h];
/** 兩塊重疊的面積 */
export const overlap = (a: Box, b: Box) => Math.max(Math.min(a[2], b[2]) - Math.max(a[0], b[0]), 0) * Math.max(Math.min(a[3], b[3]) - Math.max(a[1], b[1]), 0);

export const holeBox = (p: Plot, at: Pt): Box => around(p.px(at), holeSize(p) * 1.5);
export const ringBox = (p: Plot, at: Pt): Box => around(p.px(at), holeSize(p) * 1.6);
export const candyBox = (p: Plot, at: Pt): Box => around(p.px(at), candySize(p) * 1.8, candySize(p) * 1.3);

const SHEET = { at: [0.5, 1.95] as Pt, half: [4.15, 3.05] as Pt, lean: -0.055 };
const SHEET_SMALL = { at: [0.8, 2.15] as Pt, half: [3.1, 3.0] as Pt, lean: -0.05 };

export const sheetHome = (small: boolean) => (small ? SHEET_SMALL : SHEET).at;

/** 描圖紙的四個角（數學座標）。slide 是還差多少才蓋好 */
export function sheetCorners(d: Board): Pt[] {
  const { at, half, lean } = d.small ? SHEET_SMALL : SHEET;
  const away = 1 - d.sheet;
  const turn = lean - away * 0.22;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [ox, oy] = [at[0] + away * (d.small ? 9 : 13), at[1] + away * 2.6];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => [ox + i * half[0] * c - j * half[1] * s, oy + i * half[0] * s + j * half[1] * c]);
}

/** 一枝手指：食指往右下斜，拳頭在後面 */
export function fingerBoxes(p: Plot, at: Pt, small: boolean): Box[] {
  const [x, y] = p.px(at);
  const k = small ? 0.72 : 0.95;
  return ([[-9, -9, 22, 24], [2, 12, 36, 50], [12, 26, 88, 95]] as const).map(([a, b, c, d]) => [x + a * k, y + b * k, x + c * k, y + d * k]);
}

/** 紙條貼在左上角。紙小（平板直拿、視窗矮）的時候紙條也小一點，才不會蓋到糖 */
export function slipShape(p: Plot, d: Pick<Board, 'small' | 'left'>) {
  const k = d.small ? 1 : Math.min(Math.max(p.ux / 88, 0.66), 1);
  const [w, h] = d.small ? [168, 72] : [296, 118];
  const [x, y] = [d.left, d.small ? 12 : 26];
  return { x, y, w, h, k, box: [x - 4, y - 8, x + w * k + 8, y + h * k + 8] as Box };
}

/** b₁、b₂ 寫在箭頭尖端再往前一點 */
export function nameAt(p: Plot, tip: Pt, small: boolean): { at: Pt; size: number } {
  const [x, y] = p.px(tip);
  const [ox, oy] = p.px([0, 0]);
  const r = Math.hypot(x - ox, y - oy) || 1;
  const size = small ? 20 : 26;
  return { at: [x + ((x - ox) / r) * size, y + ((y - oy) / r) * size * 0.95], size };
}

/** 她走的兩段路，和寫在旁邊的「數到幾」 */
export function legs(b: Basis, says: Pt) {
  return [
    { n: says[0], step: b.b1, from: [0, 0] as Pt, part: 'x' },
    { n: says[1], step: b.b2, from: toMine(b, [says[0], 0]), part: 'y' },
  ];
}
export function countAt(step: Pt, s: number, small: boolean): Pt {
  const r = Math.hypot(...step) || 1;
  const side = small ? 13 : 18;
  return [(-step[1] * s * side) / r, (-step[0] * s * side) / r];
}

/** 使用者戳出來的東西：字絕對不能壓到 */
const marks = (p: Plot, d: Board): Block[] =>
  [...d.holes.map((h) => holeBox(p, h.at)), ...(d.ring ? [ringBox(p, d.ring.at)] : []), ...(d.candy ? [candyBox(p, d.candy.at)] : [])].map((box) => ({ box, cost: NEVER }));

/** 紙上已經被佔掉的地方 */
function taken(p: Plot, d: Board, hers: Pt | null): Block[] {
  const { small, basis } = d;
  const out: Block[] = marks(p, d);
  const add = (cost: number, ...boxes: Box[]) => boxes.forEach((box) => out.push({ box, cost }));
  const line = (a: Pt, b: Pt) => {
    const [[x0, y0], [x1, y1]] = [p.px(a), p.px(b)];
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12);
    for (let i = 0; i <= n; i++) add(LINE, around([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n], 5));
  };

  add(NEVER, ...d.taken);
  if (d.slip) add(NEVER, slipShape(p, d).box);
  if (d.sheet > 0.5) add(WORDS, sheetTitle(p, d));
  const numbers = small ? 8 : 10;
  for (let i = Math.ceil(p.box.x[0]); i <= p.box.x[1]; i++) if (i) add(LINE, around([p.px([i, 0])[0], p.oy + (small ? 13 : 16)], numbers));
  for (let i = Math.ceil(p.box.y[0]); i <= p.box.y[1]; i++) if (i) add(LINE, around([p.ox - numbers * 1.7, p.px([0, i])[1]], numbers));

  if (d.arrows > 0.3) {
    for (const tip of [basis.b1, basis.b2]) {
      const name = nameAt(p, tip, small);
      add(WORDS, around(name.at, name.size * 0.9), around(p.px(tip), 15));
      line([0, 0], tip);
    }
    const says = d.walk?.says ?? (d.tags > 0.02 && !d.hush ? hers : null);
    if (says)
      for (const { n, step, from } of legs(basis, says)) {
        const s = Math.sign(n);
        line(from, [from[0] + step[0] * n, from[1] + step[1] * n]);
        if (!d.walk) continue;
        const [dx, dy] = countAt(step, s, small);
        for (let k = 1; k <= Math.abs(n); k++) {
          const [x, y] = p.px([from[0] + step[0] * s * (k - 0.5), from[1] + step[1] * s * (k - 0.5)]);
          add(WORDS, around([x + dx, y + dy], small ? 10 : 13));
        }
      }
    if (d.tags > 0.02 && d.candy) line([d.candy.at[0], 0], d.candy.at);
  }
  return out;
}

/** 「隔壁的格子」寫在描圖紙的右上角，大約佔這麼大 */
function sheetTitle(p: Plot, d: Board): Box {
  const [x, y] = p.px(sheetCorners(d)[2]);
  return d.small ? [x - 98, y + 6, x, y + 38] : [x - 132, y + 16, x, y + 60];
}

/** 從頭到尾挑一個最不擠的；一樣擠就用排在前面的。x 是整塊的左緣，align 是 right 就是右緣 */
function pick(p: Plot, blocks: readonly Block[], wide: number, high: number, wants: readonly { x: number; y: number; align?: Spot['align']; cost: number }[]): Spot {
  const [left, right] = [10, p.w - p.covered - 10];
  let best: Spot | null = null;
  let least = Infinity;
  for (const [i, { x, y, align = 'left', cost }] of wants.entries()) {
    // 超出紙邊就推回來，推到壓住東西自然會落選
    const x0 = Math.max(Math.min(align === 'right' ? x - wide : x, right - wide), left);
    const mid = Math.max(Math.min(y, p.h - high / 2 - 6), high / 2 + 6);
    const box: Box = [x0, mid - high / 2, x0 + wide, mid + high / 2];
    let sum = cost;
    for (const b of blocks) {
      const area = overlap(box, b.box);
      if (area > 0) sum += b.cost * (b.cost === NEVER ? 1 + area / 400 : 1);
    }
    if (sum < least) [best, least] = [{ x: { left: x0, center: x0 + wide / 2, right: x0 + wide }[align], y: mid, align, box, pick: i }, sum];
  }
  return best!;
}

/** 上一個位置只要不比別人差這麼多，就留在原地 */
const STAY = 6;

/** 糖旁邊「你說、她說」那一塊。said 是老師那句話已經寫在哪；stay 是上一格畫面挑了第幾個 */
export function tagSpot(p: Plot, d: Board, hers: Pt | null, said?: Box, stay = -1): Spot & { size: number } {
  const size = d.small ? 21 : 30;
  // 數字一直在變，寬度照最寬的算，不然小數一長一短，整塊字會左右跳
  const [wide, high] = [width('她說 (8.8, 8.8)', size), size * (d.hush ? 1.15 : 2.35)];
  const [x, y] = p.px(d.candy!.at);
  const side = d.small ? 40 : 54;
  const up = candySize(p) * 1.3 + high / 2 + (d.small ? 2 : 5);
  const blocks = taken(p, d, hers);
  if (said) blocks.push({ box: said, cost: NEVER });
  const wants = [{ x: x + side, y, cost: 0 }, { x: x - side, y, align: 'right' as const, cost: 1 }, ...rows(x, y, wide, up, high)];
  return { ...pick(p, blocks, wide, high, wants.map((w, i) => (i === stay ? { ...w, cost: w.cost - STAY } : w))), size };
}

/** 左右都不行的時候：上面一排、下面一排，還是不行就再遠一點。越靠正中間越好 */
const rows = (x: number, y: number, wide: number, up: number, high: number) =>
  [up, up + high * 0.5, up + high].flatMap((far, i) =>
    [0, 0.25, -0.25, 0.5, -0.5].flatMap((slide) => {
      const cost = 3 + i * 4 + Math.abs(slide) * 2;
      const from = x - wide / 2 + slide * wide;
      const align = 'center' as const;
      return [{ x: from, y: y - far, align, cost }, { x: from, y: y + far, align, cost: cost + 1 }];
    }),
  );

/** 老師的一句話。有在講哪裡就寫在旁邊，旁邊真的沒地方才寫到紙條下面。under 是紙條的下緣 */
export function saySpot(p: Plot, d: Board, size: number, under: number): Spot {
  const wide = width(d.say, size);
  const high = size * 1.15;
  const first = under + (d.small ? 16 : 24);
  const below = [0, 1, 2].map((i) => ({ x: d.left + 4, y: first + i * size * 1.3, cost: 60 + i }));
  if (!d.sayBy) return pick(p, marks(p, d), wide, high, below);
  const blocks = taken(p, d, null);
  // 手指會走來走去，字不能跟著跳：只避開它開口當下待著的地方，和正在講的這個地方
  if (d.sayHand) for (const at of [d.sayBy, d.sayHand]) blocks.push(...fingerBoxes(p, at, d.small).map((box) => ({ box, cost: NEVER })));
  const [x, y] = p.px(d.sayBy);
  const gap = holeSize(p) * 2.5;
  const up = holeSize(p) * 1.6 + high / 2 + 3;
  return pick(p, blocks, wide, high, [
    { x: x + gap, y, cost: 0 },
    { x: x - gap, y, align: 'right', cost: 1 },
    ...rows(x, y, wide, up, high),
    ...below,
  ]);
}

/** 座標的寫法，紙上寫的和報讀唸的一樣 */
export const pair = ([x, y]: Pt, digits = 1) => `(${num(x, digits)}, ${num(y, digits)})`;
