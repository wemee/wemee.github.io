import { describe, expect, it } from 'vitest';
import { chordKm, createCompass, exitKm, frame, goalSpot, heightAt, HOMES, phoneDip, phoneHeading, turn, way, type Goal } from './core';

const home = HOMES[0];
const to = (goal: Goal, from = home) => way(from, goalSpot(goal, from));

describe('從臺北筆直指過去', () => {
  it('紐約 12,529 公里、方位 12.7、往下 56.3', () => {
    const w = to('紐約');
    expect(Math.abs(w.km - 12529)).toBeLessThan(5);
    expect(w.heading).toBeCloseTo(12.7, 1);
    expect(w.dip).toBeCloseTo(56.3, 1);
    expect(w.deepest).toBeLessThan(6371 - 3480); // 沒碰到地核
  });
  it('倫敦 44.0、東京 9.5、高雄 1.3、正對面 90', () => {
    expect(to('倫敦').dip).toBeCloseTo(44.0, 1);
    expect(Math.abs(to('東京').dip - 9.5)).toBeLessThan(0.1);
    const south = way(home, HOMES.find((h) => h.name === '高雄市')!);
    expect(south.dip).toBeCloseTo(1.3, 1);
    expect(Math.abs(south.km - 295)).toBeLessThan(5);
    for (const h of HOMES) expect(to('地球正對面', h).dip).toBeCloseTo(90, 3);
    expect(to('南極點').heading).toBeCloseTo(180, 3);
  });
  it('往下的角度和穿出去的距離、高度對得起來', () => {
    const w = to('紐約');
    expect(exitKm(w.dip)).toBeCloseTo(w.km, 3);
    expect(heightAt(w.dip, chordKm(w.dip))).toBeCloseTo(0, 3);
    expect(Math.round(heightAt(0, chordKm(w.dip)) / 100)).toBe(60);
  });
  it('剖面右邊那一點真的是紐約', () => {
    const w = to('紐約'), f = frame(home, w.heading), arc = (w.dip * 2 * Math.PI) / 180;
    const p = f.up.map((u, i) => u * Math.cos(arc) + f.right[i] * Math.sin(arc));
    expect((Math.asin(p[2]) * 180) / Math.PI).toBeCloseTo(40.7128, 3);
    expect((Math.atan2(p[1], p[0]) * 180) / Math.PI).toBeCloseTo(-74.006, 3);
  });
});

describe('手機當手指', () => {
  it('往下幾度只看重力，手腕怎麼轉都一樣', () => {
    expect(phoneDip([0, 0, -9.8])).toBeCloseTo(0);
    expect(phoneDip([0, 9.8, 0])).toBeCloseTo(90);
    expect(phoneDip([0, -9.8, 0])).toBeCloseTo(-90);
    for (const roll of [0, 1, 2, 3]) expect(phoneDip([Math.sin(roll) * 5, 5, -Math.cos(roll) * 5])).toBeCloseTo(45);
  });
  it('方位：alpha 逆時針；翻過頭指到背後；垂直時不亂猜', () => {
    expect(phoneHeading(0, 0)).toBeCloseTo(0);
    expect(phoneHeading(90, -56)).toBeCloseTo(270);
    expect(phoneHeading(0, 150)).toBeCloseTo(180);
    expect(phoneHeading(123, -88)).toBeNull();
  });
  it('iPhone 平放時對準羅盤，往下指之後沿用，不理會亂跳的羅盤', () => {
    const c = createCompass();
    expect(c({ alpha: 100, beta: -60, webkitCompassHeading: 300 })).toBeNull();
    expect(c({ alpha: 100, beta: 0, webkitCompassHeading: 17.7 })).toBeCloseTo(12.7);
    expect(c({ alpha: 100, beta: -56, webkitCompassHeading: 200 })).toBeCloseTo(12.7);
    expect(createCompass()({ alpha: 0, beta: 0, absolute: false })).toBeNull();
    expect(turn(350, 10)).toBe(20);
  });
});
