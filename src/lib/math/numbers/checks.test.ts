import { describe, expect, it } from 'vitest';
import { lucasLehmer, mersenneFactor, question } from './checks';
import { isPrime, sieve } from './prime';

const run = (p: number) => { const it = lucasLehmer(p); const seen: bigint[] = []; for (;;) { const r = it.next(); if (r.done) return { prime: r.value, seen }; seen.push(r.value); } };

describe('考題', () => {
  it('質數不管拿什麼考都過', () => {
    for (const n of [7, 13, 97, 561 - 4, 65537]) for (let a = 2; a < Math.min(n - 1, 400); a++) {
      const t = question(BigInt(a), BigInt(n));
      expect([t.fermat, t.strong, t.leak]).toEqual([true, true, undefined]);
    }
  });
  it('341 騙得過 2，騙不過 3', () => {
    expect(question(2n, 341n).fermat).toBe(true);
    expect(question(3n, 341n).fermat).toBe(false);
  });
  it('561：舊考法 558 題騙過 318 題，新考法只剩 8 題', () => {
    const all = Array.from({ length: 558 }, (_, i) => ({ a: i + 2, t: question(BigInt(i + 2), 561n) }));
    expect(all.filter((q) => q.t.fermat)).toHaveLength(318);
    expect(all.filter((q) => q.t.strong).map((q) => q.a)).toEqual([50, 101, 103, 256, 305, 458, 460, 511]);
    expect(question(2n, 561n)).toMatchObject({ steps: [263n, 166n, 67n, 1n, 1n], leak: 67n });
  });
});

describe('Lucas–Lehmer', () => {
  it('7 的每一步；11 停在 1736', () => {
    expect(run(7)).toEqual({ prime: true, seen: [4n, 14n, 67n, 42n, 111n, 0n] });
    expect(run(11).seen.at(-1)).toBe(1736n);
  });
  it('1300 以內剛好 15 個', () => {
    expect([...sieve(1300)].filter((p) => run(p).prime)).toEqual([2, 3, 5, 7, 13, 17, 19, 31, 61, 89, 107, 127, 521, 607, 1279]);
  });
  it('小因數', () => {
    expect([11, 23, 29, 67].map((p) => mersenneFactor(p, 1e6))).toEqual([23, 47, 233, null]);
    expect([3, 5, 7, 13, 17, 19].map((p) => mersenneFactor(p, 1e6))).toEqual([null, null, null, null, null, null]);
    expect(isPrime(193707721n)).toBe('sure');
  });
});
