import { describe, expect, it } from 'vitest';
import { factors, isPrime, primesUpTo } from '../numbers';
import { HUNTS, allowed, bigPeak, li, split, type HuntId, type Reports } from './hunts';
import { short, wait } from './lines';
import { CASES, POLYA, RECORDS } from '@/data/unsolved';
import { BLOCK, createParitySieve, createPrimeSieve, simple } from './sieve';

/** 一直找到超過 n 為止 */
function until<K extends HuntId>(id: K, n: number): Reports[K] {
  const step = HUNTS[id]();
  let r = step();
  while (r.n < n && !r.found) r = step();
  return r;
}
/** 質因數有幾塊，慢但不會錯 */
const pieces = (n: number) => { let c = 0; for (let d = 2; d * d <= n; d++) while (n % d === 0) { n /= d; c++; } return c + (n > 1 ? 1 : 0); };

describe('單子上的字', () => {
  it('大數縮寫、追上前人要多久', () => {
    expect(short(9232n)).toBe('9,232');
    expect(short(1414236446719942480n)).toBe('1.4×10¹⁸');
    expect(wait(86400 * 3)).toBe('3 天');
    expect(wait(4e18 / 2.2e8)).toBe('580 年');
    expect(wait(2 ** 71 / 1.26e7)).toBe('590 萬年');
  });
  it('每一件都有查證日期和 https 出處', () => {
    for (const c of [...CASES, POLYA, ...RECORDS]) {
      expect(c.checked).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(c.sources.length).toBeGreaterThan(0);
      for (const s of c.sources) expect(s.url).toMatch(/^https:/);
    }
  });
});

describe('分段篩', () => {
  it('質數和路上那份一樣，換到遠的一段也對', () => {
    const fill = createPrimeSieve(), out = new Uint8Array(5000);
    for (const lo of [1, 9999, 50001]) {
      fill(out, lo);
      for (let i = 0; i < out.length; i++) expect(out[i]).toBe(isPrime(lo + 2 * i) ? 1 : 0);
    }
  });
  it('塊數的單雙和一個一個拆的一樣，近的遠的都對', () => {
    const fill = createParitySieve(), out = new Uint8Array(BLOCK);
    fill(out, 0);
    for (let n = 1; n < 40000; n++) if (out[n] !== factors(n).length % 2) throw new Error(`${n} 算錯`);
    for (const lo of [BLOCK, BLOCK * 3496, BLOCK * 40000]) {
      fill(out, lo);
      for (let i = 0; i < BLOCK; i += 9973) if (out[i] !== pieces(lo + i) % 2) throw new Error(`${lo + i} 算錯`);
      // 高次方最容易把記號撐爆
      for (let q = 2 ** 33; q >= lo; q /= 2) if (q < lo + BLOCK) expect(out[q - lo]).toBe(Math.log2(q) % 2);
    }
  });
});

describe('哥德巴赫', () => {
  it('最小的拆法', () => {
    expect(split(4, isPrime)).toBe(2);
    expect(split(100, isPrime)).toBe(3);
    expect(split(992, isPrime)).toBe(73);
  });
  it('四百萬以內全部拆得開，最難拆的是 3807404，要用到 751', () => {
    const r = until('goldbach', 4e6);
    expect(r.found).toBeUndefined();
    expect([r.hard, r.hardP]).toEqual([3807404, 751]);
    expect(isPrime(r.p)).toBe(true);
  });
});

describe('考拉茲', () => {
  it('27 最高跳到 9232；衝得最高的紀錄對得上', () => {
    expect(bigPeak(27)).toBe(9232n);
    const r = until('collatz', 3e6);
    expect([r.high, r.peak]).toEqual([3041127, 622717901620n]);
  });
  it('超過整數範圍的改用大數，不會悄悄算錯', () => {
    expect(bigPeak(319804831)).toBe(1414236446719942480n);
  });
});

describe('孿生質數', () => {
  it('一百萬以內 8169 對，跨兩段的沒漏', () => {
    const step = HUNTS.twin(), all = simple(1 << 20);
    const count = (n: number) => { let c = 0; for (let i = 1; i < all.length; i++) if (all[i]! - all[i - 1]! === 2 && all[i - 1]! <= n) c++; return c; };
    expect(count(1e6)).toBe(8169);
    for (let i = 0; i < 3; i++) { const r = step(); expect(r.pairs).toBe(count(r.n)); }
  });
});

describe('黎曼', () => {
  it('曲線：li(100) 約 30.13，li(10⁹) 約 50849235', () => {
    expect(li(100)).toBeCloseTo(30.1261, 3);
    expect(li(1e9)).toBeCloseTo(50849234.957, 1);
  });
  it('盞數對得上，誤差沒有超過猜想容許的', () => {
    const r = until('riemann', 1);
    expect(r.count).toBe(simple(r.n).length);
    const far = until('riemann', 3e6);
    expect(far.found).toBeUndefined();
    expect(Math.abs(far.count - far.curve)).toBeLessThan(far.room);
  });
  it('2657 不是隨便寫的：前面一點點就真的超過了', () => {
    const over = (x: number) => Math.abs(primesUpTo(x) - li(x)) >= allowed(x);
    expect(over(2656.999)).toBe(true);
    for (let x = 2657; x < 60000; x++) if (over(x)) throw new Error(`${x} 超過了`);
  });
});

describe('喬拉與波利亞', () => {
  it('十萬以內：相鄰的一樣 50033 次、不一樣 49966 次', () => {
    let same = 0, differ = 0, before = 0;
    for (let n = 2; n <= 1e5; n++) { const now = pieces(n) % 2; if (now === before) same++; else differ++; before = now; }
    expect([same, differ]).toEqual([50033, 49966]);
  });
  it('整段加起來和慢慢數的一樣', () => {
    let same = 0, before = 0, lead = -1;
    for (let n = 2; n < BLOCK; n++) { const now = pieces(n) % 2; if (now === before) same++; before = now; lead += now ? 1 : -1; }
    expect(HUNTS.chowla()()).toEqual({ n: BLOCK - 1, same, differ: BLOCK - 2 - same });
    expect(HUNTS.polya()()).toEqual({ n: BLOCK - 1, lead });
  });
  // 一路跑到 906,150,257 要好幾秒，不放在這裡。改了篩子就自己跑一次 until('polya', 1e9)
  it('一千萬以內單數塊的一直沒輸', () => {
    expect(until('polya', 1e7).found).toBeUndefined();
  });
});
