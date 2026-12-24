/** 走近看的色階：開多大都看得出深淺，圖例不擠在一起。 */
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { DIGGER_IDS, digAll } from './diggers';
import { pour } from './maze';
import { deepest, ownDeepest, scaleMarks } from './plot';

const DIG = (id: (typeof DIGGER_IDS)[number], size: number) => digAll(id, size, size, { rng: createRng(`${id} ${size}`) }).maze;

describe('走近看的色階', () => {
  it('28 格的時候和十塊地同一把尺，差不到兩成', () => {
    for (const id of DIGGER_IDS) expect(ownDeepest(DIG(id, 28)) / deepest(28), id).toBeGreaterThan(0.8);
  });

  it('開到 100、150，最遠那格也走到色階的三分之一以後；照格數上色的話路短的都做不到', () => {
    for (const size of [100, 150]) for (const id of DIGGER_IDS) {
      const maze = DIG(id, size);
      const { reach } = pour(maze, 0);
      expect(Math.sqrt(reach / ownDeepest(maze)), `${id} ${size}`).toBeGreaterThan(0.33);
      if (id === 'prim') expect(Math.sqrt(reach / deepest(size))).toBeLessThan(0.27);
    }
  });
});

describe('圖例的刻度', () => {
  it('十塊地那把和原本一樣', () => expect(scaleMarks(deepest(28))).toEqual([0, 10, 50, 100, 200, 300]));
  it('從最小到最大都有兩個以上，而且不擠', () => {
    for (let deep = 10.5; deep < deepest(150); deep *= 1.07) {
      const marks = scaleMarks(deep);
      expect(marks.length, `${deep}`).toBeGreaterThanOrEqual(2);
      marks.slice(1).forEach((d, i) => expect(Math.sqrt(d / deep) - Math.sqrt(marks[i] / deep)).toBeGreaterThan(0.13));
    }
  });
});
