import { expect, it } from 'vitest';
import { toss } from './coin';

it('換 31 批銅板：挑最高分平均七成一，拆開測試集還是五成', () => {
  const runs = Array.from({ length: 31 }, (_, s) => toss(s)).map(({ tries, best }) => tries[best[99]]);
  const mean = (k: 'cv' | 'test') => runs.reduce((a, r) => a + r[k], 0) / runs.length;
  console.log(`驗證 ${mean('cv').toFixed(3)}，測試 ${mean('test').toFixed(3)}`, runs.map((r) => `${r.cv.toFixed(2)}/${r.test}`).join(' '));
  expect(mean('cv')).toBeCloseTo(0.71, 1);
  expect(Math.abs(mean('test') - 0.5)).toBeLessThan(0.05);
});
