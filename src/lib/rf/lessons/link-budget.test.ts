import { describe, expect, it } from 'vitest';
import { PLACES } from '../map/places';
import { distanceKm, link } from '../map/sight';
import { boostDb, book, flatField, GEAR, radioOf, SURPRISES, TOLLS_KM, tooHeavy, weightOf, written, type GearId } from './link-budget';

const HOME = distanceKm(PLACES.you, PLACES.trailhead);
const packs: GearId[][] = [[], ['antenna'], ['amp'], ['lora'], ['antenna', 'amp'], ['antenna', 'lora'], ['amp', 'lora'], ['antenna', 'amp', 'lora']];

describe('登山記帳本', () => {
  it('每遠一倍都是同一個價錢，6.02 dB', () => {
    for (let k = 1; k < TOLLS_KM.length; k++) {
      expect(book(TOLLS_KM[k], []).tolls - book(TOLLS_KM[k - 1], []).tolls).toBeCloseTo(20 * Math.log10(2), 6);
      expect(book(TOLLS_KM[k], []).doublings).toBeCloseTo(k, 9);
    }
  });

  it('帳本算的和全站共用的 link() 一樣', () => {
    for (const gear of packs) {
      const l = link(PLACES.you, PLACES.trailhead, { preset: radioOf(gear).id, extraDb: -boostDb(gear) });
      expect(book(HOME, gear, l.terrainDb).left).toBeCloseTo(l.marginDb, 6);
    }
  });

  it('手機自己走不到登山口，剛好在第四座收費站前花光', () => {
    const { reachKm } = book(1, []);
    expect(reachKm).toBeGreaterThan(1.5);
    expect(reachKm).toBeLessThan(TOLLS_KM[4]);
  });

  it('多 6 dB 就是遠一倍', () => {
    for (const id of ['antenna', 'amp'] as const) expect(book(1, [id]).reachKm / book(1, []).reachKm).toBeCloseTo(2, 2);
    expect(book(1, ['amp']).milliwatts).toBeCloseTo(398, 0);
  });

  it('背得動的組合裡，只有帶 LoRa 的走得到；大聲那兩樣一起帶也還差一點', () => {
    for (const gear of packs) {
      if (tooHeavy(gear)) continue;
      expect(book(HOME, gear).left >= 0).toBe(gear.includes('lora'));
    }
    expect(tooHeavy(['antenna', 'amp'])).toBe(true);
    const almost = book(HOME, ['antenna', 'amp']);
    expect(almost.left).toBeLessThan(0);
    expect(almost.left).toBeGreaterThan(-0.5);
    expect((HOME - almost.reachKm) * 1000).toBeGreaterThan(200);
    expect(Math.min(...GEAR.map((g) => g.grams))).toBe(weightOf(['lora']));
  });

  it('山放回去之後，背得動的組合沒有一種買得過去', () => {
    for (const gear of packs) {
      if (tooHeavy(gear)) continue;
      expect(link(PLACES.you, PLACES.trailhead, { preset: radioOf(gear).id, extraDb: -boostDb(gear) }).marginDb).toBeLessThan(0);
    }
  });

  it('帳本上的整數自己加得起來，而且不會說反', () => {
    const page = written(book(HOME, ['lora'], link(PLACES.you, PLACES.trailhead).terrainDb));
    expect(page).toEqual({ purse: 155, first: 72, tolls: 36, mountain: 55, left: '−8' });
    expect(written(book(HOME, ['lora'])).left).toBe('47');
    for (const gear of packs) {
      for (let d = 0.1; d < 11; d *= 1.013) {
        const p = book(d, gear);
        const text = Number(written(p).left.replace('−', '-'));
        if (Math.abs(p.left) > 0.05) expect(Math.sign(text)).toBe(Math.sign(p.left));
      }
    }
  });

  it('沒有山的範圍是正圓，數字和帳本相同', () => {
    const field = flatField(PLACES.you, ['antenna']);
    expect(field.at(PLACES.trailhead)).toBeCloseTo(book(HOME, ['antenna']).left, 6);
    expect(field.margin[0 * field.rings + 20]).toBe(field.margin[123 * field.rings + 20]);
  });

  it('47 dB 扛不住所有的意外', () => {
    const sum = SURPRISES.reduce((s, x) => s + x.db, 0);
    expect(book(HOME, ['lora']).left - sum).toBeLessThan(0);
  });
});
