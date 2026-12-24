/**
 * 六張單子各自怎麼找。每一種都是「再往前一段，回報現在的狀況」，沒有 DOM，worker 和測試共用。
 * 都從頭開始，一個都不跳過。
 */
import { BLOCK, createParitySieve, createPrimeSieve, simple } from './sieve';

export type HuntId = 'goldbach' | 'collatz' | 'twin' | 'riemann' | 'chowla' | 'polya';

interface Base {
  /** 查到這個數了（含） */
  n: number;
  /** 真的找到反例，n 就是它，不會再往前 */
  found?: boolean;
}
export interface Reports {
  /** n = p + (n−p) 是最小的拆法；hard 是到目前為止要試最久的那個，最小的質數是 hardP */
  goldbach: Base & { p: number; hard: number; hardP: number };
  /** 掉回自己以下之前衝得最高的：從 high 出發，最高到 peak */
  collatz: Base & { high: number; peak: bigint };
  /** 找到幾對，最近一對是 last 和 last+2 */
  twin: Base & { pairs: number; last: number };
  /** 實際幾盞、曲線說幾盞、猜想容許差幾盞 */
  riemann: Base & { count: number; curve: number; room: number };
  /** 相鄰兩個數，塊數的單雙一樣幾次、不一樣幾次 */
  chowla: Base & { same: number; differ: number };
  /** 單數塊的人數減掉雙數塊的人數 */
  polya: Base & { lead: number };
}
export type Hunt<K extends HuntId> = () => Reports[K];

const HALF = 1 << 17;

/** 拆一個偶數：最小的質數 p，讓 n−p 也是質數。拆不開回 0 */
export function split(n: number, isPrime: (n: number) => boolean): number {
  for (let p = 2; p <= n / 2; p++) if (isPrime(p) && isPrime(n - p)) return p;
  return 0;
}

function goldbach(): Hunt<'goldbach'> {
  /** 最小的那個質數試到 20000 為止。查過的範圍（4×10¹⁸）裡沒有一個用到這麼大 */
  const BACK = 10000;
  const seg = new Uint8Array(BACK + HALF);
  const fresh = seg.subarray(BACK);
  const fill = createPrimeSieve();
  const steps = Uint32Array.from(simple(2 * BACK - 2).subarray(1), (p) => (p - 3) / 2);
  let lo = 1, hard = 4, hardP = 2;
  return () => {
    seg.copyWithin(0, HALF);
    if (lo === 1) seg.fill(0, 0, BACK);
    fill(fresh, lo);
    let k = 0, n = 0;
    // seg[at] 對應的奇數是 n − 3
    for (let i = lo === 1 ? 1 : 0; i < HALF; i++) {
      n = lo + 2 * i + 3;
      const at = BACK + i;
      for (k = 0; k < steps.length && !seg[at - steps[k]!]; k++);
      if (k === steps.length) return { n, found: true, p: 0, hard, hardP };
      const p = 2 * steps[k]! + 3;
      if (p > hardP) { hardP = p; hard = n; }
    }
    lo += 2 * HALF;
    return { n, p: 2 * steps[k]! + 3, hard, hardP };
  };
}

function collatz(): Hunt<'collatz'> {
  const STEP = 1 << 20;
  /** 再大一次乘 3 加 1 就超過整數能表示的範圍，換大數算 */
  const SAFE = (Number.MAX_SAFE_INTEGER - 1) / 3;
  let lo = 0, high = 2, top = 2, peak = 2n;
  return () => {
    // 偶數第一步就變小，除以 4 餘 1 的三步就變小，只剩餘 3 的要跳
    for (let n = lo + 3; n < lo + STEP; n += 4) {
      let x = n, best = n;
      while (x >= n) {
        if (x % 2 === 0) { x /= 2; continue; }
        if (x > SAFE) { best = Math.max(best, Number(bigPeak(n))); break; }
        x = 3 * x + 1;
        if (x > best) best = x;
        x /= 2; // 奇數乘 3 加 1 一定是偶數
      }
      if (best > top) { top = best; high = n; peak = best > SAFE ? bigPeak(n) : BigInt(best); }
    }
    lo += STEP;
    return { n: lo, high, peak };
  };
}

