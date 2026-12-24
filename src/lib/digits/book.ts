/** 錯題本：每個數字留下它錯得最肯定的一次。存在 localStorage `wemee:digits` */
import type { Stroke } from './ink';

export interface Catch {
  /** 它說成幾 */
  said: number;
  /** 當時多有把握，0–1 */
  sure: number;
  /** 你寫的，黑板座標取整數。從照片來的沒有筆畫，只有 seen */
  ink: Stroke[];
  /** 它看到的 28×28，一格一個字元（0 最黑、z 最白） */
  seen: string;
}
export type Book = Partial<Record<number, Catch>>;

/** 出題順序：先出最好騙、騙完人還是一眼看得懂的（順序來自 hint 的模擬） */
export const ORDER = [4, 0, 7, 6, 9, 2, 5, 1, 8, 3];

export const count = (book: Book) => ORDER.filter((n) => book[n]).length;

/** 從現在這題往後找還沒騙到的，都騙到了就照順序再來一輪 */
export function nextTarget(book: Book, now: number): number {
  const from = ORDER.indexOf(now);
  const later = ORDER.map((_, i) => ORDER[(from + 1 + i) % ORDER.length]);
  return later.find((n) => !book[n]) ?? later[0];
}

/** 沒有舊的、或這次錯得更肯定，才換掉 */
export function keep(book: Book, target: number, entry: Catch): { book: Book; before: Catch | undefined; kept: boolean } {
  const before = book[target];
  const kept = !before || entry.sure > before.sure;
  return { book: kept ? { ...book, [target]: entry } : book, before, kept };
}

/** 收錯了，把那一格清掉 */
export function drop(book: Book, n: number): Book {
  const { [n]: _, ...rest } = book;
  return rest;
}

/** 錯得最肯定的那一格 */
export const worst = (book: Book) => ORDER.filter((n) => book[n]).sort((a, b) => book[b]!.sure - book[a]!.sure)[0];

export const pack = (pixels: ArrayLike<number>) => Array.from(pixels, (v) => Math.round(v * 35).toString(36)).join('');
export const unpack = (seen: string) => Float32Array.from(seen, (c) => parseInt(c, 36) / 35);

/** 存檔可能被別的東西寫壞，不像樣的那一格就丟掉 */
export function readBook(saved: unknown): Book {
  const book: Book = {};
  if (!saved || typeof saved !== 'object') return book;
  for (const n of ORDER) {
    const c = (saved as Record<string, Partial<Catch>>)[n];
    const digit = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9;
    if (!c || !digit(c.said) || c.said === n || typeof c.sure !== 'number' || !(c.sure > 0 && c.sure <= 1)) continue;
    if (!Array.isArray(c.ink) || !c.ink.every((s) => Array.isArray(s) && s.length >= 2 && s.every(Number.isFinite))) continue;
    if (typeof c.seen !== 'string' || !/^[0-9a-z]{784}$/.test(c.seen)) continue;
    book[n] = { said: c.said!, sure: c.sure, ink: c.ink, seen: c.seen };
  }
  return book;
}
