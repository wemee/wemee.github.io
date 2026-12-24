import { afterEach, expect, test, vi } from 'vitest';
import { sound } from '@/lib/kit';
import { sand, sandOf } from './sounds';

afterEach(() => vi.restoreAllMocks());

test('灑得多就密、就響；快灑滿就稀、就輕', () => {
  const [few, many] = [sandOf(60_000, 0), sandOf(300_000, 0)];
  expect(many.gap).toBeLessThan(few.gap);
  expect(many.gain).toBeGreaterThan(few.gain);
  const late = sandOf(300_000, 0.9);
  expect(late.gap).toBeGreaterThan(many.gap);
  expect(late.gain).toBeLessThan(many.gain);
  expect(many.gain).toBeLessThan(0.04);
});

test('灑滿就不響，手拖著的時候小聲一點', () => {
  const noise = vi.spyOn(sound, 'noise');
  sand(300_000, 1, false);
  expect(noise).not.toHaveBeenCalled();
  sand(300_000, 0, false);
  sand(300_000, 0, true);
  const [loud, quiet] = noise.mock.calls.map(([o]) => o!.gain!);
  expect(quiet).toBeLessThan(loud);
});
