import { describe, expect, it } from 'vitest';
import { createRng } from '../../kit/rng';
import { massOf, setUp, Table, type Preset } from './BallsCore';

const overlap = (table: Table) => {
  let worst = 0;
  for (const a of table.balls) {
    worst = Math.max(worst, a.r - a.x, a.r - a.y, a.x + a.r - table.width, a.y + a.r - table.height);
    for (const b of table.balls) if (a.id < b.id) worst = Math.max(worst, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y));
  }
  return worst;
};
const play = (table: Table, seconds: number) => {
  let hits = 0;
  for (let i = 0; i < seconds * 60; i++) hits += table.step(1 / 60).length;
  return hits;
};

describe('鋼珠桌', () => {
  it.each<Preset>(['break', 'cradle', 'eighteen'])('%s：完全彈性跑一分鐘，能量不變、不重疊、不出界', (preset) => {
    for (const [w, h] of [[1200, 640], [390, 520]]) {
      const table = new Table(w, h);
      setUp(table, preset, createRng(7).next);
      expect(table.balls).toHaveLength({ break: 16, cradle: 6, eighteen: 18 }[preset]);
      expect(overlap(table)).toBeLessThanOrEqual(0);
      const before = table.energy;
      expect(play(table, 60)).toBeGreaterThan(20);
      expect(table.energy / before).toBeCloseTo(1, 9);
      expect(overlap(table)).toBeLessThan(1e-6);
    }
  });

  it('牛頓擺：左邊進一顆，右邊出一顆，中間不動', () => {
    const table = new Table(1200, 640);
    setUp(table, 'cradle');
    const speed = table.balls[5].vx;
    for (let i = 0; i < 45; i++) table.step(1 / 60);
    const moving = table.balls.filter((b) => Math.abs(b.vx) > 1e-6);
    expect(moving).toHaveLength(1);
    expect(moving[0].id).toBe(5);
    expect(moving[0].vx).toBeCloseTo(speed, 9);
  });

  it('球再快也不會穿過去', () => {
    const table = new Table(1000, 200);
    const target = table.add(500, 100, 5, 'steel')!;
    table.add(50, 100, 5, 'steel', 30000, 0);
    table.step(1 / 60);
    // 一樣重的正面撞：速度整個交出去
    expect(Math.abs(target.vx)).toBeCloseTo(30000, 6);
  });

  it('不彈的球也算得完，能量只會變少', { timeout: 30_000 }, () => {
    const table = new Table(900, 600);
    table.bounce = 0.7;
    const rng = createRng(3);
    for (let i = 0; i < 400; i++) table.add(rng.range(0, 900), rng.range(0, 600), rng.range(8, 40), rng.pick(['steel', 'lead', 'wood', 'foam']), rng.range(-900, 900), rng.range(-900, 900));
    expect(table.balls.length).toBeGreaterThan(40);
    let last = table.energy;
    for (let i = 0; i < 1200; i++) {
      table.step(1 / 60);
      expect(table.energy).toBeLessThanOrEqual(last * (1 + 1e-9));
      last = table.energy;
    }
    expect(overlap(table)).toBeLessThan(1e-3);
  });

  it('手上抓著的球推得動別人，自己不會被推走', () => {
    const table = new Table(800, 400);
    const hand = table.add(100, 200, 20, 'foam')!;
    const heavy = table.add(200, 200, 40, 'lead')!;
    table.held = hand;
    hand.vx = 600;
    for (let i = 0; i < 6; i++) table.step(1 / 60);
    expect(hand.vx).toBe(600);
    expect(heavy.vx).toBeGreaterThan(600);
  });

  it.each([1, 0.85, 0.5])('抓大鉛球把一堆球往牆角磨（彈性 %s）：不重疊、不出界，手也不會沒完沒了地加速', { timeout: 30_000 }, (bounce) => {
    const [w, h] = [338, 470];
    const table = new Table(w, h);
    table.bounce = bounce;
    const rng = createRng(2);
    const big = table.add(169, 110, 80, 'lead')!;
    for (let i = 0; i < 3000 && table.balls.length < 26; i++) table.add(rng.range(0, w), rng.range(200, h), rng.range(9, 26), 'steel');
    table.held = big;
    for (let i = 0; i < 90; i++) {
      big.vx = (169 + 85 * Math.sin(i / 9) - big.x) * 30;
      big.vy = (Math.min(110 + i * 14, h - big.r) - big.y) * 30;
      const { x, y } = big;
      const hits = table.step(1 / 60);
      expect(hits.length).toBeLessThanOrEqual(400);
      expect(Math.hypot(big.x - x, big.y - y)).toBeLessThan(100);
      expect(overlap(table)).toBeLessThan(1e-6);
      for (const b of table.balls) expect(Math.hypot(b.vx, b.vy)).toBeLessThan(2600.001);
    }
  });
});

it('半徑 3 公分的鋼珠大約 0.89 公斤', () => {
  expect(massOf(30, 'steel')).toBeCloseTo(0.888, 2);
});
