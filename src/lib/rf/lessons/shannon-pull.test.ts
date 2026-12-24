import { describe, expect, it } from 'vitest';
import { LEAN, pullTo, SHOW, showsLine, showTilt, type Pull } from './shannon-pull';

/** 一拖：往左 px，每次手指移動 step */
function drag(now: Pull, px: number, step: number, far: number, first: boolean): Pull {
  for (let moved = 0; moved < px; moved += step) now = pullTo(now, now.raw + step / far, first);
  return now;
}

describe('自己演的那一段', () => {
  it('從頭到尾都歪在同一邊，頭尾接得起來', () => {
    for (let t = 0; t < SHOW.every * 2; t += 0.02) {
      expect(showTilt(t)).toBeLessThanOrEqual(1);
      expect(showTilt(t)).toBeGreaterThanOrEqual(LEAN);
      if (showsLine(t)) expect(showTilt(t)).toBe(1);
    }
    expect(showTilt(SHOW.every - 0.01)).toBeCloseTo(showTilt(0), 3);
  });
});

describe('第一次拉', () => {
  it('不管演到第幾秒下手，往左拖 180px 一定拉得直，拖更遠也不會鬆掉', () => {
    for (let t = 0; t < SHOW.every; t += 0.05) {
      for (const step of [2, 9, 60]) {
        const start: Pull = { raw: showTilt(t), locked: showsLine(t) };
        expect(drag(start, 180, step, 210, true).locked, `第 ${t.toFixed(2)} 秒`).toBe(true);
        expect(drag(start, 900, step, 210, true)).toEqual({ raw: expect.closeTo(1, 0), locked: true });
      }
    }
  });
  it('先往右拖錯邊，再照提示往左一樣拉得直', () => {
    const wrong = drag({ raw: LEAN, locked: false }, 400, 8, -210, true);
    expect(wrong).toEqual({ raw: 0, locked: false });
    expect(drag(wrong, 220, 8, 210, true).locked).toBe(true);
  });
});

describe('拉直之後', () => {
  it('掙得開，可以拉到另一邊去看看；拉回來又會卡住', () => {
    const off = drag({ raw: 1, locked: true }, 120, 6, 210, false);
    expect(off.locked).toBe(false);
    expect(off.raw).toBeGreaterThan(1.2);
    expect(drag(off, 120, 6, -210, false).locked).toBe(true);
  });
  it('一下子甩過去也算經過', () => {
    expect(pullTo({ raw: 0.6, locked: false }, 1.5, false)).toEqual({ raw: 1, locked: true });
  });
});
