import { describe, expect, it } from 'vitest';
import { plan, ROOMS } from '@/components/home/rooms';
import { createRng } from '@/lib/kit/rng';
import { after, buildHouse, camera, Fall, fixedPoint, LEAST, levels, ME, type Zoom } from './droste';

/** 桌機 1280、寬螢幕、平板、手機直的、手機橫的 */
const SCREENS = [[680, 499], [1050, 700], [454, 455], [390, 448], [320, 448], [830, 360]] as const;
const DT = 1 / 60;
const near = (a: Zoom, b: Zoom, digits = 5) => (['k', 'x', 'y'] as const).forEach((key) => expect(a[key], key).toBeCloseTo(b[key], digits));

describe.each(SCREENS)('%i×%i 的房間', (width, height) => {
  const house = buildHouse(ROOMS, width / height);
  const { inward, view } = house;

  it('裡面那棟整棟站在自己那一間裡，沒有切到', () => {
    expect(inward.x).toBeGreaterThan(view.x);
    expect(inward.y).toBeGreaterThan(view.y);
    expect(inward.x + house.w * inward.k).toBeLessThan(view.x + view.w);
    expect(inward.y + house.h * inward.k).toBeLessThan(view.y + view.h);
  });

  it('不動點真的不會動，而且在自己那一間裡面，再裡面也是', () => {
    const p = fixedPoint(inward);
    expect(inward.k * p.x + inward.x).toBeCloseTo(p.x, 9);
    expect(inward.k * p.y + inward.y).toBeCloseTo(p.y, 9);
    let nest: Zoom = { k: 1, x: 0, y: 0 };
    for (let n = 0; n < 6; n++, nest = after(nest, inward)) {
      expect(p.x).toBeGreaterThan(nest.k * view.x + nest.x);
      expect(p.x).toBeLessThan(nest.k * (view.x + view.w) + nest.x);
      expect(p.y).toBeGreaterThan(nest.k * view.y + nest.y);
      expect(p.y).toBeLessThan(nest.k * (view.y + view.h) + nest.y);
    }
  });

  it('掉滿一層的那一刻，裡面那棟剛好站到外面那棟的位置，看不出接縫', () => {
    near(after(camera(house, 1 - 1e-10, width, height), inward), camera(house, 0, width, height));
    // 跨過接縫的那一格，裡面那棟放大的量要和平常一樣
    const step = 1 / 11 / 60;
    const grow = Math.log(after(camera(house, 0.5 + step, width, height), inward).k / after(camera(house, 0.5, width, height), inward).k);
    const across = Math.log(camera(house, 1 + step / 2, width, height).k / after(camera(house, 1 - step / 2, width, height), inward).k);
    expect(across).toBeCloseTo(grow, 9);
    near(camera(house, 1234.37, width, height), camera(house, 0.37, width, height));
  });

  it('不管掉到哪，最外面那棟都蓋滿畫面；鏡頭只會往裡面，不會左右晃', () => {
    const p = fixedPoint(inward);
    const spot = (c: Zoom) => [c.k * p.x + c.x, c.k * p.y + c.y];
    for (let at = 0; at < 1; at += 0.02) {
      const c = camera(house, at, width, height);
      expect(Math.max(c.x, c.y)).toBeLessThanOrEqual(0);
      expect(c.x + c.k * house.w).toBeGreaterThanOrEqual(width);
      expect(c.y + c.k * house.h).toBeGreaterThanOrEqual(height);
      spot(c).forEach((v, i) => expect(v).toBeCloseTo(spot(camera(house, 0, width, height))[i], 6));
    }
    const [x, y] = spot(camera(house, 0, width, height));
    expect(Math.abs(x / width - 0.5)).toBeLessThan(0.2);
    expect(Math.abs(y / height - 0.5)).toBeLessThan(0.25);
  });

  it('整數層的時候，自己那一間的畫面鋪滿螢幕，誤差不到 2%', () => {
    const c = camera(house, 0, width, height);
    expect(c.k * view.x + c.x).toBeLessThanOrEqual(1e-9);
    expect(c.k * view.w).toBeGreaterThanOrEqual(width - 1e-9);
    expect((c.k * view.w) / width).toBeLessThan(1.02);
    expect((c.k * view.h) / height).toBeLessThan(1.02);
  });

  it('看得見的只有幾棟，不會越疊越多', () => {
    for (let at = 0; at < 1; at += 0.1) expect(levels(house, at, width, height).length).toBeLessThanOrEqual(7);
  });
});

