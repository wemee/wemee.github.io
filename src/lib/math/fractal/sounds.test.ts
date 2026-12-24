import { afterEach, expect, test, vi } from 'vitest';
import { sound } from '@/lib/kit';
import { DOODLES, strokeOf } from './doodles';
import { Show } from './show';
import { createCrumble, grainOf } from './sounds';

afterEach(() => vi.restoreAllMocks());

const ROOM = { x: [-10, 10], y: [-7, 7] } as const;

test('一代比一代碎：粒數變多，每粒更短、更高、更輕', () => {
  for (let n = 3; n <= 10; n++) {
    const [a, b] = [grainOf(n - 1, 4), grainOf(n, 4)];
    expect(b.count).toBeGreaterThanOrEqual(a.count);
    expect(b.release).toBeLessThan(a.release);
    expect(b.freq).toBeGreaterThanOrEqual(a.freq);
    expect(b.gain).toBeLessThan(a.gain);
  }
});

test('從頭長到好：貼幾份響幾聲，一格最多一聲，長好就安靜', () => {
  const noise = vi.spyOn(sound, 'noise');
  for (const doodle of DOODLES) {
    noise.mockClear();
    const show = new Show(strokeOf(doodle), { ring: false, rooms: [ROOM as any], detail: { tiny: 0.03, cap: 20_000 } });
    const crumble = createCrumble();
    let copies = 0;
    for (let i = 0; i < 2000 && show.phase !== 'done'; i++) {
      const before = noise.mock.calls.length;
      show.step(1 / 60);
      crumble(show);
      expect(noise.mock.calls.length - before).toBeLessThanOrEqual(1);
      if (show.phase === 'copy') copies = noise.mock.calls.length;
    }
    expect(copies).toBe(show.pieces);
    const total = noise.mock.calls.length;
    expect(total).toBeGreaterThan(show.pieces);
    expect(total).toBeLessThan(110);
    crumble(show);
    expect(noise.mock.calls.length).toBe(total);
  }
});
