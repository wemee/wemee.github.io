import { describe, expect, it } from 'vitest';
import { across, atDepth, beside, besideFace, columns, faceToWall, layoutFor, onWall, project, wallToFace, type Box, type Cell } from './layout';

const SCREENS = [[1280, 800], [1920, 1080], [2560, 1080], [1024, 768], [1280, 620], [844, 390], [768, 1024], [390, 844], [360, 640], [430, 932], [320, 568]] as const;

const inside = (box: Box, c: Cell) =>
  c.x >= box.x0 - 1e-6 && c.x + c.size <= box.x1 + 1e-6 && c.y <= box.y1 + 1e-6 && c.y - c.size >= box.y0 - 1e-6;

describe.each(SCREENS)('%d×%d 的版面', (width, height) => {
  const l = layoutFor(width, height);

  it('兩柱和橫批都在螢幕裡，也沒有壓到最上面的導覽列', () => {
    for (const box of [l.question, l.answers, l.lintel]) {
      expect(box.x0).toBeGreaterThanOrEqual(l.view.x0);
      expect(box.x1).toBeLessThanOrEqual(l.view.x1);
      expect(box.x1).toBeGreaterThan(box.x0);
      expect(project(l, [0, box.y1, 0]).y).toBeGreaterThanOrEqual(44);
    }
  });

  it('問題 1 到 18 個字、結果 1 到 14 個字、橫批 4 個字都刻在石頭範圍內，字不會疊在一起', () => {
    for (let n = 1; n <= 18; n++) expect(columns(l.question, n).every((c) => inside(l.question, c))).toBe(true);
    for (let n = 1; n <= 14; n++) expect(columns(l.marks, n, 0.72).every((c) => inside(l.marks, c))).toBe(true);
    const lintel = across(l.lintel);
    expect(lintel.every((c) => inside(l.lintel, c))).toBe(true);
    expect(lintel[0].x - lintel[1].x).toBeGreaterThanOrEqual(lintel[0].size - 1e-6);
  });

  it('「允」蓋下去不會壓到擲過的結果，也不會蓋到石柱外面', () => {
    const { x, y, size } = l.seal;
    expect(y + size / 2).toBeLessThan(l.marks.y0);
    expect(y - size / 2).toBeGreaterThan(l.answers.y0);
    expect(Math.abs(x) + size / 2).toBeLessThan(-l.answers.x0);
    expect(columns(l.marks, 14, 0.72)[0].size * l.unit).toBeGreaterThanOrEqual(14);
  });

  it('燈自己待著的位置都在畫面裡，不擋眼睛和嘴巴，也離右下角的按鈕遠遠的', () => {
    for (const [fx, fy, z] of Object.values(beside(l.portrait))) {
      const lamp = project(l, besideFace(l, fx, fy, z));
      const flame = 0.2 * lamp.scale; // 火苗與燈碗的半寬
      expect(lamp.x).toBeGreaterThan(0);
      expect(lamp.x).toBeLessThan(width);
      expect(lamp.y).toBeLessThan(height - 100);
      // 直幅的柱子貼著臉：碗可以擦到邊，火苗不能疊在字上
      for (const box of [l.question, l.marks]) expect(Math.abs(project(l, [(box.x0 + box.x1) / 2, 0, 0]).x - lamp.x)).toBeGreaterThan(flame / 2 + 0.26 * l.unit);
      for (const [x, y, half] of [[148, 222, 26], [252, 222, 26], [200, 362, 50]]) {
        const w = faceToWall(l, x, y);
        const spot = project(l, [w.x, w.y, 0.6 * l.headScale]);
        const [dx, dy] = [Math.abs(spot.x - lamp.x), Math.abs(spot.y - lamp.y)];
        expect(dx > flame + (half / 100) * l.headScale * l.unit * 0.8 || dy > 0.3 * lamp.scale, `${fx},${fy} 擋到 ${x},${y}`).toBe(true);
      }
    }
  });

  it('18 個字的問題，每個字還有 14px 以上', () => {
    expect(columns(l.question, 18)[0].size * l.unit).toBeGreaterThanOrEqual(14);
  });

  it('筊會停的地方都看得到', () => {
    for (const x of [l.area.x0, l.area.x1]) {
      for (const z of [l.area.z0, l.area.z1]) {
        const s = project(l, [x, 0, z]);
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(width);
        expect(s.y).toBeLessThan(height);
      }
    }
  });

  it('螢幕與世界座標換過去再換回來是同一點', () => {
    const p = atDepth(l, width * 0.3, height * 0.6, 1.4);
    const s = project(l, p);
    expect(s.x).toBeCloseTo(width * 0.3, 6);
    expect(s.y).toBeCloseTo(height * 0.6, 6);
    const w = onWall(l, 100, 200);
    const f = wallToFace(l, w.x, w.y);
    const back = faceToWall(l, f.x, f.y);
    expect(back.x).toBeCloseTo(w.x, 9);
    expect(back.y).toBeCloseTo(w.y, 9);
  });
});

it('直書由右往左：第一個字在最右上角', () => {
  const l = layoutFor(1280, 800);
  const cells = columns(l.question, 12);
  expect(cells[0].x).toBe(Math.max(...cells.map((c) => c.x)));
  expect(cells[0].y).toBe(Math.max(...cells.map((c) => c.y)));
  const lintel = across(l.lintel);
  expect(lintel.map((c) => c.x)).toEqual(lintel.map((c) => c.x).sort((a, b) => b - a));
});
