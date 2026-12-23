/** 面板蓋在地圖上時，人不能不見、地名不能被切半 */
import { describe, expect, it } from 'vitest';
import { labelPlan } from './basemap';
import { ROUTE, PLACES } from './places';
import { bodyBox, frameClear, isHidden, stepOut, toX, toY, touches, type Box } from './view';

const spots = ROUTE.map((id) => PLACES[id]);
const margin = { top: 78, right: 44, bottom: 34, left: 44 };
/** 桌機首頁：左邊兩塊加手機、右邊圖例和無線電 */
const desk = (w: number, h: number): Box[] => [
  { left: 24, right: 368, top: 22, bottom: 180 },
  { left: 24, right: 368, top: 190, bottom: 460 },
  { left: 40, right: 290, top: 474, bottom: h + 60 },
  { left: w - 302, right: w - 26, top: 22, bottom: 190 },
  { left: w - 293, right: w - 30, top: h - 450, bottom: h - 26 },
];

describe('鏡頭避開面板', () => {
  it.each([[1280, 748], [1366, 598], [1440, 848], [1920, 1028], [1100, 800]])('%i×%i 整條路線都看得到', (w, h) => {
    const v = frameClear(spots, w, h, desk(w, h), margin);
    for (const s of spots) expect(isHidden(v, s, desk(w, h))).toBe(false);
  });

  it('布條面板從下面冒出來，目的地要讓到它上面', () => {
    const see = [PLACES.you, PLACES.hut];
    const side = desk(1280, 673);
    const finish = { left: 436, right: 906, top: 477, bottom: 647 };
    const before = frameClear(see, 1280, 673, side, margin);
    expect(isHidden(before, PLACES.hut, [...side, finish])).toBe(true);
    const after = frameClear(see, 1280, 673, [...side, finish], margin);
    for (const s of see) expect(isHidden(after, s, [...side, finish])).toBe(false);
  });

  it('沒有面板時和原本一樣置中', () => {
    const v = frameClear([PLACES.cliff], 400, 400, [], {}, 300);
    expect(toX(v, PLACES.cliff.x)).toBeCloseTo(200, 0);
    expect(v.scale).toBe(300);
  });
});

describe('人走不進面板底下', () => {
  const size = { width: 1280, height: 748 };
  const panels = desk(1280, 748);
  it('放在任何地方，整個身體都在畫面上而且沒被蓋住', () => {
    for (let x = -40; x <= 1320; x += 23) {
      for (let y = -40; y <= 800; y += 19) {
        const p = stepOut(x, y, size, panels, 66);
        const body = bodyBox(p.x, p.y, 65.9, 21.9);
        expect(panels.some((b) => touches(b, body)), `${x},${y}`).toBe(false);
        expect(body.left >= 0 && body.right <= 1280 && body.top >= 0 && body.bottom <= 748.1, `${x},${y}`).toBe(true);
      }
    }
  });
  it('空地上不會被推開', () => expect(stepOut(640, 400, size, panels, 66)).toEqual({ x: 640, y: 400 }));
});

describe('地名', () => {
  it('印出來的每一個都是完整的，而且不壓在面板底下', () => {
    for (const [w, h] of [[1280, 748], [1366, 598], [390, 402], [360, 340], [1024, 924]]) {
      const panels = w > 1100 ? desk(w, h) : [];
      const v = frameClear(spots, w, h, panels, margin);
      const plan = labelPlan(v, { panels });
      expect(plan.length).toBeGreaterThan(6);
      for (const { id, side } of plan) {
        const [x, y] = [toX(v, PLACES[id].x), toY(v, PLACES[id].y)];
        const wide = PLACES[id].name.length * 12;
        const end = x + side * wide;
        expect(end > 0 && end < w, `${w}×${h} ${id}`).toBe(true);
        expect(panels.some((p) => x > p.left && x < p.right && y > p.top && y < p.bottom), `${w}×${h} ${id}`).toBe(false);
      }
    }
  });
  it('右邊放不下就換左邊', () => {
    const v = frameClear(spots, 390, 402, [], margin);
    expect(labelPlan(v).find((l) => l.id === 'spinner')?.side).toBe(-1);
  });
});
