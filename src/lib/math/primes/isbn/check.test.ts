import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { blindSpots, edit, holes, makeBook, parse, reissue, rest, swapHoles } from './check';

const rng = createRng(11);
const random = () => rng.int(0, 999999) / 1e6;

describe('除數的洞', () => {
  it.each([[9, 22, 75], [10, 17, 40], [11, 0, 0], [12, 16, 64], [13, 0, 0]])('除以 %i：改一碼漏 %i，對調漏 %i', (m, one, swap) => {
    expect(holes(m)).toHaveLength(one);
    expect(swapHoles(m)).toBe(swap);
  });

  it('每個洞都真的放行', () => {
    for (const m of [9, 10, 12]) for (const { at, diff } of holes(m)) {
      const book = makeBook(10, m, random, { at, digit: 0 });
      const bad = [...book];
      bad[at] = diff;
      expect(rest(book, m)).toBe(0);
      expect(rest(bad, m)).toBe(0);
    }
  });
});

describe('新店員', () => {
  it('改一碼一定抓到，相鄰對調只漏差 5 的', () => {
    for (let n = 0; n < 40; n++) {
      const book = makeBook(13, 10, random);
      expect(rest(book, 10)).toBe(0);
      expect(blindSpots(book).length).toBeGreaterThan(0);
      for (let i = 0; i < 13; i++) for (let d = 0; d < 10; d++) {
        if (d === book[i]) continue;
        const bad = [...book];
        bad[i] = d;
        expect(rest(bad, 10)).not.toBe(0);
      }
      for (let i = 0; i < 12; i++) {
        const bad = [...book];
        [bad[i], bad[i + 1]] = [bad[i + 1]!, bad[i]!];
        if (bad[i] !== book[i]) expect(rest(bad, 10) === 0).toBe(blindSpots(book).includes(i));
      }
    }
  });
});

describe('書號', () => {
  it('收全形、連字號、X', () => {
    expect(parse('ＩＳＢＮ ０-３０６-４０６１５-２')).toEqual([0, 3, 0, 6, 4, 0, 6, 1, 5, 2]);
    expect(parse('080442957X')?.at(-1)).toBe(10);
    expect(parse('978-0-306-40615-7')).toHaveLength(13);
    expect(parse('12345')).toBeNull();
    expect(parse('X123456789')).toBeNull();
    expect(rest(parse('0306406152')!, 11)).toBe(0);
    expect(rest(parse('9780306406157')!, 10)).toBe(0);
  });
  it('重配最後一碼：只有 11 會寫 X', () => {
    for (let n = 0; n < 200; n++) for (const m of [9, 10, 11, 12, 13]) {
      const book = reissue(makeBook(10, 11, random), m);
      expect(rest(book, m)).toBe(0);
      expect(book[9]).toBeLessThanOrEqual(m === 11 ? 10 : 9);
    }
  });
  it('認得出改了什麼', () => {
    expect(edit([1, 2, 3], [1, 2, 3]).type).toBe('same');
    expect(edit([1, 2, 3], [1, 5, 3])).toEqual({ type: 'one', at: 1, from: 2, to: 5 });
    expect(edit([1, 2, 3], [3, 2, 1])).toEqual({ type: 'swap', a: 0, b: 2 });
    expect(edit([1, 2, 3], [2, 3, 1]).type).toBe('many');
  });
});
