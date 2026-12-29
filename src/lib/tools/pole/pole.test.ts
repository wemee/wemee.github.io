import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLOCKS, centerOf, clean, codeAt, fromTM, LETTERS, nextKeys, rectOf, toGrid, toLatLng, toTM, toUV, type LatLng } from './grid';
import { find, near, unpack } from './pack';
import fixture from './poles.fixture.json';

/** [桿號, 緯度, 經度]：台電開放資料每個字母抽 12 根，經緯度由 pyproj 從資料的 TWD97 座標換算 */
const real = fixture as [string, number, number][];
const metres = (a: LatLng, b: LatLng) => Math.hypot((a.lat - b.lat) * 110700, (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
const open = (letter: string) => {
  const file = readFileSync(`public/pole/${letter}.bin`);
  return unpack(letter, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
};
const files = new Map(LETTERS.map((l) => [l, open(l)]));

describe('桿號換算', () => {
  it('用隔壁那塊的座標說同一個地點，換回來還是同一點', () => {
    const at = toLatLng('Q', 30, 20000), { u, v } = toUV('P', at);
    expect(u).toBeGreaterThan(80000);
    expect(metres(toLatLng('P', u, v), at)).toBeLessThan(0.5);
  });

  it('每個字母的真桿子都落在牌子說的地方', () => {
    const off = real.map(([code, lat, lng]) => metres(centerOf(code), { lat, lng })).sort((a, b) => a - b);
    expect(new Set(real.map(([c]) => c[0])).size).toBe(LETTERS.length);
    expect(off[Math.floor(off.length / 2)]).toBeLessThan(9);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(25);
  });

  it('範例那根在基隆，差不到 10 公尺；忘了換舊座標會偏八百多公尺', () => {
    const [, lat, lng] = real.find(([c]) => c === 'B9560AD43')!;
    expect(metres(centerOf('B9560AD43'), { lat, lng })).toBeLessThan(10);
    const wrong = fromTM(250000 + 95 * 800 + 45, 2750000 + 60 * 500 + 335, 121);
    expect(metres(wrong, { lat, lng })).toBeGreaterThan(800);
  });

  it('經緯度投影和 pyproj 差不到 1 公分', () => {
    // pyproj EPSG:3826 (250000, 2750000)、EPSG:3825 (180000, 2700000)
    for (const [x, y, zone] of [[170123, 2420456, 121], [345678, 2790123, 121], [180000, 2700000, 119]] as const) {
      const [a, b] = toTM(fromTM(x, y, zone), zone);
      expect(Math.hypot(a - x, b - y)).toBeLessThan(0.01);
    }
  });

  it('地點 → 牌子 → 地點 繞一圈回到同一格', () => {
    for (const [code] of real) {
      const at = centerOf(code);
      const g = toGrid(at)!;
      expect(codeAt(g.letter, g.u, g.v)).toBe(code);
    }
  });

  it('打到一半的範圍一層包一層', () => {
    for (const [code] of real) {
      for (let n = 2; n <= 9; n++) {
        const big = rectOf(code.slice(0, n - 1)), small = rectOf(code.slice(0, n));
        expect(small.u).toBeGreaterThanOrEqual(big.u);
        expect(small.v).toBeGreaterThanOrEqual(big.v);
        expect(small.u + small.w).toBeLessThanOrEqual(big.u + big.w);
        expect(small.v + small.h).toBeLessThanOrEqual(big.v + big.h);
      }
    }
  });

  it('海峽對岸和國外不在格線裡', () => {
    expect(toGrid({ lat: 35.68, lng: 139.76 })).toBeUndefined();
    expect(toGrid({ lat: 25.0339, lng: 121.5645 })?.letter).toBe('B');
  });
});

describe('打字', () => {
  it('鍵盤只給得出存在的牌子', () => {
    expect(nextKeys('')).toBe(LETTERS.join(''));
    expect(nextKeys('')).not.toMatch(/[IU]/);
    expect([nextKeys('B9560'), nextKeys('B9560A'), nextKeys('B9560AD')]).toEqual(['ABCDEFGH', 'ABCDE', '0123456789']);
  });
  it('空白、小寫、全形、換行、看錯的 O 都吃', () => {
    expect(clean('b9560 ad43')).toBe('B9560AD43');
    expect(clean('Ｂ９５６０\nＡＤ４３')).toBe('B9560AD43');
    expect(clean('B956O-AD43')).toBe('B9560AD43');
    expect(clean('B9560AD4367')).toBe('B9560AD4367');
    expect(clean('G6227A AE6014')).toBe('G6227AE6014');
    expect(clean('B9560ZZ43')).toBe('B9560');
    expect(clean('瀑布枝 88')).toBe('');
  });
});

describe('桿子資料', () => {
  it('抽樣的每一根都找得到，實際位置還原到幾公尺內', () => {
    const off = real.map(([code, lat, lng]) => {
      const pole = find(files.get(code[0])!, code)!;
      expect(pole?.code).toBe(code);
      return metres(toLatLng(pole.letter, pole.u, pole.v), { lat, lng });
    }).sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(6);
  });
  it('總數', () => {
    expect([...files.values()].reduce((n, f) => n + f.count, 0)).toBeGreaterThan(2_900_000);
  });
  it('附近的桿子由近到遠，金門跨過編號 99 到 00 那條線也找得到', () => {
    const z = files.get('Z')!;
    const both = near(z, 0, 25000, 3000);
    expect(both.length).toBeGreaterThan(0);
    expect(both.every((p, i) => !i || p.far >= both[i - 1].far)).toBe(true);
    expect(BLOCKS.Z.west).toBe(-40000);
  });
});
