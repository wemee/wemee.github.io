/**
 * 質數檢查與質因數分解。
 *   質數：Miller–Rabin。3.3 × 10²⁴ 以下固定 13 個底，結果是確定的；更大的用隨機底，只能說「幾乎一定」。
 *   分解：先試除小質數，再用 Pollard rho（20 位以內）與橢圓曲線法（更大的）。
 * 大數會跑很久，所以放在 worker 裡（factor.worker.ts），主執行緒只用 factorSmall。
 */
export interface Factor {
  prime: bigint;
  power: number;
}

/** sure：確定是質數　likely：通過 40 輪隨機檢查　no：確定不是 */
export type Verdict = 'sure' | 'likely' | 'no';

const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
/** 用前 13 個質數當底，比這個小的數一定不會看走眼（Sorenson & Webster, 2015） */
export const SURE_BELOW = 3317044064679887385961981n;
/** 合數通過一輪隨機檢查的機會最多 1/4，40 輪之後小於 10⁻²⁴ */
const ROUNDS = 40;

export function powMod(base: bigint, exp: bigint, m: bigint): bigint {
  let out = 1n;
  base %= m;
  // 用二進位字串走，比一直 >> 快：大數的右移每次都要複製整個數字
  for (const bit of exp.toString(2)) {
    out = (out * out) % m;
    if (bit === '1') out = (out * base) % m;
  }
  return out;
}

/** 0 ≤ 亂數 < n */
function random(n: bigint): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(Math.min(Math.ceil(n.toString(16).length / 2) + 8, 65536)));
  let hex = '0x';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return BigInt(hex) % n;
}

export function isPrime(n: bigint): Verdict {
  if (n < 2n) return 'no';
  for (const p of BASES) if (n % p === 0n) return n === p ? 'sure' : 'no';
  if (n < 1849n) return 'sure'; // 43²
  let d = n - 1n;
  let s = 0;
  while (!(d & 1n)) {
    d >>= 1n;
    s++;
  }
  /** a 拆穿 n 了：它不是質數 */
  const caught = (a: bigint): boolean => {
    let x = powMod(a, d, n);
    if (x === 1n || x === n - 1n) return false;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1n) return false;
    }
    return true;
  };
  if (n < SURE_BELOW) return BASES.some(caught) ? 'no' : 'sure';
  if (caught(2n)) return 'no';
  for (let i = 0; i < ROUNDS; i++) if (caught(2n + random(n - 3n))) return 'no';
  return 'likely';
}

/** 比 n 大（step = 1n）或小（step = -1n）的下一個質數；沒有就是 null。只給不大的數用 */
export function nextPrime(n: bigint, step: 1n | -1n = 1n): bigint | null {
  for (let k = n + step; k >= 2n; k += step) if (isPrime(k) !== 'no') return k;
  return step > 0n ? 2n : null;
}

export function gather(primes: readonly bigint[]): Factor[] {
  const out: Factor[] = [];
  for (const prime of [...primes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const last = out[out.length - 1];
    if (last?.prime === prime) last.power++;
    else out.push({ prime, power: 1 });
  }
  return out;
}

/** 不會讓畫面卡住的分解：10¹⁴ 以內，或拆掉小質數之後剩一個 10¹⁴ 以內的；太大就回 null */
export function factorSmall(n: bigint): Factor[] | null {
  const primes: bigint[] = [];
  const rest = trial(n, 1000, primes);
  if (rest > 10n ** 14n) return null;
  for (const todo = [rest]; todo.length; ) {
    const m = todo.pop()!;
    if (m === 1n) continue;
    if (isPrime(m) !== 'no') primes.push(m);
    else {
      const d = squareRoot(m) ?? rho(m);
      todo.push(d, m / d);
    }
  }
  return gather(primes);
}

/** 完全平方就回平方根。rho 和橢圓曲線遇到 p² 會很不順 */
export function squareRoot(n: bigint): bigint | null {
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x * x === n ? x : null;
    x = y;
  }
}

/* ------------------------------------------------ 大的 */

export interface Watch {
  /** 找到一個質因數（重複的會叫好幾次） */
  found?(prime: bigint, sure: boolean): void;
  /** 還沒拆開的那一塊，和已經試了幾條曲線 */
  working?(rest: bigint, curves: number): void;
}

