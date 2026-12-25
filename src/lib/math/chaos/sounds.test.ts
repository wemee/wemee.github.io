import { afterEach, expect, test, vi } from 'vitest';
import { sound } from '@/lib/kit';
import { createRattle, heardOf, padSound, softOf } from './sounds';

afterEach(() => vi.restoreAllMocks());

test('越擲越快：聽到的越密、越輕，一秒最多十幾下', () => {
  const rates = [1, 3, 6, 20, 100, 600, 2200];
  for (let i = 1; i < rates.length; i++) {
    expect(heardOf(rates[i])).toBeGreaterThan(heardOf(rates[i - 1]));
    expect(softOf(rates[i])).toBeLessThanOrEqual(softOf(rates[i - 1]));
  }
  expect(heardOf(2200)).toBeLessThan(17);
  expect(softOf(2200)).toBeLessThan(0.2);
});

test('擲到底按住十秒，平均下來不超過那個密度', () => {
  const tone = vi.spyOn(sound, 'tone');
  const rattle = createRattle();
  for (let i = 0; i < 600; i++) rattle(1 / 60, 2200);
  expect(tone.mock.calls.length / 10).toBeGreaterThan(11);
  expect(tone.mock.calls.length / 10).toBeLessThan(18);
});

test('三個角三個音', () => {
  const pluck = vi.spyOn(sound, 'pluck');
  for (const corner of [0, 1, 2]) padSound(corner);
  expect(new Set(pluck.mock.calls.map(([note]) => note)).size).toBe(3);
});
