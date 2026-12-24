/**
 * 鎖的算術，沒有 DOM。檢查質數、次方取餘數、分解都用 ../../numbers 那一套，這裡只有湊成一把鎖要多做的事。
 * 這是課本上最陽春的 RSA：沒有補亂數，鎖也小得可以拆。拿來玩的，不能保護任何東西。
 */
import { isPrime, powMod } from '@/lib/math/numbers/prime';

/** 公開的那個指數，每把鎖的鎖孔上都刻著它 */
export const E = 65537n;

export interface Lock {
  n: bigint;
  p: bigint;
  q: bigint;
  /** n 有幾位 */
  digits: number;
}

export function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** 開平方根，去掉小數 */
export function floorRoot(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/**
 * 隨便挑一個幾位數的質數。最前面從 32 開始，兩個乘起來才一定剛好是兩倍位數；
 * p − 1 不能是 65537 的倍數，不然那個指數反推不回來。
 */
export function pickPrime(digits: number): bigint {
  const low = (32n * 10n ** BigInt(digits)) / 100n;
  const span = 10n ** BigInt(digits) - low;
  for (;;) {
    let r = 0n;
    for (const v of crypto.getRandomValues(new Uint32Array(Math.ceil(digits / 9) + 2))) r = (r << 32n) | BigInt(v);
    const p = (low + (r % span)) | 1n;
    if ((p - 1n) % E && isPrime(p) !== 'no') return p;
  }
}

export function makeLock(digits: number): Lock {
  const p = pickPrime(digits / 2);
  let q = p;
  while (q === p) q = pickPrime(digits / 2);
  return lockOf(p, q);
}

export const lockOf = (p: bigint, q: bigint): Lock => ({ p, q, n: p * q, digits: String(p * q).length });

/** a × ? 除以 m 餘 1 的那個 ?。呼叫的人要保證 a 和 m 互質 */
function inverse(a: bigint, m: bigint): bigint {
  let [r0, r1, s0, s1] = [m, a % m, 0n, 1n];
  while (r1) {
    const k = r0 / r1;
    [r0, r1, s0, s1] = [r1, r0 - k * r1, s1, s0 - k * s1];
  }
  return ((s0 % m) + m) % m;
}

/* ------------------------------------------------ 寄一句話 */

/** 一句話最多幾個字 */
export const LONGEST = 40;
/** 連結裡的鎖最大幾個 byte（256 bit，77 位）。再大就不是玩具了，也等不到 */
const MAX_LOCK = 32;

const bytesOf = (n: bigint, size: number): number[] => {
  const out = new Array<number>(size).fill(0);
  for (let i = size - 1; i >= 0; i--, n >>= 8n) out[i] = Number(n & 255n);
  return out;
};
const numberOf = (bytes: ArrayLike<number>): bigint => Array.from(bytes).reduce((n, b) => (n << 8n) | BigInt(b), 0n);
/** n 佔幾個 byte */
const sizeOf = (n: bigint): number => Math.ceil(n.toString(16).length / 2);

/** 鎖起來：第一個 byte 是長度，後面切成一塊一塊，每一塊都比 n 小 */
export function seal(text: string, n: bigint): bigint[] {
  const body = new TextEncoder().encode([...text].slice(0, LONGEST).join(''));
  const bytes = [body.length, ...body];
  const k = sizeOf(n) - 1;
  if (k < 1) throw new RangeError('鎖太小，連一個字都放不進去');
  const out: bigint[] = [];
  for (let i = 0; i < bytes.length; i += k) out.push(powMod(numberOf([...bytes.slice(i, i + k), ...new Array(k).fill(0)].slice(0, k)), E, n));
  return out;
}

/** 有了兩個質數就打得開。打不開或裡面不是字就回 null */
export function unseal(blocks: readonly bigint[], p: bigint, q: bigint): string | null {
  const n = p * q, around = (p - 1n) * (q - 1n), k = sizeOf(n) - 1;
  if (p === q || gcd(E, around) !== 1n) return null;
  const d = inverse(E, around);
  const bytes: number[] = [];
  for (const c of blocks) {
    const m = powMod(c, d, n);
    if (m >> BigInt(8 * k)) return null;
    bytes.push(...bytesOf(m, k));
  }
  const length = bytes[0] ?? 0;
  if (!length || length >= bytes.length) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes.slice(1, length + 1)));
    // 別人可以亂做連結：看不見的控制字元（換方向、換行）一律拿掉。U+200D 留著，廚師、一家人這種表情符號靠它黏在一起
    return text.replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '') || null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------ 連結。整包都在 # 後面 */

export interface Mail {
  n: bigint;
  blocks: bigint[];
}

