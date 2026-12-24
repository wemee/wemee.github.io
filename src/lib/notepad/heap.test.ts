import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { createHeap, SPOTS } from './heap';

const fill = (n: number) => {
  const heap = createHeap<number>();
  for (let i = 1; i <= n; i++) heap.add(i);
  return heap;
};
const everything = (heap: ReturnType<typeof fill>) => [...heap.spots, ...heap.under].sort((a, b) => a - b);

describe('桌角的紙團', () => {
  it('揉到第 6 張，第 1 張只是被壓住，沒有不見', () => {
    const heap = fill(6);
    expect(heap.spots).toEqual([6, 2, 3, 4, 5]);
    expect(heap.under).toEqual([1]);
    expect(heap.all()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('攤平一團，剛被壓住的就補上來，其他的不動', () => {
    const heap = fill(7);
    expect(heap.take(4)).toBe(true);
    expect(heap.spots).toEqual([6, 7, 3, 2, 5]);
    expect(heap.under).toEqual([1]);
  });

  it('底下沒有了，最上面那團滾下來補位，不會有一團浮在半空中', () => {
    const heap = fill(4);
    heap.take(2);
    expect(heap.spots).toEqual([1, 4, 3]);
    heap.take(3);
    expect(heap.spots).toEqual([1, 4]);
  });

  it('一直翻，每一團都會輪到', () => {
    const heap = fill(13);
    const seen = new Set(heap.spots);
    for (let i = 0; i < 3; i++) {
      heap.dig();
      heap.spots.forEach((n) => seen.add(n));
    }
    expect(seen.size).toBe(13);
    expect(everything(heap)).toEqual(heap.all());
  });

  it('底下只有兩團時翻一下，兩團都上來，桌角還是滿的', () => {
    const heap = fill(7);
    heap.dig();
    expect(heap.spots).toEqual([2, 1, 3, 4, 5]);
    expect(heap.under).toEqual([6, 7]);
    heap.dig();
    expect(heap.spots).toEqual([2, 1, 7, 6, 5]);
  });

  it('底下沒有的時候翻，什麼都不會變', () => {
    const heap = fill(3);
    heap.dig();
    expect(heap.spots).toEqual([1, 2, 3]);
  });

  it('同一團不能拿兩次', () => {
    const heap = fill(2);
    heap.take(1);
    expect(heap.take(1)).toBe(false);
    expect(everything(heap)).toEqual([2]);
  });

  it('亂揉、亂翻、亂攤平一萬次，一團都不會少，也不會多', () => {
    const rng = createRng('heap');
    const heap = createHeap<number>();
    const mine = new Set<number>();
    for (let i = 0; i < 10_000; i++) {
      const dice = rng.next();
      if (dice < 0.5) {
        heap.add(i);
        mine.add(i);
      } else if (dice < 0.6) heap.dig();
      else if (mine.size) {
        const from = heap.under.length && dice < 0.65 ? heap.under : heap.spots;
        const pick = from[rng.int(0, from.length - 1)];
        expect(heap.take(pick)).toBe(true);
        mine.delete(pick);
      }
      if (i % 50 === 0) expect(everything(heap)).toEqual([...mine]);
      expect(heap.spots.length).toBe(Math.min(SPOTS, mine.size));
    }
  });
});
