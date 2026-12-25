/** 費馬那串數，和第六個怎麼被敲開。全部小於 2^53，用一般數字就算得準 */
import { isPrime as big } from '@/lib/math/numbers/prime';
import { END, isPrime } from '../numbers';

/** 前一個減 1、平方、再加 1。直接平方是錯的：3² = 9，不是 5 */
export const next = (n: number): number => (n - 1) ** 2 + 1;

/** 3、5、17、257、65537、4294967297 */
export const LINE: readonly number[] = Array.from({ length: 5 }).reduce<number[]>((a) => [...a, next(a.at(-1)!)], [3]);
/** 騙人的那一盞在第幾格 */
export const LAST = 5;
export const FAKE = LINE[LAST]!;

/** 歐拉：第六個的因數一定是 64 的倍數加 1。由小到大排，第十把就是 641 */
export const HAMMERS: readonly number[] = Array.from({ length: 10 }, (_, i) => 64 * (i + 1) + 1);
/** Lucas 後來改良成 128 的倍數加 1，第五把就到 */
export const LUCAS: readonly number[] = Array.from({ length: 5 }, (_, i) => 128 * (i + 1) + 1);
export const PIECES: readonly [number, number] = [641, FAKE / 641];

/** 赤道一圈幾公尺。一步算一公尺 */
export const EARTH = 40_075_017;
export const laps = (steps: number): number => steps / EARTH;

/** 告示牌（unsolved.ts 的 fermat）說的那排燈，用費馬數的編號：F0 是 3，F5 就是第六個 */
export const DARK = { from: 5, to: 32, nobody: [20, 24], unknown: 33 } as const;

/** 路上這一格是不是質數。只問眼前看得到的幾格，算過的記著 */
const seen = new Map<number, boolean>();
export function lampAt(n: number): boolean {
  if (n <= END) return n > 0 && isPrime(n);
  if (!seen.has(n)) seen.set(n, big(BigInt(n)) !== 'no');
  return seen.get(n)!;
}

/** 4,294,967,297。五位以內不加逗號，路上的數字都是這樣寫 */
export const say = (n: number): string => (n > 99999 ? n.toLocaleString('en-US') : String(n));

/** 「1732 年」不要斷成兩行：數字後面的空白換成不能換行的 */
export const glue = (s: string): string => s.replace(/(\d) (?=[\u4e00-\u9fff])/g, '$1\u00a0');
