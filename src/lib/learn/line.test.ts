import { describe, expect, it } from 'vitest';
import { CELLS, fullPull, Line } from './line';

const tick = 1 / 60;
const run = (line: Line, seconds: number) => {
  for (let t = 0; t < seconds - 1e-9; t += tick) line.advance(tick);
};

describe('穿過五個地方的那條線', () => {
  it('放手之後分成兩半，各走各的，速度就是全長除以 crossing', () => {
    const line = new Line({ crossing: 2 });
    line.pluck(0.45, 1);
    expect(line.at(0.45)).toBeCloseTo(1, 2);
    run(line, 0.5);
    // 半秒走四分之一條線
    expect(line.at(0.7)).toBeCloseTo(0.5, 2);
    expect(line.at(0.2)).toBeCloseTo(0.5, 2);
    expect(line.at(0.45)).toBeCloseTo(0, 2);
  });

  it('撞到釘死的那一端，彈回來上下顛倒', () => {
    const line = new Line({ crossing: 2 });
    line.pluck(0.3, 1);
    run(line, 1);
    // 往左那一半走了 0.5：先到 0（0.3），再折回 0.2
    expect(line.at(0.2)).toBeCloseTo(-0.5, 1);
  });

  it('能量不會變多也不會變少，最後全部倒進迷宮', () => {
    const line = new Line();
    line.pluck(0.42, 0.7);
    const start = line.energy();
    for (let i = 0; i < 200; i++) {
      line.advance(tick);
      expect(line.energy() + line.poured).toBeCloseTo(start, 10);
    }
    run(line, 3);
    expect(line.still).toBe(true);
    expect(line.poured).toBeCloseTo(start, 8);
  });

  it('拉兩倍遠，水多四倍；拉哪一邊、在哪裡拉都一樣', () => {
    const water = (at: number, pull: number) => {
      const line = new Line();
      line.pluck(at, pull);
      run(line, 6);
      return line.poured;
    };
    expect(water(0.4, 0.8) / water(0.4, 0.4)).toBeCloseTo(4, 6);
    expect(water(0.4, -0.5)).toBeCloseTo(water(0.4, 0.5), 10);
    expect(water(0.7, 0.5) / water(0.3, 0.5)).toBeCloseTo(1, 2);
    expect(water(0.5, 1)).toBeCloseTo(fullPull(0.035), 8);
  });

  it('捏著不放，別的波照樣從手底下穿過去', () => {
    const line = new Line({ crossing: 2 });
    line.pluck(0.2, 0.6);
    line.hold(0.7, 0.5);
    run(line, 1);
    expect(line.at(0.7)).toBeCloseTo(0.5 + 0.3, 1);
    run(line, 3);
    expect(line.at(0.7)).toBeCloseTo(0.5, 6);
  });

  it('兩端永遠綁著，正中間拉到底也不會讓左端離開釘子', () => {
    const line = new Line();
    for (const at of [0, 0.02, 0.5, 0.98, 1]) {
      line.hold(at, 1);
      expect(line.at(0)).toBe(0);
      expect(line.at(1)).toBe(0);
      line.drop();
      for (let i = 0; i < 90; i++) {
        line.advance(tick * 0.77);
        expect(line.at(0)).toBeCloseTo(0, 12);
      }
      line.calm();
    }
    expect(CELLS).toBeGreaterThan(200);
  });
});
