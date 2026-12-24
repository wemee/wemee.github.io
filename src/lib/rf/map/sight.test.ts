import { describe, expect, it } from 'vitest';
import { fresnelRadiusM, fsplDb, getRadioPreset, knifeEdgeLossDb } from '../radio';
import { trailSpots } from './basemap';
import { coverage } from './coverage';
import { elevation } from './elevation';
import { PLACES } from './places';
import { bearingDeg, distanceKm, earthBulgeM, link, LORA_MHZ, sight, terrainLossDb } from './sight';
import { heightAt } from './terrain';
import { walkField, walkHours, walkSpeedKmh } from './walk';

const { you, hut, trailhead, blocker, forest } = PLACES;

describe('視線與淨空', () => {
  it('距離與方位', () => {
    expect(distanceKm({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(bearingDeg({ x: 5, y: 5 }, { x: 5, y: 4 })).toBeCloseTo(0);
    expect(bearingDeg({ x: 5, y: 5 }, { x: 6, y: 5 })).toBeCloseTo(90);
    expect(bearingDeg({ x: 5, y: 5 }, { x: 5, y: 6 })).toBeCloseTo(180);
  });

  it('地球隆起：10 公里中點約 1.5 公尺（4/3 地球）', () => {
    // d1·d2 / (2·ke·a) = 5000² / (2 × 8494667)
    expect(earthBulgeM(5, 5)).toBeCloseTo(1.4715, 3);
  });

  it('剖面的兩端就是地面加天線高度', () => {
    const s = sight(you, hut, { fromM: 6, toM: 2 });
    expect(s.profile[0].sight).toBeCloseTo(heightAt(you.x, you.y) + 6, 3);
    expect(s.profile.at(-1)!.sight).toBeCloseTo(heightAt(hut.x, hut.y) + 2, 3);
    expect(s.profile.at(-1)!.d).toBeCloseTo(s.distanceKm, 9);
    const mid = s.profile[(s.profile.length - 1) >> 1];
    expect(mid.fresnel).toBeCloseTo(fresnelRadiusM(mid.d * 1000, (s.distanceKm - mid.d) * 1000, LORA_MHZ), 6);
  });

  it('擋住視線的是擋路尖，高出五百公尺', () => {
    const s = sight(you, trailhead);
    expect(s.clear).toBe(false);
    const wall = s.blocks.reduce((a, b) => (b.over > a.over ? b : a));
    expect(distanceKm(wall, blocker)).toBeLessThan(0.75);
    expect(Math.round(wall.over)).toBe(509);
  });

  it('來回一樣：互換兩端，損耗不變', () => {
    for (const [a, b] of [[you, trailhead], [you, hut], [forest, trailhead]]) {
      expect(sight(a, b).lossDb).toBeCloseTo(sight(b, a).lossDb, 1);
    }
  });

  it('天線越高，山屋那條路扣得越少', () => {
    const loss = [1.5, 2, 3, 4].map((fromM) => link(you, hut, { fromM }).terrainDb);
    expect(loss[0]).toBeCloseTo(10.5, 0);
    expect(loss[1]).toBeLessThan(loss[0]);
    expect(loss[2]).toBeLessThan(0.1);
    expect(loss[3]).toBeLessThan(0.1);
  });
});

describe('繞射與鏈路', () => {
  it('刀鋒損耗：剛好碰到視線是 6 dB，再加 P.526 的補正', () => {
    expect(knifeEdgeLossDb(0)).toBeCloseTo(6.03, 1);
    expect(terrainLossDb(-2, 5)).toBe(0);
    // 開始扣的地方是 ν = −0.78，曲線從 0 接上去，不會跳一格
    expect(knifeEdgeLossDb(-0.79)).toBe(0);
    expect(terrainLossDb(-0.78 + 1e-9, 5)).toBeLessThan(0.02);
    expect(knifeEdgeLossDb(-0.7)).toBeCloseTo(0.54, 1);
    const edge = knifeEdgeLossDb(3);
    expect(terrainLossDb(3, 5)).toBeCloseTo(edge + (1 - Math.exp(-edge / 6)) * 10.1, 6);
  });

  it('自由空間的部分和 radio.ts 一致', () => {
    const l = link(you, trailhead);
    const b = getRadioPreset('lora-longfast').budget;
    const free = b.txPowerDbm + b.txGainDbi - b.txLossDb + b.rxGainDbi - b.rxLossDb - b.sensitivityDbm - fsplDb(l.sight.distanceKm, 923);
    expect(l.marginDb + l.terrainDb).toBeCloseTo(free, 6);
    expect(free).toBeCloseTo(47.1, 1);
  });

  it('整片覆蓋和一條一條算的差不多', () => {
    const c = coverage(you);
    const miss: number[] = [];
    for (let x = 1; x < 13; x += 1.1) {
      for (let y = 0.8; y < 7.6; y += 0.9) {
        const p = { x, y };
        if (distanceKm(p, you) > 0.6) miss.push(Math.abs(c.at(p) - link(you, p).marginDb));
      }
    }
    miss.sort((a, b) => a - b);
    expect(miss.length).toBeGreaterThan(70);
    expect(miss[miss.length >> 1]).toBeLessThan(1);
    expect(miss[Math.floor(miss.length * 0.9)]).toBeLessThan(4);
  });

  it('方向圖只在那個方位加分', () => {
    const plain = coverage(you, { rays: 72, step: 0.2 });
    const beam = coverage(you, { rays: 72, step: 0.2, gainDb: (b) => (Math.abs(b - 150) < 20 ? 9 : -20) });
    const south = { x: you.x + Math.sin((150 * Math.PI) / 180) * 2, y: you.y - Math.cos((150 * Math.PI) / 180) * 2 };
    expect(beam.at(south) - plain.at(south)).toBeCloseTo(9, 3);
    expect(beam.at({ x: you.x + 1.5, y: you.y }) - plain.at({ x: you.x + 1.5, y: you.y })).toBeCloseTo(-20, 3);
  });
});

describe('走路', () => {
  it('Tobler：平地 5 公里多，微下坡最快 6 公里', () => {
    expect(walkSpeedKmh(0, true)).toBeCloseTo(5.04, 2);
    expect(walkSpeedKmh(-0.05, true)).toBeCloseTo(6, 6);
    expect(walkSpeedKmh(0)).toBeCloseTo(5.04 * 0.6, 2);
  });

  it('最短時間場：不會比照著它的路線走還慢，也不會比直線走還慢', () => {
    const w = walkField(you, { every: 4 });
    expect(w.hoursTo(you)).toBeCloseTo(0);
    const path = w.pathTo(hut);
    expect(distanceKm(path[0], you)).toBeLessThan(0.1);
    expect(distanceKm(path.at(-1)!, hut)).toBeLessThan(0.1);
    const straight = Array.from({ length: 28 }, (_, i) => ({ x: you.x + ((hut.x - you.x) * i) / 27, y: you.y + ((hut.y - you.y) * i) / 27 }));
    expect(w.hoursTo(hut)).toBeLessThan(walkHours(straight, false) * 1.1);
  });

  it('有山徑就走山徑：一路走到登山口，和步程表差不到兩成', () => {
    const w = walkField(you, { every: 4, trail: trailSpots });
    const table = elevation().stations.reduce((sum, s) => sum + s.hours, 0);
    expect(Math.abs(w.hoursTo(trailhead) / table - 1)).toBeLessThan(0.2);
    expect(w.hoursTo(trailhead)).toBeLessThan(walkField(you, { every: 4 }).hoursTo(trailhead));
  });
});
