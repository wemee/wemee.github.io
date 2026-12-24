/**
 * 紙上的字要寫在哪裡：東西是使用者拖出來、戳出來的，位置每次不一樣，所以先列出已經被佔掉的地方，
 * 再從幾個位置裡挑最不擠的。只算位置，不畫。單位都是 px。
 */
import type { Pt } from '../../paper/pen';

export type Box = readonly [left: number, top: number, right: number, bottom: number];
export type Align = 'left' | 'right' | 'center';
export interface Spot {
  /** 字從哪裡開始寫：照 align 是左緣、中間或右緣；y 是整塊的中線 */
  x: number;
  y: number;
  align: Align;
  box: Box;
  /** 第幾個候選位置 */
  pick: number;
  /** 有沒有躲開所有「壓到會看不懂」的東西 */
  clear: boolean;
}
export interface Want {
  /** 整塊的左緣；align 是 right 就是右緣，center 就是正中間 */
  x: number;
  y: number;
  align?: Align;
  cost: number;
}

/** 壓到會看不懂的；短短的名字和數字，壓到就沒了；壓到還認得出來的字；壓到只是比較亂的線 */
export const [NEVER, NAME, WORDS, LINE] = [1000, 300, 30, 1];
export interface Block {
  box: Box;
  cost: number;
}

/** 上一個位置只要不比別人差這麼多，就留在原地 */
const STAY = 6;

/** 手寫字體的字寬：漢字一格，數字 0.6，標點和空白 0.35 */
export const width = (text: string, size: number) => [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 1 : /\d/.test(c) ? 0.6 : 0.35), 0) * size;

export const around = ([x, y]: Pt, w: number, h = w): Box => [x - w, y - h, x + w, y + h];
/** 兩塊重疊的面積 */
export const overlap = (a: Box, b: Box) => Math.max(Math.min(a[2], b[2]) - Math.max(a[0], b[0]), 0) * Math.max(Math.min(a[3], b[3]) - Math.max(a[1], b[1]), 0);

/** 一條線佔掉的地方，切成一小格一小格 */
export function strip([x0, y0]: Pt, [x1, y1]: Pt, cost = LINE): Block[] {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12);
  return Array.from({ length: n + 1 }, (_, i) => ({ box: around([x0 + ((x1 - x0) * i) / (n || 1), y0 + ((y1 - y0) * i) / (n || 1)], 5), cost }));
}

/** 從頭到尾挑一個最不擠的；一樣擠就用排在前面的。stay 是上一格畫面挑了第幾個 */
export function pick(blocks: readonly Block[], [left, top, right, bottom]: Box, wide: number, high: number, wants: readonly Want[], stay = -1): Spot {
  let best: Spot | null = null;
  let least = Infinity;
  for (const [i, { x, y, align = 'left', cost }] of wants.entries()) {
    const from = x - { left: 0, center: wide / 2, right: wide }[align];
    // 超出紙邊就推回來，推到壓住東西自然會落選
    const x0 = Math.max(Math.min(from, right - wide), left);
    const mid = Math.max(Math.min(y, bottom - high / 2), top + high / 2);
    const box: Box = [x0, mid - high / 2, x0 + wide, mid + high / 2];
    let sum = cost - (i === stay ? STAY : 0);
    for (const b of blocks) {
      if (sum >= least) break;
      const area = overlap(box, b.box);
      if (area > 0) sum += b.cost * (b.cost === NEVER ? 1 + area / 400 : 1);
    }
    if (sum < least) [best, least] = [{ x: { left: x0, center: x0 + wide / 2, right: x0 + wide }[align], y: mid, align, box, pick: i, clear: sum < NEVER }, sum];
  }
  return best!;
}
