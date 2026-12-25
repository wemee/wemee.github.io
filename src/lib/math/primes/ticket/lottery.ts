/**
 * 領號碼牌的數學：號碼 p 對應 2^p − 1。機器裡有哪些牌、中了是第幾個、棋盤要挑哪幾列哪幾格來畫。
 * 檢驗本身在 ../../numbers/checks.ts，這裡不重寫。
 */
import { mersenneFactor } from '../../numbers/checks';
import { factors, isPrime } from '../numbers';

/** 目前已知的 52 個。最後一個的排名是暫定的（見 unsolved.ts 的 mersenne） */
export const KNOWN = [
  2, 3, 5, 7, 13, 17, 19, 31, 61, 89, 107, 127, 521, 607, 1279, 2203, 2281, 3217, 4253, 4423, 9689, 9941, 11213, 19937, 21701, 23209,
  44497, 86243, 110503, 132049, 216091, 756839, 859433, 1257787, 1398269, 2976221, 3021377, 6972593, 13466917, 20996011, 24036583,
  25964951, 30402457, 32582657, 37156667, 42643801, 43112609, 57885161, 74207281, 77232917, 82589933, 136279841,
] as const;

/** 1876 年 Lucas 驗的那一張，也是示範的那一張 */
export const FIRST = 127;
/** 機器裡放到幾號。再大就更難中，手機也跑得久 */
export const TOP = 1300;
/** 自己填最大能填多少：再大瀏覽器要跑很久 */
export const MOST = 50000;

/** 機器裡的牌：不是質數的號碼一定不會中，所以不放；127 示範的時候抽走了 */
export const DECK: readonly number[] = Array.from({ length: TOP }, (_, i) => i + 1).filter((p) => p > 2 && p !== FIRST && isPrime(p));
export const WINS = DECK.filter((p) => (KNOWN as readonly number[]).includes(p)).length;

/** 2^p − 1 有幾位數 */
export const digits = (p: number): number => Math.floor(p * Math.log10(2)) + 1;

/** 先試到多大的因數。小的號碼試到平方根就夠，再上去都是重複的 */
const reach = (p: number): number => Math.min(p < 60 ? 2 ** (p / 2) : Infinity, Math.max(1e5, 100 * p));
export const quick = (p: number): number | null => mersenneFactor(p, reach(p));

/** 整個數寫得出來、也拆得完的，就把拆法寫出來：11 → 2047 ＝ 23 × 89 */
export function split(p: number, by: number): string {
  const n = 2 ** p - 1;
  if (n > 1e9) return '';
  const rest = factors(n / by);
  return `${n} ＝ ${[by, ...rest].join(' × ')}`;
}

/** 一個數寫成 p 格，由大到小，一格一個 bit，八格裝一個 byte。右邊補 0 */
export function pack(s: bigint, p: number): Uint8Array {
  const size = Math.ceil(p / 8);
  const hex = (s << BigInt(size * 8 - p)).toString(16).padStart(size * 2, '0');
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export const bit = (row: Uint8Array, i: number): boolean => ((row[i >> 3]! >> (7 - (i & 7))) & 1) === 1;
export function lit(row: Uint8Array): number {
  let n = 0;
  for (let b of row) for (; b; b &= b - 1) n++;
  return n;
}

/** 整個檢驗有 p − 1 列（第一列是 4，之後走 p − 2 步）。畫不下就平均挑幾列，第一列和最後一列一定在 */
export const rowsOf = (p: number, most: number): number => Math.min(p - 1, most);
export const stepAt = (row: number, rows: number, p: number): number => (rows < 2 ? 0 : Math.round((row * (p - 2)) / (rows - 1)));
/** 橫的也一樣：第 c 欄拿第幾格來畫 */
export const cellAt = (c: number, cols: number, p: number): number => Math.floor((c * p) / cols);

/** 把 p 格完整排進 w × h：一行排得下就一行，排不下折成好幾行 */
export function wrap(p: number, w: number, h: number): { cols: number; lines: number; cw: number; ch: number } {
  if (w / p >= 2.6) { const cw = Math.min(w / p, h); return { cols: p, lines: 1, cw, ch: h }; }
  let lines = Math.max(1, Math.floor(Math.sqrt((p * h) / w)));
  while (Math.floor(w / (h / lines)) * lines < p) lines++;
  const c = h / lines;
  return { cols: Math.floor(w / c), lines, cw: c, ch: c };
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 2¹²⁷ − 1 */
export const name = (p: number): string => `2${[...String(p)].map((d) => SUP[Number(d)]).join('')} − 1`;
export const comma = (n: number): string => n.toLocaleString('en-US');

/** 自己填的號碼不收的話，回一句為什麼 */
export function refuse(p: number): string | null {
  if (!Number.isInteger(p) || p < 3 || p > MOST) return `填一個 3 到 ${comma(MOST)} 的號碼，例如 4423。`;
  if (isPrime(p)) return null;
  // p 有因數 a 的話，2^a − 1 一定分得掉 2^p − 1
  const a = factors(p)[0]!;
  return `${p} 不是質數，機器不收：${name(p)} 一定可以被 ${a < 20 ? comma(2 ** a - 1) : name(a)} 分掉。`;
}

/** 從 4 開始每走一步位數加倍，走到第幾步才填滿 p 格。之後每一步都一樣久 */
export const fullFrom = (p: number): number => Math.ceil(Math.log2(p));
/** 跑完整個檢驗要多久：一步 ms 毫秒，一共 p − 2 步 */
export const years = (p: number, ms: number): number => ((p - 2) * ms) / 1000 / 86400 / 365.25;
