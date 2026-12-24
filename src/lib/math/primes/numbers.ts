/** 路上用的數：小到可以全部先算好。幾十位的大數用 ../numbers/prime.ts */

/** 路的盡頭。最後一扇門 65537 就在前面一點 */
export const END = 65640;

/** 站在盡頭時，對摺和尺還會看到後面幾格 */
const LIMIT = END + 200;
const composite = new Uint8Array(LIMIT + 1).fill(1, 0, 2);
for (let i = 2; i * i <= LIMIT; i++) if (!composite[i]) for (let j = i * i; j <= LIMIT; j += i) composite[j] = 1;

const upTo = new Uint16Array(LIMIT + 1);
for (let i = 1; i <= LIMIT; i++) upTo[i] = upTo[i - 1]! + (composite[i] ? 0 : 1);

/** 只收 0 到 65840 的整數，超過就丟例外，免得默默回答錯的 */
export function isPrime(n: number): boolean {
  if (n > LIMIT) throw new RangeError(`${n} 超出路的範圍`);
  return n > 1 && !composite[n];
}

/** 1 到 n 有幾個質數（含 n） */
export const primesUpTo = (n: number): number => upTo[Math.min(Math.max(Math.floor(n), 0), LIMIT)]!;

/** 由小到大，重複的重複列：12 → [2, 2, 3]。1 沒有 */
export function factors(n: number): number[] {
  const out: number[] = [];
  for (let d = 2; d * d <= n; d++) while (n % d === 0) { out.push(d); n /= d; }
  if (n > 1) out.push(n);
  return out;
}

export const spell = (n: number): string => factors(n).join(' × ');

/** 往左最近的一盞（含自己）；2 以前沒有，回 1 */
export function lampBefore(n: number): number {
  while (n > 1 && !isPrime(n)) n--;
  return n;
}
