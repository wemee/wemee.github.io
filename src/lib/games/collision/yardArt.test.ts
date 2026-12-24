import { describe, expect, it } from 'vitest';
import { trace } from './PiCore';
import { verdict, WORLDS } from './nails';
import { gapHint, nextEmpty } from './yard';
import { layoutYard } from './yardArt';

/** 和 collision/index.astro 的 container query 同一組：這麼大的第一屏，地板多高 */
function floorOf(w: number, h: number) {
  const short = h < 540 || (w < 860 && h < 780);
  if (short) return w < 600 ? 200 : h <= 420 ? 100 : 122;
  return w < 860 ? Math.max(252, Math.min(262, h * 0.34)) : Math.min(196, h * 0.27);
}
/** 視窗大小 → 版面（扣掉 52px 的頂端細條，再套最小高度） */
const open = (w: number, h: number) => {
  const room = Math.max(h - 52, w < 600 ? 480 : 300);
  return layoutYard(w, room, floorOf(w, room));
};

describe('牆的排法', () => {
  it('任何視窗大小都沒有負的尺寸，七排都在牆上、不壓到看板和停著的鋼塊', () => {
    const wrong: string[] = [];
    for (let w = 280; w <= 2600; w += 20) {
      for (let h = 260; h <= 1700; h += 20) {
        const l = open(w, h);
        const { board, rows, seal } = l;
        const right = rows.x + rows.label + rows.size * (7 * 0.475 + 0.13);
        const checks = {
          尺寸是正的: [l.rail, l.small, l.meter, board.w, board.h, rows.pitch, rows.size, seal.w, ...l.big].every((n) => n > 0),
          不壓到鋼塊: right < l.wall + l.small + l.meter,
          在軌道上面: rows.y + rows.pitch * 6.86 < l.rail,
          不被看板蓋住: rows.y >= board.y + board.h || rows.x >= board.x + board.w,
          看板在畫面裡: board.x >= 0 && board.x + board.w <= w,
        };
        for (const [name, ok] of Object.entries(checks)) if (!ok) wrong.push(`${w}×${h} ${name}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('牆上的數字至少和 390×844 一樣清楚', () => {
    const phone = open(390, 844).rows.size;
    expect(phone).toBeGreaterThan(38);
    for (const [w, h] of [[720, 760], [800, 650], [768, 1024], [1024, 768], [1280, 620], [1280, 800], [390, 664], [430, 740], [375, 667]]) {
      expect(open(w, h).rows.size, `${w}×${h}`).toBeGreaterThan(phone * 0.95);
    }
    // 小手機和橫著拿的時候再小一點，還是要有九成／七成
    for (const [w, h] of [[360, 640], [375, 620]]) expect(open(w, h).rows.size, `${w}×${h}`).toBeGreaterThan(phone * 0.88);
    for (const [w, h] of [[844, 390], [932, 430], [740, 360]]) expect(open(w, h).rows.size, `${w}×${h}`).toBeGreaterThan(phone * 0.7);
  });
});

describe('牆還缺哪一排', () => {
  const wall = (...done: number[]) => Array.from({ length: 7 }, (_, i) => ({ spray: done.includes(i) ? 1 : 0 }));

  it('先往重的找，上面都有了才回頭', () => {
    expect(nextEmpty(wall(0, 1), 1)).toBe(2);
    expect(nextEmpty(wall(0, 2), 2)).toBe(3);
    expect(nextEmpty(wall(0, 2, 3, 4, 5, 6), 6)).toBe(1);
    expect(nextEmpty(wall(0, 1, 2, 3, 4, 5, 6), 6)).toBe(-1);
  });

  it('講得出少哪幾排，滿了就不講', () => {
    expect(gapHint(wall(0, 2, 3, 4, 5, 6))).toBe('牆上還差 100 倍那排，按「減輕」回去補。');
    expect(gapHint(wall(0, 3, 4, 5, 6))).toBe('牆上還差 100 倍、1 萬倍兩排，按「減輕」回去補。');
    expect(gapHint(wall(0, 1, 6))).toBe('牆上還差 4 排，按「減輕」回去補。');
    expect(gapHint(wall(1, 2, 3, 4, 5, 6))).toBe('牆上還差一樣重那排，按「減輕」回去補。');
    expect(gapHint(wall(0, 1, 2, 3, 4, 5, 6))).toBe('');
  });
});

describe('釘子那段的說法', () => {
  const say = (ratio: number, world: keyof typeof WORLDS) => verdict(ratio, world, trace({ ratio, ...WORLDS[world] }, 6000, 0.012));

  it('一樣重沒有推小數點，不能那樣講', () => {
    expect(say(1, 'perfect')).toBe('3 下。π × 1 大約 3.1，所以撞到第 3 下就沒了。');
    expect(say(100, 'perfect')).toContain('小數點往後推');
    expect(say(200, 'perfect')).toContain('44 下');
  });

  it('有摩擦的 1 萬倍是 9 下；撞不完的不講次數', () => {
    expect(say(1e4, 'rough')).toContain('9 下就停在半路');
    expect(say(1e4, 'dull')).toMatch(/^撞不完/);
    expect(say(1e4, 'dull')).not.toMatch(/\d/);
  });
});
