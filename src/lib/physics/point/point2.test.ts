import { describe, expect, it } from 'vitest';
import { goalSpot, HOMES, overKorea, turn, way } from './core';
import { density, evenRide, gravity, HALF, realRide, topSpeed } from './fall';
import { clock, dayWord, moonFrom, moonPhase, sunFrom } from './sky';
import { facing, poseOf, project, toVec } from './window';
import { along, countryAt, nearLand, walk } from './world';

const home = HOMES[0], chiayi = HOMES.find((h) => h.name === '嘉義市')!;
const ny = goalSpot('紐約', home);
const utc = (s: string) => Date.parse(s + 'Z');

describe('掉進隧道', () => {
  it('一樣密：不管往哪挖都是 42 分 12 秒，兩頭速度是零、正中間最快', () => {
    expect(HALF / 60).toBeCloseTo(42.2, 1);
    expect(evenRide.where(0)).toBe(0);
    expect(evenRide.where(HALF / 2)).toBeCloseTo(0.5, 6);
    expect(evenRide.where(HALF)).toBeCloseTo(1, 6);
    // 用力學重跑一次：只看隧道方向的那份重力，一小步一小步積分
    for (const dip of [1.3, 9.5, 56.3, 90]) {
      const half = 6371e3 * Math.sin((dip * Math.PI) / 180);
      let x = -half, v = 0, t = 0, top = 0;
      while (t < 10 || v > 0) { v += (-9.81 * x) / 6371e3; x += v; t++; top = Math.max(top, v); }
      expect(Math.abs(t - HALF)).toBeLessThan(3);
      expect(top / 1000).toBeCloseTo(topSpeed(dip), 2);
    }
  });
  it('一樣密：一起出發的人永遠在同一個圓上，圓從腳下脹成地球', () => {
    for (const t of [0.2, 0.5, 0.8]) for (const dip of [10, 40, 90]) {
      const f = evenRide.where(t * HALF), r = 2 * Math.sin((dip * Math.PI) / 180) * f; // 地球半徑當 1
      const x = r * Math.cos((dip * Math.PI) / 180), y = r * Math.sin((dip * Math.PI) / 180);
      expect(Math.hypot(x, y - f)).toBeCloseTo(f, 9);
    }
  });
  it('真的地球（PREM）：地心 38 分 11 秒，短的還是 42 分鐘，越深越快', () => {
    expect(density(0)).toBeCloseTo(13088.5, 1);
    expect(gravity(6371)).toBeCloseTo(9.82, 1);
    expect(gravity(3480)).toBeCloseTo(10.68, 1);
    expect(Math.abs(realRide(90).time - (38 * 60 + 11))).toBeLessThan(5);
    expect(Math.abs(realRide(1.3).time / 60 - 42.2)).toBeLessThan(0.2);
    const times = [1.3, 20, 40, 56.3, 90].map((d) => realRide(d).time);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeLessThan(times[i - 1]);
    const r = realRide(56.3);
    expect(r.where(r.time / 2)).toBeCloseTo(0.5, 2);
    expect(r.where(r.time)).toBe(1);
  });
});

describe('太陽和月亮（對 JPL Horizons，不含折射）', () => {
  // 臺北車站，世界時、方位、高度
  const SUN: [string, number, number][] = [
    ['2026-12-28T16:00', 29.86, -87.94], ['2026-12-28T22:00', 111.66, -8.7], ['2026-12-29T01:00', 135.0, 25.62], ['2026-12-29T04:00', 181.3, 41.71], ['2026-12-29T10:00', 249.14, -10.48], ['2026-12-29T13:00', 263.12, -49.99],
    ['2026-03-01T16:00', 354.95, -72.3], ['2026-06-20T16:00', 1.36, -41.51], ['2026-10-09T16:00', 14.41, -70.85], ['2027-01-28T16:00', 346.74, -82.91],
  ];
  const MOON: [string, number, number, number][] = [
    ['2026-12-28T16:00', 96.28, 26.42, 71.7], ['2026-12-29T00:00', 256.79, 33.69, 69.39], ['2026-12-29T08:00', 338.33, -61.8, 65.49], ['2026-12-29T12:00', 68.25, -37.7, 63.14],
    ['2026-03-01T16:00', 250.39, 69.73, 96.02], ['2026-05-27T16:00', 233.52, 31.15, 87.53], ['2026-08-22T16:00', 233.97, 6.85, 72.87], ['2026-11-17T16:00', 258.41, -5.03, 51.05],
  ];
  const apart = (a: { heading: number; alt: number }, h: number, alt: number) => Math.hypot(a.alt - alt, turn(a.heading, h) * Math.cos((alt * Math.PI) / 180));
  it('太陽差不到 0.05 度', () => { for (const [t, h, alt] of SUN) expect(apart(sunFrom(home, utc(t)), h, alt), t).toBeLessThan(0.05); });
  it('月亮差不到 0.5 度，亮的比例差不到 1%', () => {
    for (const [t, h, alt, lit] of MOON) { expect(apart(moonFrom(home, utc(t)), h, alt), t).toBeLessThan(0.5); expect(Math.abs(moonPhase(utc(t)).lit * 100 - lit), t).toBeLessThan(1); }
    expect(moonPhase(utc('2026-12-28T16:00')).growing).toBe(false);
  });
  it('冬至半夜，嘉義的太陽就在腳底下', () => {
    const low = Math.min(...Array.from({ length: 61 }, (_, i) => sunFrom(chiayi, utc('2026-12-21T15:30') + i * 60000).alt));
    expect(low).toBeLessThan(-89.6);
  });
  it('時鐘：上午從臺北出發，42 分鐘後到紐約是昨天', () => {
    const leave = utc('2026-12-29T02:20'), there = clock(leave + HALF * 1000, 'America/New_York'), here = clock(leave);
    expect(here.text).toBe('10:20'); expect(there.text).toBe('22:02');
    expect(dayWord(there.day, here.day)).toBe('昨天');
  });
});

