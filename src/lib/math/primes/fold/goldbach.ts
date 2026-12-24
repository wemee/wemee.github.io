/** 把一個數拆成兩個質數相加。路對摺在 n/2，上面是 p，下面正對著 n − p */
import { END, isPrime } from '../numbers';

/** 最小的偶數。2 只能是 1 + 1，1 不算質數 */
export const FIRST = 4;
/** 從 4 拉到路的盡頭，一共幾個偶數 */
export const EVENS = (END - FIRST) / 2 + 1;

const primes: number[] = [];
for (let n = 2; n <= END; n++) if (isPrime(n)) primes.push(n);

/** 每一組裡小的那個，由小到大。只看摺痕這一邊，3 + 97 和 97 + 3 才不會算兩次 */
export function pairs(n: number): number[] {
  const out: number[] = [];
  for (const p of primes) {
    if (p * 2 > n) break;
    if (isPrime(n - p)) out.push(p);
  }
  return out;
}

let table: Uint16Array | undefined;
let peak: Uint16Array | undefined;
/** 一次把整條路的偶數都數完（一千萬次加法，幾十毫秒），之後拉多快都只是查表 */
function count(): Uint16Array {
  if (table) return table;
  table = new Uint16Array(END / 2 + 1);
  table[2] = 1; // 4 = 2 + 2，2 只有這一次派得上用場
  for (let i = 1; i < primes.length; i++) {
    const p = primes[i]!;
    for (let j = i; j < primes.length; j++) {
      const half = (p + primes[j]!) / 2;
      if (half > END / 2) break;
      table[half]!++;
    }
  }
  peak = table.slice();
  for (let i = 1; i < peak.length; i++) peak[i] = Math.max(peak[i]!, peak[i - 1]!);
  return table;
}

/** n 有幾組。奇數一定要用到 2，因為兩個奇數相加是偶數 */
export function ways(n: number): number {
  if (n % 2) return n > 4 && isPrime(n - 2) ? 1 : 0;
  return count()[n / 2] ?? 0;
}

/** 到 n 為止，組數最多的有幾組。天空要留多高就看它 */
export function most(n: number): number {
  count();
  return peak![Math.max(0, Math.min(END / 2, Math.floor(n / 2)))]!;
}

/** from 到 to 之間，組數最少的偶數 */
export function fewest(from: number, to: number): { n: number; ways: number } {
  let best = { n: 0, ways: Infinity };
  for (let n = Math.max(FIRST, Math.ceil(from / 2) * 2); n <= to; n += 2) if (ways(n) < best.ways) best = { n, ways: ways(n) };
  return best;
}
