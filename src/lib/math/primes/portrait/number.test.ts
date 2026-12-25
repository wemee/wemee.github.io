import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { isPrime } from '../../numbers/prime';
import { ALIKE, CELLS, SIDE, apply, guesses, toDigits, type Guess } from './number';
import { FIRST, stencil } from './pictures';

const seeded = (seed: number) => { const rng = createRng(seed); return () => rng.next(); };
const draw = (on: (x: number, y: number) => boolean) => Array.from({ length: CELLS }, (_, i) => on(i % SIDE, Math.floor(i / SIDE)));
const run = (digits: string, seed: number): Guess[] => [...guesses(digits, seeded(seed))];
const tens = (n: bigint) => [...String(n)].reduce((a, d) => a + Number(d), 0);

describe('把圖變成質數', () => {
  it('門牌 181 只用 1 和 8，自己也是質數', () => {
    expect(isPrime(181n)).toBe('sure');
    expect(Object.keys(ALIKE).join('')).toBe('18');
  });

  it('400 位的數平均每 921 個有一個質數；位數變兩倍，平均也只是多猜一倍', () => {
    expect(Math.round(CELLS * Math.LN10)).toBe(921);
  });

  it('每一次猜都說得準：被誰分掉的、認真算才知道不是的、最後中的', () => {
    const digits = toDigits(FIRST), list = run(digits, 7);
    list.forEach(({ changes, by }, i) => {
      const n = BigInt(apply(digits, changes));
      expect(tens(n) % 3).not.toBe(0);
      expect('1379').toContain(String(n).at(-1));
      for (const { at, to } of changes) expect(ALIKE[digits[at]!]).toContain(to);
      if (by > 0) expect(n % BigInt(by)).toBe(0n);
      expect(by === 0).toBe(i === list.length - 1);
    });
    for (const { changes } of list.filter((g) => g.by < 0).slice(0, 5)) expect(isPrime(BigInt(apply(digits, changes)))).toBe('no');
    const last = BigInt(apply(digits, list.at(-1)!.changes));
    expect(String(last)).toHaveLength(CELLS);
    expect(isPrime(last)).toBe('likely');
  });

  it('開場那張一定只要改一格：原本不是質數，改一格的裡面真的有質數', () => {
    const digits = toDigits(FIRST);
    expect(isPrime(BigInt(digits))).toBe('no');
    // 一格的全部試完才會改兩格，所以中過一次就代表永遠夠
    expect(run(digits, 1).at(-1)!.changes).toHaveLength(1);
  });

  it('空白、只點幾格、全亮、右下角是亮的，也都找得到，改兩格就夠', () => {
    for (const few of [0, 5]) {
      const { by, changes } = run(toDigits(draw((x, y) => y === 9 && x < few)), 1).at(-1)!;
      expect(by).toBe(0);
      expect(changes.length).toBeLessThan(3);
    }
    for (const picture of [draw(() => true), draw((x, y) => x + y > 30)]) {
      const digits = toDigits(picture), { by, changes } = run(digits, 1).at(-1)!;
      expect(by).toBe(0);
      expect(changes.some((c) => c.at === CELLS - 1)).toBe(true);
      expect(changes).toHaveLength(2);
    }
  });
});

describe('一個字變成點陣', () => {
  it('放到最大、四邊留一格暗的', () => {
    const size = 100, ink = new Uint8Array(size * size);
    for (let y = 30; y < 60; y++) for (let x = 10; x < 40; x++) ink[y * size + x] = 255;
    const lit = stencil(ink, size);
    expect(lit).toEqual(draw((x, y) => x > 0 && y > 0 && x < SIDE - 1 && y < SIDE - 1));
  });
  it('什麼都沒寫就是一片暗', () => expect(stencil(new Uint8Array(100), 10)).not.toContain(true));
});