describe('往一個方向一直走', () => {
  it('走 way() 給的方向和距離，真的會到', () => {
    const w = way(home, ny), p = walk(home, w.heading, w.dip * 2);
    expect(p.lat).toBeCloseTo(ny.lat, 3); expect(p.lon).toBeCloseTo(ny.lon, 3);
  });
  it('最短的路先往北，最北到北緯 78 度多；朝正東飛同樣遠會到南美洲那一帶', () => {
    const w = way(home, ny), tops = Array.from({ length: 200 }, (_, i) => walk(home, w.heading, (w.dip * 2 * i) / 199).lat);
    expect(Math.max(...tops)).toBeGreaterThan(78); expect(Math.max(...tops)).toBeLessThan(79);
    const east = walk(home, 90, w.dip * 2);
    expect(countryAt(east.lat, east.lon)).toBe('');
    expect(east.lat).toBeLessThan(0); expect(east.lon).toBeLessThan(-120); // 朝正東飛一樣遠：油用完在南太平洋
    expect(along(home, w.heading, w.dip * 2).map((x) => x.name)).toEqual(expect.arrayContaining(['俄羅斯', '加拿大', '美國']));
    for (const h of HOMES) { const g = way(h, ny); expect(g.heading, h.name).toBeLessThan(15); expect(g.heading, h.name).toBeGreaterThan(9); }
  });
  it('哪一國', () => {
    expect(countryAt(25, 121.5)).toBe('臺灣'); expect(countryAt(-33.5, -70.6)).toBe('智利'); expect(countryAt(0, -140)).toBe('');
  });
});

describe('拿手機當窗戶', () => {
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
  it('平放：背面朝正下方，螢幕上緣朝北、右邊是東；轉九十度跟著轉', () => {
    const p = poseOf(0, 0, 0); near(p.out, [0, 0, -1]); near(p.up, [0, 1, 0]); near(p.right, [1, 0, 0]);
    near(poseOf(-90, 0, 0).up, [1, 0, 0]); // alpha 往逆時針算，-90 是上緣朝東
  });
  it('直直拿著：背面朝前面平平看出去', () => { const p = poseOf(0, 90, 0); near(p.out, [0, 1, 0]); near(p.up, [0, 0, 1]); });
  it('背面對準太陽，太陽就在畫面正中間；背對它就看不到', () => {
    const p = poseOf(0, 30, 0), h = (Math.atan2(p.out[0], p.out[1]) * 180) / Math.PI, alt = (Math.asin(p.out[2]) * 180) / Math.PI;
    expect(alt).toBeCloseTo(-60, 6);
    const at = project(p, toVec(h, alt), 390, 800, 500)!; expect(at.x).toBeCloseTo(195, 6); expect(at.y).toBeCloseTo(400, 6);
    expect(facing(p, h, alt)).toBe(1); expect(facing(p, h, alt + 40)).toBe(0); expect(project(p, toVec(h + 180, -alt), 390, 800, 500)).toBeNull();
  });
});

describe('第二輪修過的地方', () => {
  it('真的地球：臺北到紐約 39 分 40 秒，最淺的（4.7 度）42 分 08 秒', () => {
    expect(Math.abs(realRide(way(home, ny).dip).time - (39 * 60 + 40))).toBeLessThan(3);
    expect(Math.abs(realRide(4.74).time - (42 * 60 + 8))).toBeLessThan(5);
  });
  it('從本島出發的最短路會先經過北韓；澎湖、金門、連江不會（國界圖算的，見 calc3/homes.py）', () => {
    for (const h of HOMES) expect(overKorea(h), h.name).toBe(!['澎湖縣', '金門縣', '連江縣'].includes(h.name));
  });
  it('臺灣附近的海岸線解得開：福州在陸地上，臺灣海峽是海', () => {
    const land = nearLand(), inside = (lon: number, lat: number) => land.some((r) => r.reduce((hit, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return y1 > lat !== y2 > lat && lon < x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1) ? !hit : hit; }, false));
    expect(land.length).toBeGreaterThan(50);
    expect(inside(118.5, 26)).toBe(true); expect(inside(121, 15.5)).toBe(true); expect(inside(119.5, 24.6)).toBe(false); expect(inside(121, 23.8)).toBe(false);
  });
});