/** 連結少複製一截、被改了一個字，拆之前就要知道，不要讓人白等 */
function check(bytes: readonly number[]): number {
  let c = 0xffff;
  for (const b of bytes) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = ((c << 1) ^ (c & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return c;
}

export function pack({ n, blocks }: Mail): string {
  const size = sizeOf(n);
  const bytes = [1, size, ...bytesOf(n, size), ...blocks.flatMap((b) => bytesOf(b, size))];
  const c = check(bytes);
  return btoa(String.fromCharCode(...bytes, c >> 8, c & 255)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unpack(code: string): Mail | null {
  if (!/^[\w-]{8,4000}$/.test(code)) return null;
  let bytes: number[];
  try {
    bytes = [...atob(code.replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const sum = bytes.splice(-2), [version, size = 0, ...rest] = bytes;
  if (check(bytes) !== ((sum[0]! << 8) | sum[1]!) || version !== 1 || size < 2 || size > MAX_LOCK || rest.length < size * 2 || rest.length % size) return null;
  const [n, ...blocks] = Array.from({ length: rest.length / size }, (_, i) => numberOf(rest.slice(i * size, (i + 1) * size)));
  return blocks.every((b) => b < n!) ? { n: n!, blocks } : null;
}

/** 整條網址、只有 # 後面那段都收。沒有信就回 undefined，有信但壞了回 null */
export function mailIn(text: string): Mail | null | undefined {
  // 只拿連結會用到的字，後面黏著句號或「快拆」也認得出來
  const found = /#m=([\w-]*)/.exec(text);
  return found ? unpack(found[1]!) : undefined;
}

/* ------------------------------------------------ 兩個質數靠太近 */

/**
 * 費馬的找法。兩個質數的正中間是 a、各離 b，乘起來就是 a² − b²。
 * 從平方根開始，一格一格猜 a：a² − n 剛好是平方數，就中了。
 */
export function fermat(n: bigint) {
  let a = floorRoot(n);
  if (a * a < n) a++;
  let gap = a * a - n;
  return {
    /** 站在現在這一格，中了就回兩個質數，沒中就往前一格 */
    try(): [bigint, bigint] | null {
      // 平方數除以 64 的餘數只有 12 種，先用這個刷掉大半，不用每次都開根號
      if (SQUARES[Number(gap & 63n)]) {
        const b = floorRoot(gap);
        if (b * b === gap) return [a - b, a + b];
      }
      gap += 2n * a + 1n;
      a++;
      return null;
    },
  };
}
const SQUARES = Array.from({ length: 64 }, (_, r) => Array.from({ length: 64 }, (_, i) => (i * i) % 64).includes(r));

/** 正常的鎖要走幾格才會中 */
export function fermatSteps(p: bigint, q: bigint): bigint {
  const root = floorRoot(p * q);
  return (p + q) / 2n - root;
}

/* ------------------------------------------------ 時間 */

/** 乘一次太快，計時器量不到，所以乘很多次再除回來。單位毫秒 */
export function timeMultiply(p: bigint, q: bigint, times = 40000): number {
  let keep = 0n;
  const start = performance.now();
  for (let i = 0; i < times; i++) keep ^= (p + BigInt(i & 1)) * q;
  const ms = performance.now() - start;
  // 結果要真的用到，不然瀏覽器會發現白算，整段跳過
  return keep === -1n ? 0 : ms / times;
}

export interface Run {
  digits: number;
  ms: number;
}

/** 每多幾位時間就翻倍：把量到的時間取對數，找最貼的直線。太快的都是雜訊，不算；看不出趨勢就回 null */
export function doubling(runs: readonly Run[]): number | null {
  const used = runs.filter((r) => r.ms >= 3);
  const mean = (f: (r: Run) => number) => used.reduce((s, r) => s + f(r), 0) / used.length;
  if (new Set(used.map((r) => r.digits)).size < 3) return null;
  const mx = mean((r) => r.digits), my = mean((r) => Math.log2(r.ms));
  const slope = mean((r) => (r.digits - mx) * (Math.log2(r.ms) - my)) / mean((r) => (r.digits - mx) ** 2);
  return slope > 0.1 ? 1 / slope : null;
}

/** 只留兩位有意義的數字，多的都是雜訊 */
export function clock(ms: number): [value: string, unit: string] {
  const two = (v: number) => (v >= 10 ? Math.round(v).toString() : Number(v.toPrecision(2)).toString());
  if (ms < 0.01) return [two(ms * 1e6), '奈秒'];
  return ms < 995 ? [two(ms), '毫秒'] : [two(ms / 1000), '秒'];
}
export const say = (ms: number): string => clock(ms).join(' ');

/** 1234567 → 120 萬 */
export function rough(x: number): string {
  const r = Number(x.toPrecision(2));
  return r >= 1e12 ? `${Number((r / 1e12).toPrecision(2))} 兆` : r >= 1e8 ? `${r / 1e8} 億` : r >= 1e4 ? `${r / 1e4} 萬` : `${r}`;
}
