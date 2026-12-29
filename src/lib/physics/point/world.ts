/** 站在家裡往外看的世界：往哪邊走多遠會到哪、那裡是哪一國。 */
import { clamp, type Spot, type Vec } from './core';
import { LAND } from './land';
import { COUNTRIES, NEAR, RUNS } from './places';

const D = Math.PI / 180;
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

let bits: Uint8Array | null = null;
/** 是不是陸地，0～1，附近四格內插，海岸線才不會一格一格的 */
export function landAt(lat: number, lon: number): number {
  bits ??= bytes(LAND);
  const y = clamp(89.5 - lat, 0, 178.999), x = (lon + 539.5) % 360, r = Math.floor(y), c = Math.floor(x);
  const bit = (rr: number, cc: number) => { const i = rr * 360 + (cc % 360); return (bits![i >> 3] >> (7 - (i & 7))) & 1; };
  const top = bit(r, c) + (bit(r, c + 1) - bit(r, c)) * (x - c), low = bit(r + 1, c) + (bit(r + 1, c + 1) - bit(r + 1, c)) * (x - c);
  return top + (low - top) * (y - r);
}

let grid: Uint8Array | null = null;
/** 那一點是哪一國，海上是空字串。一度一格，靠國界的地方會差幾十公里 */
export function countryAt(lat: number, lon: number): string {
  if (!grid) {
    grid = new Uint8Array(64800);
    const runs = bytes(RUNS);
    for (let i = 0, k = 0; i < runs.length; i += 2) { grid.fill(runs[i], k, k + runs[i + 1]); k += runs[i + 1]; }
  }
  const id = grid[clamp(Math.floor(90 - lat), 0, 179) * 360 + (Math.floor(lon + 540) % 360)];
  return id ? COUNTRIES[id - 1] : '';
}

/** 面向 heading、沿著地面走 arc 度，會到哪裡 */
export function walk(from: Spot, heading: number, arc: number): { lat: number; lon: number } {
  const a = from.lat * D, h = heading * D, d = arc * D;
  const z = Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(h);
  const east = Math.sin(h) * Math.sin(d), flat = Math.cos(d) * Math.cos(a) - Math.sin(d) * Math.sin(a) * Math.cos(h);
  return { lat: Math.asin(clamp(z, -1, 1)) / D, lon: ((from.lon + Math.atan2(east, flat) / D + 540) % 360) - 180 };
}
export const vecOf = (lat: number, lon: number): Vec => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];

/** 往那邊一直走，會依序經過哪些國家（從幾度到幾度）。太窄的不算 */
export function along(from: Spot, heading: number, until = 178): { name: string; from: number; to: number }[] {
  const list: { name: string; from: number; to: number }[] = [];
  for (let arc = 2; arc <= until; arc++) {
    const p = walk(from, heading, arc), name = countryAt(p.lat, p.lon), last = list[list.length - 1];
    if (!name) continue;
    if (last?.name === name && arc - last.to < 6) last.to = arc; else list.push({ name, from: arc, to: arc });
  }
  return list.filter((x) => x.to - x.from >= 1);
}

/** 陸地的點，大約每 step 度一顆，全球疏密一樣。arc、heading 是從家裡看出去的距離與方位（弧度） */
export interface Dot { arc: number; heading: number; lat: number; lon: number }
export function landDots(from: Spot, step: number): Dot[] {
  const out: Dot[] = [], a = from.lat * D;
  for (let lat = -90 + step / 2; lat < 90; lat += step) {
    const n = Math.max(1, Math.round((360 * Math.cos(lat * D)) / step));
    for (let i = 0; i < n; i++) {
      const lon = -180 + ((i + 0.5) * 360) / n;
      if (landAt(lat, lon) < 0.5) continue;
      const b = lat * D, l = (lon - from.lon) * D;
      const east = Math.sin(l) * Math.cos(b), north = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(l);
      out.push({ arc: Math.atan2(Math.hypot(east, north), Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(l)), heading: Math.atan2(east, north), lat, lon });
    }
  }
  return out;
}

/** 臺灣附近的海岸線，一圈一圈的 [東經, 北緯]，放大的時候用。不含臺灣本島 */
export function nearLand(): [number, number][][] {
  const view = new DataView(bytes(NEAR).buffer), rings: [number, number][][] = [];
  for (let i = 0; i < view.byteLength;) {
    const n = view.getUint16(i); let x = view.getInt16(i + 2), y = view.getInt16(i + 4); i += 6;
    const ring: [number, number][] = [[x * 0.05, y * 0.05]];
    for (let k = 0; k < n; k++, i += 2) ring.push([(x += view.getInt8(i)) * 0.05, (y += view.getInt8(i + 1)) * 0.05]);
    rings.push(ring);
  }
  return rings;
}

/** 大概是哪個洋。交界的地方不硬分，回「海」 */
export function seaAt(lat: number, lon: number): string {
  const e = (lon + 360) % 360;
  if (lat > 72) return '北極海';
  if (lat < -62) return '南冰洋';
  if (lat > 62 || lat < -56) return '海';
  if (e > 155 && e < 262 && !(lat > 52 && e < 165)) return '太平洋';
  if (e > 130 && e < 280 && lat < 45 && lat > 8 && e < 255) return '太平洋';
  if (e > 145 && e < 282 && lat < 5) return '太平洋';
  if ((e > 318 && e < 340) || (e > 300 && e < 345 && lat > 15 && lat < 50)) return '大西洋';
  if (e > 55 && e < 100 && lat < 5) return '印度洋';
  return '海';
}
