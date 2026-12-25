/** 跳法的算術，沒有 DOM。三種規矩：每步多兩格、兩倍加一、往回跳平方數的兩倍 */
import { isPrime as verdict } from '../../numbers/prime';
import { isPrime as onRoad } from '../numbers';

export type Forward = 'add' | 'double';

/** 兩倍加一會跳出路外，所以用不限範圍的那一支 */
const prime = (n: number) => verdict(BigInt(n)) !== 'no';

/** 從 start 起跳，跳了 k 次站在哪 */
export const landing = (rule: Forward, start: number, k: number): number =>
  rule === 'add' ? start + k * (k + 1) : (start + 1) * 2 ** k - 1;

/** spots 是一路踩亮的（含起點），dead 是第一個不亮的落點。起點自己不亮時 spots 是空的 */
export function chain(rule: Forward, start: number): { spots: number[]; dead: number } {
  const spots: number[] = [];
  let n = start;
  while (prime(n)) {
    spots.push(n);
    n = landing(rule, start, spots.length);
  }
  return { spots, dead: n };
}

/** 站在 n 上最多能往回跳幾種（落點要在 2 以上） */
export const reach = (n: number): number => Math.floor(Math.sqrt(Math.max(0, n - 2) / 2));

/** 第一個踩到燈的跳法：回 k，落點是 n − 2k²，0 是原地就有燈；全踩空回 null */
export function backHit(n: number): number | null {
  for (let k = 0; k <= reach(n); k++) if (onRoad(n - 2 * k * k)) return k;
  return null;
}

/** from 到 to（含）之間第一個全踩空的奇數 */
export function nextDead(from: number, to: number): number | null {
  for (let n = from | 1; n <= to; n += 2) if (backHit(n) === null) return n;
  return null;
}

/** 打進框裡的字。全形數字和千分位逗號也收 */
export function parseNumber(s: string): number | null {
  const t = s.normalize('NFKC').replace(/[,\s]/g, '');
  return /^\d{1,7}$/.test(t) ? Number(t) : null;
}
