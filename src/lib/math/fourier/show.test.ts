import { describe, expect, it } from 'vitest';
import type { Pt } from '../paper/pen';
import { chainOf } from './circles';
import { DOODLES, fitInto } from './doodles';
import { countAt, edgeAt, rowOf } from './draw';
import { loopOf } from './path';
import { Show, guessLaps, remark } from './show';
import { big, passed, reach, wind } from './wind';

const cat = chainOf(loopOf(fitInto(DOODLES[0], { x: [-8, 9.5], y: [-7.9, 7.9] })));
const run = (show: Show, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) show.step(1 / 60);
};

describe('打草稿', () => {
  it('從 1 個圓開始，每一圈都比上一圈像，最後一模一樣', () => {
    const seen: number[] = [];
    const show = new Show(cat, undefined, 0.1);
    let at = '';
    for (let i = 0; i < 60 * 30 && show.phase !== 'done'; i++) {
      show.step(1 / 60);
      const key = `${show.phase}${show.k}`;
      if (show.phase === 'lap' && key !== at) seen.push(show.k);
      at = key;
    }
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)).toBe(show.full);
    seen.forEach((k, i) => i && expect(cat.wrong[k]).toBeLessThan(cat.wrong[seen[i - 1]]));
    expect(show.ghosts).toHaveLength(seen.length - 1);
    expect(remark(show)).toBe('一模一樣');
  });

  it('不到 14 秒描完；貓耳朵在一半以前就冒出來（夠像）', () => {
    const show = new Show(cat, undefined, 0.1);
    run(show, 14);
    expect(show.phase).toBe('done');
    expect(show.need).toBeLessThan(20);
  });

  it('拖黃點：圓跟著變少，草稿擦掉；拉超過也不會壞', () => {
    const show = new Show(cat, undefined, 0.1);
    run(show, 3);
    show.use(4.5);
    run(show, 1);
    expect(show.phase).toBe('done');
    expect(show.k).toBe(4.5);
    expect(show.trace.k).toBe(4.5);
    expect(show.ghosts).toHaveLength(0);
    show.use(9999);
    run(show, 1);
    expect(show.k).toBe(show.full);
  });

  it('朋友喊「我知道了」：直接跳到最後一圈', () => {
    const show = new Show(cat, guessLaps(cat), 0.1);
    run(show, 5);
    expect(show.k).toBeLessThan(6);
    show.hurry();
    run(show, 1.2);
    expect(show.k).toBe(show.full);
    expect(show.phase).toBe('lap');
    run(show, 5);
    expect(show.phase).toBe('done');
  });
});

it('圓用到上限還是差一點，就不說一模一樣', () => {
  const zigzag: Pt[] = Array.from({ length: 36 }, (_, i) => [i / 2.5 - 7, i % 2 ? 4 : -4]);
  const show = new Show(chainOf(loopOf([zigzag])));
  show.finish();
  expect(show.need).toBeGreaterThan(30);
  expect(remark(show)).toBe('幾乎一樣');
});

describe('排隊的圓', () => {
  it('黃點的位置和圓數互相換得回來，而且排得進那個寬度', () => {
    for (const width of [350, 820]) {
      const row = rowOf(cat.circles.slice(0, 60), { x: 20, width, y: 0, r: 30 });
      expect(row.edge.at(-1)! - row.edge[0]).toBeLessThanOrEqual(width + 7);
      for (const k of [0, 1, 2.5, 13, 41.25, 60]) expect(countAt(row, edgeAt(row, k))).toBeCloseTo(k, 6);
    }
  });
});

describe('把紙反方向轉 k 圈', () => {
  it('重心剛好就是那個圓：大小和起點都對', () => {
    for (const k of [-3, -2, -1, 1, 2, 5]) {
      const c = cat.circles.find((v) => v.f === k)!;
      const { mean } = wind(cat.loop, cat.center, k);
      expect(mean[0]).toBeCloseTo(c.re, 9);
      expect(mean[1]).toBeCloseTo(c.im, 9);
    }
  });

  it('沒有轉的時候，重心在正中間', () => {
    const { mean, points } = wind(cat.loop, cat.center, 0);
    expect(Math.hypot(...mean)).toBeLessThan(1e-9);
    expect(points).toHaveLength(cat.loop.points.length);
  });
});

describe('第二張紙的那條線', () => {
  it('路過的格子一格不漏，出發的那格不算，原地放手才算', () => {
    expect(passed(0, 3.4)).toEqual([1, 2, 3]);
    expect(passed(2.5, -1)).toEqual([2, 1, 0, -1]);
    expect(passed(1, 1.4)).toEqual([]);
    expect(passed(1, 0.6)).toEqual([]);
    expect(passed(1, 1)).toEqual([1]);
    expect(passed(1.4, 1.4)).toEqual([]);
  });

  it('不管怎麼畫，最大的那個圓一定轉得到，也一定算「跑很遠」', () => {
    // 一直繞圈圈 14 圈；一堆短直線，每個圓都不大
    const coil: Pt[] = Array.from({ length: 700 }, (_, i) => [4 * Math.cos((i / 50) * 2 * Math.PI), 4 * Math.sin((i / 50) * 2 * Math.PI) + i / 900]);
    const rain = Array.from({ length: 24 }, (_, i): Pt[] => [[(i % 6) - 3, 3 - Math.floor(i / 6) * 2], [(i % 6) - 3, 1.6 - Math.floor(i / 6) * 2]]);
    for (const chain of [cat, chainOf(loopOf([coil])), chainOf(loopOf(rain))]) {
      const [{ f, r }] = chain.circles;
      expect(Math.abs(f)).toBeLessThanOrEqual(reach(chain));
      expect(r).toBeGreaterThanOrEqual(big(chain));
    }
    expect(reach(cat)).toBe(10);
    expect(reach(chainOf(loopOf([coil])))).toBeGreaterThan(10);
  });
});

it('每張示範圖都放得進手機的紙', () => {
  for (const doodle of DOODLES) {
    const all: Pt[] = fitInto(doodle, { x: [-5, 5], y: [-4.9, 4.9] }).flat();
    expect(Math.max(...all.map(([x]) => Math.abs(x)))).toBeLessThanOrEqual(5.01);
    expect(Math.max(...all.map(([, y]) => Math.abs(y)))).toBeLessThanOrEqual(4.91);
  }
});