/** 用大數從 n 跳到比 n 小為止，回最高點 */
export function bigPeak(n: number): bigint {
  const from = BigInt(n);
  let x = from, best = x;
  while (x >= from) {
    x = x % 2n ? 3n * x + 1n : x / 2n;
    if (x > best) best = x;
  }
  return best;
}

function twin(): Hunt<'twin'> {
  const seg = new Uint8Array(HALF + 1);
  const fill = createPrimeSieve();
  let lo = 1, pairs = 0, last = 0;
  return () => {
    fill(seg, lo); // 多看一格，跨在兩段中間的才不會漏
    for (let i = 0; i < HALF; i++) if (seg[i]! & seg[i + 1]!) { pairs++; last = lo + 2 * i; }
    lo += 2 * HALF;
    return { n: lo - 1, pairs, last };
  };
}

/** 對數積分 li(x)：1 到 x 之間大概有幾盞燈的那條曲線 */
export function li(x: number): number {
  const u = Math.log(x);
  let term = 1, sum = 0.5772156649015329 + Math.log(u);
  for (let k = 1; k < 500; k++) {
    term *= u / k;
    sum += term / k;
    if (k > u && term < 1e-9) break;
  }
  return sum;
}

/** 猜想成立的話，x ≥ 2657 之後誤差一定小於這個數（Schoenfeld 1976） */
export const allowed = (x: number): number => (Math.sqrt(x) * Math.log(x)) / (8 * Math.PI);
export const RIEMANN_FROM = 2657;

function riemann(): Hunt<'riemann'> {
  const seg = new Uint8Array(HALF);
  const fill = createPrimeSieve();
  let lo = 1, count = 1; // 2 先算進去
  return () => {
    fill(seg, lo);
    const hi = lo + 2 * HALF;
    // 一小段裡曲線幾乎是直的，分成幾截直線算，不用每盞燈都算一次 li
    const CUT = 1 << 12;
    for (let a = 0; a < HALF; a += CUT) {
      const x0 = lo + 2 * a, x1 = x0 + 2 * CUT;
      const exact = x0 < 1e6;
      const l0 = exact ? 0 : li(x0), slope = exact ? 0 : (li(x1) - l0) / (2 * CUT), room = allowed(x0);
      for (let i = a; i < a + CUT; i++) {
        if (!seg[i]) continue;
        const x = lo + 2 * i;
        const curve = exact ? li(x) : l0 + slope * (x - x0);
        // 踩到燈的前一刻和後一刻，差得比較多的那一邊
        const off = Math.max(Math.abs(count - curve), Math.abs(count + 1 - curve));
        count++;
        const most = exact ? allowed(x) : room;
        if (x > RIEMANN_FROM && off >= most) return { n: x, found: true, count, curve, room: most };
      }
    }
    lo = hi;
    return { n: hi - 1, count, curve: li(hi - 1), room: allowed(hi - 1) };
  };
}

function chowla(): Hunt<'chowla'> {
  const odd = new Uint8Array(BLOCK);
  const fill = createParitySieve();
  let lo = 0, before = 0, same = 0, differ = 0;
  return () => {
    fill(odd, lo);
    let flips = 0;
    let i = 0;
    if (lo === 0) { before = 0; i = 2; } // 1 是零塊，算雙數
    const pairs = BLOCK - i;
    for (; i < BLOCK; i++) { flips += before ^ odd[i]!; before = odd[i]!; }
    differ += flips;
    same += pairs - flips;
    lo += BLOCK;
    return { n: lo - 1, same, differ };
  };
}

function polya(): Hunt<'polya'> {
  const odd = new Uint8Array(BLOCK);
  const fill = createParitySieve();
  let lo = 0, lead = -1; // 1 是零塊，先算給雙數那一隊
  return () => {
    fill(odd, lo);
    for (let i = lo ? 0 : 2; i < BLOCK; i++) {
      lead += 2 * odd[i]! - 1;
      if (lead < 0) return { n: lo + i, found: true, lead };
    }
    lo += BLOCK;
    return { n: lo - 1, lead };
  };
}

export const HUNTS: { [K in HuntId]: () => Hunt<K> } = { goldbach, collatz, twin, riemann, chowla, polya };
