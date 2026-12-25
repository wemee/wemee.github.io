import { describe, expect, it } from 'vitest';
import { caseOf } from '@/data/unsolved';
import { factorSmall, isPrime, powMod } from '@/lib/math/numbers/prime';
import { KNOWN, WALK, canDraw, corner, parts, seventeen } from './compass';
import { DARK, EARTH, FAKE, HAMMERS, LINE, LUCAS, PIECES, lampAt, laps, next, say } from './numbers';

const sure = (n: number) => isPrime(BigInt(n)) === 'sure';

describe('費馬那串數', () => {
  it('減 1、平方、加 1，和 2 的 2ⁿ 次方加 1 是同一串', () => {
    expect(LINE).toEqual([3, 5, 17, 257, 65537, 4294967297]);
    LINE.forEach((n, i) => expect(BigInt(n)).toBe((1n << (1n << BigInt(i))) + 1n));
    expect(next(3)).toBe(5);
  });
  it('前五個是質數，第六個不是', () => {
    expect(LINE.map(sure)).toEqual([true, true, true, true, true, false]);
    expect(isPrime(BigInt(FAKE))).toBe('no');
  });
  it('641 × 6,700,417，兩塊都是質數，沒有別的拆法', () => {
    expect(PIECES).toEqual([641, 6700417]);
    expect(PIECES[0] * PIECES[1]).toBe(FAKE);
    expect(factorSmall(BigInt(FAKE))).toEqual([{ prime: 641n, power: 1 }, { prime: 6700417n, power: 1 }]);
  });
  it('64 的倍數加 1，第十把才開；128 的倍數加 1，第五把就開', () => {
    expect(HAMMERS).toEqual([65, 129, 193, 257, 321, 385, 449, 513, 577, 641]);
    expect(LUCAS).toEqual([129, 257, 385, 513, 641]);
    for (const list of [HAMMERS, LUCAS]) expect(list.findIndex((h) => FAKE % h === 0)).toBe(list.length - 1);
    // 歐拉說的對：兩塊都是 64 的倍數加 1
    for (const p of PIECES) expect(p % 64).toBe(1);
  });
  it('一步一公尺，約繞地球 107 圈', () => {
    expect(EARTH).toBe(40075017);
    expect(Math.floor(laps(FAKE - LINE[4]!))).toBe(107);
  });
  it('第六個附近的路：前面最近的一盞在 4,294,967,291', () => {
    const near = Array.from({ length: 30 }, (_, i) => FAKE - 15 + i).filter(lampAt);
    expect(near).toEqual([4294967291, 4294967311]);
    expect(lampAt(65537)).toBe(true);
    expect(say(FAKE)).toBe('4,294,967,297');
    expect(say(65537)).toBe('65537');
  });
  it('告示牌的現況改了，這裡的那排燈也要跟著改', () => {
    const { status, state, short } = caseOf('fermat');
    expect(state).toBe('未解');
    expect(status).toContain(`F${DARK.from} 到 F${DARK.to}`);
    // F0 是第一個，所以 F5 是第六個、F32 是第三十三個
    expect(short).toContain('第六個到第三十三個');
    expect(status).toContain(`不知道的是 F${DARK.unknown}`);
    expect(status).toContain(`F${DARK.nobody[0]} 和 F${DARK.nobody[1]}`);
  });
  it('第六個到第十一個真的不是質數（再大的這裡算太久，看出處）', () => {
    // Pépin：3 的 (F−1)/2 次方除以 F，餘 F−1 才是質數
    for (let n = 5; n <= 10; n++) { const f = (1n << (1n << BigInt(n))) + 1n; expect(powMod(3n, (f - 1n) / 2n, f)).not.toBe(f - 1n); }
    for (let n = 1; n <= 4; n++) { const f = (1n << (1n << BigInt(n))) + 1n; expect(powMod(3n, (f - 1n) / 2n, f)).toBe(f - 1n); }
  });
});

describe('圓規和直尺', () => {
  it('3 到 20，畫不出來的是 7、9、11、13、14、18、19', () => {
    const all = Array.from({ length: 18 }, (_, i) => i + 3);
    expect(all.filter((n) => !canDraw(n))).toEqual([7, 9, 11, 13, 14, 18, 19]);
  });
  it('和「φ(n) 是 2 的次方」是同一張名單', () => {
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    for (let n = 3; n <= 600; n++) {
      let phi = 0;
      for (let k = 1; k <= n; k++) if (gcd(k, n) === 1) phi++;
      expect(canDraw(n), String(n)).toBe((phi & (phi - 1)) === 0);
    }
  });
  it('9 敗在 3 重複，14 敗在 7', () => {
    expect(parts(9).map((x) => x.why)).toEqual(['ok', 'twice']);
    expect(parts(14).map((x) => x.why)).toEqual(['ok', 'no']);
    expect(KNOWN).toEqual([3, 5, 17, 257, 65537]);
  });
  it('Richmond 的畫法真的落在第 3 和第 5 個角', () => {
    const { P3, P5, N3, N5, E, F, J, K, span } = seventeen();
    for (const [got, i] of [[P3, 3], [P5, 5]] as const) corner(17, i).forEach((v, k) => expect(Math.abs(got[k]! - v)).toBeLessThan(1e-12));
    // 作圖題的條件：角 OJE 是角 OJA 的四分之一，角 EJF 是 45°，K 看 A 和 F 是直角
    const angle = (x: number) => Math.atan2(x, J[1]);
    expect(angle(E[0])).toBeCloseTo(angle(1) / 4, 12);
    expect(angle(E[0]) - angle(F[0])).toBeCloseTo(Math.PI / 4, 12);
    expect((1 - K[0]) * (F[0] - K[0]) + K[1] * K[1]).toBeCloseTo(0, 12);
    expect((N3[0] + N5[0]) / 2).toBeCloseTo(E[0], 12);
    expect(span).toBeCloseTo(2 * Math.sin((Math.PI * 3) / 17), 12);
  });
  it('一次跨三個角，17 步剛好踩滿再回到 A', () => {
    expect(new Set(WALK.slice(0, 17)).size).toBe(17);
    expect(WALK[17]).toBe(0);
  });
});
