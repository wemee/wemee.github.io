import { describe, expect, it } from 'vitest';
import { floodMap, reach, reachAt, type Box } from './flood';
import { makeLayout } from './layout';

/** [寬, 高, 桌面高, 導覽列右半段有多寬, 導覽列多高]，實際量的。輸了以後這一段的字會反白 */
const WIDE = [
  [667, 375, 122, 296, 48], [844, 390, 122, 296, 48], [932, 430, 122, 296, 48],
  [900, 700, 196, 377, 52], [1024, 768, 196, 377, 52], [1100, 800, 196, 377, 52], [1200, 800, 196, 377, 52],
  [1280, 800, 196, 377, 52], [1366, 768, 196, 377, 52], [1440, 900, 196, 400, 52], [1920, 1080, 196, 420, 52], [2560, 1300, 196, 420, 52],
] as const;
const TALL = [[360, 640], [360, 800], [390, 844], [430, 932], [768, 1024], [1024, 1366]] as const;

/** 整塊都濕透了：不只沾到毛邊 */
function soaked(at: (x: number, y: number) => number, b: Box, by: number): number {
  let driest = -Infinity;
  for (let x = b.x; x <= b.x + b.w; x += 2) for (let y = b.y; y <= b.y + b.h; y += 2) driest = Math.max(driest, at(x, y));
  return by - driest;
}

describe('輸了以後反白的字，一定都在墨裡', () => {
  for (const [w, h, desk, nav, bar] of WIDE) {
    it(`手卷 ${w}×${h}：導覽列右半段和靜音鈕`, () => {
      const l = makeLayout(w, h, desk);
      const soak: Box[] = [{ x: w - nav, y: 0, w: nav - 16, h: bar }, { x: w - 76, y: bar, w: 48, h: 48 }];
      const at = floodMap(l, soak);
      for (const b of soak) {
        expect(soaked(at, b, reach(l.tall))).toBeGreaterThan(0.05);
        // 字在 1.7 秒反白完，墨那時候要已經到了
        expect(soaked(at, b, reachAt(l.tall, 1.7))).toBeGreaterThan(0);
      }
      // 左半邊留給畫和題字，墨不能淹過去
      expect(at(w * 0.3, 30)).toBeGreaterThan(reach(l.tall) + 0.05);
    });
  }

  for (const [w, h] of TALL) {
    it(`立軸 ${w}×${h}：整條導覽列、靜音鈕、左上的題字`, () => {
      const l = makeLayout(w, h, w > 860 ? 196 : 238);
      const soak: Box[] = [{ x: 0, y: 0, w, h: 52 }, { x: w - 76, y: 54, w: 56, h: 48 }];
      const at = floodMap(l, soak);
      const title: Box = w > 860 ? { x: 40, y: 66, w: 116, h: 232 } : { x: 14, y: 60, w: 68, h: 136 };
      for (const b of [...soak, title]) expect(soaked(at, b, reach(l.tall))).toBeGreaterThan(0.05);
    });
  }
});