it('桌機那一間裡的排法就是頁面上 plan(ROOMS) 的排法，一戶不少', () => {
  const house = buildHouse(ROOMS, 680 / 499);
  const { seats, rows } = plan(ROOMS);
  expect(house.h).toBeCloseTo(118 + rows * 9.728 + 10, 6);
  for (const seat of seats) {
    const cell = house.cells.find((c) => c.room.id === seat.id)!;
    expect(cell.box.y).toBeCloseTo(118 + (seat.row - 1) * 9.728 + 10, 6);
    expect(cell.box.h).toBeCloseTo(seat.span * 9.728 - 10, 6);
  }
  expect(house.cells.filter((c) => c.room.id === ME)).toHaveLength(1);
});

describe('往裡面掉', () => {
  const run = (fall: Fall, seconds: number) => { for (let t = 0; t < seconds; t += DT) fall.step(DT); };

  it('沒人看到之前站著不動，看到了才慢慢掉，一直掉', () => {
    const fall = new Fall();
    run(fall, 5);
    expect(fall.at).toBe(0);
    fall.wake();
    let last = 0;
    for (let i = 0; i < 60 * 60; i++) {
      fall.step(DT);
      expect(fall.at).toBeGreaterThanOrEqual(last);
      last = fall.at;
    }
    expect(last).toBeGreaterThan(4);
    expect(last).toBeLessThan(6);
  });

  it('隨便什麼時候點，每一下都算：一秒內掉到底下那層站住', () => {
    const rng = createRng(7);
    for (let n = 0; n < 200; n++) {
      const fall = new Fall();
      fall.wake();
      run(fall, rng.next() * 30);
      const from = fall.at;
      fall.drop();
      fall.step(DT);
      fall.step(DT);
      expect(fall.at).toBeGreaterThan(from);
      run(fall, 0.95);
      const floor = Math.round(fall.at);
      expect(Math.abs(fall.at - floor)).toBeLessThan(0.02);
      expect(floor - from).toBeGreaterThanOrEqual(LEAST - 0.01);
      expect(floor - from).toBeLessThan(LEAST + 1.01);
    }
  });

  it('連點幾下就掉幾層，之後照樣慢慢掉', () => {
    const rng = createRng(3);
    for (let n = 0; n < 60; n++) {
      const fall = new Fall();
      const taps = rng.int(1, 9);
      for (let i = 0; i < taps; i++) {
        fall.drop();
        run(fall, 0.05 + rng.next() * 0.2);
      }
      let highest = 0;
      for (let t = 0; t < 4 && fall.falling; t += DT) {
        fall.step(DT);
        highest = Math.max(highest, fall.at);
      }
      expect(fall.falling).toBe(false);
      expect(fall.at).toBe(taps);
      expect(highest).toBeLessThan(taps + 0.2);
      run(fall, 6);
      expect(fall.at).toBeGreaterThan(taps + 0.2);
    }
  });

  it('減少動態的人：自己不會動，點了才慢慢掉一層，不會彈過頭', () => {
    const fall = new Fall(true);
    fall.wake();
    run(fall, 10);
    expect(fall.at).toBe(0);
    fall.drop();
    let highest = 0;
    for (let i = 0; i < 60 * 8; i++) {
      fall.step(DT);
      highest = Math.max(highest, fall.at);
      expect(fall.speed).toBeLessThan(1);
    }
    expect(fall.at).toBe(1);
    expect(highest).toBeLessThan(1.001);
  });
});
