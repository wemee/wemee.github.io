import { describe, expect, it } from 'vitest';
import { factorSmall, isPrime } from '@/lib/math/numbers/prime';
import { ASKS, DOCKET, STAND_IN, bigOne, draw, opening, plate, pry, report, shoot, verdict, type Shot, type Way } from './cases';

const all = (n: bigint, way: Way): Shot[] => Array.from({ length: Number(n) - 3 }, (_, i) => shoot(BigInt(i + 2), n, way));
const passed = (n: bigint, way: Way) => all(n, way).filter((s) => s.end === 'home');
/** 照規則老老實實一步一步走，不用快速次方 */
const walk = (a: number, n: number, steps: number): number => { let at = 1; for (let i = 0; i < steps; i++) at = (at * a) % n; return at; };
const people = (n: bigint) => factorSmall(n)!.flatMap((f) => Array<bigint>(f.power).fill(f.prime));

describe('一題', () => {
  it('照片上的門牌，就是一步一步走到那裡的門牌', () => {
    for (const [a, n] of [[2, 561], [3, 561], [50, 561], [2, 341], [10, 113], [2, 119]] as const) for (const way of ['old', 'new'] as const)
      for (const s of shoot(BigInt(a), BigInt(n), way).stops) expect(walk(a, n, Number(s.step))).toBe(Number(s.at));
  });
  it('固定的案子：119 幾乎題題露餡，113 怎麼問都過，341 只有 2 騙得過', () => {
    expect(passed(119n, 'old').map((s) => Number(s.a))).toEqual([50, 69]);
    expect(passed(113n, 'old')).toHaveLength(110);
    expect(passed(113n, 'new')).toHaveLength(110);
    expect(ASKS.map((a) => shoot(a, 341n, 'old').end)).toEqual(['home', 'lost', 'lost', 'lost']);
    expect(shoot(3n, 341n, 'old').end).toBe('lost');
  });
  it('561 舊問法騙過 318 題，露餡的全是 3、11、17 的倍數；新問法只剩 8 題', () => {
    expect(all(561n, 'old')).toHaveLength(558);
    expect(passed(561n, 'old')).toHaveLength(318);
    for (const s of all(561n, 'old')) expect(s.end === 'lost').toBe([3n, 11n, 17n].some((p) => s.a % p === 0n));
    expect(passed(561n, 'new').map((s) => Number(s.a))).toEqual([50, 101, 103, 256, 305, 458, 460, 511]);
  });
  it('四個現成的題目：舊問法全放 561 和替補過關，新問法全拍到 561 從 67 翻窗', () => {
    for (const n of [561n, STAND_IN]) expect(ASKS.map((a) => shoot(a, n, 'old').end)).toEqual(['home', 'home', 'home', 'home']);
    for (const a of ASKS) { const s = shoot(a, 561n, 'new'); expect([s.end, s.stops.at(-2)!.at, pry(s)]).toEqual(['window', 67n, 33n]); }
    expect(shoot(2n, 561n, 'new').stops).toEqual([{ step: 35n, at: 263n }, { step: 70n, at: 166n }, { step: 140n, at: 67n }, { step: 280n, at: 1n }]);
  });
  it('進門只有三種：本來就在家、前一格是前門、翻窗，而且翻窗一定撬得開', () => {
    for (const n of [9n, 15n, 113n, 341n, 561n, 1729n, 2821n]) for (const s of all(n, 'new')) {
      if (s.end === 'home') expect(s.stops.length === 1 || s.stops.at(-2)!.at === n - 1n).toBe(true);
      if (s.end === 'window') { const d = pry(s); expect(d > 1n && d < n && n % d === 0n).toBe(true); }
      if (s.end === 'lost') expect(s.stops.at(-1)!.at).not.toBe(1n);
      expect(s.stops.length).toBeLessThanOrEqual(4);
    }
  });
});

describe('大案子', () => {
  it('24 位，因數乘得回去，假的確實是假的', () => {
    let seed = 7;
    const rng = (below: number) => { seed = (seed * 48271) % 2147483647; return Math.floor((seed / 2147483647) * below); };
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const { n, factors } = bigOne(rng);
      seen.add(factors.length);
      expect(String(n)).toHaveLength(24);
      expect(factors.reduce((a, b) => a * b)).toBe(n);
      for (const p of factors) expect(isPrime(p)).toBe('sure');
      expect(n % 4n).toBe(3n); // 照片張數一樣多，不能從這裡看穿
      const a = draw(n, rng);
      expect(a >= 2n && a <= n - 2n).toBe(true);
      if (factors.length === 1) expect(shoot(a, n, 'new').end).toBe('home');
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });
  it('那種假的每題剛好四分之一騙得過（算進 1 和 n − 1），也沒有合數超過四分之一', () => {
    for (const m of [3, 15, 9]) { const n = BigInt((2 * m + 1) * (4 * m + 1)); if (people(n).length === 2) expect(passed(n, 'new').length + 2).toBe(2 * m * m); }
    for (let n = 9; n < 700; n += 2) if (isPrime(BigInt(n)) === 'no') expect((passed(BigInt(n), 'new').length + 2) / (n - 1)).toBeLessThanOrEqual(0.25);
  });
});

describe('說的話', () => {
  it('短到手機兩三行放得下', () => {
    const lines: string[] = [];
    DOCKET.forEach((c, i) => {
      const factors = people(c.n);
      lines.push(opening(c, i));
      for (const a of [...ASKS, 3n, 50n]) {
        const s = shoot(a, c.n, c.way);
        lines.push(report(s), verdict({ ...c, factors, shots: [s] }, true), verdict({ ...c, factors, shots: [s] }, false));
      }
      lines.push(verdict({ ...c, factors, shots: [] }, true), verdict({ ...c, factors, shots: [] }, false));
    });
    for (const l of lines) expect(l.length, l).toBeLessThanOrEqual(56);
  });
  it('被騙的時候三張面具都要報出來；長門牌只留尾巴', () => {
    const shots = [shoot(2n, 561n, 'old')];
    expect(verdict({ n: 561n, way: 'old', factors: [3n, 11n, 17n], shots }, false)).toContain('3 × 11 × 17');
    expect(plate(123456789n)).toBe('…6789');
  });
});
