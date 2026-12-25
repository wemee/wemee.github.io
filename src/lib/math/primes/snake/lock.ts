/** 密碼鎖的規則：一次換一個數字，換完還要是質數 */
import { isPrime, sieve } from '../../numbers/prime';

/** 四位數的質數，1061 個 */
export const FOUR: readonly number[] = [...sieve(9999)].filter((p) => p > 999);
const four = new Set(FOUR);

export const START = 1033;
export const GOAL = 8179;
/** 換哪一位都不再是質數的數裡，最小的一個 */
export const DEAD = 294001;

export const ok = (n: number): boolean => (n < 10000 ? four.has(n) : isPrime(BigInt(n)) !== 'no');

export const digits = (n: number): number[] => [...String(n)].map(Number);
export const swap = (of: readonly number[], i: number, d: number): number => Number(of.map((x, k) => (k === i ? d : x)).join(''));

/** 轉一格到得了的 */
function near(n: number): number[] {
  const out: number[] = [];
  for (let unit = 1; unit < 10000; unit *= 10) {
    const rest = n - (Math.floor(n / unit) % 10) * unit;
    for (let d = 0; d < 10; d++) { const m = rest + d * unit; if (m !== n && four.has(m)) out.push(m); }
  }
  return out;
}

/** 每個四位質數離 goal 最少幾步 */
export function steps(goal: number): Map<number, number> {
  const far = new Map([[goal, 0]]);
  // Map 一邊走一邊加，新加的會排在後面走到，剛好就是廣度優先
  for (const [n, k] of far) for (const m of near(n)) if (!far.has(m)) far.set(m, k + 1);
  return far;
}

/** 換一題：太近沒意思，太遠會煩 */
export function puzzle(random = Math.random): { start: number; goal: number } {
  const goal = FOUR[Math.floor(random() * FOUR.length)]!;
  const list = [...steps(goal)].filter(([, k]) => k >= 4 && k <= 6);
  return { start: list[Math.floor(random() * list.length)]![0], goal };
}
