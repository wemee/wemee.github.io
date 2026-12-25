import { describe, expect, it } from 'vitest';
import { END, isPrime, spell } from '../numbers';
import { LAMPS, RIGHT, along, bend, cellAt, columns, fakeLamps, put, run, spot, turnAt } from './path';

const at = (turn: number, p: number) => { const o = { x: 0, y: 0 }; put(bend(turn), p, o); return o; };

describe('路的形狀', () => {
  it('不折就是直路，折滿 90 度就是方螺旋，65,640 格一格不差', () => {
    expect(at(0, 65639)).toEqual({ x: 65639, y: 0 });
    const b = bend(RIGHT), o = { x: 0, y: 0 };
    let far = 0, wrong = 0;
    for (let p = 0; p < END; p++) { put(b, p, o); far = Math.max(far, Math.abs(o.x), Math.abs(o.y)); if (cellAt(o.x, o.y) !== p) wrong++; }
    expect(wrong).toBe(0);
    expect(far).toBe(128);
  });
  it('怎麼折，相鄰兩格都離得一樣近', () => {
    for (const t of [0, 0.1, 0.35, 0.8, 0.99, 1]) {
      const b = bend(turnAt(t)), a = { x: 0, y: 0 }, c = { x: 0, y: 0 };
      for (const p of [0, 1, 7, 500, 40000, 65000]) { put(b, p, a); put(b, p + 1, c); expect(Math.hypot(a.x - c.x, a.y - c.y)).toBeCloseTo(1, 6); }
    }
    expect(turnAt(0)).toBe(0);
    expect(turnAt(1)).toBe(RIGHT);
    expect(turnAt(0.9999)).toBeCloseTo(RIGHT, 3);
  });
});

describe('中間的數', () => {
  it('對角線上的數是 k × k + k + c', () => {
    for (let k = 0; k <= 60; k++) { const [x, y] = spot(k); expect(cellAt(x, y)).toBe(k * k + k); }
    expect([0, 1, 2, 3, 4].map((k) => along(41, k))).toEqual([41, 43, 47, 53, 61]);
  });
  it('41 連亮 40 盞，1681 是 41 × 41；1 到 41 裡沒有更長的', () => {
    expect(run(41)).toBe(40);
    expect(along(41, 39)).toBe(1601);
    expect(along(41, 40)).toBe(1681);
    expect(spell(1681)).toBe('41 × 41');
    expect([1, 2, 3, 5, 11, 17].map(run)).toEqual([0, 1, 2, 4, 10, 16]);
    for (let c = 1; c < 41; c++) expect(run(c)).toBeLessThan(17);
  });
});

describe('假燈', () => {
  const fake = fakeLamps();
  it('一樣多盞，都在奇數上，沒有重複，每一段也一樣多', () => {
    expect(LAMPS.length).toBe(6556);
    expect(fake.length).toBe(6556);
    expect(new Set(fake).size).toBe(6556);
    expect(fake.every((n) => n % 2 === 1 && n <= END)).toBe(true);
    const upTo = (a: Uint32Array, n: number) => a.filter((x) => x <= n).length;
    for (const n of [256, 2560, 25600]) expect(upTo(fake, n)).toBe(upTo(LAMPS, n));
  });
  it('41 那條對角線，假燈只會亮一部分', () => {
    const has = new Set(fake);
    const on = Array.from({ length: 40 }, (_, k) => along(41, k)).filter((n) => has.has(n)).length;
    expect(on).toBeGreaterThan(3);
    expect(on).toBeLessThan(25);
  });
});

describe('一圈幾格', () => {
  it('寬 6 用 2 行，10 和 12 用 4 行，30 用 8 行', () => {
    expect([6, 10, 12, 30].map((w) => columns(w).used)).toEqual([2, 4, 4, 8]);
    expect(columns(6).loners).toEqual([2, 3]);
    expect(columns(7).used).toBe(6);
  });
  it('2 到 40 裡，30 用掉的比例最低', () => {
    const rate = (w: number) => columns(w).used / w;
    for (let w = 2; w <= 40; w++) if (w !== 30) expect(rate(w)).toBeGreaterThan(rate(30));
    for (let w = 2; w < 30; w++) if (w % 6) expect(rate(w)).toBeGreaterThan(rate(6));
  });
  it('佔的行數就是和 w 沒有公因數的餘數', () => {
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    for (let w = 2; w <= 40; w++) expect(columns(w).used).toBe(Array.from({ length: w }, (_, i) => i + 1).filter((i) => gcd(i, w) === 1).length);
    expect(isPrime(2)).toBe(true);
  });
});
