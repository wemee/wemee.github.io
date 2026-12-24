import { describe, expect, it, vi } from 'vitest';
import { steady } from './steady';

describe('畫壞一幀', () => {
  it('不會往外拋、畫布會復原、下一幀照畫，同一個錯只印一次', () => {
    const base = { a: 2 };
    const ctx = { getTransform: () => base, setTransform: vi.fn(), reset: vi.fn() } as unknown as CanvasRenderingContext2D;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    const drawn: number[] = [];
    const render = steady(ctx, (frame: number) => {
      if (broken) throw new RangeError('半徑是負的');
      drawn.push(frame);
    });
    render(1);
    render(2);
    broken = false;
    render(3);
    expect(drawn).toEqual([3]);
    expect(ctx.reset).toHaveBeenCalledTimes(2);
    expect(ctx.setTransform).toHaveBeenLastCalledWith(base);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});
