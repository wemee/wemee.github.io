import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { resultOf } from './blocks';
import { leanText, nagUntilThree } from './under';

describe('凹到連三個', () => {
  const rng = createRng(9);
  const runs = Array.from({ length: 20000 }, () => nagUntilThree(() => resultOf(rng.chance(0.5), rng.chance(0.5))));
  it('一定剛好停在第一次連三個聖筊', () => {
    for (const run of runs.slice(0, 500)) {
      const marks = run.map((r) => (r === 'sheng' ? 'S' : '-')).join('');
      expect(marks.indexOf('SSS')).toBe(marks.length - 3);
    }
  });
  it('平均 14 次', () => {
    // 變異數 142，兩萬輪平均的標準差約 0.084
    expect(Math.abs(runs.reduce((a, r) => a + r.length, 0) / runs.length - 14)).toBeLessThan(0.084 * 4);
  });
});

it('把筊弄歪的說明和數字對得上', () => {
  expect(leanText(0.5)).toContain('剛好一半');
  // 科展那副：2 × 0.471 × 0.529 = 49.83%
  expect(leanText(0.471)).toContain('少了 0.17 個百分點');
  expect(leanText(0.4)).toContain('將近一半');
  expect(leanText(0.8)).toContain('十次有 8 次翻平');
  expect(leanText(0.2)).toContain('十次有 8 次翻凸');
});