/** 完整分解。n > 0；1 沒有質因數，回傳空的 */
export function factor(n: bigint, watch: Watch = {}): Factor[] {
  const primes: bigint[] = [];
  const small: bigint[] = [];
  const rest = trial(n, 20000, small);
  small.forEach((p) => (primes.push(p), watch.found?.(p, true)));
  for (const todo = [rest]; todo.length; ) {
    // 先拆小的，答案才會早一點一塊一塊出來
    todo.sort((a, b) => (a < b ? 1 : -1));
    const m = todo.pop()!;
    if (m === 1n) continue;
    const verdict = isPrime(m);
    if (verdict !== 'no') {
      primes.push(m);
      watch.found?.(m, verdict === 'sure');
      continue;
    }
    watch.working?.(m, 0);
    const d = squareRoot(m) ?? (m < 10n ** 18n ? rho(m) : curves(m, watch));
    todo.push(d, m / d);
  }
  return gather(primes);
}

/** 試除到 limit，除得盡的收進 out，回傳剩下的 */
function trial(n: bigint, limit: number, out: bigint[]): bigint {
  const take = (p: bigint) => {
    while (n % p === 0n) {
      out.push(p);
      n /= p;
    }
  };
  take(2n);
  take(3n);
  for (let p = 5, step = 2; p <= limit && n > 1n; p += step, step = 6 - step) {
    // 小到可以用一般數字，就不要拖著 BigInt 慢慢除
    if (n < 9007199254740992n) {
      let m = Number(n);
      for (; p <= limit && p * p <= m; p += step, step = 6 - step)
        while (m % p === 0) {
          out.push(BigInt(p));
          m /= p;
        }
      if (m > 1 && p * p > m) {
        out.push(BigInt(m));
        return 1n;
      }
      return BigInt(m);
    }
    take(BigInt(p));
  }
  return n;
}

