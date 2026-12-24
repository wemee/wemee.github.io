import { describe, expect, it } from 'vitest';
import { ampAt, barX, keyRect, layout, tipY } from './draw';
import { keyboard } from './keys';
import { COUNT } from './recipe';

/** 左右邊界、高度、前排幾枝、按鈕在不在上緣 */
const SCREENS = {
  '桌機 1280': [0, 934, 750, 16, false],
  '大桌機 1720': [0, 1330, 950, 16, false],
  '小筆電 1024': [0, 700, 640, 16, false],
  '平板 820': [0, 820, 560, 16, true],
  '手機橫拿': [0, 844, 420, 16, true],
  '手機 390': [0, 390, 523, 8, true],
  '手機 320': [0, 320, 420, 8, true],
} as const;

describe.each(Object.entries(SCREENS))('%s', (_, [x0, x1, h, front, crown]) => {
  const l = layout(x0, x1, h, front, crown);
  it('由上到下：波、一圈、鉛筆、琴鍵，誰都不壓到誰', () => {
    const order = [crown ? 50 : 0, l.wave.mid - l.wave.unit * 1.3, l.wave.mid, l.wave.mid + l.wave.unit * 1.3, l.wave.row, l.wave.bottom, tipY(l, 1), tipY(l, 0), l.bars.base, l.keys.top, l.keys.bottom, h];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(l.wave.unit).toBeGreaterThan(30);
  });
  it('筆尖的高度和長短互相換得回來', () => {
    for (const a of [0, 0.3, 1]) expect(ampAt(l, tipY(l, a))).toBeCloseTo(a, 12);
  });
  it('每一枝鉛筆、每一個鍵都在紙上，手指點得到', () => {
    for (let n = 1; n <= front; n++) expect(barX(l, n) - l.bars.width / 2).toBeGreaterThan(x0);
    expect(barX(l, front) + l.bars.width / 2).toBeLessThan(x1);
    expect(barX(l, COUNT)).toBeLessThanOrEqual(x1);
    for (const k of keyboard(front)) {
      const r = keyRect(l, k);
      expect(r.x).toBeGreaterThanOrEqual(x0);
      expect(r.x + r.w).toBeLessThanOrEqual(x1);
      expect(r.w).toBeGreaterThan(20);
      expect(r.h).toBeGreaterThanOrEqual(44);
    }
  });
});
