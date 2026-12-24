/** 公因數、公倍數與短除法。全部用 BigInt：一般數字超過 2^53 會悄悄算錯，而且不會報錯 */
import { factorSmall, type Factor } from './prime';

export const abs = (n: bigint): bigint => (n < 0n ? -n : n);

export function gcd(a: bigint, b: bigint): bigint {
  [a, b] = [abs(a), abs(b)];
  while (b) [a, b] = [b, a % b];
  return a;
}

/** 先除再乘。有 0 就是 0；gcd(0, 0) 也是 0，所以要先擋掉 */
export const lcm = (a: bigint, b: bigint): bigint => (a && b ? abs((a / gcd(a, b)) * b) : 0n);

export const gcdAll = (ns: readonly bigint[]): bigint => ns.reduce(gcd, 0n);
/** a × b ÷ 最大公因數只對兩個數成立，三個以上要兩兩累積 */
export const lcmAll = (ns: readonly bigint[]): bigint => ns.map(abs).reduce(lcm);

/** 輾轉相除法的一行：big = small × times + rest */
export interface Step {
  big: bigint;
  small: bigint;
  times: bigint;
  rest: bigint;
}

/** 大的除以小的，一直除到沒有剩。最後一行的 small 就是最大公因數。兩個都要是正的 */
export function euclid(a: bigint, b: bigint): Step[] {
  let [big, small] = a >= b ? [a, b] : [b, a];
  const steps: Step[] = [];
  while (small) {
    const rest = big % small;
    steps.push({ big, small, times: big / small, rest });
    [big, small] = [small, rest];
  }
  return steps;
}

/** 短除法的一列：左邊寫 by，右邊是除之前的數。common：每個數都除得盡，這一格要算進最大公因數 */
export interface Row {
  by: bigint;
  nums: bigint[];
  common: boolean;
}

export interface Ladder {
  rows: Row[];
  /** 最底下那一排 */
  last: bigint[];
}

/** 太大拆不快的公因數就整個拿來除，短除法不一定要用質數 */
const smallestPrime = (n: bigint): bigint => factorSmall(n)?.[0].prime ?? n;

/**
 * 小學教的短除法。先用大家共同的質因數除（乘起來是最大公因數），
 * 再用「至少兩個數共同」的繼續除，除不盡的照抄（全部乘起來是最小公倍數）。數字都要是正的。
 */
export function ladder(ns: readonly bigint[], most = 9): Ladder {
  let now = [...ns];
  const rows: Row[] = [];
  const divide = (by: bigint, common: boolean) => {
    rows.push({ by, nums: now, common });
    now = now.map((n) => (n % by ? n : n / by));
  };

  let g = gcdAll(now);
  const primes: bigint[] = [];
  while (g > 1n) {
    const p = smallestPrime(g);
    primes.push(p);
    g /= p;
  }
  // 1024 和 4096 會除十次 2，太長了就把一樣的質數合成一次
  const merged = primes.length > most ? [...new Set(primes)].map((p) => p ** BigInt(primes.filter((q) => q === p).length)) : primes;
  merged.forEach((p) => divide(p, true));

  for (;;) {
    let by = 0n;
    for (let i = 0; i < now.length; i++)
      for (let j = i + 1; j < now.length; j++) {
        const d = gcd(now[i], now[j]);
        if (d === 1n) continue;
        const p = smallestPrime(d);
        if (!by || p < by) by = p;
      }
    if (!by) return { rows, last: now };
    // by 不是質數的時候，每個數不是整除它、就是和它互質，乘起來才會剛好是最小公倍數
    for (let i = 0; i < now.length; i++) {
      const d = gcd(by, now[i]);
      if (d === 1n || d === by) continue;
      by = d;
      i = -1;
    }
    divide(by, false);
  }
}

/** 一個質數，在這群數裡最少有幾份、最多有幾份、最多的是第幾個數 */
export interface Share {
  prime: bigint;
  least: number;
  most: number;
  by: number;
}

/**
 * 不用短除法的另一種寫法，數字再多都寫得下：每個數先拆成質因數，
 * 大家都有的那幾份乘起來是最大公因數，每個質數挑份數最多的乘起來是最小公倍數。
 */
export function shares(all: readonly (readonly Factor[])[]): Share[] {
  const found = new Map<bigint, { seen: number; share: Share }>();
  all.forEach((factors, i) => {
    for (const { prime, power } of factors) {
      const old = found.get(prime);
      if (!old) {
        found.set(prime, { seen: 1, share: { prime, least: power, most: power, by: i } });
        continue;
      }
      old.seen++;
      old.share.least = Math.min(old.share.least, power);
      if (power > old.share.most) Object.assign(old.share, { most: power, by: i });
    }
  });
  // 只要有一個數沒有這個質數，大家都有的就是零份
  return [...found.values()]
    .map(({ seen, share }) => (seen < all.length ? { ...share, least: 0 } : share))
    .sort((a, b) => (a.prime < b.prime ? -1 : 1));
}

/** 因數有幾個 */
export const countDivisors = (factors: readonly Factor[]): bigint => factors.reduce((n, f) => n * BigInt(f.power + 1), 1n);

/** 從小到大列出全部因數 */
export function divisors(factors: readonly Factor[]): bigint[] {
  let out = [1n];
  for (const { prime, power } of factors) {
    let k = 1n;
    const more: bigint[] = [];
    for (let i = 0; i < power; i++) {
      k *= prime;
      for (const d of out) more.push(d * k);
    }
    out = out.concat(more);
  }
  return out.sort((a, b) => (a < b ? -1 : 1));
}
