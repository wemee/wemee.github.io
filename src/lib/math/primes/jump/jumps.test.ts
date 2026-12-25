import { describe, expect, it } from 'vitest';
import { END, primesUpTo, spell, isPrime } from '../numbers';
import { backHit, chain, nextDead, parseNumber, reach } from './jumps';

const starts = Array.from({ length: END }, (_, i) => i + 1).filter(isPrime);

describe('每步多兩格', () => {
  it('41 連亮 40 盞，第 40 跳落在 1681', () => {
    const { spots, dead } = chain('add', 41);
    expect(spots.slice(0, 4)).toEqual([41, 43, 47, 53]);
    expect(spots).toHaveLength(40);
    expect(dead).toBe(1681);
    expect(spell(dead)).toBe('41 × 41');
  });
  it('其他起點的盞數', () => {
    expect([17, 11, 5, 3].map((s) => chain('add', s).spots.length)).toEqual([16, 10, 4, 2]);
  });
  it('路上的起點：跳到自己平方才破功的只有六個，其餘最多 8 盞', () => {
    expect(starts).toHaveLength(primesUpTo(END));
    const all = starts.map((s) => ({ s, ...chain('add', s) }));
    expect(all.filter((c) => c.dead === c.s * c.s).map((c) => c.s)).toEqual([2, 3, 5, 11, 17, 41]);
    const rest = all.filter((c) => ![41, 17, 11].includes(c.s));
    expect(Math.max(...rest.map((c) => c.spots.length))).toBe(8);
    expect(rest.filter((c) => c.spots.length === 8).map((c) => c.s)).toEqual([21557, 26681]);
  });
});

describe('兩倍加一', () => {
  it('89 亮六盞，停在 5759', () => {
    expect(chain('double', 89)).toEqual({ spots: [89, 179, 359, 719, 1439, 2879], dead: 5759 });
    expect(spell(5759)).toBe('13 × 443');
  });
  it('路上亮得到六盞的只有 89 和 63419；1122659 有七盞', () => {
    expect(starts.filter((s) => chain('double', s).spots.length >= 6)).toEqual([89, 63419]);
    expect(chain('double', 1122659).spots.length).toBeGreaterThanOrEqual(7);
  });
});

describe('往回找燈', () => {
  it('示範用的 35 要試三次，原地有燈的回 0', () => {
    expect(backHit(35)).toBe(3);
    expect(backHit(37)).toBe(0);
  });
  it('路上只有 5777 和 5993 踩空', () => {
    expect(nextDead(3, END)).toBe(5777);
    expect(nextDead(5779, END)).toBe(5993);
    expect(nextDead(5995, END)).toBeNull();
  });
  it('5777 有 53 種往回跳', () => {
    expect(reach(5777)).toBe(53);
    expect(isPrime(5777)).toBe(false);
  });
});

it('全形數字也收', () => {
  expect(parseNumber('４１')).toBe(41);
  expect(parseNumber('1,122,659')).toBe(1122659);
  expect(parseNumber('abc')).toBeNull();
});
