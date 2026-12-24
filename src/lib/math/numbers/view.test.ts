import { describe, expect, it } from 'vitest';
import { answersMany, answersOne, digits, divisorsHTML, ladderSums, pairHTML, sharesHTML } from './view';
import type { Job } from './jobs';
import { factor } from './prime';

const job = (n: bigint, more: Partial<Job> = {}): Job => ({ n, state: 'done', factors: factor(n), rest: 1n, sure: true, curves: 0, started: 0, ...more });
const text = (html = '') => html.replace(/<[^>]+>/g, '');

describe('答案怎麼寫', () => {
  it('撇是 CSS 畫的，複製出來是乾淨的數字；每一段都接得回去', () => {
    for (const n of [0n, 999n, 1000n, 17280n, -17280n, 6864797660130609714981n]) expect(text(digits(n)).replace('−', '-')).toBe(String(n));
    expect(digits(17280n)).toBe('<i class="k">17</i><wbr>280');
  });
  it('1920 和 1080', () => {
    const [g, l] = answersMany([1920n, 1080n]);
    expect([g.copy, g.small, l.copy]).toEqual(['120', '約分之後 16 : 9', '17280']);
  });
  it('有 0 的時候說得出為什麼', () => {
    const [g, l] = answersMany([0n, 12n]);
    expect([g.copy, l.copy, l.small]).toEqual(['12', '0', '0 的倍數只有 0']);
  });
  it('一個數：質數、合數、負的、1', () => {
    expect(answersOne(97n, job(97n))[0].value).toBe('是質數');
    expect(answersOne(360n, job(360n)).map((a) => a.copy)).toEqual([undefined, '360 = 2^3 × 3^2 × 5']);
    expect(answersOne(-12n, job(12n))[1].copy).toBe('-12 = -1 × 2^2 × 3');
    expect(answersOne(1n, job(1n))[0].value).toBe('不是質數');
  });
  it('太大、沒辦法確定的質數，不會說成確定', () => {
    const n = 2n ** 127n - 1n;
    expect(answersOne(n, job(n, { factors: [{ prime: n, power: 1 }], sure: false }))[0].value).toBe('幾乎一定是質數');
  });
  it('還在拆的時候不給複製，也看得出剩多少', () => {
    const split = answersOne(10n, job(10n, { state: 'running', factors: [{ prime: 2n, power: 1 }], rest: 10n ** 40n + 1n }))[1];
    expect(split.copy).toBeUndefined();
    expect(split.busy).toBe(true);
    expect(text(split.value)).toContain('還有 41 位數沒拆開');
  });
  it('答案長到要捲的時候，說有幾位', () => {
    const [g, l] = answersMany([10n ** 30n, 10n ** 30n * 7n, 10n ** 30n + 1n]);
    expect([g.small, l.small]).toEqual(['沒有大家都有的質因數', '61 位數']);
  });
  it('太多個數就寫成質因數的算式；寫不下的質數只說還有幾個', () => {
    const ns = [12n, 24n, 36n, 1234567890n];
    const say = (most?: number) => text(sharesHTML(ns, ns.map((n) => factor(n)), most));
    expect(say()).toContain('大家都有的2×3');
    expect(say()).toContain('誰最多就用誰的2324 的×3236 的×5第 4 個的×3607第 4 個的×3803第 4 個的');
    expect(say(2)).toContain('× ⋯ 還有 3 個質數');
  });
  it('短除法底下兩行，和因數清單', () => {
    expect(ladderSums([12n, 18n, 30n])).toEqual({ common: '2 × 3 = 6', all: '2 × 3 × 2 × 3 × 5 = 180' });
    expect(text(divisorsHTML(job(12n)))).toBe('因數有 6 個：1、2、3、4、6、12');
  });
  it('兩個數：公因數、公倍數兩行一直都在，互質的時候也是兩行', () => {
    const lines = (a: bigint, b: bigint) => [...pairHTML([a, b]).matchAll(/data-sum="(\w+)">([^<]*)/g)].map((m) => [m[1], m[2]]);
    expect(lines(1920n, 1080n)).toEqual([['common', '2 × 2 × 2 × 3 × 5 = 120'], ['all', '2 × 2 × 2 × 3 × 5 × 16 × 9 = 17280']]);
    expect(lines(9n, 8n)).toEqual([['common', '1'], ['all', '9 × 8 = 72']]);
    expect(lines(-1n, 5n)[1][1]).toBe('1 × 5 = 5');
    expect(lines(123456789n, 36n)).toEqual([]);
  });
});
