import { describe, expect, it } from 'vitest';
import { ampAt, barX, keyRect, layout, tipY } from './draw';
import { keyboard } from './keys';
import { COUNT } from './recipe';

/** 左右邊界、高度、前排幾枝、按鈕在不在上緣 */
const SCREENS = {
  '桌機 1280': [0, 934, 750, 16, false],
  '大桌機 1720': [0, 1330, 950, 16, false],
  '小筆電 1024': [0, 700, 640, 16, false],
  '最矮的桌機': [0, 700, 540, 16, false],
  '平板 820': [0, 820, 570, 16, true],
  '小平板 744': [0, 744, 570, 16, true],
  '手機橫拿': [0, 844, 440, 16, true],
  '手機 390': [0, 390, 540, 8, true],
  '手機 390，網址列佔著': [0, 390, 440, 8, true],
  '手機 320': [0, 320, 440, 8, true],
} as const;

describe.each(Object.entries(SCREENS))('%s', (_, [x0, x1, h, front, crown]) => {
  const l = layout(x0, x1, h, front, crown);
  it('由上到下：波、一圈、鉛筆、琴鍵，誰都不壓到誰', () => {
    const order = [crown ? 50 : 0, l.wave.mid - l.wave.unit * 1.3, l.wave.mid, l.wave.mid + l.wave.unit * 1.3, l.wave.row, l.wave.bottom, tipY(l, 1), tipY(l, 0), l.bars.base, l.keys.top, l.keys.bottom, h];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(l.wave.unit).toBeGreaterThan(30);
  });
  it('紅筆那一句自己有一行，拉滿的鉛筆也頂不到', () => {
    const half = front > 8 && !crown ? 15 : 11;
    expect(l.say + half).toBeLessThanOrEqual(tipY(l, 1) - 2);
    // 不在「一圈」那一行，就要整行讓開；同一行的話右半邊是空的
    if (l.say === l.wave.row) expect(x1 - (l.x0 + l.wave.cell + 120)).toBeGreaterThan(357);
    else expect(l.say - half).toBeGreaterThanOrEqual(l.wave.row + (crown ? 8 : 24));
  });
  it('鉛筆拉得出長短：1/7 也有好幾個 px', () => expect(l.bars.range / 7).toBeGreaterThan(8.5));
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