/** Pollard rho（Brent 的走法，一百步才算一次公因數）。n 一定要是合數，回傳一個不是 1 也不是 n 的因數 */
export function rho(n: bigint): bigint {
  if (!(n & 1n)) return 2n;
  for (let c = 1n; ; c++) {
    let [y, d, q, r] = [2n, 1n, 1n, 1];
    let [x, back] = [y, y];
    while (d === 1n) {
      x = y;
      for (let i = 0; i < r; i++) y = (y * y + c) % n;
      for (let k = 0; k < r && d === 1n; k += 100) {
        back = y;
        for (let i = 0; i < Math.min(100, r - k); i++) {
          y = (y * y + c) % n;
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        d = common(q, n);
      }
      r *= 2;
    }
    // 一口氣跨過頭了：回到上一站，一步一步找
    if (d === n)
      do {
        back = (back * back + c) % n;
        d = common(x > back ? x - back : back - x, n);
      } while (d === 1n);
    if (d !== n) return d;
  }
}

function common(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** 要找 15、20、25、30… 位的質因數，曲線的「光滑度」和大約要試幾條 */
const PLAN: [number, number][] = [[2000, 30], [11000, 90], [50000, 300], [250000, 700], [1000000, Infinity]];

/** 橢圓曲線法：一條一條隨機曲線試，運氣好就撞出因數。因數越小越快撞到，和 n 多大比較沒關係 */
export function curves(n: bigint, watch: Watch = {}): bigint {
  let tried = 0;
  for (const [b1, count] of PLAN) {
    const b2 = Math.min(b1 * 100, 3e7);
    const primes = sieve(b2);
    for (let i = 0; i < count; i++) {
      const d = curve(n, b1, primes, 6n + random(n - 7n));
      watch.working?.(n, ++tried);
      if (d) return d;
    }
  }
  throw new Error('不會走到這裡');
}

/** b 以內的質數 */
export function sieve(b: number): Uint32Array {
  const odd = new Uint8Array((b >> 1) + 1);
  let count = 1;
  for (let i = 3; i <= b; i += 2) {
    if (odd[i >> 1]) continue;
    count++;
    if (i * i <= b) for (let j = i * i; j <= b; j += 2 * i) odd[j >> 1] = 1;
  }
  const out = new Uint32Array(count);
  out[0] = 2;
  for (let i = 3, k = 1; i <= b; i += 2) if (!odd[i >> 1]) out[k++] = i;
  return out;
}

const GIANT = 210;
/** 210 以內和 210 互質的一半，另一半用對稱補 */
const BABY = Array.from({ length: GIANT / 2 }, (_, i) => i).filter((i) => i % 2 && i % 3 && i % 5 && i % 7);

/** 一條 Montgomery 曲線（Suyama 的參數）。找到真正的因數才回傳，否則 null */
function curve(n: bigint, b1: number, primes: Uint32Array, sigma: bigint): bigint | null {
  const mod = (x: bigint) => ((x %= n) < 0n ? x + n : x);
  const u = mod(sigma * sigma - 5n);
  const v = (4n * sigma) % n;
  const u3 = (((u * u) % n) * u) % n;
  const under = (16n * u3 * v) % n;
  const inv = inverse(under, n);
  if (typeof inv !== 'bigint') return inv.gcd === n ? null : inv.gcd;
  const w = mod(v - u);
  const a24 = (((((w * w) % n) * w) % n) * ((((3n * u + v) % n) * inv) % n)) % n;

  // 點只記 [X, Z]。twice 是兩倍，add 要給兩點的差
  type P = [bigint, bigint];
  const twice = ([x, z]: P): P => {
    const s = (x + z) ** 2n % n;
    const t = (x - z) ** 2n % n;
    const e = s - t;
    return [(s * t) % n, mod(e * ((t + a24 * e) % n))];
  };
  const add = ([x1, z1]: P, [x2, z2]: P, [x0, z0]: P): P => {
    const s = (x1 - z1) * (x2 + z2);
    const t = (x1 + z1) * (x2 - z2);
    return [(((s + t) ** 2n % n) * z0) % n, (((s - t) ** 2n % n) * x0) % n];
  };
  const times = (k: number, p: P): P => {
    if (k === 1) return p;
    let [r, s] = [p, twice(p)];
    for (let bit = 2 ** (Math.floor(Math.log2(k)) - 1); bit >= 1; bit /= 2) {
      const sum = add(r, s, p);
      if (Math.floor(k / bit) % 2) [r, s] = [sum, twice(s)];
      else [r, s] = [twice(r), sum];
    }
    return r;
  };

  let q: P = [u3, (((v * v) % n) * v) % n];
  let i = 0;
  for (; i < primes.length && primes[i] <= b1; i++) {
    const p = primes[i];
    for (let k = p; k <= b1; k *= p) q = times(p, q);
  }
  let d = common(q[1], n);
  if (d === n) return null;
  if (d !== 1n) return d;

  // 第二階段：允許多一個比較大的質因數，用「大步減小步」一次蓋掉一整段
  const baby = new Map<number, [bigint, bigint, bigint]>();
  for (const j of BABY) {
    const [x, z] = times(j, q);
    baby.set(j, [x, z, (x * z) % n]);
  }
  const giant = times(GIANT, q);
  let m = Math.round(primes[i] / GIANT);
  let [before, at] = [times(Math.max(m - 1, 1), giant), times(Math.max(m, 1), giant)];
  let atXZ = (at[0] * at[1]) % n;
  let product = 1n;
  let lastKey = -1;
  for (; i < primes.length; i++) {
    const to = Math.round(primes[i] / GIANT);
    while (m < to) {
      [before, at] = [at, add(at, giant, before)];
      atXZ = (at[0] * at[1]) % n;
      m++;
    }
    const j = Math.abs(primes[i] - m * GIANT);
    if (j === lastKey) continue;
    lastKey = j;
    const [x, z, xz] = baby.get(j)!;
    product = (product * ((at[0] - x) * (at[1] + z) - atXZ + xz)) % n;
  }
  d = common(product < 0n ? -product : product, n);
  return d === 1n || d === n ? null : d;
}

/** 模反元素；不互質的話代表碰巧撞到因數了 */
function inverse(a: bigint, n: bigint): bigint | { gcd: bigint } {
  let [r0, r1, s0, s1] = [n, a % n, 0n, 1n];
  while (r1) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  if (r0 !== 1n) return { gcd: r0 };
  return s0 < 0n ? s0 + n : s0;
}
