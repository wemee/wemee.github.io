import { describe, expect, it } from 'vitest';
import { PLACES } from '../map/places';
import { sight } from '../map/sight';
import { fresnelRadiusM } from '../radio';
import { BANDS, cutTo, HANDS, hump, mastFor, measure, mhzForRadius, POLES, radiusAt, shareText, TAIPEI_101_M, type Setup } from './fresnel';

const hut = cutTo(PLACES.hut);
const gate = cutTo(PLACES.trailhead);
const hill = hump(hut);
/** 推到比視線高 h 公尺 */
const push = (h: number, mhz = 923): Setup => ({ ...POLES, mhz, peak: { d: hill.d, u: POLES.fromM + h } });
const loss = (h: number, mhz?: number) => measure(hut, push(h, mhz)).lossDb;

describe('把山切開', () => {
  it('沒動過山的時候，和全站共用的 sight() 算出一樣的地形損耗', () => {
    for (const [cut, to] of [[hut, PLACES.hut], [gate, PLACES.trailhead]] as const) {
      for (const fromM of [1.5, 3, 8, 40, 700]) {
        for (const { mhz } of BANDS) {
          const theirs = sight(PLACES.saddle, to, { fromM, freqMHz: mhz });
          const mine = measure(cut, { ...HANDS, fromM, mhz });
          expect(mine.lossDb).toBeCloseTo(theirs.lossDb, 6);
          expect(mine.clear).toBe(theirs.clear);
        }
      }
    }
  });

  it('那一刻：線還沒碰到山，電已經剩不到四分之一', () => {
    const r = measure(hut, push(-3));
    expect(r.clear).toBe(true);
    expect(r.tight.gap).toBeCloseTo(3, 0);
    expect(10 ** (-r.lossDb / 10)).toBeLessThan(0.25);
  });

  it('留六成就不收錢，碰到線大約 12 dB，再高越收越多', () => {
    const r1 = radiusAt(hut, 923, hill.d);
    expect(loss(-0.62 * r1)).toBeLessThan(0.05);
    expect(loss(-0.45 * r1)).toBeGreaterThan(0.5);
    expect(loss(-0.001)).toBeCloseTo(12.3, 0);
    let last = -1;
    for (let h = -31; h <= 17; h += 0.25) {
      const now = loss(h);
      expect(Number.isFinite(now)).toBe(true);
      expect(now).toBeGreaterThanOrEqual(last - 1e-9);
      last = now;
    }
  });

  it('剛好擦到的時候也算得出來', () => {
    for (const { mhz } of BANDS) expect(loss(0, mhz)).toBeCloseTo(loss(-0.0001, mhz), 1);
  });

  it('有縫的時候瘦的收得少，擋住之後胖的收得少', () => {
    const across = (h: number) => BANDS.map((b) => loss(h, b.mhz));
    const gap = across(-6);
    const wall = across(10);
    for (let i = 1; i < BANDS.length; i++) {
      expect(gap[i]).toBeLessThanOrEqual(gap[i - 1]);
      expect(wall[i]).toBeGreaterThan(wall[i - 1]);
    }
    expect(gap[0]).toBeGreaterThan(gap[3] + 5);
  });

  it('手拿著的時候，擋路的是腳邊的地，不是中間那座山', () => {
    const r = measure(hut, HANDS);
    expect(shareText(r.lossDb)).toBe('1/17');
    expect(r.tight.d).toBeLessThan(0.1);
  });

  it('桿子三公尺多就整顆過得去；登山口要疊三座 101 還差一點', () => {
    expect(mastFor(hut)).toBeGreaterThan(3);
    expect(mastFor(hut)).toBeLessThan(4);
    const tall = mastFor(gate);
    expect(tall / TAIPEI_101_M).toBeGreaterThan(3);
    expect(tall / TAIPEI_101_M).toBeLessThan(3.3);
    expect(measure(gate, { ...HANDS, fromM: 3 * TAIPEI_101_M }).lossDb).toBeGreaterThan(15);
  });

  it('捏的手勢：胖瘦和頻率換得回來', () => {
    for (const { mhz } of BANDS) expect(mhzForRadius(hut, 0.57, radiusAt(hut, mhz, 0.57))).toBeCloseTo(mhz, 6);
    expect(radiusAt(hut, 923, hut.km / 2)).toBeCloseTo(fresnelRadiusM(hut.km * 500, hut.km * 500, 923), 9);
  });

  it('分數寫得像人話', () => {
    expect([0, 0.8, 3, 6.02, 12.3, 34.2, 55.6].map(shareText)).toEqual(['全部', '83%', '1/2', '1/4', '1/17', '1/2,600', '1/36 萬']);
  });
});
