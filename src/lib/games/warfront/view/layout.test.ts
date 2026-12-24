import { describe, expect, it } from 'vitest';
import { KINDS } from '../core';
import { makeLayout, smokeHead } from './layout';

/** [寬, 高, 桌面高, 難度那一排的範圍]，和 index.astro 的 CSS 對著看 */
const SCREENS = {
  '360×800': [360, 800, 238, { x: 60, y: 50, w: 176, h: 44 }],
  '360×640': [360, 640, 238, { x: 60, y: 50, w: 176, h: 44 }],
  '375×667': [375, 667, 238, { x: 60, y: 50, w: 176, h: 44 }],
  '390×844': [390, 844, 238, { x: 60, y: 50, w: 176, h: 44 }],
  '430×932': [430, 932, 238, { x: 60, y: 50, w: 176, h: 44 }],
  '768×1024': [768, 1024, 238, { x: 60, y: 50, w: 176, h: 44 }],
  '1280×800': [1280, 800, 196, { x: 132, y: 72, w: 142, h: 62 }],
  '1440×900': [1440, 900, 196, { x: 132, y: 72, w: 142, h: 62 }],
  // 橫拿只留現在這一級，點了才打開（打開時停下來）
  '844×390': [844, 390, 122, { x: 50, y: 48, w: 56, h: 44 }],
  '667×375': [667, 375, 122, { x: 50, y: 48, w: 56, h: 44 }],
} as const;

describe('煙是情報，誰都不能擋到它，它也不能擋到字', () => {
  for (const [name, [w, h, desk, levels]] of Object.entries(SCREENS)) {
    const l = makeLayout(w, h, desk);
    it(`${name}：五座烽火、三種煙都不碰到難度的字，也不出紙邊`, () => {
      for (let i = 0; i < 5; i++) for (const kind of KINDS) for (const count of [1, 4]) {
        const { x, y, r } = smokeHead(l, i, kind, count);
        const note = `第 ${i} 座 ${kind} ${count} 隊 (${x | 0},${y | 0}) r${r | 0}`;
        const dx = Math.max(levels.x - x, 0, x - levels.x - levels.w);
        const dy = Math.max(levels.y - y, 0, y - levels.y - levels.h);
        expect(Math.hypot(dx, dy), note).toBeGreaterThan(r * 1.05);
        expect(x - r, note).toBeGreaterThan(0);
        expect(x + r, note).toBeLessThan(w);
        expect(y - r, note).toBeGreaterThan(48);
      }
    });

    it(`${name}：相鄰的煙，字不疊在一起`, () => {
      for (const kind of KINDS) {
        const heads = [0, 1, 2, 3, 4].map((i) => smokeHead(l, i, kind));
        heads.forEach((a, i) => heads.slice(i + 1).forEach((b, k) => expect(Math.hypot(a.x - b.x, a.y - b.y), `${kind} 第 ${i} 和 ${i + k + 1} 座`).toBeGreaterThan(a.r + b.r)));
      }
    });
  }
});
