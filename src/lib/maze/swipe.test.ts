import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { E, N, S, W, dx, dy, type Dir } from './maze';
import { createSwipe } from './swipe';

/** 從 (0,0) 開始，照著一串點滑過去，回傳觸發了哪些方向 */
function trace(points: [number, number][]): Dir[] {
  const got: Dir[] = [];
  const swipe = createSwipe((d) => got.push(d));
  swipe.start(0, 0);
  for (const [x, y] of points) swipe.move(x, y);
  return got;
}
const line = (from: [number, number], to: [number, number], n = 8): [number, number][] =>
  Array.from({ length: n }, (_, i) => [0, 1].map((k) => from[k] + ((to[k] - from[k]) * (i + 1)) / n) as [number, number]);

describe('滑一下只算一次', () => {
  it('60～120px，四個方向，歪著滑、拇指畫弧、手會抖，都剛好一次', () => {
    const rng = createRng('swipe');
    for (const d of [N, E, S, W]) for (const length of [40, 60, 80, 100, 120, 200]) for (let i = 0; i < 60; i++) {
      const tilt = rng.range(-0.5, 0.5); // 開頭歪到 28 度
      const arc = rng.range(-0.5, 0.5); // 一路再彎 28 度
      const frames = rng.int(3, 14);
      let x = 0, y = 0;
      const points = Array.from({ length: frames }, (_, k): [number, number] => {
        // 兩個同向加起來超過 45 度就真的是轉彎了，不拿來考
        const angle = Math.min(Math.max(tilt + (arc * (k + 1)) / frames, -0.75), 0.75);
        x += (Math.cos(angle) * length) / frames;
        y += (Math.sin(angle) * length) / frames;
        const jx = x + rng.range(-1.5, 1.5), jy = y + rng.range(-1.5, 1.5);
        return [dx(d) * jx - dy(d) * jy, dy(d) * jx + dx(d) * jy];
      });
      expect(trace(points), `${length}px 歪 ${tilt.toFixed(2)} 彎 ${arc.toFixed(2)}`).toEqual([d]);
    }
  });
  it('放開之前手指往回縮一點，不算掉頭', () => {
    expect(trace([...line([0, 0], [90, 0]), ...line([90, 0], [74, 3])])).toEqual([E]);
  });
  it('短短滑 24px 也算', () => {
    for (const d of [N, E, S, W]) expect(trace(line([0, 0], [dx(d) * 24, dy(d) * 24]))).toEqual([d]);
  });
  it('只是點一下、晃一下，不算', () => {
    expect(trace(line([0, 0], [9, 11]))).toEqual([]);
  });
});

describe('手指不放，換方向才算下一次', () => {
  it('右、下、右', () => {
    expect(trace([...line([0, 0], [70, 0]), ...line([70, 0], [74, 60]), ...line([74, 60], [130, 62])])).toEqual([E, S, E]);
  });
  it('滑過去再滑回來是掉頭', () => {
    expect(trace([...line([0, 0], [70, 0]), ...line([70, 0], [10, 4])])).toEqual([E, W]);
  });
  it('一口氣甩很快、中間只收到兩三個點，也一樣', () => {
    expect(trace([[60, 5], [120, 12]])).toEqual([E]);
    expect(trace([[60, 5], [64, 70]])).toEqual([E, S]);
  });
});
