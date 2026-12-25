/**
 * 看得到過程的質數檢驗：每一步都交出來給畫面演。
 * 只要答案的話用 prime.ts 的 isPrime；這裡慢一點，換來一步一步。
 */
import { powMod } from './prime';

export interface Trail {
  /** n − 1 = d × 2^s。第一格是 a^d，之後每一格是前一格的平方，最後一格就是 a^(n−1)。全部除以 n 取餘數 */
  steps: bigint[];
  /** 舊考法（費馬檢驗）：最後一格是 1 就放行 */
  fermat: boolean;
  /** 新考法（Miller–Rabin）：還要看它怎麼走到 1。平方變成 1 的前一格，質數只可能是 1 或 n − 1 */
  strong: boolean;
  /** 露餡的那一格：不是 1 也不是 n − 1，平方卻是 1。拿它減 1 去和 n 找公因數，一定拆得開 */
  leak?: bigint;
}

/** 拿 a 去考奇數 n。沒通過就一定不是質數，通過只代表這一題沒抓到 */
export function question(a: bigint, n: bigint): Trail {
  let d = n - 1n;
  while (!(d & 1n)) d >>= 1n;
  const steps = [powMod(a, d, n)];
  for (let e = d; e < n - 1n; e *= 2n) steps.push(steps.at(-1)! ** 2n % n);
  const home = steps.indexOf(1n);
  const strong = home === 0 || steps.slice(0, -1).includes(n - 1n);
  return { steps, fermat: steps.at(-1) === 1n, strong, leak: home > 0 && !strong ? steps[home - 1] : undefined };
}

/** x 除以 2^p − 1 的餘數。不用除法：超出 p 位的那一截搬下來加回去就好 */
function fold(x: bigint, p: bigint, m: bigint): bigint {
  while (x > m) x = (x & m) + (x >> p);
  return x === m ? 0n : x;
}

/**
 * Lucas–Lehmer：2^p − 1 是不是質數，一定對，但只適用這一種數（p 要是質數）。
 * 從 4 開始，每次平方再減 2，走 p − 2 步。每一步交出現在的數，最後一個是 0 就是質數。
 */
export function* lucasLehmer(p: number): Generator<bigint, boolean> {
  if (p === 2) return true;
  const size = BigInt(p), m = (1n << size) - 1n;
  let s = fold(4n, size, m);
  yield s;
  for (let i = 2; i < p; i++) {
    s = fold(s * s, size, m) - 2n;
    if (s < 0n) s += m;
    yield s;
  }
  return s === 0n;
}

/** 2^p − 1 的小因數。只可能長成 2kp + 1，而且除以 8 餘 1 或 7，所以試得很快；limit 以內沒有就回 null */
export function mersenneFactor(p: number, limit: number): number | null {
  const e = BigInt(p);
  for (let q = 2 * p + 1; q <= limit; q += 2 * p) {
    if (q % 8 !== 1 && q % 8 !== 7) continue;
    if (powMod(2n, e, BigInt(q)) === 1n && BigInt(q) !== (1n << e) - 1n) return q;
  }
  return null;
}
