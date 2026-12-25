/** 完美交錯洗牌，和「1 ÷ p」的餘數。沒有 DOM */

/** out：頂牌留在上面；in：頂牌換到第二張 */
export type Mode = 'out' | 'in';

export const fresh = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** 從中間對切，兩疊一張一張交錯。張數要是偶數，index 0 是頂牌 */
export function faro<T>(deck: readonly T[], mode: Mode): T[] {
  const half = deck.length / 2;
  const top = deck.slice(0, half), bottom = deck.slice(half);
  const [first, second] = mode === 'out' ? [top, bottom] : [bottom, top];
  return first.flatMap((card, i) => [card, second[i]!]);
}

export const isFresh = (deck: readonly number[]): boolean => deck.every((card, i) => card === i);

/** 在除以 m 的世界裡，1 一直乘 a，幾步回到 1。a、m 要互質 */
export function order(a: number, m: number): number {
  if (m <= 1) return 1;
  let k = 1;
  for (let r = a % m; r !== 1; r = (r * a) % m) k++;
  return k;
}

/** n 張牌洗幾次回到原樣 */
export const period = (n: number, mode: Mode): number => order(2, mode === 'in' ? n + 1 : n - 1);

/** 連洗時第 k 次花幾秒（共 total 次）：起步慢、中間快轉、快回來又慢下來 */
export function seconds(k: number, total: number): number {
  const head = [0.6, 0.45, 0.3, 0.2][k - 1] ?? 0.085;
  const tail = [0.8, 0.55, 0.4, 0.3][total - k] ?? 0.085;
  return Math.max(head, tail);
}

/** 52 張內洗到第 26 次整副倒過來，停一下給人看 */
export const PAUSE = 0.5;

/** k / p 的直式除法：每一步的餘數和吐出來的數字，繞回開頭就停。p 是 2、5 以外的質數 */
export function divide(k: number, p: number): { rest: number[]; digits: number[] } {
  const rest: number[] = [], digits: number[] = [];
  let r = k % p;
  do {
    rest.push(r);
    digits.push(Math.floor((r * 10) / p));
    r = (r * 10) % p;
  } while (r !== rest[0]);
  return { rest, digits };
}
