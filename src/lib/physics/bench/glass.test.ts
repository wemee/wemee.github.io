import { describe, expect, it } from 'vitest';
import { curveLabelSpot, fits, flagSpot, hits, INSET, keepInside, lineBoxes, type Box, type Glass } from './glass';

const GLASSES: [string, Glass][] = [
  ['桌機圓螢幕', { w: 225, h: 225, round: true }],
  ['小圓螢幕', { w: 170, h: 170, round: true }],
  ['橢圓螢幕', { w: 340, h: 220, round: true }],
  ['手機扁螢幕', { w: 294, h: 126, round: false }],
  ['桌機方螢幕', { w: 640, h: 400, round: false }],
];

describe.each(GLASSES)('%s 上的字不會被切掉', (_, glass) => {
  it('旗子插在哪都讀得完整，而且看得出是哪一支桿子的', () => {
    for (let f = 0; f <= 1.0001; f += 0.01) {
      const flag = flagSpot(glass, f * glass.w, 78, 26);
      expect(fits(glass, flag)).toBe(true);
      const away = Math.max(flag.x - f * glass.w, f * glass.w - flag.x - flag.w, 0);
      expect(away).toBeLessThan(INSET + 8);
    }
  });

  it('旗子會滑開，不蓋住螢幕上已經有的字', () => {
    for (const cx of [0.2, 0.5, 0.8]) {
      const word = keepInside(glass, { x: cx * glass.w - 24, y: 0, w: 48, h: 17 });
      for (let f = 0; f <= 1.0001; f += 0.02) {
        const flag = flagSpot(glass, f * glass.w, 60, 24, [word]);
        expect(fits(glass, flag)).toBe(true);
        expect(hits(flag, [word], 0)).toBe(false);
      }
    }
  });

  it('任何角落的字都會被推回玻璃裡', () => {
    for (const x of [-20, 0, 40, glass.w - 30, glass.w]) {
      for (const y of [-20, 0, 60, glass.h - 10, glass.h]) expect(fits(glass, keepInside(glass, { x, y, w: 48, h: 16 }))).toBe(true);
    }
  });

  it('本來就放得下的不要動它', () => {
    const box = { x: glass.w / 2 - 20, y: glass.h / 2, w: 40, h: 16 };
    expect(keepInside(glass, box)).toEqual(box);
  });
});

describe('曲線的名字', () => {
  const crosses = (glass: Glass, ys: number[], box: { x: number; y: number; w: number; h: number }) =>
    ys.some((y, i) => {
      const x = (i / (ys.length - 1)) * glass.w;
      return x > box.x && x < box.x + box.w && y > box.y - 3 && y < box.y + box.h + 3;
    });
  const shapes: [string, (t: number) => number][] = [
    ['從左上往下掉', (t) => 0.08 + 0.84 * (1 - Math.exp(-3 * t))],
    ['從左下往上爬', (t) => 0.95 - 0.9 * t],
    ['中間一座山', (t) => 0.95 - 0.9 * Math.exp(-(((t - 0.5) / 0.14) ** 2))],
    ['貼著頂', () => 0.02],
    ['貼著底', () => 0.98],
    ['來回晃', (t) => 0.5 + 0.4 * Math.sin(t * 12)],
  ];
  it.each(shapes)('%s：整塊在玻璃裡，沒有壓在線上', (_, f) => {
    const glass = { w: 294, h: 180, round: false };
    const ys = Array.from({ length: 96 }, (_, i) => f(i / 95) * glass.h);
    const box = curveLabelSpot(glass, ys, 28, 16);
    expect(fits(glass, box)).toBe(true);
    expect(crosses(glass, ys, box)).toBe(false);
  });

  it.each(GLASSES.flatMap(([where, glass]) => shapes.map(([shape, f]) => [`${where}、${shape}`, glass, f] as const)))(
    '%s：四角都有字也不會蓋到',
    (_, glass, f) => {
      const ys = Array.from({ length: 96 }, (_, i) => f(i / 95) * glass.h);
      const words: Box[] = [[0, 0], [glass.w, 0], [0, glass.h], [glass.w, glass.h]].map(([x, y]) => keepInside(glass, { x, y, w: 15, h: 17 }));
      const box = curveLabelSpot(glass, ys, 28, 18, { avoid: words });
      expect(fits(glass, box)).toBe(true);
      expect(hits(box, words, 0)).toBe(false);
    },
  );

  it('只畫了一段時，名字跟著那一段，不會跑到沒畫的地方去', () => {
    const glass = { w: 294, h: 180, round: false };
    const ys = Array.from({ length: 96 }, () => 90);
    const box = curveLabelSpot(glass, ys, 28, 16, { from: 60, to: 90 });
    expect(box.x + box.w / 2).toBeGreaterThan(glass.w * 0.6);
    expect(box.x + box.w / 2).toBeLessThan(glass.w * 0.96);
  });
});

describe('量出來的線也要躲開', () => {
  const glass: Glass = { w: 460, h: 164, round: false };
  /** 易辛那條：前面平的，中間一次垮掉 */
  const cliff = Array.from({ length: 51 }, (_, i) => 20 + 110 / (1 + Math.exp((25.4 - i) * 2.4)));
  const across = cliff.map((_, i) => (i / 50) * glass.w);
  /** 線上每一點離最近的一塊多遠 */
  const farthest = (xs: number[], ys: number[]) => {
    const boxes = lineBoxes(glass, xs, ys);
    let most = 0;
    for (let i = 1; i < xs.length; i++) for (let t = 0; t <= 1; t += 0.1) {
      const [x, y] = [xs[i - 1] + (xs[i] - xs[i - 1]) * t, ys[i - 1] + (ys[i] - ys[i - 1]) * t];
      most = Math.max(most, Math.min(...boxes.map((b) => Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y))));
    }
    return most;
  };

  it('懸崖那一段也沒有漏洞；點給得再密，記下來的塊數也差不多', () => {
    expect(farthest(across, cliff)).toBeLessThan(9.1);
    const many = Array.from({ length: 2001 }, (_, i) => (i / 2000) * glass.w);
    expect(farthest(many, many.map(() => 50))).toBeLessThan(9.1);
    expect(lineBoxes(glass, many, many.map(() => 50)).length).toBeLessThan(60);
  });

  it('跑出螢幕的、算不出來的那一段不記，後面照樣記', () => {
    const boxes = lineBoxes(glass, [0, 100, 200, 300, 400], [50, 50, NaN, 50, 50]);
    expect(boxes.some((b) => b.x > 290)).toBe(true);
    expect(lineBoxes(glass, [0, glass.w], [-20, -20])).toEqual([]);
  });

  it('「我猜」不會壓在量出來的線上', () => {
    const measured = lineBoxes(glass, across, cliff);
    for (const lift of [-8, 0, 12, 30]) {
      const guess = cliff.map((y) => y + lift);
      expect(hits(curveLabelSpot(glass, guess, 32, 20, { avoid: measured }), measured, 0)).toBe(false);
    }
  });
});
