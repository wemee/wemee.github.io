import { describe, expect, it } from 'vitest';
import { DEBUT, STOREY, boardY, createBuilding, storeyOf } from './building';
import { HINTS, between, boardRect, freeGap, hintRect, noteRect, overlap, plateRect, shoutX, type Rect } from './paint/notes';
import { artOf } from './paint/scene';

const B1 = 6;
const noteOn = (storey: number): Rect => {
  const r = noteRect(artOf(storey).note!);
  return { ...r, y: r.y + storey * STOREY };
};
const seeds = Array.from({ length: 5000 }, (_, i) => 10000 + i * 17);

// 掃很多局，機器忙的時候要久一點
describe('牆上的字不會互相蓋到（掃 5000 個門牌）', { timeout: 60_000 }, () => {
  it('B1「垃圾集中處 請往下」不會被車位的牌子或任何踏板擋住', () => {
    const sign = noteOn(B1);
    expect(artOf(B1).note!.lines[0]).toContain('垃圾集中處');
    expect(storeyOf(DEBUT.lift)).toBe(B1);
    let worst = 0;
    for (const seed of seeds) {
      const building = createBuilding(seed);
      const lift = building.row(DEBUT.lift)[0];
      for (const t of [0, 65, 130, 195]) {
        worst = Math.max(worst, overlap(sign, plateRect(lift, t)));
        for (const row of [DEBUT.lift - 1, DEBUT.lift]) for (const board of building.row(row)) worst = Math.max(worst, overlap(sign, boardRect(board, t)));
      }
    }
    expect(worst).toBe(0);
  });

  it('車位的牌子留在自己那一層，不會蓋到下一層的樓字', () => {
    const plate = plateRect(createBuilding(1).row(DEBUT.lift)[0], 0);
    expect(plate.y + plate.h).toBeLessThanOrEqual((B1 + 1) * STOREY);
  });

  it('教踏板的黃紙條不會碰到踏板、樓層字和牆上的告示', () => {
    let worst = 0;
    for (const seed of seeds) {
      const building = createBuilding(seed);
      for (const kind of Object.keys(HINTS) as (keyof typeof HINTS)[]) {
        const hint = hintRect(building, kind);
        const row = DEBUT[kind];
        const boards = [row - 1, row].flatMap((n) => building.row(n)).map((b) => boardRect(b, 0));
        const labels = [0, 1].map((n) => ({ x: 14, y: (storeyOf(row) + n) * STOREY + 4, w: 70, h: 36 }));
        for (const other of [...boards, ...labels]) worst = Math.max(worst, overlap(hint, other));
        expect(hint.x).toBeGreaterThanOrEqual(0);
        expect(hint.x + hint.w).toBeLessThanOrEqual(400);
      }
    }
    // 找位置是一格一格試的，差一絲沒關係
    expect(worst).toBeLessThan(1);
  });

  it('「車剛開走」不會蓋掉跑步機的黃紙條', () => {
    const [w, h] = [44 * 4 + 24, 44 * 1.2];
    const first = DEBUT.treadmill - 1;
    expect(storeyOf(first)).toBe(5);
    let worst = 0;
    for (const seed of seeds.slice(0, 600)) {
      const building = createBuilding(seed);
      const hint = hintRect(building, 'treadmill');
      // 一樓的三塊踏板都可能是第一個踩到的
      for (const row of [first, first + 1, first + 2]) {
        const board = building.row(row)[0];
        const y = freeGap(between(row), []);
        const x = shoutX(building, 0, { x: board.x + board.width / 2, y: board.y }, y, w, h);
        worst = Math.max(worst, overlap(hint, { x: x - w / 2, y: y - h / 2, w, h }));
        // 往下挪也只挪一格，不會寫到畫面外
        expect(y - boardY(row)).toBeLessThan(150);
      }
    }
    expect(worst).toBe(0);
    // 同一次落地喊兩句，第二句再往下
    expect(freeGap(between(20), [between(20)])).toBe(between(21));
  });

  it('大字避開人', () => {
    let worst = 0;
    for (const seed of seeds.slice(0, 600)) {
      const building = createBuilding(seed);
      for (const row of [16, 67]) {
        const board = building.row(row)[0];
        // 還站在上一塊，或正要掉過這段牆
        for (const y of [boardY(row), boardY(row) + 50]) {
          const who = { x: board.x + board.width / 2, y };
          const [w, h] = [54 * 3, 60];
          const at = between(row);
          const spot = { x: shoutX(building, 0, who, at, w, h) - w / 2, y: at - h / 2, w, h };
          worst = Math.max(worst, overlap(spot, { x: who.x - 14, y: who.y - 50, w: 28, h: 50 }));
        }
      }
    }
    expect(worst).toBe(0);
  });
});
